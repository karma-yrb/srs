import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense } from '@/types/remboursement';

/** Montant payé porté par une preuve « paiement de soin ». */
export function paymentAmountCents(line: ExtractedLine): number | undefined {
  if (line.proofType !== 'paiement_soin') {
    return undefined;
  }
  if (line.amountCents == null || line.amountCents <= 0) {
    return undefined;
  }
  return line.amountCents;
}

/**
 * Si le soin n’a pas de montant payé, le reprend depuis les preuves
 * `paiement_soin` déjà liées (répare les créations/rattachements ratés).
 */
export function backfillAmountPaidFromPayments(
  care: CareExpense,
  lines: ExtractedLine[],
): CareExpense {
  if (care.amountPaidCents > 0) {
    return care;
  }
  const amounts = lines
    .filter((line) => line.careExpenseId === care.id)
    .map(paymentAmountCents)
    .filter((cents): cents is number => cents != null);
  if (amounts.length === 0) {
    return care;
  }
  return {
    ...care,
    amountPaidCents: Math.max(...amounts),
  };
}

export function backfillCareExpensesFromPayments(
  cares: CareExpense[],
  lines: ExtractedLine[],
): { cares: CareExpense[]; changed: boolean } {
  let changed = false;
  const next = cares.map((care) => {
    const repaired = backfillAmountPaidFromPayments(care, lines);
    if (repaired.amountPaidCents !== care.amountPaidCents) {
      changed = true;
    }
    return repaired;
  });
  return { cares: next, changed };
}
