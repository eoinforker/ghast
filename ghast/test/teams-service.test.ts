// Ghast for teams on the service: making a team, inviting people by link and
// by address, sharing a project, a room and a direction, the team's space,
// pictures and design memory, the team's agent tokens, the record of reads,
// retention, handing a team on, single sign-on with OIDC against a stand-in
// identity provider, and a section that attacks all of it: a member reading
// another member's private archive, a removed member, a guest reaching past
// what they were invited to, team tokens out of scope, a stranger guessing.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Env, Options, createApp } from '../service/src/app';
import { localEnv, readMigrations, sqliteDB } from '../service/src/local';
import { migrate } from '../service/src/migrate';
import { b64url } from '../src/core/oidc';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const DAY = 86_400_000;

const make = (vars: Partial<Env> = {}, opts: Options = {}) => {
  const env = { ...localEnv(schema), ...vars }, world = { t: Date.parse('2026-12-01T09:00:00Z'), logs: [] as string[] };
  const app = createApp(env, { now: () => world.t++, log: l => world.logs.push(l), ...opts });
  const raw = (method: string, url: string, body?: unknown, token?: string, headers: Record<string, string> = {}) => app(new Request('https://ghast.test' + url, {
    method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined && !(body instanceof Uint8Array) ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : body instanceof Uint8Array ? body as BodyInit : JSON.stringify(body) }));
  const call = async (method: string, url: string, body?: unknown, token?: string, headers: Record<string, string> = {}) => {
    const r = await raw(method, url, body, token, headers), text = await r.text();
    let data: any = text; try { data = JSON.parse(text); } catch { /* bytes */ }
    return { status: r.status, data, text, headers: r.headers };
  };
  const join = async (handle: string) => (await call('POST', '/api/signup', { handle, email: `${handle}@example.com`, password: 'correct horse' })).data.token as string;
  let tick = 1_800_000_000_000;
  const stamp = () => `${++tick}-dev1`;
  const rec = (kind: string, id: string, fields: Record<string, unknown>, project = '') => ({ kind, id, project, fields, stamps: Object.fromEntries(Object.keys(fields).map(k => [k, stamp()])) });
  const push = async (token: string, records: any[]) => expect((await call('POST', '/api/sync/push', { records }, token)).status).toBe(200);
  const blob = async (token: string, bytes: Uint8Array) => expect((await call('PUT', `/api/sync/blobs/${sha(bytes)}/0?size=${bytes.length}`, bytes, token, { 'content-type': 'application/octet-stream' })).status).toBe(200);
  return { call, raw, join, push, blob, rec, world, env };
};
type World = ReturnType<typeof make>;

/** Three people. Mira runs the team. Jun is a member with a project to share (Atlas) and one that stays his (Diary). Ola is a guest. */
async function three(w: World = make()) {
  const { call, join, push, blob, rec } = w;
  const mira = await join('mira'), jun = await join('jun'), ola = await join('ola');
  const pic = Uint8Array.from([...PNG, 1]), secretPic = Uint8Array.from([...PNG, 2]);
  await blob(jun, pic); await blob(jun, secretPic);
  await push(jun, [
    rec('project', 'p-atlas', { name: 'Atlas', about: 'A map app', directions: [{ id: 'dnight01', name: 'Night mode', at: '2026-11-02T10:00:00Z', state: 'abandoned', closedAt: '2026-11-05T10:00:00Z', by: 'A-DEAD' }, { id: 'dday0001', name: 'Day first', at: '2026-11-02T10:00:00Z', state: 'open' }] }),
    rec('entry', 'A-1', { project: 'Atlas', kind: 'decision', title: 'Labels over icons', rationale: 'Icons alone made people guess. Words are faster to read.', createdAt: '2026-11-01T10:00:00Z', tags: ['principle'], imageFile: 'a1.png', _files: { 'a1.png': { hash: sha(pic), size: pic.length } } }, 'Atlas'),
    rec('entry', 'A-2', { project: 'Atlas', kind: 'capture', title: 'Dark map', rationale: 'Trying night tiles', createdAt: '2026-11-03T10:00:00Z', direction: 'dnight01' }, 'Atlas'),
    rec('entry', 'A-DEAD', { project: 'Atlas', kind: 'decision', title: 'Dead end: Night mode', rationale: 'Too dark to read street names outdoors.', createdAt: '2026-11-05T10:00:00Z', closes: { direction: 'dnight01', how: 'abandoned' } }, 'Atlas'),
    rec('entry', 'A-NEVER', { project: 'Atlas', kind: 'note', title: 'Client codename Heron', rationale: 'Never say Heron outside', createdAt: '2026-11-04T10:00:00Z', neverShare: true, imageFile: 's.png', _files: { 's.png': { hash: sha(secretPic), size: secretPic.length } } }, 'Atlas'),
    rec('project', 'p-diary', { name: 'Diary' }),
    rec('entry', 'D-1', { project: 'Diary', kind: 'note', title: 'Private thoughts', rationale: 'This is mine alone, nobody reads it', createdAt: '2026-11-01T10:00:00Z', imageFile: 'd.png', _files: { 'd.png': { hash: sha(secretPic), size: secretPic.length } } }, 'Diary'),
    rec('room', 'R-1', { title: 'Brand rules', ids: ['A-1', 'D-1', 'A-NEVER'], kind: 'guidelines' }),
    rec('settings', 'settings', { memory: { pinned: [], struck: [], words: {}, own: [] } }),
  ]);
  await push(mira, [rec('project', 'p-m', { name: 'Margin' }), rec('entry', 'M-1', { project: 'Margin', kind: 'decision', title: 'No stars', rationale: 'Stars turned work into a score. Words instead.', createdAt: '2026-10-01T10:00:00Z', tags: ['principle'] }, 'Margin')]);
  const team = (await call('POST', '/api/teams', { name: 'Studio North' }, mira)).data.team;
  const invite = async (body: any, by = mira) => call('POST', `/api/teams/${team.id}/invites`, body, by);
  return { ...w, mira, jun, ola, team, invite, pic, secretPic, T: `/api/teams/${team.id}` };
}
const joined = async (s: Awaited<ReturnType<typeof three>>, who: string, body: any) => {
  const inv = await s.invite(body);
  expect(inv.status).toBe(201);
  const r = await s.call('POST', '/api/teams/join', { token: inv.data.token }, who);
  expect(r.status, JSON.stringify(r.data)).toBe(201);
  return inv.data;
};

