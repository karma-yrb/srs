import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyCpamLotPaymentDate,
  cpamLotSiblingLines,
  cpamPaymentDateInputValue,
  parseDateInput,
} from '@/domain/cpam/cpamPaymentDate';
import { datesForCpamReimbursement } from '@/display/cpamScreenDisplay';
import { applyProofSideEffects } from '@/domain/preuves/proofSideEffects';
import { suggestBankTransferMatches } from '@/domain/rapprochement/matchBankTransfer';
import { parseCpamReleve } from '@/ocr/parseCpamReleve';
import type { ExtractedLine, ProofBatch } from '@/types/preuve';
import type { CareExpense, CpamReimbursement } from '@/types/remboursement';

const PAGE_1 = `
Page 1/3
Relevé de prestations
Voici le détail des versements vous concernant pour la période du 01/03/2026 au 31/03/2026 .
Nature des prestations montant payé base du rembours. taux montant versé
vos remboursements de soins
pour CAMILLE né(e) le 01/01/1990
maladie
réf 0010 2603010000001
10/03/2026 GENERALISTE (G) 30,00 30,00 70 % 21,00
participation forfaitaire (PFH) -2,00
`.trim();

const PAGE_2 = `
Page 2/3
Voici le détail des versements vous concernant pour la période du 01/03/2026 au 31/03/2026 .
Nature des prestations montant payé base du rembours. taux montant versé
vos remboursements de soins
maladie
réf 0010 2603010000002
11/03/2026 SPECIALISTE (CS) 50,00 30,00 70 % 19,00
16/02/2026 PHARMACIE pour CAMILLE né(e) le (2610000001) -1,00
18/02/2026 G pour CAMILLE né(e) le (2610000002) -2,00
`.trim();

const PAGE_3 = `
Page 3/3
Voici le détail des versements vous concernant pour la période du 01/03/2026 au 31/03/2026 .
Nature des prestations montant payé base du rembours. taux montant versé
vos remboursements de soins
20/02/2026 PHARMACIE pour CAMILLE né(e) le (2610000003) -4,00
le 12/03/2026 : 31,00 euro(s)
pour information
réf 0010 2603010000004
08/03/2026 PHARMACIE (PH7) 4,53 4,53 65 % 2,94
réglé le 13/03/2026 au destinataire PHARMACIE EXEMPLE : 2,94 euro(s)
`.trim();

const COMPLETE = [PAGE_1, PAGE_2, PAGE_3].join('\f');

function line(
  partial: Partial<ExtractedLine> & { id: string },
): ExtractedLine {
  return {
    batchId: 'batch-fictif',
    proofType: 'releve_cpam',
    confidence: 0.9,
    ocrSource: 'pdf',
    validationStatus: 'a_valider',
    beneficiaryId: 'ben-camille',
    section: 'remboursements',
    role: 'versement_assure',
    ...partial,
  };
}

describe('cpamPaymentDateInputValue', () => {
  it('préremplit la date de versement, jamais la date d’acte', () => {
    const releve = parseCpamReleve(COMPLETE, { activeFirstName: 'Camille' });
    const acte = releve.rows.find((row) => row.natureCode === 'G');
    assert.equal(acte?.date, '2026-03-10');
    assert.equal(acte?.paymentDate, '2026-03-12');
    assert.equal(cpamPaymentDateInputValue(acte?.paymentDate), '12/03/2026');
    assert.notEqual(
      cpamPaymentDateInputValue(acte?.paymentDate),
      cpamPaymentDateInputValue(acte?.date),
    );
  });

  it('laisse le champ vide si le relevé incomplet n’a pas de date de versement', () => {
    const releve = parseCpamReleve(PAGE_2, { activeFirstName: 'Camille' });
    const acte = releve.rows.find((row) => row.natureCode === 'CS');
    assert.equal(acte?.date, '2026-03-11');
    assert.equal(acte?.paymentDate, undefined);
    assert.equal(cpamPaymentDateInputValue(acte?.paymentDate), '');
    assert.notEqual(cpamPaymentDateInputValue(acte?.paymentDate), '11/03/2026');
  });
});

