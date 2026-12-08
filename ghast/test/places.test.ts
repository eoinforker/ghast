import { describe, expect, it } from 'vitest';
import { CELL, boxed, layoutMap, moveCards, noteRoom, offers, overview, skipOffer } from '../src/core/map';
import { ROOM_KINDS, STARTER_ROOMS, addRoom, coverOf, kindOf, roomContext, roomFace } from '../src/core/rooms';
import { Entry, ThemeBoard, newEntry } from '../src/core/types';

const mk = (title: string, why = '', kind: Entry['kind'] = 'capture') => { const e = newEntry(kind, 'P'); e.title = title; e.rationale = why; if (kind === 'capture') e.imageFile = `${title}.png`; return e; };

describe('the map: offers', () => {
  const a = mk('Popup, first pass', 'A small pill, bottom right.'), b = mk('Popup with a timer', 'The timer makes the popup feel urgent.'), c = mk('Escalating popup', 'Louder each time it is ignored.');
  const d = mk('Pricing table', 'Three tiers.'), f = mk('Type scale', 'Four sizes.'), g = mk('Popups in the wild', 'Collected from other apps.');
  const board = (): ThemeBoard => ({ groups: [
    { id: 'pop', title: 'Popups', ids: [a.id, b.id] },
    { id: 'misc', title: 'Unsorted', ids: [c.id, d.id] },
    { id: 'type', title: 'Typography', ids: [f.id, g.id] },
  ] });
  const all = [a, b, c, d, f, g];

  it('offers what uses a group’s name, from wherever it sits, and nothing else', () => {
    const o = offers(board(), all);
    expect(new Set(o.get('pop'))).toEqual(new Set([c.id, g.id]));
    expect(o.get('type')).toBeUndefined();
    expect(o.get('misc')).toBeUndefined(); // a group with no name of its own asks for nothing
    // Shared words alone are not enough: a name or a note has to fit.
    const plain = { groups: [{ id: 'x', title: 'Alpha', ids: [a.id, b.id] }, { id: 'y', title: 'Beta', ids: [c.id] }] };
    expect(offers(plain, all).size).toBe(0);
  });
  it('a note can make the offer; a capture is offered to one group only', () => {
    const noted = board(); noted.groups[2].note = 'Everything about pricing and tiers.';
    expect(offers(noted, all).get('type')).toEqual([d.id]);
    const two = { groups: [{ id: 'p1', title: 'Popups', ids: [a.id] }, { id: 'p2', title: 'Popup timers', ids: [] as string[] }, { id: 'u', title: 'Unsorted', ids: [b.id] }] };
    const o = offers(two, all), where = [...o].filter(([, ids]) => ids.includes(b.id));
    expect(where).toHaveLength(1);
    expect(where[0][0]).toBe('p2'); // "popup" and "timer" both fit there
  });
  it('an offer turned down is not made again, and nothing moves until it is taken', () => {
    const start = board();
    const skipped = skipOffer(start, 'pop', [c.id]);
    expect(skipped.groups.map(x => x.ids)).toEqual(start.groups.map(x => x.ids));
    expect(offers(skipped, all).get('pop')).toEqual([g.id]);
    const taken = moveCards(skipped, [g.id], 'pop');
    expect(taken.groups[0].ids).toEqual([a.id, b.id, g.id]);
    expect(taken.groups[2].ids).toEqual([f.id]);
    expect(taken.touched).toBe(true);
    expect(offers(taken, all).get('pop')).toBeUndefined();
  });
  it('what is dragged out of a group by hand is not offered back to it', () => {
    const out = moveCards(board(), [a.id], 'misc');
    expect(out.groups[0].skipped).toEqual([a.id]);
    expect(offers(out, all).get('pop') ?? []).not.toContain(a.id);
    // Put back by hand, it is simply there again.
    const back = moveCards(out, [a.id], 'pop');
    expect(back.groups[0].ids).toContain(a.id);
    expect(back.groups[0].skipped).toEqual([]);
  });
  it('moves several at once, in order, and leaves the board alone for a group that is gone', () => {
    const b0 = board(), moved = moveCards(b0, [d.id, a.id, d.id], 'type');
    expect(moved.groups[2].ids).toEqual([f.id, g.id, d.id, a.id]);
    expect(moved.groups.flatMap(x => x.ids).sort()).toEqual(all.map(e => e.id).sort());
    expect(moveCards(b0, [a.id], 'nowhere')).toBe(b0);
  });
});

