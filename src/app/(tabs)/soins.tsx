import { router } from 'expo-router';
import { EntityActions } from '@/components/EntityActions';
import { InfoCard } from '@/components/InfoCard';
import { Screen } from '@/components/Screen';
import { careStatusLabel } from '@/domain/careStatus';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';

export default function SoinsScreen() {
  const { careExpenses, beneficiaries, deleteCareExpense } = useProofStore();
  const confirm = useConfirm();

  function askDelete(careId: string, label: string) {
    void confirm({
      title: 'Supprimer ce soin ?',
      message: `« ${label} » et ses remboursements liés seront retirés. Les preuves repasseront « à classer ».`,
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (ok) {
        deleteCareExpense(careId);
      }
    });
  }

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
            actions={
              <EntityActions
                onEdit={() =>
                  router.push({
                    pathname: '/editer/soin',
                    params: { careId: care.id },
                  })
                }
                onDelete={() => askDelete(care.id, care.label)}
              />
            }
          />
        );
      })}
    </Screen>
  );
}
