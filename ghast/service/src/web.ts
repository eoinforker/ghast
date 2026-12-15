import { PLAYER_HOSTS } from '../../src/core/embed';
// Ghast in a browser. This file wraps the service's one handler and adds
// what only the web app needs:
//
//   /app/…            the app itself: static files, a strict policy, no data
//   /api/web/…        signing in and out with a cookie instead of a token
//   /web/follow|keep  the two plain forms on a public page
//
// The desktop app keeps its bearer token and none of this touches it. In a
// browser the session lives in a cookie a page's scripts can't read
// (HttpOnly), that is only sent over HTTPS (Secure) and never with a request
// another site started (SameSite=Strict). A request that changes anything
// must also carry a second value, derived from the session and handed only
// to this address's own pages: a header from the app, a hidden field in a
// form. Inside, the cookie becomes the same bearer token the rest of the
// service already understands, so there is one kind of session, not two.

import type { Asset } from './app';

/** Where a browser's session is kept. `__Host-`: only this exact host, only over HTTPS, the whole site. */
export const COOKIE = '__Host-ghast';
const DAYS = 90;
const CHUNK = 8 * 1024 * 1024;

export interface WebOptions {
  /** The built web app by path ('/app/index.html'), or null. Without it /app answers 404 and the pages don't link to it. */
  files?: (path: string) => Promise<Asset | null> | Asset | null;
  /** The website's address, for the link to the download page. */
  site: string;
  log: (line: string) => void;
  now: () => number;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (data: string | ArrayBuffer) => hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data));
