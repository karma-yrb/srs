import {
  sortLinesByQueuePriority,
  type QueuePriorityContext,
} from '@/domain/preuves/queuePriority';
import type { ExtractedLine } from '@/types/preuve';

/** Ids de toutes les lignes d’un lot (pour abandon d’import). */
export function lineIdsInBatch(
  lines: ExtractedLine[],
  batchId: string,
): string[] {
  return lines
    .filter((line) => line.batchId === batchId)
    .map((line) => line.id);
}

/**
 * Lignes d’un lot encore en `a_valider`, triées par priorité de validation et
 * de rattachement quand le contexte métier est fourni (ordre du lot sinon).
 */
export function orderedPendingValidationInBatch(
  lines: ExtractedLine[],
  batchId: string,
  context?: QueuePriorityContext,
): ExtractedLine[] {
  const pending = lines.filter(
    (line) =>
      line.batchId === batchId && line.validationStatus === 'a_valider',
  );
  if (!context || pending.length <= 1) {
    return pending;
  }
  return sortLinesByQueuePriority(pending, context);
}

/**
 * Prochaine ligne du même lot encore en `a_valider` (hors la ligne courante).
 * Avec `context`, suit l’ordre de priorité (1 → 4) au lieu de l’ordre brut du lot.
 */
export function nextPendingValidationInBatch(
  lines: ExtractedLine[],
  batchId: string,
  excludeLineId?: string,
  context?: QueuePriorityContext,
): ExtractedLine | undefined {
  const ordered = orderedPendingValidationInBatch(lines, batchId, context);
  return ordered.find((line) => line.id !== excludeLineId);
}

export type BatchValidationProgress = {
  /** Position 1-based de la ligne courante parmi les non ignorées du lot. */
  current: number;
  /** Nombre de lignes du lot non ignorées. */
  total: number;
  /** Lignes encore à valider (y compris la courante si `a_valider`). */
  remainingToValidate: number;
};

/** Progression affichée pendant la validation / liaison d’un lot multi-lignes. */
export function batchValidationProgress(
  lines: ExtractedLine[],
  current: ExtractedLine,
  context?: QueuePriorityContext,
): BatchValidationProgress {
  const batchLines = lines.filter(
    (line) =>
      line.batchId === current.batchId &&
      line.validationStatus !== 'ignoree',
  );
  const total = Math.max(batchLines.length, 1);
  const pendingOrdered = orderedPendingValidationInBatch(
    lines,
    current.batchId,
    context,
  );
  const remainingToValidate = pendingOrdered.length;

  if (!context) {
    const index = batchLines.findIndex((line) => line.id === current.id);
    return {
      current: index >= 0 ? index + 1 : 1,
      total,
      remainingToValidate,
    };
  }

  const doneCount = Math.max(0, batchLines.length - remainingToValidate);
  if (current.validationStatus === 'a_valider') {
    const pendingIndex = pendingOrdered.findIndex(
      (line) => line.id === current.id,
    );
    return {
      current: Math.min(total, doneCount + (pendingIndex >= 0 ? pendingIndex : 0) + 1),
      total,
      remainingToValidate,
    };
  }

  return {
    current: Math.min(total, Math.max(1, doneCount)),
    total,
    remainingToValidate,
  };
}
