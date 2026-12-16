import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isRemoteNewerThanKnown } from './snapshotConflict';

describe('isRemoteNewerThanKnown', () => {
  it('retourne false sans timestamp local connu', () => {
    assert.equal(
      isRemoteNewerThanKnown('2024-06-01T12:00:00.000Z', null),
      false,
    );
  });

  it('détecte un remote plus récent', () => {
    assert.equal(
      isRemoteNewerThanKnown(
        '2024-06-02T12:00:00.000Z',
        '2024-06-01T12:00:00.000Z',
      ),
      true,
    );
  });

  it('ignore un remote égal ou plus ancien', () => {
    assert.equal(
      isRemoteNewerThanKnown(
        '2024-06-01T12:00:00.000Z',
        '2024-06-01T12:00:00.000Z',
      ),
      false,
    );
    assert.equal(
      isRemoteNewerThanKnown(
        '2024-05-01T12:00:00.000Z',
        '2024-06-01T12:00:00.000Z',
      ),
      false,
    );
  });
});
