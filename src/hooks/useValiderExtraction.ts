import { useMemo, useState } from 'react';
import { beneficiaryDisplayName } from '@/domain/beneficiaire/beneficiary';
import { previewCpamNetAmountCents } from '@/domain/cpam/cpamAttachedAmount';
import {
  isCpamDestinatairePayment,
  isCpamInformationLine,
} from '@/domain/cpam/cpamLineRole';
import { findSiblingLinesByReference } from '@/domain/cpam/cpamMatching';
import {
  matchRetenueToCares,
  resolveRetenueActDate,
} from '@/domain/cpam/cpamRetenueMatching';
import { assessImportedCpamBatch } from '@/domain/cpam/cpamReleveCompleteness';
import {
  cpamPaymentDateInputValue,
  cpamPaymentDateRequired,
  parseDateInput,
} from '@/domain/cpam/cpamPaymentDate';
import {
  describeDuplicateMatch,
  findDuplicateLines,
} from '@/domain/preuves/duplicateProof';
import { isMissingExtractedAmount } from '@/domain/preuves/extractedAmount';
import {
  matchPaymentToReferenceActs,
} from '@/domain/rapprochement/matchPaymentReference';
import { suggestBankTransferMatches } from '@/domain/rapprochement/matchBankTransfer';
import { shouldCreateCareOnValidate } from '@/domain/preuves/validatePaymentCare';
import {
  classifyLineQueuePriority,
  type QueuePriorityContext,
} from '@/domain/preuves/queuePriority';
import {
  batchValidationProgress,
  nextPendingValidationInBatch,
} from '@/domain/preuves/validationQueue';
import {
  CARE_EXPENSE_CATEGORY_OPTIONS,
  normalizeCareExpenseCategory,
  suggestCareExpenseCategory,
} from '@/domain/soin/careExpenseCategory';
import { resolveTagLabels, suggestTagLabelsFromLine } from '@/domain/soin/careTags';
import {
  buildCpamLotCalculation,
  cpamPrincipalAmountLabel,
  datesForCpamLine,
} from '@/display/cpamScreenDisplay';
import {
  firstSearchParamText,
  validationDateFieldLabel,
  validationScreenSubtitle,
  validationSourceLabel,
} from '@/display/validationScreenDisplay';
import { useProofStore } from '@/state/ProofStore';
import { BANK_CLASSIFICATION_LABELS } from '@/types/preuve';
import type { CareExpenseCategory } from '@/types/remboursement';
import { toInputDate, toStorageDate } from '@/utils/date';
import { centsToInput, euroInputToCents } from '@/utils/money';

function suggestedCategory(line?: {
  natureCode?: string;
  label?: string;
}): CareExpenseCategory {
  return normalizeCareExpenseCategory(
    suggestCareExpenseCategory({
      natureCode: line?.natureCode,
      label: line?.label,
    }) ?? 'autre',
  );
}

function paymentDateInput(
  proofType: string | undefined,
  paymentDate: string | undefined,
): string {
  return proofType === 'releve_cpam'
    ? cpamPaymentDateInputValue(paymentDate)
    : toInputDate(paymentDate);
}

/**
 * État et calculs d’écran de validation.
 * Les confirmations, la persistance et la navigation restent dans l’écran.
 */
