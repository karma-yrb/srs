import { StyleSheet, View } from 'react-native';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useConfirm } from '@/state/ConfirmDialog';

type EditFormActionsProps = {
  onSave: () => void;
  onCancel: () => void;
  onDelete: () => void;
  /** Libellé / contexte pour la confirmation d’enregistrement. */
  saveMessage?: string;
};

/**
 * Actions d’édition compactes : Enregistrer + Annuler sur une ligne,
 * Supprimer en dessous (évite qu’Annuler soit hors écran).
 * Enregistrer passe par une modal interne (pas de fenêtre système).
 */
export function EditFormActions({
  onSave,
  onCancel,
  onDelete,
  saveMessage = 'Les champs modifiés seront enregistrés.',
}: EditFormActionsProps) {
  const confirm = useConfirm();

  function askSave() {
    void confirm({
      title: 'Enregistrer les modifications ?',
      message: saveMessage,
      tone: 'edit',
      confirmLabel: 'Enregistrer',
    }).then((ok) => {
      if (ok) {
        onSave();
      }
    });
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <PrimaryButton label="Enregistrer" onPress={askSave} />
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
