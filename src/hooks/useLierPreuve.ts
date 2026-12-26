import { useMemo, useState } from 'react';
import { beneficiaryDisplayName } from '@/domain/beneficiaire/beneficiary';
import { previewCpamNetAmountCents } from '@/domain/cpam/cpamAttachedAmount';
import {
  findTagByLabel,
  resolveTagLabels,
  suggestTagLabelsFromLine,
} from '@/domain/soin/careTags';
import {
  findSiblingLinesByReference,
  groupLinesByReference,
} from '@/domain/cpam/cpamMatching';
import {
  isCpamDestinatairePayment,
  isCpamInformationLine,
} from '@/domain/cpam/cpamLineRole';
import { matchRetenueToCares } from '@/domain/cpam/cpamRetenueMatching';
import {
  linkableSiblingIds,
} from '@/domain/preuves/linkBatchNavigation';
import { sortCareSuggestionsByDateAndAmount } from '@/domain/preuves/manualEntry';
import {
  splitCareSuggestionsForDisplay,
  suggestCareMatchesDetailed,
} from '@/domain/rapprochement/matchCare';
import { suggestBankTransferMatches } from '@/domain/rapprochement/matchBankTransfer';
import {
  CARE_EXPENSE_CATEGORY_OPTIONS,
  normalizeCareExpenseCategory,
  suggestCareExpenseCategory,
} from '@/domain/soin/careExpenseCategory';
import {
  classifyLineQueuePriority,
  type QueuePriorityContext,
} from '@/domain/preuves/queuePriority';
import {
  batchValidationProgress,
  nextPendingValidationInBatch,
} from '@/domain/preuves/validationQueue';
import { firstSearchParam } from '@/utils/searchParam';
import { useProofStore } from '@/state/ProofStore';
import type { CareExpenseCategory } from '@/types/remboursement';

