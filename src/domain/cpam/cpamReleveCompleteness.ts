import { isCpamInformationLine } from '@/domain/cpam/cpamLineRole';
import type {
  CpamLineRole,
  CpamPaymentTotal,
  CpamReleveSection,
  ProofType,
} from '@/types/preuve';

/** Ligne minimale pour juger si un lot Ameli est entier. */
export type CpamCompletenessRow = {
  proofType?: ProofType;
  section?: CpamReleveSection;
  role?: CpamLineRole;
  paymentDate?: string;
  amountCents?: number;
  label?: string;
};

export type AmeliPageMark = {
  current: number;
  total: number;
};

export type CpamReleveCompleteness = {
  incomplete: boolean;
  /** Avertissement court, absent s’il n’y a pas de problème. */
  notice?: string;
};

/** « Page 2/4 », ou une ligne réduite à « 2/4 ». Jamais une date JJ/MM/AAAA. */
const PAGE_MARK_RE =
  /(?:\bpage\s+(\d{1,2})\s*\/\s*(\d{1,2})(?!\d))|(?:^|\n)\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*(?=\n|$)/gi;

const AMELI_MONTHLY_RE =
  /voici\s+le\s+d[eé]tail\s+des\s+versements|relev[eé]\s+de\s+prestations/i;

const IMPORT_WHOLE = 'Importez le relevé entier.';

/** Montant d’avertissement, y compris 0,00 € (le lot annoncé peut être nul). */
export function formatCompletenessEuro(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${(abs / 100).toFixed(2).replace('.', ',')} €`;
}

/** Pagination Ameli « Page 2/4 » ou « 2/4 », sans confondre avec une date. */
export function extractAmeliPageMarks(text: string): AmeliPageMark[] {
  const marks: AmeliPageMark[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(PAGE_MARK_RE)) {
    const current = Number(match[1] ?? match[3]);
    const total = Number(match[2] ?? match[4]);
    if (
      !Number.isInteger(current) ||
      !Number.isInteger(total) ||
      current < 1 ||
      total < 1 ||
      current > total ||
      total > 30
    ) {
      continue;
    }
    const key = `${current}/${total}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    marks.push({ current, total });
  }
  return marks;
}

function looksLikeAmeliMonthlyReleve(text: string): boolean {
  return AMELI_MONTHLY_RE.test(text);
}

function isInsuredCompletenessRow(row: CpamCompletenessRow): boolean {
  if (
    isCpamInformationLine({
      proofType: row.proofType ?? 'releve_cpam',
      section: row.section,
      role: row.role,
      label: row.label,
    })
  ) {
    return false;
  }
  if (row.section === 'pour_information') {
    return false;
  }
  return (
    row.section === 'remboursements' ||
    row.role === 'versement_assure' ||
    row.role === 'retenue_prelevee' ||
    row.section == null
  );
}

function paginationNotice(text: string): string | undefined {
  const marks = extractAmeliPageMarks(text);
  if (marks.length === 0) {
    if (looksLikeAmeliMonthlyReleve(text)) {
      return `Relevé incomplet : pagination absente. ${IMPORT_WHOLE}`;
    }
    return undefined;
  }
  const totals = new Set(marks.map((mark) => mark.total));
  const pageTotal = Math.max(...marks.map((mark) => mark.total));
  const found = new Set(marks.map((mark) => mark.current));
  let missing = totals.size !== 1;
  for (let page = 1; page <= pageTotal; page += 1) {
    if (!found.has(page)) {
      missing = true;
      break;
    }
  }
  if (!missing) {
    return undefined;
  }
  const count = found.size;
  const pages = count > 1 ? 'pages' : 'page';
  return `Relevé incomplet : ${count} ${pages} sur ${pageTotal}. ${IMPORT_WHOLE}`;
}

function lotMismatchNotice(
  rows: CpamCompletenessRow[],
  paymentTotals: CpamPaymentTotal[],
): string | undefined {
  const insured = rows.filter(isInsuredCompletenessRow);
  for (const total of paymentTotals) {
    const sum = insured
      .filter((row) => row.paymentDate === total.date)
      .reduce((acc, row) => acc + (row.amountCents ?? 0), 0);
    if (sum !== total.amountCents) {
      const dayMonth = total.date.slice(8, 10) + '/' + total.date.slice(5, 7);
      return `Le lot du ${dayMonth} ne tombe pas sur ${formatCompletenessEuro(total.amountCents)} : il manque des lignes.`;
    }
  }
  return undefined;
}

function missingPaymentDateNotice(rows: CpamCompletenessRow[]): string | undefined {
  const missing = rows.filter(
    (row) => isInsuredCompletenessRow(row) && !row.paymentDate,
  ).length;
  if (missing === 0) {
    return undefined;
  }
  if (missing === 1) {
    return `1 ligne sans date de versement. ${IMPORT_WHOLE}`;
  }
  return `${missing} lignes sans date de versement. ${IMPORT_WHOLE}`;
}

/**
 * Signes d’un relevé CPAM importé page par page ou coupé.
 * Les lignes « pour information » n’entrent pas dans le lot de versement.
 */
export function assessCpamReleveCompleteness(input: {
  text: string;
  rows: CpamCompletenessRow[];
  paymentTotals: CpamPaymentTotal[];
}): CpamReleveCompleteness {
  const pages = paginationNotice(input.text);
  if (pages && extractAmeliPageMarks(input.text).length > 0) {
    return { incomplete: true, notice: pages };
  }
  const lot = lotMismatchNotice(input.rows, input.paymentTotals);
  if (lot) {
    return { incomplete: true, notice: lot };
  }
  const dates = missingPaymentDateNotice(input.rows);
  if (dates) {
    return { incomplete: true, notice: dates };
  }
  if (pages) {
    return { incomplete: true, notice: pages };
  }
  return { incomplete: false };
}

/** Recalcule l’avis à partir des lignes déjà importées, si le lot n’en porte pas. */
export function assessImportedCpamBatch(input: {
  rows: CpamCompletenessRow[];
  paymentTotals?: CpamPaymentTotal[];
}): CpamReleveCompleteness {
  return assessCpamReleveCompleteness({
    text: '',
    rows: input.rows,
    paymentTotals: input.paymentTotals ?? [],
  });
}
