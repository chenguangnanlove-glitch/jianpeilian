/* 简陪练 · 网络优先离线兜底 Service Worker */
var CACHE = 'jianpeilian-v5';
var SHELL = [
  './',
  './index.html',
  './manifest.webmanifest?v=2',
  './icons/icon-192.png?v=2',
  './icons/icon-512.png?v=2'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) { return c.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return k.indexOf('jianpeilian-') === 0 && k !== CACHE; })
          .map(function (k) { return caches.delete(k); })
      );
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  e.respondWith(
    fetch(req).then(function (res) {
      var ct = res.headers.get('content-type') || '';
      var isMissingMp3Fallback = url.pathname.slice(-4) === '.mp3' && ct.indexOf('text/html') !== -1;
      if (res && res.ok && !isMissingMp3Fallback) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (cached) {
        if (cached) return cached;
        if (req.mode === 'navigate') {
          return caches.match('./index.html').then(function (page) {
            return page || caches.match('./');
          });
        }
        return undefined;
      });
    })
  );
});
