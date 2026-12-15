import { StyleSheet, View } from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';

type EntityActionsProps = {
  onEdit: () => void;
  onDelete: () => void;
  editLabel?: string;
  deleteLabel?: string;
};

/** Actions Modifier / Supprimer pour les listes (web desktop + mobile). */
export function EntityActions({
  onEdit,
  onDelete,
  editLabel = 'Modifier',
  deleteLabel = 'Supprimer',
}: EntityActionsProps) {
  return (
    <View style={styles.row}>
      <View style={styles.flex}>
        <PrimaryButton label={editLabel} variant="secondary" onPress={onEdit} />
      </View>
      <View style={styles.flex}>
        <PrimaryButton label={deleteLabel} variant="danger" onPress={onDelete} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  flex: {
    flex: 1,
  },
});
