import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/beneficiaire/ActiveBeneficiaryPicker';
import { CareFilterBar } from '@/components/soins/CareFilterBar';
import { CarePills } from '@/components/soins/CarePills';
import { EntityActions } from '@/components/ui/EntityActions';
import { InfoCard } from '@/components/ui/InfoCard';
import { ListToolbar } from '@/components/ui/ListToolbar';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import { beneficiaryDisplayName } from '@/domain/beneficiaire/beneficiary';
import { careAmountDisplay } from '@/display/careAmountDisplay';
import { backfillAmountPaidFromPayments } from '@/domain/soin/carePaidFromProof';
import { careMatchesFilters, resolveTagLabels } from '@/domain/soin/careTags';
import { settlementBadge } from '@/domain/soin/careSettlement';
import { useListSelection } from '@/hooks/useListSelection';
import { confirmDelete, useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import type { CareExpenseCategory } from '@/types/remboursement';
import { formatDisplayDate } from '@/utils/date';

export default function SoinsScreen() {
  const {
    activeCareExpenses,
    beneficiaries,
    lines,
    cpamReimbursements,
    mutualReimbursements,
    tagVocabulary,
    deleteCareExpense,
    deleteCareExpenses,
    reconciliations,
  } = useProofStore();
  const confirm = useConfirm();
  const [filterCategories, setFilterCategories] = useState<
    CareExpenseCategory[]
  >([]);
  const [filterTagIds, setFilterTagIds] = useState<string[]>([]);
  const filteredCares = useMemo(
    () =>
      activeCareExpenses.filter((care) =>
        careMatchesFilters(care, {
          categories: filterCategories,
          tagIds: filterTagIds,
        }),
      ),
    [activeCareExpenses, filterCategories, filterTagIds],
  );
  const careIds = useMemo(
    () => filteredCares.map((care) => care.id),
    [filteredCares],
  );
  const selection = useListSelection(careIds);

  function askDelete(careId: string, label: string) {
    void confirmDelete(confirm, {
      title: 'Supprimer ce soin ?',
      message: `« ${label} » et ses remboursements liés seront retirés. Les preuves repasseront « à classer ».`,
      onConfirm: () => deleteCareExpense(careId),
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
      },
    });
  }

  return (
    <Screen
      title="1 · Dépenses engagées"
      subtitle="Paiements déjà réglés (consultations, pharmacie, actes) pour le bénéficiaire actif — tickets, factures, honoraires."
    >
      <ActiveBeneficiaryPicker />
      <PrimaryButton
        label="Ajouter un paiement de soin"
        tint={colors.iconSoins}
        onPress={() =>
          router.push({
            pathname: '/preuves/ajouter',
            params: { proofType: 'paiement_soin' },
          })
        }
      />
      <PrimaryButton
        label="Saisir sans fichier"
        variant="secondary"
        tint={colors.iconSoins}
        onPress={() =>
          router.push({
            pathname: '/preuves/saisir',
            params: { proofType: 'paiement_soin' },
          })
        }
      />
      <CareFilterBar
        categories={filterCategories}
        onCategoriesChange={setFilterCategories}
        tagIds={filterTagIds}
        onTagIdsChange={setFilterTagIds}
        vocabulary={tagVocabulary}
        collapsible
        discrete
        storageKey="srs.ui.soins.filter.expanded"
        defaultExpanded={false}
      />
      <ListToolbar
        total={filteredCares.length}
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
      {filteredCares.length === 0 ? (
        <Text style={styles.empty}>
          {activeCareExpenses.length === 0
            ? 'Aucun soin pour ce bénéficiaire.'
            : 'Aucun soin pour ce filtre.'}
        </Text>
      ) : null}
      {filteredCares.map((rawCare) => {
        const care = backfillAmountPaidFromPayments(rawCare, lines);
        const beneficiary = beneficiaries.find(
          (item) => item.id === care.beneficiaryId,
        );
        const settlement = reconciliations.find(
          (item) => item.careExpense.id === care.id,
        )?.settlement;
        const amount = careAmountDisplay(
          care,
          cpamReimbursements.find((item) => item.careExpenseId === care.id),
          mutualReimbursements.find((item) => item.careExpenseId === care.id),
        );

        return (
          <InfoCard
            key={care.id}
            title={care.label}
            date={formatDisplayDate(care.careDate)}
            meta={`${care.practitioner ? `${care.practitioner} · ` : ''}${beneficiary ? beneficiaryDisplayName(beneficiary) : 'Bénéficiaire'}`}
            amount={amount.text}
            amountTone={amount.tone}
            amountColor={colors.iconSoins}
            badge={settlement ? settlementBadge(settlement) : undefined}
            badgeTone={settlement?.settled ? 'success' : 'warning'}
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
          >
            <CarePills
              category={care.category}
              tagLabels={resolveTagLabels(tagVocabulary, care.tags)}
              showAutre
              discrete
            />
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
