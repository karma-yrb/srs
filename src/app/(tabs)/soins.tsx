import { router } from 'expo-router';
import { useMemo } from 'react';
import { Text } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/ActiveBeneficiaryPicker';
import { EntityActions } from '@/components/EntityActions';
import { InfoCard } from '@/components/InfoCard';
import { ListToolbar } from '@/components/ListToolbar';
import { Screen } from '@/components/Screen';
import { beneficiaryDisplayName } from '@/domain/beneficiary';
import { careAmountDisplay } from '@/domain/careAmountDisplay';
import { backfillAmountPaidFromPayments } from '@/domain/carePaidFromProof';
import { careStatusLabel } from '@/domain/careStatus';
import { useListSelection } from '@/hooks/useListSelection';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { formatDisplayDate } from '@/utils/date';

export default function SoinsScreen() {
  const {
    activeCareExpenses,
    beneficiaries,
    lines,
    cpamReimbursements,
    mutualReimbursements,
    deleteCareExpense,
    deleteCareExpenses,
  } = useProofStore();
  const confirm = useConfirm();
  const careIds = useMemo(
    () => activeCareExpenses.map((care) => care.id),
    [activeCareExpenses],
  );
  const selection = useListSelection(careIds);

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

  function askDeleteSelected() {
    const count = selection.selectedCount;
    if (count === 0) {
      return;
    }
    void confirm({
      title:
        count === 1
          ? 'Supprimer ce soin ?'
          : `Supprimer ${count} soins ?`,
      message:
        'Les remboursements liés seront retirés. Les preuves repasseront « à classer ».',
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      deleteCareExpenses(selection.selectedIds);
      selection.exit();
    });
  }

  return (
    <Screen
      title="Soins"
      subtitle="Consultations et frais du bénéficiaire actif."
    >
      <ActiveBeneficiaryPicker />
      <ListToolbar
        total={activeCareExpenses.length}
        itemLabel="soin(s)"
        selectionActive={selection.active}
        selectedCount={selection.selectedCount}
        allSelected={selection.allSelected}
        onEnterSelection={selection.enter}
        onExitSelection={selection.exit}
        onSelectAll={selection.selectAll}
        onClearSelection={selection.clear}
        onDeleteSelected={askDeleteSelected}
      />
      {activeCareExpenses.length === 0 ? (
        <Text style={{ color: colors.textMuted, fontSize: 13, lineHeight: 19 }}>
          Aucun soin pour ce bénéficiaire.
        </Text>
      ) : null}
      {activeCareExpenses.map((rawCare) => {
        const care = backfillAmountPaidFromPayments(rawCare, lines);
        const beneficiary = beneficiaries.find(
          (item) => item.id === care.beneficiaryId,
        );
        const amount = careAmountDisplay(
          care,
          cpamReimbursements.find((item) => item.careExpenseId === care.id),
          mutualReimbursements.find((item) => item.careExpenseId === care.id),
        );

        return (
          <InfoCard
            key={care.id}
            title={care.label}
            meta={`${formatDisplayDate(care.careDate)}${care.practitioner ? ` · ${care.practitioner}` : ''} · ${beneficiary ? beneficiaryDisplayName(beneficiary) : 'Bénéficiaire'}`}
            amount={amount.text}
            amountTone={amount.tone}
            badge={careStatusLabel(care.status)}
            selectable={selection.active}
            selected={selection.isSelected(care.id)}
            onToggleSelect={() => selection.toggle(care.id)}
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
