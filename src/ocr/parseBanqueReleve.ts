/**
 * Parseur d’extraits bancaires type Banque Postale (date JJ/MM, libellé, crédit).
 * Ne conserve que les virements CPAM reçus : date, montant, intitulé.
 * Ignore cotisations, virements perso, remises de chèques, références et noms.
 */

import { mentionsExcludedOrganism } from '@/domain/banque/excludedLines';
import { centsToPlainEuro } from '@/utils/money';
import { normalizeSearchText } from '@/utils/text';

export type BanqueCpamCredit = {
  date: string;
  amountCents: number;
  label: string;
  confidence: number;
};

export type ParseBanqueReleveOptions = {
  /** Année si le relevé n’affiche que JJ/MM. */
  defaultYear?: number;
};

const DATE_LINE_RE =
  /^(\d{2})[./](\d{2})(?:[./](\d{2}|\d{4}))?\s+(.+?)\s+(\d{1,3}(?:[\s\u00a0\u202f]\d{3})*[.,]\d{2})\s*$/;

/** Tableau aplati Date · Crédit · Libellé (montant entier ou décimal, JJ/MM ou JJ/MM/AAAA). */
const DATE_AMOUNT_LABEL_RE =
  /^(\d{2})[./](\d{2})(?:[./](\d{2}|\d{4}))?\s+(\d{1,3}(?:[\s\u00a0\u202f]\d{3})*(?:[.,]\d{1,2})?)\s+(.+?)\s*$/;

const YEAR_IN_TEXT_RE = /\b(20\d{2})\b/;
const FULL_DATE_RE = /\b\d{2}[./-]\d{2}[./-](20\d{2})\b/;

const BANK_HINT_RE =
  /virement\s+de\s+cpam|virement\s+instantane|la\s+banque\s+postale|releve\s+de\s+compte|extrait\s+de\s+compte/i;

export function looksLikeBanqueReleve(text: string): boolean {
  const hay = normalizeSearchText(text);
  if (!hay) {
    return false;
  }
  if (BANK_HINT_RE.test(hay)) {
    return true;
  }
  // Plusieurs lignes JJ/MM + montant crédit, typique d’un extrait.
  const dated = text.split(/\n+/).filter((line) => {
    const trimmed = line.replace(/[\u00a0\u202f]/g, ' ').trim();
    return DATE_LINE_RE.test(trimmed) || DATE_AMOUNT_LABEL_RE.test(trimmed);
  }).length;
  return dated >= 2;
}

export function isCpamBankCreditLabel(label: string): boolean {
  const hay = normalizeSearchText(label);
  if (!hay) {
    return false;
  }
  if (/\bvirement de cpam\b/.test(hay)) {
    return true;
  }
  return (
    /\bvirement instantane\b/.test(hay) && /\bremboursements? cpam\b/.test(hay)
  );
}

const END_BALANCE_RE = /nouveau\s+solde\s+au\s+\d{2}[./](\d{2})[./](20\d{2})/i;

function detectYear(text: string, fallbackYear: number): number {
  const full = text.match(FULL_DATE_RE);
  if (full?.[1]) {
    return Number(full[1]);
  }
  const year = text.match(YEAR_IN_TEXT_RE);
  if (year?.[1]) {
    return Number(year[1]);
  }
  return fallbackYear;
}

