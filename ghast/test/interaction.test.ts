import { describe, expect, it } from 'vitest';
import { NONE, Rect, boxOf, click, gridCols, hits, range, reorder, slot, step, windowOf } from '../src/core/select';
import { UndoStack, movable, placesOf, said } from '../src/core/undo';
import { MAX_ZOOM, REST, clamp, pan, zoomAt } from '../src/core/zoom';
import { newEntry } from '../src/core/types';

const order = ['a', 'b', 'c', 'd', 'e', 'f'];
// A 3-wide grid of 100px cells with a 20px gap: a b c / d e f / g
const grid: Rect[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => ({ id, x: (i % 3) * 120, y: Math.floor(i / 3) * 120, w: 100, h: 100 }));

describe('selecting', () => {
  it('takes a range either way round', () => {
    expect(range(order, 'b', 'd')).toEqual(['b', 'c', 'd']);
    expect(range(order, 'd', 'b')).toEqual(['b', 'c', 'd']);
    expect(range(order, 'b', 'zz')).toEqual([]);
  });
  it('a plain click selects one and sets the anchor', () => {
    const s = click(order, NONE, 'c', {});
    expect([...s.ids]).toEqual(['c']); expect(s.anchor).toBe('c');
  });
  it('ctrl adds and removes single blocks', () => {
    let s = click(order, NONE, 'a', { toggle: true });
    s = click(order, s, 'c', { toggle: true });
    expect([...s.ids].sort()).toEqual(['a', 'c']);
    s = click(order, s, 'a', { toggle: true });
    expect([...s.ids]).toEqual(['c']);
  });
  it('shift takes the range from the anchor, and a second shift-click replaces it', () => {
    let s = click(order, NONE, 'b', { toggle: true });
    s = click(order, s, 'e', { shift: true });
    expect([...s.ids]).toEqual(['b', 'c', 'd', 'e']);
    s = click(order, s, 'c', { shift: true });
    expect([...s.ids]).toEqual(['b', 'c']);
    expect(s.anchor).toBe('b');
  });
  it('shift with ctrl keeps what was gathered elsewhere', () => {
    let s = click(order, NONE, 'a', { toggle: true });
    s = click(order, s, 'd', { toggle: true });
    s = click(order, s, 'f', { shift: true, toggle: true });
    expect([...s.ids].sort()).toEqual(['a', 'd', 'e', 'f']);
  });
  it('shift with no anchor just starts there', () => {
    const s = click(order, NONE, 'c', { shift: true });
    expect([...s.ids]).toEqual(['c']); expect(s.anchor).toBe('c');
  });
  it('shift when the anchor has left the view starts again', () => {
    const s = click(order, { ids: new Set(['zz']), anchor: 'zz' }, 'c', { shift: true });
    expect(s.anchor).toBe('c'); expect(s.ids.has('c')).toBe(true);
  });
});

describe('the rubber band', () => {
  it('is the same box whichever way it is dragged', () => {
    expect(boxOf(200, 150, 50, 40)).toEqual({ x: 50, y: 40, w: 150, h: 110 });
  });
  it('takes what it touches and nothing else', () => {
    expect(hits(grid, boxOf(90, 90, 130, 130))).toEqual(['a', 'b', 'd', 'e']);
    expect(hits(grid, boxOf(101, 0, 119, 400))).toEqual([]); // drawn down a gap
    expect(hits(grid, boxOf(-50, -50, 1000, 1000)).length).toBe(7);
  });
});

describe('arrow keys', () => {
  it('start at the first block', () => expect(step(grid, null, 'right')).toBe('a'));
  it('follow the order sideways, across the ends of rows', () => {
    expect(step(grid, 'c', 'right')).toBe('d');
    expect(step(grid, 'd', 'left')).toBe('c');
    expect(step(grid, 'a', 'left')).toBeNull();
    expect(step(grid, 'g', 'right')).toBeNull();
  });
  it('go straight up and down a grid', () => {
    expect(step(grid, 'b', 'down')).toBe('e');
    expect(step(grid, 'e', 'up')).toBe('b');
    expect(step(grid, 'b', 'up')).toBeNull();
    expect(step(grid, 'g', 'down')).toBeNull();
  });
  it('fall to the nearest block when the row below is short', () => {
    expect(step(grid, 'f', 'down')).toBe('g');
    expect(step(grid, 'g', 'up')).toBe('d');
  });
  it('work in rows of mixed widths and heights', () => {
    const rows: Rect[] = [
      { id: 'w', x: 0, y: 0, w: 300, h: 130 }, { id: 'x', x: 312, y: 0, w: 90, h: 130 },
      { id: 'y', x: 0, y: 180, w: 120, h: 130 }, { id: 'z', x: 132, y: 180, w: 260, h: 130 },
    ];
    expect(step(rows, 'x', 'down')).toBe('z');
    expect(step(rows, 'y', 'up')).toBe('w');
    expect(step(rows, 'z', 'up')).toBe('w');
  });
});

