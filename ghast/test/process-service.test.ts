// The verified process profile on the service: the log it writes as blocks
// arrive, a project's process shown only when its owner chose to, and the
// pages anyone checks a mark on. Then a section that attacks it: a tampered
// hash, a reordered log, a forged signature, and private blocks that must
// never be shown.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Env, Options, createApp } from '../service/src/app';
import { localEnv, readMigrations, sqliteDB } from '../service/src/local';
import { migrate } from '../service/src/migrate';
import { VERIFY_SCRIPT } from '../service/src/verifyscript';
import { faceText, png } from '../service/src/og';
import { newKey, verifyChain, verifyReceipt } from '../src/core/attest';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const KEY = newKey();
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');

describe('the verification script', () => {
  it('is served byte for byte as it is in the repository', () => {
    expect(VERIFY_SCRIPT).toBe(fs.readFileSync(path.join(__dirname, '..', 'scripts', 'verify-ghast.mjs'), 'utf8').replace(/\r\n/g, '\n'));
    // It needs nothing but Node: no imports at all.
    expect(VERIFY_SCRIPT).not.toMatch(/\bimport\b|\brequire\(/);
  });
});

// MARK: The service

const make = async (vars: Partial<Env> = {}, opts: Options = {}) => {
  const env = { ...localEnv(schema), ...vars }, world = { t: Date.parse('2026-12-01T09:00:00Z'), logs: [] as string[] };
  const app = createApp(env, { now: () => world.t++, log: l => world.logs.push(l), devKey: 'ATTEST_KEY' in vars ? undefined : await KEY, ...opts });
  const call = async (method: string, url: string, body?: unknown, token?: string, type = 'application/json') => {
    const r = await app(new Request('https://ghast.test' + url, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': type } : {}) },
      body: body === undefined ? undefined : body instanceof Uint8Array ? (body as unknown as BodyInit) : JSON.stringify(body) }));
    const buf = new Uint8Array(await r.arrayBuffer()), text = new TextDecoder().decode(buf);
    let data: any = text; try { data = JSON.parse(text); } catch { /* a page */ }
    return { status: r.status, data, text, bytes: buf, headers: r.headers };
  };
  const join = async (handle: string) => (await call('POST', '/api/signup', { handle, email: `${handle}@example.com`, password: 'correct horse' })).data.token as string;
  let tick = 1_800_000_000_000;
  const rec = (id: string, fields: Record<string, unknown>) => ({ kind: 'entry', id, project: fields.project as string, fields, stamps: Object.fromEntries(Object.keys(fields).map(k => [k, `${++tick}-dev1`])) });
  const pic = async (n: number) => { const bytes = await png(Uint8Array.from({ length: 12 }, (_, i) => (i * 40 + n * 17) % 256), 2, 2); return { bytes, hash: sha(bytes) }; };
  return { call, join, rec, pic, world, env, app };
};

