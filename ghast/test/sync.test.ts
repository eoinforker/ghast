// The private archive on the service, and rooms shared by a link: what the
// endpoints do, and a section that attacks them. Nothing private may ever be
// reachable without the session token of the account it belongs to.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Env, Options, createApp } from '../service/src/app';
import { localEnv, readMigrations, sqliteDB } from '../service/src/local';
import { migrate } from '../service/src/migrate';
import { CHUNK, GONE, merge as serviceMerge, partKey } from '../service/src/sync';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const make = (vars: Partial<Env> = {}, opts: Options = {}) => {
  const env = { ...localEnv(schema), ...vars }, world = { t: Date.parse('2026-12-01T09:00:00Z'), logs: [] as string[] };
  const app = createApp(env, { now: () => world.t++, log: l => world.logs.push(l), ...opts });
  const raw = (method: string, url: string, body?: unknown, token?: string, headers: Record<string, string> = {}) => app(new Request('https://ghast.test' + url, { method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined && !(body instanceof Uint8Array) ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : body instanceof Uint8Array ? (body as unknown as BodyInit) : JSON.stringify(body) }));
  const call = async (method: string, url: string, body?: unknown, token?: string, headers: Record<string, string> = {}) => {
    const r = await raw(method, url, body, token, headers), text = await r.text();
    let data: any = text; try { data = JSON.parse(text); } catch { /* a page or bytes */ }
    return { status: r.status, data, headers: r.headers };
  };
  const join = async (handle: string) => (await call('POST', '/api/signup', { handle, email: `${handle}@example.com`, password: 'correct horse' })).data.token as string;
  return { call, raw, join, env, world };
};
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
let tick = 1_800_000_000_000;
const stamp = (device = 'dev1') => `${++tick}-${device}`;
const rec = (id: string, fields: Record<string, unknown>, project = 'Inbox', device = 'dev1') => ({ kind: 'entry', id, project, fields, stamps: Object.fromEntries(Object.keys(fields).map(k => [k, stamp(device)])) });
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));

