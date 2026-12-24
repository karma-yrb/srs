import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/ActiveBeneficiaryPicker';
import { EntityActions } from '@/components/EntityActions';
import { InfoCard } from '@/components/InfoCard';
import { ListToolbar } from '@/components/ListToolbar';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { CpamDatesBlock } from '@/components/preuves/CpamDatesBlock';
import { cpamAmountRecalcOffer } from '@/domain/cpamAttachedAmount';
import {
  cpamReimbursementAmountLabel,
  datesForCpamReimbursement,
} from '@/domain/cpamScreenDisplay';
import { centsToEuroLabel } from '@/utils/money';
import { useListSelection } from '@/hooks/useListSelection';
import { confirmDelete, useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { formatDisplayDate } from '@/utils/date';

export default function RemboursementsScreen() {
  const {
    activeCareExpenses,
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers,
    lines,
    deleteCpamReimbursement,
    deleteCpamReimbursements,
    deleteMutualReimbursement,
    deleteMutualReimbursements,
    recalculateCpamAmountFromLines,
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

  function askRecalcCpam(id: string, storedLabel: string, summedLabel: string) {
    void confirm({
      title: 'Recalculer le montant CPAM ?',
      message: `Le montant enregistré ${storedLabel} sera remplacé par la somme des lignes encore rattachées (${summedLabel}), retenues négatives comprises. Le recalcul n’est appliqué qu’après votre confirmation.`,
      tone: 'edit',
      confirmLabel: 'Recalculer',
      cancelLabel: 'Annuler',
    }).then((ok) => {
      if (ok) {
        recalculateCpamAmountFromLines(id);
      }
    });
  }

  function askDeleteCpam(id: string) {
    void confirmDelete(confirm, {
      title: 'Supprimer ce remboursement CPAM ?',
      message: 'Les virements liés perdront uniquement ce lien.',
      onConfirm: () => deleteCpamReimbursement(id),
    });
  }

  function askDeleteMutual(id: string) {
    void confirmDelete(confirm, {
      title: 'Supprimer ce remboursement mutuelle ?',
      message: 'Les virements liés perdront uniquement ce lien.',
      onConfirm: () => deleteMutualReimbursement(id),
    });
  }

  function askDeleteSelectedCpam() {
    const count = cpamSelection.selectedCount;
    if (count === 0) {
      return;
    }
    void confirmDelete(confirm, {
      title:
        count === 1
          ? 'Supprimer ce remboursement CPAM ?'
          : `Supprimer ${count} remboursements CPAM ?`,
      message: 'Les virements liés perdront uniquement ces liens.',
      onConfirm: () => {
        deleteCpamReimbursements(cpamSelection.selectedIds);
        cpamSelection.exit();
      },
    });
  }

  function askDeleteSelectedMutual() {
    const count = mutualSelection.selectedCount;
    if (count === 0) {
      return;
    }
    void confirmDelete(confirm, {
      title:
        count === 1
          ? 'Supprimer ce remboursement mutuelle ?'
          : `Supprimer ${count} remboursements mutuelle ?`,
      message: 'Les virements liés perdront uniquement ces liens.',
      onConfirm: () => {
        deleteMutualReimbursements(mutualSelection.selectedIds);
        mutualSelection.exit();
      },
    });
  }

  return (
    <Screen
      title="2 · Remboursements annoncés"
      subtitle="Montants annoncés par la CPAM et la mutuelle pour le bénéficiaire actif — relevés et décomptes, pas encore forcément reçus en banque."
    >
      <ActiveBeneficiaryPicker />
      <View style={styles.shortcuts}>
        <View style={styles.shortcutFlex}>
          <PrimaryButton
            label="Ajouter relevé CPAM"
            variant="secondary"
            tint={colors.iconRemboursements}
            onPress={() =>
              router.push({
                pathname: '/preuves/ajouter',
                params: { proofType: 'releve_cpam' },
              })
            }
          />
        </View>
        <View style={styles.shortcutFlex}>
          <PrimaryButton
            label="Ajouter relevé mutuelle"
            variant="secondary"
            tint={colors.iconMutuelle}
            onPress={() =>
              router.push({
                pathname: '/preuves/ajouter',
                params: { proofType: 'releve_mutuelle' },
              })
            }
          />
        </View>
      </View>
      <View style={styles.shortcuts}>
        <View style={styles.shortcutFlex}>
          <PrimaryButton
            label="Saisir sans fichier"
            variant="secondary"
            tint={colors.iconRemboursements}
            onPress={() =>
              router.push({
                pathname: '/preuves/saisir',
                params: { proofType: 'releve_cpam' },
              })
            }
          />
        </View>
        <View style={styles.shortcutFlex}>
          <PrimaryButton
            label="Saisir sans fichier"
            variant="secondary"
            tint={colors.iconMutuelle}
            onPress={() =>
              router.push({
                pathname: '/preuves/saisir',
                params: { proofType: 'releve_mutuelle' },
              })
            }
          />
        </View>
      </View>
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, styles.sectionCpam]}>CPAM</Text>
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
      {activeCpam.map((item) => {
        const care = activeCareExpenses.find(
          (entry) => entry.id === item.careExpenseId,
        );
        const dates = datesForCpamReimbursement({
          reimbursement: item,
          care,
          lines,
          transfers: bankTransfers,
        });
        const amountLabel = cpamReimbursementAmountLabel({
          reimbursement: item,
          lines,
        });
        const recalc = cpamAmountRecalcOffer({
          reimbursement: item,
          lines,
        });
        return (
          <InfoCard
            key={item.id}
            title={careLabel(item.careExpenseId)}
            date={
              dates.ameliPaymentDate
                ? formatDisplayDate(dates.ameliPaymentDate)
                : dates.actDate
                  ? formatDisplayDate(dates.actDate)
                  : 'Date à confirmer'
            }
            meta={item.reference}
            amount={amountLabel}
            amountTone={amountLabel ? 'paid' : 'missing'}
            amountColor={colors.iconRemboursements}
            badge={`CPAM · ${item.status}`}
            badgeTone={item.status === 'attendu' ? 'warning' : 'cpam'}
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
          >
            <CpamDatesBlock dates={dates} />
            {recalc ? (
              <>
                <Text style={styles.recalcHint}>
                  {recalc.sourceLineCount} lignes rattachées · somme{' '}
                  {centsToEuroLabel(recalc.summedAmountCents)}. Le montant
                  enregistré n’est pas réécrit tant que vous n’avez pas
                  confirmé le recalcul.
                </Text>
                <PrimaryButton
                  label="Recalculer depuis les lignes rattachées"
                  variant="secondary"
                  onPress={() =>
                    askRecalcCpam(
                      item.id,
                      centsToEuroLabel(recalc.storedAmountCents),
                      centsToEuroLabel(recalc.summedAmountCents),
                    )
                  }
                />
              </>
            ) : null}
          </InfoCard>
        );
      })}

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, styles.sectionMutuelle]}>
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
          date={
            item.paymentDate
              ? formatDisplayDate(item.paymentDate)
              : 'Date à confirmer'
          }
          meta={`${item.insurerName}${item.reference ? ` · ${item.reference}` : ''}`}
          amount={
            item.amountCents !== 0
              ? centsToEuroLabel(item.amountCents)
              : undefined
          }
          amountColor={colors.iconMutuelle}
          badge={`Mutuelle · ${item.status}`}
          badgeTone={item.status === 'attendu' ? 'warning' : 'mutuelle'}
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

const styles = StyleSheet.create({
  shortcuts: {
    flexDirection: 'row',
    gap: 10,
  },
  shortcutFlex: {
    flex: 1,
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    fontWeight: '700',
    fontSize: 16,
    color: colors.text,
  },
  sectionCpam: {
    color: colors.iconRemboursements,
  },
  sectionMutuelle: {
    color: colors.iconMutuelle,
  },
  recalcHint: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
});
