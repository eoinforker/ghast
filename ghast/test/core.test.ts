import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { classify, cleanWindowTitle, detectURL, isWorkApp, parseFigmaLink } from '../src/core/detect';
import { STEPS, after, allQuiet, before, blocksIn, canContinue, cleanName, counter, firstBlock, resume, standing, tally } from '../src/core/firstrun';
import { DoubleTap, KEYS, gestureKeys } from '../src/core/gesture';
import { difference, fingerprint, nudgeAnswered, nudgeShown, reviewDue, rollDay, shouldAttempt, shouldKeep, shouldNudge, NUDGE_INTERVAL } from '../src/core/quiet';
import { Archive } from '../src/core/store';
import { layoutMap, nearestCluster, themeLinks } from '../src/core/map';
import { addRoom, publishPage, roomEntries, roomsWith, toggleInRoom } from '../src/core/rooms';
import { chapters, days, fileStem, moveCard, projectStats, reconcileBoard, related, stem, suggestBoard, threads, throughlines } from '../src/core/sense';
import { answer, questionsFor } from '../src/core/questions';
import { LENSES, contextBlock, filesIn, handoffPlan, renderHTML, renderMarkdown, skeleton } from '../src/core/story';
import { Entry, displayTitle, isAutomatic, newEntry } from '../src/core/types';

const demo: Entry[] = JSON.parse(fs.readFileSync(path.join(__dirname, '../../Resources/Demo/entries.json'), 'utf8'));
const margin = demo.filter(e => e.project === 'Margin');

describe('detect', () => {
  it('finds single web addresses only', () => {
    expect(detectURL('https://arc.net/x')).toBe('https://arc.net/x');
    expect(detectURL('github.com/x/y')).toBe('https://github.com/x/y');
    expect(detectURL('index.html')).toBeNull();
    expect(detectURL('a sentence with example.com in it')).toBeNull();
    expect(detectURL('me@example.com')).toBeNull();
  });
  it('reads Figma links', () => {
    const l = parseFigmaLink('https://www.figma.com/design/26TWs75VEIQF/Umbrella-Design?node-id=5-2')!;
    expect(l.fileKey).toBe('26TWs75VEIQF'); expect(l.nodeID).toBe('5:2'); expect(l.fileName).toBe('Umbrella Design');
    expect(parseFigmaLink('https://example.com/design/abc')).toBeNull();
  });
  it('classifies what was selected', () => {
    expect(classify({ text: 'hello' }, false).type).toBe('nothing');
    expect(classify({ text: 'https://www.figma.com/design/abc/F?node-id=1-2', hasImage: true }, true)).toMatchObject({ type: 'figma', hasImage: true });
    expect(classify({ text: 'stripe.com/docs' }, true)).toMatchObject({ type: 'link', url: 'https://stripe.com/docs' });
    expect(classify({ text: 'Users said it felt effortless.\n', html: '<p>x</p>' }, true)).toMatchObject({ type: 'text', text: 'Users said it felt effortless.' });
    expect(classify({ hasImage: true }, true).type).toBe('image');
    expect(classify({ files: ['/a.png'], text: 'a.png' }, true).type).toBe('files');
    expect(classify({}, true).type).toBe('nothing');
  });
  it('cleans window titles and knows work apps', () => {
    expect(cleanWindowTitle('Checkout – Figma', 'Figma')).toBe('Checkout');
    expect(cleanWindowTitle('Stripe Docs - Google Chrome')).toBe('Stripe Docs');
    expect(isWorkApp('Figma', ['figma'])).toBe(true);
    expect(isWorkApp('Slack', ['Figma', 'Code'])).toBe(false);
    expect(isWorkApp('Visual Studio Code', ['Code'])).toBe(true);
  });
});

