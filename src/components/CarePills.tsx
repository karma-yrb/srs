import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import {
  careExpenseCategoryLabel,
  normalizeCareExpenseCategory,
} from '@/domain/soin/careExpenseCategory';
import type { CareExpenseCategory } from '@/types/remboursement';
import { categoryTheme, tagSwatch } from '@/theme/categoryTheme';
import { colors } from '@/theme/colors';

type CarePillsProps = {
  category?: CareExpenseCategory | null;
  tagLabels?: string[];
  /** Affiche la pastille catégorie même si `autre`. */
  showAutre?: boolean;
  /** Pastilles neutres (Synthèse) : moins de couleurs simultanées. */
  discrete?: boolean;
};

/** Pastilles catégorie + tags sous le titre d’un soin. */
export function CarePills({
  category,
  tagLabels = [],
  showAutre = false,
  discrete = false,
}: CarePillsProps) {
  const normalized = normalizeCareExpenseCategory(category);
  const showCategory = showAutre || normalized !== 'autre' || Boolean(category);
  const theme = categoryTheme(normalized);
  const discreteTint = colors.textMuted;

  if (!showCategory && tagLabels.length === 0) {
    return null;
  }

  return (
    <View style={styles.row}>
      {showCategory ? (
        <View
          style={[
            styles.pill,
            discrete
              ? styles.pillDiscrete
              : { backgroundColor: theme.soft, borderColor: theme.border },
          ]}
        >
          <Ionicons
            name={theme.icon}
            size={12}
            color={discrete ? discreteTint : theme.tint}
          />
          <Text
            style={[
              styles.pillText,
              { color: discrete ? discreteTint : theme.tint },
            ]}
          >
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
              discrete
                ? styles.pillDiscrete
                : { backgroundColor: swatch.soft, borderColor: swatch.border },
            ]}
          >
            <Text
              style={[
                styles.pillText,
                { color: discrete ? discreteTint : swatch.tint },
              ]}
            >
              {label}
            </Text>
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
  pillDiscrete: {
    backgroundColor: colors.surfaceMuted,
    borderColor: colors.border,
  },
});
