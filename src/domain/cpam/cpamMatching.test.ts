import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  fuzzyAmountBand,
  groupComparableAmountCents,
  groupLinesByReference,
  matchingKeyFromReference,
  normalizeCpamReference,
  scoreCareAgainstCpamRefGroup,
} from '@/domain/cpam/cpamMatching';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense } from '@/types/remboursement';

function line(
  partial: Partial<ExtractedLine> & Pick<ExtractedLine, 'id'>,
): ExtractedLine {
  return {
    batchId: 'batch-1',
    proofType: 'releve_cpam',
    confidence: 0.9,
    validationStatus: 'a_classer',
    ocrSource: 'excel',
    ...partial,
  };
}

function care(
  partial: Partial<CareExpense> & Pick<CareExpense, 'id'>,
): CareExpense {
  return {
    beneficiaryId: 'ben-1',
    label: 'Pharmacie',
    careDate: '2026-04-27',
    amountPaidCents: 2500,
    status: 'paye',
    ...partial,
  };
}

describe('normalizeCpamReference', () => {
  it('normalise espaces, tirets et préfixe réf', () => {
    assert.equal(normalizeCpamReference('0010 2536410005252'), '0010-2536410005252');
    assert.equal(normalizeCpamReference('réf 0010 2536410005252'), '0010-2536410005252');
    assert.equal(normalizeCpamReference('0010-2536410005252'), '0010-2536410005252');
    assert.equal(normalizeCpamReference('  '), undefined);
    assert.equal(normalizeCpamReference(null), undefined);
  });

  it('expose la même clé via matchingKeyFromReference', () => {
    assert.equal(
      matchingKeyFromReference('0010 2536410005252'),
      '0010-2536410005252',
    );
  });
});

describe('groupLinesByReference / groupComparableAmountCents', () => {
  it('regroupe les sœurs et somme PH/HD hors FRT', () => {
    const lines = [
      line({
        id: '1',
        reference: '0010-2536410005252',
        natureCode: 'PH7',
        amountCents: 1800,
        date: '2026-04-27',
        label: 'Paracétamol',
      }),
      line({
        id: '2',
        reference: '0010 2536410005252',
        natureCode: 'HD7',
        amountCents: 100,
        date: '2026-04-27',
      }),
      line({
        id: '3',
        reference: '0010-2536410005252',
        natureCode: 'FRT',
        amountCents: -50,
        date: '2026-04-27',
      }),
    ];
    const groups = groupLinesByReference(lines);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].matchingKey, '0010-2536410005252');
    assert.equal(groups[0].kind, 'pharmacie');
    assert.equal(groups[0].lines.length, 3);
    assert.equal(groups[0].totalVersedCents, 1850);
    assert.equal(groupComparableAmountCents(groups[0]), 1900);
  });

  it('isole les retenues différées : la réf du bloc de prélèvement ne regroupe pas plusieurs dates d’actes', () => {
    const lines = [
      line({
        id: 'def-1',
        reference: '8954-2630810000001',
        natureCode: 'FRT',
        role: 'retenue_prelevee',
        label: 'franchise différée · PHARMACIE (FRT)',
        operationNumber: '2614464117',
        amountCents: -100,
        date: '2026-02-06',
      }),
      line({
        id: 'def-2',
        reference: '8954-2630810000001',
        natureCode: 'PFT',
        role: 'retenue_prelevee',
        label: 'participation forfaitaire différée · C GENERALISTE (PFT)',
        operationNumber: '2614464118',
        amountCents: -200,
        date: '2026-03-10',
      }),
    ];
    const groups = groupLinesByReference(lines);
    assert.equal(groups.length, 2);
    assert.equal(groups[0].lines.length, 1);
    assert.equal(groups[1].lines.length, 1);
  });
});

describe('fuzzyAmountBand / scoreCareAgainstCpamRefGroup', () => {
  it('score fort si date + montant ≈ et notes réf', () => {
    const group = groupLinesByReference([
      line({
        id: '1',
        reference: '0010-99',
        natureCode: 'PH7',
        amountCents: 2000,
        date: '2026-04-27',
      }),
      line({
        id: '2',
        reference: '0010-99',
        natureCode: 'HD7',
        amountCents: 500,
        date: '2026-04-27',
      }),
    ])[0];

    assert.equal(fuzzyAmountBand(2500, 2500), 'exact');
    assert.equal(fuzzyAmountBand(2400, 2500), 'tight');

    const detail = scoreCareAgainstCpamRefGroup(
      care({
        id: 'c1',
        amountPaidCents: 2500,
        careDate: '2026-04-27',
        notes: 'Réf 0010-99',
        label: 'Pharmacie du centre',
      }),
      group,
    );
    assert.ok(detail.score >= 8);
    assert.equal(detail.amountBand, 'exact');
    assert.ok(detail.reasons.some((r) => r.includes('notes')));
  });
});
