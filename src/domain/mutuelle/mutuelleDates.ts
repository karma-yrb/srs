import type { ExtractedLine } from '@/types/preuve';

/**
 * Date utilisée pour rattacher une ligne mutuelle à un soin.
 * Nouveau modèle : Date des soins (`date`).
 * Ancien fichier à une seule colonne Date : cette date unique.
 */
export function mutuelleCareMatchDate(
  line: Pick<ExtractedLine, 'date'>,
): string | undefined {
  return line.date;
}

/**
 * Date utilisée pour le versement mutuelle et le rapprochement bancaire.
 * Nouveau modèle : Date du virement (`paymentDate`).
 * Ancien fichier : la date unique reste utilisable, sans inventer une seconde date.
 */
export function mutuellePaymentMatchDate(
  line: Pick<ExtractedLine, 'date' | 'paymentDate'>,
): string | undefined {
  return line.paymentDate ?? line.date;
}
