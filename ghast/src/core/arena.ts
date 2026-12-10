// Are.na, brought in. A channel's blocks arrive in a project as captures, each
// with its title, Are.na's description (as the capture's notes, never as the
// why), its source, the date it was made and the way back to the block. The
// why is left empty: it is the person's to write.
//
// The API is Are.na's v3 (https://api.are.na/v3, documented at dev.are.na).
// Public channels need no token; a private one needs the person's own
// personal access token, which is used for the one import and never kept.
// The same code runs on a computer (src/main) and in a browser (src/web):
// each hands it a way to ask the API, keep a picture and add the blocks.

import { Entry, EntryKind, iso, newEntry } from './types';

export const ARENA_API = 'https://api.are.na';
export const ARENA_SITE = 'https://www.are.na';
/** Are.na's own limit is 100 a page. */
const PER = 100;

/** Where an imported capture came from on Are.na: the block, the channel, and the block's page. */
export interface ArenaMark { id: number; channel: string; url: string }

/** A v3 block or channel, as the API sends it. Only what is read here is named. */
export interface ArenaItem {
  id: number;
  type: string;
  title?: string | null;
  created_at?: string;
  state?: string;
  description?: { markdown?: string; plain?: string } | string | null;
  content?: { markdown?: string; plain?: string } | string | null;
  source?: { url?: string | null; title?: string | null } | null;
  image?: ArenaImage | null;
  attachment?: { url?: string | null; filename?: string | null; content_type?: string | null } | null;
  embed?: { url?: string | null; source_url?: string | null; thumbnail_url?: string | null; title?: string | null } | null;
  slug?: string;
}
interface Version { src?: string; width?: number | null; height?: number | null }
export interface ArenaImage { src?: string; width?: number | null; height?: number | null; large?: Version; medium?: Version; small?: Version }

/**
 * The channel's slug, from whatever was pasted: a slug, an are.na address
 * (are.na/someone/channel, are.na/channel/slug) or the API's own address.
 * Null when it names no channel (a person's page, a block, another site).
 */
export function channelSlug(raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const ok = (x?: string) => x && /^[a-z0-9][a-z0-9_-]{0,199}$/i.test(x) ? x.toLowerCase() : null;
  if (!/[/.]/.test(s)) return ok(s);
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const parts = u.pathname.split('/').filter(Boolean).map(p => decodeURIComponent(p));
  if (host === 'api.are.na') { const i = parts.indexOf('channels'); return i >= 0 ? ok(parts[i + 1]) : null; }
  if (host !== 'are.na') return null;
  if (parts[0] === 'channel' || parts[0] === 'channels') return ok(parts[1]);
  if (parts.length < 2 || parts[0] === 'block') return null;
  return ok(parts[1]);
}

// Plain text: the notes and a text block are shown as words, so Are.na's markdown would show as asterisks.
const words = (v: ArenaItem['description']) => (typeof v === 'string' ? v : v?.plain ?? v?.markdown ?? '').trim();
const web = (v: unknown) => { if (typeof v !== 'string' || !v) return ''; try { return /^https?:$/.test(new URL(v).protocol) ? v : ''; } catch { return ''; } };
/** The picture to keep: Are.na's large copy (the original can be huge, or behind a check that turns away anything but a browser), then smaller ones. */
export function pictureOf(img?: ArenaImage | null, thumb?: string | null): { url: string; width?: number; height?: number } | null {
  for (const v of [img?.large, img?.medium, img]) {
    const url = web(v?.src);
    if (url) return { url, width: v?.width ?? img?.width ?? undefined, height: v?.height ?? img?.height ?? undefined };
  }
  const t = web(thumb);
  return t ? { url: t } : null;
}

export const blockURL = (id: number) => `${ARENA_SITE}/block/${id}`;

/** What a block becomes, before its picture is fetched; or why it isn't brought in. */
export type Plan = { entry: Entry; picture: { url: string; width?: number; height?: number } | null; needsPicture: boolean } | { skip: 'channel' | 'pending' };

/**
 * One block as a capture in `project`. Images keep their picture; text is
 * kept as text (Are.na's words, quoted, so it is never mistaken for a why);
 * links, attachments and media are links, each with its thumbnail. The
 * description goes in the notes; the why stays empty.
 */
