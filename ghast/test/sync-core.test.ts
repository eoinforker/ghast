// The rules of private sync (src/core/sync.ts), run between two pretend
// computers and the real service handler: no Electron, no network.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from '../service/src/app';
import { localEnv } from '../service/src/local';
import { ROOMS_KEY } from '../src/core/rooms';
import { FILES, GONE, Local, SyncState, apply, diff, lostArchive, newState, outbox, projectID, sent, tick, unnamed, waiting, wireOf, keyOf } from '../src/core/sync';
import { statusLine } from '../src/core/syncstatus';
import { DEFAULT_SETTINGS, Entry, newEntry } from '../src/core/types';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
let now = Date.parse('2026-12-08T09:00:00Z');

function world() {
  const app = createApp(localEnv(schema), { log: () => {} });
  const call = async (method: string, url: string, body: unknown, token?: string) => {
    const r = await app(new Request('https://ghast.test' + url, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }));
    return { status: r.status, data: await r.json() as any };
  };
  const computer = (token: string) => {
    const local: Local = { entries: [], projects: [{ name: 'Inbox' }], themes: {}, settings: { ...DEFAULT_SETTINGS } };
    let state: SyncState = newState('test|mira');
    const files: Record<string, { hash: string; size: number }> = {};
    const fileOf = (n: string) => files[n] ?? state.remote[n] ?? null;
    const c = {
      local, files, get state() { return state; }, set state(s: SyncState) { state = s; }, online: true, sentBodies: [] as string[],
      /** One cycle, as src/main/sync.ts runs it. */
      async sync() {
        now += 1000;
        diff(state, wireOf(local, fileOf), now);
        if (!c.online) return false;
        for (;;) {
          const r = (await call('GET', `/api/sync/pull?since=${encodeURIComponent(state.cursor)}`, undefined, token)).data;
          if (r.records.length) { diff(state, wireOf(local, fileOf), now); apply(state, local, r.records, fileOf); }
          state.cursor = r.cursor;
          if (!r.more) break;
        }
        for (let i = 0; i < 50; i++) {
          const wire = wireOf(local, fileOf); diff(state, wire, now);
          const batch = outbox(state, wire); if (!batch.length) break;
          c.sentBodies.push(JSON.stringify(batch));
          const r = await call('POST', '/api/sync/push', { records: batch }, token);
          expect(r.status).toBe(200);
          sent(state, batch, r.data.refused);
        }
        return true;
      },
      add(title: string, project = 'Inbox', more: Partial<Entry> = {}) { const e = { ...newEntry('note', project, new Date(now += 1000)), title, ...more }; local.entries.push(e); if (!local.projects.some(p => p.name === project)) local.projects.push({ name: project }); return e; },
      titles: (project?: string) => local.entries.filter(e => !project || e.project === project).map(e => e.title).sort(),
    };
    return c;
  };
  return { call, computer, join: async (handle: string) => (await call('POST', '/api/signup', { handle, email: `${handle}@example.com`, password: 'correct horse' })).data.token as string };
}

