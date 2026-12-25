import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';

type EntityActionsProps = {
  onEdit: () => void;
  onDelete: () => void;
  editLabel?: string;
  deleteLabel?: string;
};

/** Pastilles compactes à coller sur la ligne titre / meta (pas de ligne dédiée). */
export function EntityActions({
  onEdit,
  onDelete,
  editLabel = 'Modifier',
  deleteLabel = 'Supprimer',
}: EntityActionsProps) {
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={editLabel}
        onPress={onEdit}
        style={({ pressed }) => [styles.chip, styles.editChip, pressed && styles.pressed]}
      >
        <Ionicons name="pencil" size={13} color={colors.edit} />
        <Text style={styles.editLabel}>{editLabel}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={deleteLabel}
        onPress={onDelete}
        style={({ pressed }) => [
          styles.chip,
          styles.deleteChip,
          pressed && styles.pressed,
        ]}
      >
        <Ionicons name="trash" size={13} color={colors.danger} />
        <Text style={styles.deleteLabel}>{deleteLabel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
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
  },
  editChip: {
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
  pressed: {
    opacity: 0.75,
  },
});
