import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assessCpamReleveCompleteness,
  extractAmeliPageMarks,
} from '@/domain/cpam/cpamReleveCompleteness';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCpamReleve } from '@/ocr/parseCpamReleve';

const fixtureDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../ocr/__fixtures__',
);

const PAGE_1 = `
Page 1/3
Relevé de prestations
Voici le détail des versements vous concernant pour la période du 01/03/2026 au 31/03/2026 .
Nature des prestations montant payé base du rembours. taux montant versé
vos remboursements de soins
pour CAMILLE né(e) le 01/01/1990
maladie
réf 0010 2603010000001
10/03/2026 GENERALISTE (G) 30,00 30,00 70 % 21,00
participation forfaitaire (PFH) -2,00
`.trim();

const PAGE_2 = `
Page 2/3
Voici le détail des versements vous concernant pour la période du 01/03/2026 au 31/03/2026 .
Nature des prestations montant payé base du rembours. taux montant versé
vos remboursements de soins
maladie
réf 0010 2603010000002
11/03/2026 SPECIALISTE (CS) 50,00 30,00 70 % 19,00
16/02/2026 PHARMACIE pour CAMILLE né(e) le (2610000001) -1,00
18/02/2026 G pour CAMILLE né(e) le (2610000002) -2,00
`.trim();

const PAGE_3 = `
Page 3/3
Voici le détail des versements vous concernant pour la période du 01/03/2026 au 31/03/2026 .
Nature des prestations montant payé base du rembours. taux montant versé
vos remboursements de soins
20/02/2026 PHARMACIE pour CAMILLE né(e) le (2610000003) -4,00
le 12/03/2026 : 31,00 euro(s)
pour information
réf 0010 2603010000004
08/03/2026 PHARMACIE (PH7) 4,53 4,53 65 % 2,94
réglé le 13/03/2026 au destinataire PHARMACIE EXEMPLE : 2,94 euro(s)
`.trim();

const COMPLETE = [PAGE_1, PAGE_2, PAGE_3].join('\f');

const LOT_MISMATCH = `
Page 1/1
Voici le détail des versements vous concernant pour la période du 01/03/2026 au 31/03/2026 .
Nature des prestations montant payé base du rembours. taux montant versé
vos remboursements de soins
réf 0010 2603010000099
10/03/2026 GENERALISTE (G) 30,00 30,00 70 % 21,00
le 12/03/2026 : 0,00 euro(s)
`.trim();

describe('extractAmeliPageMarks', () => {
  it('lit Page 2/4 sans prendre une date pour une page', () => {
    assert.deepEqual(extractAmeliPageMarks('Page 2/4\n10/03/2026 GENERALISTE'), [
      { current: 2, total: 4 },
    ]);
    assert.deepEqual(extractAmeliPageMarks('versement du 03/02/2026'), []);
    assert.deepEqual(
      extractAmeliPageMarks('période du 01/11/2026 au 30/11/2026'),
      [],
    );
    assert.deepEqual(extractAmeliPageMarks('2/4'), [{ current: 2, total: 4 }]);
  });
});

describe('assessCpamReleveCompleteness', () => {
  it('relevé fictif complet : aucun avertissement', () => {
    const releve = parseCpamReleve(COMPLETE, { activeFirstName: 'Camille' });
    const result = assessCpamReleveCompleteness({
      text: COMPLETE,
      rows: releve.rows,
      paymentTotals: releve.paymentTotals,
    });
    assert.equal(result.incomplete, false);
    assert.equal(result.notice, undefined);
    assert.equal(releve.incompleteNotice, undefined);
    const verse = releve.rows.find((row) => row.natureCode === 'G');
    assert.equal(verse?.date, '2026-03-10');
    assert.equal(verse?.paymentDate, '2026-03-12');
    assert.notEqual(verse?.paymentDate, verse?.date);
  });

  it('page seule : pagination incomplète et lignes sans date de versement', () => {
    const releve = parseCpamReleve(PAGE_2, { activeFirstName: 'Camille' });
    assert.ok(releve.rows.length >= 1);
    assert.ok(
      releve.rows
        .filter((row) => row.section === 'remboursements')
        .every((row) => row.paymentDate == null),
    );
    const result = assessCpamReleveCompleteness({
      text: PAGE_2,
      rows: releve.rows,
      paymentTotals: releve.paymentTotals,
    });
    assert.equal(result.incomplete, true);
    assert.equal(
      result.notice,
      'Relevé incomplet : 1 page sur 3. Importez le relevé entier.',
    );
    assert.equal(releve.incompleteNotice, result.notice);
  });

  it('dernière page seule : pagination incomplète', () => {
    const releve = parseCpamReleve(PAGE_3, { activeFirstName: 'Camille' });
    assert.deepEqual(releve.paymentTotals, [
      { date: '2026-03-12', amountCents: 3100 },
    ]);
    const result = assessCpamReleveCompleteness({
      text: PAGE_3,
      rows: releve.rows,
      paymentTotals: releve.paymentTotals,
    });
    assert.equal(result.incomplete, true);
    assert.match(result.notice ?? '', /1 page sur 3/);
  });

  it('lot qui ne tombe pas juste : somme différente du total annoncé', () => {
    const releve = parseCpamReleve(LOT_MISMATCH);
    assert.equal(releve.paymentTotals[0]?.amountCents, 0);
    const sum = releve.rows
      .filter((row) => row.paymentDate === '2026-03-12')
      .reduce((acc, row) => acc + row.amountCents, 0);
    assert.equal(sum, 2100);
    const result = assessCpamReleveCompleteness({
      text: LOT_MISMATCH,
      rows: releve.rows,
      paymentTotals: releve.paymentTotals,
    });
    assert.equal(result.incomplete, true);
    assert.equal(
      result.notice,
      'Le lot du 12/03 ne tombe pas sur 0,00 € : il manque des lignes.',
    );
  });

  it('fixture novembre complète : aucun avertissement', () => {
    const text = readFileSync(
      join(fixtureDir, 'releve-cpam-ameli-novembre-2026.txt'),
      'utf8',
    );
    const releve = parseCpamReleve(text, { activeFirstName: 'Alpha' });
    assert.equal(releve.incompleteNotice, undefined);
  });

  it('pagination absente sur un relevé Ameli mensuel', () => {
    const text = `
Voici le détail des versements vous concernant pour la période du 01/03/2026 au 31/03/2026 .
Nature des prestations montant payé base du rembours. taux montant versé
vos remboursements de soins
réf 0010 2603010000001
10/03/2026 GENERALISTE (G) 30,00 30,00 70 % 21,00
participation forfaitaire (PFH) -2,00
le 12/03/2026 : 19,00 euro(s)
`;
    const releve = parseCpamReleve(text);
    const result = assessCpamReleveCompleteness({
      text,
      rows: releve.rows,
      paymentTotals: releve.paymentTotals,
    });
    assert.equal(result.incomplete, true);
    assert.equal(
      result.notice,
      'Relevé incomplet : pagination absente. Importez le relevé entier.',
    );
  });
});
