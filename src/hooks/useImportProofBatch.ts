import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  beneficiaryDisplayName,
  filterRowsForActiveBeneficiary,
} from '@/domain/beneficiaire/beneficiary';
import {
  careCategoryAppliesToProofType,
  careCategoryLabel,
  type CareImportCategory,
} from '@/domain/soin/careCategory';
import {
  mergePaymentTotals,
  pickBankPersistedLineFields,
  pickCpamPersistedLineFields,
} from '@/domain/cpam/cpamPersistedFields';
import {
  duplicateImportMessage,
  duplicateImportTitle,
  findRecordedManualDuplicates,
  formatDuplicateImportItems,
  listDuplicateDrafts,
} from '@/domain/preuves/duplicateProof';
import {
  excludedRowsNotice,
  partitionExcludedRows,
} from '@/domain/banque/excludedLines';
import { type ImportKind } from '@/import/detectImport';
import {
  MutuelleExcelFormatError,
  parseMutuelleExcelBuffer,
} from '@/import/mutuelleExcel';
import { fetchArrayBuffer, parseExcelBufferDetailed } from '@/import/parseExcel';
import { parsePdfBuffer } from '@/import/parsePdf';
import {
  looksLikeCpamReleve,
  parseCpamReleveForImport,
} from '@/ocr/parseCpamReleve';
import { runOcrOnImages } from '@/ocr/runOcr';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import type {
  BankPersistedLineFields,
  CpamPaymentTotal,
  CpamPersistedLineFields,
  CpamReferenceAct,
  LineExtractionSource,
  ProofSourceKind,
  ProofType,
} from '@/types/preuve';

export type PendingKind = Exclude<ImportKind, 'unknown'>;

export type PendingFile = {
  id: string;
  kind: PendingKind;
  uri: string;
  fileName?: string;
};

type FileFailure = {
  fileName: string;
  reason: string;
};

type LineDraft = {
  proofType: ProofType;
  date?: string;
  amountCents?: number;
  label?: string;
  reference?: string;
  natureCode?: string;
  beneficiaryId?: string;
  rawText?: string;
  confidence: number;
  ocrSource: LineExtractionSource;
} & CpamPersistedLineFields &
  BankPersistedLineFields;

/** Texte d’une ligne extraite, pour la règle d’exclusion (Macif, Lemoine, Smartphon). */
function excludableText(row: {
  rawText?: string;
  label?: string;
  reference?: string;
}): string {
  return [row.rawText, row.label, row.reference].filter(Boolean).join(' ');
}

