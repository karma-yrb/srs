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
import { isRemoteNewerThanKnown } from '@/lib/snapshotConflict';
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
      setCloudSync('conflict');
      setSyncError(CONFLICT_MESSAGE);
      return true;
    },
    [applySnapshot],
  );

  const pushSnapshotNow = useCallback(async () => {
    if (!auth.configured || auth.status !== 'authenticated' || !auth.user) {
      return false;
    }
    try {
      setCloudSync('saving');
      setSyncError(null);
      const client = getSupabaseClient();
      const userId = auth.user.id;

      const meta = await loadRemoteSnapshotMeta(client, userId);
      if (
        meta &&
        isRemoteNewerThanKnown(meta.updatedAt, knownRemoteUpdatedAtRef.current)
      ) {
        await pullRemoteAndSignalConflict(client, userId);
        return false;
      }

      const saved = await saveRemoteSnapshot(
        client,
        userId,
        currentSnapshot(),
      );
      knownRemoteUpdatedAtRef.current = saved.updatedAt;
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
    currentSnapshot,
    pullRemoteAndSignalConflict,
  ]);

  // Hydratation cloud au login (remote prioritaire)
  useEffect(() => {
    if (!auth.configured || auth.status !== 'authenticated' || !auth.user) {
      hydratedUserRef.current = null;
      knownRemoteUpdatedAtRef.current = null;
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
        const local = loadLocalSnapshot() ?? currentSnapshot();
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
    // currentSnapshot volontairement omis : hydratation une fois par user
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  ]);

  return {
    syncStatus,
    syncError,
    pushSnapshotNow,
  };
}
