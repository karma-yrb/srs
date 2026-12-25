import {
  isCpamInformationLine,
  isCpamRetenueARetenirLabel,
} from '@/domain/cpam/cpamLineRole';
import {
  pickBankPersistedLineFields,
  pickCpamPersistedLineFields,
} from '@/domain/cpam/cpamPersistedFields';
import { minimizeValidatedLine } from '@/domain/preuves/validatePaymentCare';
import type {
  BankPersistedLineFields,
  CpamPersistedLineFields,
  ExtractedLine,
  LineExtractionSource,
  ProofType,
} from '@/types/preuve';

export type CpamImportDraft = {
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

/**
 * Construit les lignes d’un import.
 * Les lignes CPAM « pour information » sont enregistrées tout de suite
 * (`classee`, texte source effacé), sans soin. Les versements et les
 * retenues déjà prélevées restent `a_valider`. Les montants extraits
 * ne sont pas réécrits.
 */
export function buildImportedExtractedLines(input: {
  batchId: string;
  drafts: CpamImportDraft[];
  createId: (prefix: string) => string;
}): ExtractedLine[] {
  return input.drafts.map((draft) => {
    const persisted = pickCpamPersistedLineFields(draft);
    const role =
      persisted.role ??
      (draft.proofType === 'releve_cpam' &&
      isCpamRetenueARetenirLabel(draft.label)
        ? 'retenue_constatee'
        : undefined);
    const line: ExtractedLine = {
      id: input.createId('line'),
      batchId: input.batchId,
      proofType: draft.proofType,
      date: draft.date,
      amountCents: draft.amountCents,
      label: draft.label,
      reference: draft.reference,
      natureCode: draft.natureCode,
      beneficiaryId: draft.beneficiaryId,
      ...(draft.sourceDocumentId
        ? { sourceDocumentId: draft.sourceDocumentId }
        : {}),
      rawText: draft.rawText,
      confidence: draft.confidence,
      validationStatus: 'a_valider',
      ocrSource: draft.ocrSource,
      ...persisted,
      ...pickBankPersistedLineFields(draft),
      ...(role ? { role } : {}),
    };
    if (isCpamInformationLine(line)) {
      return minimizeValidatedLine(line, { validationStatus: 'classee' });
    }
    return line;
  });
}

/** Première ligne du lot encore à valider, dans l’ordre d’extraction. */
export function firstPendingImportedLineId(
  lines: ExtractedLine[],
): string | undefined {
  return lines.find((line) => line.validationStatus === 'a_valider')?.id;
}
