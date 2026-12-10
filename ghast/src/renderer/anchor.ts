import { RefObject, useLayoutEffect } from 'react';

// One rule for every menu and popover: it opens next to what opened it, and it is never off the screen. Below its
// button, lined up with the button's left edge (or its right edge when the left would run off the window), and above
// the button when there is no room below. A second list (Move to…) opens beside the menu it came from. Whatever the
// rule, the box is then held inside the window, a small margin from each edge.

export interface Rect { left: number; top: number; right: number; bottom: number; width: number; height: number }
export interface Size { width: number; height: number }
export type Side = 'below' | 'beside';
export const EDGE = 8;
const GAP = 6;

/** Where a box of `size` goes, next to `at`, inside a window of `view`. */
export function place(at: Rect, size: Size, view: Size, side: Side = 'below'): { left: number; top: number } {
  const w = Math.min(size.width, view.width - EDGE * 2), h = Math.min(size.height, view.height - EDGE * 2);
  let left: number, top: number;
  if (side === 'beside') {
    left = at.right + GAP;
    if (left + w > view.width - EDGE) left = at.left - GAP - w;
    top = at.top;
  } else {
    left = at.left;
    if (left + w > view.width - EDGE) left = at.right - w;
    top = at.bottom + GAP;
    if (top + h > view.height - EDGE && at.top - GAP - h >= EDGE) top = at.top - GAP - h;
  }
  left = Math.max(EDGE, Math.min(left, view.width - EDGE - w));
  top = Math.max(EDGE, Math.min(top, view.height - EDGE - h));
  return { left: Math.round(left), top: Math.round(top) };
}

/** A point (the pointer, for a right-click menu) as a rectangle of no size. */
export const pointRect = (x: number, y: number): Rect => ({ left: x, top: y, right: x, bottom: y, width: 0, height: 0 });

export type Anchor = string | Element | Rect | null | undefined | (() => Element | Rect | null | undefined);
const rectOf = (a: Anchor): Rect | null => {
  const v = typeof a === 'function' ? a() : typeof a === 'string' ? document.querySelector(a) : a;
  if (!v) return null;
  if (v instanceof Element) { const r = v.getBoundingClientRect(); return r.width || r.height ? r : null; }
  return v;
};

/** A phone-sized window in a browser, where menus are sheets from the foot of the screen instead. */
const sheetWidth = () => typeof window !== 'undefined' && window.innerWidth <= 640 && !!document.querySelector('.app.web');

/** Puts `box` next to `anchor` (a selector, an element, a rectangle) and keeps it there while the window changes. */
export function useAnchored(box: RefObject<HTMLElement | null>, anchor: Anchor, side: Side = 'below', deps: unknown[] = []) {
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !anchor) return;
    const put = () => {
      const s = el.style;
      // On a phone a menu is a sheet that comes up from the bar, as wide as the screen (web.css): it is left to that.
      if (sheetWidth()) { for (const k of ['position', 'right', 'bottom', 'margin', 'transform', 'maxHeight', 'maxWidth', 'overflowY', 'left', 'top'] as const) s[k] = ''; return; }
      const at = rectOf(anchor);
      if (!at) return;
      s.position = 'fixed'; s.right = 'auto'; s.bottom = 'auto'; s.margin = '0'; s.transform = 'none';
      s.maxHeight = `${window.innerHeight - EDGE * 2}px`; s.maxWidth = `${window.innerWidth - EDGE * 2}px`; s.overflowY = 'auto';
      const p = place(at, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }, side);
      s.left = `${p.left}px`; s.top = `${p.top}px`;
    };
    put();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(put) : null;
    ro?.observe(el);
    window.addEventListener('resize', put);
    return () => { ro?.disconnect(); window.removeEventListener('resize', put); };
  }, deps);
}
