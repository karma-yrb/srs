import {
  filterRowsByCareCategory,
  type CareImportCategory,
} from '@/import/careCategory';
import {
  isCpamTiersPayantLine,
  stripCpamTiersPayantLines,
} from '@/ocr/cpamTiersPayant';
import type { ParsedOcrFields } from '@/ocr/parseOcrText';

export { isCpamTiersPayantLine, stripCpamTiersPayantLines };

/**
 * Parseur dédié aux relevés de remboursement CPAM / ameli.
 * Montant métier = colonne « montant versé » (dernier token monétaire).
 * Ignore PII, en-têtes et lignes « réglé le … ».
 */

const KNOWN_CODES = ['PH7', 'HD7', 'HDR', 'FRT'] as const;
type KnownCode = (typeof KNOWN_CODES)[number];

const CODE_ALT = 'PH7|HD7|HDR|FRT|[A-Z0-9]{2,4}';

const REF_RE = /\br[eé]f\s+(\d{4})\s+(\d{10,})\b/i;
const COLUMN_HEADER_RE =
  /nature\s+des\s+prestations|montant\s+vers[eé]|montant\s+pay[eé]|base\s+du\s+rembours/i;
const BENEF_RE = /\bpour\s+\S+\s+n[eé]\(?e\)?\s+le\b/i;
const PERIOD_RE = /p[eé]riode\s+du\b/i;
const ADDRESS_RE =
  /^\s*(?:m\.|mme|mlle|monsieur|madame)\b|\b\d{5}\s+[A-ZÀ-Ü]/i;
const REGIME_RE = /^\s*(maladie|maternité|maternite|accident|invalidit)/i;

const DATE_FR_RE = /\b(\d{2})\/(\d{2})\/(\d{4})\b/;
const AMOUNT_TOKEN_RE = /-?\d{1,3}(?:[\s\u00a0]\d{3})*[.,]\d{2}/g;

const ACTE_LINE_RE = new RegExp(
  `^(?<date>\\d{2}\\/\\d{2}\\/\\d{4})\\s+(?<label>.+?)\\s*\\(\\s*(?<code>${CODE_ALT})\\s*\\)\\s+(?<paye>\\d+[.,]\\d{2})\\s+(?<base>\\d+[.,]\\d{2})\\s+(?<taux>\\d+)\\s*%?\\s+(?<verse>-?\\d+[.,]\\d{2})\\s*$`,
  'i',
);

const FRT_LINE_RE =
  /^(?:franchise\s+[aà]\s+retenir)\s*(?:\([^)]*\))?\s*\(\s*FRT\s*\)\s*(?:\([^)]*\))?\s*(?<verse>-?\d+[.,]\d{2})\s*$/i;

const ACTE_LOOSE_RE = new RegExp(
  `^(?<date>\\d{2}\\/\\d{2}\\/\\d{4})\\s+(?<rest>.+?)\\(\\s*(?<code>${CODE_ALT})\\s*\\)\\s*(?<tail>.*)$`,
  'i',
);

export type CpamParsedRow = ParsedOcrFields & {
  amountCents: number;
  label: string;
  code?: string;
};

function toIsoDate(day: string, month: string, year: string): string | undefined {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000) {
    return undefined;
  }
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

function parseEuroToCents(raw: string): number | undefined {
  const normalized = raw.replace(/[\s\u00a0]/g, '').replace(',', '.');
  const value = Number(normalized);
  if (!Number.isFinite(value)) {
    return undefined;
  }
  return Math.round(value * 100);
}

function formatRef(prefix: string, number: string): string {
  return `${prefix}-${number}`;
}

/** Détecte un relevé CPAM / ameli (en-têtes ou codes d’actes connus). */
export function looksLikeCpamReleve(text: string): boolean {
  const hay = text.normalize('NFC');
  const hasColumns =
    /nature\s+des\s+prestations/i.test(hay) &&
    /montant\s+vers[eé]/i.test(hay);
  const hasRef = REF_RE.test(hay);
  const hasCodes =
    /\(\s*(?:PH7|HD7|HDR|FRT)\s*\)/i.test(hay) ||
    /franchise\s+[aà]\s+retenir/i.test(hay);
  return (hasColumns && hasRef) || (hasRef && hasCodes) || (hasColumns && hasCodes);
}

/**
 * Normalise espaces OCR, taux, et wraps de codes du type "( PH7 )" / "(" + "PH7" sur 2 lignes.
 */
