
// Changing view is a quick crossfade in place (docs/MOTION.md 3.13, pick 6): the old view goes at once and the new one
// comes up from the paper over --t-gentle, where it is. No slide. The new view is there, takes the pointer and the
// keys, and can be read from its first frame: nothing waits on the fade. (A View Transition was tried and measured:
// while one runs Chromium gives every click and hit test to the page root, so a click or a drop in those 200ms lands
// nowhere, and the change itself waits a frame for the transition to begin. The site's page changes use one, where
// neither matters.) Several changes made in one go (a project, its tab, closing a block) share one fade.

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
let fading = false;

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
