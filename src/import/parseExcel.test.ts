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
