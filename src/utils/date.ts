/**
 * Affiche une date stockée (ISO AAAA-MM-JJ ou déjà JJ/MM/AAAA) en JJ/MM/AAAA.
 * Renvoie le libellé de repli si la valeur est absente ou non reconnue.
 */
export function formatDisplayDate(
  value: string | undefined,
  fallback = 'Date ?',
): string {
  if (!value) {
    return fallback;
  }
  const trimmed = value.trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    return `${iso[3]}/${iso[2]}/${iso[1]}`;
  }
  const fr = trimmed.match(/^(\d{2})[/.-](\d{2})[/.-](\d{4})$/);
  if (fr) {
    return `${fr[1]}/${fr[2]}/${fr[3]}`;
  }
  return trimmed;
}

/** Libellé des champs date saisis dans l’UI. */
export const DATE_FIELD_LABEL = 'Date (JJ/MM/AAAA)';

/**
 * Valeur pour un champ de saisie : JJ/MM/AAAA, ou chaîne vide si absente.
 * Ne change pas une valeur non reconnue (la laisse telle quelle).
 */
export function toInputDate(value: string | undefined): string {
  if (!value?.trim()) {
    return '';
  }
  return formatDisplayDate(value, '');
}

/**
 * Canonique AAAA-MM-JJ pour stockage / comparaison.
 * Accepte ISO ou JJ/MM/AAAA (séparateurs / . -).
 * Renvoie la chaîne normalisée en minuscules si le format n’est pas reconnu.
 */
export function toStorageDate(value: string | undefined): string {
  if (!value) {
    return '';
  }
  const trimmed = value.trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    return `${iso[1]}-${iso[2]}-${iso[3]}`;
  }
  const fr = trimmed.match(/^(\d{2})[/.-](\d{2})[/.-](\d{4})$/);
  if (fr) {
    return `${fr[3]}-${fr[2]}-${fr[1]}`;
  }
  return trimmed.toLowerCase();
}

/**
 * Écart absolu en jours entre deux dates parseables (ISO ou Date.parse).
 * `null` si l’une des valeurs est absente ou invalide.
 */
export function daysBetweenIso(
  a?: string | null,
  b?: string | null,
): number | null {
  if (!a || !b) {
    return null;
  }
  const da = Date.parse(a);
  const db = Date.parse(b);
  if (Number.isNaN(da) || Number.isNaN(db)) {
    return null;
  }
  return Math.abs(da - db) / (1000 * 60 * 60 * 24);
}
