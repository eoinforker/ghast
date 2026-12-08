// The design memory API on the service: tokens the person makes, reads an
// agent makes with them, the record of those reads, and a section that
// attacks it. Nothing may leave without a live token of the right account
// and scope; a block marked never share and a principle struck out never do.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Env, Options, createApp } from '../service/src/app';
import { localEnv, readMigrations, sqliteDB } from '../service/src/local';
import { migrate } from '../service/src/migrate';
import { MEMORY_LIMITS } from '../service/src/memory';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const demo: any[] = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'Resources', 'Demo', 'entries.json'), 'utf8'));
const DAY = 86_400_000;

const make = (vars: Partial<Env> = {}, opts: Options = {}) => {
  const env = { ...localEnv(schema), ...vars }, world = { t: Date.parse('2026-12-01T09:00:00Z'), logs: [] as string[] };
  const app = createApp(env, { now: () => world.t++, log: l => world.logs.push(l), ...opts });
  const call = async (method: string, url: string, body?: unknown, token?: string, headers: Record<string, string> = {}) => {
    const r = await app(new Request('https://ghast.test' + url, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }));
    const text = await r.text();
    let data: any = text; try { data = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, data, text, headers: r.headers };
  };
  const join = async (handle: string) => (await call('POST', '/api/signup', { handle, email: `${handle}@example.com`, password: 'correct horse' })).data.token as string;
  let tick = 1_800_000_000_000;
  const stamp = () => `${++tick}-dev1`;
  const recOf = (kind: string, id: string, fields: Record<string, unknown>, project = '') => ({ kind, id, project, fields, stamps: Object.fromEntries(Object.keys(fields).map(k => [k, stamp()])) });
  /** The example's two projects as the person's own private copy, a block marked never share, and their edits. */
  const seed = async (session: string, extra: any[] = []) => {
    const records = [...demo, ...extra].map(e => recOf('entry', e.id, { ...e, example: undefined }, e.project));
    records.push(recOf('settings', 'settings', { memory: { pinned: ['c:quiet'], struck: ['c:motion'], words: {}, own: [] } }));
    for (let i = 0; i < records.length; i += 150) expect((await call('POST', '/api/sync/push', { records: records.slice(i, i + 150) }, session)).status).toBe(200);
  };
  const SECRET = { ...demo.find(e => e.project === 'Margin'), id: 'SECRET-BLOCK-1', title: 'Codename Bluebird', rationale: 'Never say Bluebird outside the studio. too bluebirdy', kind: 'decision', tags: ['principle'], alternatives: 'Tell everyone about Bluebird', neverShare: true };
  const mint = async (session: string, body: any = { name: 'Claude Code', projects: '*', days: 30 }) => call('POST', '/api/memory/tokens', body, session);
  return { call, join, seed, mint, world, env, SECRET };
};