describe('private archive: records', () => {
  it('pushes records and pulls them back after a cursor, in the order they changed', async () => {
    const { call, join } = make(), t = await join('mira');
    const pushed = await call('POST', '/api/sync/push', { records: [rec('e1', { title: 'One', rationale: 'because' }), rec('e2', { title: 'Two' })] }, t);
    expect(pushed.status).toBe(200); expect(pushed.data).toMatchObject({ applied: 2, seq: 1, refused: [] });
    const first = await call('GET', '/api/sync/pull?since=0', undefined, t);
    expect(first.data.records.map((r: any) => [r.id, r.fields.title])).toEqual([['e1', 'One'], ['e2', 'Two']]);
    expect(first.data.more).toBe(false);
    expect(first.headers.get('cache-control')).toBe('private, no-store');
    // Nothing new: the same cursor comes back with nothing.
    const again = await call('GET', `/api/sync/pull?since=${first.data.cursor}`, undefined, t);
    expect(again.data.records).toEqual([]);
    await call('POST', '/api/sync/push', { records: [rec('e1', { title: 'One, renamed' })] }, t);
    const next = await call('GET', `/api/sync/pull?since=${first.data.cursor}`, undefined, t);
    expect(next.data.records).toHaveLength(1);
    expect(next.data.records[0].fields).toEqual({ title: 'One, renamed', rationale: 'because' });
  });

  it('the later stamp wins field by field, whatever order things arrive in, and sending twice changes nothing', async () => {
    const { call, join } = make(), t = await join('mira');
    const a = rec('e1', { title: 'From A', rationale: 'A’s why' }, 'Inbox', 'aaaa'), b = rec('e1', { title: 'From B' }, 'Inbox', 'bbbb');
    await call('POST', '/api/sync/push', { records: [b] }, t);
    // A's older title loses to B's; A's why, which B never wrote, is kept.
    await call('POST', '/api/sync/push', { records: [a] }, t);
    const got = (await call('GET', '/api/sync/pull?since=0', undefined, t)).data.records[0];
    expect(got.fields).toEqual({ title: 'From B', rationale: 'A’s why' });
    const same = await call('POST', '/api/sync/push', { records: [a, b].slice(0, 1) }, t);
    expect(same.data).toMatchObject({ applied: 0 });
    expect((await call('GET', '/api/sync', undefined, t)).data.seq).toBe(2);
  });

  it('a deleted record is a tombstone that holds nothing, not even the name of its project', async () => {
    const { call, join, env } = make(), t = await join('mira');
    await call('POST', '/api/sync/push', { records: [rec('e1', { title: 'A secret plan', rationale: 'never tell' }, 'Client under NDA')] }, t);
    await call('POST', '/api/sync/push', { records: [{ kind: 'entry', id: 'e1', project: 'Client under NDA', fields: { [GONE]: true }, stamps: { [GONE]: stamp() } }] }, t);
    const row = await env.DB.prepare('SELECT project, gone, data FROM sync_records').first<any>();
    expect(row.gone).toBe(1); expect(row.project).toBe('');
    expect(row.data).not.toContain('secret'); expect(row.data).not.toContain('never tell'); expect(row.data).not.toContain('NDA');
    expect((await call('GET', '/api/sync/pull?since=0', undefined, t)).data.records[0].fields).toEqual({ [GONE]: true });
    // An edit made before the delete, arriving late from a computer that was offline, does not bring it back.
    const late = { kind: 'entry', id: 'e1', project: 'Client under NDA', fields: { title: 'Old edit' }, stamps: { title: '1700000000000-late' } };
    await call('POST', '/api/sync/push', { records: [late] }, t);
    expect((await env.DB.prepare('SELECT data FROM sync_records').first<any>()).data).not.toContain('Old edit');
    // Putting it back is a later write to the same field, with everything sent again.
    await call('POST', '/api/sync/push', { records: [{ kind: 'entry', id: 'e1', project: 'Client under NDA', fields: { [GONE]: false, title: 'Back' }, stamps: { [GONE]: stamp(), title: stamp() } }] }, t);
    expect((await call('GET', '/api/sync/pull?since=0', undefined, t)).data.records[0].fields).toEqual({ title: 'Back' });
  });

  it('pages through a large archive without missing or repeating a record', async () => {
    const { call, join } = make(), t = await join('mira');
    for (let i = 0; i < 3; i++) await call('POST', '/api/sync/push', { records: Array.from({ length: 150 }, (_, k) => rec(`e${i}-${k}`, { title: `t${k}` })) }, t);
    const seen = new Set<string>(); let since = '0', pages = 0;
    for (;;) { const r = (await call('GET', `/api/sync/pull?since=${since}&limit=70`, undefined, t)).data; for (const x of r.records) { expect(seen.has(x.id)).toBe(false); seen.add(x.id); } since = r.cursor; pages++; if (!r.more) break; }
    expect(seen.size).toBe(450); expect(pages).toBeGreaterThan(5);
  });

  it('refuses what is not a record, and says which, without refusing the rest', async () => {
    const { call, join } = make(), t = await join('mira');
    const r = await call('POST', '/api/sync/push', { records: [rec('ok', { title: 'fine' }), { kind: 'user', id: 'x', fields: { a: 1 }, stamps: { a: stamp() } }, { kind: 'entry', id: 'bad', fields: { a: 1 }, stamps: { a: 'tomorrow' } },
      { kind: 'entry', id: 'huge', fields: { body: 'x'.repeat(300_000) }, stamps: { body: stamp() } }, { kind: 'entry', id: 'proto', fields: { ['__proto__']: 1 }, stamps: { ['__proto__']: stamp() } }, 'nonsense'] }, t);
    expect(r.status).toBe(200); expect(r.data.applied).toBe(1);
    expect(r.data.refused.map((x: any) => x.why).sort()).toEqual(['bad field', 'bad stamp', 'not a record', 'too large', 'unknown kind']);
    expect((await call('POST', '/api/sync/push', { records: Array.from({ length: 201 }, (_, i) => rec(`m${i}`, { title: 'x' })) }, t)).status).toBe(413);
  });

  it('the quota is one setting, and a full account still takes deletes', async () => {
    const { call, join } = make({ MAX_ARCHIVE_BYTES: '2000' }), t = await join('mira');
    expect((await call('GET', '/api/status')).data.limits.archiveBytes).toBe(2000);
    expect((await call('POST', '/api/sync/push', { records: [rec('e1', { body: 'x'.repeat(1200) })] }, t)).status).toBe(200);
    const over = await call('POST', '/api/sync/push', { records: [rec('e2', { body: 'x'.repeat(1200) })] }, t);
    expect(over.status).toBe(413); expect(over.data.full).toBe(true); expect(over.data.error).toContain('stays on your computer');
    const big = new Uint8Array(1500).fill(7);
    expect((await call('PUT', `/api/sync/blobs/${sha(big)}/0?size=${big.length}`, big, t)).status).toBe(413);
    expect((await call('POST', '/api/sync/push', { records: [{ kind: 'entry', id: 'e1', fields: { [GONE]: true }, stamps: { [GONE]: stamp() } }] }, t)).status).toBe(200);
    expect((await call('POST', '/api/sync/push', { records: [rec('e2', { body: 'x'.repeat(1200) })] }, t)).status).toBe(200);
    expect((await call('GET', '/api/me', undefined, t)).data.limits.archiveBytes).toBe(2000);
    expect((await call('GET', '/api/status')).data.sync).toBe(true);
    expect((await make().call('GET', '/api/status')).data.limits.archiveBytes).toBe(10 * 1024 ** 3);
  });

  it('two pushes that meet on one record both land', async () => {
    const { call, join } = make(), t = await join('mira');
    await call('POST', '/api/sync/push', { records: [rec('e1', { title: 'start' })] }, t);
    await Promise.all(Array.from({ length: 8 }, (_, i) => call('POST', '/api/sync/push', { records: [rec('e1', { [`f${i}`]: i }, 'Inbox', `dev${i}`)] }, t)));
    const got = (await call('GET', '/api/sync/pull?since=0', undefined, t)).data.records[0].fields;
    expect(Object.keys(got).sort()).toEqual(['f0', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'title']);
  });
});

