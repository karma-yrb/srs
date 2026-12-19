import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  isCpamBankCreditLabel,
  looksLikeBanqueReleve,
  parseBanqueReleveText,
} from './parseBanqueReleve';

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), '__fixtures__');
const fixture = readFileSync(
  join(fixtureDir, 'releve-banque-cpam.txt'),
  'utf8',
);

function extractSection(name: 'A' | 'B' | 'C'): string {
  const start = fixture.indexOf(`--- extrait ${name} ---`);
  const next = fixture.indexOf('--- extrait ', start + 1);
  return fixture.slice(start, next < 0 ? undefined : next);
}

describe('parseBanqueReleveText', () => {
  it('reconnaît un extrait type Banque Postale', () => {
    assert.equal(looksLikeBanqueReleve(extractSection('A')), true);
  });

  it('extrait A : 3 crédits CPAM (dont instantané)', () => {
    const rows = parseBanqueReleveText(extractSection('A'), {
      defaultYear: 2026,
    });
    assert.equal(rows.length, 3);
    assert.deepEqual(
      rows.map((row) => row.amountCents),
      [900, 2700, 6100],
    );
    assert.equal(rows[0].date, '2026-11-05');
    assert.equal(rows[0].label, 'Virement CPAM 77');
    assert.equal(rows[2].date, '2026-11-18');
    assert.equal(rows[2].label, 'Virement instantané · Remboursements CPAM');
    for (const row of rows) {
      assert.equal(row.label.includes('ASSURE'), false);
      assert.equal(/\d{10,}/.test(row.label), false);
    }
  });

  it('extrait B : ignore cotisation et virement perso', () => {
    const rows = parseBanqueReleveText(extractSection('B'), {
      defaultYear: 2026,
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].amountCents, 7940);
    assert.equal(rows[0].date, '2026-09-30');
    assert.equal(
      rows.some((row) => /cotisation|assure alpha/i.test(row.label)),
      false,
    );
  });

  it('extrait C : ignore virement perso et remise de chèques', () => {
    const rows = parseBanqueReleveText(extractSection('C'), {
      defaultYear: 2026,
    });
    assert.equal(rows.length, 2);
    assert.deepEqual(
      rows.map((row) => row.amountCents),
      [2800, 1800],
    );
    assert.equal(rows[0].date, '2026-09-02');
    assert.equal(rows[1].date, '2026-09-11');
  });

  it('gère N virements CPAM (5 lignes)', () => {
    const text = [
      '01/06  VIREMENT DE CPAM 77                                                   9,00',
      '       REFERENCE : 0001',
      '03/06  VIREMENT DE CPAM 77                                                  12,50',
      '05/06  COTISATION MENSUELLE                                                  8,00',
      '08/06  VIREMENT INSTANTANE A                                                16,10',
      '       ASSURE ALPHA Remboursements CPAM',
      '10/06  VIREMENT DE M ASSURE ALPHA                                            7,00',
      '12/06  VIREMENT DE CPAM 75                                                  27,00',
      '15/06  REMISE DE CHEQUES DU 14/06/2026                                      40,00',
      '18/06  VIREMENT DE CPAM 77                                                  18,00',
    ].join('\n');
    const rows = parseBanqueReleveText(text, { defaultYear: 2026 });
    assert.equal(rows.length, 5);
    assert.deepEqual(
      rows.map((row) => row.amountCents),
      [900, 1250, 1610, 2700, 1800],
    );
  });

  it('détecte les libellés CPAM et ignore le reste', () => {
    assert.equal(isCpamBankCreditLabel('VIREMENT DE CPAM 77'), true);
    assert.equal(
      isCpamBankCreditLabel('VIREMENT INSTANTANE A ASSURE ALPHA Remboursements CPAM'),
      true,
    );
    assert.equal(isCpamBankCreditLabel('COTISATION TRIMESTRIELLE'), false);
    assert.equal(isCpamBankCreditLabel('VIREMENT DE M ASSURE ALPHA'), false);
    assert.equal(isCpamBankCreditLabel('REMISE DE CHEQUES DU 09/09/2026'), false);
  });

  it('prend l’année d’une date complète présente sur le relevé', () => {
    const rows = parseBanqueReleveText(extractSection('C'));
    assert.equal(rows[0].date.startsWith('2026-'), true);
  });

  it('extrait un tableau aplati Date / Crédit / Libellé, cotisation ignorée', () => {
    const text = [
      'Date  Crédit  Libellé',
      '05/11/2026  9  VIREMENT DE CPAM 77',
      '18/11/2026  61  VIREMENT INSTANTANE A Remboursements CPAM',
      '02/10/2026  23,10  COTISATION TRIMESTRIELLE',
    ].join('\n');
    assert.equal(looksLikeBanqueReleve(text), true);
    const rows = parseBanqueReleveText(text, { defaultYear: 2026 });
    assert.equal(rows.length, 2);
    assert.deepEqual(
      rows.map((row) => row.amountCents),
      [900, 6100],
    );
    assert.equal(rows[0].date, '2026-11-05');
    assert.equal(
      rows.some((row) => /cotisation/i.test(row.label)),
      false,
    );
  });

  it('lit les dates JJ/MM d’un tableau aplati', () => {
    const text = [
      '05/11  9  VIREMENT DE CPAM 77',
      '18/11  61,00  VIREMENT INSTANTANE A Remboursements CPAM',
    ].join('\n');
    const rows = parseBanqueReleveText(text, { defaultYear: 2026 });
    assert.equal(rows.length, 2);
    assert.equal(rows[0].date, '2026-11-05');
    assert.equal(rows[1].date, '2026-11-18');
  });
});
