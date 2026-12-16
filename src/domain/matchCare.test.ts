import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { suggestCareMatchesDetailed } from './matchCare';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense } from '@/types/remboursement';

function line(
  partial: Partial<ExtractedLine> & Pick<ExtractedLine, 'id'>,
): ExtractedLine {
  return {
    batchId: 'batch-1',
    proofType: 'paiement_soin',
    confidence: 0.9,
    validationStatus: 'a_classer',
    ocrSource: 'excel',
    beneficiaryId: 'ben-1',
    ...partial,
  };
}

function care(
  partial: Partial<CareExpense> & Pick<CareExpense, 'id'>,
): CareExpense {
  return {
    beneficiaryId: 'ben-1',
    label: 'Consultation généraliste',
    careDate: '2026-04-27',
    amountPaidCents: 0,
    status: 'cpam_annonce',
    ...partial,
  };
}

describe('suggestCareMatchesDetailed', () => {
  it('propose un soin même date + même spécialité pour un paiement', () => {
    const payment = line({
      id: 'p1',
      date: '2026-04-27',
      amountCents: 3000,
      label: 'Consultation généraliste',
    });
    const cares = [
      care({ id: 'c1', label: 'Consultation généraliste', amountPaidCents: 0 }),
      care({
        id: 'c2',
        label: 'Consultation ORL',
        careDate: '2026-03-01',
        amountPaidCents: 0,
      }),
    ];
    const suggestions = suggestCareMatchesDetailed(payment, cares);
    assert.ok(suggestions.length >= 1);
    assert.equal(suggestions[0].care.id, 'c1');
    assert.ok(suggestions[0].score >= 2);
  });

  it('exclut un conflit ORL ↔ généraliste à score faible', () => {
    const payment = line({
      id: 'p1',
      date: '2026-04-20',
      amountCents: undefined,
      label: 'Consultation ORL',
    });
    const cares = [
      care({
        id: 'c1',
        label: 'Consultation généraliste',
        careDate: '2026-03-01',
        amountPaidCents: 0,
      }),
    ];
    const suggestions = suggestCareMatchesDetailed(payment, cares);
    assert.equal(suggestions.length, 0);
  });

  it('priorise une réf CPAM déjà dans les notes', () => {
    const payment = line({
      id: 'p1',
      date: '2026-04-27',
      amountCents: 1670,
      label: 'Ticket pharmacie',
      reference: '0010-2536410005252',
      proofType: 'paiement_soin',
    });
    const cares = [
      care({
        id: 'c1',
        label: 'Pharmacie',
        amountPaidCents: 1670,
        notes: 'Réf 0010-2536410005252',
      }),
      care({
        id: 'c2',
        label: 'Pharmacie autre',
        careDate: '2026-04-27',
        amountPaidCents: 1670,
      }),
    ];
    const suggestions = suggestCareMatchesDetailed(payment, cares);
    assert.equal(suggestions[0]?.care.id, 'c1');
  });
});
