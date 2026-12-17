import { StyleSheet, Text, View } from 'react-native';
import {
  careExpenseCategoryLabel,
  normalizeCareExpenseCategory,
} from '@/domain/careExpenseCategory';
import type { CareExpenseCategory } from '@/types/remboursement';
import { colors } from '@/theme/colors';

type CarePillsProps = {
  category?: CareExpenseCategory | null;
  tagLabels?: string[];
  /** Affiche la pastille catégorie même si `autre`. */
  showAutre?: boolean;
};

/** Pastilles catégorie + tags sous le titre d’un soin. */
export function CarePills({
  category,
  tagLabels = [],
  showAutre = false,
}: CarePillsProps) {
  const normalized = normalizeCareExpenseCategory(category);
  const showCategory = showAutre || normalized !== 'autre' || Boolean(category);

  if (!showCategory && tagLabels.length === 0) {
    return null;
  }

  return (
    <View style={styles.row}>
      {showCategory ? (
        <View style={[styles.pill, styles.category]}>
          <Text style={[styles.pillText, styles.categoryText]}>
            {careExpenseCategoryLabel(normalized)}
          </Text>
        </View>
      ) : null}
      {tagLabels.map((label) => (
        <View key={label} style={styles.pill}>
          <Text style={styles.pillText}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    backgroundColor: colors.editSoft,
    borderWidth: 1,
    borderColor: colors.editBorder,
  },
  category: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.edit,
  },
  categoryText: {
    color: colors.accent,
  },
});