/** A project worked in two directions: synced as it happened, then shared publicly with its process shown, or not. */
async function pricing(s: Awaited<ReturnType<typeof make>>, opts: { work?: boolean; visibility?: 'public' | 'link'; title?: string } = {}) {
  const me = await s.join('mira');
  const pics = await Promise.all([1, 2, 3, 4].map(n => s.pic(n)));
  for (const p of pics) expect((await s.call('PUT', `/api/files/${p.hash}`, p.bytes, me, 'image/png')).status).toBe(200);
  const at = (h: number) => new Date(Date.parse('2026-11-20T10:00:00Z') + h * 3_600_000).toISOString();
  const entry = (id: string, h: number, n: number | null, more: Record<string, unknown> = {}) => ({ id, kind: 'capture', project: 'Pricing', createdAt: at(h), title: id, body: '', rationale: '', alternatives: '', link: '', tags: [],
    ...(n === null ? {} : { imageFile: `${id}.png`, _files: { [`${id}.png`]: { hash: pics[n].hash, size: pics[n].bytes.length } } }), ...more });
  const entries: any[] = [
    entry('FIRST', 0, 0, { rationale: 'Where it starts: one plan.' }),
    entry('T-1', 3, 1, { direction: 'dtiers01', rationale: 'Anchor on the middle plan.' }),
    entry('S-1', 4, 2, { direction: 'dslide01' }),
    entry('DEAD', 5, null, { kind: 'decision', title: 'Dead end: three tiers', direction: 'dtiers01', closes: { direction: 'dtiers01', how: 'abandoned' }, evidence: ['T-1'], rationale: 'Three columns read as a spreadsheet.' }),
    entry('CHOSE', 6, null, { kind: 'decision', title: 'Chose usage slider', direction: 'dslide01', closes: { direction: 'dslide01', how: 'merged' }, evidence: ['S-1'], rationale: 'People pay for what they use.' }),
    entry('SECRET', 7, 3, { rationale: 'Codename Bluebird, never outside the studio.', neverShare: true }),
  ];
  // Synced as it happened: the private copy reaches the service first, and the record is written then.
  expect((await s.call('POST', '/api/sync/push', { records: entries.map(e => s.rec(e.id, e)) }, me)).status).toBe(200);
  s.world.t += 86_400_000;
  const directions = [
    { id: 'dtiers01', name: 'three tiers', at: at(1), state: 'abandoned', closedAt: at(5), by: 'DEAD' },
    { id: 'dslide01', name: 'usage slider', at: at(2), state: 'merged', closedAt: at(6), by: 'CHOSE' },
  ];
  // Shared as the app shares it: never-share blocks left out before anything is sent.
  const shown = entries.filter(e => !e.neverShare);
  const blocks = shown.map(e => ({ id: e.id, title: opts.title && e.id === 'FIRST' ? opts.title : e.title, why: e.rationale, kind: e.kind, body: '', link: '', project: 'Pricing', madeAt: e.createdAt, file: e._files ? Object.values<any>(e._files)[0].hash : '',
    process: { kind: e.kind, direction: e.direction, closes: e.closes, evidence: e.evidence } }));
  const put = await s.call('PUT', '/api/rooms/p-pricing', { title: opts.title ?? 'Pricing', note: 'How the plans are shown.', blocks, visibility: opts.visibility ?? 'public', what: 'project', work: opts.work ?? true, process: { directions } }, me);
  expect(put.status).toBe(200);
  return { me, pics, entries, put };
}

