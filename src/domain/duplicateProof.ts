import type { ExtractedLine, ProofType } from '@/types/preuve';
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

/**
 * Même type + date + montant + intitulé + bénéficiaire.
 * Deux réfs renseignées et différentes ≠ doublon (ex. HD7).
 * Une réf absente (saisie manuelle) reste compatible avec une réf d’import.
 * Un type absent ou différent empêche le match.
 */
export function proofIdentitiesMatch(
  left: ProofIdentityFields,
  right: ProofIdentityFields,
  fallbackBeneficiaryId?: string,
): boolean {
  if (!left.proofType || !right.proofType || left.proofType !== right.proofType) {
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
  if (!date || !amount || !label || !beneficiaryId || !proofType) {
    return null;
  }
  return `${proofType}|${beneficiaryId}|${date}|${amount}|${label}|${reference}`;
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
        proofType: line.proofType,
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
  const status =
    line.validationStatus === 'classee'
      ? 'déjà classée'
      : line.validationStatus === 'a_classer'
        ? 'à classer'
        : line.validationStatus === 'a_valider'
          ? 'en cours de validation'
          : line.validationStatus;
  return `${typeLabel} · ${label} · ${date} · ${amount}${reference} (${status})`;
}
