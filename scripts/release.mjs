#!/usr/bin/env node
/**
 * Release automatique : déduit patch / minor / major depuis les commits
 * depuis le dernier bump, met à jour les notes via bump-version.mjs, puis
 * optionnellement commit + push (déclenche GitHub Pages).
 *
 * Usage :
 *   npm run release -- --dry-run
 *   npm run release -- --check          # exit 1 s’il reste des commits à releaser
 *   npm run release -- --yes            # bump fichiers (sans commit)
 *   npm run release -- --push           # bump + commit + push main
 *
 * Décision (Conventional Commits) :
 *   major ← BREAKING CHANGE / type! / feat!
 *   minor ← feat
 *   patch ← fix | perf | refactor | style | revert
 *           + commits FR « visibles » sans préfixe (Corriger, Ajuster, Ajouter…)
 *   skip  ← chore | docs | ci | test | build | Bump …
 */

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const CONVENTIONAL =
  /^(?<type>feat|fix|perf|refactor|style|docs|test|chore|ci|build|revert)(?:\((?<scope>[^)]+)\))?(?<breaking>!)?:\s*(?<subject>.+)$/i;

const SECTION_BY_TYPE = {
  feat: 'Fonctionnalités',
  fix: 'Correctifs',
  perf: 'Performance',
  refactor: 'Refactoring',
  style: 'UI',
  docs: 'Documentation',
  revert: 'Correctifs',
  chore: 'Maintenance',
  ci: 'CI',
  build: 'Build',
  test: 'Tests',
};

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, {
    cwd: root,
    encoding: 'utf8',
    ...opts,
  });
  if (result.status !== 0 && !opts.allowFail) {
    const detail = (result.stderr || result.stdout || '').trim();
    throw new Error(
      `Commande échouée : ${cmd} ${args.join(' ')}${detail ? `\n${detail}` : ''}`,
    );
  }
  return result;
}

function readPkgVersion() {
  return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
}

function findLastBumpSha(version) {
  const exact = run('git', [
    'log',
    '-1',
    '--format=%H',
    `--grep=^Bump ${version}`,
  ]);
  if (exact.stdout.trim()) {
    return exact.stdout.trim();
  }
  const anyBump = run('git', ['log', '-1', '--format=%H', '--grep=^Bump ']);
  return anyBump.stdout.trim() || null;
}

function listCommitsSince(sha) {
  const range = sha ? `${sha}..HEAD` : 'HEAD';
  const result = run('git', [
    'log',
    range,
    '--no-merges',
    '--format=%H%x1f%s%x1f%b%x1e',
  ]);
  const raw = result.stdout.trim();
  if (!raw) {
    return [];
  }
  return raw
    .split('\x1e')
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const [hash, subject, body = ''] = chunk.split('\x1f');
      return { hash, subject: subject.trim(), body: body.trim() };
    })
    .filter((c) => c.subject && !/^Bump\s+\d+\.\d+\.\d+/i.test(c.subject));
}

function parseCommit(commit) {
  const conventional = CONVENTIONAL.exec(commit.subject);
  const bodyBreaking = /^BREAKING CHANGE:/m.test(commit.body);
  if (conventional?.groups) {
    const type = conventional.groups.type.toLowerCase();
    const scope = conventional.groups.scope?.toLowerCase() ?? null;
    const breaking = Boolean(conventional.groups.breaking) || bodyBreaking;
    return {
      ...commit,
      type,
      scope,
      subject: conventional.groups.subject.trim(),
      breaking,
      conventional: true,
    };
  }

  // Heuristiques FR pour l’historique existant (sans préfixe conventional).
  const subject = commit.subject;
  let type = 'chore';
  let breaking = bodyBreaking || /breaking|rupture/i.test(subject);
  if (/^(corriger|fix|ajust|polish|réparer|reparer|hotfix)/i.test(subject)) {
    type = 'fix';
  } else if (/^(ajout|implément|implement|introdui|configur)/i.test(subject)) {
    type = 'feat';
  } else if (/^(document|docs)/i.test(subject)) {
    type = 'docs';
  } else if (/^(relancer|chore|ci\b)/i.test(subject)) {
    type = 'chore';
  } else if (/ui|interface|écran|ecran|bouton|carte|liste/i.test(subject)) {
    type = 'fix';
    return {
      ...commit,
      type,
      scope: 'ui',
      subject,
      breaking,
      conventional: false,
    };
  } else {
    // Livraison visible par défaut → patch (préférence Project).
    type = 'fix';
  }

  return {
    ...commit,
    type,
    scope: null,
    subject,
    breaking,
    conventional: false,
  };
}

function decideBump(commits) {
  const parsed = commits.map(parseCommit);
  if (parsed.length === 0) {
    return { level: null, reason: 'Aucun commit depuis le dernier bump.', parsed };
  }

  if (parsed.some((c) => c.breaking)) {
    return {
      level: 'major',
      reason: 'Breaking change détecté (type! ou BREAKING CHANGE).',
      parsed,
    };
  }
  if (parsed.some((c) => c.type === 'feat')) {
    return {
      level: 'minor',
      reason: 'Au moins un commit feat (nouvelle fonctionnalité).',
      parsed,
    };
  }

  const patchTypes = new Set(['fix', 'perf', 'refactor', 'style', 'revert']);
  if (parsed.some((c) => patchTypes.has(c.type))) {
    return {
      level: 'patch',
      reason: 'Correctif / perf / refactor / style / revert (ou livraison visible).',
      parsed,
    };
  }

  return {
    level: null,
    reason:
      'Commits uniquement chore/docs/ci/test/build — pas de bump (pas de livraison visible).',
    parsed,
  };
}

