import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyMutualLotSplit,
  canSplitMutualLotLine,
  isHiddenFromClassifyQueue,
  isPlusieursSoinsLabel,
  parseMutualLotSplitParts,
} from '@/domain/mutuelle/mutualLotSplit';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense } from '@/types/remboursement';

function lot(partial: Partial<ExtractedLine> = {}): ExtractedLine {
  return {
    id: 'lot-1',
    batchId: 'batch-1',
    proofType: 'releve_mutuelle',
    date: '2026-03-12',
    paymentDate: '2026-03-20',
    amountCents: 4900,
    label: 'Plusieurs soins',
    reference: 'LOT-FICTIF',
    beneficiaryId: 'ben-1',
    confidence: 0.9,
    ocrSource: 'excel',
    validationStatus: 'a_classer',
    ...partial,
  };
}

describe('mutualLotSplit', () => {
  it('reconnaît l’intitulé Plusieurs soins, accents et casse compris', () => {
    assert.equal(isPlusieursSoinsLabel('Plusieurs soins'), true);
    assert.equal(isPlusieursSoinsLabel('PLUSIEURS SOINS'), true);
    assert.equal(isPlusieursSoinsLabel('Consultation'), false);
  });

  it('n’éclate qu’un lot encore entier et validé', () => {
    assert.equal(canSplitMutualLotLine(lot()), true);
    assert.equal(
      canSplitMutualLotLine(lot({ validationStatus: 'a_valider' })),
      false,
    );
    assert.equal(
      canSplitMutualLotLine(lot({ label: 'Consultation généraliste' })),
      false,
    );
  });

  it('refuse une somme différente du lot, avec un message clair', () => {
    const parsed = parseMutualLotSplitParts(
      [
        { date: '12/03/2026', amount: '20,00', label: 'Consultation' },
        { date: '13/03/2026', amount: '20,00', label: 'Séance' },
      ],
      4900,
    );
    assert.equal(parsed.ok, false);
    if (!parsed.ok) {
      assert.match(parsed.message, /doit égaler le montant du lot/);
      assert.match(parsed.message, /refusé/);
    }
  });

  it('accepte un soin à 0,00 € si la somme égale le lot', () => {
    const parsed = parseMutualLotSplitParts(
      [
        { date: '12/03/2026', amount: '49,00', label: 'Consultation' },
        { date: '13/03/2026', amount: '0,00', label: 'Imagerie' },
      ],
      4900,
    );
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.parts[1]?.amountCents, 0);
    }
  });

  it('crée un soin par ligne, garde virement et référence, masque le 0,00 € de la file', () => {
    const parent = lot();
    const next = applyMutualLotSplit({
      parent,
      parts: [
        { date: '2026-03-12', amountCents: 4900, label: 'Consultation' },
        { date: '2026-03-13', amountCents: 0, label: 'Imagerie' },
      ],
      state: {
        lines: [parent],
        careExpenses: [],
        mutualReimbursements: [],
        bankTransfers: [],
      },
      createId: (prefix) => `${prefix}-x`,
    });
    assert.equal('error' in next, false);
    if ('error' in next) {
      return;
    }
    const parentAfter = next.lines.find((line) => line.id === 'lot-1');
    const cares = next.lines.filter((line) => line.mutualLotRole === 'care');
    assert.equal(parentAfter?.mutualLotRole, 'parent');
    assert.equal(parentAfter?.validationStatus, 'classee');
    assert.equal(cares.length, 2);
    assert.equal(cares[0]?.paymentDate, '2026-03-20');
    assert.equal(cares[0]?.reference, 'LOT-FICTIF');
    const zero = cares.find((line) => line.amountCents === 0);
    assert.equal(zero?.validationStatus, 'classee');
    assert.equal(zero ? isHiddenFromClassifyQueue(zero) : false, true);
    const paid = cares.find((line) => line.amountCents === 4900);
    assert.equal(paid?.validationStatus, 'a_classer');
    assert.equal(paid ? isHiddenFromClassifyQueue(paid) : true, false);
  });

  it('retire le rattachement unique du lot s’il était déjà lié à un soin', () => {
    const parent = lot({
      careExpenseId: 'care-1',
      validationStatus: 'classee',
    });
    const care: CareExpense = {
      id: 'care-1',
      beneficiaryId: 'ben-1',
      label: 'Lot',
      careDate: '2026-03-12',
      amountPaidCents: 3000,
      status: 'mutuelle_annonce',
    };
    const next = applyMutualLotSplit({
      parent,
      parts: [
        { date: '2026-03-12', amountCents: 2900, label: 'Consultation' },
        { date: '2026-03-13', amountCents: 2000, label: 'Séance' },
      ],
      state: {
        lines: [parent],
        careExpenses: [care],
        mutualReimbursements: [
          {
            id: 'mut-1',
            careExpenseId: 'care-1',
            insurerName: 'Plusieurs soins',
            amountCents: 4900,
            paymentDate: '2026-03-20',
            status: 'attendu',
            reference: 'LOT-FICTIF',
          },
        ],
        bankTransfers: [
          {
            id: 'bank-1',
            receivedAt: '2026-03-21',
            amountCents: 4900,
            label: 'Virement mutuelle',
            source: 'mutuelle',
            linkedReimbursementIds: ['mut-1'],
          },
        ],
      },
      createId: (prefix) => `${prefix}-y`,
    });
    assert.equal('error' in next, false);
    if ('error' in next) {
      return;
    }
    assert.equal(next.mutualReimbursements.length, 0);
    assert.deepEqual(next.bankTransfers[0]?.linkedReimbursementIds, []);
    assert.equal(
      next.lines.find((line) => line.id === 'lot-1')?.careExpenseId,
      undefined,
    );
  });
});
