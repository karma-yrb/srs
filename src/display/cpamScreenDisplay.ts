import { sumCpamAttachedAmountCents } from '@/domain/cpam/cpamAttachedAmount';
import {
  isCpamInformationLine,
  isCpamInsuredLotLine,
} from '@/domain/cpam/cpamLineRole';
import type { CpamRefGroup } from '@/domain/cpam/cpamMatching';
import type { ExtractedLine, ProofBatch } from '@/types/preuve';
import type {
  BankTransfer,
  CareExpense,
  CpamReimbursement,
} from '@/types/remboursement';
import {
  CPAM_CREDIT_WINDOW_DAYS,
  formatDisplayDate,
  isOnOrAfterWithinDays,
} from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';

export type CpamScreenDates = {
  actDate?: string;
  ameliPaymentDate?: string;
  bankCreditDate?: string;
};

export type CpamDateRow = {
  label: string;
  value: string;
};

export type CpamWithholdingRow = {
  date?: string;
  amountCents: number;
  label?: string;
};

export type CpamLotCalculation = {
  paidCents?: number;
  baseCents?: number;
  ratePercent?: number;
  versedCents?: number;
  withholdings: CpamWithholdingRow[];
  withheldCents: number;
  netCents?: number;
  actDate?: string;
  paymentDate?: string;
  summary: string;
};

function presentCents(value: number | undefined | null): number | undefined {
  if (value == null || !Number.isFinite(value) || value === 0) {
    return undefined;
  }
  return value;
}

/** Affiche un montant seulement s’il est renseigné et non nul. */
export function euroLabelIfPresent(
  cents: number | undefined | null,
): string | undefined {
  const value = presentCents(cents);
  return value == null ? undefined : centsToEuroLabel(value);
}

/**
 * Montant principal d’un remboursement à l’assuré : versé de la ligne,
 * sinon total du lot, sinon montant payé. Jamais un 0,00 € trompeur.
 */
export function cpamPrincipalAmountCents(
  line: Pick<
    ExtractedLine,
    | 'proofType'
    | 'amountCents'
    | 'paymentTotalCents'
    | 'paidCents'
    | 'section'
    | 'role'
    | 'label'
  >,
): number | undefined {
  if (line.proofType === 'releve_cpam' && isCpamInformationLine(line)) {
    return (
      presentCents(line.amountCents) ?? presentCents(line.paidCents) ?? undefined
    );
  }
  if (line.proofType === 'releve_cpam') {
    return (
      presentCents(line.amountCents) ??
      presentCents(line.paymentTotalCents) ??
      presentCents(line.paidCents)
    );
  }
  return presentCents(line.amountCents);
}

export function cpamPrincipalAmountLabel(
  line: Parameters<typeof cpamPrincipalAmountCents>[0],
): string | undefined {
  return euroLabelIfPresent(cpamPrincipalAmountCents(line));
}

export function formatCpamDateRows(dates: CpamScreenDates): CpamDateRow[] {
  const rows: CpamDateRow[] = [];
  if (dates.actDate) {
    rows.push({
      label: 'Date de l’acte',
      value: formatDisplayDate(dates.actDate),
    });
  }
  if (dates.ameliPaymentDate) {
    rows.push({
      label: 'Date du versement Ameli',
      value: formatDisplayDate(dates.ameliPaymentDate),
    });
  }
  if (dates.bankCreditDate) {
    rows.push({
      label: 'Date du crédit bancaire',
      value: formatDisplayDate(dates.bankCreditDate),
    });
  }
  return rows;
}

export function datesForCpamLine(input: {
  line: ExtractedLine;
  bankTransfers?: BankTransfer[];
  pendingBankLines?: ExtractedLine[];
}): CpamScreenDates {
  const { line } = input;
  const actDate = line.date;
  const ameliPaymentDate = line.paymentDate;
  let bankCreditDate: string | undefined;

  if (
    line.paymentTotalCents != null &&
    line.paymentTotalCents !== 0 &&
    ameliPaymentDate
  ) {
    const linked = (input.bankTransfers ?? []).find(
      (transfer) =>
        transfer.source === 'cpam' &&
        transfer.amountCents === line.paymentTotalCents,
    );
    bankCreditDate = linked?.receivedAt;
    if (!bankCreditDate) {
      const pending = (input.pendingBankLines ?? []).find(
        (item) =>
          item.proofType === 'virement_banque' &&
          item.amountCents === line.paymentTotalCents &&
          item.date != null &&
          item.amountCents != null &&
          item.amountCents !== 0 &&
          isOnOrAfterWithinDays(
            item.date,
            ameliPaymentDate,
            CPAM_CREDIT_WINDOW_DAYS,
          ),
      );
      bankCreditDate = pending?.date;
    }
  }

  return { actDate, ameliPaymentDate, bankCreditDate };
}

