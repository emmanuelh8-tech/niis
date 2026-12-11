// NIIS Field app service worker: keeps the app on the tablet so it opens with no signal.
// Built by fieldform/app/build.js from fieldform/app/sw.src.js; do not edit by hand.
// A new build has a new BUILD stamp, so the browser installs it and drops the old copy. The screen
// backgrounds are kept apart (MEDIA): their names carry a hash, so a new build fetches only a picture
// that changed, and a tablet on a weak signal does not download them again with every update.
'use strict';
const BUILD = '73a7a32ae96e';
const SHELL = 'niis-field-' + BUILD;
const MEDIA = 'niis-field-media';
const PRECACHE = ["/field/index.html","/field/privacy.html","/field/app.css","/field/console.css","/field/bg.css","/field/app.js","/field/form.js","/field/geo.js","/field/manifest.webmanifest","/field/fonts/Geist.woff2","/field/fonts/Figtree-Regular.ttf","/field/fonts/Figtree-SemiBold.ttf","/field/fonts/Figtree-Bold.ttf","/field/icons/seal-256.png","/field/icons/icon-192.png","/field/icons/icon-512.png","/field/icons/maskable-512.png","/field/fonts/Poppins-Medium.woff2","/field/fonts/Poppins-SemiBold.woff2","/field/fonts/Poppins-Bold.woff2","/field/fonts/ShareTechMono-Regular.woff2","/field/fonts/MozillaText.woff2","/field/pics/house.webp","/field/pics/clipboard.webp","/field/pics/memo.webp","/field/pics/inbox.webp","/field/pics/outbox.webp","/field/pics/check.webp","/field/pics/bell.webp","/field/pics/gear.webp","/field/pics/door.webp","/field/pics/school.webp","/field/pics/hospital.webp","/field/pics/briefcase.webp","/field/pics/shop.webp","/field/pics/pushpin.webp","/field/pics/camera.webp","/field/pics/lock.webp","/field/pics/shield.webp","/field/pics/page.webp","/field/pics/person.webp","/field/pics/bar-chart.webp","/field/pics/satellite.webp","/field/pics/id-card.webp"];
const PICTURES = ["/field/bg/mast-91957da4.jpg","/field/bg/mast-wide-2f8999a5.jpg","/field/bg/haze-e340777f.jpg","/field/bg/field-5b49201b.jpg","/field/bg/server-4c03c3bf.jpg"];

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
