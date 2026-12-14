import type {
  BankTransfer,
  CareExpense,
  CareReconciliation,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';

export function centsToEuroLabel(cents: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
  }).format(cents / 100);
}

/**
 * Reste à charge = montant payé - parts CPAM/mutuelle déjà reçues ou attendues.
 * Les virements bancaires servent de preuve de réception, pas de double soustraction.
 */
export function computeRemainingChargeCents(
  amountPaidCents: number,
  cpamAmountCents = 0,
  mutualAmountCents = 0,
): number {
  return Math.max(0, amountPaidCents - cpamAmountCents - mutualAmountCents);
}

export function reconcileCareExpense(input: {
  careExpense: CareExpense;
  cpam?: CpamReimbursement;
  mutual?: MutualReimbursement;
  transfers: BankTransfer[];
}): CareReconciliation {
  const { careExpense, cpam, mutual, transfers } = input;
  const linkedIds = new Set<string>();

  if (cpam) {
    linkedIds.add(cpam.id);
  }
  if (mutual) {
    linkedIds.add(mutual.id);
  }

  const linkedTransfers = transfers.filter((transfer) =>
    transfer.linkedReimbursementIds.some((id) => linkedIds.has(id)),
  );

  const cpamCents =
    cpam && cpam.status !== 'absent' ? cpam.amountCents : 0;
  const mutualCents =
    mutual && mutual.status !== 'absent' ? mutual.amountCents : 0;

  return {
    careExpense,
    cpam,
    mutual,
    linkedTransfers,
    remainingChargeCents: computeRemainingChargeCents(
      careExpense.amountPaidCents,
      cpamCents,
      mutualCents,
    ),
  };
}
