import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CARE_EXPENSE_CATEGORY_OPTIONS,
  type CareExpenseCategory,
} from '@/domain/careExpenseCategory';
import type { TagEntry } from '@/domain/careTags';
import { colors } from '@/theme/colors';
import { categoryTheme, tagSwatch } from '@/theme/categoryTheme';

type CareFilterBarProps = {
  categories: CareExpenseCategory[];
  onCategoriesChange: (value: CareExpenseCategory[]) => void;
  tagIds: string[];
  onTagIdsChange: (value: string[]) => void;
  vocabulary: TagEntry[];
};

function toggleInList<T extends string>(list: T[], value: T): T[] {
  return list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value];
}

/** Filtre multi-sélection catégorie puis tags (Synthèse / Soins). */
export function CareFilterBar({
  categories,
  onCategoriesChange,
  tagIds,
  onTagIdsChange,
  vocabulary,
}: CareFilterBarProps) {
  // Tags sélectionnés toujours visibles + fréquents (évite de « perdre »
  // un tag perso comme « Remplaçant » hors du top 8).
  const frequentTags = (() => {
    const sorted = [...vocabulary].sort(
      (a, b) =>
        b.usageCount - a.usageCount || a.label.localeCompare(b.label, 'fr'),
    );
    const selected = sorted.filter((entry) => tagIds.includes(entry.id));
    const selectedSet = new Set(selected.map((entry) => entry.id));
    const rest = sorted
      .filter((entry) => !selectedSet.has(entry.id))
      .slice(0, 16);
    return [...selected, ...rest];
  })();

  const hasFilter = categories.length > 0 || tagIds.length > 0;

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={styles.label}>Filtrer</Text>
        {hasFilter ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onCategoriesChange([]);
              onTagIdsChange([]);
            }}
          >
            <Text style={styles.clear}>Effacer</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.row}>
        {CARE_EXPENSE_CATEGORY_OPTIONS.map((option) => {
          const selected = categories.includes(option.value);
          const theme = categoryTheme(option.value);
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              onPress={() =>
                onCategoriesChange(toggleInList(categories, option.value))
              }
              style={[
                styles.chip,
                {
                  borderColor: selected ? theme.tint : theme.border,
                  backgroundColor: theme.soft,
                  borderWidth: selected ? 2 : 1,
                },
              ]}
            >
              <Ionicons name={theme.icon} size={14} color={theme.tint} />
              <Text style={[styles.chipLabel, { color: theme.tint }]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {frequentTags.length > 0 ? (
        <View style={styles.row}>
          {frequentTags.map((entry) => {
            const selected = tagIds.includes(entry.id);
            const swatch = tagSwatch(entry.label);
            return (
              <Pressable
                key={entry.id}
                accessibilityRole="button"
                onPress={() => onTagIdsChange(toggleInList(tagIds, entry.id))}
                style={[
                  styles.chip,
                  {
                    borderColor: selected ? swatch.tint : swatch.border,
                    backgroundColor: swatch.soft,
                    borderWidth: selected ? 2 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipLabel,
                    { color: swatch.tint },
                    selected && styles.tagLabelSelected,
                  ]}
                >
                  {entry.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  clear: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.edit,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  tagLabelSelected: {
    fontWeight: '700',
  },
});
