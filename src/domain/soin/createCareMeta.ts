import {
  normalizeCareExpenseCategory,
  type CareExpenseCategory,
} from '@/domain/soin/careExpenseCategory';

/**
 * Résout catégorie + tags pour la création d’un soin.
 * Préfère les `tagIds` déjà connus (évite la perte si le vocabulaire
 * React n’a pas encore re-rendu après `ensureTag`).
 */
export function resolveCareCategoryAndTags(input: {
  category?: unknown;
  tagIds?: string[] | null;
  tagLabels?: string[] | null;
  resolveLabelsToIds?: (labels: string[]) => string[];
}): { category: CareExpenseCategory; tagIds: string[] } {
  const category = normalizeCareExpenseCategory(input.category ?? 'autre');
  const ids: string[] = [];
  for (const id of input.tagIds ?? []) {
    if (id && !ids.includes(id)) {
      ids.push(id);
    }
  }
  const labels = (input.tagLabels ?? []).filter((label) => Boolean(label?.trim()));
  if (labels.length > 0 && input.resolveLabelsToIds) {
    for (const id of input.resolveLabelsToIds(labels)) {
      if (id && !ids.includes(id)) {
        ids.push(id);
      }
    }
  }
  return { category, tagIds: ids };
}
