import type {
  BankClassification,
  BankCreditSource,
  BankPersistedLineFields,
  CpamLineRole,
  CpamPaymentTotal,
  CpamPersistedLineFields,
  CpamReferenceAct,
  CpamReleveSection,
} from '@/types/preuve';

const SECTIONS = new Set<CpamReleveSection>([
  'remboursements',
  'pour_information',
]);

const ROLES = new Set<CpamLineRole>([
  'versement_assure',
  'retenue_prelevee',
  'retenue_constatee',
  'acte_information',
]);

function optionalCents(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function optionalRate(value: unknown): number | undefined {
  return typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 100
    ? value
    : undefined;
}

function optionalIsoDate(value: unknown): string | undefined {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : undefined;
}

/** Numéro d’opération Ameli : uniquement les chiffres, 6 caractères ou plus. */
export function normalizeCpamOperationNumber(
  value: unknown,
): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  const digits = String(value).replace(/\D/g, '');
  return digits.length >= 6 ? digits : undefined;
}

function optionalSection(value: unknown): CpamReleveSection | undefined {
  return typeof value === 'string' && SECTIONS.has(value as CpamReleveSection)
    ? (value as CpamReleveSection)
    : undefined;
}

function optionalRole(value: unknown): CpamLineRole | undefined {
  return typeof value === 'string' && ROLES.has(value as CpamLineRole)
    ? (value as CpamLineRole)
    : undefined;
}

/**
 * Recopie uniquement les champs CPAM présents. N’invente rien pour un
 * ancien enregistrement, et ne touche pas à `amountCents`.
 */
export function pickCpamPersistedLineFields(
  source: CpamPersistedLineFields | null | undefined,
): CpamPersistedLineFields {
  if (!source) {
    return {};
  }
  const next: CpamPersistedLineFields = {};
  const paidCents = optionalCents(source.paidCents);
  const baseCents = optionalCents(source.baseCents);
  const ratePercent = optionalRate(source.ratePercent);
  const section = optionalSection(source.section);
  const role = optionalRole(source.role);
  const paymentDate = optionalIsoDate(source.paymentDate);
  const paymentTotalCents = optionalCents(source.paymentTotalCents);
  const operationNumber = normalizeCpamOperationNumber(source.operationNumber);
  if (paidCents != null) next.paidCents = paidCents;
  if (baseCents != null) next.baseCents = baseCents;
  if (ratePercent != null) next.ratePercent = ratePercent;
  if (section) next.section = section;
  if (role) next.role = role;
  if (paymentDate) next.paymentDate = paymentDate;
  if (paymentTotalCents != null) next.paymentTotalCents = paymentTotalCents;
  if (operationNumber) next.operationNumber = operationNumber;
  return next;
}

/** Totaux de versement valides uniquement (date ISO + montant fini). */
export function normalizePaymentTotals(
  totals: unknown,
): CpamPaymentTotal[] | undefined {
  if (!Array.isArray(totals) || totals.length === 0) {
    return undefined;
  }
  const next: CpamPaymentTotal[] = [];
  for (const item of totals) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const date = optionalIsoDate((item as CpamPaymentTotal).date);
    const amountCents = optionalCents((item as CpamPaymentTotal).amountCents);
    if (date && amountCents != null) {
      next.push({ date, amountCents });
    }
  }
  return next.length > 0 ? next : undefined;
}

const BANK_SOURCES = new Set<BankCreditSource>(['cpam', 'mutuelle']);
const BANK_CLASSIFICATIONS = new Set<BankClassification>([
  'libelle',
  'categorie_banque',
  'incertain',
]);

/** Champs bancaires : niveau de classement et émetteur, rien d’autre. */
export function pickBankPersistedLineFields(
  source: BankPersistedLineFields | null | undefined,
): BankPersistedLineFields {
  if (!source) {
    return {};
  }
  const next: BankPersistedLineFields = {};
  if (
    typeof source.bankSource === 'string' &&
    BANK_SOURCES.has(source.bankSource)
  ) {
    next.bankSource = source.bankSource;
  }
  if (
    typeof source.bankClassification === 'string' &&
    BANK_CLASSIFICATIONS.has(source.bankClassification)
  ) {
    next.bankClassification = source.bankClassification;
  }
  return next;
}

/** Actes réglés au professionnel valides uniquement. */
export function normalizeReferenceActs(
  acts: unknown,
): CpamReferenceAct[] | undefined {
  if (!Array.isArray(acts) || acts.length === 0) {
    return undefined;
  }
  const next: CpamReferenceAct[] = [];
  for (const item of acts) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const raw = item as CpamReferenceAct;
    const date = optionalIsoDate(raw.date);
    const paidCents = optionalCents(raw.paidCents);
    const settledCents = optionalCents(raw.settledCents);
    if (!date || paidCents == null || settledCents == null) {
      continue;
    }
    const act: CpamReferenceAct = {
      date,
      natureCodes:
        typeof raw.natureCodes === 'string' ? raw.natureCodes.slice(0, 40) : '',
      paidCents,
      settledCents,
    };
    const settledDate = optionalIsoDate(raw.settledDate);
    if (settledDate) act.settledDate = settledDate;
    if (typeof raw.reference === 'string' && raw.reference) {
      act.reference = raw.reference;
    }
    if (typeof raw.beneficiaryId === 'string' && raw.beneficiaryId) {
      act.beneficiaryId = raw.beneficiaryId;
    }
    next.push(act);
  }
  return next.length > 0 ? next : undefined;
}

/** Fusionne les totaux de plusieurs fichiers d’un même import, sans doublon. */
export function mergePaymentTotals(
  lists: (CpamPaymentTotal[] | undefined)[],
): CpamPaymentTotal[] {
  const seen = new Set<string>();
  const merged: CpamPaymentTotal[] = [];
  for (const list of lists) {
    for (const total of list ?? []) {
      const key = `${total.date}:${total.amountCents}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      merged.push({ date: total.date, amountCents: total.amountCents });
    }
  }
  return merged;
}

/** Relie chaque ligne datée de versement au montant du total du même lot. */
export function stampPaymentTotalCents<T extends { paymentDate?: string }>(
  rows: T[],
  totals: CpamPaymentTotal[],
): (T & { paymentTotalCents?: number })[] {
  const byDate = new Map<string, number>();
  for (const total of totals) {
    if (!byDate.has(total.date)) {
      byDate.set(total.date, total.amountCents);
    }
  }
  return rows.map((row) => {
    if (!row.paymentDate) {
      return row;
    }
    const paymentTotalCents = byDate.get(row.paymentDate);
    if (paymentTotalCents == null) {
      return row;
    }
    return { ...row, paymentTotalCents };
  });
}
