// The redesigned app: four themes with AA contrast, short filter and sort, one-tap saving without a why,
// a project's description acting as the why and feeding standards, folder import creating projects from subfolders,
// rich link embeds (oEmbed, Open Graph, click-to-play players, service relay), and storage at cost (coming soon).
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { blend, contrast } from '../src/core/chrome';
import { ACCENT_SWATCHES, APPEARANCES, PAPER_SWATCHES, THEMES, cleanAppearance, cleanCustomTheme, deriveCustomTheme, schemeOf, themeFor } from '../src/core/look';
import { DEFAULT_FILTER, SORTS, TYPES, applyFilter, cleanFilter, filterLabel, typeCounts, typeOf } from '../src/core/filter';
import { groupFolder, projectNameOf } from '../src/core/folders';
import { projectWhys, waitingForWhy, whyOf } from '../src/core/why';
import { buildStandards } from '../src/core/standards';
import { Archive } from '../src/core/store';
import { Entry, newEntry } from '../src/core/types';
import { OEMBED_HOSTS, PLAYER_HOSTS, entryFields, fetchable, fromHTML, fromOEmbed, mergeFacts, oembedURL, playerOf, providerOf } from '../src/core/embed';
import { findEntries, highlightParts, parseFindQuery } from '../src/core/find';
import { extractMentions, findBacklinks, outgoingMentions } from '../src/core/links';
import { isThumbable, parseThumbBucket, thumbBucket } from '../src/core/thumbs';
import { createApp } from '../service/src/app';
import { localEnv } from '../service/src/local';
import * as os from 'node:os';

const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const schema = read('service/schema.sql');
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));

const mk = (overrides: Partial<Entry> = {}): Entry => ({
  ...newEntry(overrides.kind ?? 'capture', overrides.project ?? 'Glasshouse', new Date(overrides.createdAt ?? '2026-12-08T12:00:00.000Z')),
  origin: 'manual',
  ...overrides,
});

