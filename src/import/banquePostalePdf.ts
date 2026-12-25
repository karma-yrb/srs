/**
 * Relevé PDF La Banque Postale (et mises en page Date · Opérations · Débit ·
 * Crédit) lu par position : le sens vient de la colonne, pas du libellé.
 *
 * - Seules les sections compte courant comptent ; toute section d’épargne
 *   (« Comptes d’Épargne », « Livret … ») est ignorée, même un crédit CPAM.
 * - Date JJ/MM de la colonne Date, année prise à la fin du relevé (bascule
 *   décembre → janvier).
 * - Libellé sur plusieurs lignes lu pour classer, jamais conservé : seuls
 *   sortent date, montant signé et intitulé assaini.
 * - Lignes exclues comptées puis oubliées.
 */

import { mentionsExcludedOrganism } from '@/domain/banque/excludedLines';
import {
  classifyBankOperation,
  mentionsCpamIssuer,
  type BankOperationKind,
} from '@/import/bankOperationsExcel';
import type { BankClassification } from '@/types/preuve';
import { normalizeSearchText } from '@/utils/text';

export type PdfTextItem = {
  str: string;
  x: number;
  y: number;
  width: number;
};

export type BankStatementOperation = {
  operationDate: string;
  /** Signé : négatif = débit, positif = crédit. */
  amountCents: number;
  kind: BankOperationKind;
  label: string;
  classification: BankClassification;
  confidence: number;
};

export type BankStatementPdfParse = {
  operations: BankStatementOperation[];
  /** Lignes exclues du compte courant. */
  excludedCount: number;
};

type PdfjsLikeItem = {
  str?: string;
  transform?: number[];
  width?: number;
};

export function toPdfTextItems(items: readonly PdfjsLikeItem[]): PdfTextItem[] {
  const out: PdfTextItem[] = [];
  for (const item of items) {
    const str = typeof item?.str === 'string' ? item.str : '';
    if (!str.trim() || !item.transform) {
      continue;
    }
    out.push({
      str,
      x: item.transform[4] ?? 0,
      y: item.transform[5] ?? 0,
      width: item.width ?? 0,
    });
  }
  return out;
}

type Row = { y: number; items: PdfTextItem[]; text: string };

const ROW_TOLERANCE = 2.5;

function groupRows(items: readonly PdfTextItem[]): Row[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Row[] = [];
  for (const item of sorted) {
    const row = rows.find((candidate) => Math.abs(candidate.y - item.y) <= ROW_TOLERANCE);
    if (row) {
      row.items.push(item);
    } else {
      rows.push({ y: item.y, items: [item], text: '' });
    }
  }
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    row.text = row.items
      .map((item) => item.str.trim())
      .filter(Boolean)
      .join(' ')
      .replace(/[\u00a0\u202f]/g, ' ');
  }
  return rows;
}

type Columns = {
  dateX: number;
  labelX: number;
  debitRight: number;
  creditRight: number;
};

function headerColumns(row: Row): Columns | null {
  const find = (re: RegExp) =>
    row.items.find((item) => re.test(normalizeSearchText(item.str)));
  const date = find(/^date$/);
  const debit = find(/^debit\b/);
  const credit = find(/^credit\b/);
  if (!date || !debit || !credit || debit.x >= credit.x) {
    return null;
  }
  const label = find(/^(?:operations?|libelle)\b/);
  return {
    dateX: date.x,
    labelX: label?.x ?? date.x + date.width + 10,
    debitRight: debit.x + debit.width,
    creditRight: credit.x + credit.width,
  };
}

export function looksLikeBankStatementPdf(pages: readonly PdfTextItem[][]): boolean {
  return pages.some((page) => groupRows(page).some((row) => headerColumns(row) != null));
}

const SAVINGS_HEADER_RE =
  /^(?:comptes? d epargne|livret\b|compte sur livret|plan d epargne|ldds\b|lep\b|pel\b|cel\b|epargne\b)/;
const CURRENT_HEADER_RE =
  /^(?:vos operations )?(?:compte courant|compte cheques?|compte de depot)\b/;
const CLOSING_ROW_RE =
  /^(?:total des operations|nouveau solde|ancien solde|solde\b|page \d+ \d+$)/;

/** « 30/09 » seul, ou collé au début du libellé dans le même fragment. */
const DATE_CELL_RE = /^(\d{2})[/.](\d{2})(?:\s+(.+))?$/;
const AMOUNT_CELL_RE = /^\d{1,3}(?:[\s\u00a0\u202f]\d{3})*,\d{2}$/;
const FULL_DATE_RE = /(\d{2})\/(\d{2})\/(20\d{2})/;
const MONTHS = [
  'janvier',
  'fevrier',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'aout',
  'septembre',
  'octobre',
  'novembre',
  'decembre',
];

/** Fin de période du relevé : « Nouveau solde au », sinon en-tête daté. */
function statementEnd(rows: Row[]): { year: number; month: number } | undefined {
  const pick = (re: RegExp) => {
    for (const row of rows) {
      if (!re.test(normalizeSearchText(row.text))) {
        continue;
      }
      const match = row.text.match(FULL_DATE_RE);
      if (match) {
        return { year: Number(match[3]), month: Number(match[2]) };
      }
    }
    return undefined;
  };
  const fromBalance = pick(/^nouveau solde au\b/) ?? pick(/^releve n\b/);
  if (fromBalance) {
    return fromBalance;
  }
  for (const row of rows) {
    const hay = normalizeSearchText(row.text);
    const edited = hay.match(/\bedite le \d{1,2} ([a-z]+) (20\d{2})\b/);
    const month = edited ? MONTHS.indexOf(edited[1]) + 1 : 0;
    if (edited && month > 0) {
      return { year: Number(edited[2]), month };
    }
  }
  return undefined;
}

