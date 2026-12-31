// Bramblewick Service Worker (scoped to './')
// Channel isolation:
// - Only caches starting with CACHE_PREFIX are ever touched.
// - Cache lookups read strictly from our own CACHE_NAME (never origin-wide caches.match).
// - Release SW never intercepts /preview/ or /rollback/ sub-channels under its scope.
// Lifecycle:
// - Broadcasts real precache progress to clients for the friendly first-load progress screen.
// - Background updates stay waiting without mid-session disruption and activate on next launch.

const STORAGE_PREFIX = 'bramblewick-preview';
const BUILD_ID = '0.1.0-e30fa2b';
const CACHE_PREFIX = `${STORAGE_PREFIX}-cache-`;
const CACHE_NAME = `${CACHE_PREFIX}${BUILD_ID}`;
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./assets/index-PoZrfNWS.css",
  "./assets/three-BaYfx0dx.js",
  "./assets/index-BEmG8q9n.js"
];

function matchOwnCache(request) {
  return caches.open(CACHE_NAME).then((cache) => cache.match(request));
}

function broadcastToClients(message) {
  if (!self.clients || typeof self.clients.matchAll !== 'function') {
    return Promise.resolve();
  }
  return self.clients
    .matchAll({ includeUncontrolled: true, type: 'window' })
    .then((clientList) => {
      for (const client of clientList) {
        try {
          client.postMessage(message);
        } catch {
          // Ignore disconnected client windows
        }
      }
    })
    .catch(() => undefined);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const total = PRECACHE_URLS.length;
      let cached = 0;
      for (const url of PRECACHE_URLS) {
        await cache.add(url);
        cached += 1;
        await broadcastToClients({
          type: 'SW_PRECACHE_PROGRESS',
          cached,
          total,
          buildId: BUILD_ID,
        });
      }
      await broadcastToClients({
        type: 'SW_OFFLINE_READY',
        buildId: BUILD_ID,
      });
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept the shared root Almanac pill script.
  if (url.pathname === '/almanac-back.js') return;

  // Only manage requests strictly inside our own registration scope ('./').
  const scopePath = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(scopePath)) return;

  // Release SW (/bramblewick/) must never hijack preview (/bramblewick/preview/)
  // or rollback (/bramblewick/rollback/) sub-channels located under its scope.
  if (STORAGE_PREFIX === 'bramblewick') {
    const relPath = url.pathname.slice(scopePath.length);
    if (
      relPath === 'preview' ||
      relPath.startsWith('preview/') ||
      relPath === 'rollback' ||
      relPath.startsWith('rollback/')
    ) {
      return;
    }
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      matchOwnCache('./index.html').then((cached) => {
        if (cached) return cached;
        return fetch(req).catch(() => matchOwnCache('./'));
      }),
    );
    return;
  }

  event.respondWith(
    matchOwnCache(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return response;
      });
    }),
  );
});
