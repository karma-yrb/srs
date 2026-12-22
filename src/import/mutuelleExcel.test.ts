import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as XLSX from 'xlsx';
import {
  MUTUELLE_TEMPLATE_HEADERS,
  buildMutuelleTemplateBuffer,
  parseMutuelleExcelBuffer,
  MutuelleExcelFormatError,
} from './mutuelleExcel';

function workbookBuffer(rows: unknown[][], sheetName = 'Mutuelle'): ArrayBuffer {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  return XLSX.write(workbook, {
    type: 'array',
    bookType: 'xlsx',
  }) as ArrayBuffer;
}

describe('buildMutuelleTemplateBuffer', () => {
  it('produit un xlsx avec en-têtes + 2 lignes d’exemple', () => {
    const buffer = buildMutuelleTemplateBuffer();
    const rows = parseMutuelleExcelBuffer(buffer);
    assert.equal(rows.length, 2);
    assert.equal(rows[0]?.label, 'Consultation généraliste');
    assert.equal(rows[0]?.amountCents, 1250);
    assert.equal(rows[0]?.reference, 'EXEMPLE-1');
    assert.equal(rows[1]?.label, 'Soins infirmiers');
    assert.equal(rows[1]?.amountCents, 840);
    assert.equal(rows[0]?.date, '2026-01-15');
    assert.equal(rows[0]?.paymentDate, '2026-01-20');
    assert.equal(rows[1]?.date, '2026-02-03');
    assert.equal(rows[1]?.paymentDate, '2026-02-10');
  });

  it('expose les en-têtes Date des soins · Date du virement · Montant · Intitulé · Référence', () => {
    assert.deepEqual([...MUTUELLE_TEMPLATE_HEADERS], [
      'Date des soins',
      'Date du virement',
      'Montant',
      'Intitulé',
      'Référence',
    ]);
  });
});

describe('parseMutuelleExcelBuffer', () => {
  it('accepte le modèle rempli (sans rawText, sans nom de professionnel)', () => {
    const buffer = workbookBuffer([
      ['Date des soins', 'Date du virement', 'Montant', 'Intitulé', 'Référence'],
      ['20/03/2026', '28/03/2026', 16.7, 'Ostéopathie', 'MUT-42'],
    ]);
    const rows = parseMutuelleExcelBuffer(buffer);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.date, '2026-03-20');
    assert.equal(rows[0]?.paymentDate, '2026-03-28');
    assert.equal(rows[0]?.amountCents, 1670);
    assert.equal(rows[0]?.label, 'Ostéopathie');
    assert.equal(rows[0]?.reference, 'MUT-42');
    assert.equal(rows[0]?.ocrSource, 'excel');
    assert.equal(
      Object.prototype.hasOwnProperty.call(rows[0], 'rawText'),
      false,
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(rows[0], 'practitioner'),
      false,
    );
  });

  it('lit encore un ancien fichier Date · Montant · Intitulé · Référence sans inventer la seconde date', () => {
    const buffer = workbookBuffer([
      ['Date', 'Montant', 'Intitulé', 'Référence'],
      ['20/03/2026', 16.7, 'Ostéopathie', 'MUT-42'],
    ]);
    const rows = parseMutuelleExcelBuffer(buffer);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.date, '2026-03-20');
    assert.equal(rows[0]?.paymentDate, undefined);
    assert.equal(rows[0]?.amountCents, 1670);
    assert.equal(rows[0]?.label, 'Ostéopathie');
    assert.equal(rows[0]?.reference, 'MUT-42');
  });

  it('rejette un Excel générique (Libellé / Débit)', () => {
    const buffer = workbookBuffer([
      ['Date', 'Débit', 'Libellé'],
      ['01/11/2026', -25.5, 'CB PHARMACIE'],
    ]);
    assert.throws(
      () => parseMutuelleExcelBuffer(buffer),
      (err: unknown) =>
        err instanceof MutuelleExcelFormatError &&
        /Format mutuelle non reconnu|Colonnes non supportées|modèle/i.test(
          err.message,
        ),
    );
  });

  it('rejette un fichier sans en-têtes du modèle', () => {
    const buffer = workbookBuffer([
      ['15/01/2026', '12,50', 'Consultation'],
    ]);
    assert.throws(
      () => parseMutuelleExcelBuffer(buffer),
      MutuelleExcelFormatError,
    );
  });

  it('rejette des colonnes supplémentaires hors modèle', () => {
    const buffer = workbookBuffer([
      [
        'Date des soins',
        'Date du virement',
        'Montant',
        'Intitulé',
        'Référence',
        'Bénéficiaire',
      ],
      ['15/01/2026', '20/01/2026', '12,50', 'Consultation', 'X', 'Alice'],
    ]);
    assert.throws(
      () => parseMutuelleExcelBuffer(buffer),
      (err: unknown) =>
        err instanceof MutuelleExcelFormatError &&
        /Colonnes non supportées/i.test(err.message),
    );
  });

  it('rejette un nom de professionnel même à côté du modèle', () => {
    const buffer = workbookBuffer([
      [
        'Date des soins',
        'Date du virement',
        'Montant',
        'Intitulé',
        'Référence',
        'Nom des professionnels de santé',
      ],
      ['15/01/2026', '20/01/2026', '12,50', 'Consultation', 'X', 'Dr Martin'],
    ]);
    assert.throws(
      () => parseMutuelleExcelBuffer(buffer),
      (err: unknown) =>
        err instanceof MutuelleExcelFormatError &&
        /Colonnes non supportées/i.test(err.message),
    );
  });

  it('ignore les lignes entièrement vides', () => {
    const buffer = workbookBuffer([
      ['Date des soins', 'Date du virement', 'Montant', 'Intitulé', 'Référence'],
      ['', '', '', '', ''],
      ['10/04/2026', '18/04/2026', '5,00', 'Franchise', ''],
    ]);
    const rows = parseMutuelleExcelBuffer(buffer);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.amountCents, 500);
    assert.equal(rows[0]?.date, '2026-04-10');
    assert.equal(rows[0]?.paymentDate, '2026-04-18');
    assert.equal(rows[0]?.reference, undefined);
  });

  it('n’invente pas la date du virement si la cellule est vide', () => {
    const buffer = workbookBuffer([
      ['Date des soins', 'Date du virement', 'Montant', 'Intitulé', 'Référence'],
      ['10/04/2026', '', '5,00', 'Franchise', 'MUT-1'],
    ]);
    const rows = parseMutuelleExcelBuffer(buffer);
    assert.equal(rows[0]?.date, '2026-04-10');
    assert.equal(rows[0]?.paymentDate, undefined);
  });
});
