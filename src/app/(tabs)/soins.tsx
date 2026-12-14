import { InfoCard } from '@/components/InfoCard';
import { Screen } from '@/components/Screen';
import { sampleBeneficiaries, sampleCareExpenses } from '@/data/sample';
import { centsToEuroLabel } from '@/domain/resteACharge';

export default function SoinsScreen() {
  return (
    <Screen
      title="Soins"
      subtitle="Consultations et frais médicaux payés, point de départ du suivi."
    >
      {sampleCareExpenses.map((care) => {
        const beneficiary = sampleBeneficiaries.find(
          (item) => item.id === care.beneficiaryId,
        );

        return (
          <InfoCard
            key={care.id}
            title={care.label}
            meta={`${care.careDate}${care.practitioner ? ` · ${care.practitioner}` : ''} · ${beneficiary?.displayName ?? 'Bénéficiaire'}`}
            amount={centsToEuroLabel(care.amountPaidCents)}
            badge="Payé"
          />
        );
      })}
    </Screen>
  );
}