export function planBlock(b: ArenaItem, project: string, channel: string, descriptionsAsWhy = false): Plan {
  if (b.type === 'Channel') return { skip: 'channel' };
  const kinds: Record<string, EntryKind> = { Image: 'capture', Text: 'text', Link: 'link', Attachment: 'link', Embed: 'link', Media: 'link' };
  const kind = kinds[b.type];
  if (!kind || typeof b.id !== 'number') return { skip: 'pending' };
  const at = b.created_at && Number.isFinite(Date.parse(b.created_at)) ? new Date(b.created_at) : new Date();
  const e = newEntry(kind, project, at);
  e.createdAt = iso(at);
  e.title = (b.title ?? '').trim().slice(0, 500);
  const notes = words(b.description);
  const source = web(b.source?.url);
  e.sourceApp = 'Are.na';
  e.origin = 'import';
  e.arena = { id: b.id, channel, url: blockURL(b.id) };
  if (descriptionsAsWhy && notes) e.rationale = notes.slice(0, 1200);
  let picture: ReturnType<typeof pictureOf> = null;
  if (b.type === 'Text') {
    e.body = descriptionsAsWhy ? words(b.content) : [words(b.content), notes].filter(Boolean).join('\n\n');
    e.link = source;
  } else if (b.type === 'Image') {
    e.body = descriptionsAsWhy ? '' : notes; e.link = source;
    picture = pictureOf(b.image);
  } else if (b.type === 'Attachment') {
    e.body = descriptionsAsWhy ? '' : notes; e.link = web(b.attachment?.url) || e.arena.url;
    if (!e.title) e.title = (b.attachment?.filename ?? '').trim();
    picture = pictureOf(b.image);
  } else {
    // A link, or media (a film, a song) kept as the link it plays at.
    e.body = descriptionsAsWhy ? '' : notes;
    e.link = source || web(b.embed?.source_url) || web(b.embed?.url) || e.arena.url;
    if (!e.title) e.title = (b.embed?.title ?? b.source?.title ?? '').trim();
    picture = pictureOf(b.image, b.embed?.thumbnail_url);
  }
  if (kind === 'link') e.label = e.title || undefined;
  return { entry: e, picture, needsPicture: b.type === 'Image' };
}

