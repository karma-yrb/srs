import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/ActiveBeneficiaryPicker';
import { CareDetailModal } from '@/components/CareDetailModal';
import { CareFilterBar } from '@/components/CareFilterBar';
import { CarePills } from '@/components/CarePills';
import { InfoCard } from '@/components/InfoCard';
import { ListToolbar } from '@/components/ListToolbar';
import { Screen } from '@/components/Screen';
import { careAmountDisplay } from '@/domain/careAmountDisplay';
import { careMatchesFilters, resolveTagLabels } from '@/domain/careTags';
import { careStatusLabel } from '@/domain/careStatus';
import { remainingChargeSummary } from '@/domain/remainingChargeSummary';
import { centsToEuroLabel } from '@/utils/money';
import { useListSelection } from '@/hooks/useListSelection';
import { confirmDelete, useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import type {
  CareExpenseCategory,
  CareReconciliation,
} from '@/types/remboursement';
import { formatDisplayDate } from '@/utils/date';

export default function DashboardScreen() {
  const {
    reconciliations,
    linesToClassify,
    tagVocabulary,
    deleteCareExpense,
    deleteCareExpenses,
  } = useProofStore();
  const confirm = useConfirm();
  const [detail, setDetail] = useState<CareReconciliation | null>(null);
  const [filterCategories, setFilterCategories] = useState<
    CareExpenseCategory[]
  >([]);
  const [filterTagIds, setFilterTagIds] = useState<string[]>([]);
  const filteredReconciliations = useMemo(
    () =>
      reconciliations.filter((item) =>
        careMatchesFilters(item.careExpense, {
          categories: filterCategories,
          tagIds: filterTagIds,
        }),
      ),
    [filterCategories, filterTagIds, reconciliations],
  );
  const careIds = useMemo(
    () => filteredReconciliations.map((item) => item.careExpense.id),
    [filteredReconciliations],
  );
  const selection = useListSelection(careIds);

  const remaining = remainingChargeSummary(filteredReconciliations);
  const awaitingMutual = filteredReconciliations.filter(
    (item) => item.mutual?.status === 'attendu',
  ).length;
  const awaitingCpam = filteredReconciliations.filter(
    (item) => item.cpam?.status === 'attendu',
  ).length;

  function askDelete(item: CareReconciliation) {
    void confirmDelete(confirm, {
      title: 'Supprimer ce soin ?',
      message: `« ${item.careExpense.label} » et ses remboursements liés seront retirés. Les preuves repasseront « à classer ».`,
      onConfirm: () => {
        deleteCareExpense(item.careExpense.id);
        setDetail(null);
      },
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
          ? 'Supprimer ce soin ?'
          : `Supprimer ${count} soins ?`,
      message:
        'Les remboursements liés seront retirés. Les preuves repasseront « à classer ».',
      onConfirm: () => {
        deleteCareExpenses(selection.selectedIds);
        selection.exit();
        setDetail(null);
      },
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
          <Text
            style={[
              styles.summaryValue,
              remaining.known
                ? styles.summaryResteValue
                : styles.summaryUnknownValue,
            ]}
          >
            {remaining.text}
          </Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>En attente</Text>
          <Text style={[styles.summaryValue, styles.summaryWaitValue]}>
            {awaitingCpam + awaitingMutual}
          </Text>
        </View>
      </View>

      {linesToClassify.length > 0 ? (
        <InfoCard
          title="Preuves à classer"
          meta={`${linesToClassify.length} ligne(s) OCR validée(s) sans soin`}
          badge="Action"
          badgeTone="soins"
          onPress={() => router.push('/preuves')}
        />
      ) : null}

      <CareFilterBar
        categories={filterCategories}
        onCategoriesChange={setFilterCategories}
        tagIds={filterTagIds}
        onTagIdsChange={setFilterTagIds}
        vocabulary={tagVocabulary}
        collapsible
        discrete
        storageKey="srs.ui.synthese.filter.expanded"
        defaultExpanded={false}
      />

      <ListToolbar
        total={filteredReconciliations.length}
        itemLabel="soin(s)"
        selectionActive={selection.active}
        selectedCount={selection.selectedCount}
        allSelected={selection.allSelected}
        onEnterSelection={selection.enter}
        onExitSelection={selection.exit}
        onSelectAll={selection.selectAll}
        onClearSelection={selection.clear}
        onDeleteSelected={askDeleteSelected}
        splitCount
      />

      {filteredReconciliations.map((item) => {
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
            amountColor={colors.iconSynthese}
            badge={
              paidKnown
                ? 'Reste à charge'
                : careStatusLabel(item.careExpense.status)
            }
            badgeTone="soins"
            selectable={selection.active}
            selected={selection.isSelected(item.careExpense.id)}
            onToggleSelect={() => selection.toggle(item.careExpense.id)}
            onPress={
              selection.active
                ? undefined
                : () => setDetail(item)
            }
          >
            <CarePills
              category={item.careExpense.category}
              tagLabels={resolveTagLabels(tagVocabulary, item.careExpense.tags)}
              showAutre
              discrete
            />
          </InfoCard>
        );
      })}

      <CareDetailModal
        visible={detail != null}
        item={detail}
        tagLabels={
          detail
            ? resolveTagLabels(tagVocabulary, detail.careExpense.tags)
            : []
        }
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
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 6,
    backgroundColor: colors.summaryReste,
    borderColor: colors.summaryResteBorder,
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
  summaryResteValue: {
    color: colors.iconSynthese,
  },
  summaryUnknownValue: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.textMuted,
  },
  summaryWaitValue: {
    color: colors.iconSynthese,
  },
});