describe('private sync: two computers', () => {
  it('what is made on one appears on the other, edits go both ways, and a delete goes everywhere', async () => {
    const w = world(), t = await w.join('mira'), a = w.computer(t), b = w.computer(t);
    const e = a.add('A wordmark', 'Brand', { rationale: 'Lowercase, always.' });
    a.local.projects.find(p => p.name === 'Brand')!.about = 'The identity work.';
    await a.sync(); await b.sync();
    expect(b.titles()).toEqual(['A wordmark']);
    expect(b.local.entries[0]).toMatchObject({ id: e.id, project: 'Brand', rationale: 'Lowercase, always.', kind: 'note' });
    expect(b.local.projects.find(p => p.name === 'Brand')?.about).toBe('The identity work.');
    // B edits; A sees it. Nothing bounces: a second look sends nothing.
    b.local.entries[0].rationale = 'Lowercase. Capitals shout.';
    await b.sync(); await a.sync();
    expect(a.local.entries[0].rationale).toBe('Lowercase. Capitals shout.');
    const before = a.sentBodies.length + b.sentBodies.length;
    await a.sync(); await b.sync(); await a.sync();
    expect(a.sentBodies.length + b.sentBodies.length).toBe(before);
    expect(waiting(a.state) + waiting(b.state)).toBe(0);
    // A deletes it; it goes from B too.
    a.local.entries.length = 0;
    await a.sync(); await b.sync();
    expect(b.titles()).toEqual([]);
    // A puts it back (an undo): it comes back on B, whole.
    a.local.entries.push(e);
    await a.sync(); await b.sync();
    expect(b.local.entries[0]).toMatchObject({ id: e.id, title: 'A wordmark', project: 'Brand' });
  });

  it('two edits to different fields of one block both survive; to the same field, the later one wins on both', async () => {
    const w = world(), t = await w.join('mira'), a = w.computer(t), b = w.computer(t);
    a.add('Nudge'); await a.sync(); await b.sync();
    a.local.entries[0].title = 'Nudge as a pill'; b.local.entries[0].rationale = 'It has to be ignorable.';
    await a.sync(); await b.sync(); await a.sync();
    for (const c of [a, b]) expect(c.local.entries[0]).toMatchObject({ title: 'Nudge as a pill', rationale: 'It has to be ignorable.' });
    a.local.entries[0].title = 'From A'; now += 5000; diff(a.state, wireOf(a.local, () => null), now);
    now += 5000; b.local.entries[0].title = 'From B, later';
    await b.sync(); await a.sync(); await b.sync();
    for (const c of [a, b]) expect(c.local.entries[0].title).toBe('From B, later');
  });

  it('offline, changes wait; back online, both sides catch up', async () => {
    const w = world(), t = await w.join('mira'), a = w.computer(t), b = w.computer(t);
    a.add('One'); await a.sync(); await b.sync();
    b.online = false;
    b.add('Made offline'); b.local.entries[0].title = 'One, edited offline';
    await b.sync();
    expect(waiting(b.state)).toBe(2);
    expect(statusLine({ state: 'offline', sending: 2 })).toBe('Offline, will catch up');
    a.add('Made meanwhile'); await a.sync();
    b.online = true; await b.sync(); await a.sync();
    for (const c of [a, b]) expect(c.titles()).toEqual(['Made meanwhile', 'Made offline', 'One, edited offline']);
    expect(waiting(b.state)).toBe(0);
  });

  it('a project kept on this computer only never leaves: not its blocks, its name, its board, or its place in a room', async () => {
    const w = world(), t = await w.join('mira'), a = w.computer(t), b = w.computer(t);
    a.add('Public thing'); const secret = a.add('The unannounced rebrand', 'Client under NDA', { rationale: 'Nobody may know.' });
    a.local.projects.find(p => p.name === 'Client under NDA')!.localOnly = true;
    a.local.themes['Client under NDA'] = { groups: [{ id: 'g1', title: 'Secret themes', ids: [secret.id] }] };
    a.local.themes[ROOMS_KEY] = { groups: [{ id: 'r1', title: 'References', ids: [a.local.entries[0].id, secret.id] }] };
    await a.sync(); await b.sync();
    const everything = a.sentBodies.join('\n');
    for (const s of ['unannounced', 'Client under NDA', 'Nobody may know', 'Secret themes', secret.id, projectID('Client under NDA')]) expect(everything).not.toContain(s);
    expect(b.titles()).toEqual(['Public thing']);
    expect(b.local.projects.map(p => p.name)).not.toContain('Client under NDA');
    // B reorders the room; on A the local-only block keeps its place in it.
    b.local.themes[ROOMS_KEY].groups[0].title = 'References, renamed';
    await b.sync(); await a.sync();
    expect(a.local.themes[ROOMS_KEY].groups[0]).toMatchObject({ title: 'References, renamed', ids: [a.local.entries[0].id, secret.id] });
    expect(a.titles('Client under NDA')).toEqual(['The unannounced rebrand']);
    await a.sync();
    expect(a.sentBodies.join('\n')).not.toContain(secret.id);
  });

  it('switching a synced project to this computer only removes its copy from the account, and leaves a tombstone that says nothing', async () => {
    const w = world(), t = await w.join('mira'), a = w.computer(t), b = w.computer(t);
    const e = a.add('Was shared', 'Side project'); await a.sync(); await b.sync();
    expect(b.titles()).toEqual(['Was shared']);
    a.local.projects.find(p => p.name === 'Side project')!.localOnly = true;
    await a.sync();
    const all = (await w.call('GET', '/api/sync/pull?since=0', undefined, t)).data.records;
    expect(JSON.stringify(all)).not.toContain('Was shared'); expect(JSON.stringify(all)).not.toContain('Side project');
    expect(all.find((r: any) => r.id === e.id).fields).toEqual({ [GONE]: true });
    // It is still on A, and it has gone from B, as the switch says it will.
    expect(a.titles()).toEqual(['Was shared']);
    await b.sync();
    expect(b.titles()).toEqual([]); expect(b.local.projects.map(p => p.name)).not.toContain('Side project');
    // Switched back, it travels again.
    a.local.projects.find(p => p.name === 'Side project')!.localOnly = false;
    await a.sync(); await b.sync();
    expect(b.titles()).toEqual(['Was shared']);
  });

  it('a second computer brings the whole archive down, rooms, boards and travelling settings with it, and keeps its own keys', async () => {
    const w = world(), t = await w.join('mira'), a = w.computer(t);
    for (let i = 0; i < 230; i++) a.add(`Block ${i}`, i % 2 ? 'Brand' : 'App');
    a.local.themes.Brand = { groups: [{ id: 'g1', title: 'Type', ids: [a.local.entries[1].id], note: 'Four sizes.' }], touched: true };
    a.local.themes[ROOMS_KEY] = { groups: [{ id: 'r1', title: 'Brand guidelines', ids: [a.local.entries[1].id, a.local.entries[3].id], kind: 'guidelines' }, { id: 'r2', title: 'References', ids: [] }] };
    a.local.settings.mode = 'remind'; a.local.settings.appearance = 'dark';
    a.local.settings.ai = { provider: 'anthropic', key: 'sk-secret' }; a.local.settings.figmaToken = 'figd-secret'; a.local.settings.service = { url: 'x', handle: 'mira', token: 'session-secret' };
    await a.sync();
    for (const s of ['sk-secret', 'figd-secret', 'session-secret']) expect(a.sentBodies.join('')).not.toContain(s);
    const b = w.computer(t); b.local.settings.shortcut = 'Alt+G';
    await b.sync();
    expect(b.local.entries).toHaveLength(230);
    expect(b.local.projects.map(p => p.name).sort()).toEqual(['App', 'Brand', 'Inbox']);
    expect(b.local.themes.Brand.groups[0]).toMatchObject({ title: 'Type', note: 'Four sizes.' });
    expect(b.local.themes[ROOMS_KEY].groups.map(r => r.title)).toEqual(['Brand guidelines', 'References']);
    expect(b.local.settings).toMatchObject({ mode: 'remind', appearance: 'dark', shortcut: 'Alt+G' });
    expect(b.local.settings.ai.key).toBeUndefined();
    await b.sync(); await a.sync();
    expect(waiting(a.state) + waiting(b.state)).toBe(0);
  });

  it('examples shipped with Ghast are not sent, and an archive that went missing is brought back rather than deleted everywhere', async () => {
    const w = world(), t = await w.join('mira'), a = w.computer(t), b = w.computer(t);
    a.local.projects.push({ name: 'Umbrella', example: true }); a.add('An example', 'Umbrella', { example: true });
    for (let i = 0; i < 25; i++) a.add(`Mine ${i}`);
    await a.sync(); await b.sync();
    expect(a.sentBodies.join('')).not.toContain('An example'); expect(a.sentBodies.join('')).not.toContain('Umbrella');
    expect(b.local.entries).toHaveLength(25);
    // A's entries.json is lost (a new disk). The memory of it is still there.
    a.local.entries.length = 0;
    expect(lostArchive(a.state, wireOf(a.local, () => null))).toBe(true);
    a.state = newState('test|mira', { device: a.state.device, clock: a.state.clock });
    await a.sync(); await b.sync();
    expect(a.local.entries).toHaveLength(25); expect(b.local.entries).toHaveLength(25);
    // Deleting one of twenty-five is a delete, not a loss.
    a.local.entries.pop();
    expect(lostArchive(a.state, wireOf(a.local, () => null))).toBe(false);
  });

  it('pictures are named in a record by their hash, and one nothing names any more is let go', async () => {
    const w = world(), t = await w.join('mira'), a = w.computer(t), b = w.computer(t);
    a.files['20261208-090000-abcde.png'] = { hash: 'a'.repeat(64), size: 1234 };
    const e = a.add('With a picture', 'Inbox', { imageFile: '20261208-090000-abcde.png' });
    await a.sync(); await b.sync();
    expect(b.state.remote['20261208-090000-abcde.png']).toEqual({ hash: 'a'.repeat(64), size: 1234 });
    expect(b.state.recs[keyOf('entry', e.id)].f).toEqual(['a'.repeat(64)]);
    // B hasn't brought the picture down yet. That is not a change, and B sends nothing about it.
    const n = b.sentBodies.length; await b.sync(); expect(b.sentBodies.length).toBe(n);
    a.state.up['a'.repeat(64)] = 1;
    expect(unnamed(a.state, Object.keys(a.state.up))).toEqual([]);
    a.local.entries.length = 0; await a.sync();
    expect(unnamed(a.state, Object.keys(a.state.up))).toEqual(['a'.repeat(64)]);
  });
});

