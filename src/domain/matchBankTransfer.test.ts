import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  plausibleCpamRefundCents,
  suggestBankTransferMatches,
} from './matchBankTransfer';
import type { ExtractedLine } from '@/types/preuve';
import type {
  BankTransfer,
  CareExpense,
  CpamReimbursement,
} from '@/types/remboursement';

function care(partial: Partial<CareExpense> & { id: string }): CareExpense {
  return {
    beneficiaryId: 'ben-1',
    label: 'Consultation',
    careDate: '2026-11-01',
    amountPaidCents: 2300,
    status: 'cpam_annonce',
    category: 'generaliste',
    ...partial,
  };
}

function line(
  partial: Partial<ExtractedLine> & { id: string },
): ExtractedLine {
  return {
    batchId: 'batch-1',
    proofType: 'virement_banque',
    confidence: 0.9,
    ocrSource: 'pdf',
    validationStatus: 'a_valider',
    beneficiaryId: 'ben-1',
    ...partial,
  };
}

describe('suggestBankTransferMatches', () => {
  it('propose d’abord une ligne CPAM au même montant (9 € / 27 €)', () => {
    const cares = [
      care({ id: 'care-9', label: 'Acte 9', amountPaidCents: 1500 }),
      care({ id: 'care-27', label: 'Acte 27', amountPaidCents: 4000 }),
    ];
    const cpam: CpamReimbursement[] = [
      {
        id: 'cpam-9',
        careExpenseId: 'care-9',
        amountCents: 900,
        paymentDate: '2026-11-04',
        status: 'attendu',
      },
      {
        id: 'cpam-27',
        careExpenseId: 'care-27',
        amountCents: 2700,
        paymentDate: '2026-11-16',
        status: 'attendu',
      },
    ];
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-9',
        date: '2026-11-05',
        amountCents: 900,
        label: 'Virement CPAM 77',
      }),
      cares,
      cpamReimbursements: cpam,
      bankTransfers: [],
      allLines: [],
    });
    assert.equal(suggestions[0]?.kind, 'cpam_line');
    assert.deepEqual(suggestions[0]?.reimbursementIds, ['cpam-9']);
    assert.equal(
      suggestions.some((item) => item.reimbursementIds.includes('cpam-27')),
      false,
    );
    assert.match(suggestions[0]?.detail ?? '', /04\/11\/2026/);
    assert.equal((suggestions[0]?.detail ?? '').includes('2026-11-04'), false);
  });

  it('affiche la date de suggestion en JJ/MM/AAAA', () => {
    const cares = [care({ id: 'care-9', label: 'Acte annoncé 9 €' })];
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-9',
        date: '2026-11-05',
        amountCents: 900,
        label: 'Virement CPAM 77',
      }),
      cares,
      cpamReimbursements: [
        {
          id: 'cpam-9',
          careExpenseId: 'care-9',
          amountCents: 900,
          paymentDate: '2026-11-04',
          status: 'attendu',
        },
      ],
      bankTransfers: [],
      allLines: [],
    });
    assert.match(suggestions[0]?.detail ?? '', /Acte annoncé 9 € · 04\/11\/2026/);
    assert.equal(/\d{4}-\d{2}-\d{2}/.test(suggestions[0]?.detail ?? ''), false);
  });

  it('propose un total groupé si le virement couvre plusieurs actes', () => {
    const cares = [
      care({ id: 'c1', amountPaidCents: 3000 }),
      care({ id: 'c2', amountPaidCents: 5000 }),
    ];
    const cpam: CpamReimbursement[] = [
      {
        id: 'r1',
        careExpenseId: 'c1',
        amountCents: 2000,
        paymentDate: '2026-11-17',
        status: 'attendu',
      },
      {
        id: 'r2',
        careExpenseId: 'c2',
        amountCents: 4100,
        paymentDate: '2026-11-17',
        status: 'attendu',
      },
    ];
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-61',
        date: '2026-11-18',
        amountCents: 6100,
        label: 'Virement instantané · Remboursements CPAM',
      }),
      cares,
      cpamReimbursements: cpam,
      bankTransfers: [],
      allLines: [],
    });
    const grouped = suggestions.find((item) => item.kind === 'cpam_total');
    assert.ok(grouped);
    assert.deepEqual(grouped?.reimbursementIds.sort(), ['r1', 'r2']);
    assert.equal(grouped?.careIds.length, 2);
  });

  it('n’inclut pas un remboursement déjà lié à un virement', () => {
    const cares = [care({ id: 'care-9' })];
    const cpam: CpamReimbursement[] = [
      {
        id: 'cpam-9',
        careExpenseId: 'care-9',
        amountCents: 900,
        paymentDate: '2026-11-04',
        status: 'recu',
      },
    ];
    const transfers: BankTransfer[] = [
      {
        id: 'bank-old',
        receivedAt: '2026-11-05',
        amountCents: 900,
        label: 'Virement CPAM 77',
        source: 'cpam',
        linkedReimbursementIds: ['cpam-9'],
      },
    ];
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-new',
        date: '2026-11-06',
        amountCents: 900,
        label: 'Virement CPAM 77',
      }),
      cares,
      cpamReimbursements: cpam,
      bankTransfers: transfers,
      allLines: [
        line({
          id: 'old-line',
          proofType: 'virement_banque',
          careExpenseId: 'care-9',
          validationStatus: 'classee',
          amountCents: 900,
        }),
      ],
    });
    assert.equal(
      suggestions.some((item) => item.reimbursementIds.includes('cpam-9')),
      false,
    );
    assert.equal(
      suggestions.some((item) => item.careIds.includes('care-9')),
      false,
    );
  });

  it('sinon heuristique soin 23 € → CPAM plausible ~16,10 €', () => {
    const cares = [
      care({
        id: 'consult-23',
        label: 'Consultation généraliste',
        amountPaidCents: 2300,
        careDate: '2026-11-10',
      }),
    ];
    assert.equal(plausibleCpamRefundCents(cares[0]).includes(1610), true);
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-16',
        date: '2026-11-17',
        amountCents: 1610,
        label: 'Virement CPAM 77',
      }),
      cares,
      cpamReimbursements: [],
      bankTransfers: [],
      allLines: [],
    });
    assert.equal(suggestions[0]?.kind, 'care_heuristic');
    assert.deepEqual(suggestions[0]?.careIds, ['consult-23']);
    assert.match(suggestions[0]?.detail ?? '', /pas une certitude/);
  });

  it('sinon propose un libellé / type probable', () => {
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-x',
        date: '2026-11-05',
        amountCents: 900,
        label: 'Virement CPAM 77',
      }),
      cares: [],
      cpamReimbursements: [],
      bankTransfers: [],
      allLines: [],
    });
    assert.equal(suggestions[0]?.kind, 'label');
    assert.equal(suggestions[0]?.suggestedSource, 'cpam');
  });
});
