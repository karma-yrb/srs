import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  beneficiaryDisplayName,
  filterRowsForActiveBeneficiary,
} from '@/domain/beneficiary';
import {
  careCategoryAppliesToProofType,
  careCategoryLabel,
  type CareImportCategory,
} from '@/domain/careCategory';
import {
  mergePaymentTotals,
  pickCpamPersistedLineFields,
} from '@/domain/cpamPersistedFields';
import { countDuplicateDrafts } from '@/domain/duplicateProof';
import { type ImportKind } from '@/import/detectImport';
import {
  MutuelleExcelFormatError,
  parseMutuelleExcelBuffer,
} from '@/import/mutuelleExcel';
import { fetchArrayBuffer, parseExcelBuffer } from '@/import/parseExcel';
import { parsePdfBuffer } from '@/import/parsePdf';
import { runOcrOnImages } from '@/ocr/runOcr';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import type {
  CpamPaymentTotal,
  CpamPersistedLineFields,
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
} & CpamPersistedLineFields;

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
  } & CpamPersistedLineFields,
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
          const kept = filterRowsForActiveBeneficiary(
            ocrParse.rows,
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
        }

        const fileFailures: FileFailure[] = [];
        const successFileNames: string[] = [];

        for (const excel of excelFiles) {
          const fileName = excel.fileName ?? 'fichier Excel';
          try {
            const buffer = await fetchArrayBuffer(excel.uri);
            if (isMutuelle) {
              const rows = parseMutuelleExcelBuffer(buffer);
              if (rows.length === 0) {
                fileFailures.push({
                  fileName,
                  reason:
                    'Aucune ligne exploitable dans le modèle mutuelle (date, montant ou intitulé requis)',
                });
                continue;
              }
              for (const row of rows) {
                drafts.push({
                  proofType,
                  date: row.date,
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

            const rows = parseExcelBuffer(buffer, proofType, importCategory);
            if (rows.length === 0) {
              fileFailures.push({
                fileName,
                reason: `Aucune ligne ${careLabel.toLowerCase()} exploitable`,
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
              drafts.push({
                proofType,
                date: row.date,
                amountCents: row.amountCents,
                label: row.label,
                reference: row.reference,
                natureCode: row.natureCode,
                beneficiaryId: activeBeneficiaryId,
                rawText: row.rawText,
                confidence: row.confidence,
                ocrSource: row.ocrSource,
              });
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
              const rows = parsedPdf.rows;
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

        if (drafts.length === 0) {
          if (fileFailures.length > 0) {
            throw new Error(
              `Aucun fichier exploitable.\n${formatFileFailures(fileFailures)}`,
            );
          }
          throw new Error(
            isMutuelle
              ? 'Aucune ligne exploitable dans le modèle mutuelle. Vérifiez Date, Montant et Intitulé, puis réessayez.'
              : isVirement
                ? 'Aucun virement CPAM trouvé (crédits « VIREMENT DE CPAM » ou « VIREMENT INSTANTANE » + « Remboursements CPAM »). Cotisations, virements perso et remises de chèques sont ignorés.'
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

        const duplicateCount = countDuplicateDrafts(
          drafts.map((draft) => ({
            date: draft.date,
            amountCents: draft.amountCents,
            label: draft.label,
            reference: draft.reference,
            beneficiaryId: draft.beneficiaryId ?? activeBeneficiaryId,
          })),
          lines,
          activeBeneficiaryId,
        );

        if (duplicateCount > 0) {
          const proceed = await confirm({
            title: `${duplicateCount} doublon(s) détecté(s)`,
            message: `Même date + montant + intitulé (normalisé) pour ${activeName}. L’import n’est pas bloqué : à la validation vous pourrez ignorer chaque doublon ou le conserver volontairement.`,
            tone: 'edit',
            confirmLabel: 'Continuer vers la validation',
            cancelLabel: 'Annuler l’import',
          });
          if (!proceed) {
            return;
          }
        }

        const paymentTotals = mergePaymentTotals(paymentTotalLists);
        const { lineIds } = createBatchWithLines({
          proofType,
          drafts,
          sourceKind,
          sourceFileNames:
            sourceFileNames.length > 0 ? sourceFileNames : undefined,
          note: composeBatchNote(kinds, fileFailures),
          paymentTotals: paymentTotals.length > 0 ? paymentTotals : undefined,
        });

        const firstLineId = lineIds[0];
        if (firstLineId) {
          router.replace({
            pathname: '/preuves/valider',
            params: {
              lineId: firstLineId,
              ...(fileFailures.length > 0
                ? { importFailures: formatFileFailures(fileFailures) }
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
    runImport,
  };
}
