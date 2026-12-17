import { prepareAmeliReleveText, isAmeliPageChromeLine } from '@/domain/ameliReleveLayout';
import {
  extractCpamPourPrenom,
  matchesCpamPourPrenom,
} from '@/domain/beneficiary';
import {
  filterRowsByCareCategory,
  type CareImportCategory,
} from '@/domain/careCategory';
import {
  lookupNatureCode,
  normalizeNatureCode,
} from '@/domain/cpamNatureCodes';
import {
  isCpamTiersPayantLine,
  shouldDropCpamBlockClosedByTiersPayant,
  stripCpamTiersPayantLines,
} from '@/domain/cpamTiersPayant';
import type { ParsedOcrFields } from '@/ocr/parseOcrText';

export {
  isCpamTiersPayantLine,
  shouldDropCpamBlockClosedByTiersPayant,
  stripCpamTiersPayantLines,
  prepareAmeliReleveText,
  isAmeliPageChromeLine,
};

/**
 * Parseur dédié aux relevés de remboursement CPAM / ameli.
 * Montant métier = colonne « montant versé » (dernier token monétaire).
 * Multi-pages : corps sous « Voici le détail des versements… », en-têtes/pieds
 * ignorés ; un acte page N + « réglé le » page N+1 reste le même bloc.
 * Ignore PII et lignes « réglé le … ».
 * Bloc hors pharmacie clos par « réglé le … au destinataire » → exclu en entier
 * (ex. MAJO ACTE UNIQUE / MAU en tiers payant).
 * Multi-bénéficiaires : ne garde que les actes sous « pour [prénom actif] ».
 * Clé de rapprochement = `réf` ; code nature = classification (PH7, G…).
 */

export type ParseCpamReleveOptions = {
  /** Prénom du profil actif — sections ameli `pour … né(e) le`. */
  activeFirstName?: string;
};

const CODE_ALT =
  'PH[1247N]|PG7|PMR|HD[1247]|HG[1247]|HDR|HDA|HDE|HC|FRT|FRR|PFH|PFR|APC|ADI|CS|G|C|[A-Z0-9]{2,4}(?:\\+PC)?';

const REF_RE = /\br[eé]f\s+(\d{4})\s+(\d{10,})\b/i;
const COLUMN_HEADER_RE =
  /nature\s+des\s+prestations|montant\s+vers[eé]|montant\s+pay[eé]|base\s+du\s+rembours/i;
const BENEF_RE = /\bpour\s+\S+\s+n[eé](?:\(e\)|e)?\s+le\b/i;
const PERIOD_RE = /p[eé]riode\s+du\b/i;
const ADDRESS_RE =
  /^\s*(?:m\.|mme|mlle|monsieur|madame)\b|\b\d{5}\s+[A-ZÀ-Ü]/i;
const REGIME_RE = /^\s*(maladie|maternité|maternite|accident|invalidit)/i;

const DATE_FR_RE = /\b(\d{2})\/(\d{2})\/(\d{4})\b/;
const AMOUNT_TOKEN_RE = /-?\d{1,3}(?:[\s\u00a0]\d{3})*[.,]\d{2}/g;

const ACTE_LINE_RE = new RegExp(
  `^(?<date>\\d{2}\\/\\d{2}\\/\\d{4})\\s+(?<label>.+?)\\s*\\(\\s*(?<code>${CODE_ALT})\\s*\\)\\s+(?<paye>\\d+[.,]\\d{2})\\s+(?<base>\\d+[.,]\\d{2})\\s+(?<taux>\\d+)\\s*%?\\s+(?<verse>-?\\d+[.,]\\d{2})\\s*$`,
  'i',
);

const RETENUE_LINE_RE =
  /^(?:franchise\s+[aà]\s+retenir|participation\s+forfaitaire(?:\s+retenue)?)\s*(?:\([^)]*\))?\s*\(\s*(?<code>FRT|FRR|PFH|PFR)\s*\)\s*(?:\([^)]*\))?\s*(?<verse>-?\d+[.,]\d{2})\s*$/i;

const ACTE_LOOSE_RE = new RegExp(
  `^(?<date>\\d{2}\\/\\d{2}\\/\\d{4})\\s+(?<rest>.+?)\\(\\s*(?<code>${CODE_ALT})\\s*\\)\\s*(?<tail>.*)$`,
  'i',
);

const CODE_WRAP_RE = new RegExp(
  `\\(\\s*[\\n\\r]?\\s*(${CODE_ALT})\\s*[\\n\\r]?\\s*\\)`,
  'gi',
);

