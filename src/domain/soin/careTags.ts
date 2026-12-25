/**
 * Tags libres + dictionnaire d’usage (Design B hybride).
 * Suggestions soft depuis CPAM / heuristiques — jamais auto-cochées.
 */

import { specialtyIdsFromLabel } from '@/domain/soin/careLabelMatch';
import { normalizeCareExpenseCategory } from '@/domain/soin/careExpenseCategory';
import {
  isPharmacyNatureCode,
  lookupNatureCode,
} from '@/domain/cpam/cpamNatureCodes';
import type { CareExpenseCategory } from '@/types/remboursement';
import { normalizeSearchText } from '@/utils/text';

export type TagEntry = {
  id: string;
  label: string;
  usageCount: number;
  createdAt: string;
};

/** Libellés FR des spécialités détectées dans l’intitulé. */
const SPECIALTY_TAG_LABELS: Record<string, string> = {
  orl: 'ORL',
  ophtalmo: 'Ophtalmo',
  dermato: 'Dermato',
  cardio: 'Cardio',
  dentaire: 'Dentaire',
  generaliste: 'Généraliste',
  kine: 'Kiné',
  pharmacie: 'Pharmacie',
  gyneco: 'Gynéco',
  pediatre: 'Pédiatre',
  radiologie: 'Radiologie',
  sagefemme: 'Sage-femme',
  infirmier: 'Infirmier',
  psy: 'Psy',
};

/** Affichage : trim + casse titre simple. */
export function formatTagLabel(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) {
    return '';
  }
  return trimmed
    .split(' ')
    .map((word) => {
      if (word.length <= 3 && word === word.toUpperCase()) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

/** Clé de comparaison (accents / casse). */
export function tagKey(label: string): string {
  return normalizeSearchText(label, 'spaces');
}

export function findTagByLabel(
  vocabulary: TagEntry[],
  label: string,
): TagEntry | undefined {
  const key = tagKey(label);
  if (!key) {
    return undefined;
  }
  return vocabulary.find((entry) => tagKey(entry.label) === key);
}

export function findOrCreateTag(
  vocabulary: TagEntry[],
  rawLabel: string,
  createId: () => string,
  nowIso: string = new Date().toISOString(),
): { entry: TagEntry; vocabulary: TagEntry[]; created: boolean } {
  const label = formatTagLabel(rawLabel);
  if (!label) {
    throw new Error('Tag vide');
  }
  const existing = findTagByLabel(vocabulary, label);
  if (existing) {
    return { entry: existing, vocabulary, created: false };
  }
  const entry: TagEntry = {
    id: createId(),
    label,
    usageCount: 0,
    createdAt: nowIso,
  };
  return {
    entry,
    vocabulary: [...vocabulary, entry],
    created: true,
  };
}

/** Incrémente usageCount pour les ids présents ; ignore les inconnus. */
export function bumpTagUsage(
  vocabulary: TagEntry[],
  tagIds: string[],
): TagEntry[] {
  if (tagIds.length === 0) {
    return vocabulary;
  }
  const bump = new Set(tagIds);
  return vocabulary.map((entry) =>
    bump.has(entry.id)
      ? { ...entry, usageCount: entry.usageCount + 1 }
      : entry,
  );
}

/** Suggestions soft (libellés) — l’UI ne les coche pas automatiquement. */
export function suggestTagLabelsFromLine(input: {
  natureCode?: string | null;
  label?: string | null;
}): string[] {
  const labels: string[] = [];
  const seen = new Set<string>();

  const push = (raw: string) => {
    const formatted = formatTagLabel(raw);
    const key = tagKey(formatted);
    if (!key || seen.has(key)) {
      return;
    }
    seen.add(key);
    labels.push(formatted);
  };

  if (isPharmacyNatureCode(input.natureCode)) {
    push('Pharmacie');
  }

  const info = lookupNatureCode(input.natureCode);
  if (info?.code === 'CS' || info?.code === 'APC') {
    push('Spécialiste');
  }
  if (info?.code === 'ADI') {
    push('Imagerie');
  }
  if (info?.code === 'G') {
    push('Généraliste');
  }

  const text = input.label ?? '';
  for (const specId of specialtyIdsFromLabel(text)) {
    const mapped = SPECIALTY_TAG_LABELS[specId];
    if (mapped) {
      push(mapped);
    }
  }

  if (/\b(analyse|analyses|biologie|labo|laboratoire)\b/i.test(text)) {
    push('Analyses');
  }

  return labels;
}

/** Filtre le vocabulaire pour l’autocomplete (préfixe / sous-chaîne). */
export function filterTagVocabulary(
  vocabulary: TagEntry[],
  query: string,
  limit = 12,
): TagEntry[] {
  const key = tagKey(query);
  const sorted = [...vocabulary].sort((a, b) => {
    if (b.usageCount !== a.usageCount) {
      return b.usageCount - a.usageCount;
    }
    return a.label.localeCompare(b.label, 'fr');
  });
  if (!key) {
    return sorted.slice(0, limit);
  }
  return sorted
    .filter((entry) => tagKey(entry.label).includes(key))
    .slice(0, limit);
}

/** Soin visible si catégorie et tags sélectionnés (intersection). */
export function careMatchesFilters(
  care: { category?: string | null; tags?: string[] | null },
  filters: {
    categories?: CareExpenseCategory[];
    tagIds?: string[];
  },
): boolean {
  const categories = filters.categories ?? [];
  const tagIds = filters.tagIds ?? [];
  if (categories.length > 0) {
    // Normalise libellés / accents (« Spécialiste ») → id stable.
    const cat = normalizeCareExpenseCategory(care.category);
    if (!categories.includes(cat)) {
      return false;
    }
  }
  if (tagIds.length > 0) {
    const careTags = care.tags ?? [];
    if (!tagIds.some((id) => careTags.includes(id))) {
      return false;
    }
  }
  return true;
}

/** Résout des ids de tags en libellés (ordre vocabulaire). */
export function resolveTagLabels(
  vocabulary: TagEntry[],
  tagIds: string[] | undefined | null,
): string[] {
  if (!tagIds?.length) {
    return [];
  }
  const byId = new Map(vocabulary.map((entry) => [entry.id, entry.label]));
  return tagIds
    .map((id) => byId.get(id))
    .filter((label): label is string => Boolean(label));
}
