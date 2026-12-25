import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CareAmountLabel } from '@/components/soins/CareAmountLabel';
import { CarePills } from '@/components/soins/CarePills';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { careStatusLabel } from '@/domain/soin/careStatus';
import { resolveTagLabels, type TagEntry } from '@/domain/soin/careTags';
import { colors } from '@/theme/colors';
import type {
  CareExpense,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';
import { formatDisplayDate } from '@/utils/date';

type Props = {
  care: CareExpense;
  tagVocabulary: TagEntry[];
  cpam?: CpamReimbursement;
  mutual?: MutualReimbursement;
  reasons?: string[];
  batchLinkCount?: number;
  onPress: () => void;
  onBatchPress?: () => void;
};

/** Carte de soin proposée au rattachement. */
export function CareLinkRow({
  care,
  tagVocabulary,
  cpam,
  mutual,
  reasons,
  batchLinkCount,
  onPress,
  onBatchPress,
}: Props) {
  const row = (
    <Pressable style={styles.careRow} onPress={onPress}>
      <View style={styles.careMain}>
        <Text style={styles.careDate}>{formatDisplayDate(care.careDate)}</Text>
        <Text style={styles.careTitle}>{care.label}</Text>
        <CarePills
          category={care.category}
          tagLabels={resolveTagLabels(tagVocabulary, care.tags)}
        />
        <Text style={styles.careMeta}>
          {care.practitioner ? `${care.practitioner} · ` : ''}
          {careStatusLabel(care.status)}
        </Text>
        {reasons && reasons.length > 0 ? (
          <Text style={styles.careReasons}>
            {reasons.slice(0, 3).join(' · ')}
          </Text>
        ) : null}
      </View>
      <CareAmountLabel care={care} cpam={cpam} mutual={mutual} />
    </Pressable>
  );

  if (!reasons) {
    return row;
  }

  return (
    <View style={styles.suggestBlock}>
      {row}
      {batchLinkCount && onBatchPress ? (
        <PrimaryButton
          label={`Rattacher les ${batchLinkCount} lignes de l’opération`}
          variant="secondary"
          onPress={onBatchPress}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  suggestBlock: {
    gap: 8,
  },
  careRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
  },
  careMain: {
    flex: 1,
    gap: 3,
  },
  careDate: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.accent,
    letterSpacing: 0.2,
  },
  careTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  careMeta: {
    fontSize: 12,
    color: colors.textMuted,
  },
  careReasons: {
    fontSize: 12,
    color: colors.accent,
    lineHeight: 16,
  },
});
