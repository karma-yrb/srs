import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CareAmountLabel } from '@/components/soins/CareAmountLabel';
import { ChoiceChips } from '@/components/ui/ChoiceChips';
import { EditFormActions } from '@/components/ui/EditFormActions';
import { FieldEditor } from '@/components/ui/FieldEditor';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import { careStatusLabel } from '@/domain/soin/careStatus';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { confirmDelete, useConfirm } from '@/state/ConfirmDialog';
import type { ReimbursementStatus } from '@/types/remboursement';
import {
  DATE_FIELD_LABEL,
  formatDisplayDate,
  toInputDate,
  toStorageDate,
} from '@/utils/date';
import { centsToInput, euroInputToCents } from '@/utils/money';

const STATUS_OPTIONS: ReimbursementStatus[] = [
  'attendu',
  'recu',
  'partiel',
  'absent',
];

export default function EditerRemboursementScreen() {
  const { kind, id } = useLocalSearchParams<{
    kind: 'cpam' | 'mutuelle';
    id: string;
  }>();
  const {
    careExpenses,
    cpamReimbursements,
    mutualReimbursements,
    updateCpamReimbursement,
    deleteCpamReimbursement,
    updateMutualReimbursement,
    deleteMutualReimbursement,
  } = useProofStore();
  const confirm = useConfirm();

  const isCpam = kind !== 'mutuelle';

  const item = useMemo(() => {
    if (isCpam) {
      return cpamReimbursements.find((entry) => entry.id === id);
    }
    return mutualReimbursements.find((entry) => entry.id === id);
  }, [cpamReimbursements, id, isCpam, mutualReimbursements]);

  const mutual = !isCpam
    ? mutualReimbursements.find((entry) => entry.id === id)
    : undefined;

  const [careExpenseId, setCareExpenseId] = useState(
    item?.careExpenseId ?? '',
  );
  const [amount, setAmount] = useState(centsToInput(item?.amountCents));
  const [paymentDate, setPaymentDate] = useState(
    toInputDate(item?.paymentDate),
  );
  const [status, setStatus] = useState<ReimbursementStatus>(
    item?.status ?? 'attendu',
  );
  const [reference, setReference] = useState(item?.reference ?? '');
  const [insurerName, setInsurerName] = useState(mutual?.insurerName ?? '');

  if (!item) {
    return (
      <Screen title="Modifier le remboursement" subtitle="Entrée introuvable.">
        <PrimaryButton
          label="Retour"
          onPress={() => router.replace('/(tabs)/remboursements')}
        />
      </Screen>
    );
  }

  function save() {
    const amountCents = euroInputToCents(amount);
    const patch = {
      careExpenseId: careExpenseId || item!.careExpenseId,
      amountCents:
        amountCents != null ? amountCents : item!.amountCents,
      paymentDate: toStorageDate(paymentDate) || undefined,
      status,
      reference: reference || undefined,
    };

    if (isCpam) {
      updateCpamReimbursement(item!.id, patch);
    } else {
      updateMutualReimbursement(item!.id, {
        ...patch,
        insurerName: insurerName.trim() || mutual?.insurerName || 'Mutuelle',
      });
    }
    router.back();
  }

  function remove() {
    void confirmDelete(confirm, {
      title: 'Supprimer ce remboursement ?',
      message:
        'Les virements qui pointaient vers cette entrée perdront le lien (pas d’orphelins cassés).',
      onConfirm: () => {
        if (isCpam) {
          deleteCpamReimbursement(item!.id);
        } else {
          deleteMutualReimbursement(item!.id);
        }
        router.replace('/(tabs)/remboursements');
      },
    });
  }

  return (
    <Screen
      title={isCpam ? 'Modifier CPAM' : 'Modifier mutuelle'}
      subtitle="Corrigez montant, date, statut, référence et soin lié."
    >
      {!isCpam ? (
        <FieldEditor
          label="Mutuelle"
          value={insurerName}
          onChangeText={setInsurerName}
        />
      ) : null}
      <FieldEditor
        label="Montant (€)"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
      />
      <FieldEditor
        label={
          isCpam
            ? DATE_FIELD_LABEL
            : 'Date du virement (JJ/MM/AAAA)'
        }
        value={paymentDate}
        onChangeText={setPaymentDate}
        placeholder="JJ/MM/AAAA"
      />
      <FieldEditor
        label="Référence"
        value={reference}
        onChangeText={setReference}
      />

      <ChoiceChips
        label="Statut"
        value={status}
        onChange={setStatus}
        options={STATUS_OPTIONS.map((value) => ({
          value,
          label: value,
        }))}
      />

      <Text style={styles.section}>Soin lié</Text>
      {careExpenses.map((care) => {
        const selected = careExpenseId === care.id;
        return (
          <Pressable
            key={care.id}
            style={[styles.careRow, selected && styles.careRowSelected]}
            onPress={() => setCareExpenseId(care.id)}
          >
            <View style={styles.careMain}>
              <Text style={styles.careDate}>
                {formatDisplayDate(care.careDate)}
              </Text>
              <Text style={styles.careTitle}>{care.label}</Text>
              <Text style={styles.careMeta}>
                {careStatusLabel(care.status)}
              </Text>
            </View>
            <CareAmountLabel
              care={care}
              cpam={cpamReimbursements.find(
                (entry) => entry.careExpenseId === care.id,
              )}
              mutual={mutualReimbursements.find(
                (entry) => entry.careExpenseId === care.id,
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
  careDate: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.accent,
    letterSpacing: 0.2,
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
