/**
 * Détection d’une nouvelle version web / PWA, mémorisation de la route
 * avant rechargement, et restauration au démarrage.
 * Pas de fenêtre système : l’UI propose le rechargement dans l’app.
 */

export const PWA_BASE_PATH = '/srs';
export const PWA_RELOAD_HREF_KEY = 'srs.pwa.reloadHref';
export const PWA_DISMISSED_VERSION_KEY = 'srs.pwa.dismissedVersion';
export const PWA_VERSION_POLL_MS = 45_000;

const SEMVER = /^\d+\.\d+\.\d+$/;

export type ReloadLocation = {
  pathname: string;
  search: string;
  hash: string;
};

export function parseRemoteVersion(payload: unknown): string | null {
  if (payload == null || typeof payload !== 'object') {
    return null;
  }
  const version = (payload as { version?: unknown }).version;
  if (typeof version !== 'string') {
    return null;
  }
  const trimmed = version.trim();
  return SEMVER.test(trimmed) ? trimmed : null;
}

export function shouldOfferUpdate(
  localVersion: string,
  remoteVersion: string | null,
): boolean {
  if (!remoteVersion || !SEMVER.test(localVersion.trim())) {
    return false;
  }
  return remoteVersion !== localVersion.trim();
}

export function shouldShowUpdateOffer(
  localVersion: string,
  remoteVersion: string | null,
  dismissedVersion: string | null,
): boolean {
  if (!shouldOfferUpdate(localVersion, remoteVersion) || !remoteVersion) {
    return false;
  }
  return dismissedVersion !== remoteVersion;
}

export function captureReloadHref(location: ReloadLocation): string {
  return `${location.pathname}${location.search}${location.hash}`;
}

/** N’accepte qu’un chemin interne sous la base GitHub Pages `/srs`. */
export function normalizeReloadHref(
  href: string | null | undefined,
  basePath: string = PWA_BASE_PATH,
): string | null {
  if (!href) {
    return null;
  }
  const trimmed = href.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return null;
  }
  if (trimmed.includes('\\') || trimmed.includes('://')) {
    return null;
  }
  if (
    trimmed === basePath ||
    trimmed.startsWith(`${basePath}/`) ||
    trimmed.startsWith(`${basePath}?`) ||
    trimmed.startsWith(`${basePath}#`)
  ) {
    return trimmed;
  }
  return null;
}

export function shouldRestoreReloadHref(
  currentHref: string,
  savedHref: string | null,
): boolean {
  const saved = normalizeReloadHref(savedHref);
  if (!saved) {
    return false;
  }
  return saved !== currentHref;
}

export function versionJsonUrl(
  origin: string,
  basePath: string = PWA_BASE_PATH,
  now: number = Date.now(),
): string {
  return `${origin}${basePath}/version.json?t=${now}`;
}

function sessionStore(): Storage | null {
  try {
    if (typeof sessionStorage !== 'undefined') {
      return sessionStorage;
    }
  } catch {
    // navigation privée / accès refusé
  }
  return null;
}

export function readSavedReloadHref(): string | null {
  const store = sessionStore();
  if (!store) {
    return null;
  }
  try {
    return normalizeReloadHref(store.getItem(PWA_RELOAD_HREF_KEY));
  } catch {
    return null;
  }
}

export function saveReloadHref(href: string): void {
  const store = sessionStore();
  const normalized = normalizeReloadHref(href);
  if (!store || !normalized) {
    return;
  }
  try {
    store.setItem(PWA_RELOAD_HREF_KEY, normalized);
  } catch {
    // quota
  }
}

export function clearSavedReloadHref(): void {
  const store = sessionStore();
  if (!store) {
    return;
  }
  try {
    store.removeItem(PWA_RELOAD_HREF_KEY);
  } catch {
    // ignore
  }
}

export function readDismissedVersion(): string | null {
  const store = sessionStore();
  if (!store) {
    return null;
  }
  try {
    const value = store.getItem(PWA_DISMISSED_VERSION_KEY);
    return value && SEMVER.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function saveDismissedVersion(version: string): void {
  const store = sessionStore();
  if (!store || !SEMVER.test(version)) {
    return;
  }
  try {
    store.setItem(PWA_DISMISSED_VERSION_KEY, version);
  } catch {
    // quota
  }
}

export async function fetchRemoteVersion(
  origin: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const response = await fetchImpl(versionJsonUrl(origin), {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      return null;
    }
    return parseRemoteVersion(await response.json());
  } catch {
    return null;
  }
}
