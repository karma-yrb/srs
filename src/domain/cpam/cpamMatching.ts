/**
 * Clés de rapprochement CPAM : la `réf` de liquidation regroupe les lignes
 * (PH7+HD7+HDR+FRT, ou consultation + PFH). Les codes nature classent seulement.
 */

import {
  isConsultationNatureCode,
  isPharmacyNatureCode,
  normalizeNatureCode,
  natureFamily,
} from '@/domain/cpam/cpamNatureCodes';
import { isDeferredCpamRetenue } from '@/domain/cpam/cpamRetenueMatching';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense, CpamReimbursement } from '@/types/remboursement';
import { daysBetweenIso } from '@/utils/date';

export type CpamOperationKind = 'pharmacie' | 'consultation' | 'autre';

export type CpamRefGroup = {
  /** Clé normalisée (= reference stockée, ex. 0010-2536410005252). */
  matchingKey: string;
  reference: string;
  kind: CpamOperationKind;
  lines: ExtractedLine[];
  /** Somme des montants versés (signés). */
  totalVersedCents: number;
  /** Somme des versés positifs (hors retenues). */
  positiveVersedCents: number;
  date?: string;
  natureCodes: string[];
  /** Intitulé synthétique pour un soin / carte. */
  summaryLabel: string;
};

/** Normalise une réf CPAM vers la forme stockée `NNNN-numéroLong`. */
export function normalizeCpamReference(
  raw: string | undefined | null,
): string | undefined {
  if (!raw) {
    return undefined;
  }
  const trimmed = raw.trim().replace(/[\u00a0\u202f]/g, ' ');
  if (!trimmed) {
    return undefined;
  }

  const spaced = trimmed.match(
    /\b(?:r[eé]f(?:[eé]rence)?[:\s-]*)?(\d{4})\s+(\d{10,})\b/i,
  );
  if (spaced) {
    return `${spaced[1]}-${spaced[2]}`;
  }

  const dashed = trimmed.match(/\b(\d{4})[-_/](\d{10,})\b/);
  if (dashed) {
    return `${dashed[1]}-${dashed[2]}`;
  }

  // Déjà stockée ou autre référence métier (AM-…, MUT-…).
  return trimmed.replace(/\s+/g, '-').toUpperCase();
}

/** Clé de matching inter-documents : priorité à la réf de liquidation. */
export function matchingKeyFromReference(
  reference: string | undefined | null,
): string | undefined {
  return normalizeCpamReference(reference);
}

function inferGroupKind(codes: string[]): CpamOperationKind {
  // Une réf peut mixer acte + retenue : l’acte prime sur FRT/PFH.
  const hasConsultAct = codes.some(
    (code) =>
      isConsultationNatureCode(code) &&
      code !== 'PFH' &&
      code !== 'PFR',
  );
  const hasPharmacyAct = codes.some(
    (code) =>
      isPharmacyNatureCode(code) &&
      code !== 'FRT' &&
      code !== 'FRR',
  );
  if (hasPharmacyAct) {
    return 'pharmacie';
  }
  if (hasConsultAct || codes.some((code) => isConsultationNatureCode(code))) {
    return 'consultation';
  }
  if (codes.some((code) => isPharmacyNatureCode(code))) {
    return 'pharmacie';
  }
  return 'autre';
}

function summaryForGroup(
  kind: CpamOperationKind,
  reference: string,
  lines: ExtractedLine[],
): string {
  const shortRef = reference.includes('-')
    ? reference.slice(reference.indexOf('-') + 1)
    : reference;
  if (kind === 'pharmacie') {
    return `Pharmacie · réf ${shortRef}`;
  }
  if (kind === 'consultation') {
    const consult = lines.find((line) =>
      isConsultationNatureCode(line.natureCode),
    );
    const base = consult?.label?.replace(/\s*\([^)]*\)\s*$/, '').trim();
    return `${base || 'Consultation'} · réf ${shortRef}`;
  }
  const first = lines[0]?.label?.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return `${first || 'Opération CPAM'} · réf ${shortRef}`;
}

