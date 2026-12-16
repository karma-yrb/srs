import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/ActiveBeneficiaryPicker';
import { CollapsibleSection } from '@/components/CollapsibleSection';
import { EntityActions } from '@/components/EntityActions';
import { InfoCard } from '@/components/InfoCard';
import { ListToolbar } from '@/components/ListToolbar';
import { NoticeBanner } from '@/components/NoticeBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import {
  formatReferenceMeta,
  groupComparableAmountCents,
  groupLinesByReference,
  matchingKeyFromReference,
  type CpamRefGroup,
} from '@/domain/cpamMatching';
import { findDuplicateLines } from '@/domain/duplicateProof';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useListSelection } from '@/hooks/useListSelection';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { PROOF_TYPE_LABELS, type ExtractedLine } from '@/types/preuve';
import { formatDisplayDate } from '@/utils/date';

type ClassifyRow =
  | { kind: 'group'; group: CpamRefGroup }
  | { kind: 'line'; line: ExtractedLine };

/** Agrège les lignes à classer par réf CPAM (carte unique si ≥ 2 sœurs). */
function buildClassifyRows(lines: ExtractedLine[]): ClassifyRow[] {
  const groupedIds = new Set<string>();
  const rows: ClassifyRow[] = [];
  const cpamWithRef = lines.filter(
    (line) =>
      line.proofType === 'releve_cpam' && matchingKeyFromReference(line.reference),
  );
  const groups = groupLinesByReference(cpamWithRef).filter(
    (group) =>
      !group.matchingKey.startsWith('__line:') && group.lines.length >= 2,
  );

  for (const group of groups) {
    rows.push({ kind: 'group', group });
    for (const line of group.lines) {
      groupedIds.add(line.id);
    }
  }

  for (const line of lines) {
    if (!groupedIds.has(line.id)) {
      rows.push({ kind: 'line', line });
    }
  }
  return rows;
}

