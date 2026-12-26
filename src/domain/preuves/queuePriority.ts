/**
 * Tri par priorité de la file de validation et de rattachement :
 * 1. Un seul soin correspond déjà (date, nature, bénéficiaire, ou référence
 *    du même bloc, y compris une retenue immédiate dont la date vient de
 *    l’acte de la même référence). Confirmation humaine obligatoire.
 * 2. Suggestions presque certaines : un seul soin proposé, clés suffisantes.
 * 3. Plusieurs soins correspondent : la personne choisit.
 * 4. En dernier : date manquante, ou aucun soin trouvé. Recherche manuelle.
 *
 * Aucun lien n’est jamais appliqué ici : ce module classe seulement l’ordre
 * de présentation, sans toucher aux champs ni conserver de texte source.
 */

import {
  isCpamDestinatairePayment,
  isCpamInformationLine,
} from '@/domain/cpam/cpamLineRole';
import { matchingKeyFromReference } from '@/domain/cpam/cpamMatching';
import { normalizeNatureCode } from '@/domain/cpam/cpamNatureCodes';
import {
  isCpamPreleveeRetenue,
  isDeferredCpamRetenue,
  matchRetenueToCares,
} from '@/domain/cpam/cpamRetenueMatching';
import {
  isMutualLotParent,
  isZeroMutualLotCare,
} from '@/domain/mutuelle/mutualLotFields';
import { mutuelleCareMatchDate } from '@/domain/mutuelle/mutuelleDates';
import { suggestBankTransferMatches } from '@/domain/rapprochement/matchBankTransfer';
import {
  isComplementaryCareSuggestion,
  splitCareSuggestionsForDisplay,
  suggestCareMatchesDetailed,
  type CareMatchContext,
  type CareMatchSuggestion,
} from '@/domain/rapprochement/matchCare';
import { matchPaymentToReferenceActs } from '@/domain/rapprochement/matchPaymentReference';
import {
  normalizeCareExpenseCategory,
  suggestCareExpenseCategory,
} from '@/domain/soin/careExpenseCategory';
import { careMatchProximity } from '@/domain/soin/careLabelMatch';
import { suggestTagLabelsFromLine } from '@/domain/soin/careTags';
import type { ExtractedLine, ProofBatch } from '@/types/preuve';
import type {
  BankTransfer,
  CareExpense,
  CareExpenseCategory,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';
import { daysBetweenIso, isValidCalendarDate, toStorageDate } from '@/utils/date';

export type QueuePriorityTier = 1 | 2 | 3 | 4;

export type QueuePriorityReason =
  | 'unique_match'
  | 'near_certain'
  | 'multiple_matches'
  | 'no_match'
  | 'missing_date'
  | 'information';

export type QueuePriorityResult = {
  tier: QueuePriorityTier;
  /** Sous-ordre déterministe dans un même niveau (plus petit = plus tôt). */
  subRank: number;
  reason: QueuePriorityReason;
  /** Libellé court affiché sur les cartes et en-têtes. */
  label: string;
  /** Date ISO effective utilisée pour le tri (inclut la date reprise d’une même réf). */
  resolvedDate?: string;
  /** Score indicatif pour départager les suggestions au sein du niveau 2. */
  suggestionScore: number;
  /** Nombre de soins correspondants ou proposés. */
  matchCount: number;
};

export type QueuePriorityContext = {
  cares: CareExpense[];
  allLines: ExtractedLine[];
  cpamReimbursements?: CpamReimbursement[];
  mutualReimbursements?: MutualReimbursement[];
  bankTransfers?: BankTransfer[];
  batches?: ProofBatch[];
  beneficiaryId?: string;
  careTagLabelsById?: Record<string, string[]>;
};

export type QueuePriorityBadge = {
  label: string;
  tone: 'success' | 'default' | 'cpam' | 'warning';
};

function validIsoDate(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  const iso = toStorageDate(value);
  return iso && isValidCalendarDate(iso) ? iso : undefined;
}

function resolveNonRetenueDate(
  line: ExtractedLine,
  allLines: ExtractedLine[],
): { date?: string; fromSameRef: boolean } {
  const direct = validIsoDate(
    line.proofType === 'releve_mutuelle'
      ? mutuelleCareMatchDate(line)
      : line.date,
  );
  if (direct) {
    return { date: direct, fromSameRef: false };
  }
  if (line.proofType !== 'releve_cpam') {
    return { date: undefined, fromSameRef: false };
  }
  const refKey = matchingKeyFromReference(line.reference);
  if (!refKey) {
    return { date: undefined, fromSameRef: false };
  }
  for (const item of allLines) {
    if (
      item.id === line.id ||
      item.proofType !== 'releve_cpam' ||
      item.validationStatus === 'ignoree' ||
      isDeferredCpamRetenue(item)
    ) {
      continue;
    }
    if (matchingKeyFromReference(item.reference) !== refKey) {
      continue;
    }
    const siblingDate = validIsoDate(item.date);
    if (siblingDate) {
      return { date: siblingDate, fromSameRef: true };
    }
  }
  return { date: undefined, fromSameRef: false };
}

function caresAlreadyLinkedToSameRef(input: {
  line: ExtractedLine;
  scopedCares: CareExpense[];
  allLines: ExtractedLine[];
  cpamReimbursements: CpamReimbursement[];
  matchContext: CareMatchContext;
}): CareExpense[] {
  const { line } = input;
  if (line.proofType !== 'releve_cpam' && line.proofType !== 'paiement_soin') {
    return [];
  }
  const refKey = matchingKeyFromReference(line.reference);
  if (!refKey) {
    return [];
  }

  const careIds = new Set<string>();
  for (const item of input.allLines) {
    if (
      item.id === line.id ||
      item.proofType !== 'releve_cpam' ||
      !item.careExpenseId ||
      item.validationStatus === 'ignoree' ||
      isDeferredCpamRetenue(item)
    ) {
      continue;
    }
    if (matchingKeyFromReference(item.reference) === refKey) {
      careIds.add(item.careExpenseId);
    }
  }
  for (const cpam of input.cpamReimbursements) {
    if (matchingKeyFromReference(cpam.reference) === refKey) {
      careIds.add(cpam.careExpenseId);
    }
  }
  for (const care of input.scopedCares) {
    if (
      care.notes &&
      (care.notes.includes(refKey) ||
        care.notes.includes(refKey.replace('-', ' ')))
    ) {
      careIds.add(care.id);
    }
  }

  const matched = input.scopedCares.filter((care) => careIds.has(care.id));
  if (line.proofType === 'paiement_soin') {
    return matched.filter((care) =>
      isComplementaryCareSuggestion(line, care, input.matchContext),
    );
  }
  return matched;
}

function inferredLineCategory(line: ExtractedLine): CareExpenseCategory {
  const code = normalizeNatureCode(line.natureCode);
  if (code === 'B') {
    return 'analyse';
  }
  if (code === 'CNP' || code === 'CNPMCS') {
    return 'specialiste';
  }
  return normalizeCareExpenseCategory(
    suggestCareExpenseCategory({
      natureCode: line.natureCode,
      label: line.label,
    }) ?? 'autre',
  );
}

function suggestionHasNatureKey(
  suggestion: CareMatchSuggestion,
  line: ExtractedLine,
  lineCategory: CareExpenseCategory,
  lineTagLabels: string[],
  careTagLabelsById: Record<string, string[]> | undefined,
): boolean {
  const proximity = careMatchProximity({
    lineLabel: line.label,
    natureCode: line.natureCode,
    lineCategory,
    lineTagLabels,
    care: suggestion.care,
    careTagLabels: careTagLabelsById?.[suggestion.care.id] ?? [],
  });
  if (proximity === 'strong') {
    return true;
  }
  return suggestion.reasons.some(
    (reason) =>
      reason === 'catégorie / spécialité alignée' ||
      reason === 'soin pharmacie' ||
      reason === 'soin consultation',
  );
}

function suggestionHasAmountKey(
  suggestion: CareMatchSuggestion,
  line: ExtractedLine,
): boolean {
  if (
    suggestion.reasons.includes('même montant ligne') ||
    suggestion.detail?.amountBand === 'exact' ||
    suggestion.detail?.amountBand === 'tight' ||
    suggestion.detail?.amountBand === 'close'
  ) {
    return true;
  }
  if (
    line.paidCents != null &&
    line.paidCents > 0 &&
    suggestion.care.amountPaidCents === line.paidCents
  ) {
    return true;
  }
  return (
    line.amountCents != null &&
    line.amountCents > 0 &&
    suggestion.care.amountPaidCents === line.amountCents
  );
}

function suggestionHasRefKey(suggestion: CareMatchSuggestion): boolean {
  return suggestion.reasons.some(
    (reason) =>
      reason.startsWith('réf ') ||
      reason.includes('réf déjà') ||
      reason.includes('notes du soin'),
  );
}

function suggestionHasMeaningfulKey(
  suggestion: CareMatchSuggestion,
  line: ExtractedLine,
  resolvedDate: string,
  lineCategory: CareExpenseCategory,
  lineTagLabels: string[],
  careTagLabelsById: Record<string, string[]> | undefined,
): boolean {
  if (suggestionHasRefKey(suggestion)) {
    return true;
  }
  const gap = daysBetweenIso(resolvedDate, suggestion.care.careDate);
  if (gap === 0) {
    return true;
  }
  if (
    suggestionHasNatureKey(
      suggestion,
      line,
      lineCategory,
      lineTagLabels,
      careTagLabelsById,
    )
  ) {
    return true;
  }
  return suggestionHasAmountKey(suggestion, line);
}

function suggestionHasSufficientKeys(
  suggestion: CareMatchSuggestion,
  line: ExtractedLine,
  resolvedDate: string,
  lineCategory: CareExpenseCategory,
  lineTagLabels: string[],
  careTagLabelsById: Record<string, string[]> | undefined,
): boolean {
  if (suggestionHasRefKey(suggestion)) {
    return true;
  }

  const gap = daysBetweenIso(resolvedDate, suggestion.care.careDate);
  const hasSameDate = gap === 0;
  const hasCloseDate = gap != null && gap <= 5;
  const hasNature = suggestionHasNatureKey(
    suggestion,
    line,
    lineCategory,
    lineTagLabels,
    careTagLabelsById,
  );
  const hasAmount = suggestionHasAmountKey(suggestion, line);

  if (hasSameDate && (hasNature || hasAmount)) {
    return true;
  }
  if (hasCloseDate && hasNature && (hasAmount || suggestion.score >= 6)) {
    return true;
  }
  if (hasCloseDate && hasAmount && suggestion.score >= 6) {
    return true;
  }
  return false;
}

/**
 * Classe une ligne de la file de validation ou de rattachement dans l’un des
 * quatre niveaux de priorité métier (1 → 4), sans jamais créer de lien.
 */
export function classifyLineQueuePriority(
  line: ExtractedLine,
  context: QueuePriorityContext,
): QueuePriorityResult {
  if (isCpamInformationLine(line) || isCpamDestinatairePayment(line)) {
    return {
      tier: 4,
      subRank: 2,
      reason: 'information',
      label: 'Pour information',
      resolvedDate: validIsoDate(line.date),
      suggestionScore: 0,
      matchCount: 0,
    };
  }

  const cpamReimbursements = context.cpamReimbursements ?? [];
  const mutualReimbursements = context.mutualReimbursements ?? [];
  const bankTransfers = context.bankTransfers ?? [];
  const batches = context.batches ?? [];
  const beneficiaryId = line.beneficiaryId ?? context.beneficiaryId;
  const scopedCares = beneficiaryId
    ? context.cares.filter((care) => care.beneficiaryId === beneficiaryId)
    : context.cares;

  // 1. Retenues CPAM prélevées (immédiates et différées) : rapprochement déterministe.
  if (isCpamPreleveeRetenue(line)) {
    const match = matchRetenueToCares({
      line,
      cares: context.cares,
      allLines: context.allLines,
      cpamReimbursements,
      beneficiaryId,
      careTagLabelsById: context.careTagLabelsById,
    });
    if (match) {
      if (match.status === 'unique') {
        return {
          tier: 1,
          subRank: match.keys.actDateFromSameRef ? 1 : 0,
          reason: 'unique_match',
          label: '1 soin trouvé',
          resolvedDate: match.keys.actDate,
          suggestionScore: 100,
          matchCount: 1,
        };
      }
      if (match.status === 'ambiguous') {
        return {
          tier: 3,
          subRank: 0,
          reason: 'multiple_matches',
          label: `${match.matches.length} soins possibles`,
          resolvedDate: match.keys.actDate,
          suggestionScore: 0,
          matchCount: match.matches.length,
        };
      }
      if (match.status === 'missing_date') {
        return {
          tier: 4,
          subRank: 1,
          reason: 'missing_date',
          label: 'Date manquante',
          resolvedDate: undefined,
          suggestionScore: 0,
          matchCount: 0,
        };
      }
      return {
        tier: 4,
        subRank: 0,
        reason: 'no_match',
        label: 'Aucun soin trouvé',
        resolvedDate: match.keys.actDate,
        suggestionScore: 0,
        matchCount: 0,
      };
    }
  }

  const matchContext: CareMatchContext = {
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers,
    allLines: context.allLines,
    careTagLabelsById: context.careTagLabelsById,
  };

  // 2. Même référence de bloc déjà rattachée à un soin (CPAM / paiement avec réf).
  const resolved = resolveNonRetenueDate(line, context.allLines);
  const byRef = caresAlreadyLinkedToSameRef({
    line,
    scopedCares,
    allLines: context.allLines,
    cpamReimbursements,
    matchContext,
  });
  if (byRef.length === 1) {
    return {
      tier: 1,
      subRank: resolved.fromSameRef ? 1 : 0,
      reason: 'unique_match',
      label: '1 soin trouvé',
      resolvedDate: resolved.date,
      suggestionScore: 100,
      matchCount: 1,
    };
  }
  if (byRef.length > 1) {
    return {
      tier: 3,
      subRank: 0,
      reason: 'multiple_matches',
      label: `${byRef.length} soins possibles`,
      resolvedDate: resolved.date,
      suggestionScore: 0,
      matchCount: byRef.length,
    };
  }

  // 3. Virements bancaires.
  if (line.proofType === 'virement_banque') {
    if (!resolved.date) {
      return {
        tier: 4,
        subRank: 1,
        reason: 'missing_date',
        label: 'Date manquante',
        resolvedDate: undefined,
        suggestionScore: 0,
        matchCount: 0,
      };
    }
    const effectiveBankLine: ExtractedLine = {
      ...line,
      date: resolved.date,
      ...(beneficiaryId ? { beneficiaryId } : {}),
    };
    const bankSuggestions = suggestBankTransferMatches({
      line: effectiveBankLine,
      cares: context.cares,
      cpamReimbursements,
      mutualReimbursements,
      bankTransfers,
      allLines: context.allLines,
      batches,
    }).filter(
      (item) =>
        item.confirmable !== false &&
        item.kind !== 'cpam_ecart' &&
        item.kind !== 'label' &&
        item.kind !== 'mutuelle_unmatched' &&
        item.probability !== 'faible',
    );

    if (bankSuggestions.length === 1) {
      return {
        tier: 2,
        subRank: 0,
        reason: 'near_certain',
        label: 'Suggestion forte',
        resolvedDate: resolved.date,
        suggestionScore: bankSuggestions[0].probability === 'forte' ? 10 : 6,
        matchCount: 1,
      };
    }
    if (bankSuggestions.length > 1) {
      return {
        tier: 3,
        subRank: 0,
        reason: 'multiple_matches',
        label: `${bankSuggestions.length} pistes possibles`,
        resolvedDate: resolved.date,
        suggestionScore: 0,
        matchCount: bankSuggestions.length,
      };
    }
    return {
      tier: 4,
      subRank: 0,
      reason: 'no_match',
      label: 'Aucun soin trouvé',
      resolvedDate: resolved.date,
      suggestionScore: 0,
      matchCount: 0,
    };
  }

  // 4. Autres preuves (acte CPAM, mutuelle, paiement) : date obligatoire pour sortir du niveau 4.
  if (isMutualLotParent(line) || isZeroMutualLotCare(line)) {
    return {
      tier: 4,
      subRank: resolved.date ? 0 : 1,
      reason: resolved.date ? 'no_match' : 'missing_date',
      label: resolved.date ? 'Aucun soin trouvé' : 'Date manquante',
      resolvedDate: resolved.date,
      suggestionScore: 0,
      matchCount: 0,
    };
  }

  if (!resolved.date) {
    return {
      tier: 4,
      subRank: 1,
      reason: 'missing_date',
      label: 'Date manquante',
      resolvedDate: undefined,
      suggestionScore: 0,
      matchCount: 0,
    };
  }

  const effectiveLine: ExtractedLine = {
    ...line,
    date: resolved.date,
    ...(beneficiaryId ? { beneficiaryId } : {}),
  };
  const lineCategory = inferredLineCategory(effectiveLine);
  const lineTagLabels = suggestTagLabelsFromLine({
    natureCode: effectiveLine.natureCode,
    label: effectiveLine.label,
  });

  const suggestions = suggestCareMatchesDetailed(
    effectiveLine,
    context.cares,
    cpamReimbursements,
    context.allLines,
    mutualReimbursements,
    bankTransfers,
    {
      lineCategory,
      lineTagLabels,
      careTagLabelsById: context.careTagLabelsById,
    },
  );

  // Niveau 1 : correspondance exacte (même date + nature alignée + bénéficiaire).
  const exactDateNatureMatches = suggestions.filter((item) => {
    if (toStorageDate(item.care.careDate) !== resolved.date) {
      return false;
    }
    const proximity = careMatchProximity({
      lineLabel: effectiveLine.label,
      natureCode: effectiveLine.natureCode,
      lineCategory,
      lineTagLabels,
      care: item.care,
      careTagLabels: context.careTagLabelsById?.[item.care.id] ?? [],
    });
    return proximity === 'strong';
  });

  if (exactDateNatureMatches.length === 1) {
    return {
      tier: 1,
      subRank: resolved.fromSameRef ? 1 : 0,
      reason: 'unique_match',
      label: '1 soin trouvé',
      resolvedDate: resolved.date,
      suggestionScore: exactDateNatureMatches[0].score,
      matchCount: 1,
    };
  }
  if (exactDateNatureMatches.length > 1) {
    return {
      tier: 3,
      subRank: 0,
      reason: 'multiple_matches',
      label: `${exactDateNatureMatches.length} soins possibles`,
      resolvedDate: resolved.date,
      suggestionScore: exactDateNatureMatches[0].score,
      matchCount: exactDateNatureMatches.length,
    };
  }

  // Niveaux 2 et 3 à partir des suggestions visibles.
  const { visible } = splitCareSuggestionsForDisplay(suggestions);
  if (visible.length === 1) {
    const best = visible[0];
    if (
      suggestionHasSufficientKeys(
        best,
        effectiveLine,
        resolved.date,
        lineCategory,
        lineTagLabels,
        context.careTagLabelsById,
      )
    ) {
      return {
        tier: 2,
        subRank: 0,
        reason: 'near_certain',
        label: 'Suggestion forte',
        resolvedDate: resolved.date,
        suggestionScore: best.score,
        matchCount: 1,
      };
    }
  } else if (visible.length > 1) {
    const meaningful = visible.filter((item) =>
      suggestionHasMeaningfulKey(
        item,
        effectiveLine,
        resolved.date!,
        lineCategory,
        lineTagLabels,
        context.careTagLabelsById,
      ),
    );
    if (meaningful.length > 1) {
      return {
        tier: 3,
        subRank: 0,
        reason: 'multiple_matches',
        label: `${meaningful.length} soins possibles`,
        resolvedDate: resolved.date,
        suggestionScore: meaningful[0].score,
        matchCount: meaningful.length,
      };
    }
    if (
      meaningful.length === 1 &&
      suggestionHasSufficientKeys(
        meaningful[0],
        effectiveLine,
        resolved.date,
        lineCategory,
        lineTagLabels,
        context.careTagLabelsById,
      )
    ) {
      return {
        tier: 2,
        subRank: 0,
        reason: 'near_certain',
        label: 'Suggestion forte',
        resolvedDate: resolved.date,
        suggestionScore: meaningful[0].score,
        matchCount: 1,
      };
    }
  }

  // Paiement : acte CPAM « réglé au destinataire » très probable si aucun soin existant.
  if (effectiveLine.proofType === 'paiement_soin' && batches.length > 0) {
    const strongRefActs = matchPaymentToReferenceActs({
      line: effectiveLine,
      batches,
    }).filter((item) => item.probability === 'forte');
    if (strongRefActs.length === 1) {
      return {
        tier: 2,
        subRank: 1,
        reason: 'near_certain',
        label: 'Suggestion forte',
        resolvedDate: resolved.date,
        suggestionScore: 8,
        matchCount: 1,
      };
    }
    if (strongRefActs.length > 1) {
      return {
        tier: 3,
        subRank: 1,
        reason: 'multiple_matches',
        label: `${strongRefActs.length} actes possibles`,
        resolvedDate: resolved.date,
        suggestionScore: 0,
        matchCount: strongRefActs.length,
      };
    }
  }

  return {
    tier: 4,
    subRank: 0,
    reason: 'no_match',
    label: 'Aucun soin trouvé',
    resolvedDate: resolved.date,
    suggestionScore: 0,
    matchCount: 0,
  };
}

/**
 * Comparateur déterministe entre deux entrées classées :
 * priorité 1 → 4, sous-rang, score (niveau 2), date croissante, montant, ordre d’origine.
 */
export function compareQueuePriorityEntries(
  a: { priority: QueuePriorityResult; amountCents?: number; index: number },
  b: { priority: QueuePriorityResult; amountCents?: number; index: number },
): number {
  if (a.priority.tier !== b.priority.tier) {
    return a.priority.tier - b.priority.tier;
  }
  if (a.priority.subRank !== b.priority.subRank) {
    return a.priority.subRank - b.priority.subRank;
  }
  if (
    a.priority.tier === 2 &&
    a.priority.suggestionScore !== b.priority.suggestionScore
  ) {
    return b.priority.suggestionScore - a.priority.suggestionScore;
  }
  const dateA = a.priority.resolvedDate;
  const dateB = b.priority.resolvedDate;
  if (dateA && dateB && dateA !== dateB) {
    return dateA.localeCompare(dateB);
  }
  if (dateA && !dateB) {
    return -1;
  }
  if (!dateA && dateB) {
    return 1;
  }
  if (
    a.amountCents != null &&
    b.amountCents != null &&
    a.amountCents !== b.amountCents
  ) {
    return a.amountCents - b.amountCents;
  }
  return a.index - b.index;
}

/** Trie une liste de lignes par priorité de validation / rattachement (copie pure). */
export function sortLinesByQueuePriority(
  lines: ExtractedLine[],
  context: QueuePriorityContext,
): ExtractedLine[] {
  return lines
    .map((line, index) => ({
      line,
      priority: classifyLineQueuePriority(line, context),
      amountCents: line.amountCents,
      index,
    }))
    .sort(compareQueuePriorityEntries)
    .map((entry) => entry.line);
}

/** Meilleure priorité parmi les lignes d’un groupe (même réf CPAM). */
export function bestPriorityForLineGroup(
  groupLines: ExtractedLine[],
  context: QueuePriorityContext,
): QueuePriorityResult {
  const ranked = groupLines
    .map((line, index) => ({
      priority: classifyLineQueuePriority(line, context),
      amountCents: line.amountCents,
      index,
    }))
    .sort(compareQueuePriorityEntries);

  return (
    ranked[0]?.priority ?? {
      tier: 4,
      subRank: 1,
      reason: 'missing_date',
      label: 'Date manquante',
      suggestionScore: 0,
      matchCount: 0,
    }
  );
}

/** Libellé compact + teinte de badge pour les listes Preuves et les en-têtes. */
export function queuePriorityBadge(
  priority: QueuePriorityResult,
): QueuePriorityBadge {
  switch (priority.tier) {
    case 1:
      return { label: `1 · ${priority.label}`, tone: 'success' };
    case 2:
      return { label: `2 · ${priority.label}`, tone: 'default' };
    case 3:
      return { label: `3 · ${priority.label}`, tone: 'cpam' };
    case 4:
      return {
        label:
          priority.reason === 'information'
            ? priority.label
            : `4 · ${priority.label}`,
        tone: priority.reason === 'missing_date' ? 'warning' : 'default',
      };
  }
}

/** Phrase courte d’explication sur l’écran de validation / rattachement. */
export function queuePriorityHeaderHint(
  priority: QueuePriorityResult,
): string {
  switch (priority.tier) {
    case 1:
      return 'Priorité 1/4 · Un seul soin correspond déjà (confirmation requise)';
    case 2:
      return 'Priorité 2/4 · Suggestion presque certaine (1 soin proposé)';
    case 3:
      return `Priorité 3/4 · ${priority.label} (choix requis)`;
    case 4:
      if (priority.reason === 'missing_date') {
        return 'Priorité 4/4 · Date manquante (en dernier, recherche manuelle)';
      }
      if (priority.reason === 'information') {
        return 'Pour information';
      }
      return 'Priorité 4/4 · Aucun soin trouvé (en dernier, recherche manuelle)';
  }
}
