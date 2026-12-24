import * as XLSX from 'xlsx';
import {
  careCategoryAppliesToProofType,
  filterRowsByCareCategory,
  type CareImportCategory,
} from '@/domain/careCategory';
import { isCpamTiersPayantLine } from '@/domain/cpamTiersPayant';
import { mentionsExcludedOrganism } from '@/domain/excludedLines';
import {
  bankSourceForKind,
  looksLikeBankOperationsSheet,
  parseBankOperationsRows,
} from '@/import/bankOperationsExcel';
import {
  banqueCreditRawSummary,
  isCpamBankCreditLabel,
  looksLikeBanqueReleve,
  parseBanqueReleveDetailed,
} from '@/ocr/parseBanqueReleve';
import {
  extractAmountCents,
  extractDate,
  extractNatureCode,
  extractReference,
  parseOcrText,
} from '@/ocr/parseOcrText';
import type {
  BankPersistedLineFields,
  LineExtractionSource,
  ProofType,
} from '@/types/preuve';
import { centsToPlainEuro } from '@/utils/money';
import { normalizeSearchText } from '@/utils/text';

export type ExcelParsedRow = {
  date?: string;
  amountCents?: number;
  label?: string;
  reference?: string;
  natureCode?: string;
  /** Texte nominatif éventuel (colonne bénéficiaire) — utilisé pour filtrer, non persisté. */
  beneficiaryText?: string;
  confidence: number;
  rawText: string;
  ocrSource: LineExtractionSource;
} & BankPersistedLineFields;

export type ExcelParseResult = {
  rows: ExcelParsedRow[];
  /** Lignes Macif écartées (comptées, rien n’est conservé). */
  excludedCount: number;
  /** Export bancaire « opérations » reconnu. */
  bankOperations: boolean;
  /** Lignes bancaires hors du parcours choisi (autre sens, cotisations, hors santé). */
  ignoredCount: number;
};

const DATE_HEADERS = ['date', 'jour', 'caredate', 'care_date', 'datedusoins'];
const AMOUNT_HEADERS = [
  'montant',
  'amount',
  'total',
  'euros',
  'euro',
  'sum',
  'paye',
  'payé',
  'remboursement',
  'debit',
  'débit',
  'credit',
  'crédit',
  'valeur',
];
const LABEL_HEADERS = [
  'intitule',
  'intitulé',
  'libelle',
  'libellé',
  'label',
  'description',
  'motif',
  'titre',
  'designation',
  'désignation',
];
const REF_HEADERS = ['reference', 'référence', 'ref', 'réf', 'numero', 'numéro'];
const CODE_HEADERS = [
  'code',
  'nature',
  'naturecode',
  'codenature',
  'acte',
  'codeacte',
];
const BENEFICIARY_HEADERS = [
  'beneficiaire',
  'beneficiary',
  'assure',
  'assuree',
  'patient',
  'prenomnom',
  'ayantdroit',
];

function normalizeHeader(value: unknown): string {
  return normalizeSearchText(String(value ?? ''), 'compact');
}

function cellToString(value: unknown): string {
  if (value == null) {
    return '';
  }
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Dates Excel sérialisées (nombre de jours depuis 1899-12-30).
    if (value > 30000 && value < 60000) {
      const parsed = XLSX.SSF.parse_date_code(value);
      if (parsed) {
        return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
      }
    }
    // Montant éventuel
    if (Number.isInteger(value)) {
      return String(value);
    }
    return value.toFixed(2).replace('.', ',');
  }
  return String(value).trim();
}

function findColumnIndex(
  headers: string[],
  candidates: string[],
): number | undefined {
  for (let i = 0; i < headers.length; i += 1) {
    if (candidates.includes(headers[i])) {
      return i;
    }
  }
  return undefined;
}

function cellLooksNegative(raw: string): boolean {
  const compact = raw
    .trim()
    .replace(/\u00a0/g, '')
    .replace(/\s/g, '')
    .replace(/€/gi, '')
    .replace(/EUR/gi, '');
  return (
    compact.startsWith('-') ||
    compact.startsWith('−') ||
    /^\(.+\)$/.test(raw.trim())
  );
}

