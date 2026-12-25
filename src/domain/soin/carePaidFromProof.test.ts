import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  backfillAmountPaidFromPayments,
  backfillCareExpensesFromPayments,
  findPaymentLinesForCare,
  initialCareStatusFromLines,
  maxPaymentAmountCents,
  paymentAmountCents,
  relinkOrphanPaymentLines,
  statusFromProofLine,
} from '@/domain/soin/carePaidFromProof';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense } from '@/types/remboursement';

function line(partial: Partial<ExtractedLine> & Pick<ExtractedLine, 'id'>): ExtractedLine {
  return {
    batchId: 'batch-1',
    proofType: 'paiement_soin',
    confidence: 0.9,
    validationStatus: 'classee',
    ocrSource: 'excel',
    ...partial,
  };
}

function care(partial: Partial<CareExpense> & Pick<CareExpense, 'id'>): CareExpense {
  return {
    beneficiaryId: 'ben-1',
    label: 'Consultation généraliste',
    careDate: '2026-04-27',
    amountPaidCents: 0,
    status: 'paye',
    ...partial,
  };
}

describe('paymentAmountCents', () => {
  it('ignore les non-paiements et montants ≤ 0', () => {
    assert.equal(
      paymentAmountCents(line({ id: '1', proofType: 'releve_cpam', amountCents: 1670 })),
      undefined,
    );
    assert.equal(
      paymentAmountCents(line({ id: '2', amountCents: 0 })),
      undefined,
    );
    assert.equal(
      paymentAmountCents(line({ id: '3', amountCents: 3000 })),
      3000,
    );
  });
});

describe('statusFromProofLine / initialCareStatusFromLines', () => {
  it('ne marque pas Payé sans montant sur la preuve paiement', () => {
    assert.equal(
      statusFromProofLine(line({ id: '1', amountCents: undefined })),
      null,
    );
    assert.equal(
      statusFromProofLine(line({ id: '2', amountCents: 2500 })),
      'paye',
    );
    assert.equal(
      initialCareStatusFromLines(
        [line({ id: '3', amountCents: undefined })],
        0,
      ),
      'cpam_annonce',
    );
    assert.equal(
      initialCareStatusFromLines(
        [
          line({ id: '4', amountCents: 3000 }),
          line({
            id: '5',
            proofType: 'releve_cpam',
            amountCents: 1670,
          }),
        ],
        3000,
      ),
      'cpam_annonce',
    );
  });
});

describe('maxPaymentAmountCents', () => {
  it('prend le max sur seed + sœurs', () => {
    assert.equal(
      maxPaymentAmountCents([
        line({ id: '1', proofType: 'releve_cpam', amountCents: 1670 }),
        line({ id: '2', amountCents: 3000 }),
        line({ id: '3', amountCents: 2500 }),
      ]),
      3000,
    );
  });
});

describe('backfillAmountPaidFromPayments', () => {
  it('reprend le montant d’une preuve paiement liée', () => {
    const target = care({ id: 'care-1', status: 'paye', amountPaidCents: 0 });
    const repaired = backfillAmountPaidFromPayments(target, [
      line({
        id: 'p1',
        careExpenseId: 'care-1',
        amountCents: 3000,
        label: 'Consultation généraliste',
        date: '2026-04-27',
      }),
    ]);
    assert.equal(repaired.amountPaidCents, 3000);
    assert.equal(repaired.status, 'paye');
  });

  it('démote Payé si aucun montant récupérable', () => {
    const target = care({ id: 'care-2', status: 'paye', amountPaidCents: 0 });
    const repaired = backfillAmountPaidFromPayments(target, [
      line({
        id: 'p2',
        careExpenseId: 'care-2',
        amountCents: undefined,
        label: 'Consultation généraliste',
      }),
    ]);
    assert.equal(repaired.amountPaidCents, 0);
    assert.notEqual(repaired.status, 'paye');
  });

  it('répare via un candidat orphelin unique date+libellé', () => {
    const target = care({
      id: 'care-3',
      status: 'paye',
      amountPaidCents: 0,
      label: 'Consultation généraliste',
      careDate: '2026-04-27',
    });
    const repaired = backfillAmountPaidFromPayments(target, [
      line({
        id: 'orphan',
        careExpenseId: undefined,
        amountCents: 2650,
        label: 'Consultation généraliste',
        date: '2026-04-27',
        beneficiaryId: 'ben-1',
      }),
    ]);
    assert.equal(repaired.amountPaidCents, 2650);
    assert.equal(repaired.status, 'paye');
  });
});

describe('findPaymentLinesForCare / relinkOrphanPaymentLines', () => {
  it('relie une preuve orpheline unique au soin correspondant', () => {
    const cares = [
      care({
        id: 'care-4',
        amountPaidCents: 0,
        label: 'Consultation généraliste',
        careDate: '2026-04-27',
      }),
    ];
    const lines = [
      line({
        id: 'orphan-2',
        amountCents: 2650,
        label: 'Consultation généraliste',
        date: '2026-04-27',
        beneficiaryId: 'ben-1',
        validationStatus: 'a_classer',
      }),
    ];
    assert.equal(findPaymentLinesForCare(cares[0], lines).length, 1);
    const relinked = relinkOrphanPaymentLines(cares, lines);
    assert.equal(relinked.changed, true);
    assert.equal(relinked.lines[0].careExpenseId, 'care-4');
    assert.equal(relinked.lines[0].validationStatus, 'classee');
  });
});

describe('backfillCareExpensesFromPayments', () => {
  it('signale changed quand un soin Payé sans montant est réparé', () => {
    const result = backfillCareExpensesFromPayments(
      [care({ id: 'care-5', amountPaidCents: 0, status: 'paye' })],
      [
        line({
          id: 'p5',
          careExpenseId: 'care-5',
          amountCents: 3000,
          label: 'Consultation généraliste',
          date: '2026-04-27',
        }),
      ],
    );
    assert.equal(result.changed, true);
    assert.equal(result.cares[0].amountPaidCents, 3000);
  });
});
