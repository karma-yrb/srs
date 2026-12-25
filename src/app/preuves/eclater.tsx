import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FieldEditor } from '@/components/ui/FieldEditor';
import { NoticeBanner } from '@/components/ui/NoticeBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import { firstSearchParam } from '@/utils/searchParam';
import {
  canSplitMutualLotLine,
  parseMutualLotSplitParts,
  type MutualLotSplitPartInput,
} from '@/domain/mutuelle/mutualLotSplit';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { formatDisplayDate } from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';

const EMPTY_ROW: MutualLotSplitPartInput = { date: '', amount: '', label: '' };

export default function EclaterLotMutuelleScreen() {
  const params = useLocalSearchParams<{ lineId?: string | string[] }>();
  const lineId = firstSearchParam(params.lineId);
  const { lines, splitMutualLot } = useProofStore();
  const confirm = useConfirm();
  const line = useMemo(
    () => lines.find((item) => item.id === lineId),
    [lineId, lines],
  );
  const [rows, setRows] = useState<MutualLotSplitPartInput[]>([
    { ...EMPTY_ROW },
    { ...EMPTY_ROW },
  ]);
  const [error, setError] = useState<string | null>(null);

  function patchRow(index: number, partial: Partial<MutualLotSplitPartInput>) {
    setRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, ...partial } : row)),
    );
    setError(null);
  }

  if (!line || !canSplitMutualLotLine(line)) {
    return (
      <Screen
        title="Éclater le lot"
        subtitle="Ce remboursement n’est pas un lot « Plusieurs soins » encore entier."
      >
        <PrimaryButton
          label="Retour aux preuves"
          variant="secondary"
          onPress={() => router.replace('/(tabs)/preuves')}
        />
      </Screen>
    );
  }

  const lot = line;

  async function submit() {
    const parsed = parseMutualLotSplitParts(rows, lot.amountCents ?? 0);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    const ok = await confirm({
      title: 'Éclater ce lot ?',
      message: `${parsed.parts.length} soins, somme ${centsToEuroLabel(lot.amountCents ?? 0)}. La date du virement et la référence restent celles du lot. Le rattachement se fera ensuite par soin.`,
      tone: 'edit',
      confirmLabel: 'Éclater',
      cancelLabel: 'Annuler',
    });
    if (!ok) {
      return;
    }
    const result = splitMutualLot(lot.id, parsed.parts);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    router.replace('/(tabs)/preuves');
  }

  return (
    <Screen
      title="Éclater le lot"
      subtitle="Saisissez le détail par soin. Sans détail, le lot reste un seul remboursement."
    >
      <NoticeBanner
        tone="mutuelle"
        title={`Lot · ${centsToEuroLabel(lot.amountCents ?? 0)}`}
        message={[
          lot.paymentDate
            ? `Virement le ${formatDisplayDate(lot.paymentDate)}`
            : 'Date du virement du lot',
          lot.reference ? `Réf. ${lot.reference}` : undefined,
          'Ces deux informations restent celles du lot.',
        ]
          .filter(Boolean)
          .join(' · ')}
      />
      {error ? (
        <NoticeBanner tone="warning" title="Éclatement refusé" message={error} />
      ) : null}
      {rows.map((row, index) => (
        <View key={`soin-${index}`} style={styles.card}>
          <Text style={styles.cardTitle}>Soin {index + 1}</Text>
          <FieldEditor
            label="Date des soins (JJ/MM/AAAA)"
            value={row.date}
            onChangeText={(date) => patchRow(index, { date })}
            placeholder="JJ/MM/AAAA"
          />
          <FieldEditor
            label="Montant mutuelle"
            value={row.amount}
            onChangeText={(amount) => patchRow(index, { amount })}
            placeholder="0,00"
            keyboardType="decimal-pad"
          />
          <FieldEditor
            label="Intitulé"
            value={row.label}
            onChangeText={(label) => patchRow(index, { label })}
            placeholder="Intitulé du soin"
          />
        </View>
      ))}
      <PrimaryButton
        label="Ajouter un soin"
        variant="secondary"
        tint={colors.edit}
        onPress={() => setRows((prev) => [...prev, { ...EMPTY_ROW }])}
      />
      <PrimaryButton
        label="Éclater le lot"
        tint={colors.edit}
        onPress={() => {
          void submit();
        }}
      />
      <PrimaryButton
        label="Annuler"
        variant="secondary"
        onPress={() => router.back()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardTitle: {
    fontWeight: '700',
    color: colors.iconMutuelle,
  },
});
