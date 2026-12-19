import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { carePresenceRows } from './carePresence';
import type { CareReconciliation } from '@/types/remboursement';

function item(
  partial: Partial<CareReconciliation> & {
    paidCents?: number;
  } = {},
): CareReconciliation {
  const paidCents = partial.paidCents ?? 3000;
  return {
    careExpense: {
      id: 'c1',
      beneficiaryId: 'ben-1',
      label: 'Consultation',
      careDate: '2026-04-27',
      amountPaidCents: paidCents,
      status: paidCents > 0 ? 'paye' : 'cpam_annonce',
    },
    remainingChargeCents: paidCents,
    linkedTransfers: [],
    ...partial,
  };
}

describe('carePresenceRows', () => {
  it('liste payé, CPAM, mutuelle et banque', () => {
    const rows = carePresenceRows(
      item({
        cpam: {
          id: 'cpam-1',
          careExpenseId: 'c1',
          amountCents: 1670,
          status: 'recu',
          reference: 'AM-1',
        },
        mutual: {
          id: 'mut-1',
          careExpenseId: 'c1',
          insurerName: 'MGEN',
          amountCents: 1130,
          status: 'recu',
        },
        linkedTransfers: [
          {
            id: 'tr-1',
            receivedAt: '2026-04-28',
            amountCents: 1670,
            label: 'CPAM',
            source: 'cpam',
            linkedReimbursementIds: ['cpam-1'],
          },
        ],
      }),
    );
    assert.deepEqual(
      rows.map((row) => row.label),
      ['Payé', 'CPAM', 'Mutuelle', 'Banque'],
    );
    assert.equal(rows.every((row) => row.present), true);
    assert.match(rows[0].detail, /30[,.]00/);
  });

  it('marque manquant / absent sans 0,00 € trompeur', () => {
    const rows = carePresenceRows(item({ paidCents: 0 }));
    assert.equal(rows[0].present, false);
    assert.equal(rows[0].detail, 'manquant');
    assert.equal(rows[1].detail, 'absent');
    assert.equal(rows[2].detail, 'absente');
    assert.equal(rows[3].detail, 'aucun virement lié');
    for (const row of rows) {
      assert.doesNotMatch(row.detail, /0[,.]00/);
    }
  });
});
