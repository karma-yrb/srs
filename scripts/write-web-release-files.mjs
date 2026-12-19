#!/usr/bin/env node
/**
 * Après `expo export` : écrit dist/version.json et tamponne dist/sw.js
 * avec la version de package.json (bump automatisé, sans édition manuelle).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;

writeFileSync(
  join(dist, 'version.json'),
  `${JSON.stringify({ version }, null, 2)}\n`,
);

const swPath = join(dist, 'sw.js');
const swSource = readFileSync(swPath, 'utf8');
if (!swSource.includes('__SRS_CACHE_VERSION__')) {
  throw new Error('dist/sw.js : jeton __SRS_CACHE_VERSION__ absent.');
}
writeFileSync(swPath, swSource.replaceAll('__SRS_CACHE_VERSION__', version));

console.log(`[write-web-release-files] version ${version} → dist/version.json + dist/sw.js`);
