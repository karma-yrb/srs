import { centsToEuroLabel } from '@/domain/resteACharge';
import type { ExtractedLine } from '@/types/preuve';
import { formatDisplayDate, toStorageDate } from '@/utils/date';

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
  if (!value) {
    return '';
  }
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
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
  const reference = (fields.reference ?? '').trim().toUpperCase();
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
  const key = proofDuplicateKey(candidate, options?.fallbackBeneficiaryId);
  if (!key) {
    return [];
  }
  return lines.filter((line) => {
    if (line.validationStatus === 'ignoree') {
      return false;
    }
    if (options?.excludeLineId && line.id === options.excludeLineId) {
      return false;
    }
    const otherKey = proofDuplicateKey(
      {
        date: line.date,
        amountCents: line.amountCents,
        label: line.label,
        reference: line.reference,
        beneficiaryId: line.beneficiaryId,
      },
      options?.fallbackBeneficiaryId,
    );
    return otherKey === key;
  });
}

export function countDuplicateDrafts(
  drafts: ProofIdentityFields[],
  existing: ExtractedLine[],
  fallbackBeneficiaryId?: string,
): number {
  let count = 0;
  const seenKeys = new Set<string>();

  for (const draft of drafts) {
    const key = proofDuplicateKey(draft, fallbackBeneficiaryId);
    if (!key) {
      continue;
    }
    const againstExisting = findDuplicateLines(draft, existing, {
      fallbackBeneficiaryId,
    });
    const isBatchSelfDup = seenKeys.has(key);
    if (againstExisting.length > 0 || isBatchSelfDup) {
      count += 1;
    }
    seenKeys.add(key);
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
