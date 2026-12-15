import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FieldEditor } from '@/components/FieldEditor';
import { NoticeBanner } from '@/components/NoticeBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { PROOF_TYPE_LABELS } from '@/types/preuve';
import { centsToInput, euroInputToCents } from '@/utils/money';

export default function ValiderOcrScreen() {
  const { lineId } = useLocalSearchParams<{ lineId: string }>();
  const { lines, confirmLineValidation } = useProofStore();
  const confirm = useConfirm();
  const line = useMemo(
    () => lines.find((item) => item.id === lineId),
    [lineId, lines],
  );

  const [date, setDate] = useState(line?.date ?? '');
  const [amount, setAmount] = useState(centsToInput(line?.amountCents));
  const [label, setLabel] = useState(line?.label ?? '');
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
    void confirm({
      title: goToLink
        ? 'Valider et rattacher à un soin ?'
        : 'Valider et laisser à classer ?',
      message: goToLink
        ? 'Date, montant et intitulé seront enregistrés. Le texte source ne sera pas conservé, puis vous pourrez lier un soin.'
        : 'Date, montant et intitulé seront enregistrés. Le texte source ne sera pas conservé ; la ligne restera à classer.',
      tone: 'primary',
      confirmLabel: 'Valider',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      // Patch + purge rawText en une seule mise à jour (minimisation).
      confirmLineValidation(currentLine.id, {
        date: date || undefined,
        amountCents: euroInputToCents(amount),
        label: label || undefined,
        reference: reference || undefined,
      });
      if (goToLink) {
        router.replace({
          pathname: '/preuves/lier',
          params: { lineId: currentLine.id },
        });
        return;
      }
      router.replace('/(tabs)/preuves');
    });
  }

  const sourceLabel =
    currentLine.ocrSource === 'excel'
      ? 'Excel'
      : currentLine.ocrSource === 'pdf'
        ? 'PDF'
        : currentLine.ocrSource === 'fallback'
          ? 'fallback (démo web / sans module natif)'
          : 'native';

  return (
    <Screen
      title="Valider l'extraction"
      subtitle="Corrigez date, montant et intitulé avant enregistrement (validation humaine obligatoire)."
    >
      {currentLine.ocrSource === 'fallback' ? (
        <NoticeBanner
          tone="warning"
          title="OCR fallback (démo)"
          message="Les champs ci-dessous viennent d’un texte d’exemple, pas d’une extraction native. Corrigez-les comme en production : la validation humaine reste obligatoire."
        />
      ) : null}

      {currentLine.ocrSource === 'excel' ? (
        <NoticeBanner
          tone="info"
          title="Import Excel"
          message="Lignes lues depuis un classeur (.xlsx / .xls). Seuls date, montant et intitulé seront conservés après validation."
        />
      ) : null}

      {currentLine.ocrSource === 'pdf' ? (
        <NoticeBanner
          tone="info"
          title="Import PDF"
          message="Texte extrait d’un PDF. Seuls date, montant et intitulé seront conservés après validation. Les scans sans couche texte ne sont pas lus."
        />
      ) : null}

      <NoticeBanner
        tone="info"
        title="Minimisation des données"
        message="Après validation, le texte brut et les fichiers sources (images / Excel / PDF) ne sont pas conservés — uniquement date, montant, intitulé, type et lien soin."
      />

      <View style={styles.metaBox}>
        <Text style={styles.metaTitle}>
          {PROOF_TYPE_LABELS[currentLine.proofType]}
        </Text>
        <Text style={styles.metaText}>
          Source : {sourceLabel} · confiance{' '}
          {Math.round(currentLine.confidence * 100)}%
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
      <FieldEditor label="Intitulé" value={label} onChangeText={setLabel} />
      <FieldEditor
        label="Référence (optionnel)"
        value={reference}
        onChangeText={setReference}
      />

      {currentLine.rawText ? (
        <View style={styles.rawBox}>
          <Text style={styles.rawLabel}>
            Texte source (temporaire — non conservé après validation)
          </Text>
          <Text style={styles.rawText}>{currentLine.rawText}</Text>
        </View>
      ) : null}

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
