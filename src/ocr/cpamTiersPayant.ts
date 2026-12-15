/**
 * Détection des lignes de règlement tiers payant CPAM
 * (« réglé le JJ/MM/AAAA au destinataire … : X euro(s) »).
 * Ces lignes ne doivent créer aucune entrée SRS.
 */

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
