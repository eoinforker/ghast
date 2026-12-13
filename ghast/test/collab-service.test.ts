import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Asset, Env, Options, createApp } from '../service/src/app';
import { localEnv } from '../service/src/local';
import { canonicalizeLink, provenanceMapForRoom } from '../service/src/provenance';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const START = Date.parse('2026-12-01T09:00:00Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const pngOf = (n: number) => {
  const bytes = Uint8Array.from([...PNG, n]);
  return { bytes, hash: createHash('sha256').update(bytes).digest('hex') };
};
const textAsset = (s: string): Asset => ({ body: new TextEncoder().encode(s), type: '' });
const WEB_FILES: Record<string, Asset> = {
  '/app/index.html': textAsset('<!doctype html><title>Ghast</title>'),
};

function make(vars: Partial<Env> = {}, opts: Options = {}) {
  const world = { t: START, logs: [] as string[] };
  const env = { ...localEnv(schema), ...vars };
  const app = createApp(env, {
    now: () => world.t++,
    log: line => world.logs.push(line),
    webApp: p => WEB_FILES[p] ?? null,
    ...opts,
  });

  const call = async (
    method: string,
    url: string,
    body?: unknown,
    token?: string,
    type = 'application/json',
    headers: Record<string, string> = {},
  ) => {
    const r = await app(new Request('https://ghast.test' + url, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'content-type': type } : {}),
        ...headers,
      },
      body: body === undefined
        ? undefined
        : body instanceof Uint8Array || typeof body === 'string'
          ? (body as unknown as BodyInit)
          : JSON.stringify(body),
    }));
    const raw = await r.text();
    let data: any = raw;
    try { data = JSON.parse(raw); } catch { /* html or text */ }
    return { status: r.status, data, headers: r.headers };
  };

  const signup = async (handle: string, name = handle) => {
    const res = await call('POST', '/api/signup', { handle, email: `${handle}@example.com`, password: 'correct horse', name });
    expect(res.status).toBe(201);
    return res.data.token as string;
  };

  const browser = () => {
    let jar = '', csrf = '';
    const b = {
      get cookie() { return jar; },
      get csrf() { return csrf; },
      async call(method: string, url: string, o: { body?: unknown; form?: Record<string, string>; headers?: Record<string, string>; bare?: boolean } = {}) {
        const safe = method === 'GET' || method === 'HEAD';
        const headers: Record<string, string> = {
          ...(jar ? { cookie: jar } : {}),
          ...(!safe && csrf && !o.bare && !o.form ? { 'x-ghast-csrf': csrf } : {}),
          ...(o.headers ?? {}),
        };
        let body: BodyInit | undefined;
        if (o.form) {
          body = new URLSearchParams(o.form).toString();
          headers['content-type'] = 'application/x-www-form-urlencoded';
        } else if (o.body !== undefined) {
          body = JSON.stringify(o.body);
          headers['content-type'] = 'application/json';
        }
        const r = await app(new Request('https://ghast.test' + url, { method, headers, body }));
        const raw = await r.text();
        let data: any = raw;
        try { data = JSON.parse(raw); } catch { /* html */ }
        const set = r.headers.get('set-cookie');
        if (set) {
          const [pair] = set.split(';');
          jar = /Max-Age=0/.test(set) ? '' : pair;
        }
        if (data && typeof data.csrf === 'string') csrf = data.csrf;
        return { status: r.status, data, headers: r.headers };
      },
      signup: (handle: string) => b.call('POST', '/api/web/signup', { body: { handle, email: `${handle}@example.com`, password: 'correct horse' } }),
    };
    return b;
  };

  return { call, signup, browser, world, env };
}

