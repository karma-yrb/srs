import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import {
  careExpenseCategoryLabel,
  normalizeCareExpenseCategory,
} from '@/domain/careExpenseCategory';
import type { CareExpenseCategory } from '@/types/remboursement';
import { categoryTheme, tagSwatch } from '@/theme/categoryTheme';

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
  const theme = categoryTheme(normalized);

  if (!showCategory && tagLabels.length === 0) {
    return null;
  }

  return (
    <View style={styles.row}>
      {showCategory ? (
        <View
          style={[
            styles.pill,
            { backgroundColor: theme.soft, borderColor: theme.border },
          ]}
        >
          <Ionicons name={theme.icon} size={12} color={theme.tint} />
          <Text style={[styles.pillText, { color: theme.tint }]}>
            {careExpenseCategoryLabel(normalized)}
          </Text>
        </View>
      ) : null}
      {tagLabels.map((label) => {
        const swatch = tagSwatch(label);
        return (
          <View
            key={label}
            style={[
              styles.pill,
              { backgroundColor: swatch.soft, borderColor: swatch.border },
            ]}
          >
            <Text style={[styles.pillText, { color: swatch.tint }]}>{label}</Text>
          </View>
        );
      })}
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderWidth: 1,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
