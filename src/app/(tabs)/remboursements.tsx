import { Text } from 'react-native';
import { InfoCard } from '@/components/InfoCard';
import { Screen } from '@/components/Screen';
import {
  sampleCareExpenses,
  sampleCpamReimbursements,
  sampleMutualReimbursements,
} from '@/data/sample';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { colors } from '@/theme/colors';

function careLabel(careExpenseId: string): string {
  return (
    sampleCareExpenses.find((item) => item.id === careExpenseId)?.label ??
    careExpenseId
  );
}

export default function RemboursementsScreen() {
  return (
    <Screen
      title="Remboursements"
      subtitle="Parts Assurance Maladie et mutuelle, avant ou après virement."
    >
      <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text }}>
        CPAM
      </Text>
      {sampleCpamReimbursements.map((item) => (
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
      {sampleMutualReimbursements.map((item) => (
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
