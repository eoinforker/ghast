import { layered } from './dialog';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { validHex } from '../core/cover';
import { Room } from '../core/rooms';
import { Box, Dir, boxOf, click, hits, range, reorder, slot, step } from '../core/select';
import { Entry, KIND_LABEL, displayTitle, isVideoFile } from '../core/types';
import { call, fmtDay, media } from './api';
import { cellOf, cells, orderNow, rectsNow, reveal, selection, useCursor } from './selection';

/** What the grid needs from the app. Read through a ref, so it is always the latest. */
export interface GridOpts {
  /** The keyboard belongs to the grid: nothing is open over it. */
  on: boolean;
  entries: Entry[]; rooms: Room[];
  /** The open room, whose blocks can be rearranged by dragging. */
  room: Room | null;
  /** The open collection/project, whose blocks can be rearranged by dragging. */
  current?: string | null;
  open(id: string): void;
  openWhy?(id: string): void;
  remove(ids: string[]): void;
  moveTo(ids: string[], project: string): void;
  connect(ids: string[], roomID: string): void;
  rearrange(roomID: string, ids: string[]): void;
  rearrangeProject?(project: string, ids: string[]): void;
  undo(): void;
  redo(): void;
}
interface Target { kind: 'project' | 'room'; id: string; label: string }
interface Carry { ids: string[]; x: number; y: number; target: Target | null; line: Box | null; before: string | null; shelf: boolean }

// What the pointer is doing right now. Outside React's tree, like the selection, so that dragging redraws the layer and not the page.
interface UI { carry: Carry | null; band: Box | null; quick: boolean }
let ui: UI = { carry: null, band: null, quick: false };
let latestOpts: React.RefObject<GridOpts | null> | null = null;
const watchers = new Set<() => void>();
const put = (patch: Partial<UI>) => { ui = { ...ui, ...patch }; watchers.forEach(f => f()); };
const watch = (f: () => void) => { watchers.add(f); return () => { watchers.delete(f); }; };
const setCarry = (carry: Carry | null) => put({ carry }), setBand = (band: Box | null) => put({ band }), setQuick = (quick: boolean) => { if (ui.quick !== quick) put({ quick }); };
export const quickLook = setQuick;

const TYPING = /INPUT|TEXTAREA|SELECT/;
const STILL = 'input, textarea, select, a, button, [contenteditable], .map, .th-canvas, .pop, .askbar';
// The views whose blocks can be selected and carried: a project's blocks and timeline, and the library.
const GRIDS = ':scope > .channel, :scope > .timeline, :scope > .home';
const gridHere = () => !!document.querySelector('.content')?.querySelector(GRIDS);

/**
 * Everything the pointer and the keys do to blocks in a grid: a band
 * dragged over empty space selects, a block dragged is carried (the whole
 * selection if it is part of one) to a project, a room, or a new place in
 * the room it is in, arrows walk, Space looks, Enter opens.
 */
