import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ExtractedLine } from '@/types/preuve';
import { lineIdsInBatch } from '@/domain/preuves/validationQueue';

function line(
  partial: Pick<ExtractedLine, 'id' | 'batchId'> &
    Partial<ExtractedLine>,
): ExtractedLine {
  return {
    proofType: 'paiement_soin',
    confidence: 0.9,
    ocrSource: 'excel',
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