describe('double tap', () => {
  const run = (events: [string, number, number][]) => {
    let fired = 0;
    const d = new DoubleTap(gestureKeys('darwin'), () => fired++);
    for (const [t, code, at] of events) t === 'd' ? d.keyDown(code, at) : t === 'u' ? d.keyUp(code, at) : d.interrupt();
    return fired;
  };
  const M = KEYS.metaLeft;
  it('fires on two clean taps', () => expect(run([['d', M, 0], ['u', M, 80], ['d', M, 200], ['u', M, 280]])).toBe(1));
  it('ignores a slow second tap', () => expect(run([['d', M, 0], ['u', M, 80], ['d', M, 700], ['u', M, 780]])).toBe(0));
  it('ignores a held key', () => expect(run([['d', M, 0], ['u', M, 500], ['d', M, 600], ['u', M, 650]])).toBe(0));
  it('ignores ⌘C ⌘C', () => expect(run([['d', M, 0], ['d', KEYS.c, 30], ['u', M, 80], ['d', M, 200], ['d', KEYS.c, 230], ['u', M, 280]])).toBe(0));
  it('ignores a click in between', () => expect(run([['d', M, 0], ['u', M, 80], ['i', 0, 0], ['d', M, 200], ['u', M, 280]])).toBe(0));
  it('needs two more taps to fire again', () => expect(run([['d', M, 0], ['u', M, 50], ['d', M, 100], ['u', M, 150], ['d', M, 200], ['u', M, 250]])).toBe(1));
  it('uses Ctrl on Windows', () => {
    let n = 0; const d = new DoubleTap(gestureKeys('win32'), () => n++);
    d.keyDown(KEYS.ctrlLeft, 0); d.keyUp(KEYS.ctrlLeft, 50); d.keyDown(KEYS.ctrlLeft, 150); d.keyUp(KEYS.ctrlLeft, 200);
    expect(n).toBe(1);
  });
});

describe('quiet', () => {
  it('fingerprints tell same from different', () => {
    const w = 64, h = 48;
    const a = new Uint8Array(w * h * 4).fill(200), b = new Uint8Array(w * h * 4).fill(200);
    expect(difference(fingerprint(a, w, h), fingerprint(b, w, h))).toBe(0);
    for (let i = 0; i < b.length / 2; i++) b[i] = 20;
    const d = difference(fingerprint(a, w, h), fingerprint(b, w, h));
    expect(d).toBeGreaterThan(0.2); expect(shouldKeep(d)).toBe(true); expect(shouldKeep(0.01)).toBe(false);
  });
  it('captures only while working, at the interval', () => {
    const base = { now: 1e9, state: { lastAttempt: 1e9 - 11 * 60_000 }, intervalMs: 600_000, inWorkApp: true, idleSeconds: 5, busy: false };
    expect(shouldAttempt(base)).toBe(true);
    expect(shouldAttempt({ ...base, inWorkApp: false })).toBe(false);
    expect(shouldAttempt({ ...base, idleSeconds: 300 })).toBe(false);
    expect(shouldAttempt({ ...base, state: { lastAttempt: 1e9 - 60_000 } })).toBe(false);
  });
  it('reminders back off and stop', () => {
    const now = new Date(2026, 5, 10, 11, 0).getTime();
    const base = { now, dailyLimit: 3, inWorkApp: true, idleSeconds: 5, lastCapture: 0, workingSince: now - 3600_000, busy: false };
    let s = rollDay(undefined, now);
    expect(shouldNudge({ ...base, state: s })).toBe(true);
    expect(shouldNudge({ ...base, state: s, idleSeconds: 1 })).toBe(false); // mid-stroke
    s = nudgeShown(s, now);
    expect(shouldNudge({ ...base, state: s, now: now + NUDGE_INTERVAL + 1 })).toBe(false); // doubled
    expect(shouldNudge({ ...base, state: s, now: now + 2 * NUDGE_INTERVAL + 1 })).toBe(true);
    expect(shouldNudge({ ...base, state: nudgeAnswered(s, now), now: now + NUDGE_INTERVAL + 1 })).toBe(true);
    s = nudgeShown(nudgeShown(s, now), now);
    expect(shouldNudge({ ...base, state: s, now: now + 5 * 3600_000 })).toBe(false); // daily limit
    expect(shouldNudge({ ...base, state: s, now: now + 26 * 3600_000, workingSince: now + 24 * 3600_000 })).toBe(true); // new day
  });
  it('weekly look-back is due once', () => {
    const fri = new Date(2026, 11, 11, 16, 30).getTime();
    expect(reviewDue({ now: fri, day: 5, hour: 16, enabled: true })).toBe(true);
    expect(reviewDue({ now: fri, day: 5, hour: 16, enabled: true, lastReviewAt: new Date(fri - 3600_000).toISOString() })).toBe(false);
    expect(reviewDue({ now: fri - 2 * 3600_000, day: 5, hour: 16, enabled: true })).toBe(false);
    expect(reviewDue({ now: fri, day: 5, hour: 16, enabled: false })).toBe(false);
  });
});

