import { router } from 'expo-router';
import { useMemo } from 'react';
import { Text } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/ActiveBeneficiaryPicker';
import { EntityActions } from '@/components/EntityActions';
import { InfoCard } from '@/components/InfoCard';
import { ListToolbar } from '@/components/ListToolbar';
import { Screen } from '@/components/Screen';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useListSelection } from '@/hooks/useListSelection';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { formatDisplayDate } from '@/utils/date';

export default function VirementsScreen() {
  const {
    bankTransfers,
    activeCareExpenses,
    cpamReimbursements,
    mutualReimbursements,
    deleteBankTransfer,
    deleteBankTransfers,
  } = useProofStore();
  const confirm = useConfirm();

  const activeReimbursementIds = useMemo(() => {
    const careIds = new Set(activeCareExpenses.map((care) => care.id));
    const ids = new Set<string>();
    for (const item of cpamReimbursements) {
      if (careIds.has(item.careExpenseId)) {
        ids.add(item.id);
      }
    }
    for (const item of mutualReimbursements) {
      if (careIds.has(item.careExpenseId)) {
        ids.add(item.id);
      }
    }
    return ids;
  }, [activeCareExpenses, cpamReimbursements, mutualReimbursements]);

  const visibleTransfers = useMemo(
    () =>
      bankTransfers.filter((transfer) => {
        if (transfer.linkedReimbursementIds.length === 0) {
          return true;
        }
        return transfer.linkedReimbursementIds.some((id) =>
          activeReimbursementIds.has(id),
        );
      }),
    [activeReimbursementIds, bankTransfers],
  );

  const transferIds = useMemo(
    () => visibleTransfers.map((transfer) => transfer.id),
    [visibleTransfers],
  );
  const selection = useListSelection(transferIds);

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

  function askDeleteSelected() {
    const count = selection.selectedCount;
    if (count === 0) {
      return;
    }
    void confirm({
      title:
        count === 1
          ? 'Supprimer ce virement ?'
          : `Supprimer ${count} virements ?`,
      message: 'Les remboursements liés restent.',
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      deleteBankTransfers(selection.selectedIds);
      selection.exit();
    });
  }

  return (
    <Screen
      title="Virements"
      subtitle="Virements liés aux remboursements du bénéficiaire actif."
    >
      <ActiveBeneficiaryPicker />
      <ListToolbar
        total={visibleTransfers.length}
        itemLabel="virement(s)"
        selectionActive={selection.active}
        selectedCount={selection.selectedCount}
        allSelected={selection.allSelected}
        onEnterSelection={selection.enter}
        onExitSelection={selection.exit}
        onSelectAll={selection.selectAll}
        onClearSelection={selection.clear}
        onDeleteSelected={askDeleteSelected}
      />
      {visibleTransfers.length === 0 ? (
        <Text style={{ color: colors.textMuted, fontSize: 13, lineHeight: 19 }}>
          Aucun virement pour ce bénéficiaire.
        </Text>
      ) : null}
      {visibleTransfers.map((transfer) => (
        <InfoCard
          key={transfer.id}
          title={transfer.label}
          meta={`${formatDisplayDate(transfer.receivedAt)} · ${transfer.linkedReimbursementIds.length} lien(s)`}
          amount={centsToEuroLabel(transfer.amountCents)}
          badge={`Source · ${transfer.source}`}
          selectable={selection.active}
          selected={selection.isSelected(transfer.id)}
          onToggleSelect={() => selection.toggle(transfer.id)}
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
