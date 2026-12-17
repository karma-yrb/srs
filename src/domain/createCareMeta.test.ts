import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CARE_EXPENSE_CATEGORY_OPTIONS,
  normalizeCareExpenseCategory,
} from './careExpenseCategory';
import {
  firstSearchParam,
  resolveCareCategoryAndTags,
} from './createCareMeta';

describe('resolveCareCategoryAndTags', () => {
  for (const option of CARE_EXPENSE_CATEGORY_OPTIONS) {
    it(`conserve la catégorie ${option.value} (${option.label})`, () => {
      const resolved = resolveCareCategoryAndTags({
        category: option.value,
        tagIds: ['tag-1'],
      });
      assert.equal(resolved.category, option.value);
      assert.deepEqual(resolved.tagIds, ['tag-1']);
    });
  }

  it('normalise le libellé UI « Spécialiste » vers specialiste', () => {
    assert.equal(normalizeCareExpenseCategory('Spécialiste'), 'specialiste');
    assert.equal(
      resolveCareCategoryAndTags({ category: 'Spécialiste' }).category,
      'specialiste',
    );
  });

  it('préfère tagIds et complète via tagLabels sans perdre les ids', () => {
    const resolved = resolveCareCategoryAndTags({
      category: 'analyse',
      tagIds: ['id-a'],
      tagLabels: ['ORL', 'Ophtalmo'],
      resolveLabelsToIds: (labels) =>
        labels.map((label) => `new-${label.toLowerCase()}`),
    });
    assert.equal(resolved.category, 'analyse');
    assert.deepEqual(resolved.tagIds, ['id-a', 'new-orl', 'new-ophtalmo']);
  });

  it('ne dépend pas des labels si seuls les ids sont fournis (anti stale vocab)', () => {
    const resolved = resolveCareCategoryAndTags({
      category: 'imagerie',
      tagIds: ['fresh-tag'],
      tagLabels: ['IgnoréSansResolver'],
    });
    assert.equal(resolved.category, 'imagerie');
    assert.deepEqual(resolved.tagIds, ['fresh-tag']);
  });
});

describe('firstSearchParam', () => {
  it('lit string, premier d’un tableau, ignore vide', () => {
    assert.equal(firstSearchParam('specialiste'), 'specialiste');
    assert.equal(firstSearchParam(['', 'analyse']), 'analyse');
    assert.equal(firstSearchParam(undefined), undefined);
    assert.equal(firstSearchParam([]), undefined);
  });
});
