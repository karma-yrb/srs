import {
  groupLinesByReference,
  matchingKeyFromReference,
  type CpamRefGroup,
} from '@/domain/cpam/cpamMatching';
import type { ExtractedLine } from '@/types/preuve';

export type ClassifyRow =
  | { kind: 'group'; group: CpamRefGroup }
  | { kind: 'line'; line: ExtractedLine };

/** Agrège les lignes à classer par réf CPAM (carte unique si ≥ 2 sœurs). */
export function buildClassifyRows(lines: ExtractedLine[]): ClassifyRow[] {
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
  return rows;
}
