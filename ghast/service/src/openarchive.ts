// Open public-domain museum archive discovery (Art Institute of Chicago CC0 Open API).
//
//   GET /api/open/search?q=<query>            search CC0 public-domain artworks (signed-in)
//   GET /api/open/image?id=<uuid>&w=<400|843> proxy a CC0 IIIF artwork image (strict UUID + width allowlist)
//
// Zero SSRF: upstream URLs are assembled strictly from validated UUIDs and fixed widths (400 or 843)
// against api.artic.edu and www.artic.edu/iiif/2 only, with redirects refused and body sizes capped.

import type { RateName } from './app';

export const ARTIC_API = 'https://api.artic.edu/api/v1/artworks/search';
export const ARTIC_IIIF = 'https://www.artic.edu/iiif/2';
export const ARTIC_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_WIDTHS = new Set(['400', '843']);
const JSON_MAX = 4 * 1024 * 1024;
const IMAGE_MAX = 10 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

interface Deps {
  need(req: Request): Promise<{ id: string }>;
  hit(req: Request, name: RateName, subject?: string): Promise<void>;
  fetch: typeof fetch;
  userAgent: string;
}

export interface OpenWork {
  id: number;
  imageId: string;
  title: string;
  artist: string;
  date: string;
  kind: string;
  sourceUrl: string;
  thumbUrl: string;
  imageUrl: string;
  color?: string;
  width?: number;
  height?: number;
}

/** Converts HSL (h: 0-360, s: 0-100, l: 0-100) into a lowercase #rrggbb hex string. */
export function hslToHex(h: number, s: number, l: number): string {
  const hh = ((Number.isFinite(h) ? h : 0) % 360 + 360) % 360;
  const ss = Math.max(0, Math.min(100, Number.isFinite(s) ? s : 0)) / 100;
  const ll = Math.max(0, Math.min(100, Number.isFinite(l) ? l : 0)) / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let r = 0, g = 0, b = 0;
  if (hh < 60) { r = c; g = x; }
  else if (hh < 120) { r = x; g = c; }
  else if (hh < 180) { g = c; b = x; }
  else if (hh < 240) { g = x; b = c; }
  else if (hh < 300) { r = x; b = c; }
  else { r = c; b = x; }
  const toHex = (v: number) => Math.round(Math.max(0, Math.min(255, (v + m) * 255))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

const say = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });

/** Reads at most `most` bytes, or null if the response exceeds the limit. */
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

