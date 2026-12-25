import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  backfillCareCategories,
  normalizeCareExpenseCategory,
  suggestCareExpenseCategory,
} from '@/domain/soin/careExpenseCategory';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense } from '@/types/remboursement';

describe('normalizeCareExpenseCategory', () => {
  it('accepte les valeurs connues et retombe sur autre', () => {
    assert.equal(normalizeCareExpenseCategory('pharmacie'), 'pharmacie');
    assert.equal(normalizeCareExpenseCategory('imagerie'), 'imagerie');
    assert.equal(normalizeCareExpenseCategory('inconnu'), 'autre');
    assert.equal(normalizeCareExpenseCategory(undefined), 'autre');
  });

  it('accepte libellés UI accentués (Spécialiste, Généraliste, Analyses)', () => {
    assert.equal(normalizeCareExpenseCategory('Spécialiste'), 'specialiste');
    assert.equal(normalizeCareExpenseCategory('spécialiste'), 'specialiste');
    assert.equal(normalizeCareExpenseCategory('Généraliste'), 'generaliste');
    assert.equal(normalizeCareExpenseCategory('Analyses'), 'analyse');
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
    assert.equal(
      suggestCareExpenseCategory({ label: 'Consultation spécialiste' }),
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

describe('backfillCareCategories', () => {
  function care(
    partial: Partial<CareExpense> & { id: string },
  ): CareExpense {
    return {
      label: 'Soin',
      careDate: '2026-01-10',
      amountPaidCents: 1000,
      status: 'paye',
      beneficiaryId: 'ben-1',
      ...partial,
    };
  }

  function line(
    partial: Partial<ExtractedLine> & { id: string; careExpenseId: string },
  ): ExtractedLine {
    return {
      batchId: 'b1',
      proofType: 'paiement_soin',
      confidence: 0.9,
      ocrSource: 'excel',
      validationStatus: 'classee',
      ...partial,
    };
  }

  it('remplit specialiste depuis une preuve liée ORL sans écraser generaliste', () => {
    const result = backfillCareCategories({
      cares: [
        care({ id: 'c1', category: 'autre', label: 'Consultation' }),
        care({ id: 'c2', category: 'generaliste', label: 'MG' }),
      ],
      lines: [
        line({
          id: 'l1',
          careExpenseId: 'c1',
          label: 'Consultation ORL',
        }),
      ],
    });
    assert.equal(result.changed, true);
    assert.equal(result.cares[0]?.category, 'specialiste');
    assert.equal(result.cares[1]?.category, 'generaliste');
  });

  it('utilise un tag Spécialiste si aucun signal intitulé', () => {
    const result = backfillCareCategories({
      cares: [
        care({
          id: 'c1',
          category: undefined,
          label: 'Acte',
          tags: ['t-spec'],
        }),
      ],
      lines: [],
      resolveTagLabels: (ids) =>
        ids[0] === 't-spec' ? ['Spécialiste'] : [],
    });
    assert.equal(result.cares[0]?.category, 'specialiste');
  });
});
