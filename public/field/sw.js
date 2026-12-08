// NIIS Field app service worker: keeps the app on the tablet so it opens with no signal.
// Built by fieldform/app/build.js from fieldform/app/sw.src.js; do not edit by hand.
// A new build has a new BUILD stamp, so the browser installs it and drops the old copy.
'use strict';
const BUILD = '550b3f109ae1';
const SHELL = 'niis-field-' + BUILD;
const FONTS = 'niis-field-fonts';
const PRECACHE = ["/field/index.html","/field/privacy.html","/field/app.css","/field/app.js","/field/form.js","/field/geo.js","/field/manifest.webmanifest","/field/fonts/Figtree-Regular.ttf","/field/fonts/Figtree-SemiBold.ttf","/field/fonts/Figtree-Bold.ttf","/field/icons/seal-256.png","/field/icons/icon-192.png","/field/icons/icon-512.png","/field/icons/maskable-512.png"];
const FONT_CSS = "https://fonts.googleapis.com/css2?family=Figtree:wght@800;900&display=swap";

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })));
    // the heaviest Figtree weights come from Google Fonts: keep a copy for days without signal (best effort)
    try {
      const f = await caches.open(FONTS);
      if (!(await f.match(FONT_CSS))) {
        const r = await fetch(FONT_CSS);
        const css = await r.clone().text();
        await f.put(FONT_CSS, r);
        const urls = [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]);
        await Promise.all(urls.map((u) => fetch(u).then((x) => (x.ok ? f.put(u, x) : null))));
      }
    } catch { /* offline at install: the app falls back to a system face */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('niis-field-') && k !== SHELL && k !== FONTS).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === self.location.origin) {
    if (!u.pathname.startsWith('/field/') || u.pathname.startsWith('/field/api/')) return; // the API always goes to the network
    e.respondWith((async () => {
      const c = await caches.open(SHELL);
      const app = u.pathname === '/field/' || u.pathname === '/field/index.html';
      const hit = await c.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' && app ? await c.match('/field/index.html') : null);
      if (hit) return hit;
      // any other page under /field/ comes from the network; with no signal, the app opens instead
      try { return await fetch(req); } catch { return (req.mode === 'navigate' && (await c.match('/field/index.html'))) || Response.error(); }
    })());
    return;
  }
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
    e.respondWith((async () => {
      const f = await caches.open(FONTS);
      const hit = await f.match(req.url);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) f.put(req.url, r.clone());
      return r;
    })());
  }
});