describe('archive', () => {
  it('opens a Margin archive unchanged and round-trips', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-'));
    fs.copyFileSync(path.join(__dirname, '../../Resources/Demo/entries.json'), path.join(dir, 'entries.json'));
    const a = new Archive(dir);
    expect(a.entries.length).toBe(demo.length);
    expect(a.projects.map(p => p.name).sort()).toEqual(['Glasshouse', 'Margin']);
    const e = newEntry('note', 'Glasshouse'); e.body = 'hello';
    a.add(e); a.update(e.id, { rationale: 'because' }); a.flush();
    const b = new Archive(dir);
    expect(b.get(e.id)?.rationale).toBe('because');
    expect(b.entries[1]).toMatchObject({ kind: demo[1].kind, imageFile: demo[1].imageFile, link: demo[1].link, rationale: demo[1].rationale });
    a.updateProject('Glasshouse', { name: 'Palm House' }); a.flush();
    expect(new Archive(dir).entriesOf('Palm House').length).toBe(42);
    a.remove([e.id]); a.flush();
    expect(new Archive(dir).get(e.id)).toBeNull();
  });
});

describe('sense', () => {
  it('stems names, not sentences', () => {
    expect(stem('Website v3: one-click download')).toBe('website');
    expect(stem('Slider B')).toBe('slider');
    expect(stem('Nudge · as a notification')).toBe('nudge');
    expect(stem('The brief')).toBeNull();
    expect(fileStem('hero-v2@2x.png')).toBe('hero');
    expect(fileStem('Checkout final.png')).toBe('checkout');
  });
  it('finds how things evolved in the demo', () => {
    const t = threads(margin);
    expect(t.length).toBeGreaterThan(5);
    const titles = t.map(x => x.title.toLowerCase());
    expect(titles).toContain('website');
    for (const th of t) {
      expect(th.entries.length).toBeGreaterThan(1);
      const times = th.entries.map(e => e.createdAt);
      expect([...times].sort()).toEqual(times);
    }
    console.log(t.map(x => `${x.title} ×${x.entries.length} (${x.basis})`).join(' | '));
  });
  it('threads the same Figma frame and the same file', () => {
    const a = newEntry('figma', 'P', new Date(1e12)); a.link = 'https://www.figma.com/design/K/F?node-id=1-2'; a.title = 'Card';
    const b = newEntry('figma', 'P', new Date(2e12)); b.link = 'https://www.figma.com/design/K/F?node-id=1-2&t=xyz'; b.title = 'Tighter';
    const c = newEntry('capture', 'P', new Date(3e12)); c.sourcePath = '/x/exports/hero v1.png';
    const d = newEntry('capture', 'P', new Date(4e12)); d.sourcePath = '/x/exports/hero v2.png';
    const other = newEntry('figma', 'Q', new Date(5e12)); other.link = a.link;
    const t = threads([a, b, c, d, other]);
    expect(t.map(x => x.basis).sort()).toEqual(['Same Figma frame', 'Same file']);
  });
  it('chapters and days cover everything once', () => {
    const ch = chapters(margin);
    expect(ch.length).toBeGreaterThan(2);
    expect(ch.reduce((n, c) => n + c.entries.length, 0)).toBe(margin.length);
    expect(days(margin).reduce((n, d) => n + d.entries.length, 0)).toBe(margin.length);
    console.log(ch.map(c => `${c.title || '—'} (${c.entries.length})`).join(' | '));
  });
  it('suggests themes, then keeps the designer\'s arrangement', () => {
    const board = suggestBoard(margin);
    expect(board.groups.map(g => g.title)).toContain('Capture');
    const first = board.groups[0].ids[0];
    const moved = moveCard(board, first, board.groups[1].id);
    expect(moved.groups[1].ids).toContain(first); expect(moved.groups[0].ids).not.toContain(first);
    const extra = newEntry('note', 'Margin'); extra.title = 'New'; extra.tab = 'Capture';
    const again = reconcileBoard(moved, [...margin, extra]);
    expect(again.groups[1].ids).toContain(first);
    expect(again.groups.find(g => g.title === 'Capture')!.ids).toContain(extra.id);
    const placed = again.groups.flatMap(g => g.ids);
    expect(new Set(placed).size).toBe(placed.length);
  });
  it('finds what recurs across projects', () => {
    const t = throughlines(demo);
    expect(t.length).toBeGreaterThan(0);
    for (const x of t) expect(x.projects.length).toBeGreaterThan(1);
    console.log(t.slice(0, 10).map(x => `${x.term}(${x.kind}, ${x.entries.length})`).join(' '));
    const { stats, weekCount } = projectStats(demo, ['Glasshouse', 'Margin']);
    expect(stats[0].weeks.length).toBe(weekCount);
    expect(stats[1].count).toBe(margin.length);
  });
});

