import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createApp } from '../service/src/app';
import { localEnv } from '../service/src/local';
import { buildStaticGarden } from '../src/core/staticgarden';
import { Entry, newEntry } from '../src/core/types';
import { Room } from '../src/core/rooms';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const hash = createHash('sha256').update(PNG).digest('hex');

const make = async () => {
  let t = Date.parse('2026-12-01T09:00:00Z');
  const env = localEnv(schema);
  const app = createApp(env, { now: () => t++, log: () => {} });
  const call = async (method: string, url: string, body?: unknown, token?: string) => {
    const r = await app(new Request('https://ghast.test' + url, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'content-type': body instanceof Uint8Array ? 'image/png' : 'application/json' } : {}),
      },
      body: body === undefined ? undefined : body instanceof Uint8Array ? (body as unknown as BodyInit) : JSON.stringify(body),
    }));
    const text = await r.text();
    let data: any = text;
    try { data = JSON.parse(text); } catch { /* HTML response */ }
    return { status: r.status, headers: r.headers, data };
  };
  const join = async (handle: string, name: string) =>
    (await call('POST', '/api/signup', { handle, email: `${handle}@example.com`, password: 'correct horse', name })).data.token as string;
  const mira = await join('mira', 'Mira Okafor');
  await call('PUT', `/api/files/${hash}`, PNG, mira);
  return { call, join, mira };
};

describe('standalone site mode', () => {
  it('defaults to Ghast chrome, previews cleanly with ?site=1, and persists siteMode on PATCH /api/me', async () => {
    const { call, mira } = await make();
    await call('PUT', '/api/rooms/type', {
      title: 'Type Notes',
      note: 'Quiet studies in proportion.',
      blocks: [
        { id: 'b1', title: 'Wordmark', why: 'Lowercase, always.', kind: 'capture', file: hash, madeAt: '2026-03-01T10:00:00Z' },
      ],
    }, mira);

    // Default: standard Ghast nav & footer, no siteMode flag.
    const pub = (await call('GET', '/api/u/mira')).data;
    expect(pub.siteMode).toBeUndefined();
    const defProfile = (await call('GET', '/mira')).data as string;
    expect(defProfile).toContain('>Explore</a>');
    expect(defProfile).toContain('class="foot-main"');
    expect(defProfile).not.toContain('class="nav nav-site"');

    // ?site=1 preview works on profile, room, and block without changing account settings.
    for (const url of ['/mira?site=1', '/mira/type?site=1', '/mira/type/b1?site=1']) {
      const html = (await call('GET', url)).data as string;
      expect(html).toContain('class="nav nav-site"');
      expect(html).toContain('Mira Okafor');
      expect(html).not.toContain('>Feed</a>');
      expect(html).toContain('Tended with Ghast');
      expect(html).not.toContain('>Explore</a>');
      expect(html).not.toContain('class="foot-main"');
      expect(html).not.toMatch(/<script/i);
    }
    // Standalone profile keeps the inline Collections / Garden / Saved switcher and quiet footer RSS link.
    const siteProfile = (await call('GET', '/mira?site=1')).data as string;
    expect(siteProfile).toContain('class="tabs"');
    expect(siteProfile).toContain('>Collections</a>');
    expect(siteProfile).toContain('>Garden</a>');
    expect(siteProfile).toContain('>Saved</a>');
    expect(siteProfile).toContain('href="/mira/feed.xml">RSS</a>');
    // Individual collection page keeps RSS/JSON out of the masthead facts row and uses calm phrasing.
    const siteRoom = (await call('GET', '/mira/type?site=1')).data as string;
    expect(siteRoom).toContain('<span class="label">Items</span><b>1</b>');
    expect(siteRoom).toContain('· collection</span>');
    expect(siteRoom).not.toContain('<span class="label">Follow</span>');
    expect(siteRoom).toContain('href="/mira/type/feed.xml">RSS</a>');

    // Persisting siteMode: true switches profile, room, and block permanently without ?site=1.
    const patched = (await call('PATCH', '/api/me', { siteMode: true }, mira)).data;
    expect(patched.siteMode).toBe(true);
    expect((await call('GET', '/api/u/mira')).data.siteMode).toBe(true);

    for (const url of ['/mira', '/mira/type', '/mira/type/b1']) {
      const html = (await call('GET', url)).data as string;
      expect(html).toContain('class="nav nav-site"');
      expect(html).toContain('Tended with Ghast');
      expect(html).not.toContain('>Explore</a>');
      expect(html).not.toContain('class="foot-main"');
    }

    // Turning siteMode back off restores default chrome.
    await call('PATCH', '/api/me', { siteMode: false }, mira);
    expect((await call('GET', '/api/u/mira')).data.siteMode).toBeUndefined();
    expect((await call('GET', '/mira')).data as string).toContain('>Explore</a>');
  });
});