export function useGrid(opts: React.RefObject<GridOpts | null>) {
  latestOpts = opts;
  const live = useRef<{ cancel(): void } | null>(null);

  const down = (e: React.PointerEvent) => {
    const o = opts.current, at = e.target as HTMLElement;
    if (!o || e.button !== 0 || live.current) return;
    const content = at.closest<HTMLElement>('.content');
    if (!content || !content.querySelector(GRIDS) || at.closest(STILL)) return;
    const cell = at.closest<HTMLElement>('[data-id]');
    if (cell && !o.entries.some(en => en.id === cell.dataset.id)) return; // someone else's block, seen on their page
    if (!cell && (at.closest('button, header, .chan-info, .tl-bar, .th-bar') || !content.querySelector('[data-id]'))) return;
    if (!cell && e.clientX > content.getBoundingClientRect().left + content.clientWidth) return; // the scrollbar
    const sx = e.clientX, sy = e.clientY, top0 = content.scrollTop, add = e.shiftKey || e.metaKey || e.ctrlKey;
    let moved = false, px = sx, py = sy, raf = 0;
    // A drag
    const id = cell?.dataset.id ?? null;
    const had = selection.get();
    const ids = id ? (had.ids.has(id) ? orderNow().filter(x => had.ids.has(x)) : [id]) : [];
    const own = id ? new Set(ids) : null;
    const from = new Map(o.entries.filter(en => own?.has(en.id)).map(en => [en.id, en.project]));
    const sortable = (!!o.room || (!!o.current && !!o.rearrangeProject)) && !!cell?.closest('.blocks:not(.mood), .rows') ? cell!.closest<HTMLElement>('.blocks, .rows') : null;
    let shelf = false, over: Element | null = null, line: Box | null = null, before: string | null = null;
    // A band
    const base = add ? new Set(had.ids) : new Set<string>();
    let picked = new Set<string>();

    const targetAt = (x: number, y: number): { t: Target | null; el: Element | null } => {
      let el: Element | null = null;
      for (const n of document.elementsFromPoint(x, y)) { el = n.closest('[data-drop]'); if (el) break; if (n.closest('.dock .proj')) shelf = true; }
      if (!el) return { t: null, el: null };
      if (el.closest('.dock .proj')) shelf = true;
      const [kind, ...rest] = (el as HTMLElement).dataset.drop!.split(':'), key = rest.join(':'), now = opts.current!;
      if (kind === 'project') return ids.some(i => from.get(i) !== key) ? { t: { kind, id: key, label: `Move to ${key}` }, el } : { t: null, el: null };
      const room = now.rooms.find(r => r.id === key);
      return room && room.id !== now.room?.id ? { t: { kind: 'room', id: key, label: `Add to ${room.title}` }, el } : { t: null, el: null };
    };
    const light = (el: Element | null) => { if (el === over) return; over?.classList.remove('drop-over'); el?.classList.add('drop-over'); over = el; };

    const update = () => {
      if (id) {
        const { t, el } = targetAt(px, py);
        light(el);
        line = null; before = null;
        if (!t && sortable?.isConnected) {
          const r = sortable.getBoundingClientRect();
          if (px > r.left - 30 && px < r.right + 30 && py > r.top - 30 && py < r.bottom + 30 && !document.elementFromPoint(px, py)?.closest('.dock, .pop, .selbar')) {
            const cs = getComputedStyle(sortable);
            const mode: boolean | 'masonry' = sortable.classList.contains('rows')
              ? true
              : (cs.columnCount !== 'auto' || cs.columnWidth !== 'auto') ? 'masonry' : false;
            const s = slot(rectsNow([...sortable.querySelectorAll<HTMLElement>('[data-id]')].filter(c => !c.parentElement?.closest('[data-id]'))), px, py, mode);
            if (s) { line = s.line; before = s.before; }
          }
        }
        setCarry({ ids, x: px, y: py, target: t, line, before, shelf });
      } else {
        const r = content.getBoundingClientRect();
        const box = boxOf(sx, sy + top0 - content.scrollTop, px, py);
        const now = rectsNow(), inPage = new Set(now.map(c => c.id)), hit = new Set(hits(now, box));
        // Blocks in a part of a long list that has scrolled out of the page stay as they were.
        for (const p of picked) if (!inPage.has(p)) hit.add(p);
        picked = hit;
        const next = new Set(base); for (const p of picked) next.add(p);
        selection.set({ ids: next, anchor: had.anchor });
        const y0 = Math.max(box.y, r.top), y1 = Math.min(box.y + box.h, r.bottom);
        setBand({ x: box.x, y: y0, w: box.w, h: Math.max(0, y1 - y0) });
      }
    };
    // Near the top or bottom edge the page moves under the pointer.
    const tick = () => {
      raf = 0;
      if (!moved) return;
      const r = content.getBoundingClientRect(), edge = 56;
      const v = py < r.top + edge ? -Math.ceil((r.top + edge - py) / 3) : py > r.bottom - edge ? Math.ceil((py - (r.bottom - edge)) / 3) : 0;
      if (v && !(id && shelf)) { const before = content.scrollTop; content.scrollTop += Math.max(-40, Math.min(40, v)); if (content.scrollTop !== before) update(); }
      raf = requestAnimationFrame(tick);
    };
    const move = (ev: PointerEvent) => {
      px = ev.clientX; py = ev.clientY;
      if (!moved) {
        if (Math.hypot(px - sx, py - sy) < 5) return;
        moved = true;
        document.body.classList.add(id ? 'carrying' : 'banding');
        if (id) for (const i of ids) cellOf(i)?.classList.add('lifted');
        raf = requestAnimationFrame(tick);
      }
      update();
      // Carried over one of the library's tabs, held there a moment, the tab opens under the hand: the way to the cards that take a drop.
      if (id) {
        let s: HTMLElement | null = null;
        for (const n of document.elementsFromPoint(px, py)) { s = n.closest<HTMLElement>('[data-spring]'); if (s) break; }
        if (s !== spring) { clearTimeout(springT); spring = s; if (s) springT = window.setTimeout(() => { if (spring === s && s.isConnected && !s.classList.contains('on')) s.click(); }, 550); }
      }
    };
    let spring: HTMLElement | null = null, springT = 0;
    const end = (drop: boolean) => {
      clearTimeout(springT);
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); window.removeEventListener('blur', cancel);
      cancelAnimationFrame(raf); live.current = null;
      document.body.classList.remove('carrying', 'banding');
      document.querySelectorAll('.lifted').forEach(el => el.classList.remove('lifted'));
      light(null);
      if (moved) {
        // The click that ends a drag is not a click on whatever is under it.
        // A carry let go with Escape still has the button down: the click when it comes up is eaten too, and a fresh press ends that.
        const eat = (ev: MouseEvent) => { ev.stopPropagation(); ev.preventDefault(); };
        const stop = () => { window.removeEventListener('click', eat, true); window.removeEventListener('pointerdown', stop, true); };
        window.addEventListener('click', eat, true);
        if (drop) setTimeout(stop, 0);
        else { window.addEventListener('pointerup', () => setTimeout(stop, 0), { capture: true, once: true }); window.addEventListener('pointerdown', stop, true); }
      }
      const now = opts.current;
      if (id && moved && drop && now) {
        const { t } = targetAt(px, py);
        if (t?.kind === 'project') now.moveTo(ids, t.id);
        else if (t?.kind === 'room') now.connect(ids, t.id);
        else if (line && now.room) { const next = reorder(now.room.ids, ids, before); if (next.join() !== now.room.ids.join()) now.rearrange(now.room.id, next); }
        else if (line && !now.room && now.current && now.rearrangeProject) {
          const visibleOrder = orderNow();
          const next = reorder(visibleOrder, ids, before);
          if (next.join() !== visibleOrder.join()) now.rearrangeProject(now.current, next);
        }
      }
      if (!id && !moved && drop && !add) selection.clear(); // a click on empty space lets the selection go
      if (!id && moved && !drop) selection.set(had);
      setCarry(null); setBand(null);
    };
    const up = () => end(true), cancel = () => end(false);
    live.current = { cancel };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel); window.addEventListener('blur', cancel);
  };

  useEffect(() => {
    latestOpts = opts;
    const key = (e: KeyboardEvent) => {
      const o = opts.current;
      if (!o) return;
      const el = e.target as HTMLElement, typing = TYPING.test(el.tagName) || el.isContentEditable, mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape' && live.current) { e.preventDefault(); e.stopPropagation(); live.current.cancel(); return; }
      if (typing) return;
      if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); o.undo(); return; }
      if (mod && ((e.shiftKey && e.key.toLowerCase() === 'z') || (!e.shiftKey && e.key.toLowerCase() === 'y'))) { e.preventDefault(); o.redo(); return; }
      const sel = selection.get(), cur = selection.cursor();
      // Quick Look handles its own keyboard in its dedicated capture-phase listener.
      if (ui.quick) return;
      // A menu open over the grid (the selection bar's own) has the keys until it is let go.
      if (!o.on || layered() || !gridHere()) return;
      if (mod && e.key.toLowerCase() === 'a') {
        const all = orderNow();
        if (all.length) { e.preventDefault(); selection.set({ ids: new Set(all), anchor: sel.anchor ?? all[0] }); }
        return;
      }
      if (mod || e.altKey) return;
      const dir: Dir | null = e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowDown' ? 'down' : null;
      if (dir) {
        const all = cells();
        if (!all.length) return;
        e.preventDefault();
        const rects = rectsNow(all);
        let next: string | null;
        if (cur && rects.some(r => r.id === cur)) next = step(rects, cur, dir);
        else { // start with the first block that is in view
          const page = document.querySelector('.content')!.getBoundingClientRect();
          next = (rects.find(r => r.y + r.h / 2 > page.top && r.y < page.bottom) ?? rects[0]).id;
        }
        if (!next) return;
        if (e.shiftKey) selection.set({ ids: new Set(range(orderNow(), sel.anchor ?? cur ?? next, next)), anchor: sel.anchor ?? cur ?? next });
        // The arrows take the keyboard to the grid: a button clicked a moment ago lets go of it.
        if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body && !document.activeElement.closest('[data-id]')) document.activeElement.blur();
        selection.setCursor(next); reveal(next);
        return;
      }
      if (e.key === ' ' || e.key === 'Enter') {
        // Tab took the keyboard to a control since: the key is that control's, not the grid's.
        const ae = document.activeElement as HTMLElement | null;
        if (ae && ae !== document.body && !ae.closest('[data-id]') && ae.matches('button, a[href], select, summary, [role=button], [role=radio], [role=switch], [role=checkbox]')) return;
        const at = cur ?? (sel.ids.size === 1 ? [...sel.ids][0] : null);
        if (!at) return; // nothing under the keyboard
        e.preventDefault();
        selection.setCursor(at);
        if (e.key === ' ') setQuick(true); else o.open(at);
        return;
      }
      if (e.key === 'w' || e.key === 'W') {
        const at = cur ?? (sel.ids.size === 1 ? [...sel.ids][0] : null);
        if (at && o.openWhy) { e.preventDefault(); selection.setCursor(at); setQuick(false); o.openWhy(at); return; }
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const ids = sel.ids.size ? [...sel.ids] : cur ? [cur] : [];
        if (ids.length) { e.preventDefault(); if (cur && ids.includes(cur)) selection.setCursor(null); o.remove(ids); }
        return;
      }
      if (e.key === 'Escape' && (sel.ids.size || cur)) { selection.clear(); }
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      if (latestOpts === opts) latestOpts = null;
    };
  }, []);

  return down;
}

