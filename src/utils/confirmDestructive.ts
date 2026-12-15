import { Alert, Platform } from 'react-native';

/**
 * Confirmation avant suppression.
 * Sur web : `window.confirm` (clair desktop + mobile).
 * Sur natif : `Alert` avec bouton destructif.
 */
export function confirmDestructive(
  title: string,
  message: string,
  onConfirm: () => void,
): void {
  if (Platform.OS === 'web') {
    const ok =
      typeof globalThis !== 'undefined' &&
      'confirm' in globalThis &&
      globalThis.confirm(`${title}\n\n${message}`);
    if (ok) {
      onConfirm();
    }
    return;
  }

  Alert.alert(title, message, [
    { text: 'Annuler', style: 'cancel' },
    { text: 'Supprimer', style: 'destructive', onPress: onConfirm },
  ]);
}
