// Paste a link, get the thing itself: its title, who made it, a picture of it kept here, the date, and, for a film or
// a song, a player that loads only when asked. Most of it is oEmbed (an open format a site answers with a title, an
// author and a thumbnail); everywhere else a page's own Open Graph tags say much the same. Pure: the fetching is the
// caller's (src/main/embed.ts on a computer, the service's narrow relay in a browser).
//
// A player's address is never taken from what a site or another copy of the archive said: it is built here, for the
// few providers on the list, from the link alone. The provider's own embed html (which carries scripts) is never kept.

export interface EmbedFacts {
  title?: string; author?: string; authorLink?: string; thumbnail?: string; site?: string; date?: string; duration?: number;
  /** The text of a post that has no picture (X answers with its words only). */
  text?: string;
}

interface Provider { id: string; name: string; match: RegExp; oembed?: string; player?: (u: URL) => string | null }

const id11 = (s: string | null | undefined) => s && /^[\w-]{11}$/.test(s) ? s : null;
const youtubeID = (u: URL) => u.hostname.endsWith('youtu.be') ? id11(u.pathname.slice(1).split('/')[0])
  : id11(u.searchParams.get('v')) ?? id11(u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1]);

/** The providers that answer oEmbed without a token, and their click-to-play players. */
export const PROVIDERS: Provider[] = [
  { id: 'youtube', name: 'YouTube', match: /(^|\.)(youtube\.com|youtu\.be)$/, oembed: 'https://www.youtube.com/oembed?format=json&url=',
    player: u => { const v = youtubeID(u); return v ? `https://www.youtube-nocookie.com/embed/${v}?autoplay=1` : null; } },
  { id: 'vimeo', name: 'Vimeo', match: /(^|\.)vimeo\.com$/, oembed: 'https://vimeo.com/api/oembed.json?url=',
    player: u => { const v = u.pathname.match(/^\/(?:video\/)?(\d{5,12})/)?.[1]; return v ? `https://player.vimeo.com/video/${v}?dnt=1&autoplay=1` : null; } },
  { id: 'tiktok', name: 'TikTok', match: /(^|\.)tiktok\.com$/, oembed: 'https://www.tiktok.com/oembed?url=',
    player: u => { const v = u.pathname.match(/\/(?:video|photo)\/(\d{10,25})/)?.[1]; return v ? `https://www.tiktok.com/player/v1/${v}` : null; } },
  { id: 'figma', name: 'Figma', match: /(^|\.)figma\.com$/, oembed: 'https://www.figma.com/api/oembed?url=',
    player: u => /^\/(?:file|design|proto|board|slides|deck|community\/file)\/[\w-]+/.test(u.pathname) ? `https://www.figma.com/embed?embed_host=ghast&url=${encodeURIComponent(u.origin + u.pathname + u.search)}` : null },
  { id: 'loom', name: 'Loom', match: /(^|\.)loom\.com$/, oembed: 'https://www.loom.com/v1/oembed?url=',
    player: u => { const v = u.pathname.match(/^\/(?:share|embed)\/([0-9a-f]{20,40})/)?.[1]; return v ? `https://www.loom.com/embed/${v}?autoplay=1` : null; } },
  { id: 'spotify', name: 'Spotify', match: /(^|\.)open\.spotify\.com$/, oembed: 'https://open.spotify.com/oembed?url=',
    player: u => { const m = u.pathname.match(/^\/(track|album|playlist|episode|show)\/([A-Za-z0-9]{10,40})/); return m ? `https://open.spotify.com/embed/${m[1]}/${m[2]}` : null; } },
  { id: 'soundcloud', name: 'SoundCloud', match: /(^|\.)soundcloud\.com$/, oembed: 'https://soundcloud.com/oembed?format=json&url=',
    player: u => /^\/[\w-]+\/[\w-]+/.test(u.pathname) ? `https://w.soundcloud.com/player/?url=${encodeURIComponent(`https://soundcloud.com${u.pathname}`)}&auto_play=true` : null },
  { id: 'pinterest', name: 'Pinterest', match: /(^|\.)pinterest\.[a-z.]+$/, oembed: 'https://www.pinterest.com/oembed.json?url=' },
  { id: 'x', name: 'X', match: /(^|\.)(x\.com|twitter\.com)$/, oembed: 'https://publish.twitter.com/oembed?omit_script=1&url=' },
];
/** The hosts a player may be framed from, and only after a click: the Content-Security-Policy's frame-src. */
export const PLAYER_HOSTS = ['https://www.youtube-nocookie.com', 'https://player.vimeo.com', 'https://www.tiktok.com', 'https://www.figma.com', 'https://www.loom.com', 'https://open.spotify.com', 'https://w.soundcloud.com'];
/** The hosts the service's relay may ask: each provider's oEmbed endpoint. Thumbnails come from wherever they say. */
export const OEMBED_HOSTS = [...new Set(PROVIDERS.flatMap(p => p.oembed ? [new URL(p.oembed).hostname] : []))];

/** Fills gaps in oEmbed facts from the page's own Open Graph tags without overwriting what oEmbed already gave. */
export function mergeFacts(primary: EmbedFacts, fallback: EmbedFacts): EmbedFacts {
  return {
    ...(fallback.title || primary.title ? { title: primary.title || fallback.title } : {}),
    ...(fallback.author || primary.author ? { author: primary.author || fallback.author } : {}),
    ...(fallback.authorLink || primary.authorLink ? { authorLink: primary.authorLink || fallback.authorLink } : {}),
    ...(fallback.thumbnail || primary.thumbnail ? { thumbnail: primary.thumbnail || fallback.thumbnail } : {}),
    ...(fallback.site || primary.site ? { site: primary.site || fallback.site } : {}),
    ...(fallback.date || primary.date ? { date: primary.date || fallback.date } : {}),
    ...(primary.duration ?? fallback.duration ? { duration: primary.duration ?? fallback.duration } : {}),
    ...(fallback.text || primary.text ? { text: primary.text || fallback.text } : {}),
  };
}

const parse = (link: string) => { try { const u = new URL(link); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; } };
export function providerOf(link: string): Provider | null {
  const u = parse(link);
  return u ? PROVIDERS.find(p => p.match.test(u.hostname.toLowerCase())) ?? null : null;
}
/** Where to ask for a link's oEmbed, or null where only its page's tags will do. */
export function oembedURL(link: string): string | null {
  const p = providerOf(link);
  return p?.oembed ? p.oembed + encodeURIComponent(link) : null;
}
/** The player for a link, built here from the link alone; null for anything not on the list. */
export function playerOf(link: string): { src: string; provider: string } | null {
  const u = parse(link), p = providerOf(link);
  const src = u && p?.player ? p.player(u) : null;
  return src && PLAYER_HOSTS.some(h => src.startsWith(h + '/')) ? { src, provider: p!.name } : null;
}

const str = (v: unknown, most = 300) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '';
const httpURL = (v: unknown) => { const s = str(v, 2000); const u = parse(s); return u && u.protocol === 'https:' ? u.toString() : undefined; };
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|#39);/gi, (_, c: string) => {
  const k = c.toLowerCase();
  if (k === 'amp') return '&'; if (k === 'lt') return '<'; if (k === 'gt') return '>'; if (k === 'quot') return '"'; if (k === 'apos' || k === '#39') return '\'';
  const n = k.startsWith('#x') ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
  return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
});
const plain = (html: string) => decode(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ' ')).replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();

