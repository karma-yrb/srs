/**
 * Effets métier purs lors du rattachement d’une preuve à un soin :
 * statut / montant payé, créations CPAM / mutuelle / virement.
 * Pas de React — testable unitairement.
 */

import {
  paymentAmountCents,
  statusFromProofLine,
} from '@/domain/soin/carePaidFromProof';
import { advanceCareStatus, statusFromProofType } from '@/domain/soin/careStatus';
import {
  mergeAttachedCpamLines,
  previewCpamNetAmountCents,
} from '@/domain/cpam/cpamAttachedAmount';
import {
  isCpamDestinatairePayment,
  isCpamInformationLine,
} from '@/domain/cpam/cpamLineRole';
import { isCpamPreleveeRetenue } from '@/domain/cpam/cpamRetenueMatching';
import { mutuellePaymentMatchDate } from '@/domain/mutuelle/mutuelleDates';
import type { ExtractedLine } from '@/types/preuve';
import type {
  BankTransfer,
  CareExpense,
  CpamReimbursement,
  MutualReimbursement,
  ReimbursementStatus,
} from '@/types/remboursement';

export type ProofSideEffectState = {
  careExpenses: CareExpense[];
  cpamReimbursements: CpamReimbursement[];
  mutualReimbursements: MutualReimbursement[];
  bankTransfers: BankTransfer[];
};

export type CreateIdFn = (prefix: string) => string;

function defaultCreateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function patchCareForLine(
  care: CareExpense,
  line: ExtractedLine,
  careExpenseId: string,
): CareExpense {
  if (care.id !== careExpenseId) {
    return care;
  }
  const nextStatus = statusFromProofLine(line);
  const paidCents = paymentAmountCents(line);
  const nextNotes =
    line.proofType === 'paiement_soin' && line.reference
      ? care.notes?.includes(line.reference)
        ? care.notes
        : [care.notes, `Réf ${line.reference}`].filter(Boolean).join(' · ')
      : care.notes;
  return {
    ...care,
    status:
      nextStatus != null
        ? advanceCareStatus(care.status, nextStatus)
        : care.status,
    ...(paidCents != null ? { amountPaidCents: paidCents } : {}),
    ...(line.label && line.proofType === 'paiement_soin'
      ? { label: line.label }
      : {}),
    ...(nextNotes !== care.notes ? { notes: nextNotes } : {}),
  };
}

function upsertCpam(
  prev: CpamReimbursement[],
  line: ExtractedLine,
  careExpenseId: string,
  createId: CreateIdFn,
  attachedLines: ExtractedLine[],
): CpamReimbursement[] {
  if (line.proofType !== 'releve_cpam' || line.amountCents == null) {
    return prev;
  }
  // Pour information / retenue constatée / réglé au destinataire :
  // ce n’est pas un remboursement versé à l’assuré.
  if (isCpamInformationLine(line) || isCpamDestinatairePayment(line)) {
    return prev;
  }
  const existing = prev.find((item) => item.careExpenseId === careExpenseId);
  const summed =
    previewCpamNetAmountCents({
      careExpenseId,
      existingLines: attachedLines,
      attaching: [line],
      existingReimbursement: existing,
    }) ?? line.amountCents;
  const isRetenue = isCpamPreleveeRetenue(line);
  // Date de versement Ameli seulement : une ligne sans lot ne reprend pas
  // la date d’acte, pour ne pas confondre les deux dates.
  const paymentDate = line.paymentDate;
  if (existing) {
    return prev.map((item) =>
      item.id === existing.id
        ? {
            ...item,
            amountCents: summed,
            paymentDate: item.paymentDate ?? paymentDate,
            status:
              item.status === 'recu' || item.status === 'partiel'
                ? item.status
                : ('attendu' as ReimbursementStatus),
            reference: isRetenue
              ? (item.reference ?? line.reference)
              : (line.reference ?? item.reference),
          }
        : item,
    );
  }
  return [
    ...prev,
    {
      id: createId('cpam'),
      careExpenseId,
      amountCents: summed,
      paymentDate,
      status: 'attendu' as const,
      reference: line.reference,
    },
  ];
}

