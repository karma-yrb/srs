import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as XLSX from 'xlsx';
import { parseExcelBuffer } from './parseExcel';

function workbookBuffer(rows: unknown[][]): ArrayBuffer {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Relevé');
  // xlsx `type: 'array'` renvoie un ArrayBuffer dans cette version.
  return XLSX.write(workbook, {
    type: 'array',
    bookType: 'xlsx',
  }) as ArrayBuffer;
}

describe('parseExcelBuffer montants', () => {
  it('convertit un débit Excel négatif (décimal) en montant positif', () => {
    const buffer = workbookBuffer([
      ['Date', 'Montant', 'Libellé'],
      ['15/12/2026', -25.5, 'PAIEMENT CARTE PHARMACIE'],
    ]);
    const rows = parseExcelBuffer(buffer, 'paiement_soin');
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.amountCents, 2550);
  });

  it('convertit un débit Excel négatif entier (euros) en centimes positifs', () => {
    const buffer = workbookBuffer([
      ['Date', 'Montant', 'Intitulé'],
      ['10/12/2026', -30, 'PAIEMENT CONSULTATION'],
    ]);
    const rows = parseExcelBuffer(buffer, 'paiement_soin');
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.amountCents, 3000);
  });

  it('accepte le format comptable (25,50) comme montant positif', () => {
    const buffer = workbookBuffer([
      ['Date', 'Débit', 'Libellé'],
      ['01/11/2026', '(25,50)', 'CB PHARMACIE'],
    ]);
    const rows = parseExcelBuffer(buffer, 'paiement_soin');
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.amountCents, 2550);
  });

  it('conserve un montant positif inchangé', () => {
    const buffer = workbookBuffer([
      ['Date', 'Montant', 'Libellé'],
      ['02/12/2026', 16.7, 'Consultation'],
    ]);
    const rows = parseExcelBuffer(buffer, 'paiement_soin');
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.amountCents, 1670);
  });

  it('ignore un montant à zéro', () => {
    const buffer = workbookBuffer([
      ['Date', 'Montant', 'Libellé'],
      ['02/12/2026', 0, 'Ligne vide'],
    ]);
    const rows = parseExcelBuffer(buffer, 'paiement_soin');
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.amountCents, undefined);
  });

  it('relevé CPAM : conserve une retenue négative', () => {
    const buffer = workbookBuffer([
      ['Date', 'Montant', 'Intitulé'],
      ['04/11/2026', '-21,00', 'franchise différée pharmacie (FRT)'],
    ]);
    const rows = parseExcelBuffer(buffer, 'releve_cpam');
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.amountCents, -2100);
  });

  it('relevé CPAM : conserve un entier négatif et le format comptable', () => {
    const buffer = workbookBuffer([
      ['Date', 'Montant', 'Intitulé'],
      ['16/11/2026', -2, 'participation forfaitaire différée (PFT)'],
      ['16/11/2026', '(1,00)', 'franchise différée pharmacie (FRT)'],
    ]);
    const rows = parseExcelBuffer(buffer, 'releve_cpam');
    assert.equal(rows.length, 2);
    assert.equal(rows[0]?.amountCents, -200);
    assert.equal(rows[1]?.amountCents, -100);
  });

  it('relevé CPAM : n’applique pas le filtre Consultation / Pharmacie', () => {
    const buffer = workbookBuffer([
      ['Date', 'Montant', 'Intitulé', 'Code'],
      ['20/10/2026', 30, 'TELESEANCE (PSS)', 'PSS'],
      ['01/11/2026', '-12,00', 'franchise différée pharmacie (FRT)', 'FRT'],
    ]);
    const rows = parseExcelBuffer(buffer, 'releve_cpam', 'consultation');
    assert.equal(rows.length, 2);
    assert.equal(rows[0]?.amountCents, 3000);
    assert.equal(rows[1]?.amountCents, -1200);
  });

  it('refuse releve_mutuelle (modèle strict dédié)', () => {
    const buffer = workbookBuffer([
      ['Date', 'Montant', 'Intitulé', 'Référence'],
      ['15/01/2026', 12.5, 'Consultation', 'EXEMPLE-1'],
    ]);
    assert.throws(
      () => parseExcelBuffer(buffer, 'releve_mutuelle'),
      /modèle Excel SRS|parse générique désactivé/i,
    );
  });
});

