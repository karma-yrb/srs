import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';

type EntityActionsProps = {
  onEdit: () => void;
  onDelete: () => void;
  editLabel?: string;
  deleteLabel?: string;
};

/** Actions compactes sur une seule ligne (peu de hauteur verticale). */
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
        <Ionicons name="pencil" size={14} color={colors.accent} />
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
        <Ionicons name="trash" size={14} color={colors.danger} />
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
    gap: 8,
    marginTop: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  editChip: {
    backgroundColor: colors.accentSoft,
    borderColor: '#B7DFD6',
  },
  deleteChip: {
    backgroundColor: colors.dangerSoft,
    borderColor: '#F5C2C2',
  },
  editLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.accent,
  },
  deleteLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
  },
  pressed: {
    opacity: 0.75,
  },
});
