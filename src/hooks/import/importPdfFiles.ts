import {
  filterRowsForActiveBeneficiary,
} from '@/domain/beneficiaire/beneficiary';
import { fetchArrayBuffer } from '@/import/parseExcel';
import { parsePdfBuffer } from '@/import/parsePdf';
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

/** Lecture PDF fichier par fichier, hors mutuelle. */
export async function importPdfFiles(
  pdfFiles: PendingFile[],
  ctx: ImportRunContext,
  acc: ImportAccumulator,
): Promise<void> {
  if (ctx.isMutuelle) {
    return;
  }
  for (const pdf of pdfFiles) {
    const fileName = pdf.fileName ?? 'fichier PDF';
    try {
      const buffer = await fetchArrayBuffer(pdf.uri);
      const parsedPdf = await parsePdfBuffer(
        buffer,
        ctx.proofType,
        ctx.importCategory,
        ctx.cpamOptions,
      );
      acc.excludedCount += parsedPdf.excludedCount ?? 0;
      acc.ignoredBankCount += parsedPdf.ignoredCount ?? 0;
      addReferenceActs(acc, parsedPdf.referenceActs, ctx.activeBeneficiaryId);
      if (ctx.isCpam && parsedPdf.fullText) {
        acc.cpamSources.push({
          documentId: pdf.id,
          text: parsedPdf.fullText,
          kind: 'pdf',
        });
      }
      const rows = keepImportRows(acc, parsedPdf.rows);
      if (rows.length === 0 && (parsedPdf.referenceActs?.length ?? 0) > 0) {
        acc.successFileNames.push(fileName);
        continue;
      }
      if (rows.length === 0 && parsedPdf.ignoredCount != null) {
        acc.fileFailures.push({
          fileName,
          reason: ctx.isVirement
            ? 'Relevé bancaire lu : aucun crédit CPAM ou mutuelle sur le compte courant'
            : 'Relevé bancaire lu : aucun paiement de soin sur le compte courant',
        });
        continue;
      }
      if (rows.length === 0) {
        acc.fileFailures.push({
          fileName,
          reason: ctx.applyCareCategory
            ? `Aucune ligne ${ctx.careLabel.toLowerCase()} (scan sans texte, ou hors catégorie ?). Exportez en image ou utilisez un PDF avec couche texte`
            : `Aucune ligne ${ctx.careLabel.toLowerCase()} (scan sans texte ?). Exportez en image ou utilisez un PDF avec couche texte`,
        });
        continue;
      }
      const kept = filterRowsForActiveBeneficiary(
        rows,
        ctx.activeBeneficiary,
        ctx.beneficiaries,
      );
      if (kept.length === 0) {
        acc.fileFailures.push({
          fileName,
          reason: `Aucune ligne ${ctx.careLabel.toLowerCase()} pour ${ctx.activeName}`,
        });
        continue;
      }
      for (const row of kept) {
        acc.drafts.push(
          draftFromParsedRow(
            ctx.proofType,
            row,
            ctx.activeBeneficiaryId,
            ctx.isCpam ? pdf.id : undefined,
          ),
        );
      }
      if (parsedPdf.paymentTotals.length > 0) {
        acc.paymentTotalLists.push(parsedPdf.paymentTotals);
      }
      if (parsedPdf.incompleteNotice) {
        acc.cpamIncompleteNotice = parsedPdf.incompleteNotice;
      }
      acc.successFileNames.push(fileName);
    } catch (err) {
      acc.fileFailures.push({
        fileName,
        reason: err instanceof Error ? err.message : 'Échec de lecture PDF',
      });
    }
  }
}
