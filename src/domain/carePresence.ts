import { centsToEuroLabel } from '@/utils/money';
import type { CareReconciliation } from '@/types/remboursement';

/** Étape du parcours affichée dans le détail d’un soin. */
export type CarePresenceStep = 'paye' | 'cpam' | 'mutuelle' | 'banque';

export type CarePresenceRow = {
  step: CarePresenceStep;
  label: string;
  present: boolean;
  detail: string;
};

/**
 * Présent / manquant pour le détail Synthèse :
 * payé, CPAM, mutuelle, banque.
 */
export function carePresenceRows(item: CareReconciliation): CarePresenceRow[] {
  const paid = item.careExpense.amountPaidCents > 0;
  const cpam =
    item.cpam && item.cpam.status !== 'absent' && item.cpam.amountCents > 0
      ? item.cpam
      : null;
  const mutual =
    item.mutual &&
    item.mutual.status !== 'absent' &&
    item.mutual.amountCents > 0
      ? item.mutual
      : null;
  const banks = item.linkedTransfers;

  return [
    {
      step: 'paye',
      label: 'Payé',
      present: paid,
      detail: paid
        ? centsToEuroLabel(item.careExpense.amountPaidCents)
        : 'manquant',
    },
    {
      step: 'cpam',
      label: 'CPAM',
      present: Boolean(cpam),
      detail: cpam
        ? `${centsToEuroLabel(cpam.amountCents)} · ${cpam.status}${
            cpam.reference ? ` · réf ${cpam.reference}` : ''
          }`
        : 'absent',
    },
    {
      step: 'mutuelle',
      label: 'Mutuelle',
      present: Boolean(mutual),
      detail: mutual
        ? `${centsToEuroLabel(mutual.amountCents)} · ${mutual.status}${
            mutual.reference ? ` · réf ${mutual.reference}` : ''
          }`
        : 'absente',
    },
    {
      step: 'banque',
      label: 'Banque',
      present: banks.length > 0,
      detail:
        banks.length > 0
          ? banks
              .map(
                (transfer) =>
                  `${centsToEuroLabel(transfer.amountCents)} · ${transfer.source}`,
              )
              .join(' · ')
          : 'aucun virement lié',
    },
  ];
}
