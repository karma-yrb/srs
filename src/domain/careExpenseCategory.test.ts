import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  normalizeCareExpenseCategory,
  suggestCareExpenseCategory,
} from '@/domain/careExpenseCategory';

describe('normalizeCareExpenseCategory', () => {
  it('accepte les valeurs connues et retombe sur autre', () => {
    assert.equal(normalizeCareExpenseCategory('pharmacie'), 'pharmacie');
    assert.equal(normalizeCareExpenseCategory('imagerie'), 'imagerie');
    assert.equal(normalizeCareExpenseCategory('inconnu'), 'autre');
    assert.equal(normalizeCareExpenseCategory(undefined), 'autre');
  });
});

describe('suggestCareExpenseCategory', () => {
  it('mappe PH7 / import pharmacie → pharmacie', () => {
    assert.equal(
      suggestCareExpenseCategory({ natureCode: 'PH7' }),
      'pharmacie',
    );
    assert.equal(
      suggestCareExpenseCategory({ importCategory: 'pharmacie' }),
      'pharmacie',
    );
  });

  it('mappe G/C → généraliste et CS/APC → spécialiste', () => {
    assert.equal(suggestCareExpenseCategory({ natureCode: 'G' }), 'generaliste');
    assert.equal(suggestCareExpenseCategory({ natureCode: 'CS' }), 'specialiste');
    assert.equal(suggestCareExpenseCategory({ natureCode: 'APC' }), 'specialiste');
  });

  it('mappe ADI / intitulé radio → imagerie', () => {
    assert.equal(suggestCareExpenseCategory({ natureCode: 'ADI' }), 'imagerie');
    assert.equal(
      suggestCareExpenseCategory({ label: 'Radiologie thorax' }),
      'imagerie',
    );
  });

  it('détecte analyses et spécialités dans l’intitulé', () => {
    assert.equal(
      suggestCareExpenseCategory({ label: 'Bilan biologie labo' }),
      'analyse',
    );
    assert.equal(
      suggestCareExpenseCategory({ label: 'Consultation ORL' }),
      'specialiste',
    );
  });

  it('ne force pas consultation d’import sans autre signal', () => {
    assert.equal(
      suggestCareExpenseCategory({ importCategory: 'consultation' }),
      undefined,
    );
  });
});
