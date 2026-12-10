// Selecting, stepping through and rearranging blocks. Nothing here knows
// about the window: a view hands over the order its blocks are in and
// where they sit, and gets back what should be selected or where to go.

export interface Selection { ids: Set<string>; /** Where a shift-click measures from. */ anchor: string | null }
export interface Box { x: number; y: number; w: number; h: number }
export interface Rect extends Box { id: string }
export type Dir = 'left' | 'right' | 'up' | 'down';

export const NONE: Selection = { ids: new Set(), anchor: null };

/** Everything from one block to another in the order shown, ends included. Empty if either is not there. */
export function range(order: string[], from: string, to: string): string[] {
  const a = order.indexOf(from), b = order.indexOf(to);
  if (a < 0 || b < 0) return [];
  return order.slice(Math.min(a, b), Math.max(a, b) + 1);
}

/**
 * A click on a block while selecting. Ctrl/Cmd adds or removes that one
 * block; Shift takes everything between the anchor and it, replacing the
 * last range but keeping what Ctrl/Cmd had gathered outside it.
 */
export function click(order: string[], sel: Selection, id: string, mods: { shift?: boolean; toggle?: boolean }): Selection {
  if (mods.shift && sel.anchor && order.includes(sel.anchor)) {
    const ids = new Set(mods.toggle ? sel.ids : []);
    for (const x of range(order, sel.anchor, id)) ids.add(x);
    return { ids, anchor: sel.anchor };
  }
  if (mods.toggle || mods.shift) {
    const ids = new Set(sel.ids);
    if (ids.has(id) && !mods.shift) ids.delete(id); else ids.add(id);
    return { ids, anchor: id };
  }
  return { ids: new Set([id]), anchor: id };
}

/** The box between two corners, whichever way it was dragged. */
export const boxOf = (ax: number, ay: number, bx: number, by: number): Box => ({ x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) });
const touches = (r: Box, b: Box) => r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y;

/** The blocks a dragged box touches, in the order given. */
export const hits = (rects: Rect[], box: Box): string[] => rects.filter(r => touches(r, box)).map(r => r.id);

/**
 * The block an arrow key goes to. Left and right follow the order shown;
 * up and down go to the nearest row and the block closest underneath, so
 * it works in an even grid and in rows of mixed widths alike. Null at an
 * edge. With no current block it starts at the first.
 */
export function step(rects: Rect[], current: string | null, dir: Dir): string | null {
  if (!rects.length) return null;
  const i = current ? rects.findIndex(r => r.id === current) : -1;
  if (i < 0) return rects[0].id;
  if (dir === 'left') return i > 0 ? rects[i - 1].id : null;
  if (dir === 'right') return i < rects.length - 1 ? rects[i + 1].id : null;
  const cur = rects[i], slack = Math.max(2, cur.h * 0.3), cx = cur.x + cur.w / 2;
  const beyond = rects.filter(r => dir === 'up' ? r.y < cur.y - slack : r.y > cur.y + slack);
  if (!beyond.length) return null;
  const rowY = dir === 'up' ? Math.max(...beyond.map(r => r.y)) : Math.min(...beyond.map(r => r.y));
  let best: Rect | null = null, bestD = Infinity;
  for (const r of beyond) {
    if (Math.abs(r.y - rowY) > slack) continue;
    const d = cx < r.x ? r.x - cx : cx > r.x + r.w ? cx - (r.x + r.w) : 0;
    const tie = Math.abs(r.x + r.w / 2 - cx) / 1e6;
    if (d + tie < bestD) { bestD = d + tie; best = r; }
  }
  return best?.id ?? null;
}

