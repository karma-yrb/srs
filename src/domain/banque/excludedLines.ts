/**
 * Entrées dont les lignes ne sont jamais des dépenses de santé
 * (cotisations Macif, paiements LEMOINE LUDOVIC, SumUp *Smartphon).
 * Exclusion à l’import, quel que soit le relevé, avant tout classement.
 * Rien n’est conservé de ces lignes.
 */

import { normalizeSearchText } from '@/utils/text';

/**
 * Chaque entrée est une liste de tokens : tous doivent apparaître
 * (ordre libre). Un token seul comme `macif` reste un mot entier,
 * pas une sous-chaîne (`MACIFILIA` n’est pas exclu).
 */
export const EXCLUDED_LINE_ENTRIES = [
  ['macif'],
  ['lemoine', 'ludovic'],
  ['smartphon'],
] as const;

export function mentionsExcludedOrganism(
  text: string | undefined | null,
): boolean {
  const hay = normalizeSearchText(text);
  if (!hay) {
    return false;
  }
  const tokens = new Set(hay.split(' '));
  return EXCLUDED_LINE_ENTRIES.some((entry) =>
    entry.every((token) => tokens.has(token)),
  );
}

/** Sépare les lignes conservées des lignes exclues (comptées, puis oubliées). */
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
  return `${count} ligne(s) exclue(s) : ce ne sont pas des dépenses de santé.`;
}