function buildNotes(parsed) {
  const sections = new Map();
  for (const commit of parsed) {
    if (['chore', 'ci', 'build', 'test', 'docs'].includes(commit.type)) {
      continue;
    }
    let heading = SECTION_BY_TYPE[commit.type] ?? 'Changements';
    if (commit.scope === 'ui' || commit.type === 'style') {
      heading = 'UI';
    }
    if (commit.breaking) {
      heading = 'Breaking';
    }
    const item =
      commit.scope && commit.scope !== 'ui'
        ? `${commit.scope}: ${commit.subject}`
        : commit.subject;
    if (!sections.has(heading)) {
      sections.set(heading, []);
    }
    sections.get(heading).push(item);
  }

  if (sections.size === 0) {
    for (const commit of parsed) {
      const heading = 'Changements';
      if (!sections.has(heading)) {
        sections.set(heading, []);
      }
      sections.get(heading).push(commit.subject);
    }
  }

  const notes = [];
  for (const [heading, items] of sections) {
    for (const item of items) {
      notes.push(`${heading}: ${item}`);
    }
  }
  return notes;
}

function buildSummary(level, parsed) {
  const subjects = parsed.map((c) => c.subject);
  if (subjects.length === 1) {
    return subjects[0].replace(/\.$/, '') + '.';
  }
  const label =
    level === 'major' ? 'Breaking' : level === 'minor' ? 'Fonctionnalités' : 'Correctifs';
  return `${label} : ${subjects.slice(0, 3).join(' · ')}${subjects.length > 3 ? '…' : ''}.`;
}

function parseArgs(argv) {
  const flags = {
    dryRun: false,
    check: false,
    yes: false,
    push: false,
  };
  for (const arg of argv) {
    if (arg === '--dry-run') flags.dryRun = true;
    else if (arg === '--check') flags.check = true;
    else if (arg === '--yes') flags.yes = true;
    else if (arg === '--push') flags.push = true;
    else throw new Error(`Argument inconnu : ${arg}`);
  }
  if (!flags.dryRun && !flags.check && !flags.yes && !flags.push) {
    flags.dryRun = true;
  }
  return flags;
}

function nextVersion(current, level) {
  const [major, minor, patch] = current.split('.').map(Number);
  if (level === 'major') return `${major + 1}.0.0`;
  if (level === 'minor') return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

function main() {
  const flags = parseArgs(process.argv.slice(2));
  const current = readPkgVersion();
  const lastBumpSha = findLastBumpSha(current);
  const commits = listCommitsSince(lastBumpSha);
  const decision = decideBump(commits);

  console.log(`Version actuelle : ${current}`);
  console.log(
    `Depuis : ${lastBumpSha ? lastBumpSha.slice(0, 7) : 'début historique'}`,
  );
  console.log(`Commits analysés : ${decision.parsed.length}`);
  for (const c of decision.parsed) {
    const mark = c.breaking ? '!' : c.conventional ? '' : '~';
    console.log(
      `  - [${c.type}${c.scope ? `(${c.scope})` : ''}${mark}] ${c.subject}`,
    );
  }
  console.log(`Décision : ${decision.level ?? 'aucune'} — ${decision.reason}`);

  if (!decision.level) {
    if (flags.check) {
      console.log('OK : rien à releaser.');
      process.exit(0);
    }
    console.log('Rien à faire.');
    process.exit(0);
  }

  const next = nextVersion(current, decision.level);
  const summary = buildSummary(decision.level, decision.parsed);
  const notes = buildNotes(decision.parsed);

  console.log(`Prochaine version : ${next}`);
  console.log(`Résumé : ${summary}`);
  console.log('Notes :');
  for (const note of notes) {
    console.log(`  - ${note}`);
  }

  if (flags.dryRun) {
    console.log('\nDry-run : aucun fichier modifié. Relancer avec --yes ou --push.');
    process.exit(0);
  }

  if (flags.check) {
    console.error(
      `Des commits non releasés nécessitent un bump ${decision.level} → ${next}.`,
    );
    process.exit(1);
  }

  const bumpArgs = [
    join(root, 'scripts/bump-version.mjs'),
    decision.level,
    '--summary',
    summary,
    '--notes',
    ...notes,
  ];
  run(process.execPath, bumpArgs, { stdio: 'inherit' });

  // Aligner package-lock root version
  run(
    process.execPath,
    [
      '-e',
      `const fs=require('fs');const lock=JSON.parse(fs.readFileSync('package-lock.json','utf8'));lock.version='${next}';if(lock.packages&&lock.packages[''])lock.packages[''].version='${next}';fs.writeFileSync('package-lock.json',JSON.stringify(lock,null,2)+'\\n');`,
    ],
    { allowFail: true },
  );

  if (!flags.push) {
    console.log(
      `\nFichiers bumpés vers ${next}. Vérifier, puis :\n  git add -A && git commit -m "Bump ${next} : …" && git push origin main`,
    );
    process.exit(0);
  }

  run('git', [
    'add',
    'package.json',
    'package-lock.json',
    'app.json',
    'src/version.ts',
    'src/release-notes.json',
    'public/version.json',
    'CHANGELOG.md',
  ]);
  const status = run('git', ['status', '--porcelain']);
  if (!status.stdout.trim()) {
    console.log('Rien à committer (déjà à jour ?).');
    process.exit(0);
  }

  const commitMsg = `Bump ${next} : ${summary}`;
  run('git', ['commit', '-m', commitMsg], { stdio: 'inherit' });
  run('git', ['push', 'origin', 'HEAD:main'], { stdio: 'inherit' });
  console.log(`\nRelease ${next} poussée sur main (Pages se déclenche).`);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
