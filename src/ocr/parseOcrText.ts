import {
  isCpamTiersPayantLine,
  stripCpamTiersPayantLines,
} from '@/domain/cpamTiersPayant';
import type { CpamPersistedLineFields, ProofType } from '@/types/preuve';

export type ParsedOcrFields = {
  date?: string;
  amountCents?: number;
  label?: string;
  reference?: string;
  /** Code nature CPAM (PH7, CS…) — classification, pas clé de matching. */
  natureCode?: string;
  confidence: number;
} & CpamPersistedLineFields;

const DATE_PATTERNS = [
  /\b(\d{2})[./-](\d{2})[./-](\d{4})\b/,
  /\b(\d{4})[./-](\d{2})[./-](\d{2})\b/,
];

/** Montants avec décimales et/ou symbole monétaire — évite de capturer les années. */
const AMOUNT_PATTERN =
  /(?:(?:montant|total|pay[ée]|vir[ée]|rembours\w*)\s*[:=]?\s*)?(\d{1,3}(?:[\s\u00a0]\d{3})*|\d+)([.,]\d{2})\s*(?:€|EUR|euros?)?|(?:€|EUR)\s*(\d{1,3}(?:[\s\u00a0]\d{3})*|\d+)([.,]\d{2})/gi;

const REFERENCE_PATTERN =
  /\b(?:r[eé]f(?:[eé]rence)?|n[°o])[:\s-]*((?:AM|MUT)[-]?[A-Z0-9-]{3,})\b/i;

/** Réf liquidation relevé assuré : `réf 0010 2536410005252`. */
const CPAM_REF_PATTERN = /\br[eé]f\s+(\d{4})\s+(\d{10,})\b/i;

const NATURE_CODE_PATTERN =
  /\(\s*((?:PH[1247N]|PG7|PMR|HD[1247]|HG[1247]|HDR|HDA|HDE|HC|FRT|FRR|PFH|PFR|APC|ADI|CS|G|C|[A-Z0-9]{2,4})(?:\+PC)?)\s*\)/i;

function toIsoDate(day: string, month: string, year: string): string | undefined {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000) {
    return undefined;
  }
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

export function extractDate(text: string): string | undefined {
  for (const pattern of DATE_PATTERNS) {
    const match = text.match(pattern);
    if (!match) {
      continue;
    }
    if (match[1].length === 4) {
      return toIsoDate(match[3], match[2], match[1]);
    }
    return toIsoDate(match[1], match[2], match[3]);
  }
  return undefined;
}

function parseAmountParts(wholeRaw: string, decimalsRaw: string): number {
  const whole = wholeRaw.replace(/[\s\u00a0]/g, '');
  const decimals = decimalsRaw.replace(/[.,]/g, '');
  return Number(whole) * 100 + Number(decimals);
}

export function extractAmountCents(text: string): number | undefined {
  const candidates: number[] = [];
  for (const match of text.matchAll(AMOUNT_PATTERN)) {
    const whole = match[1] ?? match[3];
    const decimals = match[2] ?? match[4];
    if (!whole || !decimals) {
      continue;
    }
    const cents = parseAmountParts(whole, decimals);
    if (Number.isFinite(cents) && cents > 0 && cents < 1_000_000_00) {
      candidates.push(cents);
    }
  }
  if (candidates.length === 0) {
    return undefined;
  }
  // Sur un ticket/relevé, le montant utile est souvent le plus grand avec décimales.
  return Math.max(...candidates);
}

export function extractReference(text: string): string | undefined {
  const cpam = text.match(CPAM_REF_PATTERN);
  if (cpam) {
    return `${cpam[1]}-${cpam[2]}`;
  }
  const match = text.match(REFERENCE_PATTERN);
  return match?.[1]?.replace(/\s+/g, '-').toUpperCase();
}

export function extractNatureCode(text: string): string | undefined {
  const match = text.match(NATURE_CODE_PATTERN);
  if (!match?.[1]) {
    return undefined;
  }
  return match[1].toUpperCase().replace(/\+PC$/i, '').replace(/\s+/g, '');
}

function defaultLabel(proofType: ProofType, text: string): string {
  const firstLine =
    text
      .split(/\n+/)
      .map((line) => line.trim())
      .find((line) => line.length > 2) ?? '';

  if (firstLine.length >= 4 && firstLine.length <= 80) {
    return firstLine;
  }

  switch (proofType) {
    case 'paiement_soin':
      return 'Paiement de soin';
    case 'releve_cpam':
      return 'Remboursement CPAM';
    case 'releve_mutuelle':
      return 'Remboursement mutuelle';
    case 'virement_banque':
      return 'Virement bancaire';
  }
}

