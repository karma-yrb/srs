import { router } from 'expo-router';
import { useMemo } from 'react';
import { Text } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/ActiveBeneficiaryPicker';
import { EntityActions } from '@/components/EntityActions';
import { InfoCard } from '@/components/InfoCard';
import { Screen } from '@/components/Screen';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { formatDisplayDate } from '@/utils/date';

export default function RemboursementsScreen() {
  const {
    activeCareExpenses,
    cpamReimbursements,
    mutualReimbursements,
    deleteCpamReimbursement,
    deleteMutualReimbursement,
  } = useProofStore();
  const confirm = useConfirm();

  const activeCareIds = useMemo(
    () => new Set(activeCareExpenses.map((care) => care.id)),
    [activeCareExpenses],
  );

  const activeCpam = useMemo(
    () =>
      cpamReimbursements.filter((item) =>
        activeCareIds.has(item.careExpenseId),
      ),
    [activeCareIds, cpamReimbursements],
  );

  const activeMutual = useMemo(
    () =>
      mutualReimbursements.filter((item) =>
        activeCareIds.has(item.careExpenseId),
      ),
    [activeCareIds, mutualReimbursements],
  );

  function careLabel(careExpenseId: string): string {
    return (
      activeCareExpenses.find((item) => item.id === careExpenseId)?.label ??
      careExpenseId
    );
  }

  function askDeleteCpam(id: string) {
    void confirm({
      title: 'Supprimer ce remboursement CPAM ?',
      message: 'Les virements liés perdront uniquement ce lien.',
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (ok) {
        deleteCpamReimbursement(id);
      }
    });
  }

  function askDeleteMutual(id: string) {
    void confirm({
      title: 'Supprimer ce remboursement mutuelle ?',
      message: 'Les virements liés perdront uniquement ce lien.',
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (ok) {
        deleteMutualReimbursement(id);
      }
    });
  }

  return (
    <Screen
      title="Remboursements"
      subtitle="Parts CPAM et mutuelle du bénéficiaire actif."
    >
      <ActiveBeneficiaryPicker />
      <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text }}>
        CPAM
      </Text>
      {activeCpam.map((item) => (
        <InfoCard
          key={item.id}
          title={careLabel(item.careExpenseId)}
          meta={`${item.paymentDate ? formatDisplayDate(item.paymentDate) : 'Date à confirmer'}${item.reference ? ` · ${item.reference}` : ''}`}
          amount={centsToEuroLabel(item.amountCents)}
          badge={`CPAM · ${item.status}`}
          actions={
            <EntityActions
              onEdit={() =>
                router.push({
                  pathname: '/editer/remboursement',
                  params: { kind: 'cpam', id: item.id },
                })
              }
              onDelete={() => askDeleteCpam(item.id)}
            />
          }
        />
      ))}

      <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text }}>
        Mutuelle
      </Text>
      {activeMutual.map((item) => (
        <InfoCard
          key={item.id}
          title={careLabel(item.careExpenseId)}
          meta={`${item.insurerName} · ${item.paymentDate ? formatDisplayDate(item.paymentDate) : 'Date à confirmer'}${item.reference ? ` · ${item.reference}` : ''}`}
          amount={centsToEuroLabel(item.amountCents)}
          badge={`Mutuelle · ${item.status}`}
          actions={
            <EntityActions
              onEdit={() =>
                router.push({
                  pathname: '/editer/remboursement',
                  params: { kind: 'mutuelle', id: item.id },
                })
              }
              onDelete={() => askDeleteMutual(item.id)}
            />
          }
        />
      ))}
    </Screen>
  );
}
