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
import { advanceCareStatus, statusFromProofType } from '@/domain/careStatus';
import {
  findSiblingLinesByReference,
  groupLinesByReference,
} from '@/domain/cpamMatching';
import { reconcileCareExpense } from '@/domain/resteACharge';
import {
  buildSnapshot,
  loadLocalSnapshot,
  saveLocalSnapshot,
  type AppSnapshot,
} from '@/lib/snapshot';
import {
  createDefaultSnapshotFromSamples,
  hydrateSnapshotOnLogin,
  saveRemoteSnapshot,
} from '@/lib/snapshotRemote';
import { getSupabaseClient } from '@/lib/supabase';
import { useAuth } from '@/state/AuthStore';
import type {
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
  CareReconciliation,
  CpamReimbursement,
  MutualReimbursement,
  ReimbursementStatus,
} from '@/types/remboursement';

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function createSampleSnapshot(): AppSnapshot {
  return createDefaultSnapshotFromSamples({
    beneficiaries: sampleBeneficiaries,
    activeBeneficiaryId: sampleBeneficiaries[0]?.id ?? 'ben-1',
    careExpenses: sampleCareExpenses,
    cpamReimbursements: sampleCpamReimbursements,
    mutualReimbursements: sampleMutualReimbursements,
    bankTransfers: sampleBankTransfers,
  });
}

function healSnapshotAmounts(snapshot: AppSnapshot): AppSnapshot {
  const relinked = relinkOrphanPaymentLines(
    snapshot.careExpenses,
    snapshot.lines,
  );
  const healed = backfillCareExpensesFromPayments(
    snapshot.careExpenses,
    relinked.lines,
  );
  if (!healed.changed && !relinked.changed) {
    return snapshot;
  }
  return {
    ...snapshot,
    careExpenses: healed.cares,
    lines: relinked.lines,
  };
}

function resolveInitialSnapshot(): AppSnapshot {
  const local = loadLocalSnapshot();
  if (local && local.beneficiaries.length > 0) {
    // Migration partielle : anciennes clés bénéficiaires sans soins → garder samples métiers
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
};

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
  >
>;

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
  careExpenses: CareExpense[];
  cpamReimbursements: CpamReimbursement[];
  mutualReimbursements: MutualReimbursement[];
  bankTransfers: BankTransfer[];
  batches: ProofBatch[];
  lines: ExtractedLine[];
  reconciliations: CareReconciliation[];
  linesToClassify: ExtractedLine[];
  registeredLines: ExtractedLine[];
  /** Soins du bénéficiaire actif. */
  activeCareExpenses: CareExpense[];
  createBatchWithLines: (input: {
    proofType: ProofType;
    drafts: DraftLineInput[];
    sourceKind?: ProofSourceKind;
    sourceFileNames?: string[];
    note?: string;
  }) => { batchId: string; lineIds: string[] };
  updateLine: (lineId: string, patch: LineEditablePatch) => void;
  deleteLine: (lineId: string) => void;
  /** Marque une ligne comme ignorée (ex. doublon volontairement écarté). */
  ignoreLine: (lineId: string) => void;
  confirmLineValidation: (
    lineId: string,
    patch?: LineEditablePatch,
  ) => void;
  linkLineToCare: (lineId: string, careExpenseId: string) => void;
  /** Rattache plusieurs lignes (ex. sœurs même réf) au même soin. */
  linkLinesToCare: (lineIds: string[], careExpenseId: string) => void;
  unlinkLineFromCare: (lineId: string) => void;
  /**
   * Crée un soin depuis une ligne.
   * Si `includeSiblingRefs`, rattache aussi les lignes sœurs (même réf).
   */
  createCareFromLine: (
    lineId: string,
    options?: { includeSiblingRefs?: boolean },
  ) => string;
  updateCareExpense: (careId: string, patch: CareExpensePatch) => void;
  deleteCareExpense: (careId: string) => void;
  updateCpamReimbursement: (id: string, patch: CpamPatch) => void;
  deleteCpamReimbursement: (id: string) => void;
  updateMutualReimbursement: (id: string, patch: MutualPatch) => void;
  deleteMutualReimbursement: (id: string) => void;
  updateBankTransfer: (id: string, patch: BankTransferPatch) => void;
  deleteBankTransfer: (id: string) => void;
  /** Sync cloud : dernier statut (local / push / pull). */
  syncStatus: SyncStatus;
  syncError: string | null;
  pushSnapshotNow: () => Promise<boolean>;
};

