/**
 * Persistance légère (web / PWA via localStorage).
 * Sur natif sans localStorage : no-op → valeurs en mémoire uniquement.
 */

function storage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    // mode privé / accès refusé
  }
  return null;
}

export function loadJson<T>(key: string, fallback: T): T {
  const store = storage();
  if (!store) {
    return fallback;
  }
  try {
    const raw = store.getItem(key);
    if (!raw) {
      return fallback;
    }
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJson(key: string, value: unknown): void {
  const store = storage();
  if (!store) {
    return;
  }
  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    // quota / privé
  }
}
