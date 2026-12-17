import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildSnapshot,
  isAppSnapshot,
  type AppSnapshot,
} from '@/lib/snapshot';
import { APP_VERSION } from '@/version';

export { isRemoteNewerThanKnown } from '@/lib/snapshotConflict';

type SnapshotRow = {
  user_id: string;
  snapshot: unknown;
  app_version: string | null;
  updated_at: string;
};

/** Métadonnées remote sans payload (garde anti-écrasement). */
export async function loadRemoteSnapshotMeta(
  client: SupabaseClient,
  userId: string,
): Promise<{ updatedAt: string } | null> {
  const { data, error } = await client
    .from('app_snapshots')
    .select('updated_at')
    .eq('user_id', userId)
    .maybeSingle<Pick<SnapshotRow, 'updated_at'>>();

  if (error) {
    throw error;
  }
  if (!data?.updated_at) {
    return null;
  }
  return { updatedAt: data.updated_at };
}

export async function loadRemoteSnapshot(
  client: SupabaseClient,
  userId: string,
): Promise<AppSnapshot | null> {
  const { data, error } = await client
    .from('app_snapshots')
    .select('snapshot, updated_at')
    .eq('user_id', userId)
    .maybeSingle<Pick<SnapshotRow, 'snapshot' | 'updated_at'>>();

  if (error) {
    throw error;
  }
  if (!data?.snapshot || !isAppSnapshot(data.snapshot)) {
    return null;
  }
  return {
    ...data.snapshot,
    updatedAt: data.updated_at ?? data.snapshot.updatedAt,
  };
}

export async function saveRemoteSnapshot(
  client: SupabaseClient,
  userId: string,
  snapshot: AppSnapshot,
): Promise<{ updatedAt: string }> {
  const payload = {
    user_id: userId,
    snapshot,
    app_version: APP_VERSION,
  };

  const { data, error } = await client
    .from('app_snapshots')
    .upsert(payload, { onConflict: 'user_id' })
    .select('updated_at')
    .single<Pick<SnapshotRow, 'updated_at'>>();

  if (error) {
    throw error;
  }
  return {
    updatedAt: data?.updated_at ?? snapshot.updatedAt,
  };
}

/**
 * Au login : remote gagne si présent ; sinon upload du local ; sinon défaut.
 * Last-write-wins ensuite via upsert.
 */
export async function hydrateSnapshotOnLogin(params: {
  client: SupabaseClient;
  userId: string;
  local: AppSnapshot | null;
  createDefault: () => AppSnapshot;
}): Promise<{ snapshot: AppSnapshot; source: 'remote' | 'local' | 'default' }> {
  const remote = await loadRemoteSnapshot(params.client, params.userId);
  if (remote) {
    return { snapshot: remote, source: 'remote' };
  }

  if (params.local) {
    await saveRemoteSnapshot(params.client, params.userId, params.local);
    return { snapshot: params.local, source: 'local' };
  }

  const defaults = params.createDefault();
  await saveRemoteSnapshot(params.client, params.userId, defaults);
  return { snapshot: defaults, source: 'default' };
}

export function createDefaultSnapshotFromSamples(samples: {
  beneficiaries: AppSnapshot['beneficiaries'];
  activeBeneficiaryId: string;
  careExpenses: AppSnapshot['careExpenses'];
  cpamReimbursements: AppSnapshot['cpamReimbursements'];
  mutualReimbursements: AppSnapshot['mutualReimbursements'];
  bankTransfers: AppSnapshot['bankTransfers'];
  tagVocabulary?: AppSnapshot['tagVocabulary'];
}): AppSnapshot {
  return buildSnapshot({
    ...samples,
    batches: [],
    lines: [],
    tagVocabulary: samples.tagVocabulary ?? [],
  });
}