describe('parseDateInput', () => {
  it('accepte JJ/MM/AAAA et refuse un format ou un jour irréel', () => {
    assert.deepEqual(parseDateInput(''), { status: 'empty' });
    assert.deepEqual(parseDateInput('12/03/2026'), {
      status: 'ok',
      iso: '2026-03-12',
    });
    assert.deepEqual(parseDateInput('2026-03-12'), {
      status: 'ok',
      iso: '2026-03-12',
    });
    assert.deepEqual(parseDateInput('12-03-26'), { status: 'invalid' });
    assert.deepEqual(parseDateInput('32/03/2026'), { status: 'invalid' });
    assert.deepEqual(parseDateInput('12/13/2026'), { status: 'invalid' });
  });
});

describe('cpamLotSiblingLines', () => {
  const generaliste = line({
    id: 'g',
    date: '2026-03-10',
    paymentDate: '2026-03-12',
    amountCents: 2100,
    label: 'GENERALISTE (G)',
  });
  const pfh = line({
    id: 'pfh',
    date: '2026-03-10',
    paymentDate: '2026-03-12',
    amountCents: -200,
    label: 'participation forfaitaire (PFH)',
    role: 'retenue_prelevee',
  });
  const autreLot = line({
    id: 'autre',
    date: '2026-03-11',
    paymentDate: '2026-03-18',
    amountCents: 1900,
    label: 'SPECIALISTE (CS)',
  });
  const info = line({
    id: 'info',
    date: '2026-03-08',
    amountCents: 294,
    label: 'PHARMACIE (PH7)',
    section: 'pour_information',
    role: 'acte_information',
  });

  it('regroupe les lignes du même lot, pas un autre versement', () => {
    const siblings = cpamLotSiblingLines(generaliste, [
      generaliste,
      pfh,
      autreLot,
      info,
    ]);
    assert.deepEqual(
      siblings.map((item) => item.id),
      ['pfh'],
    );
  });

  it('sans date de versement, propose les autres lignes encore vides du même import', () => {
    const a = line({
      id: 'a',
      date: '2026-03-11',
      paymentDate: undefined,
      amountCents: 1900,
    });
    const b = line({
      id: 'b',
      date: '2026-02-16',
      paymentDate: undefined,
      amountCents: -100,
      role: 'retenue_prelevee',
    });
    const siblings = cpamLotSiblingLines(a, [a, b, generaliste]);
    assert.deepEqual(
      siblings.map((item) => item.id),
      ['b'],
    );
  });
});

describe('applyCpamLotPaymentDate', () => {
  it('applique la date corrigée au lot, au total annoncé et au remboursement', () => {
    const generaliste = line({
      id: 'g',
      date: '2026-03-10',
      paymentDate: '2026-03-12',
      amountCents: 2100,
      careExpenseId: 'care-g',
      validationStatus: 'classee',
    });
    const pfh = line({
      id: 'pfh',
      date: '2026-03-10',
      paymentDate: '2026-03-12',
      amountCents: -200,
      role: 'retenue_prelevee',
    });
    const batch: ProofBatch = {
      id: 'batch-fictif',
      proofType: 'releve_cpam',
      createdAt: '2026-03-12T10:00:00.000Z',
      paymentTotals: [{ date: '2026-03-12', amountCents: 3100 }],
    };
    const remboursement: CpamReimbursement = {
      id: 'cpam-g',
      careExpenseId: 'care-g',
      amountCents: 2100,
      paymentDate: '2026-03-12',
      status: 'attendu',
    };

    const next = applyCpamLotPaymentDate({
      sourceLine: generaliste,
      nextPaymentDate: '2026-03-13',
      applyToLot: true,
      lines: [generaliste, pfh],
      batches: [batch],
      cpamReimbursements: [remboursement],
    });

    assert.equal(next.lines[0]?.paymentDate, '2026-03-13');
    assert.equal(next.lines[1]?.paymentDate, '2026-03-13');
    assert.equal(next.lines[0]?.date, '2026-03-10');
    assert.equal(next.batches[0]?.paymentTotals?.[0]?.date, '2026-03-13');
    assert.equal(next.cpamReimbursements[0]?.paymentDate, '2026-03-13');
  });

  it('sans application au lot, ne change que la ligne source', () => {
    const generaliste = line({
      id: 'g',
      date: '2026-03-10',
      paymentDate: '2026-03-12',
      amountCents: 2100,
    });
    const pfh = line({
      id: 'pfh',
      paymentDate: '2026-03-12',
      amountCents: -200,
      role: 'retenue_prelevee',
    });
    const next = applyCpamLotPaymentDate({
      sourceLine: generaliste,
      nextPaymentDate: '2026-03-13',
      applyToLot: false,
      lines: [generaliste, pfh],
      batches: [],
      cpamReimbursements: [],
    });
    assert.equal(next.lines[0]?.paymentDate, '2026-03-13');
    assert.equal(next.lines[1]?.paymentDate, '2026-03-12');
  });
});