describe('private archive: files', () => {
  it('keeps a picture by its hash, says what is missing, and hands it back to its owner', async () => {
    const { call, raw, join } = make(), t = await join('mira'), h = sha(PNG);
    expect((await call('POST', '/api/sync/blobs/missing', { hashes: [h, 'nonsense'] }, t)).data.missing).toEqual([h]);
    const put = await call('PUT', `/api/sync/blobs/${h}/0?size=${PNG.length}`, PNG, t, { 'content-type': 'image/png' });
    expect(put.status).toBe(200); expect(put.data).toMatchObject({ done: true, parts: 1, have: [0] });
    expect((await call('POST', '/api/sync/blobs/missing', { hashes: [h] }, t)).data.missing).toEqual([]);
    const got = await raw('GET', `/api/sync/blobs/${h}/0`, undefined, t);
    expect(got.status).toBe(200); expect(sha(new Uint8Array(await got.arrayBuffer()))).toBe(h);
    // Whatever it is, it is never served as a page or a script, and nothing may keep a copy on the way.
    expect(got.headers.get('content-type')).toBe('application/octet-stream');
    expect(got.headers.get('cache-control')).toBe('private, no-store');
    expect(got.headers.get('x-content-type-options')).toBe('nosniff');
    expect(got.headers.get('content-security-policy')).toContain('sandbox');
    expect((await call('GET', `/api/sync/blobs/${h}`, undefined, t)).data).toMatchObject({ size: PNG.length, done: true, type: 'image/png' });
    expect((await call('DELETE', `/api/sync/blobs/${h}`, undefined, t)).status).toBe(200);
    expect((await raw('GET', `/api/sync/blobs/${h}/0`, undefined, t)).status).toBe(404);
  });

  it('takes a recording in parts, picks up where an upload stopped, and refuses parts that are not whole', async () => {
    const { call, raw, join, env } = make(), t = await join('mira');
    const film = randomBytes(CHUNK * 2 + 1234), h = sha(film), part = (n: number) => new Uint8Array(film.subarray(n * CHUNK, Math.min(film.length, (n + 1) * CHUNK)));
    const url = (n: number) => `/api/sync/blobs/${h}/${n}?size=${film.length}`;
    expect((await call('PUT', url(0), part(0), t)).data).toMatchObject({ parts: 3, have: [0], done: false });
    // Interrupted. Asking again says which parts arrived, and it isn't handed out half-finished.
    expect((await call('GET', `/api/sync/blobs/${h}`, undefined, t)).data).toMatchObject({ have: [0], done: false, parts: 3 });
    expect((await raw('GET', `/api/sync/blobs/${h}/0`, undefined, t)).status).toBe(404);
    expect((await call('POST', '/api/sync/blobs/missing', { hashes: [h] }, t)).data.missing).toEqual([h]);
    expect((await call('PUT', url(1), part(1).subarray(0, 100), t)).status).toBe(400);
    expect((await call('PUT', url(3), part(0), t)).status).toBe(400);
    expect((await call('PUT', `/api/sync/blobs/${h}/1?size=${film.length + 1}`, part(1), t)).status).toBe(409);
    await call('PUT', url(2), part(2), t);
    expect((await call('PUT', url(1), part(1), t)).data).toMatchObject({ have: [0, 1, 2], done: true });
    const back = Buffer.concat(await Promise.all([0, 1, 2].map(async n => Buffer.from(await (await raw('GET', `/api/sync/blobs/${h}/${n}`, undefined, t)).arrayBuffer()))));
    expect(sha(back)).toBe(h);
    // Every part is its own value in the store, each inside what Workers KV takes (25 MB).
    const me = (await env.DB.prepare('SELECT id FROM users').first<any>()).id;
    for (const n of [0, 1, 2]) expect((await (await env.FILES.get(partKey(me, h, n)))!.arrayBuffer()).byteLength).toBeLessThanOrEqual(CHUNK);
    expect(CHUNK).toBeLessThan(25 * 1024 * 1024);
  }, 30_000);

  it('allows a recording of 200 MB and nothing larger, and a one-part file must be what its name says', async () => {
    const { call, join } = make(), t = await join('mira'), h = sha(PNG);
    expect((await call('GET', '/api/status')).data.limits.fileBytes).toBe(200 * 1024 * 1024);
    expect((await call('PUT', `/api/sync/blobs/${'a'.repeat(64)}/0?size=${200 * 1024 * 1024 + 1}`, PNG, t)).status).toBe(413);
    // 200 MB exactly is 25 parts; the last part's number is accepted, one past it isn't.
    expect((await call('PUT', `/api/sync/blobs/${'a'.repeat(64)}/25?size=${200 * 1024 * 1024}`, PNG, t)).status).toBe(400);
    expect((await call('PUT', `/api/sync/blobs/${'a'.repeat(64)}/24?size=${200 * 1024 * 1024}`, PNG, t)).data.error).toBe('That part did not arrive whole.');
    expect((await call('PUT', `/api/sync/blobs/${'b'.repeat(64)}/0?size=${PNG.length}`, PNG, t)).status).toBe(400);
    expect((await call('PUT', `/api/sync/blobs/${h}/0?size=${PNG.length}`, new Uint8Array(CHUNK + 1), t)).status).toBe(413);
  });
});

