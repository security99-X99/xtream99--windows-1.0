/* X99 service worker: app-shell cache. Network first (so updates arrive at once), cache when offline.
 * It never caches API calls, streams or other sites (only the hls.js library). */
var CACHE = "x99-shell-v8";
var ASSETS = ["./", "index.html", "crypto.js", "manifest.json", "icon-192.png", "icon-512.png"];
var HLS = "https://cdnjs.cloudflare.com/ajax/libs/hls.js/1.5.13/hls.min.js";

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(ASSETS.concat([HLS]).map(function (u) { return c.add(u).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== "GET") return;
  var same = u.origin === self.location.origin;
  if (same && /^\/(api|manage|admin)(\/|$)/.test(u.pathname)) return;      // server API: always network
  if (same && /^\/(version|config)\.json?$|^\/config\.js$/.test(u.pathname)) return;   // version + config: never cached
  if (!same && r.url !== HLS) return;                                      // streams, Xtream, images: always network
  if (same && !/\.(js|json|png|html|css|svg|ico)$/.test(u.pathname) && u.pathname !== "/") return;
  e.respondWith(caches.open(CACHE).then(function (c) {
    return fetch(r, { cache: "no-cache" }).then(function (res) { if (res && res.ok) c.put(r, res.clone()); return res; })
      .catch(function () { return c.match(r, { ignoreSearch: true }); });
  }));
});
