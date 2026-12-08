// NIIS Field app service worker: keeps the app on the tablet so it opens with no signal.
// Built by fieldform/app/build.js into public/field/sw.js; edit this source, then rebuild.
// A new build has a new BUILD stamp, so the browser installs it and drops the old copy. The screen
// backgrounds are kept apart (MEDIA): their names carry a hash, so a new build fetches only a picture
// that changed, and a tablet on a weak signal does not download them again with every update.
'use strict';
const BUILD = '__BUILD__';
const SHELL = 'niis-field-' + BUILD;
const MEDIA = 'niis-field-media';
const PRECACHE = __PRECACHE__;
const PICTURES = __MEDIA__;

async function keepPictures() {
  const m = await caches.open(MEDIA);
  await Promise.all(PICTURES.map(async (u) => { if (!(await m.match(u))) { const r = await fetch(u); if (r.ok) await m.put(u, r); } }));
  // drop pictures no build uses any more
  await Promise.all((await m.keys()).filter((r) => !PICTURES.includes(new URL(r.url).pathname)).map((r) => m.delete(r)));
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })));
    // the backgrounds are best effort: without them the screens show their plain colour
    try { await keepPictures(); } catch { /* weak signal: they come later, when a screen asks for them */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('niis-field-') && k !== SHELL && k !== MEDIA).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin) return;
  if (!u.pathname.startsWith('/field/') || u.pathname.startsWith('/field/api/')) return; // the API always goes to the network
  if (u.pathname.startsWith('/field/bg/')) {
    e.respondWith((async () => {
      const m = await caches.open(MEDIA);
      const hit = await m.match(u.pathname);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok && PICTURES.includes(u.pathname)) m.put(u.pathname, r.clone());
      return r;
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(SHELL);
    const app = u.pathname === '/field/' || u.pathname === '/field/index.html';
    const hit = await c.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' && app ? await c.match('/field/index.html') : null);
    if (hit) return hit;
    // any other page under /field/ comes from the network; with no signal, the app opens instead
    try { return await fetch(req); } catch { return (req.mode === 'navigate' && (await c.match('/field/index.html'))) || Response.error(); }
  })());
});
