import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ChoiceChips } from '@/components/ui/ChoiceChips';
import { EditFormActions } from '@/components/ui/EditFormActions';
import { FieldEditor } from '@/components/ui/FieldEditor';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import { TagPicker } from '@/components/soins/TagPicker';
import { beneficiaryDisplayName } from '@/domain/beneficiaire/beneficiary';
import {
  CARE_EXPENSE_CATEGORY_OPTIONS,
  normalizeCareExpenseCategory,
  suggestCareExpenseCategory,
} from '@/domain/soin/careExpenseCategory';
import { careStatusLabel } from '@/domain/soin/careStatus';
import { suggestTagLabelsFromLine } from '@/domain/soin/careTags';
import { confirmDelete, useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import type { CareExpenseCategory, CareStatus } from '@/types/remboursement';
import {
  DATE_FIELD_LABEL,
  toInputDate,
  toStorageDate,
} from '@/utils/date';
import { centsToInput, euroInputToCents } from '@/utils/money';

const CARE_STATUSES: CareStatus[] = [
  'paye',
  'cpam_annonce',
  'cpam_vire',
  'mutuelle_annonce',
  'mutuelle_vire',
  'clos',
];

export default function EditerSoinScreen() {
  const { careId } = useLocalSearchParams<{ careId: string }>();
  const {
    careExpenses,
    beneficiaries,
    activeBeneficiaryId,
    tagVocabulary,
    updateCareExpense,
    ensureTag,
    deleteCareExpense,
  } = useProofStore();
  const confirm = useConfirm();

  const care = useMemo(
    () => careExpenses.find((item) => item.id === careId),
    [careExpenses, careId],
  );

  const [label, setLabel] = useState(care?.label ?? '');
  const [careDate, setCareDate] = useState(toInputDate(care?.careDate));
  const [amount, setAmount] = useState(centsToInput(care?.amountPaidCents));
  const [practitioner, setPractitioner] = useState(care?.practitioner ?? '');
  const [notes, setNotes] = useState(care?.notes ?? '');
  const [status, setStatus] = useState<CareStatus>(care?.status ?? 'paye');
  const [beneficiaryId, setBeneficiaryId] = useState(
    care?.beneficiaryId ?? activeBeneficiaryId ?? beneficiaries[0]?.id ?? 'ben-1',
  );
  const [category, setCategory] = useState<CareExpenseCategory>(
    normalizeCareExpenseCategory(
      care?.category ??
        suggestCareExpenseCategory({ label: care?.label }) ??
        'autre',
    ),
  );
  const [tagIds, setTagIds] = useState<string[]>(care?.tags ?? []);
  const softTagSuggestions = useMemo(
    () => suggestTagLabelsFromLine({ label }),
    [label],
  );

  if (!care) {
    return (
      <Screen title="Modifier le soin" subtitle="Soin introuvable.">
        <PrimaryButton
          label="Retour"
          onPress={() => router.replace('/(tabs)/soins')}
        />
      </Screen>
    );
  }

  function save() {
    const amountPaidCents = euroInputToCents(amount);
    updateCareExpense(care!.id, {
      label: label.trim() || care!.label,
      careDate: toStorageDate(careDate) || care!.careDate,
      amountPaidCents:
        amountPaidCents != null ? amountPaidCents : care!.amountPaidCents,
      practitioner: practitioner || undefined,
      notes: notes || undefined,
      status,
      beneficiaryId,
      category,
      tags: tagIds,
    });
    router.back();
  }

  function remove() {
    void confirmDelete(confirm, {
      title: 'Supprimer ce soin ?',
      message:
        'Les remboursements CPAM/mutuelle liés seront aussi supprimés. Les preuves repasseront « à classer ». Les virements perdent ces liens.',
      onConfirm: () => {
        deleteCareExpense(care!.id);
        router.replace('/(tabs)/soins');
      },
    });
  }

  return (
    <Screen
      title="Modifier le soin"
      subtitle="Corrigez les champs du soin. La suppression nettoie les liens."
    >
      <FieldEditor label="Libellé" value={label} onChangeText={setLabel} />
      <ChoiceChips
        label="Catégorie"
        value={category}
        onChange={setCategory}
        options={CARE_EXPENSE_CATEGORY_OPTIONS}
      />
      <TagPicker
        vocabulary={tagVocabulary}
        selectedIds={tagIds}
        onChange={setTagIds}
        onEnsureTag={ensureTag}
        softSuggestions={softTagSuggestions}
      />
      <FieldEditor
        label={DATE_FIELD_LABEL}
        value={careDate}
        onChangeText={setCareDate}
        placeholder="JJ/MM/AAAA"
      />
      <FieldEditor
        label="Montant payé (€)"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
      />
      <FieldEditor
        label="Praticien"
        value={practitioner}
        onChangeText={setPractitioner}
      />
      <FieldEditor
        label="Notes"
        value={notes}
        onChangeText={setNotes}
        multiline
      />

      <ChoiceChips
        label="Bénéficiaire"
        value={beneficiaryId}
        onChange={setBeneficiaryId}
        options={beneficiaries.map((item) => ({
          value: item.id,
          label: beneficiaryDisplayName(item),
        }))}
      />

      <ChoiceChips
        label="Statut"
        value={status}
        onChange={setStatus}
        options={CARE_STATUSES.map((item) => ({
          value: item,
          label: careStatusLabel(item),
        }))}
      />

      <EditFormActions
        onSave={save}
        onCancel={() => router.back()}
        onDelete={remove}
      />
    </Screen>
  );
}
