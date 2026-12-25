import {
  pickBankPersistedLineFields,
  pickCpamPersistedLineFields,
} from '@/domain/cpam/cpamPersistedFields';
import { pickMutualLotPersistedLineFields } from '@/domain/mutuelle/mutualLotFields';
import type { ExtractedLine, ProofType } from '@/types/preuve';

export type ValidationLinePatch = Partial<
  Pick<
    ExtractedLine,
    | 'proofType'
    | 'date'
    | 'amountCents'
    | 'label'
    | 'reference'
    | 'natureCode'
    | 'beneficiaryId'
    | 'careExpenseId'
    | 'validationStatus'
    | 'paymentDate'
  >
>;

/**
 * Import paiement / dépense engagée : Valider crée directement le soin.
 * Les autres types restent sur le flux valider → rattacher.
 */
export function shouldCreateCareOnValidate(proofType: ProofType): boolean {
  return proofType === 'paiement_soin';
}

/**
 * Applique le patch de validation et purge le texte source (minimisation).
 * Ne force pas le statut : l’appelant décide (`a_classer` vs `classee`).
 */
export function minimizeValidatedLine(
  line: ExtractedLine,
  patch?: ValidationLinePatch,
): ExtractedLine {
  // Ne pas écraser un champ existant avec `undefined` (ex. montant
  // non parsable dans le formulaire) — cause historique de soins à 0 €.
  const cleanedPatch = Object.fromEntries(
    Object.entries(patch ?? {}).filter(([, value]) => value !== undefined),
  ) as ValidationLinePatch;
  const merged: ExtractedLine = { ...line, ...cleanedPatch };
  const careExpenseId = Object.prototype.hasOwnProperty.call(
    cleanedPatch,
    'careExpenseId',
  )
    ? cleanedPatch.careExpenseId
    : merged.careExpenseId;

  return {
    id: merged.id,
    batchId: merged.batchId,
    proofType: merged.proofType,
    date: merged.date,
    amountCents: merged.amountCents,
    label: merged.label,
    reference: merged.reference,
    natureCode: merged.natureCode,
    beneficiaryId: merged.beneficiaryId,
    ...(merged.sourceDocumentId
      ? { sourceDocumentId: merged.sourceDocumentId }
      : {}),
    confidence: merged.confidence,
    careExpenseId,
    ocrSource: merged.ocrSource,
    validationStatus:
      cleanedPatch.validationStatus ??
      (careExpenseId ? 'classee' : 'a_classer'),
    ...pickCpamPersistedLineFields(merged),
    ...pickMutualLotPersistedLineFields(merged),
    ...(pickBankPersistedLineFields(merged).bankSource
      ? { bankSource: merged.bankSource }
      : {}),
  };
}