/** The order after some blocks are picked up and set down before another (or at the end). They keep their own order. */
export function reorder(ids: string[], moving: string[], before: string | null): string[] {
  const lift = new Set(moving), carried = ids.filter(id => lift.has(id));
  if (!carried.length) return ids;
  // If the target is itself being carried, land before the next block that stays.
  let at = before;
  if (at && lift.has(at)) { const from = ids.indexOf(at); at = ids.slice(from + 1).find(id => !lift.has(id)) ?? null; }
  const rest = ids.filter(id => !lift.has(id));
  const i = at ? rest.indexOf(at) : -1;
  return i < 0 ? [...rest, ...carried] : [...rest.slice(0, i), ...carried, ...rest.slice(i)];
}

/**
 * Where a carried block would land among the others: before which block,
 * and the line to draw there. The nearest block decides; the half of it
 * the pointer is over says which side. In a list or multi-column masonry
 * grid the halves are top and bottom and the line lies flat.
 */
export function slot(rects: Rect[], x: number, y: number, list: boolean | 'masonry' = false): { before: string | null; line: Box } | null {
  if (!rects.length) return null;
  const masonry = list === 'masonry';
  let best = 0, bestD = Infinity;
  rects.forEach((r, i) => {
    const dx = x < r.x ? r.x - x : x > r.x + r.w ? x - (r.x + r.w) : 0, dy = y < r.y ? r.y - y : y > r.y + r.h ? y - (r.y + r.h) : 0;
    const d = masonry ? dx * 4 + dy : dx + dy * 4; // columns win in masonry; rows win in row-major grids
    if (d < bestD) { bestD = d; best = i; }
  });
  const r = rects[best], next = rects[best + 1], prev = rects[best - 1];
  if (masonry) {
    const after = y > r.y + r.h / 2;
    const gap = next && Math.abs(next.x - r.x) < 4 && next.y >= r.y + r.h ? (next.y - (r.y + r.h)) / 2 : 8;
    const gapBefore = prev && Math.abs(prev.x - r.x) < 4 && r.y >= prev.y + prev.h ? (r.y - (prev.y + prev.h)) / 2 : 8;
    return { before: after ? next?.id ?? null : r.id, line: { x: r.x, y: after ? r.y + r.h + gap : r.y - gapBefore, w: r.w, h: 0 } };
  }
  if (list) {
    const after = y > r.y + r.h / 2;
    return { before: after ? next?.id ?? null : r.id, line: { x: r.x, y: after ? r.y + r.h : r.y, w: r.w, h: 0 } };
  }
  const after = x > r.x + r.w / 2;
  const gap = next && Math.abs(next.y - r.y) < 2 ? (next.x - (r.x + r.w)) / 2 : 8, gapBefore = prev && Math.abs(prev.y - r.y) < 2 ? (r.x - (prev.x + prev.w)) / 2 : 8;
  return { before: after ? next?.id ?? null : r.id, line: { x: after ? r.x + r.w + gap : r.x - gapBefore, y: r.y, w: 0, h: r.h } };
}

// MARK: Windowing. A grid of thousands only ever draws the rows near the screen.

/** How many columns `repeat(auto-fill, minmax(min, 1fr))` makes of a width. */
export const gridCols = (width: number, min: number, gap: number) => Math.max(1, Math.floor((width + gap) / (min + gap)));

export interface Win { first: number; last: number; before: number; after: number }
/**
 * Which items to draw. `top` is how far the grid's top edge has scrolled
 * above the viewport, `pitch` the height of a row with its gap. Returns
 * the slice [first, last) and the empty space to leave before and after.
 */
export function windowOf(count: number, cols: number, pitch: number, top: number, height: number, overscan = 3): Win {
  const rows = Math.ceil(count / cols);
  if (!rows || pitch <= 0) return { first: 0, last: count, before: 0, after: 0 };
  const a = Math.max(0, Math.min(rows, Math.floor(top / pitch) - overscan)), b = Math.max(a, Math.min(rows, Math.ceil((top + height) / pitch) + overscan));
  return { first: Math.min(count, a * cols), last: Math.min(count, b * cols), before: a * pitch, after: (rows - b) * pitch };
}
