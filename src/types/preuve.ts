import type { EntityId } from '@/types/remboursement';

/** Types de preuves alignés sur le processus métier. */
export type ProofType =
  | 'paiement_soin'
  | 'releve_cpam'
  | 'releve_mutuelle'
  | 'virement_banque';

/** Provenance d’un lot — sans URI / octets persistés. */
export type ProofSourceKind = 'image' | 'excel' | 'pdf';

export type ExtractedLineValidationStatus =
  | 'a_valider'
  | 'validee'
  | 'a_classer'
  | 'classee'
  | 'ignoree';

export type LineExtractionSource = 'native' | 'fallback' | 'excel' | 'pdf';

/**
 * Ligne extraite (OCR, Excel ou PDF), corrigible avant enregistrement.
 * Après validation : date / montant / intitulé (+ type, lien, réf, id bénéficiaire).
 * `rawText` n’existe que pendant `a_valider` (aide à la correction), puis est purgé.
 */
export type ExtractedLine = {
  id: EntityId;
  batchId: EntityId;
  proofType: ProofType;
  date?: string;
  amountCents?: number;
  label?: string;
  /** Référence opérationnelle (réf CPAM liquidation, AM/MUT…) — pas de donnée nominative. */
  reference?: string;
  /**
   * Code nature CPAM (PH7, HD7, CS, FRT…) — classification de ligne.
   * La clé de rapprochement reste `reference` (même réf = même opération).
   */
  natureCode?: string;
  /** Profil bénéficiaire actif au moment de l’import / création. */
  beneficiaryId?: EntityId;
  /** Texte brut temporaire, purgé à la validation. */
  rawText?: string;
  confidence: number;
  validationStatus: ExtractedLineValidationStatus;
  careExpenseId?: EntityId;
  ocrSource: LineExtractionSource;
};

export type ProofBatch = {
  id: EntityId;
  proofType: ProofType;
  createdAt: string;
  /** image | excel | pdf — les octets / URI ne sont pas conservés après extraction. */
  sourceKind?: ProofSourceKind;
  sourceFileNames?: string[];
  note?: string;
};

/** Libellés alignés sur le parcours menu (CPAM / mutuelle restent séparés). */
export const PROOF_TYPE_LABELS: Record<ProofType, string> = {
  paiement_soin: 'Dépenses engagées',
  releve_cpam: 'Remboursements annoncés · CPAM',
  releve_mutuelle: 'Remboursements annoncés · Mutuelle',
  virement_banque: 'Virements reçus',
};

export const PROOF_TYPES: ProofType[] = [
  'paiement_soin',
  'releve_cpam',
  'releve_mutuelle',
  'virement_banque',
];
