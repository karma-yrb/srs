import type { TagEntry } from '@/domain/soin/careTags';
import {
  normalizePaymentTotals,
  normalizeReferenceActs,
  pickBankPersistedLineFields,
  pickCpamPersistedLineFields,
} from '@/domain/cpam/cpamPersistedFields';
import { pickMutualLotPersistedLineFields } from '@/domain/mutuelle/mutualLotFields';
import type { ExtractedLine, ProofBatch } from '@/types/preuve';
import type {
  BankTransfer,
  CareBeneficiary,
  CareExpense,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';
import { loadJson, saveJson } from '@/utils/persist';

export const SNAPSHOT_STORAGE_KEY = 'srs.v1';
const LEGACY_BENEFICIARIES_KEY = 'srs.beneficiaries';
const LEGACY_ACTIVE_KEY = 'srs.activeBeneficiaryId';

export const SNAPSHOT_SCHEMA_VERSION = 1 as const;

/** Snapshot minimisé du ProofStore (pas de rawText / fichiers). */
export type AppSnapshot = {
  schemaVersion: typeof SNAPSHOT_SCHEMA_VERSION;
  beneficiaries: CareBeneficiary[];
  activeBeneficiaryId: string;
  careExpenses: CareExpense[];
  cpamReimbursements: CpamReimbursement[];
  mutualReimbursements: MutualReimbursement[];
  bankTransfers: BankTransfer[];
  batches: ProofBatch[];
  lines: ExtractedLine[];
  /** Dictionnaire de tags foyer (optionnel → anciens snapshots OK). */
  tagVocabulary?: TagEntry[];
  updatedAt: string;
};

export function minimizeLine(line: ExtractedLine): ExtractedLine {
  const {
    rawText: _raw,
    paidCents: _paid,
    baseCents: _base,
    ratePercent: _rate,
    section: _section,
    role: _role,
    paymentDate: _paymentDate,
    paymentTotalCents: _paymentTotal,
    operationNumber: _operationNumber,
    bankSource: _bankSource,
    bankClassification: _bankClassification,
    mutualLotId: _mutualLotId,
    mutualLotRole: _mutualLotRole,
    ...rest
  } = line;
  return {
    ...rest,
    ...pickCpamPersistedLineFields(line),
    ...pickBankPersistedLineFields(line),
    ...pickMutualLotPersistedLineFields(line),
  };
}

function minimizeBatch(batch: ProofBatch): ProofBatch {
  const {
    paymentTotals: _totals,
    referenceActs: _acts,
    cpamIncompleteNotice: _notice,
    ...rest
  } = batch;
  const paymentTotals = normalizePaymentTotals(batch.paymentTotals);
  const referenceActs = normalizeReferenceActs(batch.referenceActs);
  const notice =
    typeof batch.cpamIncompleteNotice === 'string'
      ? batch.cpamIncompleteNotice.trim().slice(0, 280)
      : '';
  return {
    ...rest,
    ...(paymentTotals ? { paymentTotals } : {}),
    ...(referenceActs ? { referenceActs } : {}),
    ...(notice ? { cpamIncompleteNotice: notice } : {}),
  };
}

export function buildSnapshot(input: {
  beneficiaries: CareBeneficiary[];
  activeBeneficiaryId: string;
  careExpenses: CareExpense[];
  cpamReimbursements: CpamReimbursement[];
  mutualReimbursements: MutualReimbursement[];
  bankTransfers: BankTransfer[];
  batches: ProofBatch[];
  lines: ExtractedLine[];
  tagVocabulary?: TagEntry[];
}): AppSnapshot {
  return {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    beneficiaries: input.beneficiaries,
    activeBeneficiaryId: input.activeBeneficiaryId,
    careExpenses: input.careExpenses,
    cpamReimbursements: input.cpamReimbursements,
    mutualReimbursements: input.mutualReimbursements,
    bankTransfers: input.bankTransfers,
    batches: input.batches.map(minimizeBatch),
    lines: input.lines.map(minimizeLine),
    tagVocabulary: input.tagVocabulary ?? [],
    updatedAt: new Date().toISOString(),
  };
}

function isBeneficiaryArray(value: unknown): value is CareBeneficiary[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (item) =>
        item &&
        typeof item === 'object' &&
        typeof (item as CareBeneficiary).id === 'string' &&
        typeof (item as CareBeneficiary).firstName === 'string' &&
        typeof (item as CareBeneficiary).lastName === 'string',
    )
  );
}

export function isAppSnapshot(value: unknown): value is AppSnapshot {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const snap = value as Partial<AppSnapshot>;
  return (
    snap.schemaVersion === SNAPSHOT_SCHEMA_VERSION &&
    isBeneficiaryArray(snap.beneficiaries) &&
    typeof snap.activeBeneficiaryId === 'string' &&
    Array.isArray(snap.careExpenses) &&
    Array.isArray(snap.cpamReimbursements) &&
    Array.isArray(snap.mutualReimbursements) &&
    Array.isArray(snap.bankTransfers) &&
    Array.isArray(snap.batches) &&
    Array.isArray(snap.lines)
  );
}

/** Charge le snapshot local ; migre les anciennes clés bénéficiaires si besoin. */
export function loadLocalSnapshot(): AppSnapshot | null {
  const stored = loadJson<unknown>(SNAPSHOT_STORAGE_KEY, null);
  if (isAppSnapshot(stored)) {
    return {
      ...stored,
      tagVocabulary: Array.isArray(stored.tagVocabulary)
        ? stored.tagVocabulary
        : [],
      batches: stored.batches.map(minimizeBatch),
      lines: stored.lines.map(minimizeLine),
      updatedAt: stored.updatedAt ?? new Date().toISOString(),
    };
  }

  const legacyBeneficiaries = loadJson<CareBeneficiary[] | null>(
    LEGACY_BENEFICIARIES_KEY,
    null,
  );
  if (!isBeneficiaryArray(legacyBeneficiaries)) {
    return null;
  }

  const legacyActive = loadJson<string | null>(LEGACY_ACTIVE_KEY, null);
  const activeBeneficiaryId =
    legacyActive && legacyBeneficiaries.some((b) => b.id === legacyActive)
      ? legacyActive
      : legacyBeneficiaries[0].id;

  return {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    beneficiaries: legacyBeneficiaries,
    activeBeneficiaryId,
    careExpenses: [],
    cpamReimbursements: [],
    mutualReimbursements: [],
    bankTransfers: [],
    batches: [],
    lines: [],
    updatedAt: new Date().toISOString(),
  };
}

export function saveLocalSnapshot(snapshot: AppSnapshot): boolean {
  try {
    saveJson(SNAPSHOT_STORAGE_KEY, snapshot);
    return true;
  } catch {
    return false;
  }
}
