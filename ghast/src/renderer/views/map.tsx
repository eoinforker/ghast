import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CELL, Cluster, Steer, boundsOf, boxed, gather, layoutMap, moveCards, nearestCluster, offers, overview, skipOffer, steer, themeLinks } from '../../core/map';
import { boxOf } from '../../core/select';
import { related } from '../../core/sense';
import { Entry, ThemeBoard, displayTitle } from '../../core/types';
import { media } from '../api';
import { themeFor } from '../../core/cover';
import { layered } from '../dialog';
import { Icon, I, press } from '../parts';
import { selection, useSelection } from '../selection';

interface View { x: number; y: number; k: number }
type Drag =
  | { kind: 'pan'; sx: number; sy: number; ox: number; oy: number; moved: boolean }
  | { kind: 'box'; sx: number; sy: number; x: number; y: number; base: Set<string>; moved: boolean }
  | { kind: 'card'; id: string; ids: string[]; sx: number; sy: number; dx: number; dy: number; moved: boolean }
  | { kind: 'group'; id: string; sx: number; sy: number; dx: number; dy: number; moved: boolean };
type Tool = 'hand' | 'select';
const MINI = { w: 236, h: 132 };

/**
 * The themes map. One surface for the whole project: groups as frames,
 * faint threads between groups that share meaning, and when you rest on
 * a capture, lines to the three nearest it. Drag a capture and it joins
 * the group you drop it on; draw a box (Shift, or the Select tool) and
 * the whole selection goes together. A group can carry a note, written
 * where it sits, and may quietly offer captures that might fit: nothing
 * moves until the offer is taken.
 */