/**
 * Montant cellule → centimes.
 * Par défaut, valeur absolue (débits bancaires / tickets souvent négatifs).
 * `keepSign` : relevé CPAM — une retenue −21,00 reste −2100.
 * 0 / vide → undefined.
 */
function amountFromCell(
  raw: string,
  options?: { keepSign?: boolean },
): number | undefined {
  if (!raw) {
    return undefined;
  }
  const keepSign = options?.keepSign === true;
  const negative = cellLooksNegative(raw);
  let text = raw.trim();
  // Format comptable Excel « (25,50) » = négatif.
  const paren = text.match(/^\((.+)\)$/);
  if (paren) {
    text = `-${paren[1].trim()}`;
  }

  const forHeuristic =
    text.includes(',') || text.includes('.') || /€|EUR/i.test(text)
      ? /€|EUR/i.test(text)
        ? text
        : `${text} €`
      : text;
  const fromHeuristic = extractAmountCents(forHeuristic);
  if (fromHeuristic != null) {
    // extractAmountCents ignore le signe ; on le rétablit pour un relevé CPAM.
    if (keepSign && negative) {
      return -fromHeuristic;
    }
    return fromHeuristic;
  }

  const normalized = text
    .replace(/\u00a0/g, '')
    .replace(/\s/g, '')
    .replace(/€/gi, '')
    .replace(/EUR/gi, '')
    .replace('−', '-')
    .replace(',', '.');
  const asNumber = Number(normalized);
  if (!Number.isFinite(asNumber) || asNumber === 0) {
    return undefined;
  }
  const signedEuros = keepSign ? asNumber : Math.abs(asNumber);
  // Entier sans décimale → euros entiers (ex. -30 → ±3000 centimes).
  if (
    Number.isInteger(asNumber) &&
    !text.includes(',') &&
    !text.includes('.')
  ) {
    return Math.round(signedEuros * 100);
  }
  return Math.round(signedEuros * 100);
}

function inferYearFromText(text: string, fallbackYear: number): number {
  const full = text.match(/\b\d{2}[./-]\d{2}[./-](20\d{2})\b/);
  if (full?.[1]) {
    return Number(full[1]);
  }
  const iso = text.match(/\b(20\d{2})-\d{2}-\d{2}\b/);
  if (iso?.[1]) {
    return Number(iso[1]);
  }
  const year = text.match(/\b(20\d{2})\b/);
  if (year?.[1]) {
    return Number(year[1]);
  }
  return fallbackYear;
}

