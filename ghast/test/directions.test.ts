// Design version control with reasons, as rules: a capture kept with its
// why is a commit (several can share one), a direction is a named branch
// of a project, merged or abandoned only with a reason; the history of
// reasons, the diff of reasons between two points or two directions, the
// decision log and its exports; git branches and Figma versions on their
// directions; what travels with sync and what arrives read as data; what
// an agent may read, and what it may never.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from '../service/src/app';
import { localEnv } from '../service/src/local';
import {
  Direction, cleanDirections, cleanVersioning, closeDirection, commitTogether, commitsOf, compareDirections, currentDirection, decisionLog,
  directionOfBranch, directionOfVersion, directionOp, directionsText, figmaVersion, gitPlan, history, keepWhy, keptLine, logHTML, logMarkdown, mergedBranch, openDirection,
  placeOnDirection, reasonsBetween, switchDirection,
} from '../src/core/directions';
import { buildMemory, checkAgainst, fromRecords, memoryMarkdown } from '../src/core/memory';
import { MEMORY_TOOLS, callMemoryTool, narrow } from '../src/core/memorytools';
import { LENSES, renderHTML, skeleton } from '../src/core/story';
import { Local, SyncState, apply, diff, newState, outbox, sent, wireOf } from '../src/core/sync';
import { DEFAULT_SETTINGS, Entry, ProjectMeta, newEntry } from '../src/core/types';
import { GhastMCP, READS_FILE } from '../src/mcp/server';

const T0 = Date.parse('2026-12-01T09:00:00Z');
let clock = T0;
const at = () => (clock += 60_000);
const block = (fields: Partial<Entry>, project = 'Pricing'): Entry => Object.assign(newEntry(fields.kind ?? 'capture', project, new Date(at())), fields);

/** A project, worked the way the e2e works it: two directions, captures on each, one let go, one chosen. */
function worked() {
  clock = T0;
  let p: ProjectMeta = { name: 'Pricing' };
  const entries: Entry[] = [];
  const add = (e: Entry) => { placeOnDirection(e, [p]); entries.push(e); return e; };
  const run = (op: unknown) => { const r = directionOp(p, entries, op, at()); if ('error' in r) throw new Error(r.error); p = { ...p, ...r.patch }; if (!p.direction) delete p.direction; if (r.add) entries.push(r.add); return r; };
  const base = add(block({ title: 'Pricing page, as it is', imageFile: 'base.png', rationale: 'Where we start: one plan, no tiers.' }));
  const tiers = run({ act: 'open', name: 'three tiers' }).id!;
  const t1 = add(block({ title: 'Three tiers, first pass', imageFile: 't1.png' }));
  Object.assign(t1, keepWhy(t1, 'Anchor on the middle plan.', at()));
  const t2 = add(block({ title: 'Three tiers, with a table', imageFile: 't2.png' }));
  const slider = run({ act: 'open', name: 'usage slider' }).id!;
  const s1 = add(block({ title: 'A slider for seats', imageFile: 's1.png' }));
  const s2 = add(block({ title: 'Slider, price follows', imageFile: 's2.png' }));
  const c = commitTogether(entries, [s1.id, s2.id], 'One control, and the price answers it.', at());
  if ('error' in c) throw new Error(c.error);
  for (const { id, patch } of c.patches) Object.assign(entries.find(e => e.id === id)!, patch);
  const dead = run({ act: 'abandon', id: tiers, reason: 'Three tiers made people compare, not choose. Too much table.' }).add!;
  const chose = run({ act: 'merge', id: slider, reason: 'People said what they use; the price followed. Calmer.' }).add!;
  return { get p() { return p; }, entries, base, tiers, slider, t1, t2, s1, s2, dead, chose, commit: c.id };
}

