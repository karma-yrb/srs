/**
 * Export « opérations » d’une banque (Excel) : une ligne par opération,
 * deux dates, un libellé, un montant signé, parfois des catégories.
 *
 * - Date d’opération : date écrite dans le libellé carte, sinon la plus
 *   ancienne des deux dates (jamais la date de valeur).
 * - Lignes exclues (Macif, LEMOINE LUDOVIC, Smartphon) avant tout classement, comptées, puis oubliées.
 * - Seuls sortent date, montant signé, intitulé assaini et niveau de
 *   classement : ni carte, ni nom, ni note, ni catégorie bancaire.
 */

import * as XLSX from 'xlsx';
import { mentionsExcludedOrganism } from '@/domain/excludedLines';
import type { BankClassification, BankCreditSource } from '@/types/preuve';
import { normalizeSearchText } from '@/utils/text';

export type BankOperationKind =
  | 'paiement_soin'
  | 'credit_cpam'
  | 'credit_mutuelle'
  | 'cotisation'
  | 'autre';

export type BankOperationRow = {
  operationDate: string;
  /** Signé : négatif = débit, positif = crédit. */
  amountCents: number;
  kind: BankOperationKind;
  label: string;
  classification: BankClassification;
  confidence: number;
};

export type BankOperationsParse = {
  rows: BankOperationRow[];
  /** Lignes exclues (Macif, LEMOINE LUDOVIC, Smartphon). */
  excludedCount: number;
};

type Cell = string | number | Date | null | undefined;

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/;
const FR_RE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/;

