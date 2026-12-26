import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  cpamRowsToOcrFields,
  looksLikeCpamReleve,
  parseCpamReleve,
  parseCpamReleveForImport,
  parseCpamReleveText,
} from './parseCpamReleve';
import {
  extractAmountCents,
  extractDate,
  extractReference,
} from '@/parsing/extractFields';
import { fallbackDemoText } from '@/parsing/parsePlainText';
import { shouldDropCpamBlockClosedByTiersPayant } from '@/domain/cpam/cpamTiersPayant';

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

    // Franchises différées (négatives). Les totaux restent hors des lignes à valider.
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
      'totaux de versement hors des lignes à valider',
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
    const phn = beta.find((row) => row.natureCode === 'PHN');
    assert.ok(phn);
    assert.equal(phn?.paidCents, 590);
    assert.equal(phn?.amountCents, 0);
    assert.equal(phn?.baseCents, undefined);
    assert.equal(phn?.ratePercent, undefined);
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

  it('fixture Ameli nov 2026 : colonnes, partie, rôle et totaux de versement', () => {
    const text = readFileSync(
      join(fixtureDir, 'releve-cpam-ameli-novembre-2026.txt'),
      'utf8',
    );
    const releve = parseCpamReleve(text, { activeFirstName: 'Alpha' });
    const { rows, paymentTotals } = releve;

    const teleséance = rows.find((row) => row.natureCode === 'PSS');
    assert.ok(teleséance);
    assert.equal(teleséance?.paidCents, 5000);
    assert.equal(teleséance?.baseCents, 5000);
    assert.equal(teleséance?.ratePercent, 60);
    assert.equal(teleséance?.amountCents, 3000);
    assert.equal(teleséance?.section, 'remboursements');
    assert.equal(teleséance?.role, 'versement_assure');
    assert.equal(teleséance?.paymentDate, '2026-11-04');

    const seance = rows.find((row) => row.natureCode === 'APS');
    assert.ok(seance);
    assert.equal(seance?.paidCents, 5000);
    assert.equal(seance?.baseCents, 5000);
    assert.equal(seance?.ratePercent, 60);
    assert.equal(seance?.section, 'remboursements');
    assert.equal(seance?.role, 'versement_assure');
    assert.equal(seance?.paymentDate, '2026-11-16');

    const retenueLot4 = rows.find(
      (row) =>
        row.reference === '8954-2630880004861' && row.amountCents === -1200,
    );
    assert.ok(retenueLot4);
    assert.equal(retenueLot4?.section, 'remboursements');
    assert.equal(retenueLot4?.role, 'retenue_prelevee');
    assert.equal(retenueLot4?.paymentDate, '2026-11-04');
    assert.equal(retenueLot4?.operationNumber, '2616531376');

    const franchiseOctobre = rows.find(
      (row) =>
        row.reference === '8954-2630880004861' &&
        row.date === '2026-10-24' &&
        row.amountCents === -100,
    );
    assert.equal(franchiseOctobre?.operationNumber, '2616419418');

    const pharmacieInfo = rows.find(
      (row) =>
        row.natureCode === 'PH7' &&
        row.date === '2026-11-01' &&
        row.amountCents === 829,
    );
    assert.ok(pharmacieInfo);
    assert.equal(pharmacieInfo?.paidCents, 1276);
    assert.equal(pharmacieInfo?.baseCents, 1276);
    assert.equal(pharmacieInfo?.ratePercent, 65);
    assert.equal(pharmacieInfo?.section, 'pour_information');
    assert.equal(pharmacieInfo?.role, 'acte_information');
    assert.equal(pharmacieInfo?.paymentDate, undefined);

    const franchiseConstatee = rows.find(
      (row) => row.natureCode === 'FRT' && row.amountCents === -1100,
    );
    assert.ok(franchiseConstatee);
    assert.equal(franchiseConstatee?.section, 'pour_information');
    assert.equal(franchiseConstatee?.role, 'retenue_constatee');
    assert.equal(franchiseConstatee?.operationNumber, undefined);

    const honoraire = rows.find(
      (row) => row.natureCode === 'HD7' && row.amountCents === 66,
    );
    assert.ok(honoraire);
    assert.equal(honoraire?.operationNumber, undefined);
    assert.equal(teleséance?.operationNumber, undefined);

    const urgence = rows.find((row) => row.natureCode === 'UPH');
    assert.ok(urgence);
    assert.equal(urgence?.baseCents, 600);
    assert.equal(urgence?.ratePercent, 65);
    assert.equal(urgence?.amountCents, 390);
    assert.equal(urgence?.paidCents, undefined);

    assert.deepEqual(paymentTotals, [
      { date: '2026-11-04', amountCents: 900 },
      { date: '2026-11-16', amountCents: 2700 },
    ]);

    const lot4 = rows.filter((row) => row.paymentDate === '2026-11-04');
    const verseLot4 = lot4
      .filter((row) => row.role === 'versement_assure')
      .reduce((sum, row) => sum + row.amountCents, 0);
    const retenuesLot4 = lot4
      .filter((row) => row.role === 'retenue_prelevee')
      .reduce((sum, row) => sum + row.amountCents, 0);
    assert.equal(verseLot4, 3000);
    assert.equal(retenuesLot4, -2100);
    assert.equal(verseLot4 + retenuesLot4, 900);
    assert.equal(paymentTotals[0]?.amountCents, 900);

    const lot16 = rows.filter((row) => row.paymentDate === '2026-11-16');
    const verseLot16 = lot16
      .filter((row) => row.role === 'versement_assure')
      .reduce((sum, row) => sum + row.amountCents, 0);
    const retenuesLot16 = lot16
      .filter((row) => row.role === 'retenue_prelevee')
      .reduce((sum, row) => sum + row.amountCents, 0);
    assert.equal(verseLot16, 3000);
    assert.equal(retenuesLot16, -300);
    assert.equal(verseLot16 + retenuesLot16, 2700);
    assert.equal(paymentTotals[1]?.amountCents, 2700);

    const ocrFields = cpamRowsToOcrFields(rows, paymentTotals);
    assert.equal(
      ocrFields.some(
        (row) => row.amountCents === 900 || row.amountCents === 2700,
      ),
      false,
      'les totaux ne passent pas dans les champs OCR à valider',
    );
    const ocrTeleséance = ocrFields.find((row) => row.natureCode === 'PSS');
    assert.equal(ocrTeleséance?.paidCents, 5000);
    assert.equal(ocrTeleséance?.paymentDate, '2026-11-04');
    assert.equal(ocrTeleséance?.paymentTotalCents, 900);
    assert.equal(ocrTeleséance?.role, 'versement_assure');

    const imported = parseCpamReleveForImport(text, {
      activeFirstName: 'Alpha',
    });
    assert.deepEqual(imported.paymentTotals, paymentTotals);
    assert.equal(
      imported.rows.find((row) => row.natureCode === 'APS')?.paymentTotalCents,
      2700,
    );
    assert.equal(
      rows.some((row) => (row.amountCents ?? 0) === 2669),
      false,
      'réglé au destinataire 26,69 € ne crée ni ligne ni virement',
    );
    assert.equal(
      rows.some((row) => (row.amountCents ?? 0) === 1452),
      false,
      'réglé au destinataire 14,52 € absent',
    );
  });

  it('extrait payé, base et taux sur un acte hors fixture mensuelle', () => {
    const text = `
Nature des prestations montant payé base du rembours. taux montant versé
maladie
réf 0010 2601150099999
15/01/2026 GENERALISTE (G) 30,00 25,00 70 % 16,50
`;
    const rows = parseCpamReleveText(text);
    const generaliste = rows.find((row) => row.natureCode === 'G');
    assert.ok(generaliste);
    assert.equal(generaliste?.paidCents, 3000);
    assert.equal(generaliste?.baseCents, 2500);
    assert.equal(generaliste?.ratePercent, 70);
    assert.equal(generaliste?.amountCents, 1650);
    assert.equal(generaliste?.role, 'versement_assure');
  });

  it('lit toute retenue différée et reporte sa date sur la ligne suivante', () => {
    const text = `
Nature des prestations montant payé base du rembours. taux montant versé
vos remboursements de soins
pour ALPHA né(e) le
maladie
réf 0051 2603340012201
16/10/2025 PHARMACIE pour ALPHA né(e) le (2514553329) -4,00
G pour ALPHA né(e) le (2514553330) -2,00
28/10/2025 PHARMACIE pour ALPHA né(e) le (2515018869) -1,00
29/10/2025 ACTE D IMAGERIE pour ALPHA né(e) le (2515018871) -2,00
18/11/2025 G pour ALPHA né(e) le (2515563490) -2,00
PHARMACIE pour ALPHA né(e) le (2515648573) -1,00
le 03/02/2026 : 0,00 euro(s)
réf 0101 2612492500911
25/03/2026 PHARMACIE pour ALPHA né(e) le (2606185607) -1,00
24/04/2026 G pour ALPHA né(e) le (2607770161) -2,00
PHARMACIE pour ALPHA né(e) le (2607905072) -5,00
PHARMACIE pour ALPHA né(e) le (2607905073) -0,85
PHARMACIE pour ALPHA né(e) le (2607905074) -2,00
réf 8954 2620580006443
26/06/2026 PHARMACIE pour ALPHA né(e) le (2610719760) -2,00
08/07/2026 C GENERALISTE pour ALPHA né(e) le (2611411828) -2,00
09/07/2026 PHARMACIE 15% pour ALPHA né(e) le (2611595256) -0,45
PHARMACIE pour ALPHA né(e) le (2611595257) -1,00
réf 8954 2624480007356
20/08/2026 CONSULTATION SPE. pour ALPHA né(e) le (2612897053) -4,00
19/08/2026 C GENERALISTE pour ALPHA né(e) le (2612951464) -2,00
21/08/2026 ACTE D IMAGERIE pour ALPHA né(e) le (2612993832) -2,00
26/08/2026 C GENERALISTE pour ALPHA né(e) le (2613070370) -2,00
`;
    const releve = parseCpamReleve(text);
    const rows = releve.rows;

    const gSansDate = rows.find((row) => row.amountCents === -200 && row.date === '2025-10-16');
    assert.ok(gSansDate, 'retenue G sans date hérite du 16/10/2025');
    assert.equal(gSansDate?.natureCode, 'PFT');

    assert.ok(
      rows.some(
        (row) =>
          row.natureCode === 'PFT' &&
          row.amountCents === -200 &&
          row.date === '2025-10-29',
      ),
    );
    assert.ok(
      rows.some(
        (row) =>
          row.natureCode === 'PFT' &&
          row.amountCents === -200 &&
          row.date === '2025-11-18',
      ),
    );

    const pharmaApresG = rows.find(
      (row) => row.natureCode === 'FRT' && row.amountCents === -100 && row.reference === '0051-2603340012201' && row.date === '2025-11-18',
    );
    assert.ok(pharmaApresG, 'PHARMACIE sans date reprend le 18/11/2025');

    const mai = rows.filter((row) => row.reference === '0101-2612492500911');
    assert.deepEqual(
      mai.map((row) => [row.date, row.natureCode, row.amountCents]),
      [
        ['2026-03-25', 'FRT', -100],
        ['2026-04-24', 'PFT', -200],
        ['2026-04-24', 'FRT', -500],
        ['2026-04-24', 'FRT', -85],
        ['2026-04-24', 'FRT', -200],
      ],
    );

    const juillet = rows.filter((row) => row.reference === '8954-2620580006443');
    assert.deepEqual(
      juillet.map((row) => [row.date, row.natureCode, row.amountCents]),
      [
        ['2026-06-26', 'FRT', -200],
        ['2026-07-08', 'PFT', -200],
        ['2026-07-09', 'FRT', -45],
        ['2026-07-09', 'FRT', -100],
      ],
    );

    const septembre = rows.filter((row) => row.reference === '8954-2624480007356');
    assert.equal(septembre.length, 4);
    assert.ok(septembre.every((row) => row.natureCode === 'PFT'));
    assert.deepEqual(
      septembre.map((row) => row.amountCents),
      [-400, -200, -200, -200],
    );

    assert.equal(
      rows.some((row) => JSON.stringify(row).includes('né(e)')),
      false,
      'aucune date de naissance ni mention né(e) n’est stockée',
    );
    assert.equal(
      rows.find((row) => row.amountCents === -400)?.operationNumber,
      '2514553329',
    );
  });

  it('conserve le numéro d’opération des retenues différées, sans rien retirer', () => {
    const text = readFileSync(
      join(fixtureDir, 'releve-cpam-retenues-numeros.txt'),
      'utf8',
    );
    const imported = parseCpamReleveForImport(text, {
      activeFirstName: 'Alpha',
    });
    const retenues = imported.rows.filter((row) => row.amountCents === -100);
    assert.equal(retenues.length, 2, 'les deux retenues restent à l’extraction');
    assert.deepEqual(
      retenues.map((row) => row.operationNumber).sort(),
      ['2600000001', '2600000002'],
    );
    assert.equal(
      imported.rows.some((row) => JSON.stringify(row).includes('né(e)')),
      false,
    );
    assert.equal(
      imported.rows.some((row) => JSON.stringify(row).includes('01/01/90')),
      false,
    );
    const consultation = imported.rows.find((row) => row.natureCode === 'PSS');
    assert.equal(consultation?.operationNumber, undefined);
  });

  it('lit G + PC comme une consultation G et le versement de 21,00 €', () => {
    const text = `
Nature des prestations montant payé base du rembours. taux montant versé
vos remboursements de soins
pour BETA né(e) le
maladie
réf 0051 2616040002576
04/06/2026 PARCOURS COORDONNE - MEDECIN TRAITANT C GENERALISTE Sect1 ( G + PC ) 30,00 30,00 70 % 21,00
le 10/06/2026 : 21,00 euro(s)
`;
    const releve = parseCpamReleve(text);
    assert.equal(releve.paymentTotals.length, 1);
    assert.equal(releve.paymentTotals[0]?.date, '2026-06-10');
    assert.equal(releve.paymentTotals[0]?.amountCents, 2100);
    assert.equal(releve.rows.length, 1);
    const acte = releve.rows[0];
    assert.equal(acte?.natureCode, 'G');
    assert.equal(acte?.date, '2026-06-04');
    assert.equal(acte?.amountCents, 2100);
    assert.equal(acte?.paidCents, 3000);
    assert.equal(acte?.reference, '0051-2616040002576');
    assert.equal(acte?.role, 'versement_assure');
    assert.equal(acte?.paymentDate, '2026-06-10');
  });

  it('lit le code CNPMCS', () => {
    const text = `
Nature des prestations montant payé base du rembours. taux montant versé
vos remboursements de soins
réf 0051 2623340009185
20/08/2026 URGENCE PSYCHIATRE Coord ( CNPMCS ) 57,00 57,00 70 % 39,90
`;
    const rows = parseCpamReleveText(text);
    const acte = rows.find((row) => row.natureCode === 'CNPMCS');
    assert.ok(acte);
    assert.equal(acte?.amountCents, 3990);
    assert.equal(acte?.date, '2026-08-20');
  });

  it('écarte encore un bloc hors pharmacie G + PC clos par réglé le', () => {
    const text = `
Nature des prestations montant payé base du rembours. taux montant versé
pour information
réf 0051 2628940018272
15/10/2026 PARCOURS COORDONNE - MEDECIN TRAITANT C GENERALISTE Sect1 (G + PC) 30,00 30,00 70 % 21,00
réglé le 19/10/2026 au destinataire : 21,00 euro(s)
`;
    const rows = parseCpamReleveText(text);
    assert.equal(rows.length, 0);
  });

  it('PHN : le payé seul n’est pas un versé', () => {
    const text = `
Nature des prestations montant payé base du rembours. taux montant versé
pour information
réf 0010 2630110008254
24/10/2026 pharmacie non remboursable (PHN) 5,90
`;
    const rows = parseCpamReleveText(text);
    const phn = rows.find((row) => row.natureCode === 'PHN');
    assert.ok(phn);
    assert.equal(phn?.paidCents, 590);
    assert.equal(phn?.amountCents, 0);
    assert.equal(phn?.date, '2026-10-24');
    assert.equal(phn?.role, 'acte_information');
  });

  it('retenue immédiate sans date reprend la date de l’acte de la même réf, pas d’un autre bloc', () => {
    const text = `
Nature des prestations montant payé base du rembours. taux montant versé
vos remboursements de soins
le 18/04/2026 : 19,00 euro(s)
pour ALPHA né(e) le 01/01/90
réf 0010 2610010000001
05/04/2026 pharmacie (PH7) 10,00 10,00 65 % 6,50
réf 0051 2610020000002
12/04/2026 consultation généraliste (G) 30,00 30,00 70 % 21,00
Participation forfaitaire (PFH) -2,00
`;
    const imported = parseCpamReleveForImport(text, {
      activeFirstName: 'Alpha',
    });
    const pfh = imported.rows.find((row) => row.natureCode === 'PFH');
    assert.ok(pfh);
    assert.equal(pfh?.date, '2026-04-12');
    assert.equal(pfh?.reference, '0051-2610020000002');
    assert.equal(pfh?.amountCents, -200);
    assert.equal(pfh?.role, 'retenue_prelevee');
  });

  it('retenues différées : conserve la nature écrite et le numéro sans stocker aucun prénom, filtre par bénéficiaire', () => {
    const text = `
Nature des prestations montant payé base du rembours. taux montant versé
vos remboursements de soins
le 04/11/2026 : 9,00 euro(s)
réf 8954 2630810000001
06/02/2026 PHARMACIE 15% pour ALPHA né(e) le 01/01/90 (2614464117) -1,00
07/02/2026 C GENERALISTE pour ALPHA né(e) le 01/01/90 (2614464118) -2,00
07/02/2026 ACTE D IMAGERIE pour BETA né(e) le 02/02/92 (2614464119) -2,00
14/02/2026 CONSULTATION SPE. pour ALPHA né(e) le 01/01/90 (2614464120) -2,00
`;
    const imported = parseCpamReleveForImport(text, {
      activeFirstName: 'Alpha',
    });
    assert.equal(imported.rows.length, 3);
    assert.equal(imported.rows[0].date, '2026-02-06');
    assert.equal(imported.rows[0].label, 'franchise différée · PHARMACIE 15 % (FRT)');
    assert.equal(imported.rows[0].operationNumber, '2614464117');
    assert.equal(imported.rows[1].label, 'participation forfaitaire différée · C GENERALISTE (PFT)');
    assert.equal(imported.rows[1].operationNumber, '2614464118');
    assert.equal(imported.rows[2].label, 'participation forfaitaire différée · CONSULTATION SPE. (PFT)');
    assert.equal(imported.rows[2].operationNumber, '2614464120');
    for (const row of imported.rows) {
      assert.doesNotMatch(JSON.stringify(row), /alpha|beta|01\/01\/90|02\/02\/92/i);
    }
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
