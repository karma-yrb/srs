#!/usr/bin/env node
/**
 * Bump semver + aligne package.json, app.json, src/version.ts et CHANGELOG.md.
 *
 * Préférer en général : npm run release -- --push
 * (déduit patch/minor/major depuis les Conventional Commits).
 *
 * Usage manuel :
 *   npm run bump -- patch
 *   npm run bump -- minor
 *   npm run bump -- major
 *   npm run bump -- 0.2.0
 *   npm run bump -- patch --date 2026-12-20 --summary "Corrige X" --notes "Web: Y" "OCR: Z"
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function readJson(rel) {
  return JSON.parse(readFileSync(join(root, rel), 'utf8'));
}

function writeJson(rel, data) {
  writeFileSync(join(root, rel), `${JSON.stringify(data, null, 2)}\n`);
}

function parseSemver(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) {
    throw new Error(`Version invalide (attendu x.y.z) : ${version}`);
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

function bump(version, kind) {
  const parts = parseSemver(version);
  if (kind === 'major') {
    return `${parts.major + 1}.0.0`;
  }
  if (kind === 'minor') {
    return `${parts.major}.${parts.minor + 1}.0`;
  }
  if (kind === 'patch') {
    return `${parts.major}.${parts.minor}.${parts.patch + 1}`;
  }
  parseSemver(kind);
  return kind;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function parseArgs(argv) {
  const args = [...argv];
  const kind = args.shift();
  if (!kind) {
    throw new Error(
      'Usage: npm run bump -- <patch|minor|major|x.y.z> [--date YYYY-MM-DD] [--summary "..."] [--notes "Section: item" ...]',
    );
  }

  let date = todayIso();
  let summary = 'À documenter : décrire la livraison visible.';
  const notes = [];

  while (args.length > 0) {
    const flag = args.shift();
    if (flag === '--date') {
      date = args.shift() ?? date;
    } else if (flag === '--summary') {
      summary = args.shift() ?? summary;
    } else if (flag === '--notes') {
      while (args.length > 0 && !args[0].startsWith('--')) {
        notes.push(args.shift());
      }
    } else {
      throw new Error(`Argument inconnu : ${flag}`);
    }
  }

  return { kind, date, summary, notes };
}

function groupNotes(notes) {
  if (notes.length === 0) {
    return [{ heading: 'Changements', items: ['À compléter dans CHANGELOG.md et src/version.ts.'] }];
  }

  const sections = [];
  for (const note of notes) {
    const split = note.indexOf(':');
    if (split === -1) {
      const fallback = sections.find((s) => s.heading === 'Changements');
      if (fallback) {
        fallback.items.push(note);
      } else {
        sections.push({ heading: 'Changements', items: [note] });
      }
      continue;
    }
    const heading = note.slice(0, split).trim();
    const item = note.slice(split + 1).trim();
    const existing = sections.find((s) => s.heading === heading);
    if (existing) {
      existing.items.push(item);
    } else {
      sections.push({ heading, items: [item] });
    }
  }
  return sections;
}

function updateVersionTs(next, date, summary, sections) {
  const path = join(root, 'src/version.ts');
  let source = readFileSync(path, 'utf8');
  source = source.replace(
    /export const APP_VERSION = '[^']+';/,
    `export const APP_VERSION = '${next}';`,
  );

  const sectionBlocks = sections
    .map(
      (section) => `      {
        heading: ${JSON.stringify(section.heading)},
        items: [
${section.items.map((item) => `          ${JSON.stringify(item)},`).join('\n')}
        ],
      },`,
    )
    .join('\n');

  const entry = `  {
    version: '${next}',
    date: '${date}',
    summary:
      ${JSON.stringify(summary)},
    sections: [
${sectionBlocks}
    ],
  },`;

  source = source.replace(
    /export const RELEASE_NOTES: ReleaseNote\[\] = \[\n/,
    `export const RELEASE_NOTES: ReleaseNote[] = [\n${entry}\n`,
  );

  writeFileSync(path, source);
}

function updateChangelog(next, date, summary, sections) {
  const path = join(root, 'CHANGELOG.md');
  let source = readFileSync(path, 'utf8');

  const body = sections
    .map(
      (section) =>
        `### ${section.heading}\n\n${section.items.map((item) => `- ${item}`).join('\n')}\n`,
    )
    .join('\n');

  const block = `## [${next}] — ${date}\n\n${summary}\n\n${body}`;
  const marker = '## [';
  const idx = source.indexOf(marker);
  if (idx === -1) {
    source = `${source.trimEnd()}\n\n${block}\n`;
  } else {
    source = `${source.slice(0, idx)}${block}\n${source.slice(idx)}`;
  }

  const linkLine = `[${next}]: https://github.com/karma-yrb/srs/releases/tag/v${next}\n`;
  if (!source.includes(`[${next}]:`)) {
    source = `${source.trimEnd()}\n${linkLine}`;
  }

  writeFileSync(path, source);
}

const { kind, date, summary, notes } = parseArgs(process.argv.slice(2));
const pkg = readJson('package.json');
const prev = pkg.version;
const next = bump(prev, kind);
const sections = groupNotes(notes);

pkg.version = next;
writeJson('package.json', pkg);

const app = readJson('app.json');
app.expo.version = next;
writeJson('app.json', app);

updateVersionTs(next, date, summary, sections);
updateChangelog(next, date, summary, sections);

console.log(`Version ${prev} → ${next}`);
console.log('Fichiers mis à jour : package.json, app.json, src/version.ts, CHANGELOG.md');
console.log('Ensuite : relire les notes, commit détaillé, push main.');
