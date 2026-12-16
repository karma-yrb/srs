/**
 * Helper suppression autour de `useConfirm` — pas de React,
 * testable en Node.
 */

export type ConfirmDeleteAsk = (options: {
  title: string;
  message: string;
  tone?: 'danger' | 'primary' | 'edit';
  confirmLabel?: string;
  cancelLabel?: string;
}) => Promise<boolean>;

export type ConfirmDeleteOptions = {
  title: string;
  message: string;
  onConfirm: () => void;
  confirmLabel?: string;
};

/**
 * Confirmation de suppression (tone danger).
 * Retourne true si l’utilisateur a confirmé.
 */
export async function confirmDelete(
  confirm: ConfirmDeleteAsk,
  options: ConfirmDeleteOptions,
): Promise<boolean> {
  const ok = await confirm({
    title: options.title,
    message: options.message,
    tone: 'danger',
    confirmLabel: options.confirmLabel ?? 'Supprimer',
  });
  if (ok) {
    options.onConfirm();
  }
  return ok;
}