/**
 * Regroupe des lignes CPAM par `réf` (même liquidation = même opération).
 * Les lignes sans référence restent isolées (clé synthétique par id).
 */
export function groupLinesByReference(lines: ExtractedLine[]): CpamRefGroup[] {
  const buckets = new Map<string, ExtractedLine[]>();

  for (const line of lines) {
    // Une retenue différée porte la réf du bloc de prélèvement, pas celle de
    // l’acte d’origine : elle reste isolée pour se rattacher à son propre soin.
    const key = isDeferredCpamRetenue(line)
      ? `__line:${line.id}`
      : (matchingKeyFromReference(line.reference) ?? `__line:${line.id}`);
    const list = buckets.get(key);
    if (list) {
      list.push(line);
    } else {
      buckets.set(key, [line]);
    }
  }

  const groups: CpamRefGroup[] = [];
  for (const [matchingKey, groupLines] of buckets) {
    const reference =
      matchingKeyFromReference(groupLines[0]?.reference) ?? matchingKey;
    const natureCodes = [
      ...new Set(
        groupLines
          .map((line) => normalizeNatureCode(line.natureCode))
          .filter((code): code is string => Boolean(code)),
      ),
    ];
    const kind = inferGroupKind(natureCodes);
    let totalVersedCents = 0;
    let positiveVersedCents = 0;
    let date: string | undefined;
    for (const line of groupLines) {
      if (line.amountCents != null) {
        totalVersedCents += line.amountCents;
        if (line.amountCents > 0) {
          positiveVersedCents += line.amountCents;
        }
      }
      if (line.date && (!date || line.date < date)) {
        date = line.date;
      }
    }
    groups.push({
      matchingKey,
      reference,
      kind,
      lines: groupLines,
      totalVersedCents,
      positiveVersedCents,
      date,
      natureCodes,
      summaryLabel: summaryForGroup(kind, reference, groupLines),
    });
  }

  return groups.sort((a, b) => {
    const da = a.date ?? '';
    const db = b.date ?? '';
    if (da !== db) {
      return db.localeCompare(da);
    }
    return a.reference.localeCompare(b.reference);
  });
}

export function findSiblingLinesByReference(
  line: ExtractedLine,
  allLines: ExtractedLine[],
): ExtractedLine[] {
  if (isDeferredCpamRetenue(line)) {
    return [];
  }
  const key = matchingKeyFromReference(line.reference);
  if (!key) {
    return [];
  }
  return allLines.filter(
    (item) =>
      item.id !== line.id &&
      item.proofType === line.proofType &&
      !isDeferredCpamRetenue(item) &&
      matchingKeyFromReference(item.reference) === key,
  );
}

export type FuzzyAmountBand = 'exact' | 'tight' | 'close' | 'loose' | 'none';

/**
 * Montant comparable d’un groupe réf pour le score flou ticket/honoraires :
 * - pharmacie → somme des versés positifs PH / HD (hors FRT) ;
 * - consultation → somme des versés positifs d’acte (hors PFH) ;
 * - sinon → versés positifs du groupe.
 */
export function groupComparableAmountCents(group: CpamRefGroup): number {
  let sum = 0;
  for (const line of group.lines) {
    if (line.amountCents == null || line.amountCents <= 0) {
      continue;
    }
    const family = natureFamily(line.natureCode);
    if (group.kind === 'pharmacie') {
      if (family === 'pharmacie' || family === 'honoraire_dispensation') {
        sum += line.amountCents;
      }
      continue;
    }
    if (group.kind === 'consultation') {
      if (family === 'consultation' || family === 'acte_technique') {
        sum += line.amountCents;
      }
      continue;
    }
    if (family !== 'retenue') {
      sum += line.amountCents;
    }
  }
  return sum > 0 ? sum : group.positiveVersedCents;
}

