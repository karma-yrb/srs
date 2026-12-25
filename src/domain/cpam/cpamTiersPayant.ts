/**
 * Détection des règlements tiers payant CPAM
 * (« réglé le JJ/MM/AAAA au destinataire … : X euro(s) »).
 *
 * - La sous-ligne « réglé le » ne crée jamais d’entrée.
 * - Sous un acte hors pharmacie (ex. MAJO ACTE UNIQUE / MAU), le **bloc entier**
 *   (date + nature + montants + sous-ligne) est exclu des lignes à valider.
 * - Sous un groupe pharmacie (PH7 / HD7 / …), les actes restent ; seul le total
 *   destinataire est ignoré.
 */

import { isPharmacyNatureCode } from '@/domain/cpam/cpamNatureCodes';

/** « réglé le » (accents OCR variables). */
const REGLE_LE_RE = /\br[eé]gl[eé]\s+le\b/i;
/** Suite / wrap OCR : « … au destinataire … : 1,78 euro(s) ». */
const DESTINATAIRE_RE = /\bau\s+destinataire\b/i;

/**
 * Ligne de règlement tiers payant CPAM.
 * À ignorer : ce n’est pas un acte, et le total ne doit pas créer d’entrée.
 */
export function isCpamTiersPayantLine(line: string): boolean {
  const t = line.replace(/[\u00a0\u202f]/g, ' ').trim();
  if (!t) {
    return false;
  }
  if (REGLE_LE_RE.test(t)) {
    return true;
  }
  // Wrap OCR : date + destinataire + montant sur la ligne suivante de « réglé le ».
  if (
    DESTINATAIRE_RE.test(t) &&
    /(?:euro|€|-?\d{1,3}(?:[\s\u00a0]\d{3})*[.,]\d{2})/i.test(t)
  ) {
    return true;
  }
  return false;
}

/**
 * Un bloc d’actes clos par « réglé le » doit être écarté s’il ne contient
 * aucune ligne pharmacie (cas MAU / consultation en tiers payant praticien).
 */
export function shouldDropCpamBlockClosedByTiersPayant(
  groupRows: readonly {
    natureCode?: string | null;
    code?: string | null;
  }[],
): boolean {
  if (groupRows.length === 0) {
    return false;
  }
  return !groupRows.some((row) =>
    isPharmacyNatureCode(row.natureCode ?? row.code),
  );
}

/** Retire les lignes tiers payant d’un bloc (PDF / OCR générique). */
export function stripCpamTiersPayantLines(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !isCpamTiersPayantLine(line))
    .join('\n')
    .trim();
}
