import { advanceCareStatus, statusFromProofType } from '@/domain/soin/careStatus';
import { isCpamInformationLine } from '@/domain/cpam/cpamLineRole';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense, CareStatus } from '@/types/remboursement';
import { normalizeSearchText } from '@/utils/text';

/** Montant payé porté par une preuve « paiement de soin ». */
export function paymentAmountCents(line: ExtractedLine): number | undefined {
  if (line.proofType !== 'paiement_soin') {
    return undefined;
  }
  if (line.amountCents == null || line.amountCents <= 0) {
    return undefined;
  }
  return line.amountCents;
}

/** Plus grand montant payé parmi des lignes (seed + sœurs). */
export function maxPaymentAmountCents(
  lines: ExtractedLine[],
): number | undefined {
  const amounts = lines
    .map(paymentAmountCents)
    .filter((cents): cents is number => cents != null);
  if (amounts.length === 0) {
    return undefined;
  }
  return Math.max(...amounts);
}

function normalizeLabel(value: string | undefined): string {
  return normalizeSearchText(value, 'spaces');
}

function labelsLooselyMatch(
  careLabel: string | undefined,
  lineLabel: string | undefined,
): boolean {
  const a = normalizeLabel(careLabel);
  const b = normalizeLabel(lineLabel);
  if (!a || !b) {
    return false;
  }
  return a === b || a.includes(b) || b.includes(a);
}

function sameBeneficiary(
  care: CareExpense,
  line: ExtractedLine,
): boolean {
  if (!line.beneficiaryId || !care.beneficiaryId) {
    return true;
  }
  return line.beneficiaryId === care.beneficiaryId;
}

function sameCareDate(care: CareExpense, line: ExtractedLine): boolean {
  if (!line.date || !care.careDate) {
    return true;
  }
  return line.date === care.careDate;
}

/**
 * Statut issu d’une preuve : un paiement sans montant ne compte pas comme « Payé ».
 */
export function statusFromProofLine(line: ExtractedLine): CareStatus | null {
  if (line.proofType === 'paiement_soin') {
    return paymentAmountCents(line) != null ? 'paye' : null;
  }
  if (isCpamInformationLine(line)) {
    return null;
  }
  return statusFromProofType(line.proofType);
}

/** Statut initial d’un soin à partir des lignes liées + montant payé connu. */
export function initialCareStatusFromLines(
  lines: ExtractedLine[],
  amountPaidCents: number,
): CareStatus {
  let status: CareStatus | null = amountPaidCents > 0 ? 'paye' : null;
  for (const line of lines) {
    const next = statusFromProofLine(line);
    if (next == null) {
      continue;
    }
    status = status == null ? next : advanceCareStatus(status, next);
  }
  // Jamais « Payé » sans montant : repli si aucune autre preuve n’avance.
  return status ?? 'cpam_annonce';
}

/**
 * Preuves paiement utilisables pour réparer un soin (déjà liées, ou
 * candidat unique date + libellé si le lien a été perdu).
 */
export function findPaymentLinesForCare(
  care: CareExpense,
  lines: ExtractedLine[],
): ExtractedLine[] {
  const linked = lines.filter(
    (line) =>
      line.careExpenseId === care.id && paymentAmountCents(line) != null,
  );
  if (linked.length > 0) {
    return linked;
  }

  const candidates = lines.filter((line) => {
    if (paymentAmountCents(line) == null) {
      return false;
    }
    if (line.careExpenseId && line.careExpenseId !== care.id) {
      return false;
    }
    if (!sameCareDate(care, line) || !sameBeneficiary(care, line)) {
      return false;
    }
    return labelsLooselyMatch(care.label, line.label);
  });

  // Un seul candidat date/libellé → assez sûr pour une réparation soft.
  return candidates.length === 1 ? candidates : [];
}

/**
 * Si le soin n’a pas de montant payé, le reprend depuis les preuves
 * `paiement_soin` déjà liées (ou un candidat unique non lié).
 * Ne laisse jamais le statut « Payé » si le montant reste ≤ 0.
 */
export function backfillAmountPaidFromPayments(
  care: CareExpense,
  lines: ExtractedLine[],
): CareExpense {
  const currentAmount =
    typeof care.amountPaidCents === 'number' && Number.isFinite(care.amountPaidCents)
      ? care.amountPaidCents
      : 0;

  let amountPaidCents = currentAmount > 0 ? currentAmount : 0;
  if (amountPaidCents <= 0) {
    const fromProofs = maxPaymentAmountCents(
      findPaymentLinesForCare(care, lines),
    );
    if (fromProofs != null) {
      amountPaidCents = fromProofs;
    }
  }

  let status = care.status;
  if (amountPaidCents > 0) {
    status = advanceCareStatus(status, 'paye');
  } else if (status === 'paye') {
    const linked = lines.filter((line) => line.careExpenseId === care.id);
    status = initialCareStatusFromLines(linked, 0);
  }

  if (amountPaidCents === currentAmount && status === care.status) {
    // Normalise un éventuel `undefined` / NaN persisté en snapshot.
    if (care.amountPaidCents === amountPaidCents) {
      return care;
    }
  }

  return {
    ...care,
    amountPaidCents,
    status,
  };
}

export function backfillCareExpensesFromPayments(
  cares: CareExpense[],
  lines: ExtractedLine[],
): { cares: CareExpense[]; changed: boolean } {
  let changed = false;
  const next = cares.map((care) => {
    const repaired = backfillAmountPaidFromPayments(care, lines);
    if (
      repaired.amountPaidCents !== care.amountPaidCents ||
      repaired.status !== care.status
    ) {
      changed = true;
    }
    return repaired;
  });
  return { cares: next, changed };
}

/**
 * Relie soft les preuves paiement orphelines uniques (date+libellé) au soin
 * correspondant, pour que les prochains heals / syncs restent stables.
 */
export function relinkOrphanPaymentLines(
  cares: CareExpense[],
  lines: ExtractedLine[],
): { lines: ExtractedLine[]; changed: boolean } {
  let changed = false;
  const next = lines.map((line) => {
    if (line.careExpenseId || paymentAmountCents(line) == null) {
      return line;
    }
    const matches = cares.filter((care) => {
      if (!sameCareDate(care, line) || !sameBeneficiary(care, line)) {
        return false;
      }
      return labelsLooselyMatch(care.label, line.label);
    });
    if (matches.length !== 1) {
      return line;
    }
    changed = true;
    return {
      ...line,
      careExpenseId: matches[0].id,
      validationStatus: 'classee' as const,
    };
  });
  return { lines: next, changed };
}