function toIsoDate(
  day: string,
  month: string,
  yearRaw: string | undefined,
  fallbackYear: number,
): string | undefined {
  const d = Number(day);
  const m = Number(month);
  let y = fallbackYear;
  if (yearRaw) {
    y = yearRaw.length === 2 ? 2000 + Number(yearRaw) : Number(yearRaw);
  }
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000) {
    return undefined;
  }
  return `${y}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

function parseCreditCents(raw: string): number | undefined {
  const cleaned = raw.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return Math.round(value * 100);
}

function matchOperationLine(
  line: string,
): Pick<RawOp, 'day' | 'month' | 'yearRaw' | 'head' | 'amountRaw'> | null {
  const layout = line.match(DATE_LINE_RE);
  if (layout) {
    return {
      day: layout[1],
      month: layout[2],
      yearRaw: layout[3],
      head: layout[4].trim(),
      amountRaw: layout[5],
    };
  }
  const tabular = line.match(DATE_AMOUNT_LABEL_RE);
  if (tabular) {
    return {
      day: tabular[1],
      month: tabular[2],
      yearRaw: tabular[3],
      head: tabular[5].trim(),
      amountRaw: tabular[4],
    };
  }
  return null;
}

function sanitizeCpamLabel(combined: string): string {
  const hay = normalizeSearchText(combined);
  if (/\bvirement instantane\b/.test(hay)) {
    return 'Virement instantané · Remboursements CPAM';
  }
  const dept = combined.match(/virement\s+de\s+cpam\s+(\d{2,3})/i);
  if (dept?.[1]) {
    return `Virement CPAM ${dept[1]}`;
  }
  return 'Virement CPAM';
}

type RawOp = {
  day: string;
  month: string;
  yearRaw?: string;
  head: string;
  amountRaw: string;
  extra: string[];
};

/** En-têtes de section : un compte d’épargne porte son numéro (« Livret … n° »). */
const SAVINGS_SECTION_RE = /^(?:comptes? d epargne\b|livret\b.*\bn o?\b)/;
const CURRENT_SECTION_RE = /^(?:vos operations )?compte courant\b/;

function collectOperations(text: string): RawOp[] {
  const lines = text.replace(/\r\n/g, '\n').replace(/\f/g, '\n').split('\n');
  const ops: RawOp[] = [];
  let current: RawOp | null = null;
  let inSavings = false;

  for (const raw of lines) {
    const line = raw.replace(/[\u00a0\u202f]/g, ' ').trim();
    if (!line) {
      continue;
    }
    const section = normalizeSearchText(line.replace(/n°/gi, ' n o '));
    if (SAVINGS_SECTION_RE.test(section) || CURRENT_SECTION_RE.test(section)) {
      if (current) {
        ops.push(current);
        current = null;
      }
      inSavings = SAVINGS_SECTION_RE.test(section);
      continue;
    }
    if (inSavings) {
      continue;
    }
    const match = matchOperationLine(line);
    if (match) {
      if (current) {
        ops.push(current);
      }
      current = {
        ...match,
        extra: [],
      };
      continue;
    }
    if (current) {
      current.extra.push(line);
    }
  }
  if (current) {
    ops.push(current);
  }
  return ops;
}

/**
 * Extrait les crédits CPAM d’un texte d’extrait (OCR, PDF ou Excel aplati).
 * N lignes possibles (3, 4, 5…).
 */
export function parseBanqueReleveText(
  text: string,
  options: ParseBanqueReleveOptions = {},
): BanqueCpamCredit[] {
  return parseBanqueReleveDetailed(text, options).rows;
}

/** Comme `parseBanqueReleveText`, avec le nombre d’opérations exclues. */
export function parseBanqueReleveDetailed(
  text: string,
  options: ParseBanqueReleveOptions = {},
): { rows: BanqueCpamCredit[]; excludedCount: number } {
  const fallbackYear = options.defaultYear ?? new Date().getFullYear();
  const year = detectYear(text, fallbackYear);
  // Fin de relevé connue : un JJ/MM d’un mois postérieur date de l’année d’avant.
  const end = text.match(END_BALANCE_RE);
  const yearOf = (month: string) =>
    end && Number(month) > Number(end[1]) ? Number(end[2]) - 1 : end ? Number(end[2]) : year;
  const ops = collectOperations(text);
  const rows: BanqueCpamCredit[] = [];
  let excludedCount = 0;

  for (const op of ops) {
    const combined = [op.head, ...op.extra].join(' ');
    if (mentionsExcludedOrganism(combined)) {
      excludedCount += 1;
      continue;
    }
    if (!isCpamBankCreditLabel(combined) && !isCpamBankCreditLabel(op.head)) {
      continue;
    }
    const date = toIsoDate(op.day, op.month, op.yearRaw, yearOf(op.month));
    const amountCents = parseCreditCents(op.amountRaw);
    if (!date || amountCents == null) {
      continue;
    }
    rows.push({
      date,
      amountCents,
      label: sanitizeCpamLabel(combined),
      confidence: 0.86,
    });
  }

  return { rows, excludedCount };
}

export function banqueCreditRawSummary(row: BanqueCpamCredit): string {
  return [row.date, row.label, centsToPlainEuro(row.amountCents)]
    .filter(Boolean)
    .join(' · ');
}

/** Texte de démo web / OCR indisponible : extrait A anonymisé. */
export function fallbackBanqueDemoText(): string[] {
  return [
    '05/11  VIREMENT DE CPAM 77                                                    9,00',
    '       263080008402 263080008402 REFERENCE : 0189309600000400',
    '17/11  VIREMENT DE CPAM 77                                                   27,00',
    '       263200003406 263200003406 REFERENCE : 0189321600000400',
    '18/11  VIREMENT INSTANTANE A                                                 61,00',
    '       ASSURE ALPHA Remboursements CPAM',
  ];
}
