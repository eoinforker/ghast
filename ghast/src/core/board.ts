// The Board: a free canvas for each project, where references are placed by hand at any size, beside big text notes
// and simple frames with a title. It is the answer to laying out a digital garden by hand in Figma: calm, and nothing
// but what was placed.
//
// It is kept with the project's board in themes.json (ThemeBoard.canvas), the record that already travels with sync
// as the project's 'board' (core/sync.ts), so an arrangement made on one computer is the arrangement everywhere.
// The first time a project is opened on its Board, everything is placed for it: the groups of the old themes map
// become frames with their pictures inside them; otherwise the references are laid out neatly in columns, newest first.
// Pure, so it can be tested.

import { CELL, layoutMap } from './map';
import { Entry, ThemeBoard, byTime, isVideoFile } from './types';

export type BoardKind = 'ref' | 'text' | 'frame';
export type TextSize = 's' | 'm' | 'l' | 'xl';
export interface BoardItem {
  id: string; kind: BoardKind;
  /** Where it sits on the canvas, and how large, in canvas units (one unit is one pixel at 100%). */
  x: number; y: number; w: number; h: number;
  /** Which is on top: higher is nearer. */
  z: number;
  /** A reference: the entry it shows. */
  ref?: string;
  /** A text block: its words, and its size. */
  text?: string; size?: TextSize;
  /** A frame: its title. */
  title?: string;
}
export interface Canvas {
  items: BoardItem[];
  /** References taken off the board by hand: they stay in the project, and aren't put back on by themselves. */
  hidden?: string[];
}

/** The sizes a text block comes in, with the type size each is set at. */
export const TEXT_SIZES: { id: TextSize; name: string; px: number }[] = [
  { id: 's', name: 'Small', px: 16 }, { id: 'm', name: 'Medium', px: 26 }, { id: 'l', name: 'Large', px: 44 }, { id: 'xl', name: 'Huge', px: 76 },
];
export const pxOf = (s?: TextSize) => TEXT_SIZES.find(t => t.id === s)?.px ?? 26;

/** How the canvas is laid out the first time: columns of one width, a gap between them. */
export const PLACE = { w: 240, gap: 28, words: 180 };
export const LIMITS = { items: 1500, text: 4000, title: 120, coord: 1e6, size: 20_000 };

/** The proportions a reference is shown at: a picture's or video's own, or a card for words. */
export type RatioOf = (e: Entry) => number | undefined;
export const ratioOf: RatioOf = e =>
  isVideoFile(e.mediaFile)
    ? (e.width && e.height ? e.width / e.height : 16 / 9)
    : e.imageFile
      ? (e.width && e.height ? e.width / e.height : 1.4)
      : undefined;
const heightFor = (e: Entry, w: number, ratio: RatioOf) => { const r = ratio(e); return Math.round(r ? w / Math.min(Math.max(r, 0.4), 3) : w * PLACE.words / PLACE.w); };