export type CpamParsedRow = ParsedOcrFields & {
  amountCents: number;
  label: string;
  /** @deprecated Utiliser natureCode — alias pour filtres legacy. */
  code?: string;
};

function toIsoDate(day: string, month: string, year: string): string | undefined {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000) {
    return undefined;
  }
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

function parseEuroToCents(raw: string): number | undefined {
  const normalized = raw.replace(/[\s\u00a0]/g, '').replace(',', '.');
  const value = Number(normalized);
  if (!Number.isFinite(value)) {
    return undefined;
  }
  return Math.round(value * 100);
}

function formatRef(prefix: string, number: string): string {
  return `${prefix}-${number}`;
}

function canonCode(raw: string): string {
  return normalizeNatureCode(raw) ?? raw.toUpperCase();
}

function retenueLabel(code: string): string {
  switch (code) {
    case 'FRT':
      return 'franchise à retenir (FRT)';
    case 'FRR':
      return 'franchise retenue (FRR)';
    case 'PFH':
      return 'participation forfaitaire (PFH)';
    case 'PFR':
      return 'participation forfaitaire retenue (PFR)';
    default:
      return `retenue (${code})`;
  }
}

/** Détecte un relevé CPAM / ameli (en-têtes ou codes d’actes connus). */
export function looksLikeCpamReleve(text: string): boolean {
  const hay = text.normalize('NFC');
  const hasDetail = /voici\s+le\s+d[eé]tail\s+des\s+versements/i.test(hay);
  const hasColumns =
    /nature\s+des\s+prestations/i.test(hay) &&
    /montant\s+vers[eé]/i.test(hay);
  const hasRef = REF_RE.test(hay);
  const hasCodes =
    /\(\s*(?:PH[1247N]|HD[1247]|HDR|FRT|PFH|G|CS|MAU)\s*\)/i.test(hay) ||
    /franchise\s+[aà]\s+retenir/i.test(hay);
  return (
    (hasColumns && hasRef) ||
    (hasRef && hasCodes) ||
    (hasColumns && hasCodes) ||
    (hasDetail && (hasRef || hasCodes || hasColumns))
  );
}

/**
 * Normalise espaces OCR, taux, et wraps de codes du type "( PH7 )" / "(" + "PH7" sur 2 lignes.
 */
export function normalizeCpamText(text: string): string {
  let out = text
    .replace(/\r\n/g, '\n')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/\u2019/g, "'");

  // Coller "(" / code / ")" éventuellement séparés par espaces ou retours ligne.
  out = out.replace(CODE_WRAP_RE, (_m, code: string) => `(${canonCode(code)})`);

  // Exposants / notes OCR collés après FRT : (FRT)(1) → (FRT)
  out = out.replace(/\(FRT\)\s*\([^)]{0,4}\)/gi, '(FRT)');

  out = out.replace(/(\d)\s*%/g, '$1 %');
  out = out.replace(/[ \t]+\n/g, '\n');
  out = out.replace(/\n{3,}/g, '\n\n');
  return out.trim();
}

