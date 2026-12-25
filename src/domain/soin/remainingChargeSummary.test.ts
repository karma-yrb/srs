import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { remainingChargeSummary } from '@/domain/soin/remainingChargeSummary';

describe('remainingChargeSummary', () => {
  it('somme le reste à charge des soins dont le payé est connu', () => {
    const result = remainingChargeSummary([
      { careExpense: { amountPaidCents: 3000 }, remainingChargeCents: 200 },
      { careExpense: { amountPaidCents: 1840 }, remainingChargeCents: 860 },
      { careExpense: { amountPaidCents: 0 }, remainingChargeCents: 0 },
    ]);
    assert.equal(result.known, true);
    assert.equal(result.cents, 1060);
    assert.match(result.text, /10[,.]60/);
  });

  it('n’affiche pas 0,00 € si aucun montant payé n’est connu', () => {
    const result = remainingChargeSummary([
      { careExpense: { amountPaidCents: 0 }, remainingChargeCents: 0 },
    ]);
    assert.equal(result.known, false);
    assert.equal(result.cents, null);
    assert.equal(result.text, 'non renseigné');
    assert.doesNotMatch(result.text, /0[,.]00/);
  });

  it('affiche 0,00 € si le reste est réellement soldé', () => {
    const result = remainingChargeSummary([
      { careExpense: { amountPaidCents: 3000 }, remainingChargeCents: 0 },
    ]);
    assert.equal(result.known, true);
    assert.equal(result.cents, 0);
    assert.match(result.text, /0[,.]00/);
  });

  it('reste non renseigné sur une liste vide', () => {
    const result = remainingChargeSummary([]);
    assert.equal(result.known, false);
    assert.equal(result.text, 'non renseigné');
  });
});
