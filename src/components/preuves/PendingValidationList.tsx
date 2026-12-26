import { router } from 'expo-router';
import { Text, StyleSheet } from 'react-native';
import { EntityActions } from '@/components/ui/EntityActions';
import { InfoCard } from '@/components/ui/InfoCard';
import { ListToolbar } from '@/components/ui/ListToolbar';
import { CpamDatesBlock } from '@/components/preuves/CpamDatesBlock';
import { isCpamInformationLine } from '@/domain/cpam/cpamLineRole';
import { formatReferenceMeta } from '@/domain/cpam/cpamMatching';
import {
  queuePriorityBadge,
  type QueuePriorityResult,
} from '@/domain/preuves/queuePriority';
import {
  cpamPrincipalAmountLabel,
  datesForCpamLine,
} from '@/display/cpamScreenDisplay';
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
  priorityById?: Record<string, QueuePriorityResult>;
  duplicateIds: Set<string>;
  selection: SelectionApi;
  onAskDelete: (lineId: string, title: string) => void;
  onAskDeleteSelected: () => void;
};

/** Section « Validation OCR en cours » : toolbar + cartes triées par priorité. */
export function PendingValidationList({
  lines,
  priorityById,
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
          const information = isCpamInformationLine(line);
          const priority = priorityById?.[line.id];
          const prioBadge = priority ? queuePriorityBadge(priority) : null;
          const displayDate = line.date ?? priority?.resolvedDate;
          const amountLabel =
            line.proofType === 'releve_cpam'
              ? cpamPrincipalAmountLabel(line)
              : line.amountCents != null && line.amountCents !== 0
                ? centsToEuroLabel(line.amountCents)
                : undefined;
          return (
            <InfoCard
              key={line.id}
              title={line.label ?? 'Extraction OCR'}
              date={formatDisplayDate(displayDate)}
              meta={`${PROOF_TYPE_LABELS[line.proofType]}${line.proofType === 'releve_mutuelle' && line.paymentDate ? ` · virement ${formatDisplayDate(line.paymentDate)}` : ''}${formatReferenceMeta(line.reference, line.natureCode) ? ` · ${formatReferenceMeta(line.reference, line.natureCode)}` : ''}${line.operationNumber ? ` · n° ${line.operationNumber}` : ''} · source ${line.ocrSource}`}
              amount={amountLabel}
              amountTone={amountLabel ? 'paid' : 'missing'}
              badge={
                isDup
                  ? prioBadge
                    ? `Doublon · ${prioBadge.label}`
                    : 'Doublon · à corriger'
                  : information
                    ? 'Pour information'
                    : prioBadge?.label ?? 'À corriger'
              }
              badgeTone={
                isDup
                  ? 'warning'
                  : information
                    ? 'cpam'
                    : prioBadge?.tone ?? 'default'
              }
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
            >
              {line.proofType === 'releve_cpam' ? (
                <CpamDatesBlock dates={datesForCpamLine({ line })} />
              ) : line.proofType === 'virement_banque' && line.date ? (
                <CpamDatesBlock dates={{ bankCreditDate: line.date }} />
              ) : null}
            </InfoCard>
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
