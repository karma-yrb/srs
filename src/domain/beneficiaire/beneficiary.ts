import type { CareBeneficiary } from '@/types/remboursement';
import { normalizeSearchText } from '@/utils/text';

/** Affichage « Prénom Nom ». */
export function beneficiaryDisplayName(beneficiary: CareBeneficiary): string {
  return `${beneficiary.firstName} ${beneficiary.lastName}`.trim();
}

/** Normalise un fragment de nom pour comparaison (accents / casse / ponctuation). */
export function normalizeNamePart(value: string): string {
  return normalizeSearchText(value, 'compact');
}

/**
 * En-tête de section relevé ameli : `pour PRÉNOM né(e) le JJ/MM/AAAA`.
 * Ancré en début de ligne — ne matche pas « PHARMACIE pour ALPHA né(e) le … »
 * (franchises différées) ni « pour information ».
 */
/** `né(e) le` / `né le` / `née le` (OCR sans accent possible). */
const CPAM_POUR_RE =
  /^pour\s+([A-Za-zÀ-ÖØ-öø-ÿ'’-]+)\s+n[eé](?:\(e\)|e)?\s+le\b/i;

/** Extrait le prénom d’une ligne « pour … né(e) le … », sinon undefined. */
export function extractCpamPourPrenom(line: string): string | undefined {
  const cleaned = line.replace(/[\u00a0\u202f]/g, ' ').trim();
  const match = cleaned.match(CPAM_POUR_RE);
  const prenom = match?.[1]?.trim();
  return prenom || undefined;
}

/**
 * Compare le prénom de section ameli au prénom du profil actif
 * (casse / accents ignorés ; préfixe toléré pour composés).
 */
export function matchesCpamPourPrenom(
  sectionPrenom: string,
  activeFirstName: string,
): boolean {
  const section = normalizeNamePart(sectionPrenom);
  const active = normalizeNamePart(activeFirstName);
  if (!section || !active) {
    return false;
  }
  return (
    section === active ||
    section.startsWith(active) ||
    active.startsWith(section)
  );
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