/** A selection made with shift or ctrl/cmd held on a block. */
export function clickSelect(id: string, e: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) {
  selection.set(click(orderNow(), selection.get(), id, { shift: e.shiftKey, toggle: e.metaKey || e.ctrlKey }));
  selection.setCursor(id);
}

/** Drawn over the window while the pointer is doing something to blocks: the band, the carried stack, where it would land. */
export function GridLayer({ entries, projects, rooms, current, onOpen, onWhy }: { entries: Entry[]; projects: string[]; rooms: Room[]; current: string | null; onOpen: (id: string) => void; onWhy?: (id: string) => void }) {
  const { carry, band, quick } = useSyncExternalStore(watch, () => ui);
  const cur = useCursor();
  const by = useMemo(() => carry || quick ? new Map(entries.map(e => [e.id, e])) : null, [entries, !!carry, quick]);
  const look = quick && cur ? by?.get(cur) : null;
  useEffect(() => { if (quick && !look) setQuick(false); }, [quick, !!look]);
  const top = carry ? carry.ids.slice(0, 3).map(id => by?.get(id)).filter((e): e is Entry => !!e) : [];
  const list = (() => {
    if (!quick || !look) return [];
    const ordered = orderNow();
    if (ordered.includes(look.id)) return ordered;
    const scoped = entries.filter(e => !e.example && (!current || e.project === current)).map(e => e.id);
    if (scoped.includes(look.id)) return scoped;
    if (current) {
      const inProject = entries.filter(e => e.project === current).map(e => e.id);
      if (inProject.includes(look.id)) return inProject;
    }
    return entries.map(e => e.id);
  })();
  const idx = look ? list.indexOf(look.id) : -1;
  const go = (to?: string) => { if (to) { selection.setCursor(to); reveal(to); } };
  const openWhy = (id: string) => {
    const fn = onWhy ?? latestOpts?.current?.openWhy;
    if (fn) fn(id); else onOpen(id);
  };
  return <>
    {band && band.w + band.h > 4 && <div className="band" style={{ left: band.x, top: band.y, width: band.w, height: band.h }} />}
    {carry?.shelf && (
      <div className="pop switcher shelf">
        <label className="f-label">Move to</label>
        <div className="side-list">{projects.map(p => <div key={p} className={`side-item pop-row ${p === current ? 'on' : ''}`} data-drop={`project:${p}`}><span>{p}</span></div>)}</div>
        {rooms.length > 0 && <><label className="f-label">Add to</label>
          <div className="side-list">{rooms.map(r => <div key={r.id} className="side-item pop-row" data-drop={`room:${r.id}`}><span>{r.title}</span><em>{r.ids.length || ''}</em></div>)}</div></>}
      </div>
    )}
    {carry?.line && !carry.target && <div className={`drop-line ${carry.line.h ? '' : 'flat'}`} style={{ left: carry.line.x, top: carry.line.y, width: carry.line.w || undefined, height: carry.line.h || undefined }} />}
    {carry && (
      <div className="carry" style={{ transform: `translate(${carry.x + 18}px, ${carry.y + 16}px)` }}>
        <div className="carry-stack">
          {top.map((e, i) => (
            <div key={e.id} className="carry-card" style={{ transform: `translate(${i * 4}px, ${i * 3}px) rotate(${top.length > 1 ? i * 4 - 2 : 0}deg)`, zIndex: 3 - i }}>
              {e.imageFile ? <img src={media(e.imageFile)} alt="" draggable={false} /> : <span>{(e.body || e.prompt || e.label || displayTitle(e)).slice(0, 60)}</span>}
            </div>
          ))}
          {carry.ids.length > 1 && <b>{carry.ids.length}</b>}
        </div>
        {carry.target && <span className="carry-to">{carry.target.label}</span>}
      </div>
    )}
    {look && <QuickLook entry={look} pos={idx >= 0 ? idx + 1 : 0} total={list.length}
      onPrev={idx > 0 ? () => go(list[idx - 1]) : null}
      onNext={idx >= 0 && idx < list.length - 1 ? () => go(list[idx + 1]) : null}
      onClose={() => setQuick(false)} onOpen={() => { setQuick(false); onOpen(look.id); }}
      onNote={() => { setQuick(false); openWhy(look.id); }}
      onFav={() => { void call('update', look.id, { favorite: !look.favorite }); }} />}
  </>;
}

