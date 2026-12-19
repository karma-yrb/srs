import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import {
  PWA_BASE_PATH,
  PWA_VERSION_POLL_MS,
  captureReloadHref,
  fetchRemoteVersion,
  readDismissedVersion,
  saveDismissedVersion,
  saveReloadHref,
  shouldShowUpdateOffer,
} from '@/lib/pwaUpdate';
import { APP_VERSION } from '@/version';

type PwaUpdateState = {
  availableVersion: string | null;
  dismiss: () => void;
  reload: () => Promise<void>;
};

async function activateWaitingWorker(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration(
      `${PWA_BASE_PATH}/`,
    );
    await registration?.update();
    registration?.waiting?.postMessage({ type: 'SKIP_WAITING' });
  } catch {
    // hors ligne / SW indisponible : le rechargement réseau suffit
  }
}

export function usePwaUpdate(): PwaUpdateState {
  const [remoteVersion, setRemoteVersion] = useState<string | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(() =>
    Platform.OS === 'web' ? readDismissedVersion() : null,
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      return;
    }

    let cancelled = false;

    const check = async () => {
      const remote = await fetchRemoteVersion(window.location.origin);
      if (!cancelled && remote) {
        setRemoteVersion(remote);
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        try {
          const registration = await navigator.serviceWorker.getRegistration(
            `${PWA_BASE_PATH}/`,
          );
          await registration?.update();
        } catch {
          // ignore
        }
      }
    };

    void check();
    const timer = window.setInterval(() => {
      void check();
    }, PWA_VERSION_POLL_MS);

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void check();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    let registration: ServiceWorkerRegistration | undefined;
    const onUpdateFound = () => {
      void check();
    };

    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistration(`${PWA_BASE_PATH}/`)
        .then((reg) => {
          if (cancelled || !reg) {
            return;
          }
          registration = reg;
          reg.addEventListener('updatefound', onUpdateFound);
        });
    }

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      registration?.removeEventListener('updatefound', onUpdateFound);
    };
  }, []);

  const offeredVersion =
    remoteVersion &&
    shouldShowUpdateOffer(APP_VERSION, remoteVersion, dismissedVersion)
      ? remoteVersion
      : null;

  const dismiss = useCallback(() => {
    const version = offeredVersion ?? remoteVersion;
    if (!version) {
      return;
    }
    saveDismissedVersion(version);
    setDismissedVersion(version);
  }, [offeredVersion, remoteVersion]);

  const reload = useCallback(async () => {
    if (typeof window === 'undefined') {
      return;
    }
    saveReloadHref(captureReloadHref(window.location));
    await activateWaitingWorker();
    window.location.reload();
  }, []);

  return {
    availableVersion: offeredVersion,
    dismiss,
    reload,
  };
}