export function openArchiveProxy(d: Deps) {
  return async function api(req: Request, parts: string[], url: URL): Promise<Response> {
    if (req.method !== 'GET') return say(405, 'Only reading is allowed from open museum archives.');

    if (parts.length === 1 && parts[0] === 'search') {
      const user = await d.need(req);
      await d.hit(req, 'arenaUser', user.id);
      await d.hit(req, 'arenaIP');
      const q = (url.searchParams.get('q') ?? '').trim();
      if (q.length < 2 || q.length > 120) return say(400, 'Search needs 2 to 120 characters.');
      const endpoint = `${ARTIC_API}?q=${encodeURIComponent(q)}&query[term][is_public_domain]=true&fields=id,title,artist_title,date_display,image_id,artwork_type_title,color,thumbnail&limit=16`;
      let res: Response;
      try {
        res = await d.fetch(endpoint, {
          method: 'GET',
          redirect: 'manual',
          headers: { accept: 'application/json', 'user-agent': d.userAgent },
        });
      } catch {
        return say(502, 'The open museum archive couldn’t be reached.');
      }
      const headers: Record<string, string> = {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      };
      if (res.status >= 300 && res.status < 400) return say(502, 'The open museum archive sent Ghast somewhere else.');
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        return new Response(JSON.stringify({ works: [] }), { status: res.status >= 500 ? 502 : 200, headers });
      }
      const raw = await upTo(res, JSON_MAX);
      if (!raw) return new Response(JSON.stringify({ works: [] }), { status: 200, headers });
      let parsed: any;
      try { parsed = JSON.parse(new TextDecoder().decode(raw)); } catch { return new Response(JSON.stringify({ works: [] }), { status: 200, headers }); }
      const list: unknown[] = Array.isArray(parsed?.data) ? parsed.data : [];
      const seen = new Set<string>();
      const works: OpenWork[] = [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const c = item as Record<string, unknown>;
        const id = typeof c.id === 'number' && Number.isInteger(c.id) && c.id > 0 ? c.id : 0;
        const rawImageId = typeof c.image_id === 'string' ? c.image_id.trim() : '';
        if (!id || !ARTIC_UUID.test(rawImageId)) continue;
        const imageId = rawImageId.toLowerCase();
        if (seen.has(imageId)) continue;
        const title = typeof c.title === 'string' ? c.title.trim().slice(0, 200) : '';
        if (!title) continue;
        seen.add(imageId);
        const artist = typeof c.artist_title === 'string' ? c.artist_title.trim().slice(0, 120) : '';
        const date = typeof c.date_display === 'string' ? c.date_display.trim().slice(0, 60) : '';
        const kind = typeof c.artwork_type_title === 'string' ? c.artwork_type_title.trim().slice(0, 60) : '';
        const col = c.color as { h?: unknown; s?: unknown; l?: unknown } | null | undefined;
        const color = col && typeof col.h === 'number' && typeof col.s === 'number' && typeof col.l === 'number'
          ? hslToHex(col.h, col.s, col.l) : undefined;
        const thumb = c.thumbnail as { width?: unknown; height?: unknown } | null | undefined;
        const width = typeof thumb?.width === 'number' && thumb.width > 0 ? Math.round(thumb.width) : undefined;
        const height = typeof thumb?.height === 'number' && thumb.height > 0 ? Math.round(thumb.height) : undefined;
        works.push({
          id,
          imageId,
          title,
          artist,
          date,
          kind,
          sourceUrl: `https://www.artic.edu/artworks/${id}`,
          thumbUrl: `/api/open/image?id=${imageId}&w=400`,
          imageUrl: `/api/open/image?id=${imageId}&w=843`,
          ...(color ? { color } : {}),
          ...(width && height ? { width, height } : {}),
        });
        if (works.length >= 16) break;
      }
      return new Response(JSON.stringify({ works }), { status: 200, headers });
    }

    if (parts.length === 1 && parts[0] === 'image') {
      const rawId = (url.searchParams.get('id') ?? '').trim();
      const w = (url.searchParams.get('w') ?? '400').trim();
      if (!ARTIC_UUID.test(rawId) || !ALLOWED_WIDTHS.has(w)) {
        return say(400, 'That artwork image address isn’t valid.');
      }
      await d.hit(req, 'arenaIP');
      const id = rawId.toLowerCase();
      let res: Response;
      try {
        res = await d.fetch(`${ARTIC_IIIF}/${id}/full/${w},/0/default.jpg`, {
          method: 'GET',
          redirect: 'manual',
          headers: { accept: 'image/*', 'user-agent': d.userAgent },
        });
      } catch {
        return say(502, 'That artwork image couldn’t be fetched.');
      }
      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel().catch(() => {});
        return say(502, 'The open museum archive sent Ghast somewhere else.');
      }
      const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (!res.ok || !IMAGE_TYPES.has(type)) {
        await res.body?.cancel().catch(() => {});
        return say(res.status === 404 ? 404 : res.ok ? 415 : 502, 'That artwork image couldn’t be fetched.');
      }
      const body = await upTo(res, IMAGE_MAX);
      if (!body) return say(413, 'That artwork image is too big.');
      return new Response(body as BodyInit, {
        status: 200,
        headers: {
          'content-type': type,
          'cache-control': 'public, max-age=86400',
          'x-content-type-options': 'nosniff',
          'content-security-policy': "default-src 'none'; sandbox",
        },
      });
    }

    return say(404, 'That isn’t an open museum archive address.');
  };
}
