import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  mutuelleCareMatchDate,
  mutuellePaymentMatchDate,
} from '@/domain/mutuelle/mutuelleDates';

describe('mutuelleDates', () => {
  it('rattache le soin sur la date des soins', () => {
    assert.equal(
      mutuelleCareMatchDate({ date: '2026-03-20' }),
      '2026-03-20',
    );
  });

  it('rapproche la banque sur la date du virement', () => {
    assert.equal(
      mutuellePaymentMatchDate({
        date: '2026-03-20',
        paymentDate: '2026-03-28',
      }),
      '2026-03-28',
    );
  });

  it('réutilise la date unique d’un ancien fichier sans inventer la seconde', () => {
    const legacy = { date: '2026-03-20' };
    assert.equal(mutuelleCareMatchDate(legacy), '2026-03-20');
    assert.equal(mutuellePaymentMatchDate(legacy), '2026-03-20');
    assert.equal(
      Object.prototype.hasOwnProperty.call(legacy, 'paymentDate'),
      false,
    );
  });
});
