// Tests for Ghast's Curated Staff Gardens, Multi-Source Legal Visual Discovery
// Engine, Live Are.na Search Pass-Through, Zero-GPU CIELAB Colour-Similarity
// Matcher, Zero-SSRF Media Proxy, D1 discovery_items blending, and ingest SQL.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Env, Options, createApp } from '../service/src/app';
import { arenaTarget } from '../service/src/arena';
import {
  BUILTIN_CATALOG,
  CURATED_D1_SEEDS,
  DISCOVER_MEDIA_HOSTS,
  DISCOVERY_SEED_VERSION,
  DISCOVERY_TABLE_SQL,
  STAFF_GARDENS,
  createDiscover,
  deltaE,
  discoverMediaTarget,
  hexToLab,
  jaccardTags,
  normalizeHex,
  paletteDistance,
  similarityScore,
} from '../service/src/discover';
import { hslToHex } from '../service/src/openarchive';
import { localEnv } from '../service/src/local';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const WEBM = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00]);

function mockDiscoveryFetch(opts: {
  failHosts?: Set<string>;
  redirectHosts?: Set<string>;
  oversizeHosts?: Set<string>;
  htmlHosts?: Set<string>;
} = {}) {
  const asked: { url: string; auth: string; redirect?: string }[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const h = new Headers(init?.headers);
    asked.push({ url, auth: h.get('authorization') ?? '', redirect: init?.redirect });
    const u = new URL(url);

    if (opts.failHosts?.has(u.hostname)) throw new TypeError('network down');
    if (opts.redirectHosts?.has(u.hostname)) {
      return new Response(null, { status: 302, headers: { location: 'https://evil.example/secret' } });
    }
    if (opts.oversizeHosts?.has(u.hostname)) {
      return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png', 'content-length': String(30 * 1024 * 1024) } });
    }
    if (opts.htmlHosts?.has(u.hostname)) {
      return new Response('<html>blocked</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    }

    // Art Institute of Chicago CC0 Search API
    if (u.hostname === 'api.artic.edu') {
      return new Response(JSON.stringify({
        data: [
          {
            id: 90001,
            title: 'Concrete Courtyard Study',
            artist_title: 'Ada Corbusier',
            date_display: '1924',
            image_id: '11111111-2222-3333-4444-555555555555',
            artwork_type_title: 'Architectural Drawing',
            color: { h: 215, s: 65, l: 42 },
            thumbnail: { width: 1200, height: 1500 },
          },
          {
            // Invalid UUID should be skipped cleanly
            id: 90002,
            title: 'Broken Image Work',
            image_id: '../etc/passwd',
          },
        ],
      }), { headers: { 'content-type': 'application/json' } });
    }

    // Cleveland Museum of Art CC0 Open API
    if (u.hostname === 'openaccess-api.clevelandart.org') {
      return new Response(JSON.stringify({
        data: [
          {
            id: 88001,
            title: 'Limestone Arch Fragment',
            creators: [{ description: 'French Workshop (14th century)' }],
            url: 'https://clevelandart.org/art/1950.1',
            department: 'Medieval Art',
            type: 'Sculpture',
            images: {
              web: {
                url: 'https://openaccess-cdn.clevelandart.org/1950.1/1950.1_web.jpg',
                width: '800',
                height: '1000',
              },
            },
          },
        ],
      }), { headers: { 'content-type': 'application/json' } });
    }

    // Are.na v2 Search API
    if (u.hostname === 'api.are.na' && u.pathname === '/v2/search/blocks') {
      return new Response(JSON.stringify({
        blocks: [
          {
            id: 77001,
            title: 'Brutalist Stairwell Light',
            user: { username: 'eoin', full_name: 'Eoin F' },
            image: {
              display: { url: 'https://images.are.na/stairwell-display.jpg' },
              large: { url: 'https://images.are.na/stairwell-large.jpg' },
            },
          },
          {
            // Disallowed image host must be dropped
            id: 77002,
            title: 'Suspicious Host Block',
            image: { display: { url: 'https://evil.example/a.jpg' } },
          },
        ],
      }), { headers: { 'content-type': 'application/json' } });
    }
    if (u.hostname === 'api.are.na' && u.pathname === '/v2/search/channels') {
      return new Response(JSON.stringify({
        channels: [
          {
            slug: 'brutalist-concrete',
            title: 'Brutalist Concrete',
            status: 'public',
            length: 48,
            owner_slug: 'studio-a',
            user: { username: 'Studio A', slug: 'studio-a' },
          },
          {
            // Private channel shouldn't appear
            slug: 'private-notes',
            title: 'Private Notes',
            status: 'private',
            length: 5,
            owner_slug: 'secret',
          },
        ],
      }), { headers: { 'content-type': 'application/json' } });
    }

    // Wikimedia Commons API
    if (u.hostname === 'commons.wikimedia.org') {
      const isVideo = (u.searchParams.get('gsrsearch') ?? '').includes('filetype:video');
      if (isVideo) {
        return new Response(JSON.stringify({
          query: {
            pages: {
              '5001': {
                pageid: 5001,
                title: 'File:Fog_Over_Harbor.webm',
                imageinfo: [{
                  url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Fog_Over_Harbor.webm?utm_source=test',
                  thumburl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Fog_Over_Harbor.webm/640px-Fog_Over_Harbor.webm.jpg?utm_source=test',
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Fog_Over_Harbor.webm',
                  mime: 'video/webm',
                  width: 1280,
                  height: 720,
                  size: 2_500_000,
                  extmetadata: {
                    Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Mina">Mina</a>' },
                    LicenseShortName: { value: 'CC0' },
                  },
                }],
              },
              '5002': {
                pageid: 5002,
                title: 'File:Too_Large_Clip.webm',
                imageinfo: [{
                  url: 'https://upload.wikimedia.org/wikipedia/commons/c/cd/Too_Large_Clip.webm',
                  thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/c/cd/Too_Large_Clip.webm/640px.jpg',
                  mime: 'video/webm',
                  size: 40_000_000,
                  extmetadata: { LicenseShortName: { value: 'CC0' } },
                }],
              },
            },
          },
        }), { headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({
        query: {
          pages: {
            '5003': {
              pageid: 5003,
              title: 'File:Stone_Courtyard_Noon.jpg',
              imageinfo: [{
                url: 'https://upload.wikimedia.org/wikipedia/commons/1/12/Stone_Courtyard_Noon.jpg',
                thumburl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/12/Stone_Courtyard_Noon.jpg/640px-Stone_Courtyard_Noon.jpg',
                descriptionurl: 'https://commons.wikimedia.org/wiki/File:Stone_Courtyard_Noon.jpg',
                mime: 'image/jpeg',
                width: 1200,
                height: 900,
                size: 800_000,
                extmetadata: { Artist: { value: 'Public Domain Archive' }, LicenseShortName: { value: 'CC BY 4.0' } },
              }],
            },
          },
        },
      }), { headers: { 'content-type': 'application/json' } });
    }

    // Optional Pexels / Pixabay / Unsplash APIs
    if (u.hostname === 'api.pexels.com' && u.pathname.startsWith('/videos/')) {
      return new Response(JSON.stringify({
        videos: [{
          id: 3001,
          width: 1280,
          height: 720,
          url: 'https://www.pexels.com/video/rain-on-glass-3001/',
          image: 'https://images.pexels.com/videos/3001/free-video-3001.jpg',
          user: { name: 'Klara Motion' },
          video_files: [{ file_type: 'video/mp4', width: 1280, link: 'https://videos.pexels.com/video-files/3001/3001-hd.mp4' }],
        }],
      }), { headers: { 'content-type': 'application/json' } });
    }
    if (u.hostname === 'api.pexels.com') {
      return new Response(JSON.stringify({
        photos: [{
          id: 3002,
          width: 1200,
          height: 1600,
          alt: 'Warm Terracotta Wall',
          photographer: 'Lukas Frame',
          url: 'https://www.pexels.com/photo/warm-terracotta-3002/',
          avg_color: '#c85a32',
          src: { medium: 'https://images.pexels.com/photos/3002/med.jpg', large2x: 'https://images.pexels.com/photos/3002/large.jpg' },
        }],
      }), { headers: { 'content-type': 'application/json' } });
    }
    if (u.hostname === 'api.unsplash.com') {
      return new Response(JSON.stringify({
        results: [{
          id: 'unspl123',
          width: 1080,
          height: 1350,
          alt_description: 'Morning Shadows on Concrete',
          color: '#d9c6b0',
          user: { name: 'Sora Sato' },
          links: { html: 'https://unsplash.com/photos/unspl123' },
          urls: { small: 'https://images.unsplash.com/photo-123?w=400', regular: 'https://images.unsplash.com/photo-123?w=1080' },
        }],
      }), { headers: { 'content-type': 'application/json' } });
    }
    if (u.hostname === 'pixabay.com') {
      if (u.pathname.includes('/videos/')) {
        return new Response(JSON.stringify({
          hits: [{
            id: 4001,
            user: 'WaveMaker',
            tags: 'sea, wave, slow',
            pageURL: 'https://pixabay.com/videos/wave-4001/',
            videos: { medium: { url: 'https://cdn.pixabay.com/video/4001.mp4', thumbnail: 'https://cdn.pixabay.com/thumb/4001.jpg', width: 1280, height: 720 } },
          }],
        }), { headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({
        hits: [{
          id: 4002,
          user: 'ClayArtist',
          tags: 'ceramic, bowl, studio',
          pageURL: 'https://pixabay.com/photos/ceramic-4002/',
          webformatURL: 'https://cdn.pixabay.com/photo/4002_640.jpg',
          largeImageURL: 'https://cdn.pixabay.com/photo/4002_1280.jpg',
          imageWidth: 1280,
          imageHeight: 960,
        }],
      }), { headers: { 'content-type': 'application/json' } });
    }

    // Media hosts for /api/discover/media proxy
    if (DISCOVER_MEDIA_HOSTS.has(u.hostname)) {
      if (u.pathname.endsWith('.webm')) {
        return new Response(WEBM, { status: 200, headers: { 'content-type': 'video/webm' } });
      }
      if (u.pathname.endsWith('.svg')) {
        return new Response('<svg/>', { status: 200, headers: { 'content-type': 'image/svg+xml' } });
      }
      return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
    }

    return new Response('Not found', { status: 404 });
  }) as typeof fetch;

  return { asked, fetcher };
}

function makeApp(mockOpts: Parameters<typeof mockDiscoveryFetch>[0] = {}, envVars: Partial<Env> = {}, opts: Options = {}) {
  const env = { ...localEnv(schema), ...envVars };
  const mock = mockDiscoveryFetch(mockOpts);
  const app = createApp(env, { log: () => {}, fetch: mock.fetcher, ...opts });
  const call = (method: string, url: string, headers: Record<string, string> = {}, body?: unknown) =>
    app(new Request('https://ghast.test' + url, {
      method,
      headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }));
  const join = async (handle: string) =>
    ((await (await call('POST', '/api/signup', {}, { handle, email: `${handle}@example.com`, password: 'correct horse' })).json()) as any).token as string;
  return { app, env, call, join, ...mock };
}

describe('Zero-GPU CIELAB colour & similarity engine', () => {
  it('normalizes hex colours and converts HSL to hex cleanly', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(normalizeHex('1f2b38')).toBe('#1f2b38');
    expect(normalizeHex('not-a-hex')).toBeNull();
    expect(hslToHex(0, 100, 50)).toBe('#ff0000');
    expect(hslToHex(120, 100, 50)).toBe('#00ff00');
    expect(hslToHex(240, 100, 50)).toBe('#0000ff');
  });

  it('computes accurate CIELAB coordinates and perceptual ΔE distances', () => {
    const black = hexToLab('#000000');
    const white = hexToLab('#ffffff');
    expect(black[0]).toBeCloseTo(0, 1);
    expect(white[0]).toBeCloseTo(100, 1);
    expect(deltaE(black, black)).toBe(0);
    expect(deltaE(black, white)).toBeCloseTo(100, 1);

    const red = hexToLab('#c62e23');
    const warmTerracotta = hexToLab('#d95436');
    const deepBlue = hexToLab('#264c7d');
    expect(deltaE(red, warmTerracotta)).toBeLessThan(deltaE(red, deepBlue));
    expect(paletteDistance(['#264c7d', '#c62e23'], red)).toBeLessThan(5);
  });

  it('ranks visually & thematically similar items higher than unrelated ones', () => {
    expect(jaccardTags(['Light', 'Shadow', 'Dusk'], ['shadow', 'dusk', 'rain'])).toBeCloseTo(0.5, 4);
    const wave = BUILTIN_CATALOG.find(i => i.id === 'disc-print-great-wave')!;
    const snowShrine = BUILTIN_CATALOG.find(i => i.id === 'disc-print-snow-shrine')!;
    const toastRack = BUILTIN_CATALOG.find(i => i.id === 'disc-objects-dresser-toast')!;
    expect(similarityScore(wave, snowShrine)).toBeGreaterThan(similarityScore(wave, toastRack));
  });
});

describe('8 Curated Staff Gardens & Day-1 Built-In Catalog', () => {
  it('ships all 8 Staff Gardens with complete metadata and verified Day-1 works', async () => {
    const expectedHandles = ['light', 'architecture', 'film', 'print', 'interiors', 'objects', 'nature', 'type'];
    expect(STAFF_GARDENS.map(g => g.handle)).toEqual(expectedHandles);
    expect(BUILTIN_CATALOG.length).toBeGreaterThanOrEqual(48);

    // Every garden has >= 7 curated works, every work carries 3-hex palette, tags, dimensions, and proxied URLs
    for (const handle of expectedHandles) {
      const items = BUILTIN_CATALOG.filter(i => i.garden === handle);
      expect(items.length, handle).toBeGreaterThanOrEqual(7);
      for (const item of items) {
        expect(item.palette).toHaveLength(3);
        expect(item.palette.every(h => /^#[0-9a-f]{6}$/.test(h))).toBe(true);
        expect(item.tags.length).toBeGreaterThanOrEqual(3);
        expect(item.width).toBeGreaterThan(0);
        expect(item.height).toBeGreaterThan(0);
        expect(item.sourceUrl).toMatch(/^https:\/\//);
        expect(item.thumbUrl).toMatch(/^(\/api\/discover\/media\?u=|\/app\/example\/)/);
        expect(item.mediaUrl).toMatch(/^(\/api\/discover\/media\?u=|\/app\/example\/)/);
        if (handle === 'film') {
          expect(item.kind).toBe('video');
          expect(item.posterUrl).toMatch(/^(\/api\/discover\/media\?u=|\/app\/example\/)/);
        }
      }
    }

    // Default GET /api/discover works offline with 0 external fetches and returns balanced cross-garden items
    const w = makeApp();
    const res = await w.call('GET', '/api/discover');
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.gardens.map((g: any) => g.handle)).toEqual(expectedHandles);
    for (const g of data.gardens) {
      expect(g.covers, g.handle).toHaveLength(3);
      for (const c of g.covers) {
        expect(c.thumbUrl).toMatch(/^(\/api\/discover\/media\?u=|\/app\/example\/)/);
        expect(typeof c.title).toBe('string');
        expect(c.title.length).toBeGreaterThan(0);
        expect(c.palette).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
    expect(data.items.length).toBe(36);
    expect(new Set(data.items.map((i: any) => i.garden)).size).toBe(8);
    expect(data.arenaChannels).toEqual([]);
    expect(w.asked).toEqual([]);
  });

  it('filters by garden, source=gardens, colour hex (CIELAB ΔE), and similar=<id>', async () => {
    const w = makeApp();

    // source=gardens stays strictly local (zero upstream fetches)
    const gRes = await w.call('GET', '/api/discover?garden=film&source=gardens');
    const gData = (await gRes.json()) as any;
    expect(gData.items.length).toBeGreaterThanOrEqual(7);
    expect(gData.items.every((i: any) => i.garden === 'film' && i.kind === 'video')).toBe(true);
    expect(w.asked).toEqual([]);

    // Colour Loupe CIELAB filtering & sorting
    const redRes = await w.call('GET', '/api/discover?color=%23c62e23&source=gardens&limit=10');
    const redData = (await redRes.json()) as any;
    expect(redData.items.length).toBeGreaterThan(0);
    const targetLab = hexToLab('#c62e23');
    const dists = redData.items.map((i: any) => paletteDistance(i.palette, targetLab));
    for (let i = 1; i < dists.length; i++) {
      expect(dists[i]).toBeGreaterThanOrEqual(dists[i - 1] - 0.001);
    }
    expect(redData.items[0].id).toBe('disc-type-red-wedge');

    // Visual/chromatic similarity across all 8 gardens
    const simRes = await w.call('GET', '/api/discover?similar=disc-print-great-wave&limit=12');
    const simData = (await simRes.json()) as any;
    expect(simData.items).toHaveLength(12);
    expect(simData.items.some((i: any) => i.id === 'disc-print-great-wave')).toBe(false);
    // Top matches should share woodblock/print/blue/water DNA
    expect(simData.items.slice(0, 5).some((i: any) => i.garden === 'print')).toBe(true);
  });
});

describe('Live Multi-Source Federated Discovery & Are.na v2 Search Pass-Through', () => {
  it('federates AIC CC0 (with HSL colour), Cleveland CC0, Are.na blocks & channels, and Wikimedia in parallel', async () => {
    const w = makeApp();
    const res = await w.call('GET', '/api/discover?q=brutalist+courtyard&limit=40');
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;

    // AIC work parsed with HSL->hex palette and proxied via /api/discover/media
    const articItem = data.items.find((i: any) => i.source === 'artic');
    expect(articItem).toBeDefined();
    expect(articItem.sourceLabel).toBe('Art Institute');
    expect(articItem.palette).toEqual([hslToHex(215, 65, 42)]);
    expect(articItem.thumbUrl).toContain('/api/discover/media?u=');
    // Invalid UUID work must not be included
    expect(data.items.some((i: any) => i.id === 'disc-artic-90002')).toBe(false);

    // Cleveland Museum CC0 parsed cleanly
    const cmaItem = data.items.find((i: any) => i.source === 'cleveland');
    expect(cmaItem).toBeDefined();
    expect(cmaItem.sourceLabel).toBe('Cleveland Museum');
    expect(cmaItem.creator).toBe('French Workshop');

    // Live Are.na public blocks routed through /api/discover/media?u=... (works logged-out & edge-cached)
    const arenaItem = data.items.find((i: any) => i.source === 'arena');
    expect(arenaItem).toBeDefined();
    expect(arenaItem.sourceLabel).toBe('Are.na');
    expect(arenaItem.sourceUrl).toBe('https://www.are.na/block/77001');
    expect(arenaItem.thumbUrl).toBe('/api/discover/media?u=' + encodeURIComponent('https://images.are.na/stairwell-display.jpg'));
    expect(data.items.some((i: any) => i.id === 'disc-arena-77002')).toBe(false);

    expect(data.arenaChannels).toEqual([
      {
        slug: 'brutalist-concrete',
        title: 'Brutalist Concrete',
        author: 'Studio A',
        length: 48,
        url: 'https://www.are.na/studio-a/brutalist-concrete',
      },
    ]);

    // Wikimedia Commons image normalized from thumb.wikimedia.org -> upload.wikimedia.org
    const wmItem = data.items.find((i: any) => i.source === 'wikimedia');
    expect(wmItem).toBeDefined();
    expect(decodeURIComponent(wmItem.thumbUrl)).toContain('https://upload.wikimedia.org/');
    expect(wmItem.thumbUrl).not.toContain('thumb.wikimedia.org');

    // Verify Are.na was never persisted into D1 discovery_items
    const dbRows = (await w.env.DB.prepare("SELECT * FROM discovery_items WHERE source = 'arena'").all()).results;
    expect(dbRows).toEqual([]);
  });

  it('federates Wikimedia short WebM clips when source=film and blends optional Pexels/Pixabay/Unsplash keys when configured', async () => {
    const w = makeApp({}, { PEXELS_API_KEY: 'px-key', PIXABAY_API_KEY: 'pb-key', UNSPLASH_ACCESS_KEY: 'un-key' });

    const filmRes = await w.call('GET', '/api/discover?source=film&q=fog+waves');
    const filmData = (await filmRes.json()) as any;
    expect(filmData.items.every((i: any) => i.kind === 'video')).toBe(true);
    expect(filmData.items.some((i: any) => i.source === 'wikimedia' && i.id === 'disc-wm-5001')).toBe(true);
    // Oversize >25MB Wikimedia clip filtered out
    expect(filmData.items.some((i: any) => i.id === 'disc-wm-5002')).toBe(false);
    expect(filmData.items.some((i: any) => i.source === 'pexels' && i.kind === 'video')).toBe(true);
    expect(filmData.items.some((i: any) => i.source === 'pixabay' && i.kind === 'video')).toBe(true);

    const allRes = await w.call('GET', '/api/discover?q=terracotta');
    const allData = (await allRes.json()) as any;
    expect(allData.items.some((i: any) => i.source === 'pexels' && i.palette[0] === '#c85a32')).toBe(true);
    expect(allData.items.some((i: any) => i.source === 'unsplash' && i.palette[0] === '#d9c6b0')).toBe(true);
    expect(allData.items.some((i: any) => i.source === 'pixabay')).toBe(true);
  });

  it('degrades gracefully when one or more upstream APIs fail or return non-JSON', async () => {
    const w = makeApp({
      failHosts: new Set(['api.artic.edu', 'commons.wikimedia.org']),
      htmlHosts: new Set(['api.are.na']),
    });
    const res = await w.call('GET', '/api/discover?q=stone');
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    // Still returns Staff Garden matches + Cleveland Museum work despite 3 failed upstreams
    expect(data.items.some((i: any) => i.source === 'cleveland')).toBe(true);
    expect(data.items.some((i: any) => i.source === 'staff')).toBe(true);
  });

  it('exposes read-only Are.na v2 search pass-through routes in arena.ts', async () => {
    const at = (p: string) => {
      const u = new URL('https://ghast.test/api/arena/' + p);
      return arenaTarget(u.pathname.split('/').filter(Boolean).slice(2).map(decodeURIComponent), u);
    };
    expect(at('v2/search/channels?q=brutalism&per=6&page=2')).toEqual({
      kind: 'api',
      to: 'https://api.are.na/v2/search/channels?q=brutalism&per=6&page=2',
    });
    expect(at('v2/search/blocks?q=ceramic+vessel')).toEqual({
      kind: 'api',
      to: 'https://api.are.na/v2/search/blocks?q=ceramic%20vessel&per=12&page=1',
    });
    // Still rejects invalid v2 endpoints and malformed params
    for (const bad of ['v2/channels/foo', 'v2/search/users?q=a', 'v2/search/channels', 'v2/search/channels?q=a&per=99', 'v2/search/blocks?q=a&page=0']) {
      expect(at(bad), bad).toBeNull();
    }

    const w = makeApp();
    // Requires sign-in
    expect((await w.call('GET', '/api/arena/v2/search/channels?q=brutalism')).status).toBe(401);
    const token = await w.join('mira');
    expect((await w.call('POST', '/api/arena/v2/search/channels?q=brutalism', { authorization: `Bearer ${token}` })).status).toBe(405);
    const ch = await w.call('GET', '/api/arena/v2/search/channels?q=brutalism&per=6', { authorization: `Bearer ${token}` });
    expect(ch.status).toBe(200);
    expect(((await ch.json()) as any).channels[0].slug).toBe('brutalist-concrete');
    const bl = await w.call('GET', '/api/arena/v2/search/blocks?q=brutalism', { authorization: `Bearer ${token}` });
    expect(bl.status).toBe(200);
    expect(((await bl.json()) as any).blocks[0].id).toBe(77001);
  });
});

describe('Zero-SSRF Media Proxy (/api/discover/media)', () => {
  it('strictly allowlists only the 9 approved HTTPS media hosts and sets sandbox/cache headers', async () => {
    for (const host of DISCOVER_MEDIA_HOSTS) {
      expect(discoverMediaTarget(`https://${host}/path/to/item.jpg`)).toBe(`https://${host}/path/to/item.jpg`);
    }
    for (const bad of [
      '',
      'not-a-url',
      'http://www.artic.edu/iiif/2/a.jpg',
      'https://evil.example/a.jpg',
      'https://www.artic.edu.evil.example/a.jpg',
      'https://127.0.0.1/a.jpg',
      'https://169.254.169.254/latest/meta-data/',
      'https://www.artic.edu:8443/a.jpg',
      'https://user:pass@www.artic.edu/a.jpg',
      'file:///etc/passwd',
      'data:image/png;base64,AAAA',
    ]) {
      expect(discoverMediaTarget(bad), bad).toBeNull();
    }

    const w = makeApp();
    const okImg = await w.call('GET', '/api/discover/media?u=' + encodeURIComponent('https://www.artic.edu/iiif/2/abc/full/400,/0/default.jpg'));
    expect(okImg.status).toBe(200);
    expect(okImg.headers.get('content-type')).toBe('image/png');
    expect(okImg.headers.get('cache-control')).toBe('public, max-age=86400');
    expect(okImg.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
    expect(new Uint8Array(await okImg.arrayBuffer())).toEqual(PNG);

    const okVid = await w.call('GET', '/api/discover/media?u=' + encodeURIComponent('https://upload.wikimedia.org/wikipedia/commons/clip.webm'));
    expect(okVid.status).toBe(200);
    expect(okVid.headers.get('content-type')).toBe('video/webm');
    expect(new Uint8Array(await okVid.arrayBuffer())).toEqual(WEBM);

    // Rejects bad host, POST, SVG content-type
    expect((await w.call('GET', '/api/discover/media?u=' + encodeURIComponent('https://evil.example/a.png'))).status).toBe(400);
    expect((await w.call('POST', '/api/discover/media?u=' + encodeURIComponent('https://www.artic.edu/a.png'))).status).toBe(405);
    expect((await w.call('GET', '/api/discover/media?u=' + encodeURIComponent('https://upload.wikimedia.org/evil.svg'))).status).toBe(415);
  });

  it('rejects upstream redirects and oversize (>25MB) payloads', async () => {
    const redir = makeApp({ redirectHosts: new Set(['www.artic.edu']) });
    const r1 = await redir.call('GET', '/api/discover/media?u=' + encodeURIComponent('https://www.artic.edu/iiif/2/x.jpg'));
    expect(r1.status).toBe(502);

    const huge = makeApp({ oversizeHosts: new Set(['images.pexels.com']) });
    const r2 = await huge.call('GET', '/api/discover/media?u=' + encodeURIComponent('https://images.pexels.com/photos/1/huge.png'));
    expect(r2.status).toBe(413);
  });
});

describe('D1 discovery_items blending & ingest CLI compatibility', () => {
  it('blends ingested D1 discovery_items seamlessly into /api/discover, garden counts, and colour matching', async () => {
    const w = makeApp();
    await w.env.DB.prepare(DISCOVERY_TABLE_SQL).run();
    await w.env.DB.prepare(`
      INSERT INTO discovery_items
        (id, title, creator, source, source_label, source_url, kind, thumb_url, media_url, poster_url, width, height, palette, tags, garden, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      'disc-d1-cobalt-01',
      'Cobalt Glass Vessel in Sunlight',
      'Studio Ingest',
      'pexels',
      'Pexels',
      'https://www.pexels.com/photo/999/',
      'image',
      'https://images.pexels.com/photos/999/med.jpg',
      'https://images.pexels.com/photos/999/full.jpg',
      '',
      1000,
      1400,
      JSON.stringify(['#0047ab', '#e8dfd5', '#1d2430']),
      JSON.stringify(['objects', 'cobalt', 'glass', 'vessel']),
      'objects',
      '2026-12-10T12:00:00Z',
    ).run();

    const res = await w.call('GET', '/api/discover?garden=objects&source=gardens&color=%230047ab');
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    const objectsGarden = data.gardens.find((g: any) => g.handle === 'objects');
    expect(objectsGarden.count).toBe(BUILTIN_CATALOG.filter(i => i.garden === 'objects').length + 1);
    expect(data.items[0].id).toBe('disc-d1-cobalt-01');
    // Raw upstream URL stored in D1 is automatically wrapped in Zero-SSRF proxy
    expect(data.items[0].thumbUrl).toBe('/api/discover/media?u=' + encodeURIComponent('https://images.pexels.com/photos/999/med.jpg'));
  });

  it('ships v4 curated catalog with strictly >=720p modern items, zero Met/AI seeds, and balanced gardens', () => {
    expect(DISCOVERY_SEED_VERSION).toBe('v4');
    expect(CURATED_D1_SEEDS.length).toBeGreaterThanOrEqual(550);

    const gardenCounts = new Map<number, number>();
    for (const seed of CURATED_D1_SEEDS) {
      const [id, gIdx, title, , srcCode, , thumbRel, , width, height, p0, p1, p2, tagsCsv] = seed;
      // Zero archival Met scans
      expect(srcCode, id).not.toBe(2);
      expect(id.startsWith('disc-met-'), id).toBe(false);
      // Zero AI-generated Sora/OpenAI clips
      expect(/\b(openai|sora|midjourney|dall[\s-]?e|stable diffusion)\b/i.test(`${title} ${thumbRel}`), id).toBe(false);
      // Strict >=720p short-side resolution guarantee & zero 500px Wikimedia thumbnails
      expect(Math.min(width, height), `${id} (${width}x${height})`).toBeGreaterThanOrEqual(720);
      expect(thumbRel.includes('/500px-'), `${id} uses 500px thumb`).toBe(false);
      // Valid 3-hex perceptual palette & tags
      expect([p0, p1, p2].every(h => /^#[0-9a-f]{6}$/i.test(h)), id).toBe(true);
      expect(title.trim().length, id).toBeGreaterThanOrEqual(3);
      expect(tagsCsv.length, id).toBeGreaterThan(0);
      gardenCounts.set(gIdx, (gardenCounts.get(gIdx) ?? 0) + 1);
    }

    // All 8 gardens evenly represented, with interiors >= 50 and light >= 60 (including built-ins)
    const handles = ['light', 'architecture', 'film', 'print', 'interiors', 'objects', 'nature', 'type'] as const;
    for (let i = 0; i < handles.length; i++) {
      const handle = handles[i];
      const d1Count = gardenCounts.get(i) ?? 0;
      const builtInCount = BUILTIN_CATALOG.filter(item => item.garden === handle).length;
      const total = d1Count + builtInCount;
      expect(total, `@${handle} total`).toBeGreaterThanOrEqual(50);
      if (handle === 'light') expect(total, '@light total').toBeGreaterThanOrEqual(60);
      if (handle === 'interiors') expect(total, '@interiors total').toBeGreaterThanOrEqual(50);
    }
  });

  it('auto-upgrades v3 D1 discovery_items (~380-460 rows) to v4 cleanly while preserving custom operator rows', async () => {
    const w = makeApp();
    await w.env.DB.prepare(DISCOVERY_TABLE_SQL).run();
    await w.env.DB.prepare('CREATE TABLE IF NOT EXISTS discovery_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)').run();
    await w.env.DB.prepare("INSERT OR REPLACE INTO discovery_meta (k, v) VALUES ('seed_version', 'v3')").run();

    // Insert 320 stale v3 rows (mix of disc-met-* and disc-wm-*) plus 1 custom operator row
    const stmts = [];
    for (let i = 0; i < 320; i++) {
      const isMet = i % 3 === 0;
      stmts.push(
        w.env.DB.prepare(`
          INSERT INTO discovery_items
            (id, title, creator, source, source_label, source_url, kind, thumb_url, media_url, poster_url, width, height, palette, tags, garden, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          isMet ? `disc-met-stale-${i}` : `disc-wm-stale-${i}`,
          `Stale Item ${i}`,
          'Archive',
          isMet ? 'met' : 'wikimedia',
          isMet ? 'The Met' : 'Wikimedia',
          'https://commons.wikimedia.org/wiki/File:Stale.jpg',
          'image',
          'https://upload.wikimedia.org/wikipedia/commons/stale.jpg',
          'https://upload.wikimedia.org/wikipedia/commons/stale.jpg',
          '',
          600,
          450,
          '["#111111","#222222","#333333"]',
          '["light"]',
          'light',
          '2026-01-01T00:00:00Z',
        ),
      );
    }
    stmts.push(
      w.env.DB.prepare(`
        INSERT INTO discovery_items
          (id, title, creator, source, source_label, source_url, kind, thumb_url, media_url, poster_url, width, height, palette, tags, garden, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        'disc-custom-operator-1',
        'Custom Operator Print',
        'Operator',
        'pexels',
        'Pexels',
        'https://www.pexels.com/photo/1/',
        'image',
        'https://images.pexels.com/photos/1/med.jpg',
        'https://images.pexels.com/photos/1/full.jpg',
        '',
        1200,
        1600,
        '["#112233","#445566","#778899"]',
        '["print","custom"]',
        'print',
        '2026-12-11T00:00:00Z',
      ),
    );
    await w.env.DB.batch(stmts);

    const res = await w.call('GET', '/api/discover?garden=interiors&source=gardens&limit=20');
    expect(res.status).toBe(200);

    const meta = await w.env.DB.prepare("SELECT v FROM discovery_meta WHERE k = 'seed_version'").first<{ v: string }>();
    expect(meta?.v).toBe('v4');
    const metLeft = await w.env.DB.prepare("SELECT COUNT(*) AS n FROM discovery_items WHERE id LIKE 'disc-met-%'").first<{ n: number }>();
    expect(Number(metLeft?.n ?? 0)).toBe(0);
    const staleLeft = await w.env.DB.prepare("SELECT COUNT(*) AS n FROM discovery_items WHERE id LIKE 'disc-wm-stale-%'").first<{ n: number }>();
    expect(Number(staleLeft?.n ?? 0)).toBe(0);
    const customRow = await w.env.DB.prepare("SELECT id FROM discovery_items WHERE id = 'disc-custom-operator-1'").first<{ id: string }>();
    expect(customRow?.id).toBe('disc-custom-operator-1');
    const totalNow = await w.env.DB.prepare('SELECT COUNT(*) AS n FROM discovery_items').first<{ n: number }>();
    expect(Number(totalNow?.n ?? 0)).toBe(CURATED_D1_SEEDS.length + 1);
  });
});

describe('Cloudflare Vectorize + Workers AI visual similarity hooks', () => {
  it('blends Vectorize nearest visual embedding neighbors with CIELAB similarity when bound', async () => {
    const env = localEnv(schema);
    const mock = mockDiscoveryFetch();
    const calls: { ids?: string[]; topK?: number } = {};
    const discover = createDiscover({
      db: env.DB,
      hit: async () => {},
      fetch: mock.fetcher,
      userAgent: 'GhastTest',
      vectorize: {
        getByIds: async (ids) => {
          calls.ids = ids;
          return [{ id: ids[0], values: [0.1, 0.2, 0.3, 0.4] }];
        },
        query: async (_vec, opts) => {
          calls.topK = opts?.topK;
          return {
            matches: [
              { id: 'disc-studio-dresser-rack', score: 0.98 },
              { id: 'disc-print-snow-shrine', score: 0.89 },
            ],
          };
        },
      },
      ai: {
        run: async () => ({ data: [[0.1, 0.2, 0.3, 0.4]] }),
      },
    });

    const url = new URL('https://ghast.test/api/discover?similar=disc-print-great-wave&limit=8');
    const res = await discover(new Request(url), [], url);
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(calls.ids).toEqual(['disc-print-great-wave']);
    expect(calls.topK).toBeGreaterThanOrEqual(48);
    expect(data.items).toHaveLength(8);
    // Vectorize top embedding neighbors rise to the top 2 even across gardens
    expect(data.items.slice(0, 2).map((i: any) => i.id)).toEqual(
      expect.arrayContaining(['disc-studio-dresser-rack', 'disc-print-snow-shrine']),
    );
  });

  it('degrades seamlessly to CIELAB + compositional similarity when Vectorize throws or is unbound', async () => {
    const envUnbound = localEnv(schema);
    const envBroken = localEnv(schema);
    const mock = mockDiscoveryFetch();

    const unbound = createDiscover({
      db: envUnbound.DB,
      hit: async () => {},
      fetch: mock.fetcher,
      userAgent: 'GhastTest',
    });
    const broken = createDiscover({
      db: envBroken.DB,
      hit: async () => {},
      fetch: mock.fetcher,
      userAgent: 'GhastTest',
      vectorize: {
        getByIds: async () => {
          throw new Error('Vectorize transient outage');
        },
        query: async () => {
          throw new Error('Vectorize transient outage');
        },
      },
    });

    const url = new URL('https://ghast.test/api/discover?similar=disc-print-great-wave&limit=10');
    const rUnbound = await unbound(new Request(url), [], url);
    const rBroken = await broken(new Request(url), [], url);
    expect(rUnbound.status).toBe(200);
    expect(rBroken.status).toBe(200);

    const dUnbound = (await rUnbound.json()) as any;
    const dBroken = (await rBroken.json()) as any;
    expect(dBroken.items.map((i: any) => i.id)).toEqual(dUnbound.items.map((i: any) => i.id));
    expect(dBroken.items.some((i: any) => i.id === 'disc-print-great-wave')).toBe(false);
  });
});

