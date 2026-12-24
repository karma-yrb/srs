import type { ExtractedLine } from '@/types/preuve';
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
};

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

/**
 * Même date + montant + intitulé + bénéficiaire.
 * Deux réfs renseignées et différentes ≠ doublon (ex. HD7).
 * Une réf absente (saisie manuelle) reste compatible avec une réf d’import.
 */
export function proofIdentitiesMatch(
  left: ProofIdentityFields,
  right: ProofIdentityFields,
  fallbackBeneficiaryId?: string,
): boolean {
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
  return true;
}

/** Clé stable date + montant + intitulé + réf + bénéficiaire (vide si champs incomplets). */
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
  if (!date || !amount || !label || !beneficiaryId) {
    return null;
  }
  return `${beneficiaryId}|${date}|${amount}|${label}|${reference}`;
}

export function canCheckDuplicate(fields: ProofIdentityFields): boolean {
  return (
    Boolean(normalizeProofDate(fields.date)) &&
    fields.amountCents != null &&
    Number.isFinite(fields.amountCents) &&
    Boolean(normalizeProofLabel(fields.label))
  );
}

/**
 * Doublons = même date + montant + intitulé + réf, même bénéficiaire.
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
      {
        date: line.date,
        amountCents: line.amountCents,
        label: line.label,
        reference: line.reference,
        beneficiaryId: line.beneficiaryId,
      },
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

export function countDuplicateDrafts(
  drafts: ProofIdentityFields[],
  existing: ExtractedLine[],
  fallbackBeneficiaryId?: string,
): number {
  let count = 0;
  const seen: ProofIdentityFields[] = [];

  for (const draft of drafts) {
    if (!canCheckDuplicate(draft)) {
      continue;
    }
    const againstExisting = findDuplicateLines(draft, existing, {
      fallbackBeneficiaryId,
    });
    const isBatchSelfDup = seen.some((previous) =>
      proofIdentitiesMatch(draft, previous, fallbackBeneficiaryId),
    );
    if (againstExisting.length > 0 || isBatchSelfDup) {
      count += 1;
    }
    seen.push(draft);
  }
  return count;
}

export function describeDuplicateMatch(line: ExtractedLine): string {
  const date = formatDisplayDate(line.date, 'date ?');
  const amount =
    line.amountCents != null ? centsToEuroLabel(line.amountCents) : 'montant ?';
  const label = line.label?.trim() || 'sans intitulé';
  const status =
    line.validationStatus === 'classee'
      ? 'déjà classée'
      : line.validationStatus === 'a_classer'
        ? 'à classer'
        : line.validationStatus === 'a_valider'
          ? 'en cours de validation'
          : line.validationStatus;
  return `${label} · ${date} · ${amount} (${status})`;
}
