/**
 * Modèle Excel calibré pour l’import mutuelle.
 * Nouveau modèle : Date des soins · Date du virement · Montant · Intitulé · Référence.
 * Ancien modèle (Date · Montant · Intitulé · Référence) reste lisible.
 */

import * as XLSX from 'xlsx';
import { extractAmountCents, extractDate } from '@/ocr/parseOcrText';
import type { LineExtractionSource } from '@/types/preuve';
import { normalizeSearchText } from '@/utils/text';

/** En-têtes exacts du modèle actuel (affichage Excel). */
export const MUTUELLE_TEMPLATE_HEADERS = [
  'Date des soins',
  'Date du virement',
  'Montant',
  'Intitulé',
  'Référence',
] as const;

/** Ancien modèle à une seule colonne Date — encore accepté à l’import. */
export const MUTUELLE_LEGACY_TEMPLATE_HEADERS = [
  'Date',
  'Montant',
  'Intitulé',
  'Référence',
] as const;

/** Noms normalisés (compact) du modèle actuel. */
export const MUTUELLE_REQUIRED_HEADERS = [
  'datedessoins',
  'dateduvirement',
  'montant',
  'intitule',
  'reference',
] as const;

/** Noms normalisés de l’ancien modèle. */
export const MUTUELLE_LEGACY_REQUIRED_HEADERS = [
  'date',
  'montant',
  'intitule',
  'reference',
] as const;

export const MUTUELLE_TEMPLATE_FILENAME =
  'srs-modele-remboursements-mutuelle.xlsx';

export const MUTUELLE_TEMPLATE_SHEET = 'Mutuelle';

export const MUTUELLE_TEMPLATE_HEADERS_LABEL =
  'Date des soins · Date du virement · Montant · Intitulé · Référence';

/** Lignes d’exemple fictives — pas de PII. */
export const MUTUELLE_TEMPLATE_EXAMPLE_ROWS: readonly (string | number)[][] = [
  ['15/01/2026', '20/01/2026', '12,50', 'Consultation généraliste', 'EXEMPLE-1'],
  ['03/02/2026', '10/02/2026', '8,40', 'Soins infirmiers', 'EXEMPLE-2'],
];

export type MutuelleExcelRow = {
  /** Date des soins, ou date unique de l’ancien modèle. */
  date?: string;
  /** Date du virement. Absente sur l’ancien modèle (pas de date inventée). */
  paymentDate?: string;
  amountCents?: number;
  label?: string;
  reference?: string;
  confidence: number;
  ocrSource: LineExtractionSource;
};

export class MutuelleExcelFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MutuelleExcelFormatError';
  }
}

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
    if (value > 30000 && value < 60000) {
      const parsed = XLSX.SSF.parse_date_code(value);
      if (parsed) {
        return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
      }
    }
    if (Number.isInteger(value)) {
      return String(value);
    }
    return value.toFixed(2).replace('.', ',');
  }
  return String(value).trim();
}

function amountFromCell(raw: string): number | undefined {
  if (!raw) {
    return undefined;
  }
  let text = raw.trim();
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
    return fromHeuristic;
  }
  const normalized = text
    .replace(/\u00a0/g, '')
    .replace(/\s/g, '')
    .replace(/€/gi, '')
    .replace(/EUR/gi, '')
    .replace(',', '.');
  const asNumber = Number(normalized);
  if (!Number.isFinite(asNumber) || asNumber === 0) {
    return undefined;
  }
  const abs = Math.abs(asNumber);
  if (
    Number.isInteger(asNumber) &&
    !text.includes(',') &&
    !text.includes('.')
  ) {
    return Math.round(abs * 100);
  }
  return Math.round(abs * 100);
}

function dateFromCell(raw: string): string | undefined {
  if (!raw) {
    return undefined;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw;
  }
  return extractDate(raw);
}

function findColumnIndex(
  headers: string[],
  expected: string,
): number | undefined {
  const idx = headers.findIndex((header) => header === expected);
  return idx >= 0 ? idx : undefined;
}

function unexpectedHeaderLabels(
  headerCells: string[],
  normalizedHeaders: string[],
  allowed: Set<string>,
): string {
  return headerCells
    .filter((_, i) => normalizedHeaders[i] && !allowed.has(normalizedHeaders[i]))
    .join(', ');
}

/**
 * Construit le classeur modèle (ArrayBuffer .xlsx) prêt à télécharger / remplir.
 */
