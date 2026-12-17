import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  looksLikeCpamReleve,
  parseCpamReleveText,
} from './parseCpamReleve';
import {
  extractAmountCents,
  extractDate,
  extractReference,
  fallbackDemoText,
} from './parseOcrText';
import { shouldDropCpamBlockClosedByTiersPayant } from '@/domain/cpamTiersPayant';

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

  it('exclut le bloc MAU entier clos par réglé le (tiers payant)', () => {
    const text = `
Nature des prestations montant payé base du rembours. taux montant versé
maladie
réf 0010 2601180088888
19/11/2026 MAJO ACTE UNIQUE (MAU) 1,27 1,27 70 % 0,89
réglé le 25/11/2026 au destinataire CABINET MEDICAL DUPONT : 0,89 euro(s)
réf 0010 2601150099999
15/01/2026 GENERALISTE (G) 30,00 25,00 70 % 16,50
`;
    const rows = parseCpamReleveText(text);
    assert.equal(
      rows.some((row) => row.natureCode === 'MAU'),
      false,
      'MAU + réglé le ne doit pas créer de ligne',
    );
    assert.equal(
      rows.some((row) => (row.amountCents ?? 0) === 89),
      false,
      'montant du règlement destinataire absent',
    );
    const generaliste = rows.find((row) => row.natureCode === 'G');
    assert.ok(generaliste);
    assert.equal(generaliste?.amountCents, 1650);
  });

  it('conserve les actes pharmacie malgré un réglé le de groupe', () => {
    const text = `
Nature des prestations montant payé base montant versé
réf 0010 2536410005252
27/12/2025 PHARMACIE (PH7) 1,11 1,11 65 % 0,72
franchise à retenir (FRT) -1,00
27/12/2025 HONOR. DISPENS. (HD7) 1,02 1,02 65 % 0,66
réglé le 02/01/2026 au destinataire SELAS PHARMACIE : 1,38 euro(s)
`;
    const rows = parseCpamReleveText(text, 'pharmacie');
    assert.equal(rows.length, 3);
    assert.ok(rows.every((row) => row.natureCode !== undefined));
    assert.equal(
      rows.some((row) => (row.amountCents ?? 0) === 138),
      false,
    );
  });

  it('ne garde que la section pour [prénom] du bénéficiaire actif', () => {
    const text = readFileSync(
      join(fixtureDir, 'releve-cpam-multi-benef.txt'),
      'utf8',
    );
    const camille = parseCpamReleveText(text, undefined, {
      activeFirstName: 'Camille',
    });
    assert.ok(camille.some((row) => row.natureCode === 'G'));
    assert.ok(camille.some((row) => row.natureCode === 'PFH'));
    assert.equal(
      camille.some((row) => row.natureCode === 'PH7' || row.natureCode === 'MAU'),
      false,
    );

    const yannick = parseCpamReleveText(text, undefined, {
      activeFirstName: 'Yannick',
    });
    assert.equal(
      yannick.some((row) => row.natureCode === 'MAU'),
      false,
      'MAU sous réglé le exclu même pour Yannick',
    );
    assert.ok(yannick.some((row) => row.natureCode === 'PH7'));
    assert.ok(yannick.some((row) => row.natureCode === 'HD7'));
    assert.equal(
      yannick.some((row) => row.natureCode === 'G'),
      false,
    );
  });

  it('démo CPAM : actes conservés, sans totaux réglé le', () => {
    const text = fallbackDemoText('releve_cpam').join('\n');
    const rows = parseCpamReleveText(text);
    assert.equal(rows.length, 15);
    assert.equal(
      rows.some((row) => row.amountCents === 178 || row.amountCents === 2368),
      false,
    );
  });

  it('multi-pages : ignore chrome, clôture MAU par réglé le page suivante', () => {
    const text = readFileSync(
      join(fixtureDir, 'releve-cpam-multipage.txt'),
      'utf8',
    );
    assert.equal(looksLikeCpamReleve(text), true);
    const rows = parseCpamReleveText(text, undefined, {
      activeFirstName: 'Yannick',
    });
    assert.equal(
      rows.some((row) => row.natureCode === 'MAU'),
      false,
      'MAU page 1 + réglé le page 2 → bloc entier exclu',
    );
    assert.equal(
      rows.some((row) => (row.amountCents ?? 0) === 89),
      false,
    );
    assert.ok(rows.some((row) => row.natureCode === 'PH7'));
    assert.ok(rows.some((row) => row.natureCode === 'HD7'));
    assert.ok(rows.some((row) => row.natureCode === 'FRT'));
    assert.equal(rows.length, 3);
  });
});

describe('shouldDropCpamBlockClosedByTiersPayant', () => {
  it('drop MAU / consultation, garde pharmacie', () => {
    assert.equal(
      shouldDropCpamBlockClosedByTiersPayant([{ natureCode: 'MAU' }]),
      true,
    );
    assert.equal(
      shouldDropCpamBlockClosedByTiersPayant([
        { natureCode: 'PH7' },
        { natureCode: 'FRT' },
      ]),
      false,
    );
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
