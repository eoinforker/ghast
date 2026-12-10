import { describe, expect, it } from 'vitest';
import { applyFilter } from '../src/core/filter';
import { Rect, reorder, slot } from '../src/core/select';
import { Entry, ThemeBoard } from '../src/core/types';

const entry = (id: string, day: number, o: Partial<Entry> = {}): Entry => ({
  id,
  kind: 'inspiration',
  project: 'Poster wall',
  createdAt: new Date(Date.UTC(2026, 3, day)).toISOString(),
  title: id,
  body: '',
  rationale: '',
  alternatives: '',
  link: '',
  tags: [],
  ...o,
});

// Two-column CSS multi-column masonry layout (column-width: 216px, column-gap: 18px, vertical margin-bottom: 18px):
// Column 0 (x=0):   a (h=140, y=0..140),   b (h=200, y=158..358), c (h=120, y=376..496)
// Column 1 (x=234): d (h=180, y=0..180),   e (h=140, y=198..338)
const masonry: Rect[] = [
  { id: 'a', x: 0, y: 0, w: 216, h: 140 },
  { id: 'b', x: 0, y: 158, w: 216, h: 200 },
  { id: 'c', x: 0, y: 376, w: 216, h: 120 },
  { id: 'd', x: 234, y: 0, w: 216, h: 180 },
  { id: 'e', x: 234, y: 198, w: 216, h: 140 },
];

describe('slot() in masonry mode', () => {
  it('returns null for an empty list', () => {
    expect(slot([], 100, 100, 'masonry')).toBeNull();
  });

  it('draws a horizontal drop line centered in the vertical gap between stacked prints', () => {
    // Top half of b -> insert before b, line centered in the 18px gap (y = 158 - 9 = 149)
    const topB = slot(masonry, 100, 180, 'masonry');
    expect(topB).toEqual({ before: 'b', line: { x: 0, y: 149, w: 216, h: 0 } });

    // Bottom half of b -> insert before c, line centered in the 18px gap (y = 358 + 9 = 367)
    const botB = slot(masonry, 100, 310, 'masonry');
    expect(botB).toEqual({ before: 'c', line: { x: 0, y: 367, w: 216, h: 0 } });
  });

  it('uses column weighting (dx * 4 + dy) so empty space below a shorter column stays in that column', () => {
    // Column 1 ends at y=338 (e); Column 0 has c at y=376..496.
    // Pointer at x=300, y=420 is directly below Column 1: dx=0 for e (d=82), dx=84 for c (d=336).
    const belowCol1 = slot(masonry, 300, 420, 'masonry');
    expect(belowCol1?.before).toBeNull();
    expect(belowCol1?.line).toEqual({ x: 234, y: 338 + 8, w: 216, h: 0 });
  });

  it('handles top-of-column and bottom-of-column boundaries across columns cleanly', () => {
    // Top half of first item in Column 0 -> before 'a', default 8px gap above
    expect(slot(masonry, 100, 20, 'masonry')).toEqual({ before: 'a', line: { x: 0, y: -8, w: 216, h: 0 } });

    // Bottom half of last item in Column 0 -> before 'd' (start of Column 1), default 8px gap below
    expect(slot(masonry, 100, 480, 'masonry')).toEqual({ before: 'd', line: { x: 0, y: 496 + 8, w: 216, h: 0 } });

    // Top half of first item in Column 1 -> before 'd', default 8px gap above
    expect(slot(masonry, 300, 30, 'masonry')).toEqual({ before: 'd', line: { x: 234, y: -8, w: 216, h: 0 } });
  });

  it('stays backward-compatible with row-major grid (false) and flat list (true)', () => {
    const grid: Rect[] = [
      { id: 'a', x: 0, y: 0, w: 100, h: 100 },
      { id: 'b', x: 120, y: 0, w: 100, h: 100 },
    ];
    expect(slot(grid, 80, 50)).toEqual({ before: 'b', line: { x: 110, y: 0, w: 0, h: 100 } });
    expect(slot(grid, 80, 50, false)).toEqual({ before: 'b', line: { x: 110, y: 0, w: 0, h: 100 } });
    const rows: Rect[] = [
      { id: 'a', x: 0, y: 0, w: 400, h: 50 },
      { id: 'b', x: 0, y: 50, w: 400, h: 50 },
    ];
    expect(slot(rows, 200, 40, true)).toEqual({ before: 'b', line: { x: 0, y: 50, w: 400, h: 0 } });
  });
});

