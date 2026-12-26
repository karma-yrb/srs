import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nextRouteAfterLink } from './linkBatchNavigation';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense } from '@/types/remboursement';

function line(
  partial: Partial<ExtractedLine> & Pick<ExtractedLine, 'id'>,
): ExtractedLine {
  return {
    batchId: 'b1',
    proofType: 'releve_cpam',
    beneficiaryId: 'ben-1',
    confidence: 0.9,
    validationStatus: 'a_valider',
    ocrSource: 'pdf',
    ...partial,
  };
}

describe('nextRouteAfterLink · enchaînement prioritaire', () => {
  it('enchaîne sur la prochaine ligne prioritaire (jamais la ligne sans date avant un soin trouvé)', () => {
    const cares: CareExpense[] = [
      {
        id: 'care-1',
        beneficiaryId: 'ben-1',
        label: 'Pharmacie du Parc',
        careDate: '2026-02-06',
        amountPaidCents: 1850,
        status: 'paye',
        category: 'pharmacie',
      },
      {
        id: 'care-2',
        beneficiaryId: 'ben-1',
        label: 'Consultation généraliste',
        careDate: '2026-04-12',
        amountPaidCents: 3000,
        status: 'paye',
        category: 'generaliste',
      },
    ];

    const noDate = line({
      id: 'l-nodate',
      date: undefined,
      label: 'Ligne sans date',
      natureCode: 'CS',
    });
    const alreadyDone = line({
      id: 'l-done',
      date: '2026-02-06',
      amountCents: 1200,
      label: 'Pharmacie (PH7)',
      natureCode: 'PH7',
    });
    const nextUnique = line({
      id: 'l-next-unique',
      date: '2026-04-12',
      amountCents: 2100,
      label: 'Consultation généraliste (G)',
      natureCode: 'G',
    });

    const lines = [noDate, alreadyDone, nextUnique];
    const route = nextRouteAfterLink(lines, 'b1', ['l-done'], {
      cares,
      allLines: lines,
      beneficiaryId: 'ben-1',
    });

    assert.deepEqual(route, {
      pathname: '/preuves/valider',
      params: { lineId: 'l-next-unique' },
    });
  });
});
