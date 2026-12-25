import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CountChip } from '@/components/ui/CountChip';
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
  /**
   * Compteur sur sa propre ligne ; actions de sélection sur une seule ligne
   * (listes de soins).
   */
  splitCount?: boolean;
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
  splitCount = false,
}: ListToolbarProps) {
  const selectAllButton = (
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
        {splitCount
          ? allSelected
            ? 'Aucun'
            : 'Tout sélectionner'
          : allSelected
            ? 'Aucun'
            : 'Tout'}
      </Text>
    </Pressable>
  );

  const selectionActions = (
    <View style={[styles.actions, splitCount && styles.actionsSingleLine]}>
      <Text style={styles.selectedLabel} numberOfLines={1}>
        {selectedCount} sélectionné{selectedCount > 1 ? 's' : ''}
      </Text>
      {selectAllButton}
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
  );

  const enterButton =
    allowSelection && total > 0 ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Sélection multiple"
        onPress={onEnterSelection}
        style={({ pressed }) => [styles.chip, styles.neutralChip, pressed && styles.pressed]}
      >
        <Ionicons name="checkbox-outline" size={14} color={colors.edit} />
        <Text style={styles.editLabel}>Sélectionner</Text>
      </Pressable>
    ) : null;

  if (splitCount) {
    return (
      <View style={styles.splitWrap}>
        <View style={styles.splitCountRow}>
          <CountChip count={total} label={itemLabel} />
          {selectionActive ? (
            <Text
              style={styles.selectedLabel}
              accessibilityLabel={`${selectedCount} sélectionné${
                selectedCount > 1 ? 's' : ''
              }`}
            >
              {selectedCount} sélectionné{selectedCount > 1 ? 's' : ''}
            </Text>
          ) : (
            enterButton
          )}
        </View>
        {selectionActive ? (
          <View style={styles.actionsSingleLine}>
            {selectAllButton}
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
              style={({ pressed }) => [
                styles.chip,
                styles.neutralChip,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.neutralLabel}>Annuler</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <CountChip count={total} label={itemLabel} />
      {selectionActive ? selectionActions : enterButton}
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
  splitWrap: {
    gap: 10,
  },
  splitCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  actionsSingleLine: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: 6,
  },
  selectedLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
    flexShrink: 0,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    flexShrink: 0,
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
