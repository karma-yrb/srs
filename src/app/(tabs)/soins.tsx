import { InfoCard } from '@/components/InfoCard';
import { Screen } from '@/components/Screen';
import { careStatusLabel } from '@/domain/careStatus';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useProofStore } from '@/state/ProofStore';

export default function SoinsScreen() {
  const { careExpenses, beneficiaries } = useProofStore();

  return (
    <Screen
      title="Soins"
      subtitle="Consultations et frais médicaux payés, point de départ du suivi."
    >
      {careExpenses.map((care) => {
        const beneficiary = beneficiaries.find(
          (item) => item.id === care.beneficiaryId,
        );

        return (
          <InfoCard
            key={care.id}
            title={care.label}
            meta={`${care.careDate}${care.practitioner ? ` · ${care.practitioner}` : ''} · ${beneficiary?.displayName ?? 'Bénéficiaire'}`}
            amount={centsToEuroLabel(care.amountPaidCents)}
            badge={careStatusLabel(care.status)}
          />
        );
      })}
    </Screen>
  );
}
