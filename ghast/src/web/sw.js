// Ghast's worker in the browser. It keeps one thing: the app's own files
// (the page, its script and styles, the fonts, the icons), so the page
// opens with no connection. It never keeps anything of anyone's archive:
// requests to /api and /files, and anything that isn't a plain read of a
// file under /app/, pass straight through and are not stored. The archive
// itself is in IndexedDB, which signing out empties, along with this cache.
const SHELL = 'ghast-shell-v1';

// It is only registered once someone has signed in, after the page has already loaded: so on installing it keeps the
// page and the files the page names straight away, and the next visit can open with no connection.
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil((async () => {
    try {
      const cache = await caches.open(SHELL), res = await fetch('/app/', { cache: 'no-cache' });
      if (!res.ok) return;
      await cache.put('/app/', res.clone());
      const names = [...(await res.text()).matchAll(/(?:src|href)="([^"#?:]+)"/g)].map(m => new URL(m[1], location.origin + '/app/').pathname).filter(p => p.startsWith('/app/'));
      await Promise.all(names.map(p => fetch(p).then(r => r.ok ? cache.put(p, r) : undefined).catch(() => {})));
    } catch { /* kept on the next visit instead */ }
  })());
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== SHELL) await caches.delete(k);
  await self.clients.claim();
})()));

// Signing out tells the worker to let go: from then on it keeps nothing, even for the page that is reloading on the
// way out, and it says so once its cache is gone, which the page waits for.
let letGo = false;
self.addEventListener('message', e => {
  if (e.data !== 'forget') return;
  letGo = true;
  e.waitUntil((async () => {
    for (const k of await caches.keys()) await caches.delete(k);
    e.source?.postMessage('forgotten');
  })());
});

const SHARE_CACHE = 'ghast-share-v1';

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  // Android / PWA share sheet: stash any shared image/video files briefly, then redirect to /app/share so the app opens the Saved sheet.
  if (e.request.method === 'POST' && url.pathname === '/app/share') {
    e.respondWith((async () => {
      const target = new URL('/app/share', location.origin);
      target.searchParams.set('shared', '1');
      try {
        const form = await e.request.formData();
        for (const k of ['title', 'text', 'url']) {
          const v = form.get(k);
          if (typeof v === 'string' && v.trim()) target.searchParams.set(k, v.trim().slice(0, 2000));
        }
        const files = form.getAll('media').filter(x => typeof File !== 'undefined' && x instanceof File && x.size > 0).slice(0, 8);
        if (files.length) {
          await caches.delete(SHARE_CACHE);
          const sc = await caches.open(SHARE_CACHE);
          let n = 0;
          for (const f of files) {
            await sc.put(`/app/__share/${n++}`, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-ghast-name': encodeURIComponent(f.name || 'shared.jpg') } }));
          }
          target.searchParams.set('files', String(n));
        }
      } catch { /* fall through to redirect */ }
      return Response.redirect(target.toString(), 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || !url.pathname.startsWith('/app/')) return;
  const page = e.request.mode === 'navigate' || url.pathname === '/app/';
  const key = page ? '/app/' : url.pathname;
  e.respondWith((async () => {
    // Only installing makes the cache; a fetch adds to it only while it is there, so a cache deleted on signing out
    // is never made again by a request still on its way.
    const cache = !letGo && await caches.has(SHELL) ? await caches.open(SHELL) : null;
    // A file named for its contents never changes: what is kept is as good as what would arrive.
    if (cache && !page && /-[A-Z0-9]{8}\.(js|css)$/.test(url.pathname)) { const had = await cache.match(key); if (had) return had; }
    try {
      const res = await fetch(page ? '/app/' : e.request, { cache: 'no-cache' });
      if (cache && !letGo && res.ok && res.type === 'basic') await cache.put(key, res.clone()).catch(() => {});
      return res;
    } catch (err) {
      const had = cache && await cache.match(key);
      if (had) return had;
      throw err;
    }
  })());
});