describe('four themes and System', () => {
  it('offers only Light, Dark, Dusk, Dawn and System, with clean fallbacks', () => {
    expect(APPEARANCES.map(a => a[0])).toEqual(['system', 'light', 'dark', 'dusk', 'dawn']);
    expect(THEMES.map(t => t.id)).toEqual(['light', 'dark', 'dusk', 'dawn']);
    expect(cleanAppearance('dusk')).toBe('dusk');
    expect(cleanAppearance('dawn')).toBe('dawn');
    expect(cleanAppearance('neon')).toBe('system');
    expect(cleanAppearance(undefined)).toBe('system');
    expect(schemeOf('dusk')).toBe('dark');
    expect(schemeOf('dawn')).toBe('light');
    expect(schemeOf('system')).toBe('system');
    expect(themeFor('system', true).id).toBe('dark');
    expect(themeFor('system', false).id).toBe('light');
    expect(themeFor('dusk', false).id).toBe('dusk');
    expect(themeFor('dawn', true).id).toBe('dawn');
  });

  it('meets WCAG AA (4.5:1) for ink, quiet text, accent words, on-accent and danger in all four themes', () => {
    for (const t of THEMES) {
      expect(contrast(t.ink, t.paper), `${t.id} ink on paper`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.ink, t.raised), `${t.id} ink on raised`).toBeGreaterThanOrEqual(4.5);
      const quietOnPaper = blend(t.paper, t.ink, t.quiet);
      const quietOnRaised = blend(t.raised, t.ink, t.quiet);
      expect(contrast(quietOnPaper, t.paper), `${t.id} quiet on paper`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(quietOnRaised, t.raised), `${t.id} quiet on raised`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.goInk, t.paper), `${t.id} goInk on paper`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.goInk, t.raised), `${t.id} goInk on raised`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.onGo, t.go), `${t.id} onGo on go`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.danger, t.paper), `${t.id} danger on paper`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('supports restrained custom themes and guarantees WCAG AA contrast even for extreme inputs', () => {
    expect(cleanAppearance('custom')).toBe('custom');
    expect(cleanCustomTheme({ paper: '#11161e', accent: '#2456b2' })).toEqual({ paper: '#11161e', accent: '#2456b2' });
    expect(cleanCustomTheme({ paper: 'javascript:alert(1)', accent: 'bad' })).toEqual({ paper: '#f5f1e8', accent: '#0c7a57' });
    expect(schemeOf('custom', { paper: '#11161e', accent: '#2456b2' })).toBe('dark');
    expect(schemeOf('custom', { paper: '#f5f1e8', accent: '#a84b2c' })).toBe('light');
    // Test all curated combinations PLUS extreme/garish user inputs.
    const samples = [
      ...PAPER_SWATCHES.flatMap(([paper]) => ACCENT_SWATCHES.map(([accent]) => ({ paper, accent }))),
      { paper: '#ffff00', accent: '#ff00ff' },
      { paper: '#00ff00', accent: '#ffff00' },
      { paper: '#808080', accent: '#808080' },
      { paper: '#2a0033', accent: '#0011ff' },
      { paper: '#ffffff', accent: '#eeeeee' },
      { paper: '#000000', accent: '#111111' },
    ];
    for (const s of samples) {
      const t = deriveCustomTheme(s);
      expect(contrast(t.ink, t.paper), `${s.paper}/${s.accent} ink on paper`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.ink, t.raised), `${s.paper}/${s.accent} ink on raised`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.ink3, t.paper), `${s.paper}/${s.accent} ink3 on paper`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.ink3, t.raised), `${s.paper}/${s.accent} ink3 on raised`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.goInk, t.paper), `${s.paper}/${s.accent} goInk on paper`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.goInk, t.raised), `${s.paper}/${s.accent} goInk on raised`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.onGo, t.go), `${s.paper}/${s.accent} onGo on go`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.danger, t.paper), `${s.paper}/${s.accent} danger on paper`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('one short filter and sort', () => {
  const img = mk({ id: 'img', kind: 'capture', imageFile: 'a.jpg', createdAt: '2026-12-01T10:00:00Z' });
  const note = mk({ id: 'note', kind: 'note', body: 'Keep it quiet.', createdAt: '2026-12-02T10:00:00Z' });
  const link = mk({ id: 'link', kind: 'link', link: 'https://example.com', createdAt: '2026-12-03T10:00:00Z' });
  const vid = mk({ id: 'vid', kind: 'recording', mediaFile: 'clip.mp4', createdAt: '2026-12-04T10:00:00Z' });
  const dec = mk({ id: 'dec', kind: 'decision', title: 'Two inks only', createdAt: '2026-12-05T10:00:00Z' });
  const all = [img, note, link, vid, dec];

  it('has six types and three sorts, and classifies every block cleanly', () => {
    expect(TYPES.map(t => t[1])).toEqual(['All', 'Images', 'Notes', 'Links', 'Video', 'Decisions']);
    expect(SORTS.map(s => s[1])).toEqual(['Newest', 'Oldest', 'Your order']);
    expect(all.map(typeOf)).toEqual(['images', 'notes', 'links', 'video', 'decisions']);
    expect(typeCounts(all)).toEqual({ all: 5, images: 1, notes: 1, links: 1, video: 1, decisions: 1 });
    expect(cleanFilter({ type: 'video', sort: 'old' })).toEqual({ type: 'video', sort: 'old' });
    expect(cleanFilter({ type: 'bogus', sort: 'random' })).toEqual(DEFAULT_FILTER);
    expect(filterLabel({ type: 'all', sort: 'new' })).toBe('Newest');
    expect(filterLabel({ type: 'links', sort: 'old' })).toBe('Links');
  });

  it('orders newest, oldest, and Your order (placed first, then unplaced newest first)', () => {
    expect(applyFilter(all, { type: 'all', sort: 'new' }).map(e => e.id)).toEqual(['dec', 'vid', 'link', 'note', 'img']);
    expect(applyFilter(all, { type: 'all', sort: 'old' }).map(e => e.id)).toEqual(['img', 'note', 'link', 'vid', 'dec']);
    expect(applyFilter(all, { type: 'notes', sort: 'new' }).map(e => e.id)).toEqual(['note']);
    const board = { groups: [{ id: 'g1', title: 'First', ids: ['note', 'img'] }] };
    expect(applyFilter(all, { type: 'all', sort: 'yours' }, { board }).map(e => e.id)).toEqual(['note', 'img', 'dec', 'vid', 'link']);
  });
});