describe('rearranging', () => {
  it('sets a block down before another', () => expect(reorder(order, ['e'], 'b')).toEqual(['a', 'e', 'b', 'c', 'd', 'f']));
  it('sets it down at the end', () => expect(reorder(order, ['b'], null)).toEqual(['a', 'c', 'd', 'e', 'f', 'b']));
  it('carries several and keeps their order', () => expect(reorder(order, ['e', 'b'], 'd')).toEqual(['a', 'c', 'b', 'e', 'd', 'f']));
  it('dropped on one of its own, lands before the next that stays', () => expect(reorder(order, ['b', 'c'], 'c')).toEqual(['a', 'b', 'c', 'd', 'e', 'f']));
  it('ignores blocks that are not there', () => expect(reorder(order, ['zz'], 'a')).toBe(order));
  it('finds the slot under the pointer', () => {
    expect(slot(grid, 130, 50)?.before).toBe('b');  // left half of b
    expect(slot(grid, 200, 50)?.before).toBe('c');  // right half of b
    expect(slot(grid, 330, 50)?.before).toBe('d');  // past the end of the first row
    expect(slot(grid, 90, 280)?.before).toBeNull(); // after the last block
    expect(slot(grid, 200, 50)?.line.x).toBe(230);  // the line sits in the middle of the gap
    expect(slot([], 0, 0)).toBeNull();
  });
  it('in a list, top and bottom halves decide', () => {
    const rows: Rect[] = ['a', 'b', 'c'].map((id, i) => ({ id, x: 0, y: i * 60, w: 800, h: 60 }));
    expect(slot(rows, 700, 70, true)).toEqual({ before: 'b', line: { x: 0, y: 60, w: 800, h: 0 } });
    expect(slot(rows, 10, 110, true)?.before).toBe('c');
    expect(slot(rows, 10, 170, true)?.before).toBeNull();
  });
});

describe('windowing', () => {
  it('counts columns as the grid does', () => {
    expect(gridCols(1200, 228, 34)).toBe(4);
    expect(gridCols(228, 228, 34)).toBe(1);
    expect(gridCols(100, 228, 34)).toBe(1);
    expect(gridCols(228 * 2 + 34, 228, 34)).toBe(2);
  });
  it('draws only the rows near the screen and keeps the full height', () => {
    const w = windowOf(5000, 4, 300, 30000, 900, 2);
    expect(w.first).toBe(98 * 4); expect(w.last).toBe(105 * 4);
    expect(w.before + ((w.last - w.first) / 4) * 300 + w.after).toBe(1250 * 300);
  });
  it('holds at both ends', () => {
    expect(windowOf(10, 4, 300, -500, 900)).toMatchObject({ first: 0, before: 0 });
    const end = windowOf(10, 4, 300, 99999, 900);
    expect(end.last).toBe(10); expect(end.after).toBe(0); expect(end.first).toBeLessThanOrEqual(end.last);
    expect(windowOf(0, 4, 300, 0, 900)).toEqual({ first: 0, last: 0, before: 0, after: 0 });
  });
});

describe('undo', () => {
  it('gives back the newest first', () => {
    const s = new UndoStack<number>();
    s.push('one', 1); s.push('two', 2);
    expect(s.peek()?.label).toBe('two');
    expect(s.pop()?.undo).toBe(2); expect(s.pop()?.undo).toBe(1); expect(s.pop()).toBeNull();
  });
  it('lets the oldest go and says which', () => {
    const s = new UndoStack<number>(2);
    expect(s.push('a', 1)).toEqual([]); s.push('b', 2);
    expect(s.push('c', 3).map(d => d.undo)).toEqual([1]);
    expect(s.size).toBe(2);
    expect(s.clear().map(d => d.undo)).toEqual([2, 3]); expect(s.size).toBe(0);
  });
  it('remembers where blocks were, and which would move', () => {
    const a = newEntry('capture', 'One'), b = newEntry('note', 'Two'), c = newEntry('note', 'One');
    expect(placesOf([a, b, c], [b.id, a.id])).toEqual([{ id: a.id, project: 'One' }, { id: b.id, project: 'Two' }]);
    expect(movable([a, b, c], [a.id, b.id, c.id], 'One')).toEqual([b.id]);
  });
  it('says what happened plainly', () => {
    expect(said.deleted(1)).toBe('1 reference deleted');
    expect(said.moved(3, 'Thesis')).toBe('3 references moved to Thesis');
  });
});