function upsertMutual(
  prev: MutualReimbursement[],
  line: ExtractedLine,
  careExpenseId: string,
  createId: CreateIdFn,
): MutualReimbursement[] {
  if (line.proofType !== 'releve_mutuelle' || line.amountCents == null) {
    return prev;
  }
  const existing = prev.find((item) => item.careExpenseId === careExpenseId);
  const paymentDate = mutuellePaymentMatchDate(line);
  if (existing) {
    return prev.map((item) =>
      item.id === existing.id
        ? {
            ...item,
            amountCents: line.amountCents ?? item.amountCents,
            paymentDate: paymentDate ?? item.paymentDate,
            status: 'attendu' as ReimbursementStatus,
            reference: line.reference ?? item.reference,
            ...(line.mutualLotId ? { mutualLotId: line.mutualLotId } : {}),
          }
        : item,
    );
  }
  return [
    ...prev,
    {
      id: createId('mut'),
      careExpenseId,
      insurerName: line.label ?? 'Mutuelle',
      amountCents: line.amountCents,
      paymentDate,
      status: 'attendu' as const,
      reference: line.reference,
      ...(line.mutualLotId ? { mutualLotId: line.mutualLotId } : {}),
    },
  ];
}

function applyBankTransfer(
  state: ProofSideEffectState,
  line: ExtractedLine,
  careExpenseId: string,
  createId: CreateIdFn,
): ProofSideEffectState {
  if (line.proofType !== 'virement_banque' || line.amountCents == null) {
    return state;
  }
  if (isCpamDestinatairePayment(line)) {
    return state;
  }

  const haystack = `${line.label ?? ''} ${line.reference ?? ''}`.toLowerCase();
  const source = line.bankSource
    ? line.bankSource
    : haystack.includes('mutuel')
    ? 'mutuelle'
    : haystack.includes('cpam')
      ? 'cpam'
      : 'inconnu';

  let careExpenses = state.careExpenses.map((care) =>
    care.id === careExpenseId
      ? {
          ...care,
          status: advanceCareStatus(
            care.status,
            statusFromProofType(line.proofType, source),
          ),
        }
      : care,
  );

  let cpamReimbursements = state.cpamReimbursements;
  let mutualReimbursements = state.mutualReimbursements;
  const linkedIds: string[] = [];

  if (source === 'cpam') {
    const cpam = cpamReimbursements.find(
      (item) => item.careExpenseId === careExpenseId,
    );
    if (cpam) {
      linkedIds.push(cpam.id);
      cpamReimbursements = cpamReimbursements.map((item) =>
        item.id === cpam.id ? { ...item, status: 'recu' } : item,
      );
    }
  }
  if (source === 'mutuelle') {
    const mutual = mutualReimbursements.find(
      (item) => item.careExpenseId === careExpenseId,
    );
    if (mutual) {
      linkedIds.push(mutual.id);
      mutualReimbursements = mutualReimbursements.map((item) =>
        item.id === mutual.id ? { ...item, status: 'recu' } : item,
      );
    }
  }

  const transfer: BankTransfer = {
    id: createId('bank'),
    receivedAt: line.date ?? new Date().toISOString().slice(0, 10),
    amountCents: line.amountCents,
    label: line.label ?? 'Virement',
    source,
    linkedReimbursementIds: linkedIds,
  };

  return {
    careExpenses,
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers: [transfer, ...state.bankTransfers],
  };
}

/**
 * Un virement peut regrouper plusieurs remboursements CPAM, ou plusieurs
 * remboursements mutuelle. Crée **un** virement lié à tous les ids encore
 * libres (anti multi-lien).
 */