/** The value a changing request must carry beside the cookie. It follows from the session, so nothing is stored for it, and it ends with the session. */
export const csrfOf = async (token: string) => (await sha256(`ghast-csrf\n${token}`)).slice(0, 40);
/** The session a browser sent, if it sent one as a cookie. */
export function cookieOf(req: Request): string | null {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === COOKIE) { const v = part.slice(i + 1).trim(); return /^[\w-]{20,200}$/.test(v) ? v : null; }
  }
  return null;
}
const setCookie = (token: string) => `${COOKIE}=${token}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Strict`;
const dropCookie = `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });
const no = (status: number, error: string, more: Record<string, unknown> = {}) => json({ error, ...more }, status);
const go = (to: string, headers: Record<string, string> = {}) => new Response(null, { status: 303, headers: { location: to, 'cache-control': 'no-store', ...headers } });

/**
 * What the app's own page may do, and nothing else: scripts, styles and fonts from this address only, pictures from
 * here or made in the page, requests to here, no frames either way, no forms, no plugins. Inline scripts can't run.
 * React sets styles on elements, which is the one inline thing allowed.
 */
export const APP_POLICY = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "style-src-attr 'unsafe-inline'", "img-src 'self' blob: data:", "media-src 'self' blob:",
  "font-src 'self'", "connect-src 'self'",
  // A player is framed only after a click, and only from the few hosts core/embed.ts builds players for.
  `frame-src ${PLAYER_HOSTS.join(' ')}`, "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');
const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', map: 'application/json; charset=utf-8', json: 'application/json; charset=utf-8',
  webmanifest: 'application/manifest+json; charset=utf-8', woff2: 'font/woff2', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', svg: 'image/svg+xml', txt: 'text/plain; charset=utf-8', ico: 'image/x-icon',
};
/** A file of the app named for its own contents never changes; the page, the manifest and the worker are asked for again each time. */
const cacheFor = (path: string) => /-[A-Z0-9]{8}\.(js|css)$/.test(path) || path.startsWith('/app/fonts/') ? 'public, max-age=31536000, immutable'
  : /\.(png|jpg|webp|mp4|webm|svg|ico)$/.test(path) ? 'public, max-age=86400' : 'no-cache';

/**
 * A place inside the app, as its address bar names it (src/web/routes.ts): the library, a room, a project and its
 * views, an item, settings. Each is answered with the app's page, which then reads where it is. Nothing that climbs
 * out (.., //, an encoded dot or slash) is one.
 */
export const appPlace = (path: string) => /^\/app\/(library|rooms|collab|activity|p|i|settings|share|shared|search)(\/[^/]+)*\/?$/.test(path) && !/\.\.|\/\/|%2e|%2f|%5c/i.test(path);

/** A path on this address to go back to after a form, or the front page: never another site. */
const back = (v: unknown) => typeof v === 'string' && /^\/(?!\/)[\w\-./%~]*(\?[\w=&%-]*)?$/.test(v) && !v.startsWith('/api/') ? v : '/';

export function withWeb(inner: (req: Request) => Promise<Response>, o: WebOptions) {
  const tags = new Map<string, string>();
  const line = (req: Request, path: string, status: number, started: number) => o.log(JSON.stringify({ t: new Date(started).toISOString(), method: req.method, path, status, ms: o.now() - started, web: true }));

  /** The same request, as the rest of the service expects it: the session as a bearer token. */
  const as = (req: Request, token: string) => {
    const headers = new Headers(req.headers);
    headers.delete('cookie'); headers.delete('x-ghast-csrf'); headers.set('authorization', `Bearer ${token}`);
    return new Request(req, { headers });
  };
  const call = async (req: Request, token: string | null, method: string, path: string, body?: unknown) => {
    const url = new URL(path, req.url).toString();
    const headers = new Headers(req.headers);
    headers.delete('cookie'); headers.delete('x-ghast-csrf'); headers.delete('content-length'); headers.delete('authorization');
    if (token) headers.set('authorization', `Bearer ${token}`);
    if (body !== undefined) headers.set('content-type', 'application/json'); else headers.delete('content-type');
    const res = await inner(new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));
    return { res, data: await res.clone().json().catch(() => ({})) as any };
  };
  /** A request that came from one of this address's own pages, as far as the browser says. Browsers that say nothing are let by: the token is the proof. */
  const ours = (req: Request) => {
    // A browser that says where a request came from is believed: a page can't change that header. A form on a page that
    // sends no referrer arrives with an Origin of "null", so the Origin is only weighed when the browser said nothing.
    const site = req.headers.get('sec-fetch-site');
    if (site) return site === 'same-origin' || site === 'none';
    const from = req.headers.get('origin');
    if (!from) return true;
    try { return new URL(from).host === (req.headers.get('host') ?? new URL(req.url).host); } catch { return false; }
  };

  async function app(req: Request, path: string): Promise<Response> {
    if (req.method !== 'GET' && req.method !== 'HEAD') return no(405, 'Not here.');
    if (path === '/app') return new Response(null, { status: 308, headers: { location: '/app/' } });
    let file = path === '/app/' ? '/app/index.html' : path;
    let asset = o.files && /^\/app\/[\w./-]+$/.test(file) && !file.includes('..') ? await o.files(file) : null;
    // A place in the app (/app/p/Posters/timeline, /app/i/…) is the page itself: the app reads where it is from the address.
    // Only an address that isn't a file of the app is answered so; a missing script or picture is still a 404.
    if (!asset && o.files && appPlace(path)) { file = '/app/index.html'; asset = await o.files(file); }
    if (!asset) return new Response('Nothing here.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' } });
    const bytes = asset.body instanceof Uint8Array ? asset.body : new Uint8Array(asset.body);
    const ext = file.slice(file.lastIndexOf('.') + 1), page = ext === 'html';
    let etag = tags.get(file);
    if (!etag || cacheFor(file) === 'no-cache') { etag = `"${(await sha256(bytes.slice().buffer as ArrayBuffer)).slice(0, 20)}"`; tags.set(file, etag); }
    const headers: Record<string, string> = {
      'content-type': TYPES[ext] ?? asset.type ?? 'application/octet-stream', 'cache-control': cacheFor(file), etag, 'x-content-type-options': 'nosniff',
      'accept-ranges': 'bytes',
      // Every file of the app carries the policy, so none of them opened on its own can do more than the page can.
      // The worker's own requests are governed by the policy its script arrived with: it may fetch from here, and nothing else.
      'content-security-policy': page ? APP_POLICY : file === '/app/sw.js' ? "default-src 'none'; connect-src 'self'; frame-ancestors 'none'" : "default-src 'none'; frame-ancestors 'none'",
      ...(page ? { 'x-frame-options': 'DENY', 'referrer-policy': 'same-origin', 'cross-origin-opener-policy': 'same-origin', 'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' } : {}),
      ...(file === '/app/sw.js' ? { 'service-worker-allowed': '/app/' } : {}),
    };
    if ((req.headers.get('if-none-match') ?? '').split(',').some(t => t.trim().replace(/^W\//, '') === etag)) return new Response(null, { status: 304, headers });
    const range = req.headers.get('range');
    if (range && bytes.byteLength > 0) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (m && (m[1] !== '' || m[2] !== '')) {
        const total = bytes.byteLength;
        const start = m[1] === '' ? Math.max(0, total - Number(m[2])) : Number(m[1]);
        const end = m[1] === '' ? total - 1 : m[2] === '' ? total - 1 : Math.min(total - 1, Number(m[2]));
        if (start >= total || start > end) {
          return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${total}` } });
        }
        const slice = bytes.subarray(start, end + 1);
        return new Response(req.method === 'HEAD' ? null : slice as unknown as BodyInit, {
          status: 206,
          headers: { ...headers, 'content-range': `bytes ${start}-${end}/${total}`, 'content-length': String(slice.byteLength) },
        });
      }
    }
    return new Response(req.method === 'HEAD' ? null : bytes as unknown as BodyInit, { headers });
  }

  /** /api/web/…: the session as a cookie. Nothing here hands a token to the page. */
  async function session(req: Request, what: string, token: string | null): Promise<Response> {
    const m = req.method;
    if (what === 'session' && m === 'GET') {
      const base = { site: o.site, app: !!o.files };
      if (!token) return json({ ...base, signedIn: false });
      const { res, data } = await call(req, token, 'GET', '/api/me');
      if (res.status === 401) return json({ ...base, signedIn: false, ended: true }, 200, { 'set-cookie': dropCookie });
      if (!res.ok) return no(res.status, data.error ?? 'The service is not answering.');
      return json({ ...base, signedIn: true, handle: data.handle, name: data.name, emailVerified: !!data.emailVerified, csrf: await csrfOf(token) });
    }
    if (m !== 'POST') return no(405, 'Not here.');
    if (!ours(req)) return no(403, 'That didn’t come from Ghast.');
    if (what === 'login' || what === 'signup') {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== 'object') return no(400, 'That was not valid JSON.');
      const { res, data } = await call(req, null, 'POST', `/api/${what}`, body);
      if (!res.ok || typeof data.token !== 'string') return res;
      const { token: fresh, ...rest } = data;
      return json({ ...rest, csrf: await csrfOf(fresh) }, res.status, { 'set-cookie': setCookie(fresh) });
    }
    if (what === 'logout') {
      if (token) await call(req, token, 'POST', '/api/logout', {});
      // The browser is told to let go of everything this address left with it: the cached pictures, the stored archive, the worker.
      return json({ ok: true }, 200, { 'set-cookie': dropCookie, 'clear-site-data': '"cache", "storage"' });
    }
    return no(404, 'There is nothing at that address.');
  }

  /** The plain forms a public page carries for someone signed in: follow, keep a block, and join a collaborative collection. Plain posts, no scripts. */
  async function form(req: Request, what: string, token: string | null): Promise<Response> {
    if (req.method !== 'POST') return no(405, 'Not here.');
    const f = new URLSearchParams((await req.text()).slice(0, 4000)), to = back(f.get('back'));
    const joinTok = what === 'join' ? (f.get('token') ?? '') : '';
    const joinBack = /^gcol_[\w-]{43}$/.test(joinTok) ? `/join/${joinTok}` : to;
    if (!token) return go(`/app/?then=${encodeURIComponent(what === 'join' ? joinBack : to)}`);
    if (!ours(req) || !same(f.get('csrf') ?? '', await csrfOf(token))) return no(403, 'That didn’t come from Ghast.');
    if (what === 'follow') {
      const handle = f.get('handle') ?? '';
      if (!/^[\w-]{1,40}$/.test(handle)) return no(400, 'Nobody has that handle.');
      const { res, data } = await call(req, token, f.get('on') === '0' ? 'DELETE' : 'PUT', `/api/follow/${handle}`, f.get('on') === '0' ? undefined : {});
      if (res.status === 401) return go(`/app/?then=${encodeURIComponent(to)}`, { 'set-cookie': dropCookie });
      return res.ok ? go(to) : no(res.status, data.error ?? 'That couldn’t be done.');
    }
    if (what === 'keep') {
      const handle = f.get('handle') ?? '', slug = f.get('slug') ?? '', block = f.get('block') ?? '';
      if (!/^[\w-]{1,40}$/.test(handle) || !/^[\w-]{1,60}$/.test(slug) || !block || block.length > 80) return no(400, 'That block can’t be kept.');
      const r = await keep(req, token, handle, slug, block);
      if (r.status === 401) return go(`/app/?then=${encodeURIComponent(to)}`, { 'set-cookie': dropCookie });
      return r.ok ? go(`${to.split('?')[0]}?kept=1`) : no(r.status, r.error);
    }
    if (what === 'critique') {
      const handle = f.get('handle') ?? '', slug = f.get('slug') ?? '';
      if (!/^[\w-]{1,40}$/.test(handle) || !/^[\w-]{1,60}$/.test(slug)) return no(400, 'That room can’t be noted.');
      const { res, data } = await call(req, token, 'POST', '/api/critique', { handle, slug, body: (f.get('body') ?? '').slice(0, 600) });
      if (res.status === 401) return go(`/app/?then=${encodeURIComponent(to)}`, { 'set-cookie': dropCookie });
      return res.ok ? go(`${to.split('#')[0]}#notes`) : no(res.status, data.error ?? 'That note couldn’t be added.');
    }
    if (what === 'join') {
      if (!/^gcol_[\w-]{43}$/.test(joinTok)) return no(400, 'That invite link is not valid.');
      const { res, data } = await call(req, token, 'POST', `/api/join/${joinTok}`, {});
      if (res.status === 401) return go(`/app/?then=${encodeURIComponent(joinBack)}`, { 'set-cookie': dropCookie });
      if (!res.ok || !data?.room?.id) return no(res.status, data?.error ?? 'Could not join this collection.');
      return go(`/app/collab/${encodeURIComponent(String(data.room.id))}`);
    }
    return no(404, 'There is nothing at that address.');
  }

  /**
   * Keeps someone's public block in the private archive of whoever is signed in, as the app does it: a copy of the
   * picture among their own files, and one new block in Inbox that says where it came from. Every app they are
   * signed in on brings it down the next time it looks.
   */
  async function keep(req: Request, token: string, handle: string, slug: string, block: string): Promise<{ ok: boolean; status: number; error: string }> {
    const bad = (status: number, error: string) => ({ ok: false, status, error });
    const seen = await call(req, null, 'GET', `/api/u/${encodeURIComponent(handle)}/${encodeURIComponent(slug)}/${encodeURIComponent(block)}`);
    if (!seen.res.ok) return bad(seen.res.status, seen.data.error ?? 'That block isn’t public.');
    const b = seen.data.block ?? {}, room = seen.data.room ?? {}, at = new Date(o.now()), stamp = `${String(at.getTime()).padStart(13, '0')}-webpage0`;
    const text = (v: unknown, n: number) => typeof v === 'string' ? v.slice(0, n) : '';
    const link = /^https?:\/\//i.test(b.link ?? '') ? text(b.link, 2000) : '', why = text(b.why, 4000).trim(), origin = new URL(req.url).origin;
    const fields: Record<string, unknown> = {
      kind: b.file ? 'capture' : link ? 'link' : 'note', project: 'Inbox', createdAt: at.toISOString().replace(/\.\d{3}Z$/, 'Z'), title: text(b.title, 300),
      body: text(b.body, 100_000) || (why ? `@${handle}: “${why}”` : ''), rationale: '', alternatives: '', link: link || `${origin}/${handle}/${slug}#${encodeURIComponent(block)}`, tags: [],
      origin: 'import', sourceApp: `@${handle}`, label: `${text(room.title, 200)} · @${handle}`,
      via: b.via && /^[\w-]{1,40}$/.test(b.via.handle ?? '') && /^[\w-]{1,60}$/.test(b.via.slug ?? '') ? { handle: b.via.handle, slug: b.via.slug, id: text(b.via.id, 80) } : { handle, slug, id: block },
    };
    if (typeof b.file === 'string' && /^[a-f0-9]{64}$/.test(b.file)) {
      const pic = await inner(new Request(new URL(`/files/${b.file}`, req.url).toString()));
      const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' } as Record<string, string>)[(pic.headers.get('content-type') ?? '').split(';')[0]];
      if (pic.ok && ext) {
        const bytes = new Uint8Array(await pic.arrayBuffer()), parts = Math.max(1, Math.ceil(bytes.length / CHUNK));
        for (let n = 0; n < parts; n++) {
          const part = bytes.slice(n * CHUNK, (n + 1) * CHUNK);
          const up = await inner(new Request(new URL(`/api/sync/blobs/${b.file}/${n}?size=${bytes.length}`, req.url).toString(), { method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream' }, body: part as unknown as BodyInit }));
          if (!up.ok) { const e: any = await up.json().catch(() => ({})); return bad(up.status, e.error ?? 'The picture couldn’t be kept.'); }
        }
        const name = `${fields.createdAt as string}`.replace(/[-:]/g, '').replace('T', '-').replace('Z', '') + `-${[...crypto.getRandomValues(new Uint8Array(3))].map(x => x.toString(36).padStart(2, '0')).join('').slice(0, 5)}.${ext}`;
        fields.imageFile = name; fields._files = { [name]: { hash: b.file, size: bytes.length } };
        if (Number.isFinite(b.w) && Number.isFinite(b.h)) { fields.width = b.w; fields.height = b.h; }
      } else fields.kind = link ? 'link' : 'note';
    }
    const stamps: Record<string, string> = {};
    for (const k of Object.keys(fields)) stamps[k] = stamp;
    const sent = await call(req, token, 'POST', '/api/sync/push', { records: [{ kind: 'entry', id: crypto.randomUUID().toUpperCase(), project: 'Inbox', fields, stamps }] });
    if (!sent.res.ok) return bad(sent.res.status, sent.data.error ?? 'That block couldn’t be kept.');
    return sent.data.applied === 1 ? { ok: true, status: 200, error: '' } : bad(400, 'That block couldn’t be kept.');
  }

  return async function handle(req: Request): Promise<Response> {
    let path = '/';
    try { path = new URL(req.url).pathname; } catch { return inner(req); }
    const started = o.now();
    if (path === '/app' || path.startsWith('/app/')) { const res = await app(req, path); line(req, path, res.status, started); return res; }
    // A request with a token of its own is the desktop app, or a script: the cookie has no part in it.
    const token = req.headers.has('authorization') ? null : cookieOf(req);
    const secure = (res: Response) => { if (req.url.startsWith('https:')) { try { res.headers.set('strict-transport-security', 'max-age=31536000'); } catch { /* fixed headers */ } } return res; };
    if (path.startsWith('/api/web/')) { const res = secure(await session(req, path.slice(9), token)); line(req, path, res.status, started); return res; }
    if (path.startsWith('/web/')) { const res = secure(await form(req, path.slice(5), token)); line(req, '/web/…', res.status, started); return res; }
    if (!token) return inner(req);

    const safe = req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS';
    if (!path.startsWith('/api/')) return safe ? inner(as(req, token)) : inner(req);
    // Anything that changes something must prove it came from the app's own page: the header only that page can set, holding what only it was told.
    if (!safe && (!ours(req) || !same(req.headers.get('x-ghast-csrf') ?? '', await csrfOf(token)))) { line(req, path, 403, started); return secure(no(403, 'That didn’t come from Ghast.', { csrf: true })); }
    const res = await inner(as(req, token));
    // A new session for this browser (the password was changed) goes into the cookie, never into the page.
    if (path === '/api/me/password' && res.ok) {
      const data: any = await res.json().catch(() => ({}));
      if (typeof data.token !== 'string') return json(data, res.status);
      const { token: fresh, ...rest } = data;
      return secure(json({ ...rest, csrf: await csrfOf(fresh) }, res.status, { 'set-cookie': setCookie(fresh) }));
    }
    const over = res.status === 401 || (res.ok && (path === '/api/logout/all' || (path === '/api/me' && req.method === 'DELETE')));
    if (over) { const out = new Response(res.body, res); out.headers.append('set-cookie', dropCookie); if (res.ok) out.headers.set('clear-site-data', '"cache", "storage"'); return out; }
    return res;
  };
}
