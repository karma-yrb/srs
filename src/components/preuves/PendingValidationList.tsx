import { router } from 'expo-router';
import { Text, StyleSheet } from 'react-native';
import { EntityActions } from '@/components/EntityActions';
import { InfoCard } from '@/components/InfoCard';
import { ListToolbar } from '@/components/ListToolbar';
import { formatReferenceMeta } from '@/domain/cpamMatching';
import { colors } from '@/theme/colors';
import { PROOF_TYPE_LABELS, type ExtractedLine } from '@/types/preuve';
import { formatDisplayDate } from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';

type SelectionApi = {
  active: boolean;
  selectedCount: number;
  allSelected: boolean;
  isSelected: (id: string) => boolean;
  enter: () => void;
  exit: () => void;
  selectAll: () => void;
  clear: () => void;
  toggle: (id: string) => void;
};

type Props = {
  lines: ExtractedLine[];
  duplicateIds: Set<string>;
  selection: SelectionApi;
  onAskDelete: (lineId: string, title: string) => void;
  onAskDeleteSelected: () => void;
};

/** Section « Validation OCR en cours » : toolbar + cartes à corriger. */
export function PendingValidationList({
  lines,
  duplicateIds,
  selection,
  onAskDelete,
  onAskDeleteSelected,
}: Props) {
  return (
    <>
      <ListToolbar
        total={lines.length}
        itemLabel="extraction(s)"
        selectionActive={selection.active}
        selectedCount={selection.selectedCount}
        allSelected={selection.allSelected}
        onEnterSelection={selection.enter}
        onExitSelection={selection.exit}
        onSelectAll={selection.selectAll}
        onClearSelection={selection.clear}
        onDeleteSelected={onAskDeleteSelected}
      />
      {lines.length === 0 ? (
        <Text style={styles.empty}>
          Aucune extraction en attente de validation.
        </Text>
      ) : (
        lines.map((line) => {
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
              selectable={selection.active}
              selected={selection.isSelected(line.id)}
              onToggleSelect={() => selection.toggle(line.id)}
              actions={
                <EntityActions
                  onEdit={() =>
                    router.push({
                      pathname: '/preuves/valider',
                      params: { lineId: line.id },
                    })
                  }
                  onDelete={() =>
                    onAskDelete(line.id, line.label ?? 'Extraction OCR')
                  }
                />
              }
            />
          );
        })
      )}
    </>
  );
}

const styles = StyleSheet.create({
  empty: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
});