function dateFromJjMm(raw: string, year: number): string | undefined {
  const match = raw.trim().match(/^(\d{1,2})[/.-](\d{1,2})$/);
  if (!match) {
    return undefined;
  }
  const day = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2000) {
    return undefined;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function dateFromCell(raw: string, fallbackYear?: number): string | undefined {
  if (!raw) {
    return undefined;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw;
  }
  const full = extractDate(raw);
  if (full) {
    return full;
  }
  if (fallbackYear != null) {
    return dateFromJjMm(raw, fallbackYear);
  }
  return undefined;
}

/**
 * Parse un classeur Excel (.xlsx / .xls) en lignes date / montant / intitulé.
 * Première feuille ; en-têtes FR/EN reconnus, sinon heuristique ligne par ligne.
 * Filtre optionnel Consultation / Pharmacie (tickets / photos de dépense).
 * Un relevé CPAM conserve le signe des retenues et n’applique pas ce filtre.
 *
 * **Mutuelle** (`releve_mutuelle`) : utiliser `parseMutuelleExcelBuffer`
 * (modèle strict Date des soins · Date du virement · Montant · Intitulé · Référence ;
 * l’ancien modèle Date · Montant · Intitulé · Référence reste lisible) — pas ce parseur.
 */
export function parseExcelBuffer(
  data: ArrayBuffer,
  proofType: ProofType,
  careCategory?: CareImportCategory,
): ExcelParsedRow[] {
  return parseExcelBufferDetailed(data, proofType, careCategory).rows;
}

/**
 * Export bancaire « opérations » : « Virements reçus » garde les crédits CPAM
 * et mutuelle, « Dépenses engagées » les paiements de soins. Montant en
 * valeur absolue, sens porté par le parcours.
 */
function bankOperationsToExcelRows(
  rows: (string | number | Date | null)[][],
  proofType: ProofType,
): ExcelParseResult {
  const parsed = parseBankOperationsRows(rows);
  const kept: ExcelParsedRow[] = [];
  let ignoredCount = 0;
  for (const row of parsed.rows) {
    const wanted =
      proofType === 'virement_banque'
        ? row.kind === 'credit_cpam' || row.kind === 'credit_mutuelle'
        : row.kind === 'paiement_soin';
    if (!wanted) {
      ignoredCount += 1;
      continue;
    }
    const amountCents = Math.abs(row.amountCents);
    const bankSource = bankSourceForKind(row.kind);
    kept.push({
      date: row.operationDate,
      amountCents,
      label: row.label,
      confidence: row.confidence,
      rawText: [row.operationDate, row.label, centsToPlainEuro(amountCents)].join(
        ' · ',
      ),
      ocrSource: 'excel',
      bankClassification: row.classification,
      ...(bankSource ? { bankSource } : {}),
    });
  }
  return {
    rows: kept,
    excludedCount: parsed.excludedCount,
    bankOperations: true,
    ignoredCount,
  };
}

export function parseExcelBufferDetailed(
  data: ArrayBuffer,
  proofType: ProofType,
  careCategory?: CareImportCategory,
): ExcelParseResult {
  if (proofType === 'releve_mutuelle') {
    throw new Error(
      'Pour la mutuelle, utilisez le modèle Excel SRS (bouton « Télécharger le modèle ») — parse générique désactivé.',
    );
  }
  const workbook = XLSX.read(data, {
    type: 'array',
    cellDates: true,
  });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return { rows: [], excludedCount: 0, bankOperations: false, ignoredCount: 0 };
  }
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<(string | number | Date | null)[]>(
    sheet,
    {
      header: 1,
      defval: '',
      raw: true,
    },
  );

  if (rows.length === 0) {
    return { rows: [], excludedCount: 0, bankOperations: false, ignoredCount: 0 };
  }

  if (
    (proofType === 'virement_banque' || proofType === 'paiement_soin') &&
    looksLikeBankOperationsSheet(rows)
  ) {
    return bankOperationsToExcelRows(rows, proofType);
  }

  let excludedCount = 0;
  const flat = rows
    .map((row) => (row ?? []).map(cellToString).filter(Boolean).join('  '))
    .filter(Boolean)
    .join('\n');

  if (proofType === 'virement_banque' && looksLikeBanqueReleve(flat)) {
    const banque = parseBanqueReleveDetailed(flat);
    if (banque.rows.length > 0) {
      return {
        rows: banque.rows.map((parsed) => ({
          date: parsed.date,
          amountCents: parsed.amountCents,
          label: parsed.label,
          confidence: parsed.confidence,
          rawText: banqueCreditRawSummary(parsed),
          ocrSource: 'excel' as const,
          bankSource: 'cpam' as const,
          bankClassification: 'libelle' as const,
        })),
        excludedCount: banque.excludedCount,
        bankOperations: false,
        ignoredCount: 0,
      };
    }
    // Layout BP reconnu mais parse vide (tableau Date / Crédit / Libellé) :
    // repli sur le parseur colonnes ci-dessous.
  }

  const headerCells = (rows[0] ?? []).map(cellToString);
  const normalizedHeaders = headerCells.map(normalizeHeader);
  const dateCol = findColumnIndex(normalizedHeaders, DATE_HEADERS);
  const creditCol =
    proofType === 'virement_banque'
      ? findColumnIndex(normalizedHeaders, ['credit', 'crédit'])
      : undefined;
  const amountCol =
    creditCol ?? findColumnIndex(normalizedHeaders, AMOUNT_HEADERS);
  const labelCol = findColumnIndex(normalizedHeaders, LABEL_HEADERS);
  const refCol = findColumnIndex(normalizedHeaders, REF_HEADERS);
  const codeCol = findColumnIndex(normalizedHeaders, CODE_HEADERS);
  const beneficiaryCol = findColumnIndex(
    normalizedHeaders,
    BENEFICIARY_HEADERS,
  );
  const hasHeaders =
    dateCol != null ||
    amountCol != null ||
    labelCol != null ||
    refCol != null ||
    codeCol != null ||
    beneficiaryCol != null;

  const dataRows = hasHeaders ? rows.slice(1) : rows;
  const results: ExcelParsedRow[] = [];
  const bankYear =
    proofType === 'virement_banque'
      ? inferYearFromText(flat, new Date().getFullYear())
      : undefined;

  for (const row of dataRows) {
    const cells = (row ?? []).map(cellToString);
    if (cells.every((cell) => !cell)) {
      continue;
    }

    // Ligne Excel = règlement tiers payant CPAM → aucune entrée.
    const rowText = cells.filter(Boolean).join(' ');
    if (mentionsExcludedOrganism(rowText)) {
      excludedCount += 1;
      continue;
    }
    if (isCpamTiersPayantLine(rowText)) {
      continue;
    }

    if (hasHeaders) {
      const dateRaw = dateCol != null ? cells[dateCol] ?? '' : '';
      const amountRaw = amountCol != null ? cells[amountCol] ?? '' : '';
      const labelRaw = labelCol != null ? cells[labelCol] ?? '' : '';
      const refRaw = refCol != null ? cells[refCol] ?? '' : '';
      const codeRaw = codeCol != null ? cells[codeCol] ?? '' : '';
      const beneficiaryRaw =
        beneficiaryCol != null ? cells[beneficiaryCol] ?? '' : '';
      const date = dateFromCell(dateRaw, bankYear);
      const amountCents = amountFromCell(amountRaw, {
        keepSign: proofType === 'releve_cpam',
      });
      const reference = refRaw ? extractReference(refRaw) ?? refRaw : undefined;
      const label =
        labelRaw.trim() ||
        parseOcrText(cells.filter(Boolean), proofType).label;
      const natureCode =
        (codeRaw ? extractNatureCode(`(${codeRaw})`) ?? codeRaw.trim().toUpperCase() : undefined) ||
        extractNatureCode(labelRaw) ||
        extractNatureCode(rowText);
      const beneficiaryText = beneficiaryRaw.trim() || undefined;

      if (date == null && amountCents == null && !labelRaw) {
        continue;
      }

      let confidence = 0.45;
      if (date) confidence += 0.2;
      if (amountCents != null) confidence += 0.25;
      if (label) confidence += 0.05;
      if (reference) confidence += 0.05;

      results.push({
        date,
        amountCents,
        label,
        reference,
        natureCode: natureCode || undefined,
        beneficiaryText,
        confidence: Math.min(0.95, confidence),
        rawText: cells.filter(Boolean).join(' | '),
        ocrSource: 'excel',
      });
      continue;
    }

    const joined = cells.filter(Boolean);
    const parsed = parseOcrText(joined, proofType);
    if (
      parsed.date == null &&
      parsed.amountCents == null &&
      joined.join('').length < 4
    ) {
      continue;
    }
    let amountCents = parsed.amountCents;
    if (proofType === 'releve_cpam') {
      const signedCell = joined.find((cell) => cellLooksNegative(cell));
      const signedAmount = signedCell
        ? amountFromCell(signedCell, { keepSign: true })
        : undefined;
      if (signedAmount != null) {
        amountCents = signedAmount;
      }
    }
    results.push({
      date: parsed.date,
      amountCents,
      label: parsed.label,
      reference: parsed.reference,
      natureCode: parsed.natureCode,
      confidence: Math.max(0.4, parsed.confidence),
      rawText: joined.join('\n'),
      ocrSource: 'excel',
    });
  }

  const scoped =
    proofType === 'virement_banque'
      ? results.filter((row) => isCpamBankCreditLabel(row.label ?? row.rawText))
      : results;

  const filtered =
    !careCategory || !careCategoryAppliesToProofType(proofType)
      ? scoped
      : filterRowsByCareCategory(scoped, careCategory);
  return { rows: filtered, excludedCount, bankOperations: false, ignoredCount: 0 };
}

export async function fetchArrayBuffer(uri: string): Promise<ArrayBuffer> {
  const response = await fetch(uri);
  if (!response.ok) {
    throw new Error(`Impossible de lire le fichier (${response.status}).`);
  }
  return response.arrayBuffer();
}