/** Avis d’import affiché à la validation, jamais enregistré. */
function composeImportNotice(input: {
  excludedCount: number;
  ignoredBankCount: number;
  referenceActCount: number;
}): string | undefined {
  const parts = [
    excludedRowsNotice(input.excludedCount),
    input.ignoredBankCount > 0
      ? `${input.ignoredBankCount} opération(s) bancaire(s) hors de ce parcours (autre sens, cotisations ou hors santé) non importée(s).`
      : undefined,
    input.referenceActCount > 0
      ? `${input.referenceActCount} acte(s) réglé(s) par la CPAM au praticien gardé(s) en référence pour rapprocher vos paiements (pas des virements reçus).`
      : undefined,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join('\n') : undefined;
}

function draftFromParsedRow(
  proofType: ProofType,
  row: {
    date?: string;
    amountCents?: number;
    label?: string;
    reference?: string;
    natureCode?: string;
    rawText?: string;
    confidence: number;
    ocrSource: LineExtractionSource;
  } & CpamPersistedLineFields &
    BankPersistedLineFields,
  beneficiaryId: string,
): LineDraft {
  return {
    proofType,
    date: row.date,
    amountCents: row.amountCents,
    label: row.label,
    reference: row.reference,
    natureCode: row.natureCode,
    beneficiaryId,
    rawText: row.rawText,
    confidence: row.confidence,
    ocrSource: row.ocrSource,
    ...pickCpamPersistedLineFields(row),
    ...pickBankPersistedLineFields(row),
  };
}

function uniqueSourceKind(kinds: PendingKind[]): ProofSourceKind | undefined {
  const set = new Set(kinds);
  if (set.size !== 1) {
    return undefined;
  }
  return [...set][0];
}

function mixedNote(kinds: PendingKind[]): string | undefined {
  const set = new Set(kinds);
  if (set.size <= 1) {
    return undefined;
  }
  const parts: string[] = [];
  if (set.has('image')) parts.push('image');
  if (set.has('excel')) parts.push('Excel');
  if (set.has('pdf')) parts.push('PDF');
  return `Import mixte ${parts.join(' + ')}`;
}

function formatFileFailures(failures: FileFailure[]): string {
  return failures
    .map((failure) => `• ${failure.fileName} — ${failure.reason}`)
    .join('\n');
}

function composeBatchNote(
  kinds: PendingKind[],
  failures: FileFailure[],
): string | undefined {
  const parts: string[] = [];
  const mixed = mixedNote(kinds);
  if (mixed) {
    parts.push(mixed);
  }
  if (failures.length > 0) {
    parts.push(
      `Échecs partiels (${failures.length}) :\n${formatFileFailures(failures)}`,
    );
  }
  return parts.length > 0 ? parts.join('\n') : undefined;
}

/**
 * Orchestration I/O import : OCR / Excel / PDF → drafts → createBatchWithLines.
 * L’écran `ajouter` ne garde que pickers + UI.
 */
export function useImportProofBatch() {
  const {
    createBatchWithLines,
    beneficiaries,
    activeBeneficiary,
    activeBeneficiaryId,
    lines,
  } = useProofStore();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const runImport = useCallback(
    async (input: {
      files: PendingFile[];
      proofType: ProofType;
      careCategory: CareImportCategory;
    }) => {
      const { files, proofType, careCategory } = input;
      const isMutuelle = proofType === 'releve_mutuelle';
      if (files.length === 0) {
        setError(
          isMutuelle
            ? 'Ajoutez le fichier Excel rempli à partir du modèle mutuelle SRS.'
            : 'Ajoutez au moins une image, un Excel ou un PDF.',
        );
        return;
      }

      setBusy(true);
      setError(null);
      setNotice(null);
      const isVirement = proofType === 'virement_banque';
      const isCpam = proofType === 'releve_cpam';
      const applyCareCategory = careCategoryAppliesToProofType(proofType);
      const careLabel = isVirement
        ? 'virement CPAM'
        : isCpam
          ? 'relevé CPAM'
          : careCategoryLabel(careCategory);
      const importCategory = applyCareCategory ? careCategory : undefined;

      try {
        const drafts: LineDraft[] = [];
        const paymentTotalLists: CpamPaymentTotal[][] = [];
        const referenceActs: CpamReferenceAct[] = [];
        const cpamSourceTexts: string[] = [];
        let excludedCount = 0;
        let ignoredBankCount = 0;
        let cpamIncompleteNotice: string | undefined;
        const keepRows = <T extends { rawText?: string; label?: string; reference?: string }>(
          rows: T[],
        ): T[] => {
          const split = partitionExcludedRows(rows, excludableText);
          excludedCount += split.excludedCount;
          return split.kept;
        };
        const addReferenceActs = (acts: CpamReferenceAct[] | undefined) => {
          for (const act of acts ?? []) {
            referenceActs.push({ ...act, beneficiaryId: activeBeneficiaryId });
          }
        };
        const imageFiles = files.filter((file) => file.kind === 'image');
        const excelFiles = files.filter((file) => file.kind === 'excel');
        const pdfFiles = files.filter((file) => file.kind === 'pdf');

        if (isMutuelle && (imageFiles.length > 0 || pdfFiles.length > 0)) {
          throw new Error(
            'Pour la mutuelle, seul le modèle Excel SRS est accepté (pas d’image ni de PDF). Téléchargez le modèle, remplissez-le, puis importez le .xlsx.',
          );
        }

        const activeName = activeBeneficiary
          ? beneficiaryDisplayName(activeBeneficiary)
          : 'bénéficiaire actif';

        const cpamOptions = {
          activeFirstName: activeBeneficiary?.firstName,
        };

        if (!isMutuelle && imageFiles.length > 0) {
          const ocrParse = await runOcrOnImages(
            imageFiles.map((file) => file.uri),
            proofType,
            importCategory,
            cpamOptions,
          );
          excludedCount += ocrParse.excludedCount ?? 0;
          addReferenceActs(ocrParse.referenceActs);
          const kept = filterRowsForActiveBeneficiary(
            keepRows(ocrParse.rows),
            activeBeneficiary,
            beneficiaries,
          );
          for (const result of kept) {
            drafts.push(
              draftFromParsedRow(proofType, result, activeBeneficiaryId),
            );
          }
          if (ocrParse.paymentTotals.length > 0) {
            paymentTotalLists.push(ocrParse.paymentTotals);
          }
          if (isCpam && ocrParse.sourceTexts?.length) {
            cpamSourceTexts.push(...ocrParse.sourceTexts);
          }
          if (ocrParse.incompleteNotice) {
            cpamIncompleteNotice = ocrParse.incompleteNotice;
          }
        }

        const fileFailures: FileFailure[] = [];
        const successFileNames: string[] = [];

        for (const excel of excelFiles) {
          const fileName = excel.fileName ?? 'fichier Excel';
          try {
            const buffer = await fetchArrayBuffer(excel.uri);
            if (isMutuelle) {
              const allRows = parseMutuelleExcelBuffer(buffer);
              const rows = keepRows(allRows);
              if (rows.length === 0 && allRows.length > 0) {
                fileFailures.push({
                  fileName,
                  reason: 'Seulement des lignes exclues, ignorées',
                });
                continue;
              }
              if (rows.length === 0) {
                fileFailures.push({
                  fileName,
                  reason:
                    'Aucune ligne exploitable dans le modèle mutuelle (date des soins, date du virement, montant ou intitulé requis)',
                });
                continue;
              }
              for (const row of rows) {
                drafts.push({
                  proofType,
                  date: row.date,
                  paymentDate: row.paymentDate,
                  amountCents: row.amountCents,
                  label: row.label,
                  reference: row.reference,
                  beneficiaryId: activeBeneficiaryId,
                  confidence: row.confidence,
                  ocrSource: row.ocrSource,
                });
              }
              successFileNames.push(fileName);
              continue;
            }

            const parsedExcel = parseExcelBufferDetailed(
              buffer,
              proofType,
              importCategory,
            );
            excludedCount += parsedExcel.excludedCount;
            ignoredBankCount += parsedExcel.ignoredCount;
            const rows = keepRows(parsedExcel.rows);
            if (rows.length === 0) {
              fileFailures.push({
                fileName,
                reason: parsedExcel.bankOperations
                  ? isVirement
                    ? 'Export bancaire lu : aucun crédit CPAM ou mutuelle dans ce fichier'
                    : 'Export bancaire lu : aucun paiement de soin dans ce fichier'
                  : `Aucune ligne ${careLabel.toLowerCase()} exploitable`,
              });
              continue;
            }
            const kept = filterRowsForActiveBeneficiary(
              rows,
              activeBeneficiary,
              beneficiaries,
              (row) => row.beneficiaryText,
            );
            if (kept.length === 0) {
              fileFailures.push({
                fileName,
                reason: `Aucune ligne ${careLabel.toLowerCase()} pour ${activeName}`,
              });
              continue;
            }
            for (const row of kept) {
              drafts.push(
                draftFromParsedRow(proofType, row, activeBeneficiaryId),
              );
            }
            successFileNames.push(fileName);
          } catch (err) {
            fileFailures.push({
              fileName,
              reason:
                err instanceof MutuelleExcelFormatError || err instanceof Error
                  ? err.message
                  : 'Échec de lecture Excel',
            });
          }
        }

        if (!isMutuelle) {
          for (const pdf of pdfFiles) {
            const fileName = pdf.fileName ?? 'fichier PDF';
            try {
              const buffer = await fetchArrayBuffer(pdf.uri);
              const parsedPdf = await parsePdfBuffer(
                buffer,
                proofType,
                importCategory,
                cpamOptions,
              );
              excludedCount += parsedPdf.excludedCount ?? 0;
              ignoredBankCount += parsedPdf.ignoredCount ?? 0;
              addReferenceActs(parsedPdf.referenceActs);
              if (isCpam && parsedPdf.fullText) {
                cpamSourceTexts.push(parsedPdf.fullText);
              }
              const rows = keepRows(parsedPdf.rows);
              if (rows.length === 0 && (parsedPdf.referenceActs?.length ?? 0) > 0) {
                successFileNames.push(fileName);
                continue;
              }
              if (rows.length === 0 && parsedPdf.ignoredCount != null) {
                fileFailures.push({
                  fileName,
                  reason: isVirement
                    ? 'Relevé bancaire lu : aucun crédit CPAM ou mutuelle sur le compte courant'
                    : 'Relevé bancaire lu : aucun paiement de soin sur le compte courant',
                });
                continue;
              }
              if (rows.length === 0) {
                fileFailures.push({
                  fileName,
                  reason: applyCareCategory
                    ? `Aucune ligne ${careLabel.toLowerCase()} (scan sans texte, ou hors catégorie ?). Exportez en image ou utilisez un PDF avec couche texte`
                    : `Aucune ligne ${careLabel.toLowerCase()} (scan sans texte ?). Exportez en image ou utilisez un PDF avec couche texte`,
                });
                continue;
              }
              const kept = filterRowsForActiveBeneficiary(
                rows,
                activeBeneficiary,
                beneficiaries,
              );
              if (kept.length === 0) {
                fileFailures.push({
                  fileName,
                  reason: `Aucune ligne ${careLabel.toLowerCase()} pour ${activeName}`,
                });
                continue;
              }
              for (const row of kept) {
                drafts.push(
                  draftFromParsedRow(proofType, row, activeBeneficiaryId),
                );
              }
              if (parsedPdf.paymentTotals.length > 0) {
                paymentTotalLists.push(parsedPdf.paymentTotals);
              }
              if (parsedPdf.incompleteNotice) {
                cpamIncompleteNotice = parsedPdf.incompleteNotice;
              }
              successFileNames.push(fileName);
            } catch (err) {
              fileFailures.push({
                fileName,
                reason:
                  err instanceof Error ? err.message : 'Échec de lecture PDF',
              });
            }
          }
        }

        const hasImageDrafts = drafts.some(
          (draft) =>
            draft.ocrSource === 'native' || draft.ocrSource === 'fallback',
        );
        if (hasImageDrafts) {
          for (const image of imageFiles) {
            if (image.fileName) {
              successFileNames.push(image.fileName);
            }
          }
        }

        if (isCpam && cpamSourceTexts.length > 0) {
          const combinedText = cpamSourceTexts.join('\f');
          if (looksLikeCpamReleve(combinedText)) {
            const combined = parseCpamReleveForImport(combinedText, cpamOptions);
            drafts.length = 0;
            paymentTotalLists.length = 0;
            referenceActs.length = 0;
            excludedCount = combined.excludedCount;
            addReferenceActs(combined.referenceActs);
            const kept = filterRowsForActiveBeneficiary(
              keepRows(
                combined.rows.map((row) => ({
                  ...row,
                  rawText: [row.date, row.label, row.reference, row.natureCode]
                    .filter(Boolean)
                    .join(' · '),
                  ocrSource: (pdfFiles.length > 0
                    ? 'pdf'
                    : 'native') as LineExtractionSource,
                })),
              ),
              activeBeneficiary,
              beneficiaries,
            );
            for (const result of kept) {
              drafts.push(
                draftFromParsedRow(proofType, result, activeBeneficiaryId),
              );
            }
            if (combined.paymentTotals.length > 0) {
              paymentTotalLists.push(combined.paymentTotals);
            }
            cpamIncompleteNotice = combined.incompleteNotice;
          }
        }

        const importNotice = composeImportNotice({
          excludedCount,
          ignoredBankCount,
          referenceActCount: referenceActs.length,
        });

        if (drafts.length === 0 && referenceActs.length > 0) {
          createBatchWithLines({
            proofType,
            drafts: [],
            sourceKind: uniqueSourceKind(files.map((file) => file.kind)),
            sourceFileNames:
              successFileNames.length > 0 ? successFileNames : undefined,
            paymentTotals: mergePaymentTotals(paymentTotalLists),
            referenceActs,
            cpamIncompleteNotice,
          });
          setNotice(
            `${importNotice ?? ''}\nAucune ligne à valider dans ce relevé.`.trim(),
          );
          return;
        }

        if (drafts.length === 0) {
          if (excludedCount > 0 && fileFailures.length === 0) {
            throw new Error(
              `Aucune ligne de santé : ${excludedCount} ligne(s) exclue(s).`,
            );
          }
          if (fileFailures.length > 0) {
            throw new Error(
              `Aucun fichier exploitable.\n${formatFileFailures(fileFailures)}`,
            );
          }
          throw new Error(
            isMutuelle
              ? 'Aucune ligne exploitable dans le modèle mutuelle. Vérifiez Date des soins, Date du virement, Montant et Intitulé, puis réessayez.'
              : isVirement
                ? 'Aucun crédit CPAM ou mutuelle trouvé (« VIREMENT DE CPAM », « … PRESTATIONS SANTE », mutuelle…). Cotisations, virements perso et remises de chèques sont ignorés.'
                : applyCareCategory
                  ? `Aucune ligne ${careLabel.toLowerCase()} pour ${activeName}. Changez de catégorie (Consultation / Pharmacie), de bénéficiaire actif, ou vérifiez le fichier.`
                  : `Aucune ligne ${careLabel.toLowerCase()} pour ${activeName}. Changez de bénéficiaire actif, ou vérifiez le fichier.`,
          );
        }

        const kinds = files.map((file) => file.kind);
        const sourceKind = uniqueSourceKind(kinds);
        const sourceFileNames =
          successFileNames.length > 0
            ? successFileNames
            : files
                .map((file) => file.fileName)
                .filter((name): name is string => Boolean(name));

        const alreadyManual: LineDraft[] = [];
        const freshDrafts: LineDraft[] = [];
        for (const draft of drafts) {
          const recorded = findRecordedManualDuplicates(
            {
              date: draft.date,
              amountCents: draft.amountCents,
              label: draft.label,
              reference: draft.reference,
              beneficiaryId: draft.beneficiaryId ?? activeBeneficiaryId,
              proofType: draft.proofType,
              natureCode: draft.natureCode,
              role: draft.role,
              operationNumber: draft.operationNumber,
            },
            lines,
            activeBeneficiaryId,
          );
          if (recorded.length > 0) {
            alreadyManual.push(draft);
          } else {
            freshDrafts.push(draft);
          }
        }
        drafts.length = 0;
        drafts.push(...freshDrafts);

        const manualSkipNotice =
          alreadyManual.length > 0
            ? `${alreadyManual.length} ligne(s) déjà saisie(s) sans fichier, non réimportée(s).`
            : undefined;
        const importNoticeWithManual = [importNotice, manualSkipNotice]
          .filter(Boolean)
          .join('\n');

        if (drafts.length === 0) {
          setNotice(
            (
              importNoticeWithManual ||
              'Toutes les lignes de ce fichier sont déjà enregistrées.'
            ).trim(),
          );
          return;
        }

        const duplicateHits = listDuplicateDrafts(
          drafts.map((draft) => ({
            date: draft.date,
            amountCents: draft.amountCents,
            label: draft.label,
            reference: draft.reference,
            beneficiaryId: draft.beneficiaryId ?? activeBeneficiaryId,
            proofType: draft.proofType,
            natureCode: draft.natureCode,
            role: draft.role,
            operationNumber: draft.operationNumber,
          })),
          lines,
          activeBeneficiaryId,
        );

        if (duplicateHits.length > 0) {
          const listed = formatDuplicateImportItems(duplicateHits);
          const proceed = await confirm({
            title: duplicateImportTitle(duplicateHits.length),
            message: duplicateImportMessage(activeName),
            items: listed.items,
            moreLabel: listed.moreLabel,
            tone: 'edit',
            confirmLabel: 'Continuer vers la validation',
            cancelLabel: 'Annuler l’import',
          });
          if (!proceed) {
            return;
          }
        }

        const paymentTotals = mergePaymentTotals(paymentTotalLists);
        const { pendingLineIds } = createBatchWithLines({
          proofType,
          drafts,
          sourceKind,
          sourceFileNames:
            sourceFileNames.length > 0 ? sourceFileNames : undefined,
          note: composeBatchNote(kinds, fileFailures),
          paymentTotals: paymentTotals.length > 0 ? paymentTotals : undefined,
          referenceActs: referenceActs.length > 0 ? referenceActs : undefined,
          cpamIncompleteNotice,
        });

        const firstLineId = pendingLineIds[0];
        if (firstLineId) {
          router.replace({
            pathname: '/preuves/valider',
            params: {
              lineId: firstLineId,
              ...(fileFailures.length > 0
                ? { importFailures: formatFileFailures(fileFailures) }
                : {}),
              ...(importNoticeWithManual
                ? { importNotice: importNoticeWithManual }
                : {}),
            },
          });
        } else {
          router.replace('/(tabs)/preuves');
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Échec de l'extraction. Réessayez ou corrigez manuellement.",
        );
      } finally {
        setBusy(false);
      }
    },
    [
      activeBeneficiary,
      activeBeneficiaryId,
      beneficiaries,
      confirm,
      createBatchWithLines,
      lines,
    ],
  );

  return {
    busy,
    error,
    setError,
    notice,
    runImport,
  };
}
