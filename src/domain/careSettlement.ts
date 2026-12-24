/**
 * Lecture « soldé ou non » d’un soin, en cases indépendantes :
 * payé, part CPAM (annoncée / virée), part mutuelle (annoncée / virée),
 * reste à charge annoncé et confirmé, et ce qui manque.
 *
 * Ne modifie aucune donnée : le statut linéaire du soin reste stocké tel quel,
 * il n’entre pas dans ce calcul.
 */

import type { CpamReferenceAct, ExtractedLine } from '@/types/preuve';
import type {
  BankTransfer,
  CareExpense,
  CareReconciliation,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';
import { formatDayMonth, toStorageDate } from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';

/**
 * - `manquant` : aucune part enregistrée ;
 * - `annonce` : part annoncée, virement non lié ;
 * - `recu` : virement lié ;
 * - `sans_virement` : part annoncée à 0 € ou moins (retenues) : rien à virer ;
 * - `tiers_payant` (CPAM) : réglée au praticien, pas de virement attendu ;
 * - `non_due` (CPAM ou mutuelle) : l’utilisateur a confirmé qu’aucune part n’est due.
 */
export type SettlementPartState =
  | 'manquant'
  | 'annonce'
  | 'recu'
  | 'sans_virement'
  | 'tiers_payant'
  | 'non_due';

export type SettlementTransfer = {
  date: string;
  /** Montant du crédit bancaire (peut regrouper plusieurs parts). */
  cents: number;
  /** Nombre de remboursements couverts par ce crédit. */
  coveredCount: number;
};

export type SettlementPart = {
  state: SettlementPartState;
  /** Date de versement annoncée (Ameli) ou date du virement annoncé (mutuelle). */
  announcedDate?: string;
  cents?: number;
  transfer?: SettlementTransfer;
  /** Statut « reçu » saisi à la main sans virement lié : non confirmé. */
  markedReceivedWithoutTransfer?: boolean;
};

export type SettlementPaid = {
  known: boolean;
  /** Date de l’opération de paiement (preuve liée), sinon date du soin. */
  date?: string;
  /** Vrai si la date vient d’une preuve de paiement liée. */
  dateFromProof: boolean;
  cents?: number;
  /** Acte réglé par la CPAM au praticien (tiers payant). */
  tiersPayant?: CpamReferenceAct;
};

export type CareSettlement = {
  paid: SettlementPaid;
  cpam: SettlementPart;
  mutual: SettlementPart;
  /** Payé − parts annoncées. `null` si le payé est inconnu. */
  remainingAnnouncedCents: number | null;
  /** Payé − parts dont le virement est lié. `null` si le payé est inconnu. */
  remainingConfirmedCents: number | null;
  missing: string[];
  settled: boolean;
  /** La confirmation « aucune part mutuelle due » a un sens pour ce soin. */
  canConfirmNoMutual: boolean;
  /** La confirmation « aucune part CPAM due » a un sens pour ce soin. */
  canConfirmNoCpam: boolean;
};

/** Rapprochement d’un soin, avec sa lecture de solde. */
export type CareReading = CareReconciliation & { settlement: CareSettlement };

function paymentLineFor(
  care: CareExpense,
  lines: ExtractedLine[],
): ExtractedLine | undefined {
  return lines
    .filter(
      (line) =>
        line.careExpenseId === care.id &&
        line.proofType === 'paiement_soin' &&
        line.amountCents != null &&
        line.amountCents > 0 &&
        line.validationStatus !== 'ignoree',
    )
    .sort((a, b) => (b.amountCents ?? 0) - (a.amountCents ?? 0))[0];
}

/**
 * Acte « réglé au destinataire » qui correspond au soin :
 * même référence CPAM, ou même jour et montant payé = reste ou total de l’acte.
 */
export function findTiersPayantAct(input: {
  care: CareExpense;
  paymentLine?: ExtractedLine;
  referenceActs: CpamReferenceAct[];
}): CpamReferenceAct | undefined {
  const { care, paymentLine } = input;
  const paid = care.amountPaidCents;
  const days = new Set(
    [care.careDate, paymentLine?.date]
      .filter((value): value is string => Boolean(value))
      .map((value) => toStorageDate(value)),
  );
  const candidates = input.referenceActs.filter(
    (act) =>
      act.settledCents > 0 &&
      (!act.beneficiaryId || act.beneficiaryId === care.beneficiaryId),
  );
  const reference = paymentLine?.reference?.trim();
  if (reference) {
    const byRef = candidates.find(
      (act) => act.reference?.trim() === reference,
    );
    if (byRef) {
      return byRef;
    }
  }
  if (paid <= 0) {
    return undefined;
  }
  return candidates.find(
    (act) =>
      days.has(toStorageDate(act.date)) &&
      (paid === act.paidCents - act.settledCents || paid === act.paidCents),
  );
}

function transferFor(
  reimbursementId: string,
  transfers: BankTransfer[],
): SettlementTransfer | undefined {
  const linked = transfers
    .filter((transfer) => transfer.linkedReimbursementIds.includes(reimbursementId))
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))[0];
  if (!linked) {
    return undefined;
  }
  return {
    date: linked.receivedAt,
    cents: linked.amountCents,
    coveredCount: linked.linkedReimbursementIds.length,
  };
}

