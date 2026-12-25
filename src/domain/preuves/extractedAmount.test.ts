import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isMissingExtractedAmount } from '@/domain/preuves/extractedAmount';

describe('isMissingExtractedAmount', () => {
  it('signale un montant absent ou à zéro', () => {
    assert.equal(isMissingExtractedAmount(undefined), true);
    assert.equal(isMissingExtractedAmount(null), true);
    assert.equal(isMissingExtractedAmount(0), true);
  });

  it('accepte un versement positif et une retenue négative', () => {
    assert.equal(isMissingExtractedAmount(3000), false);
    assert.equal(isMissingExtractedAmount(-2100), false);
    assert.equal(isMissingExtractedAmount(-200), false);
  });
});
