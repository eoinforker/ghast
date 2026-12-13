import { describe, expect, it } from 'vitest';
import {
  BUILTIN_CATALOG,
  STAFF_GARDENS,
  findTastemakerProvenance,
  type ProvenanceGarden,
} from '../service/src/discover';
import { joinOgPNG, profileOgPNG, roomOgPNG } from '../service/src/og';
import {
  blockPage,
  joinPage,
  profilePage,
  roomPage,
  type CollabMember,
  type JoinPreview,
  type Site,
} from '../service/src/pages';
import type { BlockView, Profile, PublicBlock, PublicRoom } from '../service/src/app';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const HASH_C = 'c'.repeat(64);
const TOKEN = 'gcol_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';

const SITE: Site = {
  origin: 'https://ghast.test',
  home: 'https://ghast.example',
  fonts: true,
  card: true,
  icon: true,
  app: true,
};

function meta(html: string, name: string): string | undefined {
  const m = html.match(new RegExp(`<meta\\s+(?:property|name)="${name}"\\s+content="([^"]*)"`, 'i'));
  return m?.[1];
}

function assertZeroJsAndClean(html: string) {
  expect(html).not.toMatch(/<script/i);
  expect(html).not.toMatch(/<link\s+rel="stylesheet"/i);
  expect(html).not.toMatch(/\son[a-z]+=/i);
  expect(html).not.toMatch(/url\(["']?https?:/i);
  expect(html).not.toMatch(/<img[^>]+src="(?!\/files\/)/i);
  expect(html).not.toContain('—');
  expect(html).not.toContain('&mdash;');
  expect(html).not.toMatch(/border-top\s*:|border-bottom\s*:/i);
}

function parsePngHeader(bytes: Uint8Array) {
  expect(bytes.length).toBeGreaterThan(64);
  expect(Array.from(bytes.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrType = new TextDecoder().decode(bytes.slice(12, 16));
  expect(ihdrType).toBe('IHDR');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const bitDepth = bytes[24];
  const colorType = bytes[25];
  const tailType = new TextDecoder().decode(bytes.slice(bytes.length - 8, bytes.length - 4));
  expect(tailType).toBe('IEND');
  return { width, height, bitDepth, colorType };
}

describe('Zero-JS joinPage invite landing page', () => {
  const validPreview: JoinPreview = {
    token: TOKEN,
    valid: true,
    already: false,
    isOwner: false,
    room: {
      id: 'room-kyoto-1',
      handle: 'mira',
      name: 'Mira Sato',
      slug: 'kyoto-light',
      title: 'Kyoto Light',
      note: 'Rain-wet alleys and late window lamps.',
      count: 14,
      covers: [HASH_A, `/files/${HASH_B}`, 'https://evil.example/leak.jpg', HASH_C],
      collaboratorCount: 2,
      ownerPicture: HASH_A,
    },
  };

  it('renders signed-out invite with cover triptych, owner info, counts, signup/signin links, and dynamic OG', () => {
    const html = joinPage(SITE, validPreview);
    assertZeroJsAndClean(html);

    expect(html).toContain('Kyoto Light');
    expect(html).toContain('Rain-wet alleys and late window lamps.');
    expect(html).toContain('Mira Sato');
    expect(html).toContain('@mira');
    expect(html).toContain('<b>14</b>');
    expect(html).toContain('<b>2</b>');
    expect(html).toContain(`/files/${HASH_A}`);
    expect(html).toContain(`/files/${HASH_B}`);
    expect(html).not.toContain('evil.example');

    const encThen = encodeURIComponent(`/join/${TOKEN}`);
    expect(html).toContain(`href="/app/?signup=1&amp;then=${encThen}"`);
    expect(html).toContain('Sign up &amp; join');
    expect(html).toContain(`href="/app/?signin=1&amp;then=${encThen}"`);
    expect(html).toContain('Sign in');
    expect(html).not.toContain('action="/web/join"');

    expect(meta(html, 'og:image')).toBe(`https://ghast.test/join/${encodeURIComponent(TOKEN)}/og.png`);
    expect(meta(html, 'og:image:width')).toBe('1200');
    expect(meta(html, 'og:image:height')).toBe('630');
    expect(html).toContain('<meta name="robots" content="noindex">');
  });

  it('renders signed-in invite with CSRF POST form to /web/join', () => {
    const authed: Site = { ...SITE, me: { handle: 'nia', csrf: 'csrf-secret-123' } };
    const html = joinPage(authed, validPreview);
    assertZeroJsAndClean(html);

    expect(html).toContain('<form class="join-form" method="post" action="/web/join">');
    expect(html).toContain('<input type="hidden" name="csrf" value="csrf-secret-123">');
    expect(html).toContain(`<input type="hidden" name="token" value="${TOKEN}">`);
    expect(html).toContain('Join collection');
    expect(html).not.toContain('Sign up &amp; join');
  });

  it('renders Open collection link when signed-in user is already a member or owner', () => {
    const authed: Site = { ...SITE, me: { handle: 'nia', csrf: 'csrf-secret-123' } };
    const memberHtml = joinPage(authed, { ...validPreview, already: true });
    assertZeroJsAndClean(memberHtml);
    expect(memberHtml).toContain('href="/app/collab/room-kyoto-1"');
    expect(memberHtml).toContain('Open collection');
    expect(memberHtml).not.toContain('action="/web/join"');

    const ownerHtml = joinPage({ ...SITE, me: { handle: 'mira', csrf: 'csrf-owner' } }, { ...validPreview, isOwner: true });
    assertZeroJsAndClean(ownerHtml);
    expect(ownerHtml).toContain('Open collection');
    expect(ownerHtml).not.toContain('action="/web/join"');
  });

  it('renders calm invalid/revoked state with link to /explore and zero JS', () => {
    const htmlNull = joinPage(SITE, null, { token: TOKEN });
    assertZeroJsAndClean(htmlNull);
    expect(htmlNull).toContain('This invite link is no longer active.');
    expect(htmlNull).toContain('href="/explore"');
    expect(meta(htmlNull, 'og:image')).toBe(`https://ghast.test/join/${encodeURIComponent(TOKEN)}/og.png`);

    const htmlRevoked = joinPage(SITE, { ...validPreview, valid: false });
    assertZeroJsAndClean(htmlRevoked);
    expect(htmlRevoked).toContain('This invite link is no longer active.');
    expect(htmlRevoked).toContain('href="/explore"');
  });
});

describe('roomPage, profilePage, and blockPage with collaborators & provenance', () => {
  const blocks: (PublicBlock & { addedBy?: string })[] = [
    {
      id: 'b1',
      title: 'Ceramic tea bowl',
      why: 'Quiet iron glaze.',
      kind: 'capture',
      body: '',
      link: 'https://example.com/bowl',
      project: '',
      madeAt: '2026-12-01T10:00:00Z',
      file: HASH_A,
      w: 1200,
      h: 800,
      addedBy: 'mira',
    },
    {
      id: 'b2',
      title: 'Evening bridge study',
      why: 'Amber fog reflection.',
      kind: 'capture',
      body: '',
      link: '',
      project: '',
      madeAt: '2026-12-02T10:00:00Z',
      file: HASH_B,
      w: 900,
      h: 1200,
      addedBy: 'nia',
    },
    {
      id: 'b3',
      title: 'Grid spacing note',
      why: 'Leave generous margin around plates.',
      kind: 'note',
      body: 'Quiet pages hold attention longer.',
      link: '',
      project: '',
      madeAt: '2026-12-03T10:00:00Z',
      file: '',
      addedBy: 'sam',
    },
  ];

  const room: PublicRoom = {
    handle: 'mira',
    name: 'Mira Sato',
    slug: 'kyoto-light',
    title: 'Kyoto Light',
    note: 'Shared visual notes from autumn walks.',
    updatedAt: '2026-12-03T10:00:00Z',
    count: blocks.length,
    covers: [HASH_A, HASH_B],
    blocks,
  };

  const collaborators: CollabMember[] = [
    { handle: 'nia', name: 'Nia Chen', role: 'editor' },
    { handle: 'sam', name: 'Sam Park', role: 'editor' },
  ];

  const provItems: ProvenanceGarden[] = [
    {
      handle: 'kenji',
      name: 'Kenji Ito',
      slug: 'warm-stone',
      title: 'Warm Stone',
      cover: `/files/${HASH_C}`,
      blockId: 'k1',
      why: 'Matches the iron oxide palette.',
      url: '/kenji/warm-stone',
    },
    {
      handle: 'objects',
      name: 'Ghast Curated',
      slug: 'objects',
      title: 'Daily Vessels & Industrial Form',
      cover: '/api/discover/media?u=https%3A%2F%2Fwww.artic.edu%2Fexample.jpg',
      blockId: 'disc-objects-1',
      why: 'Kept for tactile utility.',
      url: '/explore?garden=objects',
      curated: true,
    },
    {
      handle: 'untrusted',
      name: 'Evil Host',
      slug: 'bad',
      title: 'External Image Attempt',
      cover: 'https://evil.example/tracker.png',
      blockId: 'x1',
      why: '',
      url: 'javascript:alert(1)',
    },
  ];

  it('renders collaborator chip, by @handle block attribution, lightbox provenance rail, and strict /files/-only <img>', () => {
    const html = roomPage(SITE, room, 'grid', false, { b1: provItems }, collaborators);
    assertZeroJsAndClean(html);

    // Header collaborator chip
    expect(html).toContain('with <a href="/nia">@nia</a>, <a href="/sam">@sam</a>');
    expect(html).toContain('<span class="label">Collectors</span><b>3</b>');

    // Collaborator-added block attribution (only when addedBy !== owner)
    expect(html).toContain('by @nia');
    expect(html).toContain('by <a href="/sam">@sam</a>');
    expect(html).not.toContain('by @mira');

    // Provenance rail in lightbox
    expect(html).toContain('Also kept in 3 public gardens');
    expect(html).toContain('href="/kenji/warm-stone"');
    expect(html).toContain(`<img class="prov-thumb" src="/files/${HASH_C}"`);
    expect(html).toContain('href="/explore?garden=objects"');
    expect(html).toContain('Daily Vessels &amp; Industrial Form');
    // Untrusted external cover & javascript: URL are blocked
    expect(html).not.toContain('evil.example/tracker.png');
    expect(html).not.toContain('javascript:alert');

    // Collaborative room uses dynamic OG card
    expect(meta(html, 'og:image')).toBe('https://ghast.test/mira/kyoto-light/og.png');
  });

  it('preserves existing OG image behavior for solo rooms with cover and uses /og.png when coverless', () => {
    const soloWithCover = roomPage(SITE, room);
    expect(meta(soloWithCover, 'og:image')).toBe(`https://ghast.test/files/${HASH_A}`);

    const coverlessRoom: PublicRoom = { ...room, covers: [], blocks: [blocks[2]] };
    const soloNoCover = roomPage(SITE, coverlessRoom);
    expect(meta(soloNoCover, 'og:image')).toBe('https://ghast.test/mira/kyoto-light/og.png');
  });

  it('preserves profilePage OG image behavior with cover and falls back to /:handle/og.png when coverless', () => {
    const baseProfile: Profile = {
      handle: 'mira',
      name: 'Mira Sato',
      bio: 'Objects and light.',
      joined: '2026-01-01T00:00:00Z',
      rooms: [room],
      roomCount: 1,
      place: 'Kyoto',
      link: '',
      open: { blocks: 3, whys: 3 },
      work: [],
    };
    const withCover = profilePage(SITE, baseProfile);
    expect(meta(withCover, 'og:image')).toBe(`https://ghast.test/files/${HASH_A}`);

    const withoutCover = profilePage(SITE, { ...baseProfile, rooms: [], roomCount: 0 });
    assertZeroJsAndClean(withoutCover);
    expect(meta(withoutCover, 'og:image')).toBe('https://ghast.test/mira/og.png');
  });

  it('renders provenance rail and Added by row cleanly on blockPage with zero JS', () => {
    const view: BlockView = {
      room,
      block: blocks[1],
      index: 2,
      total: 3,
      rooms: [],
    };
    const html = blockPage(SITE, view, false, provItems.slice(0, 2));
    assertZeroJsAndClean(html);

    expect(html).toContain('<dt>Added by</dt><dd><a href="/nia">@nia</a></dd>');
    expect(html).toContain('Also kept in 2 public gardens');
    expect(html).toContain('Warm Stone');
    expect(html).toContain('href="/kenji/warm-stone"');
    expect(html).toContain('href="/explore?garden=objects"');
    // Block OG image stays unchanged
    expect(meta(html, 'og:image')).toBe(`https://ghast.test/files/${HASH_B}`);
  });
});

describe('Dynamic 1200x630 PNG OG card generators (og.ts)', () => {
  it('generates valid 1200x630 RGB PNGs for roomOgPNG, profileOgPNG, and joinOgPNG', async () => {
    const roomSolo = await roomOgPNG({
      handle: 'mira',
      name: 'Mira Sato',
      slug: 'kyoto-light',
      title: 'Kyoto Light',
      note: 'Rain-wet reflections and evening lamps.',
      count: 18,
      covers: [HASH_A],
    });
    const roomCollab = await roomOgPNG(
      {
        handle: 'mira',
        name: 'Mira Sato',
        slug: 'kyoto-light',
        title: 'Kyoto Light',
        note: 'Rain-wet reflections and evening lamps.',
        count: 18,
      },
      [
        { handle: 'nia', name: 'Nia Chen' },
        { handle: 'sam', name: 'Sam Park' },
      ],
    );
    const prof = await profileOgPNG({
      handle: 'mira',
      name: 'Mira Sato',
      bio: 'Collecting architecture, stoneware, and quiet film stills.',
      roomCount: 6,
      place: 'Kyoto',
      rooms: [{ title: 'Kyoto Light', slug: 'kyoto-light', count: 18 }],
    });
    const join = await joinOgPNG({
      token: TOKEN,
      valid: true,
      room: {
        id: 'r1',
        handle: 'mira',
        name: 'Mira Sato',
        slug: 'kyoto-light',
        title: 'Kyoto Light',
        note: 'Shared visual notes.',
        count: 18,
        covers: [HASH_A],
        collaboratorCount: 3,
      },
    });

    for (const bytes of [roomSolo, roomCollab, prof, join]) {
      const info = parsePngHeader(bytes);
      expect(info).toEqual({ width: 1200, height: 630, bitDepth: 8, colorType: 2 });
    }
    // Distinct rendered content between solo & collaborative room cards
    expect(Buffer.from(roomSolo).equals(Buffer.from(roomCollab))).toBe(false);
    expect(Buffer.from(prof).equals(Buffer.from(join))).toBe(false);
  });
});

describe('Tastemaker Gardens & findTastemakerProvenance (discover.ts)', () => {
  it('preserves all 8 STAFF_GARDENS handles with enriched editorial notes', () => {
    expect(STAFF_GARDENS.map(g => g.handle)).toEqual([
      'light',
      'architecture',
      'film',
      'print',
      'interiors',
      'objects',
      'nature',
      'type',
    ]);
    for (const g of STAFF_GARDENS) {
      expect(g.note.length).toBeGreaterThan(20);
      expect(g.note).not.toContain('—');
      expect(g.tags.length).toBeGreaterThanOrEqual(8);
    }
  });

  it('matches curated tastemaker gardens by canonical URL (ignoring utm/ref/fbclid and trailing slash)', () => {
    const sample = BUILTIN_CATALOG.find(i => i.garden === 'print' && i.sourceUrl.startsWith('https://'))!;
    const noisyUrl = `${sample.sourceUrl}/?utm_source=twitter&fbclid=xyz&ref=share`;
    const hits = findTastemakerProvenance({ link: noisyUrl, limit: 4 });

    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0].handle).toBe('print');
    expect(hits[0].curated).toBe(true);
    expect(hits[0].blockId).toBe(sample.id);
    expect(hits[0].url).toBe('/explore?garden=print');
    expect(hits[0].cover).toMatch(/^(\/api\/discover\/media\?u=|\/app\/example\/|\/files\/|$)/);
  });

  it('matches curated gardens by topic keywords, domains, and title overlap with self-hosted covers only', () => {
    const ceramicHits = findTastemakerProvenance({ title: 'Glazed stoneware tea bowl vessel', limit: 3 });
    expect(ceramicHits.length).toBeGreaterThanOrEqual(1);
    expect(ceramicHits[0].handle).toBe('objects');

    const archHits = findTastemakerProvenance({ link: 'https://www.archdaily.com/999/concrete-pavilion', title: 'Brutalist stone courtyard', limit: 3 });
    expect(archHits.length).toBeGreaterThanOrEqual(1);
    expect(archHits[0].handle).toBe('architecture');

    const typeHits = findTastemakerProvenance({ link: 'https://fontsinuse.com/uses/1234', title: 'Grotesque serif specimen', limit: 2 });
    expect(typeHits.length).toBeGreaterThanOrEqual(1);
    expect(typeHits[0].handle).toBe('type');
    expect(typeHits.length).toBeLessThanOrEqual(2);

    for (const hit of [...ceramicHits, ...archHits, ...typeHits]) {
      expect(hit.curated).toBe(true);
      expect(hit.url.startsWith('/explore')).toBe(true);
      expect(hit.cover).not.toMatch(/^https?:/i);
      expect(hit.cover).toMatch(/^(\/api\/discover\/media\?u=|\/app\/example\/|\/files\/|$)/);
    }
  });

  it('returns empty array when given no matching link or title', () => {
    expect(findTastemakerProvenance({})).toEqual([]);
    expect(findTastemakerProvenance({ title: 'zzxqjv' })).toEqual([]);
  });
});
