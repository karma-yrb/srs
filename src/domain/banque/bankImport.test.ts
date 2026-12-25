import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  excludedRowsNotice,
  mentionsExcludedOrganism,
  partitionExcludedRows,
} from '@/domain/banque/excludedLines';
import { splitSuggestionsForDisplay, suggestBankTransferMatches } from '@/domain/rapprochement/matchBankTransfer';
import { splitCareSuggestionsForDisplay, type CareMatchSuggestion } from '@/domain/rapprochement/matchCare';
import { matchPaymentToReferenceActs } from '@/domain/rapprochement/matchPaymentReference';
import { applyGroupedBankTransfer, applyProofSideEffects } from '@/domain/preuves/proofSideEffects';

import { buildSnapshot } from '@/lib/snapshot';
import { parseBanqueReleveDetailed } from '@/ocr/parseBanqueReleve';
import { parseCpamReleveForImport } from '@/ocr/parseCpamReleve';
import type { ExtractedLine, ProofBatch } from '@/types/preuve';
import type { CareExpense, MutualReimbursement } from '@/types/remboursement';

function care(partial: Partial<CareExpense> & { id: string }): CareExpense {
  return {
    beneficiaryId: 'ben-1',
    label: 'Consultation',
    careDate: '2026-03-02',
    amountPaidCents: 3000,
    status: 'cpam_annonce',
    category: 'generaliste',
    ...partial,
  };
}

function line(partial: Partial<ExtractedLine> & { id: string }): ExtractedLine {
  return {
    batchId: 'batch-1',
    proofType: 'virement_banque',
    confidence: 0.9,
    ocrSource: 'excel',
    validationStatus: 'a_valider',
    beneficiaryId: 'ben-1',
    ...partial,
  };
}

function mutual(partial: Partial<MutualReimbursement> & { id: string; careExpenseId: string }): MutualReimbursement {
  return {
    insurerName: 'Mutuelle',
    amountCents: 0,
    paymentDate: '2026-03-10',
    status: 'attendu',
    ...partial,
  };
}

