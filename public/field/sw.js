// =====================================================================================================
// public/field/sw.js: the service worker. It keeps a copy of the app's few files on the phone so the app
// opens with NO signal.
//
//   * On install it saves the "shell" (the page, scripts and styles listed below) into a cache.
//   * For anything under /field/ it answers from that cache first and refreshes the copy in the background.
//   * It never touches /api/ (entries and photos always go straight to the network, see sync.js), nor the how-to page /field/help.
//
// When you change any file in the shell list: bump CACHE_VERSION so phones fetch the new copies.
// =====================================================================================================
const CACHE_VERSION = 'field-v10';
const SHELL = [
  '/field/',
  '/field/app.js', '/field/db.js', '/field/image.js', '/field/sync.js',
  '/field/field.css', '/field/manifest.webmanifest', '/field/logo-96.jpg',
  '/field/pillar-education.jpg', '/field/pillar-basic-needs.jpg', '/field/pillar-jobs.jpg',
  '/field/srca-app-icon-192.png', '/field/srca-app-icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith('/field/')) return;
  // The how-to video page (/field/help) is part of the app's navigation but never saved on the phone: it is not needed offline and must not
  // grow the app's saved files. Leaving it to the network also means the app never keeps an old copy of it.
  if (url.pathname === '/field/help') return;
  // /field/index.html and /field/ are the same page.
  const key = url.pathname === '/field/index.html' ? '/field/' : url.pathname;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(key);
    const refresh = fetch(event.request).then((response) => { if (response.ok) cache.put(key, response.clone()); return response; });
    if (cached) { refresh.catch(() => {}); return cached; }   // serve the saved copy; update quietly
    return refresh;                                           // not saved yet: go to the network
  })());
});