describe('version control: commits', () => {
  it('a why kept with a capture is a commit, kept-at set once; several kept with one why are one commit', () => {
    const w = worked();
    expect(w.t1.keptAt).toBeTruthy();
    const again = keepWhy(w.t1, 'Anchor on the middle plan, reworded.', at());
    expect(again.keptAt).toBeUndefined();
    expect(keepWhy({ rationale: '', keptAt: undefined }, '   ', 0)).toEqual({ rationale: '' });
    const commits = commitsOf(w.entries);
    const shared = commits.find(c => c.id === w.commit)!;
    expect(shared.ids).toEqual([w.s1.id, w.s2.id]);
    expect(shared.why).toBe('One control, and the price answers it.');
    expect(shared.direction).toBe(w.slider);
    // Decisions that close a direction are not commits; captures without a why are not either.
    expect(commits.some(c => c.ids.includes(w.dead.id) || c.ids.includes(w.t2.id))).toBe(false);
    expect(keptLine(w.s1, w.entries, w.p)).toBe('Kept with a reason · together with 1 other · on usage slider');
    expect(keptLine(w.t2, w.entries, w.p)).toBe('');
  });
  it('one why is required, and only blocks that exist are kept with it', () => {
    const w = worked();
    expect(commitTogether(w.entries, [w.t2.id], '  ', at())).toEqual({ error: 'Write the why they share.' });
    expect(commitTogether(w.entries, ['nope'], 'x', at())).toEqual({ error: 'Those blocks are gone.' });
    const one = commitTogether(w.entries, [w.t2.id, 'nope'], 'Just this.', at());
    expect('error' in one ? null : one.patches).toHaveLength(1);
    expect('error' in one ? null : one.id).toBe('');
  });
});

describe('version control: directions', () => {
  it('opens one as current, puts new captures on it, and refuses a name already open', () => {
    const p: ProjectMeta = { name: 'Onboarding' };
    const r = openDirection(p, '  dark   onboarding ', T0);
    if ('error' in r) throw new Error(r.error);
    const q = { ...p, ...r.patch };
    expect(currentDirection(q)).toMatchObject({ name: 'dark onboarding', state: 'open' });
    expect(openDirection(q, 'Dark Onboarding', T0)).toEqual({ error: '“Dark Onboarding” is already a direction here.' });
    expect(openDirection(q, '   ', T0)).toEqual({ error: 'Give the direction a name.' });
    const e = placeOnDirection(newEntry('capture', 'Onboarding'), [q]);
    expect(e.direction).toBe(r.id);
    // Histories say where they go themselves; another project is not on it.
    expect(placeOnDirection({ ...newEntry('iteration', 'Onboarding'), origin: 'git' }, [q]).direction).toBeUndefined();
    expect(placeOnDirection(newEntry('capture', 'Elsewhere'), [q]).direction).toBeUndefined();
    // Back to the project's own line.
    const back = switchDirection(q, null);
    expect('error' in back ? null : back.patch).toEqual({ direction: undefined });
  });
  it('merges and abandons only with a reason, as a decision block with its evidence, and never twice', () => {
    const w = worked();
    const tiers = w.p.directions!.find(d => d.id === w.tiers)!, slider = w.p.directions!.find(d => d.id === w.slider)!;
    expect(tiers).toMatchObject({ state: 'abandoned', by: w.dead.id });
    expect(slider).toMatchObject({ state: 'merged', by: w.chose.id });
    expect(w.p.direction).toBeUndefined();
    expect(w.dead).toMatchObject({ kind: 'decision', title: 'Dead end: three tiers', closes: { direction: w.tiers, how: 'abandoned' }, direction: w.tiers });
    expect(w.dead.evidence).toEqual([w.t1.id, w.t2.id]);
    expect(w.chose).toMatchObject({ title: 'Chose usage slider', rationale: 'People said what they use; the price followed. Calmer.' });
    expect(w.chose.evidence).toEqual([w.s1.id, w.s2.id]);
    expect(closeDirection(w.p, w.entries, w.slider, 'abandoned', 'changed my mind', at())).toEqual({ error: '“usage slider” is already chosen.' });
    const p2 = { name: 'X', directions: [{ id: 'dabcde1', name: 'a', at: '2026-12-01T00:00:00Z', state: 'open' as const }] };
    expect(closeDirection(p2, [], 'dabcde1', 'merged', '  ', at())).toEqual({ error: 'Say why this one was chosen.' });
    expect(closeDirection(p2, [], 'dabcde1', 'abandoned', '', at())).toEqual({ error: 'Say why it is a dead end.' });
    expect(switchDirection(w.p, w.tiers)).toEqual({ error: '“three tiers” was let go; nothing more goes on it.' });
    expect(directionOp(w.p, w.entries, { act: 'rm -rf' }, 0)).toEqual({ error: 'Ghast can’t do that to a direction.' });
    // Evidence chosen by the person, only from the project.
    const p3 = { name: 'Pricing', directions: [{ id: 'dzzzzz1', name: 'b', at: '2026-12-01T00:00:00Z', state: 'open' as const }] };
    const r = closeDirection(p3, w.entries, 'dzzzzz1', 'merged', 'because', at(), [w.base.id, 'not-here']);
    expect('error' in r ? null : r.add!.evidence).toEqual([w.base.id]);
  });
  it('a merge says the other open directions were on the table', () => {
    let p: ProjectMeta = { name: 'P' };
    for (const n of ['a', 'b', 'c']) { const r = openDirection(p, n, at()); if ('error' in r) throw 0; p = { ...p, ...r.patch }; }
    const r = closeDirection(p, [], p.directions![1].id, 'merged', 'b reads best', at());
    expect('error' in r ? null : r.add!.alternatives).toBe('a, c');
  });
});

