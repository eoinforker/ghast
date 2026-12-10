import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readPictureNote, writePictureNote } from '../src/core/picmeta';
import { fixInstagramText, parseInstagramArchive, parsePinterestExport } from '../src/core/importers';
import { importChannel, planBlock } from '../src/core/arena';
import { buildYearInReview, yearReviewHTML } from '../src/core/rewards';
import { PRICING_WORDS, STORAGE_PRICE } from '../src/core/plans';
import { Entry, newEntry } from '../src/core/types';
import { createApp, videoType } from '../service/src/app';
import { localEnv } from '../service/src/local';
import { thumb } from '../service/src/pages';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');

/** Minimal valid 1x1 transparent PNG bytes. */
const MINI_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00,
  0x1f, 0x15, 0xc4, 0x89,
  0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54,
  0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01,
  0x0d, 0x0a, 0x2d, 0xb4,
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

/** Minimal valid JPEG bytes (SOI + APP0 + EOI). */
const MINI_JPEG = new Uint8Array([
  0xff, 0xd8,
  0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  0xff, 0xd9,
]);

describe('Wave 3: Picture metadata notes (PNG & JPEG)', () => {
  it('round-trips UTF-8 why notes inside PNG iTXt chunks without corrupting signature', () => {
    const note = 'Warm cream paper with deep forest green — keep generous margins.';
    const out = writePictureNote(MINI_PNG, note);
    expect(out[0]).toBe(0x89);
    expect(out[1]).toBe(0x50);
    expect(readPictureNote(out)).toBe(note);
    // Replacing an existing note does not duplicate it
    const updated = writePictureNote(out, 'Updated framing note');
    expect(readPictureNote(updated)).toBe('Updated framing note');
  });

  it('round-trips UTF-8 why notes inside JPEG COM segments', () => {
    const note = 'Shot on Portra 400 in Lisbon — colour reference for autumn.';
    const out = writePictureNote(MINI_JPEG, note);
    expect(out[0]).toBe(0xff);
    expect(out[1]).toBe(0xd8);
    expect(readPictureNote(out)).toBe(note);
  });
});

describe('Wave 3: Instagram & Pinterest switchers', () => {
  it('fixes Meta UTF-8-as-Latin-1 mojibake and parses Instagram posts & saved collections', () => {
    expect(fixInstagramText('Warm cream â\u0080\u0094 film grain')).toBe('Warm cream — film grain');
    const postsJson = JSON.stringify([
      {
        title: 'Field notes â\u0080\u0094 Lisbon',
        creation_timestamp: 1735689600,
        media: [{ uri: 'media/posts/202501/photo1.jpg', title: 'Sun on tiled wall' }],
      },
    ]);
    const items = parseInstagramArchive(postsJson);
    expect(items.length).toBe(1);
    expect(items[0].why).toContain('Field notes — Lisbon');
    expect(items[0].folder).toBe('Instagram');

    const savedJson = JSON.stringify({
      saved_saved_collections: [
        {
          title: 'Type & Posters',
          string_map_data: {
            Name: { value: 'Swiss grid poster', href: 'https://www.instagram.com/p/C8abc123/', timestamp: 1735776000 },
          },
        },
      ],
    });
    const saved = parseInstagramArchive(savedJson);
    expect(saved.length).toBe(1);
    expect(saved[0].folder).toBe('Type & Posters');
    expect(saved[0].url).toBe('https://www.instagram.com/p/C8abc123/');
  });

  it('parses Pinterest JSON and CSV exports with board grouping and notes as whys', () => {
    const pinJson = JSON.stringify([
      { title: 'Editorial spread', description: 'Tight leading on display serif', link: 'https://www.pinterest.com/pin/12345/', board: 'Editorial' },
    ]);
    const fromJson = parsePinterestExport(pinJson);
    expect(fromJson.length).toBe(1);
    expect(fromJson[0].folder).toBe('Editorial');
    expect(fromJson[0].why).toBe('Tight leading on display serif');

    const pinCsv = 'Title,URL,Board,Note\nCeramic vase,https://example.com/vase,Ceramics,Matte glaze texture\n';
    const fromCsv = parsePinterestExport(pinCsv);
    expect(fromCsv.length).toBe(1);
    expect(fromCsv[0].folder).toBe('Ceramics');
    expect(fromCsv[0].why).toBe('Matte glaze texture');
  });
});

