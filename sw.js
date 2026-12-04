var CACHE = 'memory-castle-v9';
var FILES = ['./', './index.html', './style.css', './app.js', './sr.js', './splitter.js', './ideas.js', './notes.js', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
self.addEventListener('install', function (e) {
  // Static routes are an optional fast path (Chrome/Edge 123+, Safari 27+).
  // A cold worker starts the network request immediately and still runs the
  // fetch handler below, which reuses that same request via fetch(e.request).
  // These file URLs are not versioned, so cache-first would keep the previous
  // copy on the visit that should pick up an update. A failure here must not
  // stop installation. Browsers without addRoutes skip this and use fetch only.
  if (typeof e.addRoutes === 'function') {
    try {
      e.addRoutes({
        condition: { requestMethod: 'GET', runningStatus: 'not-running' },
        source: 'race-network-and-fetch-handler'
      }).catch(function () {});
    } catch (err) {}
  }
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Network first (so updates arrive), fall back to the saved copy when offline.
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(function (r) {
    var copy = r.clone();
    caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
    return r;
  }).catch(function () { return caches.match(e.request).then(function (m) { return m || caches.match('./index.html'); }); }));
});
