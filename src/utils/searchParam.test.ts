import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { firstSearchParam } from './searchParam';

describe('firstSearchParam', () => {
  it('lit string, premier d’un tableau, ignore vide', () => {
    assert.equal(firstSearchParam('specialiste'), 'specialiste');
    assert.equal(firstSearchParam(['', 'analyse']), 'analyse');
    assert.equal(firstSearchParam(undefined), undefined);
    assert.equal(firstSearchParam([]), undefined);
  });
});
