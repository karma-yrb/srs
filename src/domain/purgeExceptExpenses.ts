import { initialCareStatusFromLines } from '@/domain/carePaidFromProof';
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
 * Retire CPAM, mutuelle, virements et leurs preuves.
 * Conserve les dépenses, et les preuves de paiement (type / lien soin).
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

  const careExpenses = input.careExpenses.map((care) => ({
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
