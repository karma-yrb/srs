#!/usr/bin/env node
/**
 * Parse CHANGELOG.md → src/release-notes.json (tout l’historique).
 * Appelé par bump-version.mjs ; peut aussi tourner seul :
 *   node scripts/generate-release-notes.mjs
 *
 * La pagination (25 / page) est côté UI Notes — pas de coupe ici.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {string} markdown
 * @returns {Array<{
 *   version: string,
 *   date: string,
 *   summary: string,
 *   sections: Array<{ heading: string, items: string[] }>
 * }>}
 */
export function parseChangelog(markdown) {
  const notes = [];
  const blocks = markdown.split(/^## \[/m).slice(1);

  for (const block of blocks) {
    const headerMatch = block.match(
      /^(\d+\.\d+\.\d+)\]\s*—\s*(\d{4}-\d{2}-\d{2})\s*\n+([\s\S]*)$/,
    );
    if (!headerMatch) {
      continue;
    }
    const version = headerMatch[1];
    const date = headerMatch[2];
    const body = headerMatch[3].trim();
    const sectionParts = body.split(/^### /m);
    const summary = (sectionParts[0] ?? '').trim().replace(/\n+/g, ' ');
    const sections = [];
    for (const part of sectionParts.slice(1)) {
      const lines = part.split('\n');
      const heading = (lines[0] ?? '').trim();
      const items = lines
        .slice(1)
        .map((line) => line.replace(/^-\s+/, '').trim())
        .filter((line) => line.length > 0 && !line.startsWith('##'));
      if (heading && items.length > 0) {
        sections.push({ heading, items });
      }
    }
    notes.push({
      version,
      date,
      summary: summary || `Version ${version}`,
      sections:
        sections.length > 0
          ? sections
          : [{ heading: 'Changements', items: [summary || version] }],
    });
  }
  return notes;
}

export function writeReleaseNotesJson() {
  const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
  const notes = parseChangelog(changelog);
  const outPath = join(root, 'src/release-notes.json');
  writeFileSync(outPath, `${JSON.stringify(notes, null, 2)}\n`);
  return notes;
}

const isDirect =
  process.argv[1] &&
  fileURLToPath(import.meta.url) === process.argv[1];

if (isDirect) {
  const notes = writeReleaseNotesJson();
  console.log(`release-notes.json : ${notes.length} version(s) (historique complet)`);
}