describe('private archive: attacked', () => {
  const world = async () => {
    const w = make({ ADMIN_SECRET: 'the admin secret' }), mira = await w.join('mira'), eve = await w.join('eve'), h = sha(PNG);
    await w.call('POST', '/api/sync/push', { records: [rec('e1', { title: 'Unreleased wordmark', rationale: 'private reasons', imageFile: 'a.png' }, 'Client under NDA'), { kind: 'settings', id: 'settings', fields: { mode: 'quiet' }, stamps: { mode: stamp() } }] }, mira);
    await w.call('PUT', `/api/sync/blobs/${h}/0?size=${PNG.length}`, PNG, mira, { 'content-type': 'image/png' });
    return { ...w, mira, eve, h };
  };
  const SECRETS = ['Unreleased wordmark', 'private reasons', 'Client under NDA'];

  it('every address of the archive answers 401 without a token, with a wrong one, and after signing out', async () => {
    const { call, mira, h } = await world();
    const addresses: [string, string, unknown?][] = [['GET', '/api/sync'], ['GET', '/api/sync/pull?since=0'], ['POST', '/api/sync/push', { records: [] }], ['POST', '/api/sync/blobs/missing', { hashes: [h] }],
      ['GET', `/api/sync/blobs/${h}`], ['GET', `/api/sync/blobs/${h}/0`], ['PUT', `/api/sync/blobs/${h}/0?size=${PNG.length}`, PNG], ['DELETE', `/api/sync/blobs/${h}`], ['GET', '/api/sync/anything/else']];
    for (const token of [undefined, 'not-a-token', mira.slice(0, -1) + (mira.endsWith('A') ? 'B' : 'A')]) {
      for (const [m, url, body] of addresses) {
        const r = await call(m, url, body, token);
        expect([m, url, r.status]).toEqual([m, url, 401]);
        for (const s of SECRETS) expect(JSON.stringify(r.data)).not.toContain(s);
      }
    }
    // The token in the address, a cookie, or basic auth is not a token.
    expect((await call('GET', `/api/sync/pull?since=0&token=${mira}`)).status).toBe(401);
    expect((await call('GET', '/api/sync/pull?since=0', undefined, undefined, { cookie: `token=${mira}; session=${mira}` })).status).toBe(401);
    expect((await call('GET', '/api/sync/pull?since=0', undefined, undefined, { authorization: `Basic ${Buffer.from(`mira:${mira}`).toString('base64')}` })).status).toBe(401);
    // The admin secret opens moderation, never anyone's archive.
    expect((await call('GET', '/api/sync/pull?since=0', undefined, 'the admin secret')).status).toBe(401);
    await call('POST', '/api/logout', {}, mira);
    expect((await call('GET', '/api/sync/pull?since=0', undefined, mira)).status).toBe(401);
    expect((await call('GET', `/api/sync/blobs/${h}/0`, undefined, mira)).status).toBe(401);
  });

  it('another account, signed in, finds nothing of it: no record, no file, not even that the file exists', async () => {
    const { call, raw, mira, eve, h } = await world();
    expect((await call('GET', '/api/sync/pull?since=0', undefined, eve)).data.records).toEqual([]);
    expect((await call('GET', '/api/sync', undefined, eve)).data).toMatchObject({ records: 0, bytes: 0 });
    expect((await raw('GET', `/api/sync/blobs/${h}/0`, undefined, eve)).status).toBe(404);
    expect((await call('GET', `/api/sync/blobs/${h}`, undefined, eve)).status).toBe(404);
    // Having the bytes already tells her nothing about whether Mira has them too.
    expect((await call('POST', '/api/sync/blobs/missing', { hashes: [h] }, eve)).data.missing).toEqual([h]);
    // She can't delete or overwrite Mira's by using the same ids and hash.
    await call('DELETE', `/api/sync/blobs/${h}`, undefined, eve);
    await call('POST', '/api/sync/push', { records: [{ kind: 'entry', id: 'e1', fields: { [GONE]: true, title: 'gone' }, stamps: { [GONE]: '9999999999999-evil', title: '9999999999999-evil' } }] }, eve);
    expect((await raw('GET', `/api/sync/blobs/${h}/0`, undefined, mira)).status).toBe(200);
    const mine = (await call('GET', '/api/sync/pull?since=0', undefined, mira)).data.records.find((r: any) => r.id === 'e1');
    expect(mine.fields.title).toBe('Unreleased wordmark');
  });

  it('nothing public knows the archive: not the pages, the feeds, the public file address, explore, the profile or the sitemap', async () => {
    const { call, mira, eve, h, env } = await world();
    const me = (await env.DB.prepare("SELECT id FROM users WHERE handle = 'mira'").first<any>()).id;
    const tries = ['/', '/explore', '/mira', '/mira/feed.json', '/mira/feed.xml', '/sitemap.xml', '/robots.txt', '/api/explore', '/api/u/mira', `/files/${h}`, `/files/${partKey(me, h, 0)}`, `/files/s-${me}-${h}-0`,
      `/sync/blobs/${h}/0`, `/api/files/${h}`, `/s/${h}`, `/mira/e1`, `/mira/Client%20under%20NDA`, `/api/u/mira/e1`, `/api/sync/../sync/pull`, `/api//sync/pull`, `/API/sync/pull?since=0`, `/api/sync/blobs/${h}/0/`, `/api/sync/blobs/${h}%2F0`];
    for (const url of tries) for (const token of [undefined, eve]) {
      const r = await call('GET', url, undefined, token);
      for (const s of SECRETS) expect([url, typeof r.data === 'string' ? r.data.includes(s) : JSON.stringify(r.data).includes(s)]).toEqual([url, false]);
      if (/files|blobs|s\//.test(url)) expect([url, r.status >= 400]).toEqual([url, true]);
    }
    // A public picture and a private one are different stores: uploading the same bytes publicly is the only way they are ever public.
    expect((await call('POST', '/api/files/missing', { hashes: [h] }, eve)).data.missing).toEqual([h]);
    expect((await call('GET', '/api/me', undefined, mira)).data.rooms).toEqual([]);
  });

  it('other ways in are shut: another method, a token for a deleted or suspended account, an id that is a path', async () => {
    const { call, raw, mira, h } = await world();
    for (const m of ['POST', 'PATCH', 'HEAD']) expect((await raw(m, `/api/sync/blobs/${h}/0`, m === 'HEAD' ? undefined : PNG, mira)).status).toBe(404);
    expect((await call('PUT', `/api/sync/blobs/..%2F..%2Fghast.sqlite/0?size=10`, PNG, mira)).status).toBe(404);
    expect((await call('PUT', `/api/sync/blobs/${h}/-1?size=${PNG.length}`, PNG, mira)).status).toBe(404);
    expect((await call('POST', '/api/sync/push', { records: [{ kind: 'entry', id: 'a\u0000b', fields: { t: 1 }, stamps: { t: stamp() } }] }, mira)).data.refused[0].why).toBe('bad id');
    await call('POST', '/api/admin/suspend', { handle: 'mira' }, 'the admin secret');
    expect((await call('GET', '/api/sync/pull?since=0', undefined, mira)).status).toBe(401);
  });

  it('deleting the account deletes the archive: records at once, files unreachable at once and their bytes swept', async () => {
    const { call, mira, h, env } = await world();
    const me = (await env.DB.prepare("SELECT id FROM users WHERE handle = 'mira'").first<any>()).id;
    expect(await env.FILES.get(partKey(me, h, 0))).not.toBeNull();
    expect((await call('DELETE', '/api/me', undefined, mira)).status).toBe(200);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM sync_records').first<any>()).n).toBe(0);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM sync_blobs').first<any>()).n).toBe(0);
    expect(await env.FILES.get(partKey(me, h, 0))).toBeNull();
    expect((await call('GET', '/api/sync/pull?since=0', undefined, mira)).status).toBe(401);
  });

  it('the log never holds what was synced', async () => {
    const { world: w } = await world();
    for (const s of SECRETS) expect(w.logs.join('\n')).not.toContain(s);
  });

  it('a private archive is not counted against, or reachable through, the public picture store, and survives its sweep', async () => {
    const { call, raw, mira, h } = await world();
    await call('POST', '/api/admin/sweep', {}, 'the admin secret');
    expect((await raw('GET', `/api/sync/blobs/${h}/0`, undefined, mira)).status).toBe(200);
    expect((await call('GET', '/api/me', undefined, mira)).data.usage).toMatchObject({ bytes: 0 });
  });
});

