import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/ActiveBeneficiaryPicker';
import { CareDetailModal } from '@/components/CareDetailModal';
import { InfoCard } from '@/components/InfoCard';
import { ListToolbar } from '@/components/ListToolbar';
import { Screen } from '@/components/Screen';
import { careAmountDisplay } from '@/domain/careAmountDisplay';
import { careStatusLabel } from '@/domain/careStatus';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useListSelection } from '@/hooks/useListSelection';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import type { CareReconciliation } from '@/types/remboursement';
import { formatDisplayDate } from '@/utils/date';

export default function DashboardScreen() {
  const { reconciliations, linesToClassify, deleteCareExpense, deleteCareExpenses } =
    useProofStore();
  const confirm = useConfirm();
  const [detail, setDetail] = useState<CareReconciliation | null>(null);
  const careIds = useMemo(
    () => reconciliations.map((item) => item.careExpense.id),
    [reconciliations],
  );
  const selection = useListSelection(careIds);

  const remainingTotal = reconciliations.reduce((sum, item) => {
    // Sans montant payé, le reste à charge n’est pas calculable (0 € trompeur).
    if (item.careExpense.amountPaidCents <= 0) {
      return sum;
    }
    return sum + item.remainingChargeCents;
  }, 0);
  const awaitingMutual = reconciliations.filter(
    (item) => item.mutual?.status === 'attendu',
  ).length;
  const awaitingCpam = reconciliations.filter(
    (item) => item.cpam?.status === 'attendu',
  ).length;

  function askDelete(item: CareReconciliation) {
    void confirm({
      title: 'Supprimer ce soin ?',
      message: `« ${item.careExpense.label} » et ses remboursements liés seront retirés. Les preuves repasseront « à classer ».`,
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      deleteCareExpense(item.careExpense.id);
      setDetail(null);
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
      setDetail(null);
    });
  }

  return (
    <Screen
      title="Synthèse"
      subtitle="Recoupement soin → CPAM → mutuelle → virement bancaire (bénéficiaire actif)."
    >
      <ActiveBeneficiaryPicker />
      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Reste à charge</Text>
          <Text style={styles.summaryValue}>
            {centsToEuroLabel(remainingTotal)}
          </Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>En attente</Text>
          <Text style={styles.summaryValue}>
            {awaitingCpam + awaitingMutual}
          </Text>
        </View>
      </View>

      {linesToClassify.length > 0 ? (
        <InfoCard
          title="Preuves à classer"
          meta={`${linesToClassify.length} ligne(s) OCR validée(s) sans soin`}
          badge="Action"
        />
      ) : null}

      <ListToolbar
        total={reconciliations.length}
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

      {reconciliations.map((item) => {
        const statusParts = [
          careStatusLabel(item.careExpense.status),
          item.cpam ? `CPAM ${item.cpam.status}` : 'CPAM absent',
          item.mutual ? `Mutuelle ${item.mutual.status}` : 'Mutuelle absente',
          `${item.linkedTransfers.length} virement(s)`,
        ];
        const paidKnown = item.careExpense.amountPaidCents > 0;
        const amount = paidKnown
          ? {
              text: centsToEuroLabel(item.remainingChargeCents),
              tone: 'paid' as const,
            }
          : careAmountDisplay(item.careExpense, item.cpam, item.mutual);

        return (
          <InfoCard
            key={item.careExpense.id}
            title={item.careExpense.label}
            meta={`${formatDisplayDate(item.careExpense.careDate)} · ${statusParts.join(' · ')}`}
            amount={amount.text}
            amountTone={amount.tone}
            badge={
              paidKnown
                ? 'Reste à charge'
                : careStatusLabel(item.careExpense.status)
            }
            selectable={selection.active}
            selected={selection.isSelected(item.careExpense.id)}
            onToggleSelect={() => selection.toggle(item.careExpense.id)}
            onPress={
              selection.active
                ? undefined
                : () => setDetail(item)
            }
          />
        );
      })}

      <CareDetailModal
        visible={detail != null}
        item={detail}
        onClose={() => setDetail(null)}
        onEdit={() => {
          if (!detail) {
            return;
          }
          const careId = detail.careExpense.id;
          setDetail(null);
          router.push({
            pathname: '/editer/soin',
            params: { careId },
          });
        }}
        onDelete={() => {
          if (detail) {
            askDelete(detail);
          }
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  summaryRow: {
    flexDirection: 'row',
    gap: 12,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  summaryLabel: {
    fontSize: 13,
    color: colors.textMuted,
  },
  summaryValue: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
  },
});