export function applyGroupedBankTransfer(params: {
  line: ExtractedLine;
  reimbursementIds: string[];
  state: ProofSideEffectState;
  createId?: CreateIdFn;
}): ProofSideEffectState {
  const createId = params.createId ?? defaultCreateId;
  const { line } = params;
  if (line.proofType !== 'virement_banque' || line.amountCents == null) {
    return params.state;
  }
  if (isCpamDestinatairePayment(line)) {
    return params.state;
  }

  const alreadyLinked = new Set(
    params.state.bankTransfers.flatMap((item) => item.linkedReimbursementIds),
  );
  const wanted = [...new Set(params.reimbursementIds.filter(Boolean))].filter(
    (id) => !alreadyLinked.has(id),
  );
  const linkedCpam = params.state.cpamReimbursements.filter((item) =>
    wanted.includes(item.id),
  );
  const linkedMutual =
    linkedCpam.length > 0
      ? []
      : params.state.mutualReimbursements.filter((item) =>
          wanted.includes(item.id),
        );
  const source = linkedCpam.length > 0 ? 'cpam' : 'mutuelle';
  const linked = linkedCpam.length > 0 ? linkedCpam : linkedMutual;
  if (linked.length === 0) {
    return params.state;
  }
  const linkedIds = new Set(linked.map((item) => item.id));

  const careIds = new Set(linked.map((item) => item.careExpenseId));
  const careExpenses = params.state.careExpenses.map((care) =>
    careIds.has(care.id)
      ? {
          ...care,
          status: advanceCareStatus(
            care.status,
            statusFromProofType(line.proofType, source),
          ),
        }
      : care,
  );
  const cpamReimbursements = params.state.cpamReimbursements.map((item) =>
    linkedIds.has(item.id) ? { ...item, status: 'recu' as const } : item,
  );
  const mutualReimbursements = params.state.mutualReimbursements.map((item) =>
    linkedIds.has(item.id) ? { ...item, status: 'recu' as const } : item,
  );
  const transfer: BankTransfer = {
    id: createId('bank'),
    receivedAt: line.date ?? new Date().toISOString().slice(0, 10),
    amountCents: line.amountCents,
    label: line.label ?? 'Virement',
    source,
    linkedReimbursementIds: linked.map((item) => item.id),
  };

  return {
    careExpenses,
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers: [transfer, ...params.state.bankTransfers],
  };
}

/**
 * Applique les effets d’une preuve rattachée à un soin.
 * Retourne les slices mises à jour (immutables).
 */
export function applyProofSideEffects(params: {
  line: ExtractedLine;
  careExpenseId: string;
  state: ProofSideEffectState;
  createId?: CreateIdFn;
  /** Lignes déjà rattachées (ou du même lot de rattachement) pour sommer. */
  attachedLines?: ExtractedLine[];
}): ProofSideEffectState {
  const createId = params.createId ?? defaultCreateId;
  const { line, careExpenseId } = params;

  let next: ProofSideEffectState = {
    careExpenses: params.state.careExpenses.map((care) =>
      patchCareForLine(care, line, careExpenseId),
    ),
    cpamReimbursements: upsertCpam(
      params.state.cpamReimbursements,
      line,
      careExpenseId,
      createId,
      params.attachedLines ?? [],
    ),
    mutualReimbursements: upsertMutual(
      params.state.mutualReimbursements,
      line,
      careExpenseId,
      createId,
    ),
    bankTransfers: params.state.bankTransfers,
  };

  next = applyBankTransfer(next, line, careExpenseId, createId);
  return next;
}

/** Enchaîne plusieurs preuves (ex. sœurs même réf) sur le même soin. */
export function applyProofSideEffectsForLines(params: {
  lines: ExtractedLine[];
  careExpenseId: string;
  state: ProofSideEffectState;
  createId?: CreateIdFn;
  attachedLines?: ExtractedLine[];
}): ProofSideEffectState {
  let attached = mergeAttachedCpamLines({
    careExpenseId: params.careExpenseId,
    existingLines: params.attachedLines ?? [],
    attaching: [],
  });
  return params.lines.reduce((state, line) => {
    const nextState = applyProofSideEffects({
      line,
      careExpenseId: params.careExpenseId,
      state,
      createId: params.createId,
      attachedLines: attached,
    });
    attached = mergeAttachedCpamLines({
      careExpenseId: params.careExpenseId,
      existingLines: attached,
      attaching: [line],
    });
    return nextState;
  }, params.state);
}
