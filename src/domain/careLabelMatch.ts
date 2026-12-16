/**
 * Proximité d’intitulés soin / preuve.
 * Évite les faux positifs du type « Consultation » seul (ORL ↔ généraliste).
 */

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
    re: /\b(g[eé]n[eé]raliste|m[eé]decin[\s-]?traitant|mg\b)/i,
  },
  { id: 'kine', re: /\b(kin[eé]|kin[eé]sith)/i },
  { id: 'pharmacie', re: /\b(pharma|officine|ordonnance)/i },
  { id: 'gyneco', re: /\b(gyn[eé]co)/i },
  { id: 'pediatre', re: /\b(p[eé]diatr)/i },
  { id: 'radiologie', re: /\b(radio(?:logie)?|\birm\b|scanner)/i },
  { id: 'sagefemme', re: /\b(sage[\s-]?femme)/i },
  { id: 'infirmier', re: /\b(infirmier|ide\b|i\.?d\.?e\.?\b)/i },
  { id: 'psy', re: /\b(psy(?:chologue|chiatre)?)\b/i },
];

export type LabelProximity = 'strong' | 'weak' | 'none' | 'conflict';

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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

/**
 * Compare deux intitulés : conflit de spécialité (ORL vs généraliste),
 * overlap de tokens significatifs, ou simple « consultation » générique.
 */
export function labelProximity(
  lineLabel: string | undefined,
  careLabel: string,
): LabelProximity {
  if (!lineLabel?.trim()) {
    return 'none';
  }

  const lineSpecs = specialtyIdsFromLabel(lineLabel);
  const careSpecs = specialtyIdsFromLabel(careLabel);
  if (lineSpecs.length > 0 && careSpecs.length > 0) {
    const shared = lineSpecs.some((id) => careSpecs.includes(id));
    if (!shared) {
      return 'conflict';
    }
    return 'strong';
  }

  const lineTokens = significantTokens(lineLabel);
  const careTokens = significantTokens(careLabel);
  if (lineTokens.length === 0 || careTokens.length === 0) {
    // Seulement des mots génériques (« Consultation ») → pas un signal.
    return 'none';
  }

  const careSet = new Set(careTokens);
  const overlap = lineTokens.filter((token) => careSet.has(token));
  if (overlap.length >= 1) {
    // Token métier partagé (ex. même nom, même spécialité textuelle).
    return overlap.some((token) => token.length >= 5) ? 'strong' : 'weak';
  }

  // Ancien heuristique trop large (slice 12) : on ne la reprend plus.
  return 'none';
}
