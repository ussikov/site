/* Offline shell. Statement data is always network-first so the period
   never goes stale when the device is online. Bump CACHE on each release. */
var CACHE = 'revo-statement-v21';
var DATA_URL = './data.json';
var SHELL = [
  './', './index.html', './app.js', './manifest.json', './icon.svg',
  './icon-180.png', './icon-192.png', './icon-512.png', './icon-maskable-512.png'
];

function putSilently(cache, key, response) {
  return cache.put(key, response).catch(function () {});
}

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); })
    .then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Fresh data and access codes are mandatory online; cache is the offline fallback.
  var isData = url.pathname.indexOf('data.json') !== -1;
  var isCodes = url.pathname.indexOf('codes.json') !== -1 ||
                url.pathname.indexOf('api.json') !== -1;
  if (isData || isCodes) {
    var key = isData ? DATA_URL : req;
    e.respondWith(fetch(req).then(function (resp) {
      if (resp.ok) {
        var copy = resp.clone();
        caches.open(CACHE).then(function (c) {
          return putSilently(c, key, copy);
        }).catch(function () {});
      }
      return resp;
    }).catch(function () {
      return caches.match(key).then(function (cached) {
        return cached || new Response(JSON.stringify({ error: 'offline' }), {
          status: 503, headers: { 'Content-Type': 'application/json' }
        });
      });
    }));
    return;
  }

  // Deep links such as /statement fall back to the app shell when offline.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(function () {
      return caches.match('./index.html');
    }));
    return;
  }

  e.respondWith(caches.match(req).then(function (cached) {
    return cached || fetch(req).then(function (resp) {
      if (resp.ok) {
        var copy = resp.clone();
        caches.open(CACHE).then(function (c) {
          return putSilently(c, req, copy);
        }).catch(function () {});
      }
      return resp;
    });
  }));
});
