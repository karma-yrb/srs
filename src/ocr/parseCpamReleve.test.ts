import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  looksLikeCpamReleve,
  parseCpamReleveText,
} from './parseCpamReleve';
import { extractAmountCents, extractDate, extractReference } from './parseOcrText';

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), '__fixtures__');

describe('parseCpamReleveText', () => {
  it('parse la fixture pharmacie (PH7 + HD7 + FRT)', () => {
    const text = readFileSync(
      join(fixtureDir, 'releve-cpam-pharmacie.txt'),
      'utf8',
    );
    assert.equal(looksLikeCpamReleve(text), true);
    const rows = parseCpamReleveText(text, 'pharmacie');
    assert.ok(rows.length >= 2);
    const ph = rows.find((row) => row.natureCode === 'PH7');
    const hd = rows.find((row) => row.natureCode === 'HD7');
    assert.ok(ph);
    assert.ok(hd);
    assert.equal(ph?.reference, '0010-2536410005252');
    assert.equal(ph?.date, '2026-04-27');
    assert.equal(ph?.amountCents, 780);
    assert.equal(hd?.amountCents, 66);
  });

  it('filtre consultation → vide sur un relevé pharmacie', () => {
    const text = readFileSync(
      join(fixtureDir, 'releve-cpam-pharmacie.txt'),
      'utf8',
    );
    const rows = parseCpamReleveText(text, 'consultation');
    assert.equal(rows.length, 0);
  });
});

describe('parseOcrText extractors', () => {
  it('extrait date, montant et réf', () => {
    assert.equal(extractDate('Soin du 27/04/2026'), '2026-04-27');
    assert.equal(extractAmountCents('Payé 16,70 €'), 1670);
    assert.equal(
      extractReference('réf 0010 2536410005252'),
      '0010-2536410005252',
    );
  });
});
