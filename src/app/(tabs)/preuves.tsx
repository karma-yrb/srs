import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { InfoCard } from '@/components/InfoCard';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { PROOF_TYPE_LABELS } from '@/types/preuve';

export default function PreuvesScreen() {
  const { linesToClassify, lines, batches } = useProofStore();
  const pendingValidation = lines.filter(
    (line) => line.validationStatus === 'a_valider',
  );

  return (
    <Screen
      title="Preuves"
      subtitle="Captures OCR à valider, puis file des lignes à classer vers un soin."
    >
      <PrimaryButton
        label="Ajouter une preuve"
        onPress={() => router.push('/preuves/ajouter')}
      />

      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{pendingValidation.length}</Text>
          <Text style={styles.statLabel}>À valider</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{linesToClassify.length}</Text>
          <Text style={styles.statLabel}>À classer</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{batches.length}</Text>
          <Text style={styles.statLabel}>Lots</Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>File à classer</Text>
      {linesToClassify.length === 0 ? (
        <Text style={styles.empty}>
          Aucune ligne en attente. Ajoutez une capture pour démarrer l&apos;OCR.
        </Text>
      ) : (
        linesToClassify.map((line) => (
          <Pressable
            key={line.id}
            onPress={() =>
              router.push({
                pathname: '/preuves/lier',
                params: { lineId: line.id },
              })
            }
          >
            <InfoCard
              title={line.label ?? 'Ligne OCR'}
              meta={`${PROOF_TYPE_LABELS[line.proofType]} · ${line.date ?? 'Date ?'} · conf. ${Math.round(line.confidence * 100)}%`}
              amount={
                line.amountCents != null
                  ? centsToEuroLabel(line.amountCents)
                  : undefined
              }
              badge="À classer"
            />
          </Pressable>
        ))
      )}

      {pendingValidation.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>Validation OCR en cours</Text>
          {pendingValidation.map((line) => (
            <Pressable
              key={line.id}
              onPress={() =>
                router.push({
                  pathname: '/preuves/valider',
                  params: { lineId: line.id },
                })
              }
            >
              <InfoCard
                title={line.label ?? 'Extraction OCR'}
                meta={`${PROOF_TYPE_LABELS[line.proofType]} · source ${line.ocrSource}`}
                amount={
                  line.amountCents != null
                    ? centsToEuroLabel(line.amountCents)
                    : undefined
                }
                badge="À corriger"
              />
            </Pressable>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  stat: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  statValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
  },
  statLabel: {
    fontSize: 12,
    color: colors.textMuted,
  },
  sectionTitle: {
    marginTop: 8,
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  empty: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
});
