import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/beneficiaire/ActiveBeneficiaryPicker';
import { CareDetailModal } from '@/components/soins/CareDetailModal';
import { CareFilterBar } from '@/components/soins/CareFilterBar';
import { CarePills } from '@/components/soins/CarePills';
import { InfoCard } from '@/components/ui/InfoCard';
import { ListToolbar } from '@/components/ui/ListToolbar';
import { Screen } from '@/components/ui/Screen';
import { careAmountDisplay } from '@/display/careAmountDisplay';
import { careMatchesFilters, resolveTagLabels } from '@/domain/soin/careTags';
import {
  settlementBadge,
  settlementFlags,
  type CareReading,
} from '@/domain/soin/careSettlement';
import { remainingChargeSummary } from '@/domain/soin/remainingChargeSummary';
import { centsToEuroLabel } from '@/utils/money';
import { useListSelection } from '@/hooks/useListSelection';
import { confirmDelete, useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import type { CareExpenseCategory } from '@/types/remboursement';
import { formatDisplayDate } from '@/utils/date';

export default function DashboardScreen() {
  const {
    reconciliations,
    linesToClassify,
    tagVocabulary,
    deleteCareExpense,
    deleteCareExpenses,
    updateCareExpense,
  } = useProofStore();
  const confirm = useConfirm();
  const [detailId, setDetailId] = useState<string | null>(null);
  const detail =
    reconciliations.find((item) => item.careExpense.id === detailId) ?? null;
  const setDetail = (item: CareReading | null) =>
    setDetailId(item?.careExpense.id ?? null);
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
  const toSettle = filteredReconciliations.filter(
    (item) => !item.settlement.settled,
  ).length;

  // Sur le web, une confirmation s’ouvrirait sous le détail : on le masque
  // le temps de la question, puis on le rouvre.
  function askNoShare(
    item: CareReading,
    next: boolean,
    share: 'cpam' | 'mutuelle',
  ) {
    const careId = item.careExpense.id;
    const cpam = share === 'cpam';
    setDetailId(null);
    void confirm({
      title: next
        ? cpam
          ? 'Aucune part CPAM due ?'
          : 'Aucune part mutuelle due ?'
        : cpam
          ? 'Attendre une part CPAM ?'
          : 'Attendre une part mutuelle ?',
      message: next
        ? `« ${item.careExpense.label} » pourra être soldé sans remboursement ${cpam ? 'CPAM' : 'mutuelle'}. Vous pourrez annuler ce choix depuis le détail.`
        : `« ${item.careExpense.label} » attendra de nouveau un remboursement ${cpam ? 'CPAM' : 'mutuelle'} avant d’être soldé.`,
      tone: 'primary',
      confirmLabel: 'Confirmer',
      cancelLabel: 'Annuler',
    }).then((ok) => {
      if (ok) {
        updateCareExpense(
          careId,
          cpam ? { cpamNotDue: next } : { mutualNotDue: next },
        );
      }
      setDetailId(careId);
    });
  }

  function askDelete(item: CareReading) {
    const careId = item.careExpense.id;
    setDetailId(null);
    void confirmDelete(confirm, {
      title: 'Supprimer ce soin ?',
      message: `« ${item.careExpense.label} » et ses remboursements liés seront retirés. Les preuves repasseront « à classer ».`,
      onConfirm: () => deleteCareExpense(careId),
    }).then((ok) => {
      if (!ok) {
        setDetailId(careId);
      }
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
          <Text style={styles.summaryLabel}>À solder</Text>
          <Text style={[styles.summaryValue, styles.summaryWaitValue]}>
            {toSettle} / {filteredReconciliations.length}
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
        const flags = settlementFlags(item.settlement);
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
            meta={`${formatDisplayDate(item.careExpense.careDate)} · ${flags.join(' · ')}`}
            amount={amount.text}
            amountTone={amount.tone}
            amountColor={colors.iconSynthese}
            badge={
              paidKnown
                ? `${settlementBadge(item.settlement)} · ${
                    item.settlement.settled ? 'reste à charge' : 'reste annoncé'
                  }`
                : settlementBadge(item.settlement)
            }
            badgeTone={item.settlement.settled ? 'success' : 'warning'}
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
        onToggleNoMutual={(next) => {
          if (detail) {
            askNoShare(detail, next, 'mutuelle');
          }
        }}
        onToggleNoCpam={(next) => {
          if (detail) {
            askNoShare(detail, next, 'cpam');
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