describe('service: the process record', () => {
  it('writes a line when a picture and why first reach the service, once, chained, and checkable end to end', async () => {
    const s = await make(), { me } = await pricing(s);
    const log = await s.call('GET', '/api/attest/log', undefined, me);
    expect(log.status).toBe(200);
    expect(log.headers.get('cache-control')).toBe('private, no-store');
    // Six blocks synced, all with a picture or a why; publishing them again added nothing new.
    expect(log.data.lines.map((l: any) => l.source)).toEqual(['sync', 'sync', 'sync', 'sync', 'sync', 'sync']);
    const key = (await s.call('GET', '/.well-known/ghast-key')).data;
    expect(key).toMatchObject({ alg: 'Ed25519', id: log.data.key.id, key: log.data.key.key, dev: true });
    expect(await verifyChain(log.data.lines, key.key)).toEqual({ ok: true });
    // The log holds hashes and times, never a word or a picture.
    const rows = JSON.stringify((await s.env.DB.prepare('SELECT * FROM attest_log').all()).results);
    expect(rows).not.toMatch(/Bluebird|middle plan|spreadsheet/);
    // A why written later is new content: one more line, chained after the rest.
    const later = s.rec('S-1', { id: 'S-1', kind: 'capture', project: 'Pricing', createdAt: '2026-11-20T14:00:00.000Z', title: 'S-1', body: '', rationale: 'A slider says what you pay as you move it.', alternatives: '', link: '', tags: [] });
    expect((await s.call('POST', '/api/sync/push', { records: [later] }, me)).status).toBe(200);
    const again = await s.call('GET', '/api/attest/log', undefined, me);
    expect(again.data.lines).toHaveLength(7);
    expect(await verifyChain(again.data.lines, key.key)).toEqual({ ok: true });
    // A session of someone else reads only their own log; nobody without one reads any.
    expect((await s.call('GET', '/api/attest/log')).status).toBe(401);
    const other = await s.join('ola');
    expect((await s.call('GET', '/api/attest/log', undefined, other)).data.lines).toEqual([]);
  });

  it('shows a public project’s process only when its owner chose to, with a mark anyone can check against the page itself', async () => {
    const s = await make(), { pics } = await pricing(s);
    const p = await s.call('GET', '/api/process/mira/p-pricing');
    expect(p.status).toBe(200);
    expect(p.data.trail.steps.map((x: any) => x.kind)).toEqual(['why', 'opened', 'opened', 'why', 'capture', 'abandoned', 'merged']);
    expect(p.data.trail.shipped.id).toBe('S-1');
    expect(p.data.trail.directions.map((d: any) => d.reason)).toEqual(['Three columns read as a spreadsheet.', 'People pay for what they use.']);
    // Every block carries a mark, dated when it was synced (a day before it was shared).
    expect(Object.keys(p.data.marks).sort()).toEqual(['CHOSE', 'DEAD', 'FIRST', 'S-1', 'T-1']);
    const m = p.data.marks['T-1'].why;
    expect(m.at < '2026-12-02').toBe(true);
    // Checked with only what is public: the key, the picture's bytes, the why on the page.
    const step = p.data.trail.steps.find((x: any) => x.block === 'T-1');
    const bytes = (await s.call('GET', `/files/${step.file}`)).bytes;
    expect(sha(bytes)).toBe(pics[1].hash);
    expect((await verifyReceipt(m, p.data.key.key, { block: 'T-1', file: sha(bytes), why: step.why })).ok).toBe(true);
    // The same line, for anyone, by its hash; and its page.
    const one = await s.call('GET', `/api/attest/${m.hash}`);
    expect(one.status).toBe(200);
    expect(one.data.content).toEqual({ block: 'T-1', file: pics[1].hash, why: 'Anchor on the middle plan.' });
    const page = await s.call('GET', `/verify/${m.hash}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('Verified');
    expect(page.text).toContain('It does not say who made it.');
    expect(page.text).not.toContain('<script');
  });

  it('puts the process under Work on the person’s page, and nothing there until they choose', async () => {
    const s = await make();
    await pricing(s, { work: false });
    expect((await s.call('GET', '/api/u/mira')).data.work).toEqual([]);
    expect((await s.call('GET', '/api/process/mira/p-pricing')).status).toBe(404);
    expect((await s.call('GET', '/mira/p-pricing/process')).status).toBe(404);
    expect((await s.call('GET', '/mira')).text).not.toContain('aria-label="Work"');
    // Shared without its process, nothing of its directions is on its page, and no block carries its process.
    expect(JSON.stringify((await s.env.DB.prepare("SELECT process FROM blocks WHERE process != ''").all()).results)).toBe('[]');
    expect((await s.env.DB.prepare("SELECT process FROM rooms WHERE slug = 'p-pricing'").first<any>()).process).toBe('');
    expect((await s.call('GET', '/api/u/mira/p-pricing')).text).not.toContain('dtiers01');

    const t = await make(); await pricing(t);
    const work = (await t.call('GET', '/api/u/mira')).data.work;
    expect(work).toHaveLength(1);
    expect(work[0]).toMatchObject({ slug: 'p-pricing', title: 'Pricing', path: '/mira/p-pricing/process', verified: 5, counts: { blocks: 5, directions: 2, chosen: 1, abandoned: 1 } });
    const html = (await t.call('GET', '/mira')).text;
    expect(html).toContain('aria-label="Work"');
    expect(html).toContain('/mira/p-pricing/process');
  });

  it('draws the process page, the card to embed, the badge and the picture a link unfurls as', async () => {
    const s = await make(); await pricing(s);
    const page = await s.call('GET', '/mira/p-pricing/process');
    expect(page.status).toBe(200);
    expect(page.text).not.toContain('<script');
    expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    for (const w of ['Directions tried', 'three tiers', 'Three columns read as a spreadsheet.', 'Verified by Ghast', 'First capture', 'Shipped', '/verify/', 'og:image" content="https://ghast.test/mira/p-pricing/process/og.png', 'It does not prove who made them']) expect(page.text).toContain(w);
    const embed = await s.call('GET', '/mira/p-pricing/process/embed');
    expect(embed.status).toBe(200);
    // The only page that may be framed: no scripts, no forms, nothing it can be tricked into doing.
    expect(embed.headers.get('content-security-policy')).toContain('frame-ancestors *');
    expect(embed.headers.get('content-security-policy')).toContain("form-action 'none'");
    expect(embed.text).not.toMatch(/<script|<form/);
    expect(embed.text).toContain('5 verified by Ghast');
    const badge = await s.call('GET', '/mira/p-pricing/process/badge.svg');
    expect(badge.headers.get('content-type')).toContain('image/svg+xml');
    expect(badge.text).toContain('5 verified');
    expect(badge.text).not.toMatch(/<script|href=/);
    const og = await s.call('GET', '/mira/p-pricing/process/og.png');
    expect(og.headers.get('content-type')).toBe('image/png');
    expect([...og.bytes.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const dv = new DataView(og.bytes.buffer, og.bytes.byteOffset);
    expect([dv.getUint32(16), dv.getUint32(20)]).toEqual([1200, 630]);
    expect((await s.call('GET', '/verify')).text).toContain('Check it yourself');
    const script = await s.call('GET', '/verify/ghast-verify.mjs');
    expect(script.text).toBe(VERIFY_SCRIPT);
    expect(script.headers.get('content-type')).toContain('text/plain');
    // The email link still confirms an address at /verify?token=.
    expect((await s.call('GET', '/verify?token=nope')).text).toContain('This link has expired');
  });

  it('without a key, attests nothing and says so', async () => {
    const s = await make({}, { devKey: undefined });
    await pricing(s);
    expect((await s.env.DB.prepare('SELECT COUNT(*) AS n FROM attest_log').first<any>()).n).toBe(0);
    expect((await s.call('GET', '/.well-known/ghast-key')).status).toBe(404);
    const p = await s.call('GET', '/api/process/mira/p-pricing');
    expect(p.data.marks).toEqual({}); expect(p.data.key).toBeNull();
    const page = (await s.call('GET', '/mira/p-pricing/process')).text;
    expect(page).toContain('Not on this service');
    // Its description and picture, as a link unfurls, claim no marks either: no "0 verified by Ghast".
    const metas = [...page.matchAll(/<meta [^>]*content="([^"]*)"/g)].map(m => m[1]).join('\n');
    expect(metas).toMatch(/How .* was made/);
    expect(metas).not.toMatch(/verified by Ghast/);
  });

  it('a production key from ATTEST_KEY is not called a development one', async () => {
    const s = await make({ ATTEST_KEY: await KEY });
    expect((await s.call('GET', '/.well-known/ghast-key')).data.dev).toBe(false);
  });

  it('goes with the account', async () => {
    const s = await make(), { me } = await pricing(s);
    expect((await s.call('DELETE', '/api/me', undefined, me)).status).toBe(200);
    expect((await s.env.DB.prepare('SELECT COUNT(*) AS n FROM attest_log').first<any>()).n).toBe(0);
  });
});

describe('service: the process record, hostile', () => {
  it('never shows a private block: not its line, not its words, not on any page', async () => {
    const s = await make(), { me, entries } = await pricing(s);
    const secret = entries.find(e => e.id === 'SECRET');
    const line = (await s.env.DB.prepare("SELECT hash FROM attest_log WHERE block = 'SECRET'").first<any>()).hash;
    // It was attested (privately: a hash and a time), and its line is nobody else's to read.
    expect((await s.call('GET', `/api/attest/${line}`)).status).toBe(404);
    expect((await s.call('GET', `/verify/${line}`)).status).toBe(404);
    expect((await s.call('GET', `/verify?line=${line}`)).status).toBe(404);
    for (const url of ['/api/process/mira/p-pricing', '/mira/p-pricing/process', '/mira/p-pricing/process/embed', '/mira/p-pricing/process/badge.svg', '/mira', '/api/u/mira', '/mira/p-pricing'])
      expect((await s.call('GET', url)).text).not.toMatch(/Bluebird|SECRET/);
    // A line of a block synced but never shared, and of one shared only by link, is as private.
    const t = await make(), x = await pricing(t, { visibility: 'link' });
    const l2 = (await t.env.DB.prepare("SELECT hash FROM attest_log WHERE block = 'T-1'").first<any>()).hash;
    expect((await t.call('GET', `/api/attest/${l2}`)).status).toBe(404);
    expect((await t.call('GET', '/api/u/mira')).data.work).toEqual([]);
    void x; void me; void secret;
    // Made private again: the lines on it stop being shown.
    const u = await make(), y = await pricing(u);
    const l3 = (await u.env.DB.prepare("SELECT hash FROM attest_log WHERE block = 'T-1'").first<any>()).hash;
    expect((await u.call('GET', `/api/attest/${l3}`)).status).toBe(200);
    expect((await u.call('DELETE', '/api/rooms/p-pricing', undefined, y.me)).status).toBe(200);
    expect((await u.call('GET', `/api/attest/${l3}`)).status).toBe(404);
    expect((await u.call('GET', '/mira/p-pricing/process')).status).toBe(410);
  });

  it('a line tampered with in the database does not verify, on the page or by the rules', async () => {
    const s = await make(); await pricing(s);
    const row = await s.env.DB.prepare("SELECT * FROM attest_log WHERE block = 'T-1'").first<any>();
    // Backdated by someone with the database but not the key: the page says it does not verify.
    await s.env.DB.prepare('UPDATE attest_log SET at = ? WHERE hash = ?').bind('2025-01-01T00:00:00.000Z', row.hash).run();
    const page = await s.call('GET', `/verify/${row.hash}`);
    expect(page.text).toContain('Does not verify');
    const j = (await s.call('GET', `/api/attest/${row.hash}`)).data;
    expect((await verifyReceipt(j.receipt, j.key.key, j.content)).ok).toBe(false);
    // A forged signature: the same.
    await s.env.DB.prepare('UPDATE attest_log SET at = ?, sig = ? WHERE hash = ?').bind(row.at, 'A'.repeat(86), row.hash).run();
    expect((await s.call('GET', `/verify/${row.hash}`)).text).toContain('Does not verify');
    // A picture swapped on the page under the same block: its content is no longer the line's.
    await s.env.DB.prepare('UPDATE attest_log SET sig = ? WHERE hash = ?').bind(row.sig, row.hash).run();
    expect((await s.call('GET', `/verify/${row.hash}`)).text).toContain('Verified');
    const j2 = (await s.call('GET', `/api/attest/${row.hash}`)).data;
    expect((await verifyReceipt(j2.receipt, j2.key.key, { ...j2.content, file: 'f'.repeat(64) })).ok).toBe(false);
  });

  it('a reordered log does not verify as a chain', async () => {
    const s = await make(), { me } = await pricing(s);
    const key = (await s.call('GET', '/.well-known/ghast-key')).data.key;
    // Swap the places of two lines, as a service rewriting its history would.
    await s.env.DB.prepare("UPDATE attest_log SET seq = 100 WHERE seq = 2").run();
    await s.env.DB.prepare("UPDATE attest_log SET seq = 2 WHERE seq = 3").run();
    await s.env.DB.prepare("UPDATE attest_log SET seq = 3 WHERE seq = 100").run();
    const lines = (await s.call('GET', '/api/attest/log', undefined, me)).data.lines;
    expect(await verifyChain(lines, key)).toMatchObject({ ok: false, at: 1 });
  });

  it('escapes every word from the archive on every page it reaches', async () => {
    const s = await make(), evil = '<img src=x onerror=alert(1)>"\'</title><script>x</script>';
    await pricing(s, { title: evil });
    for (const url of ['/mira/p-pricing/process', '/mira/p-pricing/process/embed', '/mira/p-pricing/process/badge.svg', '/mira']) {
      const t = (await s.call('GET', url)).text;
      expect(t).not.toContain('<script>x');
      expect(t).not.toContain('<img src=x');
    }
    expect(faceText(evil)).toMatch(/^[A-Z0-9 .,:·\-/@&'!?()+#]*$/);
  });

  it('refuses what isn’t a line hash, and says nothing of lines that aren’t public', async () => {
    const s = await make(); await pricing(s);
    for (const h of ['nope', 'a'.repeat(64), '../../etc/passwd', 'A'.repeat(64)]) expect((await s.call('GET', `/api/attest/${encodeURIComponent(h)}`)).status).toBe(404);
    expect((await s.call('GET', '/verify/' + 'a'.repeat(64))).status).toBe(404);
  });

  it('takes a process only for a public project: a room, or a project by link, keeps none of it', async () => {
    const s = await make(), me = await s.join('mira');
    const put = await s.call('PUT', '/api/rooms/brand', { title: 'Brand', blocks: [{ id: 'A', title: 'a', why: 'w', process: { kind: 'decision', closes: { direction: 'dabcd01', how: 'merged' } } }], work: true, process: { directions: [{ id: 'dabcd01', name: 'x', at: '2026-01-01T00:00:00Z', state: 'merged' }] } }, me);
    expect(put.status).toBe(200);
    expect(put.data.work).toBeUndefined();
    const r = await s.env.DB.prepare("SELECT work, process FROM rooms WHERE slug = 'brand'").first<any>();
    expect(r).toEqual({ work: 0, process: '' });
  });
});

describe('service: migration 0007', () => {
  it('adds the process record to a database at 0006, once', async () => {
    const migrations = readMigrations(path.join(__dirname, '..', 'service', 'migrations'));
    const db = sqliteDB(':memory:', '');
    await migrate(db, migrations.filter(m => m.id < '0007'));
    expect(await migrate(db, migrations.filter(m => m.id < '0008'))).toEqual(['0007_process']);
    expect(await migrate(db, migrations.filter(m => m.id < '0008'))).toEqual([]);
    await db.prepare("INSERT INTO rooms (id, user_id, slug, title, created_at, updated_at) VALUES ('r', 'u', 's', 't', 'x', 'y')").run();
    expect(await db.prepare('SELECT work, process FROM rooms').first<any>()).toEqual({ work: 0, process: '' });
  });
});