describe('collaborative collections: invites, joining, roles, and log redaction', () => {
  it('reserves collab and activity handles', async () => {
    const { call } = make();
    expect((await call('POST', '/api/signup', { handle: 'collab', email: 'c@example.com', password: 'correct horse' })).status).toBe(400);
    expect((await call('POST', '/api/signup', { handle: 'activity', email: 'a@example.com', password: 'correct horse' })).status).toBe(400);
  });

  it('creates, hashes, rotates, expires, max-uses, revokes, and redacts invite tokens', async () => {
    const { call, signup, world, env } = make();
    const mira = await signup('mira', 'Mira');
    const nia = await signup('nia', 'Nia');
    const sam = await signup('sam', 'Sam');
    const pic = pngOf(1);
    expect((await call('PUT', `/api/files/${pic.hash}`, pic.bytes, mira, 'image/png')).status).toBe(200);
    expect((await call('PUT', '/api/rooms/kyoto', {
      title: 'Kyoto Light',
      note: 'Morning shadows.',
      blocks: [{ id: 'b1', title: 'Bridge', file: pic.hash, kind: 'capture' }],
    }, mira)).status).toBe(200);

    // Create invite
    const inv1 = await call('POST', '/api/rooms/kyoto/invite', { days: 2, maxUses: 1 }, mira);
    expect(inv1.status).toBe(201);
    expect(inv1.data.token).toMatch(/^gcol_[\w-]{43}$/);
    expect(inv1.data.link).toBe(`https://ghast.test/join/${inv1.data.token}`);
    expect(inv1.data.invite).toMatchObject({ uses: 0, maxUses: 1 });
    expect(inv1.data.invite.expiresAt).toBeTruthy();

    // Token is stored ONLY as SHA-256 hash in room_invites
    const storedRow = await env.DB.prepare('SELECT token_hash FROM room_invites WHERE id = ?').bind(inv1.data.invite.id).first<{ token_hash: string }>();
    const expectedHash = createHash('sha256').update(inv1.data.token).digest('hex');
    expect(storedRow?.token_hash).toBe(expectedHash);
    expect(storedRow?.token_hash).not.toContain(inv1.data.token);

    // Public preview works and sends cache-control: no-store
    const prev1 = await call('GET', `/api/join/${inv1.data.token}`);
    expect(prev1.status).toBe(200);
    expect(prev1.headers.get('cache-control')).toBe('no-store');
    expect(prev1.data).toMatchObject({
      valid: true,
      already: false,
      isOwner: false,
      room: { handle: 'mira', slug: 'kyoto', title: 'Kyoto Light', count: 1, covers: [pic.hash], collaboratorCount: 0 },
    });

    // Owner joining does not increment uses and returns 200 already=true role=owner
    const ownerJoin = await call('POST', `/api/join/${inv1.data.token}`, {}, mira);
    expect(ownerJoin.status).toBe(200);
    expect(ownerJoin.data).toMatchObject({ ok: true, already: true, role: 'owner' });

    // First collaborator joins (201) -> uses reaches maxUses (1)
    const niaJoin = await call('POST', `/api/join/${inv1.data.token}`, {}, nia);
    expect(niaJoin.status).toBe(201);
    expect(niaJoin.data).toMatchObject({ ok: true, already: false, role: 'editor' });

    // Already a member re-joining returns 200 already=true
    const niaAgain = await call('POST', `/api/join/${inv1.data.token}`, {}, nia);
    expect(niaAgain.status).toBe(200);
    expect(niaAgain.data).toMatchObject({ ok: true, already: true, role: 'editor' });

    // Second new user hits maxUses -> 404 on both preview and join
    expect((await call('GET', `/api/join/${inv1.data.token}`)).status).toBe(404);
    expect((await call('POST', `/api/join/${inv1.data.token}`, {}, sam)).status).toBe(404);

    // Rotate creates a fresh token and revokes the old one
    const inv2 = await call('POST', '/api/rooms/kyoto/invite', { rotate: true, days: 1 }, mira);
    expect(inv2.status).toBe(201);
    expect(inv2.data.token).not.toBe(inv1.data.token);
    expect((await call('GET', `/api/join/${inv1.data.token}`)).status).toBe(404);
    expect((await call('GET', `/api/join/${inv2.data.token}`)).status).toBe(200);

    // Expiry: advance clock past 1 day -> 404
    world.t += DAY + 60_000;
    expect((await call('GET', `/api/join/${inv2.data.token}`)).status).toBe(404);
    expect((await call('POST', `/api/join/${inv2.data.token}`, {}, sam)).status).toBe(404);

    // Fresh unlimited invite + revoke -> invite dies, existing collaborator keeps access
    const inv3 = await call('POST', '/api/rooms/kyoto/invite', {}, mira);
    expect(inv3.status).toBe(201);
    const rev = await call('DELETE', '/api/rooms/kyoto/invite', undefined, mira);
    expect(rev.status).toBe(200);
    expect(rev.data).toMatchObject({ ok: true, revoked: 1 });
    expect((await call('GET', `/api/join/${inv3.data.token}`)).status).toBe(404);
    // Nia still has access
    const roomId = niaJoin.data.room.id;
    expect((await call('GET', `/api/collab/${roomId}`, undefined, nia)).status).toBe(200);

    // Log redaction: raw invite tokens NEVER appear in any log line
    const allLogs = world.logs.join('\n');
    expect(allLogs).not.toContain(inv1.data.token);
    expect(allLogs).not.toContain(inv2.data.token);
    expect(allLogs).not.toContain(inv3.data.token);
    expect(allLogs).toContain('/api/join/…');
  });

  it('enforces non-member 404 isolation, collaborator listing visibility, leave, and owner removal', async () => {
    const { call, signup } = make();
    const mira = await signup('mira', 'Mira');
    const nia = await signup('nia', 'Nia');
    const sam = await signup('sam', 'Sam');
    const outsider = await signup('outsider', 'Outsider');

    await call('PUT', '/api/rooms/wood', { title: 'Warm Wood', blocks: [{ id: 'b1', title: 'Cedar', body: 'Grain.' }] }, mira);
    const inv = await call('POST', '/api/rooms/wood/invite', {}, mira);
    const jNia = await call('POST', `/api/join/${inv.data.token}`, {}, nia);
    const jSam = await call('POST', `/api/join/${inv.data.token}`, {}, sam);
    const roomId = jNia.data.room.id;
    expect(jSam.status).toBe(201);

    // Non-member receives 404 on every /api/collab/:id* route (never leaks existence)
    expect((await call('GET', `/api/collab/${roomId}`, undefined, outsider)).status).toBe(404);
    expect((await call('POST', `/api/collab/${roomId}/items`, { title: 'Sneak' }, outsider)).status).toBe(404);
    expect((await call('DELETE', `/api/collab/${roomId}/items/b1`, undefined, outsider)).status).toBe(404);
    expect((await call('PUT', `/api/collab/${roomId}/board`, { board: { items: [] } }, outsider)).status).toBe(404);
    expect((await call('GET', '/api/rooms/wood/collaborators', undefined, outsider)).status).toBe(404);

    // Owner sees invite metadata; collaborator sees invite: null
    const ownerList = await call('GET', '/api/rooms/wood/collaborators', undefined, mira);
    expect(ownerList.status).toBe(200);
    expect(ownerList.data.invite).toMatchObject({ id: inv.data.invite.id, uses: 2 });
    expect(ownerList.data.collaborators.map((c: any) => c.handle)).toEqual(['nia', 'sam']);

    const niaList = await call('GET', '/api/rooms/wood/collaborators', undefined, nia);
    expect(niaList.status).toBe(200);
    expect(niaList.data.invite).toBeNull();
    expect(niaList.data.collaborators.map((c: any) => c.handle)).toEqual(['nia', 'sam']);

    // Editor cannot remove another editor (403)
    expect((await call('DELETE', '/api/rooms/wood/collaborators/sam', undefined, nia)).status).toBe(403);

    // Editor can remove self (leave)
    const left = await call('DELETE', '/api/rooms/wood/collaborators/nia', undefined, nia);
    expect(left.status).toBe(200);
    expect(left.data).toMatchObject({ ok: true, removed: 'nia' });
    expect((await call('GET', `/api/collab/${roomId}`, undefined, nia)).status).toBe(404);

    // Owner can remove remaining collaborator
    const removed = await call('DELETE', '/api/rooms/wood/collaborators/sam', undefined, mira);
    expect(removed.status).toBe(200);
    expect((await call('GET', `/api/collab/${roomId}`, undefined, sam)).status).toBe(404);
  });

  it('handles browser POST /web/join with CSRF protection and 303 redirect to /app/collab/:id', async () => {
    const { browser } = make();
    const mira = browser();
    const nia = browser();
    await mira.signup('mira');
    await nia.signup('nia');

    await mira.call('PUT', '/api/rooms/ceramic', { body: { title: 'Ceramics', blocks: [{ id: 'b1', title: 'Bowl', body: 'Ash glaze.' }] } });
    const inv = await mira.call('POST', '/api/rooms/ceramic/invite', { body: {} });
    const token = inv.data.token as string;

    // Wrong CSRF or cross-site rejected with 403
    expect((await nia.call('POST', '/web/join', { form: { token, csrf: 'bad' } })).status).toBe(403);
    expect((await nia.call('POST', '/web/join', { form: { token, csrf: nia.csrf }, headers: { 'sec-fetch-site': 'cross-site' } })).status).toBe(403);

    // Valid CSRF joins and redirects 303 to /app/collab/<roomId>
    const joined = await nia.call('POST', '/web/join', { form: { token, csrf: nia.csrf }, headers: { 'sec-fetch-site': 'same-origin' } });
    expect(joined.status).toBe(303);
    const loc = joined.headers.get('location')!;
    expect(loc).toMatch(/^\/app\/collab\/[a-f0-9]+$/);

    // Deep link serves web app HTML shell
    const shell = await nia.call('GET', loc);
    expect(shell.status).toBe(200);
    expect(shell.headers.get('content-type')).toContain('text/html');
  });
});

