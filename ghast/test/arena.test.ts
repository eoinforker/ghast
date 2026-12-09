// Import from Are.na (src/core/arena.ts), against recorded answers from Are.na's v3 API, so nothing here touches the
// network. The fixtures in test/fixtures/arena are real responses from api.are.na/v3 for the public channel
// "arena-influences" (recorded 9 December 2026), cut to one block of each class: Image, Text, Link, Attachment,
// Embed and a channel inside the channel, over two pages. pending.json is a block still being made, written from the
// documented PendingBlock shape; not-found.json and unauthorized.json are the API's error bodies.
import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { ArenaIO, ArenaItem, ArenaSummary, blockURL, channelSlug, freeName, importChannel, pictureOf, planBlock, summaryLine, waitFor } from '../src/core/arena';
import { Entry } from '../src/core/types';

const FIX = path.join(__dirname, 'fixtures', 'arena');
const read = (name: string) => JSON.parse(fs.readFileSync(path.join(FIX, name), 'utf8'));
const CHANNEL = read('channel.json'), PAGE1 = read('contents-1.json'), PAGE2 = read('contents-2.json');
const blocks: ArenaItem[] = [...PAGE1.data, ...PAGE2.data];
const of = (type: string) => blocks.find(b => b.type === type)!;

const headers = (h: Record<string, string> = {}) => ({ get: (n: string) => h[n.toLowerCase()] ?? null });
const reply = (status: number, body: unknown, h: Record<string, string> = {}) => ({ status, headers: headers(h), json: async () => body });

/** A stand-in for Are.na and the archive: the API answers from the fixtures; kept pictures are counted. */
function fake(opts: { pages?: unknown[]; channel?: unknown; status?: number; first?: { status: number; h?: Record<string, string> }[]; badPicture?: (url: string) => boolean; onPage?: (n: number) => void } = {}) {
  const entries: Entry[] = [], projects = ['Inbox'], asked: { url: string; headers: Record<string, string> }[] = [], slept: number[] = [], pictures: string[] = [];
  const queue = [...(opts.first ?? [])];
  const pages = opts.pages ?? [PAGE1, PAGE2];
  const io: ArenaIO = {
    async get(url, h) {
      asked.push({ url, headers: h });
      const q = queue.shift();
      if (q) return reply(q.status, read(q.status === 401 ? 'unauthorized.json' : 'not-found.json'), q.h);
      if (opts.status) return reply(opts.status, read(opts.status === 401 ? 'unauthorized.json' : 'not-found.json'));
      const u = new URL(url);
      if (!u.pathname.endsWith('/contents')) return reply(200, opts.channel ?? CHANNEL, { 'x-ratelimit-remaining': '29', 'x-ratelimit-reset': '0' });
      const n = Number(u.searchParams.get('page'));
      opts.onPage?.(n);
      return reply(200, pages[n - 1] ?? { data: [], meta: { has_more_pages: false } }, { 'x-ratelimit-remaining': '28' });
    },
    async picture(url) {
      if (opts.badPicture?.(url)) return null;
      pictures.push(url);
      return { file: `pic-${pictures.length}.jpg`, width: 800, height: 600 };
    },
    have: () => { const m = new Map<number, string>(); for (const e of entries) if (e.arena) m.set(e.arena.id, e.project); return m; },
    names: () => projects,
    project: name => { if (!projects.includes(name)) projects.push(name); },
    add: list => { entries.push(...list); },
    sleep: async ms => { slept.push(ms); },
  };
  return { io, entries, projects, asked, slept, pictures };
}
const run = (io: ArenaIO, more: Partial<Parameters<typeof importChannel>[0]> = {}) => importChannel({ channel: 'https://www.are.na/are-na-team/arena-influences', base: 'https://api.test', ...more }, io);
const ok = (r: ArenaSummary | { error: string }): ArenaSummary => { if ('error' in r) throw new Error(r.error); return r; };