describe('low-friction saving and shared project whys', () => {
  it('completes a save without a why in the archive, and leaves rationale empty', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-nowhy-'));
    const archive = new Archive(dir);
    try {
      const entry = newEntry('capture', 'Glasshouse');
      entry.imageFile = 'poster.jpg';
      entry.origin = 'manual';
      const saved = archive.add(entry);
      expect(saved.id).toBeTruthy();
      expect(saved.rationale).toBe('');
      expect(archive.get(saved.id)?.project).toBe('Glasshouse');
      // SavedSheet and Android ShareSheet both save immediately and auto-close if ignored.
      expect(read('src/renderer/app.tsx')).toMatch(/function SavedSheet[\s\S]*setTimeout\(\(\) => done\.current\(text\.current\), 4000\)/);
      expect(read('src/web/phone.tsx')).toMatch(/useEffect\(\(\) => \{ if \(signedIn && ready && !busy\) save\(\); \}, \[ready\]\)/);
    } finally {
      archive.flush();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps a project’s description as introduction only: never a synthetic why under cards or an auto-injected principle', () => {
    const now = Date.parse('2026-12-09T12:00:00Z');
    const projects = [
      { name: 'Posters', about: 'Two inks on uncoated paper, never glossy' },
      { name: 'Inbox', about: '' },
    ];
    const inDescribed = mk({ id: 'p1', project: 'Posters', imageFile: 'a.jpg', rationale: '', createdAt: '2026-12-08T10:00:00Z' });
    const ownWhy = mk({ id: 'p2', project: 'Posters', imageFile: 'b.jpg', rationale: 'Heavy condensed headline.', createdAt: '2026-12-08T11:00:00Z' });
    const dropped = mk({ id: 'p3', project: 'Posters', imageFile: 'd.jpg', rationale: '', status: 'dropped', createdAt: '2026-12-08T11:30:00Z' });
    const trulyMissing = mk({ id: 'i1', project: 'Inbox', imageFile: 'c.jpg', rationale: '', createdAt: '2026-12-08T12:00:00Z' });
    const noteInInbox = mk({ id: 'i2', project: 'Inbox', kind: 'note', body: 'Just words', rationale: '', createdAt: '2026-12-08T12:30:00Z' });
    const entries = [inDescribed, ownWhy, dropped, trulyMissing, noteInInbox];

    const whys = projectWhys(projects);
    expect(whyOf(inDescribed, whys)).toEqual({ text: '', shared: false });
    expect(whyOf(ownWhy, whys)).toEqual({ text: 'Heavy condensed headline.', shared: false });
    expect(whyOf(trulyMissing, whys)).toEqual({ text: '', shared: false });

    // Every non-dropped capture without its own why still waits for a why, even inside a described project.
    expect(waitingForWhy(entries, projects, now).map(e => e.id)).toEqual(['p1', 'i1']);

    // The project's description stays on `about` as the intro lede and is NOT injected as an `about:Posters` principle.
    const std = buildStandards({ entries, projects, scope: 'Posters', audience: 'self', now });
    expect(std.about).toBe('Two inks on uncoated paper, never glossy');
    expect(std.principles.find(p => p.key === 'about:Posters')).toBeUndefined();
  });
});

describe('folder import', () => {
  it('creates one project per subfolder, puts loose top-level files in the root folder project, ignores clutter, and keeps order', () => {
    const groups = groupFolder([
      'References/.DS_Store',
      'References/loose.jpg',
      'References/Posters/a.jpg',
      'References/Posters/2025/b.png',
      'References\\Type_Foundry\\specimen.webp',
      'References/Type_Foundry/Thumbs.db',
      'References/.git/HEAD',
      'References/Film/reel.mp4',
      'References/Posters/c.jpg',
    ]);
    expect(groups).toEqual([
      { project: 'References', files: [1] },
      { project: 'Posters', files: [2, 3, 8] },
      { project: 'Type Foundry', files: [4] },
      { project: 'Film', files: [7] },
    ]);
  });

  it('sanitises awkward folder names into valid project names', () => {
    expect(projectNameOf('  my_cool__folder  ')).toBe('my cool folder');
    expect(projectNameOf('@reserved')).toMatch(/^Folder /);
    expect(projectNameOf('a'.repeat(100)).length).toBeLessThanOrEqual(60);
  });

  it('offers Import a folder (and no Pond import) in More sources and keeps file dates on web and desktop', () => {
    const app = read('src/renderer/app.tsx');
    expect(app).toContain('Import a folder');
    expect(app).not.toMatch(/Pond library/i);
    // Web importFile uses file.lastModified for the entry date; desktop importFile uses fs.statSync(p).mtime.
    expect(read('src/web/backend.ts')).toMatch(/file\.lastModified && file\.name \? new Date\(file\.lastModified\)/);
  });
});