describe('the map: notes, boxes and the overview', () => {
  const a = mk('One'), b = mk('Two'), c = mk('Three');
  it('keeps room for a note above the pictures, four lines at most', () => {
    expect(noteRoom(undefined, 440)).toBe(0);
    expect(noteRoom('   ', 440)).toBe(0);
    const one = noteRoom('Short.', 440), long = noteRoom('word '.repeat(400), 440);
    expect(one).toBe(36);
    expect(long).toBe(96);
    const plain = layoutMap({ groups: [{ id: 'g', title: 'G', ids: [a.id] }] }), noted = layoutMap({ groups: [{ id: 'g', title: 'G', note: 'Short.', ids: [a.id] }] });
    expect(noted.clusters[0].head - plain.clusters[0].head).toBe(one);
    expect(noted.clusters[0].items[0].y - plain.clusters[0].items[0].y).toBe(one);
    expect(noted.clusters[0].h - plain.clusters[0].h).toBe(one);
  });
  it('a box takes the pictures it touches, in any group', () => {
    const m = layoutMap({ groups: [{ id: 'g1', title: 'A', ids: [a.id, b.id] }, { id: 'g2', title: 'B', ids: [c.id] }] });
    const [p, q] = m.clusters[0].items, r = m.clusters[1].items[0];
    expect(boxed(m, { x: p.x + 10, y: p.y + 10, w: 5, h: 5 })).toEqual([a.id]);
    expect(new Set(boxed(m, { x: p.x + 10, y: p.y + 10, w: r.x - p.x + 20, h: 30 }))).toEqual(new Set([a.id, b.id, c.id]));
    // The caption under a picture is not the picture.
    expect(boxed(m, { x: q.x, y: q.y + q.h - CELL.caption + 4, w: 20, h: 10 })).toEqual([]);
    expect(boxed(m, { x: -500, y: -500, w: 10, h: 10 })).toEqual([]);
  });
  it('draws the whole map small, centred in its panel', () => {
    const m = layoutMap({ groups: [{ id: 'g1', title: 'A', ids: [a.id, b.id] }, { id: 'g2', title: 'B', ids: [c.id], x: -900, y: 2400 }] });
    const o = overview(m, 236, 132);
    for (const cl of m.clusters) {
      expect(o.x + cl.x * o.k).toBeGreaterThanOrEqual(7.9);
      expect(o.y + cl.y * o.k).toBeGreaterThanOrEqual(7.9);
      expect(o.x + (cl.x + cl.w) * o.k).toBeLessThanOrEqual(228.1);
      expect(o.y + (cl.y + cl.h) * o.k).toBeLessThanOrEqual(124.1);
    }
    expect(overview({ clusters: [], x: 0, y: 0, width: 1, height: 1 }, 236, 132).k).toBeGreaterThan(0);
  });
});