function announcedPart(
  item: CpamReimbursement | MutualReimbursement | undefined,
  transfers: BankTransfer[],
): SettlementPart {
  if (!item || item.status === 'absent') {
    return { state: 'manquant' };
  }
  const transfer = transferFor(item.id, transfers);
  const base = {
    announcedDate: item.paymentDate,
    cents: item.amountCents,
  };
  if (transfer) {
    return { ...base, state: 'recu', transfer };
  }
  if (item.amountCents <= 0) {
    return { ...base, state: 'sans_virement' };
  }
  return {
    ...base,
    state: 'annonce',
    ...(item.status === 'recu' || item.status === 'partiel'
      ? { markedReceivedWithoutTransfer: true }
      : {}),
  };
}

function isPartDone(part: SettlementPart): boolean {
  return (
    part.state === 'recu' ||
    part.state === 'sans_virement' ||
    part.state === 'tiers_payant' ||
    part.state === 'non_due'
  );
}

function positive(cents: number | undefined): number {
  return cents != null && cents > 0 ? cents : 0;
}

export function computeCareSettlement(input: {
  reconciliation: CareReconciliation;
  lines: ExtractedLine[];
  referenceActs: CpamReferenceAct[];
}): CareSettlement {
  const { careExpense: care, cpam, mutual, linkedTransfers } =
    input.reconciliation;
  const paymentLine = paymentLineFor(care, input.lines);
  const paidKnown = care.amountPaidCents > 0;

  const cpamPart = announcedPart(cpam, linkedTransfers);
  const tiersPayant =
    cpamPart.state === 'manquant'
      ? findTiersPayantAct({
          care,
          paymentLine,
          referenceActs: input.referenceActs,
        })
      : undefined;

  const paid: SettlementPaid = {
    known: paidKnown,
    date: paymentLine?.date ?? care.careDate,
    dateFromProof: Boolean(paymentLine?.date),
    ...(paidKnown ? { cents: care.amountPaidCents } : {}),
    ...(tiersPayant ? { tiersPayant } : {}),
  };

  const cpamKnown: SettlementPart = tiersPayant
    ? {
        state: 'tiers_payant',
        announcedDate: tiersPayant.settledDate ?? tiersPayant.date,
        cents: tiersPayant.settledCents,
      }
    : cpamPart;
  const cpamResult: SettlementPart =
    cpamKnown.state === 'manquant' && care.cpamNotDue
      ? { state: 'non_due' }
      : cpamKnown;

  const mutualAnnounced = announcedPart(mutual, linkedTransfers);
  const mutualResult: SettlementPart =
    mutualAnnounced.state === 'manquant' && care.mutualNotDue
      ? { state: 'non_due' }
      : mutualAnnounced;

  let remainingAnnouncedCents: number | null = null;
  let remainingConfirmedCents: number | null = null;
  if (paidKnown) {
    // En tiers payant, le payé saisi est souvent le reste après la part CPAM :
    // on ne la retire que si le payé couvre l’acte entier.
    const tiersDeduction =
      tiersPayant && care.amountPaidCents >= tiersPayant.paidCents
        ? tiersPayant.settledCents
        : 0;
    const cpamAnnounced = tiersPayant
      ? tiersDeduction
      : cpamResult.state === 'annonce' || cpamResult.state === 'recu'
        ? positive(cpamResult.cents)
        : 0;
    const cpamConfirmed = tiersPayant
      ? tiersDeduction
      : cpamResult.state === 'recu'
        ? positive(cpamResult.cents)
        : 0;
    const mutualAnnouncedCents =
      mutualResult.state === 'annonce' || mutualResult.state === 'recu'
        ? positive(mutualResult.cents)
        : 0;
    const mutualConfirmedCents =
      mutualResult.state === 'recu' ? positive(mutualResult.cents) : 0;
    remainingAnnouncedCents = Math.max(
      0,
      care.amountPaidCents - cpamAnnounced - mutualAnnouncedCents,
    );
    remainingConfirmedCents = Math.max(
      0,
      care.amountPaidCents - cpamConfirmed - mutualConfirmedCents,
    );
  }

  const missing: string[] = [];
  if (!paidKnown) {
    missing.push('Montant payé non renseigné');
  }
  if (cpamResult.state === 'manquant') {
    missing.push(
      'Remboursement CPAM non annoncé (relevé Ameli), ou aucune part due à confirmer',
    );
  } else if (cpamResult.state === 'annonce') {
    missing.push(
      `Virement CPAM de ${centsToEuroLabel(cpamResult.cents ?? 0)} non reçu${
        cpamResult.markedReceivedWithoutTransfer
          ? ' (marqué reçu, aucun virement lié)'
          : ''
      }`,
    );
  }
  if (mutualResult.state === 'manquant') {
    missing.push(
      'Remboursement mutuelle non annoncé, ou aucune part due à confirmer',
    );
  } else if (mutualResult.state === 'annonce') {
    missing.push(
      `Virement mutuelle de ${centsToEuroLabel(mutualResult.cents ?? 0)} non reçu${
        mutualResult.markedReceivedWithoutTransfer
          ? ' (marqué reçu, aucun virement lié)'
          : ''
      }`,
    );
  }

  return {
    paid,
    cpam: cpamResult,
    mutual: mutualResult,
    remainingAnnouncedCents,
    remainingConfirmedCents,
    missing,
    settled: paidKnown && isPartDone(cpamResult) && isPartDone(mutualResult),
    canConfirmNoMutual:
      mutualAnnounced.state === 'manquant' && !care.mutualNotDue,
    canConfirmNoCpam: cpamKnown.state === 'manquant' && !care.cpamNotDue,
  };
}