export function datesForCpamReimbursement(input: {
  reimbursement: CpamReimbursement;
  care?: CareExpense;
  lines: ExtractedLine[];
  transfers: BankTransfer[];
}): CpamScreenDates {
  const linkedLines = input.lines.filter(
    (line) =>
      line.proofType === 'releve_cpam' &&
      line.careExpenseId === input.reimbursement.careExpenseId &&
      !isCpamInformationLine(line),
  );
  const actLine =
    linkedLines.find((line) => line.role === 'versement_assure') ??
    linkedLines.find((line) => line.date);
  const actDate = actLine?.date ?? input.care?.careDate;
  const ameliFromLine = linkedLines.find((line) => line.paymentDate)?.paymentDate;
  const stored = input.reimbursement.paymentDate;
  let ameliPaymentDate = ameliFromLine;
  if (!ameliPaymentDate && stored) {
    // Ancien modèle : paymentDate peut être la date d’acte. On ne la
    // présente comme versement Ameli que si elle se distingue de l’acte.
    if (!actDate || stored !== actDate) {
      ameliPaymentDate = stored;
    }
  }
  const bank = input.transfers.find((transfer) =>
    transfer.linkedReimbursementIds.includes(input.reimbursement.id),
  );
  return {
    actDate,
    ameliPaymentDate,
    bankCreditDate: bank?.receivedAt,
  };
}

export function datesForBankTransfer(input: {
  transfer: BankTransfer;
  reimbursements: CpamReimbursement[];
  cares: CareExpense[];
  lines: ExtractedLine[];
}): CpamScreenDates {
  const linked = input.reimbursements.find((item) =>
    input.transfer.linkedReimbursementIds.includes(item.id),
  );
  if (!linked) {
    return { bankCreditDate: input.transfer.receivedAt };
  }
  const care = input.cares.find((item) => item.id === linked.careExpenseId);
  const cpamDates = datesForCpamReimbursement({
    reimbursement: linked,
    care,
    lines: input.lines,
    transfers: [input.transfer],
  });
  return {
    ...cpamDates,
    bankCreditDate: input.transfer.receivedAt,
  };
}

function lotLinesFor(
  line: ExtractedLine,
  allLines: ExtractedLine[],
): ExtractedLine[] {
  if (!line.paymentDate) {
    return [line];
  }
  return allLines.filter(
    (item) =>
      item.proofType === 'releve_cpam' &&
      item.batchId === line.batchId &&
      item.paymentDate === line.paymentDate &&
      item.validationStatus !== 'ignoree' &&
      isCpamInsuredLotLine(item),
  );
}

function withholdingLabel(line: ExtractedLine): string {
  return line.label?.trim() || 'Retenue';
}

/**
 * Détail du calcul d’un lot Ameli : base, taux, versé, retenues datées, net.
 * Exemple : téléséance 50 € à 60 % = 30 €, franchises −21 €, versé 9 €.
 */
export function buildCpamLotCalculation(input: {
  line?: ExtractedLine;
  paymentDate?: string;
  paymentTotalCents?: number;
  batchId?: string;
  allLines: ExtractedLine[];
  batches?: ProofBatch[];
}): CpamLotCalculation | null {
  const paymentDate = input.line?.paymentDate ?? input.paymentDate;
  const batchId = input.line?.batchId ?? input.batchId;
  const seed =
    input.line ??
    input.allLines.find(
      (item) =>
        item.proofType === 'releve_cpam' &&
        item.paymentDate === paymentDate &&
        (!batchId || item.batchId === batchId) &&
        item.role === 'versement_assure',
    );

  if (!seed && paymentDate == null && input.line == null) {
    return null;
  }

  const lot = seed ? lotLinesFor(seed, input.allLines) : [];
  const act =
    lot.find((item) => item.role === 'versement_assure') ??
    (seed && !isCpamInformationLine(seed) ? seed : undefined) ??
    seed;
  const withholdings = lot
    .filter(
      (item) =>
        item.role === 'retenue_prelevee' ||
        (item.amountCents != null && item.amountCents < 0),
    )
    .map((item) => ({
      date: item.date,
      amountCents: item.amountCents ?? 0,
      label: withholdingLabel(item),
    }));
  const withheldCents = withholdings.reduce(
    (sum, item) => sum + item.amountCents,
    0,
  );
  const versedFromActs = lot
    .filter((item) => item.role === 'versement_assure' || (item.amountCents ?? 0) > 0)
    .filter((item) => item.role !== 'retenue_prelevee')
    .reduce((sum, item) => sum + (item.amountCents ?? 0), 0);

  const paidCents = presentCents(act?.paidCents);
  const baseCents = presentCents(act?.baseCents);
  const ratePercent = act?.ratePercent;
  const versedCents =
    presentCents(versedFromActs) ?? presentCents(act?.amountCents);
  const netFromBatch = (input.batches ?? [])
    .flatMap((batch) => batch.paymentTotals ?? [])
    .find((total) => total.date === paymentDate)?.amountCents;
  const netCents =
    presentCents(input.line?.paymentTotalCents) ??
    presentCents(input.paymentTotalCents) ??
    presentCents(netFromBatch) ??
    (versedCents != null ? versedCents + withheldCents : undefined);

  if (
    baseCents == null &&
    ratePercent == null &&
    versedCents == null &&
    withholdings.length === 0 &&
    netCents == null
  ) {
    return null;
  }

  const parts: string[] = [];
  if (baseCents != null && ratePercent != null && versedCents != null) {
    parts.push(
      `${centsToEuroLabel(baseCents)} à ${ratePercent} % = ${centsToEuroLabel(versedCents)}`,
    );
  } else if (versedCents != null) {
    parts.push(`versé ${centsToEuroLabel(versedCents)}`);
  }
  if (withheldCents !== 0) {
    parts.push(`retenues ${centsToEuroLabel(withheldCents)}`);
  }
  if (netCents != null) {
    parts.push(`net ${centsToEuroLabel(netCents)}`);
  }

  return {
    paidCents,
    baseCents,
    ratePercent,
    versedCents,
    withholdings,
    withheldCents,
    netCents: presentCents(netCents) ?? netCents,
    actDate: act?.date,
    paymentDate,
    summary: parts.join(', '),
  };
}

