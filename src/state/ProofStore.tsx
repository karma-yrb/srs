import {
  createContext,
  useCallback,
  useContext,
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
  ProofBatch,
  ProofImage,
  ProofType,
} from '@/types/preuve';
import type {
  BankTransfer,
  CareBeneficiary,
  CareExpense,
  CareReconciliation,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

type DraftLineInput = {
  proofType: ProofType;
  date?: string;
  amountCents?: number;
  label?: string;
  beneficiary?: string;
  reference?: string;
  rawText: string;
  confidence: number;
  ocrSource: 'native' | 'fallback';
};

type ProofStoreValue = {
  beneficiaries: CareBeneficiary[];
  careExpenses: CareExpense[];
  cpamReimbursements: CpamReimbursement[];
  mutualReimbursements: MutualReimbursement[];
  bankTransfers: BankTransfer[];
  batches: ProofBatch[];
  lines: ExtractedLine[];
  reconciliations: CareReconciliation[];
  linesToClassify: ExtractedLine[];
  createBatchWithLines: (input: {
    proofType: ProofType;
    images: ProofImage[];
    drafts: DraftLineInput[];
    note?: string;
  }) => { batchId: string; lineIds: string[] };
  updateLine: (lineId: string, patch: Partial<ExtractedLine>) => void;
  confirmLineValidation: (lineId: string) => void;
  linkLineToCare: (lineId: string, careExpenseId: string) => void;
  createCareFromLine: (lineId: string) => string;
};

const ProofStoreContext = createContext<ProofStoreValue | null>(null);

export function ProofStoreProvider({ children }: { children: ReactNode }) {
  const [beneficiaries] = useState(sampleBeneficiaries);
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

  const createBatchWithLines = useCallback(
    (input: {
      proofType: ProofType;
      images: ProofImage[];
      drafts: DraftLineInput[];
      note?: string;
    }) => {
      const batchId = createId('batch');
      const batch: ProofBatch = {
        id: batchId,
        proofType: input.proofType,
        createdAt: new Date().toISOString(),
        images: input.images,
        note: input.note,
      };
      const createdLines: ExtractedLine[] = input.drafts.map((draft) => ({
        id: createId('line'),
        batchId,
        proofType: draft.proofType,
        date: draft.date,
        amountCents: draft.amountCents,
        label: draft.label,
        beneficiary: draft.beneficiary,
        reference: draft.reference,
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

  const updateLine = useCallback(
    (lineId: string, patch: Partial<ExtractedLine>) => {
      setLines((prev) =>
        prev.map((line) => (line.id === lineId ? { ...line, ...patch } : line)),
      );
    },
    [],
  );

  const confirmLineValidation = useCallback((lineId: string) => {
    setLines((prev) =>
      prev.map((line) =>
        line.id === lineId
          ? {
              ...line,
              validationStatus: line.careExpenseId ? 'classee' : 'a_classer',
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
                    status: 'attendu',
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
                    status: 'attendu',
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
        const source =
          line.label?.toLowerCase().includes('mutuel') ||
          line.rawText.toLowerCase().includes('mutuel')
            ? 'mutuelle'
            : line.label?.toLowerCase().includes('cpam') ||
                line.rawText.toLowerCase().includes('cpam')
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
        beneficiaryId: beneficiaries[0]?.id ?? 'ben-1',
        label: line?.label ?? 'Nouveau soin',
        careDate: line?.date ?? new Date().toISOString().slice(0, 10),
        amountPaidCents: line?.amountCents ?? 0,
        status: 'paye',
        notes: line?.reference ? `Réf OCR ${line.reference}` : undefined,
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
    [applyProofSideEffects, beneficiaries, lines],
  );

  const reconciliations = useMemo(
    () =>
      careExpenses.map((careExpense) =>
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
    [bankTransfers, careExpenses, cpamReimbursements, mutualReimbursements],
  );

  const linesToClassify = useMemo(
    () =>
      lines.filter(
        (line) =>
          line.validationStatus === 'a_classer' ||
          (line.validationStatus === 'validee' && !line.careExpenseId),
      ),
    [lines],
  );

  const value = useMemo<ProofStoreValue>(
    () => ({
      beneficiaries,
      careExpenses,
      cpamReimbursements,
      mutualReimbursements,
      bankTransfers,
      batches,
      lines,
      reconciliations,
      linesToClassify,
      createBatchWithLines,
      updateLine,
      confirmLineValidation,
      linkLineToCare,
      createCareFromLine,
    }),
    [
      bankTransfers,
      batches,
      beneficiaries,
      careExpenses,
      confirmLineValidation,
      cpamReimbursements,
      createBatchWithLines,
      createCareFromLine,
      lines,
      linesToClassify,
      linkLineToCare,
      mutualReimbursements,
      reconciliations,
      updateLine,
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
