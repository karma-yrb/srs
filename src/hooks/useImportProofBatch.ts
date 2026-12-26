import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { beneficiaryDisplayName } from '@/domain/beneficiaire/beneficiary';
import {
  careCategoryAppliesToProofType,
  careCategoryLabel,
  type CareImportCategory,
} from '@/domain/soin/careCategory';
import { mergePaymentTotals } from '@/domain/cpam/cpamPersistedFields';
import {
  duplicateImportMessage,
  duplicateImportTitle,
  findRecordedManualDuplicates,
  formatDuplicateImportItems,
  listDuplicateDrafts,
} from '@/domain/preuves/duplicateProof';
import { nextPendingValidationInBatch } from '@/domain/preuves/validationQueue';
import { importExcelFiles } from '@/hooks/import/importExcelFiles';
import { importImageFiles } from '@/hooks/import/importImageFiles';
import { importPdfFiles } from '@/hooks/import/importPdfFiles';
import {
  composeBatchNote,
  composeImportNotice,
  formatFileFailures,
  uniqueSourceKind,
} from '@/hooks/import/notices';
import { reparseCombinedCpamIfNeeded } from '@/hooks/import/reparseCombinedCpam';
import {
  emptyImportAccumulator,
  type LineDraft,
  type PendingFile,
} from '@/hooks/import/types';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import type { ProofType } from '@/types/preuve';

export type { PendingFile, PendingKind } from '@/hooks/import/types';

/**
 * Orchestration I/O import : OCR / Excel / PDF → drafts → createBatchWithLines.
 * L’écran `ajouter` ne garde que pickers + UI.
 * L’ordre reste image, Excel, PDF, puis recollage CPAM.
 */
export function useImportProofBatch() {
  const {
    createBatchWithLines,
    getLatestQueueContext,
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
        const ctx = {
          proofType,
          isMutuelle,
          isVirement,
          isCpam,
          applyCareCategory,
          importCategory,
          careLabel,
          activeBeneficiary,
          activeBeneficiaryId,
          beneficiaries,
          activeName,
          cpamOptions: {
            activeFirstName: activeBeneficiary?.firstName,
          },
        };
        const acc = emptyImportAccumulator();

        await importImageFiles(imageFiles, ctx, acc);
        await importExcelFiles(excelFiles, ctx, acc);
        await importPdfFiles(pdfFiles, ctx, acc);

        const hasImageDrafts = acc.drafts.some(
          (draft) =>
            draft.ocrSource === 'native' || draft.ocrSource === 'fallback',
        );
        if (hasImageDrafts) {
          for (const image of imageFiles) {
            if (image.fileName) {
              acc.successFileNames.push(image.fileName);
            }
          }
        }

        reparseCombinedCpamIfNeeded(ctx, acc);

        const drafts: LineDraft[] = acc.drafts;
        const importNotice = composeImportNotice({
          excludedCount: acc.excludedCount,
          ignoredBankCount: acc.ignoredBankCount,
          referenceActCount: acc.referenceActs.length,
        });

        if (drafts.length === 0 && acc.referenceActs.length > 0) {
          createBatchWithLines({
            proofType,
            drafts: [],
            sourceKind: uniqueSourceKind(files.map((file) => file.kind)),
            sourceFileNames:
              acc.successFileNames.length > 0
                ? acc.successFileNames
                : undefined,
            paymentTotals: mergePaymentTotals(acc.paymentTotalLists),
            referenceActs: acc.referenceActs,
            cpamIncompleteNotice: acc.cpamIncompleteNotice,
          });
          setNotice(
            `${importNotice ?? ''}\nAucune ligne à valider dans ce relevé.`.trim(),
          );
          return;
        }

        if (drafts.length === 0) {
          if (acc.excludedCount > 0 && acc.fileFailures.length === 0) {
            throw new Error(
              `Aucune ligne de santé : ${acc.excludedCount} ligne(s) exclue(s).`,
            );
          }
          if (acc.fileFailures.length > 0) {
            throw new Error(
              `Aucun fichier exploitable.\n${formatFileFailures(acc.fileFailures)}`,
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
          acc.successFileNames.length > 0
            ? acc.successFileNames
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
              sourceDocumentId: draft.sourceDocumentId,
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
            sourceDocumentId: draft.sourceDocumentId,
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

        const paymentTotals = mergePaymentTotals(acc.paymentTotalLists);
        const { batchId, pendingLineIds } = createBatchWithLines({
          proofType,
          drafts,
          sourceKind,
          sourceFileNames:
            sourceFileNames.length > 0 ? sourceFileNames : undefined,
          note: composeBatchNote(kinds, acc.fileFailures),
          paymentTotals: paymentTotals.length > 0 ? paymentTotals : undefined,
          referenceActs:
            acc.referenceActs.length > 0 ? acc.referenceActs : undefined,
          cpamIncompleteNotice: acc.cpamIncompleteNotice,
        });

        const queueContext = getLatestQueueContext();
        const firstPriorityLine = nextPendingValidationInBatch(
          queueContext.allLines,
          batchId,
          undefined,
          queueContext,
        );
        const firstLineId = firstPriorityLine?.id ?? pendingLineIds[0];
        if (firstLineId) {
          router.replace({
            pathname: '/preuves/valider',
            params: {
              lineId: firstLineId,
              ...(acc.fileFailures.length > 0
                ? { importFailures: formatFileFailures(acc.fileFailures) }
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
      getLatestQueueContext,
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
