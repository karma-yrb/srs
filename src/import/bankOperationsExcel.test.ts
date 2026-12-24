import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as XLSX from 'xlsx';
import {
  classifyBankOperation,
  looksLikeBankOperationsSheet,
  operationDateFromLabel,
  parseBankOperationsRows,
} from './bankOperationsExcel';
import { parseExcelBufferDetailed } from './parseExcel';

function workbookBuffer(rows: unknown[][]): ArrayBuffer {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Operations');
  return XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

/** Export fictif sans en-tête, 8 colonnes : dates, libellé, catégories, note, pointage, montant. */
const HEADERLESS_ROWS: unknown[][] = [
  ['14/03/2026', '13/03/2026', 'CARTE X0000 12/03 PHARMACIE DES TILLEULS', 'Santé', 'Pharmacie', 'note perso', '', -12.5],
  ['16/03/2026', '16/03/2026', 'CARTE X0000 14/03 CABINET DR EXEMPLE', 'Santé', 'Médecin', '', '', -9],
  ['17/03/2026', '17/03/2026', 'VIR INST VERS PERSONNE FICTIVE', 'Santé', 'Frais médicaux', '', '', -40],
  ['18/03/2026', '18/03/2026', 'PRLV SEPA MACIF ASSURANCE AUTO', 'Assurance', 'Auto', '', '', -55.3],
  ['19/03/2026', '19/03/2026', 'VIR MALAKOFF HUMANIS PRESTATIONS SANTE', 'Santé', 'Remboursements frais de santé', '', '', 71],
  ['20/03/2026', '20/03/2026', 'CARTE X0000 19/03 BOUTIQUE ZEN', 'Santé', 'Bien-être', '', '', -15],
  ['21/03/2026', '21/03/2026', 'CARTE X0000 20/03 SUPERMARCHE', 'Alimentation', 'Courses', '', '', -32.1],
  ['22/03/2026', '22/03/2026', 'PRLV SEPA COMPLEMENTAIRE SANTE', 'Santé', 'Complémentaires santé', '', '', -48],
];

describe('operationDateFromLabel', () => {
  it('lit la date carte du libellé', () => {
    assert.equal(operationDateFromLabel('CARTE X0000 12/03 PHARMACIE', '2026-03-14'), '2026-03-12');
  });

  it('recule l’année pour une opération de décembre comptée en janvier', () => {
    assert.equal(operationDateFromLabel('CARTE X0000 30/12 PHARMACIE', '2026-01-02'), '2025-12-30');
  });

  it('ignore une date incohérente avec la date comptable', () => {
    assert.equal(operationDateFromLabel('CARTE X0000 20/03 PHARMACIE', '2026-03-14'), undefined);
  });
});

describe('classifyBankOperation', () => {
  it('libellé pharmacie : paiement de soin, confiance haute, libellé nettoyé', () => {
    const result = classifyBankOperation({
      label: 'CARTE X0000 12/03 PHARMACIE DES TILLEULS',
      amountCents: -1250,
    });
    assert.equal(result.kind, 'paiement_soin');
    assert.equal(result.classification, 'libelle');
    assert.equal(result.label, 'Carte · Pharmacie');
  });

  it('catégorie seule : confiance moyenne', () => {
    const result = classifyBankOperation({
      label: 'VIR INST VERS PERSONNE FICTIVE',
      amountCents: -4000,
      categoryText: 'Santé Frais médicaux',
    });
    assert.equal(result.kind, 'paiement_soin');
    assert.equal(result.classification, 'categorie_banque');
    assert.equal(result.label, 'Virement émis · Soin');
  });

  it('« santé » seul : confiance basse', () => {
    const result = classifyBankOperation({
      label: 'CARTE X0000 19/03 BOUTIQUE ZEN',
      amountCents: -1500,
      categoryText: 'Santé Bien-être',
    });
    assert.equal(result.classification, 'incertain');
  });

  it('libellé boutique sans catégorie santé : hors santé', () => {
    const result = classifyBankOperation({
      label: 'CARTE X0000 18/06 BOUTIQUE SMARTPHONE',
      amountCents: -4000,
    });
    assert.equal(result.kind, 'autre');
  });

  it('libellé boutique + catégorie santé : dépense à confirmer, jamais écartée', () => {
    const result = classifyBankOperation({
      label: 'CARTE X0000 18/06 BOUTIQUE SMARTPHONE',
      amountCents: -4000,
      categoryText: 'Home Smartphone Médecins et frais médicaux Santé',
    });
    assert.equal(result.kind, 'paiement_soin');
    assert.equal(result.classification, 'incertain');
    assert.equal(result.label, 'Carte · Santé');
    const named = classifyBankOperation({
      label: 'CARTE 18/06/26 SumUp *Smartphon',
      amountCents: -4000,
      categoryText: 'Médecins et frais médicaux Santé',
    });
    assert.equal(named.kind, 'paiement_soin');
    assert.equal(named.classification, 'incertain');
  });

  it('crédit mutuelle par le libellé, cotisation par le prélèvement', () => {
    assert.equal(
      classifyBankOperation({ label: 'VIR MALAKOFF HUMANIS PRESTATIONS SANTE', amountCents: 7100 }).kind,
      'credit_mutuelle',
    );
    assert.equal(
      classifyBankOperation({
        label: 'PRLV SEPA COMPLEMENTAIRE SANTE',
        amountCents: -4800,
        categoryText: 'Complémentaires santé',
      }).kind,
      'cotisation',
    );
  });

  it('crédit CPAM par le libellé', () => {
    assert.equal(
      classifyBankOperation({ label: 'VIREMENT DE CPAM DU NORD', amountCents: 2100 }).kind,
      'credit_cpam',
    );
  });
});

describe('parseBankOperationsRows', () => {
  it('détecte l’export sans en-tête et écarte la Macif', () => {
    assert.equal(looksLikeBankOperationsSheet(HEADERLESS_ROWS as never), true);
    const parsed = parseBankOperationsRows(HEADERLESS_ROWS as never);
    assert.equal(parsed.excludedCount, 1);
    assert.equal(parsed.rows.length, 7);
    assert.ok(parsed.rows.every((row) => !/macif/i.test(row.label)));
    const pharmacy = parsed.rows[0];
    assert.equal(pharmacy?.operationDate, '2026-03-12');
    assert.equal(pharmacy?.amountCents, -1250);
  });

  it('export fictif : Lemoine exclu, boutique + santé gardée à confirmer', () => {
    const rows: unknown[][] = [
      ['19/06/2026', '18/06/2026', 'CARTE X0000 18/06 BOUTIQUE SMARTPHONE', 'Santé', 'Médecins et frais médicaux', '', 'Home Smartphone', -40],
      ['07/08/2026', '06/08/2026', 'CARTE X0000 06/08 LEMOINE LUDOVIC', 'Santé', 'Médecins et frais médicaux', '', 'Personne Fictive', -12],
      ['14/03/2026', '13/03/2026', 'CARTE X0000 12/03 PHARMACIE DES TILLEULS', 'Santé', 'Pharmacie', '', '', -12.5],
    ];
    const parsed = parseBankOperationsRows(rows as never);
    assert.equal(parsed.excludedCount, 1);
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[0]?.kind, 'paiement_soin');
    assert.equal(parsed.rows[0]?.amountCents, -4000);
    assert.equal(parsed.rows[0]?.classification, 'incertain');
    assert.equal(parsed.rows[0]?.label, 'Carte · Santé');
    assert.equal(parsed.rows[1]?.kind, 'paiement_soin');
    const serialized = JSON.stringify(parsed.rows);
    assert.equal(serialized.includes('LEMOINE'), false);
    assert.equal(serialized.includes('LUDOVIC'), false);
    assert.equal(serialized.includes('SMARTPHONE'), false);
  });

  it('lit un export avec en-têtes Débit / Crédit', () => {
    const parsed = parseBankOperationsRows([
      ['Date opération', 'Date valeur', 'Libellé', 'Débit', 'Crédit'],
      ['05/02/2026', '05/02/2026', 'LABO ANALYSES FICTIF', '23,40', ''],
      ['06/02/2026', '06/02/2026', 'VIREMENT DE CPAM', '', '16,10'],
    ]);
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[0]?.amountCents, -2340);
    assert.equal(parsed.rows[0]?.kind, 'paiement_soin');
    assert.equal(parsed.rows[1]?.amountCents, 1610);
    assert.equal(parsed.rows[1]?.kind, 'credit_cpam');
  });

  it('laisse un tableur de dépenses Date · Montant · Intitulé au parseur générique', () => {
    assert.equal(
      looksLikeBankOperationsSheet([
        ['Date', 'Montant', 'Intitulé'],
        ['05/02/2026', 23.4, 'Pharmacie'],
      ]),
      false,
    );
  });
});

