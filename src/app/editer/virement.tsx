import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ChoiceChips } from '@/components/ChoiceChips';
import { EditFormActions } from '@/components/EditFormActions';
import { FieldEditor } from '@/components/FieldEditor';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import type { BankTransfer } from '@/types/remboursement';
import {
  DATE_FIELD_LABEL,
  toInputDate,
  toStorageDate,
} from '@/utils/date';
import { centsToInput, euroInputToCents } from '@/utils/money';

const SOURCE_OPTIONS: BankTransfer['source'][] = [
  'cpam',
  'mutuelle',
  'autre',
  'inconnu',
];

export default function EditerVirementScreen() {
  const { transferId } = useLocalSearchParams<{ transferId: string }>();
  const { bankTransfers, updateBankTransfer, deleteBankTransfer } =
    useProofStore();
  const confirm = useConfirm();

  const transfer = useMemo(
    () => bankTransfers.find((item) => item.id === transferId),
    [bankTransfers, transferId],
  );

  const [label, setLabel] = useState(transfer?.label ?? '');
  const [receivedAt, setReceivedAt] = useState(
    toInputDate(transfer?.receivedAt),
  );
  const [amount, setAmount] = useState(centsToInput(transfer?.amountCents));
  const [source, setSource] = useState<BankTransfer['source']>(
    transfer?.source ?? 'inconnu',
  );

  if (!transfer) {
    return (
      <Screen title="Modifier le virement" subtitle="Virement introuvable.">
        <PrimaryButton
          label="Retour"
          onPress={() => router.replace('/(tabs)/virements')}
        />
      </Screen>
    );
  }

  function save() {
    const amountCents = euroInputToCents(amount);
    updateBankTransfer(transfer!.id, {
      label: label.trim() || transfer!.label,
      receivedAt: toStorageDate(receivedAt) || transfer!.receivedAt,
      amountCents:
        amountCents != null ? amountCents : transfer!.amountCents,
      source,
    });
    router.back();
  }

  function remove() {
    void confirm({
      title: 'Supprimer ce virement ?',
      message:
        'Le virement bancaire sera retiré. Les remboursements liés restent (seuls les liens sont perdus).',
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      deleteBankTransfer(transfer!.id);
      router.replace('/(tabs)/virements');
    });
  }

  return (
    <Screen
      title="Modifier le virement"
      subtitle="Corrigez libellé, date, montant et source."
    >
      <FieldEditor label="Libellé" value={label} onChangeText={setLabel} />
      <FieldEditor
        label={DATE_FIELD_LABEL}
        value={receivedAt}
        onChangeText={setReceivedAt}
        placeholder="JJ/MM/AAAA"
      />
      <FieldEditor
        label="Montant (€)"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
      />
      <ChoiceChips
        label="Source"
        value={source}
        onChange={setSource}
        options={SOURCE_OPTIONS.map((value) => ({
          value,
          label: value,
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
