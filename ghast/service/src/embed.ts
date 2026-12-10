// A pasted link, for the web app and Android: what Ghast in a browser can't ask for itself (its page asks nothing but
// this address). A narrow relay, shaped like the Are.na one: GET only, for a signed-in account, counted per account
// and per caller, and only public named hosts. It answers with the facts (core/embed.ts reads oEmbed for the providers
// on its list, else the page's own Open Graph tags), and passes one picture back at a time.
//
//   GET /api/embed?url=https://…            { title, author, thumbnail, site, date, duration, text }
//   GET /api/embed/picture?u=https://…      the thumbnail's bytes
import type { RateName } from './app';
import { EmbedFacts, fetchable, fillGaps, fromHTML, fromOEmbed, mergeFacts, oembedURL } from '../../src/core/embed';

const PICTURE_MAX = 8 * 1024 * 1024, PAGE_MAX = 1024 * 1024, JSON_MAX = 256 * 1024;
const PICTURE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);

interface Deps { need(req: Request): Promise<{ id: string }>; hit(req: Request, name: RateName, subject?: string): Promise<void>; fetch: typeof fetch; userAgent: string }

const say = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

/** The body, up to `most` bytes; past that, nothing, or (`head`) only the start, which is where a page's tags are. */
async function upTo(res: Response, most: number, head = false): Promise<Uint8Array | null> {
  if (!head && Number(res.headers.get('content-length') ?? 0) > most) { await res.body?.cancel().catch(() => {}); return null; }
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader(), parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    if (n + value.byteLength > most) { await reader.cancel().catch(() => {}); if (!head) return null; parts.push(value.slice(0, most - n)); n = most; break; }
    n += value.byteLength; parts.push(value);
  }
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.byteLength; } return out;
}

/** Follows at most three redirects, each to a public named host, never a bare address or a local name. */
async function go(d: Deps, url: string, accept: string): Promise<Response | null> {
  let at = url;
  for (let i = 0; i < 4; i++) {
    if (!fetchable(at)) return null;
    let res: Response;
    try { res = await d.fetch(at, { method: 'GET', redirect: 'manual', headers: { 'user-agent': d.userAgent, accept } }); } catch { return null; }
    if (res.status >= 300 && res.status < 400) { const to = res.headers.get('location'); await res.body?.cancel().catch(() => {}); if (!to) return null; try { at = new URL(to, at).toString(); } catch { return null; } continue; }
    return res;
  }
  return null;
}

export function embedRelay(d: Deps) {
  return async function api(req: Request, parts: string[], url: URL): Promise<Response> {
    if (req.method !== 'GET') return say(405, 'Only reading.');
    const picture = parts[0] === 'picture' && parts.length === 1;
    if (parts.length && !picture) return say(404, 'Not here.');
    const target = (picture ? url.searchParams.get('u') : url.searchParams.get('url')) ?? '';
    if (target.length > 2000 || !fetchable(target)) return say(400, 'That isn’t an address Ghast can read.');
    const user = await d.need(req);
    await d.hit(req, 'embedUser', user.id);
    await d.hit(req, 'embedIP');
    if (picture) {
      const res = await go(d, target, 'image/*');
      const type = (res?.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (!res || !res.ok || !PICTURE_TYPES.has(type)) { await res?.body?.cancel().catch(() => {}); return say(502, 'That picture couldn’t be fetched.'); }
      const body = await upTo(res, PICTURE_MAX);
      if (!body) return say(413, 'That picture is too big.');
      return new Response(body as BodyInit, { status: 200, headers: { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } });
    }
    let facts: EmbedFacts = {};
    const o = oembedURL(target);
    if (o) {
      const res = await go(d, o, 'application/json');
      if (res?.ok) { const body = await upTo(res, JSON_MAX); if (body) { try { facts = fromOEmbed(JSON.parse(new TextDecoder().decode(body))); } catch { /* not JSON */ } } }
      else await res?.body?.cancel().catch(() => {});
    }
    if (!((facts.title && facts.thumbnail) || facts.text)) {
      const res = await go(d, target, 'text/html');
      if (res?.ok && /text\/html|xhtml/i.test(res.headers.get('content-type') ?? '')) { const body = await upTo(res, PAGE_MAX, true) ?? new Uint8Array(0); facts = mergeFacts(facts, fromHTML(new TextDecoder().decode(body), res.url || target)); }
      else await res?.body?.cancel().catch(() => {});
    }
    // A YouTube film's poster has a fixed address, and an article whose page can't be read still has a title in its address.
    facts = fillGaps(target, facts);
    return new Response(JSON.stringify(facts), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  };
}