describe('exclusion Macif, Lemoine et Smartphon', () => {
  it('reconnaît la Macif quelle que soit la casse ou la ponctuation', () => {
    assert.equal(mentionsExcludedOrganism('PRLV SEPA MACIF'), true);
    assert.equal(mentionsExcludedOrganism('prlv sepa Macif-Mutualité'), true);
    assert.equal(mentionsExcludedOrganism('Prélèvement MACIFILIA'), false);
    assert.equal(mentionsExcludedOrganism('Pharmacie du centre'), false);
  });

  it('reconnaît LEMOINE LUDOVIC quel que soit l’ordre ou la casse', () => {
    assert.equal(mentionsExcludedOrganism('CARTE 18/06/26 LEMOINE LUDOVIC'), true);
    assert.equal(mentionsExcludedOrganism('Paiement ludovic lemoine boutique'), true);
    assert.equal(mentionsExcludedOrganism('CARTE LUDOVIC MARTIN'), false);
    assert.equal(mentionsExcludedOrganism('Virement LEMOINE'), false);
  });

  it('reconnaît Smartphon quelle que soit la casse ou la ponctuation', () => {
    assert.equal(mentionsExcludedOrganism('CARTE 18/06/26 SumUp *Smartphon'), true);
    assert.equal(mentionsExcludedOrganism('paiement home smartphon'), true);
    assert.equal(mentionsExcludedOrganism('SUMUP *SMARTPHON'), true);
    assert.equal(mentionsExcludedOrganism('application ameli pour smartphone'), false);
    assert.equal(mentionsExcludedOrganism('Pharmacie du centre'), false);
  });

  it('compte les lignes écartées et ne garde que les autres', () => {
    const rows = [
      { text: 'MACIF' },
      { text: 'Pharmacie' },
      { text: 'Assurance macif auto' },
      { text: 'CARTE FICTIVE LEMOINE LUDOVIC' },
      { text: 'CARTE FICTIVE SumUp *Smartphon' },
    ];
    const result = partitionExcludedRows(rows, (row) => row.text);
    assert.equal(result.excludedCount, 4);
    assert.deepEqual(result.kept, [{ text: 'Pharmacie' }]);
    assert.match(excludedRowsNotice(4) ?? '', /4 ligne\(s\) exclue\(s\)/);
    assert.equal(excludedRowsNotice(0), undefined);
  });

  it('relevé bancaire texte : un débit Smartphon fictif n’est pas une dépense santé', () => {
    const parsed = parseBanqueReleveDetailed(`
Date Opération Débit Crédit
05/03/2026 VIREMENT DE CPAM 16,10
06/03/2026 CARTE 06/03/26 SumUp *Smartphon 40,00
`);
    assert.equal(parsed.excludedCount, 1);
    assert.ok(parsed.rows.every((row) => !/smartphon/i.test(row.label ?? '')));
  });

  it('relevé bancaire texte : un crédit Lemoine fictif n’est pas un virement santé', () => {
    const parsed = parseBanqueReleveDetailed(`
Date Opération Débit Crédit
05/03/2026 VIREMENT DE CPAM 16,10
06/03/2026 VIREMENT LEMOINE LUDOVIC 12,00
`);
    assert.equal(parsed.excludedCount, 1);
    assert.ok(parsed.rows.every((row) => !/lemoine/i.test(row.label ?? '')));
  });

  it('relevé bancaire texte : un crédit Macif n’est pas un virement santé', () => {
    const parsed = parseBanqueReleveDetailed(`
Date Opération Débit Crédit
05/03/2026 VIREMENT DE CPAM 16,10
06/03/2026 VIREMENT MACIF REMBOURSEMENT 30,00
`);
    assert.equal(parsed.excludedCount, 1);
    assert.ok(parsed.rows.every((row) => !/macif/i.test(row.label ?? '')));
  });

  it('relevé CPAM : une ligne mentionnant la Macif est ignorée', () => {
    const parsed = parseCpamReleveForImport(`
Nature des prestations montant payé base du rembours. taux montant versé
réf 0010 2603010011111
02/03/2026 GENERALISTE (G) 30,00 30,00 70 % 20,00
02/03/2026 TRANSMIS MACIF (G) 30,00 30,00 70 % 9,00
`);
    assert.equal(parsed.excludedCount, 1);
    assert.equal(parsed.rows.length, 1);
    assert.equal(parsed.rows[0]?.amountCents, 2000);
  });
});