describe('version control: the history of reasons', () => {
  it('reads every reason in order: opened, kept with a why, let go, chosen', () => {
    const w = worked();
    const h = history(w.p, w.entries);
    expect(h.map(s => s.kind)).toEqual(['why', 'opened', 'why', 'opened', 'why', 'abandoned', 'merged']);
    expect(h[2]).toMatchObject({ why: 'Anchor on the middle plan.', direction: { name: 'three tiers' } });
    expect(h[4]).toMatchObject({ title: 'A slider for seats and 1 more', ids: [w.s1.id, w.s2.id] });
  });
  it('between two points: every why after the first and up to the second, on the lines that led to it', () => {
    const w = worked();
    // From the starting page to the slider's last capture: the slider's reasons, not the tiers'.
    const steps = reasonsBetween(w.p, w.entries, w.base.id, w.s2.id);
    expect(steps.map(s => [s.kind, s.why])).toEqual([['opened', ''], ['why', 'One control, and the price answers it.']]);
    expect(steps[0].direction?.name).toBe('usage slider');
    // The same two points either way round.
    expect(reasonsBetween(w.p, w.entries, w.s2.id, w.base.id)).toEqual(steps);
    // To a point on the project's own line: everything in between, every direction.
    const after = block({ title: 'Shipped', imageFile: 'ship.png' });
    const all = reasonsBetween(w.p, [...w.entries, after], w.base.id, after.id);
    expect(all.map(s => s.kind)).toEqual(['opened', 'why', 'opened', 'why', 'abandoned', 'merged']);
    expect(reasonsBetween(w.p, w.entries, 'nope', w.s2.id)).toEqual([]);
  });
  it('two directions side by side: blocks, latest picture and reasons on each', () => {
    const w = worked();
    const c = compareDirections(w.p, w.entries, w.tiers, w.slider)!;
    expect(c.a.latest?.id).toBe(w.t2.id);
    expect(c.b.latest?.id).toBe(w.s2.id);
    expect(c.a.steps.map(s => s.kind)).toEqual(['why', 'abandoned']);
    expect(c.b.steps.map(s => s.kind)).toEqual(['why', 'merged']);
    expect(c.a.blocks.map(e => e.id)).toEqual([w.t1.id, w.t2.id]);
    expect(compareDirections(w.p, w.entries, w.tiers, w.tiers)).toBeNull();
  });
});

