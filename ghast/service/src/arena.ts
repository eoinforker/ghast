// Are.na, for the web app. Ghast in a browser may ask nothing but this address
// (its content policy says so, and a test holds it there), so a channel the
// person brings in (src/core/arena.ts) is asked for through here: a narrow
// pass-through to Are.na's public API and its picture host, and nothing else.
//
//   GET /api/arena/v3/channels/:slug                      a channel
//   GET /api/arena/v3/channels/:slug/contents?per&page    a page of its blocks
//   GET /api/arena/picture?u=https://images.are.na/…      one picture
//   GET /api/arena/search?q=<query>                       public channel search
//
// GET only, for a signed-in account, counted per account and per caller. A
// personal access token for a private channel comes in the X-Arena-Token
// header and goes on to Are.na as a bearer token; it is never stored, and the
// log line for the request (app.ts) holds no headers, so never the token.

import type { RateName } from './app';

export const ARENA_API = 'https://api.are.na';
export const ARENA_PICTURES = 'images.are.na';
/** Are.na serves resized images from images.are.na and animated GIFs / originals from its CloudFront CDN. */
export const ARENA_PICTURE_HOSTS = new Set([ARENA_PICTURES, 'd2w9rnfcy7mm78.cloudfront.net']);
const SLUG = /^[a-z0-9][a-z0-9_-]{0,199}$/i;
const PICTURE_MAX = 40 * 1024 * 1024, JSON_MAX = 8 * 1024 * 1024;
const PICTURE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
/** What Are.na says about its limits is passed back, so the app can wait as asked. */
const PASS = ['retry-after', 'x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset', 'x-ratelimit-window', 'x-ratelimit-tier'];

interface Deps {
  need(req: Request): Promise<{ id: string }>;
  hit(req: Request, name: RateName, subject?: string): Promise<void>;
  fetch: typeof fetch;
  userAgent: string;
}

const say = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
const whole = (n: string | null, of: number) => { const v = Number(n); return Number.isInteger(v) && v >= 1 && v <= of ? v : null; };

/** Reads at most `most` bytes, or null if there is more. */
async function upTo(res: Response, most: number): Promise<Uint8Array | null> {
  if (Number(res.headers.get('content-length') ?? 0) > most) { await res.body?.cancel().catch(() => {}); return null; }
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader(), parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > most) { await reader.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  return out;
}

/** The address on Are.na a request here stands for, or null if it stands for nothing allowed. */
export function arenaTarget(parts: string[], url: URL): { kind: 'api' | 'picture'; to: string } | null {
  const [v, channels, slug, contents, more] = parts;
  if (v === 'picture' && parts.length === 1) {
    let u: URL;
    try { u = new URL(url.searchParams.get('u') ?? ''); } catch { return null; }
    if (u.protocol !== 'https:' || !ARENA_PICTURE_HOSTS.has(u.hostname) || u.port || u.username || u.password) return null;
    return { kind: 'picture', to: u.toString() };
  }
  if (v !== 'v3' || channels !== 'channels' || !slug || !SLUG.test(slug) || more !== undefined) return null;
  if (contents === undefined) return { kind: 'api', to: `${ARENA_API}/v3/channels/${slug}` };
  if (contents !== 'contents') return null;
  const per = whole(url.searchParams.get('per') ?? '24', 100), page = whole(url.searchParams.get('page') ?? '1', 10_000);
  if (!per || !page) return null;
  return { kind: 'api', to: `${ARENA_API}/v3/channels/${slug}/contents?per=${per}&page=${page}` };
}

