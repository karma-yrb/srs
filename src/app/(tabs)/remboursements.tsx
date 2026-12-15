import { Text } from 'react-native';
import { InfoCard } from '@/components/InfoCard';
import { Screen } from '@/components/Screen';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';

export default function RemboursementsScreen() {
  const { careExpenses, cpamReimbursements, mutualReimbursements } =
    useProofStore();

  function careLabel(careExpenseId: string): string {
    return (
      careExpenses.find((item) => item.id === careExpenseId)?.label ??
      careExpenseId
    );
  }

  return (
    <Screen
      title="Remboursements"
      subtitle="Parts Assurance Maladie et mutuelle, avant ou après virement."
    >
      <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text }}>
        CPAM
      </Text>
      {cpamReimbursements.map((item) => (
        <InfoCard
          key={item.id}
          title={careLabel(item.careExpenseId)}
          meta={`${item.paymentDate ?? 'Date à confirmer'}${item.reference ? ` · ${item.reference}` : ''}`}
          amount={centsToEuroLabel(item.amountCents)}
          badge={`CPAM · ${item.status}`}
        />
      ))}

      <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text }}>
        Mutuelle
      </Text>
      {mutualReimbursements.map((item) => (
        <InfoCard
          key={item.id}
          title={careLabel(item.careExpenseId)}
          meta={`${item.insurerName} · ${item.paymentDate ?? 'Date à confirmer'}${item.reference ? ` · ${item.reference}` : ''}`}
          amount={centsToEuroLabel(item.amountCents)}
          badge={`Mutuelle · ${item.status}`}
        />
      ))}
    </Screen>
  );
}
