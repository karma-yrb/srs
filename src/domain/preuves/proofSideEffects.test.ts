import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyGroupedBankTransfer,
  applyProofSideEffects,
  applyProofSideEffectsForLines,
  type ProofSideEffectState,
} from '@/domain/preuves/proofSideEffects';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense } from '@/types/remboursement';

function care(partial: Partial<CareExpense> & { id: string }): CareExpense {
  return {
    label: 'Consultation',
    practitioner: 'Dr Test',
    careDate: '2024-01-10',
    amountPaidCents: 0,
    status: 'cpam_annonce',
    beneficiaryId: 'ben-1',
    ...partial,
  };
}

function line(
  partial: Partial<ExtractedLine> & {
    id: string;
    proofType: ExtractedLine['proofType'];
  },
): ExtractedLine {
  return {
    batchId: 'batch-1',
    confidence: 0.9,
    ocrSource: 'manual',
    validationStatus: 'classee',
    ...partial,
  };
}

function emptyState(cares: CareExpense[] = []): ProofSideEffectState {
  return {
    careExpenses: cares,
    cpamReimbursements: [],
    mutualReimbursements: [],
    bankTransfers: [],
  };
}

const createId = (prefix: string) => `${prefix}-fixed`;

describe('applyProofSideEffects', () => {
  it('propage montant + libellé depuis un paiement de soin (sans reculer le statut)', () => {
    const state = emptyState([
      care({ id: 'care-1', amountPaidCents: 0, status: 'cpam_annonce' }),
    ]);
    const next = applyProofSideEffects({
      line: line({
        id: 'l1',
        proofType: 'paiement_soin',
        amountCents: 2500,
        label: 'Médecin',
        reference: 'ABC',
      }),
      careExpenseId: 'care-1',
      state,
      createId,
    });
    assert.equal(next.careExpenses[0].amountPaidCents, 2500);
    // Timeline : paye < cpam_annonce — on ne recule pas.
    assert.equal(next.careExpenses[0].status, 'cpam_annonce');
    assert.equal(next.careExpenses[0].label, 'Médecin');
    assert.match(next.careExpenses[0].notes ?? '', /Réf ABC/);
  });

  it('ne marque pas Payé si paiement sans montant', () => {
    const state = emptyState([
      care({ id: 'care-1', amountPaidCents: 0, status: 'cpam_annonce' }),
    ]);
    const next = applyProofSideEffects({
      line: line({
        id: 'l1',
        proofType: 'paiement_soin',
        amountCents: 0,
      }),
      careExpenseId: 'care-1',
      state,
      createId,
    });
    assert.equal(next.careExpenses[0].status, 'cpam_annonce');
    assert.equal(next.careExpenses[0].amountPaidCents, 0);
  });

  it('stocke la date du virement mutuelle comme date de versement', () => {
    const state = emptyState([care({ id: 'care-1' })]);
    const next = applyProofSideEffects({
      line: line({
        id: 'l-mut',
        proofType: 'releve_mutuelle',
        amountCents: 1250,
        date: '2026-01-15',
        paymentDate: '2026-01-20',
        label: 'Consultation généraliste',
        reference: 'MUT-1',
      }),
      careExpenseId: 'care-1',
      state,
      createId,
    });
    assert.equal(next.mutualReimbursements.length, 1);
    assert.equal(next.mutualReimbursements[0]?.paymentDate, '2026-01-20');
    assert.equal(next.mutualReimbursements[0]?.amountCents, 1250);
  });

  it('réutilise la date unique d’un ancien relevé mutuelle comme date de versement', () => {
    const state = emptyState([care({ id: 'care-1' })]);
    const next = applyProofSideEffects({
      line: line({
        id: 'l-mut-old',
        proofType: 'releve_mutuelle',
        amountCents: 1250,
        date: '2026-01-15',
        label: 'Consultation généraliste',
      }),
      careExpenseId: 'care-1',
      state,
      createId,
    });
    assert.equal(next.mutualReimbursements[0]?.paymentDate, '2026-01-15');
  });

  it('crée un remboursement CPAM attendu', () => {
    const state = emptyState([care({ id: 'care-1' })]);
    const next = applyProofSideEffects({
      line: line({
        id: 'l1',
        proofType: 'releve_cpam',
        amountCents: 1200,
        date: '2024-02-01',
        reference: 'REF1',
      }),
      careExpenseId: 'care-1',
      state,
      createId,
    });
    assert.equal(next.cpamReimbursements.length, 1);
    assert.equal(next.cpamReimbursements[0].amountCents, 1200);
    assert.equal(next.cpamReimbursements[0].status, 'attendu');
    assert.equal(next.cpamReimbursements[0].reference, 'REF1');
    assert.equal(next.careExpenses[0].status, 'cpam_annonce');
    assert.equal(
      next.cpamReimbursements[0].paymentDate,
      undefined,
      'sans date de versement, ne pas reprendre la date d’acte',
    );
  });

  it('conserve la date de versement Ameli distincte de la date d’acte', () => {
    const state = emptyState([care({ id: 'care-1' })]);
    const next = applyProofSideEffects({
      line: line({
        id: 'l-cpam-dates',
        proofType: 'releve_cpam',
        amountCents: 2100,
        date: '2026-03-10',
        paymentDate: '2026-03-12',
        label: 'GENERALISTE (G)',
        reference: '0010-2603010000001',
      }),
      careExpenseId: 'care-1',
      state,
      createId,
    });
    assert.equal(next.cpamReimbursements[0]?.paymentDate, '2026-03-12');
  });

  it('crée un virement et marque CPAM reçu si libellé CPAM', () => {
    const state: ProofSideEffectState = {
      careExpenses: [care({ id: 'care-1', status: 'cpam_annonce' })],
      cpamReimbursements: [
        {
          id: 'cpam-1',
          careExpenseId: 'care-1',
          amountCents: 1000,
          status: 'attendu',
        },
      ],
      mutualReimbursements: [],
      bankTransfers: [],
    };
    const next = applyProofSideEffects({
      line: line({
        id: 'l1',
        proofType: 'virement_banque',
        amountCents: 1000,
        label: 'VIR CPAM',
        date: '2024-03-01',
      }),
      careExpenseId: 'care-1',
      state,
      createId,
    });
    assert.equal(next.bankTransfers.length, 1);
    assert.equal(next.bankTransfers[0].source, 'cpam');
    assert.deepEqual(next.bankTransfers[0].linkedReimbursementIds, ['cpam-1']);
    assert.equal(next.cpamReimbursements[0].status, 'recu');
    assert.equal(next.careExpenses[0].status, 'cpam_vire');
  });

  it('somme plusieurs lignes CPAM de la même réf au lieu d’écraser par la dernière', () => {
    const state = emptyState([care({ id: 'care-1', status: 'paye' })]);
    const amounts = [829, 729, -1100, 383, 66, -100, 390, 40, 232];
    const next = applyProofSideEffectsForLines({
      lines: amounts.map((amountCents, index) =>
        line({
          id: `ph-${index}`,
          proofType: 'releve_cpam',
          amountCents,
          reference: '0010-2630710000373',
          date: '2026-11-01',
        }),
      ),
      careExpenseId: 'care-1',
      state,
      createId,
    });
    assert.equal(next.cpamReimbursements.length, 1);
    assert.equal(next.cpamReimbursements[0].amountCents, 1469);
    assert.notEqual(next.cpamReimbursements[0].amountCents, 232);
  });

  it('ajoute une retenue négative au montant déjà rattaché, sans le remplacer', () => {
    const first = applyProofSideEffects({
      line: line({
        id: 'pss',
        proofType: 'releve_cpam',
        amountCents: 3000,
        role: 'versement_assure',
        section: 'remboursements',
        reference: '0034-2630355019902',
      }),
      careExpenseId: 'care-1',
      state: emptyState([care({ id: 'care-1' })]),
      createId,
    });
    assert.equal(first.cpamReimbursements[0].amountCents, 3000);
    const next = applyProofSideEffects({
      line: line({
        id: 'ret',
        proofType: 'releve_cpam',
        amountCents: -1200,
        role: 'retenue_prelevee',
        section: 'remboursements',
        reference: '8954-1',
      }),
      careExpenseId: 'care-1',
      state: first,
      createId,
      attachedLines: [
        line({
          id: 'pss',
          proofType: 'releve_cpam',
          amountCents: 3000,
          role: 'versement_assure',
          section: 'remboursements',
          careExpenseId: 'care-1',
        }),
      ],
    });
    assert.equal(next.cpamReimbursements[0].amountCents, 1800);
  });

  it('enchaîne plusieurs lignes sœurs sans écraser le montant', () => {
    const state = emptyState([
      care({ id: 'care-1', amountPaidCents: 0, status: 'cpam_annonce' }),
    ]);
    const next = applyProofSideEffectsForLines({
      lines: [
        line({
          id: 'l1',
          proofType: 'paiement_soin',
          amountCents: 3000,
          label: 'Pharmacie',
        }),
        line({
          id: 'l2',
          proofType: 'releve_cpam',
          amountCents: 1500,
          reference: 'R1',
        }),
      ],
      careExpenseId: 'care-1',
      state,
      createId,
    });
    assert.equal(next.careExpenses[0].amountPaidCents, 3000);
    assert.equal(next.careExpenses[0].status, 'cpam_annonce');
    assert.equal(next.cpamReimbursements.length, 1);
    assert.equal(next.cpamReimbursements[0].amountCents, 1500);
  });

  it('lie un virement groupé à plusieurs remboursements CPAM libres', () => {
    const state: ProofSideEffectState = {
      careExpenses: [
        care({ id: 'care-1', status: 'cpam_annonce' }),
        care({ id: 'care-2', status: 'cpam_annonce' }),
      ],
      cpamReimbursements: [
        {
          id: 'cpam-1',
          careExpenseId: 'care-1',
          amountCents: 2000,
          status: 'attendu',
        },
        {
          id: 'cpam-2',
          careExpenseId: 'care-2',
          amountCents: 4100,
          status: 'attendu',
        },
      ],
      mutualReimbursements: [],
      bankTransfers: [],
    };
    const next = applyGroupedBankTransfer({
      line: line({
        id: 'l1',
        proofType: 'virement_banque',
        amountCents: 6100,
        label: 'Virement instantané · Remboursements CPAM',
        date: '2026-11-18',
      }),
      reimbursementIds: ['cpam-1', 'cpam-2'],
      state,
      createId,
    });
    assert.equal(next.bankTransfers.length, 1);
    assert.deepEqual(next.bankTransfers[0].linkedReimbursementIds, [
      'cpam-1',
      'cpam-2',
    ]);
    assert.equal(next.cpamReimbursements[0].status, 'recu');
    assert.equal(next.careExpenses[1].status, 'cpam_vire');
  });

  it('confirme un virement groupé lié à plusieurs actes après suggestion', () => {
    const state: ProofSideEffectState = {
      careExpenses: [
        care({ id: 'care-1', status: 'cpam_annonce' }),
        care({ id: 'care-2', status: 'cpam_annonce' }),
      ],
      cpamReimbursements: [
        {
          id: 'cpam-1',
          careExpenseId: 'care-1',
          amountCents: 2000,
          status: 'attendu',
        },
        {
          id: 'cpam-2',
          careExpenseId: 'care-2',
          amountCents: 4100,
          status: 'attendu',
        },
      ],
      mutualReimbursements: [],
      bankTransfers: [],
    };
    const next = applyGroupedBankTransfer({
      line: line({
        id: 'l-groupe',
        proofType: 'virement_banque',
        amountCents: 6100,
        label: 'Virement instantané · Remboursements CPAM',
        date: '2026-11-18',
      }),
      reimbursementIds: ['cpam-1', 'cpam-2'],
      state,
      createId,
    });
    assert.equal(next.bankTransfers.length, 1);
    assert.equal(next.bankTransfers[0].linkedReimbursementIds.length, 2);
    assert.equal(next.cpamReimbursements.every((item) => item.status === 'recu'), true);
    assert.equal(next.careExpenses.every((item) => item.status === 'cpam_vire'), true);
  });

  it('ne crée pas de remboursement CPAM depuis une ligne pour information', () => {
    const state = emptyState([care({ id: 'care-1', status: 'paye' })]);
    const next = applyProofSideEffects({
      line: line({
        id: 'l-info',
        proofType: 'releve_cpam',
        amountCents: 829,
        date: '2026-11-01',
        section: 'pour_information',
        role: 'acte_information',
      }),
      careExpenseId: 'care-1',
      state,
      createId,
    });
    assert.equal(next.cpamReimbursements.length, 0);
    assert.equal(next.careExpenses[0].status, 'paye');
  });

  it('ne crée pas de virement depuis un réglé au destinataire', () => {
    const state = emptyState([care({ id: 'care-1' })]);
    const next = applyProofSideEffects({
      line: line({
        id: 'l-dest',
        proofType: 'virement_banque',
        amountCents: 2669,
        label: 'réglé le 04/11/2026 au destinataire PHARMACIE : 26,69 euro(s)',
        date: '2026-11-04',
      }),
      careExpenseId: 'care-1',
      state,
      createId,
    });
    assert.equal(next.bankTransfers.length, 0);
  });

  it('règle 4 · rattacher une retenue différée passe le montant CPAM au net et préserve la réf de l’acte d’origine', () => {
    const state: ProofSideEffectState = {
      careExpenses: [care({ id: 'care-1', status: 'cpam_vire' })],
      cpamReimbursements: [
        {
          id: 'cpam-1',
          careExpenseId: 'care-1',
          amountCents: 2100,
          reference: '0051-2601010000111',
          paymentDate: '2026-02-18',
          status: 'recu',
        },
      ],
      mutualReimbursements: [],
      bankTransfers: [],
    };
    const actLine = line({
      id: 'l-act',
      proofType: 'releve_cpam',
      careExpenseId: 'care-1',
      validationStatus: 'classee',
      date: '2026-02-14',
      paymentDate: '2026-02-18',
      amountCents: 2100,
      natureCode: 'G',
      role: 'versement_assure',
      reference: '0051-2601010000111',
    });
    const deferredLine = line({
      id: 'l-def',
      proofType: 'releve_cpam',
      date: '2026-02-14',
      paymentDate: '2026-11-04',
      amountCents: -200,
      natureCode: 'PFT',
      role: 'retenue_prelevee',
      label: 'participation forfaitaire différée · C GENERALISTE (PFT)',
      operationNumber: '2614464118',
      reference: '8954-2630810000001',
    });

    const next = applyProofSideEffects({
      line: deferredLine,
      careExpenseId: 'care-1',
      state,
      createId,
      attachedLines: [actLine],
    });
    assert.equal(next.cpamReimbursements.length, 1);
    assert.equal(next.cpamReimbursements[0].amountCents, 1900);
    assert.equal(next.cpamReimbursements[0].reference, '0051-2601010000111');
  });
});
