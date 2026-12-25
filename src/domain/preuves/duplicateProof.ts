import { normalizeCpamOperationNumber } from '@/domain/cpam/cpamPersistedFields';
import type { CpamLineRole, ExtractedLine, ProofType } from '@/types/preuve';
import { PROOF_TYPE_LABELS } from '@/types/preuve';
import { formatDisplayDate, toStorageDate } from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';
import { normalizeSearchText } from '@/utils/text';

export type ProofIdentityFields = {
  date?: string;
  amountCents?: number;
  label?: string;
  /** Réf CPAM : deux lignes HD7 identiques sous des réf différentes ≠ doublon. */
  reference?: string;
  beneficiaryId?: string;
  /** Un doublon compare uniquement des preuves du même type. */
  proofType?: ProofType;
  natureCode?: string;
  role?: CpamLineRole;
  /**
   * Numéro d’opération d’une retenue différée. Deux numéros renseignés et
   * différents ≠ doublon. Consultations et pharmacies n’utilisent pas ce champ.
   */
  operationNumber?: string;
  /**
   * Fichier source d’un relevé CPAM. Deux lignes du même document
   * ne sont jamais des doublons entre elles.
   */
  sourceDocumentId?: string;
};

export type DuplicateDraftCause = 'recorded' | 'batch';

export type DuplicateDraftHit<T extends ProofIdentityFields = ProofIdentityFields> =
  {
    draft: T;
    index: number;
    cause: DuplicateDraftCause;
  };

/** Nombre de lignes listées dans la modale d’import avant le reliquat. */
export const DUPLICATE_IMPORT_LIST_LIMIT = 8;

/** Date canonique AAAA-MM-JJ pour comparaison (accepte aussi JJ/MM/AAAA). */
export const normalizeProofDate = toStorageDate;

/**
 * Intitulé normalisé : casse, accents, ponctuation et espaces collapsés.
 * Ex. « Cons. Générale !! » ≈ « cons generale ».
 */
export function normalizeProofLabel(value: string | undefined): string {
  return normalizeSearchText(value, 'spaces');
}

function normalizedReference(value: string | undefined): string {
  return (value ?? '').trim().toUpperCase();
}

const RETENUE_NATURE_CODES = new Set([
  'FRT',
  'FRR',
  'PFT',
  'PFR',
  'PFH',
  'HD1',
  'HD2',
  'HD4',
  'HD7',
  'HDR',
  'HDA',
  'HDE',
]);

/**
 * Retenue du même jour visée par le numéro d’opération : franchise à retenir,
 * franchise / participation différée, honoraire de dispensation.
 * Une consultation ou une pharmacie n’entre pas dans cette liste.
 */
export function isCpamRetenueDuplicateLine(
  fields: Pick<ProofIdentityFields, 'label' | 'natureCode' | 'role' | 'proofType'>,
): boolean {
  if (fields.proofType && fields.proofType !== 'releve_cpam') {
    return false;
  }
  if (fields.role === 'retenue_prelevee' || fields.role === 'retenue_constatee') {
    return true;
  }
  const nature = (fields.natureCode ?? '').trim().toUpperCase();
  if (RETENUE_NATURE_CODES.has(nature)) {
    return true;
  }
  return /franchise|participation\s+forfaitaire|honor\.?\s*disp|honoraire\s+de\s+dispensation/i.test(
    fields.label ?? '',
  );
}

function operationNumbersConflict(
  left: ProofIdentityFields,
  right: ProofIdentityFields,
): boolean {
  if (!isCpamRetenueDuplicateLine(left) || !isCpamRetenueDuplicateLine(right)) {
    return false;
  }
  const leftOp = normalizeCpamOperationNumber(left.operationNumber);
  const rightOp = normalizeCpamOperationNumber(right.operationNumber);
  return Boolean(leftOp && rightOp && leftOp !== rightOp);
}

/** Identité de doublon d’une ligne déjà extraite, y compris le numéro d’opération. */
export function proofIdentityFromLine(
  line: ExtractedLine,
): ProofIdentityFields {
  return {
    date: line.date,
    amountCents: line.amountCents,
    label: line.label,
    reference: line.reference,
    beneficiaryId: line.beneficiaryId,
    proofType: line.proofType,
    natureCode: line.natureCode,
    role: line.role,
    operationNumber: line.operationNumber,
    sourceDocumentId: line.sourceDocumentId,
  };
}

function normalizedSourceDocumentId(value: string | undefined): string {
  return (value ?? '').trim();
}

/**
 * Un relevé CPAM ne contient pas de doublon interne : deux lignes du même
 * fichier source restent deux lignes, même si date, montant, intitulé et
 * référence coïncident. Les autres types de preuve n’utilisent pas cette règle.
 */
