import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense } from '@/types/remboursement';

function daysBetween(a: string, b: string): number | null {
  const da = Date.parse(a);
  const db = Date.parse(b);
  if (Number.isNaN(da) || Number.isNaN(db)) {
    return null;
  }
  return Math.abs(da - db) / (1000 * 60 * 60 * 24);
}

/**
 * Suggestions de rattachement MVP : montant exact puis date proche.
 * Le choix final reste manuel.
 */
export function suggestCareMatches(
  line: ExtractedLine,
  cares: CareExpense[],
): CareExpense[] {
  const scoped = line.beneficiaryId
    ? cares.filter((care) => care.beneficiaryId === line.beneficiaryId)
    : cares;

  const scored = scoped.map((care) => {
    let score = 0;
    if (
      line.amountCents != null &&
      care.amountPaidCents === line.amountCents
    ) {
      score += 3;
    }
    if (line.date) {
      const gap = daysBetween(line.date, care.careDate);
      if (gap != null && gap <= 7) {
        score += 2;
      } else if (gap != null && gap <= 30) {
        score += 1;
      }
    }
    if (
      line.label &&
      care.label.toLowerCase().includes(line.label.toLowerCase().slice(0, 12))
    ) {
      score += 1;
    }
    return { care, score };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.care);
}
