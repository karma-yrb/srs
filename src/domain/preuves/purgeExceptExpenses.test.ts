import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  sampleBankTransfers,
  sampleCareExpenses,
  sampleCpamReimbursements,
  sampleMutualReimbursements,
} from '@/data/sample';
import type { ExtractedLine, ProofBatch } from '@/types/preuve';
import type { CareExpense } from '@/types/remboursement';
import {
  canPurgeExceptExpenses,
  careHasStep1Payment,
  hasDataOutsideExpenses,
  purgeExceptExpenses,
} from '@/domain/preuves/purgeExceptExpenses';

const paymentBatch: ProofBatch = {
  id: 'batch-pay',
  proofType: 'paiement_soin',
  createdAt: '2026-12-02T10:00:00.000Z',
};

const unpaidPaymentBatch: ProofBatch = {
  id: 'batch-pay-unpaid',
  proofType: 'paiement_soin',
  createdAt: '2026-01-08T10:00:00.000Z',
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

const unpaidPaymentLine: ExtractedLine = {
  id: 'line-pay-unpaid',
  batchId: 'batch-pay-unpaid',
  proofType: 'paiement_soin',
  date: '2026-01-08',
  label: 'Ticket sans montant',
  beneficiaryId: 'ben-1',
  confidence: 0.9,
  validationStatus: 'classee',
  careExpenseId: 'care-unpaid-proof',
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

const pharmacyCpamLine: ExtractedLine = {
  id: 'line-cpam-pharma',
  batchId: 'batch-cpam',
  proofType: 'releve_cpam',
  date: '2026-01-07',
  amountCents: 846,
  label: 'Pharmacie · réf 2603303001960',
  reference: '2603303001960',
  beneficiaryId: 'ben-1',
  confidence: 0.9,
  validationStatus: 'classee',
  careExpenseId: 'care-cpam-only',
  ocrSource: 'excel',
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

const paidCare: CareExpense = {
  id: 'care-1',
  beneficiaryId: 'ben-1',
  label: 'Consultation généraliste',
  careDate: '2026-12-02',
  amountPaidCents: 3000,
  status: 'mutuelle_vire',
};

const cpamOnlyCare: CareExpense = {
  id: 'care-cpam-only',
  beneficiaryId: 'ben-1',
  label: 'Pharmacie · réf 2603303001960',
  careDate: '2026-01-07',
  amountPaidCents: 0,
  status: 'cpam_annonce',
};

const unpaidProofCare: CareExpense = {
  id: 'care-unpaid-proof',
  beneficiaryId: 'ben-1',
  label: 'Ticket sans montant',
  careDate: '2026-01-08',
  amountPaidCents: 0,
  status: 'paye',
};

const samplePaidIds = sampleCareExpenses
  .filter((care) => care.amountPaidCents !== 0)
  .map((care) => care.id);

describe('careHasStep1Payment', () => {
  it('accepte un montant payé non nul même sans preuve', () => {
    assert.equal(careHasStep1Payment(paidCare, []), true);
  });

  it('accepte une preuve de paiement liée même sans montant', () => {
    assert.equal(
      careHasStep1Payment(unpaidProofCare, [unpaidPaymentLine]),
      true,
    );
  });

  it('refuse un soin CPAM sans montant ni preuve de paiement', () => {
    assert.equal(careHasStep1Payment(cpamOnlyCare, [pharmacyCpamLine]), false);
  });
});

describe('purgeExceptExpenses', () => {
  it('garde les dépenses payées d’exemple et retire le soin sans paiement', () => {
    const result = purgeExceptExpenses({
      careExpenses: sampleCareExpenses,
      cpamReimbursements: sampleCpamReimbursements,
      mutualReimbursements: sampleMutualReimbursements,
      bankTransfers: sampleBankTransfers,
      batches: [],
      lines: [],
    });

    assert.deepEqual(
      result.careExpenses.map((care) => care.id),
      samplePaidIds,
    );
    assert.equal(
      result.careExpenses.find((care) => care.id === 'care-4'),
      undefined,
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
      result.careExpenses.some((care) => care.id === 'care-4'),
      false,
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

  it('retire un soin né seulement d’un relevé CPAM, même s’il a un lien', () => {
    const result = purgeExceptExpenses({
      careExpenses: [paidCare, cpamOnlyCare],
      cpamReimbursements: [
        {
          id: 'cpam-pharma',
          careExpenseId: 'care-cpam-only',
          amountCents: 846,
          status: 'recu',
          reference: '2603303001960',
        },
      ],
      mutualReimbursements: [],
      bankTransfers: [],
      batches: [paymentBatch, cpamBatch],
      lines: [paymentLine, pharmacyCpamLine],
    });

    assert.deepEqual(
      result.careExpenses.map((care) => care.id),
      ['care-1'],
    );
    assert.deepEqual(
      result.lines.map((line) => line.id),
      ['line-pay'],
    );
    assert.equal(result.cpamReimbursements.length, 0);
  });

  it('garde un paiement enregistré sans montant s’il a encore sa preuve', () => {
    const result = purgeExceptExpenses({
      careExpenses: [unpaidProofCare, cpamOnlyCare],
      cpamReimbursements: [
        {
          id: 'cpam-pharma',
          careExpenseId: 'care-cpam-only',
          amountCents: 846,
          status: 'recu',
        },
      ],
      mutualReimbursements: [],
      bankTransfers: [],
      batches: [unpaidPaymentBatch, cpamBatch],
      lines: [unpaidPaymentLine, pharmacyCpamLine],
    });

    assert.deepEqual(
      result.careExpenses.map((care) => care.id),
      ['care-unpaid-proof'],
    );
    assert.equal(result.careExpenses[0]?.amountPaidCents, 0);
    assert.deepEqual(
      result.lines.map((line) => line.id),
      ['line-pay-unpaid'],
    );
    assert.deepEqual(
      result.batches.map((batch) => batch.id),
      ['batch-pay-unpaid'],
    );
  });

  it('retire un soin sans paiement resté après disparition des remboursements', () => {
    const leftover = {
      careExpenses: [paidCare, cpamOnlyCare],
      cpamReimbursements: [],
      mutualReimbursements: [],
      bankTransfers: [],
      batches: [paymentBatch],
      lines: [paymentLine],
    };

    assert.equal(hasDataOutsideExpenses(leftover), false);
    assert.equal(canPurgeExceptExpenses(leftover), true);

    const result = purgeExceptExpenses(leftover);
    assert.deepEqual(
      result.careExpenses.map((care) => care.id),
      ['care-1'],
    );
    assert.equal(result.careExpenses[0]?.status, 'paye');
    assert.equal(canPurgeExceptExpenses(result), false);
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

  it('active la purge s’il ne reste qu’un soin sans paiement d’étape 1', () => {
    assert.equal(
      canPurgeExceptExpenses({
        careExpenses: [cpamOnlyCare],
        cpamReimbursements: [],
        mutualReimbursements: [],
        bankTransfers: [],
        batches: [],
        lines: [],
      }),
      true,
    );
    assert.equal(
      canPurgeExceptExpenses({
        careExpenses: [paidCare],
        cpamReimbursements: [],
        mutualReimbursements: [],
        bankTransfers: [],
        batches: [],
        lines: [],
      }),
      false,
    );
  });
});