export function ThemeMap({ project, board, entries, commit, onOpen, onRemove }: {
  project: string; board: ThemeBoard; entries: Entry[];
  /** A new arrangement, with a line for it so it can be taken back; a quiet one is remembered without being said. */
  commit: (b: ThemeBoard, label?: string, quiet?: boolean) => void;
  onOpen: (id: string, e: React.MouseEvent) => void;
  /** Delete on the map deletes the captures, as it does in a grid: said, and taken back with Undo. */
  onRemove?: (ids: string[]) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [noting, setNoting] = useState<string | null>(null);
  const [offering, setOffering] = useState<string | null>(null);
  const [rising, setRising] = useState(false);
  const [tool, setTool] = useState<Tool>('hand');
  const [listing, setListing] = useState(false);
  const [smooth, setSmooth] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // Steered by a question: what answers is lit, what sits near it is lit less, the rest steps back. Nothing moves until it is gathered.
  const [asking, setAsking] = useState(false);
  const [steered, setSteered] = useState<Steer | null>(null);
  const askField = useRef<HTMLInputElement>(null);
  const sel = useSelection();
  const byID = useMemo(() => new Map(entries.map(e => [e.id, e])), [entries]);
  const layout = useMemo(() => layoutMap(board, id => { const e = byID.get(id); return e?.imageFile && e.width && e.height ? e.width / e.height : e?.imageFile ? 1.5 : undefined; }), [board, byID]);
  const links = useMemo(() => themeLinks(board, entries), [board, entries]);
  // Every group has a colour of its own, used for its dot and the threads that leave it; the mat itself stays plain.
  const tint = (id: string) => { const g = board.groups.find(x => x.id === id); return themeFor(g?.title ?? id).fill; };
  const fits = useMemo(() => offers(board, entries), [board, entries]);
  const onMap = useMemo(() => { const ids = new Set(board.groups.flatMap(g => g.ids)); return entries.filter(e => ids.has(e.id)); }, [board, entries]);
  const where = useMemo(() => { const m = new Map<string, { x: number; y: number }>(); for (const c of layout.clusters) for (const it of c.items) m.set(it.id, { x: it.x + it.w / 2, y: it.y + (it.h - CELL.caption) / 2 }); return m; }, [layout]);
  const near = useMemo(() => hover && !drag && !offering ? related(onMap, hover, 3).map(e => e.id) : [], [hover, onMap, !!drag, offering]);
  const offered = offering ? fits.get(offering) ?? [] : [];
  const closing = useRef(0);

  const fit = (animate = true) => {
    const el = box.current; if (!el) return;
    // On a phone the map fills the width and starts at the top, under the words above it, never floating mid-screen.
    const narrow = el.clientWidth < 640, pad = narrow ? 30 : 64;
    const k = Math.min(1, Math.max(narrow ? 0.2 : 0.36, Math.min((el.clientWidth - pad * 2) / layout.width, (el.clientHeight - pad * 2) / layout.height)));
    setSmooth(animate);
    setView({ k, x: Math.max(pad, (el.clientWidth - layout.width * k) / 2) - layout.x * k, y: (narrow ? pad + 10 : Math.max(pad * 0.7, (el.clientHeight - layout.height * k) / 2)) - layout.y * k });
  };
  useLayoutEffect(() => { fit(false); }, [board.groups.length === 0]);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read(); const ro = new ResizeObserver(read); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const zoomTo = (cx: number, cy: number, k: number) => { const el = box.current!; setSmooth(true); setView({ k, x: el.clientWidth / 2 - cx * k, y: el.clientHeight / 2 - cy * k }); };
  const zoomBy = (f: number) => { const el = box.current!; const k = Math.min(2.4, Math.max(0.15, view.k * f)); const cx = (el.clientWidth / 2 - view.x) / view.k, cy = (el.clientHeight / 2 - view.y) / view.k; zoomTo(cx, cy, k); };
  // A group, large enough to read. One too tall for the window is shown from its name down, not from its middle.
  const zoomToGroup = (c: Cluster) => {
    const el = box.current!, k = Math.min(1.5, Math.max(0.9, (el.clientWidth - 240) / c.w));
    setSmooth(true);
    setView({ k, x: el.clientWidth / 2 - (c.x + c.w / 2) * k, y: c.h * k > el.clientHeight - 190 ? 78 - c.y * k : el.clientHeight / 2 - 30 - (c.y + c.h / 2) * k });
  };
  // Focus can land on a capture that is off the edge. The browser would scroll the map's box to show it, which is not how
  // this surface moves: put that back, and pan (zooming in if it is too small to read) so the capture is in view.
  const reveal = (it: { x: number; y: number; w: number; h: number }) => {
    const el = box.current!; el.scrollTop = 0; el.scrollLeft = 0;
    const x = it.x * view.k + view.x, y = it.y * view.k + view.y, w = it.w * view.k, h = it.h * view.k;
    if (x < 24 || y < 24 || x + w > el.clientWidth - 24 || y + h > el.clientHeight - 96 || view.k < 0.45) zoomTo(it.x + it.w / 2, it.y + it.h / 2, Math.max(view.k, 0.7));
  };
  const world = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.k, y: (e.clientY - r.top - view.y) / view.k }; };

  // Wheel: pinch or ctrl-scroll zooms around the pointer, plain scroll pans.
  useEffect(() => {
    const el = box.current; if (!el) return;
    const wheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('.map-over')) return; // the list of groups scrolls on its own
      e.preventDefault(); setSmooth(false);
      setView(v => {
        if (e.ctrlKey || e.metaKey) {
          const r = el.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
          const k = Math.min(2.4, Math.max(0.15, v.k * Math.exp(-e.deltaY * 0.012)));
          return { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k };
        }
        return { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY };
      });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  // Two fingers: the map grows and shrinks around the point between them, and follows them as they move. One finger
  // is left to the handlers below (it pans, or carries a capture); a second one takes over from it.
  useEffect(() => {
    const el = box.current; if (!el) return;
    const fingers = new Map<number, { x: number; y: number }>();
    let last: { d: number; mx: number; my: number } | null = null;
    const span = () => { const [a, b] = [...fingers.values()]; return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2) { last = span(); setDrag(null); e.stopPropagation(); }
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size < 2 || !last) return;
      e.stopPropagation();
      const was = last, now = span(), r = el.getBoundingClientRect();
      last = now; setSmooth(false);
      setView(v => {
        const k = Math.min(2.4, Math.max(0.15, v.k * now.d / was.d));
        const wx = (was.mx - r.left - v.x) / v.k, wy = (was.my - r.top - v.y) / v.k;
        return { k, x: now.mx - r.left - wx * k, y: now.my - r.top - wy * k };
      });
    };
    const up = (e: PointerEvent) => { if (!fingers.delete(e.pointerId)) return; if (fingers.size < 2) { if (last) e.stopPropagation(); last = null; } };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
  }, []);

  // V selects, H moves the map, Escape lets go of whatever is held: the list, then the selection.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || e.metaKey || e.ctrlKey || e.altKey || layered() || document.querySelector('.focus, .palette, .scrim, .pop.menu')) return;
      if (e.key === 'v' || e.key === 'V') setTool('select');
      else if (e.key === 'h' || e.key === 'H') setTool('hand');
      else if (e.key === 'Escape') { if (listing) setListing(false); else if (selection.get().ids.size) selection.clear(); else if (steered) setSteered(null); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && onRemove) {
        // What is selected on the map, or the capture the keyboard is on.
        const on = new Set(board.groups.flatMap(g => g.ids)), sel = [...selection.get().ids].filter(id => on.has(id));
        const at = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>('.map .pin[data-id]')?.dataset.id;
        const ids = sel.length ? sel : at ? [at] : [];
        if (!ids.length) return;
        e.preventDefault();
        selection.set({ ids: new Set(), anchor: null });
        onRemove(ids);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [listing, steered, board, onRemove]);

  const ask = (q: string) => {
    if (!q.trim()) { setSteered(null); return; }
    const s = steer(q, board, entries, project);
    setSteered(s); setAsking(false); setOffering(null);
    const b = boundsOf(layout, s.ids.length ? s.ids : s.near);
    const el = box.current;
    if (b && el) { const k = Math.min(0.9, Math.max(0.2, Math.min((el.clientWidth - 160) / b.w, (el.clientHeight - 320) / b.h))); setSmooth(true); setView({ k, x: el.clientWidth / 2 - (b.x + b.w / 2) * k, y: (el.clientHeight + 150) / 2 - (b.y + b.h / 2) * k }); }
  };
  const gatherIt = () => {
    if (!steered?.ids.length) return;
    const id = `g${Date.now().toString(36)}`;
    commit(gather(board, steered, id), `${steered.ids.length === 1 ? '1 capture' : `${steered.ids.length} captures`} gathered as a group`);
    setSteered(null);
  };
  const lit_ = steered ? new Set(steered.ids) : null, dim = steered ? new Set(steered.near) : null;

  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const far = drag.moved || Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4;
    if (drag.kind === 'pan') { setSmooth(false); setDrag({ ...drag, moved: far }); setView(v => ({ ...v, x: drag.ox + e.clientX - drag.sx, y: drag.oy + e.clientY - drag.sy })); return; }
    if (drag.kind === 'box') {
      setDrag({ ...drag, x: e.clientX, y: e.clientY, moved: far });
      if (!far) return;
      const a = world({ clientX: drag.sx, clientY: drag.sy }), b = world(e), ids = new Set(drag.base);
      for (const id of boxed(layout, boxOf(a.x, a.y, b.x, b.y))) ids.add(id);
      selection.set({ ids, anchor: null });
      return;
    }
    const dx = (e.clientX - drag.sx) / view.k, dy = (e.clientY - drag.sy) / view.k;
    setDrag({ ...drag, dx, dy, moved: far });
  };
  const target = drag?.kind === 'card' && drag.moved ? nearestCluster(layout.clusters, (where.get(drag.id)?.x ?? 0) + drag.dx, (where.get(drag.id)?.y ?? 0) + drag.dy) : null;
  const up = (e: React.PointerEvent) => {
    const d = drag; setDrag(null);
    if (!d) return;
    if (d.kind === 'pan' || d.kind === 'box') { if (!d.moved && !e.shiftKey && selection.get().ids.size) selection.clear(); return; }
    if (d.kind === 'card') {
      if (!d.moved) {
        // Shift or Ctrl/⌘ on a capture adds it to the selection or takes it away; a plain click opens it.
        if (e.shiftKey || e.metaKey || e.ctrlKey) { const ids = new Set(selection.get().ids); if (ids.has(d.id)) ids.delete(d.id); else ids.add(d.id); selection.set({ ids, anchor: d.id }); }
        else onOpen(d.id, e);
        return;
      }
      const home = (id: string) => board.groups.find(g => g.ids.includes(id))?.id;
      const going = target ? d.ids.filter(id => home(id) !== target.id) : [];
      if (target && going.length) commit(moveCards(board, going, target.id), `${going.length === 1 ? 'Moved' : `${going.length} moved`} to ${target.title}`);
      return;
    }
    const c = layout.clusters.find(c => c.id === d.id)!;
    if (!d.moved) { zoomToGroup(c); return; }
    commit({ ...board, touched: true, groups: board.groups.map(g => g.id === d.id ? { ...g, x: Math.round(c.x + d.dx), y: Math.round(c.y + d.dy) } : g) }, `${c.title} moved`, true);
  };
  const newGroup = (x: number, y: number) => {
    const id = `g${Date.now().toString(36)}`;
    commit({ ...board, touched: true, groups: [...board.groups, { id, title: 'New group', ids: [], x: Math.round(x), y: Math.round(y) }] }, 'Group added', true);
    setNaming(id);
  };
  const addAt = (e: React.MouseEvent) => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).classList.contains('map-world')) return;
    const p = world(e); newGroup(p.x - 120, p.y - 20);
  };
  const patch = (id: string, p: { title?: string; note?: string }) => commit({ ...board, touched: true, groups: board.groups.map(g => g.id === id ? { ...g, ...p } : g) }, p.title !== undefined ? 'Group renamed' : 'Note changed', true);
  const rename = (id: string, title: string) => { setNaming(null); const t = title.trim(); if (t) patch(id, { title: t }); };
  const renote = (id: string, note: string) => { setNoting(null); const t = note.trim(); if (t !== (board.groups.find(g => g.id === id)?.note ?? '').trim()) patch(id, { note: t }); };
  const take = (group: string, ids: string[]) => { commit(moveCards(board, ids, group), `${ids.length === 1 ? 'Added' : `${ids.length} added`} to ${board.groups.find(g => g.id === group)?.title ?? 'the group'}`); if (ids.length >= (fits.get(group)?.length ?? 0)) setOffering(null); };
  // The strip opens under the line, or over it when the floating bar or the window's edge is in the way.
  const look = (id: string | null, el?: HTMLElement) => {
    clearTimeout(closing.current);
    if (!id) { closing.current = window.setTimeout(() => setOffering(null), 160); return; }
    if (el && offering !== id) setRising(el.getBoundingClientRect().bottom + 170 > box.current!.getBoundingClientRect().bottom - 70);
    setOffering(id);
  };

  const centre = (id: string) => { const c = layout.clusters.find(c => c.id === id); const off = drag?.kind === 'group' && drag.id === id ? drag : null; return c ? { x: c.x + c.w / 2 + (off?.dx ?? 0), y: c.y + c.h / 2 + (off?.dy ?? 0) } : null; };
  const down = (e: React.PointerEvent) => {
    const bare = e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('map-world');
    if (e.button === 1 || (e.button === 0 && bare)) {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setListing(false);
      const boxing = e.button === 0 && (e.shiftKey || tool === 'select');
      setDrag(boxing ? { kind: 'box', sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, base: e.shiftKey ? new Set(selection.get().ids) : new Set(), moved: false }
        : { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y, moved: false });
    }
  };
  const band = drag?.kind === 'box' && drag.moved ? boxOf(drag.sx, drag.sy, drag.x, drag.y) : null;
  const mini = overview(layout, MINI.w, MINI.h);
  const seen = { x: -view.x / view.k, y: -view.y / view.k, w: size.w / view.k, h: size.h / view.k };
  const jump = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!e.buttons && e.type !== 'pointerdown') return;
    const r = e.currentTarget.getBoundingClientRect(), el = box.current!;
    const x = (e.clientX - r.left - mini.x) / mini.k, y = (e.clientY - r.top - mini.y) / mini.k;
    setSmooth(false); setView(v => ({ ...v, x: el.clientWidth / 2 - x * v.k, y: el.clientHeight / 2 - y * v.k }));
  };

  return (
    <div className={`map ${drag?.kind === 'pan' ? 'panning' : ''} ${tool === 'select' ? 'selecting' : ''} ${view.k >= 1.05 ? 'close' : ''} ${view.k < 0.5 ? 'far' : ''} ${sel.ids.size ? 'has-sel' : ''} ${(hover && near.length && !drag) || offered.length ? 'tracing' : ''} ${steered ? 'steered' : ''}`} ref={box}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} onDoubleClick={addAt}>
      <div className="map-world" style={{ ['--t' as any]: Math.max(1, 0.7 / view.k), ['--u' as any]: 1 / view.k, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, transition: smooth ? 'transform var(--t-gentle) var(--ease)' : undefined }}>
        <svg className="map-lines" width="1" height="1">
          {links.map(l => { const a = centre(l.a), b = centre(l.b), gid = `th-${l.a}-${l.b}`.replace(/[^\w-]/g, ''); return a && b ? <g key={l.a + l.b}><title>{l.shared.join(', ')}</title><defs><linearGradient id={gid} gradientUnits="userSpaceOnUse" x1={a.x} y1={a.y} x2={b.x} y2={b.y}><stop offset="0" stopColor={tint(l.a)} /><stop offset="1" stopColor={tint(l.b)} /></linearGradient></defs><path className="thread" style={{ stroke: `url(#${gid})` }} d={`M${a.x} ${a.y}Q${(a.x + b.x) / 2 + (b.y - a.y) * 0.12} ${(a.y + b.y) / 2 - (b.x - a.x) * 0.12} ${b.x} ${b.y}`} strokeWidth={Math.min(3, 0.8 + l.strength / 5) / Math.max(view.k, 0.4)} /></g> : null; })}
          {hover && near.map(id => { const a = where.get(hover), b = where.get(id); return a && b ? <path key={id} className="near" d={`M${a.x} ${a.y}L${b.x} ${b.y}`} strokeWidth={1.5 / view.k} /> : null; })}
        </svg>
        {layout.clusters.map(c => {
          const off = drag?.kind === 'group' && drag.id === c.id ? drag : null;
          const fit = fits.get(c.id) ?? [];
          return (
            <section key={c.id} data-group={c.id} className={`cluster ${target?.id === c.id ? 'over' : ''} ${off?.moved ? 'lifting' : ''} ${offering === c.id ? 'offering' : ''}`} style={{ left: c.x + (off?.dx ?? 0), top: c.y + (off?.dy ?? 0), width: c.w, height: c.h, ['--tint' as any]: tint(c.id) }}>
              <header onPointerDown={e => { if (e.button !== 0 || naming === c.id) return; e.stopPropagation(); box.current!.setPointerCapture(e.pointerId); setDrag({ kind: 'group', id: c.id, sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, moved: false }); }}
                onDoubleClick={e => { e.stopPropagation(); setNaming(c.id); }} title="Click to zoom in · double-click to rename · drag to move"
                tabIndex={0} role="button" aria-label={`${c.title}, ${c.items.length} block${c.items.length === 1 ? '' : 's'}. Enter renames it`} onKeyDown={e => { if ((e.key === 'Enter' || e.key === 'F2') && e.target === e.currentTarget) { e.preventDefault(); setNaming(c.id); } }}>
                {naming === c.id
                  ? <input autoFocus defaultValue={c.title} onPointerDown={e => e.stopPropagation()} onBlur={e => rename(c.id, e.target.value)} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setNaming(null); }} />
                  : <h3>{c.title}</h3>}
                <span>{c.items.length}</span>
                {!c.note && noting !== c.id && naming !== c.id && <button className="c-add" onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} onClick={() => setNoting(c.id)}>Add a note</button>}
                {!c.items.length && naming !== c.id && <button className="icon" title="Remove this group" aria-label={`Remove the empty group ${c.title}`} onPointerDown={e => e.stopPropagation()} onClick={() => commit({ ...board, touched: true, groups: board.groups.filter(g => g.id !== c.id) }, 'Group removed')}><Icon d={I.close} size={11} /></button>}
              </header>
              {noting === c.id
                ? <textarea className="c-note editing" autoFocus defaultValue={c.note ?? ''} placeholder="What ties these together?" rows={2} onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}
                    onFocus={e => e.target.setSelectionRange(e.target.value.length, e.target.value.length)} onBlur={e => renote(c.id, e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } if (e.key === 'Escape') { e.stopPropagation(); setNoting(null); } }} />
                : c.note && <p className="c-note" title="Click to change the note" onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} {...press(() => setNoting(c.id), `Note: ${c.note}. Change it`)}>{c.note}</p>}
              {!c.items.length && <p className="c-empty">Drop captures here</p>}
              {fit.length > 0 && !drag && (
                <div className="c-offer" onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} onPointerEnter={e => look(c.id, e.currentTarget)} onPointerLeave={() => look(null)}>
                  <div className="c-offer-line">
                    <span>{fit.length} might fit</span>
                    <button onClick={() => take(c.id, fit)}>Add</button>
                    <button className="no" onClick={() => { setOffering(null); commit(skipOffer(board, c.id, fit), 'Offer dismissed', true); }}>Dismiss</button>
                  </div>
                  {offering === c.id && (
                    <div className={`c-offer-look ${rising ? 'up' : ''}`}>
                      {fit.map(id => { const e = byID.get(id); return e ? (
                        <button key={id} onClick={() => take(c.id, [id])} title={`Add “${displayTitle(e)}” to ${c.title}`}>
                          {e.imageFile ? <img src={media(e.imageFile)} alt="" draggable={false} /> : <i>{(e.body || e.prompt || e.label || displayTitle(e)).slice(0, 70)}</i>}
                          <span>{displayTitle(e)}</span>
                        </button>) : null; })}
                      {fit.length > 1 && <p>Click one to add only that.</p>}
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })}
        {layout.clusters.flatMap(c => c.items.map(it => {
          const e = byID.get(it.id); if (!e) return null;
          const mine = drag?.kind === 'card' && drag.ids.includes(it.id) ? drag : null, group = drag?.kind === 'group' && drag.id === c.id ? drag : null;
          const lit = offered.length ? offered.includes(it.id) : hover === it.id || near.includes(it.id);
          const answers = lit_?.has(it.id), nearby = dim?.has(it.id);
          return (
            <figure key={it.id} className={`pin ${mine?.moved ? 'lifting' : ''} ${lit ? 'lit' : ''} ${answers ? 'answers' : ''} ${nearby ? 'nearby' : ''} ${sel.ids.has(it.id) ? 'sel' : ''}`} data-id={it.id} style={{ left: it.x + (mine?.dx ?? group?.dx ?? 0), top: it.y + (mine?.dy ?? group?.dy ?? 0), width: it.w, height: it.h }}
              onPointerEnter={() => setHover(it.id)} onPointerLeave={() => setHover(h => h === it.id ? null : h)}
              // The keyboard reaches every capture on the map: after the groups' names Tab walks them group by group, the map moves to the one it is on,
              // Enter opens it and Space adds it to the selection or takes it away.
              tabIndex={0} role="button" aria-label={`${displayTitle(e)}, in ${c.title}${e.rationale.trim() ? `. ${e.rationale.trim()}` : ''}`}
              onFocus={ev => { if (ev.currentTarget.matches(':focus-visible')) { reveal(it); setHover(it.id); selection.setCursor(it.id); } }} onBlur={() => setHover(h => h === it.id ? null : h)}
              onKeyDown={ev => {
                if (ev.target !== ev.currentTarget || ev.metaKey || ev.ctrlKey || ev.altKey) return;
                if (ev.key === 'Enter') { ev.preventDefault(); onOpen(it.id, ev as unknown as React.MouseEvent); }
                else if (ev.key === ' ') { ev.preventDefault(); const ids = new Set(selection.get().ids); if (ids.has(it.id)) ids.delete(it.id); else ids.add(it.id); selection.set({ ids, anchor: it.id }); }
              }}
              onPointerDown={ev => {
                if (ev.button !== 0) return;
                ev.stopPropagation(); box.current!.setPointerCapture(ev.pointerId);
                // A selected capture brings the rest of the selection along.
                const all = selection.get().ids, ids = all.has(it.id) ? [...all].filter(id => where.has(id)) : [it.id];
                setDrag({ kind: 'card', id: it.id, ids, sx: ev.clientX, sy: ev.clientY, dx: 0, dy: 0, moved: false });
              }}>
              {e.imageFile ? <img src={media(e.imageFile)} loading="lazy" decoding="async" alt="" draggable={false} style={{ height: it.h - CELL.caption }} />
                : <div className="pin-words" style={{ height: it.h - CELL.caption }}>{(e.body || e.prompt || e.label || displayTitle(e)).slice(0, 220)}</div>}
              <figcaption><span>{displayTitle(e)}</span>{e.rationale.trim() && <em>{e.rationale.trim()}</em>}</figcaption>
            </figure>
          );
        }))}
      </div>
      {band && <div className="band" style={{ left: band.x, top: band.y, width: band.w, height: band.h }} />}
      {drag?.kind === 'card' && drag.moved && drag.ids.length > 1 && <div className="map-count" style={{ left: drag.sx + drag.dx * view.k + 14, top: drag.sy + drag.dy * view.k - 30 }}>{drag.ids.length}{target ? ` to ${target.title}` : ''}</div>}
      {listing && (
        <div className="map-over" onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
          <svg className="map-mini" width={MINI.w} height={MINI.h} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); jump(e); }} onPointerMove={jump} aria-label="The whole map. Click or drag to move the view.">
            {layout.clusters.map(c => <rect key={c.id} className="g" x={mini.x + c.x * mini.k} y={mini.y + (c.y + 40) * mini.k} width={Math.max(2, c.w * mini.k)} height={Math.max(2, (c.h - 20) * mini.k)} rx="1.5" />)}
            <rect className="v" x={mini.x + seen.x * mini.k} y={mini.y + seen.y * mini.k} width={seen.w * mini.k} height={seen.h * mini.k} rx="2" />
          </svg>
          <div className="map-groups">
            {layout.clusters.map(c => (
              <button key={c.id} onClick={() => zoomToGroup(c)}>
                <b>{c.title}</b><span>{c.items.length}</span>
                {c.note && <em>{c.note}</em>}
              </button>
            ))}
          </div>
        </div>
      )}
      {steered && (
        <div className="map-steer" onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} role="status">
          <p className="q">{steered.question}</p>
          <p className="n">{steered.found} <span>{steered.how} Read on this computer; nothing was sent.</span></p>
          <div className="row">
            {steered.ids.length > 0 && <button className="btn primary" onClick={gatherIt} title="Put what answers in a group of its own, named for the question">Gather as a group</button>}
            <button className="btn quiet" onClick={() => { setAsking(true); setTimeout(() => askField.current?.focus(), 20); }}>Ask again</button>
            <button className="btn quiet" onClick={() => setSteered(null)}>Done <kbd>esc</kbd></button>
          </div>
        </div>
      )}
      {asking && (
        <form className="map-ask" onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); ask(askField.current?.value ?? ''); }}>
          <input ref={askField} autoFocus defaultValue={steered?.question ?? ''} placeholder="Show me everything about…" aria-label="Ask the map"
            onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setAsking(false); } }} onBlur={e => { if (!e.currentTarget.value.trim()) setAsking(false); }} />
          <kbd>↵</kbd>
        </form>
      )}
      <div className="map-tools" onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
        <button className={`tool ${tool === 'hand' ? 'on' : ''}`} onClick={() => setTool('hand')} title="Drag to move the map (H). Hold Shift to draw a box.">Move</button>
        <button className={`tool ${tool === 'select' ? 'on' : ''}`} onClick={() => setTool('select')} title="Drag to draw a box round captures (V). Scroll to move the map.">Select</button>
        <i />
        <button onClick={() => zoomBy(1 / 1.35)} aria-label="Zoom out" title="Zoom out">−</button>
        <button className="pct" onClick={() => zoomBy(1 / view.k)} title="Actual size">{Math.round(view.k * 100)}%</button>
        <button onClick={() => zoomBy(1.35)} aria-label="Zoom in" title="Zoom in">+</button>
        <i />
        <button className="fit" onClick={() => fit()} title="See everything">Fit</button>
        <button className={`fit ${asking || steered ? 'on' : ''}`} onClick={() => { setAsking(!asking); }} title="Light up what answers a question, with Ask’s matcher" aria-expanded={asking}>Ask</button>
        <button className={`fit ${listing ? 'on' : ''}`} onClick={() => setListing(!listing)} title="The whole map, and every group by name" aria-expanded={listing}>Groups<em>{layout.clusters.length}</em></button>
        <button className="fit" title="Or double-click empty space" onClick={() => { const el = box.current!; newGroup((el.clientWidth / 2 - view.x) / view.k - 120, (el.clientHeight / 2 - view.y) / view.k - 60); }}><Icon d={I.plus} size={13} />Group</button>
      </div>
    </div>
  );
}
