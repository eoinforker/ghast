// What an impatient or careless hand can do to the archive, and what must still hold.
// Each of these was a way to break the window, found by using it roughly.
import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { detectURL } from '../src/core/detect';
import { canContinue, cleanName, naming, resume } from '../src/core/firstrun';
import { ROOMS_KEY } from '../src/core/rooms';
import { MAX_LANE_WEEKS, projectStats } from '../src/core/sense';
import { Archive } from '../src/core/store';
import { Entry, byName, newEntry, validProjectName } from '../src/core/types';

const at = (iso: string, project = 'A'): Entry => ({ ...newEntry('note', project), createdAt: iso, body: 'x' });
const fresh = () => new Archive(fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-hostile-')));

describe('a project name', () => {
  it('can be anything a person would type', () => {
    for (const n of ['Umbrella', 'مرحبا بالعالم', '👻 ghosts', 'a/b\\c', 'rooms', 'x'.repeat(60)]) expect(validProjectName(n)).toBe(true);
  });
  it('cannot be empty, the rooms key, or a word every object answers to', () => {
    for (const n of ['', '   ', ROOMS_KEY, '@anything', 'constructor', '__proto__', 'toString', 'hasOwnProperty', ' constructor ']) expect(validProjectName(n)).toBe(false);
  });
  it('is looked up in a table that answers only to what was put in it', () => {
    const boards = byName({ Umbrella: { groups: [] } });
    expect(boards['Umbrella']).toEqual({ groups: [] });
    expect(boards['constructor']).toBeUndefined();
    expect(boards['toString']).toBeUndefined();
    expect(JSON.parse(JSON.stringify(boards))).toEqual({ Umbrella: { groups: [] } });
    expect(Object.keys(byName(null))).toEqual([]);
  });
});

describe('the archive, handled roughly', () => {
  it('does not rename a project onto the rooms, a taken name, or nothing', () => {
    const a = fresh();
    a.project('One'); a.project('Two');
    a.themes[ROOMS_KEY] = { groups: [{ id: 'r', title: 'Kept', ids: [] }], touched: true };
    for (const bad of [ROOMS_KEY, 'Two', 'constructor', '  ']) a.updateProject('One', { name: bad });
    expect(a.projects.map(p => p.name)).toEqual(expect.arrayContaining(['One', 'Two']));
    expect(a.themes[ROOMS_KEY].groups[0].title).toBe('Kept');
    a.updateProject('One', { name: 'Uno' });
    expect(a.projects.some(p => p.name === 'Uno')).toBe(true);
  });
  it('keeps the rooms when a project an agent filed under their key is deleted', () => {
    const a = fresh();
    a.themes[ROOMS_KEY] = { groups: [{ id: 'r', title: 'Kept', ids: [] }], touched: true };
    a.add(at('2026-01-01T10:00:00Z', ROOMS_KEY));
    a.removeProject(ROOMS_KEY);
    expect(a.themes[ROOMS_KEY].groups).toHaveLength(1);
    expect(a.entries).toHaveLength(0);
  });
  it('reads a board for a project called "constructor" as no board', () => {
    const a = fresh();
    a.add(at('2026-01-01T10:00:00Z', 'constructor'));
    expect(a.themes['constructor']).toBeUndefined();
    a.updateProject('constructor', { name: 'Builder' });
    expect(Object.keys(a.themes)).toEqual([]);
  });
  it('loads entries with a date it cannot read, a kind it does not know, or no shape at all', () => {
    const a = fresh();
    fs.writeFileSync(path.join(a.root, 'entries.json'), JSON.stringify([
      { id: 'a', project: 'P', kind: 'hologram', createdAt: 'not a date' }, { id: 'b', project: 'P', tags: null }, null, 5, { project: 5 }, 'x',
    ]));
    a.load();
    expect(a.entries.map(e => e.id)).toEqual(['a', 'b']);
    expect(a.entries[0].kind).toBe('note');
    expect(Number.isFinite(Date.parse(a.entries[0].createdAt))).toBe(true);
    expect(a.entries[1].tags).toEqual([]);
  });
  it('puts back a very large delete', () => {
    const a = fresh();
    a.entries = Array.from({ length: 150_000 }, (_, i) => ({ ...at('2026-01-01T10:00:00Z'), id: 'e' + i }));
    const gone = a.remove(a.entries.map(e => e.id), true);
    expect(a.entries).toHaveLength(0);
    expect(a.restore(gone)).toBe(150_000);
    a.close();
  });
});

describe('when the work happened, with a stray date in it', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  it('does not stretch the lanes over centuries', () => {
    const list = [at('0001-01-01T00:00:00Z'), at('2026-11-01T10:00:00Z'), at('2026-11-20T10:00:00Z'), at('2999-01-01T00:00:00Z'), at('nonsense')];
    const { stats, weekCount, start } = projectStats(list, ['A'], now);
    expect(weekCount).toBeLessThanOrEqual(MAX_LANE_WEEKS);
    expect(stats[0].weeks).toHaveLength(weekCount);
    expect(stats[0].weeks.reduce((a: number, b: number) => a + b, 0)).toBe(4); // the unreadable one is in no week
    expect(start).toBeGreaterThan(Date.parse('2016-01-01T00:00:00Z'));
    expect(stats[0].weeks[weekCount - 1]).toBe(1); // the one from the future counts as now
    expect(stats[0].weeks[0]).toBe(1); // and the one from year 1 as the far end
  });
  it('is unchanged for an ordinary archive', () => {
    const { weekCount, start } = projectStats([at('2026-10-01T10:00:00Z'), at('2026-11-20T10:00:00Z')], ['A'], now);
    expect(start).toBe(Date.parse('2026-10-01T10:00:00Z'));
    expect(weekCount).toBe(8);
  });
  it('survives more entries than a function takes arguments', () => {
    const many = Array.from({ length: 200_000 }, () => at('2026-11-20T10:00:00Z'));
    expect(projectStats(many, ['A'], now).stats[0].count).toBe(200_000);
  });
});

