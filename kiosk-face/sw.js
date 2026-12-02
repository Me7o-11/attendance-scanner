/*
 * Attendance kiosk - offline copy (service worker)
 * Lives next to kiosk/index.html on GitHub Pages.
 *
 * - The kiosk's own files (pages, face.js): newest version when online, saved copy
 *   when offline, so updates on GitHub reach the tablet straight away.
 * - Libraries, face model files and fonts from other sites (fixed versions):
 *   saved copy first, refreshed in the background.
 * - Scans (POST requests to Google) are never cached; when offline the page
 *   saves them on the tablet itself and sends them later.
 */
// One cache per folder (scope), so a test kiosk in another folder never removes the live kiosk's copy.
const SCOPE = self.registration ? self.registration.scope : '';
const CACHE = 'attendance-kiosk-v3 ' + SCOPE;
const LEGACY = 'attendance-kiosk-v1';   // the first offline version, used only by /kiosk/
const PRECACHE = [
  './',
  './index.html',
  './face.js',
  './enroll.html',
  'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE)
      .then(function (cache) {
        return Promise.all(PRECACHE.map(function (url) {
          return cache.add(new Request(url, { cache: 'reload' })).catch(function () { /* fetched again later */ });
        }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        // Remove only this folder's older copies (and the v1 copy when this is /kiosk/).
        return Promise.all(keys.filter(function (k) {
          return k !== CACHE && (k.endsWith(' ' + SCOPE) || (k === LEGACY && /\/kiosk\/$/.test(SCOPE)));
        }).map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;                       // scans always go to the network
  const url = new URL(req.url);
  if (/(^|\.)script\.google(usercontent)?\.com$/.test(url.hostname)) return;

  if (req.mode === 'navigate') {
    // Each page (kiosk, enrollment) is saved under its own address.
    const key = url.origin + url.pathname;
    event.respondWith(
      fetch(req)
        .then(function (res) {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(function (cache) { cache.put(key, copy); });
          }
          return res;
        })
        .catch(function () {
          return caches.match(key).then(function (r) {
            return r || caches.match(url.pathname.endsWith('/') ? './' : './index.html');
          });
        })
    );
    return;
  }

  if (url.origin === self.location.origin) {
    // Our own files: network first, saved copy only when offline.
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then(function (res) {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
          }
          return res;
        })
        .catch(function () { return caches.match(req, { ignoreSearch: true }); })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (cached) {
      const network = fetch(req)
        .then(function (res) {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
          }
          return res;
        })
        .catch(function () { return cached; });
      return cached || network;
    })
  );
});
