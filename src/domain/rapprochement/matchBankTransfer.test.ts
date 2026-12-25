import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  matchAmeliLotsToBankCredits,
  plausibleCpamRefundCents,
  suggestBankTransferMatches,
} from '@/domain/rapprochement/matchBankTransfer';
import { parseCpamReleveForImport } from '@/ocr/parseCpamReleve';
import type { ExtractedLine, ProofBatch } from '@/types/preuve';
import type {
  BankTransfer,
  CareExpense,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';
import { centsToEuroLabel } from '@/utils/money';

const fixtureDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../ocr/__fixtures__',
);

function care(partial: Partial<CareExpense> & { id: string }): CareExpense {
  return {
    beneficiaryId: 'ben-1',
    label: 'Consultation',
    careDate: '2026-11-01',
    amountPaidCents: 2300,
    status: 'cpam_annonce',
    category: 'generaliste',
    ...partial,
  };
}

function line(
  partial: Partial<ExtractedLine> & { id: string },
): ExtractedLine {
  return {
    batchId: 'batch-1',
    proofType: 'virement_banque',
    confidence: 0.9,
    ocrSource: 'pdf',
    validationStatus: 'a_valider',
    beneficiaryId: 'ben-1',
    ...partial,
  };
}

describe('suggestBankTransferMatches', () => {
  it('propose d’abord une ligne CPAM au même montant (9 € / 27 €)', () => {
    const cares = [
      care({ id: 'care-9', label: 'Acte 9', amountPaidCents: 1500 }),
      care({ id: 'care-27', label: 'Acte 27', amountPaidCents: 4000 }),
    ];
    const cpam: CpamReimbursement[] = [
      {
        id: 'cpam-9',
        careExpenseId: 'care-9',
        amountCents: 900,
        paymentDate: '2026-11-04',
        status: 'attendu',
      },
      {
        id: 'cpam-27',
        careExpenseId: 'care-27',
        amountCents: 2700,
        paymentDate: '2026-11-16',
        status: 'attendu',
      },
    ];
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-9',
        date: '2026-11-05',
        amountCents: 900,
        label: 'Virement CPAM 77',
      }),
      cares,
      cpamReimbursements: cpam,
      bankTransfers: [],
      allLines: [],
    });
    assert.equal(suggestions[0]?.kind, 'cpam_line');
    assert.deepEqual(suggestions[0]?.reimbursementIds, ['cpam-9']);
    assert.equal(
      suggestions.some((item) => item.reimbursementIds.includes('cpam-27')),
      false,
    );
    assert.match(suggestions[0]?.detail ?? '', /04\/11\/2026/);
    assert.equal((suggestions[0]?.detail ?? '').includes('2026-11-04'), false);
  });

  it('affiche la date de suggestion en JJ/MM/AAAA', () => {
    const cares = [care({ id: 'care-9', label: 'Acte annoncé 9 €' })];
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-9',
        date: '2026-11-05',
        amountCents: 900,
        label: 'Virement CPAM 77',
      }),
      cares,
      cpamReimbursements: [
        {
          id: 'cpam-9',
          careExpenseId: 'care-9',
          amountCents: 900,
          paymentDate: '2026-11-04',
          status: 'attendu',
        },
      ],
      bankTransfers: [],
      allLines: [],
    });
    assert.match(suggestions[0]?.detail ?? '', /Acte annoncé 9 € · 04\/11\/2026/);
    assert.equal(/\d{4}-\d{2}-\d{2}/.test(suggestions[0]?.detail ?? ''), false);
  });

  it('propose un total groupé si le virement couvre plusieurs actes', () => {
    const cares = [
      care({ id: 'c1', amountPaidCents: 3000 }),
      care({ id: 'c2', amountPaidCents: 5000 }),
    ];
    const cpam: CpamReimbursement[] = [
      {
        id: 'r1',
        careExpenseId: 'c1',
        amountCents: 2000,
        paymentDate: '2026-11-17',
        status: 'attendu',
      },
      {
        id: 'r2',
        careExpenseId: 'c2',
        amountCents: 4100,
        paymentDate: '2026-11-17',
        status: 'attendu',
      },
    ];
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-61',
        date: '2026-11-18',
        amountCents: 6100,
        label: 'Virement instantané · Remboursements CPAM',
      }),
      cares,
      cpamReimbursements: cpam,
      bankTransfers: [],
      allLines: [],
    });
    const grouped = suggestions.find((item) => item.kind === 'cpam_total');
    assert.ok(grouped);
    assert.deepEqual(grouped?.reimbursementIds.sort(), ['r1', 'r2']);
    assert.equal(grouped?.careIds.length, 2);
  });

  it('n’inclut pas un remboursement déjà lié à un virement', () => {
    const cares = [care({ id: 'care-9' })];
    const cpam: CpamReimbursement[] = [
      {
        id: 'cpam-9',
        careExpenseId: 'care-9',
        amountCents: 900,
        paymentDate: '2026-11-04',
        status: 'recu',
      },
    ];
    const transfers: BankTransfer[] = [
      {
        id: 'bank-old',
        receivedAt: '2026-11-05',
        amountCents: 900,
        label: 'Virement CPAM 77',
        source: 'cpam',
        linkedReimbursementIds: ['cpam-9'],
      },
    ];
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-new',
        date: '2026-11-06',
        amountCents: 900,
        label: 'Virement CPAM 77',
      }),
      cares,
      cpamReimbursements: cpam,
      bankTransfers: transfers,
      allLines: [
        line({
          id: 'old-line',
          proofType: 'virement_banque',
          careExpenseId: 'care-9',
          validationStatus: 'classee',
          amountCents: 900,
        }),
      ],
    });
    assert.equal(
      suggestions.some((item) => item.reimbursementIds.includes('cpam-9')),
      false,
    );
    assert.equal(
      suggestions.some((item) => item.careIds.includes('care-9')),
      false,
    );
  });

  it('sinon heuristique soin 23 € → CPAM plausible ~16,10 €', () => {
    const cares = [
      care({
        id: 'consult-23',
        label: 'Consultation généraliste',
        amountPaidCents: 2300,
        careDate: '2026-11-10',
      }),
    ];
    assert.equal(plausibleCpamRefundCents(cares[0]).includes(1610), true);
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-16',
        date: '2026-11-17',
        amountCents: 1610,
        label: 'Virement CPAM 77',
      }),
      cares,
      cpamReimbursements: [],
      bankTransfers: [],
      allLines: [],
    });
    assert.equal(suggestions[0]?.kind, 'care_heuristic');
    assert.deepEqual(suggestions[0]?.careIds, ['consult-23']);
    assert.match(suggestions[0]?.detail ?? '', /pas une certitude/);
  });

  it('sinon propose un libellé / type probable', () => {
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-x',
        date: '2026-11-05',
        amountCents: 900,
        label: 'Virement CPAM 77',
      }),
      cares: [],
      cpamReimbursements: [],
      bankTransfers: [],
      allLines: [],
    });
    assert.equal(suggestions[0]?.kind, 'label');
    assert.equal(suggestions[0]?.suggestedSource, 'cpam');
  });
});

