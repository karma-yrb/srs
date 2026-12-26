/**
 * Catégorie fermée d’un soin (Design B hybride).
 * Distincte de `CareImportCategory` (interrupteur Consultation/Pharmacie à l’import).
 */

import {
  isPharmacyNatureCode,
  lookupNatureCode,
} from '@/domain/cpam/cpamNatureCodes';
import { specialtyIdsFromLabel } from '@/domain/soin/careLabelMatch';
import type { CareImportCategory } from '@/domain/soin/careCategory';
import type { ExtractedLine } from '@/types/preuve';
import type {
  CareExpense,
  CareExpenseCategory,
  EntityId,
} from '@/types/remboursement';
import { normalizeSearchText } from '@/utils/text';

export type { CareExpenseCategory };

export const CARE_EXPENSE_CATEGORY_OPTIONS: {
  value: CareExpenseCategory;
  label: string;
}[] = [
  { value: 'pharmacie', label: 'Pharmacie' },
  { value: 'generaliste', label: 'Généraliste' },
  { value: 'specialiste', label: 'Spécialiste' },
  { value: 'analyse', label: 'Analyses' },
  { value: 'imagerie', label: 'Imagerie' },
  { value: 'autre', label: 'Autre' },
];

/** Alias FR / libellés → id stable (évite « spécialiste » → autre silencieux). */
const CATEGORY_ALIASES: Record<string, CareExpenseCategory> = {
  pharmacie: 'pharmacie',
  generaliste: 'generaliste',
  specialiste: 'specialiste',
  analyse: 'analyse',
  analyses: 'analyse',
  imagerie: 'imagerie',
  autre: 'autre',
};

export function careExpenseCategoryLabel(
  category: CareExpenseCategory | undefined | null,
): string {
  const found = CARE_EXPENSE_CATEGORY_OPTIONS.find(
    (option) => option.value === category,
  );
  return found?.label ?? 'Autre';
}

export function normalizeCareExpenseCategory(
  value: unknown,
): CareExpenseCategory {
  if (typeof value !== 'string' || !value.trim()) {
    return 'autre';
  }
  const key = normalizeSearchText(value, 'spaces');
  if (CATEGORY_ALIASES[key]) {
    return CATEGORY_ALIASES[key];
  }
  // Libellés UI (« Spécialiste », « Généraliste », …).
  const fromLabel = CARE_EXPENSE_CATEGORY_OPTIONS.find(
    (option) => normalizeSearchText(option.label, 'spaces') === key,
  );
  if (fromLabel) {
    return fromLabel.value;
  }
  return 'autre';
}

const ANALYSE_RE =
  /\b(analyse|analyses|biologie|labo|laboratoire|bilan\s+sanguin|pr[eé]l[eè]vement)\b/i;
const IMAGERIE_RE =
  /\b(radio(?:logie)?|\birm\b|scanner|imagerie|échographie|echographie|radiographie)\b/i;
const SPECIALISTE_RE =
  /\b(sp[eé]cialistes?|consultation\s+spe\.?|c\.?\s*sp[eé]cifique)\b/i;
const GENERALISTE_RE =
  /\b(g[eé]n[eé]ralistes?|m[eé]decin[\s-]?traitant|\bmg\b)\b|(?:diff[eé]r[eé]e\s*[·:-]\s*g\b)/i;

/**
 * Suggestion soft de catégorie depuis nature CPAM, intitulé, et/ou
 * catégorie d’import du lot. Jamais imposée — l’UI peut pré-sélectionner.
 */