/** Export fictif La Banque Postale : Date · Libellé · Montant(EUROS), crédits seuls. */
const LBP_ROWS: unknown[][] = [
  ['Date', 'Libellé', 'Montant(EUROS)'],
  [46363, 'VIREMENT DE M PERSONNE FICTIVE Cotisation CC REFERENCE : 1111111111111111', 5],
  [46330, 'VIREMENT DE CPAM 77 000000000001 000000000002 REFERENCE : 2222222222222222', 9],
  [46340, 'VIREMENT INSTANTANE WERO DE AMI FICTIF raclette', 20],
  [46300, 'VIREMENT DE CPAM 77 000000000003 000000000004 REFERENCE : 3333333333333333', 79.4],
  [46310, 'VIREMENT DE MUTUELLE FICTIVE PRESTATIONS SANTE REF 4444', 12.6],
  [46320, 'VIREMENT DE MACIF REMBOURSEMENT SINISTRE', 150],
  [46350, 'VIREMENT DE M PERSONNE FICTIVE AVANCE REFERENCE : 5555555555555555', 300],
];

describe('export La Banque Postale Date · Libellé · Montant', () => {
  it('reconnu comme export bancaire grâce aux libellés', () => {
    assert.equal(looksLikeBankOperationsSheet(LBP_ROWS as never), true);
  });

  it('Virements reçus : CPAM et mutuelle gardés, Macif écartée, reste compté', () => {
    const result = parseExcelBufferDetailed(workbookBuffer(LBP_ROWS), 'virement_banque');
    assert.equal(result.bankOperations, true);
    assert.equal(result.excludedCount, 1);
    assert.equal(result.ignoredCount, 3);
    assert.deepEqual(
      result.rows.map((row) => [row.date, row.amountCents, row.bankSource]),
      [
        ['2026-11-04', 900, 'cpam'],
        ['2026-10-05', 7940, 'cpam'],
        ['2026-10-15', 1260, 'mutuelle'],
      ],
    );
    const serialized = JSON.stringify(result.rows);
    for (const forbidden of ['PERSONNE', 'FICTIF', '000000000001', '2222222222222222', 'REFERENCE', 'MACIF', '4444']) {
      assert.equal(serialized.includes(forbidden), false, forbidden);
    }
  });

  it('dates texte JJ/MM/AAAA lues comme date d’opération', () => {
    const parsed = parseBankOperationsRows([
      ['Date', 'Libellé', 'Montant(EUROS)'],
      ['05/11/2026', 'VIREMENT DE CPAM 77 REFERENCE : 1', '9,00'],
      ['06/11/2026', 'VIREMENT INSTANTANE DE AMI', '10,00'],
    ]);
    assert.equal(parsed.rows[0]?.operationDate, '2026-11-05');
    assert.equal(parsed.rows[0]?.kind, 'credit_cpam');
    assert.equal(parsed.rows[1]?.kind, 'autre');
  });
});

