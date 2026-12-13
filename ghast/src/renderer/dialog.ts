import { RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { blend, tabNext } from '../core/chrome';
import { call } from './api';
import { nativeHaptic } from './native-bridge';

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

function parseBgAlpha(bg: string): ((scale: number) => string) | null {
  const m = bg.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i);
  if (m) {
    const a = m[4] ? (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])) : 1;
    return scale => `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${(a * Math.max(0, Math.min(1, scale))).toFixed(4)})`;
  }
  const s = bg.match(/^color\(([^/]+?)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i);
  if (s) {
    const a = s[2] ? (s[2].endsWith('%') ? parseFloat(s[2]) / 100 : parseFloat(s[2])) : 1;
    return scale => `color(${s[1].trim()} / ${(a * Math.max(0, Math.min(1, scale))).toFixed(4)})`;
  }
  return null;
}

const SHEET_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const UPWARD_DAMP = 0.18;

/**
 * Native-grade finger-tracking drag-to-dismiss for mobile bottom sheets and popovers (<= 640px).
 * Tracks the pointer 1:1 downward (`transition: none`), applies gentle rubber-band resistance
 * upward (`dy < 0` damped by 0.18), fades the scrim backdrop proportionally, and performs a
 * velocity-scaled smooth slide-down dismiss (`translateY(100%)` with `cubic-bezier(0.32, 0.72, 0, 1)`)
 * with subtle haptic feedback before invoking `onClose`.
 */