/** Montant CPAM affiché : versé / total, sans 0,00 € si un autre montant existe. */
export function cpamReimbursementAmountLabel(input: {
  reimbursement: CpamReimbursement;
  lines: ExtractedLine[];
}): string | undefined {
  const direct = presentCents(input.reimbursement.amountCents);
  if (direct != null) {
    return centsToEuroLabel(direct);
  }
  const linked = input.lines.filter(
    (line) =>
      line.careExpenseId === input.reimbursement.careExpenseId &&
      line.proofType === 'releve_cpam',
  );
  const hasNegativeRetenue = linked.some(
    (line) =>
      line.role === 'retenue_prelevee' ||
      (line.amountCents != null && line.amountCents < 0),
  );
  if (
    hasNegativeRetenue &&
    sumCpamAttachedAmountCents(
      input.reimbursement.careExpenseId,
      input.lines,
    ) === 0
  ) {
    return centsToEuroLabel(0);
  }
  for (const line of linked) {
    const principal = cpamPrincipalAmountCents(line);
    if (principal != null) {
      return centsToEuroLabel(principal);
    }
    const lot = presentCents(line.paymentTotalCents);
    if (lot != null) {
      return centsToEuroLabel(lot);
    }
  }
  return undefined;
}

type CpamGroupDisplay = Pick<
  CpamRefGroup,
  'totalVersedCents' | 'lines' | 'natureCodes' | 'summaryLabel'
>;

/**
 * Montant principal d’une opération CPAM agrégée : le net signé,
 * retenues comprises. Jamais le « comparable » (somme hors retenues).
 */
export function cpamGroupPrincipalAmountLabel(
  group: Pick<CpamGroupDisplay, 'totalVersedCents' | 'lines'>,
): string | undefined {
  const netLabel = euroLabelIfPresent(group.totalVersedCents);
  if (netLabel) {
    return netLabel;
  }
  const anchor = group.lines[0];
  return anchor ? cpamPrincipalAmountLabel(anchor) : undefined;
}

/** Meta de la carte opération à classer : codes du lot, sans second montant. */
export function cpamGroupClassifyMeta(
  group: Pick<CpamGroupDisplay, 'lines' | 'natureCodes'>,
  information: boolean,
): string {
  const codes = group.natureCodes.join(', ') || '—';
  return `${information ? 'Pour information' : 'Opération CPAM'} · ${group.lines.length} lignes · ${codes}`;
}

/**
 * Montant de l’en-tête de rattachement : net du lot (retenues comprises)
 * dès que l’opération a plusieurs lignes, sinon montant de la ligne.
 * Jamais le comparable hors retenues, jamais un 0,00 € trompeur.
 */
export function cpamLinkHeaderAmountLabel(
  line: Parameters<typeof cpamPrincipalAmountLabel>[0],
  group?: Pick<CpamGroupDisplay, 'totalVersedCents' | 'lines'> | null,
): string | undefined {
  if (
    line.proofType === 'releve_cpam' &&
    group != null &&
    group.lines.length > 1
  ) {
    return cpamGroupPrincipalAmountLabel(group);
  }
  return cpamPrincipalAmountLabel(line);
}

/**
 * Bannière « même opération » au rattachement : versé net du lot,
 * sans montant comparable qui contredirait le net.
 */
export function cpamGroupLinkBannerMessage(
  group: CpamGroupDisplay,
  batchLineCount: number,
): string {
  const codes = group.natureCodes.join(', ') || '—';
  const net = euroLabelIfPresent(group.totalVersedCents);
  const netClause = net ? ` Versé net ${net}.` : '';
  return `${group.summaryLabel}. Codes : ${codes}.${netClause} Vous pouvez rattacher les ${batchLineCount} lignes sœurs d’un coup (création ou lien).`;
}
