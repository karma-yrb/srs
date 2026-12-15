#!/usr/bin/env node
/**
 * Copie le worker PDF.js dans public/ pour un chargement same-origin
 * (Expo baseUrl `/srs/` + GitHub Pages).
 */
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs');
const destDir = join(root, 'public');
const dest = join(destDir, 'pdf.worker.min.mjs');

if (!existsSync(src)) {
  console.warn(
    '[copy-pdf-worker] pdfjs-dist absent — skip (npm install requis).',
  );
  process.exit(0);
}

mkdirSync(destDir, { recursive: true });
copyFileSync(src, dest);
console.log('[copy-pdf-worker] → public/pdf.worker.min.mjs');
