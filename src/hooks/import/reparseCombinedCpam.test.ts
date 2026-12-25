import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { listDuplicateDrafts } from '@/domain/preuves/duplicateProof';
import { emptyImportAccumulator } from '@/hooks/import/types';
import type { ImportRunContext } from '@/hooks/import/types';
import { reparseCombinedCpamIfNeeded } from '@/hooks/import/reparseCombinedCpam';

const releveDeuxFranchises = `Voici le détail des versements vous concernant pour la période du 01/01/2026 au 31/01/2026 .
Nature des prestations montant payé base du rembours. taux montant versé
pour information
pour CAMILLE né(e) le 01/01/1990
maladie
réf 0010 2603360006750
30/01/2026 PHARMACIE (PH7) 4,53 4,53 65 % 2,94
Franchise a retenir (FRT) -1,00
30/01/2026 HONOR. DISPENS. (HD7) 1,02 1,02 65 % 0,66
30/01/2026 PHARMACIE (PH7) 1,11 1,11 65 % 0,72
Franchise a retenir (FRT) -1,00
30/01/2026 HONOR. DISPENS. (HD7) 1,02 1,02 65 % 0,66
`;

const ctx: ImportRunContext = {
  proofType: 'releve_cpam',
  isMutuelle: false,
  isVirement: false,
  isCpam: true,
  applyCareCategory: false,
  importCategory: undefined,
  careLabel: 'relevé CPAM',
  activeBeneficiary: {
    id: 'ben-1',
    firstName: 'Camille',
    lastName: 'Dupont',
  },
  activeBeneficiaryId: 'ben-1',
  beneficiaries: [
    { id: 'ben-1', firstName: 'Camille', lastName: 'Dupont' },
  ],
  activeName: 'Camille Dupont',
  cpamOptions: { activeFirstName: 'Camille' },
};

function franchiseDrafts(
  drafts: ReturnType<typeof emptyImportAccumulator>['drafts'],
) {
  return drafts.filter(
    (draft) =>
      draft.amountCents === -100 &&
      /franchise à retenir/i.test(draft.label ?? ''),
  );
}

describe('reparseCombinedCpamIfNeeded', () => {
  it('garde les deux franchises identiques d’un même PDF sans les traiter en doublon', () => {
    const acc = emptyImportAccumulator();
    acc.cpamSources.push({
      documentId: 'file-pdf-1',
      text: releveDeuxFranchises,
      kind: 'pdf',
    });
    reparseCombinedCpamIfNeeded(ctx, acc);
    const franchises = franchiseDrafts(acc.drafts);
    assert.equal(franchises.length, 2);
    assert.equal(franchises[0]?.sourceDocumentId, 'file-pdf-1');
    assert.equal(franchises[1]?.sourceDocumentId, 'file-pdf-1');
    assert.equal(
      listDuplicateDrafts(
        acc.drafts.map((draft) => ({
          ...draft,
          beneficiaryId: draft.beneficiaryId ?? 'ben-1',
        })),
        [],
        'ben-1',
      ).length,
      0,
    );
  });

  it('compare encore deux PDF identiques du même envoi', () => {
    const acc = emptyImportAccumulator();
    acc.cpamSources.push(
      {
        documentId: 'file-pdf-1',
        text: releveDeuxFranchises,
        kind: 'pdf',
      },
      {
        documentId: 'file-pdf-2',
        text: releveDeuxFranchises,
        kind: 'pdf',
      },
    );
    reparseCombinedCpamIfNeeded(ctx, acc);
    const franchises = franchiseDrafts(acc.drafts);
    assert.equal(franchises.length, 4);
    assert.deepEqual(
      [...new Set(franchises.map((draft) => draft.sourceDocumentId))].sort(),
      ['file-pdf-1', 'file-pdf-2'],
    );
    const hits = listDuplicateDrafts(
      acc.drafts.map((draft) => ({
        ...draft,
        beneficiaryId: draft.beneficiaryId ?? 'ben-1',
      })),
      [],
      'ben-1',
    );
    assert.ok(hits.length > 0);
    assert.ok(hits.every((hit) => hit.cause === 'batch'));
  });
});