/** The top of every item, so a new one goes above them all. */
export const topZ = (items: BoardItem[]) => items.reduce((m, i) => Math.max(m, i.z), 0);
/** The box around everything on the canvas, or null when it is empty. */
export function bounds(items: BoardItem[]): { x: number; y: number; w: number; h: number } | null {
  if (!items.length) return null;
  const x0 = Math.min(...items.map(i => i.x)), y0 = Math.min(...items.map(i => i.y));
  const x1 = Math.max(...items.map(i => i.x + i.w)), y1 = Math.max(...items.map(i => i.y + i.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * References laid out neatly: as many columns as suit their number (two to six), each picture at its own proportions,
 * each going into whichever column is shortest, newest first. From (x, y), stacked above z.
 */
export function autoPlace(entries: Entry[], at = { x: 0, y: 0 }, z = 0, ratio: RatioOf = ratioOf): BoardItem[] {
  const list = [...entries].sort(byTime).reverse();
  const cols = Math.min(6, Math.max(2, Math.round(Math.sqrt(list.length * 1.1))));
  const tops = new Array(cols).fill(at.y);
  return list.map((e, i) => {
    const c = tops.indexOf(Math.min(...tops)), h = heightFor(e, PLACE.w, ratio);
    const item: BoardItem = { id: `r-${e.id}`, kind: 'ref', ref: e.id, x: at.x + c * (PLACE.w + PLACE.gap), y: tops[c], w: PLACE.w, h, z: z + i + 1 };
    tops[c] += h + PLACE.gap;
    return item;
  });
}

/**
 * The canvas the first time a project opens on its Board. Groups someone arranged on the old themes map keep their
 * arrangement: each becomes a frame with its title, its pictures where they were. Anything else is placed neatly.
 */
export function firstCanvas(board: ThemeBoard | undefined, entries: Entry[], ratio: RatioOf = ratioOf): Canvas {
  const byID = new Map(entries.map(e => [e.id, e]));
  const named = board?.touched ? board.groups.filter(g => g.ids.some(id => byID.has(id))) : [];
  if (!named.length) return { items: autoPlace(entries, { x: 0, y: 0 }, 0, ratio) };
  const map = layoutMap({ groups: named.map(g => ({ ...g, ids: g.ids.filter(id => byID.has(id)) })) }, id => { const e = byID.get(id); return e ? ratio(e) : undefined; });
  const items: BoardItem[] = [];
  let z = 0;
  for (const c of map.clusters) {
    items.push({ id: `f-${c.id}`, kind: 'frame', title: c.title, x: c.x - 24, y: c.y, w: c.w + 48, h: c.h + 24, z: ++z });
    for (const it of c.items) items.push({ id: `r-${it.id}`, kind: 'ref', ref: it.id, x: it.x, y: it.y, w: it.w, h: it.h - CELL.caption, z: 0 });
  }
  // Pictures sit above every frame.
  for (const it of items) if (it.kind === 'ref') it.z = ++z;
  const placed = new Set(items.map(i => i.ref).filter(Boolean));
  const rest = entries.filter(e => !placed.has(e.id));
  if (rest.length) { const b = bounds(items)!; items.push(...autoPlace(rest, { x: b.x, y: b.y + b.h + 120 }, z, ratio)); }
  return { items };
}

/**
 * The canvas as it stands with the project as it is now: references whose entries are gone leave it, and references
 * new since it was arranged are placed neatly under everything (never over what was placed by hand). Returns the same
 * canvas when nothing changed.
 */
export function reconcileCanvas(c: Canvas, entries: Entry[], ratio: RatioOf = ratioOf): Canvas {
  const ids = new Set(entries.map(e => e.id)), hidden = new Set(c.hidden ?? []);
  const kept = c.items.filter(i => i.kind !== 'ref' || (i.ref && ids.has(i.ref)));
  const on = new Set(kept.map(i => i.ref).filter(Boolean));
  const fresh = entries.filter(e => !on.has(e.id) && !hidden.has(e.id));
  if (kept.length === c.items.length && !fresh.length) return c;
  const b = bounds(kept);
  const added = fresh.length ? autoPlace(fresh, b ? { x: b.x, y: b.y + b.h + 80 } : { x: 0, y: 0 }, topZ(kept), ratio) : [];
  return { ...c, items: [...kept, ...added] };
}

/** The canvas to draw: the one saved, brought up to date, or the first one. */
export const canvasFor = (board: ThemeBoard | undefined, entries: Entry[], ratio: RatioOf = ratioOf): Canvas =>
  board?.canvas ? reconcileCanvas(board.canvas, entries, ratio) : firstCanvas(board, entries, ratio);

/** Moves items by (dx, dy). */
export const moveItems = (c: Canvas, ids: Iterable<string>, dx: number, dy: number): Canvas => {
  const set = new Set(ids);
  return { ...c, items: c.items.map(i => set.has(i.id) ? { ...i, x: Math.round(i.x + dx), y: Math.round(i.y + dy) } : i) };
};

/** What a frame holds: every item whose middle is inside it, and above it. */
export function inFrame(c: Canvas, frameID: string): string[] {
  const f = c.items.find(i => i.id === frameID && i.kind === 'frame');
  if (!f) return [];
  return c.items.filter(i => i.id !== f.id && i.z > f.z && i.x + i.w / 2 >= f.x && i.x + i.w / 2 <= f.x + f.w && i.y + i.h / 2 >= f.y && i.y + i.h / 2 <= f.y + f.h).map(i => i.id);
}

/** Every item whose bounding box intersects the given marquee rectangle (in canvas units). */
export function itemsInBox(c: Canvas, box: { x: number; y: number; w: number; h: number }): string[] {
  const bx0 = Math.min(box.x, box.x + box.w);
  const by0 = Math.min(box.y, box.y + box.h);
  const bx1 = Math.max(box.x, box.x + box.w);
  const by1 = Math.max(box.y, box.y + box.h);
  if (bx1 === bx0 || by1 === by0) return [];
  return c.items
    .filter(i => i.x < bx1 && i.x + i.w > bx0 && i.y < by1 && i.y + i.h > by0)
    .map(i => i.id);
}

/** Resizes one item from its bottom-right corner. A picture keeps its proportions; words and frames don't need to. */
export function resizeItem(c: Canvas, id: string, w: number, h: number, keepRatio: boolean): Canvas {
  return { ...c, items: c.items.map(i => {
    if (i.id !== id) return i;
    const min = i.kind === 'frame' ? 120 : 48;
    let nw = Math.max(min, Math.round(w)), nh = Math.max(i.kind === 'text' ? 24 : min, Math.round(h));
    if (keepRatio && i.w > 0 && i.h > 0) nh = Math.max(24, Math.round(nw * i.h / i.w));
    return { ...i, w: Math.min(LIMITS.size, nw), h: Math.min(LIMITS.size, nh) };
  }) };
}

/** Brings items to the front, in the order they were stacked. */
export function toFront(c: Canvas, ids: Iterable<string>): Canvas {
  const set = new Set(ids);
  let z = topZ(c.items);
  const order = c.items.filter(i => set.has(i.id)).sort((a, b) => a.z - b.z).map(i => i.id);
  const next = new Map(order.map(id => [id, ++z]));
  // Already the top ones, in this order: nothing to do.
  const top = [...c.items].sort((a, b) => a.z - b.z).slice(-order.length).map(i => i.id);
  if (top.length === order.length && top.every((id, n) => id === order[n])) return c;
  return { ...c, items: c.items.map(i => next.has(i.id) ? { ...i, z: next.get(i.id)! } : i) };
}
/** Sends items to the back, under everything else. */
export function toBack(c: Canvas, ids: Iterable<string>): Canvas {
  const set = new Set(ids);
  const low = c.items.reduce((m, i) => Math.min(m, i.z), Infinity);
  const order = c.items.filter(i => set.has(i.id)).sort((a, b) => a.z - b.z);
  const next = new Map(order.map((i, n) => [i.id, low - order.length + n]));
  return { ...c, items: c.items.map(i => next.has(i.id) ? { ...i, z: next.get(i.id)! } : i) };
}

/** Takes items off the board. A reference stays in the project, and is remembered as taken off. */
export function removeItems(c: Canvas, ids: Iterable<string>): Canvas {
  const set = new Set(ids);
  const refs = c.items.filter(i => set.has(i.id) && i.kind === 'ref' && i.ref).map(i => i.ref!);
  return { items: c.items.filter(i => !set.has(i.id)), hidden: [...new Set([...(c.hidden ?? []), ...refs])] };
}

/** Puts a reference back on the board, at a place. */
export function placeRef(c: Canvas, e: Entry, x: number, y: number, ratio: RatioOf = ratioOf): Canvas {
  const items = c.items.filter(i => i.ref !== e.id);
  return { items: [...items, { id: `r-${e.id}`, kind: 'ref', ref: e.id, x: Math.round(x), y: Math.round(y), w: PLACE.w, h: heightFor(e, PLACE.w, ratio), z: topZ(items) + 1 }], hidden: (c.hidden ?? []).filter(id => id !== e.id) };
}

let made = 0;
/** A new id for a text block or a frame. */
export const newID = (kind: 'text' | 'frame', now = Date.now()) => `${kind[0]}${now.toString(36)}${(made++).toString(36)}`;

export function addText(c: Canvas, x: number, y: number, size: TextSize = 'l', text = ''): { canvas: Canvas; id: string } {
  const id = newID('text'), px = pxOf(size);
  return { id, canvas: { ...c, items: [...c.items, { id, kind: 'text', text, size, x: Math.round(x), y: Math.round(y), w: Math.max(200, px * 9), h: Math.round(px * 1.5), z: topZ(c.items) + 1 }] } };
}
export function addFrame(c: Canvas, x: number, y: number, w = 520, h = 360, title = 'Untitled'): { canvas: Canvas; id: string } {
  const id = newID('frame');
  // A frame goes under what is already there, so drawing one around things holds them.
  const low = c.items.reduce((m, i) => Math.min(m, i.z), 1);
  return { id, canvas: { ...c, items: [...c.items, { id, kind: 'frame', title, x: Math.round(x), y: Math.round(y), w: Math.max(120, Math.round(w)), h: Math.max(120, Math.round(h)), z: low - 1 }] } };
}
export const patchItem = (c: Canvas, id: string, p: Partial<Pick<BoardItem, 'text' | 'size' | 'title' | 'w' | 'h'>>): Canvas =>
  ({ ...c, items: c.items.map(i => i.id === id ? { ...i, ...p } : i) });

export interface SnapGuides { x?: number; y?: number }

/** Snaps a move delta (dx, dy) against non-dragged items' left/center/right and top/middle/bottom edges within threshold. */
export function snapMove(
  items: BoardItem[],
  movingIds: Iterable<string>,
  dx: number,
  dy: number,
  threshold = 8,
): { dx: number; dy: number; guides?: SnapGuides } {
  const movingSet = new Set(movingIds);
  const moving = items.filter(i => movingSet.has(i.id));
  const others = items.filter(i => !movingSet.has(i.id));
  const b = bounds(moving);
  if (!b || !others.length) return { dx, dy };

  const mx = [b.x + dx, b.x + b.w / 2 + dx, b.x + b.w + dx];
  const my = [b.y + dy, b.y + b.h / 2 + dy, b.y + b.h + dy];

  let bestX = threshold + 1e-6, shiftX = 0, gx: number | undefined;
  let bestY = threshold + 1e-6, shiftY = 0, gy: number | undefined;

  for (const o of others) {
    const ox = [o.x, o.x + o.w / 2, o.x + o.w];
    for (const a of mx) {
      for (const t of ox) {
        const d = Math.abs(t - a);
        if (d < bestX) { bestX = d; shiftX = t - a; gx = t; }
      }
    }
    const oy = [o.y, o.y + o.h / 2, o.y + o.h];
    for (const a of my) {
      for (const t of oy) {
        const d = Math.abs(t - a);
        if (d < bestY) { bestY = d; shiftY = t - a; gy = t; }
      }
    }
  }

  const guides = gx !== undefined || gy !== undefined
    ? { ...(gx !== undefined ? { x: gx } : {}), ...(gy !== undefined ? { y: gy } : {}) }
    : undefined;
  return { dx: dx + shiftX, dy: dy + shiftY, guides };
}

/**
 * Re-packs all reference items currently on the board into balanced columns from (0, 0),
 * keeping any frames and text blocks intact neatly below them with their relative arrangement preserved.
 */
export function tidyCanvas(c: Canvas, entries: Entry[], ratio: RatioOf = ratioOf): Canvas {
  const byID = new Map(entries.map(e => [e.id, e]));
  const seen = new Set<string>();
  const refEntries: Entry[] = [];
  const others: BoardItem[] = [];
  for (const it of c.items) {
    if (it.kind === 'ref') {
      if (it.ref && !seen.has(it.ref) && byID.has(it.ref)) {
        seen.add(it.ref);
        refEntries.push(byID.get(it.ref)!);
      }
    } else {
      others.push(it);
    }
  }
  if (!refEntries.length) return c;
  refEntries.sort((a, b) => byTime(a, b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const frameTopZ = others.filter(o => o.kind === 'frame').reduce((m, o) => Math.max(m, o.z), 0);
  const packed = autoPlace(refEntries, { x: 0, y: 0 }, frameTopZ, ratio);
  const rb = bounds(packed)!;
  let placedOthers = others;
  if (others.length) {
    const ob = bounds(others)!;
    const dx = Math.round(rb.x - ob.x);
    const dy = Math.round(rb.y + rb.h + 80 - ob.y);
    placedOthers = others.map(o => ({ ...o, x: o.x + dx, y: o.y + dy }));
  }

  const nextItems = [...placedOthers, ...packed];
  if (nextItems.length === c.items.length) {
    const prevByID = new Map(c.items.map(i => [i.id, i]));
    const unchanged = nextItems.every(i => {
      const p = prevByID.get(i.id);
      return !!p && p.x === i.x && p.y === i.y && p.w === i.w && p.h === i.h;
    });
    if (unchanged) return c;
  }
  return { ...c, items: nextItems };
}

/** Duplicates selected text and frame items offset by (+28, +28) with fresh IDs. */
export function duplicateItems(c: Canvas, ids: Iterable<string>): { canvas: Canvas; ids: string[] } {
  const set = new Set(ids);
  const sources = c.items
    .filter(i => set.has(i.id) && (i.kind === 'text' || i.kind === 'frame'))
    .sort((a, b) => a.z - b.z);
  if (!sources.length) return { canvas: c, ids: [] };

  let zTop = topZ(c.items);
  let zLow = c.items.reduce((m, i) => Math.min(m, i.z), 1);
  const clones: BoardItem[] = sources.map(src => {
    const kind = src.kind as 'text' | 'frame';
    const id = newID(kind);
    const z = kind === 'frame' ? --zLow : ++zTop;
    return { ...src, id, x: Math.round(src.x + 28), y: Math.round(src.y + 28), z };
  });
  return { canvas: { ...c, items: [...c.items, ...clones] }, ids: clones.map(i => i.id) };
}

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= LIMITS.coord ? v : null;
const str = (v: unknown, n: number) => typeof v === 'string' ? v.slice(0, n) : undefined;

/** A canvas as it may be kept, from anything at all (another computer's copy, an old file): what can't be read is left out. */
export function cleanCanvas(raw: unknown): Canvas | undefined {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as any).items)) return undefined;
  const items: BoardItem[] = [], seen = new Set<string>();
  for (const r of ((raw as any).items as any[]).slice(0, LIMITS.items)) {
    if (!r || typeof r !== 'object') continue;
    const id = str(r.id, 80), kind = r.kind;
    const x = num(r.x), y = num(r.y), w = num(r.w), h = num(r.h), z = num(r.z);
    if (!id || seen.has(id) || (kind !== 'ref' && kind !== 'text' && kind !== 'frame') || x === null || y === null || w === null || h === null || w <= 0 || h <= 0) continue;
    const it: BoardItem = { id, kind, x, y, w: Math.min(w, LIMITS.size), h: Math.min(h, LIMITS.size), z: z ?? 0 };
    if (kind === 'ref') { const ref = str(r.ref, 80); if (!ref) continue; it.ref = ref; }
    if (kind === 'text') { it.text = str(r.text, LIMITS.text) ?? ''; it.size = TEXT_SIZES.some(t => t.id === r.size) ? r.size : 'm'; }
    if (kind === 'frame') it.title = str(r.title, LIMITS.title) ?? '';
    seen.add(id); items.push(it);
  }
  const hidden = Array.isArray((raw as any).hidden) ? [...new Set(((raw as any).hidden as unknown[]).filter((x): x is string => typeof x === 'string' && x.length <= 80))].slice(0, LIMITS.items) : [];
  return { items, ...(hidden.length ? { hidden } : {}) };
}

/** A canvas prepared to leave the archive: only references present in allowedIds remain, and hidden ids are stripped. */
export function shareableCanvas(raw: Canvas | undefined, allowedIds: Set<string>): Canvas | undefined {
  const c = cleanCanvas(raw);
  if (!c) return undefined;
  const items = c.items.filter(i => i.kind !== 'ref' || (!!i.ref && allowedIds.has(i.ref)));
  return items.length ? { items } : undefined;
}

