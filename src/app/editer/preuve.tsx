import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CareAmountLabel } from '@/components/CareAmountLabel';
import { ChoiceChips } from '@/components/ChoiceChips';
import { EditFormActions } from '@/components/EditFormActions';
import { FieldEditor } from '@/components/FieldEditor';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { careStatusLabel } from '@/domain/careStatus';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import {
  PROOF_TYPE_LABELS,
  PROOF_TYPES,
  type ProofType,
} from '@/types/preuve';
import { useConfirm } from '@/state/ConfirmDialog';
import {
  DATE_FIELD_LABEL,
  formatDisplayDate,
  toInputDate,
  toStorageDate,
} from '@/utils/date';
import { centsToInput, euroInputToCents } from '@/utils/money';

export default function EditerPreuveScreen() {
  const { lineId } = useLocalSearchParams<{ lineId: string }>();
  const {
    lines,
    careExpenses,
    cpamReimbursements,
    mutualReimbursements,
    updateLine,
    deleteLine,
  } = useProofStore();
  const confirm = useConfirm();

  const line = useMemo(
    () => lines.find((item) => item.id === lineId),
    [lineId, lines],
  );

  const [proofType, setProofType] = useState<ProofType>(
    line?.proofType ?? 'paiement_soin',
  );
  const [date, setDate] = useState(toInputDate(line?.date));
  const [amount, setAmount] = useState(centsToInput(line?.amountCents));
  const [label, setLabel] = useState(line?.label ?? '');
  const [reference, setReference] = useState(line?.reference ?? '');
  const [natureCode, setNatureCode] = useState(line?.natureCode ?? '');
  const [careExpenseId, setCareExpenseId] = useState(line?.careExpenseId);

  if (!line) {
    return (
      <Screen title="Modifier la preuve" subtitle="Ligne introuvable.">
        <PrimaryButton
          label="Retour"
          onPress={() => router.replace('/(tabs)/preuves')}
        />
      </Screen>
    );
  }

  function save() {
    updateLine(line!.id, {
      proofType,
      date: toStorageDate(date) || undefined,
      amountCents: euroInputToCents(amount),
      label: label || undefined,
      reference: reference.trim() || undefined,
      natureCode: natureCode.trim().toUpperCase() || undefined,
      careExpenseId,
    });
    router.back();
  }

  function remove() {
    void confirm({
      title: 'Supprimer cette preuve ?',
      message:
        'La ligne OCR sera retirée. Les soins / remboursements déjà créés restent, mais le lien sera perdu.',
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      deleteLine(line!.id);
      router.replace('/(tabs)/preuves');
    });
  }

  return (
    <Screen
      title="Modifier la preuve"
      subtitle="Corrigez date, montant, libellé, type et lien soin."
    >
      <ChoiceChips
        label="Type de preuve"
        value={proofType}
        onChange={setProofType}
        options={PROOF_TYPES.map((type) => ({
          value: type,
          label: PROOF_TYPE_LABELS[type],
        }))}
      />

      <FieldEditor
        label={DATE_FIELD_LABEL}
        value={date}
        onChangeText={setDate}
        placeholder="JJ/MM/AAAA"
      />
      <FieldEditor
        label="Montant (€)"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
      />
      <FieldEditor label="Libellé" value={label} onChangeText={setLabel} />
      <FieldEditor
        label="Réf liquidation CPAM"
        value={reference}
        onChangeText={setReference}
        placeholder="0010-2536410005252"
      />
      <FieldEditor
        label="Code nature (PH7, G, CS…)"
        value={natureCode}
        onChangeText={setNatureCode}
        placeholder="PH7"
      />

      <Text style={styles.section}>Lien soin</Text>
      <Pressable
        style={[styles.careRow, !careExpenseId && styles.careRowSelected]}
        onPress={() => setCareExpenseId(undefined)}
      >
        <Text style={styles.careTitle}>Aucun (remettre à classer)</Text>
      </Pressable>
      {careExpenses.map((care) => {
        const selected = careExpenseId === care.id;
        return (
          <Pressable
            key={care.id}
            style={[styles.careRow, selected && styles.careRowSelected]}
            onPress={() => setCareExpenseId(care.id)}
          >
            <View style={styles.careMain}>
              <Text style={styles.careTitle}>{care.label}</Text>
              <Text style={styles.careMeta}>
                {formatDisplayDate(care.careDate)} ·{' '}
                {careStatusLabel(care.status)}
              </Text>
            </View>
            <CareAmountLabel
              care={care}
              cpam={cpamReimbursements.find(
                (item) => item.careExpenseId === care.id,
              )}
              mutual={mutualReimbursements.find(
                (item) => item.careExpenseId === care.id,
              )}
            />
          </Pressable>
        );
      })}

      <EditFormActions
        onSave={save}
        onCancel={() => router.back()}
        onDelete={remove}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  careRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
  },
  careRowSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  careMain: {
    flex: 1,
    gap: 3,
  },
  careTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  careMeta: {
    fontSize: 12,
    color: colors.textMuted,
  },
});
