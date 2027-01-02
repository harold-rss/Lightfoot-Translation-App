// Service worker: keeps a copy of the app's own files (and its fonts) so
// it opens offline. Bump VERSION whenever app files change.
const VERSION = 'lightfoot-v61';
const FILES = [
  './', 'index.html', 'css/app.css', 'css/moods.css', 'manifest.webmanifest',
  'js/app.js', 'js/db.js', 'js/sync.js', 'js/version.js', 'js/swipe.js',
  'icons/icon-192.png', 'icons/icon-512.png',
];
// Cross references never change with the app, so they keep their own cache (bump the number when the data changes).
const XREFS = 'xrefs-1';
const XFILES = Array.from({ length: 66 }, (_, i) => `data/xrefs/${String(i + 1).padStart(2, '0')}.json`);
const FONTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== 'fonts' && k !== XREFS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())
    // In the background, so all 66 are there offline; one that fails is fetched when its book opens.
    .then(() => caches.open(XREFS)).then(async (c) => { for (const f of XFILES) if (!(await c.match(f))) await c.add(f).catch(() => {}); }));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Fonts: from the cache once fetched.
  if (FONTS.includes(url.hostname)) {
    e.respondWith(caches.open('fonts').then((c) => c.match(e.request).then((hit) => hit
      || fetch(e.request).then((res) => { c.put(e.request, res.clone()); return res; }))));
    return;
  }
  if (url.origin === location.origin && url.pathname.includes('/data/xrefs/')) {
    e.respondWith(caches.open(XREFS).then((c) => c.match(e.request).then((hit) => hit
      || fetch(e.request).then((res) => { if (res.ok) c.put(e.request, res.clone()); return res; }))));
    return;
  }
  // App files: network first (so updates arrive), the cache when offline.
  // GitHub API calls are never cached (the text lives in IndexedDB).
  if (url.origin !== location.origin) return;
  e.respondWith(
    // no-cache: always ask the server, so the page and its scripts never come from two versions.
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))),
  );
});
