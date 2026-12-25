import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  filterTagVocabulary,
  formatTagLabel,
  type TagEntry,
} from '@/domain/soin/careTags';
import { colors } from '@/theme/colors';
import { tagSwatch } from '@/theme/categoryTheme';

type TagPickerProps = {
  label?: string;
  vocabulary: TagEntry[];
  /** Ids de tags sélectionnés sur le soin. */
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  /** Crée / retrouve un tag dans le vocabulaire et renvoie l’entrée. */
  onEnsureTag: (label: string) => TagEntry;
  /** Libellés suggérés soft (jamais pré-cochés). */
  softSuggestions?: string[];
};

export function TagPicker({
  label = 'Tags',
  vocabulary,
  selectedIds,
  onChange,
  onEnsureTag,
  softSuggestions = [],
}: TagPickerProps) {
  const [query, setQuery] = useState('');
  const selected = useMemo(() => {
    const byId = new Map(vocabulary.map((entry) => [entry.id, entry]));
    return selectedIds
      .map((id) => byId.get(id))
      .filter((entry): entry is TagEntry => Boolean(entry));
  }, [selectedIds, vocabulary]);

  const suggestions = useMemo(
    () => filterTagVocabulary(vocabulary, query, 10),
    [query, vocabulary],
  );

  const softUnselected = useMemo(() => {
    const selectedKeys = new Set(
      selected.map((entry) => entry.label.toLowerCase()),
    );
    return softSuggestions.filter(
      (item) => !selectedKeys.has(formatTagLabel(item).toLowerCase()),
    );
  }, [selected, softSuggestions]);

  function toggleId(id: string) {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((item) => item !== id));
      return;
    }
    onChange([...selectedIds, id]);
  }

  function addLabel(raw: string) {
    const formatted = formatTagLabel(raw);
    if (!formatted) {
      return;
    }
    const entry = onEnsureTag(formatted);
    if (!selectedIds.includes(entry.id)) {
      onChange([...selectedIds, entry.id]);
    }
    setQuery('');
  }

  const canCreate =
    formatTagLabel(query).length > 0 &&
    !suggestions.some(
      (entry) =>
        entry.label.toLowerCase() === formatTagLabel(query).toLowerCase(),
    );

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>

      {selected.length > 0 ? (
        <View style={styles.row}>
          {selected.map((entry) => {
            const swatch = tagSwatch(entry.label);
            return (
              <Pressable
                key={entry.id}
                accessibilityRole="button"
                onPress={() => toggleId(entry.id)}
                style={[
                  styles.chip,
                  {
                    borderColor: swatch.tint,
                    backgroundColor: swatch.soft,
                    borderWidth: 2,
                  },
                ]}
              >
                <Text style={[styles.chipLabel, { color: swatch.tint }]}>
                  {entry.label} ×
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {softUnselected.length > 0 ? (
        <View style={styles.softBlock}>
          <Text style={styles.softHint}>Suggestions (optionnel)</Text>
          <View style={styles.row}>
            {softUnselected.map((item) => (
              <Pressable
                key={item}
                accessibilityRole="button"
                onPress={() => addLabel(item)}
                style={[styles.chip, styles.chipSoft]}
              >
                <Text style={[styles.chipLabel, styles.chipSoftLabel]}>
                  + {item}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Ajouter un tag…"
        placeholderTextColor={colors.textMuted}
        autoCapitalize="sentences"
        style={styles.input}
        onSubmitEditing={() => {
          if (formatTagLabel(query)) {
            addLabel(query);
          }
        }}
      />

      {query.trim() || suggestions.length > 0 ? (
        <View style={styles.row}>
          {suggestions
            .filter((entry) => !selectedIds.includes(entry.id))
            .map((entry) => {
              const swatch = tagSwatch(entry.label);
              return (
                <Pressable
                  key={entry.id}
                  accessibilityRole="button"
                  onPress={() => toggleId(entry.id)}
                  style={[
                    styles.chip,
                    {
                      borderColor: swatch.border,
                      backgroundColor: swatch.soft,
                    },
                  ]}
                >
                  <Text style={[styles.chipLabel, { color: swatch.tint }]}>
                    {entry.label}
                  </Text>
                </Pressable>
              );
            })}
          {canCreate ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => addLabel(query)}
              style={[styles.chip, styles.chipCreate]}
            >
              <Text style={[styles.chipLabel, styles.chipCreateLabel]}>
                Créer « {formatTagLabel(query)} »
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  softBlock: {
    gap: 6,
  },
  softHint: {
    fontSize: 12,
    color: colors.textMuted,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  chipSoft: {
    borderStyle: 'dashed',
    borderColor: colors.editBorder,
    backgroundColor: colors.editSoft,
  },
  chipCreate: {
    borderColor: colors.editBorder,
    backgroundColor: colors.editSoft,
  },
  chipLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  chipLabelSelected: {
    color: colors.accent,
  },
  chipSoftLabel: {
    color: colors.edit,
  },
  chipCreateLabel: {
    color: colors.edit,
  },
});
