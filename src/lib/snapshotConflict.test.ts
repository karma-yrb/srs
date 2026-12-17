import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  decideSnapshotPush,
  isRemoteNewerThanKnown,
} from './snapshotConflict';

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

describe('decideSnapshotPush', () => {
  const known = '2024-06-01T12:00:00.000Z';
  const newer = '2024-06-02T12:00:00.000Z';

  it('pousse quand le remote n’est pas plus récent', () => {
    assert.equal(
      decideSnapshotPush({
        remoteUpdatedAt: known,
        knownRemoteUpdatedAt: known,
        localDirty: false,
      }),
      'push',
    );
    assert.equal(
      decideSnapshotPush({
        remoteUpdatedAt: null,
        knownRemoteUpdatedAt: known,
        localDirty: true,
      }),
      'push',
    );
  });

  it('force le push local si dirty et remote plus récent (anti réapparition delete)', () => {
    assert.equal(
      decideSnapshotPush({
        remoteUpdatedAt: newer,
        knownRemoteUpdatedAt: known,
        localDirty: true,
      }),
      'force_push',
    );
  });

  it('tire le remote seulement si idle (pas dirty) et remote plus récent', () => {
    assert.equal(
      decideSnapshotPush({
        remoteUpdatedAt: newer,
        knownRemoteUpdatedAt: known,
        localDirty: false,
      }),
      'pull_conflict',
    );
  });

  it('scénario batch delete : push concurrent obsolète ne doit pas pull', () => {
    // 1) push A en vol écrit un snapshot encore plein → remote newer
    // 2) delete groupé local → dirty
    // 3) push B doit force_push, pas pull_conflict (sinon lignes réapparaissent)
    const decision = decideSnapshotPush({
      remoteUpdatedAt: newer,
      knownRemoteUpdatedAt: known,
      localDirty: true,
    });
    assert.equal(decision, 'force_push');
    assert.notEqual(decision, 'pull_conflict');
  });
});
