/**
 * Proximité d’intitulés / catégories / tags soin ↔ preuve.
 * Évite les faux positifs du type « Consultation » seul
 * (ORL / psy / spécialiste ↔ généraliste / remplaçant).
 */

import { normalizeCareExpenseCategory } from '@/domain/soin/careExpenseCategory';
import { lookupNatureCode } from '@/domain/cpam/cpamNatureCodes';
import type { CareExpense, CareExpenseCategory } from '@/types/remboursement';
import { normalizeSearchText } from '@/utils/text';

const STOPWORDS = new Set([
  'consultation',
  'consult',
  'visite',
  'acte',
  'soin',
  'soins',
  'chez',
  'avec',
  'pour',
  'dr',
  'docteur',
  'medecin',
  'médecin',
]);

const SPECIALTY_PATTERNS: { id: string; re: RegExp }[] = [
  { id: 'orl', re: /\b(orl|oto[\s-]?rhino|oto-rhino)/i },
  { id: 'ophtalmo', re: /\b(ophtalmo|ophtalmolog)/i },
  { id: 'dermato', re: /\b(dermato)/i },
  { id: 'cardio', re: /\b(cardio)/i },
  { id: 'dentaire', re: /\b(dentaire|dentiste|chirurgien[\s-]?dentiste)/i },
  {
    id: 'generaliste',
    re: /\b(g[eé]n[eé]raliste|m[eé]decin[\s-]?traitant|\bmg\b|rempla[cç]ant[eo]?s?)\b/i,
  },
  { id: 'kine', re: /\b(kin[eé]|kin[eé]sith)/i },
  { id: 'pharmacie', re: /\b(pharma|officine|ordonnance)/i },
  { id: 'gyneco', re: /\b(gyn[eé]co)/i },
  { id: 'pediatre', re: /\b(p[eé]diatr)/i },
  { id: 'radiologie', re: /\b(radio(?:logie)?|\birm\b|scanner)/i },
  { id: 'sagefemme', re: /\b(sage[\s-]?femme)/i },
  { id: 'infirmier', re: /\b(infirmier|ide\b|i\.?d\.?e\.?\b)/i },
  {
    id: 'psy',
    re: /\b(psy(?:chologue|chiatre|chologie|chiatrie)?)\b/i,
  },
];

/** Familles incompatibles entre elles pour le rattachement. */
const SPEC_FAMILY: Record<string, string> = {
  generaliste: 'generaliste',
  pharmacie: 'pharmacie',
  analyse: 'analyse',
  analyses: 'analyse',
  imagerie: 'imagerie',
  radiologie: 'imagerie',
  specialiste: 'specialiste',
  orl: 'specialiste',
  ophtalmo: 'specialiste',
  dermato: 'specialiste',
  cardio: 'specialiste',
  dentaire: 'specialiste',
  kine: 'specialiste',
  gyneco: 'specialiste',
  pediatre: 'specialiste',
  sagefemme: 'specialiste',
  infirmier: 'specialiste',
  psy: 'specialiste',
};

export type LabelProximity = 'strong' | 'weak' | 'none' | 'conflict';

export type CareMatchSignalInput = {
  lineLabel?: string | null;
  natureCode?: string | null;
  /** Catégorie choisie / suggérée pour la ligne (UI rattacher). */
  lineCategory?: CareExpenseCategory | null;
  /** Tags ligne (sélection UI + suggestions soft). */
  lineTagLabels?: string[];
  care: Pick<CareExpense, 'label' | 'category' | 'practitioner'>;
  /** Libellés résolus des tags du soin. */
  careTagLabels?: string[];
};

function normalize(text: string): string {
  return normalizeSearchText(text, 'spaces');
}

export function specialtyIdsFromLabel(label: string): string[] {
  const ids: string[] = [];
  for (const pattern of SPECIALTY_PATTERNS) {
    if (pattern.re.test(label)) {
      ids.push(pattern.id);
    }
  }
  return ids;
}

function significantTokens(label: string): string[] {
  return normalize(label)
    .split(' ')
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));
}

function specsFromCategory(
  category: CareExpenseCategory | undefined | null,
): string[] {
  const normalized = normalizeCareExpenseCategory(category);
  if (normalized === 'autre') {
    return [];
  }
  return [normalized];
}

