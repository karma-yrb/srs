/**
 * Rapprochement d’un paiement de soin (débit bancaire) avec les actes CPAM
 * « réglé au destinataire » gardés en référence sur les lots de relevé.
 * Ces actes ne sont jamais des virements reçus : ils expliquent seulement
 * pourquoi le débit est inférieur au montant de l’acte.
 */

import type { CpamReferenceAct, ExtractedLine, ProofBatch } from '@/types/preuve';
import {
  PAYMENT_BANK_LOOKBACK_DAYS,
  formatDisplayDate,
  signedCalendarDays,
} from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';
import type { SuggestionProbability } from '@/domain/rapprochement/matchBankTransfer';

export type PaymentReferenceMatch = {
  act: CpamReferenceAct;
  probability: SuggestionProbability;
  title: string;
  detail: string;
  /** Jours entre l’acte et l’opération bancaire (valeur absolue). */
  dayGap: number;
};

const PROBABILITY_RANK: Record<SuggestionProbability, number> = {
  forte: 0,
  moyenne: 1,
  faible: 2,
};

export function collectReferenceActs(
  batches: ProofBatch[],
  beneficiaryId?: string,
): CpamReferenceAct[] {
  const acts: CpamReferenceAct[] = [];
  const seen = new Set<string>();
  for (const batch of batches) {
    for (const act of batch.referenceActs ?? []) {
      if (beneficiaryId && act.beneficiaryId && act.beneficiaryId !== beneficiaryId) {
        continue;
      }
      const key = `${act.date}|${act.paidCents}|${act.settledCents}|${act.reference ?? ''}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      acts.push(act);
    }
  }
  return acts;
}

/**
 * Classe les actes de référence pour un débit, par date d’opération puis
 * montant. Montant égal au reste à charge (payé − réglé) : très probable.
 */
export function matchPaymentToReferenceActs(input: {
  line: Pick<ExtractedLine, 'proofType' | 'date' | 'amountCents' | 'beneficiaryId'>;
  batches: ProofBatch[];
}): PaymentReferenceMatch[] {
  const { line } = input;
  if (line.proofType !== 'paiement_soin' || line.amountCents == null || !line.date) {
    return [];
  }
  const amount = Math.abs(line.amountCents);
  const matches: PaymentReferenceMatch[] = [];

  for (const act of collectReferenceActs(input.batches, line.beneficiaryId)) {
    const signed = signedCalendarDays(line.date, act.date);
    if (signed == null || signed < -1 || signed > PAYMENT_BANK_LOOKBACK_DAYS) {
      continue;
    }
    const dayGap = Math.abs(signed);
    const rest = act.paidCents - act.settledCents;
    const actDay = formatDisplayDate(act.date);
    const settled = centsToEuroLabel(act.settledCents);

    if (rest > 0 && amount === rest) {
      matches.push({
        act,
        dayGap,
        probability: dayGap === 0 ? 'forte' : 'moyenne',
        title: `Réglé par la CPAM au praticien ${settled}, reste payé ${centsToEuroLabel(rest)}`,
        detail: `Acte ${act.natureCodes} du ${actDay} · ${centsToEuroLabel(act.paidCents)} au total`,
      });
      continue;
    }
    if (amount === act.paidCents) {
      matches.push({
        act,
        dayGap,
        probability: dayGap === 0 ? 'moyenne' : 'faible',
        title: `Montant de l’acte ${act.natureCodes} · ${centsToEuroLabel(act.paidCents)}`,
        detail: `Le ${actDay} · la CPAM a aussi réglé ${settled} au praticien : vérifiez le montant payé`,
      });
      continue;
    }
    if (dayGap === 0) {
      matches.push({
        act,
        dayGap,
        probability: 'faible',
        title: `Même jour qu’un acte réglé par la CPAM (${settled})`,
        detail: `Acte ${act.natureCodes} · reste attendu ${centsToEuroLabel(Math.max(0, rest))}, débit ${centsToEuroLabel(amount)}`,
      });
    }
  }

  return matches.sort(
    (a, b) =>
      PROBABILITY_RANK[a.probability] - PROBABILITY_RANK[b.probability] ||
      a.dayGap - b.dayGap ||
      Math.abs(a.act.paidCents - a.act.settledCents - amount) -
        Math.abs(b.act.paidCents - b.act.settledCents - amount),
  );
}
