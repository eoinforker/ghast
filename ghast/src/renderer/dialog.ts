import { RefObject, useEffect, useLayoutEffect } from 'react';
import { blend, tabNext } from '../core/chrome';
import { call } from './api';

// What a sheet, a page over the window, or a menu owes the keyboard: focus
// goes in when it opens, Tab stays inside, Escape closes only the topmost
// one, and focus goes back to whatever opened it.

const CAN_FOCUS = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
const seen = (el: HTMLElement) => el.offsetParent !== null || el === document.activeElement;
// Whether the last thing the person did was with a pointer or a finger. Focus handed back after a tap is not shown as
// the keyboard's ring (it would stay on the tapped place in the bar); after a key, it is.
let pointing = false;
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => { pointing = true; }, true);
  window.addEventListener('keydown', () => { pointing = false; }, true);
}
export const focusables = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(CAN_FOCUS)].filter(el => el.tabIndex >= 0 && seen(el));

// The open layers, bottom to top. Only the last one answers Escape and Tab.
const layers: object[] = [];
/** True while a sheet, a page over the window or a menu has the keyboard: whatever is underneath should leave keys alone. */
export const layered = () => layers.length > 0;

interface Opts {
  /** Escape in a field leaves the field first; the next Escape closes. */
  blurFirst?: boolean;
  /** Arrow keys walk these, as in a menu. */
  rows?: string;
  /** Don't move focus in on opening (it opened under the pointer, and nothing was focused before). */
  quiet?: boolean;
  /** It has its own keys (the palette): only be counted as open, and hand focus back on closing. */
  bare?: boolean;
}

export function useLayer(ref: RefObject<HTMLElement | null>, onClose: () => void, opts: Opts = {}) {
  useEffect(() => {
    const me = {}, root = ref.current, before = document.activeElement as HTMLElement | null;
    layers.push(me);
    if (root && !opts.quiet && !opts.bare && !root.contains(document.activeElement)) {
      (root.querySelector<HTMLElement>('[data-autofocus]') ?? (opts.rows ? focusables(root)[0] : null) ?? root).focus({ preventScroll: true });
    }
    const key = (e: KeyboardEvent) => {
      if (opts.bare || layers[layers.length - 1] !== me || !ref.current) return;
      const el = ref.current, t = e.target as HTMLElement;
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.stopPropagation(); e.preventDefault();
        if (opts.blurFirst && /INPUT|TEXTAREA|SELECT/.test(t.tagName) && el.contains(t)) { t.blur(); el.focus({ preventScroll: true }); } else onClose();
      } else if (e.key === 'Tab') {
        const all = focusables(el), to = tabNext(all.indexOf(document.activeElement as HTMLElement), all.length, e.shiftKey);
        e.preventDefault(); if (to >= 0) all[to].focus();
      } else if (opts.rows && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') && !/INPUT|TEXTAREA|SELECT/.test(t.tagName)) {
        const all = [...el.querySelectorAll<HTMLElement>(opts.rows)].filter(seen), at = all.indexOf(document.activeElement as HTMLElement);
        if (!all.length) return;
        e.preventDefault(); e.stopPropagation();
        all[e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : tabNext(at, all.length, e.key === 'ArrowUp')].focus();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      layers.splice(layers.indexOf(me), 1);
      // Back to what opened it, if that is still on the page and nothing else took the keyboard meanwhile.
      if (before && before.isConnected && before !== document.body && (!document.activeElement || document.activeElement === document.body || root?.contains(document.activeElement))) before.focus({ preventScroll: true, focusVisible: !pointing } as FocusOptions);
    };
  }, []);
}

/**
 * A scrim darkens the page, but on Windows and Linux the caption buttons are
 * drawn by the system over the page's corner and would stay paper-coloured.
 * While a scrim of this strength is up, they are told what is behind them.
 */
export function useScrim(alpha: number) {
  useEffect(() => {
    if (!(navigator as any).windowControlsOverlay?.visible) return;
    const paper = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
    if (!/^#[0-9a-f]{6}$/i.test(paper)) return;
    call('captionOver', blend(paper, '#0c0d10', alpha));
    return () => { call('captionOver', null); };
  }, []);
}

/** The page's own rules, gathered once, for a copy that lives outside the page's reach. */
let pageRules: CSSStyleSheet | null = null;
function rules(): CSSStyleSheet {
  if (pageRules) return pageRules;
  let css = '';
  for (const sheet of document.styleSheets) { try { for (const r of sheet.cssRules) if (!(r instanceof CSSImportRule)) css += r.cssText + '\n'; } catch { /* a sheet that can't be read */ } }
  pageRules = new CSSStyleSheet(); pageRules.replaceSync(css);
  return pageRules;
}

/**
 * A closing transition for something that is simply taken off the page (a sheet and its scrim). However it was
 * closed (Escape, its button, the work it was for being done) a still copy of it stays for a moment and fades,
 * so it leaves the way it came. The copy is a picture and nothing more: it is kept in a closed shadow tree, so
 * it can't be clicked, focused, read aloud or found by anything looking for the sheet, and a sheet opened in
 * the same moment is the only one there is. It fades in --t-quick; with reduced motion too, since a fade is not motion.
 */
export function useLeave(ref: RefObject<HTMLElement | null>, ms = 120) {
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      const parent = el?.parentElement;
      if (!el || !parent) return;
      try {
        const host = document.createElement('div');
        host.className = 'leaving-host'; host.setAttribute('aria-hidden', 'true'); host.inert = true;
        const tree = host.attachShadow({ mode: 'closed' });
        tree.adoptedStyleSheets = [rules()];
        const ghost = el.cloneNode(true) as HTMLElement;
        ghost.classList.add('leaving');
        tree.appendChild(ghost);
        parent.insertBefore(host, el);
        setTimeout(() => host.remove(), ms);
      } catch { /* no copy: it is simply gone */ }
    };
  }, []);
}
