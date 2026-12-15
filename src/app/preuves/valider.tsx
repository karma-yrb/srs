import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FieldEditor } from '@/components/FieldEditor';
import { NoticeBanner } from '@/components/NoticeBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { PROOF_TYPE_LABELS } from '@/types/preuve';

function euroInputToCents(value: string): number | undefined {
  const normalized = value.replace(/\s/g, '').replace(',', '.');
  if (!normalized) {
    return undefined;
  }
  const amount = Number(normalized);
  if (!Number.isFinite(amount)) {
    return undefined;
  }
  return Math.round(amount * 100);
}

export default function ValiderOcrScreen() {
  const { lineId } = useLocalSearchParams<{ lineId: string }>();
  const { lines, updateLine, confirmLineValidation } = useProofStore();
  const line = useMemo(
    () => lines.find((item) => item.id === lineId),
    [lineId, lines],
  );

  const [date, setDate] = useState(line?.date ?? '');
  const [amount, setAmount] = useState(
    line?.amountCents != null ? (line.amountCents / 100).toFixed(2) : '',
  );
  const [label, setLabel] = useState(line?.label ?? '');
  const [beneficiary, setBeneficiary] = useState(line?.beneficiary ?? '');
  const [reference, setReference] = useState(line?.reference ?? '');

  if (!line) {
    return (
      <Screen title="Validation OCR" subtitle="Ligne introuvable.">
        <PrimaryButton
          label="Retour aux preuves"
          onPress={() => router.replace('/(tabs)/preuves')}
        />
      </Screen>
    );
  }

  const currentLine = line;

  function saveAndContinue(goToLink: boolean) {
    updateLine(currentLine.id, {
      date: date || undefined,
      amountCents: euroInputToCents(amount),
      label: label || undefined,
      beneficiary: beneficiary || undefined,
      reference: reference || undefined,
    });
    confirmLineValidation(currentLine.id);
    if (goToLink) {
      router.replace({
        pathname: '/preuves/lier',
        params: { lineId: currentLine.id },
      });
      return;
    }
    router.replace('/(tabs)/preuves');
  }

  return (
    <Screen
      title="Valider l'OCR"
      subtitle="Corrigez les champs préremplis avant enregistrement (validation humaine obligatoire)."
    >
      {currentLine.ocrSource === 'fallback' ? (
        <NoticeBanner
          tone="warning"
          title="OCR fallback (démo)"
          message="Les champs ci-dessous viennent d’un texte d’exemple, pas d’une extraction native. Corrigez-les comme en production : la validation humaine reste obligatoire."
        />
      ) : null}

      <View style={styles.metaBox}>
        <Text style={styles.metaTitle}>
          {PROOF_TYPE_LABELS[currentLine.proofType]}
        </Text>
        <Text style={styles.metaText}>
          Source OCR :{' '}
          {currentLine.ocrSource === 'fallback'
            ? 'fallback (démo web / sans module natif)'
            : 'native'}{' '}
          · confiance {Math.round(currentLine.confidence * 100)}%
          {currentLine.amountCents != null
            ? ` · brut ${centsToEuroLabel(currentLine.amountCents)}`
            : ''}
        </Text>
      </View>

      <FieldEditor label="Date (AAAA-MM-JJ)" value={date} onChangeText={setDate} />
      <FieldEditor
        label="Montant (€)"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="16,70"
      />
      <FieldEditor label="Libellé" value={label} onChangeText={setLabel} />
      <FieldEditor
        label="Bénéficiaire"
        value={beneficiary}
        onChangeText={setBeneficiary}
      />
      <FieldEditor
        label="Référence"
        value={reference}
        onChangeText={setReference}
      />

      <View style={styles.rawBox}>
        <Text style={styles.rawLabel}>Texte OCR brut</Text>
        <Text style={styles.rawText}>{currentLine.rawText}</Text>
      </View>

      <PrimaryButton
        label="Valider et rattacher à un soin"
        onPress={() => saveAndContinue(true)}
      />
      <PrimaryButton
        label="Valider et laisser à classer"
        variant="secondary"
        onPress={() => saveAndContinue(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  metaBox: {
    backgroundColor: colors.accentSoft,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  metaTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.accent,
  },
  metaText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  rawBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  rawLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  rawText: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.text,
  },
});
