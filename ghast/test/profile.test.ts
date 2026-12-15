import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { monogramAvatarSVG } from '../service/src/pages';
import { cleanFacts, cleanKeepsakes, createApp } from '../service/src/app';
import { localEnv, readMigrations, sqliteDB } from '../service/src/local';
import { migrate } from '../service/src/migrate';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const migrations = readMigrations(path.join(__dirname, '..', 'service', 'migrations'));
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const hash = createHash('sha256').update(PNG).digest('hex');

/** A service of its own with a clock that moves a millisecond a look, and two or three people on it. */
const make = async (env = localEnv(schema)) => {
  let t = Date.parse('2026-12-01T09:00:00Z');
  const app = createApp(env, { now: () => t++, log: () => {} });
  const call = async (method: string, url: string, body?: unknown, token?: string) => {
    const r = await app(new Request('https://ghast.test' + url, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': body instanceof Uint8Array ? 'image/png' : 'application/json' } : {}) },
      body: body === undefined ? undefined : body instanceof Uint8Array ? (body as unknown as BodyInit) : JSON.stringify(body) }));
    const text = await r.text();
    let data: any = text; try { data = JSON.parse(text); } catch { /* a page */ }
    return { status: r.status, data };
  };
  const join = async (handle: string, name: string) => (await call('POST', '/api/signup', { handle, email: `${handle}@example.com`, password: 'correct horse', name })).data.token as string;
  const mira = await join('mira', 'Example designer'), jon = await join('jon', 'Jon Bell');
  await call('PUT', `/api/files/${hash}`, PNG, mira);
  const blocks = [{ id: 'b1', title: 'Wordmark', why: 'Lowercase, always.', kind: 'capture', file: hash, madeAt: '2026-03-01T10:00:00Z' }, { id: 'b2', title: 'Rule', kind: 'decision', body: 'Four sizes are enough.' }];
  await call('PUT', '/api/rooms/brand', { title: 'Brand guidelines', blocks }, mira);
  return { call, join, mira, jon, env, forward: (ms: number) => { t += ms; } };
};
const kept = (more: Record<string, unknown> = {}) => ({ id: 'k1', title: 'Wordmark', kind: 'capture', file: hash, via: { handle: 'mira', slug: 'brand', id: 'b1' }, ...more });

