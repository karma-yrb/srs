/**
 * Suggestions de rattachement d’un virement CPAM reçu.
 * Priorité : total de versement Ameli enregistré (montant égal, crédit le
 * jour du versement ou jusqu’à 10 jours après), puis lignes / totaux
 * d’opération, puis heuristique
 * sur un soin déjà saisi, puis libellé / type probable.
 * Jamais d’auto-lien : validation humaine. Anti multi-lien si déjà rattaché.
 */

import { careJourneyPresence, type CareMatchContext } from '@/domain/rapprochement/matchCare';
import { groupLinesByReference } from '@/domain/cpam/cpamMatching';
import {
  isCpamDestinatairePayment,
  isCpamInformationLine,
} from '@/domain/cpam/cpamLineRole';
import type {
  CpamPaymentTotal,
  ExtractedLine,
  ProofBatch,
} from '@/types/preuve';
import type {
  BankTransfer,
  CareExpense,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';
import {
  CPAM_CREDIT_WINDOW_DAYS,
  formatDisplayDate,
  isOnOrAfterWithinDays,
} from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';

export type BankTransferSuggestionKind =
  | 'cpam_line'
  | 'cpam_total'
  | 'cpam_ecart'
  | 'mutuelle_line'
  | 'mutuelle_total'
  | 'mutuelle_unmatched'
  | 'care_heuristic'
  | 'label';

/** Rang d’affichage : les pistes faibles sont repliées. */
export type SuggestionProbability = 'forte' | 'moyenne' | 'faible';

export const SUGGESTION_PROBABILITY_LABELS: Record<
  SuggestionProbability,
  string
> = {
  forte: 'Très probable',
  moyenne: 'Probable',
  faible: 'Piste faible',
};

export type BankTransferSuggestion = {
  kind: BankTransferSuggestionKind;
  title: string;
  detail: string;
  careIds: string[];
  reimbursementIds: string[];
  suggestedLabel?: string;
  suggestedSource?: 'cpam' | 'mutuelle';
  /** false : écart à vérifier, aucun rattachement. Défaut : confirmation requise. */
  confirmable?: boolean;
  /** Lot Ameli associé, pour afficher dates et détail de calcul. */
  lotDate?: string;
  lotAmountCents?: number;
  probability?: SuggestionProbability;
};

export type AmeliLotBankMatchStatus = 'en_attente' | 'a_confirmer' | 'ecart';

export type AmeliLotBankMatch = {
  date: string;
  amountCents: number;
  status: AmeliLotBankMatchStatus;
  bankDate?: string;
  bankAmountCents?: number;
};

const AMOUNT_TOLERANCE_CENTS = 50;

function amountClose(a: number, b: number, tolerance = 0): boolean {
  return Math.abs(a - b) <= tolerance;
}

/**
 * Crédit le jour du versement Ameli ou jusqu’à 10 jours calendaires après.
 * Un crédit antérieur, ou après le 10e jour, est hors suggestion.
 * Une date absente ne passe pas la fenêtre.
 */
function bankDateOnOrAfterLot(
  bankDate: string | undefined,
  lotDate: string,
  maxDays = CPAM_CREDIT_WINDOW_DAYS,
): boolean {
  return isOnOrAfterWithinDays(bankDate, lotDate, maxDays);
}

/** Un versement à 0,00 € n’attend pas de crédit bancaire. */
function lotExpectsBankCredit(amountCents: number): boolean {
  return amountCents !== 0;
}

function addPaymentLot(
  lots: CpamPaymentTotal[],
  seen: Set<string>,
  date?: string,
  amountCents?: number,
  includeZero = false,
) {
  if (!date || amountCents == null || !Number.isFinite(amountCents)) {
    return;
  }
  if (!includeZero && !lotExpectsBankCredit(amountCents)) {
    return;
  }
  const key = `${date}:${amountCents}`;
  if (seen.has(key)) {
    return;
  }
  seen.add(key);
  lots.push({ date, amountCents });
}

/** Totaux de versement Ameli enregistrés (lot d’import, puis lignes). */
export function collectAmeliPaymentLots(input: {
  batches?: ProofBatch[];
  allLines: ExtractedLine[];
  beneficiaryId?: string;
  /** Inclure les versements à 0,00 € (présence du lot, pas l’attente d’un crédit). */
  includeZero?: boolean;
}): CpamPaymentTotal[] {
  const lots: CpamPaymentTotal[] = [];
  const seen = new Set<string>();
  const includeZero = input.includeZero === true;
  const beneficiaryBatchIds = new Set<string>();

  if (input.beneficiaryId) {
    for (const line of input.allLines) {
      if (
        line.proofType === 'releve_cpam' &&
        line.beneficiaryId === input.beneficiaryId
      ) {
        beneficiaryBatchIds.add(line.batchId);
      }
    }
  }

  for (const batch of input.batches ?? []) {
    if (batch.proofType !== 'releve_cpam') {
      continue;
    }
    if (
      input.beneficiaryId &&
      beneficiaryBatchIds.size > 0 &&
      !beneficiaryBatchIds.has(batch.id)
    ) {
      continue;
    }
    for (const total of batch.paymentTotals ?? []) {
      addPaymentLot(lots, seen, total.date, total.amountCents, includeZero);
    }
  }

  for (const line of input.allLines) {
    if (line.proofType !== 'releve_cpam') {
      continue;
    }
    if (line.validationStatus === 'ignoree') {
      continue;
    }
    if (
      input.beneficiaryId &&
      line.beneficiaryId &&
      line.beneficiaryId !== input.beneficiaryId
    ) {
      continue;
    }
    addPaymentLot(
      lots,
      seen,
      line.paymentDate,
      line.paymentTotalCents,
      includeZero,
    );
  }

  return lots.sort((a, b) => a.date.localeCompare(b.date));
}

function nearbyLotsForCredit(
  lots: CpamPaymentTotal[],
  bankDate: string | undefined,
): CpamPaymentTotal[] {
  return lots.filter((lot) => bankDateOnOrAfterLot(bankDate, lot.date));
}

function unmatchedReimbursementsForTotal(
  unmatched: CpamReimbursement[],
  amountCents: number,
): CpamReimbursement[] {
  return unmatched.filter((item) => item.amountCents === amountCents);
}

/**
 * État de chaque lot Ameli face aux crédits bancaires connus.
 * Sans crédit égal : en attente. Montant différent proche : écart.
 * Un montant égal reste à confirmer, jamais rattaché tout seul.
 */
export function matchAmeliLotsToBankCredits(input: {
  batches?: ProofBatch[];
  allLines: ExtractedLine[];
  beneficiaryId?: string;
  bankCredits: { date?: string; amountCents?: number | null }[];
}): AmeliLotBankMatch[] {
  const lots = collectAmeliPaymentLots(input);
  const credits = input.bankCredits.filter(
    (credit) =>
      credit.amountCents != null && Number.isFinite(credit.amountCents),
  );

  return lots.map((lot) => {
    const exact = credits.find(
      (credit) =>
        credit.amountCents === lot.amountCents &&
        bankDateOnOrAfterLot(credit.date, lot.date),
    );
    if (exact) {
      return {
        date: lot.date,
        amountCents: lot.amountCents,
        status: 'a_confirmer' as const,
        bankDate: exact.date,
        bankAmountCents: exact.amountCents ?? undefined,
      };
    }

    const nearbyDifferent = credits.find(
      (credit) =>
        credit.amountCents !== lot.amountCents &&
        bankDateOnOrAfterLot(credit.date, lot.date),
    );
    if (nearbyDifferent) {
      return {
        date: lot.date,
        amountCents: lot.amountCents,
        status: 'ecart' as const,
        bankDate: nearbyDifferent.date,
        bankAmountCents: nearbyDifferent.amountCents ?? undefined,
      };
    }

    return {
      date: lot.date,
      amountCents: lot.amountCents,
      status: 'en_attente' as const,
    };
  });
}

function linkedReimbursementIds(transfers: BankTransfer[]): Set<string> {
  const ids = new Set<string>();
  for (const transfer of transfers) {
    for (const id of transfer.linkedReimbursementIds) {
      ids.add(id);
    }
  }
  return ids;
}

function careAlreadyHasTransfer(
  care: CareExpense,
  context: CareMatchContext,
): boolean {
  return careJourneyPresence(care, context).virement;
}

function caresForBeneficiary(
  cares: CareExpense[],
  beneficiaryId?: string,
): CareExpense[] {
  if (!beneficiaryId) {
    return cares;
  }
  return cares.filter((care) => care.beneficiaryId === beneficiaryId);
}

/** Montants CPAM plausibles (taux + participation) — heuristique, pas une certitude. */
export function plausibleCpamRefundCents(care: CareExpense): number[] {
  const paid = care.amountPaidCents;
  if (paid <= 0) {
    return [];
  }
  const rates = care.category === 'pharmacie' ? [0.65, 0.7] : [0.7, 0.65, 0.6];
  const values = new Set<number>();
  for (const rate of rates) {
    const gross = Math.round(paid * rate);
    values.add(gross);
    values.add(Math.max(0, gross - 100));
  }
  return [...values];
}

function unmatchedCpamReimbursements(input: {
  reimbursements: CpamReimbursement[];
  cares: CareExpense[];
  transfers: BankTransfer[];
  transferDate?: string;
}): CpamReimbursement[] {
  const careIds = new Set(input.cares.map((care) => care.id));
  const already = linkedReimbursementIds(input.transfers);
  return input.reimbursements.filter((item) => {
    if (!careIds.has(item.careExpenseId)) {
      return false;
    }
    if (already.has(item.id)) {
      return false;
    }
    if (!lotExpectsBankCredit(item.amountCents)) {
      return false;
    }
    return bankDateOnOrAfterLot(input.transferDate, item.paymentDate ?? '');
  });
}

function unmatchedMutualReimbursements(input: {
  reimbursements: MutualReimbursement[];
  cares: CareExpense[];
  transfers: BankTransfer[];
  transferDate?: string;
}): MutualReimbursement[] {
  const careIds = new Set(input.cares.map((care) => care.id));
  const already = linkedReimbursementIds(input.transfers);
  return input.reimbursements.filter((item) => {
    if (!careIds.has(item.careExpenseId)) {
      return false;
    }
    if (already.has(item.id)) {
      return false;
    }
    if (!lotExpectsBankCredit(item.amountCents)) {
      return false;
    }
    return bankDateOnOrAfterLot(input.transferDate, item.paymentDate ?? '');
  });
}

function unmatchedCpamLines(input: {
  lines: ExtractedLine[];
  beneficiaryId?: string;
  transferDate?: string;
}): ExtractedLine[] {
  return input.lines.filter((line) => {
    if (line.proofType !== 'releve_cpam') {
      return false;
    }
    if (
      line.validationStatus === 'ignoree' ||
      line.validationStatus === 'a_valider'
    ) {
      return false;
    }
    if (
      input.beneficiaryId &&
      line.beneficiaryId &&
      line.beneficiaryId !== input.beneficiaryId
    ) {
      return false;
    }
    if (line.amountCents == null || line.amountCents <= 0) {
      return false;
    }
    if (
      line.paymentTotalCents != null &&
      !lotExpectsBankCredit(line.paymentTotalCents)
    ) {
      return false;
    }
    if (isCpamInformationLine(line) || isCpamDestinatairePayment(line)) {
      return false;
    }
    const referenceDate = line.paymentDate;
    return referenceDate
      ? bankDateOnOrAfterLot(input.transferDate, referenceDate)
      : false;
  });
}

function subsetSumsTo(
  items: { id: string; amountCents: number }[],
  target: number,
  maxSize: number,
): string[][] {
  const found: string[][] = [];
  const n = items.length;
  const limit = Math.min(n, 12);

  function walk(start: number, picked: number[], sum: number) {
    if (picked.length >= 2 && amountClose(sum, target)) {
      found.push(picked.map((index) => items[index].id));
      return;
    }
    if (picked.length >= maxSize || found.length >= 3) {
      return;
    }
    for (let i = start; i < limit; i += 1) {
      walk(i + 1, [...picked, i], sum + items[i].amountCents);
    }
  }

  walk(0, [], 0);
  return found;
}

type BankTransferMatchInput = {
  line: ExtractedLine;
  cares: CareExpense[];
  cpamReimbursements: CpamReimbursement[];
  mutualReimbursements?: MutualReimbursement[];
  bankTransfers: BankTransfer[];
  allLines: ExtractedLine[];
  batches?: ProofBatch[];
};

/** Pistes visibles d’emblée : tout sauf les faibles, ou la meilleure s’il n’y a que ça. */
export function splitSuggestionsForDisplay<T extends { probability?: string }>(
  suggestions: T[],
): { visible: T[]; folded: T[] } {
  const strong = suggestions.filter((item) => item.probability !== 'faible');
  if (strong.length > 0) {
    return {
      visible: strong,
      folded: suggestions.filter((item) => item.probability === 'faible'),
    };
  }
  return { visible: suggestions.slice(0, 1), folded: suggestions.slice(1) };
}

const PROBABILITY_RANK: Record<SuggestionProbability, number> = {
  forte: 0,
  moyenne: 1,
  faible: 2,
};

function defaultProbability(
  suggestion: BankTransferSuggestion,
): SuggestionProbability {
  switch (suggestion.kind) {
    case 'cpam_line':
    case 'mutuelle_line':
      return 'forte';
    case 'cpam_total':
      return suggestion.lotDate ? 'forte' : 'moyenne';
    case 'cpam_ecart':
    case 'mutuelle_total':
      return 'moyenne';
    default:
      return 'faible';
  }
}

/** Classe les suggestions : très probables d’abord, ordre d’origine conservé. */
export function rankBankTransferSuggestions(
  suggestions: BankTransferSuggestion[],
): BankTransferSuggestion[] {
  return suggestions
    .map((item, index) => ({
      item: {
        ...item,
        probability: item.probability ?? defaultProbability(item),
      },
      index,
    }))
    .sort(
      (a, b) =>
        PROBABILITY_RANK[a.item.probability] -
          PROBABILITY_RANK[b.item.probability] || a.index - b.index,
    )
    .map((entry) => entry.item);
}

/**
 * Crédit identifié comme mutuelle (libellé bancaire) : on ne cherche que des
 * remboursements mutuelle, seuls ou regroupés à la même date de virement.
 * Sans correspondance : « virement mutuelle non rattaché », jamais un lot CPAM.
 */
function suggestMutuelleTransferMatches(
  input: BankTransferMatchInput,
  amount: number,
): BankTransferSuggestion[] {
  const cares = caresForBeneficiary(input.cares, input.line.beneficiaryId);
  const context: CareMatchContext = {
    cpamReimbursements: input.cpamReimbursements,
    mutualReimbursements: input.mutualReimbursements ?? [],
    bankTransfers: input.bankTransfers,
    allLines: input.allLines,
  };
  const unmatched = unmatchedMutualReimbursements({
    reimbursements: input.mutualReimbursements ?? [],
    cares,
    transfers: input.bankTransfers,
    transferDate: input.line.date,
  }).filter((item) => {
    const care = cares.find((entry) => entry.id === item.careExpenseId);
    return care ? !careAlreadyHasTransfer(care, context) : false;
  });
  const careLabel = (careId: string) =>
    cares.find((entry) => entry.id === careId)?.label;
  const suggestions: BankTransferSuggestion[] = [];
  const lotParents = new Map(
    input.allLines
      .filter(
        (line) =>
          line.proofType === 'releve_mutuelle' &&
          line.mutualLotRole === 'parent' &&
          line.mutualLotId,
      )
      .map((line) => [line.mutualLotId as string, line]),
  );
  const unmatchedLots = new Map<string, MutualReimbursement[]>();
  const unmatchedSingles: MutualReimbursement[] = [];
  for (const item of unmatched) {
    if (item.mutualLotId && lotParents.has(item.mutualLotId)) {
      const list = unmatchedLots.get(item.mutualLotId) ?? [];
      list.push(item);
      unmatchedLots.set(item.mutualLotId, list);
    } else {
      unmatchedSingles.push(item);
    }
  }

  for (const [lotId, items] of unmatchedLots) {
    const parent = lotParents.get(lotId);
    const lotAmount = parent?.amountCents;
    if (lotAmount == null || !amountClose(lotAmount, amount)) {
      continue;
    }
    const paymentDate = parent?.paymentDate ?? items[0]?.paymentDate;
    suggestions.push({
      kind: 'mutuelle_total',
      title: `Lot mutuelle · ${centsToEuroLabel(lotAmount)}`,
      detail: [
        paymentDate ? `versé le ${formatDisplayDate(paymentDate)}` : undefined,
        'crédit rattaché au total du lot, pas à chaque soin',
        'suggestion, confirmation requise',
      ]
        .filter(Boolean)
        .join(' · '),
      careIds: [...new Set(items.map((item) => item.careExpenseId))],
      reimbursementIds: items.map((item) => item.id),
      suggestedLabel: 'Virement mutuelle',
      suggestedSource: 'mutuelle',
      confirmable: true,
      probability: 'forte',
      lotDate: paymentDate,
      lotAmountCents: lotAmount,
    });
  }

  for (const item of unmatchedSingles) {
    if (!amountClose(item.amountCents, amount)) {
      continue;
    }
    suggestions.push({
      kind: 'mutuelle_line',
      title: `Remboursement mutuelle · ${centsToEuroLabel(item.amountCents)}`,
      detail: [
        careLabel(item.careExpenseId),
        item.paymentDate
          ? `versé le ${formatDisplayDate(item.paymentDate)}`
          : undefined,
        'même montant',
      ]
        .filter(Boolean)
        .join(' · '),
      careIds: [item.careExpenseId],
      reimbursementIds: [item.id],
      suggestedLabel: 'Virement mutuelle',
      suggestedSource: 'mutuelle',
      confirmable: true,
      probability: 'forte',
    });
  }

  const byPaymentDate = new Map<string, MutualReimbursement[]>();
  for (const item of unmatchedSingles) {
    if (!item.paymentDate) {
      continue;
    }
    const list = byPaymentDate.get(item.paymentDate) ?? [];
    list.push(item);
    byPaymentDate.set(item.paymentDate, list);
  }
  for (const [paymentDate, items] of byPaymentDate) {
    const combos = subsetSumsTo(
      items.map((item) => ({ id: item.id, amountCents: item.amountCents })),
      amount,
      6,
    );
    for (const ids of combos) {
      const parts = items.filter((item) => ids.includes(item.id));
      suggestions.push({
        kind: 'mutuelle_total',
        title: `${parts.length} remboursements mutuelle · ${centsToEuroLabel(amount)}`,
        detail: [
          `versés le ${formatDisplayDate(paymentDate)}`,
          parts.map((item) => centsToEuroLabel(item.amountCents)).join(' + '),
        ].join(' · '),
        careIds: [...new Set(parts.map((item) => item.careExpenseId))],
        reimbursementIds: ids,
        suggestedLabel: 'Virement mutuelle',
        suggestedSource: 'mutuelle',
        confirmable: true,
        probability: parts.length === items.length ? 'forte' : 'moyenne',
      });
    }
  }

  if (suggestions.length === 0) {
    suggestions.push({
      kind: 'mutuelle_unmatched',
      title: 'Virement mutuelle non rattaché',
      detail:
        'Aucun remboursement mutuelle enregistré à ce montant. Validez-le tel quel (il reste à classer) ou importez d’abord le relevé mutuelle.',
      careIds: [],
      reimbursementIds: [],
      suggestedLabel: 'Virement mutuelle',
      suggestedSource: 'mutuelle',
      confirmable: true,
      probability: 'faible',
    });
  }
  return rankBankTransferSuggestions(suggestions);
}

export function suggestBankTransferMatches(
  input: BankTransferMatchInput,
): BankTransferSuggestion[] {
  const amount = input.line.amountCents;
  if (input.line.proofType !== 'virement_banque' || amount == null) {
    return [];
  }
  if (amount <= 0) {
    return [];
  }
  if (input.line.bankSource === 'mutuelle') {
    return suggestMutuelleTransferMatches(input, amount);
  }
  return rankBankTransferSuggestions(suggestCpamTransferMatches(input, amount));
}

function suggestCpamTransferMatches(
  input: BankTransferMatchInput,
  amount: number,
): BankTransferSuggestion[] {
  const cares = caresForBeneficiary(input.cares, input.line.beneficiaryId);
  const context: CareMatchContext = {
    cpamReimbursements: input.cpamReimbursements,
    mutualReimbursements: input.mutualReimbursements ?? [],
    bankTransfers: input.bankTransfers,
    allLines: input.allLines,
  };

  const suggestions: BankTransferSuggestion[] = [];
  const paymentLots = collectAmeliPaymentLots({
    batches: input.batches,
    allLines: input.allLines,
    beneficiaryId: input.line.beneficiaryId,
  });
  const recordedLots = collectAmeliPaymentLots({
    batches: input.batches,
    allLines: input.allLines,
    beneficiaryId: input.line.beneficiaryId,
    includeZero: true,
  });

  if (recordedLots.length > 0) {
    const nearbyLots = nearbyLotsForCredit(paymentLots, input.line.date);
    const exactLots = nearbyLots.filter((lot) =>
      amountClose(lot.amountCents, amount),
    );
    const unmatchedForLot = unmatchedCpamReimbursements({
      reimbursements: input.cpamReimbursements,
      cares,
      transfers: input.bankTransfers,
      transferDate: input.line.date,
    }).filter((item) => {
      const care = cares.find((entry) => entry.id === item.careExpenseId);
      return care ? !careAlreadyHasTransfer(care, context) : false;
    });

    for (const lot of exactLots) {
      const matchingReimbursements = unmatchedReimbursementsForTotal(
        unmatchedForLot,
        lot.amountCents,
      );
      const single =
        matchingReimbursements.length === 1
          ? matchingReimbursements[0]
          : undefined;
      suggestions.push({
        kind: 'cpam_total',
        title: `Total de versement Ameli · ${centsToEuroLabel(lot.amountCents)}`,
        detail: [
          formatDisplayDate(lot.date),
          'montant identique au total du lot',
          'crédit le jour du versement ou jusqu’à 10 jours après',
          'suggestion, confirmation requise',
        ].join(' · '),
        careIds: single ? [single.careExpenseId] : [],
        reimbursementIds: single ? [single.id] : [],
        confirmable: true,
        lotDate: lot.date,
        lotAmountCents: lot.amountCents,
      });
    }

    if (exactLots.length === 0) {
      for (const lot of nearbyLots) {
        suggestions.push({
          kind: 'cpam_ecart',
          title: `Écart à vérifier · total Ameli ${centsToEuroLabel(lot.amountCents)}`,
          detail: [
            formatDisplayDate(lot.date),
            `crédit ${centsToEuroLabel(amount)}`,
            'montant différent du total de versement',
            'aucun rattachement',
          ].join(' · '),
          careIds: [],
          reimbursementIds: [],
          confirmable: false,
          lotDate: lot.date,
          lotAmountCents: lot.amountCents,
        });
      }
    }

    if (suggestions.length > 0) {
      const seenLots = new Set<string>();
      return suggestions.filter((item) => {
        const key = `${item.kind}|${item.title}|${item.detail}`;
        if (seenLots.has(key)) {
          return false;
        }
        seenLots.add(key);
        return true;
      });
    }
    // Lots enregistrés, aucun crédit proche : ne pas retomber sur la ligne d’acte.
  } else {
    const unmatched = unmatchedCpamReimbursements({
      reimbursements: input.cpamReimbursements,
      cares,
      transfers: input.bankTransfers,
      transferDate: input.line.date,
    }).filter((item) => {
      const care = cares.find((entry) => entry.id === item.careExpenseId);
      return care ? !careAlreadyHasTransfer(care, context) : false;
    });

    for (const item of unmatched) {
      if (!amountClose(item.amountCents, amount)) {
        continue;
      }
      const care = cares.find((entry) => entry.id === item.careExpenseId);
      suggestions.push({
        kind: 'cpam_line',
        title: `Relevé CPAM · ${centsToEuroLabel(item.amountCents)}`,
        detail: [
          care?.label,
          item.paymentDate ? formatDisplayDate(item.paymentDate) : undefined,
          'montant identique, date proche',
        ]
          .filter(Boolean)
          .join(' · '),
        careIds: [item.careExpenseId],
        reimbursementIds: [item.id],
      });
    }

    const cpamLines = unmatchedCpamLines({
      lines: input.allLines,
      beneficiaryId: input.line.beneficiaryId,
      transferDate: input.line.date,
    });

    for (const cpamLine of cpamLines) {
      if (
        cpamLine.amountCents == null ||
        !amountClose(cpamLine.amountCents, amount)
      ) {
        continue;
      }
      if (
        cpamLine.careExpenseId &&
        suggestions.some((item) =>
          item.careIds.includes(cpamLine.careExpenseId!),
        )
      ) {
        continue;
      }
      const care = cpamLine.careExpenseId
        ? cares.find((entry) => entry.id === cpamLine.careExpenseId)
        : undefined;
      if (care && careAlreadyHasTransfer(care, context)) {
        continue;
      }
      suggestions.push({
        kind: 'cpam_line',
        title: `Ligne relevé CPAM · ${centsToEuroLabel(cpamLine.amountCents)}`,
        detail: [
          cpamLine.label,
          cpamLine.date ? formatDisplayDate(cpamLine.date) : undefined,
          'montant identique',
        ]
          .filter(Boolean)
          .join(' · '),
        careIds: care ? [care.id] : [],
        reimbursementIds: [],
      });
    }

    const groups = groupLinesByReference(
      input.allLines.filter(
        (line) =>
          line.proofType === 'releve_cpam' &&
          !isCpamInformationLine(line) &&
          !isCpamDestinatairePayment(line),
      ),
    );
    for (const group of groups) {
      const total =
        group.positiveVersedCents > 0
          ? group.positiveVersedCents
          : group.totalVersedCents;
      if (total <= 0 || !amountClose(total, amount)) {
        continue;
      }
      const groupReference =
        group.lines.find((item) => item.paymentDate)?.paymentDate ?? group.date;
      if (
        !groupReference ||
        !bankDateOnOrAfterLot(input.line.date, groupReference)
      ) {
        continue;
      }
      const careIds = [
        ...new Set(
          group.lines
            .map((line) => line.careExpenseId)
            .filter((id): id is string => Boolean(id)),
        ),
      ].filter((careId) => {
        const care = cares.find((entry) => entry.id === careId);
        return care ? !careAlreadyHasTransfer(care, context) : false;
      });
      suggestions.push({
        kind: 'cpam_total',
        title: `Total opération CPAM · ${centsToEuroLabel(total)}`,
        detail: `${group.summaryLabel} · ${group.lines.length} ligne(s) · un virement peut regrouper plusieurs actes`,
        careIds,
        reimbursementIds: unmatched
          .filter((item) => careIds.includes(item.careExpenseId))
          .map((item) => item.id),
      });
    }

    const comboIds = subsetSumsTo(
      unmatched.map((item) => ({ id: item.id, amountCents: item.amountCents })),
      amount,
      4,
    );
    for (const ids of comboIds) {
      const parts = unmatched.filter((item) => ids.includes(item.id));
      const careIds = [...new Set(parts.map((item) => item.careExpenseId))];
      suggestions.push({
        kind: 'cpam_total',
        title: `Total de ${parts.length} lignes CPAM · ${centsToEuroLabel(amount)}`,
        detail: `${parts
          .map((item) => centsToEuroLabel(item.amountCents))
          .join(' + ')} · suggestion, pas de lien automatique`,
        careIds,
        reimbursementIds: ids,
      });
    }
  }

  if (suggestions.length === 0 && recordedLots.length === 0) {
    for (const care of cares) {
      if (careAlreadyHasTransfer(care, context)) {
        continue;
      }
      const expected = plausibleCpamRefundCents(care);
      const hit = expected.find((value) =>
        amountClose(value, amount, AMOUNT_TOLERANCE_CENTS),
      );
      if (hit == null) {
        continue;
      }
      if (!bankDateOnOrAfterLot(input.line.date, care.careDate)) {
        continue;
      }
      suggestions.push({
        kind: 'care_heuristic',
        title: `Soin déjà saisi · ${care.label}`,
        detail: `Payé ${centsToEuroLabel(care.amountPaidCents)} → CPAM plausible ${centsToEuroLabel(hit)} (taux / participation, pas une certitude)`,
        careIds: [care.id],
        reimbursementIds: [],
      });
    }
  }

  const looksMutuelle = /mutuel/i.test(
    `${input.line.label ?? ''} ${input.line.reference ?? ''}`,
  );
  const hasCpamSuggestion = suggestions.some(
    (item) =>
      item.kind === 'cpam_line' ||
      item.kind === 'cpam_total' ||
      item.kind === 'cpam_ecart' ||
      item.kind === 'care_heuristic',
  );
  if (looksMutuelle || (!hasCpamSuggestion && recordedLots.length === 0)) {
    const unmatchedMutual = unmatchedMutualReimbursements({
      reimbursements: input.mutualReimbursements ?? [],
      cares,
      transfers: input.bankTransfers,
      transferDate: input.line.date,
    }).filter((item) => {
      const care = cares.find((entry) => entry.id === item.careExpenseId);
      return care ? !careAlreadyHasTransfer(care, context) : false;
    });

    for (const item of unmatchedMutual) {
      if (!amountClose(item.amountCents, amount)) {
        continue;
      }
      const care = cares.find((entry) => entry.id === item.careExpenseId);
      suggestions.push({
        kind: 'mutuelle_line',
        title: `Relevé mutuelle · ${centsToEuroLabel(item.amountCents)}`,
        detail: [
          care?.label,
          item.paymentDate ? formatDisplayDate(item.paymentDate) : undefined,
          'montant identique, date du virement',
          'suggestion, confirmation requise',
        ]
          .filter(Boolean)
          .join(' · '),
        careIds: [item.careExpenseId],
        reimbursementIds: [],
        suggestedLabel: input.line.label?.trim() || 'Virement mutuelle',
        suggestedSource: 'mutuelle',
        confirmable: true,
      });
    }
  }

  if (suggestions.length === 0) {
    suggestions.push({
      kind: 'label',
      title: 'Libellé probable · Virement CPAM',
      detail:
        'Aucun relevé CPAM ni soin proche. Confirmez le type CPAM avant de rattacher plus tard.',
      careIds: [],
      reimbursementIds: [],
      suggestedLabel: input.line.label?.trim() || 'Virement CPAM',
      suggestedSource: 'cpam',
    });
  }

  const seen = new Set<string>();
  return suggestions.filter((item) => {
    const key = `${item.kind}|${item.title}|${item.careIds.join(',')}|${item.reimbursementIds.join(',')}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
