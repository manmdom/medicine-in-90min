/* Medicine in 90min — offline service worker.
   Precache: app shell, every hashed JS/CSS chunk, icons and the manifest.
   Navigation: network-first (so a new version shows up when online), cached shell offline.
   Same-origin assets: cache-first. Google fonts: stale-while-revalidate.
   Updates: the new worker waits until the page sends SKIP_WAITING («في نسخة جديدة — حدّث»),
   so the cached copy and the user's progress are never pulled out from under them. */
const VERSION = '2026123108331';
const CACHE = 'm90-' + VERSION;
const FONTS = 'm90-fonts';

/*ASSETS:BEGIN*/
const PRECACHE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./assets/_commonjs-dynamic-modules-TDtrdbi3.js",
  "./assets/index-D-ZDkIkI.css",
  "./assets/index-DHAnT-3G.js",
  "./assets/index-Dt7c95iH.js",
  "./assets/index-Dyv3dkTS.js",
  "./assets/pdf-AVAxhmeW.js",
  "./assets/pdf.worker.min-CIqJB0yW.mjs",
  "./assets/pdf.worker.min-D-gzk8m6.js"
];
/*ASSETS:END*/

const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800&family=Inter:wght@400;500;600;700;800&display=swap';

async function warmFonts() {
  try {
    const c = await caches.open(FONTS);
    const res = await fetch(FONT_CSS, { mode: 'cors' });
    if (!res.ok) return;
    await c.put(FONT_CSS, res.clone());
    const text = await res.text();
    const urls = [...text.matchAll(/url\((https:[^)]+\.woff2?)\)/g)].map((m) => m[1]);
    await Promise.all(urls.map(async (u) => {
      try { const r = await fetch(u, { mode: 'cors' }); if (r.ok) await c.put(u, r); } catch (err) { /* offline: runtime cache will catch it */ }
    }));
  } catch (err) { /* first install while offline: fonts come later at runtime */ }
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // one by one: a single missing file must not fail the whole install
    await Promise.all(PRECACHE.map(async (u) => {
      try { await c.add(new Request(u, { cache: 'reload' })); } catch (err) { /* skip */ }
    }));
    // fonts warm in the background: a slow font CDN must never hold up the install
    warmFonts();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE && k !== FONTS).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // the app's reachability ping and the worker script itself always hit the network,
  // otherwise an old copy of sw.js could sit in the cache and hide a new deploy
  if (url.searchParams.has('__ping')) return;
  if (url.pathname.endsWith('/sw.js')) return;

  // pages: network-first, cached shell when offline
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          const c = await caches.open(CACHE);
          c.put(req, res.clone());
          c.put('./index.html', res.clone());
        }
        return res;
      } catch (err) {
        return (await caches.match(req)) || (await caches.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  // google fonts: stale-while-revalidate
  if (url.origin !== self.location.origin) {
    if (/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
      e.respondWith((async () => {
        const c = await caches.open(FONTS);
        const hit = await c.match(req);
        const net = fetch(req).then((res) => { if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone()); return res }).catch(() => null);
        return hit || (await net) || Response.error();
      })());
    }
    return;
  }

  // same-origin assets: cache-first (hashed file names never change)
  e.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok) { const c = await caches.open(CACHE); c.put(req, res.clone()); }
      return res;
    } catch (err) {
      return (await caches.match('./index.html')) || Response.error();
    }
  })());
});
