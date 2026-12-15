import { StyleSheet, View } from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';

type EditFormActionsProps = {
  onSave: () => void;
  onCancel: () => void;
  onDelete: () => void;
};

/**
 * Actions d’édition compactes : Enregistrer + Annuler sur une ligne,
 * Supprimer en dessous (évite qu’Annuler soit hors écran).
 */
export function EditFormActions({
  onSave,
  onCancel,
  onDelete,
}: EditFormActionsProps) {
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <PrimaryButton label="Enregistrer" onPress={onSave} />
        </View>
        <View style={styles.flex}>
          <PrimaryButton label="Annuler" variant="secondary" onPress={onCancel} />
        </View>
      </View>
      <PrimaryButton label="Supprimer" variant="danger" onPress={onDelete} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  flex: {
    flex: 1,
  },
});