describe('parseExcelBuffer virement_banque', () => {
  it('extrait les crédits CPAM d’un tableau Date / Crédit / Libellé', () => {
    const buffer = workbookBuffer([
      ['Date', 'Crédit', 'Libellé'],
      ['05/11/2026', 9, 'VIREMENT DE CPAM 77'],
      ['18/11/2026', 61, 'VIREMENT INSTANTANE A Remboursements CPAM'],
      ['02/10/2026', 23.1, 'COTISATION TRIMESTRIELLE'],
    ]);
    const rows = parseExcelBuffer(buffer, 'virement_banque');
    assert.equal(rows.length, 2);
    assert.deepEqual(
      rows.map((row) => row.amountCents),
      [900, 6100],
    );
    assert.equal(rows[0]?.date, '2026-11-05');
    assert.equal(rows[1]?.date, '2026-11-18');
    assert.equal(
      rows.some((row) => /cotisation/i.test(row.label ?? '')),
      false,
    );
  });

  it('lit les dates JJ/MM tabulaires et déduit l’année', () => {
    const year = new Date().getFullYear();
    const buffer = workbookBuffer([
      ['Date', 'Crédit', 'Libellé'],
      ['05/11', 9, 'VIREMENT DE CPAM 77'],
      ['18/11', 61, 'VIREMENT INSTANTANE A Remboursements CPAM'],
      ['02/10', 23.1, 'COTISATION TRIMESTRIELLE'],
    ]);
    const rows = parseExcelBuffer(buffer, 'virement_banque');
    assert.equal(rows.length, 2);
    assert.equal(rows[0]?.date, `${year}-11-05`);
    assert.equal(rows[1]?.date, `${year}-11-18`);
    assert.equal(rows[0]?.amountCents, 900);
    assert.equal(
      rows.some((row) => /cotisation/i.test(row.label ?? '')),
      false,
    );
  });

  it('replie sur les colonnes si le layout Banque Postale est détecté mais vide', () => {
    const buffer = workbookBuffer([
      ['Libellé', 'Date', 'Crédit'],
      ['VIREMENT DE CPAM 77', '05/11/2026', 9],
      ['VIREMENT INSTANTANE A Remboursements CPAM', '18/11/2026', 61],
      ['COTISATION TRIMESTRIELLE', '02/10/2026', 23.1],
    ]);
    const rows = parseExcelBuffer(buffer, 'virement_banque');
    assert.equal(rows.length, 2);
    assert.deepEqual(
      rows.map((row) => row.amountCents),
      [900, 6100],
    );
    assert.equal(rows[0]?.date, '2026-11-05');
    assert.equal(
      rows.some((row) => /cotisation/i.test(`${row.label} ${row.rawText}`)),
      false,
    );
  });

  it('conserve le layout Banque Postale aplati', () => {
    const buffer = workbookBuffer([
      [
        '05/11  VIREMENT DE CPAM 77                                                    9,00',
      ],
      [
        '       263080008402 263080008402 REFERENCE : 0189309600000400',
      ],
      [
        '17/11  VIREMENT DE CPAM 77                                                   27,00',
      ],
      [
        '18/11  VIREMENT INSTANTANE A                                                 61,00',
      ],
      ['       ASSURE ALPHA Remboursements CPAM'],
      [
        '02/10  COTISATION TRIMESTRIELLE                                               23,10',
      ],
    ]);
    const rows = parseExcelBuffer(buffer, 'virement_banque');
    assert.equal(rows.length, 3);
    assert.deepEqual(
      rows.map((row) => row.amountCents),
      [900, 2700, 6100],
    );
    assert.equal(rows[0]?.label, 'Virement CPAM 77');
    assert.equal(rows[2]?.label, 'Virement instantané · Remboursements CPAM');
    assert.equal(
      rows.some((row) => /cotisation/i.test(row.label ?? '')),
      false,
    );
  });
});
