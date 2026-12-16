import Constants from 'expo-constants';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Placeholders : remplacer par le projet réel (voir docs/supabase-setup.md).
 * Ne jamais committer de vraies clés — utiliser `.env.local` et secrets Actions.
 */
const PLACEHOLDER_ANON = 'YOUR_ANON_KEY';

let cachedClient: SupabaseClient | null = null;

type SupabaseExtra = {
  supabaseUrl?: unknown;
  supabaseAnonKey?: unknown;
};

function extraField(key: keyof SupabaseExtra): string | undefined {
  const extra = Constants.expoConfig?.extra as SupabaseExtra | undefined;
  const value = extra?.[key];
  return typeof value === 'string' ? value : undefined;
}

/**
 * Accepte l’URL projet (`https://xxx.supabase.co`) et tolère un secret
 * collé avec `/rest/v1` ou `/auth/v1` (erreur fréquente dans le dashboard).
 */
export function normalizeSupabaseProjectUrl(
  raw: string | undefined,
): string | undefined {
  if (!raw) {
    return undefined;
  }
  let url = raw.trim();
  if (!url) {
    return undefined;
  }
  url = url.replace(/\/+$/, '');
  url = url.replace(/\/rest\/v1$/i, '');
  url = url.replace(/\/auth\/v1$/i, '');
  return url;
}

function readUrl(): string | undefined {
  // Inline Metro : accès statique obligatoire (pas de process.env['…']).
  const fromEnv = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const fromExtra = extraField('supabaseUrl');
  return normalizeSupabaseProjectUrl(fromEnv || fromExtra || undefined);
}

function readAnonKey(): string | undefined {
  const fromEnv = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  const fromExtra = extraField('supabaseAnonKey');
  const raw = (fromEnv || fromExtra || '').trim();
  return raw || undefined;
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

  cachedClient = createClient(url, anonKey, {
    auth: {
      // Web / PWA : localStorage + hash/query session après magic link
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: typeof document !== 'undefined',
    },
  });

  return cachedClient;
}