/** A closer look without leaving the grid. Space or Escape closes; arrows, j/k, swipe or buttons walk the list; F favourites; N/W edits note; Enter opens Focus. */
function QuickLook({ entry, pos, total, onPrev, onNext, onClose, onOpen, onNote, onFav }: {
  entry: Entry; pos: number; total: number; onPrev: (() => void) | null; onNext: (() => void) | null; onClose: () => void; onOpen: () => void; onNote: () => void; onFav: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const actionsRef = useRef({ onPrev, onNext, onClose, onOpen, onNote, onFav });
  actionsRef.current = { onPrev, onNext, onClose, onOpen, onNote, onFav };
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const copiedTimer = useRef<number>(0);

  const palette = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of entry.colours ?? []) {
      if (!validHex(c)) continue;
      const hex = c.toUpperCase();
      if (seen.has(hex)) continue;
      seen.add(hex);
      out.push(hex);
      if (out.length >= 5) break;
    }
    return out;
  }, [entry.colours]);

  useEffect(() => {
    setCopiedHex(null);
    window.clearTimeout(copiedTimer.current);
  }, [entry.id]);

  useEffect(() => () => window.clearTimeout(copiedTimer.current), []);

  const copyHex = (hex: string) => {
    navigator.clipboard?.writeText(hex).catch(() => {});
    setCopiedHex(hex);
    window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopiedHex(null), 1600);
  };

  useEffect(() => {
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    rootRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const { onPrev: prev, onNext: next, onClose: close, onOpen: open, onNote: note, onFav: fav } = actionsRef.current;
      if (e.key === 'Escape' || e.key === ' ') {
        e.preventDefault(); e.stopPropagation(); close();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'k' || e.key === 'K') {
        e.preventDefault(); e.stopPropagation(); prev?.();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'j' || e.key === 'J') {
        e.preventDefault(); e.stopPropagation(); next?.();
      } else if (e.key === 'Enter') {
        e.preventDefault(); e.stopPropagation(); open();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault(); e.stopPropagation(); fav();
      } else if (e.key === 'n' || e.key === 'N' || e.key === 'w' || e.key === 'W') {
        e.preventDefault(); e.stopPropagation(); note();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (prevFocus && prevFocus.isConnected && prevFocus !== document.body && rootRef.current?.contains(document.activeElement)) {
        prevFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  const title = displayTitle(entry), film = isVideoFile(entry.mediaFile) ? entry.mediaFile : null;
  const words = entry.kind === 'iteration' ? (entry.prompt || entry.title) : entry.kind === 'link' ? (entry.label || entry.link) : (entry.body || entry.title);
  return (
    <div ref={rootRef} tabIndex={-1} className="quick" onClick={e => { if (e.target === e.currentTarget) onClose(); }} role="dialog" aria-modal="true" aria-label={`Quick look: ${title}`}>
      <div className="quick-top">
        {pos > 0 && total > 0 ? <span className="quick-pos">{pos} of {total}</span> : <span />}
        <button type="button" className="quick-close" onClick={onClose} aria-label="Close Quick Look" title="Close (Esc)">×</button>
      </div>
      <div className="quick-stage"
        onClick={e => { if (e.target === e.currentTarget) onClose(); }}
        onTouchStart={e => { swipeRef.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }}
        onTouchCancel={() => { swipeRef.current = null; }}
        onTouchEnd={e => {
          const start = swipeRef.current;
          swipeRef.current = null;
          if (!start || e.changedTouches.length !== 1) return;
          const dx = e.changedTouches[0].clientX - start.x, dy = e.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            if (dx < 0) onNext?.(); else onPrev?.();
          }
        }}>
        <button type="button" className="quick-nav prev" disabled={!onPrev} onClick={() => onPrev?.()} aria-label="Previous reference" title="Previous (←)">‹</button>
        <figure onDoubleClick={onOpen}>
          {film ? <video key={film} src={media(film)} poster={media(entry.imageFile) || undefined} controls autoPlay muted loop />
            : entry.imageFile ? <img key={entry.imageFile} src={media(entry.imageFile)} alt={title} draggable={false} />
            : <div className="quick-words"><span className="k">{KIND_LABEL[entry.kind]}</span><p>{entry.kind === 'text' ? `“${words}”` : words}</p></div>}
          <figcaption>
            <span className="t">{title}</span>
            {entry.rationale.trim() && <span className="why">{entry.rationale.trim()}</span>}
            <span className="m">{entry.project} · {fmtDay(entry.createdAt)}</span>
          </figcaption>
          {palette.length > 0 && (
            <div className="quick-palette" role="group" aria-label="Colour palette" onDoubleClick={e => e.stopPropagation()}>
              {palette.map(hex => (
                <button
                  key={hex}
                  type="button"
                  className={`quick-swatch${copiedHex === hex ? ' copied' : ''}`}
                  style={{ background: hex }}
                  title={`Copy ${hex}`}
                  aria-label={`Copy colour ${hex}`}
                  onClick={e => { e.stopPropagation(); copyHex(hex); }}
                />
              ))}
              {copiedHex && <span className="quick-copied" role="status" aria-live="polite">Copied {copiedHex}</span>}
            </div>
          )}
        </figure>
        <button type="button" className="quick-nav next" disabled={!onNext} onClick={() => onNext?.()} aria-label="Next reference" title="Next (→)">›</button>
      </div>
      <div className="quick-keys">
        <button type="button" onClick={onClose}><kbd>Space</kbd> Close</button>
        <button type="button" disabled={!onPrev} onClick={() => onPrev?.()}><kbd>←</kbd> Prev</button>
        <button type="button" disabled={!onNext} onClick={() => onNext?.()}><kbd>→</kbd> Next</button>
        <button
          type="button"
          className={entry.favorite ? 'fav-on' : undefined}
          aria-pressed={!!entry.favorite}
          title={entry.favorite ? 'Remove favourite (F)' : 'Favourite (F)'}
          onClick={onFav}
        >
          <kbd>F</kbd>
          <svg className="quick-star" width="13" height="13" viewBox="0 0 16 16" fill={entry.favorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6Z" />
          </svg>
          {entry.favorite ? 'Favourited' : 'Favourite'}
        </button>
        <button type="button" title="Add or edit note (N)" onClick={onNote}><kbd>N</kbd> Note</button>
        <button type="button" className="on" onClick={onOpen}><kbd>Enter</kbd> Open</button>
      </div>
    </div>
  );
}
