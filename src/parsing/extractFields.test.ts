import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  extractAmountCents,
  extractDate,
  extractNatureCode,
  extractReference,
} from './extractFields';
import { toIsoDate } from './toIsoDate';

describe('parsing extractors', () => {
  it('extrait date, montant, réf et code nature', () => {
    assert.equal(extractDate('Soin du 27/04/2026'), '2026-04-27');
    assert.equal(extractAmountCents('Payé 16,70 €'), 1670);
    assert.equal(extractReference('réf 0010 2536410005252'), '0010-2536410005252');
    assert.equal(extractNatureCode('PHARMACIE (PH7)'), 'PH7');
  });

  it('refuse une date hors plage', () => {
    assert.equal(toIsoDate('32', '01', '2026'), undefined);
    assert.equal(toIsoDate('01', '13', '2026'), undefined);
    assert.equal(toIsoDate('01', '01', '1999'), undefined);
  });
});