/** What an oEmbed answer says, kept only as it may be. The html is read for a post's words only, never kept. */
export function fromOEmbed(raw: unknown): EmbedFacts {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, out: EmbedFacts = {};
  const title = str(r.title); if (title) out.title = title;
  const author = str(r.author_name, 120); if (author) out.author = author;
  const link = httpURL(r.author_url); if (link) out.authorLink = link;
  const thumb = httpURL(r.thumbnail_url); if (thumb) out.thumbnail = thumb;
  const site = str(r.provider_name, 60); if (site) out.site = site;
  const date = str(r.upload_date, 40); if (date && Number.isFinite(Date.parse(date))) out.date = new Date(Date.parse(date)).toISOString();
  if (typeof r.duration === 'number' && r.duration > 0 && r.duration < 864000) out.duration = Math.round(r.duration);
  // A post with no picture (X): its words, from inside the blockquote, without the "— name (@handle) date" line.
  if (!thumb && typeof r.html === 'string' && /<blockquote/i.test(r.html)) {
    const p = r.html.match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1];
    const text = p ? plain(p).slice(0, 2000) : '';
    if (text) out.text = text;
  }
  return out;
}

/** A page's own tags: Open Graph, then the Twitter card, then its <title>. */
export function fromHTML(html: string, base: string): EmbedFacts {
  const head = html.slice(0, 400_000), out: EmbedFacts = {};
  const metas = new Map<string, string>();
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0], key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase(), content = tag.match(/\bcontent\s*=\s*("([^"]*)"|'([^']*)')/i);
    if (key && content && !metas.has(key)) metas.set(key, decode(content[2] ?? content[3] ?? ''));
  }
  const title = str(metas.get('og:title') || metas.get('twitter:title') || decode(head.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? ''));
  if (title) out.title = title;
  const img = metas.get('og:image:secure_url') || metas.get('og:image') || metas.get('twitter:image') || metas.get('twitter:image:src');
  if (img) { try { const u = new URL(img, base); if (u.protocol === 'https:') out.thumbnail = u.toString(); } catch { /* not an address */ } }
  const site = str(metas.get('og:site_name'), 60); if (site) out.site = site;
  const author = str(metas.get('author') || metas.get('article:author') || metas.get('twitter:creator'), 120); if (author && !/^https?:/.test(author)) out.author = author;
  const date = metas.get('article:published_time') || metas.get('og:published_time') || metas.get('date');
  if (date && Number.isFinite(Date.parse(date))) out.date = new Date(Date.parse(date)).toISOString();
  return out;
}

/** True for an address a relay or a computer may go and read: https or http to a named public host, never a bare IP or a local name. */
export function fetchable(link: string): boolean {
  const u = parse(link);
  if (!u || u.username || u.password || (u.port && u.port !== '443' && u.port !== '80')) return false;
  const h = u.hostname.toLowerCase();
  if (/^[\d.]+$/.test(h) || h.includes(':') || h.startsWith('[')) return false;
  if (h === 'localhost' || !h.includes('.') || /\.(local|localhost|internal|lan|home|arpa|test|invalid)$/.test(h)) return false;
  return true;
}

/** The facts as fields of a block: its title, who made it, its source and when. The picture is the caller's to keep. */
export function entryFields(link: string, f: EmbedFacts): { title?: string; sourceApp?: string; body?: string; embed: { provider: string; author?: string; authorLink?: string; date?: string; duration?: number } } {
  const p = providerOf(link);
  let site = f.site || p?.name;
  if (!site) { try { site = new URL(link).hostname.replace(/^www\./, ''); } catch { site = ''; } }
  return {
    ...(f.title ? { title: f.title } : {}),
    ...(site ? { sourceApp: site } : {}),
    ...(f.text ? { body: f.text } : {}),
    embed: { provider: p?.id ?? 'web', ...(f.author ? { author: f.author } : {}), ...(f.authorLink ? { authorLink: f.authorLink } : {}), ...(f.date ? { date: f.date } : {}), ...(f.duration ? { duration: f.duration } : {}) },
  };
}
