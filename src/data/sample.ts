import type { TagEntry } from '@/domain/soin/careTags';
import type {
  BankTransfer,
  CareBeneficiary,
  CareExpense,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';
import { reconcileCareExpense } from '@/domain/soin/resteACharge';

export const sampleBeneficiaries: CareBeneficiary[] = [
  { id: 'ben-1', firstName: 'Camille', lastName: 'Dupont' },
  { id: 'ben-2', firstName: 'Léa', lastName: 'Dupont' },
];

export const sampleCareExpenses: CareExpense[] = [
  {
    id: 'care-1',
    beneficiaryId: 'ben-1',
    label: 'Consultation généraliste',
    practitioner: 'Dr Moreau',
    careDate: '2026-12-02',
    amountPaidCents: 3000,
    status: 'mutuelle_vire',
    category: 'generaliste',
  },
  {
    id: 'care-2',
    beneficiaryId: 'ben-2',
    label: 'Consultation ophtalmologue',
    practitioner: 'Dr Martin',
    careDate: '2026-11-18',
    amountPaidCents: 6500,
    status: 'mutuelle_annonce',
    category: 'specialiste',
    tags: ['tag-ophtalmo'],
  },
  {
    id: 'care-3',
    beneficiaryId: 'ben-1',
    label: 'Pharmacie',
    careDate: '2025-12-27',
    amountPaidCents: 1840,
    status: 'cpam_annonce',
    category: 'pharmacie',
  },
  {
    // Payé non renseigné : l’UI doit afficher le versé CPAM, pas « 0,00 € ».
    id: 'care-4',
    beneficiaryId: 'ben-1',
    label: 'Consultation ORL',
    practitioner: 'Dr Bernard',
    careDate: '2026-12-10',
    amountPaidCents: 0,
    status: 'cpam_annonce',
    category: 'specialiste',
    tags: ['tag-orl'],
  },
  {
    id: 'care-5',
    beneficiaryId: 'ben-1',
    label: 'Acte annoncé 9 €',
    careDate: '2026-11-03',
    amountPaidCents: 1500,
    status: 'cpam_annonce',
    category: 'autre',
  },
  {
    id: 'care-6',
    beneficiaryId: 'ben-1',
    label: 'Acte annoncé 27 €',
    careDate: '2026-11-14',
    amountPaidCents: 4000,
    status: 'cpam_annonce',
    category: 'autre',
  },
];

export const sampleTagVocabulary: TagEntry[] = [
  {
    id: 'tag-ophtalmo',
    label: 'Ophtalmo',
    usageCount: 1,
    createdAt: '2026-11-18T10:00:00.000Z',
  },
  {
    id: 'tag-orl',
    label: 'ORL',
    usageCount: 1,
    createdAt: '2026-12-10T10:00:00.000Z',
  },
];

export const sampleCpamReimbursements: CpamReimbursement[] = [
  {
    id: 'cpam-1',
    careExpenseId: 'care-1',
    amountCents: 1670,
    paymentDate: '2026-12-05',
    status: 'recu',
    reference: 'AM-2026-1205',
  },
  {
    id: 'cpam-2',
    careExpenseId: 'care-2',
    amountCents: 1670,
    paymentDate: '2026-11-22',
    status: 'recu',
    reference: 'AM-2026-1122',
  },
  {
    id: 'cpam-3',
    careExpenseId: 'care-3',
    amountCents: 980,
    status: 'attendu',
  },
  {
    id: 'cpam-4',
    careExpenseId: 'care-4',
    amountCents: 1670,
    paymentDate: '2026-12-12',
    status: 'recu',
    reference: 'AM-2026-1212',
  },
  {
    id: 'cpam-5',
    careExpenseId: 'care-5',
    amountCents: 900,
    paymentDate: '2026-11-04',
    status: 'attendu',
  },
  {
    id: 'cpam-6',
    careExpenseId: 'care-6',
    amountCents: 2700,
    paymentDate: '2026-11-16',
    status: 'attendu',
  },
];

export const sampleMutualReimbursements: MutualReimbursement[] = [
  {
    id: 'mut-1',
    careExpenseId: 'care-1',
    insurerName: 'Mutuelle exemple',
    amountCents: 1130,
    paymentDate: '2026-12-07',
    status: 'recu',
    reference: 'MUT-7781',
  },
  {
    id: 'mut-2',
    careExpenseId: 'care-2',
    insurerName: 'Mutuelle exemple',
    amountCents: 3000,
    status: 'attendu',
  },
];

export const sampleBankTransfers: BankTransfer[] = [
  {
    id: 'bank-1',
    receivedAt: '2026-12-05',
    amountCents: 1670,
    label: 'CPAM PARIS',
    source: 'cpam',
    linkedReimbursementIds: ['cpam-1'],
  },
  {
    id: 'bank-2',
    receivedAt: '2026-12-07',
    amountCents: 1130,
    label: 'MUTUELLE EXEMPLE',
    source: 'mutuelle',
    linkedReimbursementIds: ['mut-1'],
  },
  {
    id: 'bank-3',
    receivedAt: '2026-11-22',
    amountCents: 1670,
    label: 'CPAM PARIS',
    source: 'cpam',
    linkedReimbursementIds: ['cpam-2'],
  },
];

export function buildSampleReconciliations() {
  return sampleCareExpenses.map((careExpense) =>
    reconcileCareExpense({
      careExpense,
      cpam: sampleCpamReimbursements.find(
        (item) => item.careExpenseId === careExpense.id,
      ),
      mutual: sampleMutualReimbursements.find(
        (item) => item.careExpenseId === careExpense.id,
      ),
      transfers: sampleBankTransfers,
    }),
  );
}
