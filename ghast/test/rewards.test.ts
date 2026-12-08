import { describe, expect, it } from 'vitest';
import { EYES, GROWTH, MARKS, TINTS, avatarOf, avatarSVG, growth, seedOf } from '../src/core/avatar';
import { KEEPSAKE_ART, keepsakeSVG } from '../src/core/keepsakeart';
import { KEEPSAKES, KEEPSAKE_KINDS, Keepsake, agoToday, cleanLink, cleanPlace, connectedLine, factsOf, keepsakesDue, keepsakesFrom, letterFor, linkLabel, seasonOf, seasons, shownKeepsake, weeksEver, weeksTended } from '../src/core/rewards';
import { addRoom } from '../src/core/rooms';
import { Entry, ThemeGroup, newEntry } from '../src/core/types';

// Dates are made in the computer's own time, as the rules read them, so these hold in any time zone.
const at = (y: number, m: number, d: number, h = 10) => new Date(y, m - 1, d, h);
const NOW = at(2026, 12, 8, 15).getTime();
let n = 0;
const block = (when: Date, more: Partial<Entry> = {}): Entry => ({ ...newEntry('capture', 'Checkout', when), id: `E${++n}`, title: `Block ${n}`, imageFile: `p${n}.png`, origin: 'gesture', ...more });
const room = (title: string, ids: string[], when?: string): ThemeGroup => ({ id: `r-${title}`, title, ids, ...(when ? { at: when } : {}) });

describe('the ghost that belongs to a handle', () => {
  it('is the same every time for the same handle, whatever its case, and different for another', () => {
    expect(avatarSVG('mira')).toBe(avatarSVG('mira'));
    expect(avatarSVG('Mira')).toBe(avatarSVG('mira'));
    expect(seedOf(' mira ')).toBe(seedOf('MIRA'));
    const looks = new Set(['mira', 'jon', 'ada', 'theo', 'ines', 'kofi', 'sam', 'lena', 'omar', 'yuki', 'noor', 'pia'].map(h => avatarSVG(h)));
    expect(looks.size).toBeGreaterThanOrEqual(11);
  });

  it('takes its tint from the brand’s own colours, its eyes from the ghost’s moods, and one small mark', () => {
    const brand = new Set(['#f5f3ee', '#fcfbf9', '#16171b', '#121317', '#3ddba4', '#0c7a57', '#efece5', '#dddbd6', '#dce7df', '#ecdccf', '#dbe4ec', '#1c1d22', '#2b2c32', '#1b2923', '#30251f', '#1b2531']);
    for (const t of TINTS) { expect(brand.has(t.bg), t.id).toBe(true); expect(brand.has(t.body), t.id).toBe(true); expect(t.bg).not.toBe(t.body); }
    const tints = new Set<string>(), eyes = new Set<string>(), marks = new Set<string>();
    for (let i = 0; i < 400; i++) { const a = avatarOf(`person-${i}`); tints.add(a.tint.id); eyes.add(a.eyes); marks.add(a.mark); expect(TINTS).toContain(a.tint); }
    expect(tints.size).toBe(TINTS.length); expect(eyes.size).toBe(EYES.length); expect(marks.size).toBe(MARKS.length);
    // Never asleep: that face is for empty pages.
    expect(EYES as readonly string[]).not.toContain('sleepy');
  });

  it('grows more detailed as the archive grows, and never less', () => {
    expect(GROWTH.map(growth)).toEqual([1, 2, 3, 4, 5, 6]);
    expect([0, -4, NaN].map(growth)).toEqual([0, 0, 0]);
    let last = -1, lastLevel = -1;
    for (const kept of [0, 1, 9, 10, 49, 50, 150, 400, 999, 1000, 50_000]) {
      const a = avatarOf('mira', kept);
      expect(a.around.length).toBeGreaterThanOrEqual(last); expect(a.level).toBeGreaterThanOrEqual(lastLevel);
      last = a.around.length; lastLevel = a.level;
      // What makes it theirs does not change as it grows.
      expect([a.tint.id, a.eyes, a.mark, a.side]).toEqual([avatarOf('mira').tint.id, avatarOf('mira').eyes, avatarOf('mira').mark, avatarOf('mira').side]);
    }
    expect(avatarOf('mira', 0).around).toEqual([]);
    expect(avatarOf('mira', 1000).around.length).toBeGreaterThan(avatarOf('mira', 10).around.length);
  });

  it('with no handle is the plain ghost on paper, with no mark', () => {
    const a = avatarOf('', 60);
    expect(a.tint.id).toBe('paper'); expect(a.eyes).toBe('open');
    expect(a.ghost).toHaveLength(3); // the body and two eyes
    expect(a.level).toBe(3);
  });

  it('draws only from numbers and fixed colours: nothing a handle holds reaches the SVG', () => {
    const svg = avatarSVG('"><script>alert(1)</script>', 20);
    expect(svg).not.toMatch(/script|alert/);
    expect(svg).toMatch(/^<svg class="avatar" width="96" height="96" viewBox="0 0 120 120"/);
    expect(svg.replace(/<[^>]+>/g, '')).toBe('');
  });
});

