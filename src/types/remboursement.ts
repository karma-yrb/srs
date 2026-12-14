/** Identifiants stables pour relier soin, CPAM, mutuelle et virement. */
export type EntityId = string;

export type CareBeneficiary = {
  id: EntityId;
  displayName: string;
};

/** Dépense de santé engagée (consultation, pharmacie, etc.). */
export type CareExpense = {
  id: EntityId;
  beneficiaryId: EntityId;
  label: string;
  practitioner?: string;
  careDate: string;
  amountPaidCents: number;
  notes?: string;
};

export type ReimbursementStatus = 'attendu' | 'recu' | 'partiel' | 'absent';

/** Remboursement annoncé / reçu côté Assurance Maladie (CPAM). */
export type CpamReimbursement = {
  id: EntityId;
  careExpenseId: EntityId;
  amountCents: number;
  paymentDate?: string;
  status: ReimbursementStatus;
  reference?: string;
};

/** Remboursement annoncé / reçu côté mutuelle. */
export type MutualReimbursement = {
  id: EntityId;
  careExpenseId: EntityId;
  insurerName: string;
  amountCents: number;
  paymentDate?: string;
  status: ReimbursementStatus;
  reference?: string;
};

/**
 * Virement bancaire réellement reçu.
 * Un virement peut regrouper plusieurs remboursements.
 */
export type BankTransfer = {
  id: EntityId;
  receivedAt: string;
  amountCents: number;
  label: string;
  source: 'cpam' | 'mutuelle' | 'autre' | 'inconnu';
  linkedReimbursementIds: EntityId[];
};

export type CareReconciliation = {
  careExpense: CareExpense;
  cpam?: CpamReimbursement;
  mutual?: MutualReimbursement;
  linkedTransfers: BankTransfer[];
  remainingChargeCents: number;
};
