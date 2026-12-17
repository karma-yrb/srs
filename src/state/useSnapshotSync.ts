/**
 * Persistance locale debouncée + hydrate / push cloud (Supabase).
 * Extrait de ProofStore pour garder la façade React mince.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  loadLocalSnapshot,
  saveLocalSnapshot,
  type AppSnapshot,
} from '@/lib/snapshot';
import { decideSnapshotPush } from '@/lib/snapshotConflict';
import {
  hydrateSnapshotOnLogin,
  loadRemoteSnapshot,
  loadRemoteSnapshotMeta,
  saveRemoteSnapshot,
} from '@/lib/snapshotRemote';
import { getSupabaseClient } from '@/lib/supabase';
import type { useAuth } from '@/state/AuthStore';

export type SyncStatus =
  | 'local_only'
  | 'idle'
  | 'hydrating'
  | 'saving'
  | 'conflict'
  | 'error';

type AuthSlice = ReturnType<typeof useAuth>;

const CONFLICT_MESSAGE =
  'Conflit de sync : un autre appareil a une version plus récente. ' +
  'Le snapshot remote a été rechargé (last-write-wins).';

export function useSnapshotSync(params: {
  auth: AuthSlice;
  currentSnapshot: () => AppSnapshot;
  applySnapshot: (snapshot: AppSnapshot) => void;
  createDefaultSnapshot: () => AppSnapshot;
  /** Partagé avec ProofStore.applySnapshot pour éviter un push après hydrate. */
  skipRemotePushRef: React.MutableRefObject<boolean>;
  /** Slices mutables : tout changement déclenche le push remote debouncé. */
  mutationDeps: {
    beneficiaries: unknown;
    activeBeneficiaryId: unknown;
    careExpenses: unknown;
    cpamReimbursements: unknown;
    mutualReimbursements: unknown;
    bankTransfers: unknown;
    batches: unknown;
    lines: unknown;
    tagVocabulary: unknown;
  };
}): {
  syncStatus: SyncStatus;
  syncError: string | null;
  pushSnapshotNow: () => Promise<boolean>;
} {
  const {
    auth,
    currentSnapshot,
    applySnapshot,
    createDefaultSnapshot,
    skipRemotePushRef,
    mutationDeps,
  } = params;

  const [cloudSync, setCloudSync] = useState<
    Exclude<SyncStatus, 'local_only'>
  >('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const syncStatus: SyncStatus = auth.configured ? cloudSync : 'local_only';

  const hydratedUserRef = useRef<string | null>(null);
  const remoteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Dernier `updated_at` remote vu (hydrate / push OK). */
  const knownRemoteUpdatedAtRef = useRef<string | null>(null);
  /** Mutations locales pas encore confirmées par un push/pull réussi. */
  const localDirtyRef = useRef(false);
  /** Incrémenté à chaque mutation ; le push ne clear dirty que si inchangé. */
  const dirtyGenerationRef = useRef(0);
  /** Toujours lire le snapshot le plus récent au moment du save (anti stale closure). */
  const currentSnapshotRef = useRef(currentSnapshot);
  /** File d’attente : un seul push à la fois, rejoue s’il y a eu mutation pendant. */
  const pushInFlightRef = useRef(false);
  const pushQueuedRef = useRef(false);

  useEffect(() => {
    currentSnapshotRef.current = currentSnapshot;
  }, [currentSnapshot]);

  // Persistance locale complète (debounce léger)
  useEffect(() => {
    const snapshot = currentSnapshot();
    const timer = setTimeout(() => {
      saveLocalSnapshot(snapshot);
    }, 200);
    return () => clearTimeout(timer);
  }, [currentSnapshot]);

  const pullRemoteAndSignalConflict = useCallback(
    async (client: NonNullable<ReturnType<typeof getSupabaseClient>>, userId: string) => {
      const remote = await loadRemoteSnapshot(client, userId);
      if (!remote) {
        return false;
      }
      // applySnapshot gère skipRemotePushRef (évite un re-push immédiat).
      applySnapshot(remote);
      saveLocalSnapshot(remote);
      knownRemoteUpdatedAtRef.current = remote.updatedAt;
      localDirtyRef.current = false;
      setCloudSync('conflict');
      setSyncError(CONFLICT_MESSAGE);
      return true;
    },
    [applySnapshot],
  );

  const runPushOnce = useCallback(async (): Promise<boolean> => {
    if (!auth.configured || auth.status !== 'authenticated' || !auth.user) {
      return false;
    }
    const generationAtStart = dirtyGenerationRef.current;
    try {
      setCloudSync('saving');
      setSyncError(null);
      const client = getSupabaseClient();
      const userId = auth.user.id;

      const meta = await loadRemoteSnapshotMeta(client, userId);
      const decision = decideSnapshotPush({
        remoteUpdatedAt: meta?.updatedAt ?? null,
        knownRemoteUpdatedAt: knownRemoteUpdatedAtRef.current,
        localDirty: localDirtyRef.current,
      });

      if (decision === 'pull_conflict') {
        // Une mutation locale pendant le meta-check : ne pas écraser le delete.
        if (dirtyGenerationRef.current !== generationAtStart || localDirtyRef.current) {
          pushQueuedRef.current = true;
          setCloudSync('idle');
          return false;
        }
        await pullRemoteAndSignalConflict(client, userId);
        return false;
      }

      // Toujours le snapshot courant au moment du save (pas la closure du debounce).
      const snapshot = currentSnapshotRef.current();
      const saved = await saveRemoteSnapshot(client, userId, snapshot);
      knownRemoteUpdatedAtRef.current = saved.updatedAt;
      saveLocalSnapshot(snapshot);
      if (dirtyGenerationRef.current === generationAtStart) {
        localDirtyRef.current = false;
      } else {
        // Delete / edit pendant l’upsert → resync avec le snapshot frais.
        pushQueuedRef.current = true;
      }
      // force_push : LWW local-first silencieux (évite de réintroduire un delete).
      setCloudSync('idle');
      return true;
    } catch (err) {
      setCloudSync('error');
      setSyncError(
        err instanceof Error ? err.message : 'Échec de la sync cloud.',
      );
      return false;
    }
  }, [
    auth.configured,
    auth.status,
    auth.user,
    pullRemoteAndSignalConflict,
  ]);

  const pushSnapshotNow = useCallback(async () => {
    if (pushInFlightRef.current) {
      pushQueuedRef.current = true;
      return false;
    }
    pushInFlightRef.current = true;
    let ok = false;
    try {
      do {
        pushQueuedRef.current = false;
        ok = await runPushOnce();
        // Mutation pendant le push → rejouer avec le snapshot frais.
      } while (pushQueuedRef.current);
    } finally {
      pushInFlightRef.current = false;
    }
    return ok;
  }, [runPushOnce]);

  // Hydratation cloud au login (remote prioritaire)
  useEffect(() => {
    if (!auth.configured || auth.status !== 'authenticated' || !auth.user) {
      hydratedUserRef.current = null;
      knownRemoteUpdatedAtRef.current = null;
      localDirtyRef.current = false;
      return;
    }
    if (hydratedUserRef.current === auth.user.id) {
      return;
    }

    let cancelled = false;
    const userId = auth.user.id;

    void (async () => {
      setCloudSync('hydrating');
      setSyncError(null);
      try {
        const client = getSupabaseClient();
        const local = loadLocalSnapshot() ?? currentSnapshotRef.current();
        const result = await hydrateSnapshotOnLogin({
          client,
          userId,
          local,
          createDefault: createDefaultSnapshot,
        });
        if (cancelled) {
          return;
        }
        applySnapshot(result.snapshot);
        saveLocalSnapshot(result.snapshot);
        knownRemoteUpdatedAtRef.current = result.snapshot.updatedAt;
        localDirtyRef.current = false;
        hydratedUserRef.current = userId;
        setCloudSync('idle');
      } catch (err) {
        if (cancelled) {
          return;
        }
        setCloudSync('error');
        setSyncError(
          err instanceof Error ? err.message : 'Échec hydratation cloud.',
        );
      }
    })();

    return () => {
      cancelled = true;
    };
    // currentSnapshot via ref : hydratation une fois par user
  }, [auth.configured, auth.status, auth.user, applySnapshot, createDefaultSnapshot]);

  // Push cloud debouncé après mutations locales
  useEffect(() => {
    if (
      !auth.configured ||
      auth.status !== 'authenticated' ||
      !auth.user ||
      skipRemotePushRef.current ||
      hydratedUserRef.current !== auth.user.id
    ) {
      return;
    }

    localDirtyRef.current = true;
    dirtyGenerationRef.current += 1;

    if (remoteTimerRef.current) {
      clearTimeout(remoteTimerRef.current);
    }
    remoteTimerRef.current = setTimeout(() => {
      void pushSnapshotNow();
    }, 900);

    return () => {
      if (remoteTimerRef.current) {
        clearTimeout(remoteTimerRef.current);
      }
    };
  }, [
    auth.configured,
    auth.status,
    auth.user,
    pushSnapshotNow,
    skipRemotePushRef,
    mutationDeps.beneficiaries,
    mutationDeps.activeBeneficiaryId,
    mutationDeps.careExpenses,
    mutationDeps.cpamReimbursements,
    mutationDeps.mutualReimbursements,
    mutationDeps.bankTransfers,
    mutationDeps.batches,
    mutationDeps.lines,
    mutationDeps.tagVocabulary,
  ]);

  return {
    syncStatus,
    syncError,
    pushSnapshotNow,
  };
}