function isoFromParts(y: number, m: number, d: number): string | undefined {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) {
    return undefined;
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) {
    return undefined;
  }
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function bankCellToIsoDate(cell: Cell): string | undefined {
  if (cell == null || cell === '') {
    return undefined;
  }
  if (cell instanceof Date) {
    if (Number.isNaN(cell.getTime())) {
      return undefined;
    }
    return isoFromParts(
      cell.getFullYear(),
      cell.getMonth() + 1,
      cell.getDate(),
    );
  }
  if (typeof cell === 'number') {
    if (cell > 30000 && cell < 80000) {
      const parsed = XLSX.SSF.parse_date_code(cell);
      if (parsed) {
        return isoFromParts(parsed.y, parsed.m, parsed.d);
      }
    }
    return undefined;
  }
  const text = cell.trim();
  const iso = text.match(ISO_RE);
  if (iso) {
    return isoFromParts(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }
  const fr = text.match(FR_RE);
  if (fr) {
    const year = fr[3].length === 2 ? 2000 + Number(fr[3]) : Number(fr[3]);
    return isoFromParts(year, Number(fr[2]), Number(fr[1]));
  }
  return undefined;
}

function amountFromCell(cell: Cell): number | undefined {
  if (typeof cell === 'number') {
    return Number.isFinite(cell) ? Math.round(cell * 100) : undefined;
  }
  if (typeof cell !== 'string') {
    return undefined;
  }
  let text = cell
    .replace(/[\s\u00a0\u202f]/g, '')
    .replace(/€|EUR/gi, '')
    .replace('−', '-');
  const paren = text.match(/^\((.+)\)$/);
  if (paren) {
    text = `-${paren[1]}`;
  }
  if (!/^[+-]?\d+(?:[.,]\d{1,2})?$/.test(text)) {
    return undefined;
  }
  const value = Number(text.replace(',', '.'));
  return Number.isFinite(value) ? Math.round(value * 100) : undefined;
}

function cellText(cell: Cell): string {
  if (cell == null) {
    return '';
  }
  if (cell instanceof Date) {
    return bankCellToIsoDate(cell) ?? '';
  }
  return String(cell).trim();
}

function daysBetween(later: string, earlier: string): number {
  return (
    (Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) /
    86_400_000
  );
}

const LABEL_CARD_DATE_RE =
  /\b(?:CARTE|CB|PAIEMENT(?:\s+PAR)?\s+CARTE)\s+(?:X\d{2,4}\s+)?(\d{2})[/.](\d{2})(?:[/.](\d{2}|\d{4}))?\b/i;

/**
 * Date d’opération écrite dans le libellé carte. L’année vient du libellé,
 * sinon de la date comptable, avec bascule d’année en janvier.
 * Refusée si elle tombe après la date comptable ou plus de 31 jours avant.
 */
export function operationDateFromLabel(
  label: string,
  bookingDate: string,
): string | undefined {
  const match = label.match(LABEL_CARD_DATE_RE);
  if (!match) {
    return undefined;
  }
  const day = Number(match[1]);
  const month = Number(match[2]);
  const bookingYear = Number(bookingDate.slice(0, 4));
  const bookingMonth = Number(bookingDate.slice(5, 7));
  let year: number;
  if (match[3]) {
    year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  } else {
    year = month > bookingMonth ? bookingYear - 1 : bookingYear;
  }
  const iso = isoFromParts(year, month, day);
  if (!iso) {
    return undefined;
  }
  const gap = daysBetween(bookingDate, iso);
  return gap >= 0 && gap <= 31 ? iso : undefined;
}

function earliest(dates: (string | undefined)[]): string | undefined {
  return dates
    .filter((item): item is string => Boolean(item))
    .sort()[0];
}

type Layout = {
  hasHeader: boolean;
  dateCols: number[];
  labelCol: number;
  amountCol?: number;
  debitCol?: number;
  creditCol?: number;
  categoryCols: number[];
};

function normalizeHeader(value: Cell): string {
  return normalizeSearchText(cellText(value), 'compact');
}

const HEADER_OPERATION_DATE = [
  'dateoperation',
  'datedoperation',
  'dateop',
  'datecomptable',
  'datedecomptabilisation',
  'date',
];
const HEADER_VALUE_DATE = ['datevaleur', 'datedevaleur', 'dateval'];
const HEADER_LABEL = [
  'libelle',
  'libelleoperation',
  'libelledeloperation',
  'label',
  'intitule',
  'description',
];
const HEADER_AMOUNT = ['montant', 'montanteur', 'montanteuros', 'amount'];
const HEADER_DEBIT = ['debit', 'debiteur', 'debits'];
const HEADER_CREDIT = ['credit', 'crediteur', 'credits'];
const HEADER_CATEGORY = [
  'categorie',
  'category',
  'souscategorie',
  'categoryparent',
  'categorieparent',
];

function indexOfAny(headers: string[], candidates: string[]): number {
  return headers.findIndex((header) => candidates.includes(header));
}

const BANK_LABEL_PREFIX_RE =
  /^(?:virement|vir|prlv|prelevement|carte|cb|chq|cheque|retrait|avoir|remise)\b/;

/**
 * Export trois colonnes Date · Libellé · Montant (La Banque Postale) :
 * aucun en-tête bancaire, ce sont les libellés qui signent l’export.
 */
function labelsLookBanking(rows: Cell[][], labelCol: number): boolean {
  const labels = rows
    .map((row) => normalizeSearchText(cellText(row[labelCol])))
    .filter(Boolean);
  if (labels.length === 0) {
    return false;
  }
  const banking = labels.filter((label) => BANK_LABEL_PREFIX_RE.test(label));
  return banking.length / labels.length >= 0.6;
}

function headerLayout(first: Cell[], body: Cell[][]): Layout | null {
  const headers = first.map(normalizeHeader);
  const opCol = indexOfAny(headers, HEADER_OPERATION_DATE);
  const valCol = indexOfAny(headers, HEADER_VALUE_DATE);
  const labelCol = indexOfAny(headers, HEADER_LABEL);
  const amountCol = indexOfAny(headers, HEADER_AMOUNT);
  const debitCol = indexOfAny(headers, HEADER_DEBIT);
  const creditCol = indexOfAny(headers, HEADER_CREDIT);
  const categoryCols = headers
    .map((header, index) => (HEADER_CATEGORY.includes(header) ? index : -1))
    .filter((index) => index >= 0);
  const hasAmount = amountCol >= 0 || (debitCol >= 0 && creditCol >= 0);
  // Signal bancaire requis : les tableurs de dépenses Date · Montant · Intitulé
  // restent au parseur générique.
  const bankSignal =
    valCol >= 0 ||
    (debitCol >= 0 && creditCol >= 0) ||
    categoryCols.length > 0 ||
    (labelCol >= 0 && labelsLookBanking(body, labelCol));
  if (opCol < 0 || labelCol < 0 || !hasAmount || !bankSignal) {
    return null;
  }
  return {
    hasHeader: true,
    dateCols: [opCol, valCol].filter((index) => index >= 0),
    labelCol,
    amountCol: amountCol >= 0 ? amountCol : undefined,
    debitCol: debitCol >= 0 ? debitCol : undefined,
    creditCol: creditCol >= 0 ? creditCol : undefined,
    categoryCols,
  };
}

function lastNumericIndex(row: Cell[]): number {
  for (let i = row.length - 1; i >= 0; i -= 1) {
    const cell = row[i];
    if (cell == null || cell === '') {
      continue;
    }
    return amountFromCell(cell) != null && bankCellToIsoDate(cell) == null
      ? i
      : -1;
  }
  return -1;
}

function headerlessRowMatches(row: Cell[]): boolean {
  if (row.length < 4) {
    return false;
  }
  if (!bankCellToIsoDate(row[0]) || !bankCellToIsoDate(row[1])) {
    return false;
  }
  if (typeof row[2] !== 'string' || !row[2].trim()) {
    return false;
  }
  return lastNumericIndex(row) > 2;
}

function nonEmptyRows(rows: Cell[][]): Cell[][] {
  return rows.filter((row) =>
    (row ?? []).some((cell) => cell != null && cell !== ''),
  );
}

function detectLayout(rows: Cell[][]): Layout | null {
  const data = nonEmptyRows(rows);
  if (data.length === 0) {
    return null;
  }
  const fromHeader = headerLayout(data[0] ?? [], data.slice(1));
  if (fromHeader) {
    return fromHeader;
  }
  const matching = data.filter(headerlessRowMatches).length;
  if (matching === 0 || matching / data.length < 0.8) {
    return null;
  }
  return {
    hasHeader: false,
    dateCols: [0, 1],
    labelCol: 2,
    categoryCols: [],
  };
}

export function looksLikeBankOperationsSheet(rows: Cell[][]): boolean {
  return detectLayout(rows) != null;
}

const CPAM_CREDIT_RE =
  /\bcpam\b|\bassurance maladie\b|\bameli\b|\bcaisse primaire\b/;

export function mentionsCpamIssuer(label: string): boolean {
  return CPAM_CREDIT_RE.test(normalizeSearchText(label));
}
const MUTUELLE_CREDIT_RE =
  /\bprestations? sante\b|\bmutuelle\b|\bmutualite\b|\bprevoyance\b|\bmalakoff\b|\bharmonie\b|\bmgen\b|\bremboursements? (?:frais )?(?:de )?sante\b/;
const PHARMACY_RE = /\bphar\w*|\bparapharm\w*/;
const LAB_RE = /\blabo\w*|\w*biolab\w*|\bbiolog\w*|\banalyses? medicales?\b/;
const PRACTITIONER_RE =
  /\bdr\b|\bdocteur\b|\bmedecins?\b|\bmedical\w*|\bcabinet\b|\bkine\w*|\bdentist\w*|\bortho\w*|\bpsy\w*|\bclinique\b|\bhopital\b|\bradiolog\w*|\bimagerie\b|\bosteo\w*|\binfirmi\w*|\bsage femme\b/;
const INSURER_DEBIT_RE =
  /\bmutuelle\b|\bprevoyance\b|\bassurance\b|\bcomplementaire\b/;

const CATEGORY_MUTUELLE_RE = /\bremboursements? (?:de )?frais (?:de )?sante\b/;
const CATEGORY_COTISATION_RE = /\bcomplementaires? sante\b|\bmutuelles?\b/;
const CATEGORY_PHARMACY_RE = /\bpharmacie\b|\blaboratoire\b/;
const CATEGORY_PRACTITIONER_RE = /\bmedecins?\b|\bfrais medicaux\b|\bsoins?\b/;
const CATEGORY_HEALTH_RE = /\bsante\b/;
/** Libellé de boutique / terminal, sans mot de soin : le libellé seul classerait hors santé. */
const SHOP_LABEL_RE =
  /\bboutique\b|\bmagasin\b|\bshop\b|\bsmartphon\w*|\btelephon\w*/;

function categoryLooksHealth(category: string): boolean {
  return (
    CATEGORY_PHARMACY_RE.test(category) ||
    CATEGORY_PRACTITIONER_RE.test(category) ||
    CATEGORY_HEALTH_RE.test(category)
  );
}

/**
 * Débit dont la catégorie bancaire est santé : jamais écarté à cause du
 * seul libellé de boutique. Gardé comme dépense à confirmer.
 */
function debitFromHealthCategory(
  prefix: string,
  hay: string,
  category: string,
): Classified | undefined {
  if (!categoryLooksHealth(category)) {
    return undefined;
  }
  const shopLabel = SHOP_LABEL_RE.test(hay);
  if (!shopLabel && CATEGORY_PHARMACY_RE.test(category)) {
    return classified(
      'paiement_soin',
      `${prefix} · Pharmacie ou laboratoire`,
      'categorie_banque',
    );
  }
  if (!shopLabel && CATEGORY_PRACTITIONER_RE.test(category)) {
    return classified('paiement_soin', `${prefix} · Soin`, 'categorie_banque');
  }
  return classified('paiement_soin', `${prefix} · Santé`, 'incertain');
}

function operationPrefix(hay: string): string {
  if (/^(?:carte|cb|paiement|achat cb)\b/.test(hay)) return 'Carte';
  if (/^(?:vir|virement)\b/.test(hay)) return 'Virement émis';
  if (/^(?:prlv|prelevement)\b/.test(hay)) return 'Prélèvement';
  if (/^(?:chq|cheque)\b/.test(hay)) return 'Chèque';
  return 'Paiement';
}

type Classified = Pick<
  BankOperationRow,
  'kind' | 'label' | 'classification' | 'confidence'
>;

const CONFIDENCE: Record<BankClassification, number> = {
  libelle: 0.9,
  categorie_banque: 0.6,
  incertain: 0.35,
};

function classified(
  kind: BankOperationKind,
  label: string,
  classification: BankClassification,
): Classified {
  return { kind, label, classification, confidence: CONFIDENCE[classification] };
}

/**
 * Classe une opération. Le libellé décide d’abord ; la catégorie bancaire
 * sert de repli. Un débit en catégorie santé reste une dépense à confirmer
 * même si le libellé est celui d’une boutique.
 */
export function classifyBankOperation(input: {
  label: string;
  amountCents: number;
  categoryText?: string;
}): Classified {
  const hay = normalizeSearchText(input.label);
  const category = normalizeSearchText(input.categoryText);
  const prefix = operationPrefix(hay);

  if (input.amountCents > 0) {
    if (CPAM_CREDIT_RE.test(hay)) {
      return classified('credit_cpam', 'Virement CPAM', 'libelle');
    }
    if (MUTUELLE_CREDIT_RE.test(hay)) {
      return classified('credit_mutuelle', 'Virement mutuelle', 'libelle');
    }
    if (CATEGORY_MUTUELLE_RE.test(category)) {
      return classified(
        'credit_mutuelle',
        'Virement mutuelle',
        'categorie_banque',
      );
    }
    return classified('autre', 'Crédit', 'incertain');
  }

  if (
    prefix === 'Prélèvement' &&
    (INSURER_DEBIT_RE.test(hay) || CATEGORY_COTISATION_RE.test(category))
  ) {
    return classified('cotisation', 'Cotisation', 'libelle');
  }
  if (PHARMACY_RE.test(hay)) {
    return classified('paiement_soin', `${prefix} · Pharmacie`, 'libelle');
  }
  if (LAB_RE.test(hay)) {
    return classified('paiement_soin', `${prefix} · Laboratoire`, 'libelle');
  }
  if (PRACTITIONER_RE.test(hay)) {
    return classified('paiement_soin', `${prefix} · Médecin`, 'libelle');
  }
  const fromHealthCategory = debitFromHealthCategory(prefix, hay, category);
  if (fromHealthCategory) {
    return fromHealthCategory;
  }
  return classified('autre', prefix, 'incertain');
}

function rowAmountCents(row: Cell[], layout: Layout): number | undefined {
  if (layout.amountCol != null) {
    return amountFromCell(row[layout.amountCol]);
  }
  if (!layout.hasHeader) {
    const index = lastNumericIndex(row);
    return index >= 0 ? amountFromCell(row[index]) : undefined;
  }
  const debit =
    layout.debitCol != null ? amountFromCell(row[layout.debitCol]) : undefined;
  const credit =
    layout.creditCol != null
      ? amountFromCell(row[layout.creditCol])
      : undefined;
  if (debit != null && debit !== 0) {
    return -Math.abs(debit);
  }
  if (credit != null && credit !== 0) {
    return Math.abs(credit);
  }
  return undefined;
}

function categoryText(row: Cell[], layout: Layout): string {
  if (layout.hasHeader) {
    return layout.categoryCols.map((index) => cellText(row[index])).join(' ');
  }
  // Sans en-tête : les textes après le libellé (catégories, marchand, note).
  // Lus pour le classement, jamais recopiés.
  return row
    .slice(layout.labelCol + 1)
    .filter((cell) => typeof cell === 'string')
    .map(cellText)
    .join(' ');
}

export function parseBankOperationsRows(rows: Cell[][]): BankOperationsParse {
  const layout = detectLayout(rows);
  if (!layout) {
    return { rows: [], excludedCount: 0 };
  }
  const data = nonEmptyRows(rows).slice(layout.hasHeader ? 1 : 0);
  const result: BankOperationRow[] = [];
  let excludedCount = 0;

  for (const row of data) {
    const wholeRow = row.map(cellText).join(' ');
    if (mentionsExcludedOrganism(wholeRow)) {
      excludedCount += 1;
      continue;
    }
    const label = cellText(row[layout.labelCol]);
    const amountCents = rowAmountCents(row, layout);
    const dates = layout.dateCols.map((index) => bankCellToIsoDate(row[index]));
    const bookingDate = dates[0] ?? dates[1];
    if (!label || amountCents == null || amountCents === 0 || !bookingDate) {
      continue;
    }
    const operationDate =
      operationDateFromLabel(label, bookingDate) ??
      (layout.hasHeader ? bookingDate : earliest(dates)) ??
      bookingDate;
    result.push({
      operationDate,
      amountCents,
      ...classifyBankOperation({
        label,
        amountCents,
        categoryText: categoryText(row, layout),
      }),
    });
  }
  return { rows: result, excludedCount };
}

export function readFirstSheetRows(data: ArrayBuffer): Cell[][] {
  const workbook = XLSX.read(data, { type: 'array', cellDates: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return [];
  }
  return XLSX.utils.sheet_to_json<Cell[]>(workbook.Sheets[sheetName], {
    header: 1,
    defval: '',
    raw: true,
  });
}

export function bankSourceForKind(
  kind: BankOperationKind,
): BankCreditSource | undefined {
  if (kind === 'credit_cpam') return 'cpam';
  if (kind === 'credit_mutuelle') return 'mutuelle';
  return undefined;
}
