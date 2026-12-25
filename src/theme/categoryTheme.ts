import type Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import type { CareExpenseCategory } from '@/types/remboursement';

export type PastelSwatch = {
  tint: string;
  soft: string;
  border: string;
};

export type CategoryTheme = PastelSwatch & {
  icon: ComponentProps<typeof Ionicons>['name'];
};

/** Pastilles / filtres catégories — couleurs distinctes et lisibles. */
export const CATEGORY_THEME: Record<CareExpenseCategory, CategoryTheme> = {
  pharmacie: {
    tint: '#1F8A72',
    soft: '#DDF4EC',
    border: '#9ED9C8',
    icon: 'medkit',
  },
  generaliste: {
    tint: '#D06A2F',
    soft: '#FFE8D8',
    border: '#F0C2A0',
    icon: 'medical',
  },
  specialiste: {
    tint: '#6D5BD0',
    soft: '#EBE6FF',
    border: '#C9BFF0',
    icon: 'pulse',
  },
  analyse: {
    tint: '#2B7FBF',
    soft: '#DDEEFB',
    border: '#A9D0EE',
    icon: 'flask',
  },
  imagerie: {
    tint: '#2F8F88',
    soft: '#DDF3F1',
    border: '#A8D9D5',
    icon: 'scan',
  },
  autre: {
    tint: '#C45C7A',
    soft: '#FDE8F0',
    border: '#F0B8C8',
    icon: 'ellipsis-horizontal',
  },
};

const TAG_SWATCHES: PastelSwatch[] = [
  { tint: '#1F8A72', soft: '#DDF4EC', border: '#9ED9C8' },
  { tint: '#D06A2F', soft: '#FFE8D8', border: '#F0C2A0' },
  { tint: '#6D5BD0', soft: '#EBE6FF', border: '#C9BFF0' },
  { tint: '#2B7FBF', soft: '#DDEEFB', border: '#A9D0EE' },
  { tint: '#C45C7A', soft: '#FDE8F0', border: '#F0B8C8' },
  { tint: '#2F8F88', soft: '#DDF3F1', border: '#A8D9D5' },
];

export function isCareExpenseCategory(
  value: string,
): value is CareExpenseCategory {
  return value in CATEGORY_THEME;
}

export function categoryTheme(
  category: CareExpenseCategory | undefined | null,
): CategoryTheme {
  return CATEGORY_THEME[category ?? 'autre'] ?? CATEGORY_THEME.autre;
}

/** Couleur stable d’un tag libre (hash du libellé). */
export function tagSwatch(label: string): PastelSwatch {
  let hash = 0;
  for (let i = 0; i < label.length; i += 1) {
    hash = (hash * 31 + label.charCodeAt(i)) >>> 0;
  }
  return TAG_SWATCHES[hash % TAG_SWATCHES.length];
}
