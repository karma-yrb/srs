import { router } from 'expo-router';
import { Text } from 'react-native';
import { EntityActions } from '@/components/EntityActions';
import { InfoCard } from '@/components/InfoCard';
import { Screen } from '@/components/Screen';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';

export default function RemboursementsScreen() {
  const {
    careExpenses,
    cpamReimbursements,
    mutualReimbursements,
    deleteCpamReimbursement,
    deleteMutualReimbursement,
  } = useProofStore();
  const confirm = useConfirm();

  function careLabel(careExpenseId: string): string {
    return (
      careExpenses.find((item) => item.id === careExpenseId)?.label ??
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
      {mutualReimbursements.map((item) => (
        <InfoCard
          key={item.id}
          title={careLabel(item.careExpenseId)}
          meta={`${item.insurerName} · ${item.paymentDate ?? 'Date à confirmer'}${item.reference ? ` · ${item.reference}` : ''}`}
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
