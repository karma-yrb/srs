import { initialCareStatusFromLines } from '@/domain/soin/carePaidFromProof';
import type { ExtractedLine, ProofBatch } from '@/types/preuve';
import type {
  BankTransfer,
  CareExpense,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';

/** Preuves hors dépenses engagées : relevés CPAM / mutuelle et virements. */
const NON_EXPENSE_PROOF_TYPES = new Set([
  'releve_cpam',
  'releve_mutuelle',
  'virement_banque',
]);

export type PurgeExceptExpensesInput = {
  careExpenses: CareExpense[];
  cpamReimbursements: CpamReimbursement[];
  mutualReimbursements: MutualReimbursement[];
  bankTransfers: BankTransfer[];
  batches: ProofBatch[];
  lines: ExtractedLine[];
};

export type PurgeExceptExpensesResult = {
  careExpenses: CareExpense[];
  cpamReimbursements: CpamReimbursement[];
  mutualReimbursements: MutualReimbursement[];
  bankTransfers: BankTransfer[];
  batches: ProofBatch[];
  lines: ExtractedLine[];
};

export function isNonExpenseProofType(
  proofType: ExtractedLine['proofType'] | ProofBatch['proofType'],
): boolean {
  return NON_EXPENSE_PROOF_TYPES.has(proofType);
}

function hasPaidAmount(care: CareExpense): boolean {
  return (
    typeof care.amountPaidCents === 'number' &&
    Number.isFinite(care.amountPaidCents) &&
    care.amountPaidCents !== 0
  );
}

function hasLinkedPaymentProof(
  care: CareExpense,
  lines: ExtractedLine[],
): boolean {
  return lines.some(
    (line) =>
      line.proofType === 'paiement_soin' && line.careExpenseId === care.id,
  );
}

/**
 * Paiement d’étape 1 : montant payé renseigné et non nul,
 * ou preuve `paiement_soin` encore liée (même sans montant).
 */
export function careHasStep1Payment(
  care: CareExpense,
  lines: ExtractedLine[],
): boolean {
  return hasPaidAmount(care) || hasLinkedPaymentProof(care, lines);
}

/** Vrai s’il reste des remboursements, virements ou preuves hors dépenses. */
export function hasDataOutsideExpenses(
  input: Pick<
    PurgeExceptExpensesInput,
    | 'cpamReimbursements'
    | 'mutualReimbursements'
    | 'bankTransfers'
    | 'batches'
    | 'lines'
  >,
): boolean {
  return (
    input.cpamReimbursements.length > 0 ||
    input.mutualReimbursements.length > 0 ||
    input.bankTransfers.length > 0 ||
    input.lines.some((line) => isNonExpenseProofType(line.proofType)) ||
    input.batches.some((batch) => isNonExpenseProofType(batch.proofType))
  );
}

/**
 * La purge peut encore agir : données hors dépenses, ou soin
 * sans paiement d’étape 1 (reste d’une purge précédente).
 */
export function canPurgeExceptExpenses(
  input: PurgeExceptExpensesInput,
): boolean {
  return (
    hasDataOutsideExpenses(input) ||
    input.careExpenses.some((care) => !careHasStep1Payment(care, input.lines))
  );
}

/**
 * Retire CPAM, mutuelle, virements et leurs preuves.
 * Garde seulement les soins avec un paiement d’étape 1
 * (montant payé non nul, ou preuve de paiement encore liée).
 * Conserve les preuves de paiement et leurs lots.
 * Recalcule le statut du soin à partir du montant payé et des paiements restants.
 */
export function purgeExceptExpenses(
  input: PurgeExceptExpensesInput,
): PurgeExceptExpensesResult {
  const lines = input.lines.filter(
    (line) => !isNonExpenseProofType(line.proofType),
  );
  const keptBatchIds = new Set(lines.map((line) => line.batchId));
  const batches = input.batches.filter(
    (batch) =>
      !isNonExpenseProofType(batch.proofType) && keptBatchIds.has(batch.id),
  );

  const careExpenses = input.careExpenses
    .filter((care) => careHasStep1Payment(care, lines))
    .map((care) => ({
      ...care,
      status: initialCareStatusFromLines(
        lines.filter((line) => line.careExpenseId === care.id),
        care.amountPaidCents,
      ),
    }));

  return {
    careExpenses,
    cpamReimbursements: [],
    mutualReimbursements: [],
    bankTransfers: [],
    batches,
    lines,
  };
}
