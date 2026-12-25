import { partitionExcludedRows } from '@/domain/banque/excludedLines';
import { excludableText } from '@/hooks/import/notices';
import type { ImportAccumulator } from '@/hooks/import/types';
import type { CpamReferenceAct } from '@/types/preuve';

export function keepImportRows<
  T extends { rawText?: string; label?: string; reference?: string },
>(acc: ImportAccumulator, rows: T[]): T[] {
  const split = partitionExcludedRows(rows, excludableText);
  acc.excludedCount += split.excludedCount;
  return split.kept;
}

export function addReferenceActs(
  acc: ImportAccumulator,
  acts: CpamReferenceAct[] | undefined,
  beneficiaryId: string,
): void {
  for (const act of acts ?? []) {
    acc.referenceActs.push({ ...act, beneficiaryId });
  }
}
