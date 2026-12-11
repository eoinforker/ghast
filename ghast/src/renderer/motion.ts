
// Changing view is a quick crossfade in place (docs/MOTION.md 3.13, pick 6): the old view goes at once and the new one
// comes up from the paper over --t-gentle, where it is. No slide. The new view is there, takes the pointer and the
// keys, and can be read from its first frame: nothing waits on the fade. (A View Transition was tried and measured:
// while one runs Chromium gives every click and hit test to the page root, so a click or a drop in those 200ms lands
// nowhere, and the change itself waits a frame for the transition to begin. The site's page changes use one, where
// neither matters.) Several changes made in one go (a project, its tab, closing a block) share one fade.

import { flushSync } from 'react-dom';

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
let fading = false;

type ViewTransitionDoc = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<void> };
};

/**
 * Runs a state change inside the View Transitions API when supported and motion is allowed,
 * falling back cleanly to a synchronous call otherwise.
 */
export function withTransition(fn: () => void, onDone?: () => void, afterFlush?: () => void): void {
  const doc = typeof document !== 'undefined' ? (document as ViewTransitionDoc) : null;
  if (!doc?.startViewTransition || still()) {
    fn();
    onDone?.();
    return;
  }
  try {
    const vt = doc.startViewTransition(() => {
      flushSync(fn);
      afterFlush?.();
    });
    vt.finished.finally(() => onDone?.());
  } catch {
    fn();
    onDone?.();
  }
}

const HERO_NAME = 'ghast-hero';

function clearHero() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll<HTMLElement>('[data-vt-hero]').forEach(el => {
    el.style.viewTransitionName = '';
    delete el.dataset.vtHero;
  });
}

function markHero(el: HTMLElement | null) {
  if (!el) return;
  el.style.viewTransitionName = HERO_NAME;
  el.dataset.vtHero = '1';
}

function gridHero(id: string): HTMLElement | null {
  if (typeof document === 'undefined' || typeof CSS === 'undefined') return null;
  const esc = CSS.escape(id);
  const el = document.querySelector<HTMLElement>(
    `.content .block[data-id="${esc}"] .b-pic img, .content .block[data-id="${esc}"] .b-pic video, .content .thumb[data-id="${esc}"] .pic img, .content .thumb[data-id="${esc}"] .pic video`,
  );
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > window.innerHeight) return null;
  return el;
}

function stageHero(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>(
    '.focus-stage .zoomer > img, .focus-stage > img, .focus-stage .player-still > img, .focus-stage video',
  );
}

/**
 * Shared-element View Transition when opening a block into Focus (null -> id)
 * or closing Focus back to the grid (id -> null). Guarantees only one element
 * holds `view-transition-name: ghast-hero` per snapshot and cleans up immediately.
 */
export function transitionFocus(fromId: string | null, toId: string | null, apply: () => void): void {
  const opening = !fromId && !!toId;
  const closing = !!fromId && !toId;
  const doc = typeof document !== 'undefined' ? (document as ViewTransitionDoc) : null;
  if ((!opening && !closing) || !doc?.startViewTransition || still()) {
    clearHero();
    apply();
    return;
  }
  clearHero();
  if (opening && toId) {
    const src = gridHero(toId);
    if (!src) { apply(); return; }
    markHero(src);
    withTransition(() => {
      clearHero();
      apply();
    }, clearHero, () => {
      markHero(stageHero());
    });
  } else if (closing && fromId) {
    const src = stageHero();
    if (!src) { apply(); return; }
    markHero(src);
    withTransition(() => {
      clearHero();
      apply();
    }, clearHero, () => {
      markHero(gridHero(fromId));
    });
  }
}

/** The new view fades in, with nothing laid over it. */
function fadeIn() {
  fading = false;
  const view = document.querySelector<HTMLElement>('.main .content, .content');
  if (!view) return;
  view.classList.remove('view-in'); void view.offsetWidth; view.classList.add('view-in');
  view.addEventListener('animationend', () => view.classList.remove('view-in'), { once: true });
}

/** Makes a change of view, and lets the new view fade in where the old one was. */
export function crossfade(change: () => void) {
  change();
  if (still() || fading || typeof requestAnimationFrame !== 'function') return;
  fading = true;
  requestAnimationFrame(fadeIn);
}

/** A state setter that crossfades when the value it is given is new. */
export function crossfading<T>(current: T, set: (v: T) => void): (v: T) => void {
  return v => { if (Object.is(v, current)) set(v); else crossfade(() => set(v)); };
}

/**
 * A theme changes in one frame (MOTION.md 3.20): every transition is held for two frames while it does, so four
 * hundred things don't each fade their own colour. The system's theme and the person's choice (on the web, the
 * root's data-theme) both arrive before the next frame is drawn, so holding them from here is in time.
 */
function hold() {
  const root = document.documentElement;
  root.classList.add('theme-swap');
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-swap')));
}
if (typeof matchMedia === 'function' && typeof document !== 'undefined') {
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', hold);
  if (typeof MutationObserver === 'function') new MutationObserver(hold).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
