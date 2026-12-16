/**
 * Garde last-write-wins : compare `updated_at` remote au dernier connu localement.
 */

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