describe('version control: the decision log', () => {
  it('holds every decision, merge and abandonment with its reason and evidence, and the directions', () => {
    const w = worked();
    const d = block({ kind: 'decision', title: 'Annual billing only on request', rationale: 'Monthly is the honest default.', alternatives: 'Annual by default' });
    const log = decisionLog(w.p, [...w.entries, d]);
    expect(log.items.map(i => i.kind)).toEqual(['opened', 'opened', 'abandoned', 'merged', 'decision']);
    expect(log.items[2].evidence.map(e => e.imageFile)).toEqual(['t1.png', 't2.png']);
    expect(log.directions.map(x => [x.name, x.state, x.blocks, x.reason])).toEqual([
      ['three tiers', 'abandoned', 2, 'Three tiers made people compare, not choose. Too much table.'],
      ['usage slider', 'merged', 2, 'People said what they use; the price followed. Calmer.'],
    ]);
    expect([log.reasoned, log.total]).toEqual([3, 3]);
    const md = logMarkdown(log, { media: f => `captures/${f}` });
    expect(md).toContain('# Pricing: the decision log');
    expect(md).toMatch(/### 2026-12-01 · Dead end: three tiers\n\n_On three tiers_/);
    expect(md).toMatch(/### 2026-12-01 · Decided: Annual billing only on request/);
    expect(md).toContain('> “People said what they use; the price followed. Calmer.”');
    expect(md).toContain('![](captures/s2.png)');
    expect(md).toContain('Also on the table: Annual by default');
    const html = logHTML(log, { media: f => `captures/${f}` });
    expect(html).toContain('<img src="captures/t1.png"');
    expect(logHTML(log)).not.toContain('<img');
  });
  it('escapes every word from the archive, and the page runs nothing', () => {
    let p: ProjectMeta = { name: '<b>P</b>' };
    const r = openDirection(p, '<script>alert(1)</script>', T0); if ('error' in r) throw 0; p = { ...p, ...r.patch };
    const c = closeDirection(p, [], r.id!, 'abandoned', '"><img src=x onerror=alert(1)>', T0 + 1); if ('error' in c) throw 0; p = { ...p, ...c.patch };
    const html = logHTML(decisionLog(p, [c.add!]), { media: f => f });
    expect(html).not.toMatch(/<script>|<img src=x|onerror=alert\(1\)>/);
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain("default-src 'none'");
  });
  it('Tell can use it: a lens that leads, built from the same blocks', () => {
    const w = worked();
    expect(LENSES[0].id).toBe('decisions');
    const s = skeleton('decisions', 'Pricing', w.entries);
    expect(s.sections.map(x => x.heading)).toEqual(['Directions chosen', 'Dead ends', 'The work it stands on']);
    expect(s.sections[2].entries.map(e => e.imageFile)).toEqual(['t1.png', 't2.png', 's1.png', 's2.png']);
    expect(renderHTML(s)).toContain('Chose usage slider');
  });
});

describe('version control: design memory', () => {
  it('an abandoned direction and its reason are a dead end, not a decision; a chosen one is a decision', () => {
    const w = worked();
    const m = buildMemory({ entries: w.entries, projects: [w.p], scope: 'Pricing', audience: 'agent' });
    const dead = m.rejected.find(r => r.how === 'abandoned')!;
    expect(dead).toMatchObject({ what: 'The “three tiers” direction', why: 'Three tiers made people compare, not choose. Too much table.', cite: { id: w.dead.id } });
    expect(m.decisions.some(d => d.cite.id === w.dead.id)).toBe(false);
    expect(m.decisions.find(d => d.cite.id === w.chose.id)?.why).toBe('People said what they use; the price followed. Calmer.');
    expect(memoryMarkdown(m)).toContain('- Let go of the “three tiers” direction: “Three tiers made people compare, not choose. Too much table.”');
    // Proposing it again walks back into it.
    const c = checkAgainst(m, 'A pricing page with three tiers side by side');
    expect(c.breaks.find(b => b.kind === 'rejected')).toMatchObject({ text: 'Let go of the “three tiers” direction: “Three tiers made people compare, not choose. Too much table.”', on: ['tier'], confidence: 'low', cites: [expect.objectContaining({ id: w.dead.id })] });
    // A different pricing page, with nothing of the direction's name, is not flagged.
    expect(checkAgainst(m, 'A pricing page with a usage slider').breaks.some(b => b.kind === 'rejected')).toBe(false);
  });
  it('an agent lists directions and reads the decision log, with citations, and never what is marked never share', () => {
    const w = worked();
    expect(MEMORY_TOOLS.map(t => t.name)).toEqual(expect.arrayContaining(['list_directions', 'get_decision_log']));
    const src = { ...narrow({ entries: w.entries, projects: [w.p], rooms: [] }, null), edits: null, allowed: null };
    const dirs = callMemoryTool('list_directions', {}, src);
    expect(dirs.text).toContain('- three tiers');
    expect(dirs.text).toContain('abandoned on');
    expect(dirs.text).toContain('Why: “Three tiers made people compare, not choose. Too much table.”');
    expect(dirs.cited).toEqual([w.dead.id, w.chose.id]);
    const log = callMemoryTool('get_decision_log', { project: 'pricing' }, src);
    expect(log.text).toContain('Chose usage slider');
    expect(log.cited).toEqual(expect.arrayContaining([w.chose.id, w.s1.id]));
    expect(() => callMemoryTool('get_decision_log', {}, src)).toThrow(/Say which project/);
    // The closing block marked never share: its reason never reaches an agent.
    w.dead.neverShare = true;
    const hidden = { ...narrow({ entries: w.entries, projects: [w.p], rooms: [] }, null), edits: null, allowed: null };
    const again = callMemoryTool('list_directions', {}, hidden);
    expect(again.text).not.toContain('Too much table');
    expect(again.text).toContain('No reason the agent may read.');
    expect(callMemoryTool('get_decision_log', { project: 'Pricing' }, hidden).text).not.toContain('Too much table');
    expect(callMemoryTool('get_rejected', { project: 'Pricing' }, hidden).text).not.toContain('Too much table');
    // Scoped to another project, this one does not exist.
    const other = { ...narrow({ entries: w.entries, projects: [w.p, { name: 'Brand' }], rooms: [] }, ['Brand']), edits: null, allowed: ['Brand'] };
    expect(() => callMemoryTool('get_decision_log', { project: 'Pricing' }, other)).toThrow(/no project called/);
    expect(callMemoryTool('list_directions', {}, other).text).toMatch(/^No directions have been opened/);
  });
  it('directions come back from the private copy\'s records, read as data', () => {
    const w = worked();
    const recs = [
      { kind: 'project', id: 'x', fields: { name: 'Pricing', directions: [...w.p.directions!, { id: '__proto__', name: 'x', at: 'now' }, { id: 'dbad', name: '' }], direction: 'dnothere' } },
      ...w.entries.map(e => ({ kind: 'entry', id: e.id, project: e.project, fields: { ...e, closes: e.closes, evidence: e.evidence } as any })),
      { kind: 'entry', id: 'H1', project: 'Pricing', fields: { project: 'Pricing', kind: 'note', direction: '../../etc', closes: { direction: 'dabcde1', how: 'exploded' }, evidence: 'all' } },
    ];
    const got = fromRecords(recs);
    expect(got.projects[0].directions!.map(d => d.name)).toEqual(['three tiers', 'usage slider']);
    expect(got.projects[0].direction).toBeUndefined();
    const h = got.entries.find(e => e.id === 'H1')!;
    expect(h.direction).toBeUndefined(); expect(h.closes).toBeUndefined(); expect(h.evidence).toBeUndefined();
    expect(got.entries.find(e => e.id === w.dead.id)!.closes).toEqual({ direction: w.tiers, how: 'abandoned' });
  });
});

describe('version control: data that arrives', () => {
  it('keeps only directions that are directions', () => {
    const bad: unknown[] = [null, 'x', { id: 'dok0001', name: 'fine', at: '2026-12-01T00:00:00Z', state: 'merged', closedAt: '2026-12-02T00:00:00Z', by: 'B1', branch: 'direction/fine' },
      { id: 'dok0001', name: 'twice', at: '2026-12-01T00:00:00Z' }, { id: 'constructor', name: 'x', at: '2026-12-01T00:00:00Z' }, { id: 'dok0002', name: 'n'.repeat(500), at: '2026-12-01T00:00:00Z', state: 'gone', branch: '; rm -rf /' },
      { id: 'dok0003', name: 'no date', at: 'yesterday' }];
    const d = cleanDirections(bad);
    expect(d.map(x => x.id)).toEqual(['dok0001', 'dok0002']);
    expect(d[0]).toMatchObject({ state: 'merged', by: 'B1', branch: 'direction/fine' });
    expect(d[1].name).toHaveLength(60); expect(d[1].state).toBe('open'); expect(d[1].branch).toBeUndefined();
    expect(cleanDirections({ length: 3 })).toEqual([]);
    const e: any = { direction: 'dok0001', commit: 'c-1234', keptAt: 'never', closes: { direction: 'dok0001', how: 'merged', extra: '<x>' }, evidence: ['A', 7, 'B'] };
    cleanVersioning(e);
    expect(e).toEqual({ direction: 'dok0001', commit: 'c-1234', closes: { direction: 'dok0001', how: 'merged' }, evidence: ['A', 'B'] });
  });

  it('travels between two computers through the service, and a tampered record is read as data', async () => {
    const app = createApp(localEnv(fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8')), { log: () => {} });
    const call = async (method: string, url: string, body: unknown, token?: string) => {
      const r = await app(new Request('https://ghast.test' + url, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }));
      return r.json() as any;
    };
    const token = (await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse' })).token;
    let now = T0 + 1e7;
    const computer = () => {
      const local: Local = { entries: [], projects: [], themes: {}, settings: { ...DEFAULT_SETTINGS } };
      const state: SyncState = newState('test|mira');
      const fileOf = () => null;
      return {
        local, state,
        async sync() {
          now += 1000;
          diff(state, wireOf(local, fileOf), now);
          const r = await call('GET', `/api/sync/pull?since=${state.cursor}`, undefined, token);
          if (r.records.length) { diff(state, wireOf(local, fileOf), now); apply(state, local, r.records, fileOf); }
          state.cursor = r.cursor;
          for (let i = 0; i < 10; i++) { const wire = wireOf(local, fileOf); diff(state, wire, now); const b = outbox(state, wire); if (!b.length) break; const out = await call('POST', '/api/sync/push', { records: b }, token); sent(state, b, out.refused); }
        },
      };
    };
    const a = computer(), b = computer();
    const w = worked();
    a.local.projects.push(w.p); a.local.entries.push(...w.entries);
    await a.sync(); await b.sync();
    const there = b.local.projects.find(p => p.name === 'Pricing')!;
    expect(there.directions!.map((d: Direction) => [d.name, d.state])).toEqual([['three tiers', 'abandoned'], ['usage slider', 'merged']]);
    expect(b.local.entries.find(e => e.id === w.dead.id)).toMatchObject({ closes: { direction: w.tiers, how: 'abandoned' }, evidence: [w.t1.id, w.t2.id] });
    expect(b.local.entries.find(e => e.id === w.s1.id)).toMatchObject({ direction: w.slider, commit: w.commit });
    expect(decisionLog(there, b.local.entries).items.map(i => i.kind)).toEqual(decisionLog(w.p, w.entries).items.map(i => i.kind));
    // A new direction opened on B, current there, arrives current on A.
    const r = openDirection(there, 'annual first', now); if ('error' in r) throw 0;
    Object.assign(there, r.patch);
    await b.sync(); await a.sync();
    expect(currentDirection(a.local.projects.find(p => p.name === 'Pricing'))?.name).toBe('annual first');
    // A tampered computer pushes a project with junk directions and a block with a path for a direction: read as data.
    const stamp = `${String(now + 99999).padStart(13, '0')}-evil1`;
    await call('POST', '/api/sync/push', { records: [
      { kind: 'entry', id: 'EVIL-1', project: 'Pricing', fields: { project: 'Pricing', kind: 'note', title: 'x', direction: '../../x', closes: { direction: 1 }, evidence: { a: 1 } }, stamps: { project: stamp, kind: stamp, title: stamp, direction: stamp, closes: stamp, evidence: stamp } },
    ] }, token);
    await a.sync();
    const evil = a.local.entries.find(e => e.id === 'EVIL-1')!;
    expect(evil.title).toBe('x');
    expect(evil.direction).toBeUndefined(); expect(evil.closes).toBeUndefined(); expect(evil.evidence).toBeUndefined();
  });
});

describe('version control: git and Figma', () => {
  it('a branch is a direction when it is named so, and a merge says which', () => {
    expect(directionOfBranch('direction/dark-onboarding')).toBe('dark onboarding');
    expect(directionOfBranch('refs/heads/directions/three_tiers')).toBe('three tiers');
    expect(directionOfBranch('feature/dark-onboarding')).toBeNull();
    expect(directionOfBranch('main')).toBeNull();
    expect(mergedBranch("Merge branch 'direction/dark-onboarding'")).toBe('direction/dark-onboarding');
    expect(mergedBranch("Merge branch 'direction/dark-onboarding' into main")).toBe('direction/dark-onboarding');
    expect(mergedBranch('Merge pull request #12 from mira/direction/slider')).toBe('direction/slider');
    expect(mergedBranch("Merge branch 'feature/x'")).toBeNull();
    expect(directionOfVersion('[dark onboarding] Welcome v2')).toEqual({ name: 'dark onboarding', label: 'Welcome v2' });
    expect(directionOfVersion('direction/three tiers: Table')).toEqual({ name: 'three tiers', label: 'Table' });
    expect(directionOfVersion('Welcome v2')).toBeNull();
  });
  it('puts a repository\'s commits on their directions and closes a merged one with the merge\'s own words', () => {
    const p: ProjectMeta = { name: 'App' };
    const c = (hash: string, date: string, subject: string, body = '') => ({ hash, date, author: 'm', subject, body });
    const plan = gitPlan(p, [], '/repo', {
      head: [c('a'.repeat(40), '2026-12-01T10:00:00Z', 'Start'), c('d'.repeat(40), '2026-12-02T10:00:00Z', 'Dark welcome')],
      branches: [{ branch: 'direction/dark-onboarding', commits: [c('d'.repeat(40), '2026-12-02T10:00:00Z', 'Dark welcome')] }, { branch: 'direction/no-commits', commits: [] }],
      merges: [c('m'.repeat(40).replace(/m/g, 'e'), '2026-12-03T10:00:00Z', "Merge branch 'direction/dark-onboarding'", 'Dark reads calmer at night, and night is when people sign up.')],
    }, T0);
    const d = plan.patch!.directions!;
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ name: 'dark onboarding', from: 'git', branch: 'direction/dark-onboarding', state: 'merged', at: '2026-12-02T10:00:00Z' });
    const [start, dark, merge] = plan.add;
    expect(start.direction).toBeUndefined();
    expect(dark.direction).toBe(d[0].id);
    expect(merge).toMatchObject({ kind: 'decision', title: 'Chose dark onboarding', rationale: 'Dark reads calmer at night, and night is when people sign up.', closes: { how: 'merged' }, evidence: [dark.id] });
    // Pulled again, nothing comes in twice and nothing is closed twice.
    const again = gitPlan({ ...p, ...plan.patch }, plan.add, '/repo', { head: [], branches: [], merges: [c('e'.repeat(40), '2026-12-03T10:00:00Z', "Merge branch 'direction/dark-onboarding'", 'x')] }, T0);
    expect(again).toEqual({ add: [] });
    // A merge with no words of its own is kept without a reason: none is written for the person.
    const quiet = gitPlan({ name: 'B', directions: [{ id: 'dq00001', name: 'q', at: '2026-12-01T00:00:00Z', state: 'open', branch: 'direction/q' }] }, [], '/r', { head: [], branches: [], merges: [c('f'.repeat(40), '2026-12-03T10:00:00Z', "Merge branch 'direction/q'")] }, T0);
    expect(quiet.add[0].rationale).toBe('');
  });
  it('puts a Figma version named for a direction on it', () => {
    const v = figmaVersion({ name: 'App' }, '[dark onboarding] Welcome v2', '2026-12-02T10:00:00Z', T0);
    expect(v.title).toBe('Welcome v2');
    expect(v.patch!.directions![0]).toMatchObject({ name: 'dark onboarding', from: 'figma' });
    expect(v.direction).toBe(v.patch!.directions![0].id);
    expect(figmaVersion({ name: 'App' }, 'Plain', '2026-12-02T10:00:00Z', T0)).toEqual({ title: 'Plain' });
  });
});

describe('version control: the agent server on this computer', () => {
  it('answers list_directions and get_decision_log only once allowed, and writes each read down', () => {
    const w = worked();
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-dir-'));
    fs.writeFileSync(path.join(root, 'entries.json'), JSON.stringify(w.entries));
    fs.writeFileSync(path.join(root, 'projects.json'), JSON.stringify([w.p]));
    fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({}));
    const call = (mcp: GhastMCP, name: string, args: any = {}) => mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }).result;
    const refused = call(new GhastMCP(root), 'list_directions');
    expect(refused.isError).toBe(true);
    fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({ agents: { local: true } }));
    const mcp = new GhastMCP(root);
    expect(call(mcp, 'list_directions').content[0].text).toContain('usage slider');
    expect(call(mcp, 'get_decision_log', { project: 'Pricing' }).content[0].text).toContain('Dead end: three tiers');
    const reads = JSON.parse(fs.readFileSync(path.join(root, READS_FILE), 'utf8'));
    expect(reads.map((r: any) => [r.tool, r.refused ?? ''])).toEqual([['list_directions', 'not allowed'], ['list_directions', ''], ['get_decision_log', '']]);
    expect(reads[2].ids).toEqual(expect.arrayContaining([w.dead.id, w.chose.id]));
    fs.rmSync(root, { recursive: true, force: true });
  });
  it('says what directions are in words an agent can act on', () => {
    expect(directionsText([{ name: 'P' }], [])).toMatch(/No directions have been opened/);
  });
});
