/**
 * Suggestions de rattachement d’un virement CPAM reçu.
 * Priorité : lignes / totaux du relevé CPAM déjà importé, puis heuristique
 * sur un soin déjà saisi, puis libellé / type probable.
 * Jamais d’auto-lien : validation humaine. Anti multi-lien si déjà rattaché.
 */

import { careJourneyPresence, type CareMatchContext } from '@/domain/matchCare';
import { groupLinesByReference } from '@/domain/cpamMatching';
import type { ExtractedLine } from '@/types/preuve';
import type {
  BankTransfer,
  CareExpense,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';
import { daysBetweenIso, formatDisplayDate } from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';

export type BankTransferSuggestionKind =
  | 'cpam_line'
  | 'cpam_total'
  | 'care_heuristic'
  | 'label';

export type BankTransferSuggestion = {
  kind: BankTransferSuggestionKind;
  title: string;
  detail: string;
  careIds: string[];
  reimbursementIds: string[];
  suggestedLabel?: string;
  suggestedSource?: 'cpam';
};

const DATE_NEAR_DAYS = 21;
const AMOUNT_TOLERANCE_CENTS = 50;

function amountClose(a: number, b: number, tolerance = 0): boolean {
  return Math.abs(a - b) <= tolerance;
}

function dateNear(a?: string, b?: string, maxDays = DATE_NEAR_DAYS): boolean {
  if (!a || !b) {
    return true;
  }
  const gap = daysBetweenIso(a, b);
  return gap != null && gap <= maxDays;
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
  const rates =
    care.category === 'pharmacie' ? [0.65, 0.7] : [0.7, 0.65, 0.6];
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
    return dateNear(input.transferDate, item.paymentDate);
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
    return dateNear(input.transferDate, line.date);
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

export function suggestBankTransferMatches(input: {
  line: ExtractedLine;
  cares: CareExpense[];
  cpamReimbursements: CpamReimbursement[];
  mutualReimbursements?: MutualReimbursement[];
  bankTransfers: BankTransfer[];
  allLines: ExtractedLine[];
}): BankTransferSuggestion[] {
  const amount = input.line.amountCents;
  if (input.line.proofType !== 'virement_banque' || amount == null) {
    return [];
  }

  const cares = caresForBeneficiary(input.cares, input.line.beneficiaryId);
  const context: CareMatchContext = {
    cpamReimbursements: input.cpamReimbursements,
    mutualReimbursements: input.mutualReimbursements ?? [],
    bankTransfers: input.bankTransfers,
    allLines: input.allLines,
  };

  const suggestions: BankTransferSuggestion[] = [];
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
    if (cpamLine.amountCents == null || !amountClose(cpamLine.amountCents, amount)) {
      continue;
    }
    if (
      cpamLine.careExpenseId &&
      suggestions.some((item) => item.careIds.includes(cpamLine.careExpenseId!))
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
    input.allLines.filter((line) => line.proofType === 'releve_cpam'),
  );
  for (const group of groups) {
    const total =
      group.positiveVersedCents > 0
        ? group.positiveVersedCents
        : group.totalVersedCents;
    if (total <= 0 || !amountClose(total, amount)) {
      continue;
    }
    if (!dateNear(input.line.date, group.date)) {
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

  if (suggestions.length === 0) {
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
      if (!dateNear(input.line.date, care.careDate, 45)) {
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