describe('service: the profile', () => {
  it('says where someone is from and one link, and only a web address is a link', async () => {
    const { call, mira } = await make();
    expect((await call('GET', '/api/u/mira')).data).toMatchObject({ place: '', link: '', open: { blocks: 2, whys: 1 }, roomCount: 1 });
    const saved = (await call('PATCH', '/api/me', { place: '  Lagos,\n Nigeria ', link: 'https://mira.example/work' }, mira)).data;
    expect(saved).toMatchObject({ place: 'Lagos, Nigeria', link: 'https://mira.example/work', name: 'Example designer' });
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'mira.example', 'https://user:pw@mira.example', '']) {
      expect([bad, (await call('PATCH', '/api/me', { link: bad }, mira)).data.link]).toEqual([bad, '']);
    }
    expect((await call('PATCH', '/api/me', { place: 'x'.repeat(500) }, mira)).data.place).toHaveLength(60);
    // Changing one thing leaves the others as they were.
    await call('PATCH', '/api/me', { place: 'Lagos', link: 'https://mira.example/' }, mira);
    expect((await call('PATCH', '/api/me', { bio: 'Type, mostly.' }, mira)).data).toMatchObject({ bio: 'Type, mostly.', place: 'Lagos', link: 'https://mira.example/', name: 'Example designer' });
    expect((await call('PATCH', '/api/me', { place: 'Elsewhere' })).status).toBe(401);
  });

  it('shows the plain facts of an archive only while their owner shows them, and only those four', async () => {
    const { call, mira } = await make();
    expect('facts' in (await call('GET', '/api/u/mira')).data).toBe(false);
    await call('PATCH', '/api/me', { facts: { kept: 1204, whys: 96, rooms: 4, since: '2024-02-03T10:00:00Z', email: 'mira@example.com', projects: ['Secret client'] } }, mira);
    const p = (await call('GET', '/api/u/mira')).data;
    expect(p.facts).toEqual({ kept: 1204, whys: 96, rooms: 4, since: '2024-02-03T10:00:00.000Z' });
    expect(JSON.stringify(p)).not.toContain('Secret client');
    // A name or a line changed later leaves them there; null takes them off.
    await call('PATCH', '/api/me', { name: 'Mira O.' }, mira);
    expect((await call('GET', '/api/u/mira')).data.facts.kept).toBe(1204);
    await call('PATCH', '/api/me', { facts: null }, mira);
    expect('facts' in (await call('GET', '/api/u/mira')).data).toBe(false);
    // Whatever is sent, what is kept is four plain figures.
    expect(cleanFacts({ kept: -5, whys: 1e12, rooms: 'many', since: 'whenever' })).toEqual({ kept: 0, whys: 0, rooms: 0, since: '' });
    expect(cleanFacts({ kept: 10.6, whys: 99, rooms: 2, since: '2026-01-01' })).toEqual({ kept: 11, whys: 11, rooms: 2, since: '2026-01-01T00:00:00.000Z' });
    for (const no of [null, undefined, 'x', 7, []]) expect(cleanFacts(no)).toBeNull();
  });

  it('shows keepsakes only while their owner shows them: which, when and a title, never a block’s id', async () => {
    const { call, mira } = await make();
    expect('keepsakes' in (await call('GET', '/api/u/mira')).data).toBe(false);
    await call('PATCH', '/api/me', { keepsakes: [{ kind: 'year', at: '2026-11-02T00:00:00Z', title: 'First block', entry: 'E-SECRET', project: 'Secret client' }, { kind: 'why', at: '2025-11-04T10:00:00Z', title: '<b>Wordmark</b>' },
      { kind: 'why', at: '2026-01-01T00:00:00Z' }, { kind: 'trophy', at: '2026-01-01T00:00:00Z' }, { kind: 'room', at: 'never' }, 'x', null] }, mira);
    const p = (await call('GET', '/api/u/mira')).data;
    expect(p.keepsakes).toEqual([{ kind: 'why', at: '2025-11-04T10:00:00.000Z', title: '<b>Wordmark</b>' }, { kind: 'year', at: '2026-11-02T00:00:00.000Z', title: 'First block' }]);
    expect(JSON.stringify(p)).not.toMatch(/E-SECRET|Secret client/);
    const page = (await call('GET', '/mira')).data as string;
    expect(page).toContain('Keepsakes'); expect(page).toContain('First why'); expect(page).toContain('&lt;b&gt;Wordmark&lt;/b&gt;'); expect(page).not.toContain('<b>Wordmark</b>');
    await call('PATCH', '/api/me', { keepsakes: null }, mira);
    expect('keepsakes' in (await call('GET', '/api/u/mira')).data).toBe(false);
    expect((await call('GET', '/mira')).data).not.toContain('Keepsakes');
    expect(cleanKeepsakes('x')).toBeNull(); expect(cleanKeepsakes([])).toEqual([]);
  });

  it('the page for /:handle is the same profile: the monogram avatar, the words, where from, the facts, and no count of followers', async () => {
    const { call, mira, jon } = await make();
    await call('PUT', '/api/follow/mira', {}, jon);
    await call('PATCH', '/api/me', { bio: 'Type, <mostly>.', place: 'Lagos', link: 'https://mira.example/work' }, mira);
    let page = (await call('GET', '/mira')).data as string;
    expect(page).toContain(monogramAvatarSVG('Example designer', 'mira', 112));
    expect(page).toContain('<p class="words">Type, &lt;mostly&gt;.</p>');
    expect(page).toContain('<span>Lagos</span>'); expect(page).toContain('<a href="https://mira.example/work" rel="nofollow noopener me">mira.example/work</a>');
    // Without the archive's facts, the page keeps no score: its name is set on the paper, and its collections say what there is.
    expect(page).not.toMatch(/Public blocks|With a why<\/span>|Here since/);
    // The cover's colour is only lent to the frame behind the prints: never a field behind the name.
    expect(page).toMatch(/<header class="pf" style="--cover:#[0-9a-f]{6}"/); expect(page).not.toMatch(/<header class="pf" style="[^"]*background/);
    expect(page).toContain('<span class="handle">@mira</span><h1>');
    expect(page.replace(/<style>[\s\S]*?<\/style>/, '')).not.toMatch(/follower/i);
    await call('PATCH', '/api/me', { facts: { kept: 1204, whys: 96, rooms: 4, since: '2024-02-03T10:00:00Z' } }, mira);
    page = (await call('GET', '/mira')).data as string;
    expect(page).toMatch(/Items<\/span><b>1,204<\/b>.*Whys written<\/span><b>96<\/b>.*Collections<\/span><b>4<\/b>.*Since<\/span><b>Feb 2024<\/b>/s);
    expect(page).toContain(monogramAvatarSVG('Example designer', 'mira', 112));
    // Identical monogram avatar on the Garden tab too.
    expect((await call('GET', '/mira?show=garden')).data as string).toContain(monogramAvatarSVG('Example designer', 'mira', 112));
    // The number is told to its owner alone, and to nobody else, app or page.
    expect('followers' in (await call('GET', '/api/u/mira')).data).toBe(false); expect('followers' in (await call('GET', '/api/u/mira', undefined, jon)).data).toBe(false);
    expect((await call('GET', '/api/me', undefined, mira)).data.followers).toBe(1);
    // A page of scripts-free HTML, as every page here is.
    expect(page).not.toMatch(/<script|onerror=|javascript:/i);
  });

  it('what someone kept from other people is on their page, as far as their public rooms show it', async () => {
    const { call, jon } = await make();
    expect((await call('GET', '/api/kept/jon')).data).toEqual({ blocks: [] });
    expect((await call('GET', '/api/kept/nobody')).status).toBe(404);
    await call('PUT', '/api/rooms/refs', { title: 'References', blocks: [kept(), { id: 'own', title: 'Mine', kind: 'note', body: 'x' }] }, jon);
    await call('PUT', '/api/rooms/more', { title: 'More', blocks: [kept({ id: 'k2' })] }, jon);
    await call('PUT', '/api/rooms/quiet', { title: 'By link', visibility: 'link', blocks: [kept({ id: 'k3', title: 'Not public', via: { handle: 'mira', slug: 'brand', id: 'b2' } })] }, jon);
    const list = (await call('GET', '/api/kept/jon')).data.blocks;
    expect(list).toHaveLength(1); // the same block in two rooms is one, and a room shared by link shows nothing
    expect(list[0]).toMatchObject({ title: 'Wordmark', via: { handle: 'mira', slug: 'brand', id: 'b1' } });
    const page = (await call('GET', '/jon?show=kept')).data as string;
    expect(page).toContain('Wordmark'); expect(page).toContain('from <a href="/mira/brand/b1">@mira</a>'); expect(page).not.toContain('Not public');
    expect(page).toContain('<meta name="robots" content="noindex">');
    expect((await call('GET', '/jon')).data).toContain('href="/jon?show=kept"');
  });

  it('renders collector copy, clean profile masthead without duplicate prints, video covers, and sticky lightbox', async () => {
    const { call, mira } = await make();
    const mp4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    const vidHash = createHash('sha256').update(mp4).digest('hex');
    const up = await call('PUT', `/api/files/${vidHash}`, mp4, mira);
    // PUT with image/png helper won't sniff as video? Actually app.ts sniffs bytes directly!
    expect(up.status).toBe(200);
    await call('PUT', '/api/rooms/motion', {
      title: 'Motion study',
      what: 'project',
      blocks: [
        { id: 'v1', title: 'Looping clip', kind: 'recording', file: vidHash, link: 'https://example.com/reel' },
      ],
    }, mira);

    // Explore page: collector copy, Garden badge kept, no Standards badge, video cover rendered as muted looping <video>
    const explore = (await call('GET', '/')).data as string;
    expect(explore).toContain('Public collections and digital gardens. Everything else stays private.');
    expect(explore).toContain('Collected with Ghast. Free forever, private until published.');
    expect(explore).toContain('class="cover-card"');
    expect(explore).not.toContain('<span class="kind-tag">Standards</span>');
    expect(explore).toMatch(new RegExp(`<video src="/files/${vidHash}(#t=0\\.001)?"[^>]*muted loop playsinline autoplay`));

    // Profile page: no redundant .prints thumbnail strip in header, Share pill present, inline collection count on Collections tab
    const prof = (await call('GET', '/mira')).data as string;
    const headerHtml = /<header class="pf"[\s\S]*?<\/header>/.exec(prof)![0];
    expect(headerHtml).not.toContain('class="prints');
    expect(headerHtml).toContain('href="#share-profile">Share</a>');
    expect(prof).toContain('id="share-profile"');
    expect(prof).toContain('data-count="2">Collections</a>');

    // Room page with notes (brand has 1 note) vs room page without notes (motion has 0 notes)
    const brandRoom = (await call('GET', '/mira/brand')).data as string;
    expect(brandRoom).toContain('<span class="label">Notes</span><b>1</b>');
    expect(brandRoom).not.toContain('<span class="label">Whys</span>');
    expect(brandRoom).toContain('>Report</a>');
    expect(brandRoom).not.toContain('Report this room');
    expect(brandRoom).toContain('>View details</a>');
    expect(brandRoom).not.toContain('Open block page');
    expect(brandRoom).toContain('<span class="lb-count">1 / 2</span>');
    expect(brandRoom).toContain('position:sticky;top:0');
    expect(brandRoom).toContain('@media(max-width:390px)');
    expect(brandRoom).toContain('.pub-board-phone .pub-board-hint a{display:inline-flex');

    const motionRoom = (await call('GET', '/mira/motion')).data as string;
    expect(motionRoom).not.toContain('<span class="label">Notes</span>');
    expect(motionRoom).toMatch(new RegExp(`<video src="/files/${vidHash}(#t=0\\.001)?"[^>]*muted loop playsinline autoplay`));

    // Item detail page: Open source ↗ CTA and video player controls
    const detail = (await call('GET', '/mira/motion/v1')).data as string;
    expect(detail).toContain('>Open source ↗</a>');
    expect(detail).not.toContain('Open the real thing');
    expect(detail).toMatch(new RegExp(`<video src="/files/${vidHash}(#t=0\\.001)?"[^>]*muted loop playsinline autoplay controls`));
  });
});

