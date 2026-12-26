import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/beneficiaire/ActiveBeneficiaryPicker';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { EntityActions } from '@/components/ui/EntityActions';
import { InfoCard } from '@/components/ui/InfoCard';
import { ListToolbar } from '@/components/ui/ListToolbar';
import { NoticeBanner } from '@/components/ui/NoticeBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import {
  ClassifyGroupCard,
  ClassifyLineCard,
} from '@/components/preuves/ClassifyGroupCard';
import { PendingValidationList } from '@/components/preuves/PendingValidationList';
import { buildClassifyRows } from '@/domain/preuves/buildClassifyRows';
import {
  classifyLineQueuePriority,
  sortLinesByQueuePriority,
  type QueuePriorityContext,
  type QueuePriorityResult,
} from '@/domain/preuves/queuePriority';
import { resolveTagLabels } from '@/domain/soin/careTags';
import { isCpamInformationLine } from '@/domain/cpam/cpamLineRole';
import { formatReferenceMeta, type CpamRefGroup } from '@/domain/cpam/cpamMatching';
import {
  cpamPrincipalAmountLabel,
  datesForCpamLine,
} from '@/display/cpamScreenDisplay';
import { CpamDatesBlock } from '@/components/preuves/CpamDatesBlock';
import { MutualLotDetail } from '@/components/preuves/MutualLotDetail';
import { canSplitMutualLotLine } from '@/domain/mutuelle/mutualLotSplit';
import { isMutualLotParent } from '@/domain/mutuelle/mutualLotFields';
import {
  findDuplicateLines,
  proofIdentityFromLine,
} from '@/domain/preuves/duplicateProof';
import { useListSelection } from '@/hooks/useListSelection';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { PROOF_TYPE_LABELS } from '@/types/preuve';
import { formatDisplayDate } from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';

