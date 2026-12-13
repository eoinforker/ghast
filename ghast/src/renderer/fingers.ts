// Fingers, not a pointer (MOTION.md 3.23, GAPS-APP 2.3). Three small things a phone needs from every page:
// - The ring is for the keyboard. After a tap, Chromium can still count a control as focused "visibly" (a sheet that
//   hands focus back, a tab that keeps it), and a green ring is left on what the thumb touched. While the last thing
//   used was a finger the root says so (`.by-touch`) and the ring is not drawn; the first key brings it back.
// - A press shows at once. Safari only gives `:active` to a page that listens for touches at all.
// - A row that scrolls sideways (the views, the settings' sections, a row of chips) fades at whichever edge has more
//   beyond it, so a word cut by the edge reads as "there's more", never as a broken word.

/** Rows that can be wider than the screen and scroll sideways. */
export const SCROLLING_ROWS = '.topbar .tabs, .content > .tabs, .deck-chips, .set-nav, .lenses, .evo-list, .tl-filters, .zoom-track, .pal-kinds, .room-kind .seg, .people-bar .seg, .th-bar .seg, .related > .seg, .map-tools, .find-filters, .disc-topics, .disc-arena-row';

/** Which edges of a row have more beyond them: '', 'l', 'r' or 'lr'. Half a pixel either way is the edge itself. */
export function edgesOf(left: number, width: number, scrollWidth: number): '' | 'l' | 'r' | 'lr' {
  if (scrollWidth - width < 1) return '';
  const l = left > 1, r = left + width < scrollWidth - 1;
  return l && r ? 'lr' : l ? 'l' : r ? 'r' : '';
}

function mark(el: Element) {
  if (!(el instanceof HTMLElement)) return;
  const at = edgesOf(Math.abs(el.scrollLeft), el.clientWidth, el.scrollWidth);
  if ((el.dataset.more ?? '') !== at) { if (at) el.dataset.more = at; else delete el.dataset.more; }
}

let installed = false;
export function installFingers() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const root = document.documentElement;
  document.addEventListener('pointerdown', e => { root.classList.toggle('by-touch', e.pointerType === 'touch' || e.pointerType === 'pen'); }, { capture: true, passive: true });
  document.addEventListener('keydown', e => { if (!e.metaKey && !e.ctrlKey && e.key !== 'Shift') root.classList.remove('by-touch'); }, { capture: true });
  document.addEventListener('touchstart', () => {}, { passive: true });

  let queued = false;
  const all = () => { queued = false; document.querySelectorAll(SCROLLING_ROWS).forEach(mark); };
  const soon = () => { if (!queued) { queued = true; requestAnimationFrame(all); } };
  document.addEventListener('scroll', e => { const el = e.target; if (el instanceof HTMLElement && el.matches(SCROLLING_ROWS)) mark(el); }, { capture: true, passive: true });
  window.addEventListener('resize', soon);
  if (typeof MutationObserver === 'function') new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
  document.fonts?.ready.then(soon);
  soon();
}