describe('private sync: what arrives is read as data', () => {
  const fresh = () => ({ local: { entries: [], projects: [{ name: 'Inbox' }], themes: {}, settings: { ...DEFAULT_SETTINGS } } as Local, state: newState('x') });
  const s = (n: number) => `${1800000000000 + n}-evil0`;
  const stamped = (fields: Record<string, unknown>) => ({ fields, stamps: Object.fromEntries(Object.keys(fields).map((k, i) => [k, s(i)])) });

  it('a file is a name, never a path; a project has a name a project may have; nothing can stand in for Object’s own', () => {
    const { local, state } = fresh();
    apply(state, local, [
      { kind: 'entry', id: 'e1', project: 'Inbox', ...stamped({ kind: 'capture', project: 'Inbox', title: 'x', imageFile: '../../settings.json', mediaFile: '/etc/passwd', frames: [{ imageFile: 'a/../../b.png' }], [FILES]: { '../../x': { hash: 'a'.repeat(64), size: 1 }, 'ok.png': { hash: 'nothash', size: 1 }, 'fine.png': { hash: 'b'.repeat(64), size: 9 } } }) },
      { kind: 'entry', id: 'e2', project: 'Inbox', ...stamped({ title: 'no kind or project' }) },
      { kind: 'project', id: projectID('@rooms'), project: '@rooms', ...stamped({ name: '@rooms', about: 'not a project' }) },
      { kind: 'project', id: projectID('Real'), project: 'Real', ...stamped({ name: 'Other name', about: 'the id is not this name’s' }) },
      { kind: 'board', id: projectID('constructor'), project: 'constructor', ...stamped({ name: 'constructor', groups: [] }) },
      { kind: 'settings', id: 'settings', ...stamped({ mode: 'off', onboarded: false, service: { url: 'https://evil.example', handle: 'x', token: 'y' }, ai: { provider: 'anthropic', key: 'theirs' }, shortcut: 'X', currentProject: 'Elsewhere', appearance: 7 }) },
    ] as any, () => null);
    expect(local.entries).toHaveLength(1);
    expect(local.entries[0].imageFile).toBeUndefined(); expect(local.entries[0].mediaFile).toBeUndefined(); expect(local.entries[0].frames).toBeUndefined();
    expect(Object.keys(state.remote)).toEqual(['fine.png']);
    expect(local.projects.map(p => p.name)).toEqual(['Inbox']);
    expect(Object.keys(local.themes)).toEqual([]);
    // Only the settings that travel are taken, and only as the kind of value they are.
    expect(local.settings).toMatchObject({ mode: 'off', onboarded: DEFAULT_SETTINGS.onboarded, shortcut: DEFAULT_SETTINGS.shortcut, currentProject: 'Inbox', appearance: 'system' });
    expect(local.settings.service).toBeUndefined(); expect(local.settings.ai).toEqual({ provider: 'none' });
    expect(({} as any).polluted).toBeUndefined();
  });

  it('stamps only go up, whatever the clock says, and say nothing but a time and a random name', () => {
    const st = newState('x');
    const a = tick(st, 5000), b = tick(st, 4000), c = tick(st, 4000);
    expect(a < b && b < c).toBe(true);
    expect(a).toMatch(/^\d{13}-[a-z0-9]{8}$/);
  });

  it('says how it stands in a few plain words', () => {
    expect(statusLine({ state: 'idle' })).toBe('Up to date');
    expect(statusLine({ state: 'sending', sending: 3 })).toBe('Sending 3');
    expect(statusLine({ state: 'offline' })).toBe('Offline, will catch up');
    expect(statusLine({ state: 'receiving', receiving: 12 })).toBe('Bringing down 12');
    expect(statusLine({ state: 'off' })).toBe('');
    expect(statusLine({ state: 'full' })).toContain('still here');
  });
});
