/**
 * Normalise un texte pour comparaison / recherche :
 * casse, accents (NFD), ponctuation.
 *
 * - `spaces` (défaut) : tokens séparés par un espace unique.
 * - `compact` : alphanumérique collé (noms, en-têtes de colonnes).
 */
export function normalizeSearchText(
  value: string | undefined | null,
  mode: 'spaces' | 'compact' = 'spaces',
): string {
  if (!value) {
    return '';
  }
  const base = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
  if (mode === 'compact') {
    return base.replace(/[^a-z0-9]+/g, '');
  }
  return base
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
