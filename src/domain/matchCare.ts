import {
  matchingKeyFromReference,
  scoreCareAgainstCpamLine,
} from '@/domain/cpamMatching';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense, CpamReimbursement } from '@/types/remboursement';

function daysBetween(a: string, b: string): number | null {
  const da = Date.parse(a);
  const db = Date.parse(b);
  if (Number.isNaN(da) || Number.isNaN(db)) {
    return null;
  }
  return Math.abs(da - db) / (1000 * 60 * 60 * 24);
}

/**
 * Suggestions de rattachement : réf CPAM (liquidation) en priorité,
 * puis montant / date / intitulé. Le choix final reste manuel.
 */
export function suggestCareMatches(
  line: ExtractedLine,
  cares: CareExpense[],
  cpamReimbursements: CpamReimbursement[] = [],
): CareExpense[] {
  const scoped = line.beneficiaryId
    ? cares.filter((care) => care.beneficiaryId === line.beneficiaryId)
    : cares;

  const scored = scoped.map((care) => {
    const cpamForCare = cpamReimbursements.find(
      (item) => item.careExpenseId === care.id,
    );
    let score = scoreCareAgainstCpamLine(line, care, cpamForCare);

    // Filet générique (hors scores CPAM déjà comptés).
    if (
      score === 0 &&
      line.amountCents != null &&
      care.amountPaidCents === line.amountCents
    ) {
      score += 3;
    }
    if (line.date && score < 3) {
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

    const lineKey = matchingKeyFromReference(line.reference);
    if (lineKey && care.notes?.includes(lineKey)) {
      score = Math.max(score, 6);
    }

    return { care, score };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.care);
}
