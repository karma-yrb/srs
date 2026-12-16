import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { careAmountDisplay } from './careAmountDisplay';
import type {
  CareExpense,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';

function care(
  partial: Partial<CareExpense> & Pick<CareExpense, 'id'>,
): CareExpense {
  return {
    beneficiaryId: 'ben-1',
    label: 'Consultation',
    careDate: '2026-04-27',
    amountPaidCents: 0,
    status: 'cpam_annonce',
    ...partial,
  };
}

describe('careAmountDisplay', () => {
  it('affiche le montant payé quand il est connu', () => {
    const result = careAmountDisplay(
      care({ id: 'c1', amountPaidCents: 3000, status: 'paye' }),
    );
    assert.equal(result.tone, 'paid');
    assert.match(result.text, /30[,.]00/);
    assert.doesNotMatch(result.text, /^0[,.]00/);
  });

  it('affiche les versés annoncés CPAM/mutuelle si payé = 0', () => {
    const cpam: CpamReimbursement = {
      id: 'cpam-1',
      careExpenseId: 'c1',
      amountCents: 1670,
      status: 'attendu',
    };
    const mutual: MutualReimbursement = {
      id: 'mut-1',
      careExpenseId: 'c1',
      insurerName: 'MGEN',
      amountCents: 500,
      status: 'attendu',
    };
    const result = careAmountDisplay(
      care({ id: 'c1', amountPaidCents: 0 }),
      cpam,
      mutual,
    );
    assert.equal(result.tone, 'announced');
    assert.match(result.text, /versé annoncé/);
    assert.match(result.text, /CPAM/);
    assert.match(result.text, /Mut\./);
    assert.doesNotMatch(result.text, /^0[,.]00\s*€$/);
  });

  it('ne trompe pas avec 0,00 € si aucun montant utile', () => {
    const result = careAmountDisplay(
      care({ id: 'c1', amountPaidCents: 0 }),
    );
    assert.equal(result.tone, 'missing');
    assert.equal(result.text, 'montant payé non renseigné');
    assert.doesNotMatch(result.text, /0[,.]00/);
  });
});
