// BoUdy Academy service worker: keeps only the app shell (styles, scripts, icons, offline page).
// It never stores pages, lesson videos, files, account data or anything from another site.
const CACHE = 'boudy-shell-v1';
const SHELL = ['/offline', '/logo.svg', '/mark.svg', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const isShellAsset = (url) =>
  url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/') ||
  url.pathname === '/logo.svg' || url.pathname === '/mark.svg';

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // YouTube, Drive, Supabase links: never touched
  if (req.headers.has('range')) return; // video streams
  if (url.pathname.startsWith('/api/')) return; // signed file links, payments

  if (isShellAsset(url)) {
    // these files have a fingerprint in their name, so a stored copy is always right
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }))
    );
    return;
  }

  if (req.mode === 'navigate') {
    // pages always come fresh from the server (they hold the student's own data); offline shows a short notice
    e.respondWith(fetch(req).catch(() => caches.match('/offline')));
  }
});
