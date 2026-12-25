import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/beneficiaire/ActiveBeneficiaryPicker';
import { EntityActions } from '@/components/ui/EntityActions';
import { InfoCard } from '@/components/ui/InfoCard';
import { ListToolbar } from '@/components/ui/ListToolbar';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import { CpamDatesBlock } from '@/components/preuves/CpamDatesBlock';
import { datesForBankTransfer } from '@/display/cpamScreenDisplay';
import { centsToEuroLabel } from '@/utils/money';
import { useListSelection } from '@/hooks/useListSelection';
import { confirmDelete, useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { formatDisplayDate } from '@/utils/date';

export default function VirementsScreen() {
  const {
    bankTransfers,
    activeCareExpenses,
    careExpenses,
    cpamReimbursements,
    mutualReimbursements,
    lines,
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
    void confirmDelete(confirm, {
      title: 'Supprimer ce virement ?',
      message: `« ${label} » sera retiré. Les remboursements restent.`,
      onConfirm: () => deleteBankTransfer(transferId),
    });
  }

  function askDeleteSelected() {
    const count = selection.selectedCount;
    if (count === 0) {
      return;
    }
    void confirmDelete(confirm, {
      title:
        count === 1
          ? 'Supprimer ce virement ?'
          : `Supprimer ${count} virements ?`,
      message: 'Les remboursements liés restent.',
      onConfirm: () => {
        deleteBankTransfers(selection.selectedIds);
        selection.exit();
      },
    });
  }

  return (
    <Screen
      title="3 · Virements reçus"
      subtitle="Virements bancaires réellement reçus pour le bénéficiaire actif — liés aux remboursements CPAM ou mutuelle annoncés."
    >
      <ActiveBeneficiaryPicker />
      <PrimaryButton
        label="Importer un extrait / ajouter un virement"
        tint={colors.iconBanque}
        onPress={() =>
          router.push({
            pathname: '/preuves/ajouter',
            params: { proofType: 'virement_banque' },
          })
        }
      />
      <PrimaryButton
        label="Saisir sans fichier"
        variant="secondary"
        tint={colors.iconBanque}
        onPress={() =>
          router.push({
            pathname: '/preuves/saisir',
            params: { proofType: 'virement_banque' },
          })
        }
      />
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
        <Text style={styles.empty}>Aucun virement pour ce bénéficiaire.</Text>
      ) : null}
      {visibleTransfers.map((transfer) => {
        const dates = datesForBankTransfer({
          transfer,
          reimbursements: cpamReimbursements,
          cares: careExpenses,
          lines,
        });
        return (
          <InfoCard
            key={transfer.id}
            title={transfer.label}
            date={formatDisplayDate(transfer.receivedAt)}
            meta={`${transfer.linkedReimbursementIds.length} lien(s)`}
            amount={
              transfer.amountCents !== 0
                ? centsToEuroLabel(transfer.amountCents)
                : undefined
            }
            amountColor={colors.iconBanque}
            badge={`Source · ${transfer.source}`}
            badgeTone={
              transfer.source === 'mutuelle'
                ? 'mutuelle'
                : transfer.source === 'cpam'
                  ? 'cpam'
                  : 'banque'
            }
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
          >
            <CpamDatesBlock dates={dates} />
          </InfoCard>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  empty: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
});
