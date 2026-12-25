import {
  filterRowsForActiveBeneficiary,
} from '@/domain/beneficiaire/beneficiary';
import { runOcrOnImage } from '@/ocr/runOcr';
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

/** OCR des images, hors mutuelle. Chaque photo CPAM reste un fichier source. */
export async function importImageFiles(
  imageFiles: PendingFile[],
  ctx: ImportRunContext,
  acc: ImportAccumulator,
): Promise<void> {
  if (ctx.isMutuelle || imageFiles.length === 0) {
    return;
  }
  for (const image of imageFiles) {
    const ocrParse = await runOcrOnImage(
      image.uri,
      ctx.proofType,
      ctx.importCategory,
      ctx.cpamOptions,
    );
    acc.excludedCount += ocrParse.excludedCount ?? 0;
    addReferenceActs(acc, ocrParse.referenceActs, ctx.activeBeneficiaryId);
    const kept = filterRowsForActiveBeneficiary(
      keepImportRows(acc, ocrParse.rows),
      ctx.activeBeneficiary,
      ctx.beneficiaries,
    );
    for (const result of kept) {
      acc.drafts.push(
        draftFromParsedRow(
          ctx.proofType,
          result,
          ctx.activeBeneficiaryId,
          ctx.isCpam ? image.id : undefined,
        ),
      );
    }
    if (ocrParse.paymentTotals.length > 0) {
      acc.paymentTotalLists.push(ocrParse.paymentTotals);
    }
    if (ctx.isCpam && ocrParse.fullText) {
      acc.cpamSources.push({
        documentId: image.id,
        text: ocrParse.fullText,
        kind: 'image',
      });
    }
    if (ocrParse.incompleteNotice) {
      acc.cpamIncompleteNotice = ocrParse.incompleteNotice;
    }
  }
}
