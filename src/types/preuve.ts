import type { EntityId } from '@/types/remboursement';

/** Types de preuves alignés sur le processus métier. */
export type ProofType =
  | 'paiement_soin'
  | 'releve_cpam'
  | 'releve_mutuelle'
  | 'virement_banque';

export type ProofImage = {
  id: EntityId;
  uri: string;
  fileName?: string;
};

export type ExtractedLineValidationStatus =
  | 'a_valider'
  | 'validee'
  | 'a_classer'
  | 'classee'
  | 'ignoree';

/**
 * Ligne extraite par OCR, corrigible avant enregistrement.
 * Les lignes non rattachées restent dans la file « à classer ».
 */
export type ExtractedLine = {
  id: EntityId;
  batchId: EntityId;
  proofType: ProofType;
  date?: string;
  amountCents?: number;
  label?: string;
  beneficiary?: string;
  reference?: string;
  rawText: string;
  confidence: number;
  validationStatus: ExtractedLineValidationStatus;
  careExpenseId?: EntityId;
  ocrSource: 'native' | 'fallback';
};

export type ProofBatch = {
  id: EntityId;
  proofType: ProofType;
  createdAt: string;
  images: ProofImage[];
  note?: string;
};

export const PROOF_TYPE_LABELS: Record<ProofType, string> = {
  paiement_soin: 'Paiement de soin',
  releve_cpam: 'Relevé CPAM',
  releve_mutuelle: 'Relevé mutuelle',
  virement_banque: 'Virement bancaire',
};

export const PROOF_TYPES: ProofType[] = [
  'paiement_soin',
  'releve_cpam',
  'releve_mutuelle',
  'virement_banque',
];