describe('teams: making one, inviting, sharing, the space and the memory', () => {
  it('makes a team in the free preview, with no checkout anywhere', async () => {
    const s = await three();
    expect(s.team).toMatchObject({ name: 'Studio North', role: 'owner', people: 1, plan: 'team', billing: { state: 'preview', provider: null, checkout: false } });
    const plans = await s.call('GET', '/api/plans');
    expect(plans.data.plans.free.price).toBe('Free, forever');
    expect(plans.data.plans.team.preview).toBe(true);
    expect(JSON.stringify(plans.data)).not.toMatch(/checkout_url|\$\d|€\d|per seat/i);
    expect((await s.call('GET', '/api/status')).data.teams).toBe(true);
    expect((await s.call('GET', '/api/teams', undefined, s.mira)).data.teams.map((t: any) => t.name)).toEqual(['Studio North']);
    // Somebody else's list is theirs alone.
    expect((await s.call('GET', '/api/teams', undefined, s.jun)).data.teams).toEqual([]);
  });

  it('invites by link: the token is shown once, kept hashed, after a # in the link', async () => {
    const s = await three();
    const inv = await s.invite({ role: 'member' });
    expect(inv.data.token).toMatch(/^ginv_[\w-]{43}$/);
    expect(inv.data.link).toBe(`https://ghast.test/app/#join=${inv.data.token}`);
    const rows = await s.env.DB.prepare('SELECT * FROM team_invites').all<any>();
    expect(JSON.stringify(rows.results)).not.toContain(inv.data.token);
    expect(JSON.stringify((await s.call('GET', `${s.T}/invites`, undefined, s.mira)).data)).not.toContain(inv.data.token);
    const peek = await s.call('POST', '/api/teams/peek', { token: inv.data.token }, s.jun);
    expect(peek.data).toMatchObject({ team: { name: 'Studio North' }, role: 'member', by: 'mira', already: false });
    expect((await s.call('POST', '/api/teams/join', { token: inv.data.token }, s.jun)).status).toBe(201);
    // Used once: it opens nothing for anyone else.
    expect((await s.call('POST', '/api/teams/join', { token: inv.data.token }, s.ola)).status).toBe(404);
    const team = await s.call('GET', s.T, undefined, s.jun);
    expect(team.data.members.map((m: any) => [m.handle, m.role])).toEqual([['mira', 'owner'], ['jun', 'member']]);
    // The log line has the path and never a token.
    expect(s.world.logs.join('\n')).not.toContain(inv.data.token);
  });

  it('nothing of a member’s is in the team until they share it; then exactly that, read from their private copy', async () => {
    const s = await three();
    await joined(s, s.jun, { role: 'member' });
    expect((await s.call('GET', `${s.T}/space`, undefined, s.mira)).data.shares).toEqual([]);
    const shared = await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Atlas' }, s.jun);
    expect(shared.status).toBe(201);
    expect(shared.data.title).toBe('Atlas');
    const space = (await s.call('GET', `${s.T}/space`, undefined, s.mira)).data.shares;
    expect(space).toHaveLength(1);
    expect(space[0]).toMatchObject({ what: 'project', title: 'Atlas', by: { handle: 'jun' }, mine: false, available: true, project: 'jun/Atlas' });
    expect(space[0].blocks.map((b: any) => b.id).sort()).toEqual(['A-1', 'A-2', 'A-DEAD']);
    expect(space[0].blocks.find((b: any) => b.id === 'A-1')).toMatchObject({ why: 'Icons alone made people guess. Words are faster to read.', file: sha(s.pic) });
    expect(space[0].directions.map((d: any) => [d.name, d.state, d.reason])).toContainEqual(['Night mode', 'abandoned', 'Too dark to read street names outdoors.']);
    expect(space[0].decisions.some((d: any) => d.kind === 'abandoned' && d.why === 'Too dark to read street names outdoors.')).toBe(true);
    const text = JSON.stringify(space);
    expect(text).not.toContain('Heron');
    expect(text).not.toContain('Private thoughts');
    // The picture comes from Jun's private copy, to Mira, because the share holds it.
    const pic = await s.raw('GET', `${s.T}/files/${sha(s.pic)}`, undefined, s.mira);
    expect(pic.status).toBe(200);
    expect(pic.headers.get('content-type')).toBe('image/png');
    expect(pic.headers.get('cache-control')).toBe('private, max-age=3600');
    // The live grant: a why Jun writes later is what the team sees next.
    await s.push(s.jun, [s.rec('entry', 'A-2', { rationale: 'Trying night tiles for drivers' }, 'Atlas')]);
    const again = (await s.call('GET', `${s.T}/space`, undefined, s.mira)).data.shares[0];
    expect(again.blocks.find((b: any) => b.id === 'A-2').why).toBe('Trying night tiles for drivers');
  });

  it('the team’s memory is merged from what was shared, under each person’s handle, and every read is written down', async () => {
    const s = await three();
    await joined(s, s.jun, { role: 'member' });
    await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Atlas' }, s.jun);
    await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Margin' }, s.mira);
    const mem = await s.call('GET', `${s.T}/memory`, undefined, s.jun);
    expect(mem.status).toBe(200);
    expect(mem.data.projects.sort()).toEqual(['jun/Atlas', 'mira/Margin']);
    expect(mem.data.text).toMatch(/Icons alone made people guess/);
    expect(mem.data.text).toMatch(/Stars turned work into a score/);
    expect(mem.data.text).not.toMatch(/Heron|Private thoughts/);
    expect(mem.data.memory.rejected.some((r: any) => /Too dark to read street names/.test(r.why))).toBe(true);
    expect(Object.values(mem.data.owners)).toContain('jun');
    const one = await s.call('GET', `${s.T}/memory?project=Atlas`, undefined, s.mira);
    expect(one.data.project).toBe('jun/Atlas');
    expect(one.data.text).not.toMatch(/Stars turned work/);
    // The owner sees every read; Jun sees the ones that cited his blocks.
    const all = (await s.call('GET', `${s.T}/log`, undefined, s.mira)).data;
    expect(all.all).toBe(true);
    expect(all.reads.map((r: any) => [r.who, r.what])).toEqual([['@mira', 'memory'], ['@jun', 'memory']]);
    const his = (await s.call('GET', `${s.T}/log`, undefined, s.jun)).data;
    expect(his.all).toBe(false);
    expect(his.reads.every((r: any) => r.owners.includes('jun'))).toBe(true);
    expect(JSON.stringify(all)).not.toMatch(/Icons alone/);
  });

  it('a room shares only what is in it, and a direction only that direction and what closed it', async () => {
    const s = await three();
    await joined(s, s.jun, { role: 'member' });
    expect((await s.call('POST', `${s.T}/shares`, { what: 'room', ref: 'R-1' }, s.jun)).status).toBe(201);
    expect((await s.call('POST', `${s.T}/shares`, { what: 'direction', ref: 'Atlas', direction: 'dnight01' }, s.jun)).data.title).toBe('Atlas: Night mode');
    const [room, dir] = (await s.call('GET', `${s.T}/space`, undefined, s.mira)).data.shares;
    // The room holds a block of the Diary: shared with the room, as Jun chose, and nothing else of the Diary. Never the block marked never share.
    expect(room.blocks.map((b: any) => b.id).sort()).toEqual(['A-1', 'D-1']);
    expect(dir.blocks.map((b: any) => b.id).sort()).toEqual(['A-2', 'A-DEAD']);
    expect(dir.directions.map((d: any) => d.name)).toEqual(['Night mode']);
    expect(JSON.stringify(dir)).not.toContain('Day first');
    // The same share twice is one share.
    expect((await s.call('POST', `${s.T}/shares`, { what: 'room', ref: 'R-1' }, s.jun)).data.already).toBe(true);
  });

  it('what is not in the private copy can’t be shared, and says why', async () => {
    const s = await three();
    await joined(s, s.jun, { role: 'member' });
    const r = await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Kept on my laptop' }, s.jun);
    expect(r.status).toBe(400);
    expect(r.data).toMatchObject({ notSynced: true });
    expect(r.data.error).toMatch(/private copy/);
    expect((await s.call('POST', `${s.T}/shares`, { what: 'direction', ref: 'Atlas', direction: 'dnope0000' }, s.jun)).status).toBe(400);
    expect((await s.call('POST', `${s.T}/shares`, { what: 'everything' }, s.jun)).status).toBe(400);
  });

  it('withdrawing a share takes it out of the space and the memory at once', async () => {
    const s = await three();
    await joined(s, s.jun, { role: 'member' });
    const id = (await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Atlas' }, s.jun)).data.id;
    // Mira can't withdraw Jun's share as a member could not; as the owner she can take it out.
    expect((await s.call('DELETE', `${s.T}/shares/${id}`, undefined, s.jun)).status).toBe(200);
    expect((await s.call('GET', `${s.T}/space`, undefined, s.mira)).data.shares).toEqual([]);
    expect((await s.call('GET', `${s.T}/memory`, undefined, s.mira)).data.text).not.toMatch(/Icons alone/);
    expect((await s.raw('GET', `${s.T}/files/${sha(s.pic)}`, undefined, s.mira)).status).toBe(404);
  });

  it('an invitation to an address is for that address only', async () => {
    const s = await three();
    const inv = await s.invite({ role: 'member', email: 'jun@example.com' });
    expect(inv.data.mail).toBe('off');
    expect((await s.call('POST', '/api/teams/join', { token: inv.data.token }, s.ola)).status).toBe(403);
    expect((await s.call('POST', '/api/teams/join', { token: inv.data.token }, s.jun)).status).toBe(201);
  });

  it('sends the invitation by email with the inviter’s handle and the link, never the team’s name', async () => {
    const sent: any[] = [];
    const s = await three(make({ RESEND_API_KEY: 'k', MAIL_FROM: 'Ghast <hi@ghast.test>' }, { mail: { name: 'test', configured: true, send: async m => { sent.push(m); } } }));
    const inv = await s.invite({ role: 'member', email: 'jun@example.com' });
    expect(inv.data.mail).toBe('sent');
    expect(sent.at(-1).to).toBe('jun@example.com');
    expect(sent.at(-1).text).toContain('@mira');
    expect(sent.at(-1).text).toContain(inv.data.link);
    expect(sent.at(-1).text).not.toContain('Studio North');
    // With email on, the address must be confirmed before the invitation opens.
    const r = await s.call('POST', '/api/teams/join', { token: inv.data.token }, s.jun);
    expect(r.status).toBe(403);
    expect(r.data.error).toMatch(/Confirm your email/);
  });

  it('hands the team on, keeps the record for as long as it is told, and closes', async () => {
    const s = await three();
    await joined(s, s.jun, { role: 'member' });
    expect((await s.call('POST', `${s.T}/transfer`, { handle: 'jun' }, s.jun)).status).toBe(403);
    expect((await s.call('POST', `${s.T}/transfer`, { handle: 'jun' }, s.mira)).status).toBe(200);
    const after = (await s.call('GET', s.T, undefined, s.jun)).data.members.map((m: any) => [m.handle, m.role]);
    expect(after).toEqual([['jun', 'owner'], ['mira', 'admin']]);
    // Retention: reads older than the setting go.
    await s.call('GET', `${s.T}/memory`, undefined, s.mira);
    expect((await s.call('PATCH', s.T, { retentionDays: 3 }, s.jun)).status).toBe(400);
    expect((await s.call('PATCH', s.T, { retentionDays: 30 }, s.jun)).data.team.retentionDays).toBe(30);
    s.world.t += 31 * DAY;
    expect((await s.call('GET', `${s.T}/log`, undefined, s.jun)).data.reads).toEqual([]);
    const events = (await s.call('GET', `${s.T}/audit`, undefined, s.jun)).data.events;
    expect(events).toEqual([]);
    expect((await s.call('DELETE', s.T, { confirm: 'wrong' }, s.jun)).status).toBe(400);
    expect((await s.call('DELETE', s.T, { confirm: 'Studio North' }, s.jun)).status).toBe(200);
    expect((await s.call('GET', s.T, undefined, s.mira)).status).toBe(404);
    expect((await s.env.DB.prepare('SELECT COUNT(*) AS n FROM team_reads').first<any>()).n).toBe(0);
  });

  it('writes down what admins did, in handles and plain words', async () => {
    const s = await three();
    await joined(s, s.jun, { role: 'member' });
    await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Atlas' }, s.jun);
    await s.call('PATCH', `${s.T}/members/jun`, { role: 'admin' }, s.mira);
    const events = (await s.call('GET', `${s.T}/audit`, undefined, s.mira)).data.events.map((e: any) => `${e.actor} ${e.action}`);
    expect(events).toEqual(['mira made @jun an admin', 'jun shared a project', 'jun joined', 'mira invited by link', 'mira made the team']);
    expect((await s.call('GET', `${s.T}/audit`, undefined, s.jun)).status).toBe(200);
  });
});

describe('teams: the team’s agent tokens and the memory API', () => {
  it('a team token reads the team’s memory through the same API, and only that', async () => {
    const s = await three();
    await joined(s, s.jun, { role: 'member' });
    await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Atlas' }, s.jun);
    await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Margin' }, s.mira);
    // Members don't make team tokens; the owner and admins do.
    expect((await s.call('POST', `${s.T}/tokens`, { name: 'x', projects: '*', days: 30 }, s.jun)).status).toBe(403);
    const made = await s.call('POST', `${s.T}/tokens`, { name: 'Cursor', projects: ['jun/Atlas'], days: 30 }, s.mira);
    expect(made.status).toBe(201);
    expect(made.data.token).toMatch(/^gorg_[\w-]{43}$/);
    expect(JSON.stringify((await s.env.DB.prepare('SELECT * FROM team_tokens').all()).results)).not.toContain(made.data.token);
    const t = made.data.token;
    const got = await s.call('GET', '/api/memory', undefined, t);
    expect(got.status).toBe(200);
    expect(got.data.text).toMatch(/Icons alone made people guess/);
    expect(got.data.text).not.toMatch(/Stars turned work/);
    expect(got.data.allowed).toEqual(['jun/Atlas']);
    // Out of scope: written down, refused.
    expect((await s.call('GET', '/api/memory?project=mira/Margin', undefined, t)).status).toBe(403);
    const rpc = await s.call('POST', '/api/memory/mcp', { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, t);
    expect(rpc.data.result.serverInfo.name).toBe('ghast-team-memory');
    const log = await s.call('POST', '/api/memory/mcp', { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_decision_log', arguments: { project: 'Atlas' } } }, t);
    expect(log.data.result.content[0].text).toMatch(/Too dark to read street names/);
    const reads = (await s.call('GET', `${s.T}/log`, undefined, s.mira)).data.reads;
    expect(reads.map((r: any) => [r.who, r.what, r.status])).toEqual([['Cursor', 'mcp:get_decision_log', 200], ['Cursor', 'memory', 403], ['Cursor', 'memory', 200]]);
    expect(reads[0].owners).toEqual(['jun']);
    // Jun sees the reads that cited his blocks.
    expect((await s.call('GET', `${s.T}/log`, undefined, s.jun)).data.reads.map((r: any) => r.what)).toEqual(['mcp:get_decision_log', 'memory']);
  });

  it('a team token opens nothing but the memory, and a revoked one nothing at all', async () => {
    const s = await three();
    const t = (await s.call('POST', `${s.T}/tokens`, { name: 'Agent', projects: '*', days: 30 }, s.mira)).data;
    for (const [m, u] of [['GET', '/api/sync'], ['GET', '/api/me'], ['GET', '/api/teams'], ['GET', s.T], ['GET', `${s.T}/space`], ['GET', `${s.T}/memory`], ['GET', '/api/memory/tokens'], ['GET', '/api/memory/log'], ['POST', `${s.T}/tokens`]] as const)
      expect((await s.call(m, u, m === 'POST' ? { name: 'x', projects: '*', days: 1 } : undefined, t.token)).status, u).toBe(401);
    expect((await s.call('DELETE', `${s.T}/tokens/${t.id}`, undefined, s.mira)).status).toBe(200);
    const r = await s.call('GET', '/api/memory', undefined, t.token);
    expect(r.status).toBe(401);
    expect(r.data.revoked).toBe(true);
    // A person's own memory token reads their own memory, never the team's.
    const mine = (await s.call('POST', '/api/memory/tokens', { name: 'Mine', projects: '*', days: 30 }, s.jun)).data.token;
    expect((await s.call('GET', '/api/memory', undefined, mine)).data.text).not.toMatch(/Stars turned work/);
  });

  it('a token of one team reads nothing of another', async () => {
    const s = await three();
    await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Margin' }, s.mira);
    const other = (await s.call('POST', '/api/teams', { name: 'Elsewhere' }, s.jun)).data.team;
    await s.call('POST', `/api/teams/${other.id}/shares`, { what: 'project', ref: 'Atlas' }, s.jun);
    const t = (await s.call('POST', `/api/teams/${other.id}/tokens`, { name: 'A', projects: '*', days: 3 }, s.jun)).data.token;
    const got = await s.call('GET', '/api/memory', undefined, t);
    expect(got.data.text).toMatch(/Icons alone/);
    expect(got.data.text).not.toMatch(/Stars turned/);
    expect((await s.call('GET', '/api/memory?project=mira/Margin', undefined, t)).status).toBe(403);
  });
});

describe('teams, handled roughly: who can read what', () => {
  it('a member never reads another member’s private archive: not by the space, the memory, the pictures or the sync API', async () => {
    const s = await three();
    await joined(s, s.jun, { role: 'member' });
    await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Atlas' }, s.jun);
    // The never-share picture and the Diary's picture: the same bytes, held by Jun, in no share Mira may see.
    expect((await s.raw('GET', `${s.T}/files/${sha(s.secretPic)}`, undefined, s.mira)).status).toBe(404);
    expect((await s.call('GET', `${s.T}/memory?project=Diary`, undefined, s.mira)).status).toBe(404);
    const mem = (await s.call('GET', `${s.T}/memory`, undefined, s.mira)).data.text;
    expect(mem).not.toMatch(/Heron|Private thoughts|mine alone/);
    // The private archive answers its own account only.
    const pulled = await s.call('GET', '/api/sync/pull?since=0', undefined, s.mira);
    expect(JSON.stringify(pulled.data)).not.toMatch(/Atlas|Diary|Heron/);
    expect((await s.raw('GET', `/api/sync/blobs/${sha(s.pic)}/0`, undefined, s.mira)).status).toBe(404);
    // Sharing someone else's project is sharing nothing: a share reads the sharer's own copy.
    expect((await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Diary' }, s.mira)).status).toBe(400);
    // A share can't be taken out by a member who didn't make it.
    const mine = (await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Margin' }, s.mira)).data.id;
    expect((await s.call('DELETE', `${s.T}/shares/${mine}`, undefined, s.jun)).status).toBe(403);
  });

  it('a removed member loses everything at once, and what they shared leaves with them', async () => {
    const s = await three();
    await joined(s, s.jun, { role: 'member' });
    await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Atlas' }, s.jun);
    await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Margin' }, s.mira);
    expect((await s.call('GET', `${s.T}/space`, undefined, s.jun)).status).toBe(200);
    expect((await s.call('DELETE', `${s.T}/members/jun`, undefined, s.mira)).status).toBe(200);
    for (const u of [s.T, `${s.T}/space`, `${s.T}/memory`, `${s.T}/log`, `${s.T}/invites`])
      expect((await s.call('GET', u, undefined, s.jun)).status, u).toBe(404);
    expect((await s.raw('GET', `${s.T}/files/${sha(s.pic)}`, undefined, s.jun)).status).toBe(404);
    expect((await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Atlas' }, s.jun)).status).toBe(404);
    expect((await s.call('GET', '/api/teams', undefined, s.jun)).data.teams).toEqual([]);
    // His work is no longer the team's.
    const space = (await s.call('GET', `${s.T}/space`, undefined, s.mira)).data.shares;
    expect(space.map((x: any) => x.title)).toEqual(['Margin']);
    expect((await s.call('GET', `${s.T}/memory`, undefined, s.mira)).data.text).not.toMatch(/Icons alone/);
  });

  it('a removed admin’s team tokens stop working', async () => {
    const s = await three();
    await joined(s, s.jun, { role: 'admin' });
    const t = (await s.call('POST', `${s.T}/tokens`, { name: 'Jun’s agent', projects: '*', days: 30 }, s.jun)).data.token;
    expect((await s.call('GET', '/api/memory', undefined, t)).status).toBe(200);
    await s.call('DELETE', `${s.T}/members/jun`, undefined, s.mira);
    expect((await s.call('GET', '/api/memory', undefined, t)).status).toBe(401);
  });

  it('a guest sees only what they were invited to', async () => {
    const s = await three();
    await joined(s, s.jun, { role: 'member' });
    const atlas = (await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Atlas' }, s.jun)).data.id;
    const margin = (await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Margin' }, s.mira)).data.id;
    // A guest is invited to something, or not at all; and only to what is in this team.
    expect((await s.invite({ role: 'guest' })).status).toBe(400);
    expect((await s.invite({ role: 'guest', shares: ['0'.repeat(24)] })).status).toBe(400);
    await joined(s, s.ola, { role: 'guest', shares: [margin] });
    const space = (await s.call('GET', `${s.T}/space`, undefined, s.ola)).data.shares;
    expect(space.map((x: any) => x.title)).toEqual(['Margin']);
    const mem = (await s.call('GET', `${s.T}/memory`, undefined, s.ola)).data;
    expect(mem.projects).toEqual(['mira/Margin']);
    expect(mem.text).not.toMatch(/Icons alone/);
    expect((await s.call('GET', `${s.T}/memory?project=Atlas`, undefined, s.ola)).status).toBe(404);
    expect((await s.raw('GET', `${s.T}/files/${sha(s.pic)}`, undefined, s.ola)).status).toBe(404);
    // A guest sees no list of people, makes no shares, no invitations, no tokens, reads no record.
    expect((await s.call('GET', s.T, undefined, s.ola)).data.members.map((m: any) => m.handle)).toEqual(['ola']);
    expect((await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Anything' }, s.ola)).status).toBe(403);
    for (const [m, u, b] of [['POST', `${s.T}/invites`, { role: 'member' }], ['POST', `${s.T}/tokens`, { name: 'x', projects: '*', days: 1 }], ['GET', `${s.T}/log`], ['GET', `${s.T}/audit`], ['PATCH', `${s.T}/members/jun`, { role: 'guest' }], ['DELETE', `${s.T}/shares/${atlas}`]] as const)
      expect((await s.call(m, u, b, s.ola)).status, u).toBe(403);
    // Given Atlas as well, then it is there; taken off, gone.
    await s.call('PUT', `${s.T}/guests/ola`, { shares: [margin, atlas] }, s.mira);
    expect((await s.call('GET', `${s.T}/space`, undefined, s.ola)).data.shares).toHaveLength(2);
    await s.call('PUT', `${s.T}/guests/ola`, { shares: [] }, s.mira);
    expect((await s.call('GET', `${s.T}/space`, undefined, s.ola)).data.shares).toEqual([]);
  });

  it('roles are given only as far as the giver may', async () => {
    const s = await three();
    await joined(s, s.jun, { role: 'admin' });
    await joined(s, s.ola, { role: 'member' });
    // An admin can't make an admin, invite one, demote the owner, or remove another admin's peer the owner.
    expect((await s.call('PATCH', `${s.T}/members/ola`, { role: 'admin' }, s.jun)).status).toBe(403);
    expect((await s.invite({ role: 'admin' }, s.jun)).status).toBe(400);
    expect((await s.call('PATCH', `${s.T}/members/mira`, { role: 'member' }, s.jun)).status).toBe(403);
    expect((await s.call('DELETE', `${s.T}/members/mira`, undefined, s.jun)).status).toBe(403);
    expect((await s.call('PATCH', `${s.T}/members/jun`, { role: 'owner' }, s.mira)).status).toBe(403);
    // The owner can't leave without handing on.
    expect((await s.call('DELETE', `${s.T}/members/mira`, undefined, s.mira)).status).toBe(400);
    // A member leaves on their own.
    expect((await s.call('DELETE', `${s.T}/members/ola`, undefined, s.ola)).status).toBe(200);
    // Becoming a guest takes back what they had brought in.
    await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Atlas' }, s.jun);
    await s.call('PATCH', `${s.T}/members/jun`, { role: 'guest' }, s.mira);
    expect((await s.call('GET', `${s.T}/space`, undefined, s.mira)).data.shares).toEqual([]);
  });

  it('to anyone outside it, a team doesn’t exist; and a stranger’s guesses go nowhere', async () => {
    const s = await three();
    const fake = '0'.repeat(24);
    for (const u of [s.T, `${s.T}/space`, `/api/teams/${fake}`, `/api/teams/${fake}/space`])
      expect((await s.call('GET', u, undefined, s.jun)).status, u).toBe(404);
    expect((await s.call('GET', s.T)).status).toBe(401);
    expect((await s.call('POST', '/api/teams/join', { token: 'ginv_' + 'a'.repeat(43) }, s.jun)).status).toBe(404);
    expect((await s.call('POST', '/api/teams/join', { token: 'nonsense' }, s.jun)).status).toBe(404);
    expect((await s.call('GET', '/api/memory', undefined, 'gorg_' + 'a'.repeat(43))).status).toBe(401);
    expect((await s.call('GET', '/api/memory', undefined, 'gorg_short')).status).toBe(401);
    // Revoked and expired invitations open nothing.
    const inv = await s.invite({ role: 'member', days: 1 });
    s.world.t += 2 * DAY;
    expect((await s.call('POST', '/api/teams/join', { token: inv.data.token }, s.jun)).status).toBe(404);
    const inv2 = await s.invite({ role: 'member' });
    await s.call('DELETE', `${s.T}/invites/${inv2.data.invite.id}`, undefined, s.mira);
    expect((await s.call('POST', '/api/teams/join', { token: inv2.data.token }, s.jun)).status).toBe(404);
    // A team name of any length, with control characters, is kept as words.
    const odd = await s.call('POST', '/api/teams', { name: 'A\u0000B\n' + 'x'.repeat(500) }, s.jun);
    expect(odd.data.team.name).toMatch(/^A B x+$/);
    expect(odd.data.team.name.length).toBe(60);
  });

  it('limits are configuration, said in words', async () => {
    const s = await three(make({ TEAM_MAX_TEAMS: '1', TEAM_MAX_PEOPLE: '2' }));
    const second = await s.call('POST', '/api/teams', { name: 'Two' }, s.mira);
    expect(second.status).toBe(403);
    expect(second.data.limit).toBe(true);
    await joined(s, s.jun, { role: 'member' });
    const inv = await s.invite({ role: 'member' });
    const r = await s.call('POST', '/api/teams/join', { token: inv.data.token }, s.ola);
    expect(r.status).toBe(403);
    expect((await s.call('GET', '/api/plans')).data.limits).toMatchObject({ teams: 1, people: 2 });
  });

  it('deleting an account hands its team on, and takes its shares out of every team', async () => {
    const s = await three();
    await joined(s, s.jun, { role: 'member' });
    await s.call('POST', `${s.T}/shares`, { what: 'project', ref: 'Margin' }, s.mira);
    expect((await s.call('DELETE', '/api/me', undefined, s.mira)).status).toBe(200);
    const team = (await s.call('GET', s.T, undefined, s.jun)).data;
    expect(team.members.map((m: any) => [m.handle, m.role])).toEqual([['jun', 'owner']]);
    expect((await s.call('GET', `${s.T}/space`, undefined, s.jun)).data.shares).toEqual([]);
    // A team with nobody else in it closes with its owner.
    const alone = (await s.call('POST', '/api/teams', { name: 'Solo' }, s.ola)).data.team;
    await s.call('DELETE', '/api/me', undefined, s.ola);
    expect(await s.env.DB.prepare('SELECT * FROM teams WHERE id = ?').bind(alone.id).first()).toBeNull();
  });

  it('a new password ends the team tokens its owner made', async () => {
    const s = await three();
    const t = (await s.call('POST', `${s.T}/tokens`, { name: 'A', projects: '*', days: 3 }, s.mira)).data.token;
    await s.call('POST', '/api/me/password', { current: 'correct horse', password: 'battery staple' }, s.mira);
    expect((await s.call('GET', '/api/memory', undefined, t)).status).toBe(401);
  });
});

describe('teams: single sign-on with OIDC, against a stand-in identity provider', () => {
  async function idp() {
    const keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
    const jwk = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'k1', use: 'sig' };
    const state = { nonce: '', sub: 'user-123', email: 'jun@north.example', aud: 'ghast-client', verifier: '', got: [] as string[] };
    const sign = async (claims: any) => {
      const enc = (o: any) => b64url(new TextEncoder().encode(JSON.stringify(o)));
      const data = `${enc({ alg: 'RS256', kid: 'k1', typ: 'JWT' })}.${enc(claims)}`;
      return `${data}.${b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(data))))}`;
    };
    const fetcher = (async (input: any, init?: any) => {
      const u = new URL(String(input));
      state.got.push(u.pathname);
      if (u.pathname === '/.well-known/openid-configuration') return Response.json({ issuer: 'https://idp.test', authorization_endpoint: 'https://idp.test/authorize', token_endpoint: 'https://idp.test/token', jwks_uri: 'https://idp.test/jwks' });
      if (u.pathname === '/jwks') return Response.json({ keys: [jwk] });
      if (u.pathname === '/token') {
        const form = new URLSearchParams(init.body);
        state.verifier = form.get('code_verifier') ?? '';
        if (form.get('code') !== 'good-code') return new Response('{}', { status: 400 });
        const now = Math.floor(Date.parse('2026-12-01T09:00:00Z') / 1000);
        return Response.json({ id_token: await sign({ iss: 'https://idp.test', sub: state.sub, aud: state.aud, exp: now + 3600, iat: now, nonce: state.nonce, email: state.email, email_verified: true }) });
      }
      return new Response('', { status: 404 });
    }) as typeof fetch;
    return { fetcher, state };
  }

  it('links a member’s account to the company’s identity, and a team that requires it waits for that link', async () => {
    const p = await idp();
    const s = await three(make({}, { fetch: p.fetcher }));
    await joined(s, s.jun, { role: 'member' });
    // SAML is said not to be built, not pretended.
    const saml = await s.call('PUT', `${s.T}/sso`, { kind: 'saml', entityId: 'x' }, s.mira);
    expect(saml.status).toBe(501);
    expect(saml.data.error).toMatch(/SAML isn’t built/);
    expect((await s.call('PUT', `${s.T}/sso`, { kind: 'oidc', issuer: 'http://idp.test', clientId: 'ghast-client' }, s.mira)).status).toBe(400);
    expect((await s.call('PUT', `${s.T}/sso`, { kind: 'oidc', issuer: 'https://idp.test', clientId: 'ghast-client', domain: 'north.example', required: true }, s.jun)).status).toBe(403);
    const set = await s.call('PUT', `${s.T}/sso`, { kind: 'oidc', issuer: 'https://idp.test', clientId: 'ghast-client', domain: 'north.example', required: true }, s.mira);
    expect(set.status).toBe(200);
    expect(set.data.redirect).toBe('https://ghast.test/sso/callback');
    // Required: Jun is kept out until he signs in with it. The owner never is, so a wrong setting can't lock a team.
    const kept = await s.call('GET', `${s.T}/space`, undefined, s.jun);
    expect(kept.status).toBe(403);
    expect(kept.data.sso).toBe(true);
    expect((await s.call('GET', `${s.T}/space`, undefined, s.mira)).status).toBe(200);
    const start = await s.call('POST', `${s.T}/sso/start`, {}, s.jun);
    const go = new URL(start.data.url);
    expect(go.origin + go.pathname).toBe('https://idp.test/authorize');
    expect(go.searchParams.get('code_challenge_method')).toBe('S256');
    expect(go.searchParams.get('client_id')).toBe('ghast-client');
    p.state.nonce = go.searchParams.get('nonce')!;
    const state = go.searchParams.get('state')!;
    // A wrong code, then a forged state, then the real thing.
    expect((await s.raw('GET', `/sso/callback?state=${state}&code=bad`)).status).toBe(400);
    const again = await s.call('POST', `${s.T}/sso/start`, {}, s.jun);
    const go2 = new URL(again.data.url); p.state.nonce = go2.searchParams.get('nonce')!;
    expect((await s.raw('GET', `/sso/callback?state=${'x'.repeat(43)}&code=good-code`)).status).toBe(400);
    const back = await s.raw('GET', `/sso/callback?state=${go2.searchParams.get('state')}&code=good-code`);
    expect(back.status).toBe(200);
    expect(back.headers.get('cache-control')).toBe('no-store');
    expect(await back.text()).toMatch(/linked to your company’s sign-in/);
    expect(await (async () => { const v = p.state.verifier; const h = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))); return h; })()).toBe(go2.searchParams.get('code_challenge'));
    expect((await s.call('GET', `${s.T}/space`, undefined, s.jun)).status).toBe(200);
    // Used once.
    expect((await s.raw('GET', `/sso/callback?state=${go2.searchParams.get('state')}&code=good-code`)).status).toBe(400);
    // Thirty days on, the link is old and he is asked again.
    s.world.t += 31 * DAY;
    expect((await s.call('GET', `${s.T}/space`, undefined, s.jun)).status).toBe(403);
    expect((await s.call('GET', s.T, undefined, s.mira)).data.members.find((m: any) => m.handle === 'jun').sso).toBe(true);
  });

  it('refuses an identity outside the team’s domain, a token for another client, and one identity for two accounts', async () => {
    const p = await idp();
    const s = await three(make({}, { fetch: p.fetcher }));
    await joined(s, s.jun, { role: 'member' });
    await joined(s, s.ola, { role: 'member' });
    await s.call('PUT', `${s.T}/sso`, { kind: 'oidc', issuer: 'https://idp.test', clientId: 'ghast-client', domain: 'north.example' }, s.mira);
    const attempt = async (token: string) => {
      const u = new URL((await s.call('POST', `${s.T}/sso/start`, {}, token)).data.url);
      p.state.nonce = u.searchParams.get('nonce')!;
      const r = await s.raw('GET', `/sso/callback?state=${u.searchParams.get('state')}&code=good-code`);
      return { status: r.status, text: await r.text() };
    };
    p.state.email = 'jun@elsewhere.example';
    expect((await attempt(s.jun)).text).toMatch(/only addresses at north.example/);
    p.state.email = 'jun@north.example'; p.state.aud = 'someone-else';
    expect((await attempt(s.jun)).text).toMatch(/different client/);
    p.state.aud = 'ghast-client';
    expect((await attempt(s.jun)).status).toBe(200);
    expect((await attempt(s.ola)).text).toMatch(/already linked to someone else/);
  });
});

describe('teams: migration 0008', () => {
  it('adds the teams’ tables to a database at 0007, once', async () => {
    const migrations = readMigrations(path.join(__dirname, '..', 'service', 'migrations'));
    const db = sqliteDB(':memory:', '');
    await migrate(db, migrations.filter(m => m.id < '0008'));
    expect(await migrate(db, migrations.filter(m => m.id < '0009'))).toEqual(['0008_teams']);
    expect(await migrate(db, migrations.filter(m => m.id < '0009'))).toEqual([]);
    expect(await db.prepare("SELECT name FROM sqlite_master WHERE name = 'team_shares'").first()).toBeTruthy();
  });
});