export function useSheetDrag(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof matchMedia !== 'function') return;
    interface DragState {
      id: number;
      startX: number;
      startY: number;
      lastY: number;
      lastT: number;
      vy: number;
      height: number;
      inHandle: boolean;
      active: boolean;
      scrim: HTMLElement | null;
      scrimContainsEl: boolean;
      bgForAlpha: ((scale: number) => string) | null;
    }
    let drag: DragState | null = null;
    let resetTimer = 0;
    let dismissTimer = 0;
    let dismissing = false;

    const findScrim = (): HTMLElement | null => {
      const ancestor = el.closest<HTMLElement>('.scrim, .ps-scrim');
      if (ancestor && ancestor !== el) return ancestor;
      if (el.classList.contains('pop')) return document.querySelector<HTMLElement>('.pop-scrim');
      return null;
    };

    const clearScrim = (scrim: HTMLElement | null) => {
      if (!scrim) return;
      scrim.style.transition = '';
      scrim.style.opacity = '';
      scrim.style.backgroundColor = '';
    };

    const applyScrim = (d: DragState, scale: number, transitionCss: string) => {
      if (!d.scrim) return;
      const clamped = Math.max(0, Math.min(1, scale));
      if (d.scrimContainsEl) {
        if (d.bgForAlpha) {
          d.scrim.style.transition = transitionCss ? `background-color ${transitionCss}` : 'none';
          d.scrim.style.backgroundColor = d.bgForAlpha(clamped);
        }
      } else {
        d.scrim.style.transition = transitionCss ? `opacity ${transitionCss}` : 'none';
        d.scrim.style.opacity = clamped.toFixed(4);
      }
    };

    const clearInline = (scrim?: HTMLElement | null) => {
      clearTimeout(resetTimer);
      clearTimeout(dismissTimer);
      el.style.transition = '';
      el.style.transform = '';
      el.style.translate = '';
      el.style.willChange = '';
      if (scrim) clearScrim(scrim);
    };

    const onDown = (e: PointerEvent) => {
      if (dismissing || !matchMedia('(max-width: 640px)').matches) return;
      if (e.button !== 0) return;
      const t = e.target as HTMLElement | null;
      if (!t || t.closest('input, textarea, select')) return;
      const rect = el.getBoundingClientRect();
      const inHandle = !!t.closest('.sheet-grab, .nc-grab, .nc-head, .ps-handle, .you-head, header') || (e.clientY - rect.top <= 64);
      const scroller = t.closest<HTMLElement>('.sheet-body, .nc-body, .addto-list');
      const atTop = (!scroller || scroller.scrollTop <= 0) && el.scrollTop <= 0;
      const canDragSheet = inHandle || (atTop && (el.classList.contains('add-sheet') || el.classList.contains('you-menu') || el.classList.contains('ps-sheet')));
      if (!canDragSheet) return;
      clearTimeout(resetTimer);
      const scrim = findScrim();
      const scrimContainsEl = !!scrim && scrim.contains(el);
      const bgForAlpha = scrim && scrimContainsEl ? parseBgAlpha(getComputedStyle(scrim).backgroundColor) : null;
      drag = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastY: e.clientY,
        lastT: performance.now(),
        vy: 0,
        height: Math.max(200, rect.height),
        inHandle,
        active: false,
        scrim,
        scrimContainsEl,
        bgForAlpha,
      };
    };

    const onMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id || dismissing) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.active) {
        if ((dy > 6 && dy > Math.abs(dx) * 1.15) || (drag.inHandle && dy < -6 && Math.abs(dy) > Math.abs(dx) * 1.15)) {
          drag.active = true;
          try { el.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
          el.style.transition = 'none';
          el.style.willChange = 'transform';
        } else if (Math.abs(dx) > 10 || (!drag.inHandle && dy < -8)) {
          drag = null;
          return;
        } else {
          return;
        }
      }
      e.preventDefault();
      const now = performance.now();
      const dt = Math.max(1, now - drag.lastT);
      const instVy = (e.clientY - drag.lastY) / dt;
      drag.vy = drag.vy * 0.35 + instVy * 0.65;
      drag.lastY = e.clientY;
      drag.lastT = now;

      const offset = dy >= 0 ? dy : dy * UPWARD_DAMP;
      el.style.transform = `translateY(${offset}px)`;
      const progress = Math.max(0, Math.min(1, offset / drag.height));
      applyScrim(drag, 1 - progress, '');
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!drag || dismissing) return;
      if (drag.active || drag.inHandle) e.preventDefault();
    };

    const finish = (e: PointerEvent, cancelled: boolean) => {
      if (!drag || e.pointerId !== drag.id) return;
      const was = drag;
      drag = null;
      if (!was.active) return;
      const stopClick = (ev: MouseEvent) => { ev.preventDefault(); ev.stopPropagation(); };
      el.addEventListener('click', stopClick, { capture: true, once: true });
      setTimeout(() => el.removeEventListener('click', stopClick, true), 60);

      const dy = e.clientY - was.startY;
      const offset = dy >= 0 ? dy : dy * UPWARD_DAMP;
      const shouldDismiss = !cancelled && (offset > Math.min(110, was.height * 0.28) || (offset > 24 && was.vy > 0.45));

      if (shouldDismiss) {
        dismissing = true;
        nativeHaptic('light');
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduced) {
          clearInline(was.scrim);
          closeRef.current();
          return;
        }
        const remaining = Math.max(40, was.height - offset);
        const ms = Math.round(Math.max(150, Math.min(280, was.vy > 0.3 ? remaining / Math.max(was.vy, 0.9) : 230)));
        const curve = `${ms}ms ${SHEET_EASE}`;
        el.style.transition = `transform ${curve}`;
        el.style.transform = 'translateY(100%)';
        applyScrim(was, 0, curve);
        let closed = false;
        const complete = () => {
          if (closed) return;
          closed = true;
          clearTimeout(dismissTimer);
          el.removeEventListener('transitionend', complete);
          clearScrim(was.scrim);
          closeRef.current();
        };
        el.addEventListener('transitionend', complete, { once: true });
        dismissTimer = window.setTimeout(complete, ms + 40);
      } else {
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduced) {
          clearInline(was.scrim);
          return;
        }
        const curve = `260ms ${SHEET_EASE}`;
        el.style.transition = `transform ${curve}`;
        el.style.transform = 'translateY(0px)';
        applyScrim(was, 1, curve);
        const done = () => {
          el.removeEventListener('transitionend', done);
          clearInline(was.scrim);
        };
        el.addEventListener('transitionend', done, { once: true });
        resetTimer = window.setTimeout(done, 300);
      }
    };

    const onUp = (e: PointerEvent) => finish(e, false);
    const onCancel = (e: PointerEvent) => finish(e, true);

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      clearTimeout(resetTimer);
      clearTimeout(dismissTimer);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onCancel);
      el.removeEventListener('touchmove', onTouchMove);
      clearInline(drag?.scrim ?? findScrim());
    };
  }, []);
}

