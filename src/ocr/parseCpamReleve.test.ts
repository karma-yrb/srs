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
    const rows = parseCpamReleveText(text);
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

  it('ne filtre plus un relevé pharmacie comme une consultation', () => {
    const text = readFileSync(
      join(fixtureDir, 'releve-cpam-pharmacie.txt'),
      'utf8',
    );
    const rows = parseCpamReleveText(text);
    assert.ok(rows.some((row) => row.natureCode === 'PH7'));
    assert.ok(rows.some((row) => row.natureCode === 'HD7'));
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
    const rows = parseCpamReleveText(text);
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
    const camille = parseCpamReleveText(text, {
      activeFirstName: 'Camille',
    });
    assert.ok(camille.some((row) => row.natureCode === 'G'));
    assert.ok(camille.some((row) => row.natureCode === 'PFH'));
    assert.equal(
      camille.some((row) => row.natureCode === 'PH7' || row.natureCode === 'MAU'),
      false,
    );

    const yannick = parseCpamReleveText(text, {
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
    const rows = parseCpamReleveText(text, {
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

  it('fixture Ameli nov 2026 : remboursements ALPHA, exclut réglé le / BETA / MAU / APC', () => {
    const text = readFileSync(
      join(fixtureDir, 'releve-cpam-ameli-novembre-2026.txt'),
      'utf8',
    );
    assert.equal(looksLikeCpamReleve(text), true);

    const alpha = parseCpamReleveText(text, {
      activeFirstName: 'Alpha',
    });

    // Vos remboursements : téléséance + séance.
    const teleséance = alpha.find((row) => row.natureCode === 'PSS');
    assert.ok(teleséance);
    assert.equal(teleséance?.amountCents, 3000);
    assert.equal(teleséance?.reference, '0034-2630355019902');
    const seance = alpha.find((row) => row.natureCode === 'APS');
    assert.ok(seance);
    assert.equal(seance?.amountCents, 3000);

    // Franchises différées (négatives), pas les totaux « le JJ/MM : X euro(s) ».
    assert.ok(
      alpha.some(
        (row) =>
          row.natureCode === 'FRT' &&
          row.amountCents === -1200 &&
          row.date === '2026-11-01',
      ),
    );
    assert.equal(
      alpha.some((row) => row.amountCents === 900 || row.amountCents === 2700),
      false,
      'totaux de virement assuré exclus',
    );

    // Blocs réglé le hors pharmacie exclus (APC / PFT / biologie / AMI / MAU).
    assert.equal(
      alpha.some((row) => row.natureCode === 'APC'),
      false,
      'APC + réglé le exclu',
    );
    assert.equal(
      alpha.some((row) => row.natureCode === 'MAU'),
      false,
      'MAU page 5 + réglé le exclu',
    );
    assert.equal(
      alpha.some((row) => row.natureCode === 'B' || row.natureCode === 'AMI'),
      false,
    );
    assert.equal(
      alpha.some((row) => (row.amountCents ?? 0) === 4200),
      false,
    );
    assert.equal(
      alpha.some((row) => (row.amountCents ?? 0) === 81),
      false,
      '0,81 € MAU absent',
    );

    // Pharmacie ALPHA conservée (quantités HD7 / FRT, UPH).
    assert.ok(alpha.some((row) => row.natureCode === 'PH7'));
    assert.ok(
      alpha.some((row) => row.natureCode === 'HD7' && row.amountCents === 729),
      '11 HD7 → 7,29 €',
    );
    assert.ok(
      alpha.some((row) => row.natureCode === 'FRT' && row.amountCents === -1100),
      '11 FRT → -11,00 €',
    );
    assert.ok(alpha.some((row) => row.natureCode === 'UPH'));

    // Pas de lignes BETA.
    assert.equal(
      alpha.some((row) => row.natureCode === 'PHN' || row.natureCode === 'PAN'),
      false,
    );

    const beta = parseCpamReleveText(text, {
      activeFirstName: 'Beta',
    });
    assert.ok(beta.some((row) => row.natureCode === 'PHN'));
    assert.ok(beta.some((row) => row.natureCode === 'PAN'));
    assert.ok(
      beta.some((row) => row.natureCode === 'HD7' && row.amountCents === 133),
      '2 HD7 → 1,33 €',
    );
    assert.equal(
      beta.some((row) => row.natureCode === 'PSS' || row.natureCode === 'APS'),
      false,
    );
    assert.equal(
      beta.some((row) => row.natureCode === 'AMI'),
      false,
      'AMI BETA + réglé le infirmier exclu',
    );
  });

  it('import sans filtre : téléséance, séance et retenues du lot', () => {
    const text = readFileSync(
      join(fixtureDir, 'releve-cpam-ameli-novembre-2026.txt'),
      'utf8',
    );
    const alpha = parseCpamReleveText(text, { activeFirstName: 'Alpha' });

    const teleséance = alpha.find((row) => row.natureCode === 'PSS');
    assert.ok(teleséance);
    assert.equal(teleséance?.amountCents, 3000);

    const seance = alpha.find((row) => row.natureCode === 'APS');
    assert.ok(seance);
    assert.equal(seance?.amountCents, 3000);

    const lot4Novembre = alpha.filter(
      (row) =>
        row.reference === '8954-2630880004861' && (row.amountCents ?? 0) < 0,
    );
    assert.deepEqual(
      lot4Novembre.map((row) => row.amountCents),
      [-100, -300, -200, -100, -100, -100, -1200],
    );
    assert.equal(
      lot4Novembre.reduce((sum, row) => sum + (row.amountCents ?? 0), 0),
      -2100,
    );

    assert.ok(
      alpha.some(
        (row) =>
          row.natureCode === 'PFT' &&
          row.amountCents === -200 &&
          row.date === '2026-11-03',
      ),
      'retenue −2,00 € du lot du 16 novembre',
    );
    assert.ok(
      alpha.some(
        (row) =>
          row.natureCode === 'FRT' &&
          row.amountCents === -100 &&
          row.date === '2026-11-06' &&
          row.reference === '8954-2632080009102',
      ),
      'retenue −1,00 € du lot du 16 novembre',
    );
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