/** Bandes floues montant payé ↔ cible (somme PH/HD ou honoraires). */
export function fuzzyAmountBand(
  paidCents: number,
  targetCents: number,
): FuzzyAmountBand {
  if (targetCents <= 0 && paidCents <= 0) {
    return 'exact';
  }
  if (targetCents <= 0 || paidCents <= 0) {
    return 'none';
  }
  const delta = Math.abs(paidCents - targetCents);
  if (delta === 0) {
    return 'exact';
  }
  const relative = delta / Math.max(targetCents, paidCents);
  if (delta <= 50 || relative <= 0.05) {
    return 'tight';
  }
  if (delta <= 200 || relative <= 0.15) {
    return 'close';
  }
  if (delta <= 800 || relative <= 0.35) {
    return 'loose';
  }
  return 'none';
}

function amountBandScore(band: FuzzyAmountBand): number {
  switch (band) {
    case 'exact':
      return 4;
    case 'tight':
      return 3;
    case 'close':
      return 2;
    case 'loose':
      return 1;
    default:
      return 0;
  }
}

function careKindAligned(
  care: CareExpense,
  kind: CpamOperationKind,
): boolean {
  if (kind === 'pharmacie') {
    return /pharma|officine|ordonnance/i.test(care.label);
  }
  if (kind === 'consultation') {
    return /consult|g[eé]n[eé]ral|sp[eé]cial|m[eé]decin|docteur/i.test(
      care.label,
    );
  }
  return false;
}

export type CareRefMatchDetail = {
  score: number;
  reasons: string[];
  amountBand: FuzzyAmountBand;
  comparableCents: number;
  dateGapDays: number | null;
};

/**
 * Score flou soin (ticket / honoraires) ↔ groupe réf CPAM.
 * Critères : date, montant payé ≈ somme PH/HD ou honoraires, type d’opération.
 * Le filtre bénéficiaire actif reste à la charge de l’appelant.
 */
export function scoreCareAgainstCpamRefGroup(
  care: CareExpense,
  group: CpamRefGroup,
  cpamForCare?: CpamReimbursement,
): CareRefMatchDetail {
  let score = 0;
  const reasons: string[] = [];

  const noteKey = matchingKeyFromReference(care.notes);
  const noteHasRef =
    Boolean(care.notes) &&
    (care.notes!.includes(group.matchingKey) ||
      care.notes!.includes(group.matchingKey.replace('-', ' ')) ||
      (noteKey != null && noteKey === group.matchingKey));
  if (noteHasRef) {
    score += 5;
    reasons.push('réf déjà dans les notes du soin');
  }
  const cpamKey = matchingKeyFromReference(cpamForCare?.reference);
  if (cpamKey && cpamKey === group.matchingKey) {
    score += 5;
    reasons.push('réf déjà liée au remboursement CPAM');
  }

  const gap = daysBetweenIso(group.date, care.careDate);
  if (gap != null) {
    if (gap === 0) {
      score += 3;
      reasons.push('même date');
    } else if (gap <= 3) {
      score += 2;
      reasons.push(`date ±${Math.round(gap)} j`);
    } else if (gap <= 14) {
      score += 1;
      reasons.push(`date ±${Math.round(gap)} j`);
    }
  }

  const comparableCents = groupComparableAmountCents(group);
  const band = fuzzyAmountBand(care.amountPaidCents, comparableCents);
  const bandPts = amountBandScore(band);
  if (bandPts > 0) {
    score += bandPts;
    reasons.push(
      band === 'exact'
        ? 'montant payé = somme PH/HD ou honoraires'
        : `montant payé ≈ somme groupe (${band})`,
    );
  } else if (
    group.positiveVersedCents > 0 &&
    group.positiveVersedCents !== comparableCents
  ) {
    const fallback = fuzzyAmountBand(
      care.amountPaidCents,
      group.positiveVersedCents,
    );
    const fallbackPts = amountBandScore(fallback);
    if (fallbackPts > 0) {
      score += Math.max(1, fallbackPts - 1);
      reasons.push('montant proche du versé positif du groupe');
    }
  }

  if (careKindAligned(care, group.kind)) {
    score += 2;
    reasons.push(
      group.kind === 'pharmacie'
        ? 'soin pharmacie'
        : group.kind === 'consultation'
          ? 'soin consultation'
          : 'type proche',
    );
  }

  return {
    score,
    reasons,
    amountBand: band,
    comparableCents,
    dateGapDays: gap,
  };
}