export function sameCpamSourceDocument(
  left: ProofIdentityFields,
  right: ProofIdentityFields,
): boolean {
  if (left.proofType !== 'releve_cpam' || right.proofType !== 'releve_cpam') {
    return false;
  }
  const leftId = normalizedSourceDocumentId(left.sourceDocumentId);
  const rightId = normalizedSourceDocumentId(right.sourceDocumentId);
  return Boolean(leftId && rightId && leftId === rightId);
}

/**
 * Même type + date + montant + intitulé + bénéficiaire.
 * Deux réfs renseignées et différentes ≠ doublon (ex. HD7).
 * Une réf absente (saisie manuelle) reste compatible avec une réf d’import.
 * Un type absent ou différent empêche le match.
 * Pour une retenue, deux numéros d’opération renseignés et différents ≠ doublon.
 * Un numéro absent reste compatible, pour les anciens enregistrements.
 * Deux lignes CPAM du même fichier source ≠ doublon.
 */
export function proofIdentitiesMatch(
  left: ProofIdentityFields,
  right: ProofIdentityFields,
  fallbackBeneficiaryId?: string,
): boolean {
  if (!left.proofType || !right.proofType || left.proofType !== right.proofType) {
    return false;
  }
  if (sameCpamSourceDocument(left, right)) {
    return false;
  }
  const leftDate = normalizeProofDate(left.date);
  const rightDate = normalizeProofDate(right.date);
  const leftLabel = normalizeProofLabel(left.label);
  const rightLabel = normalizeProofLabel(right.label);
  const leftAmount =
    left.amountCents != null && Number.isFinite(left.amountCents)
      ? left.amountCents
      : null;
  const rightAmount =
    right.amountCents != null && Number.isFinite(right.amountCents)
      ? right.amountCents
      : null;
  const leftBeneficiary = left.beneficiaryId ?? fallbackBeneficiaryId ?? '';
  const rightBeneficiary = right.beneficiaryId ?? fallbackBeneficiaryId ?? '';
  if (
    !leftDate ||
    !rightDate ||
    leftDate !== rightDate ||
    leftAmount == null ||
    rightAmount == null ||
    leftAmount !== rightAmount ||
    !leftLabel ||
    !rightLabel ||
    leftLabel !== rightLabel ||
    !leftBeneficiary ||
    leftBeneficiary !== rightBeneficiary
  ) {
    return false;
  }
  const leftRef = normalizedReference(left.reference);
  const rightRef = normalizedReference(right.reference);
  if (leftRef && rightRef && leftRef !== rightRef) {
    return false;
  }
  if (operationNumbersConflict(left, right)) {
    return false;
  }
  return true;
}

/** Clé stable type + date + montant + intitulé + réf + bénéficiaire (vide si champs incomplets). */
export function proofDuplicateKey(
  fields: ProofIdentityFields,
  fallbackBeneficiaryId?: string,
): string | null {
  const date = normalizeProofDate(fields.date);
  const label = normalizeProofLabel(fields.label);
  const amount =
    fields.amountCents != null && Number.isFinite(fields.amountCents)
      ? String(fields.amountCents)
      : '';
  const beneficiaryId = fields.beneficiaryId ?? fallbackBeneficiaryId ?? '';
  const reference = normalizedReference(fields.reference);
  const proofType = fields.proofType ?? '';
  const operationNumber = isCpamRetenueDuplicateLine(fields)
    ? (normalizeCpamOperationNumber(fields.operationNumber) ?? '')
    : '';
  if (!date || !amount || !label || !beneficiaryId || !proofType) {
    return null;
  }
  return `${proofType}|${beneficiaryId}|${date}|${amount}|${label}|${reference}|${operationNumber}`;
}

export function canCheckDuplicate(fields: ProofIdentityFields): boolean {
  return (
    Boolean(fields.proofType) &&
    Boolean(normalizeProofDate(fields.date)) &&
    fields.amountCents != null &&
    Number.isFinite(fields.amountCents) &&
    Boolean(normalizeProofLabel(fields.label))
  );
}

/**
 * Doublons = même type + date + montant + intitulé + réf, même bénéficiaire.
 * Une retenue ajoute le numéro d’opération quand les deux côtés le portent.
 * Deux lignes CPAM du même fichier source ne se matchent pas.
 * Les lignes `ignoree` ne comptent pas ; `excludeLineId` évite de se matcher soi-même.
 */
export function findDuplicateLines(
  candidate: ProofIdentityFields,
  lines: ExtractedLine[],
  options?: {
    excludeLineId?: string;
    fallbackBeneficiaryId?: string;
  },
): ExtractedLine[] {
  if (!canCheckDuplicate(candidate)) {
    return [];
  }
  return lines.filter((line) => {
    if (line.validationStatus === 'ignoree') {
      return false;
    }
    if (options?.excludeLineId && line.id === options.excludeLineId) {
      return false;
    }
    return proofIdentitiesMatch(
      candidate,
      proofIdentityFromLine(line),
      options?.fallbackBeneficiaryId,
    );
  });
}