export function buildMutuelleTemplateBuffer(): ArrayBuffer {
  const rows: (string | number)[][] = [
    [...MUTUELLE_TEMPLATE_HEADERS],
    ...MUTUELLE_TEMPLATE_EXAMPLE_ROWS.map((row) => [...row]),
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols'] = [
    { wch: 16 },
    { wch: 16 },
    { wch: 10 },
    { wch: 32 },
    { wch: 14 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, MUTUELLE_TEMPLATE_SHEET);
  return XLSX.write(workbook, {
    type: 'array',
    bookType: 'xlsx',
  }) as ArrayBuffer;
}

/**
 * Parse strict du modèle mutuelle. Accepte le modèle actuel (deux dates)
 * et l’ancien modèle à une seule colonne Date. Rejette tout autre jeu d’en-têtes.
 * Pas de rawText (minimisation) — uniquement dates / montant / intitulé / réf.
 */
export function parseMutuelleExcelBuffer(data: ArrayBuffer): MutuelleExcelRow[] {
  const workbook = XLSX.read(data, {
    type: 'array',
    cellDates: true,
  });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new MutuelleExcelFormatError(
      'Fichier Excel vide. Téléchargez le modèle mutuelle SRS et remplissez-le.',
    );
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
    throw new MutuelleExcelFormatError(
      `Fichier Excel vide. Téléchargez le modèle mutuelle SRS (colonnes ${MUTUELLE_TEMPLATE_HEADERS_LABEL}).`,
    );
  }

  const headerCells = (rows[0] ?? []).map(cellToString);
  const normalizedHeaders = headerCells.map(normalizeHeader).filter(Boolean);

  if (normalizedHeaders.length === 0) {
    throw new MutuelleExcelFormatError(
      `En-têtes manquants. Le fichier doit commencer par : ${MUTUELLE_TEMPLATE_HEADERS_LABEL}.`,
    );
  }

  const careDateCol = findColumnIndex(normalizedHeaders, 'datedessoins');
  const transferDateCol = findColumnIndex(normalizedHeaders, 'dateduvirement');
  const legacyDateCol = findColumnIndex(normalizedHeaders, 'date');
  const amountCol = findColumnIndex(normalizedHeaders, 'montant');
  const labelCol = findColumnIndex(normalizedHeaders, 'intitule');
  const refCol = findColumnIndex(normalizedHeaders, 'reference');

  const hasNewDateHeaders = careDateCol != null || transferDateCol != null;
  const isLegacy = !hasNewDateHeaders && legacyDateCol != null;

  const missing: string[] = [];
  if (hasNewDateHeaders) {
    if (careDateCol == null) missing.push('Date des soins');
    if (transferDateCol == null) missing.push('Date du virement');
  } else if (legacyDateCol == null) {
    missing.push('Date des soins');
    missing.push('Date du virement');
  }
  if (amountCol == null) missing.push('Montant');
  if (labelCol == null) missing.push('Intitulé');
  if (refCol == null) missing.push('Référence');

  if (missing.length > 0) {
    throw new MutuelleExcelFormatError(
      `Format mutuelle non reconnu (colonnes manquantes : ${missing.join(', ')}). Téléchargez le modèle SRS et conservez les en-têtes ${MUTUELLE_TEMPLATE_HEADERS_LABEL}. Un ancien fichier Date, Montant, Intitulé, Référence reste lisible.`,
    );
  }

  const allowed = new Set<string>(
    isLegacy ? MUTUELLE_LEGACY_REQUIRED_HEADERS : MUTUELLE_REQUIRED_HEADERS,
  );
  const unexpected = normalizedHeaders.filter((header) => !allowed.has(header));
  if (unexpected.length > 0) {
    throw new MutuelleExcelFormatError(
      `Colonnes non supportées (${unexpectedHeaderLabels(headerCells, headerCells.map(normalizeHeader), allowed)}). Utilisez uniquement le modèle mutuelle SRS.`,
    );
  }

  const results: MutuelleExcelRow[] = [];
  for (const row of rows.slice(1)) {
    const cells = (row ?? []).map(cellToString);
    if (cells.every((cell) => !cell)) {
      continue;
    }

    const dateRaw = isLegacy
      ? (cells[legacyDateCol!] ?? '')
      : (cells[careDateCol!] ?? '');
    const paymentDateRaw = isLegacy ? '' : (cells[transferDateCol!] ?? '');
    const amountRaw = cells[amountCol!] ?? '';
    const labelRaw = (cells[labelCol!] ?? '').trim();
    const refRaw = (cells[refCol!] ?? '').trim();

    // Ignore les lignes d’exemple encore présentes (facultatif : l’utilisateur peut les garder ou les effacer).
    const date = dateFromCell(dateRaw);
    const paymentDate = isLegacy ? undefined : dateFromCell(paymentDateRaw);
    const amountCents = amountFromCell(amountRaw);
    const reference = refRaw || undefined;
    const label = labelRaw || undefined;

    if (
      date == null &&
      paymentDate == null &&
      amountCents == null &&
      !label &&
      !reference
    ) {
      continue;
    }

    let confidence = 0.55;
    if (date) confidence += 0.15;
    if (paymentDate) confidence += 0.05;
    if (amountCents != null) confidence += 0.2;
    if (label) confidence += 0.05;
    if (reference) confidence += 0.05;

    results.push({
      date,
      ...(paymentDate ? { paymentDate } : {}),
      amountCents,
      label,
      reference,
      confidence: Math.min(0.95, confidence),
      ocrSource: 'excel',
    });
  }

  return results;
}
