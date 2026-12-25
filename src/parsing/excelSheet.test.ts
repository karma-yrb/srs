import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { excelGenericCellToString, normalizeExcelHeader } from './excelSheet';

describe('excelSheet', () => {
  it('compacte un en-tête', () => {
    assert.equal(normalizeExcelHeader('Date des soins'), 'datedessoins');
    assert.equal(normalizeExcelHeader('Intitulé'), 'intitule');
  });

  it('lit une date ISO depuis une cellule Date ou un texte', () => {
    assert.equal(excelGenericCellToString(new Date(2026, 3, 27)), '2026-04-27');
    assert.equal(excelGenericCellToString('  12,50  '), '12,50');
    assert.equal(excelGenericCellToString(null), '');
  });
});
