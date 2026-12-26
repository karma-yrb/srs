import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildClassifyRows } from './buildClassifyRows';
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
    validationStatus: 'a_classer',
    ocrSource: 'pdf',
    ...partial,
  };
}

describe('buildClassifyRows · tri par priorité', () => {
  it('trie la file à classer (groupes + lignes seules) par priorité 1 → 4', () => {
    const cares: CareExpense[] = [
      {
        id: 'care-gen',
        beneficiaryId: 'ben-1',
        label: 'Consultation généraliste',
        careDate: '2026-04-12',
        amountPaidCents: 3000,
        status: 'paye',
        category: 'generaliste',
      },
      {
        id: 'care-ph-1',
        beneficiaryId: 'ben-1',
        label: 'Pharmacie Nord',
        careDate: '2026-05-10',
        amountPaidCents: 1200,
        status: 'paye',
        category: 'pharmacie',
      },
      {
        id: 'care-ph-2',
        beneficiaryId: 'ben-1',
        label: 'Pharmacie Sud',
        careDate: '2026-05-10',
        amountPaidCents: 2400,
        status: 'paye',
        category: 'pharmacie',
      },
    ];

    const missingDate = line({
      id: 'l-missing',
      date: undefined,
      amountCents: -200,
      label: 'participation forfaitaire différée (PFT)',
      natureCode: 'PFT',
      role: 'retenue_prelevee',
    });
    const unmatchedGroupA = line({
      id: 'g-none-1',
      date: '2026-01-05',
      amountCents: 1100,
      label: 'Pharmacie (PH7)',
      natureCode: 'PH7',
      reference: '0010-2600500000001',
    });
    const unmatchedGroupB = line({
      id: 'g-none-2',
      date: '2026-01-05',
      amountCents: 102,
      label: 'Honoraire dispensation (HD7)',
      natureCode: 'HD7',
      reference: '0010-2600500000001',
    });
    const ambiguous = line({
      id: 'l-ambiguous',
      date: '2026-05-10',
      amountCents: -100,
      label: 'franchise différée · PHARMACIE (FRT)',
      natureCode: 'FRT',
      role: 'retenue_prelevee',
      operationNumber: '2614464999',
    });
    const uniqueAct = line({
      id: 'g-uniq-1',
      date: '2026-04-12',
      amountCents: 2100,
      label: 'Consultation généraliste (G)',
      natureCode: 'G',
      reference: '0051-2610210000202',
    });
    const uniqueRetenue = line({
      id: 'g-uniq-2',
      date: undefined,
      amountCents: -200,
      label: 'Participation forfaitaire (PFH)',
      natureCode: 'PFH',
      reference: '0051-2610210000202',
      role: 'retenue_prelevee',
    });

    const lines = [
      missingDate,
      unmatchedGroupA,
      unmatchedGroupB,
      ambiguous,
      uniqueAct,
      uniqueRetenue,
    ];

    const rows = buildClassifyRows(lines, {
      cares,
      allLines: lines,
      beneficiaryId: 'ben-1',
    });

    assert.deepEqual(
      rows.map((row) =>
        row.kind === 'group' ? `group:${row.group.reference}` : `line:${row.line.id}`,
      ),
      [
        'group:0051-2610210000202', // Priorité 1 (acte + retenue immédiate sans date propre)
        'line:l-ambiguous', // Priorité 3 (2 pharmacies)
        'group:0010-2600500000001', // Priorité 4 (aucun soin trouvé)
        'line:l-missing', // Priorité 4 (date manquante, en dernier)
      ],
    );
    assert.equal(rows[0]?.priority?.tier, 1);
    assert.equal(rows[1]?.priority?.tier, 3);
    assert.equal(rows[2]?.priority?.tier, 4);
    assert.equal(rows[3]?.priority?.tier, 4);
  });
});
