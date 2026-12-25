/**
 * Catégorie manuelle choisie avant import : Consultation vs Pharmacie.
 * Codes CPAM pharmacie : famille PH, HD, HG, HDR, FRT… (table `cpamNatureCodes`).
 * L’interrupteur s’applique aux tickets / photos de dépense. Un relevé CPAM
 * mensuel mélange les deux familles dans un même lot de versement.
 */

import { isPharmacyNatureCode } from '@/domain/cpam/cpamNatureCodes';
import type { ProofType } from '@/types/preuve';

export type CareImportCategory = 'consultation' | 'pharmacie';

export const CARE_IMPORT_OPTIONS: {
  value: CareImportCategory;
  label: string;
}[] = [
  { value: 'consultation', label: 'Consultation' },
  { value: 'pharmacie', label: 'Pharmacie' },
];

/** @deprecated Préférer isPharmacyNatureCode — conservé pour messages UI. */
export const PHARMACY_CPAM_CODES = [
  'PH7',
  'HD7',
  'HDR',
  'FRT',
  'PH1',
  'PH2',
  'PH4',
] as const;

const PHARMACY_CODE_IN_TEXT_RE =
  /\(\s*(?:PH[1247N]|PG7|PMR|HD[1247]|HG[1247]|HDR|HDA|HDE|HC|FRT|FRR)\s*\)|\bPH[1247N]\+PC\b|franchise\s+[aà]\s+retenir|\bPHARMACIE\b|\bHONOR\.?\s*DISPENS/i;

export function isPharmacyCpamCode(code: string | undefined | null): boolean {
  return isPharmacyNatureCode(code);
}

/** Détecte une ligne pharmacie via code CPAM ou intitulé / texte. */
export function rowLooksLikePharmacy(row: {
  code?: string | null;
  natureCode?: string | null;
  label?: string | null;
  rawText?: string | null;
}): boolean {
  if (isPharmacyNatureCode(row.natureCode ?? row.code)) {
    return true;
  }
  const hay = `${row.label ?? ''} ${row.rawText ?? ''}`;
  return PHARMACY_CODE_IN_TEXT_RE.test(hay);
}

export function careCategoryLabel(category: CareImportCategory): string {
  return category === 'pharmacie' ? 'Pharmacie' : 'Consultation';
}

/** Interrupteur Consultation / Pharmacie : tickets et photos de dépense seulement. */
export function careCategoryAppliesToProofType(proofType: ProofType): boolean {
  return proofType === 'paiement_soin';
}

/**
 * Garde les lignes pharmacie ou les autres (consultations / actes hors pharmacie).
 */
export function filterRowsByCareCategory<
  T extends {
    code?: string | null;
    natureCode?: string | null;
    label?: string | null;
    rawText?: string | null;
  },
>(rows: T[], category: CareImportCategory): T[] {
  return rows.filter((row) => {
    const pharmacy = rowLooksLikePharmacy(row);
    return category === 'pharmacie' ? pharmacy : !pharmacy;
  });
}
