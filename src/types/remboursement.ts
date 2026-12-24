/** Identifiants stables pour relier soin, CPAM, mutuelle et virement. */
export type EntityId = string;

/** Profil bénéficiaire enregistrable (prénom / nom). */
export type CareBeneficiary = {
  id: EntityId;
  firstName: string;
  lastName: string;
};

/**
 * Timeline métier d'un soin :
 * paye → cpam_annonce → cpam_vire → mutuelle_annonce → mutuelle_vire → clos
 */
export type CareStatus =
  | 'paye'
  | 'cpam_annonce'
  | 'cpam_vire'
  | 'mutuelle_annonce'
  | 'mutuelle_vire'
  | 'clos';

/** Catégorie fermée d’un soin (Design B hybride). */
export type CareExpenseCategory =
  | 'pharmacie'
  | 'generaliste'
  | 'specialiste'
  | 'analyse'
  | 'imagerie'
  | 'autre';

/** Dépense de santé engagée (consultation, pharmacie, etc.). */
export type CareExpense = {
  id: EntityId;
  beneficiaryId: EntityId;
  label: string;
  practitioner?: string;
  careDate: string;
  amountPaidCents: number;
  status: CareStatus;
  notes?: string;
  /**
   * Catégorie fermée (Design B). Absente sur anciens snapshots → traiter comme `autre`.
   */
  category?: CareExpenseCategory;
  /** Ids de tags du dictionnaire foyer (`tagVocabulary`). */
  tags?: EntityId[];
  /**
   * Confirmé par l’utilisateur : aucune part mutuelle n’est due pour ce soin.
   * Absent des anciens snapshots → part mutuelle attendue.
   */
  mutualNotDue?: boolean;
  /**
   * Confirmé par l’utilisateur : aucune part CPAM n’est due pour ce soin.
   * Absent des anciens snapshots → part CPAM attendue.
   */
  cpamNotDue?: boolean;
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
  /**
   * Lot « Plusieurs soins » dont cette part est issue.
   * Absent des remboursements simples et des anciens snapshots.
   */
  mutualLotId?: string;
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