describe('questions', () => {
  it('asks about specific moments and saves the answer as the designer\'s', () => {
    const qs = questionsFor(margin, { limit: 50 });
    expect(qs.length).toBeGreaterThan(3);
    console.log(qs.slice(0, 6).map(q => `[${q.kind}] ${q.text}`).join('\n'));
    const ids = new Set(margin.map(e => e.id));
    for (const q of qs) for (const id of q.entryIDs) expect(ids.has(id)).toBe(true);
    const why = qs.find(q => q.save.to !== 'note')!;
    const r = answer(why, ' Because it tested better. ');
    expect(Object.values(r.patch!.patch)[0]).toBe('Because it tested better.');
    expect(answer(why, '  ')).toEqual({});
    const skipped = new Set([qs[0].id]);
    expect(questionsFor(margin, { limit: 50, skipped }).some(q => q.id === qs[0].id)).toBe(false);
  });
  it('asks about a gap and files the answer as a note', () => {
    const a = newEntry('capture', 'P', new Date('2026-03-01T10:00:00Z')); a.imageFile = 'a.png'; a.rationale = 'x';
    const b = newEntry('capture', 'P', new Date('2026-03-09T10:00:00Z')); b.imageFile = 'b.png'; b.rationale = 'y';
    const q = questionsFor([a, b]).find(q => q.kind === 'gap')!;
    const r = answer(q, 'User tests all week.');
    expect(r.add).toMatchObject({ kind: 'note', project: 'P', body: 'User tests all week.' });
    expect(Date.parse(r.add!.createdAt)).toBeLessThan(Date.parse(b.createdAt));
    // Once answered, the same gap isn't asked again.
    expect(questionsFor([a, b, r.add!]).some(q => q.kind === 'gap')).toBe(false);
  });
});

describe('related', () => {
  it('finds other versions, the same theme and shared words, across projects', () => {
    const mk = (project: string, title: string, why: string, tab?: string) => { const e = newEntry('capture', project); e.title = title; e.rationale = why; e.tab = tab; e.imageFile = 'x.png'; return e; };
    const a = mk('P', 'Filter v1', 'The gradient reads as decoration.', 'Filter overlay');
    const b = mk('P', 'Filter v2', 'Removed the border.', 'Filter overlay');
    const c = mk('Q', 'Onboarding', 'A gradient here would be decoration too.');
    const d = mk('Q', 'Pricing table', 'Three tiers.');
    const near = related([a, b, c, d], a.id).map(e => e.title);
    expect(near[0]).toBe('Filter v2');
    expect(near).toContain('Onboarding');
    expect(near).not.toContain('Pricing table');
  });
});