describe('actes CPAM réglés au praticien', () => {
  const RELEVE = `
Nature des prestations montant payé base du rembours. taux montant versé
pour information
réf 0051 2603020022222
02/03/2026 GENERALISTE (G) 30,00 30,00 70 % 21,00
réglé le 05/03/2026 au destinataire CABINET FICTIF : 21,00 euro(s)
`;

  it('garde l’acte en référence, jamais comme ligne ou virement', () => {
    const parsed = parseCpamReleveForImport(RELEVE);
    assert.equal(parsed.rows.length, 0);
    assert.equal(parsed.referenceActs.length, 1);
    const act = parsed.referenceActs[0];
    assert.equal(act?.date, '2026-03-02');
    assert.equal(act?.paidCents, 3000);
    assert.equal(act?.settledCents, 2100);
    assert.equal(act?.settledDate, '2026-03-05');
    assert.equal(act?.natureCodes, 'G');
    assert.equal(JSON.stringify(act).includes('FICTIF'), false);
  });

  it('explique un débit de 9,00 € : réglé par la CPAM au praticien, reste payé', () => {
    const batch: ProofBatch = {
      id: 'batch-cpam',
      proofType: 'releve_cpam',
      createdAt: '2026-03-10T00:00:00.000Z',
      referenceActs: parseCpamReleveForImport(RELEVE).referenceActs,
    };
    const matches = matchPaymentToReferenceActs({
      line: { proofType: 'paiement_soin', date: '2026-03-02', amountCents: 900, beneficiaryId: 'ben-1' },
      batches: [batch],
    });
    assert.equal(matches.length, 1);
    assert.equal(matches[0]?.probability, 'forte');
    assert.equal(
      matches[0]?.title.replace(/\s/g, ' '),
      'Réglé par la CPAM au praticien 21,00 €, reste payé 9,00 €',
    );
  });

  it('reste invisible quand rien ne correspond', () => {
    const batch: ProofBatch = {
      id: 'batch-cpam',
      proofType: 'releve_cpam',
      createdAt: '2026-03-10T00:00:00.000Z',
      referenceActs: parseCpamReleveForImport(RELEVE).referenceActs,
    };
    assert.deepEqual(
      matchPaymentToReferenceActs({
        line: { proofType: 'paiement_soin', date: '2026-04-20', amountCents: 900 },
        batches: [batch],
      }),
      [],
    );
    assert.deepEqual(
      matchPaymentToReferenceActs({
        line: { proofType: 'virement_banque', date: '2026-03-02', amountCents: 900 },
        batches: [batch],
      }),
      [],
    );
  });

  it('est conservé dans le snapshot, sans nom de destinataire', () => {
    const snapshot = buildSnapshot({
      beneficiaries: [{ id: 'ben-1', firstName: 'A', lastName: 'B' }],
      activeBeneficiaryId: 'ben-1',
      careExpenses: [],
      cpamReimbursements: [],
      mutualReimbursements: [],
      bankTransfers: [],
      batches: [
        {
          id: 'batch-cpam',
          proofType: 'releve_cpam',
          createdAt: '2026-03-10T00:00:00.000Z',
          referenceActs: parseCpamReleveForImport(RELEVE).referenceActs,
        },
      ],
      lines: [
        line({
          id: 'l-1',
          amountCents: 7100,
          rawText: 'texte source',
          bankSource: 'mutuelle',
          bankClassification: 'libelle',
        }),
      ],
    });
    assert.equal(snapshot.batches[0]?.referenceActs?.length, 1);
    assert.equal(snapshot.lines[0]?.bankSource, 'mutuelle');
    assert.equal(snapshot.lines[0]?.rawText, undefined);
    assert.equal(JSON.stringify(snapshot).includes('FICTIF'), false);
  });
});

