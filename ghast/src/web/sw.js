// Ghast's worker in the browser. It keeps one thing: the app's own files
// (the page, its script and styles, the fonts, the icons), so the page
// opens with no connection. It never keeps anything of anyone's archive:
// requests to /api and /files, and anything that isn't a plain read of a
// file under /app/, pass straight through and are not stored. The archive
// itself is in IndexedDB, which signing out empties, along with this cache.
const SHELL = 'ghast-shell-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== SHELL) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith('/app/')) return;
  const page = e.request.mode === 'navigate' || url.pathname === '/app/';
  const key = page ? '/app/' : url.pathname;
  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    // A file named for its contents never changes: what is kept is as good as what would arrive.
    if (!page && /-[A-Z0-9]{8}\.(js|css)$/.test(url.pathname)) { const had = await cache.match(key); if (had) return had; }
    try {
      const res = await fetch(page ? '/app/' : e.request, { cache: 'no-cache' });
      if (res.ok && res.type === 'basic') cache.put(key, res.clone());
      return res;
    } catch (err) {
      const had = await cache.match(key);
      if (had) return had;
      throw err;
    }
  })());
});
