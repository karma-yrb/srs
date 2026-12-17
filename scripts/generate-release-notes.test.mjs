import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseChangelog } from './generate-release-notes.mjs';

describe('parseChangelog', () => {
  it('n’inclut pas le footer de liens dans la dernière version', () => {
    const markdown = `# Changelog

## [0.2.0] — 2026-12-16

Petite livraison.

### Correctifs

- Fix visible

## [0.1.0] — 2026-12-15

Première version.

### Web / PWA

- App live

[0.1.0]: https://github.com/karma-yrb/srs/releases/tag/v0.1.0
[0.2.0]: https://github.com/karma-yrb/srs/releases/tag/v0.2.0
`;
    const notes = parseChangelog(markdown);
    assert.equal(notes.length, 2);
    assert.equal(notes[1].version, '0.1.0');
    const items = notes[1].sections.flatMap((section) => section.items);
    assert.deepEqual(items, ['App live']);
    assert.equal(
      items.some((item) => item.includes('github.com/karma-yrb/srs/releases')),
      false,
    );
  });
});
