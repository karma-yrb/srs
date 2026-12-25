import type { EntityId } from '@/types/remboursement';

/** Types de preuves alignés sur le processus métier. */
export type ProofType =
  | 'paiement_soin'
  | 'releve_cpam'
  | 'releve_mutuelle'
  | 'virement_banque';

/** Provenance d’un lot — sans URI / octets persistés. */
export type ProofSourceKind = 'image' | 'excel' | 'pdf' | 'manual';

export type ExtractedLineValidationStatus =
  | 'a_valider'
  | 'validee'
  | 'a_classer'
  | 'classee'
  | 'ignoree';

export type LineExtractionSource =
  | 'native'
  | 'fallback'
  | 'excel'
  | 'pdf'
  | 'manual';

/** Partie du relevé Ameli. */
export type CpamReleveSection = 'remboursements' | 'pour_information';

/**
 * Rôle métier d’une ligne extraite.
 * `reglement_destinataire` n’est jamais persisté : ces lignes restent ignorées.
 */
export type CpamLineRole =
  | 'versement_assure'
  | 'retenue_prelevee'
  | 'retenue_constatee'
  | 'acte_information';

/** Total de versement `le JJ/MM/AAAA : X euro(s)` — lot Ameli, pas une ligne à valider. */
export type CpamPaymentTotal = {
  date: string;
  amountCents: number;
};

/** Émetteur d’un crédit bancaire, déduit du libellé à l’import. */
export type BankCreditSource = 'cpam' | 'mutuelle';

/**
 * Comment une ligne bancaire a été classée en soin ou en crédit :
 * libellé explicite, catégorie de la banque seule, ou incertain.
 * Seul ce niveau est conservé, jamais la catégorie elle-même.
 */
export type BankClassification = 'libelle' | 'categorie_banque' | 'incertain';

export type BankPersistedLineFields = {
  bankSource?: BankCreditSource;
  bankClassification?: BankClassification;
};

/**
 * Rôle d’une ligne mutuelle après éclatement humain d’un lot « Plusieurs soins ».
 * Absent : remboursement simple, ou lot pas encore éclaté.
 */
export type MutualLotRole = 'parent' | 'care';

export type MutualLotPersistedLineFields = {
  /** Id de la ligne-lot (le parent porte son propre id). */
  mutualLotId?: string;
  mutualLotRole?: MutualLotRole;
};

/**
 * Acte CPAM réglé directement au professionnel (« réglé le … au destinataire »).
 * Soin de référence pour rapprocher un paiement : jamais une ligne à valider,
 * jamais un virement reçu.
 */
export type CpamReferenceAct = {
  date: string;
  /** Codes nature du groupe, ex. `G + MCG`. */
  natureCodes: string;
  /** Somme de la colonne « montant payé », en centimes. */
  paidCents: number;
  /** Montant réglé par la CPAM au professionnel, en centimes. */
  settledCents: number;
  settledDate?: string;
  reference?: string;
  beneficiaryId?: EntityId;
};

/**
 * Champs CPAM optionnels (schemaVersion 1). Absents des anciens snapshots
 * et des imports Excel tabulaires / tickets.
 */
export type CpamPersistedLineFields = {
  /** Colonne « montant payé », en centimes. */
  paidCents?: number;
  /** Colonne « base du remboursement », en centimes. */
  baseCents?: number;
  /** Colonne « taux », en points de pourcentage (60 = 60 %). */
  ratePercent?: number;
  section?: CpamReleveSection;
  role?: CpamLineRole;
  /**
   * Date de versement : lot CPAM (`le JJ/MM/AAAA`) ou Date du virement mutuelle.
   * Distincte de `date` (acte / Date des soins). Absente des anciens imports
   * mutuelle à une seule colonne Date.
   */
  paymentDate?: string;
  /** Montant du total de versement du lot, en centimes. */
  paymentTotalCents?: number;
  /**
   * Numéro d’opération Ameli entre parenthèses sur une retenue différée
   * (`(2614464117)`). Absent des consultations, pharmacies, franchises
   * à retenir et honoraires de dispensation, qui n’en portent pas.
   */
  operationNumber?: string;
};

/**
 * Ligne extraite (OCR, Excel ou PDF), corrigible avant enregistrement.
 * Après validation : date / montant / intitulé (+ type, lien, réf, id bénéficiaire,
 * et champs CPAM optionnels s’ils ont été extraits).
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
  /**
   * Identifiant opaque du fichier source d’un relevé CPAM.
   * Les lignes d’un même document ne sont pas des doublons entre elles.
   * Absent des autres types, des saisies manuelles et des anciens enregistrements.
   */
  sourceDocumentId?: string;
  /** Texte brut temporaire, purgé à la validation. */
  rawText?: string;
  confidence: number;
  validationStatus: ExtractedLineValidationStatus;
  careExpenseId?: EntityId;
  ocrSource: LineExtractionSource;
} & CpamPersistedLineFields &
  BankPersistedLineFields &
  MutualLotPersistedLineFields;

export type ProofBatch = {
  id: EntityId;
  proofType: ProofType;
  createdAt: string;
  /** image | excel | pdf — les octets / URI ne sont pas conservés après extraction. */
  sourceKind?: ProofSourceKind;
  sourceFileNames?: string[];
  note?: string;
  /**
   * Totaux de versement Ameli du lot d’import. Optionnel : anciens snapshots
   * et imports hors relevé Ameli n’en ont pas.
   */
  paymentTotals?: CpamPaymentTotal[];
  /** Actes réglés par la CPAM au professionnel, pour rapprocher les paiements. */
  referenceActs?: CpamReferenceAct[];
  /**
   * Avertissement d’import : relevé Ameli incomplet (pages, lots, dates).
   * Absent si le relevé paraît entier.
   */
  cpamIncompleteNotice?: string;
};

/** Libellés alignés sur le parcours menu (CPAM / mutuelle restent séparés). */
export const PROOF_TYPE_LABELS: Record<ProofType, string> = {
  paiement_soin: 'Dépenses engagées',
  releve_cpam: 'Remboursements annoncés · CPAM',
  releve_mutuelle: 'Remboursements annoncés · Mutuelle',
  virement_banque: 'Virements reçus',
};

export const BANK_CLASSIFICATION_LABELS: Record<BankClassification, string> = {
  libelle: 'Classée par le libellé bancaire',
  categorie_banque: 'Classée par la catégorie de la banque seule : vérifiez que c’est un soin',
  incertain:
    'À confirmer : catégorie santé de la banque, libellé de boutique ou peu explicite. Vérifiez que c’est un soin, sinon écartez la ligne.',
};

export const PROOF_TYPES: ProofType[] = [
  'paiement_soin',
  'releve_cpam',
  'releve_mutuelle',
  'virement_banque',
];
