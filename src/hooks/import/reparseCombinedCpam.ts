import {
  filterRowsForActiveBeneficiary,
} from '@/domain/beneficiaire/beneficiary';
import {
  looksLikeCpamReleve,
  parseCpamReleveForImport,
} from '@/ocr/parseCpamReleve';
import { draftFromParsedRow } from '@/hooks/import/draftFromParsedRow';
import {
  addReferenceActs,
  keepImportRows,
} from '@/hooks/import/keepImportRows';
import type {
  CpamImportSource,
  ImportAccumulator,
  ImportRunContext,
} from '@/hooks/import/types';
import type { LineExtractionSource } from '@/types/preuve';

type CpamReparseDocument = {
  documentId: string;
  text: string;
  ocrSource: LineExtractionSource;
};

/**
 * Recolle les pages photo d’un même envoi, puis reparsing.
 * Chaque PDF reste un document distinct : deux relevés identiques
 * dans le même envoi restent comparés entre eux.
 * N’appelle pas le parseur lui-même : il réutilise parseCpamReleveForImport.
 */
export function reparseCombinedCpamIfNeeded(
  ctx: ImportRunContext,
  acc: ImportAccumulator,
): void {
  if (!ctx.isCpam || acc.cpamSources.length === 0) {
    return;
  }

  const documents = cpamReparseDocuments(acc.cpamSources).filter((document) =>
    looksLikeCpamReleve(document.text),
  );
  if (documents.length === 0) {
    return;
  }

  acc.drafts.length = 0;
  acc.paymentTotalLists.length = 0;
  acc.referenceActs.length = 0;
  acc.excludedCount = 0;
  acc.cpamIncompleteNotice = undefined;

  for (const document of documents) {
    const parsed = parseCpamReleveForImport(document.text, ctx.cpamOptions);
    acc.excludedCount += parsed.excludedCount;
    addReferenceActs(acc, parsed.referenceActs, ctx.activeBeneficiaryId);
    const kept = filterRowsForActiveBeneficiary(
      keepImportRows(
        acc,
        parsed.rows.map((row) => ({
          ...row,
          rawText: [row.date, row.label, row.reference, row.natureCode]
            .filter(Boolean)
            .join(' · '),
          ocrSource: document.ocrSource,
        })),
      ),
      ctx.activeBeneficiary,
      ctx.beneficiaries,
    );
    for (const result of kept) {
      acc.drafts.push(
        draftFromParsedRow(
          ctx.proofType,
          result,
          ctx.activeBeneficiaryId,
          document.documentId,
        ),
      );
    }
    if (parsed.paymentTotals.length > 0) {
      acc.paymentTotalLists.push(parsed.paymentTotals);
    }
    if (parsed.incompleteNotice) {
      acc.cpamIncompleteNotice = parsed.incompleteNotice;
    }
  }
}

/** Photos du même envoi : un relevé recollé. Chaque PDF : son propre document. */
function cpamReparseDocuments(
  sources: CpamImportSource[],
): CpamReparseDocument[] {
  const images = sources.filter((source) => source.kind === 'image');
  const pdfs = sources.filter((source) => source.kind === 'pdf');
  const documents: CpamReparseDocument[] = [];
  if (images.length > 0) {
    documents.push({
      documentId: images.map((source) => source.documentId).join('+'),
      text: images.map((source) => source.text).join('\f'),
      ocrSource: 'native',
    });
  }
  for (const pdf of pdfs) {
    documents.push({
      documentId: pdf.documentId,
      text: pdf.text,
      ocrSource: 'pdf',
    });
  }
  return documents;
}
