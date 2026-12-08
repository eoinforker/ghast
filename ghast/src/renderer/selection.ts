import { useEffect, useSyncExternalStore } from 'react';
import { NONE, Rect, Selection } from '../core/select';

// What is selected, and where the keyboard is. Kept outside React's tree so
// that a block can ask only about itself: selecting one block among five
// thousand redraws that block, not the page.

let sel: Selection = NONE, cur: string | null = null;
const subs = new Set<() => void>();
const tell = () => subs.forEach(f => f());
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export const selection = {
  get: () => sel,
  set(next: Selection) { if (next === sel) return; sel = next.ids.size || next.anchor ? next : NONE; tell(); },
  clear() { if (sel === NONE && cur === null) return; sel = NONE; cur = null; tell(); },
  cursor: () => cur,
  setCursor(id: string | null) { if (cur !== id) { cur = id; tell(); } },
};
export const useSelection = () => useSyncExternalStore(sub, selection.get);
export const useCursor = () => useSyncExternalStore(sub, selection.cursor);
/** For one block: 1 if selected, 2 if the keyboard is on it, 3 if both. */
export const useMarks = (id: string) => useSyncExternalStore(sub, () => (sel.ids.has(id) ? 1 : 0) | (cur === id ? 2 : 0));
export const marks = (m: number) => `${m & 1 ? 'sel' : ''} ${m & 2 ? 'cur' : ''}`;

// The order the blocks on screen are in. A view that draws only part of a
// long list says what the whole list is, and how to bring one into view;
// otherwise the order is read off the page.

const shown: { ids: string[] | null; reveal: ((id: string) => void) | null } = { ids: null, reveal: null };
export function useShown(ids: string[] | null, reveal?: (id: string) => void) {
  useEffect(() => {
    if (!ids) return;
    shown.ids = ids; shown.reveal = reveal ?? null;
    return () => { if (shown.ids === ids) { shown.ids = null; shown.reveal = null; } };
  }, [ids]);
}

/** Every block drawn in the page right now, outermost element of each, top to bottom. */
export function cells(): HTMLElement[] {
  const out: HTMLElement[] = [], seen = new Set<string>();
  for (const el of document.querySelectorAll<HTMLElement>('.content [data-id]')) {
    const id = el.dataset.id!;
    if (seen.has(id) || el.parentElement?.closest('[data-id]')) continue;
    seen.add(id); out.push(el);
  }
  return out;
}
export const rectsNow = (els = cells()): Rect[] => els.map(el => { const r = el.getBoundingClientRect(); return { id: el.dataset.id!, x: r.left, y: r.top, w: r.width, h: r.height }; });
export const orderNow = (): string[] => shown.ids ?? cells().map(el => el.dataset.id!);
export const cellOf = (id: string) => document.querySelector<HTMLElement>(`.content [data-id="${CSS.escape(id)}"]`);
/** Scrolls a block into view, also when it is in a part of a long list that isn't drawn. */
export function reveal(id: string) {
  const el = cellOf(id);
  if (el) el.scrollIntoView({ block: 'nearest' }); else shown.reveal?.(id);
}
