import {
  filterRowsForActiveBeneficiary,
} from '@/domain/beneficiaire/beneficiary';
import {
  MutuelleExcelFormatError,
  parseMutuelleExcelBuffer,
} from '@/import/mutuelleExcel';
import { fetchArrayBuffer, parseExcelBufferDetailed } from '@/import/parseExcel';
import { draftFromParsedRow } from '@/hooks/import/draftFromParsedRow';
import { keepImportRows } from '@/hooks/import/keepImportRows';
import type {
  ImportAccumulator,
  ImportRunContext,
  PendingFile,
} from '@/hooks/import/types';

/** Lecture Excel fichier par fichier, y compris le modèle mutuelle. */
export async function importExcelFiles(
  excelFiles: PendingFile[],
  ctx: ImportRunContext,
  acc: ImportAccumulator,
): Promise<void> {
  for (const excel of excelFiles) {
    const fileName = excel.fileName ?? 'fichier Excel';
    try {
      const buffer = await fetchArrayBuffer(excel.uri);
      if (ctx.isMutuelle) {
        const allRows = parseMutuelleExcelBuffer(buffer);
        const rows = keepImportRows(acc, allRows);
        if (rows.length === 0 && allRows.length > 0) {
          acc.fileFailures.push({
            fileName,
            reason: 'Seulement des lignes exclues, ignorées',
          });
          continue;
        }
        if (rows.length === 0) {
          acc.fileFailures.push({
            fileName,
            reason:
              'Aucune ligne exploitable dans le modèle mutuelle (date des soins, date du virement, montant ou intitulé requis)',
          });
          continue;
        }
        for (const row of rows) {
          acc.drafts.push({
            proofType: ctx.proofType,
            date: row.date,
            paymentDate: row.paymentDate,
            amountCents: row.amountCents,
            label: row.label,
            reference: row.reference,
            beneficiaryId: ctx.activeBeneficiaryId,
            confidence: row.confidence,
            ocrSource: row.ocrSource,
          });
        }
        acc.successFileNames.push(fileName);
        continue;
      }

      const parsedExcel = parseExcelBufferDetailed(
        buffer,
        ctx.proofType,
        ctx.importCategory,
      );
      acc.excludedCount += parsedExcel.excludedCount;
      acc.ignoredBankCount += parsedExcel.ignoredCount;
      const rows = keepImportRows(acc, parsedExcel.rows);
      if (rows.length === 0) {
        acc.fileFailures.push({
          fileName,
          reason: parsedExcel.bankOperations
            ? ctx.isVirement
              ? 'Export bancaire lu : aucun crédit CPAM ou mutuelle dans ce fichier'
              : 'Export bancaire lu : aucun paiement de soin dans ce fichier'
            : `Aucune ligne ${ctx.careLabel.toLowerCase()} exploitable`,
        });
        continue;
      }
      const kept = filterRowsForActiveBeneficiary(
        rows,
        ctx.activeBeneficiary,
        ctx.beneficiaries,
        (row) => row.beneficiaryText,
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
            ctx.isCpam ? excel.id : undefined,
          ),
        );
      }
      acc.successFileNames.push(fileName);
    } catch (err) {
      acc.fileFailures.push({
        fileName,
        reason:
          err instanceof MutuelleExcelFormatError || err instanceof Error
            ? err.message
            : 'Échec de lecture Excel',
      });
    }
  }
}
