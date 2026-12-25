import type { ExtractedLine } from '@/types/preuve';
import { nextPendingValidationInBatch } from '@/domain/preuves/validationQueue';

/**
 * Prochaine destination après liaison / report :
 * ligne suivante du lot à valider, sinon retour Preuves.
 */
export function nextRouteAfterLink(
  lines: ExtractedLine[],
  batchId: string,
  excludeLineIds: string[],
):
  | { pathname: '/preuves/valider'; params: { lineId: string } }
  | { pathname: '/(tabs)/preuves' } {
  const exclude = new Set(excludeLineIds);
  const next = nextPendingValidationInBatch(
    lines,
    batchId,
    excludeLineIds[0] ?? '',
  );
  if (next && !exclude.has(next.id)) {
    return {
      pathname: '/preuves/valider',
      params: { lineId: next.id },
    };
  }
  const other = lines.find(
    (item) =>
      item.batchId === batchId &&
      item.validationStatus === 'a_valider' &&
      !exclude.has(item.id),
  );
  if (other) {
    return {
      pathname: '/preuves/valider',
      params: { lineId: other.id },
    };
  }
  return { pathname: '/(tabs)/preuves' };
}

/** Ids sœurs (même réf) encore rattachables avec la ligne seed. */
export function linkableSiblingIds(
  line: ExtractedLine,
  siblings: ExtractedLine[],
): string[] {
  return [line, ...siblings]
    .filter(
      (item) =>
        item.validationStatus === 'a_classer' ||
        item.validationStatus === 'validee' ||
        item.id === line.id,
    )
    .filter(
      (item) =>
        !item.careExpenseId ||
        item.validationStatus === 'a_classer' ||
        item.id === line.id,
    )
    .map((item) => item.id);
}