const RECORDED_STATUSES = new Set(['validee', 'a_classer', 'classee']);

/** Doublon d’une saisie manuelle déjà enregistrée (complétée plus tard par un import). */
export function findRecordedManualDuplicates(
  candidate: ProofIdentityFields,
  lines: ExtractedLine[],
  fallbackBeneficiaryId?: string,
): ExtractedLine[] {
  return findDuplicateLines(candidate, lines, { fallbackBeneficiaryId }).filter(
    (line) =>
      line.ocrSource === 'manual' &&
      RECORDED_STATUSES.has(line.validationStatus),
  );
}

export function listDuplicateDrafts<T extends ProofIdentityFields>(
  drafts: T[],
  existing: ExtractedLine[],
  fallbackBeneficiaryId?: string,
): DuplicateDraftHit<T>[] {
  const hits: DuplicateDraftHit<T>[] = [];
  const seen: T[] = [];

  for (let index = 0; index < drafts.length; index += 1) {
    const draft = drafts[index];
    if (!canCheckDuplicate(draft)) {
      continue;
    }
    const againstExisting = findDuplicateLines(draft, existing, {
      fallbackBeneficiaryId,
    });
    const isBatchSelfDup = seen.some((previous) =>
      proofIdentitiesMatch(draft, previous, fallbackBeneficiaryId),
    );
    if (againstExisting.length > 0) {
      hits.push({ draft, index, cause: 'recorded' });
    } else if (isBatchSelfDup) {
      hits.push({ draft, index, cause: 'batch' });
    }
    seen.push(draft);
  }
  return hits;
}

export function countDuplicateDrafts(
  drafts: ProofIdentityFields[],
  existing: ExtractedLine[],
  fallbackBeneficiaryId?: string,
): number {
  return listDuplicateDrafts(drafts, existing, fallbackBeneficiaryId).length;
}

export function describeDuplicateDraftCause(cause: DuplicateDraftCause): string {
  return cause === 'recorded'
    ? 'déjà enregistrée'
    : 'déjà vue dans ces fichiers';
}

export function describeDuplicateDraft(fields: ProofIdentityFields): string {
  const date = formatDisplayDate(fields.date, 'date inconnue');
  const amount =
    fields.amountCents != null
      ? centsToEuroLabel(fields.amountCents)
      : 'montant inconnu';
  const label = fields.label?.trim() || 'sans intitulé';
  return `${date} · ${amount} · ${label}`;
}

export function formatDuplicateImportItems(
  hits: DuplicateDraftHit[],
  limit = DUPLICATE_IMPORT_LIST_LIMIT,
): { items: string[]; moreLabel?: string } {
  const shown = hits.slice(0, limit);
  const items = shown.map(
    (hit) =>
      `${describeDuplicateDraft(hit.draft)} — ${describeDuplicateDraftCause(hit.cause)}`,
  );
  const remaining = hits.length - shown.length;
  if (remaining <= 0) {
    return { items };
  }
  return {
    items,
    moreLabel: `et ${remaining} autre${remaining > 1 ? 's' : ''}, visibles à la validation avec le badge Doublon.`,
  };
}

export function duplicateImportTitle(count: number): string {
  return count === 1
    ? '1 doublon dans cet import'
    : `${count} doublons dans cet import`;
}

export function duplicateImportMessage(beneficiaryName: string): string {
  return `Pour ${beneficiaryName}, une ligne n’est un doublon que si une preuve du même type a déjà la même date, le même montant et le même intitulé, ou si elle revient dans ces fichiers. Une dépense n’est pas comparée à un relevé CPAM, à un relevé mutuelle ou à un virement.\n\nRien n’est encore enregistré. À la validation, vous pourrez ignorer chaque ligne signalée ou la conserver.`;
}

export function describeDuplicateMatch(line: ExtractedLine): string {
  const date = formatDisplayDate(line.date, 'date ?');
  const amount =
    line.amountCents != null ? centsToEuroLabel(line.amountCents) : 'montant ?';
  const label = line.label?.trim() || 'sans intitulé';
  const typeLabel = PROOF_TYPE_LABELS[line.proofType];
  const reference = line.reference?.trim()
    ? ` · réf ${line.reference.trim()}`
    : '';
  const operationNumber = line.operationNumber?.trim()
    ? ` · n° ${line.operationNumber.trim()}`
    : '';
  const status =
    line.validationStatus === 'classee'
      ? 'déjà classée'
      : line.validationStatus === 'a_classer'
        ? 'à classer'
        : line.validationStatus === 'a_valider'
          ? 'en cours de validation'
          : line.validationStatus;
  return `${typeLabel} · ${label} · ${date} · ${amount}${reference}${operationNumber} (${status})`;
}