describe('keepsakes', () => {
  it('there are six, each with a drawn object and a name, and none of them is a count', () => {
    expect(KEEPSAKE_KINDS).toEqual(['why', 'room', 'pivot', 'told', 'connection', 'year']);
    for (const k of KEEPSAKE_KINDS) {
      expect(KEEPSAKES[k].name).toMatch(/^First /);
      expect(KEEPSAKE_ART[k].length).toBeGreaterThan(1);
      expect(KEEPSAKE_ART[k].filter(s => s.as === 'mark')).toHaveLength(1); // one touch of the highlighter
      expect(keepsakeSVG(k)).toContain('class="mk"');
      expect(`${KEEPSAKES[k].name} ${KEEPSAKES[k].says}`).not.toMatch(/\d|streak|level|points|badge/i);
    }
  });

  it('nothing exists until it happens', () => {
    expect(keepsakesDue(NOW, [], { entries: [], rooms: [] })).toEqual([]);
    const plain = [block(at(2026, 11, 2)), block(at(2026, 11, 3))];
    expect(keepsakesDue(NOW, [], { entries: plain, rooms: [] })).toEqual([]);
  });

  it('a first why, a first turning point and a first room each come once, with the date and the block they came from', () => {
    const a = block(at(2026, 11, 2)), b = block(at(2026, 11, 5), { rationale: 'Because the middle plan should win.' }), c = block(at(2026, 11, 9), { pivot: true, rationale: 'Dropped the carousel.' });
    const rooms = [room('Brand guidelines', [c.id, a.id], '2026-11-20T09:00:00Z')];
    const due = keepsakesDue(NOW, [], { entries: [c, a, b], rooms }, true);
    expect(due.map(k => k.kind)).toEqual(['why', 'pivot', 'room']);
    expect(due[0]).toMatchObject({ kind: 'why', entry: b.id, title: b.title, project: 'Checkout', at: b.createdAt });
    expect(due[1]).toMatchObject({ kind: 'pivot', entry: c.id, at: c.createdAt });
    expect(due[2]).toMatchObject({ kind: 'room', room: 'Brand guidelines', entry: c.id, at: '2026-11-20T09:00:00Z' });
    // Kept once: the same archive, looked at again, gives nothing new.
    expect(keepsakesDue(NOW, due, { entries: [c, a, b], rooms })).toEqual([]);
    // And what is kept stays as it was, even when the block is gone or an earlier why is written later.
    const earlier = block(at(2026, 10, 1), { rationale: 'Older.' });
    expect(keepsakesDue(NOW, due, { entries: [earlier], rooms: [] })).toEqual([]);
  });

  it('noticed as it happens, a first is dated now; an archive from before keepsakes is dated as well as it can say', () => {
    const b = block(at(2026, 3, 5), { rationale: 'Why.' });
    expect(keepsakesDue(NOW, [], { entries: [b], rooms: [] }, true)[0].at).toBe(b.createdAt);
    expect(keepsakesDue(NOW, [], { entries: [b], rooms: [] }, false)[0].at).toBe(new Date(NOW).toISOString().replace(/\.\d{3}Z$/, 'Z'));
    // A room with no date of its own and nothing in it was opened, as far as anyone can say, when it was noticed.
    expect(keepsakesDue(NOW, [], { entries: [], rooms: [room('Empty', [])] }, true)[0]).toMatchObject({ kind: 'room', room: 'Empty' });
    expect(keepsakesDue(NOW, [], { entries: [], rooms: [room('Empty', [])] }, true)[0].entry).toBeUndefined();
    expect(addRoom([], 'New').room.at).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it('a first connection is the first room to hold the person’s blocks from two projects', () => {
    const a = block(at(2026, 11, 2)), b = block(at(2026, 11, 3)), c = block(at(2026, 11, 4), { project: 'Brand' });
    expect(keepsakesDue(NOW, [], { entries: [a, b, c], rooms: [room('One project', [a.id, b.id])] }).map(k => k.kind)).toEqual(['room']);
    const due = keepsakesDue(NOW, [], { entries: [a, b, c], rooms: [room('One project', [a.id, b.id]), room('Moves', [a.id, c.id])] });
    expect(due.find(k => k.kind === 'connection')).toMatchObject({ entry: c.id, room: 'Moves', project: 'Brand' });
    // A block kept from someone else is not the person's own project meeting another.
    const theirs = block(at(2026, 11, 5), { project: 'Inbox', via: { handle: 'jon', slug: 'refs', id: 'x' } });
    expect(keepsakesDue(NOW, [], { entries: [a, theirs], rooms: [room('Mixed', [a.id, theirs.id])] }).some(k => k.kind === 'connection')).toBe(false);
  });

  it('a first project told comes when a project is told, from its latest moment that carries the story', () => {
    const a = block(at(2026, 11, 2), { rationale: 'Why.' }), b = block(at(2026, 11, 3), { origin: 'auto', title: '' });
    const have = keepsakesDue(NOW, [], { entries: [a, b], rooms: [] });
    expect(have.some(k => k.kind === 'told')).toBe(false);
    const due = keepsakesDue(NOW, have, { entries: [a, b], rooms: [], told: { project: 'Checkout' } });
    expect(due).toHaveLength(1); expect(due[0]).toMatchObject({ kind: 'told', entry: a.id, project: 'Checkout' });
    expect(keepsakesDue(NOW, have, { entries: [a, b], rooms: [], told: { project: 'Empty project' } })).toEqual([]);
  });

  it('a first year comes a year after the first block, and not a day before', () => {
    const first = block(at(2025, 12, 9));
    expect(keepsakesDue(NOW, [], { entries: [first], rooms: [] }).some(k => k.kind === 'year')).toBe(false);
    const due = keepsakesDue(at(2026, 12, 9, 12).getTime(), [], { entries: [first], rooms: [] });
    expect(due.find(k => k.kind === 'year')).toMatchObject({ entry: first.id, at: new Date(at(2026, 12, 9).getTime()).toISOString().replace(/\.\d{3}Z$/, 'Z') });
  });

  it('the shipped examples, other people’s words and a clock set wrong never make one', () => {
    const example = block(at(2026, 11, 2), { rationale: 'Shipped.', pivot: true, example: true });
    const kept = block(at(2026, 11, 3), { kind: 'note', body: '@jon: “his why”', imageFile: undefined, via: { handle: 'jon', slug: 'refs', id: 'x' } });
    const future = block(at(2031, 1, 1), { rationale: 'From a clock set wrong.' });
    expect(keepsakesDue(NOW, [], { entries: [example, kept, future, block(at(2026, 11, 4))], rooms: [] })).toEqual([]);
  });

  it('reads what was stored tolerantly: known kinds, one of each, oldest first', () => {
    const raw = [{ kind: 'year', at: '2026-12-01T00:00:00Z' }, { kind: 'why', at: '2026-03-01T10:00:00Z', entry: 'E1', title: 'T' }, { kind: 'why', at: '2026-04-01T10:00:00Z' }, { kind: 'trophy', at: '2026-01-01T00:00:00Z' }, { kind: 'room', at: 'whenever' }, null, 'x'];
    expect(keepsakesFrom(raw).map(k => k.kind)).toEqual(['why', 'year']);
    expect(keepsakesFrom(undefined)).toEqual([]); expect(keepsakesFrom({})).toEqual([]);
    // Shown to others, a keepsake is which, when and the block's title: never its id or its project.
    const k: Keepsake = { kind: 'why', at: '2026-03-01T10:00:00Z', entry: 'E1', title: 'Wordmark', project: 'Secret client', room: 'r' };
    expect(shownKeepsake(k)).toEqual({ kind: 'why', at: '2026-03-01T10:00:00Z', title: 'Wordmark' });
  });
});

describe('weeks tended, and the plain facts', () => {
  it('counts weeks in which anything was kept, and a week away changes nothing', () => {
    // Monday 2 Nov 2026 to Sunday 8 Nov is one week; then nothing for three weeks; then one block.
    const list = [block(at(2026, 11, 2)), block(at(2026, 11, 4)), block(at(2026, 11, 8, 23)), block(at(2026, 11, 9, 1)), block(at(2026, 12, 2))];
    expect(weeksTended(list, NOW)).toBe(3);
    expect(weeksTended(list.slice(0, 3), NOW)).toBe(1);
    expect(weeksTended([], NOW)).toBe(0);
  });

  it('never goes down as time passes or as more is kept: there is nothing to break', () => {
    const list: Entry[] = []; let last = 0;
    for (const [m, d] of [[1, 5], [1, 6], [3, 20], [3, 21], [7, 1], [11, 30]]) {
      list.push(block(at(2026, m, d)));
      const n = weeksTended(list, NOW); expect(n).toBeGreaterThanOrEqual(last); last = n;
    }
    expect(last).toBe(4);
    // The same archive a year later, with nothing added, says the same.
    expect(weeksTended(list, at(2027, 12, 8).getTime())).toBe(4);
  });

  it('deleting old blocks takes nothing back: the figure shown is the most that was ever counted', () => {
    const list = [block(at(2026, 1, 5)), block(at(2026, 3, 20)), block(at(2026, 7, 1))];
    expect(weeksEver(list, undefined, NOW)).toBe(3);
    expect(weeksEver(list.slice(2), 3, NOW)).toBe(3);
    expect(weeksEver([], 3, NOW)).toBe(3);
    expect(weeksEver(list, 2, NOW)).toBe(3);
    for (const odd of [NaN, -4, '12', null, Infinity]) expect(weeksEver(list.slice(0, 1), odd, NOW)).toBe(1);
  });

  it('the facts are the person’s own: examples are never counted, and someone else’s words are not a why written', () => {
    const list = [block(at(2026, 5, 2), { rationale: 'Mine.' }), block(at(2026, 6, 2)), block(at(2026, 4, 1), { example: true, rationale: 'Shipped.' }),
      block(at(2026, 7, 1), { kind: 'note', body: '@jon: “his”', via: { handle: 'jon', slug: 's', id: 'i' } })];
    expect(factsOf(list, [room('A', []), room('B', [])], NOW)).toEqual({ kept: 3, whys: 1, rooms: 2, since: list[0].createdAt });
    expect(factsOf([], [], NOW)).toEqual({ kept: 0, whys: 0, rooms: 0, since: '' });
  });
});

describe('a year ago today', () => {
  it('finds what was kept on this day a year ago, the ones with the person’s words first', () => {
    const quiet = block(at(2025, 12, 8, 9), { origin: 'auto', title: '' }), said = block(at(2025, 12, 8, 14), { rationale: 'The grid finally held.' }), other = block(at(2025, 12, 7));
    const ago = agoToday([quiet, said, other, block(at(2026, 12, 1))], NOW)!;
    expect(ago).toMatchObject({ span: 'year', years: 1, label: 'A year ago today' });
    expect(ago.entries.map(e => e.id)).toEqual([said.id, quiet.id]);
    expect(ago.id).toBe('ago:year:2026-12-08');
  });

  it('goes further back when last year holds nothing that day', () => {
    const old = block(at(2023, 12, 8));
    expect(agoToday([old, block(at(2025, 6, 1))], NOW)).toMatchObject({ span: 'year', years: 3, label: 'Three years ago today' });
  });

  it('is a month ago while the archive is younger than a year, and only then', () => {
    const b = block(at(2026, 11, 8), { rationale: 'A month in.' });
    expect(agoToday([block(at(2026, 10, 20)), b], NOW)).toMatchObject({ span: 'month', label: 'A month ago today', id: 'ago:month:2026-12-08' });
    expect(agoToday([block(at(2024, 1, 1)), b], NOW)).toBeNull();
  });

  it('is nothing on most days, on a day with no month ago, and for work that isn’t the person’s', () => {
    expect(agoToday([], NOW)).toBeNull();
    expect(agoToday([block(at(2025, 12, 9))], NOW)).toBeNull();
    // 31 December has no month ago in November.
    expect(agoToday([block(at(2026, 11, 30)), block(at(2026, 12, 1))], at(2026, 12, 31).getTime())).toBeNull();
    expect(agoToday([block(at(2025, 12, 8), { example: true })], NOW)).toBeNull();
    expect(agoToday([block(at(2026, 1, 1)), block(at(2025, 12, 8), { via: { handle: 'jon', slug: 's', id: 'i' } })], NOW)).toBeNull();
  });
});

describe('seasons', () => {
  const nov = [
    block(at(2026, 11, 2, 9), { title: 'Three plans', rationale: 'Three plans, because two felt like a trap.' }),
    block(at(2026, 11, 2, 15), { title: '', origin: 'auto' }),
    block(at(2026, 11, 12), { title: 'Middle wins', rationale: 'The middle plan is the one that should be chosen.', pivot: true }),
    block(at(2026, 11, 20), { title: 'Receipt', project: 'Brand' }),
    block(at(2026, 11, 28), { kind: 'decision', title: 'No carousel', body: 'It hid the price.', imageFile: undefined }),
  ];
  const dec = [block(at(2026, 12, 3), { rationale: 'This month is not over.' })];

  it('there is a letter for each month and year that has ended and has something of the person’s in it', () => {
    expect(seasons([...nov, ...dec], NOW).map(s => s.id)).toEqual(['2026-11']);
    const later = at(2027, 1, 2).getTime();
    expect(seasons([...nov, ...dec], later).map(s => s.id)).toEqual(['2026', '2026-12', '2026-11']);
    expect(seasons([], NOW)).toEqual([]);
    // A month of nothing but automatic captures has nothing to say in the person's words or pictures.
    expect(seasons([block(at(2026, 10, 3), { origin: 'auto', title: '' })], NOW)).toEqual([]);
    expect(seasons([block(at(2026, 10, 3), { example: true, rationale: 'Shipped.' })], NOW)).toEqual([]);
    expect(seasonOf('2026-11')).toMatchObject({ kind: 'month', title: 'November 2026' });
    expect(seasonOf('2026')).toMatchObject({ kind: 'year', title: '2026' });
    for (const bad of ['', '2026-13', '2026-00', 'nov', '26-11']) expect(seasonOf(bad)).toBeNull();
  });

  it('a letter is the season’s figures and then the person’s own whys, word for word, in the order they were written', () => {
    const l = letterFor([...dec, ...nov].reverse(), '2026-11', NOW)!;
    expect(l.season.title).toBe('November 2026');
    expect(l.figures).toEqual({ kept: 5, whys: 3, days: 4, projects: ['Checkout', 'Brand'], turns: 1 });
    expect(l.opening).toBe('5 blocks kept across 2 projects, on 4 days. 3 have a why in your words.');
    expect(l.whys.map(w => w.words)).toEqual(['Three plans, because two felt like a trap.', 'The middle plan is the one that should be chosen.', 'It hid the price.']);
    expect(l.whys[1]).toMatchObject({ pivot: true, title: 'Middle wins', project: 'Checkout' });
    // Every word of it that is not a figure or a date is the person's.
    const theirs = new Set(nov.flatMap(e => [e.rationale, e.body, e.title]).filter(Boolean));
    for (const w of l.whys) { expect(theirs.has(w.words)).toBe(true); expect(theirs.has(w.title)).toBe(true); }
    // Pictures kept by hand that are not already beside a why. The automatic one is left out.
    expect(l.pictures.map(p => p.title)).toEqual(['Receipt']);
    expect(l.first).toMatchObject({ title: 'Three plans' }); expect(l.last).toMatchObject({ title: 'No carousel' });
  });

  it('there is none for a season still running, one that never was, or one with nothing in it', () => {
    expect(letterFor([...nov, ...dec], '2026-12', NOW)).toBeNull();
    expect(letterFor([...nov, ...dec], '2026', NOW)).toBeNull();
    expect(letterFor(nov, '2026-10', NOW)).toBeNull();
    expect(letterFor(nov, 'nonsense', NOW)).toBeNull();
  });

  it('a busy season is heard from throughout: turning points first, the rest spread across it', () => {
    const many = Array.from({ length: 40 }, (_, i) => block(at(2026, 10, 1 + (i % 28), 8 + (i % 9)), { rationale: `Reason ${i}`, pivot: i === 37 }));
    const l = letterFor(many, '2026-10', NOW)!;
    expect(l.whys).toHaveLength(6);
    expect(l.whys.some(w => w.pivot)).toBe(true);
    expect(l.whys.map(w => w.at)).toEqual([...l.whys.map(w => w.at)].sort());
    const days = l.whys.map(w => new Date(w.at).getDate());
    expect(Math.max(...days) - Math.min(...days)).toBeGreaterThan(14);
    expect(l.figures.whys).toBe(40);
    const year = letterFor(many, '2026', at(2027, 1, 5).getTime())!;
    expect(year.whys).toHaveLength(12);
  });

  it('with no why written it says so, and offers nothing in its place', () => {
    const l = letterFor([block(at(2026, 9, 4)), block(at(2026, 9, 6))], '2026-09', NOW)!;
    expect(l.whys).toEqual([]);
    expect(l.opening).toBe('2 blocks kept in Checkout, on 2 days. None has a why yet.');
    expect(l.pictures).toHaveLength(2);
  });
});

describe('a block of yours was connected, and the profile’s own fields', () => {
  it('says who, which block and into which room, and counts nothing', () => {
    expect(connectedLine({ name: 'Jon Bell', handle: 'jon', title: 'Wordmark', room: 'References' })).toBe('Jon Bell connected “Wordmark” into References');
    expect(connectedLine({ name: '', handle: 'jon', title: '', room: '' })).toBe('@jon connected one of your blocks into a room of theirs');
    expect(connectedLine({ name: 'Jon', handle: 'jon', title: 'A', room: 'B' })).not.toMatch(/\d/);
  });

  it('a link is a web address or nothing, and a place is one short line', () => {
    expect(cleanLink('example.com')).toBe('https://example.com/');
    expect(cleanLink(' https://mira.studio/work ')).toBe('https://mira.studio/work');
    for (const bad of ['javascript:alert(1)', 'mailto:a@b.co', 'not a link', 'localhost', 'https://user:pw@example.com', 'ftp://example.com', '', 'x'.repeat(300) + '.com']) expect([bad, cleanLink(bad)]).toEqual([bad, '']);
    expect(linkLabel('https://www.mira.studio/')).toBe('mira.studio');
    expect(cleanPlace('  Lagos,\n  Nigeria ')).toBe('Lagos, Nigeria');
    expect(cleanPlace('x'.repeat(200))).toHaveLength(60);
    expect(cleanPlace(null)).toBe('');
  });
});
