import type { CareBeneficiary } from '@/types/remboursement';

/** Affichage « Prénom Nom ». */
export function beneficiaryDisplayName(beneficiary: CareBeneficiary): string {
  return `${beneficiary.firstName} ${beneficiary.lastName}`.trim();
}

/** Normalise un fragment de nom pour comparaison (accents / casse / ponctuation). */
export function normalizeNamePart(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * Indique si un texte (ligne Excel, OCR, PDF…) mentionne ce bénéficiaire
 * (prénom+nom, ou nom seul si assez long).
 */
export function textMentionsBeneficiary(
  text: string,
  beneficiary: CareBeneficiary,
): boolean {
  const hay = normalizeNamePart(text);
  if (!hay) {
    return false;
  }
  const first = normalizeNamePart(beneficiary.firstName);
  const last = normalizeNamePart(beneficiary.lastName);
  if (!first && !last) {
    return false;
  }
  if (first && last) {
    if (hay.includes(`${first}${last}`) || hay.includes(`${last}${first}`)) {
      return true;
    }
    if (hay.includes(first) && hay.includes(last)) {
      return true;
    }
    return false;
  }
  const sole = first || last;
  return sole.length >= 3 && hay.includes(sole);
}

/**
 * Filtre d’import : ne garder que les lignes qui concernent le bénéficiaire actif.
 *
 * - Si le texte cite un ou plusieurs profils connus → garde seulement si l’actif y figure.
 * - Si aucun profil n’est cité → rattache à l’actif (document mono-bénéficiaire).
 */
export function rowMatchesActiveBeneficiary(
  text: string,
  active: CareBeneficiary,
  all: CareBeneficiary[],
): boolean {
  const mentioned = all.filter((item) => textMentionsBeneficiary(text, item));
  if (mentioned.length === 0) {
    return true;
  }
  return mentioned.some((item) => item.id === active.id);
}

export function filterRowsForActiveBeneficiary<T extends { rawText?: string }>(
  rows: T[],
  active: CareBeneficiary | undefined,
  all: CareBeneficiary[],
  extraText?: (row: T) => string | undefined,
): T[] {
  if (!active) {
    return rows;
  }
  return rows.filter((row) => {
    const text = [row.rawText ?? '', extraText?.(row) ?? ''].join(' ');
    return rowMatchesActiveBeneficiary(text, active, all);
  });
}
