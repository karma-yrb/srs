/* Service worker PWA : réseau d’abord, cache de secours, sans HTML servi comme script. */
const CACHE_VERSION = '__SRS_CACHE_VERSION__';
const CACHE_NAME = `srs-shell-${CACHE_VERSION}`;
const BASE = '/srs';
const PRECACHE = [`${BASE}/`, `${BASE}/manifest.json`, `${BASE}/logo192.png`, `${BASE}/logo512.png`];

function isNavigationRequest(request) {
  return (
    request.mode === 'navigate' ||
    (request.method === 'GET' &&
      (request.headers.get('accept') || '').includes('text/html'))
  );
}

function isUpdateMeta(url) {
  return url.pathname === `${BASE}/version.json` || url.pathname === `${BASE}/sw.js`;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (isUpdateMeta(url)) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

  if (isNavigationRequest(request)) {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((response) => {
          // GitHub Pages sert 404.html (copie de l’index) pour les routes SPA.
          if (response.ok || response.status === 404) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || caches.match(`${BASE}/`)),
        ),
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || Response.error())),
  );
});
