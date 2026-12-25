import {
  pickBankPersistedLineFields,
  pickCpamPersistedLineFields,
} from '@/domain/cpam/cpamPersistedFields';
import type { LineDraft } from '@/hooks/import/types';
import type {
  BankPersistedLineFields,
  CpamPersistedLineFields,
  LineExtractionSource,
  ProofType,
} from '@/types/preuve';

export function draftFromParsedRow(
  proofType: ProofType,
  row: {
    date?: string;
    amountCents?: number;
    label?: string;
    reference?: string;
    natureCode?: string;
    rawText?: string;
    confidence: number;
    ocrSource: LineExtractionSource;
  } & CpamPersistedLineFields &
    BankPersistedLineFields,
  beneficiaryId: string,
  sourceDocumentId?: string,
): LineDraft {
  return {
    proofType,
    date: row.date,
    amountCents: row.amountCents,
    label: row.label,
    reference: row.reference,
    natureCode: row.natureCode,
    beneficiaryId,
    ...(sourceDocumentId ? { sourceDocumentId } : {}),
    rawText: row.rawText,
    confidence: row.confidence,
    ocrSource: row.ocrSource,
    ...pickCpamPersistedLineFields(row),
    ...pickBankPersistedLineFields(row),
  };
}
