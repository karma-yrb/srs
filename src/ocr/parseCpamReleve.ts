import { prepareAmeliReleveText, isAmeliPageChromeLine } from '@/domain/cpam/ameliReleveLayout';
import { assessCpamReleveCompleteness } from '@/domain/cpam/cpamReleveCompleteness';
import {
  extractCpamPourPrenom,
  matchesCpamPourPrenom,
} from '@/domain/beneficiaire/beneficiary';
import {
  lookupNatureCode,
  normalizeNatureCode,
} from '@/domain/cpam/cpamNatureCodes';
import {
  isCpamTiersPayantLine,
  shouldDropCpamBlockClosedByTiersPayant,
  stripCpamTiersPayantLines,
} from '@/domain/cpam/cpamTiersPayant';
import {
  normalizeCpamOperationNumber,
  pickCpamPersistedLineFields,
  stampPaymentTotalCents,
} from '@/domain/cpam/cpamPersistedFields';
import { mentionsExcludedOrganism } from '@/domain/banque/excludedLines';
import type { ParsedOcrFields } from '@/parsing/parsePlainText';
import type {
  CpamLineRole,
  CpamPaymentTotal,
  CpamReferenceAct,
  CpamReleveSection,
} from '@/types/preuve';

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
 * Un relevé mensuel mélange consultations et pharmacie dans le même lot de
 * versement : pas de filtre Consultation / Pharmacie.
 * Champs structurés persistés à l’import : montant payé, base, taux, partie
 * du relevé, rôle de ligne, date et total `le JJ/MM/AAAA : X euro(s)`,
 * et le numéro d’opération des retenues différées.
 * Les totaux restent hors des lignes à valider ; ils voyagent avec le lot.
 * « réglé le … au destinataire » ne crée ni ligne à valider ni virement.
 */

export type ParseCpamReleveOptions = {
  /** Prénom du profil actif — sections ameli `pour … né(e) le`. */
  activeFirstName?: string;
};

/**
 * Codes nature Ameli. Quantité optionnelle avant (`2 HD7`, `11 FRT`) et
 * coefficient optionnel après (`AMI 1.5`, `B 136.0`) — gérés hors de cette alt.
 */
const CODE_ALT =
  'CNPMCS|PH[1247N]|PG7|PMR|HD[1247]|HG[1247]|HDR|HDA|HDE|HC|FRT|FRR|PFH|PFR|PFT|APC|ADI|CNP|CS|MAU|PSS|APS|UPH|PAN|AMI|G(?:\\s*\\+\\s*PC)?|C|B|[A-Z0-9]{2,6}(?:\\s*\\+\\s*PC)?';

/** `( 2 HD7 )` / `( AMI 1.5 )` / `( B 136.0 )` / `( PSS )`. */
const CODE_IN_PARENS = `\\(\\s*(?:\\d{1,3}\\s+)?(?<code>${CODE_ALT})(?:\\s+\\d+(?:[.,]\\d+)?)?\\s*\\)`;

const REF_RE = /\br[eé]f\s+(\d{4})\s+(\d{10,})\b/i;
const COLUMN_HEADER_RE =
  /nature\s+des\s+prestations|montant\s+vers[eé]|montant\s+pay[eé]|base\s+du\s+rembours/i;
const BENEF_RE = /^pour\s+\S+\s+n[eé](?:\(e\)|e)?\s+le\b/i;
const PERIOD_RE = /p[eé]riode\s+du\b/i;
const ADDRESS_RE =
  /^\s*(?:m\.|mme|mlle|monsieur|madame)\b|\b\d{5}\s+[A-ZÀ-Ü]/i;
const REGIME_RE = /^\s*(maladie|maternité|maternite|accident|invalidit)/i;
/** Totaux « le JJ/MM/AAAA : X euro(s) » (versement annoncé à l’assuré, pas un acte). */
const VIREMENT_TOTAL_RE =
  /^le\s+(\d{2})\/(\d{2})\/(\d{4})\s*:\s*(-?\d+[.,]\d{2})\s*(?:euro|€)/i;
const SECTION_REMBOURSEMENTS_RE = /vos\s+remboursements\s+de\s+soins/i;
const SECTION_POUR_INFORMATION_RE = /^pour\s+information\b/i;
const TAUX_RE = /(\d+)\s*%/;
/**
 * Franchise / participation différée sous « vos remboursements de soins » :
 * `24/09/2026 PHARMACIE pour ALPHA né(e) le 01/01/90 (2614464117) -1,00`
 * Toute nature avant « pour … né(e) le » est lue (G, C GENERALISTE, PHARMACIE 15%…).
 */
