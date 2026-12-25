/**
 * Éclatement humain d’un lot mutuelle « Plusieurs soins ».
 * L’import Excel reste une ligne = un remboursement. Le détail n’est
 * appliqué qu’après saisie, si la somme égale le montant du lot.
 */

import {
  isMutualLotCare,
  isMutualLotParent,
  isZeroMutualLotCare,
} from '@/domain/mutuelle/mutualLotFields';
import { parseDateInput } from '@/domain/cpam/cpamPaymentDate';
import type { CreateIdFn } from '@/domain/preuves/proofSideEffects';
import type { ExtractedLine } from '@/types/preuve';
import type {
  BankTransfer,
  CareExpense,
  MutualReimbursement,
} from '@/types/remboursement';
import { euroInputToCents } from '@/utils/money';
import { normalizeSearchText } from '@/utils/text';

export type MutualLotSplitPartInput = {
  date: string;
  amount: string;
  label: string;
};

export type MutualLotSplitPart = {
  date: string;
  amountCents: number;
  label: string;
};

export type MutualLotSplitParseResult =
  | { ok: true; parts: MutualLotSplitPart[] }
  | { ok: false; message: string };

export type MutualLotSplitState = {
  lines: ExtractedLine[];
  careExpenses: CareExpense[];
  mutualReimbursements: MutualReimbursement[];
  bankTransfers: BankTransfer[];
};

const PLUSIEURS_SOINS = 'plusieurssoins';

export function isPlusieursSoinsLabel(label: string | undefined): boolean {
  return normalizeSearchText(label ?? '', 'compact') === PLUSIEURS_SOINS;
}

/** Lot encore entier, validé, rattachable à un détail saisi. */
export function canSplitMutualLotLine(line: ExtractedLine): boolean {
  if (line.proofType !== 'releve_mutuelle') {
    return false;
  }
  if (line.mutualLotRole) {
    return false;
  }
  if (
    line.validationStatus === 'a_valider' ||
    line.validationStatus === 'ignoree'
  ) {
    return false;
  }
  if (line.amountCents == null || line.amountCents <= 0) {
    return false;
  }
  return isPlusieursSoinsLabel(line.label);
}

export function parseMutualLotSplitParts(
  rows: MutualLotSplitPartInput[],
  lotAmountCents: number,
): MutualLotSplitParseResult {
  const filled = rows.filter(
    (row) => row.date.trim() || row.amount.trim() || row.label.trim(),
  );
  if (filled.length < 2) {
    return {
      ok: false,
      message:
        'Saisissez au moins deux soins. Sans détail, le lot reste un seul remboursement.',
    };
  }

  const parts: MutualLotSplitPart[] = [];
  for (const [index, row] of filled.entries()) {
    const n = index + 1;
    const date = parseDateInput(row.date);
    if (date.status === 'empty') {
      return { ok: false, message: `Soin ${n} : saisissez la date des soins.` };
    }
    if (date.status === 'invalid') {
      return {
        ok: false,
        message: `Soin ${n} : date des soins invalide (JJ/MM/AAAA).`,
      };
    }
    const amountCents = euroInputToCents(row.amount);
    if (amountCents == null || amountCents < 0) {
      return {
        ok: false,
        message: `Soin ${n} : saisissez le montant mutuelle, y compris 0,00.`,
      };
    }
    const label = row.label.trim();
    if (!label) {
      return { ok: false, message: `Soin ${n} : saisissez l’intitulé.` };
    }
    parts.push({ date: date.iso, amountCents, label });
  }

  const sum = parts.reduce((total, part) => total + part.amountCents, 0);
  if (sum !== lotAmountCents) {
    return {
      ok: false,
      message: `La somme des montants mutuelle (${formatCents(sum)}) doit égaler le montant du lot (${formatCents(lotAmountCents)}). L’éclatement est refusé.`,
    };
  }

  return { ok: true, parts };
}

function formatCents(cents: number): string {
  return `${(cents / 100).toFixed(2).replace('.', ',')} €`;
}

function stripReimbursementLinks(
  transfers: BankTransfer[],
  removedIds: Set<string>,
): BankTransfer[] {
  if (removedIds.size === 0) {
    return transfers;
  }
  return transfers.map((transfer) => ({
    ...transfer,
    linkedReimbursementIds: transfer.linkedReimbursementIds.filter(
      (id) => !removedIds.has(id),
    ),
  }));
}

