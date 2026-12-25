import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ConfirmModal,
  type ConfirmTone,
} from '@/components/ui/ConfirmModal';

export type ConfirmOptions = {
  title: string;
  message: string;
  items?: string[];
  moreLabel?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
};

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

type PendingConfirm = ConfirmOptions & {
  resolve: (value: boolean) => void;
};

const ConfirmContext = createContext<ConfirmFn | null>(null);

const DEFAULTS: Record<
  ConfirmTone,
  { confirmLabel: string; cancelLabel: string }
> = {
  danger: { confirmLabel: 'Supprimer', cancelLabel: 'Annuler' },
  primary: { confirmLabel: 'Valider', cancelLabel: 'Annuler' },
  edit: { confirmLabel: 'Enregistrer', cancelLabel: 'Annuler' },
};

export function ConfirmDialogProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const pendingRef = useRef<PendingConfirm | null>(null);

  const close = useCallback((value: boolean) => {
    const current = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    current?.resolve(value);
  }, []);

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      // Une seule confirmation à la fois : annuler la précédente.
      if (pendingRef.current) {
        pendingRef.current.resolve(false);
      }
      const next: PendingConfirm = { ...options, resolve };
      pendingRef.current = next;
      setPending(next);
    });
  }, []);

  const tone = pending?.tone ?? 'primary';
  const defaults = DEFAULTS[tone];

  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <ConfirmModal
        visible={pending != null}
        title={pending?.title ?? ''}
        message={pending?.message ?? ''}
        items={pending?.items}
        moreLabel={pending?.moreLabel}
        confirmLabel={pending?.confirmLabel ?? defaults.confirmLabel}
        cancelLabel={pending?.cancelLabel ?? defaults.cancelLabel}
        tone={tone}
        onCancel={() => close(false)}
        onConfirm={() => close(true)}
      />
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext);
  if (!confirm) {
    throw new Error('useConfirm doit être utilisé dans ConfirmDialogProvider');
  }
  return confirm;
}

export {
  confirmDelete,
  type ConfirmDeleteOptions,
} from '@/state/confirmDelete';
