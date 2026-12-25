import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CARE_EXPENSE_CATEGORY_OPTIONS,
  type CareExpenseCategory,
} from '@/domain/soin/careExpenseCategory';
import type { TagEntry } from '@/domain/soin/careTags';
import { colors } from '@/theme/colors';
import { categoryTheme, tagSwatch } from '@/theme/categoryTheme';
import { loadJson, saveJson } from '@/utils/persist';

type CareFilterBarProps = {
  categories: CareExpenseCategory[];
  onCategoriesChange: (value: CareExpenseCategory[]) => void;
  tagIds: string[];
  onTagIdsChange: (value: string[]) => void;
  vocabulary: TagEntry[];
  /** Replie les puces derrière un en-tête. Défaut : accordéon. */
  collapsible?: boolean;
  /** Clé localStorage pour mémoriser plié / déplié. */
  storageKey?: string;
  /** État initial si aucune préférence enregistrée. */
  defaultExpanded?: boolean;
  /** Puces neutres : une seule teinte à la sélection. */
  discrete?: boolean;
};

function toggleInList<T extends string>(list: T[], value: T): T[] {
  return list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value];
}

/** Filtre multi-sélection catégorie puis tags, accordéon replié par défaut. */
export function CareFilterBar({
  categories,
  onCategoriesChange,
  tagIds,
  onTagIdsChange,
  vocabulary,
  collapsible = true,
  storageKey,
  defaultExpanded = false,
  discrete = true,
}: CareFilterBarProps) {
  const [expanded, setExpanded] = useState(() => {
    if (!collapsible) {
      return true;
    }
    if (storageKey) {
      return loadJson<boolean>(storageKey, defaultExpanded);
    }
    return defaultExpanded;
  });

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

  const activeCount = categories.length + tagIds.length;
  const hasFilter = activeCount > 0;
  const showChips = !collapsible || expanded;

  function toggleExpanded() {
    setExpanded((prev) => {
      const next = !prev;
      if (storageKey) {
        saveJson(storageKey, next);
      }
      return next;
    });
  }

  function clearFilters() {
    onCategoriesChange([]);
    onTagIdsChange([]);
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        {collapsible ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            accessibilityLabel={`Filtrer${
              hasFilter ? `, ${activeCount} actif${activeCount > 1 ? 's' : ''}` : ''
            }. ${expanded ? 'Replier' : 'Déplier'}`}
            onPress={toggleExpanded}
            style={({ pressed }) => [
              styles.toggle,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name={expanded ? 'chevron-down' : 'chevron-forward'}
              size={16}
              color={colors.textMuted}
            />
            <Text style={styles.label}>Filtrer</Text>
            {hasFilter ? (
              <View style={styles.countChip}>
                <Text style={styles.countText}>{activeCount}</Text>
              </View>
            ) : null}
          </Pressable>
        ) : (
          <Text style={styles.label}>Filtrer</Text>
        )}
        {hasFilter ? (
          <Pressable accessibilityRole="button" onPress={clearFilters}>
            <Text style={styles.clear}>Effacer</Text>
          </Pressable>
        ) : null}
      </View>

      {showChips ? (
        <>
          <View style={styles.row}>
            {CARE_EXPENSE_CATEGORY_OPTIONS.map((option) => {
              const selected = categories.includes(option.value);
              const theme = categoryTheme(option.value);
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() =>
                    onCategoriesChange(toggleInList(categories, option.value))
                  }
                  style={[
                    styles.chip,
                    discrete
                      ? selected
                        ? styles.chipDiscreteSelected
                        : styles.chipDiscrete
                      : {
                          borderColor: selected ? theme.tint : theme.border,
                          backgroundColor: theme.soft,
                          borderWidth: selected ? 2 : 1,
                        },
                  ]}
                >
                  <Ionicons
                    name={theme.icon}
                    size={14}
                    color={
                      discrete
                        ? selected
                          ? colors.iconSynthese
                          : colors.textMuted
                        : theme.tint
                    }
                  />
                  <Text
                    style={[
                      styles.chipLabel,
                      discrete
                        ? selected
                          ? styles.chipDiscreteLabelSelected
                          : styles.chipDiscreteLabel
                        : { color: theme.tint },
                    ]}
                  >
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
                    accessibilityState={{ selected }}
                    onPress={() =>
                      onTagIdsChange(toggleInList(tagIds, entry.id))
                    }
                    style={[
                      styles.chip,
                      discrete
                        ? selected
                          ? styles.chipDiscreteSelected
                          : styles.chipDiscrete
                        : {
                            borderColor: selected ? swatch.tint : swatch.border,
                            backgroundColor: swatch.soft,
                            borderWidth: selected ? 2 : 1,
                          },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipLabel,
                        discrete
                          ? selected
                            ? styles.chipDiscreteLabelSelected
                            : styles.chipDiscreteLabel
                          : { color: swatch.tint },
                        selected && !discrete && styles.tagLabelSelected,
                      ]}
                    >
                      {entry.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </>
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
    gap: 8,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
    paddingVertical: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  countChip: {
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: colors.iconSyntheseSoft,
    alignItems: 'center',
  },
  countText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.iconSynthese,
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
  chipDiscrete: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipDiscreteSelected: {
    borderWidth: 1,
    borderColor: colors.iconSynthese,
    backgroundColor: colors.iconSyntheseSoft,
  },
  chipLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  chipDiscreteLabel: {
    color: colors.textMuted,
  },
  chipDiscreteLabelSelected: {
    color: colors.iconSynthese,
  },
  tagLabelSelected: {
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.75,
  },
});