describe('map and rooms', () => {
  const mk = (project: string, title: string, why: string) => { const e = newEntry('capture', project); e.title = title; e.rationale = why; e.imageFile = `${title}.png`; return e; };
  it('lays groups out without overlap, keeps pinned ones, and threads groups that share words', () => {
    const a = mk('P', 'Filter', 'The gradient border reads as decoration.'), b = mk('P', 'Popup', 'Gradient border again, decoration again.'), c = mk('P', 'Pricing', 'Three tiers.');
    const board = { groups: [{ id: 'g1', title: 'Overlay', ids: [a.id] }, { id: 'g2', title: 'Popups', ids: [b.id] }, { id: 'g3', title: 'Money', ids: [c.id], x: 4000, y: 50 }] };
    const m = layoutMap(board);
    expect(m.clusters[2]).toMatchObject({ x: 4000, y: 50, pinned: true });
    const [p, q] = m.clusters;
    expect(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y).toBe(true);
    expect(nearestCluster(m.clusters, q.x + 10, q.y + 10)!.id).toBe('g2');
    const links = themeLinks(board, [a, b, c]);
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ a: 'g1', b: 'g2' });
  });
  it('a capture can sit in several rooms, and a room publishes as one page', () => {
    const a = mk('P', 'Wordmark', 'Lowercase, always.'), b = mk('Q', 'Type scale', 'Four sizes are enough.');
    let { rooms, room } = addRoom([], 'Brand guidelines', 'The rules as they stand.');
    const second = addRoom(rooms, 'References'); rooms = second.rooms;
    rooms = toggleInRoom(toggleInRoom(toggleInRoom(rooms, room.id, a.id), room.id, b.id), second.room.id, a.id);
    expect(roomsWith(rooms, a.id).map(r => r.title)).toEqual(['Brand guidelines', 'References']);
    expect(toggleInRoom(rooms, second.room.id, a.id)[1].ids).toEqual([]);
    const html = publishPage('Brand guidelines', 'The rules <as they stand>.', roomEntries(rooms[0], [a, b]), f => `files/${f}`);
    expect(html).toContain('files/Wordmark.png');
    expect(html).toContain('<i>Four sizes are enough.</i>');
    expect(html).toContain('&lt;as they stand&gt;');
  });
});

describe('story', () => {
  it('every lens builds a skeleton from the same archive', () => {
    for (const lens of LENSES) {
      const s = skeleton(lens.id, 'Margin', demo, { now: Date.parse('2026-11-06T00:00:00Z') });
      expect(s.sections.length, lens.id).toBeGreaterThan(0);
      const md = renderMarkdown(s);
      expect(md).toContain('# Margin');
      expect(renderHTML(s)).toContain('<h1>Margin</h1>');
      expect(filesIn(s).length, lens.id).toBeGreaterThan(0);
      console.log(`${lens.id}: ${s.sections.map(x => `${x.heading}(${x.entries.length}${x.threads ? '+' + x.threads.length + 't' : ''})`).join(', ')} — ${s.explained}/${s.used} explained`);
    }
  });
  it('lenses differ', () => {
    const ids = (l: any) => skeleton(l, 'Margin', demo).sections.flatMap(s => s.entries.map(e => e.id)).join();
    expect(ids('craft')).not.toBe(ids('strategy'));
  });
  it('never puts words in the designer\'s mouth', () => {
    const e = newEntry('capture', 'P'); e.imageFile = 'x.png'; e.pivot = true; e.ai = { seen: 'A blue button' };
    const md = renderMarkdown(skeleton('strategy', 'P', [e]));
    expect(md).toContain('not written down yet');
    expect(md).toContain('_Ghast saw: A blue button_');
  });
  it('hands off a folder an agent can read', () => {
    const plan = handoffPlan('Glasshouse', demo);
    expect(plan.texts.map(t => t.name)).toEqual(['AGENTS.md', 'CLAUDE.md', 'CONTEXT.md', 'HANDOFF.md', 'moments.json']);
    expect(plan.files.length).toBeGreaterThan(10);
    expect(JSON.parse(plan.texts[4].contents).length).toBe(41);
    expect(plan.texts[2].contents).toContain('Decisions and reasons');
    const since = handoffPlan('Glasshouse', demo, { since: Date.parse('2026-03-20T00:00:00Z') });
    expect(JSON.parse(since.texts[4].contents).length).toBeLessThan(41);
  });
  it('makes a block to paste into an agent chat', () => {
    const picked = demo.filter(e => e.project === 'Glasshouse').slice(0, 3);
    const block = contextBlock('Glasshouse', picked, f => '/archive/images/' + f);
    expect(block).toContain('File: /archive/images/demo-lautrec-ambassadeurs.jpg');
    expect(block).toContain('Why: One red scarf carries the whole poster from across the street.');
    expect(block).toContain('Source: https://www.artic.edu/artworks/63620');
  });
  it('titles and automatic captures', () => {
    expect(displayTitle(demo[0])).toBe('The brief');
    expect(demo.filter(isAutomatic).length).toBeGreaterThan(5);
  });
});

