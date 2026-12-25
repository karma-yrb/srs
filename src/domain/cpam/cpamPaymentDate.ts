import { isCpamInsuredLotLine } from '@/domain/cpam/cpamLineRole';
import type { ExtractedLine, ProofBatch } from '@/types/preuve';
import type { CpamReimbursement } from '@/types/remboursement';
import {
  formatDisplayDate,
  isValidCalendarDate,
  toInputDate,
  toStorageDate,
} from '@/utils/date';

export const CPAM_PAYMENT_DATE_FIELD_LABEL =
  'Date du versement Ameli (JJ/MM/AAAA)';

export type DateInputParse =
  | { status: 'empty' }
  | { status: 'invalid' }
  | { status: 'ok'; iso: string };

/**
 * Préremplit uniquement depuis la date de versement.
 * Une date d’acte n’est jamais recopiée ici.
 */
export function cpamPaymentDateInputValue(
  paymentDate: string | undefined,
): string {
  return toInputDate(paymentDate);
}

/** Contrôle JJ/MM/AAAA (ou ISO) : vide, invalide, ou date calendaire. */
export function parseDateInput(value: string | undefined): DateInputParse {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) {
    return { status: 'empty' };
  }
  if (!isValidCalendarDate(trimmed)) {
    return { status: 'invalid' };
  }
  return { status: 'ok', iso: toStorageDate(trimmed) };
}

export function cpamPaymentDateRequired(
  line: Pick<
    ExtractedLine,
    'proofType' | 'section' | 'role' | 'label'
  >,
): boolean {
  return isCpamInsuredLotLine(line);
}

/**
 * Autres lignes du même lot Ameli : même import, même date de versement
 * d’origine. Sans date (relevé incomplet), les autres lignes encore sans
 * date de versement du même import.
 */
export function cpamLotSiblingLines(
  line: ExtractedLine,
  allLines: ExtractedLine[],
): ExtractedLine[] {
  if (line.proofType !== 'releve_cpam') {
    return [];
  }
  return allLines.filter((item) => {
    if (item.id === line.id) {
      return false;
    }
    if (item.batchId !== line.batchId) {
      return false;
    }
    if (item.proofType !== 'releve_cpam') {
      return false;
    }
    if (item.validationStatus === 'ignoree') {
      return false;
    }
    if (!isCpamInsuredLotLine(item)) {
      return false;
    }
    if (line.paymentDate) {
      return item.paymentDate === line.paymentDate;
    }
    return !item.paymentDate;
  });
}

export function cpamLotPaymentDatePrompt(input: {
  previousPaymentDate?: string;
  nextPaymentDate: string;
  siblingCount: number;
}): { title: string; message: string } {
  const nextLabel = formatDisplayDate(input.nextPaymentDate);
  const previousLabel = input.previousPaymentDate
    ? formatDisplayDate(input.previousPaymentDate)
    : 'vide';
  const others =
    input.siblingCount > 1
      ? `${input.siblingCount} autres lignes`
      : 'l’autre ligne';
  return {
    title: 'Appliquer au lot ?',
    message: `La date du versement Ameli passe de ${previousLabel} à ${nextLabel}. ${others} du même lot peuvent recevoir la même date. Le rapprochement bancaire et le détail par acte utiliseront la date corrigée.`,
  };
}

export type CpamLotPaymentDateState = {
  lines: ExtractedLine[];
  batches: ProofBatch[];
  cpamReimbursements: CpamReimbursement[];
};

/**
 * Applique une date de versement corrigée à la ligne et, si demandé,
 * aux sœurs du lot, au total annoncé et aux remboursements déjà créés.
 */
export function applyCpamLotPaymentDate(input: {
  sourceLine: ExtractedLine;
  nextPaymentDate: string;
  applyToLot: boolean;
  lines: ExtractedLine[];
  batches: ProofBatch[];
  cpamReimbursements: CpamReimbursement[];
}): CpamLotPaymentDateState {
  const previous = input.sourceLine.paymentDate;
  const targets = input.applyToLot
    ? [input.sourceLine, ...cpamLotSiblingLines(input.sourceLine, input.lines)]
    : [input.sourceLine];
  const targetIds = new Set(targets.map((line) => line.id));
  const careIds = new Set(
    input.lines
      .filter((line) => targetIds.has(line.id) && line.careExpenseId)
      .map((line) => line.careExpenseId as string),
  );

  return {
    lines: input.lines.map((line) =>
      targetIds.has(line.id)
        ? { ...line, paymentDate: input.nextPaymentDate }
        : line,
    ),
    batches: input.batches.map((batch) => {
      if (batch.id !== input.sourceLine.batchId || !batch.paymentTotals) {
        return batch;
      }
      if (!previous) {
        return batch;
      }
      return {
        ...batch,
        paymentTotals: batch.paymentTotals.map((total) =>
          total.date === previous
            ? { ...total, date: input.nextPaymentDate }
            : total,
        ),
      };
    }),
    cpamReimbursements: input.cpamReimbursements.map((item) =>
      careIds.has(item.careExpenseId)
        ? { ...item, paymentDate: input.nextPaymentDate }
        : item,
    ),
  };
}
