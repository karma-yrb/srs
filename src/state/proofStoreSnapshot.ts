import {
  sampleBankTransfers,
  sampleBeneficiaries,
  sampleCareExpenses,
  sampleCpamReimbursements,
  sampleMutualReimbursements,
  sampleTagVocabulary,
} from '@/data/sample';
import {
  backfillCareExpensesFromPayments,
  relinkOrphanPaymentLines,
} from '@/domain/soin/carePaidFromProof';
import { backfillCareCategories } from '@/domain/soin/careExpenseCategory';
import { resolveTagLabels } from '@/domain/soin/careTags';
import {
  buildSnapshot,
  isAppSnapshot,
  loadLocalSnapshot,
  SNAPSHOT_STORAGE_KEY,
  type AppSnapshot,
} from '@/lib/snapshot';
import { createDefaultSnapshotFromSamples } from '@/lib/snapshotRemote';
import { loadJson } from '@/utils/persist';

export function createId(prefix: string): string {
  const uuid =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${uuid}`;
}

export function createSampleSnapshot(): AppSnapshot {
  return createDefaultSnapshotFromSamples({
    beneficiaries: sampleBeneficiaries,
    activeBeneficiaryId: sampleBeneficiaries[0]?.id ?? 'ben-1',
    careExpenses: sampleCareExpenses,
    cpamReimbursements: sampleCpamReimbursements,
    mutualReimbursements: sampleMutualReimbursements,
    bankTransfers: sampleBankTransfers,
    tagVocabulary: sampleTagVocabulary,
  });
}

export function healSnapshotAmounts(snapshot: AppSnapshot): AppSnapshot {
  const relinked = relinkOrphanPaymentLines(
    snapshot.careExpenses,
    snapshot.lines,
  );
  const healedAmounts = backfillCareExpensesFromPayments(
    snapshot.careExpenses,
    relinked.lines,
  );
  const vocabulary = snapshot.tagVocabulary ?? [];
  const healedCategories = backfillCareCategories({
    cares: healedAmounts.cares,
    lines: relinked.lines,
    resolveTagLabels: (tagIds) => resolveTagLabels(vocabulary, tagIds),
  });
  if (
    !healedAmounts.changed &&
    !relinked.changed &&
    !healedCategories.changed
  ) {
    return snapshot;
  }
  return {
    ...snapshot,
    careExpenses: healedCategories.cares,
    lines: relinked.lines,
  };
}

export function resolveInitialSnapshot(): AppSnapshot {
  const stored = loadJson<unknown>(SNAPSHOT_STORAGE_KEY, null);
  const local = loadLocalSnapshot();
  if (local && local.beneficiaries.length > 0) {
    // Snapshot déjà persisté : le garder tel quel, y compris après une purge.
    if (isAppSnapshot(stored)) {
      return healSnapshotAmounts(local);
    }
    // Migration partielle : anciennes clés bénéficiaires sans soins → samples métiers
    if (
      local.careExpenses.length === 0 &&
      local.cpamReimbursements.length === 0 &&
      local.mutualReimbursements.length === 0 &&
      local.bankTransfers.length === 0 &&
      local.batches.length === 0 &&
      local.lines.length === 0
    ) {
      return buildSnapshot({
        beneficiaries: local.beneficiaries,
        activeBeneficiaryId: local.activeBeneficiaryId,
        careExpenses: sampleCareExpenses,
        cpamReimbursements: sampleCpamReimbursements,
        mutualReimbursements: sampleMutualReimbursements,
        bankTransfers: sampleBankTransfers,
        batches: [],
        lines: [],
      });
    }
    return healSnapshotAmounts(local);
  }
  return createSampleSnapshot();
}
