/**
 * Garde last-write-wins : compare `updated_at` remote au dernier connu localement,
 * et décide push vs pull sans écraser des mutations locales non syncées.
 */

export type SnapshotPushDecision = 'push' | 'force_push' | 'pull_conflict';

/**
 * True si le remote a été écrit après le `updated_at` localement connu
 * (dernier hydrate / push réussi).
 */
export function isRemoteNewerThanKnown(
  remoteUpdatedAt: string,
  knownRemoteUpdatedAt: string | null,
): boolean {
  if (!knownRemoteUpdatedAt) {
    return false;
  }
  const remoteMs = Date.parse(remoteUpdatedAt);
  const knownMs = Date.parse(knownRemoteUpdatedAt);
  if (Number.isNaN(remoteMs) || Number.isNaN(knownMs)) {
    return false;
  }
  return remoteMs > knownMs;
}

/**
 * Décide l’action avant upsert cloud.
 *
 * - `push` : remote pas plus récent → upsert normal
 * - `force_push` : remote plus récent MAIS mutations locales non syncées
 *   (ex. delete groupé) → garder le local, upsert quand même (LWW local-first)
 * - `pull_conflict` : remote plus récent et aucune mutation locale dirty
 *   → recharger le remote (évite d’écraser un autre appareil à l’aveugle)
 *
 * Sans `force_push`, un push concurrent obsolète qui met à jour le remote
 * déclenchait un pull et **réintroduisait** les lignes tout juste supprimées.
 */
export function decideSnapshotPush(params: {
  remoteUpdatedAt: string | null;
  knownRemoteUpdatedAt: string | null;
  localDirty: boolean;
}): SnapshotPushDecision {
  if (
    params.remoteUpdatedAt &&
    isRemoteNewerThanKnown(
      params.remoteUpdatedAt,
      params.knownRemoteUpdatedAt,
    )
  ) {
    return params.localDirty ? 'force_push' : 'pull_conflict';
  }
  return 'push';
}
