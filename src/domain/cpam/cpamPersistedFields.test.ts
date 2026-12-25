import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  mergePaymentTotals,
  normalizePaymentTotals,
  pickCpamPersistedLineFields,
  stampPaymentTotalCents,
} from '@/domain/cpam/cpamPersistedFields';

describe('pickCpamPersistedLineFields', () => {
  it('recopie les champs présents sans toucher au montant versé', () => {
    const picked = pickCpamPersistedLineFields({
      paidCents: 5000,
      baseCents: 5000,
      ratePercent: 60,
      section: 'remboursements',
      role: 'versement_assure',
      paymentDate: '2026-11-04',
      paymentTotalCents: 900,
      operationNumber: '2614464117',
    });
    assert.deepEqual(picked, {
      paidCents: 5000,
      baseCents: 5000,
      ratePercent: 60,
      section: 'remboursements',
      role: 'versement_assure',
      paymentDate: '2026-11-04',
      paymentTotalCents: 900,
      operationNumber: '2614464117',
    });
  });

  it('ignore les valeurs absentes ou invalides', () => {
    assert.deepEqual(pickCpamPersistedLineFields({}), {});
    assert.deepEqual(
      pickCpamPersistedLineFields({
        paymentDate: '04/11/2026',
        section: 'autre' as never,
        role: 'reglement' as never,
        ratePercent: 140,
        operationNumber: '12',
      }),
      {},
    );
  });
});

describe('stampPaymentTotalCents', () => {
  it('relie les lignes du lot au total de la même date de versement', () => {
    const stamped = stampPaymentTotalCents(
      [
        { paymentDate: '2026-11-04', amountCents: 3000 },
        { paymentDate: '2026-11-16', amountCents: 3000 },
        { amountCents: 829 },
      ],
      [
        { date: '2026-11-04', amountCents: 900 },
        { date: '2026-11-16', amountCents: 2700 },
      ],
    );
    assert.equal(stamped[0]?.paymentTotalCents, 900);
    assert.equal(stamped[1]?.paymentTotalCents, 2700);
    assert.equal(stamped[2]?.paymentTotalCents, undefined);
    assert.equal(stamped[0]?.amountCents, 3000);
  });
});

describe('mergePaymentTotals', () => {
  it('déduplique date + montant', () => {
    assert.deepEqual(
      mergePaymentTotals([
        [{ date: '2026-11-04', amountCents: 900 }],
        [
          { date: '2026-11-04', amountCents: 900 },
          { date: '2026-11-16', amountCents: 2700 },
        ],
      ]),
      [
        { date: '2026-11-04', amountCents: 900 },
        { date: '2026-11-16', amountCents: 2700 },
      ],
    );
  });
});

describe('normalizePaymentTotals', () => {
  it('écarte un ancien batch sans totaux', () => {
    assert.equal(normalizePaymentTotals(undefined), undefined);
    assert.equal(normalizePaymentTotals([]), undefined);
  });
});
