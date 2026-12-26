import {
  groupLinesByReference,
  matchingKeyFromReference,
  type CpamRefGroup,
} from '@/domain/cpam/cpamMatching';
import {
  bestPriorityForLineGroup,
  classifyLineQueuePriority,
  compareQueuePriorityEntries,
  type QueuePriorityContext,
  type QueuePriorityResult,
} from '@/domain/preuves/queuePriority';
import type { ExtractedLine } from '@/types/preuve';

export type ClassifyRow =
  | { kind: 'group'; group: CpamRefGroup; priority?: QueuePriorityResult }
  | { kind: 'line'; line: ExtractedLine; priority?: QueuePriorityResult };

/**
 * Agrège les lignes à classer par réf CPAM (carte unique si ≥ 2 sœurs).
 * Avec `context`, trie toute la file de rattachement par priorité (1 → 4).
 */
export function buildClassifyRows(
  lines: ExtractedLine[],
  context?: QueuePriorityContext,
): ClassifyRow[] {
  const groupedIds = new Set<string>();
  const rows: ClassifyRow[] = [];
  const cpamWithRef = lines.filter(
    (line) =>
      line.proofType === 'releve_cpam' && matchingKeyFromReference(line.reference),
  );
  const groups = groupLinesByReference(cpamWithRef).filter(
    (group) =>
      !group.matchingKey.startsWith('__line:') && group.lines.length >= 2,
  );

  for (const group of groups) {
    rows.push({ kind: 'group', group });
    for (const line of group.lines) {
      groupedIds.add(line.id);
    }
  }

  for (const line of lines) {
    if (!groupedIds.has(line.id)) {
      rows.push({ kind: 'line', line });
    }
  }

  if (!context) {
    return rows;
  }

  return rows
    .map((row, index) => {
      const priority =
        row.kind === 'group'
          ? bestPriorityForLineGroup(row.group.lines, context)
          : classifyLineQueuePriority(row.line, context);
      const amountCents =
        row.kind === 'group'
          ? row.group.totalVersedCents
          : row.line.amountCents;
      return {
        row: { ...row, priority },
        priority,
        amountCents,
        index,
      };
    })
    .sort(compareQueuePriorityEntries)
    .map((entry) => entry.row);
}
