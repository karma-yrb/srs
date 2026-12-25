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
  ImportAccumulator,
  ImportRunContext,
  PendingFile,
} from '@/hooks/import/types';
import type { LineExtractionSource } from '@/types/preuve';

/**
 * Recolle les textes CPAM image/PDF puis reparsing unique.
 * Réinitialise drafts, totaux, actes et excludedCount comme le flux d’origine.
 * N’appelle pas le parseur lui-même : il réutilise parseCpamReleveForImport.
 */
export function reparseCombinedCpamIfNeeded(
  pdfFiles: PendingFile[],
  ctx: ImportRunContext,
  acc: ImportAccumulator,
): void {
  if (!ctx.isCpam || acc.cpamSourceTexts.length === 0) {
    return;
  }
  const combinedText = acc.cpamSourceTexts.join('\f');
  if (!looksLikeCpamReleve(combinedText)) {
    return;
  }
  const combined = parseCpamReleveForImport(combinedText, ctx.cpamOptions);
  acc.drafts.length = 0;
  acc.paymentTotalLists.length = 0;
  acc.referenceActs.length = 0;
  acc.excludedCount = combined.excludedCount;
  addReferenceActs(acc, combined.referenceActs, ctx.activeBeneficiaryId);
  const kept = filterRowsForActiveBeneficiary(
    keepImportRows(
      acc,
      combined.rows.map((row) => ({
        ...row,
        rawText: [row.date, row.label, row.reference, row.natureCode]
          .filter(Boolean)
          .join(' · '),
        ocrSource: (pdfFiles.length > 0
          ? 'pdf'
          : 'native') as LineExtractionSource,
      })),
    ),
    ctx.activeBeneficiary,
    ctx.beneficiaries,
  );
  for (const result of kept) {
    acc.drafts.push(
      draftFromParsedRow(ctx.proofType, result, ctx.activeBeneficiaryId),
    );
  }
  if (combined.paymentTotals.length > 0) {
    acc.paymentTotalLists.push(combined.paymentTotals);
  }
  acc.cpamIncompleteNotice = combined.incompleteNotice;
}
