import { router } from 'expo-router';
import { EntityActions } from '@/components/EntityActions';
import { InfoCard } from '@/components/InfoCard';
import { Screen } from '@/components/Screen';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useProofStore } from '@/state/ProofStore';
import { confirmDestructive } from '@/utils/confirmDestructive';

export default function VirementsScreen() {
  const { bankTransfers, deleteBankTransfer } = useProofStore();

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
              onDelete={() =>
                confirmDestructive(
                  'Supprimer ce virement ?',
                  `« ${transfer.label} » sera retiré. Les remboursements restent.`,
                  () => deleteBankTransfer(transfer.id),
                )
              }
            />
          }
        />
      ))}
    </Screen>
  );
}
