import { StyleSheet, Text, View } from 'react-native';
import { InfoCard } from '@/components/InfoCard';
import { Screen } from '@/components/Screen';
import { buildSampleReconciliations } from '@/data/sample';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { colors } from '@/theme/colors';

export default function DashboardScreen() {
  const reconciliations = buildSampleReconciliations();
  const remainingTotal = reconciliations.reduce(
    (sum, item) => sum + item.remainingChargeCents,
    0,
  );
  const awaitingMutual = reconciliations.filter(
    (item) => item.mutual?.status === 'attendu',
  ).length;
  const awaitingCpam = reconciliations.filter(
    (item) => item.cpam?.status === 'attendu',
  ).length;

  return (
    <Screen
      title="Synthèse"
      subtitle="Recoupement soin → CPAM → mutuelle → virement bancaire."
    >
      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Reste à charge</Text>
          <Text style={styles.summaryValue}>
            {centsToEuroLabel(remainingTotal)}
          </Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>En attente</Text>
          <Text style={styles.summaryValue}>
            {awaitingCpam + awaitingMutual}
          </Text>
        </View>
      </View>

      {reconciliations.map((item) => {
        const statusParts = [
          item.cpam ? `CPAM ${item.cpam.status}` : 'CPAM absent',
          item.mutual ? `Mutuelle ${item.mutual.status}` : 'Mutuelle absente',
          `${item.linkedTransfers.length} virement(s)`,
        ];

        return (
          <InfoCard
            key={item.careExpense.id}
            title={item.careExpense.label}
            meta={`${item.careExpense.careDate} · ${statusParts.join(' · ')}`}
            amount={centsToEuroLabel(item.remainingChargeCents)}
            badge="Reste à charge"
          />
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summaryRow: {
    flexDirection: 'row',
    gap: 12,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  summaryLabel: {
    fontSize: 13,
    color: colors.textMuted,
  },
  summaryValue: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
  },
});