/**
 * Score de rapprochement soin ↔ ligne CPAM.
 * Si un groupe réf est fourni, le score flou groupe prime (montant / date).
 */
export function scoreCareAgainstCpamLine(
  line: ExtractedLine,
  care: CareExpense,
  cpamForCare?: CpamReimbursement,
  refGroup?: CpamRefGroup,
): number {
  if (refGroup) {
    return scoreCareAgainstCpamRefGroup(care, refGroup, cpamForCare).score;
  }

  let score = 0;
  const lineKey = matchingKeyFromReference(line.reference);
  if (lineKey) {
    const noteKey = matchingKeyFromReference(care.notes);
    const noteHasRef =
      care.notes &&
      (care.notes.includes(lineKey) ||
        care.notes.includes(lineKey.replace('-', ' ')) ||
        (noteKey != null && noteKey === lineKey));
    if (noteHasRef) {
      score += 5;
    }
    const cpamKey = matchingKeyFromReference(cpamForCare?.reference);
    if (cpamKey && cpamKey === lineKey) {
      score += 5;
    }
  }

  if (
    line.amountCents != null &&
    care.amountPaidCents === line.amountCents
  ) {
    score += 2;
  } else if (line.amountCents != null) {
    score += amountBandScore(
      fuzzyAmountBand(care.amountPaidCents, line.amountCents),
    );
  }

  const gap = daysBetweenIso(line.date, care.careDate);
  if (gap != null) {
    if (gap === 0) {
      score += 2;
    } else if (gap <= 7) {
      score += 1;
    }
  }

  const family = natureFamily(line.natureCode);
  if (family === 'pharmacie' || family === 'honoraire_dispensation') {
    if (/pharma/i.test(care.label)) {
      score += 1;
    }
  }
  if (family === 'consultation') {
    if (/consult|g[eé]n[eé]ral|sp[eé]cial/i.test(care.label)) {
      score += 1;
    }
    if (
      care.practitioner &&
      line.label &&
      care.practitioner.toLowerCase().includes(
        line.label.toLowerCase().slice(0, 8),
      )
    ) {
      score += 1;
    }
  }

  return score;
}

/** Suggestions de groupes réf pour un ticket / honoraires (paiement de soin). */
export function suggestCpamRefGroupsForCare(
  care: CareExpense,
  lines: ExtractedLine[],
  cpamForCare?: CpamReimbursement,
  minScore = 2,
): { group: CpamRefGroup; detail: CareRefMatchDetail }[] {
  const groups = groupLinesByReference(
    lines.filter((line) => line.proofType === 'releve_cpam'),
  ).filter((group) => !group.matchingKey.startsWith('__line:'));

  return groups
    .map((group) => ({
      group,
      detail: scoreCareAgainstCpamRefGroup(care, group, cpamForCare),
    }))
    .filter((item) => item.detail.score >= minScore)
    .sort((a, b) => b.detail.score - a.detail.score);
}

export function formatReferenceMeta(
  reference: string | undefined,
  natureCode?: string,
): string | undefined {
  const parts: string[] = [];
  if (reference) {
    parts.push(`réf ${reference}`);
  }
  const code = normalizeNatureCode(natureCode);
  if (code) {
    parts.push(code);
  }
  return parts.length > 0 ? parts.join(' · ') : undefined;
}