export function normalizeCpamText(text: string): string {
  let out = text
    .replace(/\r\n/g, '\n')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/\u2019/g, "'");

  // Coller "(" / code / ")" éventuellement séparés par espaces ou retours ligne.
  out = out.replace(
    /\(\s*[\n\r]?\s*(PH7|HD7|HDR|FRT|[A-Z0-9]{2,4})\s*[\n\r]?\s*\)/gi,
    (_m, code: string) => `(${code.toUpperCase()})`,
  );

  // Exposants / notes OCR collés après FRT : (FRT)(1) → (FRT)
  out = out.replace(/\(FRT\)\s*\([^)]{0,4}\)/gi, '(FRT)');

  out = out.replace(/(\d)\s*%/g, '$1 %');
  out = out.replace(/[ \t]+\n/g, '\n');
  out = out.replace(/\n{3,}/g, '\n\n');
  return out.trim();
}

function cleanNatureLabel(nature: string, code: string): string {
  const trimmed = nature
    .replace(/\s+/g, ' ')
    .replace(/\d+[.,]\d{2}/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .replace(/[.\s]+$/g, (s) => (s.includes('.') ? '.' : ''))
    .trim();
  const upperCode = code.toUpperCase();
  if (/franchise/i.test(trimmed) || upperCode === 'FRT') {
    return 'franchise à retenir (FRT)';
  }
  const base = trimmed || upperCode;
  if (new RegExp(`\\(\\s*${upperCode}\\s*\\)`, 'i').test(base)) {
    return base.replace(
      new RegExp(`\\(\\s*${upperCode}\\s*\\)`, 'i'),
      `(${upperCode})`,
    );
  }
  return `${base} (${upperCode})`;
}

function isSkippableMetaLine(line: string): boolean {
  if (!line.trim()) return true;
  if (isCpamTiersPayantLine(line)) return true;
  if (COLUMN_HEADER_RE.test(line)) return true;
  if (BENEF_RE.test(line)) return true;
  if (PERIOD_RE.test(line)) return true;
  if (REGIME_RE.test(line) && !DATE_FR_RE.test(line)) return true;
  if (ADDRESS_RE.test(line) && !DATE_FR_RE.test(line) && !/\(PH7|HD7|HDR|FRT\)/i.test(line)) {
    return true;
  }
  if (/assurance\s+maladie|pour\s+information|t[eé]l[eé]transmis/i.test(line)) {
    return true;
  }
  return false;
}

function extractAmounts(text: string): number[] {
  const cents: number[] = [];
  for (const match of text.matchAll(AMOUNT_TOKEN_RE)) {
    const value = parseEuroToCents(match[0]);
    if (value != null && Math.abs(value) < 1_000_000_00) {
      cents.push(value);
    }
  }
  return cents;
}

function parseActeLoose(
  line: string,
  currentRef: string | undefined,
): CpamParsedRow | null {
  const match = line.match(ACTE_LOOSE_RE);
  if (!match?.groups) {
    return null;
  }
  const date = toIsoDate(
    match.groups.date.slice(0, 2),
    match.groups.date.slice(3, 5),
    match.groups.date.slice(6, 10),
  );
  const code = match.groups.code.toUpperCase();
  const label = cleanNatureLabel(match.groups.rest ?? '', code);
  const amounts = extractAmounts(match.groups.tail ?? '');
  // Heuristique §5.4 : dernier montant = versé.
  const paidOut = amounts.length > 0 ? amounts[amounts.length - 1] : undefined;
  if (paidOut == null || !date) {
    return null;
  }
  return {
    date,
    label,
    amountCents: paidOut,
    reference: currentRef,
    code,
    confidence: amounts.length >= 3 ? 0.9 : 0.75,
  };
}

function parseLine(
  line: string,
  currentRef: string | undefined,
  lastActeDate: string | undefined,
): CpamParsedRow | null {
  const frt = line.match(FRT_LINE_RE);
  if (frt?.groups?.verse) {
    const paidOut = parseEuroToCents(frt.groups.verse);
    if (paidOut == null) {
      return null;
    }
    return {
      date: lastActeDate,
      label: 'franchise à retenir (FRT)',
      amountCents: paidOut,
      reference: currentRef,
      code: 'FRT',
      confidence: lastActeDate ? 0.92 : 0.7,
    };
  }

  const acte = line.match(ACTE_LINE_RE);
  if (acte?.groups) {
    const date = toIsoDate(
      acte.groups.date.slice(0, 2),
      acte.groups.date.slice(3, 5),
      acte.groups.date.slice(6, 10),
    );
    const code = acte.groups.code.toUpperCase();
    const paidOut = parseEuroToCents(acte.groups.verse);
    if (!date || paidOut == null) {
      return null;
    }
    return {
      date,
      label: cleanNatureLabel(acte.groups.label, code),
      amountCents: paidOut,
      reference: currentRef,
      code,
      confidence: 0.95,
    };
  }

  if (DATE_FR_RE.test(line) && /\(/i.test(line)) {
    return parseActeLoose(line, currentRef);
  }

  // FRT sans regex stricte : « franchise … (FRT) … -1,00 »
  if (/franchise/i.test(line) && /\(\s*FRT\s*\)/i.test(line)) {
    const amounts = extractAmounts(line);
    const paidOut =
      amounts.find((c) => c < 0) ??
      (amounts.length > 0 ? amounts[amounts.length - 1] : undefined);
    if (paidOut == null) {
      return null;
    }
    return {
      date: lastActeDate,
      label: 'franchise à retenir (FRT)',
      amountCents: paidOut,
      reference: currentRef,
      code: 'FRT',
      confidence: 0.8,
    };
  }

  return null;
}

/**
 * Scanne le texte d’un relevé CPAM et renvoie une ligne SRS par acte
 * (label propre + montant versé signé). Les règlements tiers payant sont ignorés.
 * Si `careCategory` est fourni : Pharmacie = PH7/HD7/HDR/FRT ; Consultation = le reste.
 */
export function parseCpamReleveText(
  text: string,
  careCategory?: CareImportCategory,
): CpamParsedRow[] {
  if (!text.trim()) {
    return [];
  }

  const normalized = normalizeCpamText(text);
  if (!looksLikeCpamReleve(normalized)) {
    return [];
  }

  const rawLines = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  // Fusionne wraps OCR du type "HONOR. DISPENS. (" + "HD7 ) 1,02 …"
  const lines: string[] = [];
  for (const line of rawLines) {
    const prev = lines[lines.length - 1];
    if (
      prev &&
      /\(\s*$/.test(prev) &&
      /^\s*(?:PH7|HD7|HDR|FRT|[A-Z0-9]{2,4})\s*\)/i.test(line)
    ) {
      lines[lines.length - 1] = `${prev}${line}`.replace(/\s+/g, ' ');
      continue;
    }
    if (
      prev &&
      !DATE_FR_RE.test(line) &&
      !REF_RE.test(line) &&
      !isCpamTiersPayantLine(line) &&
      /^\s*(?:PH7|HD7|HDR|FRT)\s*\)/i.test(line)
    ) {
      lines[lines.length - 1] = `${prev} ${line}`.replace(/\s+/g, ' ');
      continue;
    }
    lines.push(line);
  }

  const rows: CpamParsedRow[] = [];
  let currentRef: string | undefined;
  let lastActeDate: string | undefined;
  let pastHeader = false;

  for (const line of lines) {
    if (!pastHeader) {
      if (COLUMN_HEADER_RE.test(line) || REF_RE.test(line) || DATE_FR_RE.test(line)) {
        pastHeader = true;
      } else {
        continue;
      }
      if (COLUMN_HEADER_RE.test(line) && !DATE_FR_RE.test(line) && !REF_RE.test(line)) {
        continue;
      }
    }

    const refMatch = line.match(REF_RE);
    if (refMatch) {
      currentRef = formatRef(refMatch[1], refMatch[2]);
      continue;
    }

    if (isSkippableMetaLine(line)) {
      continue;
    }

    const parsed = parseLine(line, currentRef, lastActeDate);
    if (!parsed) {
      continue;
    }
    if (parsed.code !== 'FRT' && parsed.date) {
      lastActeDate = parsed.date;
    }
    rows.push(parsed);
  }

  if (!careCategory) {
    return rows;
  }
  return filterRowsByCareCategory(rows, careCategory);
}

/** Mapping pratique vers ParsedOcrFields (sans exposer code en stockage). */
export function cpamRowsToOcrFields(rows: CpamParsedRow[]): ParsedOcrFields[] {
  return rows.map((row) => ({
    date: row.date,
    amountCents: row.amountCents,
    label: row.label,
    reference: row.reference,
    confidence: row.confidence,
  }));
}

export function isKnownCpamCode(code: string): code is KnownCode {
  return (KNOWN_CODES as readonly string[]).includes(code.toUpperCase());
}