describe('shared by link', () => {
  const hash = sha(PNG);
  const setup = async () => {
    const w = make(), t = await w.join('mira');
    await w.call('PUT', `/api/files/${hash}`, PNG, t, { 'content-type': 'image/png' });
    const blocks = [{ id: 'b1', title: 'Wordmark', why: 'Lowercase, <always>.', kind: 'capture', file: hash, madeAt: '2026-03-01T10:00:00Z' }, { id: 'b2', title: 'Rule', kind: 'decision', body: 'Four sizes.' }];
    return { ...w, t, blocks };
  };

  it('a room shared by link has an address nobody could guess, is read-only, and is in no list, feed or public address', async () => {
    const { call, t, blocks, world } = await setup();
    const made = await call('PUT', '/api/rooms/brand', { title: 'Brand guidelines', note: 'For the studio.', blocks, visibility: 'link' }, t);
    expect(made.status).toBe(200); expect(made.data.visibility).toBe('link');
    expect(made.data.path).toMatch(/^\/s\/[\w-]{43}$/);
    const page = await call('GET', made.data.path);
    expect(page.status).toBe(200);
    expect(page.data).toContain('Brand guidelines'); expect(page.data).toContain('Lowercase, &lt;always&gt;.'); expect(page.data).toContain(`/files/${hash}`);
    expect(page.data).toContain('Anyone with the link'); expect(page.data).not.toContain('<script'); expect(page.data).not.toContain('<form');
    // Never cached, never indexed, and it tells no other site where it was.
    expect(page.headers.get('cache-control')).toBe('no-store'); expect(page.headers.get('x-robots-tag')).toBe('noindex'); expect(page.headers.get('referrer-policy')).toBe('no-referrer');
    expect(page.data).toContain('name="robots" content="noindex');
    for (const url of ['/mira/brand', '/api/u/mira/brand', '/mira/brand/b1', '/api/u/mira/brand/b1', '/mira/brand/feed.json', '/mira/brand/feed.xml', '/report/mira/brand']) expect([url, (await call('GET', url)).status]).toEqual([url, 404]);
    for (const url of ['/', '/mira', '/api/explore', '/api/u/mira', '/sitemap.xml', '/mira/feed.json']) { const r = await call('GET', url); expect([url, JSON.stringify(r.data).includes('Brand guidelines') || JSON.stringify(r.data).includes(made.data.path.slice(3))]).toEqual([url, false]); }
    expect((await call('GET', '/api/u/mira')).data.roomCount).toBe(0); // a room shared by link is not counted, either
    expect((await call('GET', '/api/me', undefined, t)).data.roomCount).toBe(1); // only its owner counts it
    // The service's own log never holds the link.
    expect(world.logs.join('\n')).not.toContain(made.data.path.slice(3)); expect(world.logs.join('\n')).toContain('"/s/…"');
    // Only its owner is told the link again.
    const mine = (await call('GET', '/api/me', undefined, t)).data.rooms[0];
    expect(mine).toMatchObject({ visibility: 'link', linkPath: made.data.path });
    // Nothing can be changed through the link.
    for (const m of ['POST', 'PUT', 'DELETE', 'PATCH']) expect((await call(m, made.data.path, {})).status).toBeGreaterThanOrEqual(400);
    expect((await call('GET', made.data.path)).status).toBe(200);
  });

  it('a wrong link finds nothing, and the link stops working the moment the room is private, public or taken down', async () => {
    const { call, t, blocks } = await setup();
    const path = (await call('PUT', '/api/rooms/brand', { title: 'Brand', blocks, visibility: 'link' }, t)).data.path as string;
    for (const bad of [path.slice(0, -1), path + 'x', path.slice(0, -1) + (path.endsWith('A') ? 'B' : 'A'), '/s/', '/s/brand', `/s/${'a'.repeat(43)}`, '/s/%25', `/s/${path.slice(3)}/b1`]) expect([bad, (await call('GET', bad)).status]).toEqual([bad, 404]);
    // Updating keeps the address that was sent.
    expect((await call('PUT', '/api/rooms/brand', { title: 'Brand, updated', blocks, visibility: 'link' }, t)).data.path).toBe(path);
    // Public: the old link is dead and the public address works.
    await call('PUT', '/api/rooms/brand', { title: 'Brand', blocks }, t);
    expect((await call('GET', path)).status).toBe(404); expect((await call('GET', '/mira/brand')).status).toBe(200);
    // Back to a link: a new one, and the public address says it is gone.
    const again = (await call('PUT', '/api/rooms/brand', { title: 'Brand', blocks, visibility: 'link' }, t)).data.path as string;
    expect(again).not.toBe(path); expect((await call('GET', '/mira/brand')).status).toBe(410); expect((await call('GET', again)).status).toBe(200);
    // Private again.
    await call('DELETE', '/api/rooms/brand', undefined, t);
    expect((await call('GET', again)).status).toBe(404);
  });

  it('a page shared by link can be reported, and taken down by its real address', async () => {
    const { call, t, blocks } = make({ ADMIN_SECRET: 'the admin secret' }) as any && await (async () => { const w = make({ ADMIN_SECRET: 'the admin secret' }), t = await w.join('mira'); await w.call('PUT', `/api/files/${hash}`, PNG, t, { 'content-type': 'image/png' }); return { ...w, t, blocks: [{ id: 'b1', title: 'Wordmark', file: hash }] }; })();
    const path = (await call('PUT', '/api/rooms/brand', { title: 'Brand', blocks, visibility: 'link', what: 'project' }, t)).data.path as string;
    expect((await call('GET', `/report${path}`)).status).toBe(200);
    expect((await call('POST', '/api/report', { link: path.slice(3), reason: 'spam' })).status).toBe(201);
    const reports = (await call('GET', '/api/admin/reports', undefined, 'the admin secret')).data.reports;
    expect(reports[0]).toMatchObject({ handle: 'mira', slug: 'brand', reason: 'spam' });
    await call('POST', '/api/admin/takedown', { handle: 'mira', slug: 'brand', reason: 'spam' }, 'the admin secret');
    expect((await call('GET', path)).status).toBe(404);
  });
});

