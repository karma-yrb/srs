/**
 * Montant CPAM d’un soin = somme explicite des lignes rattachées.
 * Les retenues négatives prélevées entrent dans la somme.
 * Un montant déjà enregistré n’est jamais réécrit au chargement :
 * le recalcul est une action explicite, seulement si les lignes sources
 * sont encore dans le snapshot.
 */

import {
  isCpamDestinatairePayment,
  isCpamInformationLine,
} from '@/domain/cpam/cpamLineRole';
import type { ExtractedLine } from '@/types/preuve';
import type { CpamReimbursement } from '@/types/remboursement';

export function lineCountsTowardCpamReimbursement(
  line: Pick<
    ExtractedLine,
    | 'proofType'
    | 'amountCents'
    | 'section'
    | 'role'
    | 'label'
    | 'validationStatus'
  >,
): boolean {
  if (line.proofType !== 'releve_cpam' || line.amountCents == null) {
    return false;
  }
  if (line.validationStatus === 'ignoree') {
    return false;
  }
  if (isCpamInformationLine(line) || isCpamDestinatairePayment(line)) {
    return false;
  }
  return true;
}

/** Lignes CPAM déjà rattachées à ce soin et qui entrent dans le montant. */
export function cpamSourceLinesForCare(
  careExpenseId: string,
  lines: ExtractedLine[],
): ExtractedLine[] {
  return lines.filter(
    (line) =>
      line.careExpenseId === careExpenseId &&
      lineCountsTowardCpamReimbursement(line),
  );
}

/**
 * Somme signée des lignes sources. `undefined` s’il n’y a aucune ligne
 * source (impossible de recalculer).
 */
export function sumCpamAttachedAmountCents(
  careExpenseId: string,
  lines: ExtractedLine[],
): number | undefined {
  const sources = cpamSourceLinesForCare(careExpenseId, lines);
  if (sources.length === 0) {
    return undefined;
  }
  return sources.reduce((sum, line) => sum + (line.amountCents ?? 0), 0);
}

export function withLineAttachedToCare(
  line: ExtractedLine,
  careExpenseId: string,
): ExtractedLine {
  return {
    ...line,
    careExpenseId,
    validationStatus:
      line.validationStatus === 'ignoree' ? line.validationStatus : 'classee',
  };
}

/** Fusionne les lignes déjà en snapshot avec celles qu’on rattache maintenant. */
export function mergeAttachedCpamLines(params: {
  careExpenseId: string;
  existingLines: ExtractedLine[];
  attaching: ExtractedLine[];
}): ExtractedLine[] {
  const attachingIds = new Set(params.attaching.map((line) => line.id));
  const merged = params.existingLines.map((line) =>
    attachingIds.has(line.id)
      ? withLineAttachedToCare(line, params.careExpenseId)
      : line,
  );
  for (const line of params.attaching) {
    if (!merged.some((item) => item.id === line.id)) {
      merged.push(withLineAttachedToCare(line, params.careExpenseId));
    }
  }
  return merged;
}

export type CpamAmountRecalcOffer = {
  storedAmountCents: number;
  summedAmountCents: number;
  sourceLineCount: number;
};

/**
 * Montant CPAM net d’un soin après rattachement d’une ou plusieurs lignes :
 * versements de l’acte moins les retenues rattachées.
 * Si le soin a déjà un montant CPAM enregistré sans ligne d’acte source en
 * snapshot et qu’on rattache uniquement des retenues négatives pas encore
 * liées à ce soin, on déduit ces retenues du montant existant.
 */
export function previewCpamNetAmountCents(input: {
  careExpenseId: string;
  existingLines: ExtractedLine[];
  attaching: ExtractedLine[];
  existingReimbursement?: Pick<CpamReimbursement, 'amountCents'>;
}): number | undefined {
  const merged = mergeAttachedCpamLines({
    careExpenseId: input.careExpenseId,
    existingLines: input.existingLines,
    attaching: input.attaching,
  });
  const sources = cpamSourceLinesForCare(input.careExpenseId, merged);
  if (sources.length === 0) {
    return undefined;
  }
  const hasPositiveSource = sources.some((line) => (line.amountCents ?? 0) > 0);
  if (hasPositiveSource || !input.existingReimbursement || input.existingReimbursement.amountCents <= 0) {
    return sources.reduce((sum, line) => sum + (line.amountCents ?? 0), 0);
  }
  const alreadyLinkedIds = new Set(
    input.existingLines
      .filter((line) => line.careExpenseId === input.careExpenseId)
      .map((line) => line.id),
  );
  const newLines = input.attaching.filter(
    (line) =>
      !alreadyLinkedIds.has(line.id) &&
      lineCountsTowardCpamReimbursement(line),
  );
  if (newLines.length === 0) {
    return input.existingReimbursement.amountCents;
  }
  const delta = newLines.reduce((sum, line) => sum + (line.amountCents ?? 0), 0);
  return input.existingReimbursement.amountCents + delta;
}

/**
 * Propose un recalcul seulement si les lignes sources sont encore là
 * et que leur somme diffère du montant déjà enregistré.
 * Ne s’applique pas tout seul au chargement.
 */
export function cpamAmountRecalcOffer(input: {
  reimbursement: CpamReimbursement;
  lines: ExtractedLine[];
}): CpamAmountRecalcOffer | null {
  const sources = cpamSourceLinesForCare(
    input.reimbursement.careExpenseId,
    input.lines,
  );
  if (sources.length === 0) {
    return null;
  }
  const hasPositiveSource = sources.some((line) => (line.amountCents ?? 0) > 0);
  if (!hasPositiveSource && input.reimbursement.amountCents > 0) {
    return null;
  }
  const summedAmountCents = sources.reduce(
    (sum, line) => sum + (line.amountCents ?? 0),
    0,
  );
  if (summedAmountCents === input.reimbursement.amountCents) {
    return null;
  }
  return {
    storedAmountCents: input.reimbursement.amountCents,
    summedAmountCents,
    sourceLineCount: sources.length,
  };
}

export function applyCpamAmountRecalc(input: {
  reimbursement: CpamReimbursement;
  lines: ExtractedLine[];
}): CpamReimbursement {
  const summed = sumCpamAttachedAmountCents(
    input.reimbursement.careExpenseId,
    input.lines,
  );
  if (summed == null) {
    return input.reimbursement;
  }
  return {
    ...input.reimbursement,
    amountCents: summed,
  };
}
