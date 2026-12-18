import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CountChip } from '@/components/CountChip';
import { colors } from '@/theme/colors';

type ListToolbarProps = {
  /** Nombre total d’éléments de la liste visible. */
  total: number;
  /** Libellé pluriel court (ex. « soin(s) », « preuve(s) »). */
  itemLabel: string;
  selectionActive: boolean;
  selectedCount: number;
  allSelected: boolean;
  onEnterSelection: () => void;
  onExitSelection: () => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onDeleteSelected: () => void;
  /** Masquer le bouton sélection (liste vide). */
  allowSelection?: boolean;
};

/**
 * En-tête de liste : compteur + bascule sélection / barre d’actions en lot.
 * Actions compactes (prefs UI).
 */
export function ListToolbar({
  total,
  itemLabel,
  selectionActive,
  selectedCount,
  allSelected,
  onEnterSelection,
  onExitSelection,
  onSelectAll,
  onClearSelection,
  onDeleteSelected,
  allowSelection = true,
}: ListToolbarProps) {
  return (
    <View style={styles.wrap}>
      <CountChip count={total} label={itemLabel} />
      {selectionActive ? (
        <View style={styles.actions}>
          <Text style={styles.selectedLabel}>
            {selectedCount} sélectionné{selectedCount > 1 ? 's' : ''}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={allSelected ? 'Tout désélectionner' : 'Tout sélectionner'}
            onPress={allSelected ? onClearSelection : onSelectAll}
            style={({ pressed }) => [styles.chip, styles.neutralChip, pressed && styles.pressed]}
          >
            <Ionicons
              name={allSelected ? 'checkbox-outline' : 'square-outline'}
              size={14}
              color={colors.edit}
            />
            <Text style={styles.editLabel}>
              {allSelected ? 'Aucun' : 'Tout'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Supprimer la sélection"
            disabled={selectedCount === 0}
            onPress={onDeleteSelected}
            style={({ pressed }) => [
              styles.chip,
              styles.deleteChip,
              selectedCount === 0 && styles.disabled,
              pressed && selectedCount > 0 && styles.pressed,
            ]}
          >
            <Ionicons name="trash" size={13} color={colors.danger} />
            <Text style={styles.deleteLabel}>Supprimer</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Annuler la sélection"
            onPress={onExitSelection}
            style={({ pressed }) => [styles.chip, styles.neutralChip, pressed && styles.pressed]}
          >
            <Text style={styles.neutralLabel}>Annuler</Text>
          </Pressable>
        </View>
      ) : allowSelection && total > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sélection multiple"
          onPress={onEnterSelection}
          style={({ pressed }) => [styles.chip, styles.neutralChip, pressed && styles.pressed]}
        >
          <Ionicons name="checkbox-outline" size={14} color={colors.edit} />
          <Text style={styles.editLabel}>Sélectionner</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  selectedLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  neutralChip: {
    backgroundColor: colors.editSoft,
    borderColor: colors.editBorder,
  },
  deleteChip: {
    backgroundColor: colors.dangerSoft,
    borderColor: colors.dangerBorder,
  },
  editLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.edit,
  },
  deleteLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.danger,
  },
  neutralLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  disabled: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.75,
  },
});
