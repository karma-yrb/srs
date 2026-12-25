import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  careCategoryAppliesToProofType,
  filterRowsByCareCategory,
  rowLooksLikePharmacy,
} from '@/domain/soin/careCategory';

describe('rowLooksLikePharmacy / filterRowsByCareCategory', () => {
  it('détecte pharmacie via code nature ou intitulé', () => {
    assert.equal(rowLooksLikePharmacy({ natureCode: 'PH7' }), true);
    assert.equal(rowLooksLikePharmacy({ natureCode: 'HD7' }), true);
    assert.equal(rowLooksLikePharmacy({ label: 'PHARMACIE du centre' }), true);
    assert.equal(
      rowLooksLikePharmacy({ label: 'Consultation généraliste' }),
      false,
    );
  });

  it('filtre consultation vs pharmacie sans croiser les lignes', () => {
    const rows = [
      { id: '1', natureCode: 'PH7', label: 'Paracétamol' },
      { id: '2', natureCode: 'HD7', label: 'Honor. dispens.' },
      { id: '3', label: 'Consultation généraliste' },
      { id: '4', natureCode: 'C', label: 'Acte médical' },
    ];
    const pharma = filterRowsByCareCategory(rows, 'pharmacie');
    const consult = filterRowsByCareCategory(rows, 'consultation');
    assert.deepEqual(
      pharma.map((r) => r.id),
      ['1', '2'],
    );
    assert.deepEqual(
      consult.map((r) => r.id),
      ['3', '4'],
    );
  });

  it('n’applique l’interrupteur qu’aux tickets / photos de dépense', () => {
    assert.equal(careCategoryAppliesToProofType('paiement_soin'), true);
    assert.equal(careCategoryAppliesToProofType('releve_cpam'), false);
    assert.equal(careCategoryAppliesToProofType('releve_mutuelle'), false);
    assert.equal(careCategoryAppliesToProofType('virement_banque'), false);
  });
});
