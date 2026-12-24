import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { before, describe, it } from 'node:test';
import {
  looksLikeBankStatementPdf,
  parseBankStatementPdf,
  toPdfTextItems,
  type PdfTextItem,
} from './banquePostalePdf';
import { parsePdfPages, type PdfPageContent } from './parsePdf';
import { parseBanqueReleveText } from '@/ocr/parseBanqueReleve';

// Relevé fictif : scripts/fixtures/make-releve-lbp-fictif.py
const fixture = join(
  dirname(fileURLToPath(import.meta.url)),
  '__fixtures__',
  'releve-lbp-fictif.pdf',
);

let pages: PdfPageContent[] = [];

before(async () => {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await getDocument({
    data: new Uint8Array(readFileSync(fixture)),
    verbosity: 0,
  }).promise;
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const content = await (await pdf.getPage(n)).getTextContent();
    const items = toPdfTextItems(content.items as never);
    pages.push({ text: items.map((item) => item.str).join('\n'), items });
  }
});

const items = (): PdfTextItem[][] => pages.map((page) => page.items);

describe('relevé PDF La Banque Postale (fictif)', () => {
  it('reconnaît les colonnes Date · Opérations · Débit · Crédit', () => {
    assert.equal(looksLikeBankStatementPdf(items()), true);
  });

  it('ne lit que le compte courant, Macif comptée à part', () => {
    const parsed = parseBankStatementPdf(items());
    assert.equal(parsed.operations.length, 14);
    assert.equal(parsed.excludedCount, 1);
    assert.equal(
      parsed.operations.some((op) => op.amountCents === 9999 || op.amountCents === -3000),
      false,
      'opérations du livret ignorées',
    );
  });

  it('signe le montant par la colonne et date avec bascule d’année', () => {
    const ops = parseBankStatementPdf(items()).operations;
    assert.deepEqual(
      ops.slice(0, 4).map((op) => [op.operationDate, op.amountCents]),
      [
        ['2026-12-29', 4560],
        ['2026-12-30', -2310],
        ['2026-12-31', 700],
        ['2027-01-02', -1840],
      ],
    );
    assert.deepEqual(
      ops.slice(-3).map((op) => [op.operationDate, op.amountCents]),
      [
        ['2027-01-26', 120000],
        ['2027-01-27', -120000],
        ['2027-01-27', 2700],
      ],
    );
  });

  it('Virements reçus : crédits CPAM et mutuelle seulement', () => {
    const result = parsePdfPages(pages, 'virement_banque');
    assert.deepEqual(
      result.rows.map((row) => [row.date, row.amountCents, row.label, row.bankSource]),
      [
        ['2026-12-29', 4560, 'Virement CPAM 77', 'cpam'],
        ['2027-01-06', 1230, 'Virement mutuelle', 'mutuelle'],
        ['2027-01-12', 1610, 'Virement CPAM 77', 'cpam'],
        ['2027-01-27', 2700, 'Virement CPAM 75', 'cpam'],
      ],
    );
    assert.equal(result.excludedCount, 1);
    assert.equal(result.ignoredCount, 10);
  });

  it('un virement instantané émis « Remboursements cpam » n’est pas un crédit CPAM', () => {
    const rows = parsePdfPages(pages, 'virement_banque').rows;
    assert.equal(rows.some((row) => row.date === '2027-01-08'), false);
  });

  it('Dépenses engagées : débits santé seulement', () => {
    const result = parsePdfPages(pages, 'paiement_soin');
    assert.deepEqual(
      result.rows.map((row) => [row.date, row.amountCents, row.label]),
      [
        ['2027-01-02', 1840, 'Carte · Pharmacie'],
        ['2027-01-20', 980, 'Carte · Laboratoire'],
      ],
    );
    assert.equal(result.ignoredCount, 12);
  });

  it('ne garde ni nom, ni compte, ni référence', () => {
    for (const proofType of ['virement_banque', 'paiement_soin'] as const) {
      for (const row of parsePdfPages(pages, proofType).rows) {
        const text = [row.label, row.rawText, row.reference].join(' ');
        assert.equal(/exemple|claire|reference|\d{6,}|FR\d{2}/i.test(text), false, text);
      }
    }
  });
});

describe('relevé Banque Postale en texte (OCR) : sections', () => {
  it('ignore la section épargne et date avec la fin du relevé', () => {
    const text = [
      'Livret d’Épargne Populaire n° 00 000 00X 000   + 1 000,00',
      'Compte Courant Postal n° 00 000 00X 000',
      '29/12  VIREMENT DE CPAM 77                                   45,60',
      '12/01  VIREMENT DE CPAM 77                                   16,10',
      'Nouveau solde au 27/01/2027                                  13,93',
      'Comptes d’Épargne',
      'Livret d’Épargne Populaire n° 00 000 00X 000',
      '05/01  VIREMENT DE CPAM 77                                   99,99',
    ].join('\n');
    const rows = parseBanqueReleveText(text, { defaultYear: 2020 });
    assert.deepEqual(
      rows.map((row) => [row.date, row.amountCents]),
      [
        ['2026-12-29', 4560],
        ['2027-01-12', 1610],
      ],
    );
  });
});