/** A project name for the channel that isn't taken: "Moodboard", or "Moodboard 2". */
export function freeName(title: string, taken: string[]): string {
  const base = (title || 'Are.na').replace(/\s+/g, ' ').trim().replace(/^@+/, '').slice(0, 80) || 'Are.na';
  const has = new Set(taken.map(n => n.toLowerCase()));
  if (!has.has(base.toLowerCase()) && !(base in Object.prototype)) return base;
  for (let n = 2; ; n++) if (!has.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
}

// MARK: Bringing a channel in

export interface ArenaReply { status: number; headers: { get(name: string): string | null }; json(): Promise<any> }
export interface ArenaIO {
  /** Asks the API. Rejects only when it can't be reached. */
  get(url: string, headers: Record<string, string>, signal?: AbortSignal): Promise<ArenaReply>;
  /** Fetches a picture and keeps it in the archive: its file name, and its size if it could be read. Null if it couldn't be kept. */
  picture(url: string, at: Date, signal?: AbortSignal): Promise<{ file: string; width?: number; height?: number } | null>;
  /** The Are.na blocks already in the archive, by block id, with the project each is in. */
  have(): Map<number, string>;
  /** Every project's name. */
  names(): string[];
  /** Makes the project, if it isn't there. */
  project(name: string): void;
  /** Adds what one page brought. */
  add(entries: Entry[]): void;
  /** Waits; a test waits for nothing. */
  sleep?(ms: number, signal?: AbortSignal): Promise<void>;
}

export interface ArenaSkipped {
  id: number;
  title: string;
  reason: 'channel' | 'pending' | 'picture' | 'already';
  url?: string;
}

export interface ArenaProgress { title: string; done: number; total: number }
export interface ArenaSummary {
  project: string; title: string; slug: string;
  /** Brought in now. */ added: number;
  /** In the archive already, from an earlier import. */ already: number;
  /** Channels inside the channel: left out, they are lists, not things. */ channels: number;
  /** Couldn't be brought in: a picture that wouldn't load, a block still being made. */ failed: number;
  /** Everything the channel holds, as Are.na counts it. */ total: number;
  cancelled: boolean;
  /** Named list of every skipped or failed item and why it couldn't come over. */
  skipped?: ArenaSkipped[];
}
export interface ArenaOptions {
  channel: string;
  /** A personal access token, for a private channel. Used for this import only. */
  token?: string;
  /** An existing project to bring the blocks into; otherwise a new one named after the channel. */
  into?: string | null;
  /** Bring Are.na block descriptions in as Ghast whys so context isn't lost on switch. */
  descriptionsAsWhy?: boolean;
  base?: string;
  signal?: AbortSignal;
  /** How long to wait between pages, in ms. Are.na asks for a short pause between calls. */
  pause?: number;
  /** Pictures fetched at once. */
  together?: number;
  userAgent?: string;
  onProgress?: (p: ArenaProgress) => void;
}

const cancelled = () => Object.assign(new Error('cancelled'), { cancelled: true });
const realSleep = (ms: number, signal?: AbortSignal) => new Promise<void>((done, fail) => {
  if (signal?.aborted) return fail(cancelled());
  const t = setTimeout(() => { signal?.removeEventListener('abort', stop); done(); }, ms);
  const stop = () => { clearTimeout(t); fail(cancelled()); };
  signal?.addEventListener('abort', stop, { once: true });
});

/** How long Are.na asks to be left alone, in ms, from a reply's headers; at most a little over a minute. */
export function waitFor(h: { get(name: string): string | null }, now = Date.now()): number {
  const after = Number(h.get('retry-after'));
  if (Number.isFinite(after) && after > 0) return Math.min(after * 1000, 65_000);
  const reset = Number(h.get('x-ratelimit-reset'));
  if (Number.isFinite(reset) && reset > 0) return Math.max(1000, Math.min(reset * 1000 - now + 250, 65_000));
  return 5000;
}

/**
 * Brings a channel in, page by page. What each page brings is added as it
 * arrives, so a cancel keeps what came before it. Blocks already in the
 * archive (by their Are.na id) are skipped, so bringing the same channel in
 * again adds only what is new.
 */
export async function importChannel(o: ArenaOptions, io: ArenaIO): Promise<ArenaSummary | { error: string }> {
  const slug = channelSlug(o.channel);
  if (!slug) return { error: 'That isn’t an Are.na channel. Paste its address.' };
  const base = (o.base ?? ARENA_API).replace(/\/+$/, '');
  const token = (o.token ?? '').trim();
  const headers: Record<string, string> = { accept: 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(o.userAgent ? { 'user-agent': o.userAgent } : {}) };
  const sleep = (ms: number) => (io.sleep ?? realSleep)(ms, o.signal);

  // Asks once, and again after a pause if Are.na says to slow down.
  const ask = async (url: string): Promise<{ ok: true; data: any; reply: ArenaReply } | { error: string }> => {
    for (let tries = 0; ; tries++) {
      if (o.signal?.aborted) throw cancelled();
      let r: ArenaReply;
      try { r = await io.get(url, headers, o.signal); }
      catch (e) { if (o.signal?.aborted || (e as any)?.cancelled) throw cancelled(); return { error: 'Are.na couldn’t be reached. Check your connection.' }; }
      if (r.status === 429 && tries < 3) { await sleep(waitFor(r.headers)); continue; }
      if (r.status === 401) return { error: token ? 'Are.na didn’t accept that token.' : 'That channel is private. Add a token to bring it in.' };
      if (r.status === 403 || r.status === 404) return { error: token ? 'That channel isn’t there, or that token can’t open it.' : 'No channel there. If it’s private, add a token.' };
      if (r.status === 429) return { error: 'Are.na asked Ghast to slow down. Try again in a minute.' };
      if (r.status < 200 || r.status >= 300) return { error: `Are.na answered ${r.status}. Try again later.` };
      let data: any;
      try { data = await r.json(); } catch { return { error: 'Are.na sent something Ghast couldn’t read.' }; }
      return { ok: true, data, reply: r };
    }
  };
  // Between calls: a short pause, and the rest of the window when the budget is spent.
  const breathe = async (r: ArenaReply) => {
    const left = Number(r.headers.get('x-ratelimit-remaining'));
    await sleep(Number.isFinite(left) && left <= 1 && r.headers.get('x-ratelimit-reset') ? waitFor(r.headers) : o.pause ?? 600);
  };

  const skipped: ArenaSkipped[] = [];
  const noteSkip = (id: number, title: string, reason: ArenaSkipped['reason'], url?: string) => {
    if (skipped.length < 200) skipped.push({ id, title: title.trim() || (reason === 'channel' ? 'Connected channel' : `Block #${id}`), reason, url });
  };
  const sum: ArenaSummary = { project: '', title: '', slug, added: 0, already: 0, channels: 0, failed: 0, total: 0, cancelled: false };
  try {
    const ch = await ask(`${base}/v3/channels/${encodeURIComponent(slug)}`);
    if ('error' in ch) return ch;
    sum.title = String(ch.data?.title ?? '').trim() || slug;
    sum.total = Number(ch.data?.counts?.contents) || 0;
    const into = (o.into ?? '').trim();
    sum.project = into && io.names().includes(into) ? into : freeName(sum.title, io.names());
    io.project(sum.project);
    const have = io.have();
    let done = 0;
    o.onProgress?.({ title: sum.title, done, total: sum.total });
    await breathe(ch.reply);

    for (let page = 1; page < 10_000; page++) {
      const r = await ask(`${base}/v3/channels/${encodeURIComponent(slug)}/contents?per=${PER}&page=${page}`);
      if ('error' in r) { if (page === 1) return r; sum.failed += Math.max(0, sum.total - done); break; }
      if (o.signal?.aborted) throw cancelled();
      const items: ArenaItem[] = Array.isArray(r.data?.data) ? r.data.data : [];
      const meta = r.data?.meta ?? {};
      if (Number(meta.total_count) > 0) sum.total = Number(meta.total_count);
      const plans: Exclude<Plan, { skip: string }>[] = [];
      for (const b of items) {
        if (typeof b?.id === 'number' && b.type !== 'Channel' && have.has(b.id)) {
          sum.already++;
          noteSkip(b.id, String(b.title ?? ''), 'already', blockURL(b.id));
          done++; continue;
        }
        const p = planBlock(b, sum.project, slug, !!o.descriptionsAsWhy);
        if ('skip' in p) {
          if (p.skip === 'channel') {
            sum.channels++;
            noteSkip(typeof b?.id === 'number' ? b.id : 0, String(b?.title ?? b?.slug ?? ''), 'channel', b?.slug ? `${ARENA_SITE}/channel/${b.slug}` : undefined);
          } else {
            sum.failed++;
            noteSkip(typeof b?.id === 'number' ? b.id : 0, String(b?.title ?? ''), 'pending', typeof b?.id === 'number' ? blockURL(b.id) : undefined);
          }
          done++; continue;
        }
        have.set(b.id, sum.project);
        plans.push(p);
      }
      // The pictures, a few at a time; each block counts as done when its picture is in, or isn't coming.
      const kept: Entry[] = [];
      const queue = [...plans];
      const worker = async () => {
        for (let p = queue.shift(); p; p = queue.shift()) {
          if (o.signal?.aborted) throw cancelled();
          if (p.picture) {
            const pic = await io.picture(p.picture.url, new Date(p.entry.createdAt), o.signal).catch(e => { if (o.signal?.aborted || e?.cancelled) throw cancelled(); return null; });
            if (pic) { p.entry.imageFile = pic.file; const w = pic.width ?? p.picture.width, h = pic.height ?? p.picture.height; if (w && h) { p.entry.width = w; p.entry.height = h; } }
          }
          if (p.needsPicture && !p.entry.imageFile) {
            sum.failed++;
            const aid = p.entry.arena!.id;
            noteSkip(aid, p.entry.title, 'picture', p.entry.arena!.url);
            have.delete(aid);
          } else kept.push(p.entry);
          done++;
          o.onProgress?.({ title: sum.title, done, total: Math.max(sum.total, done) });
        }
      };
      try { await Promise.all(Array.from({ length: Math.max(1, o.together ?? 4) }, worker)); }
      finally {
        // In the channel's order, whatever was fetched first; even when cancelled midway.
        kept.sort((a, b) => plans.findIndex(p => p.entry === a) - plans.findIndex(p => p.entry === b));
        if (kept.length) { io.add(kept); sum.added += kept.length; }
      }
      if (!(meta.has_more_pages ?? meta.next_page) || !items.length) break;
      await breathe(r.reply);
    }
  } catch (e) {
    if (!(e as any)?.cancelled) throw e;
    sum.cancelled = true;
  }
  if (skipped.length) sum.skipped = skipped;
  return sum;
}

/** The summary in a line, as the sheet and the toast say it. */
export function summaryLine(s: ArenaSummary): string {
  const n = (k: number, one: string, many = one + 's') => `${k} ${k === 1 ? one : many}`;
  const head = s.cancelled ? `Stopped. ${n(s.added, 'block')} kept in ${s.project}.`
    : s.added ? `${n(s.added, 'block')} kept in ${s.project}.`
    : s.already ? `Nothing new. ${s.already === 1 ? 'It’s' : `All ${s.already} are`} already here.` : `Nothing to bring in from ${s.title}.`;
  const more = [
    s.added && s.already ? `${s.already} already here` : '',
    s.channels ? `${n(s.channels, 'channel')} left out` : '',
    s.failed ? `${s.failed} couldn’t come` : '',
  ].filter(Boolean);
  return more.length ? `${head} ${more.join(', ').replace(/^./, c => c.toUpperCase())}.` : head;
}