const DEFERRED_FRANCHISE_RE =
  /^(?<date>\d{2}\/\d{2}\/\d{4})?\s*(?<kind>\S(?:.*?\S)?)\s+pour\s+\S+\s+n[eé](?:\(e\)|e)?\s+le\b[^]*?\((?<opid>\d{6,})\)\s*(?<verse>-?\d+[.,]\d{2})\s*$/i;

const DATE_FR_RE = /\b(\d{2})\/(\d{2})\/(\d{4})\b/;
const AMOUNT_TOKEN_RE = /-?\d{1,3}(?:[\s\u00a0]\d{3})*[.,]\d{2}/g;

const ACTE_LINE_RE = new RegExp(
  `^(?<date>\\d{2}\\/\\d{2}\\/\\d{4})\\s+(?<label>.+?)\\s*${CODE_IN_PARENS}\\s+(?<paye>\\d+[.,]\\d{2})\\s+(?<base>\\d+[.,]\\d{2})\\s+(?<taux>\\d+)\\s*%?\\s+(?<verse>-?\\d+[.,]\\d{2})\\s*$`,
  'i',
);

const RETENUE_LINE_RE = new RegExp(
  `^(?:franchise\\s+[aà]\\s+retenir|participation\\s+forfaitaire(?:\\s+[aà]\\s+retenir|\\s+retenue)?)\\s*(?:\\([^)]{0,4}\\))?\\s*${CODE_IN_PARENS}\\s*(?:\\([^)]{0,4}\\))?\\s*(?<verse>-?\\d+[.,]\\d{2})\\s*$`,
  'i',
);

const ACTE_LOOSE_RE = new RegExp(
  `^(?<date>\\d{2}\\/\\d{2}\\/\\d{4})\\s+(?<rest>.+?)${CODE_IN_PARENS}\\s*(?<tail>.*)$`,
  'i',
);

const CODE_WRAP_RE = new RegExp(
  `\\(\\s*(?:\\d{1,3}\\s+)?(${CODE_ALT})(?:\\s+\\d+(?:[.,]\\d+)?)?\\s*\\)`,
  'gi',
);

export type { CpamLineRole, CpamPaymentTotal, CpamReleveSection };

export type CpamParsedReleve = {
  rows: CpamParsedRow[];
  paymentTotals: CpamPaymentTotal[];
  /** Actes hors pharmacie réglés au professionnel : référence, pas des lignes. */
  referenceActs: CpamReferenceAct[];
  /** Lignes exclues. */
  excludedCount: number;
  /** Avertissement si le relevé paraît incomplet (pages, lots, dates). */
  incompleteNotice?: string;
};

export type CpamParsedRow = ParsedOcrFields & {
  amountCents: number;
  label: string;
  /** @deprecated Utiliser natureCode — alias pour filtres legacy. */
  code?: string;
  /** Colonne « montant payé », en centimes. */
  paidCents?: number;
  /** Colonne « base du remboursement », en centimes. */
  baseCents?: number;
  /** Colonne « taux », en points de pourcentage (60 = 60 %). */
  ratePercent?: number;
  section?: CpamReleveSection;
  role?: CpamLineRole;
  /** Date du total de versement du lot, une fois `le JJ/MM/AAAA` lu. */
  paymentDate?: string;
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
    case 'PFT':
      return 'participation forfaitaire à retenir (PFT)';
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
    /\(\s*(?:PH[1247N]|HD[1247]|HDR|FRT|PFH|G(?:\s*\+\s*PC)?|CS|MAU|CNPMCS)\s*\)/i.test(
      hay,
    ) ||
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

  // Exposants / notes OCR collés après FRT / PFT : (FRT)(1) → (FRT)
  out = out.replace(
    /(\((?:(?:\d{1,3}\s+)?(?:FRT|FRR|PFH|PFR|PFT))\))\s*\([^)]{0,4}\)/gi,
    '$1',
  );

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
  if (VIREMENT_TOTAL_RE.test(line)) return true;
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
  if (SECTION_REMBOURSEMENTS_RE.test(line) || SECTION_POUR_INFORMATION_RE.test(line)) {
    return true;
  }
  if (
    /assurance\s+maladie|t[eé]l[eé]transmis|^a\s+noter\s*:/i.test(line)
  ) {
    return true;
  }
  if (
    /participations\s+forfaitaires,\s+les\s+franchises|pr[eé]lev[eé]es\s+de\s+mani[eè]re\s+diff[eé]r[eé]e|n['’]avez\s+pas\s+r[eé]gl[eé]\s+directement/i.test(
      line,
    )
  ) {
    return true;
  }
  if (/^\(\d+\)\s*les\s+participations\s+forfaitaires/i.test(line)) {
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

function parseRatePercent(text: string): number | undefined {
  const match = text.match(TAUX_RE);
  if (!match) {
    return undefined;
  }
  const rate = Number(match[1]);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    return undefined;
  }
  return rate;
}

