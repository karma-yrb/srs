/**
 * Modèle Excel calibré pour l’import mutuelle (date · montant · intitulé · réf).
 * Remplace le parse multi-formats : seuls ces en-têtes sont acceptés.
 */

import * as XLSX from 'xlsx';
import { extractAmountCents, extractDate } from '@/ocr/parseOcrText';
import type { LineExtractionSource } from '@/types/preuve';
import { normalizeSearchText } from '@/utils/text';

/** En-têtes exacts du modèle (affichage Excel). */
export const MUTUELLE_TEMPLATE_HEADERS = [
  'Date',
  'Montant',
  'Intitulé',
  'Référence',
] as const;

/** Noms normalisés (compact) attendus — alignés sur MutualReimbursement. */
export const MUTUELLE_REQUIRED_HEADERS = [
  'date',
  'montant',
  'intitule',
  'reference',
] as const;

export const MUTUELLE_TEMPLATE_FILENAME =
  'srs-modele-remboursements-mutuelle.xlsx';

export const MUTUELLE_TEMPLATE_SHEET = 'Mutuelle';

/** Lignes d’exemple fictives — pas de PII. */
export const MUTUELLE_TEMPLATE_EXAMPLE_ROWS: readonly (string | number)[][] = [
  ['15/01/2026', '12,50', 'Consultation généraliste', 'EXEMPLE-1'],
  ['03/02/2026', '8,40', 'Soins infirmiers', 'EXEMPLE-2'],
];

export type MutuelleExcelRow = {
  date?: string;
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
    { wch: 12 },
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
 * Parse strict du modèle mutuelle. Rejette tout autre jeu d’en-têtes.
 * Pas de rawText (minimisation) — uniquement date / montant / intitulé / réf.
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
      'Fichier Excel vide. Téléchargez le modèle mutuelle SRS (colonnes Date, Montant, Intitulé, Référence).',
    );
  }

  const headerCells = (rows[0] ?? []).map(cellToString);
  const normalizedHeaders = headerCells.map(normalizeHeader).filter(Boolean);

  if (normalizedHeaders.length === 0) {
    throw new MutuelleExcelFormatError(
      'En-têtes manquants. Le fichier doit commencer par : Date · Montant · Intitulé · Référence.',
    );
  }

  const dateCol = findColumnIndex(normalizedHeaders, 'date');
  const amountCol = findColumnIndex(normalizedHeaders, 'montant');
  const labelCol = findColumnIndex(normalizedHeaders, 'intitule');
  const refCol = findColumnIndex(normalizedHeaders, 'reference');

  const missing: string[] = [];
  if (dateCol == null) missing.push('Date');
  if (amountCol == null) missing.push('Montant');
  if (labelCol == null) missing.push('Intitulé');
  if (refCol == null) missing.push('Référence');

  if (missing.length > 0) {
    throw new MutuelleExcelFormatError(
      `Format mutuelle non reconnu (colonnes manquantes : ${missing.join(', ')}). Téléchargez le modèle SRS et conservez les en-têtes Date, Montant, Intitulé, Référence.`,
    );
  }

  // Rejette les en-têtes « proches » d’autres formats (Débit, Libellé, Amount…).
  const allowed = new Set<string>(MUTUELLE_REQUIRED_HEADERS);
  const unexpected = normalizedHeaders.filter((header) => !allowed.has(header));
  if (unexpected.length > 0) {
    throw new MutuelleExcelFormatError(
      `Colonnes non supportées (${headerCells.filter((_, i) => normalizedHeaders[i] && !allowed.has(normalizedHeaders[i])).join(', ')}). Utilisez uniquement le modèle mutuelle SRS.`,
    );
  }

  const results: MutuelleExcelRow[] = [];
  for (const row of rows.slice(1)) {
    const cells = (row ?? []).map(cellToString);
    if (cells.every((cell) => !cell)) {
      continue;
    }

    const dateRaw = cells[dateCol!] ?? '';
    const amountRaw = cells[amountCol!] ?? '';
    const labelRaw = (cells[labelCol!] ?? '').trim();
    const refRaw = (cells[refCol!] ?? '').trim();

    // Ignore les lignes d’exemple encore présentes (facultatif : l’utilisateur peut les garder ou les effacer).
    const date = dateFromCell(dateRaw);
    const amountCents = amountFromCell(amountRaw);
    const reference = refRaw || undefined;
    const label = labelRaw || undefined;

    if (date == null && amountCents == null && !label && !reference) {
      continue;
    }

    let confidence = 0.55;
    if (date) confidence += 0.15;
    if (amountCents != null) confidence += 0.2;
    if (label) confidence += 0.05;
    if (reference) confidence += 0.05;

    results.push({
      date,
      amountCents,
      label,
      reference,
      confidence: Math.min(0.95, confidence),
      ocrSource: 'excel',
    });
  }

  return results;
}
