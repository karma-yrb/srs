import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ChoiceChips } from '@/components/ChoiceChips';
import { FieldEditor } from '@/components/FieldEditor';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { useProofStore } from '@/state/ProofStore';
import type { BankTransfer } from '@/types/remboursement';
import { confirmDestructive } from '@/utils/confirmDestructive';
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

  const transfer = useMemo(
    () => bankTransfers.find((item) => item.id === transferId),
    [bankTransfers, transferId],
  );

  const [label, setLabel] = useState(transfer?.label ?? '');
  const [receivedAt, setReceivedAt] = useState(transfer?.receivedAt ?? '');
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
      receivedAt: receivedAt || transfer!.receivedAt,
      amountCents:
        amountCents != null ? amountCents : transfer!.amountCents,
      source,
    });
    router.back();
  }

  function remove() {
    confirmDestructive(
      'Supprimer ce virement ?',
      'Le virement bancaire sera retiré. Les remboursements liés restent (seuls les liens sont perdus).',
      () => {
        deleteBankTransfer(transfer!.id);
        router.replace('/(tabs)/virements');
      },
    );
  }

  return (
    <Screen
      title="Modifier le virement"
      subtitle="Corrigez libellé, date, montant et source."
    >
      <FieldEditor label="Libellé" value={label} onChangeText={setLabel} />
      <FieldEditor
        label="Date (AAAA-MM-JJ)"
        value={receivedAt}
        onChangeText={setReceivedAt}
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

      <PrimaryButton label="Enregistrer" onPress={save} />
      <PrimaryButton label="Supprimer" variant="danger" onPress={remove} />
      <PrimaryButton
        label="Annuler"
        variant="secondary"
        onPress={() => router.back()}
      />
    </Screen>
  );
}
