import { StyleSheet, Text, View } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/ActiveBeneficiaryPicker';
import { InfoCard } from '@/components/InfoCard';
import { Screen } from '@/components/Screen';
import { careAmountDisplay } from '@/domain/careAmountDisplay';
import { careStatusLabel } from '@/domain/careStatus';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { formatDisplayDate } from '@/utils/date';

export default function DashboardScreen() {
  const { reconciliations, linesToClassify } = useProofStore();
  const remainingTotal = reconciliations.reduce((sum, item) => {
    // Sans montant payé, le reste à charge n’est pas calculable (0 € trompeur).
    if (item.careExpense.amountPaidCents <= 0) {
      return sum;
    }
    return sum + item.remainingChargeCents;
  }, 0);
  const awaitingMutual = reconciliations.filter(
    (item) => item.mutual?.status === 'attendu',
  ).length;
  const awaitingCpam = reconciliations.filter(
    (item) => item.cpam?.status === 'attendu',
  ).length;

  return (
    <Screen
      title="Synthèse"
      subtitle="Recoupement soin → CPAM → mutuelle → virement bancaire (bénéficiaire actif)."
    >
      <ActiveBeneficiaryPicker />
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

      {linesToClassify.length > 0 ? (
        <InfoCard
          title="Preuves à classer"
          meta={`${linesToClassify.length} ligne(s) OCR validée(s) sans soin`}
          badge="Action"
        />
      ) : null}

      {reconciliations.map((item) => {
        const statusParts = [
          careStatusLabel(item.careExpense.status),
          item.cpam ? `CPAM ${item.cpam.status}` : 'CPAM absent',
          item.mutual ? `Mutuelle ${item.mutual.status}` : 'Mutuelle absente',
          `${item.linkedTransfers.length} virement(s)`,
        ];
        const paidKnown = item.careExpense.amountPaidCents > 0;
        const amount = paidKnown
          ? {
              text: centsToEuroLabel(item.remainingChargeCents),
              tone: 'paid' as const,
            }
          : careAmountDisplay(item.careExpense, item.cpam, item.mutual);

        return (
          <InfoCard
            key={item.careExpense.id}
            title={item.careExpense.label}
            meta={`${formatDisplayDate(item.careExpense.careDate)} · ${statusParts.join(' · ')}`}
            amount={amount.text}
            amountTone={amount.tone}
            badge={paidKnown ? 'Reste à charge' : careStatusLabel(item.careExpense.status)}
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
