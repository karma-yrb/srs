import { InfoCard } from '@/components/InfoCard';
import { Screen } from '@/components/Screen';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useProofStore } from '@/state/ProofStore';

export default function VirementsScreen() {
  const { bankTransfers } = useProofStore();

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
        />
      ))}
    </Screen>
  );
}