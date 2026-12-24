import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  countDuplicateDrafts,
  findDuplicateLines,
  normalizeProofLabel,
  proofDuplicateKey,
} from './duplicateProof';
import type { ExtractedLine } from '@/types/preuve';

function line(
  partial: Partial<ExtractedLine> & Pick<ExtractedLine, 'id'>,
): ExtractedLine {
  return {
    batchId: 'batch-1',
    proofType: 'releve_cpam',
    confidence: 0.9,
    validationStatus: 'a_classer',
    ocrSource: 'excel',
    beneficiaryId: 'ben-1',
    date: '2026-04-27',
    amountCents: 1670,
    label: 'Consultation générale',
    ...partial,
  };
}

describe('normalizeProofLabel / proofDuplicateKey', () => {
  it('normalise accents et ponctuation', () => {
    assert.equal(
      normalizeProofLabel('Cons. Générale !!'),
      'cons generale',
    );
  });

  it('distingue deux réfs différentes', () => {
    const a = proofDuplicateKey({
      date: '27/04/2026',
      amountCents: 100,
      label: 'HD7',
      reference: '0010-111',
      beneficiaryId: 'ben-1',
    });
    const b = proofDuplicateKey({
      date: '2026-04-27',
      amountCents: 100,
      label: 'HD7',
      reference: '0010-222',
      beneficiaryId: 'ben-1',
    });
    assert.ok(a);
    assert.ok(b);
    assert.notEqual(a, b);
  });
});

describe('findDuplicateLines / countDuplicateDrafts', () => {
  it('détecte un doublon et ignore les lignes ignoree', () => {
    const existing = [
      line({ id: '1', label: 'Cons. Générale !!' }),
      line({
        id: '2',
        label: 'Cons. Générale !!',
        validationStatus: 'ignoree',
      }),
    ];
    const matches = findDuplicateLines(
      {
        date: '2026-04-27',
        amountCents: 1670,
        label: 'cons generale',
        beneficiaryId: 'ben-1',
      },
      existing,
      { excludeLineId: '99' },
    );
    assert.equal(matches.length, 1);
    assert.equal(matches[0].id, '1');
  });

  it('compte doublons existants + auto-doublons du lot', () => {
    const existing = [line({ id: '1' })];
    const drafts = [
      {
        date: '2026-04-27',
        amountCents: 1670,
        label: 'Consultation générale',
        beneficiaryId: 'ben-1',
      },
      {
        date: '2026-04-27',
        amountCents: 1670,
        label: 'Consultation générale',
        beneficiaryId: 'ben-1',
      },
      {
        date: '2026-05-01',
        amountCents: 500,
        label: 'Autre',
        beneficiaryId: 'ben-1',
      },
    ];
    assert.equal(countDuplicateDrafts(drafts, existing, 'ben-1'), 2);
  });

  it('traite une saisie sans réf comme doublon d’un import avec réf', () => {
    const existing = [line({ id: 'manual', reference: undefined })];
    const matches = findDuplicateLines(
      {
        date: '2026-04-27',
        amountCents: 1670,
        label: 'Consultation générale',
        reference: '0034-1',
        beneficiaryId: 'ben-1',
      },
      existing,
    );
    assert.equal(matches.length, 1);
  });
});
