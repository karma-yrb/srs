/**
 * Organismes dont les lignes ne sont jamais des dépenses de santé
 * (ex. cotisations Macif). Exclusion à l’import, quel que soit le relevé,
 * avant tout classement. Rien n’est conservé de ces lignes.
 */

import { normalizeSearchText } from '@/utils/text';

const EXCLUDED_ORGANISMS = ['macif'] as const;

export const EXCLUDED_ORGANISM_LABEL = 'Macif';

export function mentionsExcludedOrganism(
  text: string | undefined | null,
): boolean {
  const hay = normalizeSearchText(text);
  if (!hay) {
    return false;
  }
  const tokens = new Set(hay.split(' '));
  return EXCLUDED_ORGANISMS.some((name) => tokens.has(name));
}

/** Sépare les lignes conservées des lignes Macif (comptées, puis oubliées). */
export function partitionExcludedRows<T>(
  rows: readonly T[],
  textOf: (row: T) => string | undefined,
): { kept: T[]; excludedCount: number } {
  const kept: T[] = [];
  let excludedCount = 0;
  for (const row of rows) {
    if (mentionsExcludedOrganism(textOf(row))) {
      excludedCount += 1;
    } else {
      kept.push(row);
    }
  }
  return { kept, excludedCount };
}

export function excludedRowsNotice(count: number): string | undefined {
  if (count <= 0) {
    return undefined;
  }
  return `${count} ligne(s) ${EXCLUDED_ORGANISM_LABEL} ignorée(s) : ce ne sont pas des dépenses de santé.`;
}