describe('co-collecting items, board sync, permissions, owner republish preservation, and cascade deletes', () => {
  it('supports adding items, role-checked deletion, board sync, and preserving collaborator blocks on owner republish', async () => {
    const { call, signup, env } = make();
    const mira = await signup('mira', 'Mira');
    const nia = await signup('nia', 'Nia');
    const sam = await signup('sam', 'Sam');

    const pic1 = pngOf(10);
    const pic2 = pngOf(20);
    await call('PUT', `/api/files/${pic1.hash}`, pic1.bytes, mira, 'image/png');
    await call('PUT', `/api/files/${pic2.hash}`, pic2.bytes, nia, 'image/png');

    await call('PUT', '/api/rooms/poster-wall', {
      title: 'Poster Wall',
      what: 'project',
      blocks: [
        { id: 'owner-1', title: 'Swiss Grid', file: pic1.hash, kind: 'capture' },
        { id: 'owner-2', title: 'Draft', body: 'Will be replaced on republish.' },
      ],
    }, mira);
    const inv = await call('POST', '/api/rooms/poster-wall/invite', {}, mira);
    const jNia = await call('POST', `/api/join/${inv.data.token}`, {}, nia);
    await call('POST', `/api/join/${inv.data.token}`, {}, sam);
    const roomId = jNia.data.room.id;

    // Both owner and collaborators see the room in GET /api/collab
    expect((await call('GET', '/api/collab', undefined, mira)).data.rooms).toHaveLength(1);
    expect((await call('GET', '/api/collab', undefined, nia)).data.rooms[0]).toMatchObject({ id: roomId, role: 'editor', title: 'Poster Wall' });

    // Validation checks on POST /api/collab/:id/items
    expect((await call('POST', `/api/collab/${roomId}/items`, {}, nia)).status).toBe(400);
    expect((await call('POST', `/api/collab/${roomId}/items`, { title: 'Bad link', link: 'javascript:alert(1)' }, nia)).status).toBe(400);
    expect((await call('POST', `/api/collab/${roomId}/items`, { title: 'Missing file', file: 'a'.repeat(64) }, nia)).status).toBe(400);
    expect((await call('POST', `/api/collab/${roomId}/items`, { id: 'owner-1', title: 'Overwrite attempt' }, nia)).status).toBe(409);

    // Collaborators add items
    const addNia = await call('POST', `/api/collab/${roomId}/items`, {
      id: 'nia-1',
      title: 'Blue Poster',
      why: 'Strong diagonal balance.',
      file: pic2.hash,
      w: 800,
      h: 1200,
      link: 'https://posters.example/blue',
    }, nia);
    expect(addNia.status).toBe(201);
    expect(addNia.data.block).toMatchObject({ id: 'nia-1', title: 'Blue Poster', addedBy: 'nia', file: pic2.hash });

    const addSam = await call('POST', `/api/collab/${roomId}/items`, {
      id: 'sam-1',
      title: 'Paper stock note',
      body: 'Uncoated 120gsm.',
    }, sam);
    expect(addSam.status).toBe(201);

    // Board update via PUT /api/collab/:id/board (sanitizes invalid block refs)
    const boardRes = await call('PUT', `/api/collab/${roomId}/board`, {
      board: {
        items: [
          { id: 'r-owner-1', kind: 'ref', ref: 'owner-1', x: 0, y: 0, w: 240, h: 300, z: 1 },
          { id: 'r-nia-1', kind: 'ref', ref: 'nia-1', x: 280, y: 0, w: 240, h: 360, z: 2 },
          { id: 'r-sam-1', kind: 'ref', ref: 'sam-1', x: 560, y: 0, w: 240, h: 180, z: 3 },
          { id: 'r-ghost', kind: 'ref', ref: 'does-not-exist', x: 100, y: 100, w: 100, h: 100, z: 4 },
          { id: 't-note', kind: 'text', text: 'Series A', size: 'l', x: 0, y: -80, w: 300, h: 60, z: 5 },
        ],
        hidden: ['owner-2'],
      },
    }, nia);
    expect(boardRes.status).toBe(200);
    expect(boardRes.data.board.items.map((i: any) => i.id)).toEqual(['r-owner-1', 'r-nia-1', 'r-sam-1', 't-note']);
    expect(boardRes.data.board.hidden).toBeUndefined();

    // Role permissions on DELETE /api/collab/:id/items/:blockId
    expect((await call('DELETE', `/api/collab/${roomId}/items/owner-1`, undefined, nia)).status).toBe(403);
    expect((await call('DELETE', `/api/collab/${roomId}/items/sam-1`, undefined, nia)).status).toBe(403);

    // Sam deletes own block -> succeeds AND strips r-sam-1 from board
    expect((await call('DELETE', `/api/collab/${roomId}/items/sam-1`, undefined, sam)).status).toBe(200);
    const afterSamDel = await call('GET', `/api/collab/${roomId}`, undefined, mira);
    expect(afterSamDel.data.room.board.items.map((i: any) => i.id)).toEqual(['r-owner-1', 'r-nia-1', 't-note']);

    // CRITICAL: Owner republishes room with only [owner-1] -> owner-2 is removed, nia-1 SURVIVES appended!
    const repub = await call('PUT', '/api/rooms/poster-wall', {
      title: 'Poster Wall v2',
      what: 'project',
      blocks: [{ id: 'owner-1', title: 'Swiss Grid Updated', file: pic1.hash, kind: 'capture' }],
    }, mira);
    expect(repub.status).toBe(200);
    expect(repub.data.count).toBe(2);

    const afterRepub = await call('GET', `/api/collab/${roomId}`, undefined, nia);
    expect(afterRepub.data.room.blocks.map((b: any) => b.id)).toEqual(['owner-1', 'nia-1']);
    expect(afterRepub.data.room.blocks[1]).toMatchObject({ id: 'nia-1', addedBy: 'nia' });

    // Owner CAN delete a collaborator's block
    expect((await call('DELETE', `/api/collab/${roomId}/items/nia-1`, undefined, mira)).status).toBe(200);
    expect((await call('GET', `/api/collab/${roomId}`, undefined, mira)).data.room.blocks.map((b: any) => b.id)).toEqual(['owner-1']);

    // Cascade delete on DELETE /api/rooms/:slug
    expect((await call('DELETE', '/api/rooms/poster-wall', undefined, mira)).status).toBe(200);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM room_collaborators WHERE room_id = ?').bind(roomId).first<{ n: number }>())?.n).toBe(0);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM room_invites WHERE room_id = ?').bind(roomId).first<{ n: number }>())?.n).toBe(0);
  });

  it('cascade-deletes collab, invite, and activity state rows on DELETE /api/me', async () => {
    const { call, signup, env } = make();
    const mira = await signup('mira');
    const nia = await signup('nia');
    await call('PUT', '/api/rooms/notes', { title: 'Notes', blocks: [{ id: 'b1', title: 'One', body: 'Text.' }] }, mira);
    const inv = await call('POST', '/api/rooms/notes/invite', {}, mira);
    await call('POST', `/api/join/${inv.data.token}`, {}, nia);
    await call('POST', '/api/activity/seen', { until: '2026-12-01T10:00:00Z' }, nia);

    expect((await call('DELETE', '/api/me', undefined, nia)).status).toBe(200);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM room_collaborators').first<{ n: number }>())?.n).toBe(0);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM user_activity_state').first<{ n: number }>())?.n).toBe(0);

    expect((await call('DELETE', '/api/me', undefined, mira)).status).toBe(200);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM room_invites').first<{ n: number }>())?.n).toBe(0);
  });
});

