import { centsToEuroLabel } from '@/domain/resteACharge';
import type {
  CareExpense,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';

export type CareAmountTone = 'paid' | 'announced' | 'missing';

export type CareAmountDisplay = {
  /** Libellé court pour la colonne montant. */
  text: string;
  tone: CareAmountTone;
};

/**
 * Montant utile à l’UI : payé si connu, sinon versés CPAM/mutuelle annoncés,
 * sinon libellé explicite (évite un trompeur « 0,00 € »).
 */
export function careAmountDisplay(
  care: CareExpense,
  cpam?: CpamReimbursement | null,
  mutual?: MutualReimbursement | null,
): CareAmountDisplay {
  if (care.amountPaidCents > 0) {
    return {
      text: centsToEuroLabel(care.amountPaidCents),
      tone: 'paid',
    };
  }

  const cpamCents =
    cpam && cpam.status !== 'absent' && cpam.amountCents > 0
      ? cpam.amountCents
      : 0;
  const mutualCents =
    mutual && mutual.status !== 'absent' && mutual.amountCents > 0
      ? mutual.amountCents
      : 0;

  if (cpamCents > 0 || mutualCents > 0) {
    const parts: string[] = [];
    if (cpamCents > 0) {
      parts.push(`CPAM ${centsToEuroLabel(cpamCents)}`);
    }
    if (mutualCents > 0) {
      parts.push(`Mut. ${centsToEuroLabel(mutualCents)}`);
    }
    return {
      text: `versé annoncé · ${parts.join(' + ')}`,
      tone: 'announced',
    };
  }

  return {
    text: 'montant payé non renseigné',
    tone: 'missing',
  };
}