/**
 * Heuristique MVP : transforme le texte OCR brut en champs éditables.
 * La validation humaine reste obligatoire avant enregistrement.
 * Les lignes « réglé le … au destinataire … » (tiers payant) sont ignorées.
 */
export function parseOcrText(
  rawLines: string[],
  proofType: ProofType,
): ParsedOcrFields {
  const filteredLines = rawLines.filter(
    (line) => line.trim().length > 0 && !isCpamTiersPayantLine(line),
  );
  const text = stripCpamTiersPayantLines(filteredLines.join('\n'));
  if (!text) {
    // Bloc uniquement tiers payant → aucune entrée (pas de date / montant / label).
    return { confidence: 0 };
  }

  const date = extractDate(text);
  const amountCents = extractAmountCents(text);
  const reference = extractReference(text);
  const natureCode = extractNatureCode(text);
  const label = defaultLabel(proofType, text);

  let confidence = 0.35;
  if (date) confidence += 0.2;
  if (amountCents != null) confidence += 0.25;
  if (reference) confidence += 0.1;
  if (natureCode) confidence += 0.05;
  if (text.length > 20) confidence += 0.05;

  return {
    date,
    amountCents,
    label,
    reference,
    natureCode,
    confidence: Math.min(0.95, confidence),
  };
}

/** Texte de démo quand le module natif OCR n'est pas disponible (web / Expo Go). */
export function fallbackDemoText(proofType: ProofType): string[] {
  switch (proofType) {
    case 'paiement_soin':
      return [
        'Consultation généraliste',
        'Bénéficiaire Camille Dupont',
        'Dr Moreau',
        'Payé le 02/12/2026',
        'Montant 30,00 €',
        'Carte bancaire',
      ];
    case 'releve_cpam':
      return [
        'période du 01/01/2026 au 31/01/2026',
        'dates nature des prestations montant payé base du rembours. taux montant versé',
        'maladie',
        'réf 0010 2536410005252',
        '27/12/2025 PHARMACIE (PH7) 1,11 1,11 65 % 0,72',
        'franchise à retenir (FRT) -1,00',
        '27/12/2025 HONOR. DISPENS. (HD7) 1,02 1,02 65 % 0,66',
        '27/12/2025 HONOR.DISPENS.REM (HDR) 0,61 0,61 65 % 0,40',
        'réglé le 02/01/2026 au destinataire PHARMACIE EXEMPLE : 1,78 euro(s)',
        'réf 0010 2601150099999',
        '15/01/2026 GENERALISTE (G) 30,00 25,00 70 % 16,50',
        'participation forfaitaire (PFH) -1,00',
        'réf 0010 2601180088888',
        '18/01/2026 CONSULTATION (CS) 50,00 30,00 70 % 20,00',
        'réf 0010 2601210023102',
        '07/01/2026 PHARMACIE (PH7) 28,65 28,65 65 % 18,62',
        'franchise à retenir (FRT) -1,00',
        '07/01/2026 HONOR. DISPENS. (HD7) 1,02 1,02 65 % 0,66',
        '07/01/2026 HONOR.DISPENS.REM (HDR) 0,61 0,61 65 % 0,40',
        'réf 0010 2601210023103',
        '07/01/2026 PHARMACIE (PH7) 4,53 4,53 65 % 2,94',
        'franchise à retenir (FRT) -1,00',
        '07/01/2026 HONOR. DISPENS. (HD7) 1,02 1,02 65 % 0,66',
        '07/01/2026 HONOR.DISPENS.REM (HDR) 0,61 0,61 65 % 0,40',
        'réglé le 13/01/2026 au destinataire PHARMACIE EXEMPLE : 23,68 euro(s)',
      ];
    case 'releve_mutuelle':
      return [
        'Mutuelle exemple',
        'Remboursement complémentaire',
        'Bénéficiaire Camille Dupont',
        'Date 07/12/2026',
        'Montant 11,30 €',
        'Réf MUT-7781',
      ];
    case 'virement_banque':
      return [
        '05/11  VIREMENT DE CPAM 77                                                    9,00',
        '       263080008402 263080008402 REFERENCE : 0189309600000400',
        '17/11  VIREMENT DE CPAM 77                                                   27,00',
        '       263200003406 263200003406 REFERENCE : 0189321600000400',
        '18/11  VIREMENT INSTANTANE A                                                 61,00',
        '       ASSURE ALPHA Remboursements CPAM',
      ];
  }
}
