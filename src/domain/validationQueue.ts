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
 * Prochaine ligne du même lot encore en `a_valider` (hors la ligne courante).
 * L’ordre suit celui du store (lot créé dans l’ordre d’extraction).
 */
export function nextPendingValidationInBatch(
  lines: ExtractedLine[],
  batchId: string,
  excludeLineId?: string,
): ExtractedLine | undefined {
  return lines.find(
    (line) =>
      line.batchId === batchId &&
      line.validationStatus === 'a_valider' &&
      line.id !== excludeLineId,
  );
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
): BatchValidationProgress {
  const batchLines = lines.filter(
    (line) =>
      line.batchId === current.batchId &&
      line.validationStatus !== 'ignoree',
  );
  const index = batchLines.findIndex((line) => line.id === current.id);
  const remainingToValidate = batchLines.filter(
    (line) => line.validationStatus === 'a_valider',
  ).length;

  return {
    current: index >= 0 ? index + 1 : 1,
    total: Math.max(batchLines.length, 1),
    remainingToValidate,
  };
}