describe('cross-garden provenance matching', () => {
  it('canonicalizes links cleanly', () => {
    expect(canonicalizeLink('https://Design.Example.COM/essay/?utm_source=x&ref=hn&fbclid=123&page=2#top'))
      .toBe('https://design.example.com/essay?page=2');
    expect(canonicalizeLink('https://design.example.com/essay/?page=2'))
      .toBe('https://design.example.com/essay?page=2');
    expect(canonicalizeLink('javascript:alert(1)')).toBe('');
  });

  it('matches across file SHA-256, canonicalized link, via lineage, deduplicates, excludes self, and ignores non-public/taken-down rooms', async () => {
    const { call, signup, env } = make({ ADMIN_SECRET: 'adm' });
    const mira = await signup('mira', 'Mira');
    const nia = await signup('nia', 'Nia');
    const sam = await signup('sam', 'Sam');
    const hidden = await signup('hidden', 'Hidden');

    const sharedPic = pngOf(77);
    await call('PUT', `/api/files/${sharedPic.hash}`, sharedPic.bytes, mira, 'image/png');

    await call('PUT', '/api/rooms/type', {
      title: 'Type',
      blocks: [
        { id: 'orig-1', title: 'Specimen', why: 'Quiet kerning.', file: sharedPic.hash, link: 'https://Foundry.Example.com/specimen/?utm_source=ig&ref=bio' },
      ],
    }, mira);

    await call('PUT', '/api/rooms/posters', {
      title: 'Posters',
      blocks: [
        { id: 'n1', title: 'Specimen copy', why: 'Love the italics.', file: sharedPic.hash, via: { handle: 'mira', slug: 'type', id: 'orig-1' } },
        { id: 'n2', title: 'Duplicate same room', file: sharedPic.hash },
      ],
    }, nia);

    await call('PUT', '/api/rooms/reading', {
      title: 'Reading',
      blocks: [
        { id: 's1', title: 'Foundry article', why: 'Worth saving.', link: 'https://foundry.example.com/specimen#section' },
        { id: 's2', title: 'Sibling keep', via: { handle: 'mira', slug: 'type', id: 'orig-1' } },
      ],
    }, sam);

    // Link-only room must NOT leak into provenance
    await call('PUT', '/api/rooms/secret', {
      title: 'Secret',
      visibility: 'link',
      blocks: [{ id: 'h1', title: 'Private copy', file: sharedPic.hash }],
    }, hidden);

    // Match by file hash excluding mira/type -> finds nia/posters (deduped once), NOT hidden/secret
    const byFile = await call('GET', `/api/provenance?file=${sharedPic.hash}&exclude=mira/type`);
    expect(byFile.status).toBe(200);
    expect(byFile.headers.get('cache-control')).toContain('public');
    const liveFile = byFile.data.gardens.filter((g: any) => !g.curated);
    expect(liveFile).toHaveLength(1);
    expect(liveFile[0]).toMatchObject({ handle: 'nia', slug: 'posters', title: 'Posters', cover: `/files/${sharedPic.hash}` });

    // Match by canonicalized link (different casing, trailing slash, tracking params) -> finds mira/type and sam/reading
    const byLink = await call('GET', `/api/provenance?link=${encodeURIComponent('https://foundry.example.com/specimen/?utm_medium=email&fbclid=xyz')}`);
    const liveLink = byLink.data.gardens.filter((g: any) => !g.curated);
    expect(liveLink.map((g: any) => `${g.handle}/${g.slug}`).sort()).toEqual(['mira/type', 'sam/reading']);

    // Match by via lineage excluding nia/posters -> finds original mira/type and sibling sam/reading
    const byVia = await call('GET', '/api/provenance?via=mira/type/orig-1&exclude=nia/posters');
    const liveVia = byVia.data.gardens.filter((g: any) => !g.curated);
    expect(liveVia.map((g: any) => `${g.handle}/${g.slug}`).sort()).toEqual(['mira/type', 'sam/reading']);

    // Taken-down room disappears from provenance
    await call('POST', '/api/admin/takedown', { handle: 'nia', slug: 'posters', reason: 'test' }, 'adm');
    const afterTd = await call('GET', `/api/provenance?file=${sharedPic.hash}&exclude=mira/type`);
    expect(afterTd.data.gardens.filter((g: any) => !g.curated)).toEqual([]);

    // Batch SSR helper provenanceMapForRoom
    const miraRoom = await env.DB.prepare("SELECT id FROM rooms WHERE slug = 'type'").first<{ id: string }>();
    const map = await provenanceMapForRoom(env.DB, miraRoom!.id, 'mira', 'type', [
      { id: 'orig-1', title: 'Specimen', why: '', kind: 'capture', body: '', link: 'https://Foundry.Example.com/specimen/', project: '', madeAt: '', file: sharedPic.hash },
    ]);
    const liveSsr = (map['orig-1'] ?? []).filter(g => !g.curated);
    expect(liveSsr.map(g => `${g.handle}/${g.slug}`)).toEqual(['sam/reading']);
  });
});

