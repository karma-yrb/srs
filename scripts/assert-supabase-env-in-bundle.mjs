#!/usr/bin/env node
/**
 * Vérifie après `expo export` que l’URL Supabase est bien dans le bundle web.
 * Usage : node scripts/assert-supabase-env-in-bundle.mjs [distDir]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const distDir = process.argv[2] || 'dist';

function normalizeProjectUrl(raw) {
  if (!raw) return null;
  let url = String(raw).trim().replace(/\/+$/, '');
  url = url.replace(/\/rest\/v1$/i, '').replace(/\/auth\/v1$/i, '');
  return url || null;
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith('.js')) out.push(full);
  }
  return out;
}

const projectUrl = normalizeProjectUrl(process.env.EXPO_PUBLIC_SUPABASE_URL);
const anonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '').trim();

if (!projectUrl || !anonKey) {
  console.error(
    '[assert-supabase-env] EXPO_PUBLIC_SUPABASE_URL / ANON_KEY manquants dans l’environnement de build.',
  );
  process.exit(1);
}

let host;
try {
  host = new URL(projectUrl).host;
} catch {
  console.error('[assert-supabase-env] URL Supabase invalide.');
  process.exit(1);
}

const files = walk(distDir);
let urlHits = 0;
let keyHits = 0;
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  if (text.includes(host)) urlHits += 1;
  if (text.includes(anonKey)) keyHits += 1;
}

if (urlHits < 1) {
  console.error(
    `[assert-supabase-env] Hôte Supabase absent du bundle (${distDir}). ` +
      'Les EXPO_PUBLIC_* n’ont pas été inlinés par Metro.',
  );
  process.exit(1);
}

if (keyHits < 1) {
  console.error(
    `[assert-supabase-env] Clé anon absente du bundle (${distDir}).`,
  );
  process.exit(1);
}

console.log(
  `[assert-supabase-env] OK — hôte présent dans ${urlHits} fichier(s), clé dans ${keyHits}.`,
);