describe('date de versement corrigée : rapprochement et détail', () => {
  it('crée le remboursement avec la date de versement corrigée, pas la date d’acte', () => {
    const next = applyProofSideEffects({
      line: line({
        id: 'g',
        date: '2026-03-10',
        paymentDate: '2026-03-13',
        amountCents: 2100,
        label: 'GENERALISTE (G)',
      }),
      careExpenseId: 'care-g',
      state: {
        careExpenses: [
          {
            id: 'care-g',
            beneficiaryId: 'ben-camille',
            label: 'GENERALISTE (G)',
            careDate: '2026-03-10',
            amountPaidCents: 3000,
            status: 'paye',
          },
        ],
        cpamReimbursements: [],
        mutualReimbursements: [],
        bankTransfers: [],
      },
      createId: (prefix) => `${prefix}-1`,
    });
    assert.equal(next.cpamReimbursements[0]?.paymentDate, '2026-03-13');
    assert.notEqual(next.cpamReimbursements[0]?.paymentDate, '2026-03-10');
  });

  it('le détail par acte affiche la date de versement corrigée', () => {
    const care: CareExpense = {
      id: 'care-g',
      beneficiaryId: 'ben-camille',
      label: 'GENERALISTE (G)',
      careDate: '2026-03-10',
      amountPaidCents: 3000,
      status: 'cpam_annonce',
    };
    const dates = datesForCpamReimbursement({
      reimbursement: {
        id: 'cpam-g',
        careExpenseId: 'care-g',
        amountCents: 2100,
        paymentDate: '2026-03-13',
        status: 'attendu',
      },
      care,
      lines: [
        line({
          id: 'g',
          date: '2026-03-10',
          paymentDate: '2026-03-13',
          amountCents: 2100,
          careExpenseId: 'care-g',
          validationStatus: 'classee',
        }),
      ],
      transfers: [],
    });
    assert.equal(dates.actDate, '2026-03-10');
    assert.equal(dates.ameliPaymentDate, '2026-03-13');
  });

  it('le rapprochement bancaire suit la date de versement corrigée', () => {
    const cares: CareExpense[] = [
      {
        id: 'care-g',
        beneficiaryId: 'ben-camille',
        label: 'GENERALISTE (G)',
        careDate: '2026-03-10',
        amountPaidCents: 3000,
        status: 'cpam_annonce',
      },
    ];
    const credit = {
      id: 'vir-1',
      batchId: 'bank',
      proofType: 'virement_banque' as const,
      date: '2026-03-20',
      amountCents: 2100,
      label: 'Virement CPAM fictif',
      confidence: 0.9,
      ocrSource: 'pdf' as const,
      validationStatus: 'a_valider' as const,
      beneficiaryId: 'ben-camille',
    };

    const matched = suggestBankTransferMatches({
      line: credit,
      cares,
      cpamReimbursements: [
        {
          id: 'cpam-g',
          careExpenseId: 'care-g',
          amountCents: 2100,
          paymentDate: '2026-03-13',
          status: 'attendu',
        },
      ],
      bankTransfers: [],
      allLines: [],
    });
    assert.equal(
      matched.some((item) => item.reimbursementIds.includes('cpam-g')),
      true,
    );

    const tooEarly = suggestBankTransferMatches({
      line: credit,
      cares,
      cpamReimbursements: [
        {
          id: 'cpam-g',
          careExpenseId: 'care-g',
          amountCents: 2100,
          paymentDate: '2026-03-05',
          status: 'attendu',
        },
      ],
      bankTransfers: [],
      allLines: [],
    });
    assert.equal(
      tooEarly.some((item) => item.reimbursementIds.includes('cpam-g')),
      false,
    );
  });
});