describe('zooming a picture', () => {
  const pic = { w: 800, h: 600 }, stage = { w: 1000, h: 700 };
  it('rests centred and never goes below actual fit or past eight times', () => {
    expect(zoomAt(REST, 100, 50, 0.5, pic, stage)).toEqual(REST);
    expect(zoomAt(REST, 0, 0, 100, pic, stage).k).toBe(MAX_ZOOM);
  });
  it('holds the point under the pointer still', () => {
    const v = zoomAt(REST, 200, 100, 3, pic, stage);
    // The picture point that was under (200,100) at rest is still there.
    expect(v.x + 200 * v.k).toBeCloseTo(200); expect(v.y + 100 * v.k).toBeCloseTo(100);
  });
  it('keeps the picture over the stage while panning', () => {
    const v = pan({ k: 2, x: 0, y: 0 }, 5000, -5000, pic, stage);
    expect(v.x).toBe((800 * 2 - 1000) / 2); expect(v.y).toBe(-(600 * 2 - 700) / 2);
  });
  it('stays centred on an axis that still fits', () => {
    expect(clamp({ k: 1.1, x: 300, y: 300 }, pic, stage)).toEqual({ k: 1.1, x: 0, y: 0 });
  });
});

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Archive } from '../src/core/store';

describe('taking a delete back', () => {
  const open = () => new Archive(fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-undo-')));
  const withPicture = (a: Archive, project: string, file: string) => { const e = newEntry('capture', project); e.imageFile = file; fs.writeFileSync(path.join(a.imagesDir, file), 'x'); return a.add(e); };
  it('keeps the picture until the delete is final, and restores the capture', () => {
    const a = open(), e = withPicture(a, 'One', 'a.png'), other = withPicture(a, 'One', 'b.png');
    const gone = a.remove([e.id], true);
    expect(gone.map(x => x.id)).toEqual([e.id]);
    expect(a.get(e.id)).toBeNull();
    expect(fs.existsSync(path.join(a.imagesDir, 'a.png'))).toBe(true);
    expect(a.restore(gone)).toBe(1);
    expect(a.get(e.id)?.imageFile).toBe('a.png');
    expect(a.restore(gone)).toBe(0); // not twice
    expect(a.entries.length).toBe(2);
    a.dropFiles(a.remove([other.id], true));
    expect(fs.existsSync(path.join(a.imagesDir, 'b.png'))).toBe(false);
    expect(fs.existsSync(path.join(a.imagesDir, 'a.png'))).toBe(true);
    a.close();
  });
  it('never drops a file something else still uses', () => {
    const a = open(), e = withPicture(a, 'One', 'same.png'), twin = withPicture(a, 'One', 'same.png');
    const first = a.remove([e.id], true), second = a.remove([twin.id], true);
    a.dropFiles(first, second); // the second delete can still be undone
    expect(fs.existsSync(path.join(a.imagesDir, 'same.png'))).toBe(true);
    a.dropFiles(second);
    expect(fs.existsSync(path.join(a.imagesDir, 'same.png'))).toBe(false);
    a.close();
  });
  it('deleting for good still removes the file at once', () => {
    const a = open(), e = withPicture(a, 'One', 'c.png');
    a.remove([e.id]);
    expect(fs.existsSync(path.join(a.imagesDir, 'c.png'))).toBe(false);
    a.close();
  });
  it('moves many at once and says so once', () => {
    const a = open(), x = a.add(newEntry('note', 'One')), y = a.add(newEntry('note', 'One'));
    let told = 0; a.on('change', () => told++);
    expect(a.updateMany([{ id: x.id, patch: { project: 'Two' } }, { id: y.id, patch: { project: 'Two' } }, { id: 'nope', patch: { project: 'Two' } }])).toBe(2);
    expect(told).toBe(1);
    expect(a.entriesOf('Two').length).toBe(2);
    expect(a.projects.some(p => p.name === 'Two')).toBe(true);
    a.close();
  });
});