describe('the first run, named carelessly', () => {
  const projects = [{ name: 'Umbrella' }, { name: 'Inbox' }];
  it('opens a project that was already there, and never renames it', () => {
    const picked = naming('Umbrella', {}, projects);
    expect(picked).toEqual({ name: 'Umbrella', do: 'adopt', made: false });
    // Back, and another name: Umbrella stays Umbrella.
    expect(naming('Fresh', { project: 'Umbrella', made: false }, projects)).toEqual({ name: 'Fresh', do: 'create', made: true });
  });
  it('renames only the project it made', () => {
    const mine = [...projects, { name: 'Test' }];
    expect(naming('Test 2', { project: 'Test', made: true }, mine).do).toBe('rename');
    expect(naming('Test', { project: 'Test', made: true }, mine).do).toBe('keep');
    expect(naming('Umbrella', { project: 'Test', made: true }, mine)).toEqual({ name: 'Umbrella', do: 'adopt', made: false });
    // The project it made was deleted meanwhile: make it again rather than rename nothing.
    expect(naming('Again', { project: 'Gone', made: true }, projects).do).toBe('create');
  });
  it('remembers across a restart whether the project was its own', () => {
    expect(resume({ step: 'first', project: 'Umbrella' }, projects, []).made).toBeUndefined();
    expect(resume({ step: 'first', project: 'Umbrella', made: true }, projects, []).made).toBe(true);
  });
  it('does not go on with a name a project cannot have', () => {
    for (const n of ['@rooms', 'constructor', '   ']) expect(canContinue('name', { name: n, blocks: 0 })).toBe(false);
    expect(canContinue('name', { name: ' ok ', blocks: 0 })).toBe(true);
  });
  it('cuts a long name between characters, not inside one', () => {
    const n = cleanName('x'.repeat(59) + '👻👻');
    expect([...n]).toHaveLength(60);
    expect(n.endsWith('👻')).toBe(true);
    expect(/[\ud800-\udbff]$/.test(n)).toBe(false);
  });
});

describe('a link, typed by hand', () => {
  it('is kept only when it reads as an address', () => {
    expect(detectURL('example.com/page')).toBe('https://example.com/page');
    expect(detectURL('https://example.com')).toBe('https://example.com');
    for (const junk of ['not a url at all with spaces', 'javascript:alert(1)', '   ', 'file.png']) expect(detectURL(junk)).toBeNull();
  });
});
