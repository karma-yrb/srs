import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ExtractedLine } from '@/types/preuve';
import {
  minimizeValidatedLine,
  shouldCreateCareOnValidate,
} from './validatePaymentCare';

function line(
  partial: Partial<ExtractedLine> & { id: string },
): ExtractedLine {
  return {
    batchId: 'batch-1',
    proofType: 'paiement_soin',
    confidence: 0.9,
    ocrSource: 'excel',
    validationStatus: 'a_valider',
    date: '2026-01-10',
    amountCents: 2500,
    label: 'Pharmacie',
    ...partial,
  };
}

describe('shouldCreateCareOnValidate', () => {
  it('est vrai seulement pour paiement / dépense engagée', () => {
    assert.equal(shouldCreateCareOnValidate('paiement_soin'), true);
    assert.equal(shouldCreateCareOnValidate('releve_cpam'), false);
    assert.equal(shouldCreateCareOnValidate('releve_mutuelle'), false);
    assert.equal(shouldCreateCareOnValidate('virement_banque'), false);
  });
});

describe('minimizeValidatedLine', () => {
  it('applique date / montant / intitulé et purge rawText', () => {
    const source = line({
      id: 'l1',
      rawText: 'OCR bruyant',
      label: 'Ancien',
      amountCents: 1000,
    });
    const next = minimizeValidatedLine(source, {
      date: '2026-02-01',
      amountCents: 3200,
      label: 'Consultation ORL',
      reference: 'REF-9',
    });
    assert.equal(next.date, '2026-02-01');
    assert.equal(next.amountCents, 3200);
    assert.equal(next.label, 'Consultation ORL');
    assert.equal(next.reference, 'REF-9');
    assert.equal(next.rawText, undefined);
    assert.equal(next.validationStatus, 'a_classer');
  });

  it('n’écrase pas un montant existant avec undefined', () => {
    const source = line({ id: 'l2', amountCents: 4500 });
    const next = minimizeValidatedLine(source, {
      amountCents: undefined,
      label: 'Gardé',
    });
    assert.equal(next.amountCents, 4500);
    assert.equal(next.label, 'Gardé');
  });

  it('passe en classee si un soin est déjà lié', () => {
    const source = line({ id: 'l3', careExpenseId: 'care-1' });
    const next = minimizeValidatedLine(source, { label: 'OK' });
    assert.equal(next.validationStatus, 'classee');
    assert.equal(next.careExpenseId, 'care-1');
  });

  it('honore un validationStatus explicite (création directe)', () => {
    const source = line({ id: 'l4' });
    const next = minimizeValidatedLine(source, {
      label: 'Nouveau soin',
      validationStatus: 'classee',
      careExpenseId: 'care-new',
    });
    assert.equal(next.validationStatus, 'classee');
    assert.equal(next.careExpenseId, 'care-new');
    assert.equal(next.label, 'Nouveau soin');
  });
});
