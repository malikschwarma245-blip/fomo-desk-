/* sw.js - (1) app shell cache so the app never opens blank, (2) web push. Data (/api/*, *.enc.json, screen.jpg) is NEVER cached. */
var SHELL = "desk-shell-v6", FILES = ["./", "index.html", "app.css", "app.js", "chart.js", "manifest.json", "icons/icon-192.png", "icons/apple-touch-icon.png"];
self.addEventListener("install", function (e) { e.waitUntil(caches.open(SHELL).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener("activate", function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== SHELL; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener("fetch", function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.indexOf("/api/") === 0 || /\.enc\.json$/.test(u.pathname) || /screen\.jpg$/.test(u.pathname)) return;
  e.respondWith(fetch(e.request).then(function (r) { var cp = r.clone(); caches.open(SHELL).then(function (c) { c.put(e.request, cp); }); return r; }).catch(function () { return caches.match(e.request).then(function (m) { return m || caches.match("index.html"); }); }));
});
/* push: {title, body, url (the FOMO link from links.py), tag}. "Grok Bot · now", 1 line, a FOMO button. */
self.addEventListener("push", function (e) {
  var d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) {}
  var opts = { body: d.body || "", icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: d.tag || "desk", data: { url: d.url || null }, actions: d.url ? [{ action: "fomo", title: d.button || "Open on FOMO" }] : [] };
  e.waitUntil(self.registration.showNotification(d.title || "Grok Bot · now", opts));
});
self.addEventListener("notificationclick", function (e) {
  var url = e.notification.data && e.notification.data.url; e.notification.close();
  e.waitUntil(e.action === "fomo" && url ? self.clients.openWindow(url) : self.clients.matchAll({ type: "window" }).then(function (cs) { return cs.length ? cs[0].focus() : self.clients.openWindow("./"); }));
});