function isoDate(day: number, month: number, year: number): string | undefined {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return undefined;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function amountCents(raw: string): number {
  return Math.round(Number(raw.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')) * 100);
}

type RawOperation = {
  day: number;
  month: number;
  signedCents: number;
  lines: string[];
};

function readOperationRow(row: Row, columns: Columns): RawOperation | null {
  const [first, ...rest] = row.items;
  if (!first || Math.abs(first.x - columns.dateX) > 15) {
    return null;
  }
  const date = first.str.trim().match(DATE_CELL_RE);
  if (!date) {
    return null;
  }
  const slack = 30;
  let signedCents: number | undefined;
  const labelParts: string[] = date[3] ? [date[3]] : [];
  for (const item of rest) {
    const text = item.str.trim();
    const right = item.x + item.width;
    if (AMOUNT_CELL_RE.test(text) && item.x > columns.labelX + 40) {
      const toDebit = Math.abs(right - columns.debitRight);
      const toCredit = Math.abs(right - columns.creditRight);
      if (Math.min(toDebit, toCredit) <= slack) {
        const cents = amountCents(text);
        signedCents = toDebit < toCredit ? -cents : cents;
        continue;
      }
    }
    labelParts.push(text);
  }
  if (signedCents == null || signedCents === 0) {
    return null;
  }
  return {
    day: Number(date[1]),
    month: Number(date[2]),
    signedCents,
    lines: [labelParts.join(' ')],
  };
}

const PERSON_TRANSFER_RE =
  /^virement (?:instantane )?(?:wero )?(?:de |a )?(?:m|mme|mr|mlle|melle|mmes|mm)\b/;

/**
 * Classement de l’export Excel, plus strict sur l’émetteur : un crédit n’est
 * CPAM que si la première ligne nomme la CPAM, et un virement de particulier
 * n’est jamais un remboursement, même annoté « cpam » ou « mutuelle ».
 */
function classifyStatementOperation(op: RawOperation) {
  const head = normalizeSearchText(op.lines[0]);
  const combined = op.lines.join(' ');
  const base = classifyBankOperation({ label: combined, amountCents: op.signedCents });
  if (op.signedCents > 0) {
    if (base.kind === 'credit_cpam' && !mentionsCpamIssuer(op.lines[0])) {
      return classifyBankOperation({ label: 'crédit', amountCents: op.signedCents });
    }
    if (base.kind === 'credit_mutuelle' && PERSON_TRANSFER_RE.test(head)) {
      return classifyBankOperation({ label: 'crédit', amountCents: op.signedCents });
    }
    if (base.kind === 'credit_cpam') {
      const dept = head.match(/\bcpam (\d{2,3})\b/);
      return dept ? { ...base, label: `Virement CPAM ${dept[1]}` } : base;
    }
  }
  return base;
}

/**
 * Lit les opérations du compte courant d’un relevé PDF à colonnes
 * Débit / Crédit. `fallbackYear` sert si le relevé ne porte aucune date.
 */
export function parseBankStatementPdf(
  pages: readonly PdfTextItem[][],
  fallbackYear = new Date().getFullYear(),
): BankStatementPdfParse {
  const pageRows = pages.map(groupRows);
  const end = statementEnd(pageRows.flat());
  const raw: RawOperation[] = [];
  let section: 'courant' | 'epargne' | 'inconnue' = 'inconnue';
  let columns: Columns | null = null;

  for (const rows of pageRows) {
    let current: RawOperation | null = null;
    const close = () => {
      if (current && section !== 'epargne') {
        raw.push(current);
      }
      current = null;
    };
    for (const row of rows) {
      const header = headerColumns(row);
      if (header) {
        close();
        columns = header;
        continue;
      }
      const hay = normalizeSearchText(row.text);
      const startsLeft = columns == null || row.items[0].x < columns.labelX - 15;
      const op = columns ? readOperationRow(row, columns) : null;
      if (op) {
        close();
        current = op;
        continue;
      }
      if (startsLeft || CLOSING_ROW_RE.test(hay)) {
        close();
        if (SAVINGS_HEADER_RE.test(hay)) {
          section = 'epargne';
        } else if (CURRENT_HEADER_RE.test(hay)) {
          section = 'courant';
        }
        continue;
      }
      if (current) {
        (current as RawOperation).lines.push(row.text);
      }
    }
    close();
  }

  const operations: BankStatementOperation[] = [];
  let excludedCount = 0;
  for (const op of raw) {
    if (mentionsExcludedOrganism(op.lines.join(' '))) {
      excludedCount += 1;
      continue;
    }
    const year = end ? (op.month > end.month ? end.year - 1 : end.year) : fallbackYear;
    const operationDate = isoDate(op.day, op.month, year);
    if (!operationDate) {
      continue;
    }
    operations.push({
      operationDate,
      amountCents: op.signedCents,
      ...classifyStatementOperation(op),
    });
  }
  return { operations, excludedCount };
}