function novemberLotFixture(): {
  batch: ProofBatch;
  lines: ExtractedLine[];
} {
  const text = readFileSync(
    join(fixtureDir, 'releve-cpam-ameli-novembre-2026.txt'),
    'utf8',
  );
  const imported = parseCpamReleveForImport(text, {
    activeFirstName: 'Alpha',
  });
  const batch: ProofBatch = {
    id: 'batch-nov',
    proofType: 'releve_cpam',
    createdAt: '2026-11-20T08:00:00.000Z',
    sourceKind: 'pdf',
    paymentTotals: imported.paymentTotals,
  };
  const lines: ExtractedLine[] = imported.rows.map((row, index) => ({
    id: `cpam-${index}`,
    batchId: batch.id,
    proofType: 'releve_cpam',
    date: row.date,
    amountCents: row.amountCents,
    label: row.label,
    reference: row.reference,
    natureCode: row.natureCode,
    beneficiaryId: 'ben-1',
    confidence: row.confidence,
    validationStatus: 'validee',
    ocrSource: 'pdf',
    paidCents: row.paidCents,
    baseCents: row.baseCents,
    ratePercent: row.ratePercent,
    section: row.section,
    role: row.role,
    paymentDate: row.paymentDate,
    paymentTotalCents: row.paymentTotalCents,
  }));
  return { batch, lines };
}

function suggestsActLine30(suggestions: { title: string; detail: string }[]) {
  return suggestions.some(
    (item) =>
      /ligne relevé cpam/i.test(item.title) &&
      item.title.includes(centsToEuroLabel(3000)),
  );
}

