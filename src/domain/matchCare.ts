import {
  groupLinesByReference,
  matchingKeyFromReference,
  scoreCareAgainstCpamLine,
  scoreCareAgainstCpamRefGroup,
  type CareRefMatchDetail,
  type CpamRefGroup,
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

export type CareMatchSuggestion = {
  care: CareExpense;
  score: number;
  reasons: string[];
  detail?: CareRefMatchDetail;
};

function refGroupForLine(
  line: ExtractedLine,
  allLines: ExtractedLine[],
): CpamRefGroup | undefined {
  const key = matchingKeyFromReference(line.reference);
  if (!key) {
    return undefined;
  }
  const pool =
    allLines.length > 0
      ? allLines.filter(
          (item) =>
            item.proofType === 'releve_cpam' || item.id === line.id,
        )
      : [line];
  return groupLinesByReference(pool).find(
    (group) => group.matchingKey === key,
  );
}

/**
 * Suggestions détaillées : score flou groupe réf (date + montant ≈ PH/HD
 * ou honoraires) prioritaire, puis filet montant/date/intitulé.
 */
export function suggestCareMatchesDetailed(
  line: ExtractedLine,
  cares: CareExpense[],
  cpamReimbursements: CpamReimbursement[] = [],
  allLines: ExtractedLine[] = [],
): CareMatchSuggestion[] {
  const scoped = line.beneficiaryId
    ? cares.filter((care) => care.beneficiaryId === line.beneficiaryId)
    : cares;

  const refGroup = refGroupForLine(line, allLines);

  const scored = scoped.map((care) => {
    const cpamForCare = cpamReimbursements.find(
      (item) => item.careExpenseId === care.id,
    );
    const reasons: string[] = [];
    let detail: CareRefMatchDetail | undefined;
    let score = 0;

    if (refGroup) {
      detail = scoreCareAgainstCpamRefGroup(care, refGroup, cpamForCare);
      score = detail.score;
      reasons.push(...detail.reasons);
    } else {
      score = scoreCareAgainstCpamLine(line, care, cpamForCare);
    }

    // Filet générique (hors scores CPAM déjà comptés).
    if (
      score < 3 &&
      line.amountCents != null &&
      care.amountPaidCents === line.amountCents
    ) {
      score += 3;
      reasons.push('même montant ligne');
    }
    if (line.date && score < 4) {
      const gap = daysBetween(line.date, care.careDate);
      if (gap != null && gap <= 7 && !reasons.some((r) => r.startsWith('date') || r.includes('même date'))) {
        score += gap === 0 ? 2 : 1;
        reasons.push(gap === 0 ? 'même date' : `date ±${Math.round(gap)} j`);
      } else if (gap != null && gap <= 30 && score < 2) {
        score += 1;
        reasons.push(`date ±${Math.round(gap)} j`);
      }
    }
    if (
      line.label &&
      care.label.toLowerCase().includes(line.label.toLowerCase().slice(0, 12))
    ) {
      score += 1;
      reasons.push('intitulé proche');
    }

    const lineKey = matchingKeyFromReference(line.reference);
    if (lineKey && care.notes?.includes(lineKey)) {
      score = Math.max(score, 6);
      if (!reasons.some((r) => r.includes('notes'))) {
        reasons.push('réf déjà dans les notes du soin');
      }
    }

    return {
      care,
      score,
      reasons: [...new Set(reasons)],
      detail,
    };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);
}

/**
 * Suggestions de rattachement : réf CPAM (liquidation) en priorité,
 * puis montant / date / intitulé. Le choix final reste manuel.
 */
export function suggestCareMatches(
  line: ExtractedLine,
  cares: CareExpense[],
  cpamReimbursements: CpamReimbursement[] = [],
  allLines: ExtractedLine[] = [],
): CareExpense[] {
  return suggestCareMatchesDetailed(
    line,
    cares,
    cpamReimbursements,
    allLines,
  ).map((item) => item.care);
}
