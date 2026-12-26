import { router } from 'expo-router';
import { EntityActions } from '@/components/ui/EntityActions';
import { InfoCard } from '@/components/ui/InfoCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { CpamDatesBlock } from '@/components/preuves/CpamDatesBlock';
import { isCpamInformationLine } from '@/domain/cpam/cpamLineRole';
import {
  formatReferenceMeta,
  type CpamRefGroup,
} from '@/domain/cpam/cpamMatching';
import {
  queuePriorityBadge,
  type QueuePriorityResult,
} from '@/domain/preuves/queuePriority';
import {
  cpamGroupClassifyMeta,
  cpamGroupPrincipalAmountLabel,
  cpamPrincipalAmountLabel,
  datesForCpamLine,
} from '@/display/cpamScreenDisplay';
import { canSplitMutualLotLine } from '@/domain/mutuelle/mutualLotSplit';
import { colors } from '@/theme/colors';
import { PROOF_TYPE_LABELS, type ExtractedLine } from '@/types/preuve';
import { formatDisplayDate } from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';

type Props = {
  group: CpamRefGroup;
  priority?: QueuePriorityResult;
  duplicateIds: Set<string>;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
  onDeleteGroup: (group: CpamRefGroup) => void;
};

/** Carte « opération CPAM » (plusieurs lignes même réf) dans la file à classer. */
export function ClassifyGroupCard({
  group,
  priority,
  duplicateIds,
  selectable,
  selected,
  onToggleSelect,
  onDeleteGroup,
}: Props) {
  const anchor = group.lines[0];
  const hasDup = group.lines.some((line) => duplicateIds.has(line.id));
  const information = group.lines.every((line) => isCpamInformationLine(line));
  const amountLabel = cpamGroupPrincipalAmountLabel(group);
  const prioBadge = priority ? queuePriorityBadge(priority) : null;

  return (
    <InfoCard
      key={`ref-${group.matchingKey}`}
      title={group.summaryLabel}
      date={formatDisplayDate(group.date ?? priority?.resolvedDate)}
      meta={cpamGroupClassifyMeta(group, information)}
      amount={amountLabel}
      badge={
        hasDup
          ? `Doublon · opération (${group.lines.length})`
          : prioBadge
            ? `${prioBadge.label} · ${group.lines.length} lignes`
            : `Opération · ${group.lines.length} lignes`
      }
      badgeTone={hasDup ? 'warning' : prioBadge?.tone ?? 'default'}
      selectable={selectable}
      selected={selected}
      onToggleSelect={onToggleSelect}
      actions={
        <EntityActions
          onEdit={() =>
            router.push({
              pathname: '/editer/preuve',
              params: { lineId: anchor.id },
            })
          }
          onDelete={() => onDeleteGroup(group)}
        />
      }
    >
      <CpamDatesBlock dates={datesForCpamLine({ line: anchor })} />
      {information ? null : (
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
      )}
    </InfoCard>
  );
}

type LineProps = {
  line: ExtractedLine;
  priority?: QueuePriorityResult;
  isDup: boolean;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
  onDelete: (lineId: string, title: string) => void;
};

/** Ligne seule à classer (hors groupe réf). */
export function ClassifyLineCard({
  line,
  priority,
  isDup,
  selectable,
  selected,
  onToggleSelect,
  onDelete,
}: LineProps) {
  const information = isCpamInformationLine(line);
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
      title={line.label ?? 'Ligne OCR'}
      date={formatDisplayDate(displayDate)}
      meta={`${PROOF_TYPE_LABELS[line.proofType]}${line.proofType === 'releve_mutuelle' && line.paymentDate ? ` · virement ${formatDisplayDate(line.paymentDate)}` : ''}${formatReferenceMeta(line.reference, line.natureCode) ? ` · ${formatReferenceMeta(line.reference, line.natureCode)}` : ''}${line.operationNumber ? ` · n° ${line.operationNumber}` : ''} · conf. ${Math.round(line.confidence * 100)}%`}
      amount={amountLabel}
      amountTone={amountLabel ? 'paid' : 'missing'}
      badge={
        isDup
          ? prioBadge
            ? `Doublon · ${prioBadge.label}`
            : 'Doublon · à classer'
          : information
            ? 'Pour information'
            : prioBadge?.label ?? 'À classer'
      }
      badgeTone={
        isDup ? 'warning' : information ? 'cpam' : prioBadge?.tone ?? 'default'
      }
      selectable={selectable}
      selected={selected}
      onToggleSelect={onToggleSelect}
      actions={
        <EntityActions
          onEdit={() =>
            router.push({
              pathname: '/editer/preuve',
              params: { lineId: line.id },
            })
          }
          onDelete={() => onDelete(line.id, line.label ?? 'Ligne OCR')}
        />
      }
    >
      {line.proofType === 'releve_cpam' ? (
        <CpamDatesBlock dates={datesForCpamLine({ line })} />
      ) : null}
      {information ? null : (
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
      )}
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
  );
}