/**
 * Colonnes après le code nature : payé, base, taux, versé.
 * Un seul montant avant le taux (ex. UPH sans « payé ») est lu comme base.
 */
function calculationFromTail(tail: string): {
  paidCents?: number;
  baseCents?: number;
  ratePercent?: number;
} {
  const ratePercent = parseRatePercent(tail);
  const percentAt = tail.search(TAUX_RE);
  const beforeRate = percentAt >= 0 ? tail.slice(0, percentAt) : tail;
  const amounts = extractAmounts(beforeRate).filter((cents) => cents >= 0);
  if (amounts.length >= 2) {
    return {
      paidCents: amounts[0],
      baseCents: amounts[1],
      ratePercent,
    };
  }
  if (amounts.length === 1) {
    if (ratePercent != null) {
      return { baseCents: amounts[0], ratePercent };
    }
    return { paidCents: amounts[0] };
  }
  return { ratePercent };
}

function calculationFromActeGroups(groups: {
  paye?: string;
  base?: string;
  taux?: string;
}): {
  paidCents?: number;
  baseCents?: number;
  ratePercent?: number;
} {
  const paidCents = groups.paye ? parseEuroToCents(groups.paye) : undefined;
  const baseCents = groups.base ? parseEuroToCents(groups.base) : undefined;
  const ratePercent = groups.taux ? Number(groups.taux) : undefined;
  return {
    paidCents,
    baseCents,
    ratePercent:
      ratePercent != null && Number.isFinite(ratePercent) ? ratePercent : undefined,
  };
}

function inferLineRole(
  line: string,
  amountCents: number,
  section: CpamReleveSection,
): CpamLineRole {
  if (/(?:franchise|participation\s+forfaitaire)\s+[aà]\s+retenir/i.test(line)) {
    return 'retenue_constatee';
  }
  if (DEFERRED_FRANCHISE_RE.test(line) || amountCents < 0) {
    return section === 'pour_information'
      ? 'retenue_constatee'
      : 'retenue_prelevee';
  }
  return section === 'pour_information' ? 'acte_information' : 'versement_assure';
}

function parsePaymentTotal(line: string): CpamPaymentTotal | null {
  const match = line.match(VIREMENT_TOTAL_RE);
  if (!match) {
    return null;
  }
  const date = toIsoDate(match[1], match[2], match[3]);
  const amountCents = parseEuroToCents(match[4]);
  if (!date || amountCents == null) {
    return null;
  }
  return { date, amountCents };
}

function stampLotPaymentDate(
  rows: CpamParsedRow[],
  paymentDate: string,
): void {
  for (const row of rows) {
    if (row.section === 'remboursements' && !row.paymentDate) {
      row.paymentDate = paymentDate;
    }
  }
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
  const tail = match.groups.tail ?? '';
  const amounts = extractAmounts(tail);
  const calculation = calculationFromTail(tail);
  // PHN : si seul le payé est écrit, ce n’est pas un versé.
  const phnPaidOnly =
    natureCode === 'PHN' &&
    amounts.length === 1 &&
    calculation.ratePercent == null;
  // Heuristique : dernier montant = versé, sauf PHN sans colonne versé.
  const paidOut = phnPaidOnly
    ? 0
    : amounts.length > 0
      ? amounts[amounts.length - 1]
      : undefined;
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
    ...calculation,
    ...(phnPaidOnly ? { paidCents: amounts[0] } : {}),
  });
}

function deferredDateFromLine(line: string): string | undefined {
  const match = line.match(DEFERRED_FRANCHISE_RE);
  if (!match?.groups?.date) {
    return undefined;
  }
  return toIsoDate(
    match.groups.date.slice(0, 2),
    match.groups.date.slice(3, 5),
    match.groups.date.slice(6, 10),
  );
}

