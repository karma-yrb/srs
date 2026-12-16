import { router } from 'expo-router';
import { useMemo } from 'react';
import { Text, View } from 'react-native';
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

export default function RemboursementsScreen() {
  const {
    activeCareExpenses,
    cpamReimbursements,
    mutualReimbursements,
    deleteCpamReimbursement,
    deleteCpamReimbursements,
    deleteMutualReimbursement,
    deleteMutualReimbursements,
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

  const cpamIds = useMemo(
    () => activeCpam.map((item) => item.id),
    [activeCpam],
  );
  const mutualIds = useMemo(
    () => activeMutual.map((item) => item.id),
    [activeMutual],
  );
  const cpamSelection = useListSelection(cpamIds);
  const mutualSelection = useListSelection(mutualIds);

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

  function askDeleteSelectedCpam() {
    const count = cpamSelection.selectedCount;
    if (count === 0) {
      return;
    }
    void confirm({
      title:
        count === 1
          ? 'Supprimer ce remboursement CPAM ?'
          : `Supprimer ${count} remboursements CPAM ?`,
      message: 'Les virements liés perdront uniquement ces liens.',
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      deleteCpamReimbursements(cpamSelection.selectedIds);
      cpamSelection.exit();
    });
  }

  function askDeleteSelectedMutual() {
    const count = mutualSelection.selectedCount;
    if (count === 0) {
      return;
    }
    void confirm({
      title:
        count === 1
          ? 'Supprimer ce remboursement mutuelle ?'
          : `Supprimer ${count} remboursements mutuelle ?`,
      message: 'Les virements liés perdront uniquement ces liens.',
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      deleteMutualReimbursements(mutualSelection.selectedIds);
      mutualSelection.exit();
    });
  }

  return (
    <Screen
      title="Remboursements"
      subtitle="Parts CPAM et mutuelle du bénéficiaire actif."
    >
      <ActiveBeneficiaryPicker />
      <View style={{ gap: 8 }}>
        <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text }}>
          CPAM
        </Text>
        <ListToolbar
          total={activeCpam.length}
          itemLabel="remboursement(s)"
          selectionActive={cpamSelection.active}
          selectedCount={cpamSelection.selectedCount}
          allSelected={cpamSelection.allSelected}
          onEnterSelection={cpamSelection.enter}
          onExitSelection={cpamSelection.exit}
          onSelectAll={cpamSelection.selectAll}
          onClearSelection={cpamSelection.clear}
          onDeleteSelected={askDeleteSelectedCpam}
        />
      </View>
      {activeCpam.map((item) => (
        <InfoCard
          key={item.id}
          title={careLabel(item.careExpenseId)}
          meta={`${item.paymentDate ? formatDisplayDate(item.paymentDate) : 'Date à confirmer'}${item.reference ? ` · ${item.reference}` : ''}`}
          amount={centsToEuroLabel(item.amountCents)}
          badge={`CPAM · ${item.status}`}
          selectable={cpamSelection.active}
          selected={cpamSelection.isSelected(item.id)}
          onToggleSelect={() => cpamSelection.toggle(item.id)}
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

      <View style={{ gap: 8 }}>
        <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text }}>
          Mutuelle
        </Text>
        <ListToolbar
          total={activeMutual.length}
          itemLabel="remboursement(s)"
          selectionActive={mutualSelection.active}
          selectedCount={mutualSelection.selectedCount}
          allSelected={mutualSelection.allSelected}
          onEnterSelection={mutualSelection.enter}
          onExitSelection={mutualSelection.exit}
          onSelectAll={mutualSelection.selectAll}
          onClearSelection={mutualSelection.clear}
          onDeleteSelected={askDeleteSelectedMutual}
        />
      </View>
      {activeMutual.map((item) => (
        <InfoCard
          key={item.id}
          title={careLabel(item.careExpenseId)}
          meta={`${item.insurerName} · ${item.paymentDate ? formatDisplayDate(item.paymentDate) : 'Date à confirmer'}${item.reference ? ` · ${item.reference}` : ''}`}
          amount={centsToEuroLabel(item.amountCents)}
          badge={`Mutuelle · ${item.status}`}
          selectable={mutualSelection.active}
          selected={mutualSelection.isSelected(item.id)}
          onToggleSelect={() => mutualSelection.toggle(item.id)}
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
