import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  careJourneyPresence,
  isComplementaryCareSuggestion,
  suggestCareMatchesDetailed,
} from '@/domain/rapprochement/matchCare';
import type { ExtractedLine } from '@/types/preuve';
import type {
  CareExpense,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';

function line(
  partial: Partial<ExtractedLine> & Pick<ExtractedLine, 'id'>,
): ExtractedLine {
  return {
    batchId: 'batch-1',
    proofType: 'paiement_soin',
    confidence: 0.9,
    validationStatus: 'a_classer',
    ocrSource: 'excel',
    beneficiaryId: 'ben-1',
    ...partial,
  };
}

function care(
  partial: Partial<CareExpense> & Pick<CareExpense, 'id'>,
): CareExpense {
  return {
    beneficiaryId: 'ben-1',
    label: 'Consultation généraliste',
    careDate: '2026-04-27',
    amountPaidCents: 0,
    status: 'cpam_annonce',
    ...partial,
  };
}

describe('suggestCareMatchesDetailed', () => {
  it('propose un soin même date + même spécialité pour un paiement', () => {
    const payment = line({
      id: 'p1',
      date: '2026-04-27',
      amountCents: 3000,
      label: 'Consultation généraliste',
    });
    const cares = [
      care({ id: 'c1', label: 'Consultation généraliste', amountPaidCents: 0 }),
      care({
        id: 'c2',
        label: 'Consultation ORL',
        careDate: '2026-03-01',
        amountPaidCents: 0,
      }),
    ];
    const suggestions = suggestCareMatchesDetailed(payment, cares);
    assert.ok(suggestions.length >= 1);
    assert.equal(suggestions[0].care.id, 'c1');
    assert.ok(suggestions[0].score >= 2);
  });

  it('exclut un conflit ORL ↔ généraliste à score faible', () => {
    const payment = line({
      id: 'p1',
      date: '2026-04-20',
      amountCents: undefined,
      label: 'Consultation ORL',
    });
    const cares = [
      care({
        id: 'c1',
        label: 'Consultation généraliste',
        careDate: '2026-03-01',
        amountPaidCents: 0,
      }),
    ];
    const suggestions = suggestCareMatchesDetailed(payment, cares);
    assert.equal(suggestions.length, 0);
  });

  it('priorise une réf CPAM déjà dans les notes (soin CPAM complémentaire)', () => {
    const payment = line({
      id: 'p1',
      date: '2026-04-27',
      amountCents: 1670,
      label: 'Ticket pharmacie',
      reference: '0010-2536410005252',
      proofType: 'paiement_soin',
    });
    const cares = [
      care({
        id: 'c1',
        label: 'Pharmacie',
        amountPaidCents: 0,
        status: 'cpam_annonce',
        notes: 'Réf 0010-2536410005252',
      }),
      care({
        id: 'c2',
        label: 'Pharmacie autre',
        careDate: '2026-04-27',
        amountPaidCents: 0,
        status: 'cpam_annonce',
      }),
      care({
        id: 'c3',
        label: 'Pharmacie payée',
        careDate: '2026-04-27',
        amountPaidCents: 1670,
        status: 'paye',
      }),
    ];
    const suggestions = suggestCareMatchesDetailed(payment, cares);
    assert.equal(suggestions[0]?.care.id, 'c1');
    assert.ok(!suggestions.some((item) => item.care.id === 'c3'));
  });

  it('depuis une dépense : propose CPAM / mutuelle, jamais d’autres dépenses', () => {
    const payment = line({
      id: 'p1',
      date: '2026-04-27',
      amountCents: 3000,
      label: 'Consultation généraliste',
    });
    const cares = [
      care({
        id: 'expense-twin',
        label: 'Consultation généraliste',
        amountPaidCents: 3000,
        status: 'paye',
      }),
      care({
        id: 'cpam-care',
        label: 'Consultation généraliste',
        amountPaidCents: 0,
        status: 'cpam_annonce',
      }),
      care({
        id: 'mutual-care',
        label: 'Consultation généraliste',
        amountPaidCents: 0,
        status: 'mutuelle_annonce',
      }),
    ];
    const cpam: CpamReimbursement[] = [
      {
        id: 'cpam-1',
        careExpenseId: 'cpam-care',
        amountCents: 1670,
        status: 'attendu',
      },
    ];
    const mutual: MutualReimbursement[] = [
      {
        id: 'mut-1',
        careExpenseId: 'mutual-care',
        insurerName: 'Mutuelle',
        amountCents: 800,
        status: 'attendu',
      },
    ];
    const suggestions = suggestCareMatchesDetailed(
      payment,
      cares,
      cpam,
      [],
      mutual,
    );
    const ids = suggestions.map((item) => item.care.id);
    assert.ok(ids.includes('cpam-care'));
    assert.ok(ids.includes('mutual-care'));
    assert.ok(!ids.includes('expense-twin'));
  });

  it('depuis CPAM : privilégie la dépense de référence', () => {
    const cpamLine = line({
      id: 'cpam-line',
      proofType: 'releve_cpam',
      date: '2026-04-27',
      amountCents: 1670,
      label: 'Consultation généraliste',
      reference: '0010-111',
    });
    const cares = [
      care({
        id: 'with-expense',
        label: 'Consultation généraliste',
        amountPaidCents: 3000,
        status: 'paye',
      }),
      care({
        id: 'cpam-only',
        label: 'Consultation généraliste',
        amountPaidCents: 0,
        status: 'cpam_annonce',
      }),
      care({
        id: 'other-expense',
        label: 'Consultation ORL',
        careDate: '2026-03-01',
        amountPaidCents: 4000,
        status: 'paye',
      }),
    ];
    const suggestions = suggestCareMatchesDetailed(cpamLine, cares);
    assert.ok(suggestions.length >= 1);
    assert.equal(suggestions[0].care.id, 'with-expense');
    assert.ok(
      suggestions[0].reasons.some((r) => r.includes('dépense de référence')),
    );
    assert.ok(!suggestions.some((item) => item.care.id === 'cpam-only'));
  });

  it('depuis mutuelle : exclut un soin qui a déjà la mutuelle', () => {
    const mutualLine = line({
      id: 'mut-line',
      proofType: 'releve_mutuelle',
      date: '2026-04-28',
      amountCents: 800,
      label: 'Consultation généraliste',
    });
    const cares = [
      care({
        id: 'already-mutual',
        label: 'Consultation généraliste',
        amountPaidCents: 3000,
        status: 'mutuelle_annonce',
      }),
      care({
        id: 'needs-mutual',
        label: 'Consultation généraliste',
        amountPaidCents: 3000,
        status: 'cpam_annonce',
      }),
    ];
    const mutual: MutualReimbursement[] = [
      {
        id: 'mut-1',
        careExpenseId: 'already-mutual',
        insurerName: 'Mutuelle',
        amountCents: 800,
        status: 'attendu',
      },
    ];
    const suggestions = suggestCareMatchesDetailed(
      mutualLine,
      cares,
      [],
      [],
      mutual,
    );
    assert.deepEqual(
      suggestions.map((item) => item.care.id),
      ['needs-mutual'],
    );
  });

  it('depuis mutuelle : rattache sur la date des soins, pas sur la date du virement', () => {
    const mutualLine = line({
      id: 'mut-dates',
      proofType: 'releve_mutuelle',
      date: '2026-04-27',
      paymentDate: '2026-05-12',
      amountCents: 800,
      label: 'Consultation généraliste',
    });
    const cares = [
      care({
        id: 'care-soin',
        label: 'Consultation généraliste',
        careDate: '2026-04-27',
        amountPaidCents: 3000,
        status: 'cpam_annonce',
      }),
      care({
        id: 'care-virement',
        label: 'Consultation généraliste',
        careDate: '2026-05-12',
        amountPaidCents: 3000,
        status: 'cpam_annonce',
      }),
    ];
    const suggestions = suggestCareMatchesDetailed(mutualLine, cares);
    assert.equal(suggestions[0]?.care.id, 'care-soin');
    assert.ok(suggestions[0]?.reasons.some((reason) => reason === 'même date'));
    const virementCare = suggestions.find(
      (item) => item.care.id === 'care-virement',
    );
    assert.equal(
      virementCare?.reasons.some((reason) => reason === 'même date') ?? false,
      false,
    );
  });

  it('depuis un ancien fichier mutuelle : la date unique reste utilisable pour le soin', () => {
    const mutualLine = line({
      id: 'mut-legacy',
      proofType: 'releve_mutuelle',
      date: '2026-04-27',
      amountCents: 800,
      label: 'Consultation généraliste',
    });
    const cares = [
      care({
        id: 'care-legacy',
        label: 'Consultation généraliste',
        careDate: '2026-04-27',
        amountPaidCents: 3000,
        status: 'cpam_annonce',
      }),
    ];
    const suggestions = suggestCareMatchesDetailed(mutualLine, cares);
    assert.equal(suggestions[0]?.care.id, 'care-legacy');
    assert.ok(suggestions[0]?.reasons.some((reason) => reason === 'même date'));
  });
});

describe('careJourneyPresence / isComplementaryCareSuggestion', () => {
  it('détecte dépense vs CPAM', () => {
    const expense = care({
      id: 'e1',
      amountPaidCents: 3000,
      status: 'paye',
    });
    const cpamCare = care({
      id: 'c1',
      amountPaidCents: 0,
      status: 'cpam_annonce',
    });
    assert.equal(careJourneyPresence(expense).depense, true);
    assert.equal(careJourneyPresence(cpamCare).cpam, true);
    assert.equal(
      isComplementaryCareSuggestion(
        line({ id: 'p', proofType: 'paiement_soin' }),
        expense,
      ),
      false,
    );
    assert.equal(
      isComplementaryCareSuggestion(
        line({ id: 'p', proofType: 'paiement_soin' }),
        cpamCare,
      ),
      true,
    );
  });
});

describe('anti multi-paiements / multi-virements', () => {
  it('ne propose plus un soin déjà lié acte ↔ CPAM pour un autre paiement', () => {
    const payment = line({
      id: 'p-new',
      date: '2026-04-27',
      amountCents: 3000,
      label: 'Consultation généraliste',
    });
    const cares = [
      care({
        id: 'paired',
        label: 'Consultation généraliste',
        amountPaidCents: 3000,
        status: 'cpam_annonce',
        category: 'generaliste',
      }),
    ];
    const linkedLines = [
      line({
        id: 'p-old',
        careExpenseId: 'paired',
        date: '2026-04-27',
        amountCents: 3000,
        label: 'Consultation généraliste',
        validationStatus: 'classee',
      }),
      line({
        id: 'cpam-old',
        proofType: 'releve_cpam',
        careExpenseId: 'paired',
        date: '2026-04-28',
        amountCents: 1670,
        label: 'Consultation généraliste',
        natureCode: 'G',
        validationStatus: 'classee',
      }),
    ];
    const cpam = [
      {
        id: 'cpam-1',
        careExpenseId: 'paired',
        amountCents: 1670,
        status: 'attendu' as const,
      },
    ];
    const suggestions = suggestCareMatchesDetailed(
      payment,
      cares,
      cpam,
      linkedLines,
    );
    assert.equal(suggestions.length, 0);
  });

  it('ne propose plus un soin qui a déjà un virement', () => {
    const transfer = line({
      id: 'vir-new',
      proofType: 'virement_banque',
      date: '2026-05-01',
      amountCents: 1670,
      label: 'Virement CPAM',
    });
    const cares = [
      care({
        id: 'with-transfer',
        label: 'Consultation généraliste',
        amountPaidCents: 3000,
        status: 'cpam_vire',
        category: 'generaliste',
      }),
    ];
    const linkedLines = [
      line({
        id: 'vir-old',
        proofType: 'virement_banque',
        careExpenseId: 'with-transfer',
        date: '2026-04-30',
        amountCents: 1670,
        label: 'Virement CPAM',
        validationStatus: 'classee',
      }),
    ];
    const suggestions = suggestCareMatchesDetailed(
      transfer,
      cares,
      [],
      linkedLines,
    );
    assert.equal(suggestions.length, 0);
  });

  it('compte un paiement lié même sans montant (anti multi)', () => {
    const payment = line({
      id: 'p-new',
      date: '2026-04-27',
      amountCents: 3000,
      label: 'Consultation généraliste',
    });
    const cares = [
      care({
        id: 'has-linked-payment',
        label: 'Consultation généraliste',
        amountPaidCents: 0,
        status: 'cpam_annonce',
        category: 'generaliste',
      }),
    ];
    const linkedLines = [
      line({
        id: 'p-old',
        careExpenseId: 'has-linked-payment',
        date: '2026-04-27',
        amountCents: undefined,
        label: 'Consultation généraliste',
        validationStatus: 'classee',
      }),
    ];
    const cpam = [
      {
        id: 'cpam-1',
        careExpenseId: 'has-linked-payment',
        amountCents: 1670,
        status: 'attendu' as const,
      },
    ];
    assert.equal(
      careJourneyPresence(cares[0], { allLines: linkedLines, cpamReimbursements: cpam })
        .depense,
      true,
    );
    const suggestions = suggestCareMatchesDetailed(
      payment,
      cares,
      cpam,
      linkedLines,
    );
    assert.equal(suggestions.length, 0);
  });
});

describe('matching catégories / tags', () => {
  it('exclut généraliste/remplaçant pour un CPAM spécialiste + psy', () => {
    const cpamLine = line({
      id: 'cpam-psy',
      proofType: 'releve_cpam',
      date: '2026-04-27',
      amountCents: 1670,
      label: 'Consultation psychologue',
      natureCode: 'CS',
    });
    const cares = [
      care({
        id: 'generaliste',
        label: 'Consultation généraliste',
        amountPaidCents: 3000,
        status: 'paye',
        category: 'generaliste',
      }),
      care({
        id: 'remplacant',
        label: 'Médecin remplaçant',
        amountPaidCents: 3000,
        status: 'paye',
        category: 'generaliste',
      }),
      care({
        id: 'psy',
        label: 'Consultation psychologue',
        amountPaidCents: 4500,
        status: 'paye',
        category: 'specialiste',
        tags: ['tag-psy'],
      }),
    ];
    const suggestions = suggestCareMatchesDetailed(
      cpamLine,
      cares,
      [],
      [],
      [],
      [],
      {
        lineCategory: 'specialiste',
        lineTagLabels: ['Spécialiste', 'Psy'],
        careTagLabelsById: {
          psy: ['Psy'],
          generaliste: ['Généraliste'],
          remplacant: ['Remplaçant'],
        },
      },
    );
    const ids = suggestions.map((item) => item.care.id);
    assert.ok(ids.includes('psy'));
    assert.ok(!ids.includes('generaliste'));
    assert.ok(!ids.includes('remplacant'));
  });
});

describe('fenêtres de suggestion ligne → soin', () => {
  it('paiement du 10 janvier : soins du 5 au 10 janvier seulement', () => {
    const payment = line({
      id: 'p-jan',
      date: '2026-01-10',
      amountCents: 3000,
      label: 'Consultation généraliste',
    });
    const cares = [
      care({
        id: 'care-05',
        careDate: '2026-01-05',
        amountPaidCents: 0,
        status: 'cpam_annonce',
        category: 'generaliste',
      }),
      care({
        id: 'care-10',
        careDate: '2026-01-10',
        amountPaidCents: 0,
        status: 'cpam_annonce',
        category: 'generaliste',
      }),
      care({
        id: 'care-04',
        careDate: '2026-01-04',
        amountPaidCents: 0,
        status: 'cpam_annonce',
        category: 'generaliste',
      }),
      care({
        id: 'care-11',
        careDate: '2026-01-11',
        amountPaidCents: 0,
        status: 'cpam_annonce',
        category: 'generaliste',
      }),
    ];
    const ids = suggestCareMatchesDetailed(payment, cares).map(
      (item) => item.care.id,
    );
    assert.ok(ids.includes('care-05'));
    assert.ok(ids.includes('care-10'));
    assert.equal(ids.includes('care-04'), false);
    assert.equal(ids.includes('care-11'), false);
  });

  it('CPAM vers un soin : pas d’écart d’un mois', () => {
    const cpamLine = line({
      id: 'cpam-jan',
      proofType: 'releve_cpam',
      date: '2026-01-30',
      amountCents: 1670,
      label: 'Consultation généraliste',
    });
    const cares = [
      care({
        id: 'care-near',
        careDate: '2026-02-02',
        amountPaidCents: 3000,
        status: 'paye',
        category: 'generaliste',
      }),
      care({
        id: 'care-month',
        careDate: '2026-03-05',
        amountPaidCents: 3000,
        status: 'paye',
        category: 'generaliste',
      }),
    ];
    const ids = suggestCareMatchesDetailed(cpamLine, cares).map(
      (item) => item.care.id,
    );
    assert.deepEqual(ids, ['care-near']);
  });

  it('paiement vers un soin : pas d’écart d’un mois', () => {
    const payment = line({
      id: 'p-month',
      date: '2026-03-02',
      amountCents: 3000,
      label: 'Consultation généraliste',
    });
    const cares = [
      care({
        id: 'care-jan',
        careDate: '2026-01-30',
        amountPaidCents: 0,
        status: 'cpam_annonce',
        category: 'generaliste',
      }),
    ];
    assert.equal(suggestCareMatchesDetailed(payment, cares).length, 0);
  });
});
