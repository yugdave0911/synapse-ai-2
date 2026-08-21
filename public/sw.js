/* SYNAPSE service worker — offline app shell.
 *
 * Strategy, deliberately conservative for a health app:
 *   • navigations      → network-first, fall back to the cached shell offline.
 *                        (Never cache-first: a stale shell could hide a fix.)
 *   • hashed /assets/* → cache-first. Vite fingerprints these, so a given URL
 *                        is immutable and safe to serve from cache forever.
 *   • icons/manifest   → stale-while-revalidate.
 *   • EVERYTHING else  → straight to network, never cached. This explicitly
 *                        covers /.netlify/functions/* and Supabase: patient
 *                        data and AI replies must never be served from a cache.
 */
const VERSION = 'synapse-v12';
const SHELL = `${VERSION}-shell`;
const ASSETS = `${VERSION}-assets`;

const PRECACHE = [
  '/',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

// Let the page trigger an immediate update.
self.addEventListener('message', (e) => {
  if (e.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  // Never touch the API surface — functions or Supabase.
  if (url.pathname.startsWith('/.netlify/') || !sameOrigin) {
    // Cross-origin: only the icon font is worth caching.
    if (url.hostname === 'cdn.jsdelivr.net') {
      event.respondWith(staleWhileRevalidate(request, ASSETS));
    }
    return;
  }

  // App shell for navigations.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put('/', copy));
          return res;
        })
        .catch(() => caches.match('/').then((r) => r || Response.error())),
    );
    return;
  }

  // Fingerprinted build output — immutable, cache-first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            const copy = res.clone();
            caches.open(ASSETS).then((c) => c.put(request, copy));
            return res;
          }),
      ),
    );
    return;
  }

  // Icons / manifest.
  if (PRECACHE.includes(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request, SHELL));
  }
});

function staleWhileRevalidate(request, cacheName) {
  return caches.match(request).then((hit) => {
    const net = fetch(request)
      .then((res) => {
        const copy = res.clone();
        caches.open(cacheName).then((c) => c.put(request, copy));
        return res;
      })
      .catch(() => hit);
    return hit || net;
  });
}