/**
 * Transforme le lot en parent + un soin par ligne.
 * Date du virement et référence restent celles du lot.
 * Si le lot était déjà rattaché, ce lien est retiré : le rattachement
 * se fait ensuite par soin.
 */
export function applyMutualLotSplit(input: {
  parent: ExtractedLine;
  parts: MutualLotSplitPart[];
  state: MutualLotSplitState;
  createId: CreateIdFn;
}): MutualLotSplitState | { error: string } {
  const { parent, parts } = input;
  if (!canSplitMutualLotLine(parent)) {
    return { error: 'Ce remboursement ne peut pas être éclaté.' };
  }
  const lotAmountCents = parent.amountCents ?? 0;
  if (parts.length < 2) {
    return {
      error:
        'Saisissez au moins deux soins. Sans détail, le lot reste un seul remboursement.',
    };
  }
  const sum = parts.reduce((total, part) => total + part.amountCents, 0);
  if (sum !== lotAmountCents) {
    return {
      error: `La somme des montants mutuelle (${formatCents(sum)}) doit égaler le montant du lot (${formatCents(lotAmountCents)}). L’éclatement est refusé.`,
    };
  }
  const parsed = { parts };

  const lotId = parent.id;
  const parentCareId = parent.careExpenseId;
  const removedMutualIds = new Set(
    input.state.mutualReimbursements
      .filter(
        (item) =>
          parentCareId != null &&
          item.careExpenseId === parentCareId &&
          (item.reference === parent.reference ||
            item.amountCents === parent.amountCents),
      )
      .map((item) => item.id),
  );

  const nextParent: ExtractedLine = {
    ...parent,
    careExpenseId: undefined,
    validationStatus: 'classee',
    mutualLotId: lotId,
    mutualLotRole: 'parent',
  };

  const children: ExtractedLine[] = parsed.parts.map((part) => ({
    id: input.createId('line'),
    batchId: parent.batchId,
    proofType: 'releve_mutuelle',
    date: part.date,
    paymentDate: parent.paymentDate,
    amountCents: part.amountCents,
    label: part.label,
    reference: parent.reference,
    beneficiaryId: parent.beneficiaryId,
    confidence: parent.confidence,
    ocrSource: parent.ocrSource,
    validationStatus: part.amountCents <= 0 ? 'classee' : 'a_classer',
    mutualLotId: lotId,
    mutualLotRole: 'care',
  }));

  return {
    lines: [
      ...children,
      ...input.state.lines.map((line) =>
        line.id === parent.id ? nextParent : line,
      ),
    ],
    careExpenses: input.state.careExpenses,
    mutualReimbursements: input.state.mutualReimbursements.filter(
      (item) => !removedMutualIds.has(item.id),
    ),
    bankTransfers: stripReimbursementLinks(
      input.state.bankTransfers,
      removedMutualIds,
    ),
  };
}

export function mutualLotChildren(
  lotId: string,
  lines: ExtractedLine[],
): ExtractedLine[] {
  return lines
    .filter((line) => isMutualLotCare(line) && line.mutualLotId === lotId)
    .sort((a, b) => {
      const dateCmp = (a.date ?? '').localeCompare(b.date ?? '');
      if (dateCmp !== 0) {
        return dateCmp;
      }
      return (a.amountCents ?? 0) - (b.amountCents ?? 0);
    });
}

/** File à classer : pas le parent, pas les soins à 0,00 €. */
export function isHiddenFromClassifyQueue(line: ExtractedLine): boolean {
  return isMutualLotParent(line) || isZeroMutualLotCare(line);
}

/** Preuves enregistrées : les soins du lot se lisent dans le détail du lot. */
export function isHiddenFromRegisteredProofs(line: ExtractedLine): boolean {
  return isMutualLotCare(line);
}

export function nextClassifyCareAfterSplit(
  lotId: string,
  lines: ExtractedLine[],
): ExtractedLine | undefined {
  return mutualLotChildren(lotId, lines).find(
    (line) =>
      line.validationStatus === 'a_classer' && (line.amountCents ?? 0) > 0,
  );
}