export function useValiderExtraction(input: {
  lineId: string | undefined;
  importFailures?: string | string[];
  importNotice?: string | string[];
}) {
  const store = useProofStore();
  const {
    lines,
    batches,
    beneficiaries,
    activeBeneficiaryId,
    tagVocabulary,
    careExpenses,
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers,
  } = store;

  const line = useMemo(
    () => lines.find((item) => item.id === input.lineId),
    [input.lineId, lines],
  );
  const initialDate = (target?: typeof line) =>
    toInputDate(
      target ? (target.date ?? resolveRetenueActDate(target, lines).date) : undefined,
    );
  const importFailuresText = firstSearchParamText(input.importFailures);
  const batchFailureNote = useMemo(() => {
    if (!line) {
      return undefined;
    }
    const batch = batches.find((item) => item.id === line.batchId);
    const note = batch?.note?.trim();
    if (!note || !note.includes('Échecs partiels')) {
      return undefined;
    }
    return note;
  }, [batches, line]);
  const partialImportMessage = importFailuresText ?? batchFailureNote;
  const importNoticeText = firstSearchParamText(input.importNotice);

  const [date, setDate] = useState(initialDate(line));
  const [paymentDate, setPaymentDate] = useState(
    paymentDateInput(line?.proofType, line?.paymentDate),
  );
  const [amount, setAmount] = useState(centsToInput(line?.amountCents));
  const [label, setLabel] = useState(line?.label ?? '');
  const [reference, setReference] = useState(line?.reference ?? '');
  const [category, setCategory] = useState<CareExpenseCategory>(
    suggestedCategory(line),
  );
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [formLineId, setFormLineId] = useState(input.lineId);

  // Remise à zéro des champs à chaque ligne du lot (même écran, lineId qui change).
  if (input.lineId !== formLineId) {
    setFormLineId(input.lineId);
    const nextLine = lines.find((item) => item.id === input.lineId);
    setDate(initialDate(nextLine));
    setPaymentDate(paymentDateInput(nextLine?.proofType, nextLine?.paymentDate));
    setAmount(centsToInput(nextLine?.amountCents));
    setLabel(nextLine?.label ?? '');
    setReference(nextLine?.reference ?? '');
    setCategory(suggestedCategory(nextLine));
    setTagIds([]);
  }

  const softTagSuggestions = useMemo(
    () =>
      suggestTagLabelsFromLine({
        natureCode: line?.natureCode,
        label: label || line?.label,
      }),
    [label, line?.label, line?.natureCode],
  );

  const selectedTagLabels = useMemo(() => {
    const byId = new Map(tagVocabulary.map((entry) => [entry.id, entry.label]));
    return tagIds
      .map((id) => byId.get(id))
      .filter((item): item is string => Boolean(item));
  }, [tagIds, tagVocabulary]);

  const amountCents = euroInputToCents(amount);
  const duplicates = useMemo(() => {
    if (!line) {
      return [];
    }
    return findDuplicateLines(
      {
        date,
        amountCents,
        label,
        reference,
        beneficiaryId: line.beneficiaryId ?? activeBeneficiaryId,
        proofType: line.proofType,
        natureCode: line.natureCode,
        role: line.role,
        operationNumber: line.operationNumber,
        sourceDocumentId: line.sourceDocumentId,
      },
      lines,
      {
        excludeLineId: line.id,
        fallbackBeneficiaryId: activeBeneficiaryId,
      },
    );
  }, [activeBeneficiaryId, amountCents, date, label, line, lines, reference]);

  const bankSuggestions = useMemo(() => {
    if (!line || line.proofType !== 'virement_banque') {
      return [];
    }
    return suggestBankTransferMatches({
      line: {
        ...line,
        date: toStorageDate(date) || line.date,
        amountCents: amountCents ?? line.amountCents,
        label: label || line.label,
      },
      cares: careExpenses,
      cpamReimbursements,
      mutualReimbursements,
      bankTransfers,
      allLines: lines,
      batches,
    });
  }, [
    amountCents,
    bankTransfers,
    batches,
    careExpenses,
    cpamReimbursements,
    date,
    label,
    line,
    lines,
    mutualReimbursements,
  ]);

  const paymentReferenceMatches = useMemo(() => {
    if (!line || line.proofType !== 'paiement_soin') {
      return [];
    }
    return matchPaymentToReferenceActs({
      line: {
        proofType: line.proofType,
        date: toStorageDate(date) || line.date,
        amountCents: amountCents ?? line.amountCents,
        beneficiaryId: line.beneficiaryId ?? activeBeneficiaryId,
      },
      batches,
    });
  }, [activeBeneficiaryId, amountCents, batches, date, line]);

  const careTagLabelsById = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const care of careExpenses) {
      map[care.id] = resolveTagLabels(tagVocabulary, care.tags);
    }
    return map;
  }, [careExpenses, tagVocabulary]);

  const queueContext = useMemo<QueuePriorityContext>(
    () => ({
      cares: careExpenses,
      allLines: lines,
      cpamReimbursements,
      mutualReimbursements,
      bankTransfers,
      batches,
      beneficiaryId: activeBeneficiaryId,
      careTagLabelsById,
    }),
    [
      activeBeneficiaryId,
      bankTransfers,
      batches,
      careExpenses,
      careTagLabelsById,
      cpamReimbursements,
      lines,
      mutualReimbursements,
    ],
  );

  const progress = useMemo(
    () => (line ? batchValidationProgress(lines, line, queueContext) : null),
    [line, lines, queueContext],
  );

  const linePriority = useMemo(
    () => (line ? classifyLineQueuePriority(line, queueContext) : null),
    [line, queueContext],
  );

  const lineBeneficiaryName = useMemo(() => {
    const targetId = line?.beneficiaryId ?? activeBeneficiaryId;
    const found = beneficiaries.find((item) => item.id === targetId);
    return found ? beneficiaryDisplayName(found) : undefined;
  }, [activeBeneficiaryId, beneficiaries, line?.beneficiaryId]);

  const retenueMatch = useMemo(() => {
    if (!line || line.proofType !== 'releve_cpam') {
      return null;
    }
    const editedLine = {
      ...line,
      date: toStorageDate(date) || undefined,
      amountCents: amountCents ?? line.amountCents,
      label: label || line.label,
      reference: reference || undefined,
    };
    return matchRetenueToCares({
      line: editedLine,
      cares: careExpenses,
      allLines: lines,
      cpamReimbursements,
      beneficiaryId: line.beneficiaryId ?? activeBeneficiaryId,
      beneficiaryName: lineBeneficiaryName,
      careTagLabelsById,
    });
  }, [
    activeBeneficiaryId,
    amountCents,
    careExpenses,
    careTagLabelsById,
    cpamReimbursements,
    date,
    label,
    line,
    lineBeneficiaryName,
    lines,
    reference,
  ]);

  const retenueUnlinkedSiblings = useMemo(() => {
    if (!line || line.proofType !== 'releve_cpam') {
      return [];
    }
    const editedLine = {
      ...line,
      reference: reference || undefined,
    };
    return findSiblingLinesByReference(editedLine, lines).filter(
      (item) => !item.careExpenseId && item.validationStatus !== 'ignoree',
    );
  }, [line, lines, reference]);

  const retenueNetPreviewByCareId = useMemo(() => {
    const map: Record<string, number | undefined> = {};
    if (!line || !retenueMatch || retenueMatch.matches.length === 0) {
      return map;
    }
    const editedLine = {
      ...line,
      date: toStorageDate(date) || retenueMatch.keys.actDate,
      amountCents: amountCents ?? line.amountCents,
      label: label || line.label,
      reference: reference || undefined,
    };
    const attaching = [editedLine, ...retenueUnlinkedSiblings];
    for (const care of retenueMatch.matches) {
      map[care.id] = previewCpamNetAmountCents({
        careExpenseId: care.id,
        existingLines: lines,
        attaching,
        existingReimbursement: cpamReimbursements.find(
          (item) => item.careExpenseId === care.id,
        ),
      });
    }
    return map;
  }, [
    amountCents,
    cpamReimbursements,
    date,
    label,
    line,
    lines,
    reference,
    retenueMatch,
    retenueUnlinkedSiblings,
  ]);

  const hasDuplicate = duplicates.length > 0;
  const duplicateSummary = duplicates
    .slice(0, 3)
    .map(describeDuplicateMatch)
    .join(' · ');
  const cpamIncompleteNotice = useMemo(() => {
    if (!line || line.proofType !== 'releve_cpam') {
      return undefined;
    }
    const batch = batches.find((item) => item.id === line.batchId);
    if (batch?.cpamIncompleteNotice) {
      return batch.cpamIncompleteNotice;
    }
    return assessImportedCpamBatch({
      rows: lines.filter((item) => item.batchId === line.batchId),
      paymentTotals: batch?.paymentTotals,
    }).notice;
  }, [batches, line, lines]);

  const createsCareOnValidate = line
    ? shouldCreateCareOnValidate(line.proofType)
    : false;
  const isVirement = line?.proofType === 'virement_banque';
  const isCpamLine = line?.proofType === 'releve_cpam';
  const isMutuelleLine = line?.proofType === 'releve_mutuelle';
  const isInformationLine = line ? isCpamInformationLine(line) : false;
  const isDestinataireLine = line ? isCpamDestinatairePayment(line) : false;
  const isCurrentInformation = Boolean(
    line && (isCpamInformationLine(line) || isCpamDestinatairePayment(line)),
  );
  const showCpamPaymentDateField = Boolean(
    line && isCpamLine && cpamPaymentDateRequired(line),
  );
  const parsedCpamPaymentDate = parseDateInput(paymentDate);
  const cpamDates =
    line && isCpamLine
      ? datesForCpamLine({
          line: {
            ...line,
            date: toStorageDate(date) || line.date,
            paymentDate:
              parsedCpamPaymentDate.status === 'ok'
                ? parsedCpamPaymentDate.iso
                : line.paymentDate,
          },
          bankTransfers,
          pendingBankLines: lines,
        })
      : line && isVirement
        ? { bankCreditDate: toStorageDate(date) || line.date }
        : {};
  const cpamCalculation =
    line && isCpamLine
      ? buildCpamLotCalculation({
          line,
          allLines: lines,
          batches,
        })
      : null;
  const principalAmountLabel = line ? cpamPrincipalAmountLabel(line) : null;
  const dateFieldLabel = validationDateFieldLabel({
    isVirement: Boolean(isVirement),
    isCpam: Boolean(isCpamLine),
    isMutuelle: Boolean(isMutuelleLine),
    hasMutuellePaymentDate: Boolean(line?.paymentDate || paymentDate),
  });
  const hasMoreInBatch = line
    ? nextPendingValidationInBatch(lines, line.batchId, line.id, queueContext) !=
      null
    : false;
  const lowConfidenceMessage =
    line?.bankClassification && line.bankClassification !== 'libelle'
      ? BANK_CLASSIFICATION_LABELS[line.bankClassification]
      : undefined;
  const missingAmount =
    Boolean(line) &&
    isMissingExtractedAmount(amountCents) &&
    cpamPrincipalAmountLabel(line!) == null;
  const missingCpamPaymentDate =
    showCpamPaymentDateField && parsedCpamPaymentDate.status === 'empty';
  const lotLabel =
    progress && progress.total > 1
      ? ` · lot ${progress.current}/${progress.total}`
      : '';
  const subtitle = validationScreenSubtitle({
    createsCareOnValidate,
    isVirement: Boolean(isVirement),
    isInformationLine,
    isDestinataireLine,
    isCpamLine: Boolean(isCpamLine),
    isMutuelleLine: Boolean(isMutuelleLine),
  });

  return {
    store,
    line,
    lines,
    batches,
    tagVocabulary,
    careExpenses,
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers,
    partialImportMessage,
    importNoticeText,
    progress,
    linePriority,
    queueContext,
    date,
    setDate,
    paymentDate,
    setPaymentDate,
    amount,
    setAmount,
    label,
    setLabel,
    reference,
    setReference,
    category,
    setCategory,
    tagIds,
    setTagIds,
    softTagSuggestions,
    selectedTagLabels,
    amountCents,
    duplicates,
    hasDuplicate,
    duplicateSummary,
    bankSuggestions,
    paymentReferenceMatches,
    retenueMatch,
    retenueUnlinkedSiblings,
    retenueNetPreviewByCareId,
    cpamIncompleteNotice,
    createsCareOnValidate,
    isVirement: Boolean(isVirement),
    isCpamLine: Boolean(isCpamLine),
    isMutuelleLine: Boolean(isMutuelleLine),
    isInformationLine,
    isDestinataireLine,
    isCurrentInformation,
    showCpamPaymentDateField,
    parsedCpamPaymentDate,
    cpamDates,
    cpamCalculation,
    principalAmountLabel,
    dateFieldLabel,
    hasMoreInBatch,
    lowConfidenceMessage,
    missingAmount,
    missingCpamPaymentDate,
    lotLabel,
    subtitle,
    sourceLabel: line ? validationSourceLabel(line.ocrSource) : 'native',
    categoryOptions: CARE_EXPENSE_CATEGORY_OPTIONS,
  };
}
