import { type ImportKind } from '@/import/detectImport';
import type { CareImportCategory } from '@/domain/soin/careCategory';
import type { CareBeneficiary } from '@/types/remboursement';
import type {
  BankPersistedLineFields,
  CpamPaymentTotal,
  CpamPersistedLineFields,
  CpamReferenceAct,
  LineExtractionSource,
  ProofSourceKind,
  ProofType,
} from '@/types/preuve';

export type PendingKind = Exclude<ImportKind, 'unknown'>;

export type PendingFile = {
  id: string;
  kind: PendingKind;
  uri: string;
  fileName?: string;
};

export type FileFailure = {
  fileName: string;
  reason: string;
};

export type LineDraft = {
  proofType: ProofType;
  date?: string;
  amountCents?: number;
  label?: string;
  reference?: string;
  natureCode?: string;
  beneficiaryId?: string;
  sourceDocumentId?: string;
  rawText?: string;
  confidence: number;
  ocrSource: LineExtractionSource;
} & CpamPersistedLineFields &
  BankPersistedLineFields;

export type ImportRunContext = {
  proofType: ProofType;
  isMutuelle: boolean;
  isVirement: boolean;
  isCpam: boolean;
  applyCareCategory: boolean;
  importCategory: CareImportCategory | undefined;
  careLabel: string;
  activeBeneficiary: CareBeneficiary | undefined;
  activeBeneficiaryId: string;
  beneficiaries: CareBeneficiary[];
  activeName: string;
  cpamOptions: { activeFirstName?: string };
};

export type CpamImportSource = {
  documentId: string;
  text: string;
  kind: 'image' | 'pdf';
};

export type ImportAccumulator = {
  drafts: LineDraft[];
  paymentTotalLists: CpamPaymentTotal[][];
  referenceActs: CpamReferenceAct[];
  /** Textes CPAM par fichier source, pour reparsing sans fusionner les PDF. */
  cpamSources: CpamImportSource[];
  excludedCount: number;
  ignoredBankCount: number;
  cpamIncompleteNotice: string | undefined;
  fileFailures: FileFailure[];
  successFileNames: string[];
};

export function emptyImportAccumulator(): ImportAccumulator {
  return {
    drafts: [],
    paymentTotalLists: [],
    referenceActs: [],
    cpamSources: [],
    excludedCount: 0,
    ignoredBankCount: 0,
    cpamIncompleteNotice: undefined,
    fileFailures: [],
    successFileNames: [],
  };
}

export type { ProofSourceKind };