describe('a channel, from what is pasted', () => {
  it('reads a slug, an address on are.na, and the API’s own address', () => {
    expect(channelSlug('arena-influences')).toBe('arena-influences');
    expect(channelSlug('  https://www.are.na/are-na-team/arena-influences  ')).toBe('arena-influences');
    expect(channelSlug('are.na/are-na-team/Arena-Influences?page=2#x')).toBe('arena-influences');
    expect(channelSlug('https://are.na/channel/arena-influences')).toBe('arena-influences');
    expect(channelSlug('https://api.are.na/v3/channels/arena-influences/contents')).toBe('arena-influences');
    expect(channelSlug('https://api.are.na/v2/channels/arena-influences')).toBe('arena-influences');
  });
  it('turns away what names no channel', () => {
    for (const bad of ['', '   ', 'https://www.are.na/are-na-team', 'https://www.are.na/block/9613792', 'https://example.com/a/b', 'not a slug', '../etc', 'javascript:alert(1)']) expect(channelSlug(bad)).toBeNull();
  });
});

describe('each class of block, as a capture', () => {
  it('an Image keeps its picture, title, source, date and Are.na’s description as notes; the why is empty', () => {
    const p = planBlock(of('Image'), 'Influences', 'arena-influences');
    if ('skip' in p) throw new Error('skipped');
    expect(p.entry.kind).toBe('capture');
    expect(p.entry.title).toBe('Sitterwerk, Dynamic Order, 2006');
    expect(p.entry.createdAt).toBe('2020-11-23T07:48:34Z');
    expect(p.entry.body).toMatch(/^When thinking about what the future of publishing/);
    expect(p.entry.body).toContain('https://www.sitterwerk.ch/En/Dynamische-Ordnung');
    expect(p.entry.rationale).toBe('');
    expect(p.entry.arena).toEqual({ id: 9613792, channel: 'arena-influences', url: 'https://www.are.na/block/9613792' });
    expect(p.entry.sourceApp).toBe('Are.na');
    expect(p.entry.origin).toBe('import');
    expect(p.entry.project).toBe('Influences');
    expect(p.needsPicture).toBe(true);
    // Are.na's large copy, from its picture host: never the original behind the bot check.
    expect(p.picture?.url).toMatch(/^https:\/\/images\.are\.na\//);
  });
  it('Text is kept as text, in Are.na’s words, never as a why', () => {
    const p = planBlock(of('Text'), 'Influences', 'arena-influences');
    if ('skip' in p) throw new Error('skipped');
    expect(p.entry.kind).toBe('text');
    expect(p.entry.body).toContain('Any fact becomes important when it’s connected to another.');
    expect(p.entry.body).toContain('Umberto Eco');
    expect(p.entry.rationale).toBe('');
    expect(p.picture).toBeNull();
    expect(p.entry.createdAt).toBe('2019-08-31T07:19:21Z');
  });
  it('a Link is a link with its title and thumbnail', () => {
    const p = planBlock(of('Link'), 'Influences', 'arena-influences');
    if ('skip' in p) throw new Error('skipped');
    expect(p.entry.kind).toBe('link');
    expect(p.entry.link).toBe('https://www.mica.edu/About_MICA/People/Faculty/Faculty_List_by_Last_Name/Joan_Watson.html');
    expect(p.entry.title).toBe('Joan Watson');
    expect(p.entry.label).toBe('Joan Watson');
    expect(p.entry.body).toMatch(/^Up From Down Under/);
    expect(p.picture?.url).toMatch(/^https:\/\/images\.are\.na\//);
    expect(p.needsPicture).toBe(false);
  });
  it('an Attachment is a link to the file, with its preview', () => {
    const p = planBlock(of('Attachment'), 'Influences', 'arena-influences');
    if ('skip' in p) throw new Error('skipped');
    expect(p.entry.kind).toBe('link');
    expect(p.entry.link).toBe('https://attachments.are.na/47069/The_Cognitive_Style_of_PowerPoint.pdf?1350658772');
    expect(p.entry.title).toBe('The Cognitive Style of PowerPoint');
    expect(p.entry.body).toBe('Edward Tufte');
    expect(p.picture?.url).toBeTruthy();
  });
  it('an Embed (media) is a link to where it plays, with its thumbnail', () => {
    const p = planBlock(of('Embed'), 'Influences', 'arena-influences');
    if ('skip' in p) throw new Error('skipped');
    expect(p.entry.kind).toBe('link');
    expect(p.entry.link).toBe('https://vimeo.com/78314194');
    expect(p.entry.title).toBe('Stanley Kubricks Boxes');
    expect(p.picture?.url).toBeTruthy();
  });
  it('a channel inside the channel, and a block still being made, are left out', () => {
    expect(planBlock(of('Channel'), 'Influences', 'arena-influences')).toEqual({ skip: 'channel' });
    expect(planBlock(read('pending.json'), 'Influences', 'arena-influences')).toEqual({ skip: 'pending' });
  });
  it('only ever keeps web addresses', () => {
    const p = planBlock({ ...of('Link'), source: { url: 'javascript:alert(1)' }, image: { src: 'file:///etc/passwd', large: { src: 'data:x' }, medium: {}, small: {} } } as ArenaItem, 'P', 'c');
    if ('skip' in p) throw new Error('skipped');
    expect(p.entry.link).toBe(blockURL(1829595));
    expect(p.picture).toBeNull();
    expect(pictureOf(null, 'https://example.com/t.jpg')).toEqual({ url: 'https://example.com/t.jpg' });
  });
});

describe('bringing a channel in', () => {
  it('pages through the channel into a new project named after it', async () => {
    const f = fake(), seen: number[] = [];
    const s = ok(await run(f.io, { onProgress: p => seen.push(p.done) }));
    expect(s).toMatchObject({ project: 'Arena Influences', title: 'Arena Influences', slug: 'arena-influences', added: 5, already: 0, channels: 1, failed: 0, cancelled: false });
    expect(f.projects).toContain('Arena Influences');
    expect(f.entries.map(e => e.arena!.id)).toEqual([9613792, 4929062, 1829595, 47069, 399146]);
    expect(f.entries.every(e => e.rationale === '' && e.project === 'Arena Influences')).toBe(true);
    expect(f.entries.find(e => e.kind === 'capture')).toMatchObject({ imageFile: 'pic-1.jpg', width: 800, height: 600 });
    // The channel, then its pages in order, a hundred at a time.
    expect(f.asked.map(a => a.url)).toEqual([
      'https://api.test/v3/channels/arena-influences',
      'https://api.test/v3/channels/arena-influences/contents?per=100&page=1',
      'https://api.test/v3/channels/arena-influences/contents?per=100&page=2',
    ]);
    expect(f.asked.every(a => !('authorization' in a.headers))).toBe(true);
    // A pause between calls, as Are.na asks.
    expect(f.slept.length).toBe(2);
    expect(seen[seen.length - 1]).toBe(6);
  });
  it('a second time adds only what is new: blocks are matched by their Are.na id', async () => {
    const f = fake();
    ok(await run(f.io));
    const again = ok(await run(f.io, { into: 'Arena Influences' }));
    expect(again).toMatchObject({ added: 0, already: 5, channels: 1 });
    expect(f.entries.length).toBe(5);
    expect(summaryLine(again)).toBe('Nothing new. All 5 are already here. 1 channel left out.');
    // With a block added on Are.na since, that one arrives.
    const more = { ...PAGE2, data: [...PAGE2.data, { ...of('Text'), id: 4929063, content: { markdown: 'New', html: '', plain: 'New' } }] };
    const newer = fake({ pages: [PAGE1, more] });
    const third = ok(await run({ ...f.io, get: newer.io.get }, { into: 'Arena Influences' }));
    expect(third).toMatchObject({ added: 1, already: 5 });
    expect(f.entries.length).toBe(6);
  });
  it('can land in a project that is already there', async () => {
    const f = fake();
    const s = ok(await run(f.io, { into: 'Inbox' }));
    expect(s.project).toBe('Inbox');
    expect(f.entries.every(e => e.project === 'Inbox')).toBe(true);
    // A project that isn't there is not made up: a new one, named after the channel.
    expect(ok(await run(fake().io, { into: 'Nowhere' })).project).toBe('Arena Influences');
  });
  it('a new project never takes a name already in use', () => {
    expect(freeName('Arena Influences', ['Inbox'])).toBe('Arena Influences');
    expect(freeName('Arena Influences', ['arena influences', 'Arena Influences 2'])).toBe('Arena Influences 3');
    expect(freeName('constructor', [])).toBe('constructor 2');
    expect(freeName('@rooms', [])).toBe('rooms');
    expect(freeName('', [])).toBe('Are.na');
  });
  it('sends a token only when there is one, and as a bearer token', async () => {
    const f = fake();
    ok(await run(f.io, { token: '  secret-token  ' }));
    expect(f.asked.every(a => a.headers.authorization === 'Bearer secret-token')).toBe(true);
  });
  it('says plainly when a channel is private, missing, or the token is refused', async () => {
    expect(await run(fake({ status: 404 }).io)).toEqual({ error: 'No channel there. If it’s private, add a token.' });
    expect(await run(fake({ status: 401 }).io)).toEqual({ error: 'That channel is private. Add a token to bring it in.' });
    expect(await run(fake({ status: 401 }).io, { token: 'x' })).toEqual({ error: 'Are.na didn’t accept that token.' });
    expect(await run(fake({ status: 403 }).io, { token: 'x' })).toEqual({ error: 'That channel isn’t there, or that token can’t open it.' });
    expect(await run(fake().io, { channel: 'https://example.com/x/y' })).toEqual({ error: 'That isn’t an Are.na channel. Paste its address.' });
    const down: ArenaIO = { ...fake().io, get: async () => { throw new TypeError('fetch failed'); } };
    expect(await run(down)).toEqual({ error: 'Are.na couldn’t be reached. Check your connection.' });
  });
  it('waits when Are.na says to slow down, then carries on', async () => {
    const f = fake({ first: [{ status: 429, h: { 'retry-after': '7' } }] });
    const s = ok(await run(f.io));
    expect(s.added).toBe(5);
    expect(f.slept[0]).toBe(7000);
    // Out of budget for the minute: the rest of the window, from the reset time.
    expect(waitFor(headers({ 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 20) }))).toBeGreaterThan(18_000);
    expect(waitFor(headers({ 'retry-after': '600' }))).toBe(65_000);
    const stuck = fake({ first: [429, 429, 429, 429].map(status => ({ status })) });
    expect(await run(stuck.io)).toEqual({ error: 'Are.na asked Ghast to slow down. Try again in a minute.' });
  });
  it('stops when cancelled, and keeps what came before', async () => {
    const stop = new AbortController();
    const f = fake({ onPage: n => { if (n === 2) stop.abort(); } });
    const s = ok(await run(f.io, { signal: stop.signal }));
    expect(s.cancelled).toBe(true);
    expect(s.added).toBe(3);
    expect(f.entries.length).toBe(3);
    expect(summaryLine(s)).toBe('Stopped. 3 blocks kept in Arena Influences.');
  });
  it('a picture that won’t load leaves the image out, but a link keeps its words without one', async () => {
    const f = fake({ badPicture: () => true });
    const s = ok(await run(f.io));
    expect(s).toMatchObject({ added: 4, failed: 1 });
    expect(f.entries.some(e => e.kind === 'capture')).toBe(false);
    expect(f.entries.filter(e => e.kind === 'link').every(e => !e.imageFile)).toBe(true);
    expect(summaryLine(s)).toBe('4 blocks kept in Arena Influences. 1 channel left out, 1 couldn’t come.');
    // And it comes the next time.
    const again = ok(await importChannel({ channel: 'arena-influences', base: 'https://api.test', into: 'Arena Influences' }, { ...f.io, picture: fake().io.picture }));
    expect(again).toMatchObject({ added: 1, already: 4 });
  });
});
