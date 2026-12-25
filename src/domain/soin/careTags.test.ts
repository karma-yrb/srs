import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  bumpTagUsage,
  careMatchesFilters,
  filterTagVocabulary,
  findOrCreateTag,
  formatTagLabel,
  suggestTagLabelsFromLine,
  tagKey,
} from '@/domain/soin/careTags';

describe('formatTagLabel / tagKey', () => {
  it('normalise affichage et clé', () => {
    assert.equal(formatTagLabel('  ophtalmo  '), 'Ophtalmo');
    assert.equal(formatTagLabel('ORL'), 'ORL');
    assert.equal(tagKey('Radiologie'), tagKey('radiologie'));
  });
});

describe('findOrCreateTag / bumpTagUsage', () => {
  it('crée une fois puis réutilise, et incrémente l’usage', () => {
    let id = 0;
    const createId = () => `tag-${++id}`;
    const first = findOrCreateTag([], 'ORL', createId, '2026-01-01T00:00:00.000Z');
    assert.equal(first.created, true);
    assert.equal(first.entry.label, 'ORL');

    const second = findOrCreateTag(
      first.vocabulary,
      'orl',
      createId,
      '2026-01-02T00:00:00.000Z',
    );
    assert.equal(second.created, false);
    assert.equal(second.entry.id, first.entry.id);

    const bumped = bumpTagUsage(second.vocabulary, [first.entry.id]);
    assert.equal(bumped[0].usageCount, 1);
  });
});

describe('suggestTagLabelsFromLine', () => {
  it('suggère Pharmacie pour PH7 sans imposer', () => {
    assert.deepEqual(suggestTagLabelsFromLine({ natureCode: 'PH7' }), [
      'Pharmacie',
    ]);
  });

  it('suggère depuis intitulé spécialité', () => {
    const labels = suggestTagLabelsFromLine({
      label: 'Consultation ophtalmologue',
    });
    assert.ok(labels.includes('Ophtalmo'));
  });
});

describe('filterTagVocabulary / careMatchesFilters', () => {
  const vocab = [
    {
      id: 't1',
      label: 'ORL',
      usageCount: 3,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 't2',
      label: 'Ophtalmo',
      usageCount: 1,
      createdAt: '2026-01-02T00:00:00.000Z',
    },
  ];

  it('filtre l’autocomplete', () => {
    assert.equal(filterTagVocabulary(vocab, 'oph')[0].id, 't2');
    assert.equal(filterTagVocabulary(vocab, '')[0].id, 't1');
  });

  it('filtre soins par catégorie et tags (OU sur tags)', () => {
    const care = { category: 'specialiste', tags: ['t1'] };
    assert.equal(
      careMatchesFilters(care, { categories: ['specialiste'] }),
      true,
    );
    // Libellé UI / accent ne doit pas faire échouer le filtre.
    assert.equal(
      careMatchesFilters(
        { category: 'Spécialiste', tags: ['t1'] },
        { categories: ['specialiste'], tagIds: ['t1'] },
      ),
      true,
    );
    assert.equal(careMatchesFilters(care, { categories: ['pharmacie'] }), false);
    assert.equal(careMatchesFilters(care, { tagIds: ['t1'] }), true);
    assert.equal(careMatchesFilters(care, { tagIds: ['t2'] }), false);
    assert.equal(
      careMatchesFilters(care, {
        categories: ['specialiste'],
        tagIds: ['t1'],
      }),
      true,
    );
  });
});