function deferredNatureCode(kind: string): 'FRT' | 'PFT' {
  return /pharmacie/i.test(kind) ? 'FRT' : 'PFT';
}

function parseDeferredFranchise(
  line: string,
  currentRef: string | undefined,
  lastActeDate: string | undefined,
): CpamParsedRow | null {
  const match = line.match(DEFERRED_FRANCHISE_RE);
  if (!match?.groups?.verse) {
    return null;
  }
  const paidOut = parseEuroToCents(match.groups.verse);
  if (paidOut == null) {
    return null;
  }
  let date = lastActeDate;
  if (match.groups.date) {
    date = toIsoDate(
      match.groups.date.slice(0, 2),
      match.groups.date.slice(3, 5),
      match.groups.date.slice(6, 10),
    );
  }
  const kind = match.groups.kind ?? 'PHARMACIE';
  const natureCode = deferredNatureCode(kind);
  const operationNumber = normalizeCpamOperationNumber(match.groups.opid);
  return rowWithCode({
    date,
    label:
      natureCode === 'PFT'
        ? 'participation forfaitaire différée (PFT)'
        : 'franchise différée pharmacie (FRT)',
    amountCents: paidOut,
    reference: currentRef,
    natureCode,
    confidence: date ? 0.88 : 0.7,
    ...(operationNumber ? { operationNumber } : {}),
  });
}