describe('parseExcelBufferDetailed · export bancaire', () => {
  it('Dépenses engagées : boutique santé gardée, Lemoine exclue, rien de nominatif', () => {
    const result = parseExcelBufferDetailed(
      workbookBuffer([
        ['19/06/2026', '18/06/2026', 'CARTE X0000 18/06 BOUTIQUE SMARTPHONE', 'Santé', 'Médecins et frais médicaux', 'note perso', 'Home Smartphone', -40],
        ['07/08/2026', '06/08/2026', 'CARTE X0000 06/08 LUDOVIC LEMOINE', 'Santé', 'Médecins et frais médicaux', '', '', -12],
        ['21/03/2026', '21/03/2026', 'CARTE X0000 20/03 SUPERMARCHE', 'Alimentation', 'Courses', '', '', -32.1],
      ]),
      'paiement_soin',
    );
    assert.equal(result.excludedCount, 1);
    assert.equal(result.ignoredCount, 1);
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0]?.amountCents, 4000);
    assert.equal(result.rows[0]?.label, 'Carte · Santé');
    assert.equal(result.rows[0]?.bankClassification, 'incertain');
    const serialized = JSON.stringify(result.rows);
    for (const forbidden of ['X0000', 'SMARTPHONE', 'LEMOINE', 'LUDOVIC', 'note perso', 'Home']) {
      assert.equal(serialized.includes(forbidden), false, forbidden);
    }
  });

  it('Dépenses engagées : débits de soin seulement, sans carte, nom ni note', () => {
    const result = parseExcelBufferDetailed(workbookBuffer(HEADERLESS_ROWS), 'paiement_soin');
    assert.equal(result.bankOperations, true);
    assert.equal(result.excludedCount, 1);
    assert.equal(result.rows.length, 4);
    assert.deepEqual(
      result.rows.map((row) => row.amountCents),
      [1250, 900, 4000, 1500],
    );
    const serialized = JSON.stringify(result.rows);
    for (const forbidden of ['X0000', 'TILLEULS', 'EXEMPLE', 'FICTIVE', 'note perso', 'Frais médicaux', 'Bien-être']) {
      assert.equal(serialized.includes(forbidden), false, forbidden);
    }
    assert.deepEqual(
      result.rows.map((row) => row.bankClassification),
      ['libelle', 'libelle', 'categorie_banque', 'incertain'],
    );
  });

  it('Virements reçus : crédit mutuelle gardé avec sa source', () => {
    const result = parseExcelBufferDetailed(workbookBuffer(HEADERLESS_ROWS), 'virement_banque');
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0]?.amountCents, 7100);
    assert.equal(result.rows[0]?.bankSource, 'mutuelle');
    assert.equal(result.rows[0]?.label, 'Virement mutuelle');
    assert.equal(result.excludedCount, 1);
  });
});
