import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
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
import { advanceCareStatus, statusFromProofType } from '@/domain/careStatus';
import { reconcileCareExpense } from '@/domain/resteACharge';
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
  CareStatus,
  CpamReimbursement,
  MutualReimbursement,
  ReimbursementStatus,
} from '@/types/remboursement';
import { loadJson, saveJson } from '@/utils/persist';

const BENEFICIARIES_KEY = 'srs.beneficiaries';
const ACTIVE_BENEFICIARY_KEY = 'srs.activeBeneficiaryId';

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function loadBeneficiaries(): CareBeneficiary[] {
  const stored = loadJson<CareBeneficiary[] | null>(BENEFICIARIES_KEY, null);
  if (
    Array.isArray(stored) &&
    stored.length > 0 &&
    stored.every(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.firstName === 'string' &&
        typeof item.lastName === 'string',
    )
  ) {
    return stored;
  }
  return sampleBeneficiaries;
}

function loadActiveId(beneficiaries: CareBeneficiary[]): string {
  const stored = loadJson<string | null>(ACTIVE_BENEFICIARY_KEY, null);
  if (stored && beneficiaries.some((item) => item.id === stored)) {
    return stored;
  }
  return beneficiaries[0]?.id ?? 'ben-1';
}

type DraftLineInput = {
  proofType: ProofType;
  date?: string;
  amountCents?: number;
  label?: string;
  reference?: string;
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
  unlinkLineFromCare: (lineId: string) => void;
  createCareFromLine: (lineId: string) => string;
  updateCareExpense: (careId: string, patch: CareExpensePatch) => void;
  deleteCareExpense: (careId: string) => void;
  updateCpamReimbursement: (id: string, patch: CpamPatch) => void;
  deleteCpamReimbursement: (id: string) => void;
  updateMutualReimbursement: (id: string, patch: MutualPatch) => void;
  deleteMutualReimbursement: (id: string) => void;
  updateBankTransfer: (id: string, patch: BankTransferPatch) => void;
  deleteBankTransfer: (id: string) => void;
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
  const [beneficiaries, setBeneficiaries] = useState(loadBeneficiaries);
  const [activeBeneficiaryId, setActiveBeneficiaryIdState] = useState(() =>
    loadActiveId(loadBeneficiaries()),
  );
  const [careExpenses, setCareExpenses] = useState(sampleCareExpenses);
  const [cpamReimbursements, setCpamReimbursements] = useState(
    sampleCpamReimbursements,
  );
  const [mutualReimbursements, setMutualReimbursements] = useState(
    sampleMutualReimbursements,
  );
  const [bankTransfers, setBankTransfers] = useState(sampleBankTransfers);
  const [batches, setBatches] = useState<ProofBatch[]>([]);
  const [lines, setLines] = useState<ExtractedLine[]>([]);

  useEffect(() => {
    saveJson(BENEFICIARIES_KEY, beneficiaries);
  }, [beneficiaries]);

  useEffect(() => {
    saveJson(ACTIVE_BENEFICIARY_KEY, activeBeneficiaryId);
  }, [activeBeneficiaryId]);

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
    setLines((prev) =>
      prev.map((line) => {
        if (line.id !== lineId) {
          return line;
        }
        const next: ExtractedLine = { ...line, ...patch };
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
        return next;
      }),
    );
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
          const merged: ExtractedLine = { ...line, ...patch };
          const careExpenseId = Object.prototype.hasOwnProperty.call(
            patch ?? {},
            'careExpenseId',
          )
            ? patch?.careExpenseId
            : merged.careExpenseId;
          // Minimisation : date / montant / intitulé + type / lien / id bénéficiaire.
          const minimized: ExtractedLine = {
            id: merged.id,
            batchId: merged.batchId,
            proofType: merged.proofType,
            date: merged.date,
            amountCents: merged.amountCents,
            label: merged.label,
            reference: merged.reference,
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
      const nextStatus = statusFromProofType(line.proofType);

      setCareExpenses((prev) =>
        prev.map((care) =>
          care.id === careExpenseId
            ? {
                ...care,
                status: advanceCareStatus(care.status, nextStatus),
                ...(line.proofType === 'paiement_soin' && line.amountCents
                  ? { amountPaidCents: line.amountCents }
                  : {}),
                ...(line.label && line.proofType === 'paiement_soin'
                  ? { label: line.label }
                  : {}),
              }
            : care,
        ),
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

  const linkLineToCare = useCallback(
    (lineId: string, careExpenseId: string) => {
      setLines((prev) => {
        const target = prev.find((line) => line.id === lineId);
        if (!target) {
          return prev;
        }
        queueMicrotask(() => {
          applyProofSideEffects(target, careExpenseId);
        });
        return prev.map((line) =>
          line.id === lineId
            ? {
                ...line,
                careExpenseId,
                validationStatus: 'classee',
              }
            : line,
        );
      });
    },
    [applyProofSideEffects],
  );

  const createCareFromLine = useCallback(
    (lineId: string) => {
      const line = lines.find((item) => item.id === lineId);
      const careId = createId('care');
      const care: CareExpense = {
        id: careId,
        beneficiaryId:
          line?.beneficiaryId ??
          activeBeneficiaryId ??
          beneficiaries[0]?.id ??
          'ben-1',
        label: line?.label ?? 'Nouveau soin',
        careDate: line?.date ?? new Date().toISOString().slice(0, 10),
        amountPaidCents: line?.amountCents ?? 0,
        status: 'paye' as CareStatus,
        notes: line?.reference ? `Réf ${line.reference}` : undefined,
      };
      setCareExpenses((prev) => [care, ...prev]);
      setLines((prev) =>
        prev.map((item) =>
          item.id === lineId
            ? {
                ...item,
                careExpenseId: careId,
                validationStatus: 'classee',
              }
            : item,
        ),
      );
      if (line) {
        queueMicrotask(() => {
          applyProofSideEffects(line, careId);
        });
      }
      return careId;
    },
    [activeBeneficiaryId, applyProofSideEffects, beneficiaries, lines],
  );

  const updateCareExpense = useCallback(
    (careId: string, patch: CareExpensePatch) => {
      setCareExpenses((prev) =>
        prev.map((care) =>
          care.id === careId ? { ...care, ...patch } : care,
        ),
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
          careExpense,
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
      mutualReimbursements,
      registeredLines,
      reconciliations,
      setActiveBeneficiaryId,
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
