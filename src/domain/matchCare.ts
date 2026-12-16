import {
  groupLinesByReference,
  matchingKeyFromReference,
  scoreCareAgainstCpamLine,
  scoreCareAgainstCpamRefGroup,
  type CareRefMatchDetail,
  type CpamRefGroup,
} from '@/domain/cpamMatching';
import { labelProximity } from '@/domain/careLabelMatch';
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
 * ou honoraires) prioritaire, puis filet montant/date/intitulé resserré
 * (surtout pour paiement_soin → soins à 0 € / spécialités distinctes).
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
  const isPayment = line.proofType === 'paiement_soin';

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

    const proximity = labelProximity(line.label, care.label);
    const hasStrongLabel = proximity === 'strong';

    // Filet générique (hors scores CPAM déjà comptés).
    if (
      score < 3 &&
      line.amountCents != null &&
      care.amountPaidCents > 0 &&
      care.amountPaidCents === line.amountCents
    ) {
      score += 3;
      reasons.push('même montant ligne');
    }

    if (line.date && score < 4) {
      const gap = daysBetween(line.date, care.careDate);
      const alreadyDated = reasons.some(
        (r) => r.startsWith('date') || r.includes('même date'),
      );
      if (gap != null && !alreadyDated) {
        if (gap === 0) {
          score += 2;
          reasons.push('même date');
        } else if (gap <= 7) {
          score += 1;
          reasons.push(`date ±${Math.round(gap)} j`);
        } else if (isPayment) {
          // Paiement → soin : pas au-delà de 14 j, et seulement avec
          // un autre signal fort (spécialité / montant).
          if (gap <= 14 && (hasStrongLabel || care.amountPaidCents > 0)) {
            score += 1;
            reasons.push(`date ±${Math.round(gap)} j`);
          }
        } else if (gap <= 14 && score < 2) {
          score += 1;
          reasons.push(`date ±${Math.round(gap)} j`);
        }
      }
    }

    if (proximity === 'strong') {
      score += 2;
      reasons.push('même spécialité');
    } else if (proximity === 'weak' && !isPayment) {
      score += 1;
      reasons.push('intitulé proche');
    } else if (proximity === 'conflict') {
      // Pénalité : ORL ↔ généraliste ne doit pas rester en suggestion faible.
      score = Math.max(0, score - 2);
      reasons.push('spécialités distinctes');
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
      proximity,
    };
  });

  return scored
    .filter((item) => {
      if (item.score <= 0) {
        return false;
      }
      if (item.proximity === 'conflict' && item.score < 4) {
        return false;
      }
      // Paiement → soin à 0 € : exclure sans signal fort (spécialité / même jour /
      // montant / réf). Évite les « Mutuelle annoncée · 0,00 € · date ±27 j ».
      if (isPayment && item.care.amountPaidCents <= 0) {
        const strong =
          item.proximity === 'strong' ||
          item.reasons.some(
            (r) =>
              r === 'même date' ||
              r === 'même montant ligne' ||
              r.includes('réf') ||
              r.includes('notes'),
          );
        if (!strong || item.score < 2) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => b.score - a.score)
    .map(({ care, score, reasons, detail }) => ({
      care,
      score,
      reasons,
      detail,
    }));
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
