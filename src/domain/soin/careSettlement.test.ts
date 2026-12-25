import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeCareSettlement,
  settlementBadge,
  settlementFlags,
  transferSentence,
} from '@/domain/soin/careSettlement';
import { reconcileCareExpense } from '@/domain/soin/resteACharge';
import { centsToEuroLabel } from '@/utils/money';
import type { CpamReferenceAct, ExtractedLine } from '@/types/preuve';
import type {
  BankTransfer,
  CareExpense,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';

function care(partial: Partial<CareExpense> = {}): CareExpense {
  return {
    id: 'c1',
    beneficiaryId: 'ben-1',
    label: 'Consultation',
    careDate: '2026-03-12',
    amountPaidCents: 3000,
    status: 'paye',
    ...partial,
  };
}

const cpam: CpamReimbursement = {
  id: 'cpam-1',
  careExpenseId: 'c1',
  amountCents: 2000,
  paymentDate: '2026-03-15',
  status: 'attendu',
};

const mutual: MutualReimbursement = {
  id: 'mut-1',
  careExpenseId: 'c1',
  insurerName: 'Mutuelle',
  amountCents: 900,
  paymentDate: '2026-03-20',
  status: 'attendu',
};

function transfer(
  id: string,
  ids: string[],
  receivedAt: string,
  amountCents: number,
): BankTransfer {
  return {
    id,
    receivedAt,
    amountCents,
    label: 'Virement',
    source: 'cpam',
    linkedReimbursementIds: ids,
  };
}

const paymentLine: ExtractedLine = {
  id: 'l1',
  batchId: 'b1',
  proofType: 'paiement_soin',
  date: '2026-03-12',
  amountCents: 3000,
  confidence: 1,
  validationStatus: 'classee',
  careExpenseId: 'c1',
  ocrSource: 'excel',
};

function settle(input: {
  care?: CareExpense;
  cpam?: CpamReimbursement;
  mutual?: MutualReimbursement;
  transfers?: BankTransfer[];
  lines?: ExtractedLine[];
  referenceActs?: CpamReferenceAct[];
}) {
  return computeCareSettlement({
    reconciliation: reconcileCareExpense({
      careExpense: input.care ?? care(),
      cpam: input.cpam,
      mutual: input.mutual,
      transfers: input.transfers ?? [],
    }),
    lines: input.lines ?? [paymentLine],
    referenceActs: input.referenceActs ?? [],
  });
}

describe('computeCareSettlement', () => {
  it('solde un soin payé dont les deux virements sont liés', () => {
    const result = settle({
      cpam: { ...cpam, status: 'recu' },
      mutual: { ...mutual, status: 'recu' },
      transfers: [
        transfer('t1', ['cpam-1'], '2026-03-17', 2000),
        transfer('t2', ['mut-1'], '2026-03-22', 900),
      ],
    });
    assert.equal(result.settled, true);
    assert.deepEqual(result.missing, []);
    assert.equal(result.paid.date, '2026-03-12');
    assert.equal(result.paid.dateFromProof, true);
    assert.equal(result.cpam.state, 'recu');
    assert.equal(result.cpam.transfer?.date, '2026-03-17');
    assert.equal(result.mutual.transfer?.date, '2026-03-22');
    assert.equal(result.remainingAnnouncedCents, 100);
    assert.equal(result.remainingConfirmedCents, 100);
    assert.equal(settlementBadge(result), 'Soldé');
  });

  it('sépare virement CPAM reçu et mutuelle manquante', () => {
    const result = settle({
      cpam,
      transfers: [transfer('t1', ['cpam-1'], '2026-03-17', 2000)],
    });
    assert.equal(result.settled, false);
    assert.equal(result.cpam.state, 'recu');
    assert.equal(result.mutual.state, 'manquant');
    assert.equal(result.canConfirmNoMutual, true);
    assert.equal(result.canConfirmNoCpam, false);
    assert.equal(result.remainingAnnouncedCents, 1000);
    assert.equal(result.remainingConfirmedCents, 1000);
    assert.deepEqual(settlementFlags(result), [
      'Payé',
      'CPAM reçue',
      'Mutuelle manquante',
    ]);
    assert.match(result.missing[0], /mutuelle non annoncé/);
  });

  it('reste à charge confirmé ne retire que les parts virées', () => {
    const result = settle({
      cpam,
      mutual,
      transfers: [transfer('t2', ['mut-1'], '2026-03-22', 900)],
    });
    assert.equal(result.remainingAnnouncedCents, 100);
    assert.equal(result.remainingConfirmedCents, 2100);
    assert.equal(result.missing.length, 1);
    assert.match(result.missing[0], /Virement CPAM de 20,00/);
  });

  it('un statut reçu sans virement lié ne confirme rien', () => {
    const result = settle({ cpam: { ...cpam, status: 'recu' } });
    assert.equal(result.cpam.state, 'annonce');
    assert.equal(result.cpam.markedReceivedWithoutTransfer, true);
    assert.equal(result.remainingConfirmedCents, 3000);
  });

  it('solde sans mutuelle seulement si l’utilisateur l’a confirmé', () => {
    const transfers = [transfer('t1', ['cpam-1'], '2026-03-17', 2000)];
    assert.equal(settle({ cpam, transfers }).settled, false);
    const confirmed = settle({
      care: care({ mutualNotDue: true }),
      cpam,
      transfers,
    });
    assert.equal(confirmed.settled, true);
    assert.equal(confirmed.mutual.state, 'non_due');
    assert.equal(confirmed.canConfirmNoMutual, false);
  });

  it('une part mutuelle liée l’emporte sur « aucune part due »', () => {
    const result = settle({ care: care({ mutualNotDue: true }), cpam, mutual });
    assert.equal(result.mutual.state, 'annonce');
  });

  it('solde sans CPAM seulement si l’utilisateur l’a confirmé', () => {
    const transfers = [transfer('t2', ['mut-1'], '2026-03-22', 900)];
    assert.equal(settle({ mutual, transfers }).settled, false);
    const missing = settle({ mutual, transfers });
    assert.equal(missing.cpam.state, 'manquant');
    assert.equal(missing.canConfirmNoCpam, true);
    assert.match(missing.missing[0], /CPAM non annoncé/);
    const confirmed = settle({
      care: care({ cpamNotDue: true }),
      mutual,
      transfers,
    });
    assert.equal(confirmed.settled, true);
    assert.equal(confirmed.cpam.state, 'non_due');
    assert.equal(confirmed.canConfirmNoCpam, false);
    assert.deepEqual(settlementFlags(confirmed), [
      'Payé',
      'CPAM non due',
      'Mutuelle reçue',
    ]);
  });

  it('solde sans CPAM ni mutuelle seulement si les deux parts sont confirmées', () => {
    assert.equal(settle({}).settled, false);
    assert.equal(settle({ care: care({ cpamNotDue: true }) }).settled, false);
    const both = settle({
      care: care({ cpamNotDue: true, mutualNotDue: true }),
    });
    assert.equal(both.settled, true);
    assert.equal(both.cpam.state, 'non_due');
    assert.equal(both.mutual.state, 'non_due');
    assert.equal(both.remainingAnnouncedCents, 3000);
    assert.equal(both.remainingConfirmedCents, 3000);
    assert.deepEqual(both.missing, []);
  });

  it('une part CPAM liée l’emporte sur « aucune part due »', () => {
    const result = settle({ care: care({ cpamNotDue: true }), cpam, mutual });
    assert.equal(result.cpam.state, 'annonce');
    assert.equal(result.canConfirmNoCpam, false);
  });

  it('le tiers payant l’emporte sur « aucune part CPAM due »', () => {
    const act: CpamReferenceAct = {
      date: '2026-03-12',
      natureCodes: 'G',
      paidCents: 3000,
      settledCents: 2100,
      settledDate: '2026-03-14',
      beneficiaryId: 'ben-1',
    };
    const result = settle({
      care: care({ amountPaidCents: 900, cpamNotDue: true }),
      lines: [{ ...paymentLine, amountCents: 900 }],
      referenceActs: [act],
      mutual,
      transfers: [transfer('t2', ['mut-1'], '2026-03-22', 900)],
    });
    assert.equal(result.cpam.state, 'tiers_payant');
    assert.equal(result.canConfirmNoCpam, false);
    assert.equal(result.settled, true);
  });

  it('ne solde pas un soin dont le payé est inconnu', () => {
    const result = settle({
      care: care({ amountPaidCents: 0, status: 'cpam_annonce' }),
      cpam,
      mutual,
      transfers: [
        transfer('t1', ['cpam-1'], '2026-03-17', 2000),
        transfer('t2', ['mut-1'], '2026-03-22', 900),
      ],
      lines: [],
    });
    assert.equal(result.settled, false);
    assert.equal(result.remainingAnnouncedCents, null);
    assert.deepEqual(result.missing, ['Montant payé non renseigné']);
    assert.equal(result.paid.dateFromProof, false);
  });

  it('lit le tiers payant : CPAM réglée au praticien, pas de virement attendu', () => {
    const act: CpamReferenceAct = {
      date: '2026-03-12',
      natureCodes: 'G',
      paidCents: 3000,
      settledCents: 2100,
      settledDate: '2026-03-14',
      beneficiaryId: 'ben-1',
    };
    const restLine = { ...paymentLine, amountCents: 900 };
    const result = settle({
      care: care({ amountPaidCents: 900 }),
      lines: [restLine],
      referenceActs: [act],
      mutual,
      transfers: [transfer('t2', ['mut-1'], '2026-03-22', 900)],
    });
    assert.equal(result.cpam.state, 'tiers_payant');
    assert.equal(result.cpam.cents, 2100);
    assert.equal(result.cpam.announcedDate, '2026-03-14');
    assert.equal(result.paid.tiersPayant, act);
    assert.equal(result.remainingAnnouncedCents, 0);
    assert.equal(result.settled, true);
  });

  it('ignore un acte de référence d’un autre bénéficiaire', () => {
    const result = settle({
      care: care({ amountPaidCents: 900 }),
      lines: [{ ...paymentLine, amountCents: 900 }],
      referenceActs: [
        {
          date: '2026-03-12',
          natureCodes: 'G',
          paidCents: 3000,
          settledCents: 2100,
          beneficiaryId: 'ben-2',
        },
      ],
    });
    assert.equal(result.cpam.state, 'manquant');
  });

  it('une part CPAM nette nulle n’attend aucun virement', () => {
    const result = settle({
      care: care({ mutualNotDue: true }),
      cpam: { ...cpam, amountCents: 0 },
    });
    assert.equal(result.cpam.state, 'sans_virement');
    assert.equal(result.settled, true);
  });
});

describe('transferSentence', () => {
  it('signale un crédit groupé', () => {
    assert.equal(
      transferSentence(
        { date: '2026-03-17', cents: 4500, coveredCount: 2 },
        2000,
        '2026-03-12',
      ),
      `Virement reçu le 17/03 · crédit groupé de ${centsToEuroLabel(4500)}`,
    );
  });

  it('ajoute l’année si elle change', () => {
    assert.equal(
      transferSentence(
        { date: '2027-01-04', cents: 2000, coveredCount: 1 },
        2000,
        '2026-12-28',
      ),
      'Virement reçu le 04/01/2027',
    );
  });
});
