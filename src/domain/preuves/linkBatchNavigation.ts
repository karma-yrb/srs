import type { QueuePriorityContext } from '@/domain/preuves/queuePriority';
import { orderedPendingValidationInBatch } from '@/domain/preuves/validationQueue';
import type { ExtractedLine } from '@/types/preuve';

/**
 * Prochaine destination après liaison / report :
 * prochaine ligne prioritaire du lot à valider, sinon retour Preuves.
 */
export function nextRouteAfterLink(
  lines: ExtractedLine[],
  batchId: string,
  excludeLineIds: string[],
  context?: QueuePriorityContext,
):
  | { pathname: '/preuves/valider'; params: { lineId: string } }
  | { pathname: '/(tabs)/preuves' } {
  const exclude = new Set(excludeLineIds);
  const ordered = orderedPendingValidationInBatch(lines, batchId, context);
  const next = ordered.find((item) => !exclude.has(item.id));
  if (next) {
    return {
      pathname: '/preuves/valider',
      params: { lineId: next.id },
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
