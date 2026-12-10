// The one short filter a grid has: a kind and an order. There is one way to show blocks (the grid), so nothing here
// lays anything out. Types are named as a person would name them; "Your order" is the order the person gave their
// work on the map (a project's groups), and the newest first for whatever they haven't placed.
import { Entry, ThemeBoard, byTime, isAutomatic, isVideoFile } from './types';
import { isFilmLink } from './embed';

export type TypeID = 'all' | 'images' | 'notes' | 'links' | 'video' | 'decisions';
export type SortID = 'new' | 'old' | 'yours';
export interface Filter { type: TypeID; sort: SortID }
export const DEFAULT_FILTER: Filter = { type: 'all', sort: 'new' };

export const TYPES: [TypeID, string][] = [['all', 'All'], ['images', 'Images'], ['notes', 'Notes'], ['links', 'Links'], ['video', 'Video'], ['decisions', 'Decisions']];
export const SORTS: [SortID, string][] = [['new', 'Newest'], ['old', 'Oldest'], ['yours', 'Your order']];

/** What kind of thing a block is, as the filter names it. */
export function typeOf(e: Entry): Exclude<TypeID, 'all'> {
  if (e.kind === 'decision') return 'decisions';
  if (e.kind === 'recording' || isVideoFile(e.mediaFile)) return 'video';
  // A link to a film (YouTube, Vimeo, …) is a video, though what is drawn for it is its poster.
  if (e.kind !== 'note' && e.kind !== 'text' && isFilmLink(e.link)) return 'video';
  if (e.imageFile) return 'images';
  if (e.kind === 'link' || (!!e.link && e.kind !== 'note' && e.kind !== 'text')) return 'links';
  return 'notes';
}

const pick = <T extends string>(v: unknown, of: [T, string][], d: T): T => of.some(([k]) => k === v) ? v as T : d;
/** A filter as it may be kept: anything unknown falls back to where it starts. */
export function cleanFilter(raw: unknown): Filter {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { type: pick(r.type, TYPES, 'all'), sort: pick(r.sort, SORTS, 'new') };
}

/** The words on the filter's button: what is narrowed, else the order. */
export function filterLabel(f: Filter): string {
  return f.type !== 'all' ? TYPES.find(t => t[0] === f.type)![1] : SORTS.find(s => s[0] === f.sort)![1];
}

/** How many of each kind there are, for the menu. */
export function typeCounts(entries: Entry[]): Record<TypeID, number> {
  const out: Record<TypeID, number> = { all: 0, images: 0, notes: 0, links: 0, video: 0, decisions: 0 };
  for (const e of entries) { out.all++; out[typeOf(e)]++; }
  return out;
}

/**
 * The blocks a grid shows: what was kept on purpose (or, where nothing was, what came in on its own), of the kind
 * asked for, in the order asked for. `board` gives "Your order"; `only` narrows to a set (a standard's captures).
 */
export function applyFilter(entries: Entry[], f: Filter, o: { board?: ThemeBoard; only?: string[] } = {}): Entry[] {
  const kept = entries.filter(e => !isAutomatic(e) || e.favorite);
  let list = kept.length ? kept : entries.slice();
  if (o.only) { const set = new Set(o.only); list = entries.filter(e => set.has(e.id)); }
  if (f.type !== 'all') list = list.filter(e => typeOf(e) === f.type);
  const newest = [...list].sort(byTime).reverse();
  if (f.sort === 'old') return newest.reverse();
  if (f.sort === 'yours' && o.board) {
    const at = new Map<string, number>();
    let i = 0;
    if (o.board.order?.length) {
      for (const id of o.board.order) if (!at.has(id)) at.set(id, i++);
    } else {
      for (const g of o.board.groups) for (const id of g.ids) if (!at.has(id)) at.set(id, i++);
    }
    // Stable: the placed in the person's order, then the rest newest first.
    return newest.map((e, n) => ({ e, k: at.get(e.id) ?? i + n })).sort((a, b) => a.k - b.k).map(x => x.e);
  }
  return newest;
}