const CPAM_SHORT: Record<SettlementPartState, string> = {
  manquant: 'CPAM manquante',
  annonce: 'CPAM annoncée',
  recu: 'CPAM reçue',
  sans_virement: 'CPAM sans virement',
  tiers_payant: 'CPAM au praticien',
  non_due: 'CPAM non due',
};

const MUTUAL_SHORT: Record<SettlementPartState, string> = {
  manquant: 'Mutuelle manquante',
  annonce: 'Mutuelle annoncée',
  recu: 'Mutuelle reçue',
  sans_virement: 'Mutuelle sans virement',
  tiers_payant: 'Mutuelle au praticien',
  non_due: 'Sans mutuelle',
};

/** Cases courtes pour une carte de liste : payé · CPAM · mutuelle. */
export function settlementFlags(settlement: CareSettlement): string[] {
  return [
    settlement.paid.known ? 'Payé' : 'Payé manquant',
    CPAM_SHORT[settlement.cpam.state],
    MUTUAL_SHORT[settlement.mutual.state],
  ];
}

export function settlementBadge(settlement: CareSettlement): string {
  if (settlement.settled) {
    return 'Soldé';
  }
  const count = settlement.missing.length;
  return count === 1 ? '1 manque' : `${count} manques`;
}

/** Phrase de virement : « reçu le 17/03 », avec le total s’il est groupé. */
export function transferSentence(
  transfer: SettlementTransfer,
  partCents: number | undefined,
  referenceDate?: string,
): string {
  const day = formatDayMonth(transfer.date, referenceDate);
  const grouped =
    transfer.coveredCount > 1 || (partCents != null && transfer.cents !== partCents);
  return grouped
    ? `Virement reçu le ${day} · crédit groupé de ${centsToEuroLabel(transfer.cents)}`
    : `Virement reçu le ${day}`;
}