describe('Wave 3: Are.na descriptions as whys & named skipped list', () => {
  it('imports Are.na block description into rationale when descriptionsAsWhy is enabled', () => {
    const p = planBlock({ id: 42, type: 'Image', title: 'Poster', description: 'Asymmetric Swiss grid', image: { src: 'https://img.example/a.jpg' } }, 'Posters', 'posters', true);
    expect('entry' in p).toBe(true);
    if ('entry' in p) expect(p.entry.rationale).toBe('Asymmetric Swiss grid');
    const pOff = planBlock({ id: 43, type: 'Image', title: 'Poster', description: 'Asymmetric Swiss grid', image: { src: 'https://img.example/a.jpg' } }, 'Posters', 'posters', false);
    expect('entry' in pOff).toBe(true);
    if ('entry' in pOff) {
      expect(pOff.entry.rationale).toBe('');
      expect(pOff.entry.body).toBe('Asymmetric Swiss grid');
    }
  });

  it('returns named skipped items with reasons in importChannel summary', async () => {
    let callIdx = 0;
    const res = await importChannel({ channel: 'sheepy', into: 'Sheepy', pause: 0 }, {
      get: async () => {
        callIdx++;
        if (callIdx === 1) {
          return new Response(JSON.stringify({ title: 'Sheepy', slug: 'sheepy', counts: { contents: 2 } }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        return new Response(JSON.stringify({
          data: [
            { id: 1, type: 'Text', title: 'Good note', content: 'A real note' },
            { id: 2, type: 'Channel', title: 'Nested subchannel', slug: 'sub' },
          ],
          meta: { has_more_pages: false, total_count: 2 },
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      },
      picture: async () => null,
      have: () => new Map(),
      names: () => [],
      project: () => {},
      add: () => {},
    });
    expect('error' in res).toBe(false);
    if (!('error' in res)) {
      expect(res.added).toBe(1);
      expect(res.skipped?.length).toBe(1);
      expect(res.skipped?.[0].title).toBe('Nested subchannel');
      expect(res.skipped?.[0].reason).toBe('channel');
    }
  });
});

describe('Wave 3: Year in Review & Published Storage Price', () => {
  it('builds a Year in Review with stats, top collections, colour palette, and standalone HTML poster', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    const mk = (proj: string, isoDate: string, why: string, colours: string[]): Entry => {
      const e = newEntry('capture', proj, new Date(isoDate));
      e.title = `Study in ${proj}`;
      e.rationale = why;
      e.colours = colours;
      return e;
    };
    const entries = [
      mk('Brand', '2026-02-14T10:00:00Z', 'Deep forest ink anchors the whole system', ['#0c7a57', '#fbfbf9']),
      mk('Brand', '2026-06-20T10:00:00Z', 'Wide margins keep the grid calm', ['#0c7a57']),
      mk('Garden', '2026-10-03T10:00:00Z', 'Warm paper tone for long notes', ['#f4f4f1']),
    ];
    const rev = buildYearInReview(entries, 2026, now);
    expect(rev).not.toBeNull();
    expect(rev!.kept).toBe(3);
    expect(rev!.whys).toBe(3);
    expect(rev!.projects[0]).toEqual({ name: 'Brand', count: 2, whys: 2 });
    expect(rev!.palette[0]).toBe('#0c7a57');
    const html = yearReviewHTML(rev!, { author: 'Wren' });
    expect(html).toContain('My 2026');
    expect(html).toContain('#0c7a57');
    expect(html).toContain('Deep forest ink anchors the whole system');
  });

  it('publishes explicit per-GB at-cost storage price while keeping teams free preview intact', () => {
    expect(STORAGE_PRICE.freeGB).toBe(10);
    expect(STORAGE_PRICE.perGBUsd).toBe(0.05);
    expect(STORAGE_PRICE.label).toBe('$0.05 / GB / month');
    expect(PRICING_WORDS.teams).toMatch(/nothing is charged/);
  });
});

describe('Wave 3: Public Garden sequences, video sniffing & GET /api/standards', () => {
  it('sniffs MP4 and WebM magic bytes and renders public sequences and videos in pages.ts', () => {
    const mp4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00]);
    expect(videoType(mp4)).toBe('video/mp4');
    expect(videoType(webm)).toBe('video/webm');
    expect(videoType(MINI_PNG)).toBeNull();

    const seqHtml = thumb({ file: 'a'.repeat(64), frames: ['a'.repeat(64), 'b'.repeat(64), 'c'.repeat(64)], title: 'Film roll', kind: 'capture', body: '', link: '' });
    expect(seqHtml).toContain('pub-seq');
    expect(seqHtml).toContain('3 frames');

    const vidHtml = thumb({ file: 'd'.repeat(64), mediaType: 'video/mp4', title: 'Motion loop', kind: 'recording', body: '', link: '' });
    expect(vidHtml).toContain('<video ');
    expect(vidHtml).toContain('playsinline');
  });

  it('serves structured Standards & W3C tokens from GET /api/standards for Figma plugin', async () => {
    const env = localEnv(schema);
    const app = createApp(env);

    const req = async (method: string, url: string, body?: unknown, token?: string) => {
      const headers: Record<string, string> = {};
      if (body !== undefined) headers['content-type'] = 'application/json';
      if (token) headers.authorization = `Bearer ${token}`;
      const res = await app(new Request(`https://ghast.test${url}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }));
      return { status: res.status, data: await res.json().catch(() => null) };
    };

    const up = await req('POST', '/api/signup', { handle: 'figmauser', email: 'figma@example.com', password: 'password123', name: 'Figma User' });
    expect(up.status).toBe(201);
    const token = up.data.token;

    const stamp = '0001760000000-dev1';
    const pushed = await req('POST', '/api/sync/push', {
      records: [
        { kind: 'project', id: 'p1', project: 'Meadowell', fields: { name: 'Meadowell' }, stamps: { name: stamp } },
        {
          kind: 'entry', id: 'e1', project: 'Meadowell',
          fields: {
            kind: 'capture', project: 'Meadowell', createdAt: '2026-10-01T10:00:00Z',
            title: 'Hero card', rationale: 'Keep #0c7a57 forest green for accents and generous whitespace.',
            imageFile: 'a.png', colours: ['#0c7a57'], status: 'chosen',
          },
          stamps: { kind: stamp, project: stamp, createdAt: stamp, title: stamp, rationale: stamp, imageFile: stamp, colours: stamp, status: stamp },
        },
        {
          kind: 'entry', id: 'e2', project: 'Meadowell',
          fields: {
            kind: 'capture', project: 'Meadowell', createdAt: '2026-10-02T10:00:00Z',
            title: 'Button bar', rationale: 'Forest green #0c7a57 again for primary buttons.',
            imageFile: 'b.png', colours: ['#0c7a57'], status: 'chosen',
          },
          stamps: { kind: stamp, project: stamp, createdAt: stamp, title: stamp, rationale: stamp, imageFile: stamp, colours: stamp, status: stamp },
        },
      ],
    }, token);
    expect(pushed.status).toBe(200);

    const std = await req('GET', '/api/standards?project=Meadowell', undefined, token);
    expect(std.status).toBe(200);
    expect(std.data.project).toBe('Meadowell');
    expect(std.data.palette.some((c: any) => c.hex === '#0c7a57')).toBe(true);
    expect(std.data.tokens).toBeTruthy();
  });
});