describe('calm activity stream and mark seen', () => {
  it('merges collab_add, connection, and follow_update chronologically and tracks unread via seenAt', async () => {
    const { call, signup, world } = make();
    const mira = await signup('mira', 'Mira');
    const nia = await signup('nia', 'Nia');
    const wren = await signup('wren', 'Wren');

    // Mira publishes a room and invites Nia
    await call('PUT', '/api/rooms/studio', {
      title: 'Studio',
      blocks: [{ id: 'm1', title: 'Clay glaze', body: 'Matte ash.' }],
    }, mira);
    const inv = await call('POST', '/api/rooms/studio/invite', {}, mira);
    const joined = await call('POST', `/api/join/${inv.data.token}`, {}, nia);
    const roomId = joined.data.room.id;

    // Mira follows Wren
    await call('PUT', '/api/follow/wren', {}, mira);

    // 1) Wren publishes a room (follow_update)
    world.t += 10_000;
    await call('PUT', '/api/rooms/field-notes', {
      title: 'Field Notes',
      blocks: [{ id: 'w1', title: 'Stone wall', body: 'Dry stacked.' }],
    }, wren);

    // 2) Wren connects Mira's block m1 (connection)
    world.t += 10_000;
    await call('PUT', '/api/rooms/collected', {
      title: 'Collected',
      blocks: [{ id: 'c1', title: 'Clay glaze', body: 'Matte ash.', said: 'Exact tone I needed.', via: { handle: 'mira', slug: 'studio', id: 'm1' } }],
    }, wren);

    // 3) Mira adds an item to her own collab room (must NOT appear in Mira's own activity!)
    world.t += 10_000;
    await call('POST', `/api/collab/${roomId}/items`, { id: 'm2', title: 'Self item', body: 'Own note.' }, mira);

    // 4) Nia adds an item to Studio (collab_add, newest)
    world.t += 10_000;
    await call('POST', `/api/collab/${roomId}/items`, { id: 'n1', title: 'Evening bridge', why: 'Warm reflection.' }, nia);

    // Fetch Mira's activity stream
    const act1 = await call('GET', '/api/activity', undefined, mira);
    expect(act1.status).toBe(200);
    expect(act1.headers.get('cache-control')).toBe('private, no-store');
    // Order: collab_add (nia) -> connection (wren) -> follow_update (wren/collected) -> follow_update (wren/field-notes)
    expect(act1.data.items.map((i: any) => i.kind)).toEqual(['collab_add', 'connection', 'follow_update', 'follow_update']);
    expect(act1.data.items[0]).toMatchObject({
      kind: 'collab_add',
      actor: { handle: 'nia' },
      room: { id: roomId, handle: 'mira', slug: 'studio', title: 'Studio' },
      block: { id: 'n1', title: 'Evening bridge', why: 'Warm reflection.' },
      unread: true,
    });
    expect(act1.data.items[1]).toMatchObject({
      kind: 'connection',
      actor: { handle: 'wren' },
      words: 'Exact tone I needed.',
      unread: true,
    });
    expect(act1.data.unread).toBe(4);
    expect(act1.data.seenAt).toBe('');
    expect(act1.data.latest).toBe(act1.data.items[0].at);

    // limit=1 still returns the full unread count (4) while returning only 1 item
    const act1Limited = await call('GET', '/api/activity?limit=1', undefined, mira);
    expect(act1Limited.status).toBe(200);
    expect(act1Limited.data.items).toHaveLength(1);
    expect(act1Limited.data.unread).toBe(4);
    expect(act1Limited.data.latest).toBe(act1.data.latest);

    // Mark seen up to latest
    const seenRes = await call('POST', '/api/activity/seen', { until: act1.data.latest }, mira);
    expect(seenRes.status).toBe(200);
    expect(seenRes.data).toMatchObject({ ok: true, seenAt: act1.data.latest });

    // Re-fetching shows unread = 0
    const act2 = await call('GET', '/api/activity', undefined, mira);
    expect(act2.data.unread).toBe(0);
    expect(act2.data.seenAt).toBe(act1.data.latest);
    expect(act2.data.items.every((i: any) => !i.unread)).toBe(true);

    // Also connections endpoint reflects seen_at was marked
    const conns = await call('GET', '/api/connections', undefined, mira);
    expect(conns.data.connections).toEqual([]);

    // Two new collab additions after seenAt -> limit=1 reports unread = 2 and items.length = 1
    world.t += 10_000;
    await call('POST', `/api/collab/${roomId}/items`, { id: 'n2', title: 'Morning mist', body: 'By the river.' }, nia);
    world.t += 10_000;
    await call('POST', `/api/collab/${roomId}/items`, { id: 'n3', title: 'Moss lantern', body: 'Near the steps.' }, nia);
    const act3Limited = await call('GET', '/api/activity?limit=1', undefined, mira);
    expect(act3Limited.data.unread).toBe(2);
    expect(act3Limited.data.items).toHaveLength(1);
    expect(act3Limited.data.items[0]).toMatchObject({ kind: 'collab_add', block: { id: 'n3' }, unread: true });

    const act3 = await call('GET', '/api/activity', undefined, mira);
    expect(act3.data.unread).toBe(2);
    expect(act3.data.items[0]).toMatchObject({ kind: 'collab_add', block: { id: 'n3' }, unread: true });
    expect(act3.data.items[1]).toMatchObject({ kind: 'collab_add', block: { id: 'n2' }, unread: true });
    expect(act3.data.items[2].unread).toBe(false);
  });
});

