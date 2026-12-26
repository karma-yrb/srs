import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense } from '@/types/remboursement';
import {
  batchValidationProgress,
  lineIdsInBatch,
  nextPendingValidationInBatch,
} from '@/domain/preuves/validationQueue';

function line(
  partial: Pick<ExtractedLine, 'id' | 'batchId'> &
    Partial<ExtractedLine>,
): ExtractedLine {
  return {
    proofType: 'releve_cpam',
    beneficiaryId: 'ben-1',
    confidence: 0.9,
    ocrSource: 'pdf',
    validationStatus: 'a_valider',
    ...partial,
  };
}

describe('lineIdsInBatch', () => {
  it('retourne toutes les lignes du lot, tous statuts', () => {
    const lines = [
      line({ id: 'a', batchId: 'b1', validationStatus: 'a_valider' }),
      line({ id: 'b', batchId: 'b1', validationStatus: 'a_classer' }),
      line({ id: 'c', batchId: 'b2', validationStatus: 'a_valider' }),
      line({ id: 'd', batchId: 'b1', validationStatus: 'ignoree' }),
    ];
    assert.deepEqual(lineIdsInBatch(lines, 'b1'), ['a', 'b', 'd']);
  });

  it('retourne vide si lot inconnu', () => {
    assert.deepEqual(lineIdsInBatch([], 'x'), []);
  });
});

describe('nextPendingValidationInBatch & batchValidationProgress (priorité)', () => {
  it('choisit la ligne prioritaire avant la ligne sans date et calcule la progression 1/N → N/N', () => {
    const cares: CareExpense[] = [
      {
        id: 'care-ph',
        beneficiaryId: 'ben-1',
        label: 'Pharmacie du Parc',
        careDate: '2026-02-06',
        amountPaidCents: 1850,
        status: 'paye',
        category: 'pharmacie',
      },
    ];
    const noDate = line({
      id: 'l-no-date',
      batchId: 'b1',
      date: undefined,
      label: 'Ligne sans date',
      natureCode: 'CS',
    });
    const unique = line({
      id: 'l-unique',
      batchId: 'b1',
      date: '2026-02-06',
      amountCents: 1200,
      label: 'Pharmacie (PH7)',
      natureCode: 'PH7',
    });
    const noMatch = line({
      id: 'l-no-match',
      batchId: 'b1',
      date: '2026-01-10',
      amountCents: 2100,
      label: 'Consultation spécialiste (CS)',
      natureCode: 'CS',
    });

    const lines = [noDate, noMatch, unique];
    const context = {
      cares,
      allLines: lines,
      beneficiaryId: 'ben-1',
    };

    const first = nextPendingValidationInBatch(lines, 'b1', undefined, context);
    assert.equal(first?.id, 'l-unique');

    assert.deepEqual(batchValidationProgress(lines, unique, context), {
      current: 1,
      total: 3,
      remainingToValidate: 3,
    });
    assert.deepEqual(batchValidationProgress(lines, noMatch, context), {
      current: 2,
      total: 3,
      remainingToValidate: 3,
    });
    assert.deepEqual(batchValidationProgress(lines, noDate, context), {
      current: 3,
      total: 3,
      remainingToValidate: 3,
    });

    const second = nextPendingValidationInBatch(lines, 'b1', 'l-unique', context);
    assert.equal(second?.id, 'l-no-match');
  });
});