export default function PreuvesScreen() {
  const {
    linesToClassify,
    registeredLines,
    lines,
    batches,
    careExpenses,
    activeBeneficiaryId,
    deleteLine,
    deleteLines,
  } = useProofStore();
  const confirm = useConfirm();
  const pendingValidation = lines.filter(
    (line) =>
      line.validationStatus === 'a_valider' &&
      (line.beneficiaryId == null ||
        line.beneficiaryId === activeBeneficiaryId),
  );

  const duplicateIds = useMemo(() => {
    const ids = new Set<string>();
    for (const line of [...pendingValidation, ...linesToClassify]) {
      const matches = findDuplicateLines(
        {
          date: line.date,
          amountCents: line.amountCents,
          label: line.label,
          reference: line.reference,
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
    () => buildClassifyRows(linesToClassify),
    [linesToClassify],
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
    const count = selection.selectedCount;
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
      deleteLines(selection.selectedIds);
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
        onPress={() => router.push('/preuves/ajouter')}
      />

      {duplicateIds.size > 0 ? (
        <NoticeBanner
          tone="warning"
          title={`${duplicateIds.size} doublon(s) signalé(s)`}
          message="Même date + montant + intitulé (normalisé) pour le bénéficiaire actif. Ouvrez la validation pour ignorer ou conserver volontairement — rien n’est bloqué en silence."
        />
      ) : null}

      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{pendingValidation.length}</Text>
          <Text style={styles.statLabel}>À valider</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{linesToClassify.length}</Text>
          <Text style={styles.statLabel}>À classer</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{registeredLines.length}</Text>
          <Text style={styles.statLabel}>Classées</Text>
        </View>
        <View style={styles.stat}>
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
              const { group } = row;
              const anchor = group.lines[0];
              const hasDup = group.lines.some((line) =>
                duplicateIds.has(line.id),
              );
              const comparable = groupComparableAmountCents(group);
              const groupIds = group.lines.map((line) => line.id);
              const groupSelected =
                groupIds.length > 0 &&
                groupIds.every((id) => classifySelection.isSelected(id));
              return (
                <InfoCard
                  key={`ref-${group.matchingKey}`}
                  title={group.summaryLabel}
                  date={formatDisplayDate(group.date)}
                  meta={`Opération CPAM · ${group.lines.length} lignes · ${group.natureCodes.join(', ') || '—'}${
                    comparable > 0
                      ? ` · comparable ${centsToEuroLabel(comparable)}`
                      : ''
                  }`}
                  amount={centsToEuroLabel(group.totalVersedCents)}
                  badge={
                    hasDup
                      ? `Doublon · opération (${group.lines.length})`
                      : `Opération · ${group.lines.length} lignes`
                  }
                  badgeTone={hasDup ? 'warning' : 'default'}
                  selectable={classifySelection.active}
                  selected={groupSelected}
                  onToggleSelect={() => classifySelection.toggleMany(groupIds)}
                  actions={
                    <EntityActions
                      onEdit={() =>
                        router.push({
                          pathname: '/editer/preuve',
                          params: { lineId: anchor.id },
                        })
                      }
                      onDelete={() => askDeleteGroup(group)}
                    />
                  }
                >
                  <PrimaryButton
                    label="Rattacher l’opération à un soin"
                    variant="secondary"
                    onPress={() =>
                      router.push({
                        pathname: '/preuves/lier',
                        params: { lineId: anchor.id },
                      })
                    }
                  />
                </InfoCard>
              );
            }

            const { line } = row;
            const isDup = duplicateIds.has(line.id);
            return (
              <InfoCard
                key={line.id}
                title={line.label ?? 'Ligne OCR'}
                date={formatDisplayDate(line.date)}
                meta={`${PROOF_TYPE_LABELS[line.proofType]}${formatReferenceMeta(line.reference, line.natureCode) ? ` · ${formatReferenceMeta(line.reference, line.natureCode)}` : ''} · conf. ${Math.round(line.confidence * 100)}%`}
                amount={
                  line.amountCents != null
                    ? centsToEuroLabel(line.amountCents)
                    : undefined
                }
                badge={isDup ? 'Doublon · à classer' : 'À classer'}
                badgeTone={isDup ? 'warning' : 'default'}
                selectable={classifySelection.active}
                selected={classifySelection.isSelected(line.id)}
                onToggleSelect={() => classifySelection.toggle(line.id)}
                actions={
                  <EntityActions
                    onEdit={() =>
                      router.push({
                        pathname: '/editer/preuve',
                        params: { lineId: line.id },
                      })
                    }
                    onDelete={() =>
                      askDelete(line.id, line.label ?? 'Ligne OCR')
                    }
                  />
                }
              >
                <PrimaryButton
                  label="Rattacher à un soin"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: '/preuves/lier',
                      params: { lineId: line.id },
                    })
                  }
                />
              </InfoCard>
            );
          })
        )}
      </CollapsibleSection>

      <CollapsibleSection
        title="Validation OCR en cours"
        storageKey="srs.ui.preuves.validationOcr.expanded"
        count={pendingValidation.length}
      >
        <ListToolbar
          total={pendingValidation.length}
          itemLabel="extraction(s)"
          selectionActive={pendingSelection.active}
          selectedCount={pendingSelection.selectedCount}
          allSelected={pendingSelection.allSelected}
          onEnterSelection={pendingSelection.enter}
          onExitSelection={pendingSelection.exit}
          onSelectAll={pendingSelection.selectAll}
          onClearSelection={pendingSelection.clear}
          onDeleteSelected={() =>
            askDeleteSelected(
              pendingSelection,
              'Supprimer cette extraction ?',
              'Supprimer %n extractions ?',
            )
          }
        />
        {pendingValidation.length === 0 ? (
          <Text style={styles.empty}>
            Aucune extraction en attente de validation.
          </Text>
        ) : (
          pendingValidation.map((line) => {
            const isDup = duplicateIds.has(line.id);
            return (
              <InfoCard
                key={line.id}
                title={line.label ?? 'Extraction OCR'}
                date={formatDisplayDate(line.date)}
                meta={`${PROOF_TYPE_LABELS[line.proofType]}${formatReferenceMeta(line.reference, line.natureCode) ? ` · ${formatReferenceMeta(line.reference, line.natureCode)}` : ''} · source ${line.ocrSource}`}
                amount={
                  line.amountCents != null
                    ? centsToEuroLabel(line.amountCents)
                    : undefined
                }
                badge={isDup ? 'Doublon · à corriger' : 'À corriger'}
                badgeTone={isDup ? 'warning' : 'default'}
                selectable={pendingSelection.active}
                selected={pendingSelection.isSelected(line.id)}
                onToggleSelect={() => pendingSelection.toggle(line.id)}
                actions={
                  <EntityActions
                    onEdit={() =>
                      router.push({
                        pathname: '/preuves/valider',
                        params: { lineId: line.id },
                      })
                    }
                    onDelete={() =>
                      askDelete(line.id, line.label ?? 'Extraction OCR')
                    }
                  />
                }
              />
            );
          })
        )}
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
              meta={`${PROOF_TYPE_LABELS[line.proofType]}${formatReferenceMeta(line.reference, line.natureCode) ? ` · ${formatReferenceMeta(line.reference, line.natureCode)}` : ''}${careLabel(line.careExpenseId) ? ` · ${careLabel(line.careExpenseId)}` : ''}`}
              amount={
                line.amountCents != null
                  ? centsToEuroLabel(line.amountCents)
                  : undefined
              }
              badge="Classée"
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
            />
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
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 12,
    gap: 4,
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
});