describe('join landing page and dynamic OG routes', () => {
  it('serves zero-JS /join/:token with privacy headers, dynamic OG PNGs, and redacted logs', async () => {
    const { call, signup, world } = make();
    const mira = await signup('mira', 'Mira');
    await call('PUT', '/api/rooms/archive', { title: 'Archive', blocks: [{ id: 'b1', title: 'Note', body: 'Hello.' }] }, mira);
    const inv = await call('POST', '/api/rooms/archive/invite', {}, mira);
    const token = inv.data.token as string;

    const joinHtml = await call('GET', `/join/${token}`);
    expect(joinHtml.status).toBe(200);
    expect(joinHtml.headers.get('cache-control')).toBe('no-store');
    expect(joinHtml.headers.get('referrer-policy')).toBe('no-referrer');
    expect(joinHtml.headers.get('x-robots-tag')).toBe('noindex');
    expect(joinHtml.headers.get('content-security-policy')).toContain("form-action 'self'");
    expect(joinHtml.data).not.toMatch(/<script/i);

    const joinOg = await call('GET', `/join/${token}/og.png`);
    expect(joinOg.status).toBe(200);
    expect(joinOg.headers.get('content-type')).toBe('image/png');
    expect(joinOg.headers.get('cache-control')).toBe('no-store');
    expect(joinOg.headers.get('x-robots-tag')).toBe('noindex');
    expect(joinOg.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");

    const roomOg = await call('GET', '/mira/archive/og.png');
    expect(roomOg.status).toBe(200);
    expect(roomOg.headers.get('content-type')).toBe('image/png');
    expect(roomOg.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");

    const profOg = await call('GET', '/mira/og.png');
    expect(profOg.status).toBe(200);
    expect(profOg.headers.get('content-type')).toBe('image/png');
    expect(profOg.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");

    // Invalid invite token returns 404 on both /join and /join/.../og.png
    expect((await call('GET', '/join/gcol_invalid')).status).toBe(404);
    expect((await call('GET', '/join/gcol_invalid/og.png')).status).toBe(404);

    // Neither /join/<token> nor /join/<token>/og.png leaks the raw token to logs
    const logs = world.logs.join('\n');
    expect(logs).not.toContain(token);
    expect(logs).toContain('/join/…');
  });
});