describe('rich link embeds', () => {
  it('recognises YouTube, Vimeo, TikTok, Figma, Loom, Spotify, SoundCloud, Pinterest and X, with click-to-play players on PLAYER_HOSTS only', () => {
    const cases: [string, string, string | null][] = [
      ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1'],
      ['https://youtu.be/dQw4w9WgXcQ', 'youtube', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1'],
      ['https://vimeo.com/123456789', 'vimeo', 'https://player.vimeo.com/video/123456789?dnt=1&autoplay=1'],
      ['https://www.tiktok.com/@artist/video/7321987654321098765', 'tiktok', 'https://www.tiktok.com/player/v1/7321987654321098765'],
      ['https://www.figma.com/design/abc123XYZ/Poster-System?node-id=1-2', 'figma', 'https://www.figma.com/embed?embed_host=ghast&url=https%3A%2F%2Fwww.figma.com%2Fdesign%2Fabc123XYZ%2FPoster-System%3Fnode-id%3D1-2'],
      ['https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT', 'spotify', 'https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT'],
      ['https://www.loom.com/share/0123456789abcdef0123456789abcdef', 'loom', 'https://www.loom.com/embed/0123456789abcdef0123456789abcdef?autoplay=1'],
      ['https://soundcloud.com/artist/track-name', 'soundcloud', 'https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fartist%2Ftrack-name&auto_play=true'],
      ['https://www.pinterest.com/pin/123456/', 'pinterest', null],
      ['https://x.com/designer/status/123456789', 'x', null],
    ];
    for (const [url, id, expectedPlayer] of cases) {
      expect(providerOf(url)?.id, url).toBe(id);
      expect(oembedURL(url), url).toMatch(/^https:\/\//);
      const p = playerOf(url);
      if (expectedPlayer) {
        expect(p?.src, url).toBe(expectedPlayer);
        expect(PLAYER_HOSTS.some(h => p!.src.startsWith(h + '/'))).toBe(true);
      } else {
        expect(p, url).toBeNull();
      }
    }
    expect(OEMBED_HOSTS).toContain('www.tiktok.com');
    expect(OEMBED_HOSTS).toContain('www.figma.com');
  });

  it('parses oEmbed JSON, X post quotes, Open Graph articles, and merges partial oEmbed with OG tags', () => {
    const yt = fromOEmbed({ title: 'Swiss Type', author_name: 'Josef', thumbnail_url: 'https://i.ytimg.com/vi/abc/hq.jpg', provider_name: 'YouTube', html: '<script>evil()</script>' });
    expect(yt).toEqual({ title: 'Swiss Type', author: 'Josef', thumbnail: 'https://i.ytimg.com/vi/abc/hq.jpg', site: 'YouTube' });

    const tweet = fromOEmbed({ author_name: 'Ada', provider_name: 'Twitter', html: '<blockquote><p>Less chrome,<br>more work.</p>&mdash; Ada</blockquote>' });
    expect(tweet.text).toBe('Less chrome,\nmore work.');

    const html = `<html><head>
      <meta property="og:title" content="Grid Systems &amp; Rhythm">
      <meta property="og:image" content="/cover.jpg">
      <meta property="og:site_name" content="Design Journal">
      <meta name="author" content="M. Müller">
      <meta property="article:published_time" content="2026-05-10T00:00:00Z">
    </head></html>`;
    const article = fromHTML(html, 'https://journal.example/grid');
    expect(article).toEqual({
      title: 'Grid Systems & Rhythm',
      thumbnail: 'https://journal.example/cover.jpg',
      site: 'Design Journal',
      author: 'M. Müller',
      date: '2026-05-10T00:00:00.000Z',
    });

    const merged = mergeFacts({ site: 'TikTok', author: '@maker' }, article);
    expect(merged.site).toBe('TikTok');
    expect(merged.author).toBe('@maker');
    expect(merged.title).toBe('Grid Systems & Rhythm');
    expect(merged.thumbnail).toBe('https://journal.example/cover.jpg');

    const fields = entryFields('https://journal.example/grid', article);
    expect(fields).toMatchObject({ title: 'Grid Systems & Rhythm', sourceApp: 'Design Journal', embed: { provider: 'web', author: 'M. Müller', date: '2026-05-10T00:00:00.000Z' } });
  });

  it('refuses private, local, bare-IP, credentialed and unusual-port addresses', () => {
    expect(fetchable('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true);
    for (const bad of ['http://127.0.0.1/a', 'http://169.254.169.254/latest', 'http://localhost:8787/', 'https://app.internal/secret', 'https://user:pass@example.com/', 'https://example.com:8443/x', 'file:///etc/passwd', 'javascript:alert(1)']) {
      expect(fetchable(bad), bad).toBe(false);
    }
  });

  it('serves oEmbed + OG metadata and pictures through /api/embed only to signed-in accounts', async () => {
    const fakeFetch: typeof fetch = (async (input: string | URL | Request) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (u.startsWith('https://www.tiktok.com/oembed')) {
        return new Response(JSON.stringify({ provider_name: 'TikTok', author_name: '@studio' }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (u.startsWith('https://www.tiktok.com/@studio/video/')) {
        return new Response('<meta property="og:title" content="Silkscreen print"><meta property="og:image" content="https://cdn.example/thumb.png">', { status: 200, headers: { 'content-type': 'text/html' } });
      }
      if (u === 'https://cdn.example/thumb.png') {
        return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
      }
      return new Response('not found', { status: 404 });
    }) as typeof fetch;

    const app = createApp(localEnv(schema), { log: () => {}, fetch: fakeFetch });
    const req = (method: string, url: string, headers: Record<string, string> = {}, body?: unknown) =>
      app(new Request('https://ghast.test' + url, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined }));

    // Unauthenticated rejected.
    expect((await req('GET', '/api/embed?url=https://www.tiktok.com/@studio/video/7321987654321098765')).status).toBe(401);

    const signup = await req('POST', '/api/signup', {}, { handle: 'eoin', email: 'eoin@example.com', password: 'correct horse' });
    const auth = { authorization: `Bearer ${(await signup.json() as any).token}` };

    // Private/local URLs rejected.
    expect((await req('GET', '/api/embed?url=http://127.0.0.1/secret', auth)).status).toBe(400);

    // Partial TikTok oEmbed merges with page OG tags.
    const meta = await req('GET', '/api/embed?url=' + encodeURIComponent('https://www.tiktok.com/@studio/video/7321987654321098765'), auth);
    expect(meta.status).toBe(200);
    expect(await meta.json()).toEqual({ title: 'Silkscreen print', author: '@studio', site: 'TikTok', thumbnail: 'https://cdn.example/thumb.png' });

    // Picture relay returns PNG with sandbox CSP.
    const pic = await req('GET', '/api/embed/picture?u=' + encodeURIComponent('https://cdn.example/thumb.png'), auth);
    expect(pic.status).toBe(200);
    expect(pic.headers.get('content-type')).toBe('image/png');
    expect(pic.headers.get('content-security-policy')).toContain('sandbox');
  });
});

describe('storage at cost, coming soon', () => {
  it('shows a quiet storage usage line in You and an Add storage coming soon row in Settings with no fake checkout', () => {
    const you = read('src/renderer/views/you.tsx');
    const sheets = read('src/renderer/views/sheets.tsx');
    expect(you).toContain('<span>Storage</span>');
    expect(sheets).toContain('label="Add storage"');
    expect(sheets).toContain('Coming soon');
    expect(sheets).toContain('billed at what it costs us, with nothing on top');
    expect(you + sheets).not.toMatch(/checkout|stripe|credit card/i);
  });
});

describe('DPR-aware thumbnail buckets', () => {
  it('picks the smallest sharp width bucket and skips GIF/SVG', () => {
    expect(thumbBucket(120, 1)).toBe(256);
    expect(thumbBucket(240, 2)).toBe(512);
    expect(thumbBucket(400, 2)).toBe(1024);
    expect(thumbBucket(800, 3)).toBe(1024);
    expect(parseThumbBucket('512')).toBe(512);
    expect(parseThumbBucket('999')).toBeNull();
    expect(isThumbable('shot.png')).toBe(true);
    expect(isThumbable('photo.webp')).toBe(true);
    expect(isThumbable('loop.gif')).toBe(false);
    expect(isThumbable('mark.svg')).toBe(false);
  });
});

describe('cross-linked notes and decisions ([[mentions]] and backlinks)', () => {
  it('resolves outgoing mentions and bidirectional backlinks by title or id', () => {
    const poster = mk({ id: 'b1', title: 'Two inks study', rationale: 'Warm paper carries the third colour.' });
    const note = mk({ id: 'b2', kind: 'note', title: 'Print spec', body: 'Use [[Two inks study]] as the reference, and compare with [[b1]].' });
    const decision = mk({ id: 'b3', kind: 'decision', title: 'Paper stock', rationale: 'Matches [[Two inks study]] under daylight.' });
    const all = [poster, note, decision];

    expect(extractMentions(note.body)).toEqual(['Two inks study', 'b1']);
    expect(outgoingMentions(note, all).map(e => e.id)).toEqual(['b1']);
    expect(findBacklinks(poster, all).map(e => e.id).sort()).toEqual(['b2', 'b3']);
    expect(findBacklinks(note, all)).toEqual([]);
  });
});

describe('expanded creative site providers and JSON-LD fallback', () => {
  it('recognizes all major creative sites and extracts JSON-LD metadata when OG tags are sparse', () => {
    for (const [url, expected] of [
      ['https://www.instagram.com/p/C8abc123/', 'Instagram'],
      ['https://www.cosmos.so/e/123456', 'Cosmos'],
      ['https://savee.it/i/abc123/', 'Savee'],
      ['https://www.are.na/block/12345', 'Are.na'],
      ['https://dribbble.com/shots/12345', 'Dribbble'],
      ['https://www.behance.net/gallery/12345/Work', 'Behance'],
      ['https://writer.substack.com/p/essay', 'Substack'],
      ['https://bsky.app/profile/alice.bsky.social/post/3abc', 'Bluesky'],
      ['https://www.reddit.com/r/design/comments/abc/title/', 'Reddit'],
    ] as const) {
      expect(providerOf(url)?.name, url).toBe(expected);
    }
    expect(oembedURL('https://bsky.app/profile/alice.bsky.social/post/3abc')).toContain('embed.bsky.app/oembed');
    const html = `<script type="application/ld+json">{"@type":"Article","headline":"Brutalist Posters","author":{"name":"K. Sato"},"datePublished":"2026-06-01","image":"https://cdn.example/poster.jpg"}</script>`;
    const parsed = fromHTML(html, 'https://studio.example/post');
    expect(parsed).toMatchObject({ title: 'Brutalist Posters', author: 'K. Sato', thumbnail: 'https://cdn.example/poster.jpg', date: '2026-06-01T00:00:00.000Z' });
  });
});

describe('deterministic search phrases and serif why highlighting', () => {
  it('parses plain phrases into filters and supports filter-only queries', () => {
    const p = parseFindQuery('poster no why last week from are.na');
    expect(p.query).toBe('poster');
    expect(p.filters).toEqual({ why: 'no', when: 'week', source: 'are.na' });

    const now = Date.parse('2026-12-09T12:00:00.000Z');
    const kept = mk({ id: 'k1', title: 'Warm paper', rationale: 'Warm paper carries the ink.', sourceApp: 'Are.na', createdAt: '2026-12-08T12:00:00.000Z' });
    const bare = mk({ id: 'k2', title: 'Unexplained print', rationale: '', sourceApp: 'Are.na', createdAt: '2026-12-08T12:00:00.000Z' });
    const old = mk({ id: 'k3', title: 'Old print', rationale: '', sourceApp: 'Pinterest', createdAt: '2025-01-01T12:00:00.000Z' });

    expect(findEntries([kept, bare, old], 'no why last week from are.na', {}, now).map(x => x.e.id)).toEqual(['k2']);
    expect(findEntries([kept, bare, old], '', { why: 'no' }, now).map(x => x.e.id).sort()).toEqual(['k2', 'k3']);

    const parts = highlightParts('Warm paper carries the ink.', 'paper');
    expect(parts).toEqual([{ text: 'Warm ', hit: false }, { text: 'paper', hit: true }, { text: ' carries the ink.', hit: false }]);
  });
});