function parseLine(
  line: string,
  currentRef: string | undefined,
  lastActeDate: string | undefined,
): CpamParsedRow | null {
  const deferred = parseDeferredFranchise(line, currentRef, lastActeDate);
  if (deferred) {
    return deferred;
  }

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
      ...calculationFromActeGroups(acte.groups),
    });
  }

  if (DATE_FR_RE.test(line) && /\(/i.test(line)) {
    return parseActeLoose(line, currentRef);
  }

  // Retenue sans regex stricte (PFT Ameli, wraps OCR).
  if (
    (/franchise/i.test(line) && /\(\s*(?:\d{1,3}\s+)?FRT\s*\)/i.test(line)) ||
    (/participation\s+forfaitaire/i.test(line) &&
      /\(\s*(?:\d{1,3}\s+)?(?:PFH|PFT|PFR)\s*\)/i.test(line))
  ) {
    const amounts = extractAmounts(line);
    const paidOut =
      amounts.find((c) => c < 0) ??
      (amounts.length > 0 ? amounts[amounts.length - 1] : undefined);
    if (paidOut == null) {
      return null;
    }
    const natureCode = /\(\s*(?:\d{1,3}\s+)?PFT\s*\)/i.test(line)
      ? 'PFT'
      : /\(\s*(?:\d{1,3}\s+)?PFH\s*\)/i.test(line)
        ? 'PFH'
        : /\(\s*(?:\d{1,3}\s+)?PFR\s*\)/i.test(line)
          ? 'PFR'
          : 'FRT';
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
 * Scanne le texte d’un relevé CPAM : lignes d’actes / retenues et totaux
 * de versement. Les totaux ne deviennent pas des lignes à valider.
 * Les règlements tiers payant et les sections « pour » des autres profils
 * sont ignorés. Les totaux et colonnes de calcul sont persistés à l’import.
 */
function parseCpamReleveCore(
  text: string,
  options?: ParseCpamReleveOptions,
): CpamParsedReleve {
  if (!text.trim()) {
    return { rows: [], paymentTotals: [], referenceActs: [], excludedCount: 0 };
  }

  // Multi-pages PDF : `\f` conservé jusqu’ici pour retirer chrome page par page.
  const prepared = prepareAmeliReleveText(text);
  const normalized = normalizeCpamText(prepared || text);
  if (!looksLikeCpamReleve(normalized) && !looksLikeCpamReleve(text)) {
    return { rows: [], paymentTotals: [], referenceActs: [], excludedCount: 0 };
  }

  const activeFirstName = options?.activeFirstName?.trim() || undefined;

  const rawLines = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  // Fusionne wraps OCR du type "HONOR. DISPENS. (" + "HD7 ) 1,02 …"
  // et retenues « franchise à retenir ( FRT ) » + « (1) » + « -1,00 ».
  const lines: string[] = [];
  const codeContinueRe = new RegExp(
    `^\\s*(?:\\d{1,3}\\s+)?(?:${CODE_ALT})(?:\\s+\\d+(?:[.,]\\d+)?)?\\s*\\)`,
    'i',
  );
  const retenueOpenRe =
    /^(?:franchise\s+[aà]\s+retenir|participation\s+forfaitaire)/i;
  const retenueHasAmount = (s: string) =>
    /-?\d+[.,]\d{2}\s*$/.test(s) || extractAmounts(s).length > 0;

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
    // Note (1) seule ou montant seul après une retenue sans verse.
    if (
      prev &&
      retenueOpenRe.test(prev) &&
      !retenueHasAmount(prev) &&
      !DATE_FR_RE.test(line) &&
      !REF_RE.test(line) &&
      !isCpamTiersPayantLine(line) &&
      !extractCpamPourPrenom(line)
    ) {
      lines[lines.length - 1] = `${prev} ${line}`.replace(/\s+/g, ' ');
      continue;
    }
    // Ligne date seule + acte multi-lignes (rare) : « 03/11/2026 » puis libellé.
    if (
      prev &&
      /^\d{2}\/\d{2}\/\d{4}$/.test(prev) &&
      !DATE_FR_RE.test(line) &&
      !REF_RE.test(line) &&
      !isCpamTiersPayantLine(line) &&
      !extractCpamPourPrenom(line)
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
  const paymentTotals: CpamPaymentTotal[] = [];
  const referenceActs: CpamReferenceAct[] = [];
  let excludedCount = 0;
  let currentRef: string | undefined;
  let lastActeDate: string | undefined;
  let pastHeader = false;
  let currentSection: CpamReleveSection = 'remboursements';
  /** Index de début du groupe courant (depuis la dernière `réf` / dernier règlement). */
  let groupStartIndex = 0;

  for (const line of lines) {
    if (mentionsExcludedOrganism(line)) {
      excludedCount += 1;
      continue;
    }
    if (SECTION_REMBOURSEMENTS_RE.test(line)) {
      currentSection = 'remboursements';
      pastHeader = true;
      continue;
    }
    if (SECTION_POUR_INFORMATION_RE.test(line)) {
      currentSection = 'pour_information';
      pastHeader = true;
      continue;
    }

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

    const paymentTotal = parsePaymentTotal(line);
    if (paymentTotal && currentSection === 'remboursements') {
      // Total du compte, y compris si le filtre bénéficiaire a sauté des actes.
      // Jamais une ligne à valider, jamais un virement.
      paymentTotals.push(paymentTotal);
      stampLotPaymentDate(rows, paymentTotal.date);
      continue;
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

    // « réglé le … au destinataire » : jamais une ligne à valider ni un virement ;
    // hors pharmacie, le bloc d’actes qu’il clôture est retiré en entier (ex. MAU).
    if (isCpamTiersPayantLine(line)) {
      const group = rows.slice(groupStartIndex);
      if (shouldDropCpamBlockClosedByTiersPayant(group)) {
        const act = referenceActFromGroup(group, line, currentRef);
        if (act) {
          referenceActs.push(act);
        }
        rows.length = groupStartIndex;
      }
      groupStartIndex = rows.length;
      continue;
    }

    if (isSkippableMetaLine(line)) {
      continue;
    }

    const parsed = parseLine(line, currentRef, lastActeDate);
    const deferredDate = deferredDateFromLine(line);
    if (!parsed) {
      // Date d’une retenue différée, même si la nature n’a pas produit de ligne.
      if (deferredDate) {
        lastActeDate = deferredDate;
      }
      continue;
    }
    parsed.section = currentSection;
    parsed.role = inferLineRole(line, parsed.amountCents, currentSection);
    // Toute ligne datée (acte ou franchise différée) sert de report de date
    // pour les wraps suivants (FRT sans date, PHARMACIE pour … sans date).
    if (parsed.date) {
      lastActeDate = parsed.date;
    } else if (deferredDate) {
      lastActeDate = deferredDate;
    }
    rows.push(parsed);
  }

  return { rows, paymentTotals, referenceActs, excludedCount };
}

/**
 * Parse le relevé, puis juge s’il est entier.
 * Les totaux portent sur le compte : le contrôle des lots ignore le filtre
 * bénéficiaire, pour ne pas confondre un relevé complet multi-profils
 * avec un import coupé.
 */
export function parseCpamReleve(
  text: string,
  options?: ParseCpamReleveOptions,
): CpamParsedReleve {
  const parsed = parseCpamReleveCore(text, options);
  if (parsed.rows.length === 0 && parsed.paymentTotals.length === 0) {
    return parsed;
  }
  const account = options?.activeFirstName?.trim()
    ? parseCpamReleveCore(text)
    : parsed;
  const completeness = assessCpamReleveCompleteness({
    text,
    rows: account.rows,
    paymentTotals: account.paymentTotals,
  });
  return completeness.notice
    ? { ...parsed, incompleteNotice: completeness.notice }
    : parsed;
}

const SETTLED_RE =
  /r[eé]gl[eé]\s+le\s+(\d{2})\/(\d{2})\/(\d{4}).*?(-?\d{1,3}(?:[\s\u00a0]\d{3})*[.,]\d{2})\s*(?:euro|€)/i;

/**
 * Acte de référence d’un bloc réglé au professionnel : codes, montant payé
 * et part CPAM réglée au praticien. Les retenues ne comptent pas.
 */
function referenceActFromGroup(
  group: CpamParsedRow[],
  settleLine: string,
  reference: string | undefined,
): CpamReferenceAct | undefined {
  const acts = group.filter(
    (row) => row.date && row.paidCents != null && row.paidCents > 0,
  );
  if (acts.length === 0) {
    return undefined;
  }
  const paidCents = acts.reduce((sum, row) => sum + (row.paidCents ?? 0), 0);
  const settled = settleLine.match(SETTLED_RE);
  const settledFromLine = settled ? parseEuroToCents(settled[4]) : undefined;
  const settledCents =
    settledFromLine ??
    acts.reduce((sum, row) => sum + Math.max(0, row.amountCents), 0);
  const codes = [
    ...new Set(
      acts
        .map((row) => row.natureCode ?? row.code)
        .filter((code): code is string => Boolean(code)),
    ),
  ];
  return {
    date: acts[0].date!,
    natureCodes: codes.join(' + '),
    paidCents,
    settledCents,
    ...(settled
      ? { settledDate: toIsoDate(settled[1], settled[2], settled[3]) }
      : {}),
    ...(reference ? { reference } : {}),
  };
}

/**
 * Scanne le texte d’un relevé CPAM et renvoie une ligne SRS par acte
 * (label propre + montant versé signé + réf + code nature + colonnes de calcul).
 * Les totaux de versement restent hors de cette liste ; utiliser
 * `parseCpamReleveForImport` pour les conserver avec le lot.
 */
export function parseCpamReleveText(
  text: string,
  options?: ParseCpamReleveOptions,
): CpamParsedRow[] {
  return parseCpamReleve(text, options).rows;
}

/**
 * Mapping vers ParsedOcrFields — conserve réf, code nature et champs de calcul.
 * Les totaux de versement ne deviennent pas des lignes ; le montant du lot
 * est tamponné sur les lignes dont la date de versement correspond.
 */
export function cpamRowsToOcrFields(
  rows: CpamParsedRow[],
  paymentTotals: CpamPaymentTotal[] = [],
): ParsedOcrFields[] {
  const stamped = stampPaymentTotalCents(rows, paymentTotals);
  return stamped.map((row) => ({
    date: row.date,
    amountCents: row.amountCents,
    label: row.label,
    reference: row.reference,
    natureCode: row.natureCode ?? row.code,
    confidence: row.confidence,
    ...pickCpamPersistedLineFields(row),
  }));
}

/** Parse + mapping d’import : lignes à valider et totaux de versement du lot. */
export function parseCpamReleveForImport(
  text: string,
  options?: ParseCpamReleveOptions,
): {
  rows: ParsedOcrFields[];
  paymentTotals: CpamPaymentTotal[];
  referenceActs: CpamReferenceAct[];
  excludedCount: number;
  incompleteNotice?: string;
} {
  const releve = parseCpamReleve(text, options);
  return {
    rows: cpamRowsToOcrFields(releve.rows, releve.paymentTotals),
    paymentTotals: releve.paymentTotals,
    referenceActs: releve.referenceActs,
    excludedCount: releve.excludedCount,
    ...(releve.incompleteNotice
      ? { incompleteNotice: releve.incompleteNotice }
      : {}),
  };
}

export function isKnownCpamCode(code: string): boolean {
  return Boolean(lookupNatureCode(code));
}
