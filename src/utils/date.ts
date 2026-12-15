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