export function suggestCareExpenseCategory(input: {
  natureCode?: string | null;
  label?: string | null;
  importCategory?: CareImportCategory | null;
}): CareExpenseCategory | undefined {
  const { natureCode, label, importCategory } = input;

  if (importCategory === 'pharmacie' || isPharmacyNatureCode(natureCode)) {
    return 'pharmacie';
  }

  const info = lookupNatureCode(natureCode);
  if (info) {
    if (info.code === 'G' || info.code === 'C') {
      return 'generaliste';
    }
    if (info.code === 'CS' || info.code === 'APC') {
      return 'specialiste';
    }
    if (info.code === 'ADI') {
      return 'imagerie';
    }
  }

  const text = label ?? '';
  if (IMAGERIE_RE.test(text) || specialtyIdsFromLabel(text).includes('radiologie')) {
    return 'imagerie';
  }
  if (ANALYSE_RE.test(text)) {
    return 'analyse';
  }
  // Mot générique « spécialiste » (souvent saisi à la main, hors codes CS/APC).
  if (SPECIALISTE_RE.test(text)) {
    return 'specialiste';
  }
  if (GENERALISTE_RE.test(text)) {
    return 'generaliste';
  }

  const specs = specialtyIdsFromLabel(text);
  if (specs.includes('pharmacie')) {
    return 'pharmacie';
  }
  if (specs.includes('generaliste')) {
    return 'generaliste';
  }
  if (
    specs.some((id) =>
      [
        'orl',
        'ophtalmo',
        'dermato',
        'cardio',
        'dentaire',
        'kine',
        'gyneco',
        'pediatre',
        'sagefemme',
        'infirmier',
        'psy',
      ].includes(id),
    )
  ) {
    return 'specialiste';
  }

  if (importCategory === 'consultation') {
    // Signal faible : consultation d’import ≠ forcément généraliste.
    return undefined;
  }

  return undefined;
}

/** Mappe un libellé de tag connu vers une catégorie fermée. */
export function categoryFromTagLabel(
  label: string | null | undefined,
): CareExpenseCategory | undefined {
  if (!label?.trim()) {
    return undefined;
  }
  const normalized = normalizeCareExpenseCategory(label);
  return normalized === 'autre' ? undefined : normalized;
}

/**
 * Répare les soins sans catégorie utile (`undefined` / `autre`) à partir :
 * - de l’intitulé du soin,
 * - des preuves liées (nature + intitulé),
 * - des tags connus (ex. tag « Spécialiste »).
 *
 * Ne modifie jamais une catégorie déjà explicite (généraliste, etc.).
 */
export function backfillCareCategories(input: {
  cares: CareExpense[];
  lines: ExtractedLine[];
  /** Résout ids de tags → libellés (optionnel). */
  resolveTagLabels?: (tagIds: EntityId[]) => string[];
}): { cares: CareExpense[]; changed: boolean } {
  const linesByCare = new Map<string, ExtractedLine[]>();
  for (const line of input.lines) {
    if (!line.careExpenseId) {
      continue;
    }
    const bucket = linesByCare.get(line.careExpenseId) ?? [];
    bucket.push(line);
    linesByCare.set(line.careExpenseId, bucket);
  }

  let changed = false;
  const cares = input.cares.map((care) => {
    const current = normalizeCareExpenseCategory(care.category);
    if (current !== 'autre') {
      if (care.category === current) {
        return care;
      }
      changed = true;
      return { ...care, category: current };
    }

    const linked = linesByCare.get(care.id) ?? [];
    // Paiements d’abord (signal métier plus fort pour Dépenses engagées).
    const ordered = [
      ...linked.filter((line) => line.proofType === 'paiement_soin'),
      ...linked.filter((line) => line.proofType !== 'paiement_soin'),
    ];

    let suggested = suggestCareExpenseCategory({
      label: care.label,
    });
    if (!suggested) {
      for (const line of ordered) {
        suggested = suggestCareExpenseCategory({
          natureCode: line.natureCode,
          label: line.label,
        });
        if (suggested) {
          break;
        }
      }
    }
    if (!suggested && care.tags?.length && input.resolveTagLabels) {
      for (const tagLabel of input.resolveTagLabels(care.tags)) {
        suggested = categoryFromTagLabel(tagLabel);
        if (suggested) {
          break;
        }
      }
    }

    if (!suggested || suggested === 'autre') {
      if (care.category === 'autre' || care.category == null) {
        return care.category === 'autre'
          ? care
          : { ...care, category: 'autre' as const };
      }
      // Catégorie invalide / accentuée → normaliser en autre.
      changed = true;
      return { ...care, category: 'autre' as const };
    }

    changed = true;
    return { ...care, category: suggested as CareExpenseCategory };
  });

  return { cares, changed };
}
