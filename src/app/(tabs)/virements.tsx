import { router } from 'expo-router';
import { EntityActions } from '@/components/EntityActions';
import { InfoCard } from '@/components/InfoCard';
import { Screen } from '@/components/Screen';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';

export default function VirementsScreen() {
  const { bankTransfers, deleteBankTransfer } = useProofStore();
  const confirm = useConfirm();

  function askDelete(transferId: string, label: string) {
    void confirm({
      title: 'Supprimer ce virement ?',
      message: `« ${label} » sera retiré. Les remboursements restent.`,
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (ok) {
        deleteBankTransfer(transferId);
      }
    });
  }

  return (
    <Screen
      title="Virements"
      subtitle="Preuve bancaire réelle. Un virement peut couvrir plusieurs remboursements."
    >
      {bankTransfers.map((transfer) => (
        <InfoCard
          key={transfer.id}
          title={transfer.label}
          meta={`${transfer.receivedAt} · ${transfer.linkedReimbursementIds.length} lien(s)`}
          amount={centsToEuroLabel(transfer.amountCents)}
          badge={`Source · ${transfer.source}`}
          actions={
            <EntityActions
              onEdit={() =>
                router.push({
                  pathname: '/editer/virement',
                  params: { transferId: transfer.id },
                })
              }
              onDelete={() => askDelete(transfer.id, transfer.label)}
            />
          }
        />
      ))}
    </Screen>
  );
}
