import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  idsToRemove,
  patchById,
  removeById,
  removeByIds,
  stripReimbursementLinks,
} from './proofStoreLists';
import type { BankTransfer } from '@/types/remboursement';

describe('proofStoreLists', () => {
  it('met à jour, retire et nettoie les liens virement', () => {
    const items = [
      { id: 'a', label: 'un' },
      { id: 'b', label: 'deux' },
    ];
    assert.deepEqual(patchById(items, 'b', { label: 'maj' }), [
      { id: 'a', label: 'un' },
      { id: 'b', label: 'maj' },
    ]);
    assert.deepEqual(removeById(items, 'a'), [{ id: 'b', label: 'deux' }]);
    const remove = idsToRemove(['b', '', 'b']);
    assert.deepEqual([...remove], ['b']);
    assert.deepEqual(removeByIds(items, remove), [{ id: 'a', label: 'un' }]);

    const transfers: BankTransfer[] = [
      {
        id: 't1',
        receivedAt: '2026-04-28',
        amountCents: 1670,
        label: 'Virement CPAM',
        source: 'cpam',
        linkedReimbursementIds: ['cpam-1', 'mut-1'],
      },
    ];
    assert.deepEqual(
      stripReimbursementLinks(transfers, new Set(['cpam-1']))[0]
        ?.linkedReimbursementIds,
      ['mut-1'],
    );
  });
});
