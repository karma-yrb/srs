import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  composeBatchNote,
  composeImportNotice,
  formatFileFailures,
  mixedNote,
  uniqueSourceKind,
} from './notices';

describe('notices d’import', () => {
  it('compose l’avis d’exclusion, banque ignorée et actes de référence', () => {
    const notice = composeImportNotice({
      excludedCount: 2,
      ignoredBankCount: 1,
      referenceActCount: 3,
    });
    assert.match(notice ?? '', /2 ligne/);
    assert.match(notice ?? '', /1 opération/);
    assert.match(notice ?? '', /3 acte/);
  });

  it('décrit un import mixte et les échecs partiels', () => {
    assert.equal(mixedNote(['excel']), undefined);
    assert.equal(mixedNote(['image', 'pdf']), 'Import mixte image + PDF');
    assert.equal(uniqueSourceKind(['pdf', 'pdf']), 'pdf');
    assert.equal(uniqueSourceKind(['image', 'excel']), undefined);
    assert.equal(
      formatFileFailures([{ fileName: 'a.pdf', reason: 'scan' }]),
      '• a.pdf — scan',
    );
    assert.match(
      composeBatchNote(['image', 'excel'], [
        { fileName: 'b.xlsx', reason: 'vide' },
      ]) ?? '',
      /Import mixte image \+ Excel/,
    );
  });
});