describe('public garden view & readable note pages', () => {
  it('groups public blocks non-chronologically by stage on ?show=garden with zero scripts or counts', async () => {
    const { call, mira } = await make();
    await call('PUT', '/api/rooms/craft', {
      title: 'Craft & Notes',
      blocks: [
        { id: 'n-seed', title: 'Zebra spacing', kind: 'note', stage: 'seed', body: 'Early sketch.', why: 'Might become a rule.' },
        { id: 'n-grow', title: 'Margin rhythm', kind: 'note', stage: 'growing', body: 'Testing 16px steps.', why: 'Feels calmer than 12.' },
        { id: 'n-ever', title: 'Always set left', kind: 'note', stage: 'evergreen', body: 'Left-aligned text anchors the eye.', why: 'Never centred.' },
        { id: 'b-plain', title: 'Archive plate', kind: 'capture', file: hash, stage: 'not-a-stage' },
      ],
    }, mira);

    const apiRoom = (await call('GET', '/api/u/mira/craft')).data;
    expect(apiRoom.blocks.find((b: any) => b.id === 'n-ever').stage).toBe('evergreen');
    expect(apiRoom.blocks.find((b: any) => b.id === 'b-plain').stage).toBeUndefined();

    const gardenPage = (await call('GET', '/mira?show=garden')).data as string;
    expect(gardenPage).toContain('href="/mira?show=garden" aria-current="page">Garden</a>');
    expect(gardenPage).toContain('<h2>Evergreen <small>1</small></h2>');
    expect(gardenPage).toContain('<h2>Growing <small>1</small></h2>');
    expect(gardenPage).toContain('<h2>Seeds <small>1</small></h2>');
    expect(gardenPage).toContain('<h2>Items <small>1</small></h2>');
    expect(gardenPage).toContain('Always set left');
    expect(gardenPage).toContain('<i>Never centred.</i>');
    expect(gardenPage).toContain('Archive plate');
    expect(gardenPage).not.toContain('gd-dot');
    // Order of sections: Evergreen -> Growing -> Seeds -> Items.
    expect(gardenPage.indexOf('Evergreen')).toBeLessThan(gardenPage.indexOf('Growing'));
    expect(gardenPage.indexOf('Growing')).toBeLessThan(gardenPage.indexOf('Seeds'));
    expect(gardenPage.indexOf('Seeds')).toBeLessThan(gardenPage.indexOf('<h2>Items '));
    expect(gardenPage.replace(/<style>[\s\S]*?<\/style>/, '')).not.toMatch(/follower|likes?/i);
    expect(gardenPage).not.toMatch(/<script/i);
  });

  it('renders readable note pages (.show-note) with stage tag and resolved [[Title]] + explicit links', async () => {
    const { call, mira } = await make();
    await call('PUT', '/api/rooms/brand', {
      title: 'Brand',
      blocks: [
        { id: 'b-mark', title: 'Wordmark', kind: 'capture', file: hash, why: 'Tight tracking.' },
      ],
    }, mira);
    await call('PUT', '/api/rooms/notes', {
      title: 'Notes',
      blocks: [
        {
          id: 'n-essay',
          title: 'Quiet typography',
          kind: 'note',
          stage: 'evergreen',
          why: 'Pairs with [[Wordmark]] across every sheet.',
          body: 'First paragraph about [[Wordmark]] and <script>alert(1)</script>.\n\nSecond paragraph referencing [[Spacing grid]].',
          links: ['n-space'],
        },
        {
          id: 'n-space',
          title: 'Spacing grid',
          kind: 'note',
          stage: 'growing',
          body: 'Four sizes are enough. See [[Quiet typography]].',
        },
      ],
    }, mira);

    const viewJson = (await call('GET', '/api/u/mira/notes/n-essay')).data;
    expect(viewJson.block.stage).toBe('evergreen');
    expect(viewJson.block.links).toEqual(['n-space']);
    expect(viewJson.mentions.map((m: any) => m.id)).toEqual(['n-space', 'b-mark']);
    expect(viewJson.backlinks.map((b: any) => b.id)).toEqual(['n-space']);

    const noteHtml = (await call('GET', '/mira/notes/n-essay')).data as string;
    expect(noteHtml).toContain('class="show show-note"');
    expect(noteHtml).toContain('class="note-essay"');
    expect(noteHtml).toContain('class="stage-tag stage-evergreen">Evergreen</span>');
    // Inline [[Wordmark]] resolves across rooms to /mira/brand/b-mark; [[Spacing grid]] to /mira/notes/n-space.
    expect(noteHtml).toContain('<a class="glink" href="/mira/brand/b-mark">Wordmark</a>');
    expect(noteHtml).toContain('<a class="glink" href="/mira/notes/n-space">Spacing grid</a>');
    // Explicit links & backlinks shown in the side rail.
    expect(noteHtml).toContain('<h2>Mentions <small>2</small></h2>');
    expect(noteHtml).toContain('<h2>Cited by <small>1</small></h2>');
    // XSS escaped properly.
    expect(noteHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(noteHtml).not.toContain('<script>alert(1)</script>');
  });
});

describe('drop-in room embed (/handle/slug/embed)', () => {
  it('serves a script-free framable card with frame-ancestors * CSP and block links back to the room', async () => {
    const { call, mira } = await make();
    await call('PUT', '/api/rooms/studio', {
      title: 'Studio <Notes>',
      blocks: [
        { id: 'b1', title: 'Cover plate', kind: 'capture', file: hash },
        { id: 'b2', title: 'Layout note', kind: 'note', body: 'Keep generous margins.' },
      ],
    }, mira);
    await call('PUT', '/api/rooms/secret', {
      title: 'Link only',
      visibility: 'link',
      blocks: [{ id: 's1', title: 'Hidden', kind: 'note', body: 'Private.' }],
    }, mira);

    const res = await call('GET', '/mira/studio/embed');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-security-policy')).toContain('frame-ancestors *');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('x-robots-tag')).toBe('noindex');

    const html = res.data as string;
    expect(html).toContain('Studio &lt;Notes&gt;');
    expect(html).toContain('Mira Okafor · @mira · 2 blocks');
    expect(html).toContain('href="https://ghast.test/mira/studio"');
    expect(html).toContain('href="https://ghast.test/mira/studio/b1"');
    expect(html).toContain('href="https://ghast.test/mira/studio/b2"');
    expect(html).toContain(`/files/${hash}`);
    expect(html).toContain('Tended with Ghast');
    expect(html).not.toMatch(/<script/i);

    // Link-only or nonexistent rooms cannot be embedded publicly.
    expect((await call('GET', '/mira/secret/embed')).status).toBe(404);
    expect((await call('GET', '/mira/missing/embed')).status).toBe(404);
  });
});

describe('buildStaticGarden', () => {
  const mk = (over: Partial<Entry>): Entry => ({
    ...newEntry('note', 'Studio', new Date('2026-04-01T00:00:00Z')),
    ...over,
  });

  it('builds a self-contained zero-JS garden with alphabetical rooms, stage grouping, italic whys, and bidirectional links', () => {
    const e1 = mk({
      id: 'e-type',
      title: 'Type scale',
      stage: 'evergreen',
      rationale: 'Four sizes keep hierarchy calm, see [[Grid rhythm]].',
      body: 'Start with body copy and step up gently.\n\nNever invent a fifth size without retiring one.',
      links: ['e-seed'],
    });
    const e2 = mk({
      id: 'e-grid',
      title: 'Grid rhythm',
      stage: 'growing',
      rationale: 'Anchors both web and print.',
      body: 'Built directly on [[Type scale]].',
    });
    const e3 = mk({
      id: 'e-seed',
      title: 'Paper tones',
      stage: 'seed',
      body: 'Warm off-white holds contrast softly.',
    });
    const e4 = mk({
      id: 'e-ref',
      title: 'Bookplate reference',
      kind: 'inspiration',
      link: 'https://example.org/plates',
      rationale: 'Quiet borderless framing.',
    });
    const secret = mk({
      id: 'e-private',
      title: 'Never publish this',
      neverShare: true,
    });

    const rooms: Room[] = [
      { id: 'r2', title: 'Typography', note: 'Letters and proportion.', ids: ['e-type', 'e-seed'] },
      { id: 'r1', title: 'Architecture', note: 'Spatial references.', ids: ['e-grid', 'e-ref'] },
    ];

    const html = buildStaticGarden({
      title: 'Mira’s Garden',
      bio: 'Notes, references, and half-formed rules.',
      handle: 'mira',
      entries: [e1, e2, e3, e4, secret],
      rooms,
    });

    // Zero scripts, light/dark paper palette, quiet colophon.
    expect(html).toMatch(/^<!doctype html>/i);
    expect(html).toContain('@media(prefers-color-scheme:dark)');
    expect(html).toContain('Tended with Ghast');
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toContain('Never publish this');

    // Alphabetical room index: Architecture before Typography.
    expect(html.indexOf('Architecture')).toBeLessThan(html.indexOf('Typography'));

    // Stage sections in calm order: Evergreen, Growing, Seeds, Everything.
    expect(html).toContain('id="evergreen"');
    expect(html).toContain('id="growing"');
    expect(html).toContain('id="seeds"');
    expect(html).toContain('id="everything"');
    expect(html.indexOf('id="evergreen"')).toBeLessThan(html.indexOf('id="growing"'));
    expect(html.indexOf('id="growing"')).toBeLessThan(html.indexOf('id="seeds"'));
    expect(html.indexOf('id="seeds"')).toBeLessThan(html.indexOf('id="everything"'));

    // Italic whys and clickable #block-<id> links.
    expect(html).toContain('id="block-e-type"');
    expect(html).toContain('id="block-e-grid"');
    expect(html).toContain('id="block-e-seed"');
    expect(html).toContain('<a class="glink" href="#block-e-grid">Grid rhythm</a>');
    expect(html).toContain('<a class="glink" href="#block-e-type">Type scale</a>');

    // Bidirectional Mentions & Cited by (combining [[Title]] and explicit links).
    const typeBlock = html.slice(html.indexOf('id="block-e-type"'), html.indexOf('</article>', html.indexOf('id="block-e-type"')));
    expect(typeBlock).toContain('Mentions');
    expect(typeBlock).toContain('href="#block-e-seed">Paper tones</a>');
    expect(typeBlock).toContain('href="#block-e-grid">Grid rhythm</a>');
    expect(typeBlock).toContain('Cited by');

    const seedBlock = html.slice(html.indexOf('id="block-e-seed"'), html.indexOf('</article>', html.indexOf('id="block-e-seed"')));
    expect(seedBlock).toContain('Cited by');
    expect(seedBlock).toContain('href="#block-e-type">Type scale</a>');
  });

  it('escapes all user-supplied HTML and rejects unsafe link schemes (XSS-safe)', () => {
    const xss = mk({
      id: 'id" onclick="alert(1)',
      title: '<script>alert("t")</script>',
      rationale: '"><img src=x onerror=alert(2)>',
      body: 'See [[<svg onload=alert(3)>]] and <iframe src="evil"></iframe>',
      link: 'javascript:alert(4)',
      project: '<b>Proj</b>',
      stage: 'seed',
    });
    const rooms: Room[] = [
      { id: 'r1', title: '<img src=x onerror=alert(5)>', note: '<script>x</script>', ids: [xss.id] },
    ];

    const html = buildStaticGarden({
      title: 'Garden <script>alert(0)</script>',
      bio: '<b onmouseover="alert(9)">Bio</b>',
      handle: '"><script>',
      entries: [xss],
      rooms,
    });

    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img\b/i);
    expect(html).not.toMatch(/<svg\b/i);
    expect(html).not.toMatch(/<iframe\b/i);
    for (const tag of html.match(/<[a-z][^>]*>/gi) ?? []) {
      expect(tag.replace(/"[^"]*"/g, '""')).not.toMatch(/\bon[a-z]+=/i);
    }
    expect(html).not.toMatch(/href="javascript:/i);
    expect(html).toContain('&lt;script&gt;alert(&quot;t&quot;)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(2)&gt;');
    expect(html).toContain('&lt;svg onload=alert(3)&gt;');
    expect(html).toContain('id="block-id--onclick--alert-1-"');
  });
});
