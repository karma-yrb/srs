/**
 * Clés de rapprochement CPAM : la `réf` de liquidation regroupe les lignes
 * (PH7+HD7+HDR+FRT, ou consultation + PFH). Les codes nature classent seulement.
 */

import {
  isConsultationNatureCode,
  isPharmacyNatureCode,
  normalizeNatureCode,
  natureFamily,
} from '@/ocr/cpamNatureCodes';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense, CpamReimbursement } from '@/types/remboursement';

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
    const key =
      matchingKeyFromReference(line.reference) ?? `__line:${line.id}`;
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
  const key = matchingKeyFromReference(line.reference);
  if (!key) {
    return [];
  }
  return allLines.filter(
    (item) =>
      item.id !== line.id &&
      matchingKeyFromReference(item.reference) === key,
  );
}

/**
 * Score de rapprochement soin ↔ ligne CPAM.
 * La réf dans les notes / remboursements CPAM prime sur le montant seul.
 */
export function scoreCareAgainstCpamLine(
  line: ExtractedLine,
  care: CareExpense,
  cpamForCare?: CpamReimbursement,
): number {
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
  }

  if (line.date && care.careDate === line.date) {
    score += 2;
  } else if (line.date && care.careDate) {
    const gap =
      Math.abs(Date.parse(line.date) - Date.parse(care.careDate)) /
      (1000 * 60 * 60 * 24);
    if (gap <= 7) {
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
