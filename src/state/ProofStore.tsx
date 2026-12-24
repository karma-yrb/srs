import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  sampleBankTransfers,
  sampleBeneficiaries,
  sampleCareExpenses,
  sampleCpamReimbursements,
  sampleMutualReimbursements,
  sampleTagVocabulary,
} from '@/data/sample';
import {
  backfillAmountPaidFromPayments,
  backfillCareExpensesFromPayments,
  initialCareStatusFromLines,
  maxPaymentAmountCents,
  paymentAmountCents,
  relinkOrphanPaymentLines,
  statusFromProofLine,
} from '@/domain/carePaidFromProof';
import { advanceCareStatus } from '@/domain/careStatus';
import {
  findSiblingLinesByReference,
  groupLinesByReference,
} from '@/domain/cpamMatching';
import {
  bumpTagUsage,
  findOrCreateTag,
  resolveTagLabels,
  type TagEntry,
} from '@/domain/careTags';
import {
  backfillCareCategories,
  normalizeCareExpenseCategory,
} from '@/domain/careExpenseCategory';
import { resolveCareCategoryAndTags } from '@/domain/createCareMeta';
import { reconcileCareExpense } from '@/domain/resteACharge';
import {
  computeCareSettlement,
  type CareReading,
} from '@/domain/careSettlement';
import { collectReferenceActs } from '@/domain/matchPaymentReference';
import { applyCpamAmountRecalc } from '@/domain/cpamAttachedAmount';
import {
  applyGroupedBankTransfer,
  applyProofSideEffectsForLines,
  type ProofSideEffectState,
} from '@/domain/proofSideEffects';
import { buildImportedExtractedLines } from '@/domain/cpamImportLines';
import {
  normalizePaymentTotals,
  normalizeReferenceActs,
  pickCpamPersistedLineFields,
} from '@/domain/cpamPersistedFields';
import { applyCpamLotPaymentDate as applyCpamLotPaymentDateState } from '@/domain/cpamPaymentDate';
import {
  isZeroMutualLotCare,
  pickMutualLotPersistedLineFields,
} from '@/domain/mutualLotFields';
import {
  applyMutualLotSplit,
  isHiddenFromClassifyQueue,
  isHiddenFromRegisteredProofs,
  type MutualLotSplitPart,
} from '@/domain/mutualLotSplit';
import { minimizeValidatedLine } from '@/domain/validatePaymentCare';
import { purgeExceptExpenses } from '@/domain/purgeExceptExpenses';
import {
  buildSnapshot,
  isAppSnapshot,
  loadLocalSnapshot,
  SNAPSHOT_STORAGE_KEY,
  type AppSnapshot,
} from '@/lib/snapshot';
import { loadJson } from '@/utils/persist';
import { createDefaultSnapshotFromSamples } from '@/lib/snapshotRemote';
import { useAuth } from '@/state/AuthStore';
import {
  useSnapshotSync,
  type SyncStatus,
} from '@/state/useSnapshotSync';
import type {
  BankPersistedLineFields,
  CpamPaymentTotal,
  CpamReferenceAct,
  CpamPersistedLineFields,
  ExtractedLine,
  LineExtractionSource,
  ProofBatch,
  ProofSourceKind,
  ProofType,
} from '@/types/preuve';
import type {
  BankTransfer,
  CareBeneficiary,
  CareExpense,
  CareExpenseCategory,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';

export type { SyncStatus };

function createId(prefix: string): string {
  const uuid =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${uuid}`;
}

function createSampleSnapshot(): AppSnapshot {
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

function healSnapshotAmounts(snapshot: AppSnapshot): AppSnapshot {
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

function resolveInitialSnapshot(): AppSnapshot {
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

type DraftLineInput = {
  proofType: ProofType;
  date?: string;
  amountCents?: number;
  label?: string;
  reference?: string;
  natureCode?: string;
  beneficiaryId?: string;
  /** Conservé seulement jusqu’à validation humaine. */
  rawText?: string;
  confidence: number;
  ocrSource: LineExtractionSource;
} & CpamPersistedLineFields &
  BankPersistedLineFields;

export type CareExpensePatch = Partial<
  Pick<
    CareExpense,
    | 'label'
    | 'practitioner'
    | 'careDate'
    | 'amountPaidCents'
    | 'status'
    | 'notes'
    | 'beneficiaryId'
    | 'category'
    | 'tags'
    | 'mutualNotDue'
    | 'cpamNotDue'
  >
>;

export type CreateCareFromLineOptions = {
  includeSiblingRefs?: boolean;
  category?: CareExpenseCategory | string;
  /**
   * Ids de tags déjà présents dans le vocabulaire (préférés : pas de course
   * avec le re-render après ensureTag).
   */
  tagIds?: string[];
  /** Libellés de tags (créés dans le vocabulaire si absents). */
  tagLabels?: string[];
};

export type CpamPatch = Partial<
  Pick<
    CpamReimbursement,
    'careExpenseId' | 'amountCents' | 'paymentDate' | 'status' | 'reference'
  >
>;

export type MutualPatch = Partial<
  Pick<
    MutualReimbursement,
    | 'careExpenseId'
    | 'insurerName'
    | 'amountCents'
    | 'paymentDate'
    | 'status'
    | 'reference'
  >
>;

export type BankTransferPatch = Partial<
  Pick<
    BankTransfer,
    'receivedAt' | 'amountCents' | 'label' | 'source' | 'linkedReimbursementIds'
  >
>;

export type LineEditablePatch = Partial<
  Pick<
    ExtractedLine,
    | 'proofType'
    | 'date'
    | 'amountCents'
    | 'label'
    | 'reference'
    | 'natureCode'
    | 'beneficiaryId'
    | 'careExpenseId'
    | 'validationStatus'
    | 'paymentDate'
  >
>;

export type BeneficiaryInput = {
  firstName: string;
  lastName: string;
};

type ProofStoreValue = {
  beneficiaries: CareBeneficiary[];
  activeBeneficiaryId: string;
  activeBeneficiary: CareBeneficiary | undefined;
  setActiveBeneficiaryId: (id: string) => void;
  addBeneficiary: (input: BeneficiaryInput) => string;
  updateBeneficiary: (id: string, input: BeneficiaryInput) => void;
  deleteBeneficiary: (id: string) => void;
  /** Suppression en lot (conserve au moins un profil). */
  deleteBeneficiaries: (ids: string[]) => void;
  careExpenses: CareExpense[];
  cpamReimbursements: CpamReimbursement[];
  mutualReimbursements: MutualReimbursement[];
  bankTransfers: BankTransfer[];
  batches: ProofBatch[];
  lines: ExtractedLine[];
  /** Soins du bénéficiaire actif, avec la lecture « soldé ou non ». */
  reconciliations: CareReading[];
  linesToClassify: ExtractedLine[];
  registeredLines: ExtractedLine[];
  /** Soins du bénéficiaire actif. */
  activeCareExpenses: CareExpense[];
  /** Dictionnaire de tags foyer (incrémental). */
  tagVocabulary: TagEntry[];
  createBatchWithLines: (input: {
    proofType: ProofType;
    drafts: DraftLineInput[];
    sourceKind?: ProofSourceKind;
    sourceFileNames?: string[];
    note?: string;
    paymentTotals?: CpamPaymentTotal[];
    referenceActs?: CpamReferenceAct[];
    cpamIncompleteNotice?: string;
  }) => { batchId: string; lineIds: string[]; pendingLineIds: string[] };
  updateLine: (lineId: string, patch: LineEditablePatch) => void;
  deleteLine: (lineId: string) => void;
  /** Suppression en lot de preuves / lignes OCR. */
  deleteLines: (lineIds: string[]) => void;
  /**
   * Abandonne un import : supprime toutes les lignes du lot + le batch
   * (évite les demi-imports fantômes). Les soins déjà créés restent.
   */
  cancelImportBatch: (batchId: string) => void;
  /** Marque une ligne comme ignorée (ex. doublon volontairement écarté). */
  ignoreLine: (lineId: string) => void;
  confirmLineValidation: (
    lineId: string,
    patch?: LineEditablePatch,
  ) => void;
  /**
   * Date de versement Ameli corrigée à la validation.
   * `applyToLot` recopie la même date sur les autres lignes du lot.
   */
  applyCpamLotPaymentDate: (
    lineId: string,
    nextPaymentDate: string,
    applyToLot: boolean,
  ) => void;
  /**
   * Éclate un lot mutuelle « Plusieurs soins » après saisie du détail.
   * Refusé si la somme n’égale pas le lot. Rien n’est découpé tout seul.
   */
  splitMutualLot: (
    lineId: string,
    parts: MutualLotSplitPart[],
  ) => { ok: true; lotId: string } | { ok: false; message: string };
  linkLineToCare: (lineId: string, careExpenseId: string) => void;
  /** Rattache plusieurs lignes (ex. sœurs même réf) au même soin. */
  linkLinesToCare: (lineIds: string[], careExpenseId: string) => void;
  /**
   * Virement groupé : un seul virement lié à plusieurs remboursements CPAM
   * encore libres (suggestion confirmée, pas d’auto-lien).
   */
  linkBankTransferToCpamReimbursements: (
    lineId: string,
    reimbursementIds: string[],
  ) => void;
  unlinkLineFromCare: (lineId: string) => void;
  /**
   * Crée un soin depuis une ligne.
   * Si `includeSiblingRefs`, rattache aussi les lignes sœurs (même réf).
   */
  createCareFromLine: (
    lineId: string,
    options?: CreateCareFromLineOptions,
  ) => string;
  /**
   * Valider + créer le soin de référence en une seule opération
   * (paiement / dépense engagée). Applique le patch avant création
   * pour éviter une course setState / ref.
   */
  confirmValidationAndCreateCare: (
    lineId: string,
    patch?: LineEditablePatch,
    options?: CreateCareFromLineOptions,
  ) => string;
  updateCareExpense: (careId: string, patch: CareExpensePatch) => void;
  /** Crée un tag dans le vocabulaire (ou renvoie l’existant). */
  ensureTag: (label: string) => TagEntry;
  deleteCareExpense: (careId: string) => void;
  /** Suppression en lot de soins (+ remboursements liés). */
  deleteCareExpenses: (careIds: string[]) => void;
  updateCpamReimbursement: (id: string, patch: CpamPatch) => void;
  /**
   * Recalcule le montant CPAM depuis les lignes sources encore présentes.
   * N’est appelé qu’après confirmation utilisateur, jamais au chargement.
   */
  recalculateCpamAmountFromLines: (id: string) => void;
  deleteCpamReimbursement: (id: string) => void;
  deleteCpamReimbursements: (ids: string[]) => void;
  updateMutualReimbursement: (id: string, patch: MutualPatch) => void;
  deleteMutualReimbursement: (id: string) => void;
  deleteMutualReimbursements: (ids: string[]) => void;
  updateBankTransfer: (id: string, patch: BankTransferPatch) => void;
  deleteBankTransfer: (id: string) => void;
  deleteBankTransfers: (ids: string[]) => void;
  /**
   * Retire CPAM, mutuelle, virements et leurs preuves.
   * Conserve les paiements d’étape 1, les profils, le bénéficiaire actif
   * et les preuves de paiement. Retire aussi les soins sans paiement.
   */
  purgeExceptExpenses: () => void;
  /** Sync cloud : dernier statut (local / push / pull). */
  syncStatus: SyncStatus;
  syncError: string | null;
  pushSnapshotNow: () => Promise<boolean>;
};

const ProofStoreContext = createContext<ProofStoreValue | null>(null);

function stripReimbursementLinks(
  transfers: BankTransfer[],
  reimbursementIds: Set<string>,
): BankTransfer[] {
  return transfers.map((transfer) => ({
    ...transfer,
    linkedReimbursementIds: transfer.linkedReimbursementIds.filter(
      (id) => !reimbursementIds.has(id),
    ),
  }));
}

export function ProofStoreProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const [initial] = useState(resolveInitialSnapshot);
  const [beneficiaries, setBeneficiaries] = useState(initial.beneficiaries);
  const [activeBeneficiaryId, setActiveBeneficiaryIdState] = useState(
    initial.activeBeneficiaryId,
  );
  const [careExpenses, setCareExpenses] = useState(initial.careExpenses);
  const [cpamReimbursements, setCpamReimbursements] = useState(
    initial.cpamReimbursements,
  );
  const [mutualReimbursements, setMutualReimbursements] = useState(
    initial.mutualReimbursements,
  );
  const [bankTransfers, setBankTransfers] = useState(initial.bankTransfers);
  const [batches, setBatches] = useState<ProofBatch[]>(initial.batches);
  const [lines, setLines] = useState<ExtractedLine[]>(initial.lines);
  const [tagVocabulary, setTagVocabulary] = useState<TagEntry[]>(
    initial.tagVocabulary ?? [],
  );
  const tagVocabularyRef = useRef(tagVocabulary);
  const skipRemotePushRef = useRef(false);
  const linesRef = useRef(lines);
  const batchesRef = useRef(batches);
  const sideEffectStateRef = useRef<ProofSideEffectState>({
    careExpenses: initial.careExpenses,
    cpamReimbursements: initial.cpamReimbursements,
    mutualReimbursements: initial.mutualReimbursements,
    bankTransfers: initial.bankTransfers,
  });

  useEffect(() => {
    linesRef.current = lines;
  }, [lines]);

  useEffect(() => {
    batchesRef.current = batches;
  }, [batches]);

  useEffect(() => {
    tagVocabularyRef.current = tagVocabulary;
  }, [tagVocabulary]);

  useEffect(() => {
    sideEffectStateRef.current = {
      careExpenses,
      cpamReimbursements,
      mutualReimbursements,
      bankTransfers,
    };
  }, [bankTransfers, careExpenses, cpamReimbursements, mutualReimbursements]);

  const applySnapshot = useCallback((snapshot: AppSnapshot) => {
    skipRemotePushRef.current = true;
    const healed = healSnapshotAmounts(snapshot);
    setBeneficiaries(healed.beneficiaries);
    setActiveBeneficiaryIdState(healed.activeBeneficiaryId);
    setCareExpenses(healed.careExpenses);
    setCpamReimbursements(healed.cpamReimbursements);
    setMutualReimbursements(healed.mutualReimbursements);
    setBankTransfers(healed.bankTransfers);
    setBatches(healed.batches);
    batchesRef.current = healed.batches;
    setLines(healed.lines);
    linesRef.current = healed.lines;
    sideEffectStateRef.current = {
      careExpenses: healed.careExpenses,
      cpamReimbursements: healed.cpamReimbursements,
      mutualReimbursements: healed.mutualReimbursements,
      bankTransfers: healed.bankTransfers,
    };
    setTagVocabulary(healed.tagVocabulary ?? []);
    // Après paint/effects : un microtask se vide avant useEffect et
    // re-déclenchait un push du snapshot tout juste hydraté.
    setTimeout(() => {
      skipRemotePushRef.current = false;
    }, 0);
  }, []);

  const currentSnapshot = useCallback(
    () =>
      buildSnapshot({
        beneficiaries,
        activeBeneficiaryId,
        careExpenses,
        cpamReimbursements,
        mutualReimbursements,
        bankTransfers,
        batches,
        lines,
        tagVocabulary,
      }),
    [
      activeBeneficiaryId,
      bankTransfers,
      batches,
      beneficiaries,
      careExpenses,
      cpamReimbursements,
      lines,
      mutualReimbursements,
      tagVocabulary,
    ],
  );

  const { syncStatus, syncError, pushSnapshotNow } = useSnapshotSync({
    auth,
    currentSnapshot,
    applySnapshot,
    createDefaultSnapshot: createSampleSnapshot,
    skipRemotePushRef,
    mutationDeps: {
      beneficiaries,
      activeBeneficiaryId,
      careExpenses,
      cpamReimbursements,
      mutualReimbursements,
      bankTransfers,
      batches,
      lines,
      tagVocabulary,
    },
  });

  const ensureTag = useCallback((label: string): TagEntry => {
    const result = findOrCreateTag(tagVocabularyRef.current, label, () =>
      createId('tag'),
    );
    if (result.created) {
      setTagVocabulary(result.vocabulary);
      tagVocabularyRef.current = result.vocabulary;
    }
    return result.entry;
  }, []);

  const resolveTagLabelsToIds = useCallback(
    (labels: string[]): string[] => {
      const ids: string[] = [];
      let vocab = tagVocabularyRef.current;
      for (const raw of labels) {
        const result = findOrCreateTag(vocab, raw, () => createId('tag'));
        vocab = result.vocabulary;
        if (!ids.includes(result.entry.id)) {
          ids.push(result.entry.id);
        }
      }
      if (vocab !== tagVocabularyRef.current) {
        setTagVocabulary(vocab);
        tagVocabularyRef.current = vocab;
      }
      return ids;
    },
    [],
  );

  const runProofSideEffects = useCallback(
    (
      effectLines: ExtractedLine[],
      careExpenseId: string,
      attachedLines: ExtractedLine[],
    ) => {
      const next = applyProofSideEffectsForLines({
        lines: effectLines,
        careExpenseId,
        state: sideEffectStateRef.current,
        createId,
        attachedLines,
      });
      sideEffectStateRef.current = next;
      setCareExpenses(next.careExpenses);
      setCpamReimbursements(next.cpamReimbursements);
      setMutualReimbursements(next.mutualReimbursements);
      setBankTransfers(next.bankTransfers);
    },
    [],
  );

  const setActiveBeneficiaryId = useCallback(
    (id: string) => {
      if (beneficiaries.some((item) => item.id === id)) {
        setActiveBeneficiaryIdState(id);
      }
    },
    [beneficiaries],
  );

  const addBeneficiary = useCallback((input: BeneficiaryInput) => {
    const id = createId('ben');
    const next: CareBeneficiary = {
      id,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
    };
    setBeneficiaries((prev) => [...prev, next]);
    setActiveBeneficiaryIdState(id);
    return id;
  }, []);

  const updateBeneficiary = useCallback(
    (id: string, input: BeneficiaryInput) => {
      setBeneficiaries((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                firstName: input.firstName.trim(),
                lastName: input.lastName.trim(),
              }
            : item,
        ),
      );
    },
    [],
  );

  const deleteBeneficiary = useCallback(
    (id: string) => {
      setBeneficiaries((prev) => {
        if (prev.length <= 1) {
          return prev;
        }
        const next = prev.filter((item) => item.id !== id);
        setActiveBeneficiaryIdState((current) =>
          current === id ? (next[0]?.id ?? current) : current,
        );
        return next;
      });
    },
    [],
  );

  const deleteBeneficiaries = useCallback((ids: string[]) => {
    const remove = new Set(ids.filter(Boolean));
    if (remove.size === 0) {
      return;
    }
    setBeneficiaries((prev) => {
      if (prev.length <= 1) {
        return prev;
      }
      let next = prev.filter((item) => !remove.has(item.id));
      if (next.length === 0) {
        next = prev.slice(0, 1);
      }
      setActiveBeneficiaryIdState((current) =>
        next.some((item) => item.id === current)
          ? current
          : (next[0]?.id ?? current),
      );
      return next;
    });
  }, []);

  const createBatchWithLines = useCallback(
    (input: {
      proofType: ProofType;
      drafts: DraftLineInput[];
      sourceKind?: ProofSourceKind;
      sourceFileNames?: string[];
      note?: string;
      paymentTotals?: CpamPaymentTotal[];
      referenceActs?: CpamReferenceAct[];
      cpamIncompleteNotice?: string;
    }) => {
      const batchId = createId('batch');
      const paymentTotals = normalizePaymentTotals(input.paymentTotals);
      const referenceActs = normalizeReferenceActs(input.referenceActs);
      const cpamIncompleteNotice = input.cpamIncompleteNotice?.trim() || undefined;
      const batch: ProofBatch = {
        id: batchId,
        proofType: input.proofType,
        createdAt: new Date().toISOString(),
        sourceKind: input.sourceKind,
        sourceFileNames: input.sourceFileNames,
        note: input.note,
        ...(paymentTotals ? { paymentTotals } : {}),
        ...(referenceActs ? { referenceActs } : {}),
        ...(cpamIncompleteNotice ? { cpamIncompleteNotice } : {}),
      };
      const createdLines = buildImportedExtractedLines({
        batchId,
        drafts: input.drafts,
        createId,
      });

      const nextBatches = [batch, ...batchesRef.current];
      const nextLines = [...createdLines, ...linesRef.current];
      batchesRef.current = nextBatches;
      linesRef.current = nextLines;
      setBatches(nextBatches);
      setLines(nextLines);
      return {
        batchId,
        lineIds: createdLines.map((line) => line.id),
        pendingLineIds: createdLines
          .filter((line) => line.validationStatus === 'a_valider')
          .map((line) => line.id),
      };
    },
    [],
  );

  const updateLine = useCallback((lineId: string, patch: LineEditablePatch) => {
    const paymentSync: {
      current: { line: ExtractedLine; careExpenseId: string } | null;
    } = { current: null };
    setLines((prev) =>
      prev.map((line) => {
        if (line.id !== lineId) {
          return line;
        }
        const cleanedPatch = Object.fromEntries(
          Object.entries(patch).filter(([, value]) => value !== undefined),
        ) as LineEditablePatch;
        const next: ExtractedLine = { ...line, ...cleanedPatch };
        if (
          Object.prototype.hasOwnProperty.call(patch, 'careExpenseId') &&
          patch.careExpenseId == null
        ) {
          next.careExpenseId = undefined;
          if (
            next.validationStatus === 'classee' ||
            next.validationStatus === 'validee'
          ) {
            next.validationStatus = 'a_classer';
          }
        } else if (patch.careExpenseId) {
          next.validationStatus = 'classee';
        }
        // Édition / rattachement manuel d’un paiement → sync montant + statut.
        if (next.careExpenseId && next.proofType === 'paiement_soin') {
          paymentSync.current = {
            line: next,
            careExpenseId: next.careExpenseId,
          };
        }
        return next;
      }),
    );
    const sync = paymentSync.current;
    if (sync) {
      const paymentLine = sync.line;
      const careExpenseId = sync.careExpenseId;
      const paidCents = paymentAmountCents(paymentLine);
      const proofStatus = statusFromProofLine(paymentLine);
      // Sync dans le même tick (batch React) — pas de queueMicrotask.
      setCareExpenses((prev) =>
        prev.map((care) => {
          if (care.id !== careExpenseId) {
            return care;
          }
          const nextNotes =
            paymentLine.reference &&
            !care.notes?.includes(paymentLine.reference)
              ? [care.notes, `Réf ${paymentLine.reference}`]
                  .filter(Boolean)
                  .join(' · ')
              : care.notes;
          let status = care.status;
          if (proofStatus != null) {
            status = advanceCareStatus(status, proofStatus);
          } else if (
            status === 'paye' &&
            (paidCents == null || paidCents <= 0)
          ) {
            status = initialCareStatusFromLines([paymentLine], 0);
          }
          return {
            ...care,
            status,
            ...(paidCents != null ? { amountPaidCents: paidCents } : {}),
            ...(paymentLine.label ? { label: paymentLine.label } : {}),
            ...(nextNotes !== care.notes ? { notes: nextNotes } : {}),
          };
        }),
      );
    }
  }, []);

  const deleteLine = useCallback((lineId: string) => {
    const current = linesRef.current;
    const target = current.find((line) => line.id === lineId);
    const removeIds = new Set<string>([lineId]);
    if (target?.mutualLotRole === 'parent' && target.mutualLotId) {
      for (const line of current) {
        if (line.mutualLotId === target.mutualLotId) {
          removeIds.add(line.id);
        }
      }
    }
    const removedCareIds = new Set(
      current
        .filter((line) => removeIds.has(line.id) && line.careExpenseId)
        .map((line) => line.careExpenseId as string),
    );
    const removedMutualIds = new Set(
      sideEffectStateRef.current.mutualReimbursements
        .filter((item) => removedCareIds.has(item.careExpenseId))
        .map((item) => item.id),
    );
    const next = current.filter((line) => !removeIds.has(line.id));
    linesRef.current = next;
    setLines(next);
    if (removedMutualIds.size > 0) {
      const nextMutual = sideEffectStateRef.current.mutualReimbursements.filter(
        (item) => !removedMutualIds.has(item.id),
      );
      const nextTransfers = sideEffectStateRef.current.bankTransfers.map(
        (transfer) => ({
          ...transfer,
          linkedReimbursementIds: transfer.linkedReimbursementIds.filter(
            (id) => !removedMutualIds.has(id),
          ),
        }),
      );
      sideEffectStateRef.current = {
        ...sideEffectStateRef.current,
        mutualReimbursements: nextMutual,
        bankTransfers: nextTransfers,
      };
      setMutualReimbursements(nextMutual);
      setBankTransfers(nextTransfers);
    }
    if (target) {
      const batchStillUsed = next.some((line) => line.batchId === target.batchId);
      if (!batchStillUsed) {
        setBatches((batchesPrev) =>
          batchesPrev.filter((batch) => batch.id !== target.batchId),
        );
      }
    }
  }, []);

  const deleteLines = useCallback((lineIds: string[]) => {
    const remove = new Set(lineIds.filter(Boolean));
    if (remove.size === 0) {
      return;
    }
    for (const line of linesRef.current) {
      if (
        line.mutualLotRole === 'parent' &&
        line.mutualLotId &&
        remove.has(line.id)
      ) {
        for (const child of linesRef.current) {
          if (child.mutualLotId === line.mutualLotId) {
            remove.add(child.id);
          }
        }
      }
    }
    setLines((prev) => {
      const removedBatches = new Set(
        prev
          .filter((line) => remove.has(line.id))
          .map((line) => line.batchId),
      );
      const next = prev.filter((line) => !remove.has(line.id));
      const orphanBatches = [...removedBatches].filter(
        (batchId) => !next.some((line) => line.batchId === batchId),
      );
      if (orphanBatches.length > 0) {
        const orphanSet = new Set(orphanBatches);
        setBatches((batchesPrev) =>
          batchesPrev.filter((batch) => !orphanSet.has(batch.id)),
        );
      }
      return next;
    });
  }, []);

  const cancelImportBatch = useCallback(
    (batchId: string) => {
      if (!batchId) {
        return;
      }
      setLines((prev) => prev.filter((line) => line.batchId !== batchId));
      setBatches((prev) => prev.filter((batch) => batch.id !== batchId));
    },
    [],
  );

  const ignoreLine = useCallback((lineId: string) => {
    setLines((prev) =>
      prev.map((line) => {
        if (line.id !== lineId) {
          return line;
        }
        // Minimisation aussi à l’ignore : on ne garde pas le texte source.
        return {
          id: line.id,
          batchId: line.batchId,
          proofType: line.proofType,
          date: line.date,
          amountCents: line.amountCents,
          label: line.label,
          reference: line.reference,
          natureCode: line.natureCode,
          beneficiaryId: line.beneficiaryId,
          confidence: line.confidence,
          careExpenseId: line.careExpenseId,
          ocrSource: line.ocrSource,
          validationStatus: 'ignoree' as const,
          ...pickCpamPersistedLineFields(line),
          ...pickMutualLotPersistedLineFields(line),
        };
      }),
    );
  }, []);

  const confirmLineValidation = useCallback(
    (lineId: string, patch?: LineEditablePatch) => {
      setLines((prev) => {
        const next = prev.map((line) =>
          line.id === lineId ? minimizeValidatedLine(line, patch) : line,
        );
        linesRef.current = next;
        return next;
      });
    },
    [],
  );

  const applyCpamLotPaymentDate = useCallback(
    (lineId: string, nextPaymentDate: string, applyToLot: boolean) => {
      const sourceLine = linesRef.current.find((line) => line.id === lineId);
      if (!sourceLine || !nextPaymentDate) {
        return;
      }
      const next = applyCpamLotPaymentDateState({
        sourceLine,
        nextPaymentDate,
        applyToLot,
        lines: linesRef.current,
        batches,
        cpamReimbursements: sideEffectStateRef.current.cpamReimbursements,
      });
      linesRef.current = next.lines;
      sideEffectStateRef.current = {
        ...sideEffectStateRef.current,
        cpamReimbursements: next.cpamReimbursements,
      };
      setLines(next.lines);
      setBatches(next.batches);
      setCpamReimbursements(next.cpamReimbursements);
    },
    [batches],
  );

  const splitMutualLot = useCallback(
    (
      lineId: string,
      parts: MutualLotSplitPart[],
    ): { ok: true; lotId: string } | { ok: false; message: string } => {
      const parent = linesRef.current.find((line) => line.id === lineId);
      if (!parent) {
        return { ok: false, message: 'Lot mutuelle introuvable.' };
      }
      const next = applyMutualLotSplit({
        parent,
        parts,
        state: {
          lines: linesRef.current,
          careExpenses: sideEffectStateRef.current.careExpenses,
          mutualReimbursements: sideEffectStateRef.current.mutualReimbursements,
          bankTransfers: sideEffectStateRef.current.bankTransfers,
        },
        createId,
      });
      if ('error' in next) {
        return { ok: false, message: next.error };
      }
      linesRef.current = next.lines;
      sideEffectStateRef.current = {
        ...sideEffectStateRef.current,
        mutualReimbursements: next.mutualReimbursements,
        bankTransfers: next.bankTransfers,
      };
      setLines(next.lines);
      setMutualReimbursements(next.mutualReimbursements);
      setBankTransfers(next.bankTransfers);
      return { ok: true, lotId: parent.id };
    },
    [],
  );

  const linkBankTransferToCpamReimbursements = useCallback(
    (lineId: string, reimbursementIds: string[]) => {
      const currentLines = linesRef.current;
      const target = currentLines.find((line) => line.id === lineId);
      if (!target || target.proofType !== 'virement_banque') {
        return;
      }
      const nextState = applyGroupedBankTransfer({
        line: target,
        reimbursementIds,
        state: sideEffectStateRef.current,
        createId,
      });
      if (nextState === sideEffectStateRef.current) {
        return;
      }
      const firstCareId = [
        ...nextState.cpamReimbursements,
        ...nextState.mutualReimbursements,
      ].find((item) => reimbursementIds.includes(item.id))?.careExpenseId;
      sideEffectStateRef.current = nextState;
      setCareExpenses(nextState.careExpenses);
      setCpamReimbursements(nextState.cpamReimbursements);
      setMutualReimbursements(nextState.mutualReimbursements);
      setBankTransfers(nextState.bankTransfers);
      setLines((prev) =>
        prev.map((line) =>
          line.id === lineId
            ? {
                ...line,
                careExpenseId: firstCareId ?? line.careExpenseId,
                validationStatus: 'classee' as const,
              }
            : line,
        ),
      );
    },
    [],
  );

  const unlinkLineFromCare = useCallback((lineId: string) => {
    setLines((prev) =>
      prev.map((line) =>
        line.id === lineId
          ? {
              ...line,
              careExpenseId: undefined,
              validationStatus: isZeroMutualLotCare(line)
                ? 'classee'
                : 'a_classer',
            }
          : line,
      ),
    );
  }, []);

  /** Lignes sœurs (même réf CPAM) rattachables au même soin. */
  const collectLinkableSiblingIds = useCallback(
    (target: ExtractedLine, allLines: ExtractedLine[]): string[] => {
      if (!target.reference) {
        return [];
      }
      // Mutuelle : une ligne (ou un soin de lot) = un soin. La référence
      // du lot est partagée, elle ne doit pas tout rattacher d’un coup.
      if (target.proofType !== 'releve_cpam') {
        return [];
      }
      return findSiblingLinesByReference(target, allLines)
        .filter(
          (item) =>
            !item.careExpenseId &&
            (item.validationStatus === 'a_classer' ||
              item.validationStatus === 'validee' ||
              item.validationStatus === 'a_valider' ||
              item.validationStatus === 'classee'),
        )
        .map((item) => item.id);
    },
    [],
  );

  const linkLineToCare = useCallback(
    (lineId: string, careExpenseId: string) => {
      const currentLines = linesRef.current;
      const target = currentLines.find((line) => line.id === lineId);
      if (!target) {
        return;
      }
      const siblingIds = collectLinkableSiblingIds(target, currentLines);
      const idSet = new Set<string>([lineId, ...siblingIds]);
      const targets = currentLines.filter((line) => idSet.has(line.id));
      const attachedLines = currentLines.map((line) =>
        idSet.has(line.id)
          ? {
              ...line,
              careExpenseId,
              validationStatus: 'classee' as const,
            }
          : line,
      );
      linesRef.current = attachedLines;
      setLines(attachedLines);
      runProofSideEffects(targets, careExpenseId, attachedLines);
    },
    [collectLinkableSiblingIds, runProofSideEffects],
  );

  const linkLinesToCare = useCallback(
    (lineIds: string[], careExpenseId: string) => {
      const uniqueIds = [...new Set(lineIds.filter(Boolean))];
      if (uniqueIds.length === 0) {
        return;
      }
      const currentLines = linesRef.current;
      const seeds = currentLines.filter((line) => uniqueIds.includes(line.id));
      if (seeds.length === 0) {
        return;
      }
      const idSet = new Set<string>(uniqueIds);
      for (const seed of seeds) {
        for (const siblingId of collectLinkableSiblingIds(seed, currentLines)) {
          idSet.add(siblingId);
        }
      }
      const targets = currentLines.filter((line) => idSet.has(line.id));
      const attachedLines = currentLines.map((line) =>
        idSet.has(line.id)
          ? {
              ...line,
              careExpenseId,
              validationStatus: 'classee' as const,
            }
          : line,
      );
      linesRef.current = attachedLines;
      setLines(attachedLines);
      runProofSideEffects(targets, careExpenseId, attachedLines);
    },
    [collectLinkableSiblingIds, runProofSideEffects],
  );

  const createCareFromLine = useCallback(
    (lineId: string, options?: CreateCareFromLineOptions) => {
      // Toujours rattacher les sœurs de réf quand une réf est présente
      // (paiement avec réf CPAM → relevés CPAM du même groupe).
      const includeSiblings = options?.includeSiblingRefs !== false;
      const currentLines = linesRef.current;
      const line = currentLines.find((item) => item.id === lineId);
      if (!line) {
        return '';
      }

      const careId = createId('care');

      let siblingIds: string[] = [];
      let summaryLabel = line.label ?? 'Nouveau soin';
      let summaryDate = line.date ?? new Date().toISOString().slice(0, 10);
      let notes = line.reference
        ? `Réf ${line.reference}${line.natureCode ? ` · ${line.natureCode}` : ''}`
        : undefined;

      if (includeSiblings && line.reference) {
        siblingIds = collectLinkableSiblingIds(line, currentLines);
        const siblings = currentLines.filter((item) =>
          siblingIds.includes(item.id),
        );
        const group = groupLinesByReference([line, ...siblings])[0];
        if (group) {
          summaryLabel = group.summaryLabel;
          summaryDate = group.date ?? summaryDate;
          notes = `Réf ${group.reference}${
            group.natureCodes.length > 0
              ? ` · ${group.natureCodes.join(', ')}`
              : ''
          }`;
        }
      }

      const idsToLink = new Set<string>([lineId, ...siblingIds]);
      const targets = currentLines.filter((item) => idsToLink.has(item.id));

      // Montant depuis le seed ET les sœurs paiement (pas seulement la ligne
      // cliquée — trou fréquent si création depuis une ligne CPAM du groupe).
      const amountPaidCents = maxPaymentAmountCents(targets) ?? 0;
      // Jamais « Payé » si montant ≤ 0.
      const status = initialCareStatusFromLines(targets, amountPaidCents);

      const resolvedMeta = resolveCareCategoryAndTags({
        category: options?.category,
        tagIds: options?.tagIds,
        tagLabels: options?.tagLabels,
        resolveLabelsToIds: resolveTagLabelsToIds,
      });
      const category = resolvedMeta.category;
      const tagIds = resolvedMeta.tagIds;
      if (tagIds.length > 0) {
        const bumped = bumpTagUsage(tagVocabularyRef.current, tagIds);
        setTagVocabulary(bumped);
        tagVocabularyRef.current = bumped;
      }

      const care: CareExpense = {
        id: careId,
        beneficiaryId:
          line.beneficiaryId ??
          activeBeneficiaryId ??
          beneficiaries[0]?.id ??
          'ben-1',
        label: summaryLabel,
        careDate: summaryDate,
        amountPaidCents,
        status,
        notes,
        category,
        tags: tagIds.length > 0 ? tagIds : undefined,
      };

      // Ref synchrones AVANT tout setState — les updaters React ne s’exécutent
      // qu’au flush ; un 2ᵉ setCareExpenses basé sur une ref stale écrasait
      // le soin (catégorie / tags perdus, parfois tout le create).
      const withCare = [
        care,
        ...sideEffectStateRef.current.careExpenses.filter(
          (item) => item.id !== careId,
        ),
      ];
      const linkedLines = currentLines.map((item) =>
        idsToLink.has(item.id)
          ? {
              ...item,
              careExpenseId: careId,
              validationStatus: 'classee' as const,
            }
          : item,
      );
      linesRef.current = linkedLines;
      sideEffectStateRef.current = {
        ...sideEffectStateRef.current,
        careExpenses: withCare,
      };

      const afterEffects = applyProofSideEffectsForLines({
        lines: targets,
        careExpenseId: careId,
        state: sideEffectStateRef.current,
        createId,
        attachedLines: linkedLines,
      });
      sideEffectStateRef.current = afterEffects;
      setCareExpenses(afterEffects.careExpenses);
      setCpamReimbursements(afterEffects.cpamReimbursements);
      setMutualReimbursements(afterEffects.mutualReimbursements);
      setBankTransfers(afterEffects.bankTransfers);
      setLines(linkedLines);

      return careId;
    },
    [
      activeBeneficiaryId,
      beneficiaries,
      collectLinkableSiblingIds,
      resolveTagLabelsToIds,
    ],
  );

  const confirmValidationAndCreateCare = useCallback(
    (
      lineId: string,
      patch?: LineEditablePatch,
      options?: CreateCareFromLineOptions,
    ) => {
      const currentLines = linesRef.current;
      const line = currentLines.find((item) => item.id === lineId);
      if (!line) {
        return '';
      }
      // Patch synchronisé dans la ref avant createCareFromLine (même tick).
      const minimized = minimizeValidatedLine(line, patch);
      linesRef.current = currentLines.map((item) =>
        item.id === lineId ? minimized : item,
      );
      return createCareFromLine(lineId, options);
    },
    [createCareFromLine],
  );

  const updateCareExpense = useCallback(
    (careId: string, patch: CareExpensePatch) => {
      if (patch.tags && patch.tags.length > 0) {
        const bumped = bumpTagUsage(tagVocabularyRef.current, patch.tags);
        setTagVocabulary(bumped);
        tagVocabularyRef.current = bumped;
      }
      setCareExpenses((prev) =>
        prev.map((care) => {
          if (care.id !== careId) {
            return care;
          }
          const merged = { ...care, ...patch };
          if (patch.category != null) {
            merged.category = normalizeCareExpenseCategory(patch.category);
          }
          const amount =
            typeof merged.amountPaidCents === 'number' &&
            Number.isFinite(merged.amountPaidCents)
              ? merged.amountPaidCents
              : 0;
          // Interdit : statut Payé avec montant manquant / à 0.
          if (merged.status === 'paye' && amount <= 0) {
            merged.status = 'cpam_annonce';            merged.amountPaidCents = amount;
          } else {
            merged.amountPaidCents = amount;
          }
          return merged;
        }),
      );
    },
    [],
  );

  const deleteCareExpense = useCallback(
    (careId: string) => {
      const removedReimbursementIds = new Set<string>([
        ...cpamReimbursements
          .filter((item) => item.careExpenseId === careId)
          .map((item) => item.id),
        ...mutualReimbursements
          .filter((item) => item.careExpenseId === careId)
          .map((item) => item.id),
      ]);

      setCareExpenses((prev) => prev.filter((care) => care.id !== careId));
      setCpamReimbursements((prev) =>
        prev.filter((item) => item.careExpenseId !== careId),
      );
      setMutualReimbursements((prev) =>
        prev.filter((item) => item.careExpenseId !== careId),
      );
      setBankTransfers((prev) =>
        stripReimbursementLinks(prev, removedReimbursementIds),
      );
      setLines((prev) =>
        prev.map((line) =>
          line.careExpenseId === careId
            ? {
                ...line,
                careExpenseId: undefined,
                validationStatus:
                  line.validationStatus === 'classee'
                    ? 'a_classer'
                    : line.validationStatus,
              }
            : line,
        ),
      );
    },
    [cpamReimbursements, mutualReimbursements],
  );

  const deleteCareExpenses = useCallback(
    (careIds: string[]) => {
      const remove = new Set(careIds.filter(Boolean));
      if (remove.size === 0) {
        return;
      }
      const removedReimbursementIds = new Set<string>([
        ...cpamReimbursements
          .filter((item) => remove.has(item.careExpenseId))
          .map((item) => item.id),
        ...mutualReimbursements
          .filter((item) => remove.has(item.careExpenseId))
          .map((item) => item.id),
      ]);

      setCareExpenses((prev) => prev.filter((care) => !remove.has(care.id)));
      setCpamReimbursements((prev) =>
        prev.filter((item) => !remove.has(item.careExpenseId)),
      );
      setMutualReimbursements((prev) =>
        prev.filter((item) => !remove.has(item.careExpenseId)),
      );
      setBankTransfers((prev) =>
        stripReimbursementLinks(prev, removedReimbursementIds),
      );
      setLines((prev) =>
        prev.map((line) =>
          line.careExpenseId && remove.has(line.careExpenseId)
            ? {
                ...line,
                careExpenseId: undefined,
                validationStatus:
                  line.validationStatus === 'classee'
                    ? 'a_classer'
                    : line.validationStatus,
              }
            : line,
        ),
      );
    },
    [cpamReimbursements, mutualReimbursements],
  );

  const updateCpamReimbursement = useCallback(
    (id: string, patch: CpamPatch) => {
      setCpamReimbursements((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      );
    },
    [],
  );

  const recalculateCpamAmountFromLines = useCallback((id: string) => {
    const current = sideEffectStateRef.current.cpamReimbursements.find(
      (item) => item.id === id,
    );
    if (!current) {
      return;
    }
    const nextItem = applyCpamAmountRecalc({
      reimbursement: current,
      lines: linesRef.current,
    });
    if (nextItem.amountCents === current.amountCents) {
      return;
    }
    const nextCpam = sideEffectStateRef.current.cpamReimbursements.map((item) =>
      item.id === id ? nextItem : item,
    );
    sideEffectStateRef.current = {
      ...sideEffectStateRef.current,
      cpamReimbursements: nextCpam,
    };
    setCpamReimbursements(nextCpam);
  }, []);

  const deleteCpamReimbursement = useCallback((id: string) => {
    setCpamReimbursements((prev) => prev.filter((item) => item.id !== id));
    setBankTransfers((prev) => stripReimbursementLinks(prev, new Set([id])));
  }, []);

  const deleteCpamReimbursements = useCallback((ids: string[]) => {
    const remove = new Set(ids.filter(Boolean));
    if (remove.size === 0) {
      return;
    }
    setCpamReimbursements((prev) =>
      prev.filter((item) => !remove.has(item.id)),
    );
    setBankTransfers((prev) => stripReimbursementLinks(prev, remove));
  }, []);

  const updateMutualReimbursement = useCallback(
    (id: string, patch: MutualPatch) => {
      setMutualReimbursements((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      );
    },
    [],
  );

  const deleteMutualReimbursement = useCallback((id: string) => {
    setMutualReimbursements((prev) => prev.filter((item) => item.id !== id));
    setBankTransfers((prev) => stripReimbursementLinks(prev, new Set([id])));
  }, []);

  const deleteMutualReimbursements = useCallback((ids: string[]) => {
    const remove = new Set(ids.filter(Boolean));
    if (remove.size === 0) {
      return;
    }
    setMutualReimbursements((prev) =>
      prev.filter((item) => !remove.has(item.id)),
    );
    setBankTransfers((prev) => stripReimbursementLinks(prev, remove));
  }, []);

  const updateBankTransfer = useCallback(
    (id: string, patch: BankTransferPatch) => {
      setBankTransfers((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      );
    },
    [],
  );

  const deleteBankTransfer = useCallback((id: string) => {
    setBankTransfers((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const deleteBankTransfers = useCallback((ids: string[]) => {
    const remove = new Set(ids.filter(Boolean));
    if (remove.size === 0) {
      return;
    }
    setBankTransfers((prev) => prev.filter((item) => !remove.has(item.id)));
  }, []);

  const purgeExceptExpensesAction = useCallback(() => {
    const next = purgeExceptExpenses({
      careExpenses: sideEffectStateRef.current.careExpenses,
      cpamReimbursements: sideEffectStateRef.current.cpamReimbursements,
      mutualReimbursements: sideEffectStateRef.current.mutualReimbursements,
      bankTransfers: sideEffectStateRef.current.bankTransfers,
      batches: batchesRef.current,
      lines: linesRef.current,
    });
    sideEffectStateRef.current = {
      careExpenses: next.careExpenses,
      cpamReimbursements: next.cpamReimbursements,
      mutualReimbursements: next.mutualReimbursements,
      bankTransfers: next.bankTransfers,
    };
    linesRef.current = next.lines;
    batchesRef.current = next.batches;
    setCareExpenses(next.careExpenses);
    setCpamReimbursements(next.cpamReimbursements);
    setMutualReimbursements(next.mutualReimbursements);
    setBankTransfers(next.bankTransfers);
    setBatches(next.batches);
    setLines(next.lines);
  }, []);

  const activeBeneficiary = useMemo(
    () => beneficiaries.find((item) => item.id === activeBeneficiaryId),
    [activeBeneficiaryId, beneficiaries],
  );

  const activeCareExpenses = useMemo(
    () =>
      careExpenses.filter(
        (care) => care.beneficiaryId === activeBeneficiaryId,
      ),
    [activeBeneficiaryId, careExpenses],
  );

  const reconciliations = useMemo<CareReading[]>(() => {
    const referenceActs = collectReferenceActs(batches, activeBeneficiaryId);
    return activeCareExpenses.map((careExpense) => {
      const reconciliation = reconcileCareExpense({
        careExpense: backfillAmountPaidFromPayments(careExpense, lines),
        cpam: cpamReimbursements.find(
          (item) => item.careExpenseId === careExpense.id,
        ),
        mutual: mutualReimbursements.find(
          (item) => item.careExpenseId === careExpense.id,
        ),
        transfers: bankTransfers,
      });
      const settlement = computeCareSettlement({
        reconciliation,
        lines,
        referenceActs,
      });
      return {
        ...reconciliation,
        remainingChargeCents:
          settlement.remainingAnnouncedCents ??
          reconciliation.remainingChargeCents,
        settlement,
      };
    });
  }, [
    activeBeneficiaryId,
    activeCareExpenses,
    bankTransfers,
    batches,
    cpamReimbursements,
    lines,
    mutualReimbursements,
  ]);

  const linesToClassify = useMemo(
    () =>
      lines.filter(
        (line) =>
          (line.beneficiaryId == null ||
            line.beneficiaryId === activeBeneficiaryId) &&
          (line.validationStatus === 'a_classer' ||
            (line.validationStatus === 'validee' && !line.careExpenseId)) &&
          !isHiddenFromClassifyQueue(line),
      ),
    [activeBeneficiaryId, lines],
  );

  const registeredLines = useMemo(
    () =>
      lines.filter(
        (line) =>
          line.validationStatus === 'classee' &&
          (line.beneficiaryId == null ||
            line.beneficiaryId === activeBeneficiaryId) &&
          !isHiddenFromRegisteredProofs(line),
      ),
    [activeBeneficiaryId, lines],
  );

  const value = useMemo<ProofStoreValue>(
    () => ({
      beneficiaries,
      activeBeneficiaryId,
      activeBeneficiary,
      setActiveBeneficiaryId,
      addBeneficiary,
      updateBeneficiary,
      deleteBeneficiary,
      deleteBeneficiaries,
      careExpenses,
      cpamReimbursements,
      mutualReimbursements,
      bankTransfers,
      batches,
      lines,
      reconciliations,
      linesToClassify,
      registeredLines,
      activeCareExpenses,
      tagVocabulary,
      createBatchWithLines,
      updateLine,
      deleteLine,
      deleteLines,
      cancelImportBatch,
      ignoreLine,
      confirmLineValidation,
      applyCpamLotPaymentDate,
      splitMutualLot,
      linkLineToCare,
      linkLinesToCare,
      linkBankTransferToCpamReimbursements,
      unlinkLineFromCare,
      createCareFromLine,
      confirmValidationAndCreateCare,
      updateCareExpense,
      ensureTag,
      deleteCareExpense,
      deleteCareExpenses,
      updateCpamReimbursement,
      recalculateCpamAmountFromLines,
      deleteCpamReimbursement,
      deleteCpamReimbursements,
      updateMutualReimbursement,
      deleteMutualReimbursement,
      deleteMutualReimbursements,
      updateBankTransfer,
      deleteBankTransfer,
      deleteBankTransfers,
      purgeExceptExpenses: purgeExceptExpensesAction,
      syncStatus,
      syncError,
      pushSnapshotNow,
    }),
    [
      activeBeneficiary,
      activeBeneficiaryId,
      activeCareExpenses,
      addBeneficiary,
      bankTransfers,
      batches,
      beneficiaries,
      careExpenses,
      confirmLineValidation,
      applyCpamLotPaymentDate,
      splitMutualLot,
      cpamReimbursements,
      createBatchWithLines,
      createCareFromLine,
      confirmValidationAndCreateCare,
      deleteBankTransfer,
      deleteBankTransfers,
      deleteBeneficiaries,
      deleteBeneficiary,
      deleteCareExpense,
      deleteCareExpenses,
      deleteCpamReimbursement,
      deleteCpamReimbursements,
      cancelImportBatch,
      deleteLine,
      deleteLines,
      deleteMutualReimbursement,
      deleteMutualReimbursements,
      purgeExceptExpensesAction,
      ensureTag,
      ignoreLine,
      lines,
      linesToClassify,
      linkLineToCare,
      linkLinesToCare,
      linkBankTransferToCpamReimbursements,
      mutualReimbursements,
      pushSnapshotNow,
      registeredLines,
      reconciliations,
      setActiveBeneficiaryId,
      syncError,
      syncStatus,
      tagVocabulary,
      unlinkLineFromCare,
      updateBankTransfer,
      updateBeneficiary,
      updateCareExpense,
      updateCpamReimbursement,
      recalculateCpamAmountFromLines,
      updateLine,
      updateMutualReimbursement,
    ],
  );

  return (
    <ProofStoreContext.Provider value={value}>
      {children}
    </ProofStoreContext.Provider>
  );
}

export function useProofStore(): ProofStoreValue {
  const ctx = useContext(ProofStoreContext);
  if (!ctx) {
    throw new Error('useProofStore doit être utilisé dans ProofStoreProvider');
  }
  return ctx;
}