function parsePipeParam(raw: string | string[] | undefined): string[] {
  const value = firstSearchParam(raw);
  if (!value) {
    return [];
  }
  return value
    .split('|')
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * État et calculs de l’écran de rattachement.
 * Confirmations, persistance et navigation restent dans l’écran.
 */
export function useLierPreuve(params: {
  lineId: string;
  category?: string | string[];
  careCategory?: string | string[];
  tags?: string | string[];
  tagIds?: string | string[];
}) {
  const store = useProofStore();
  const {
    lines,
    batches,
    beneficiaries,
    activeBeneficiaryId,
    activeCareExpenses,
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers,
    tagVocabulary,
  } = store;

  const line = useMemo(
    () => lines.find((item) => item.id === params.lineId),
    [params.lineId, lines],
  );

  const paramTagLabels = useMemo(
    () => parsePipeParam(params.tags),
    [params.tags],
  );
  const paramTagIds = useMemo(
    () => parsePipeParam(params.tagIds),
    [params.tagIds],
  );
  const categoryFromParams = firstSearchParam(
    params.careCategory ?? params.category,
  );
  const initialCategory = normalizeCareExpenseCategory(
    categoryFromParams ??
      suggestCareExpenseCategory({
        natureCode: line?.natureCode,
        label: line?.label,
      }) ??
      'autre',
  );
  const [category, setCategory] =
    useState<CareExpenseCategory>(initialCategory);
  const [tagIds, setTagIds] = useState(() => {
    const ids: string[] = [...paramTagIds];
    for (const label of paramTagLabels) {
      const found = findTagByLabel(tagVocabulary, label);
      if (found && !ids.includes(found.id)) {
        ids.push(found.id);
      }
    }
    return ids;
  });
  const softTagSuggestions = useMemo(
    () =>
      suggestTagLabelsFromLine({
        natureCode: line?.natureCode,
        label: line?.label,
      }),
    [line?.label, line?.natureCode],
  );

  const selectedTagLabels = useMemo(
    () => resolveTagLabels(tagVocabulary, tagIds),
    [tagIds, tagVocabulary],
  );

  const lineTagLabelsForMatch = useMemo(() => {
    const missing = paramTagLabels.filter(
      (label) => !findTagByLabel(tagVocabulary, label),
    );
    return [...new Set([...selectedTagLabels, ...missing, ...softTagSuggestions])];
  }, [paramTagLabels, selectedTagLabels, softTagSuggestions, tagVocabulary]);

  const careTagLabelsById = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const care of activeCareExpenses) {
      map[care.id] = resolveTagLabels(tagVocabulary, care.tags);
    }
    return map;
  }, [activeCareExpenses, tagVocabulary]);

  const bankSuggestions = useMemo(
    () =>
      line?.proofType === 'virement_banque'
        ? suggestBankTransferMatches({
            line,
            cares: activeCareExpenses,
            cpamReimbursements,
            mutualReimbursements,
            bankTransfers,
            allLines: lines,
            batches,
          })
        : [],
    [
      activeCareExpenses,
      bankTransfers,
      batches,
      cpamReimbursements,
      line,
      lines,
      mutualReimbursements,
    ],
  );

  const suggestions = useMemo(
    () =>
      line
        ? suggestCareMatchesDetailed(
            line,
            activeCareExpenses,
            cpamReimbursements,
            lines,
            mutualReimbursements,
            bankTransfers,
            {
              lineCategory: category,
              lineTagLabels: lineTagLabelsForMatch,
              careTagLabelsById,
            },
          )
        : [],
    [
      activeCareExpenses,
      bankTransfers,
      careTagLabelsById,
      category,
      cpamReimbursements,
      line,
      lineTagLabelsForMatch,
      lines,
      mutualReimbursements,
    ],
  );
  const splitSuggestions = useMemo(() => {
    const split = splitCareSuggestionsForDisplay(suggestions);
    return {
      visible: sortCareSuggestionsByDateAndAmount(split.visible),
      folded: sortCareSuggestionsByDateAndAmount(split.folded),
    };
  }, [suggestions]);

  const caresSorted = useMemo(
    () =>
      [...activeCareExpenses].sort((a, b) => {
        const dateCmp = a.careDate.localeCompare(b.careDate);
        if (dateCmp !== 0) {
          return dateCmp;
        }
        return a.amountPaidCents - b.amountPaidCents;
      }),
    [activeCareExpenses],
  );

  const siblings = useMemo(
    () =>
      line?.proofType === 'releve_cpam'
        ? findSiblingLinesByReference(line, lines)
        : [],
    [line, lines],
  );

  const batchLineIds = useMemo(
    () => (line ? linkableSiblingIds(line, siblings) : []),
    [line, siblings],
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
    return matchRetenueToCares({
      line,
      cares: activeCareExpenses,
      allLines: lines,
      cpamReimbursements,
      beneficiaryId: line.beneficiaryId ?? activeBeneficiaryId,
      beneficiaryName: lineBeneficiaryName,
      careTagLabelsById,
    });
  }, [
    activeBeneficiaryId,
    activeCareExpenses,
    careTagLabelsById,
    cpamReimbursements,
    line,
    lineBeneficiaryName,
    lines,
  ]);

  const retenueNetPreviewByCareId = useMemo(() => {
    const map: Record<string, number | undefined> = {};
    if (!line || !retenueMatch || retenueMatch.matches.length === 0) {
      return map;
    }
    const attaching =
      batchLineIds.length > 1
        ? lines.filter((item) => batchLineIds.includes(item.id))
        : [line];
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
  }, [batchLineIds, cpamReimbursements, line, lines, retenueMatch]);

  const refGroup = useMemo(() => {
    if (!line?.reference) {
      return null;
    }
    return (
      groupLinesByReference([line, ...siblings]).find(
        (group) =>
          group.matchingKey === line.reference ||
          group.lines.some((item) => item.id === line.id),
      ) ?? null
    );
  }, [line, siblings]);

  const queueContext = useMemo<QueuePriorityContext>(
    () => ({
      cares: activeCareExpenses,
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
      activeCareExpenses,
      bankTransfers,
      batches,
      careTagLabelsById,
      cpamReimbursements,
      lines,
      mutualReimbursements,
    ],
  );

  const linePriority = useMemo(
    () => (line ? classifyLineQueuePriority(line, queueContext) : null),
    [line, queueContext],
  );

  const progress = useMemo(
    () => (line ? batchValidationProgress(lines, line, queueContext) : null),
    [line, lines, queueContext],
  );

  const hasMoreInBatch = line
    ? nextPendingValidationInBatch(lines, line.batchId, line.id, queueContext) !=
      null
    : false;

  const canBatchLink = Boolean(refGroup && batchLineIds.length > 1);
  const informationLine = Boolean(
    line && (isCpamInformationLine(line) || isCpamDestinatairePayment(line)),
  );

  function createOptions(includeSiblingRefs?: boolean) {
    const fromSelection = resolveTagLabels(tagVocabulary, tagIds);
    const missing = paramTagLabels.filter(
      (label) => !findTagByLabel(tagVocabulary, label),
    );
    return {
      includeSiblingRefs,
      category,
      tagIds,
      tagLabels: [...fromSelection, ...missing],
    };
  }

  function applyCategoryIfNeeded(careId: string) {
    const care = activeCareExpenses.find((item) => item.id === careId);
    if (!care) {
      return;
    }
    const current = normalizeCareExpenseCategory(care.category);
    if (current === 'autre' && category !== 'autre') {
      store.updateCareExpense(careId, {
        category,
        tags: tagIds.length > 0 ? tagIds : care.tags,
      });
    } else if (tagIds.length > 0) {
      const merged = [...new Set([...(care.tags ?? []), ...tagIds])];
      if (merged.length !== (care.tags?.length ?? 0)) {
        store.updateCareExpense(careId, { tags: merged });
      }
    }
  }

  return {
    store,
    line,
    lines,
    batches,
    activeCareExpenses,
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers,
    tagVocabulary,
    category,
    setCategory,
    tagIds,
    setTagIds,
    softTagSuggestions,
    bankSuggestions,
    suggestions,
    splitSuggestions,
    retenueMatch,
    retenueNetPreviewByCareId,
    caresSorted,
    siblings,
    batchLineIds,
    refGroup,
    progress,
    linePriority,
    hasMoreInBatch,
    canBatchLink,
    informationLine,
    createOptions,
    applyCategoryIfNeeded,
    categoryOptions: CARE_EXPENSE_CATEGORY_OPTIONS,
  };
}