describe('private archive: the schema and the merge', () => {
  it('a database from before the archive is brought up to date and keeps its rooms public', async () => {
    const migrations = readMigrations(path.join(__dirname, '..', 'service', 'migrations'));
    const db = sqliteDB(':memory:', '');
    await migrate(db, migrations.filter(m => m.id < '0004'));
    await db.prepare("INSERT INTO users (id, handle, email, pass, created_at) VALUES ('u1', 'mira', 'mira@example.com', 'x', '2026-11-01T00:00:00.000Z')").run();
    await db.prepare("INSERT INTO rooms (id, user_id, slug, title, created_at, updated_at) VALUES ('r1', 'u1', 'brand', 'Brand', '2026-11-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z')").run();
    await db.prepare("INSERT INTO blocks (room_id, id, pos, title) VALUES ('r1', 'b1', 0, 'Wordmark')").run();
    // Everything after 0003 is applied: the archive's own migration, and whatever has been added since.
    expect(await migrate(db, migrations)).toEqual(migrations.map(m => m.id).filter(id => id > '0003_gone'));
    const app = createApp({ DB: db, FILES: localEnv(schema).FILES }, { log: () => {} });
    expect((await app(new Request('https://ghast.test/mira/brand'))).status).toBe(200);
    expect((await (await app(new Request('https://ghast.test/api/explore'))).json() as any).rooms).toHaveLength(1);
  });

  it('merging is the same whichever side does it, and in any order', async () => {
    const { merge: appMerge } = await import('../src/core/sync');
    const writes = [
      { fields: { title: 'a', body: 'x' }, stamps: { title: '1800000000001-aaaa', body: '1800000000001-aaaa' } },
      { fields: { title: 'b' }, stamps: { title: '1800000000002-bbbb' } },
      { fields: { [GONE]: true }, stamps: { [GONE]: '1800000000003-aaaa' } },
      { fields: { body: 'late' }, stamps: { body: '1800000000002-cccc' } },
      { fields: { [GONE]: false, title: 'back', body: null }, stamps: { [GONE]: '1800000000005-bbbb', title: '1800000000006-bbbb', body: '1800000000006-bbbb' } },
      { fields: { tags: ['x'] }, stamps: { tags: '1800000000007-aaaa' } },
    ];
    const fold = (m: typeof serviceMerge, order: number[]) => order.reduce((acc, i) => m(acc, writes[i] as any).rec, null as any);
    const want = fold(serviceMerge, [0, 1, 2, 3, 4, 5]);
    expect(want.fields).toEqual({ title: 'back', tags: ['x'] });
    for (const order of [[5, 4, 3, 2, 1, 0], [2, 0, 4, 1, 5, 3], [4, 2, 5, 0, 3, 1], [3, 5, 1, 4, 0, 2]]) for (const m of [serviceMerge, appMerge]) expect(fold(m, order)).toEqual(want);
  });
});