function specsFromTagLabel(label: string): string[] {
  const fromText = specialtyIdsFromLabel(label);
  if (fromText.length > 0) {
    return fromText;
  }
  const asCategory = normalizeCareExpenseCategory(label);
  if (asCategory !== 'autre') {
    return [asCategory];
  }
  return [];
}

function specsFromNatureCode(natureCode?: string | null): string[] {
  const info = lookupNatureCode(natureCode);
  if (!info) {
    return [];
  }
  if (info.code === 'G' || info.code === 'C') {
    return ['generaliste'];
  }
  if (info.code === 'CS' || info.code === 'APC') {
    return ['specialiste'];
  }
  if (info.code === 'ADI') {
    return ['imagerie'];
  }
  return [];
}

function uniqueSpecs(values: string[]): string[] {
  return [...new Set(values)];
}

/** Signaux métier (catégorie, tags, nature, intitulé, remplaçant). */
export function collectMatchSpecs(input: {
  label?: string | null;
  practitioner?: string | null;
  natureCode?: string | null;
  category?: CareExpenseCategory | null;
  tagLabels?: string[];
}): string[] {
  const specs: string[] = [];
  specs.push(...specsFromNatureCode(input.natureCode));
  specs.push(...specsFromCategory(input.category));
  if (input.label) {
    specs.push(...specialtyIdsFromLabel(input.label));
  }
  if (input.practitioner) {
    specs.push(...specialtyIdsFromLabel(input.practitioner));
  }
  for (const tag of input.tagLabels ?? []) {
    specs.push(...specsFromTagLabel(tag));
  }
  return uniqueSpecs(specs);
}

function familyOf(specId: string): string {
  return SPEC_FAMILY[specId] ?? 'autre';
}

function specificSpecialtyIds(specs: string[]): string[] {
  return specs.filter(
    (id) =>
      id !== 'specialiste' &&
      id !== 'generaliste' &&
      id !== 'pharmacie' &&
      id !== 'analyse' &&
      id !== 'imagerie',
  );
}

/**
 * Compare deux intitulés : conflit de spécialité (ORL vs généraliste),
 * overlap de tokens significatifs, ou simple « consultation » générique.
 */
export function labelProximity(
  lineLabel: string | undefined,
  careLabel: string,
): LabelProximity {
  return careMatchProximity({
    lineLabel,
    care: { label: careLabel },
  });
}

/**
 * Proximité enrichie : catégories, tags, codes nature et intitulés.
 * Ex. CPAM CS + tag Psy ne doit pas coller à un soin généraliste/remplaçant.
 */
export function careMatchProximity(input: CareMatchSignalInput): LabelProximity {
  const lineSpecs = collectMatchSpecs({
    label: input.lineLabel,
    natureCode: input.natureCode,
    category: input.lineCategory,
    tagLabels: input.lineTagLabels,
  });
  const careSpecs = collectMatchSpecs({
    label: input.care.label,
    practitioner: input.care.practitioner,
    category: input.care.category,
    tagLabels: input.careTagLabels,
  });

  if (lineSpecs.length > 0 && careSpecs.length > 0) {
    const lineFamilies = new Set(lineSpecs.map(familyOf));
    const careFamilies = new Set(careSpecs.map(familyOf));
    const sharedFamily = [...lineFamilies].some((family) =>
      careFamilies.has(family),
    );
    if (!sharedFamily) {
      return 'conflict';
    }

    const lineSpecific = specificSpecialtyIds(lineSpecs);
    const careSpecific = specificSpecialtyIds(careSpecs);
    if (lineSpecific.length > 0 && careSpecific.length > 0) {
      const shared = lineSpecific.some((id) => careSpecific.includes(id));
      if (!shared) {
        return 'conflict';
      }
      return 'strong';
    }

    const sharedSpec = lineSpecs.some((id) => careSpecs.includes(id));
    return sharedSpec ? 'strong' : 'strong';
  }

  const lineLabel = input.lineLabel ?? '';
  const careLabel = input.care.label;
  if (!lineLabel.trim()) {
    return 'none';
  }

  const lineTokens = significantTokens(lineLabel);
  const careTokens = significantTokens(careLabel);
  if (lineTokens.length === 0 || careTokens.length === 0) {
    return 'none';
  }

  const careSet = new Set(careTokens);
  const overlap = lineTokens.filter((token) => careSet.has(token));
  if (overlap.length >= 1) {
    return overlap.some((token) => token.length >= 5) ? 'strong' : 'weak';
  }

  return 'none';
}
