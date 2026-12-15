import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Placeholders : remplacer par le projet réel (voir docs/supabase-setup.md).
 * Ne jamais committer de vraies clés — utiliser `.env.local` et secrets Actions.
 */
const PLACEHOLDER_ANON = 'YOUR_ANON_KEY';

let cachedClient: SupabaseClient | null = null;

function readUrl(): string | undefined {
  return process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
}

function readAnonKey(): string | undefined {
  return process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
}

export function isSupabaseConfigured(): boolean {
  const url = readUrl();
  const key = readAnonKey();
  if (!url || !key) {
    return false;
  }
  if (
    url.includes('YOUR_PROJECT') ||
    key === PLACEHOLDER_ANON ||
    key.includes('YOUR_ANON')
  ) {
    return false;
  }
  if (!/^https:\/\//i.test(url)) {
    return false;
  }
  return key.length > 20;
}

export function getSupabaseConfigError(): string | null {
  if (isSupabaseConfigured()) {
    return null;
  }
  return (
    'Sync cloud non configurée. Définir EXPO_PUBLIC_SUPABASE_URL et ' +
    'EXPO_PUBLIC_SUPABASE_ANON_KEY (voir docs/supabase-setup.md).'
  );
}

export function getSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error(getSupabaseConfigError() ?? 'Supabase non configuré');
  }
  if (cachedClient) {
    return cachedClient;
  }

  const url = readUrl()!;
  const anonKey = readAnonKey()!;

  cachedClient = createClient(url.replace(/\/$/, ''), anonKey, {
    auth: {
      // Web / PWA : localStorage + hash/query session après magic link
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: typeof document !== 'undefined',
    },
  });

  return cachedClient;
}