export default function PreuvesScreen() {
  const {
    linesToClassify,
    registeredLines,
    lines,
    batches,
    careExpenses,
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers,
    tagVocabulary,
    activeBeneficiaryId,
    deleteLine,
    deleteLines,
  } = useProofStore();
  const confirm = useConfirm();

  const careTagLabelsById = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const care of careExpenses) {
      map[care.id] = resolveTagLabels(tagVocabulary, care.tags);
    }
    return map;
  }, [careExpenses, tagVocabulary]);

  const queueContext = useMemo<QueuePriorityContext>(
    () => ({
      cares: careExpenses,
      allLines: lines,
      cpamReimbursements,
      mutualReimbursements,
      bankTransfers,
      batches,
      beneficiaryId: activeBeneficiaryId,
      careTagLabelsById,
    }),
    [
      activeBeneficiaryId,
      bankTransfers,
      batches,
      careExpenses,
      careTagLabelsById,
      cpamReimbursements,
      lines,
      mutualReimbursements,
    ],
  );

  const pendingValidation = useMemo(() => {
    const raw = lines.filter(
      (line) =>
        line.validationStatus === 'a_valider' &&
        (line.beneficiaryId == null ||
          line.beneficiaryId === activeBeneficiaryId),
    );
    return sortLinesByQueuePriority(raw, queueContext);
  }, [activeBeneficiaryId, lines, queueContext]);

  const pendingPriorityById = useMemo(() => {
    const map: Record<string, QueuePriorityResult> = {};
    for (const line of pendingValidation) {
      map[line.id] = classifyLineQueuePriority(line, queueContext);
    }
    return map;
  }, [pendingValidation, queueContext]);

  const duplicateIds = useMemo(() => {
    const ids = new Set<string>();
    for (const line of [...pendingValidation, ...linesToClassify]) {
      const matches = findDuplicateLines(
        {
          ...proofIdentityFromLine(line),
          beneficiaryId: line.beneficiaryId ?? activeBeneficiaryId,
        },
        lines,
        {
          excludeLineId: line.id,
          fallbackBeneficiaryId: activeBeneficiaryId,
        },
      );
      if (matches.length > 0) {
        ids.add(line.id);
      }
    }
    return ids;
  }, [activeBeneficiaryId, lines, linesToClassify, pendingValidation]);

  const classifyRows = useMemo(
    () => buildClassifyRows(linesToClassify, queueContext),
    [linesToClassify, queueContext],
  );

  const classifyIds = useMemo(
    () => linesToClassify.map((line) => line.id),
    [linesToClassify],
  );
  const pendingIds = useMemo(
    () => pendingValidation.map((line) => line.id),
    [pendingValidation],
  );
  const registeredIds = useMemo(
    () => registeredLines.map((line) => line.id),
    [registeredLines],
  );

  const classifySelection = useListSelection(classifyIds);
  const pendingSelection = useListSelection(pendingIds);
  const registeredSelection = useListSelection(registeredIds);

  function careLabel(careExpenseId?: string): string | undefined {
    if (!careExpenseId) {
      return undefined;
    }
    return careExpenses.find((item) => item.id === careExpenseId)?.label;
  }

  function askDelete(lineId: string, title: string) {
    void confirm({
      title: 'Supprimer cette preuve ?',
      message: `« ${title} » sera retirée de la file / des preuves enregistrées.`,
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (ok) {
        deleteLine(lineId);
      }
    });
  }

  function askDeleteGroup(group: CpamRefGroup) {
    void confirm({
      title: 'Supprimer cette opération ?',
      message: `Les ${group.lines.length} lignes de la réf ${group.reference} seront retirées de la file.`,
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (ok) {
        deleteLines(group.lines.map((line) => line.id));
      }
    });
  }

  function askDeleteSelected(
    selection: ReturnType<typeof useListSelection>,
    singular: string,
    plural: string,
  ) {
    const ids = [...selection.selectedIds];
    const count = ids.length;
    if (count === 0) {
      return;
    }
    void confirm({
      title: count === 1 ? singular : plural.replace('%n', String(count)),
      message: 'Les éléments sélectionnés seront retirés définitivement.',
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      deleteLines(ids);
      selection.exit();
    });
  }

  return (
    <Screen
      title="Preuves"
      subtitle="Imports filtrés sur le bénéficiaire actif, puis file à classer vers un soin."
    >
      <ActiveBeneficiaryPicker />
      <PrimaryButton
        label="Ajouter une preuve"
        tint={colors.iconPreuves}
        onPress={() => router.push('/preuves/ajouter')}
      />

      {duplicateIds.size > 0 ? (
        <NoticeBanner
          tone="warning"
          title={`${duplicateIds.size} doublon(s) signalé(s)`}
          message="Même type, même date, même montant et même intitulé pour le bénéficiaire actif. Ouvrez la validation pour ignorer ou conserver — rien n’est bloqué en silence."
        />
      ) : null}

      <View style={styles.statsRow}>
        <View style={[styles.stat, styles.statWait]}>
          <Text style={styles.statValue}>{pendingValidation.length}</Text>
          <Text style={styles.statLabel}>À valider</Text>
        </View>
        <View style={[styles.stat, styles.statClassify]}>
          <Text style={styles.statValue}>{linesToClassify.length}</Text>
          <Text style={styles.statLabel}>À classer</Text>
        </View>
        <View style={[styles.stat, styles.statDone]}>
          <Text style={styles.statValue}>{registeredLines.length}</Text>
          <Text style={styles.statLabel}>Classées</Text>
        </View>
        <View style={[styles.stat, styles.statBatch]}>
          <Text style={styles.statValue}>{batches.length}</Text>
          <Text style={styles.statLabel}>Lots</Text>
        </View>
      </View>

      <CollapsibleSection
        title="File à classer"
        storageKey="srs.ui.preuves.fileAClasser.expanded"
        count={linesToClassify.length}
      >
        <ListToolbar
          total={linesToClassify.length}
          itemLabel="preuve(s)"
          selectionActive={classifySelection.active}
          selectedCount={classifySelection.selectedCount}
          allSelected={classifySelection.allSelected}
          onEnterSelection={classifySelection.enter}
          onExitSelection={classifySelection.exit}
          onSelectAll={classifySelection.selectAll}
          onClearSelection={classifySelection.clear}
          onDeleteSelected={() =>
            askDeleteSelected(
              classifySelection,
              'Supprimer cette preuve ?',
              'Supprimer %n preuves ?',
            )
          }
        />
        {linesToClassify.length === 0 ? (
          <Text style={styles.empty}>
            Aucune ligne en attente. Ajoutez une capture pour démarrer
            l&apos;OCR.
          </Text>
        ) : (
          classifyRows.map((row) => {
            if (row.kind === 'group') {
              const groupIds = row.group.lines.map((line) => line.id);
              const groupSelected =
                groupIds.length > 0 &&
                groupIds.every((id) => classifySelection.isSelected(id));
              return (
                <ClassifyGroupCard
                  key={`ref-${row.group.matchingKey}`}
                  group={row.group}
                  priority={row.priority}
                  duplicateIds={duplicateIds}
                  selectable={classifySelection.active}
                  selected={groupSelected}
                  onToggleSelect={() => classifySelection.toggleMany(groupIds)}
                  onDeleteGroup={askDeleteGroup}
                />
              );
            }

            return (
              <ClassifyLineCard
                key={row.line.id}
                line={row.line}
                priority={row.priority}
                isDup={duplicateIds.has(row.line.id)}
                selectable={classifySelection.active}
                selected={classifySelection.isSelected(row.line.id)}
                onToggleSelect={() => classifySelection.toggle(row.line.id)}
                onDelete={askDelete}
              />
            );
          })
        )}
      </CollapsibleSection>

      <CollapsibleSection
        title="Validation OCR en cours"
        storageKey="srs.ui.preuves.validationOcr.expanded"
        count={pendingValidation.length}
      >
        <PendingValidationList
          lines={pendingValidation}
          priorityById={pendingPriorityById}
          duplicateIds={duplicateIds}
          selection={pendingSelection}
          onAskDelete={askDelete}
          onAskDeleteSelected={() =>
            askDeleteSelected(
              pendingSelection,
              'Supprimer cette extraction ?',
              'Supprimer %n extractions ?',
            )
          }
        />
      </CollapsibleSection>

      <CollapsibleSection
        title="Preuves enregistrées"
        storageKey="srs.ui.preuves.enregistrees.expanded"
        count={registeredLines.length}
      >
        <ListToolbar
          total={registeredLines.length}
          itemLabel="preuve(s)"
          selectionActive={registeredSelection.active}
          selectedCount={registeredSelection.selectedCount}
          allSelected={registeredSelection.allSelected}
          onEnterSelection={registeredSelection.enter}
          onExitSelection={registeredSelection.exit}
          onSelectAll={registeredSelection.selectAll}
          onClearSelection={registeredSelection.clear}
          onDeleteSelected={() =>
            askDeleteSelected(
              registeredSelection,
              'Supprimer cette preuve ?',
              'Supprimer %n preuves ?',
            )
          }
        />
        {registeredLines.length === 0 ? (
          <Text style={styles.empty}>
            Aucune preuve classée pour l&apos;instant.
          </Text>
        ) : (
          registeredLines.map((line) => (
            <InfoCard
              key={line.id}
              title={line.label ?? 'Preuve classée'}
              date={formatDisplayDate(line.date)}
              meta={`${PROOF_TYPE_LABELS[line.proofType]}${formatReferenceMeta(line.reference, line.natureCode) ? ` · ${formatReferenceMeta(line.reference, line.natureCode)}` : ''}${line.operationNumber ? ` · n° ${line.operationNumber}` : ''}${careLabel(line.careExpenseId) ? ` · ${careLabel(line.careExpenseId)}` : ''}`}
              amount={
                line.proofType === 'releve_cpam'
                  ? cpamPrincipalAmountLabel(line)
                  : line.amountCents != null && line.amountCents !== 0
                    ? centsToEuroLabel(line.amountCents)
                    : undefined
              }
              badge={
                isCpamInformationLine(line)
                  ? 'Pour information'
                  : isMutualLotParent(line)
                    ? 'Lot éclaté'
                    : 'Classée'
              }
              selectable={registeredSelection.active}
              selected={registeredSelection.isSelected(line.id)}
              onToggleSelect={() => registeredSelection.toggle(line.id)}
              actions={
                <EntityActions
                  onEdit={() =>
                    router.push({
                      pathname: '/editer/preuve',
                      params: { lineId: line.id },
                    })
                  }
                  onDelete={() =>
                    askDelete(line.id, line.label ?? 'Preuve classée')
                  }
                />
              }
            >
              {line.proofType === 'releve_cpam' ? (
                <CpamDatesBlock dates={datesForCpamLine({ line })} />
              ) : line.proofType === 'virement_banque' && line.date ? (
                <CpamDatesBlock dates={{ bankCreditDate: line.date }} />
              ) : line.proofType === 'releve_mutuelle' && line.paymentDate ? (
                <>
                  {line.date && !isMutualLotParent(line) ? (
                    <Text style={styles.metaLine}>
                      Date des soins · {formatDisplayDate(line.date)}
                    </Text>
                  ) : null}
                  <Text style={styles.metaLine}>
                    Date du virement · {formatDisplayDate(line.paymentDate)}
                  </Text>
                </>
              ) : null}
              {isMutualLotParent(line) ? (
                <MutualLotDetail
                  lot={line}
                  lines={lines}
                  careLabel={careLabel}
                />
              ) : null}
              {canSplitMutualLotLine(line) ? (
                <PrimaryButton
                  label="Éclater le lot"
                  variant="secondary"
                  tint={colors.edit}
                  onPress={() =>
                    router.push({
                      pathname: '/preuves/eclater',
                      params: { lineId: line.id },
                    })
                  }
                />
              ) : null}
            </InfoCard>
          ))
        )}
      </CollapsibleSection>
    </Screen>
  );
}

const styles = StyleSheet.create({
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  stat: {
    flexGrow: 1,
    flexBasis: 70,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  statWait: {
    backgroundColor: colors.summaryWait,
    borderColor: colors.summaryWaitBorder,
  },
  statClassify: {
    backgroundColor: colors.iconRemboursementsSoft,
    borderColor: colors.editBorder,
  },
  statDone: {
    backgroundColor: colors.summaryReste,
    borderColor: colors.summaryResteBorder,
  },
  statBatch: {
    backgroundColor: colors.iconBanqueSoft,
    borderColor: '#A9D0EE',
  },
  statValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
  },
  statLabel: {
    fontSize: 12,
    color: colors.textMuted,
  },
  empty: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
  metaLine: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
});