describe('service: a block of yours was connected', () => {
  it('tells the block’s first owner once, with the connector’s words, and never again', async () => {
    const { call, mira, jon } = await make();
    expect((await call('GET', '/api/connections')).status).toBe(401);
    expect((await call('GET', '/api/connections', undefined, mira)).data).toEqual({ connections: [], until: '' });
    await call('PUT', '/api/rooms/refs', { title: 'References', blocks: [kept({ said: '  This is how a wordmark\n should sit.  ' })] }, jon);
    const first = (await call('GET', '/api/connections', undefined, mira)).data;
    expect(first.connections).toEqual([{ handle: 'jon', name: 'Jon Bell', slug: 'refs', room: 'References', block: 'k1', title: 'Wordmark', words: 'This is how a wordmark should sit.', at: first.until }]);
    // Reading is not seeing: a page that never drew them loses nothing.
    expect((await call('GET', '/api/connections', undefined, mira)).data.connections).toHaveLength(1);
    // Jon is told nothing about his own room, and the words are on no page.
    expect((await call('GET', '/api/connections', undefined, jon)).data.connections).toEqual([]);
    expect((await call('GET', '/api/u/jon/refs')).data.blocks[0].why).toBe('');
    expect(JSON.stringify((await call('GET', '/api/u/jon/refs')).data) + (await call('GET', '/jon/refs')).data + (await call('GET', '/jon/refs/k1')).data).not.toContain('how a wordmark');
    expect((await call('POST', '/api/connections/seen', { until: first.until }, mira)).status).toBe(200);
    expect((await call('GET', '/api/connections', undefined, mira)).data.connections).toEqual([]);
    // Publishing the room again, with other words, says nothing twice.
    await call('PUT', '/api/rooms/refs', { title: 'References', blocks: [kept({ said: 'Look again!' })] }, jon);
    expect((await call('GET', '/api/connections', undefined, mira)).data.connections).toEqual([]);
    // Nothing anywhere counts them for her or for anyone.
    expect(JSON.stringify((await call('GET', '/api/me', undefined, mira)).data)).not.toMatch(/connections?"\s*:\s*\d/);
  });

  it('only a real block of a public room is ever said to be connected, and never to oneself', async () => {
    const { call, mira, jon } = await make();
    await call('PUT', '/api/rooms/refs', { title: 'References', blocks: [
      kept({ id: 'fake', said: 'spam', via: { handle: 'mira', slug: 'brand', id: 'no-such-block' } }),
      kept({ id: 'nobody', said: 'spam', via: { handle: 'ghost-of-nobody', slug: 'x', id: 'b1' } }),
      kept({ id: 'self', via: { handle: 'jon', slug: 'refs', id: 'self' } }),
      { id: 'plain', title: 'No via', kind: 'note', body: 'x', said: 'ignored' },
    ] }, jon);
    expect((await call('GET', '/api/connections', undefined, mira)).data.connections).toEqual([]);
    expect((await call('GET', '/api/connections', undefined, jon)).data.connections).toEqual([]);
    // The title she reads is her own block's, whatever the connector called his copy; his words are cut to a line.
    await call('PUT', '/api/rooms/refs', { title: 'References', blocks: [kept({ title: 'BUY NOW', said: 'x'.repeat(2000) })] }, jon);
    const [c] = (await call('GET', '/api/connections', undefined, mira)).data.connections;
    expect(c.title).toBe('Wordmark'); expect(c.words).toHaveLength(280);
  });

  it('a room shared by link tells nobody; a room made private, closed, or of a deleted account takes back what was not yet said', async () => {
    const { call, mira, jon } = await make();
    await call('PUT', '/api/rooms/quiet', { title: 'Quiet', visibility: 'link', blocks: [kept({ said: 'For my eyes.' })] }, jon);
    expect((await call('GET', '/api/connections', undefined, mira)).data.connections).toEqual([]);
    await call('PUT', '/api/rooms/refs', { title: 'References', blocks: [kept()] }, jon);
    expect((await call('GET', '/api/connections', undefined, mira)).data.connections).toHaveLength(1);
    await call('PUT', '/api/rooms/refs', { title: 'References', visibility: 'link', blocks: [kept()] }, jon);
    expect((await call('GET', '/api/connections', undefined, mira)).data.connections).toEqual([]);
    await call('PUT', '/api/rooms/refs', { title: 'References', blocks: [kept()] }, jon);
    expect((await call('GET', '/api/connections', undefined, mira)).data.connections).toHaveLength(1);
    await call('DELETE', '/api/rooms/refs', undefined, jon);
    expect((await call('GET', '/api/connections', undefined, mira)).data.connections).toEqual([]);
    await call('PUT', '/api/rooms/refs', { title: 'References', blocks: [kept()] }, jon);
    expect((await call('GET', '/api/connections', undefined, mira)).data.connections).toHaveLength(1);
    await call('DELETE', '/api/me', undefined, jon);
    expect((await call('GET', '/api/connections', undefined, mira)).data.connections).toEqual([]);
  });

  it('several are said oldest first, a few at a time, and marking them seen takes only those shown', async () => {
    const { call, join, mira } = await make();
    // Seven people, two rooms each: fourteen connections, each its own room.
    const all: string[] = [];
    for (let i = 0; i < 7; i++) { const t = await join(`p${i}x`, `Person ${i}`); for (const slug of ['refs', 'more']) { await call('PUT', `/api/rooms/${slug}`, { title: slug, blocks: [kept({ id: `k${i}` })] }, t); all.push(`Person ${i}/${slug}`); } }
    const said = (d: any) => d.connections.map((c: any) => `${c.name}/${c.slug}`);
    const one = (await call('GET', '/api/connections', undefined, mira)).data;
    expect(said(one)).toEqual(all.slice(0, 12));
    await call('POST', '/api/connections/seen', { until: one.until }, mira);
    const two = (await call('GET', '/api/connections', undefined, mira)).data;
    expect(said(two)).toEqual(all.slice(12));
    await call('POST', '/api/connections/seen', { until: 'not a date' }, mira);
    expect((await call('GET', '/api/connections', undefined, mira)).data.connections).toHaveLength(2);
  });
});

describe('service: migration 0005', () => {
  it('brings a database from before profiles up to date, with every account’s page as it was and nothing shown that was not chosen', async () => {
    const db = sqliteDB(':memory:', '');
    await migrate(db, migrations.filter(m => m.id < '0005'));
    await db.prepare("INSERT INTO users (id, handle, email, name, bio, pass, created_at) VALUES ('u1', 'mira', 'mira@example.com', 'Mira', 'Type, mostly.', 'x', '2026-11-01T00:00:00.000Z')").run();
    expect(await migrate(db, migrations.filter(m => m.id < '0006'))).toEqual(['0005_profiles']);
    expect(await db.prepare('SELECT place, link, facts, keepsakes FROM users').first()).toEqual({ place: '', link: '', facts: '', keepsakes: '' });
    // The service brings itself to the latest before it answers anything.
    await migrate(db, migrations);
    const app = createApp({ DB: db, FILES: localEnv(schema).FILES }, { log: () => {} });
    const p = await (await app(new Request('https://ghast.test/api/u/mira'))).json() as any;
    expect(p).toMatchObject({ name: 'Mira', bio: 'Type, mostly.', place: '', link: '', open: { blocks: 0, whys: 0 } });
    expect('facts' in p || 'keepsakes' in p).toBe(false);
    expect((await app(new Request('https://ghast.test/mira'))).status).toBe(200);
  });
});