describe('virements mutuelle', () => {
  const cares = [
    care({ id: 'care-a', label: 'Soin A' }),
    care({ id: 'care-b', label: 'Soin B' }),
    care({ id: 'care-c', label: 'Soin C' }),
  ];
  const mutuals = [
    mutual({ id: 'mut-a', careExpenseId: 'care-a', amountCents: 2000 }),
    mutual({ id: 'mut-b', careExpenseId: 'care-b', amountCents: 900 }),
    mutual({ id: 'mut-c', careExpenseId: 'care-c', amountCents: 4200 }),
  ];
  const ameliBatch: ProofBatch = {
    id: 'batch-ameli',
    proofType: 'releve_cpam',
    createdAt: '2026-03-01T00:00:00.000Z',
    paymentTotals: [{ date: '2026-03-09', amountCents: 7100 }],
  };

  it('regroupe 20 + 9 + 42 = 71 € même avec des lots Ameli enregistrés', () => {
    const suggestions = suggestBankTransferMatches({
      line: line({ id: 'v-1', amountCents: 7100, date: '2026-03-12', label: 'Virement mutuelle', bankSource: 'mutuelle' }),
      cares,
      cpamReimbursements: [],
      mutualReimbursements: mutuals,
      bankTransfers: [],
      allLines: [],
      batches: [ameliBatch],
    });
    assert.equal(suggestions[0]?.kind, 'mutuelle_total');
    assert.equal(suggestions[0]?.probability, 'forte');
    assert.deepEqual([...(suggestions[0]?.reimbursementIds ?? [])].sort(), ['mut-a', 'mut-b', 'mut-c']);
    assert.ok(suggestions.every((item) => !item.kind.startsWith('cpam')));
  });

  it('propose une ligne seule au même montant en premier', () => {
    const suggestions = suggestBankTransferMatches({
      line: line({ id: 'v-2', amountCents: 900, date: '2026-03-12', bankSource: 'mutuelle' }),
      cares,
      cpamReimbursements: [],
      mutualReimbursements: mutuals,
      bankTransfers: [],
      allLines: [],
    });
    assert.equal(suggestions[0]?.kind, 'mutuelle_line');
    assert.deepEqual(suggestions[0]?.careIds, ['care-b']);
  });

  it('sans correspondance : virement mutuelle non rattaché', () => {
    const suggestions = suggestBankTransferMatches({
      line: line({ id: 'v-3', amountCents: 1234, date: '2026-03-12', bankSource: 'mutuelle' }),
      cares,
      cpamReimbursements: [],
      mutualReimbursements: mutuals,
      bankTransfers: [],
      allLines: [],
      batches: [ameliBatch],
    });
    assert.equal(suggestions.length, 1);
    assert.equal(suggestions[0]?.kind, 'mutuelle_unmatched');
    assert.equal(suggestions[0]?.title, 'Virement mutuelle non rattaché');
    assert.deepEqual(suggestions[0]?.careIds, []);
  });

  it('un crédit à 0,00 € ne propose rien', () => {
    assert.deepEqual(
      suggestBankTransferMatches({
        line: line({ id: 'v-0', amountCents: 0, date: '2026-03-12', bankSource: 'mutuelle' }),
        cares,
        cpamReimbursements: [],
        mutualReimbursements: mutuals,
        bankTransfers: [],
        allLines: [],
      }),
      [],
    );
  });

  it('un virement regroupé marque les remboursements mutuelle reçus', () => {
    const state = applyGroupedBankTransfer({
      line: line({ id: 'v-1', amountCents: 7100, date: '2026-03-12', label: 'Virement mutuelle', bankSource: 'mutuelle' }),
      reimbursementIds: ['mut-a', 'mut-b', 'mut-c'],
      state: { careExpenses: cares, cpamReimbursements: [], mutualReimbursements: mutuals, bankTransfers: [] },
      createId: (prefix) => `${prefix}-x`,
    });
    assert.equal(state.bankTransfers.length, 1);
    assert.equal(state.bankTransfers[0]?.source, 'mutuelle');
    assert.deepEqual(state.bankTransfers[0]?.linkedReimbursementIds, ['mut-a', 'mut-b', 'mut-c']);
    assert.ok(state.mutualReimbursements.every((item) => item.status === 'recu'));
  });

  it('la source bancaire prime sur le libellé', () => {
    const state = applyProofSideEffects({
      line: line({ id: 'v-2', amountCents: 900, date: '2026-03-12', label: 'Virement reçu', bankSource: 'mutuelle', validationStatus: 'classee' }),
      careExpenseId: 'care-b',
      state: { careExpenses: cares, cpamReimbursements: [], mutualReimbursements: mutuals, bankTransfers: [] },
      createId: (prefix) => `${prefix}-x`,
    });
    assert.equal(state.bankTransfers[0]?.source, 'mutuelle');
    assert.deepEqual(state.bankTransfers[0]?.linkedReimbursementIds, ['mut-b']);
  });
});

describe('affichage des suggestions', () => {
  it('replie les pistes faibles quand une piste forte existe', () => {
    const split = splitSuggestionsForDisplay([
      { probability: 'forte' as const },
      { probability: 'faible' as const },
      { probability: 'moyenne' as const },
    ]);
    assert.equal(split.visible.length, 2);
    assert.equal(split.folded.length, 1);
  });

  it('montre la meilleure piste faible seule, le reste replié', () => {
    const split = splitSuggestionsForDisplay([
      { probability: 'faible' as const },
      { probability: 'faible' as const },
    ]);
    assert.equal(split.visible.length, 1);
    assert.equal(split.folded.length, 1);
  });

  it('rattachement manuel : au plus 3 soins proches du meilleur score', () => {
    const make = (id: string, score: number): CareMatchSuggestion => ({
      care: care({ id }),
      score,
      reasons: [],
    });
    const split = splitCareSuggestionsForDisplay([
      make('a', 9),
      make('b', 8),
      make('c', 4),
      make('d', 8),
      make('e', 7),
    ]);
    assert.deepEqual(split.visible.map((item) => item.care.id), ['a', 'b', 'd']);
    assert.deepEqual(split.folded.map((item) => item.care.id), ['e', 'c']);
  });
});
