import { InfoCard } from '@/components/InfoCard';
import { Screen } from '@/components/Screen';
import { sampleBankTransfers } from '@/data/sample';
import { centsToEuroLabel } from '@/domain/resteACharge';

export default function VirementsScreen() {
  return (
    <Screen
      title="Virements"
      subtitle="Preuve bancaire réelle. Un virement peut couvrir plusieurs remboursements."
    >
      {sampleBankTransfers.map((transfer) => (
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
