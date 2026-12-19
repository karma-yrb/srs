import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  sampleBankTransfers,
  sampleCareExpenses,
  sampleCpamReimbursements,
  sampleMutualReimbursements,
} from '@/data/sample';
import type { ExtractedLine, ProofBatch } from '@/types/preuve';
import {
  hasDataOutsideExpenses,
  purgeExceptExpenses,
} from './purgeExceptExpenses';

const paymentBatch: ProofBatch = {
  id: 'batch-pay',
  proofType: 'paiement_soin',
  createdAt: '2026-12-02T10:00:00.000Z',
};

const cpamBatch: ProofBatch = {
  id: 'batch-cpam',
  proofType: 'releve_cpam',
  createdAt: '2026-12-05T10:00:00.000Z',
};

const bankBatch: ProofBatch = {
  id: 'batch-bank',
  proofType: 'virement_banque',
  createdAt: '2026-12-06T10:00:00.000Z',
};

const paymentLine: ExtractedLine = {
  id: 'line-pay',
  batchId: 'batch-pay',
  proofType: 'paiement_soin',
  date: '2026-12-02',
  amountCents: 3000,
  label: 'Consultation généraliste',
  beneficiaryId: 'ben-1',
  confidence: 0.9,
  validationStatus: 'classee',
  careExpenseId: 'care-1',
  ocrSource: 'excel',
};

const cpamLine: ExtractedLine = {
  id: 'line-cpam',
  batchId: 'batch-cpam',
  proofType: 'releve_cpam',
  date: '2026-12-02',
  amountCents: 1670,
  label: 'Consultation généraliste',
  reference: 'AM-2026-1205',
  beneficiaryId: 'ben-1',
  confidence: 0.9,
  validationStatus: 'classee',
  careExpenseId: 'care-1',
  ocrSource: 'pdf',
};

const bankLine: ExtractedLine = {
  id: 'line-bank',
  batchId: 'batch-bank',
  proofType: 'virement_banque',
  date: '2026-12-05',
  amountCents: 1670,
  label: 'CPAM PARIS',
  beneficiaryId: 'ben-1',
  confidence: 0.9,
  validationStatus: 'classee',
  careExpenseId: 'care-1',
  ocrSource: 'excel',
};

describe('purgeExceptExpenses', () => {
  it('garde les dépenses d’exemple et retire CPAM, mutuelle et virements', () => {
    const result = purgeExceptExpenses({
      careExpenses: sampleCareExpenses,
      cpamReimbursements: sampleCpamReimbursements,
      mutualReimbursements: sampleMutualReimbursements,
      bankTransfers: sampleBankTransfers,
      batches: [],
      lines: [],
    });

    assert.equal(result.careExpenses.length, sampleCareExpenses.length);
    assert.deepEqual(
      result.careExpenses.map((care) => care.id),
      sampleCareExpenses.map((care) => care.id),
    );
    assert.equal(
      result.careExpenses[0]?.label,
      sampleCareExpenses[0]?.label,
    );
    assert.equal(
      result.careExpenses[0]?.amountPaidCents,
      sampleCareExpenses[0]?.amountPaidCents,
    );
    assert.equal(result.careExpenses[0]?.careDate, sampleCareExpenses[0]?.careDate);
    assert.equal(result.cpamReimbursements.length, 0);
    assert.equal(result.mutualReimbursements.length, 0);
    assert.equal(result.bankTransfers.length, 0);
    assert.equal(
      result.careExpenses.find((care) => care.id === 'care-1')?.status,
      'paye',
    );
  });

  it('retire les preuves CPAM / virement et garde le paiement lié au soin', () => {
    const result = purgeExceptExpenses({
      careExpenses: sampleCareExpenses,
      cpamReimbursements: sampleCpamReimbursements,
      mutualReimbursements: sampleMutualReimbursements,
      bankTransfers: sampleBankTransfers,
      batches: [paymentBatch, cpamBatch, bankBatch],
      lines: [paymentLine, cpamLine, bankLine],
    });

    assert.deepEqual(
      result.lines.map((line) => line.id),
      ['line-pay'],
    );
    assert.equal(result.lines[0]?.careExpenseId, 'care-1');
    assert.equal(result.lines[0]?.proofType, 'paiement_soin');
    assert.deepEqual(
      result.batches.map((batch) => batch.id),
      ['batch-pay'],
    );
    assert.equal(
      hasDataOutsideExpenses({
        cpamReimbursements: result.cpamReimbursements,
        mutualReimbursements: result.mutualReimbursements,
        bankTransfers: result.bankTransfers,
        batches: result.batches,
        lines: result.lines,
      }),
      false,
    );
  });

  it('détecte les données hors dépenses avant purge', () => {
    assert.equal(
      hasDataOutsideExpenses({
        cpamReimbursements: sampleCpamReimbursements,
        mutualReimbursements: [],
        bankTransfers: [],
        batches: [],
        lines: [],
      }),
      true,
    );
  });
});
