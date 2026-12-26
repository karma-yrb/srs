import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyCpamAmountRecalc,
  cpamAmountRecalcOffer,
  mergeAttachedCpamLines,
  previewCpamNetAmountCents,
  sumCpamAttachedAmountCents,
} from '@/domain/cpam/cpamAttachedAmount';
import type { ExtractedLine } from '@/types/preuve';
import type { CpamReimbursement } from '@/types/remboursement';

function line(
  partial: Partial<ExtractedLine> & { id: string },
): ExtractedLine {
  return {
    batchId: 'batch-1',
    proofType: 'releve_cpam',
    confidence: 0.9,
    ocrSource: 'pdf',
    validationStatus: 'classee',
    careExpenseId: 'care-1',
    ...partial,
  };
}

/** Cas mesuré : réf pharmacie du 1er novembre, 9 lignes, dernière = 2,32 €. */
function novemberPharmacyLegacyLines(): ExtractedLine[] {
  const amounts = [829, 729, -1100, 383, 66, -100, 390, 40, 232];
  const codes = ['PH7', 'HD7', 'FRT', 'PH7', 'HD7', 'FRT', 'UPH', 'HDR', 'HDE'];
  return amounts.map((amountCents, index) =>
    line({
      id: `ph-${index}`,
      amountCents,
      natureCode: codes[index],
      reference: '0010-2630710000373',
      date: '2026-11-01',
      label: codes[index],
    }),
  );
}

describe('cpamAttachedAmount', () => {
  it('somme les 9 lignes de la même réf, retenues comprises, au lieu de 2,32 €', () => {
    const lines = novemberPharmacyLegacyLines();
    assert.equal(sumCpamAttachedAmountCents('care-1', lines), 1469);
    assert.notEqual(lines[lines.length - 1]?.amountCents, 1469);
    assert.equal(lines[lines.length - 1]?.amountCents, 232);
  });

  it('fait entrer les retenues négatives prélevées dans la somme', () => {
    const lines = [
      line({
        id: 'pss',
        amountCents: 3000,
        role: 'versement_assure',
        section: 'remboursements',
        natureCode: 'PSS',
      }),
      line({
        id: 'frt',
        amountCents: -1200,
        role: 'retenue_prelevee',
        section: 'remboursements',
        natureCode: 'FRT',
        label: 'PHARMACIE',
      }),
    ];
    assert.equal(sumCpamAttachedAmountCents('care-1', lines), 1800);
  });

  it('n’inclut pas une retenue seulement constatée « à retenir »', () => {
    const lines = [
      line({
        id: 'ph7',
        amountCents: 780,
        role: 'versement_assure',
        section: 'remboursements',
        natureCode: 'PH7',
      }),
      line({
        id: 'hd7',
        amountCents: 66,
        role: 'versement_assure',
        section: 'remboursements',
        natureCode: 'HD7',
      }),
      line({
        id: 'frt',
        amountCents: -50,
        role: 'retenue_constatee',
        section: 'remboursements',
        natureCode: 'FRT',
        label: 'franchise à retenir (FRT)',
      }),
    ];
    assert.equal(sumCpamAttachedAmountCents('care-1', lines), 846);
  });

  it('ne propose pas de recalcul au chargement : le 2,32 € écrasé reste', () => {
    const reimbursement: CpamReimbursement = {
      id: 'cpam-1',
      careExpenseId: 'care-1',
      amountCents: 232,
      status: 'attendu',
      reference: '0010-2630710000373',
    };
    const offer = cpamAmountRecalcOffer({
      reimbursement,
      lines: novemberPharmacyLegacyLines(),
    });
    assert.ok(offer);
    assert.equal(offer?.storedAmountCents, 232);
    assert.equal(offer?.summedAmountCents, 1469);
    assert.equal(reimbursement.amountCents, 232);
  });

  it('recalcule seulement quand l’action est appliquée, si les sources existent', () => {
    const reimbursement: CpamReimbursement = {
      id: 'cpam-1',
      careExpenseId: 'care-1',
      amountCents: 232,
      status: 'attendu',
    };
    const next = applyCpamAmountRecalc({
      reimbursement,
      lines: novemberPharmacyLegacyLines(),
    });
    assert.equal(next.amountCents, 1469);
    const withoutSources = applyCpamAmountRecalc({
      reimbursement,
      lines: [],
    });
    assert.equal(withoutSources.amountCents, 232);
  });

  it('fusionne les lignes déjà rattachées avec celles du rattachement en cours', () => {
    const existing = [
      line({
        id: 'ph7',
        amountCents: 780,
        careExpenseId: 'care-1',
        role: 'versement_assure',
      }),
    ];
    const attaching = [
      line({
        id: 'hd7',
        amountCents: 66,
        careExpenseId: undefined,
        validationStatus: 'a_classer',
        role: 'versement_assure',
      }),
    ];
    const merged = mergeAttachedCpamLines({
      careExpenseId: 'care-1',
      existingLines: existing,
      attaching,
    });
    assert.equal(sumCpamAttachedAmountCents('care-1', merged), 846);
  });

  it('calcule le net CPAM (versements moins retenues) y compris quand le soin a un remboursement sans ligne d’acte source', () => {
    const manualCpam: CpamReimbursement = {
      id: 'cpam-man',
      careExpenseId: 'care-man',
      amountCents: 2100,
      status: 'recu',
    };
    const deferredRetenue = line({
      id: 'ret-1',
      amountCents: -200,
      role: 'retenue_prelevee',
      natureCode: 'PFT',
      operationNumber: '2614464118',
      careExpenseId: undefined,
      validationStatus: 'a_valider',
    });

    assert.equal(
      previewCpamNetAmountCents({
        careExpenseId: 'care-man',
        existingLines: [],
        attaching: [deferredRetenue],
        existingReimbursement: manualCpam,
      }),
      1900,
    );

    // Une fois la retenue rattachée seule sur ce remboursement manuel passé à 19,00 €,
    // cpamAmountRecalcOffer ne propose pas de remplacer 19,00 € par -2,00 €.
    assert.equal(
      cpamAmountRecalcOffer({
        reimbursement: { ...manualCpam, amountCents: 1900 },
        lines: [{ ...deferredRetenue, careExpenseId: 'care-man', validationStatus: 'classee' }],
      }),
      null,
    );
  });
});
