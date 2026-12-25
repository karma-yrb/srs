import { excludedRowsNotice } from '@/domain/banque/excludedLines';
import type {
  FileFailure,
  PendingKind,
} from '@/hooks/import/types';
import type { ProofSourceKind } from '@/types/preuve';

/** Texte d’une ligne extraite, pour la règle d’exclusion (Macif, Lemoine, Smartphon). */
export function excludableText(row: {
  rawText?: string;
  label?: string;
  reference?: string;
}): string {
  return [row.rawText, row.label, row.reference].filter(Boolean).join(' ');
}

/** Avis d’import affiché à la validation, jamais enregistré. */
export function composeImportNotice(input: {
  excludedCount: number;
  ignoredBankCount: number;
  referenceActCount: number;
}): string | undefined {
  const parts = [
    excludedRowsNotice(input.excludedCount),
    input.ignoredBankCount > 0
      ? `${input.ignoredBankCount} opération(s) bancaire(s) hors de ce parcours (autre sens, cotisations ou hors santé) non importée(s).`
      : undefined,
    input.referenceActCount > 0
      ? `${input.referenceActCount} acte(s) réglé(s) par la CPAM au praticien gardé(s) en référence pour rapprocher vos paiements (pas des virements reçus).`
      : undefined,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join('\n') : undefined;
}

export function uniqueSourceKind(
  kinds: PendingKind[],
): ProofSourceKind | undefined {
  const set = new Set(kinds);
  if (set.size !== 1) {
    return undefined;
  }
  return [...set][0];
}

export function mixedNote(kinds: PendingKind[]): string | undefined {
  const set = new Set(kinds);
  if (set.size <= 1) {
    return undefined;
  }
  const parts: string[] = [];
  if (set.has('image')) parts.push('image');
  if (set.has('excel')) parts.push('Excel');
  if (set.has('pdf')) parts.push('PDF');
  return `Import mixte ${parts.join(' + ')}`;
}

export function formatFileFailures(failures: FileFailure[]): string {
  return failures
    .map((failure) => `• ${failure.fileName} — ${failure.reason}`)
    .join('\n');
}

export function composeBatchNote(
  kinds: PendingKind[],
  failures: FileFailure[],
): string | undefined {
  const parts: string[] = [];
  const mixed = mixedNote(kinds);
  if (mixed) {
    parts.push(mixed);
  }
  if (failures.length > 0) {
    parts.push(
      `Échecs partiels (${failures.length}) :\n${formatFileFailures(failures)}`,
    );
  }
  return parts.length > 0 ? parts.join('\n') : undefined;
}