describe('memory API: tokens and reads', () => {
  it('makes a token shown once, reads the memory with it, and writes down what was read', async () => {
    const { call, join, seed, mint, env } = make(), me = await join('mira');
    await seed(me);
    const made = await mint(me, { name: 'Claude Code', projects: ['Margin'], days: 30 });
    expect(made.status).toBe(201);
    expect(made.data.token).toMatch(/^gmem_[\w-]{43}$/);
    expect(made.data).toMatchObject({ name: 'Claude Code', projects: ['Margin'], live: true });
    // Stored only as its hash.
    const rows = await env.DB.prepare('SELECT * FROM memory_tokens').all<any>();
    expect(JSON.stringify(rows.results)).not.toContain(made.data.token);
    // The list never carries the token again.
    const list = await call('GET', '/api/memory/tokens', undefined, me);
    expect(JSON.stringify(list.data)).not.toContain(made.data.token);
    expect(list.headers.get('cache-control')).toBe('private, no-store');

    const got = await call('GET', '/api/memory?project=Margin', undefined, made.data.token);
    expect(got.status).toBe(200);
    expect(got.headers.get('cache-control')).toBe('private, no-store');
    // A rule is given in the person's own sentence; its title says only what it is about.
    expect(got.data.memory.principles.find((p: any) => p.about === 'Under five seconds')).toMatchObject({ text: 'Any capture should take less time than the thought it records.', from: 'rule' });
    expect(got.data.memory.principles.find((p: any) => p.key === 'c:quiet').pinned).toBe(true);
    expect(got.data.memory.principles[0].pos).toBeUndefined();
    expect(got.data.text).toMatch(/^# Design memory: Margin/);
    for (const [url, want] of [['/api/memory/principles?project=Margin&topic=motion', /Principles/], ['/api/memory/decisions?project=Margin&topic=stars', /No stars, words instead/], ['/api/memory/rejected?project=Margin&topic=timeline', /Dropped|Considered/], ['/api/memory/why?project=Margin&what=stars', /killed stars/]] as const) {
      const r = await call('GET', url, undefined, made.data.token);
      expect(r.status, url).toBe(200); expect(r.data.text, url).toMatch(want); expect(r.data.blocks.length, url).toBeGreaterThan(0);
    }
    const checked = await call('POST', '/api/memory/check', { project: 'Margin', description: 'A loud notification nudge' }, made.data.token);
    expect(checked.data.text).toMatch(/## Breaks\n- Goes against the principle “[^”]+” The proposal brings in notifications and pings|## Breaks\n- (Goes against|Brings back)/);
    // The verdicts as data too: each with its reason, its blocks and how sure.
    expect(checked.data.check.breaks.length).toBeGreaterThan(0);
    for (const v of checked.data.check.breaks) { expect(v.reason).toMatch(/^The proposal /); expect(['high', 'medium', 'low']).toContain(v.confidence); expect(v.cites.length).toBeGreaterThan(0); }
    const stars = await call('POST', '/api/memory/check', { project: 'Margin', description: 'add star ratings to blocks' }, made.data.token);
    expect(stars.data.check.breaks[0]).toMatchObject({ kind: 'rejected', confidence: 'high' });
    expect(stars.data.check.keeps).toEqual([]);

    const log = await call('GET', '/api/memory/log', undefined, me);
    expect(log.data.reads.map((r: any) => r.what)).toEqual(['check', 'check', 'why', 'rejected', 'decisions', 'principles', 'memory']);
    expect(log.data.reads[6]).toMatchObject({ name: 'Claude Code', project: 'Margin', status: 200 });
    expect(log.data.reads[6].ids.length).toBeGreaterThan(5);
    expect((await call('GET', '/api/memory/tokens', undefined, me)).data.tokens[0].lastUsedAt).toBeTruthy();
  });

  it('answers MCP over HTTP with the memory tools, read-only', async () => {
    const { call, join, seed, mint } = make(), me = await join('mira');
    await seed(me);
    const t = (await mint(me)).data.token;
    const rpc = (method: string, params: any = {}, id: any = 1) => call('POST', '/api/memory/mcp', { jsonrpc: '2.0', id, method, params }, t);
    expect((await rpc('initialize', { protocolVersion: '2025-06-18' })).data.result.serverInfo.name).toBe('ghast-memory');
    const tools = (await rpc('tools/list')).data.result.tools.map((x: any) => x.name);
    expect(tools).toEqual(['get_design_memory', 'get_principles', 'get_decisions', 'get_rejected', 'why_was', 'list_directions', 'get_decision_log', 'check_against_memory', 'get_standards']);
    const r = await rpc('tools/call', { name: 'get_design_memory', arguments: { project: 'Glasshouse' } });
    expect(r.data.result.content[0].text).toMatch(/^# Design memory: Glasshouse/);
    // Nothing that writes is there to call.
    expect((await rpc('tools/call', { name: 'add_note', arguments: { project: 'Margin', title: 'x' } })).data.result.isError).toBe(true);
    expect((await call('POST', '/api/memory/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' }, t)).status).toBe(202);
    expect((await call('GET', '/api/memory/mcp', undefined, t)).status).toBe(405);
    expect((await call('GET', '/api/memory/log', undefined, await (async () => { return t; })())).status).toBe(401);
  });

  it('previews what a token would see for its owner, without counting it as an agent’s read', async () => {
    const { call, join, seed, mint } = make(), me = await join('mira');
    await seed(me);
    const made = (await mint(me, { name: 'Cursor', projects: ['Glasshouse'], days: 7 })).data;
    const p = await call('GET', `/api/memory/tokens/${made.id}/preview`, undefined, me);
    expect(p.data.text).toMatch(/^# Design memory: the whole archive/);
    expect(p.data.text).not.toMatch(/Under five seconds/); // Margin's, not in this token's scope
    expect((await call('GET', '/api/memory/log', undefined, me)).data.reads).toEqual([]);
  });
});

describe('memory API: attacked', () => {
  it('refuses without a token, with a session, with a cookie, in the address, malformed or unknown', async () => {
    const { call, join, seed } = make(), me = await join('mira');
    await seed(me);
    const urls = ['/api/memory', '/api/memory/principles', '/api/memory/decisions', '/api/memory/rejected', '/api/memory/why?what=x'];
    for (const u of urls) {
      expect((await call('GET', u)).status, u).toBe(401);
      expect((await call('GET', u, undefined, me)).status, `${u} with a session`).toBe(401);
      expect((await call('GET', u, undefined, undefined, { cookie: `__Host-ghast=${me}` })).status, `${u} with a cookie`).toBe(401);
      expect((await call('GET', `${u}${u.includes('?') ? '&' : '?'}token=${me}`)).status).toBe(401);
      expect((await call('GET', u, undefined, 'gmem_short')).status).toBe(401);
      expect((await call('GET', u, undefined, 'gmem_' + 'A'.repeat(43))).status).toBe(401);
    }
    expect((await call('POST', '/api/memory/check', { description: 'x' })).status).toBe(401);
    expect((await call('POST', '/api/memory/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, me)).status).toBe(401);
  });

  it('a memory token opens nothing else: not the private copy, the account, its files, or the token list', async () => {
    const { call, join, seed, mint } = make(), me = await join('mira');
    await seed(me);
    const t = (await mint(me)).data;
    for (const [m, u] of [['GET', '/api/sync'], ['GET', '/api/sync/pull?since=0'], ['POST', '/api/sync/push'], ['GET', '/api/me'], ['GET', '/api/memory/tokens'], ['POST', '/api/memory/tokens'], ['GET', '/api/memory/log'], ['DELETE', `/api/memory/tokens/${t.id}`], ['GET', `/api/memory/tokens/${t.id}/preview`], ['POST', '/api/logout/all'], ['DELETE', '/api/me']] as const) {
      expect((await call(m, u, m === 'POST' ? {} : undefined, t.token)).status, `${m} ${u}`).toBe(401);
    }
    expect((await call('GET', '/api/me', undefined, me)).status).toBe(200); // the account is still there
    // Read-only: nothing but GET, the check, and MCP.
    for (const m of ['PUT', 'DELETE', 'PATCH', 'POST']) expect((await call(m, '/api/memory', {}, t.token)).status, m).toBe(405);
  });

  it('a token reads only the projects it names', async () => {
    const { call, join, seed, mint } = make(), me = await join('mira');
    await seed(me);
    const t = (await mint(me, { name: 'Glasshouse only', projects: ['Glasshouse'], days: 30 })).data.token;
    const whole = await call('GET', '/api/memory', undefined, t);
    expect(whole.status).toBe(200);
    expect(JSON.stringify(whole.data)).not.toMatch(/Under five seconds|"project":"Margin"/);
    expect(whole.data.allowed).toEqual(['Glasshouse']);
    const other = await call('GET', '/api/memory?project=Margin', undefined, t);
    expect(other.status).toBe(403);
    expect(JSON.stringify(other.data)).not.toMatch(/five seconds/);
    for (const u of ['/api/memory/decisions?project=Margin', '/api/memory/why?what=stars&project=Margin']) expect((await call('GET', u, undefined, t)).status, u).toBe(403);
    // Without naming a project, the words of another project's blocks are still not found.
    expect(JSON.stringify((await call('GET', '/api/memory/why?what=killed%20stars', undefined, t)).data)).not.toMatch(/a star says nothing later/);
    const mcp = await call('POST', '/api/memory/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_decisions', arguments: { project: 'Margin' } } }, t);
    expect(mcp.data.result.isError).toBe(true);
    expect(JSON.stringify(mcp.data)).not.toMatch(/No stars/);
    // The refusals are written down.
    expect((await call('GET', '/api/memory/log', undefined, me)).data.reads.filter((r: any) => r.status === 403)).toHaveLength(4);
  });

  it('a revoked token, an expired one, and every token after a new password, are refused', async () => {
    const { call, join, seed, mint, world } = make(), me = await join('mira');
    await seed(me);
    const a = (await mint(me)).data, b = (await mint(me, { name: 'Short', projects: '*', days: 1 })).data, c = (await mint(me)).data;
    expect((await call('DELETE', `/api/memory/tokens/${a.id}`, undefined, me)).status).toBe(200);
    const revoked = await call('GET', '/api/memory', undefined, a.token);
    expect(revoked.status).toBe(401); expect(revoked.data.revoked).toBe(true);
    world.t += 2 * DAY;
    const expired = await call('GET', '/api/memory', undefined, b.token);
    expect(expired.status).toBe(401); expect(expired.data.expired).toBe(true);
    expect((await call('GET', '/api/memory', undefined, c.token)).status).toBe(200);
    const next = await call('POST', '/api/me/password', { current: 'correct horse', password: 'battery staple' }, me);
    expect(next.status).toBe(200);
    expect((await call('GET', '/api/memory', undefined, c.token)).status).toBe(401);
    const list = (await call('GET', '/api/memory/tokens', undefined, next.data.token)).data.tokens;
    expect(list.every((t: any) => !t.live)).toBe(true);
  });

  it('another account can’t read, list, preview or revoke someone’s tokens, and its own token reads only its own archive', async () => {
    const { call, join, seed, mint } = make(), mira = await join('mira'), theo = await join('theo');
    await seed(mira);
    const hers = (await mint(mira)).data, his = (await mint(theo)).data;
    expect((await call('DELETE', `/api/memory/tokens/${hers.id}`, undefined, theo)).status).toBe(404);
    expect((await call('GET', `/api/memory/tokens/${hers.id}/preview`, undefined, theo)).status).toBe(404);
    expect((await call('GET', '/api/memory/tokens', undefined, theo)).data.tokens.map((t: any) => t.id)).toEqual([his.id]);
    expect((await call('GET', '/api/memory/log', undefined, theo)).data.reads).toEqual([]);
    const theirs = await call('GET', '/api/memory', undefined, his.token);
    expect(theirs.status).toBe(200);
    expect(theirs.data.memory.blocks).toBe(0);
    expect((await call('GET', '/api/memory?project=Margin', undefined, his.token)).status).toBe(403);
    expect((await call('GET', '/api/memory', undefined, hers.token)).status).toBe(200);
  });

  it('a block marked never share and a principle struck out never leave, by any address or tool', async () => {
    const { call, join, seed, mint, SECRET } = make(), me = await join('mira');
    await seed(me, [SECRET]);
    const t = (await mint(me)).data.token;
    const out: string[] = [];
    for (const u of ['/api/memory', '/api/memory?project=Margin', '/api/memory/decisions?project=Margin', '/api/memory/rejected?project=Margin', '/api/memory/principles?project=Margin', '/api/memory/decisions?topic=bluebird', '/api/memory/rejected?topic=bluebird', '/api/memory/why?what=bluebird', '/api/memory/why?what=SECRET-BLOCK-1', '/api/memory/why?what=SECRET-BL']) out.push((await call('GET', u, undefined, t)).text);
    out.push((await call('POST', '/api/memory/check', { description: 'Tell everyone about Bluebird, too bluebirdy' }, t)).text);
    for (const u of ['/api/memory/directions', '/api/memory/decision-log?project=Margin', '/api/memory/standards', '/api/memory/standards?project=Margin']) out.push((await call('GET', u, undefined, t)).text);
    for (const name of ['get_design_memory', 'get_principles', 'get_decisions', 'get_rejected', 'why_was', 'list_directions', 'get_decision_log', 'check_against_memory', 'get_standards']) {
      out.push((await call('POST', '/api/memory/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { project: 'Margin', topic: 'bluebird', what: 'SECRET-BLOCK-1', description: 'Bluebird' } } }, t)).text);
    }
    const all = out.join('\n');
    // What was asked is said back ("nothing speaks to Bluebird"); what the block holds never is: its words, its title, its id as a citation.
    const leak = all.match(/.{0,120}(outside the studio|Codename|\[SECRET-B|"SECRET-BLOCK|Tell everyone about Bluebird\.).{0,60}/i);
    expect(leak?.[0] ?? '').toBe('');
    // The person struck the principle about motion out: no agent is given it.
    expect(all).not.toMatch(/Slow in, no bounce/);
    expect(JSON.stringify((await call('GET', '/api/memory/log', undefined, me)).data)).not.toContain('SECRET-BLOCK');
  });

  it('limits: how many tokens, how long they last, what they name, and how often they read', async () => {
    const { call, join, seed, mint } = make({}, { rates: { memoryToken: [3, 3600] } }), me = await join('mira');
    await seed(me);
    expect((await mint(me, { name: 'x', projects: '*', days: 0 })).status).toBe(400);
    expect((await mint(me, { name: 'x', projects: '*', days: MEMORY_LIMITS.days + 1 })).status).toBe(400);
    expect((await mint(me, { name: 'x', projects: [], days: 3 })).status).toBe(400);
    expect((await mint(me, { name: 'x', projects: [{ a: 1 }], days: 3 })).status).toBe(400);
    expect((await mint(me, { name: 'x', projects: 'Margin', days: 3 })).status).toBe(400);
    const t = (await mint(me, { name: '<b>\u0000name</b>', projects: ['Margin'], days: 3 })).data;
    expect(t.name).toBe('<b>name</b>');
    for (let i = 0; i < 3; i++) expect((await call('GET', '/api/memory', undefined, t.token)).status).toBe(200);
    const slow = await call('GET', '/api/memory', undefined, t.token);
    expect(slow.status).toBe(429); expect(slow.headers.get('retry-after')).toBeTruthy();
    for (let i = 1; i < MEMORY_LIMITS.tokens; i++) expect((await mint(me)).status).toBe(201);
    expect((await mint(me)).data.limit).toBe(true);
  });

  it('goes with the account', async () => {
    const { call, join, seed, mint, env } = make(), me = await join('mira');
    await seed(me);
    const t = (await mint(me)).data.token;
    await call('GET', '/api/memory', undefined, t);
    expect((await call('DELETE', '/api/me', undefined, me)).status).toBe(200);
    expect((await call('GET', '/api/memory', undefined, t)).status).toBe(401);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM memory_tokens').first<any>()).n).toBe(0);
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM memory_reads').first<any>()).n).toBe(0);
  });
});

describe('service: migration 0006', () => {
  it('adds the memory tables to a database at 0005, once', async () => {
    const migrations = readMigrations(path.join(__dirname, '..', 'service', 'migrations'));
    const db = sqliteDB(':memory:', '');
    await migrate(db, migrations.filter(m => m.id < '0006'));
    expect(await migrate(db, migrations.filter(m => m.id < '0007'))).toEqual(['0006_memory']);
    expect(await migrate(db, migrations.filter(m => m.id < '0007'))).toEqual([]);
    await db.prepare("INSERT INTO memory_tokens (id, user_id, token_hash, name, created_at, expires_at) VALUES ('a', 'u', 'h', 'n', 'x', 'y')").run();
    expect((await db.prepare('SELECT projects FROM memory_tokens').first<any>()).projects).toBe('*');
  });
});

describe('memory API: directions and the decision log', () => {
  /** A project with two directions: one let go with a reason held back (never share), one chosen. */
  const directions = () => {
    const at = (d: number) => new Date(Date.parse('2026-11-20T10:00:00Z') + d * 3_600_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const block = (id: string, d: number, more: any) => ({ id, project: 'Pricing', kind: 'capture', createdAt: at(d), title: id, body: '', rationale: '', alternatives: '', link: '', tags: [], ...more });
    const project = { name: 'Pricing', directions: [
      { id: 'dtiers01', name: 'three tiers', at: at(1), state: 'abandoned', closedAt: at(5), by: 'DEAD-1' },
      { id: 'dslide01', name: 'usage slider', at: at(2), state: 'merged', closedAt: at(6), by: 'CHOSE-1' },
    ] };
    const entries = [
      block('T-1', 3, { direction: 'dtiers01', rationale: 'Anchor on the middle plan.' }),
      block('S-1', 4, { direction: 'dslide01', rationale: 'One control.', commit: 'c-shared1' }),
      block('S-2', 4.5, { direction: 'dslide01', rationale: 'One control.', commit: 'c-shared1' }),
      block('DEAD-1', 5, { kind: 'decision', title: 'Dead end: three tiers', rationale: 'Codename Bluebird pricing, never outside.', direction: 'dtiers01', closes: { direction: 'dtiers01', how: 'abandoned' }, evidence: ['T-1'], neverShare: true }),
      block('CHOSE-1', 6, { kind: 'decision', title: 'Chose usage slider', rationale: 'People said what they use; the price followed.', direction: 'dslide01', closes: { direction: 'dslide01', how: 'merged' }, evidence: ['S-1', 'S-2'] }),
    ];
    return { project, entries };
  };
  const push = async (call: any, me: string, extra: any[] = []) => {
    const { project, entries } = directions();
    let n = 1_900_000_000_000;
    const rec = (kind: string, id: string, fields: any, p = '') => ({ kind, id, project: p, fields, stamps: Object.fromEntries(Object.keys(fields).map(k => [k, `${++n}-dev1`])) });
    const { createHash } = await import('node:crypto');
    const records = [rec('project', createHash('sha256').update('project\nPricing').digest('hex').slice(0, 32), project, 'Pricing'), ...[...entries, ...extra].map(e => rec('entry', e.id, e, e.project))];
    expect((await call('POST', '/api/sync/push', { records }, me)).status).toBe(200);
  };

  it('lists directions and reads the decision log by REST and by MCP, each read written down, never what is never share', async () => {
    const { call, join, seed, mint } = make(), me = await join('mira');
    await seed(me); await push(call, me);
    const t = (await mint(me, { name: 'Cursor', projects: ['Pricing'], days: 7 })).data.token;
    const dirs = await call('GET', '/api/memory/directions', undefined, t);
    expect(dirs.status).toBe(200);
    expect(dirs.headers.get('cache-control')).toBe('private, no-store');
    expect(dirs.data.text).toContain('- usage slider [dslide01]: chosen on 2026-11-20');
    expect(dirs.data.text).toContain('Why: “People said what they use; the price followed.”');
    expect(dirs.data.text).toContain('- three tiers [dtiers01]: abandoned');
    const log = await call('GET', '/api/memory/decision-log?project=Pricing', undefined, t);
    expect(log.status).toBe(200);
    expect(log.data.text).toContain('Chose usage slider');
    expect(log.data.blocks).toEqual(expect.arrayContaining(['CHOSE-1', 'S-1', 'S-2']));
    const mcp = await call('POST', '/api/memory/mcp', { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_decision_log', arguments: { project: 'Pricing' } } }, t);
    expect(mcp.data.result.content[0].text).toContain('Chose usage slider');
    const listed = await call('POST', '/api/memory/mcp', { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_directions', arguments: {} } }, t);
    expect(listed.data.result.content[0].text).toContain('usage slider');
    // The reason for letting tiers go was marked never share: no address and no tool gives it, or its block.
    const all = [dirs.text, log.text, mcp.text, listed.text].join('\n');
    expect(all).not.toMatch(/Bluebird|DEAD-1/);
    expect(dirs.data.text).toContain('No reason the agent may read.');
    // A decision log needs a project: refused, and written down.
    expect((await call('GET', '/api/memory/decision-log', undefined, t)).status).toBe(400);
    const reads = (await call('GET', '/api/memory/log', undefined, me)).data.reads;
    expect(reads.map((r: any) => [r.what, r.status])).toEqual([['decision-log', 400], ['mcp:list_directions', 200], ['mcp:get_decision_log', 200], ['decision-log', 200], ['directions', 200]]);
    expect(reads[2].ids).toEqual(expect.arrayContaining(['CHOSE-1', 'S-1']));
  });

  it('attacked: another project\'s token, a session, a revoked token, another account, a write', async () => {
    const { call, join, seed, mint } = make(), me = await join('mira'), them = await join('otto');
    await seed(me); await push(call, me);
    const margin = (await mint(me, { name: 'Margin only', projects: ['Margin'], days: 7 })).data.token;
    expect((await call('GET', '/api/memory/decision-log?project=Pricing', undefined, margin)).status).toBe(403);
    const listed = await call('GET', '/api/memory/directions', undefined, margin);
    expect(listed.status).toBe(200);
    expect(listed.data.text).not.toMatch(/usage slider|three tiers/);
    expect((await call('POST', '/api/memory/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_decision_log', arguments: { project: 'Pricing' } } }, margin)).data.result.isError).toBe(true);
    // A session is not a memory token; nor is nothing.
    expect((await call('GET', '/api/memory/directions', undefined, me)).status).toBe(401);
    expect((await call('GET', '/api/memory/directions')).status).toBe(401);
    // Read-only, whatever is sent.
    const all = (await mint(me)).data.token;
    for (const m of ['POST', 'PUT', 'DELETE', 'PATCH']) expect((await call(m, '/api/memory/directions', {}, all)).status).toBe(405);
    // Another account's token reads its own archive, which has none of this.
    const theirs = (await mint(them)).data.token;
    expect((await call('GET', '/api/memory/directions', undefined, theirs)).data.text).toMatch(/^No directions have been opened/);
    expect((await call('GET', '/api/memory/decision-log?project=Pricing', undefined, theirs)).status).toBe(403);
    // Revoked: refused at once.
    const id = (await call('GET', '/api/memory/tokens', undefined, me)).data.tokens.find((x: any) => x.name === 'Claude Code').id;
    await call('DELETE', `/api/memory/tokens/${id}`, undefined, me);
    const gone = await call('GET', '/api/memory/directions', undefined, all);
    expect(gone.status).toBe(401); expect(gone.data.revoked).toBe(true);
  });
});
