/**
 * Catégorie fermée d’un soin (Design B hybride).
 * Distincte de `CareImportCategory` (interrupteur Consultation/Pharmacie à l’import).
 */

import {
  isPharmacyNatureCode,
  lookupNatureCode,
} from '@/domain/cpamNatureCodes';
import { specialtyIdsFromLabel } from '@/domain/careLabelMatch';
import type { CareImportCategory } from '@/domain/careCategory';
import type { CareExpenseCategory } from '@/types/remboursement';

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
  if (
    typeof value === 'string' &&
    CARE_EXPENSE_CATEGORY_OPTIONS.some((option) => option.value === value)
  ) {
    return value as CareExpenseCategory;
  }
  return 'autre';
}

const ANALYSE_RE =
  /\b(analyse|analyses|biologie|labo|laboratoire|bilan\s+sanguin|pr[eé]l[eè]vement)\b/i;
const IMAGERIE_RE =
  /\b(radio(?:logie)?|\birm\b|scanner|imagerie|échographie|echographie|radiographie)\b/i;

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
