/**
 * Catégorie manuelle choisie avant import : Consultation vs Pharmacie.
 * Codes CPAM pharmacie (relevé ameli) : PH7, HD7, HDR, FRT.
 */

export type CareImportCategory = 'consultation' | 'pharmacie';

export const CARE_IMPORT_OPTIONS: {
  value: CareImportCategory;
  label: string;
}[] = [
  { value: 'consultation', label: 'Consultation' },
  { value: 'pharmacie', label: 'Pharmacie' },
];

export const PHARMACY_CPAM_CODES = ['PH7', 'HD7', 'HDR', 'FRT'] as const;

const PHARMACY_CODE_IN_TEXT_RE =
  /\(\s*(?:PH7|HD7|HDR|FRT)\s*\)|franchise\s+[aà]\s+retenir|\bPHARMACIE\b|\bHONOR\.?\s*DISPENS/i;

export function isPharmacyCpamCode(code: string | undefined | null): boolean {
  if (!code) {
    return false;
  }
  return (PHARMACY_CPAM_CODES as readonly string[]).includes(
    code.trim().toUpperCase(),
  );
}

/** Détecte une ligne pharmacie via code CPAM ou intitulé / texte. */
export function rowLooksLikePharmacy(row: {
  code?: string | null;
  label?: string | null;
  rawText?: string | null;
}): boolean {
  if (isPharmacyCpamCode(row.code)) {
    return true;
  }
  const hay = `${row.label ?? ''} ${row.rawText ?? ''}`;
  return PHARMACY_CODE_IN_TEXT_RE.test(hay);
}

export function careCategoryLabel(category: CareImportCategory): string {
  return category === 'pharmacie' ? 'Pharmacie' : 'Consultation';
}

/**
 * Garde les lignes pharmacie (PH7/HD7/HDR/FRT) ou les autres (consultations / actes hors pharmacie).
 */
export function filterRowsByCareCategory<
  T extends {
    code?: string | null;
    label?: string | null;
    rawText?: string | null;
  },
>(rows: T[], category: CareImportCategory): T[] {
  return rows.filter((row) => {
    const pharmacy = rowLooksLikePharmacy(row);
    return category === 'pharmacie' ? pharmacy : !pharmacy;
  });
}