describe('suggestBankTransferMatches · total de versement Ameli', () => {
  it('propose un crédit de 9,00 € après le 04/11/2026 contre le total, pas la ligne 30 €', () => {
    const { batch, lines } = novemberLotFixture();
    const teleséance = lines.find((item) => item.natureCode === 'PSS');
    assert.equal(teleséance?.amountCents, 3000);
    assert.equal(teleséance?.paymentTotalCents, 900);

    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-9',
        date: '2026-11-05',
        amountCents: 900,
        label: 'Virement CPAM 77',
      }),
      cares: [
        care({
          id: 'care-pss',
          label: 'Téléséance',
          amountPaidCents: 5000,
          careDate: '2026-10-20',
        }),
      ],
      cpamReimbursements: [
        {
          id: 'cpam-pss',
          careExpenseId: 'care-pss',
          amountCents: 3000,
          paymentDate: '2026-10-20',
          status: 'attendu',
        },
      ],
      bankTransfers: [],
      allLines: lines,
      batches: [batch],
    });

    assert.equal(suggestions[0]?.kind, 'cpam_total');
    assert.match(
      suggestions[0]?.title ?? '',
      new RegExp(centsToEuroLabel(900).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    );
    assert.match(suggestions[0]?.detail ?? '', /04\/11\/2026/);
    assert.equal(suggestions[0]?.confirmable, true);
    assert.equal(suggestsActLine30(suggestions), false);
    assert.equal(
      suggestions.some((item) => item.reimbursementIds.includes('cpam-pss')),
      false,
    );
    assert.equal(
      suggestions.some((item) => item.title.includes(centsToEuroLabel(3000))),
      false,
    );
  });

  it('propose un crédit de 27,00 € après le 16/11/2026 contre le total, pas la ligne 30 €', () => {
    const { batch, lines } = novemberLotFixture();
    const seance = lines.find((item) => item.natureCode === 'APS');
    assert.equal(seance?.amountCents, 3000);
    assert.equal(seance?.paymentTotalCents, 2700);

    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-27',
        date: '2026-11-17',
        amountCents: 2700,
        label: 'Virement CPAM 77',
      }),
      cares: [],
      cpamReimbursements: [],
      bankTransfers: [],
      allLines: lines,
      batches: [batch],
    });

    assert.equal(suggestions[0]?.kind, 'cpam_total');
    assert.match(
      suggestions[0]?.title ?? '',
      new RegExp(centsToEuroLabel(2700).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    );
    assert.match(suggestions[0]?.detail ?? '', /16\/11\/2026/);
    assert.equal(suggestions[0]?.confirmable, true);
    assert.equal(suggestsActLine30(suggestions), false);
  });

  it('accepte un crédit le jour même du versement Ameli, sans délai d’un jour', () => {
    const { batch, lines } = novemberLotFixture();
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-9-same',
        date: '2026-11-04',
        amountCents: 900,
        label: 'Virement CPAM 77',
      }),
      cares: [],
      cpamReimbursements: [],
      bankTransfers: [],
      allLines: lines,
      batches: [batch],
    });
    assert.equal(suggestions[0]?.kind, 'cpam_total');
    assert.match(suggestions[0]?.detail ?? '', /04\/11\/2026/);
  });

  it('n’accepte pas un crédit antérieur à la date du versement Ameli', () => {
    const { batch, lines } = novemberLotFixture();
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-9-before',
        date: '2026-11-03',
        amountCents: 900,
        label: 'Virement CPAM 77',
      }),
      cares: [],
      cpamReimbursements: [],
      bankTransfers: [],
      allLines: lines,
      batches: [batch],
    });
    assert.equal(
      suggestions.some((item) => item.kind === 'cpam_total'),
      false,
    );
  });

  it('signale un écart si un crédit CPAM proche a un montant différent, sans rattacher', () => {
    const { batch, lines } = novemberLotFixture();
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-30',
        date: '2026-11-05',
        amountCents: 3000,
        label: 'Virement CPAM 77',
      }),
      cares: [
        care({
          id: 'care-pss',
          label: 'Téléséance',
          amountPaidCents: 5000,
          careDate: '2026-10-20',
        }),
      ],
      cpamReimbursements: [
        {
          id: 'cpam-pss',
          careExpenseId: 'care-pss',
          amountCents: 3000,
          paymentDate: '2026-10-20',
          status: 'attendu',
        },
      ],
      bankTransfers: [],
      allLines: lines,
      batches: [batch],
    });

    assert.equal(suggestions[0]?.kind, 'cpam_ecart');
    assert.equal(suggestions[0]?.confirmable, false);
    assert.deepEqual(suggestions[0]?.careIds, []);
    assert.deepEqual(suggestions[0]?.reimbursementIds, []);
    assert.match(suggestions[0]?.title ?? '', /Écart/);
    assert.match(
      suggestions[0]?.title ?? '',
      new RegExp(centsToEuroLabel(900).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    );
    assert.equal(suggestsActLine30(suggestions), false);
    assert.equal(
      suggestions.some((item) => item.kind === 'cpam_total'),
      false,
    );
  });

  it('ne suggère pas une ligne pour information comme virement reçu', () => {
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-info',
        date: '2026-11-05',
        amountCents: 829,
        label: 'Virement CPAM 77',
      }),
      cares: [],
      cpamReimbursements: [],
      bankTransfers: [],
      allLines: [
        line({
          id: 'ph-info',
          proofType: 'releve_cpam',
          date: '2026-11-01',
          amountCents: 829,
          label: 'PHARMACIE',
          section: 'pour_information',
          role: 'acte_information',
          validationStatus: 'validee',
        }),
      ],
    });
    assert.equal(
      suggestions.some((item) => item.kind === 'cpam_line'),
      false,
    );
  });

  it('laisse les lots en attente si le crédit bancaire est absent', () => {
    const { batch, lines } = novemberLotFixture();
    const statuses = matchAmeliLotsToBankCredits({
      batches: [batch],
      allLines: lines,
      beneficiaryId: 'ben-1',
      bankCredits: [],
    });
    assert.deepEqual(
      statuses.map((item) => ({
        date: item.date,
        amountCents: item.amountCents,
        status: item.status,
      })),
      [
        { date: '2026-11-04', amountCents: 900, status: 'en_attente' },
        { date: '2026-11-16', amountCents: 2700, status: 'en_attente' },
      ],
    );
  });

  it('marque le lot à confirmer si le crédit égale le total, sans le rattacher', () => {
    const { batch, lines } = novemberLotFixture();
    const statuses = matchAmeliLotsToBankCredits({
      batches: [batch],
      allLines: lines,
      beneficiaryId: 'ben-1',
      bankCredits: [{ date: '2026-11-05', amountCents: 900 }],
    });
    assert.equal(statuses[0]?.status, 'a_confirmer');
    assert.equal(statuses[1]?.status, 'en_attente');
  });

  it('propose un crédit du jour du versement jusqu’au 10e jour inclus', () => {
    const lines = [
      line({
        id: 'cpam-lot',
        proofType: 'releve_cpam',
        date: '2026-01-10',
        amountCents: 1650,
        paymentDate: '2026-01-15',
        paymentTotalCents: 1650,
        validationStatus: 'validee',
        label: 'Consultation',
      }),
    ];
    const batch: ProofBatch = {
      id: 'batch-1',
      proofType: 'releve_cpam',
      createdAt: '2026-01-16T08:00:00.000Z',
      sourceKind: 'pdf',
      paymentTotals: [{ date: '2026-01-15', amountCents: 1650 }],
    };
    const suggest = (date: string) =>
      suggestBankTransferMatches({
        line: line({
          id: `vir-${date}`,
          date,
          amountCents: 1650,
          label: 'Virement CPAM',
        }),
        cares: [],
        cpamReimbursements: [],
        bankTransfers: [],
        allLines: lines,
        batches: [batch],
      });

    assert.equal(suggest('2026-01-15')[0]?.kind, 'cpam_total');
    assert.equal(suggest('2026-01-25')[0]?.kind, 'cpam_total');
    assert.equal(
      suggest('2026-01-14').some((item) => item.kind === 'cpam_total'),
      false,
    );
    assert.equal(
      suggest('2026-01-26').some((item) => item.kind === 'cpam_total'),
      false,
    );
  });

  it('n’attend pas de crédit pour un versement à 0,00 €', () => {
    const lines = [
      line({
        id: 'cpam-zero',
        proofType: 'releve_cpam',
        date: '2026-01-30',
        amountCents: 2100,
        paymentDate: '2026-02-03',
        paymentTotalCents: 0,
        validationStatus: 'validee',
        label: 'Consultation',
      }),
    ];
    const batch: ProofBatch = {
      id: 'batch-1',
      proofType: 'releve_cpam',
      createdAt: '2026-02-03T08:00:00.000Z',
      sourceKind: 'pdf',
      paymentTotals: [{ date: '2026-02-03', amountCents: 0 }],
    };
    const statuses = matchAmeliLotsToBankCredits({
      batches: [batch],
      allLines: lines,
      beneficiaryId: 'ben-1',
      bankCredits: [],
    });
    assert.deepEqual(statuses, []);

    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-zero',
        date: '2026-02-03',
        amountCents: 2100,
        label: 'Virement CPAM',
      }),
      cares: [
        care({
          id: 'care-zero',
          careDate: '2026-01-30',
          amountPaidCents: 3000,
        }),
      ],
      cpamReimbursements: [
        {
          id: 'cpam-zero-r',
          careExpenseId: 'care-zero',
          amountCents: 0,
          paymentDate: '2026-02-03',
          status: 'attendu',
        },
      ],
      bankTransfers: [],
      allLines: lines,
      batches: [batch],
    });
    assert.equal(
      suggestions.some(
        (item) =>
          item.kind === 'cpam_total' ||
          item.kind === 'cpam_line' ||
          item.kind === 'care_heuristic',
      ),
      false,
    );
  });

  it('n’accepte pas un crédit sans date contre un total de versement', () => {
    const { batch, lines } = novemberLotFixture();
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-nodate',
        amountCents: 900,
        label: 'Virement CPAM 77',
      }),
      cares: [],
      cpamReimbursements: [],
      bankTransfers: [],
      allLines: lines,
      batches: [batch],
    });
    assert.equal(
      suggestions.some((item) => item.kind === 'cpam_total'),
      false,
    );
  });

  it('rapproche un virement mutuelle sur la date du virement stockée', () => {
    const mutual: MutualReimbursement = {
      id: 'mut-1',
      careExpenseId: 'care-mut',
      insurerName: 'Mutuelle',
      amountCents: 1250,
      paymentDate: '2026-01-20',
      status: 'attendu',
    };
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-mut',
        amountCents: 1250,
        date: '2026-01-21',
        label: 'Virement mutuelle',
      }),
      cares: [
        care({
          id: 'care-mut',
          careDate: '2026-01-15',
          status: 'mutuelle_annonce',
        }),
      ],
      cpamReimbursements: [],
      mutualReimbursements: [mutual],
      bankTransfers: [],
      allLines: [],
    });
    const hit = suggestions.find((item) => item.kind === 'mutuelle_line');
    assert.ok(hit);
    assert.deepEqual(hit?.careIds, ['care-mut']);
    assert.match(hit?.detail ?? '', /20\/01\/2026/);
  });

  it('n’utilise pas la date des soins pour le rapprochement bancaire mutuelle', () => {
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-mut-soin',
        amountCents: 1250,
        date: '2026-01-16',
        label: 'Virement mutuelle',
      }),
      cares: [
        care({
          id: 'care-mut',
          careDate: '2026-01-15',
          status: 'mutuelle_annonce',
        }),
      ],
      cpamReimbursements: [],
      mutualReimbursements: [
        {
          id: 'mut-1',
          careExpenseId: 'care-mut',
          insurerName: 'Mutuelle',
          amountCents: 1250,
          paymentDate: '2026-01-20',
          status: 'attendu',
        },
      ],
      bankTransfers: [],
      allLines: [],
    });
    assert.equal(
      suggestions.some((item) => item.kind === 'mutuelle_line'),
      false,
    );
  });

  it('rattache le crédit au total du lot éclaté, pas à un soin isolé', () => {
    const suggestions = suggestBankTransferMatches({
      line: line({
        id: 'vir-lot',
        amountCents: 4900,
        date: '2026-03-21',
        label: 'Virement mutuelle',
        bankSource: 'mutuelle',
      }),
      cares: [
        care({
          id: 'care-a',
          careDate: '2026-03-12',
          status: 'mutuelle_annonce',
        }),
        care({
          id: 'care-b',
          careDate: '2026-03-13',
          status: 'mutuelle_annonce',
        }),
      ],
      cpamReimbursements: [],
      mutualReimbursements: [
        {
          id: 'mut-a',
          careExpenseId: 'care-a',
          insurerName: 'Consultation',
          amountCents: 2900,
          paymentDate: '2026-03-20',
          status: 'attendu',
          mutualLotId: 'lot-1',
        },
        {
          id: 'mut-b',
          careExpenseId: 'care-b',
          insurerName: 'Séance',
          amountCents: 2000,
          paymentDate: '2026-03-20',
          status: 'attendu',
          mutualLotId: 'lot-1',
        },
      ],
      bankTransfers: [],
      allLines: [
        line({
          id: 'lot-1',
          proofType: 'releve_mutuelle',
          amountCents: 4900,
          paymentDate: '2026-03-20',
          label: 'Plusieurs soins',
          validationStatus: 'classee',
          mutualLotId: 'lot-1',
          mutualLotRole: 'parent',
        }),
      ],
    });
    assert.equal(
      suggestions.some((item) => item.kind === 'mutuelle_line'),
      false,
    );
    const lot = suggestions.find((item) => item.kind === 'mutuelle_total');
    assert.ok(lot);
    assert.match(lot?.title ?? '', /Lot mutuelle/);
    assert.deepEqual(lot?.reimbursementIds, ['mut-a', 'mut-b']);
    assert.match(lot?.detail ?? '', /total du lot/);
  });
});