export type SyncStatus =
  | 'local_only'
  | 'idle'
  | 'hydrating'
  | 'saving'
  | 'error';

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
  const [cloudSync, setCloudSync] = useState<
    Exclude<SyncStatus, 'local_only'>
  >('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const syncStatus: SyncStatus = auth.configured ? cloudSync : 'local_only';
  const skipRemotePushRef = useRef(false);
  const hydratedUserRef = useRef<string | null>(null);
  const remoteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const linesRef = useRef(lines);

  useEffect(() => {
    linesRef.current = lines;
  }, [lines]);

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
    setLines(healed.lines);
    queueMicrotask(() => {
      skipRemotePushRef.current = false;
    });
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
    ],
  );

  // Persistance locale complète (debounce léger)
  useEffect(() => {
    const snapshot = currentSnapshot();
    const timer = setTimeout(() => {
      saveLocalSnapshot(snapshot);
    }, 200);
    return () => clearTimeout(timer);
  }, [currentSnapshot]);

  const pushSnapshotNow = useCallback(async () => {
    if (!auth.configured || auth.status !== 'authenticated' || !auth.user) {
      return false;
    }
    try {
      setCloudSync('saving');
      setSyncError(null);
      const client = getSupabaseClient();
      await saveRemoteSnapshot(client, auth.user.id, currentSnapshot());
      setCloudSync('idle');
      return true;
    } catch (err) {
      setCloudSync('error');
      setSyncError(
        err instanceof Error ? err.message : 'Échec de la sync cloud.',
      );
      return false;
    }
  }, [auth.configured, auth.status, auth.user, currentSnapshot]);

  // Hydratation cloud au login (remote prioritaire)
  useEffect(() => {
    if (!auth.configured || auth.status !== 'authenticated' || !auth.user) {
      hydratedUserRef.current = null;
      return;
    }
    if (hydratedUserRef.current === auth.user.id) {
      return;
    }

    let cancelled = false;
    const userId = auth.user.id;

    void (async () => {
      setCloudSync('hydrating');
      setSyncError(null);
      try {
        const client = getSupabaseClient();
        const local = loadLocalSnapshot() ?? currentSnapshot();
        const result = await hydrateSnapshotOnLogin({
          client,
          userId,
          local,
          createDefault: createSampleSnapshot,
        });
        if (cancelled) {
          return;
        }
        applySnapshot(result.snapshot);
        saveLocalSnapshot(result.snapshot);
        hydratedUserRef.current = userId;
        setCloudSync('idle');
      } catch (err) {
        if (cancelled) {
          return;
        }
        setCloudSync('error');
        setSyncError(
          err instanceof Error ? err.message : 'Échec hydratation cloud.',
        );
      }
    })();

    return () => {
      cancelled = true;
    };
    // currentSnapshot volontairement omis : hydratation une fois par user
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.configured, auth.status, auth.user, applySnapshot]);

  // Push cloud debouncé après mutations locales
  useEffect(() => {
    if (
      !auth.configured ||
      auth.status !== 'authenticated' ||
      !auth.user ||
      skipRemotePushRef.current ||
      hydratedUserRef.current !== auth.user.id
    ) {
      return;
    }

    if (remoteTimerRef.current) {
      clearTimeout(remoteTimerRef.current);
    }
    remoteTimerRef.current = setTimeout(() => {
      void pushSnapshotNow();
    }, 900);

    return () => {
      if (remoteTimerRef.current) {
        clearTimeout(remoteTimerRef.current);
      }
    };
  }, [
    auth.configured,
    auth.status,
    auth.user,
    beneficiaries,
    activeBeneficiaryId,
    careExpenses,
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers,
    batches,
    lines,
    pushSnapshotNow,
  ]);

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

  const createBatchWithLines = useCallback(
    (input: {
      proofType: ProofType;
      drafts: DraftLineInput[];
      sourceKind?: ProofSourceKind;
      sourceFileNames?: string[];
      note?: string;
    }) => {
      const batchId = createId('batch');
      const batch: ProofBatch = {
        id: batchId,
        proofType: input.proofType,
        createdAt: new Date().toISOString(),
        sourceKind: input.sourceKind,
        sourceFileNames: input.sourceFileNames,
        note: input.note,
      };
      const createdLines: ExtractedLine[] = input.drafts.map((draft) => ({
        id: createId('line'),
        batchId,
        proofType: draft.proofType,
        date: draft.date,
        amountCents: draft.amountCents,
        label: draft.label,
        reference: draft.reference,
        natureCode: draft.natureCode,
        beneficiaryId: draft.beneficiaryId,
        rawText: draft.rawText,
        confidence: draft.confidence,
        validationStatus: 'a_valider',
        ocrSource: draft.ocrSource,
      }));

      setBatches((prev) => [batch, ...prev]);
      setLines((prev) => [...createdLines, ...prev]);
      return {
        batchId,
        lineIds: createdLines.map((line) => line.id),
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
      queueMicrotask(() => {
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
      });
    }
  }, []);

  const deleteLine = useCallback((lineId: string) => {
    setLines((prev) => {
      const target = prev.find((line) => line.id === lineId);
      const next = prev.filter((line) => line.id !== lineId);
      if (target) {
        const batchStillUsed = next.some(
          (line) => line.batchId === target.batchId,
        );
        if (!batchStillUsed) {
          setBatches((batchesPrev) =>
            batchesPrev.filter((batch) => batch.id !== target.batchId),
          );
        }
      }
      return next;
    });
  }, []);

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
        };
      }),
    );
  }, []);

  const confirmLineValidation = useCallback(
    (lineId: string, patch?: LineEditablePatch) => {
      setLines((prev) =>
        prev.map((line) => {
          if (line.id !== lineId) {
            return line;
          }
          // Ne pas écraser un champ existant avec `undefined` (ex. montant
          // non parsable dans le formulaire) — cause historique de soins à 0 €.
          const cleanedPatch = Object.fromEntries(
            Object.entries(patch ?? {}).filter(([, value]) => value !== undefined),
          ) as LineEditablePatch;
          const merged: ExtractedLine = { ...line, ...cleanedPatch };
          const careExpenseId = Object.prototype.hasOwnProperty.call(
            cleanedPatch,
            'careExpenseId',
          )
            ? cleanedPatch.careExpenseId
            : merged.careExpenseId;
          // Minimisation : date / montant / intitulé + réf / code nature + type / lien / id bénéficiaire.
          const minimized: ExtractedLine = {
            id: merged.id,
            batchId: merged.batchId,
            proofType: merged.proofType,
            date: merged.date,
            amountCents: merged.amountCents,
            label: merged.label,
            reference: merged.reference,
            natureCode: merged.natureCode,
            beneficiaryId: merged.beneficiaryId,
            confidence: merged.confidence,
            careExpenseId,
            ocrSource: merged.ocrSource,
            validationStatus: careExpenseId ? 'classee' : 'a_classer',
          };
          return minimized;
        }),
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
              validationStatus: 'a_classer',
            }
          : line,
      ),
    );
  }, []);

  const applyProofSideEffects = useCallback(
    (line: ExtractedLine, careExpenseId: string) => {
      // Paiement sans montant : ne compte pas comme « Payé ».
      const nextStatus = statusFromProofLine(line);
      const paidCents = paymentAmountCents(line);

      setCareExpenses((prev) =>
        prev.map((care) => {
          if (care.id !== careExpenseId) {
            return care;
          }
          const nextNotes =
            line.proofType === 'paiement_soin' && line.reference
              ? care.notes?.includes(line.reference)
                ? care.notes
                : [care.notes, `Réf ${line.reference}`]
                    .filter(Boolean)
                    .join(' · ')
              : care.notes;
          return {
            ...care,
            // Jamais avancer vers « Payé » sans montant sur la preuve paiement.
            status:
              nextStatus != null
                ? advanceCareStatus(care.status, nextStatus)
                : care.status,
            // Paiement de soin → toujours propager le montant payé (y compris
            // si le soin était encore à 0 après une création ratée).
            ...(paidCents != null ? { amountPaidCents: paidCents } : {}),
            ...(line.label && line.proofType === 'paiement_soin'
              ? { label: line.label }
              : {}),
            ...(nextNotes !== care.notes ? { notes: nextNotes } : {}),
          };
        }),
      );

      if (line.proofType === 'releve_cpam' && line.amountCents != null) {
        setCpamReimbursements((prev) => {
          const existing = prev.find(
            (item) => item.careExpenseId === careExpenseId,
          );
          if (existing) {
            return prev.map((item) =>
              item.id === existing.id
                ? {
                    ...item,
                    amountCents: line.amountCents ?? item.amountCents,
                    paymentDate: line.date ?? item.paymentDate,
                    status: 'attendu' as ReimbursementStatus,
                    reference: line.reference ?? item.reference,
                  }
                : item,
            );
          }
          return [
            ...prev,
            {
              id: createId('cpam'),
              careExpenseId,
              amountCents: line.amountCents!,
              paymentDate: line.date,
              status: 'attendu' as const,
              reference: line.reference,
            },
          ];
        });
      }

      if (line.proofType === 'releve_mutuelle' && line.amountCents != null) {
        setMutualReimbursements((prev) => {
          const existing = prev.find(
            (item) => item.careExpenseId === careExpenseId,
          );
          if (existing) {
            return prev.map((item) =>
              item.id === existing.id
                ? {
                    ...item,
                    amountCents: line.amountCents ?? item.amountCents,
                    paymentDate: line.date ?? item.paymentDate,
                    status: 'attendu' as ReimbursementStatus,
                    reference: line.reference ?? item.reference,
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
              amountCents: line.amountCents!,
              paymentDate: line.date,
              status: 'attendu' as const,
              reference: line.reference,
            },
          ];
        });
      }

      if (line.proofType === 'virement_banque' && line.amountCents != null) {
        const haystack =
          `${line.label ?? ''} ${line.reference ?? ''}`.toLowerCase();
        const source = haystack.includes('mutuel')
          ? 'mutuelle'
          : haystack.includes('cpam')
            ? 'cpam'
            : 'inconnu';

        setCareExpenses((prev) =>
          prev.map((care) =>
            care.id === careExpenseId
              ? {
                  ...care,
                  status: advanceCareStatus(
                    care.status,
                    statusFromProofType(line.proofType, source),
                  ),
                }
              : care,
          ),
        );

        const linkedIds: string[] = [];
        if (source === 'cpam') {
          const cpam = cpamReimbursements.find(
            (item) => item.careExpenseId === careExpenseId,
          );
          if (cpam) {
            linkedIds.push(cpam.id);
            setCpamReimbursements((prev) =>
              prev.map((item) =>
                item.id === cpam.id ? { ...item, status: 'recu' } : item,
              ),
            );
          }
        }
        if (source === 'mutuelle') {
          const mutual = mutualReimbursements.find(
            (item) => item.careExpenseId === careExpenseId,
          );
          if (mutual) {
            linkedIds.push(mutual.id);
            setMutualReimbursements((prev) =>
              prev.map((item) =>
                item.id === mutual.id ? { ...item, status: 'recu' } : item,
              ),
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
        setBankTransfers((prev) => [transfer, ...prev]);
      }
    },
    [cpamReimbursements, mutualReimbursements],
  );

  /** Lignes sœurs (même réf CPAM) rattachables au même soin. */
  const collectLinkableSiblingIds = useCallback(
    (target: ExtractedLine, allLines: ExtractedLine[]): string[] => {
      if (!target.reference) {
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
      setLines((prev) => {
        const target = prev.find((line) => line.id === lineId);
        if (!target) {
          return prev;
        }
        const siblingIds = collectLinkableSiblingIds(target, prev);
        const idSet = new Set<string>([lineId, ...siblingIds]);
        const targets = prev.filter((line) => idSet.has(line.id));
        queueMicrotask(() => {
          for (const item of targets) {
            applyProofSideEffects(item, careExpenseId);
          }
        });
        return prev.map((line) =>
          idSet.has(line.id)
            ? {
                ...line,
                careExpenseId,
                validationStatus: 'classee' as const,
              }
            : line,
        );
      });
    },
    [applyProofSideEffects, collectLinkableSiblingIds],
  );

  const linkLinesToCare = useCallback(
    (lineIds: string[], careExpenseId: string) => {
      const uniqueIds = [...new Set(lineIds.filter(Boolean))];
      if (uniqueIds.length === 0) {
        return;
      }
      setLines((prev) => {
        const seeds = prev.filter((line) => uniqueIds.includes(line.id));
        if (seeds.length === 0) {
          return prev;
        }
        const idSet = new Set<string>(uniqueIds);
        for (const seed of seeds) {
          for (const siblingId of collectLinkableSiblingIds(seed, prev)) {
            idSet.add(siblingId);
          }
        }
        const targets = prev.filter((line) => idSet.has(line.id));
        queueMicrotask(() => {
          for (const target of targets) {
            applyProofSideEffects(target, careExpenseId);
          }
        });
        return prev.map((line) =>
          idSet.has(line.id)
            ? {
                ...line,
                careExpenseId,
                validationStatus: 'classee' as const,
              }
            : line,
        );
      });
    },
    [applyProofSideEffects, collectLinkableSiblingIds],
  );

  const createCareFromLine = useCallback(
    (lineId: string, options?: { includeSiblingRefs?: boolean }) => {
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
      };
      setCareExpenses((prev) => [care, ...prev]);

      setLines((prev) =>
        prev.map((item) =>
          idsToLink.has(item.id)
            ? {
                ...item,
                careExpenseId: careId,
                validationStatus: 'classee' as const,
              }
            : item,
        ),
      );
      queueMicrotask(() => {
        for (const target of targets) {
          applyProofSideEffects(target, careId);
        }
      });

      return careId;
    },
    [
      activeBeneficiaryId,
      applyProofSideEffects,
      beneficiaries,
      collectLinkableSiblingIds,
    ],
  );

  const updateCareExpense = useCallback(
    (careId: string, patch: CareExpensePatch) => {
      setCareExpenses((prev) =>
        prev.map((care) => {
          if (care.id !== careId) {
            return care;
          }
          const merged = { ...care, ...patch };
          const amount =
            typeof merged.amountPaidCents === 'number' &&
            Number.isFinite(merged.amountPaidCents)
              ? merged.amountPaidCents
              : 0;
          // Interdit : statut Payé avec montant manquant / à 0.
          if (merged.status === 'paye' && amount <= 0) {
            merged.status = 'cpam_annonce';
            merged.amountPaidCents = amount;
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

  const updateCpamReimbursement = useCallback(
    (id: string, patch: CpamPatch) => {
      setCpamReimbursements((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      );
    },
    [],
  );

  const deleteCpamReimbursement = useCallback((id: string) => {
    setCpamReimbursements((prev) => prev.filter((item) => item.id !== id));
    setBankTransfers((prev) => stripReimbursementLinks(prev, new Set([id])));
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

  const reconciliations = useMemo(
    () =>
      activeCareExpenses.map((careExpense) =>
        reconcileCareExpense({
          careExpense: backfillAmountPaidFromPayments(careExpense, lines),
          cpam: cpamReimbursements.find(
            (item) => item.careExpenseId === careExpense.id,
          ),
          mutual: mutualReimbursements.find(
            (item) => item.careExpenseId === careExpense.id,
          ),
          transfers: bankTransfers,
        }),
      ),
    [
      activeCareExpenses,
      bankTransfers,
      cpamReimbursements,
      lines,
      mutualReimbursements,
    ],
  );

  const linesToClassify = useMemo(
    () =>
      lines.filter(
        (line) =>
          (line.beneficiaryId == null ||
            line.beneficiaryId === activeBeneficiaryId) &&
          (line.validationStatus === 'a_classer' ||
            (line.validationStatus === 'validee' && !line.careExpenseId)),
      ),
    [activeBeneficiaryId, lines],
  );

  const registeredLines = useMemo(
    () =>
      lines.filter(
        (line) =>
          line.validationStatus === 'classee' &&
          (line.beneficiaryId == null ||
            line.beneficiaryId === activeBeneficiaryId),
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
      createBatchWithLines,
      updateLine,
      deleteLine,
      ignoreLine,
      confirmLineValidation,
      linkLineToCare,
      linkLinesToCare,
      unlinkLineFromCare,
      createCareFromLine,
      updateCareExpense,
      deleteCareExpense,
      updateCpamReimbursement,
      deleteCpamReimbursement,
      updateMutualReimbursement,
      deleteMutualReimbursement,
      updateBankTransfer,
      deleteBankTransfer,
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
      cpamReimbursements,
      createBatchWithLines,
      createCareFromLine,
      deleteBankTransfer,
      deleteBeneficiary,
      deleteCareExpense,
      deleteCpamReimbursement,
      deleteLine,
      deleteMutualReimbursement,
      ignoreLine,
      lines,
      linesToClassify,
      linkLineToCare,
      linkLinesToCare,
      mutualReimbursements,
      pushSnapshotNow,
      registeredLines,
      reconciliations,
      setActiveBeneficiaryId,
      syncError,
      syncStatus,
      unlinkLineFromCare,
      updateBankTransfer,
      updateBeneficiary,
      updateCareExpense,
      updateCpamReimbursement,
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
