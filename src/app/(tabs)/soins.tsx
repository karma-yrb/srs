import { router } from 'expo-router';
import { Text } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/ActiveBeneficiaryPicker';
import { EntityActions } from '@/components/EntityActions';
import { InfoCard } from '@/components/InfoCard';
import { Screen } from '@/components/Screen';
import { beneficiaryDisplayName } from '@/domain/beneficiary';
import { careStatusLabel } from '@/domain/careStatus';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { formatDisplayDate } from '@/utils/date';

export default function SoinsScreen() {
  const {
    activeCareExpenses,
    beneficiaries,
    deleteCareExpense,
  } = useProofStore();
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
      subtitle="Consultations et frais du bénéficiaire actif."
    >
      <ActiveBeneficiaryPicker />
      {activeCareExpenses.length === 0 ? (
        <Text style={{ color: colors.textMuted, fontSize: 13, lineHeight: 19 }}>
          Aucun soin pour ce bénéficiaire.
        </Text>
      ) : null}
      {activeCareExpenses.map((care) => {
        const beneficiary = beneficiaries.find(
          (item) => item.id === care.beneficiaryId,
        );

        return (
          <InfoCard
            key={care.id}
            title={care.label}
            meta={`${formatDisplayDate(care.careDate)}${care.practitioner ? ` · ${care.practitioner}` : ''} · ${beneficiary ? beneficiaryDisplayName(beneficiary) : 'Bénéficiaire'}`}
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
