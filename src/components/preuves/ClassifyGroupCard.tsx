import { router } from 'expo-router';
import { EntityActions } from '@/components/EntityActions';
import { InfoCard } from '@/components/InfoCard';
import { PrimaryButton } from '@/components/PrimaryButton';
import {
  formatReferenceMeta,
  groupComparableAmountCents,
  type CpamRefGroup,
} from '@/domain/cpamMatching';
import { PROOF_TYPE_LABELS, type ExtractedLine } from '@/types/preuve';
import { formatDisplayDate } from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';

type Props = {
  group: CpamRefGroup;
  duplicateIds: Set<string>;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
  onDeleteGroup: (group: CpamRefGroup) => void;
};

/** Carte « opération CPAM » (plusieurs lignes même réf) dans la file à classer. */
export function ClassifyGroupCard({
  group,
  duplicateIds,
  selectable,
  selected,
  onToggleSelect,
  onDeleteGroup,
}: Props) {
  const anchor = group.lines[0];
  const hasDup = group.lines.some((line) => duplicateIds.has(line.id));
  const comparable = groupComparableAmountCents(group);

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

type LineProps = {
  line: ExtractedLine;
  isDup: boolean;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
  onDelete: (lineId: string, title: string) => void;
};

/** Ligne seule à classer (hors groupe réf). */
export function ClassifyLineCard({
  line,
  isDup,
  selectable,
  selected,
  onToggleSelect,
  onDelete,
}: LineProps) {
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
}
