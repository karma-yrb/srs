import { toIsoDate } from '@/parsing/toIsoDate';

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