describe('first run', () => {
  const mk = (kind: Entry['kind'], patch: Partial<Entry> = {}, at = '2026-01-01T10:00:00Z') => ({ ...newEntry(kind, 'New', new Date(at)), ...patch });
  it('cleans a typed name', () => {
    expect(cleanName('  Checkout \n  redesign ')).toBe('Checkout redesign');
    expect(cleanName('   ')).toBe('');
    expect(cleanName('x'.repeat(90)).length).toBe(60);
  });
  it('only goes on when the step has been done', () => {
    expect(canContinue('hello', { name: '', blocks: 0 })).toBe(true);
    expect(canContinue('name', { name: '  ', blocks: 0 })).toBe(false);
    expect(canContinue('name', { name: 'Card', blocks: 0 })).toBe(true);
    expect(canContinue('first', { name: 'Card', blocks: 0 })).toBe(false);
    expect(canContinue('first', { name: 'Card', blocks: 1 })).toBe(true);
  });
  it('asks for a why only when a block is waiting for one', () => {
    expect(after('first', true)).toBe('why');
    expect(after('first', false)).toBe('rhythm');
    expect(before('rhythm', false)).toBe('first');
    expect(before('rhythm', true)).toBe('why');
    expect(after('ready', true)).toBe('ready');
    expect(before('hello', true)).toBe('hello');
    expect(STEPS.map(counter)).toEqual(['', '1 / 4', '2 / 4', '3 / 4', '4 / 4', '']);
  });
  it('picks the block to ask about', () => {
    const commit = mk('iteration', { origin: 'git', prompt: 'Tighten padding' }, '2026-01-03T10:00:00Z');
    const file = mk('capture', { origin: 'import', imageFile: 'a.png' }, '2026-01-02T10:00:00Z');
    const shot = mk('capture', { origin: 'gesture', imageFile: 'b.png' }, '2026-01-01T10:00:00Z');
    const note = mk('note', { origin: 'manual', body: 'Where it stands.' }, '2026-01-04T10:00:00Z');
    const auto = mk('snapshot', { origin: 'auto', imageFile: 'c.png' }, '2026-01-05T10:00:00Z');
    const other = { ...mk('capture', { origin: 'gesture' }), project: 'Elsewhere' };
    expect(blocksIn([commit, file, shot, note, auto, other], 'New').map(e => e.id)).toEqual([note.id, commit.id, file.id, shot.id]);
    expect(firstBlock([commit, file, shot, note, auto, other], 'New')!.id).toBe(shot.id);
    expect(firstBlock([commit, file, note], 'New')!.id).toBe(file.id);
    expect(firstBlock([commit], 'New')!.id).toBe(commit.id);
    expect(firstBlock([note], 'New')).toBeNull(); // a note is already the person's words
    expect(firstBlock([{ ...shot, rationale: 'Because.' }], 'New')).toBeNull();
    expect(firstBlock([shot], undefined)).toBeNull();
    expect(allQuiet([commit])).toBe(true); // the channel hides commits until they have words
    expect(allQuiet([commit, shot])).toBe(false);
    expect(allQuiet([{ ...commit, rationale: 'Because.' }])).toBe(false);
    expect(allQuiet([])).toBe(false);
  });
  it('says what came in', () => {
    const commits = [1, 2, 3].map(() => mk('iteration', { origin: 'git', prompt: 'x' }));
    expect(tally([])).toBe('Nothing yet');
    expect(tally([mk('capture', { origin: 'gesture' })])).toBe('1 capture');
    expect(tally([...commits, mk('capture', { origin: 'import' }), mk('note')])).toBe('3 commits, 1 file and 1 note');
    expect(standing([])).toBe('Empty');
    expect(standing([mk('capture', { rationale: 'Because.' }), mk('capture')])).toBe('2 blocks · 1 with a why');
    expect(standing([mk('capture')])).toBe('1 block · 0 with a why');
  });
  it('picks up where it was left, distrusting what was saved', () => {
    const projects = [{ name: 'New' }];
    const shot = mk('capture', { origin: 'gesture' });
    expect(resume(undefined, projects, [])).toEqual({ step: 'hello' });
    expect(resume({ step: 'nonsense' as any }, projects, [])).toEqual({ step: 'hello' });
    expect(resume({ step: 'rhythm', project: 'Gone' }, projects, [])).toEqual({ step: 'name' });
    expect(resume({ step: 'first', project: 'New' }, projects, [])).toEqual({ step: 'first', project: 'New' });
    expect(resume({ step: 'why', project: 'New' }, projects, [])).toEqual({ step: 'first', project: 'New' });
    expect(resume({ step: 'why', project: 'New' }, projects, [shot])).toEqual({ step: 'why', project: 'New' });
  });
});