export function arenaProxy(d: Deps) {
  return async function api(req: Request, parts: string[], url: URL): Promise<Response> {
    if (req.method !== 'GET') return say(405, 'Only reading is passed on to Are.na.');
    if (parts.length === 1 && parts[0] === 'search') {
      const user = await d.need(req);
      await d.hit(req, 'arenaUser', user.id);
      await d.hit(req, 'arenaIP');
      const q = (url.searchParams.get('q') ?? '').trim();
      if (q.length < 2 || q.length > 120) return say(400, 'Search needs 2 to 120 characters.');
      let res: Response;
      try {
        res = await d.fetch(`${ARENA_API}/v2/search/channels?q=${encodeURIComponent(q)}&per=12`, {
          method: 'GET', redirect: 'manual',
          headers: { accept: 'application/json', 'user-agent': d.userAgent },
        });
      } catch { return say(502, 'Are.na couldn’t be reached.'); }
      const headers: Record<string, string> = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
      if (res.status >= 300 && res.status < 400) return say(502, 'Are.na sent Ghast somewhere else.');
      if (!res.ok) { await res.body?.cancel().catch(() => {}); return new Response(JSON.stringify({ channels: [] }), { status: res.status >= 500 ? 502 : 200, headers }); }
      const raw = await upTo(res, JSON_MAX);
      if (!raw) return new Response(JSON.stringify({ channels: [] }), { status: 200, headers });
      let parsed: any;
      try { parsed = JSON.parse(new TextDecoder().decode(raw)); } catch { return new Response(JSON.stringify({ channels: [] }), { status: 200, headers }); }
      const list: unknown[] = Array.isArray(parsed?.channels) ? parsed.channels : Array.isArray(parsed?.data) ? parsed.data : [];
      const channels: { id: number | string; slug: string; title: string; author: string; length: number; updatedAt: string; url: string }[] = [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const c = item as Record<string, any>;
        if (c.status === 'private' || c.private === true) continue;
        const length = typeof c.length === 'number' && Number.isFinite(c.length) ? Math.max(0, Math.round(c.length)) : 0;
        if (length <= 0) continue;
        const slug = typeof c.slug === 'string' && SLUG.test(c.slug) ? c.slug : '';
        const title = typeof c.title === 'string' ? c.title.trim().slice(0, 200) : '';
        if (!slug || !title) continue;
        const userObj = c.user && typeof c.user === 'object' ? c.user : null;
        const authorSlug = typeof userObj?.slug === 'string' && SLUG.test(userObj.slug) ? userObj.slug : typeof c.owner_slug === 'string' && SLUG.test(c.owner_slug) ? c.owner_slug : '';
        const rawAuthor = (typeof userObj?.username === 'string' && userObj.username.trim()) || (typeof userObj?.full_name === 'string' && userObj.full_name.trim()) || authorSlug || 'are.na';
        const author = rawAuthor.replace(/^@+/, '').slice(0, 80) || 'are.na';
        const id = typeof c.id === 'number' || typeof c.id === 'string' ? c.id : slug;
        const updatedAt = typeof c.updated_at === 'string' ? c.updated_at : typeof c.updatedAt === 'string' ? c.updatedAt : '';
        const channelUrl = authorSlug ? `https://www.are.na/${authorSlug}/${slug}` : `https://www.are.na/channels/${slug}`;
        channels.push({ id, slug, title, author, length, updatedAt, url: channelUrl });
        if (channels.length >= 12) break;
      }
      return new Response(JSON.stringify({ channels }), { status: 200, headers });
    }
    const target = arenaTarget(parts, url);
    if (!target) return say(404, 'That isn’t something Ghast asks Are.na for.');
    const user = await d.need(req);
    await d.hit(req, 'arenaUser', user.id);
    await d.hit(req, 'arenaIP');
    const token = (req.headers.get('x-arena-token') ?? '').trim();
    if (token.length > 400 || /[^\x21-\x7e]/.test(token)) return say(400, 'That token can’t be right.');
    let res: Response;
    try {
      res = await d.fetch(target.to, {
        method: 'GET', redirect: 'manual',
        headers: { 'user-agent': d.userAgent, ...(target.kind === 'api' ? { accept: 'application/json' } : { accept: 'image/*' }), ...(token && target.kind === 'api' ? { authorization: `Bearer ${token}` } : {}) },
      });
    } catch { return say(502, 'Are.na couldn’t be reached.'); }
    const headers: Record<string, string> = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    for (const h of PASS) { const v = res.headers.get(h); if (v) headers[h] = v; }
    if (target.kind === 'api') {
      if (res.status >= 300 && res.status < 400) return say(502, 'Are.na sent Ghast somewhere else.');
      const body = await upTo(res, JSON_MAX);
      if (!body) return say(502, 'That is more than Ghast will carry from Are.na at once.');
      return new Response(body as BodyInit, { status: res.status, headers: { ...headers, 'content-type': 'application/json; charset=utf-8' } });
    }
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!res.ok || !PICTURE_TYPES.has(type)) { await res.body?.cancel().catch(() => {}); return say(res.ok ? 415 : 502, 'That picture couldn’t be fetched.'); }
    const body = await upTo(res, PICTURE_MAX);
    if (!body) return say(413, 'That picture is too big.');
    return new Response(body as BodyInit, { status: 200, headers: { ...headers, 'content-type': type, 'content-security-policy': "default-src 'none'; sandbox" } });
  };
}
