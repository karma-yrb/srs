/**
 * Saisie sans fichier : mêmes champs minimaux que l’import
 * (date, montant, intitulé + dates de versement / source utiles).
 */

import { parseDateInput } from '@/domain/cpam/cpamPaymentDate';
import {
  CARE_EXPENSE_CATEGORY_OPTIONS,
  normalizeCareExpenseCategory,
} from '@/domain/soin/careExpenseCategory';
import {
  findDuplicateLines,
  type ProofIdentityFields,
} from '@/domain/preuves/duplicateProof';
import type {
  BankCreditSource,
  ExtractedLine,
  ProofType,
} from '@/types/preuve';
import type { CareExpenseCategory } from '@/types/remboursement';
import { euroInputToCents } from '@/utils/money';

export type ManualEntryKind = ProofType;

export type ManualEntryForm = {
  date: string;
  paymentDate: string;
  amount: string;
  label: string;
  reference: string;
  operationNumber: string;
  category: CareExpenseCategory;
  bankSource: BankCreditSource;
};

export type ManualEntryDraft = {
  proofType: ProofType;
  date: string;
  paymentDate?: string;
  amountCents: number;
  label: string;
  reference?: string;
  operationNumber?: string;
  category?: CareExpenseCategory;
  bankSource?: BankCreditSource;
};

export type ManualEntryParseResult =
  | { ok: true; draft: ManualEntryDraft }
  | { ok: false; message: string };

export const EMPTY_MANUAL_ENTRY_FORM: ManualEntryForm = {
  date: '',
  paymentDate: '',
  amount: '',
  label: '',
  reference: '',
  operationNumber: '',
  category: 'autre',
  bankSource: 'cpam',
};

export function bankTransferLabel(source: BankCreditSource): string {
  return source === 'mutuelle' ? 'Virement mutuelle' : 'Virement CPAM';
}

function requireDate(
  value: string,
  emptyMessage: string,
  invalidMessage: string,
): { ok: true; iso: string } | { ok: false; message: string } {
  const parsed = parseDateInput(value);
  if (parsed.status === 'empty') {
    return { ok: false, message: emptyMessage };
  }
  if (parsed.status === 'invalid') {
    return { ok: false, message: invalidMessage };
  }
  return { ok: true, iso: parsed.iso };
}

function requireAmount(
  value: string,
): { ok: true; cents: number } | { ok: false; message: string } {
  const cents = euroInputToCents(value);
  if (cents == null || cents <= 0) {
    return { ok: false, message: 'Saisissez un montant supérieur à 0.' };
  }
  return { ok: true, cents };
}

function requireLabel(
  value: string,
): { ok: true; label: string } | { ok: false; message: string } {
  const label = value.trim();
  if (!label) {
    return { ok: false, message: 'Saisissez un intitulé.' };
  }
  return { ok: true, label };
}

export function parseManualEntry(
  proofType: ProofType,
  form: ManualEntryForm,
): ManualEntryParseResult {
  if (proofType === 'paiement_soin') {
    const date = requireDate(
      form.date,
      'Saisissez la date de la dépense.',
      'Date invalide (JJ/MM/AAAA).',
    );
    if (!date.ok) return date;
    const amount = requireAmount(form.amount);
    if (!amount.ok) return amount;
    const label = requireLabel(form.label);
    if (!label.ok) return label;
    const category = CARE_EXPENSE_CATEGORY_OPTIONS.some(
      (option) => option.value === form.category,
    )
      ? form.category
      : normalizeCareExpenseCategory(form.category);
    return {
      ok: true,
      draft: {
        proofType,
        date: date.iso,
        amountCents: amount.cents,
        label: label.label,
        category,
      },
    };
  }

  if (proofType === 'releve_cpam') {
    const actDate = requireDate(
      form.date,
      'Saisissez la date de l’acte.',
      'Date de l’acte invalide (JJ/MM/AAAA).',
    );
    if (!actDate.ok) return actDate;
    const paymentDate = requireDate(
      form.paymentDate,
      'Saisissez la date du versement Ameli.',
      'Date du versement Ameli invalide (JJ/MM/AAAA).',
    );
    if (!paymentDate.ok) return paymentDate;
    const amount = requireAmount(form.amount);
    if (!amount.ok) return amount;
    const label = requireLabel(form.label);
    if (!label.ok) return label;
    const reference = form.reference.trim();
    const operationNumber = form.operationNumber.replace(/\D/g, '');
    return {
      ok: true,
      draft: {
        proofType,
        date: actDate.iso,
        paymentDate: paymentDate.iso,
        amountCents: amount.cents,
        label: label.label,
        ...(reference ? { reference } : {}),
        ...(operationNumber.length >= 6 ? { operationNumber } : {}),
      },
    };
  }

  if (proofType === 'releve_mutuelle') {
    const careDate = requireDate(
      form.date,
      'Saisissez la date des soins.',
      'Date des soins invalide (JJ/MM/AAAA).',
    );
    if (!careDate.ok) return careDate;
    const paymentDate = requireDate(
      form.paymentDate,
      'Saisissez la date du virement.',
      'Date du virement invalide (JJ/MM/AAAA).',
    );
    if (!paymentDate.ok) return paymentDate;
    const amount = requireAmount(form.amount);
    if (!amount.ok) return amount;
    const label = requireLabel(form.label);
    if (!label.ok) return label;
    const reference = form.reference.trim();
    if (!reference) {
      return { ok: false, message: 'Saisissez la référence mutuelle.' };
    }
    return {
      ok: true,
      draft: {
        proofType,
        date: careDate.iso,
        paymentDate: paymentDate.iso,
        amountCents: amount.cents,
        label: label.label,
        reference,
      },
    };
  }

  const date = requireDate(
    form.date,
    'Saisissez la date du virement.',
    'Date invalide (JJ/MM/AAAA).',
  );
  if (!date.ok) return date;
  const amount = requireAmount(form.amount);
  if (!amount.ok) return amount;
  const bankSource: BankCreditSource =
    form.bankSource === 'mutuelle' ? 'mutuelle' : 'cpam';
  return {
    ok: true,
    draft: {
      proofType: 'virement_banque',
      date: date.iso,
      amountCents: amount.cents,
      label: bankTransferLabel(bankSource),
      bankSource,
    },
  };
}

export function identityFromManualDraft(
  draft: ManualEntryDraft,
  beneficiaryId: string,
): ProofIdentityFields {
  return {
    date: draft.date,
    amountCents: draft.amountCents,
    label: draft.label,
    reference: draft.reference,
    beneficiaryId,
    proofType: draft.proofType,
    operationNumber: draft.operationNumber,
  };
}

export function findManualEntryDuplicates(
  draft: ManualEntryDraft,
  lines: ExtractedLine[],
  beneficiaryId: string,
): ExtractedLine[] {
  return findDuplicateLines(
    identityFromManualDraft(draft, beneficiaryId),
    lines,
    { fallbackBeneficiaryId: beneficiaryId },
  );
}

export function sortCareSuggestionsByDateAndAmount<
  T extends { care: { careDate: string; amountPaidCents: number } },
>(suggestions: T[]): T[] {
  return [...suggestions].sort((a, b) => {
    const dateCmp = (a.care.careDate ?? '').localeCompare(b.care.careDate ?? '');
    if (dateCmp !== 0) {
      return dateCmp;
    }
    return a.care.amountPaidCents - b.care.amountPaidCents;
  });
}
