import { centsToEuroLabel } from '@/utils/money';

export type RemainingChargeSummary = {
  /** True si au moins un soin a un montant payé connu. */
  known: boolean;
  cents: number | null;
  /** Libellé UI : jamais « 0,00 € » si aucun montant payé n’est connu. */
  text: string;
};

/**
 * Total reste à charge pour la Synthèse.
 * Les soins sans montant payé sont exclus du calcul ; s’il n’en reste
 * aucun, on n’affiche pas un 0,00 € trompeur.
 */
export function remainingChargeSummary(
  items: {
    careExpense: { amountPaidCents: number };
    remainingChargeCents: number;
  }[],
): RemainingChargeSummary {
  let cents = 0;
  let knownCount = 0;
  for (const item of items) {
    if (item.careExpense.amountPaidCents <= 0) {
      continue;
    }
    knownCount += 1;
    cents += item.remainingChargeCents;
  }
  if (knownCount === 0) {
    return { known: false, cents: null, text: 'non renseigné' };
  }
  return { known: true, cents, text: centsToEuroLabel(cents) };
}
