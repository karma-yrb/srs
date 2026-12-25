import {
  groupLinesByReference,
  matchingKeyFromReference,
  scoreCareAgainstCpamLine,
  scoreCareAgainstCpamRefGroup,
  type CareRefMatchDetail,
  type CpamRefGroup,
} from '@/domain/cpam/cpamMatching';
import { careMatchProximity } from '@/domain/soin/careLabelMatch';
import { paymentAmountCents } from '@/domain/soin/carePaidFromProof';
import { isMutualLotParent, isZeroMutualLotCare } from '@/domain/mutuelle/mutualLotFields';
import { mutuelleCareMatchDate } from '@/domain/mutuelle/mutuelleDates';
import type { ExtractedLine, ProofType } from '@/types/preuve';
import type {
  BankTransfer,
  CareExpense,
  CareExpenseCategory,
  CareStatus,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';
import { careSuggestionDateAllowed, daysBetweenIso } from '@/utils/date';

export type CareMatchSuggestion = {
  care: CareExpense;
  score: number;
  reasons: string[];
  detail?: CareRefMatchDetail;
};

/** Étapes du parcours de remboursement (complémentaires entre elles). */
export type CareJourneyStep = 'depense' | 'cpam' | 'mutuelle' | 'virement';

export type CareJourneyPresence = Record<CareJourneyStep, boolean>;

export type CareMatchContext = {
  cpamReimbursements?: CpamReimbursement[];
  mutualReimbursements?: MutualReimbursement[];
  bankTransfers?: BankTransfer[];
  allLines?: ExtractedLine[];
  /** Catégorie UI / suggérée pour la ligne à rattacher. */
  lineCategory?: CareExpenseCategory | null;
  /** Tags UI + suggestions soft (libellés). */
  lineTagLabels?: string[];
  /** Tags des soins résolus id → libellés. */
  careTagLabelsById?: Record<string, string[]>;
};

const STATUS_HAS_CPAM: ReadonlySet<CareStatus> = new Set([
  'cpam_annonce',
  'cpam_vire',
]);

const STATUS_HAS_MUTUELLE: ReadonlySet<CareStatus> = new Set([
  'mutuelle_annonce',
  'mutuelle_vire',
  'clos',
]);

const STATUS_HAS_VIREMENT: ReadonlySet<CareStatus> = new Set([
  'cpam_vire',
  'mutuelle_vire',
  'clos',
]);

export function proofTypeToJourneyStep(proofType: ProofType): CareJourneyStep {
  switch (proofType) {
    case 'paiement_soin':
      return 'depense';
    case 'releve_cpam':
      return 'cpam';
    case 'releve_mutuelle':
      return 'mutuelle';
    case 'virement_banque':
      return 'virement';
  }
}

function linkedLinesForCare(
  careId: string,
  allLines: ExtractedLine[],
): ExtractedLine[] {
  return allLines.filter((line) => line.careExpenseId === careId);
}

function careHasLinkedTransfer(
  careId: string,
  cpamReimbursements: CpamReimbursement[],
  mutualReimbursements: MutualReimbursement[],
  bankTransfers: BankTransfer[],
): boolean {
  const reimbursementIds = new Set<string>();
  for (const item of cpamReimbursements) {
    if (item.careExpenseId === careId) {
      reimbursementIds.add(item.id);
    }
  }
  for (const item of mutualReimbursements) {
    if (item.careExpenseId === careId) {
      reimbursementIds.add(item.id);
    }
  }
  if (reimbursementIds.size === 0) {
    return false;
  }
  return bankTransfers.some((transfer) =>
    transfer.linkedReimbursementIds.some((id) => reimbursementIds.has(id)),
  );
}

/**
 * Présence des étapes déjà couvertes sur un soin (preuves liées, entités
 * remboursement / virement, ou statut quand les entités manquent encore).
 *
 * Une preuve déjà rattachée compte même sans montant (anti multi-paiements /
 * multi-virements croisés).
 */
export function careJourneyPresence(
  care: CareExpense,
  context: CareMatchContext = {},
): CareJourneyPresence {
  const allLines = context.allLines ?? [];
  const cpamReimbursements = context.cpamReimbursements ?? [];
  const mutualReimbursements = context.mutualReimbursements ?? [];
  const bankTransfers = context.bankTransfers ?? [];
  const linked = linkedLinesForCare(care.id, allLines);

  const depense =
    care.amountPaidCents > 0 ||
    linked.some((line) => line.proofType === 'paiement_soin') ||
    linked.some((line) => paymentAmountCents(line) != null);

  const cpam =
    cpamReimbursements.some((item) => item.careExpenseId === care.id) ||
    linked.some((line) => line.proofType === 'releve_cpam') ||
    (!depense && STATUS_HAS_CPAM.has(care.status));

  const mutuelle =
    mutualReimbursements.some((item) => item.careExpenseId === care.id) ||
    linked.some((line) => line.proofType === 'releve_mutuelle') ||
    (!depense && STATUS_HAS_MUTUELLE.has(care.status));

  const virement =
    careHasLinkedTransfer(
      care.id,
      cpamReimbursements,
      mutualReimbursements,
      bankTransfers,
    ) ||
    linked.some((line) => line.proofType === 'virement_banque') ||
    (!depense && STATUS_HAS_VIREMENT.has(care.status));

  return { depense, cpam, mutuelle, virement };
}

/**
 * Suggestions « rattacher » : uniquement des étapes complémentaires, et
 * jamais un soin déjà pourvu de la même étape (1 paiement / 1 CPAM /
 * 1 mutuelle / 1 virement max — pas d’asso croisées multi).
 * - Depuis une dépense → CPAM / mutuelle / virement (jamais d’autres dépenses).
 * - Depuis CPAM / mutuelle / virement → privilégier la dépense de référence
 *   (et les soins auxquels cette étape manque encore).
 */
export function isComplementaryCareSuggestion(
  line: ExtractedLine,
  care: CareExpense,
  context: CareMatchContext = {},
): boolean {
  const step = proofTypeToJourneyStep(line.proofType);
  const presence = careJourneyPresence(care, context);

  // Déjà lié pour cette étape → ne plus proposer (acte↔CPAM, etc.).
  if (presence[step]) {
    return false;
  }

  if (step === 'depense') {
    // Uniquement des soins déjà avancés côté CPAM / mutuelle / virement,
    // et sans paiement déjà rattaché.
    return presence.cpam || presence.mutuelle || presence.virement;
  }

  // CPAM / mutuelle / virement : étape manquante seulement.
  return true;
}

function complementaryBoost(
  step: CareJourneyStep,
  presence: CareJourneyPresence,
): { score: number; reason?: string } {
  if (step === 'depense') {
    if (presence.cpam) {
      return { score: 2, reason: 'étape complémentaire · CPAM' };
    }
    if (presence.mutuelle) {
      return { score: 2, reason: 'étape complémentaire · mutuelle' };
    }
    if (presence.virement) {
      return { score: 2, reason: 'étape complémentaire · virement' };
    }
    return { score: 0 };
  }

  if (presence.depense) {
    return { score: 3, reason: 'dépense de référence' };
  }

  const missingOthers: CareJourneyStep[] = (
    ['cpam', 'mutuelle', 'virement'] as const
  ).filter((item) => item !== step && !presence[item]);
  if (missingOthers.length < 2) {
    return { score: 1, reason: 'étape manquante du parcours' };
  }
  return { score: 0 };
}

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
 * Filtre : uniquement des étapes complémentaires du parcours.
 */
export function suggestCareMatchesDetailed(
  line: ExtractedLine,
  cares: CareExpense[],
  cpamReimbursements: CpamReimbursement[] = [],
  allLines: ExtractedLine[] = [],
  mutualReimbursements: MutualReimbursement[] = [],
  bankTransfers: BankTransfer[] = [],
  matchHints: Pick<
    CareMatchContext,
    'lineCategory' | 'lineTagLabels' | 'careTagLabelsById'
  > = {},
): CareMatchSuggestion[] {
  if (isMutualLotParent(line) || isZeroMutualLotCare(line)) {
    return [];
  }

  const scoped = line.beneficiaryId
    ? cares.filter((care) => care.beneficiaryId === line.beneficiaryId)
    : cares;

  const context: CareMatchContext = {
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers,
    allLines,
    ...matchHints,
  };

  const refGroup = refGroupForLine(line, allLines);
  const isPayment = line.proofType === 'paiement_soin';
  const step = proofTypeToJourneyStep(line.proofType);
  const careMatchDate =
    line.proofType === 'releve_mutuelle'
      ? mutuelleCareMatchDate(line)
      : line.date;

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

    const careTagLabels = context.careTagLabelsById?.[care.id] ?? [];
    const proximity = careMatchProximity({
      lineLabel: line.label,
      natureCode: line.natureCode,
      lineCategory: context.lineCategory,
      lineTagLabels: context.lineTagLabels,
      care,
      careTagLabels,
    });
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

    if (careMatchDate && score < 4) {
      const gap = daysBetweenIso(careMatchDate, care.careDate);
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
      score += 3;
      reasons.push('catégorie / spécialité alignée');
    } else if (proximity === 'weak' && !isPayment) {
      score += 1;
      reasons.push('intitulé proche');
    } else if (proximity === 'conflict') {
      // Pénalité forte : spécialiste/psy ↔ généraliste/remplaçant.
      score = Math.max(0, score - 6);
      reasons.push('catégorie / spécialité distinctes');
    }

    const lineKey = matchingKeyFromReference(line.reference);
    if (lineKey && care.notes?.includes(lineKey)) {
      score = Math.max(score, 6);
      if (!reasons.some((r) => r.includes('notes'))) {
        reasons.push('réf déjà dans les notes du soin');
      }
    }

    const presence = careJourneyPresence(care, context);
    const boost = complementaryBoost(step, presence);
    if (boost.score > 0) {
      score += boost.score;
      if (boost.reason) {
        reasons.push(boost.reason);
      }
    }

    return {
      care,
      score,
      reasons: [...new Set(reasons)],
      detail,
      proximity,
      complementary: isComplementaryCareSuggestion(line, care, context),
    };
  });

  return scored
    .filter((item) => {
      if (!item.complementary) {
        return false;
      }
      if (item.score <= 0) {
        return false;
      }
      // Suggestions seulement : le choix manuel reste hors de cette fenêtre.
      if (
        !careSuggestionDateAllowed(
          line.proofType,
          careMatchDate,
          item.care.careDate,
        )
      ) {
        return false;
      }
      // Jamais suggérer un conflit de catégorie / spécialité / tags.
      if (item.proximity === 'conflict') {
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
              r.includes('notes') ||
              r.includes('étape complémentaire'),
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
 * Uniquement des étapes complémentaires du parcours.
 */
export function suggestCareMatches(
  line: ExtractedLine,
  cares: CareExpense[],
  cpamReimbursements: CpamReimbursement[] = [],
  allLines: ExtractedLine[] = [],
  mutualReimbursements: MutualReimbursement[] = [],
  bankTransfers: BankTransfer[] = [],
  matchHints: Pick<
    CareMatchContext,
    'lineCategory' | 'lineTagLabels' | 'careTagLabelsById'
  > = {},
): CareExpense[] {
  return suggestCareMatchesDetailed(
    line,
    cares,
    cpamReimbursements,
    allLines,
    mutualReimbursements,
    bankTransfers,
    matchHints,
  ).map((item) => item.care);
}

const VISIBLE_CARE_SUGGESTIONS = 3;
const CARE_SCORE_FOLD_GAP = 2;

/**
 * Suggestions visibles d’emblée : au plus 3, proches du meilleur score.
 * Le reste est replié pour garder la relecture lisible.
 */
export function splitCareSuggestionsForDisplay(
  suggestions: CareMatchSuggestion[],
): { visible: CareMatchSuggestion[]; folded: CareMatchSuggestion[] } {
  const sorted = [...suggestions].sort((a, b) => b.score - a.score);
  const best = sorted[0]?.score ?? 0;
  const visible: CareMatchSuggestion[] = [];
  const folded: CareMatchSuggestion[] = [];
  for (const item of sorted) {
    if (
      visible.length < VISIBLE_CARE_SUGGESTIONS &&
      (visible.length === 0 || item.score >= best - CARE_SCORE_FOLD_GAP)
    ) {
      visible.push(item);
    } else {
      folded.push(item);
    }
  }
  return { visible, folded };
}