function cleanNatureLabel(nature: string, code: string): string {
  const trimmed = nature
    .replace(/\s+/g, ' ')
    .replace(/\d+[.,]\d{2}/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .replace(/[.\s]+$/g, (s) => (s.includes('.') ? '.' : ''))
    .trim();
  const upperCode = code.toUpperCase();
  if (/franchise/i.test(trimmed) || upperCode === 'FRT' || upperCode === 'FRR') {
    return retenueLabel(upperCode);
  }
  if (/participation\s+forfaitaire/i.test(trimmed) || upperCode === 'PFH' || upperCode === 'PFR') {
    return retenueLabel(upperCode);
  }
  const base = trimmed || upperCode;
  if (new RegExp(`\\(\\s*${upperCode}\\s*\\)`, 'i').test(base)) {
    return base.replace(
      new RegExp(`\\(\\s*${upperCode}\\s*\\)`, 'i'),
      `(${upperCode})`,
    );
  }
  return `${base} (${upperCode})`;
}

function isSkippableMetaLine(line: string): boolean {
  if (!line.trim()) return true;
  if (isCpamTiersPayantLine(line)) return true;
  if (isAmeliPageChromeLine(line)) return true;
  if (COLUMN_HEADER_RE.test(line)) return true;
  if (BENEF_RE.test(line)) return true;
  if (PERIOD_RE.test(line)) return true;
  if (REGIME_RE.test(line) && !DATE_FR_RE.test(line)) return true;
  if (
    ADDRESS_RE.test(line) &&
    !DATE_FR_RE.test(line) &&
    !/\([A-Z0-9+]{1,6}\)/i.test(line)
  ) {
    return true;
  }
  if (/assurance\s+maladie|pour\s+information|t[eé]l[eé]transmis/i.test(line)) {
    return true;
  }
  return false;
}

function extractAmounts(text: string): number[] {
  const cents: number[] = [];
  for (const match of text.matchAll(AMOUNT_TOKEN_RE)) {
    const value = parseEuroToCents(match[0]);
    if (value != null && Math.abs(value) < 1_000_000_00) {
      cents.push(value);
    }
  }
  return cents;
}

function rowWithCode(
  base: Omit<CpamParsedRow, 'code' | 'natureCode'> & {
    natureCode: string;
  },
): CpamParsedRow {
  return {
    ...base,
    code: base.natureCode,
    natureCode: base.natureCode,
  };
}

function parseActeLoose(
  line: string,
  currentRef: string | undefined,
): CpamParsedRow | null {
  const match = line.match(ACTE_LOOSE_RE);
  if (!match?.groups) {
    return null;
  }
  const date = toIsoDate(
    match.groups.date.slice(0, 2),
    match.groups.date.slice(3, 5),
    match.groups.date.slice(6, 10),
  );
  const natureCode = canonCode(match.groups.code);
  const label = cleanNatureLabel(match.groups.rest ?? '', natureCode);
  const amounts = extractAmounts(match.groups.tail ?? '');
  // Heuristique : dernier montant = versé.
  const paidOut = amounts.length > 0 ? amounts[amounts.length - 1] : undefined;
  if (paidOut == null || !date) {
    return null;
  }
  return rowWithCode({
    date,
    label,
    amountCents: paidOut,
    reference: currentRef,
    natureCode,
    confidence: amounts.length >= 3 ? 0.9 : 0.75,
  });
}

function parseLine(
  line: string,
  currentRef: string | undefined,
  lastActeDate: string | undefined,
): CpamParsedRow | null {
  const retenue = line.match(RETENUE_LINE_RE);
  if (retenue?.groups?.verse) {
    const paidOut = parseEuroToCents(retenue.groups.verse);
    const natureCode = canonCode(retenue.groups.code ?? 'FRT');
    if (paidOut == null) {
      return null;
    }
    return rowWithCode({
      date: lastActeDate,
      label: retenueLabel(natureCode),
      amountCents: paidOut,
      reference: currentRef,
      natureCode,
      confidence: lastActeDate ? 0.92 : 0.7,
    });
  }

  const acte = line.match(ACTE_LINE_RE);
  if (acte?.groups) {
    const date = toIsoDate(
      acte.groups.date.slice(0, 2),
      acte.groups.date.slice(3, 5),
      acte.groups.date.slice(6, 10),
    );
    const natureCode = canonCode(acte.groups.code);
    const paidOut = parseEuroToCents(acte.groups.verse);
    if (!date || paidOut == null) {
      return null;
    }
    return rowWithCode({
      date,
      label: cleanNatureLabel(acte.groups.label, natureCode),
      amountCents: paidOut,
      reference: currentRef,
      natureCode,
      confidence: 0.95,
    });
  }

  if (DATE_FR_RE.test(line) && /\(/i.test(line)) {
    return parseActeLoose(line, currentRef);
  }

  // Retenue sans regex stricte
  if (
    (/franchise/i.test(line) && /\(\s*FRT\s*\)/i.test(line)) ||
    (/participation\s+forfaitaire/i.test(line) && /\(\s*PFH\s*\)/i.test(line))
  ) {
    const amounts = extractAmounts(line);
    const paidOut =
      amounts.find((c) => c < 0) ??
      (amounts.length > 0 ? amounts[amounts.length - 1] : undefined);
    if (paidOut == null) {
      return null;
    }
    const natureCode = /\(\s*PFH\s*\)/i.test(line) ? 'PFH' : 'FRT';
    return rowWithCode({
      date: lastActeDate,
      label: retenueLabel(natureCode),
      amountCents: paidOut,
      reference: currentRef,
      natureCode,
      confidence: 0.8,
    });
  }

  return null;
}

/**
 * Scanne le texte d’un relevé CPAM et renvoie une ligne SRS par acte
 * (label propre + montant versé signé + réf + code nature).
 * Les règlements tiers payant et les sections « pour » des autres profils
 * sont ignorés.
 */
export function parseCpamReleveText(
  text: string,
  careCategory?: CareImportCategory,
  options?: ParseCpamReleveOptions,
): CpamParsedRow[] {
  if (!text.trim()) {
    return [];
  }

  // Multi-pages PDF : `\f` conservé jusqu’ici pour retirer chrome page par page.
  const prepared = prepareAmeliReleveText(text);
  const normalized = normalizeCpamText(prepared || text);
  if (!looksLikeCpamReleve(normalized) && !looksLikeCpamReleve(text)) {
    return [];
  }

  const activeFirstName = options?.activeFirstName?.trim() || undefined;

  const rawLines = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  // Fusionne wraps OCR du type "HONOR. DISPENS. (" + "HD7 ) 1,02 …"
  const lines: string[] = [];
  const codeContinueRe = new RegExp(
    `^\\s*(?:${CODE_ALT})\\s*\\)`,
    'i',
  );
  for (const line of rawLines) {
    const prev = lines[lines.length - 1];
    if (
      prev &&
      /\(\s*$/.test(prev) &&
      codeContinueRe.test(line)
    ) {
      lines[lines.length - 1] = `${prev}${line}`.replace(/\s+/g, ' ');
      continue;
    }
    if (
      prev &&
      !DATE_FR_RE.test(line) &&
      !REF_RE.test(line) &&
      !isCpamTiersPayantLine(line) &&
      codeContinueRe.test(line)
    ) {
      lines[lines.length - 1] = `${prev} ${line}`.replace(/\s+/g, ' ');
      continue;
    }
    lines.push(line);
  }

  const hasPourSections = lines.some(
    (line) => extractCpamPourPrenom(line) != null,
  );
  // Sans section « pour » (ou sans profil actif) → tout le relevé ; sinon
  // on n’accepte qu’après le « pour » du prénom actif.
  let acceptingBeneficiary = !hasPourSections || !activeFirstName;

  const rows: CpamParsedRow[] = [];
  let currentRef: string | undefined;
  let lastActeDate: string | undefined;
  let pastHeader = false;
  /** Index de début du groupe courant (depuis la dernière `réf` / dernier règlement). */
  let groupStartIndex = 0;

  for (const line of lines) {
    if (!pastHeader) {
      if (
        COLUMN_HEADER_RE.test(line) ||
        REF_RE.test(line) ||
        DATE_FR_RE.test(line) ||
        extractCpamPourPrenom(line) != null
      ) {
        pastHeader = true;
      } else {
        continue;
      }
      if (COLUMN_HEADER_RE.test(line) && !DATE_FR_RE.test(line) && !REF_RE.test(line)) {
        continue;
      }
    }

    const pourPrenom = extractCpamPourPrenom(line);
    if (pourPrenom) {
      if (activeFirstName) {
        acceptingBeneficiary = matchesCpamPourPrenom(
          pourPrenom,
          activeFirstName,
        );
      } else {
        acceptingBeneficiary = true;
      }
      currentRef = undefined;
      groupStartIndex = rows.length;
      continue;
    }

    if (!acceptingBeneficiary) {
      continue;
    }

    const refMatch = line.match(REF_RE);
    if (refMatch) {
      currentRef = formatRef(refMatch[1], refMatch[2]);
      groupStartIndex = rows.length;
      continue;
    }

    // « réglé le … au destinataire » : jamais une ligne à valider ; hors pharmacie,
    // le bloc d’actes qu’il clôture est retiré en entier (ex. MAU).
    if (isCpamTiersPayantLine(line)) {
      const group = rows.slice(groupStartIndex);
      if (shouldDropCpamBlockClosedByTiersPayant(group)) {
        rows.length = groupStartIndex;
      }
      groupStartIndex = rows.length;
      continue;
    }

    if (isSkippableMetaLine(line)) {
      continue;
    }

    const parsed = parseLine(line, currentRef, lastActeDate);
    if (!parsed) {
      continue;
    }
    if (
      parsed.natureCode !== 'FRT' &&
      parsed.natureCode !== 'FRR' &&
      parsed.natureCode !== 'PFH' &&
      parsed.natureCode !== 'PFR' &&
      parsed.date
    ) {
      lastActeDate = parsed.date;
    }
    rows.push(parsed);
  }

  if (!careCategory) {
    return rows;
  }
  return filterRowsByCareCategory(rows, careCategory);
}

/** Mapping vers ParsedOcrFields — conserve réf + code nature pour le rapprochement. */
export function cpamRowsToOcrFields(rows: CpamParsedRow[]): ParsedOcrFields[] {
  return rows.map((row) => ({
    date: row.date,
    amountCents: row.amountCents,
    label: row.label,
    reference: row.reference,
    natureCode: row.natureCode ?? row.code,
    confidence: row.confidence,
  }));
}

export function isKnownCpamCode(code: string): boolean {
  return Boolean(lookupNatureCode(code));
}