describe('reorder()', () => {
  it('moves single items earlier, later, to start, and to end', () => {
    const ids = ['a', 'b', 'c', 'd'];
    expect(reorder(ids, ['d'], 'a')).toEqual(['d', 'a', 'b', 'c']);
    expect(reorder(ids, ['a'], 'c')).toEqual(['b', 'a', 'c', 'd']);
    expect(reorder(ids, ['b'], null)).toEqual(['a', 'c', 'd', 'b']);
  });

  it('preserves relative order when moving multiple selected items', () => {
    expect(reorder(['a', 'b', 'c', 'd', 'e'], ['d', 'b'], 'a')).toEqual(['b', 'd', 'a', 'c', 'e']);
    expect(reorder(['a', 'b', 'c', 'd'], ['b', 'c'], 'c')).toEqual(['a', 'b', 'c', 'd']);
  });

  it('reorders Library collection cards cleanly', () => {
    expect(reorder(['Alpha', 'Beta', 'Gamma'], ['Beta'], 'Alpha')).toEqual(['Beta', 'Alpha', 'Gamma']);
    expect(reorder(['Alpha', 'Beta', 'Gamma'], ['Alpha'], null)).toEqual(['Beta', 'Gamma', 'Alpha']);
  });
});

describe('applyFilter() with custom ThemeBoard.order', () => {
  const entries = [
    entry('a', 1, { imageFile: 'a.jpg' }),
    entry('b', 2, { imageFile: 'b.jpg' }),
    entry('c', 3, { imageFile: 'c.jpg' }),
    entry('d', 4, { kind: 'note', body: 'A note' }),
    entry('e', 5, { imageFile: 'e.jpg' }),
  ];

  it('honors board.order ahead of board.groups when sort is "yours"', () => {
    const board: ThemeBoard = {
      groups: [{ id: 'g1', title: 'Group', ids: ['a', 'b', 'c', 'd', 'e'] }],
      order: ['c', 'a', 'e', 'b', 'd'],
      touched: true,
    };
    const res = applyFilter(entries, { type: 'all', sort: 'yours' }, { board });
    expect(res.map(e => e.id)).toEqual(['c', 'a', 'e', 'b', 'd']);
  });

  it('stably appends newly added items not yet in board.order newest-first and never drops items', () => {
    const board: ThemeBoard = {
      groups: [],
      order: ['b', 'ghost-deleted-id', 'a', 'b'],
      touched: true,
    };
    const res = applyFilter(entries, { type: 'all', sort: 'yours' }, { board });
    // b and a come first in custom order; unplaced e (day 5), d (day 4), c (day 3) append newest-first
    expect(res.map(e => e.id)).toEqual(['b', 'a', 'e', 'd', 'c']);
  });

  it('falls back to board.groups when board.order is empty or absent', () => {
    const board: ThemeBoard = {
      groups: [{ id: 'g1', title: 'Pinned', ids: ['a', 'c'] }],
    };
    const res = applyFilter(entries, { type: 'all', sort: 'yours' }, { board });
    expect(res.map(e => e.id)).toEqual(['a', 'c', 'e', 'd', 'b']);
  });

  it('preserves custom order when combined with a type filter', () => {
    const board: ThemeBoard = {
      groups: [],
      order: ['c', 'd', 'a', 'e', 'b'],
      touched: true,
    };
    const res = applyFilter(entries, { type: 'images', sort: 'yours' }, { board });
    expect(res.map(e => e.id)).toEqual(['c', 'a', 'e', 'b']);
  });
});