describe('rooms: what they are for', () => {
  const wordmark = mk('Wordmark', 'Lowercase, always.'), rule = mk('Four sizes', '', 'decision'), ref = mk('A poster I keep');
  rule.body = 'Four sizes are enough.\nNo fifth.'; rule.alternatives = 'A modular scale.';
  ref.via = { handle: 'mira', slug: 'type', id: 'b1' }; ref.body = '@mira: “Loud on purpose.”'; ref.project = 'Inbox';
  wordmark.ai = { seen: 'A lowercase wordmark on white.' };
  const paths = (f: string) => `/archive/images/${f}`;

  it('knows its kind: the one chosen, else what the name says', () => {
    expect(STARTER_ROOMS.map(r => kindOf({ title: r.title }))).toEqual(STARTER_ROOMS.map(r => r.kind));
    expect(kindOf({ title: 'Brand guidelines', kind: 'references' })).toBe('references');
    expect(kindOf({ title: 'Keepers' })).toBe('collection');
    expect(kindOf({ title: 'Keepers', kind: 'nonsense' as any })).toBe('collection');
    expect(addRoom([], 'Rules', '', 'guidelines').room.kind).toBe('guidelines');
    expect('kind' in addRoom([], 'Rules').room).toBe(false);
    expect(new Set(ROOM_KINDS.map(k => k.id)).size).toBe(4);
  });
  it('hands a room to an agent in the room’s order, worded by its kind', () => {
    const room = { id: 'r', title: 'Brand', note: 'The rules\nas they stand.', ids: [rule.id, wordmark.id, ref.id, 'gone'], kind: 'guidelines' as const };
    const text = roomContext(room, [wordmark, ref, rule], paths);
    expect(text.startsWith('Guidelines: "Brand" (from Ghast, 3 blocks).')).toBe(true);
    expect(text).toContain('say so before you build it');
    expect(text).toContain('What this room is for: The rules as they stand.');
    // The order is the room's, not the calendar's.
    expect(text.indexOf('1. Four sizes')).toBeGreaterThan(0);
    expect(text.indexOf('1. Four sizes')).toBeLessThan(text.indexOf('2. Wordmark'));
    expect(text.indexOf('2. Wordmark')).toBeLessThan(text.indexOf('3. A poster I keep'));
    expect(text).toContain('   Decided: Four sizes are enough. No fifth.');
    expect(text).toContain('   Also considered: A modular scale.');
    expect(text).toContain('   File: /archive/images/Wordmark.png');
    expect(text).toContain('   Why: Lowercase, always.');
    expect(text).toContain('   Ghast saw: A lowercase wordmark on white.');
    const as = (kind: any) => roomContext({ ...room, kind }, [wordmark, ref, rule], paths);
    expect(as('context')).toContain('Read this before you build anything for me.');
    expect(as('references')).toContain('Take the idea, not the thing');
    expect(as('collection').startsWith('A room from Ghast: "Brand" (3 blocks).')).toBe(true);
    // Only the opening differs: the blocks are the same words whatever the kind.
    const body = (t: string) => t.slice(t.indexOf('\n1. '));
    expect(body(as('context'))).toBe(body(text));
  });
  it('never passes someone else’s words off as the designer’s why', () => {
    const text = roomContext({ id: 'r', title: 'References', ids: [ref.id] }, [ref], paths);
    expect(text).toContain('1. A poster I keep (capture, kept from @mira)');
    expect(text).toContain('   Their words: @mira: “Loud on purpose.”');
    expect(text).not.toContain('   Why:');
    expect(roomContext({ id: 'r', title: 'Empty', ids: [] }, [], paths)).toContain('(0 blocks)');
  });
  it('a room’s cover is the block chosen, while it is still there and has a picture', () => {
    const room = { id: 'r', title: 'Brand', ids: [rule.id, wordmark.id, ref.id] };
    expect(coverOf(room, [wordmark, ref, rule])!.id).toBe(wordmark.id);
    expect(coverOf({ ...room, cover: ref.id }, [wordmark, ref, rule])!.id).toBe(ref.id);
    expect(coverOf({ ...room, cover: rule.id }, [wordmark, ref, rule])!.id).toBe(wordmark.id); // words can't be a cover
    expect(coverOf({ ...room, cover: ref.id, ids: [rule.id, wordmark.id] }, [wordmark, ref, rule])!.id).toBe(wordmark.id);
    expect(coverOf({ ...room, ids: [rule.id] }, [rule])).toBeNull();
    expect(roomFace({ ...room, cover: ref.id }, [wordmark, ref, rule]).map(e => e.id)).toEqual([ref.id, wordmark.id]);
    expect(roomFace(room, [wordmark, ref, rule], 1).map(e => e.id)).toEqual([wordmark.id]);
  });
});
