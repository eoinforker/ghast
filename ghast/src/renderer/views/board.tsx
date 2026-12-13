import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BoardItem, Canvas, SnapGuides, TEXT_SIZES, TextSize, addFrame, addText, bounds, canvasFor, duplicateItems, inFrame, itemsInBox, moveItems, patchItem, placeRef, pxOf, removeItems, resizeItem, snapMove, tidyCanvas, toBack, toFront } from '../../core/board';
import { Entry, ThemeBoard, displayTitle, isVideoFile } from '../../core/types';
import { call, media } from '../api';
import { layered } from '../dialog';
import { Empty, Icon, I } from '../parts';
import './board.css';

type Step = () => Promise<string | void> | string | void;
type Tool = 'select' | 'text' | 'frame';
interface View { x: number; y: number; k: number }
type Drag =
  | { kind: 'pan'; sx: number; sy: number; ox: number; oy: number }
  | { kind: 'move'; ids: string[]; sx: number; sy: number; dx: number; dy: number; moved: boolean; hit: string; add: boolean; guides?: SnapGuides }
  | { kind: 'size'; id: string; sx: number; sy: number; w: number; h: number; ratio: boolean; dw: number; dh: number }
  | { kind: 'draw'; sx: number; sy: number; x: number; y: number }
  | { kind: 'marquee'; sx: number; sy: number; x: number; y: number; additive: boolean };
const MIN_K = 0.1, MAX_K = 3;
const VIEW_KEY = (p: string) => `ghast.board.view:${p}`;
const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));

/**
 * The Board: a free canvas for a project. References are placed at any size, beside big text and frames with a title;
 * everything is dragged, resized and stacked by hand, and the canvas pans and zooms with a mouse, a trackpad or two
 * fingers. One small floating bar holds the tools: Select, Text, Frame and the zoom. What is arranged is kept with the
 * project, and travels with sync.
 */
export function Board({ project, entries, saved, onOpen, onMenu, did, toast, phone, onSaveCanvas, addedByMap, mediaSrc }: {
  project: string; entries: Entry[]; saved?: ThemeBoard;
  onOpen: (id: string, e?: React.MouseEvent) => void; onMenu: (id: string, e: React.MouseEvent) => void;
  did?: (label: string, undo: Step, redo?: Step, quiet?: boolean) => void; toast: (t: string) => void; phone?: boolean;
  onSaveCanvas?: (canvas: Canvas) => void;
  addedByMap?: Record<string, string>;
  mediaSrc?: (file: string) => string;
}) {
  const srcOf = mediaSrc ?? media;
  const byID = useMemo(() => new Map(entries.map(e => [e.id, e])), [entries]);
  const fromSaved = useMemo(() => canvasFor(saved, entries), [saved, entries]);
  const [canvas, setCanvas] = useState<Canvas>(fromSaved);
  const now = useRef(canvas); now.current = canvas;
  // What is kept changes under the board (a reference added, deleted, or arriving from another computer): follow it.
  useEffect(() => { setCanvas(fromSaved); }, [fromSaved]);
  const stage = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(() => { try { const v = JSON.parse(localStorage.getItem(VIEW_KEY(project)) ?? 'null'); if (v && [v.x, v.y, v.k].every(Number.isFinite)) return { x: v.x, y: v.y, k: clampK(v.k) }; } catch { /* none kept */ } return { x: 0, y: 0, k: 0 }; });
  const viewNow = useRef(view); viewNow.current = view;
  const [smooth, setSmooth] = useState(false);
  const [tool, setTool] = useState<Tool>('select');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<Drag | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [offOpen, setOffOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Kept as the person left it, on this computer: where they were looking is theirs, not the project's.
  useEffect(() => { if (view.k) { const t = setTimeout(() => { try { localStorage.setItem(VIEW_KEY(project), JSON.stringify(view)); } catch { /* full */ } }, 300); return () => clearTimeout(t); } }, [view, project]);

  const save = (next: Canvas, label?: string, quiet = true) => {
    const before = now.current;
    const put = (c: Canvas) => {
      setCanvas(c);
      now.current = c;
      if (onSaveCanvas) onSaveCanvas(c);
      else call('saveThemes', project, { groups: saved?.groups ?? [], ...(saved?.touched ? { touched: true } : {}), canvas: c });
    };
    put(next);
    if (did) did(label ?? 'Board arranged', () => { put(before); return 'Put back as it was'; }, () => { put(next); }, quiet);
  };

  const isInView = (v: View, el: HTMLElement, b: { x: number; y: number; w: number; h: number }) => {
    if (!v.k || el.clientWidth <= 0 || el.clientHeight <= 0) return false;
    const sx1 = b.x * v.k + v.x, sy1 = b.y * v.k + v.y;
    const sx2 = (b.x + b.w) * v.k + v.x, sy2 = (b.y + b.h) * v.k + v.y;
    const margin = Math.min(32, el.clientWidth * 0.15, el.clientHeight * 0.15);
    return sx2 > margin && sx1 < el.clientWidth - margin && sy2 > margin && sy1 < el.clientHeight - margin;
  };

  const fit = (animate = true) => {
    const el = stage.current, b = bounds(now.current.items);
    if (!el || el.clientWidth <= 0 || el.clientHeight <= 0) return;
    if (!b) { setView({ x: el.clientWidth / 2, y: 80, k: 1 }); return; }
    const pad = el.clientWidth < 640 ? 20 : 64;
    const availW = Math.max(120, el.clientWidth - pad * 2);
    const availH = Math.max(120, el.clientHeight - pad * 2);
    const k = clampK(Math.min(1, availW / b.w, availH / b.h));
    setSmooth(animate);
    setView({
      k,
      x: (el.clientWidth - b.w * k) / 2 - b.x * k,
      y: Math.max(pad, (el.clientHeight - b.h * k) / 2) - b.y * k,
    });
  };
  // The canvas fills the window from where it starts down to the dock, whatever is above it.
  const [tall, setTall] = useState(0);
  const [wide, setWide] = useState(0);
  useLayoutEffect(() => {
    const el = stage.current; if (!el) return;
    const read = () => {
      const top = el.getBoundingClientRect().top + (el.closest('.content')?.scrollTop ?? 0);
      setTall(Math.max(phone ? 380 : 500, Math.round(innerHeight - top - (phone ? 84 : 28))));
      setWide(el.clientWidth);
    };
    read();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(read) : null;
    ro?.observe(el);
    addEventListener('resize', read);
    return () => { ro?.disconnect(); removeEventListener('resize', read); };
  }, [phone]);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!tall || !el || el.clientWidth <= 0) return;
    const b = bounds(now.current.items);
    if (!viewNow.current.k || (b && !isInView(viewNow.current, el, b))) fit(false);
  }, [tall, wide, project, canvas.items.length]);

  const world = (e: { clientX: number; clientY: number }) => { const r = stage.current!.getBoundingClientRect(), v = viewNow.current; return { x: (e.clientX - r.left - v.x) / v.k, y: (e.clientY - r.top - v.y) / v.k }; };
  const zoomAt = (px: number, py: number, k: number, animate = false) => { setSmooth(animate); setView(v => { const nk = clampK(k); return { k: nk, x: px - ((px - v.x) / v.k) * nk, y: py - ((py - v.y) / v.k) * nk }; }); };
  const zoomBy = (f: number) => { const el = stage.current!; zoomAt(el.clientWidth / 2, el.clientHeight / 2, viewNow.current.k * f, true); };

  // A trackpad's pinch, or the wheel with Ctrl/⌘, zooms about the pointer; scrolling pans. The page itself never scrolls here.
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const wheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('textarea, input')) return;
      e.preventDefault(); setSmooth(false);
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) { const v = viewNow.current; zoomAt(e.clientX - r.left, e.clientY - r.top, v.k * Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.01)); }
      else setView(v => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  // Two fingers: the canvas grows and shrinks about the point between them, and follows them. One finger is left to
  // the handlers below; a second takes over from it.
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const fingers = new Map<number, { x: number; y: number }>();
    let last: { d: number; mx: number; my: number } | null = null;
    const span = () => { const [a, b] = [...fingers.values()]; return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; };
    const down = (e: PointerEvent) => { if (e.pointerType !== 'touch') return; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (fingers.size === 2) { last = span(); setDrag(null); } };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size < 2 || !last) return;
      const was = last, nowS = span(), r = el.getBoundingClientRect();
      last = nowS; setSmooth(false);
      setView(v => { const k = clampK(v.k * nowS.d / was.d), wx = (was.mx - r.left - v.x) / v.k, wy = (was.my - r.top - v.y) / v.k; return { k, x: nowS.mx - r.left - wx * k, y: nowS.my - r.top - wy * k }; });
    };
    const up = (e: PointerEvent) => { if (fingers.delete(e.pointerId) && fingers.size < 2) last = null; };
    el.addEventListener('pointerdown', down, true); el.addEventListener('pointermove', move, true); el.addEventListener('pointerup', up, true); el.addEventListener('pointercancel', up, true);
    return () => { el.removeEventListener('pointerdown', down, true); el.removeEventListener('pointermove', move, true); el.removeEventListener('pointerup', up, true); el.removeEventListener('pointercancel', up, true); };
  }, []);

  // Keys: V selects, T writes, F frames; Delete takes what is selected off the board; ⌘D duplicates text and frames;
  // [ and ] send items back and forward; 0 fits everything in view, + and - zoom. Escape lets go of the tool, then of the selection.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable || layered() || document.querySelector('.focus, .palette, .scrim, .quick')) return;
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && k === 'd') {
        if (!sel.size) return;
        const dup = duplicateItems(now.current, sel);
        if (!dup.ids.length) return;
        e.preventDefault();
        e.stopPropagation();
        save(dup.canvas, dup.ids.length === 1 ? 'Duplicated' : `${dup.ids.length} duplicated`);
        setSel(new Set(dup.ids));
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (k === 'v') setTool('select');
      else if (k === 't') setTool('text');
      else if (k === 'f') setTool('frame');
      else if (k === '0') fit();
      else if (k === '=' || k === '+') zoomBy(1.25);
      else if (k === '-') zoomBy(0.8);
      else if (k === 'escape') { if (tool !== 'select') setTool('select'); else setSel(new Set()); }
      else if ((k === 'delete' || k === 'backspace') && sel.size) { e.preventDefault(); takeOff([...sel]); }
      else if (k === ']' && sel.size) save(toFront(now.current, sel), 'Brought to the front');
      else if (k === '[' && sel.size) save(toBack(now.current, sel), 'Sent to the back');
      else return;
      e.stopPropagation();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [sel, tool]);

  const takeOff = (ids: string[]) => {
    const n = ids.length;
    save(removeItems(now.current, ids), n === 1 ? 'Taken off the board' : `${n} taken off the board`, false);
    setSel(new Set());
  };

  const onStageDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    const bare = e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('board-world');
    if (!bare && tool !== 'text') return;
    setEditing(null); setOffOpen(false);
    if ((tool === 'text' || (bare && tool === 'select' && e.detail >= 2 && !e.shiftKey)) && e.button === 0) {
      e.preventDefault();
      const p = world(e), made = addText(now.current, p.x, p.y - pxOf('l') * 0.75, 'l');
      save(made.canvas, 'Text added'); setSel(new Set([made.id])); setEditing(made.id); setTool('select');
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (tool === 'frame' && e.button === 0) { const p = world(e); setDrag({ kind: 'draw', sx: p.x, sy: p.y, x: p.x, y: p.y }); return; }
    if (bare && tool === 'select' && e.button === 0 && e.shiftKey) {
      e.preventDefault();
      const p = world(e);
      setDrag({ kind: 'marquee', sx: p.x, sy: p.y, x: p.x, y: p.y, additive: e.metaKey || e.ctrlKey });
      return;
    }
    if (!e.shiftKey) setSel(new Set());
    setDrag({ kind: 'pan', sx: e.clientX, sy: e.clientY, ox: viewNow.current.x, oy: viewNow.current.y });
  };
  const onItemDown = (e: React.PointerEvent, it: BoardItem) => {
    if (e.button !== 0 || editing === it.id || tool === 'text') return;
    e.stopPropagation();
    if (tool !== 'select') setTool('select');
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const add = e.shiftKey || e.metaKey || e.ctrlKey;
    let ids = sel.has(it.id) ? [...sel] : [it.id];
    if (add) ids = sel.has(it.id) ? [...sel] : [...sel, it.id];
    // A frame carries what it holds.
    const carried = new Set(ids);
    for (const id of ids) if (now.current.items.find(i => i.id === id)?.kind === 'frame') for (const x of inFrame(now.current, id)) carried.add(x);
    if (!sel.has(it.id) || add) setSel(new Set(add && sel.has(it.id) ? [...sel].filter(x => x !== it.id) : ids));
    setDrag({ kind: 'move', ids: [...carried], sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, moved: false, hit: it.id, add });
  };
  const onSizeDown = (e: React.PointerEvent, it: BoardItem) => {
    e.stopPropagation(); e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const refEntry = it.kind === 'ref' ? byID.get(it.ref ?? '') : undefined;
    const ratio = !!refEntry && (!!refEntry.imageFile || isVideoFile(refEntry.mediaFile)) && !e.shiftKey;
    setDrag({ kind: 'size', id: it.id, sx: e.clientX, sy: e.clientY, w: it.w, h: it.h, ratio, dw: 0, dh: 0 });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const k = viewNow.current.k;
    if (drag.kind === 'pan') { setSmooth(false); setView(v => ({ ...v, x: drag.ox + e.clientX - drag.sx, y: drag.oy + e.clientY - drag.sy })); return; }
    if (drag.kind === 'draw' || drag.kind === 'marquee') { const p = world(e); setDrag({ ...drag, x: p.x, y: p.y }); return; }
    const dx = (e.clientX - drag.sx) / k, dy = (e.clientY - drag.sy) / k;
    if (drag.kind === 'move') {
      const moved = drag.moved || Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 3;
      if (moved && !e.altKey) {
        const snapped = snapMove(now.current.items, drag.ids, dx, dy);
        setDrag({ ...drag, dx: snapped.dx, dy: snapped.dy, moved, guides: snapped.guides });
      } else {
        setDrag({ ...drag, dx, dy, moved, guides: undefined });
      }
    } else setDrag({ ...drag, dw: dx, dh: dy });
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag; setDrag(null);
    if (!d) return;
    if (d.kind === 'marquee') {
      const box = { x: Math.min(d.sx, d.x), y: Math.min(d.sy, d.y), w: Math.abs(d.x - d.sx), h: Math.abs(d.y - d.sy) };
      if (box.w >= 2 || box.h >= 2) {
        const hits = itemsInBox(now.current, box);
        setSel(prev => d.additive ? new Set([...prev, ...hits]) : new Set(hits));
      }
      return;
    }
    if (d.kind === 'draw') {
      const x = Math.min(d.sx, d.x), y = Math.min(d.sy, d.y), w = Math.abs(d.x - d.sx), h = Math.abs(d.y - d.sy);
      const made = w > 40 && h > 40 ? addFrame(now.current, x, y, w, h) : addFrame(now.current, d.sx - 260, d.sy - 40);
      save(made.canvas, 'Frame added'); setSel(new Set([made.id])); setEditing(made.id); setTool('select');
      return;
    }
    if (d.kind === 'move') {
      if (!d.moved) {
        if (!d.add) {
          const it = now.current.items.find(i => i.id === d.hit);
          setSel(new Set([d.hit]));
          if (e.detail >= 2 && it) { if (it.kind === 'ref' && it.ref) onOpen(it.ref); else setEditing(it.id); }
        }
        return;
      }
      // What was moved comes to the front, so what is held is never under something else, frames apart.
      const moved = moveItems(now.current, d.ids, d.dx, d.dy);
      save(toFront(moved, d.ids.filter(id => moved.items.find(i => i.id === id)?.kind !== 'frame')), d.ids.length === 1 ? 'Moved' : `${d.ids.length} moved`);
      return;
    }
    if (d.kind === 'size' && (d.dw || d.dh)) save(resizeItem(now.current, d.id, d.w + d.dw, d.h + d.dh, d.ratio), 'Resized');
  };

  // Where each item is drawn now: as kept, or where the hand has it.
  const live = (it: BoardItem): BoardItem => {
    const d = drag;
    if (d?.kind === 'move' && d.moved && d.ids.includes(it.id)) return { ...it, x: it.x + d.dx, y: it.y + d.dy, z: it.kind === 'frame' ? it.z : it.z + 1e6 };
    if (d?.kind === 'size' && d.id === it.id) { const w = Math.max(48, d.w + d.dw); return { ...it, w, h: d.ratio ? Math.round(w * it.h / it.w) : Math.max(24, d.h + d.dh) }; }
    return it;
  };
  const items = canvas.items;
  const hasRefs = items.some(i => i.kind === 'ref');
  const hiddenRefs = (canvas.hidden ?? []).map(id => byID.get(id)).filter((e): e is Entry => !!e);
  const selected = items.filter(i => sel.has(i.id));
  const oneText = selected.length === 1 && selected[0].kind === 'text' ? selected[0] : null;
  const draft = drag?.kind === 'draw' ? { x: Math.min(drag.sx, drag.x), y: Math.min(drag.sy, drag.y), w: Math.abs(drag.x - drag.sx), h: Math.abs(drag.y - drag.sy) } : null;
  const marquee = drag?.kind === 'marquee' ? { x: Math.min(drag.sx, drag.x), y: Math.min(drag.sy, drag.y), w: Math.abs(drag.x - drag.sx), h: Math.abs(drag.y - drag.sy) } : null;
  const marqueeHits = marquee && (marquee.w >= 2 || marquee.h >= 2) ? new Set(itemsInBox(canvas, marquee)) : null;
  const guides = drag?.kind === 'move' && drag.moved ? drag.guides : undefined;
  const tidy = () => {
    const next = tidyCanvas(now.current, entries);
    if (next !== now.current) save(next, 'Board tidied', false);
    fit(true);
  };
  const exportBoardPng = async () => {
    if (exporting) return;
    const allItems = now.current.items;
    const b = bounds(allItems);
    const stageEl = stage.current;
    if (!b || !stageEl) return;
    setExporting(true);
    try {
      await document.fonts?.ready?.catch(() => {});
      const pad = 64;
      const worldW = Math.max(1, b.w + pad * 2);
      const worldH = Math.max(1, b.h + pad * 2);
      const scale = Math.min(2, 4096 / Math.max(worldW, worldH));
      const out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(worldW * scale));
      out.height = Math.max(1, Math.round(worldH * scale));
      const ctx = out.getContext('2d');
      if (!ctx) { toast('Could not export board'); return; }

      const theme = readBoardTheme(stageEl);
      ctx.fillStyle = theme.paper;
      ctx.fillRect(0, 0, out.width, out.height);

      ctx.save();
      ctx.scale(scale, scale);
      ctx.translate(pad - b.x, pad - b.y);

      const ordered = [...allItems].sort((a, z) => (a.z + (a.kind === 'frame' ? 0 : 1e5)) - (z.z + (z.kind === 'frame' ? 0 : 1e5)));
      for (const it of ordered) {
        if (it.kind === 'frame') {
          roundRectPath(ctx, it.x, it.y, it.w, it.h, theme.r);
          ctx.fillStyle = theme.frameBg;
          ctx.fill();
          roundRectPath(ctx, it.x + 0.5, it.y + 0.5, Math.max(0, it.w - 1), Math.max(0, it.h - 1), theme.r);
          ctx.strokeStyle = theme.line;
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.save();
          ctx.font = `500 13px ${theme.sans}`;
          ctx.fillStyle = theme.ink2;
          ctx.textBaseline = 'bottom';
          drawEllipsizedLine(ctx, it.title || 'Untitled', it.x, it.y - 6, it.w);
          ctx.restore();
        } else if (it.kind === 'ref') {
          const e = it.ref ? byID.get(it.ref) : undefined;
          if (!e) continue;
          const isVid = isVideoFile(e.mediaFile);
          if (isVid || e.imageFile) {
            const selAttr = `[data-item="${cssEscape(it.id)}"]`;
            const domMedia = stageEl.querySelector<HTMLImageElement | HTMLVideoElement>(`${selAttr} img, ${selAttr} video`);
            let drawn = false;
            if (domMedia && isHTMLVideo(domMedia) && domMedia.readyState >= 2 && domMedia.videoWidth > 0 && domMedia.videoHeight > 0) {
              try {
                drawMediaCover(ctx, domMedia, domMedia.videoWidth, domMedia.videoHeight, it.x, it.y, it.w, it.h, theme.r, theme.line);
                drawn = true;
              } catch { /* fall through to poster */ }
            } else if (domMedia && isHTMLImage(domMedia) && domMedia.complete && domMedia.naturalWidth > 0 && domMedia.naturalHeight > 0) {
              try {
                drawMediaCover(ctx, domMedia, domMedia.naturalWidth, domMedia.naturalHeight, it.x, it.y, it.w, it.h, theme.r, theme.line);
                drawn = true;
              } catch { /* fall through to Image loader */ }
            }
            if (!drawn && e.imageFile) {
              const img = await loadBoardImage(srcOf(e.imageFile));
              if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
                try {
                  drawMediaCover(ctx, img, img.naturalWidth, img.naturalHeight, it.x, it.y, it.w, it.h, theme.r, theme.line);
                  drawn = true;
                } catch { /* fall through to card fallback */ }
              }
            }
            if (!drawn) {
              drawRefCard(ctx, it, e, theme);
            } else if (isVid) {
              // Subtle video badge matching .b-vid-mark.
              ctx.save();
              ctx.beginPath();
              ctx.arc(it.x + 19, it.y + it.h - 19, 11, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(14, 15, 18, 0.58)';
              ctx.fill();
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.moveTo(it.x + 16.5, it.y + it.h - 22.8);
              ctx.lineTo(it.x + 22.8, it.y + it.h - 19);
              ctx.lineTo(it.x + 16.5, it.y + it.h - 15.2);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
          } else {
            drawRefCard(ctx, it, e, theme);
          }
        } else if (it.kind === 'text') {
          const px = pxOf(it.size);
          const minTextH = Math.ceil(px * 1.35 + 28);
          const h = Math.max(it.h, minTextH);
          roundRectPath(ctx, it.x, it.y, it.w, h, theme.r);
          ctx.fillStyle = theme.floatBg;
          ctx.fill();
          roundRectPath(ctx, it.x + 0.5, it.y + 0.5, Math.max(0, it.w - 1), Math.max(0, h - 1), theme.r);
          ctx.strokeStyle = theme.line;
          ctx.lineWidth = 1;
          ctx.stroke();

          if (it.text?.trim()) {
            ctx.save();
            roundRectPath(ctx, it.x, it.y, it.w, h, theme.r);
            ctx.clip();
            ctx.font = `400 ${px}px ${theme.display}`;
            ctx.fillStyle = theme.ink;
            ctx.textBaseline = 'top';
            drawWrappedText(ctx, it.text, it.x + 18, it.y + 14, Math.max(0, it.w - 36), Math.max(0, h - 28), px * 1.24);
            ctx.restore();
          }
        }
      }
      ctx.restore();

      const blob = await new Promise<Blob | null>(res => out.toBlob(res, 'image/png'));
      if (!blob) { toast('Could not export board'); return; }
      const slug = project.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'ghast';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}-board.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Board exported as PNG');
    } catch {
      toast('Could not export board');
    } finally {
      setExporting(false);
    }
  };
  const putBack = (e: Entry) => {
    const el = stage.current, v = viewNow.current;
    const cx = el ? (el.clientWidth / 2 - v.x) / (v.k || 1) - 120 : 0;
    const cy = el ? (el.clientHeight / 2 - v.y) / (v.k || 1) - 90 : 0;
    const next = placeRef(now.current, e, cx, cy);
    save(next, 'Put back on the board');
    setSel(new Set([`r-${e.id}`]));
    if (hiddenRefs.length <= 1) setOffOpen(false);
  };

  if (!entries.length && !items.length) return <Empty title="Nothing to arrange yet"><p className="quiet">Add an item and it appears here, ready to place.</p></Empty>;

  return (
    <div className={`board tool-${tool} ${drag?.kind === 'pan' ? 'panning' : ''} ${drag?.kind === 'marquee' ? 'marqueeing' : ''}`}>
      <div ref={stage} className="board-stage" style={tall ? { height: tall } : undefined} role="application" aria-label={`${project}: Board`} aria-roledescription="canvas"
        onPointerDown={onStageDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => setDrag(null)}>
        <div className={`board-world ${smooth ? 'smooth' : ''}`} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k || 1})`, '--bk': view.k || 1 } as React.CSSProperties}>
          {[...items].sort((a, b) => a.z - b.z).map(raw => {
            const it = live(raw), e = it.ref ? byID.get(it.ref) : undefined;
            const addedBy = it.kind === 'ref' && e ? addedByMap?.[e.id] : undefined;
            const on = marqueeHits
              ? (drag?.kind === 'marquee' && drag.additive ? sel.has(it.id) || marqueeHits.has(it.id) : marqueeHits.has(it.id))
              : sel.has(it.id);
            const minTextH = it.kind === 'text' ? Math.ceil(pxOf(it.size) * 1.35 + 28) : 0;
            const style = { left: it.x, top: it.y, width: it.w, height: it.kind === 'text' ? Math.max(it.h, minTextH) : it.h, zIndex: it.z + (it.kind === 'frame' ? 0 : 1e5) } as React.CSSProperties;
            return (
              <div key={it.id} data-item={it.id} data-id={e?.id} className={`b-item b-${it.kind} ${on ? 'on' : ''} ${editing === it.id ? 'editing' : ''}`} style={style}
                onPointerDown={ev => onItemDown(ev, it)} onContextMenu={ev => { if (e) { ev.preventDefault(); ev.stopPropagation(); onMenu(e.id, ev); } }}
                title={e ? (addedBy ? `${displayTitle(e)} · by @${addedBy}` : displayTitle(e)) : undefined} aria-label={e ? displayTitle(e) : it.kind === 'text' ? it.text || 'Text' : `Frame: ${it.title}`}>
                {it.kind === 'ref' && e && <RefFace e={e} srcOf={srcOf} />}
                {addedBy && <span className="b-by">by @{addedBy}</span>}
                {it.kind === 'text' && (editing === it.id
                  ? <textarea autoFocus className="b-text-edit" style={{ fontSize: pxOf(it.size) }} defaultValue={it.text} aria-label="Text" placeholder="Write something"
                      onPointerDown={ev => ev.stopPropagation()}
                      onKeyDown={ev => { if (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey))) { ev.preventDefault(); ev.stopPropagation(); (ev.target as HTMLTextAreaElement).blur(); } }}
                      onBlur={ev => finishText(it, ev.target.value, ev.target)} />
                  : <div className="b-text-show" style={{ fontSize: pxOf(it.size) }}>{it.text || <span className="b-ph">Write something</span>}</div>)}
                {it.kind === 'frame' && (editing === it.id
                  ? <input autoFocus className="b-frame-title" defaultValue={it.title} aria-label="Frame title" onPointerDown={ev => ev.stopPropagation()}
                      onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); (ev.target as HTMLInputElement).blur(); } }}
                      onBlur={ev => { setEditing(null); const t = ev.target.value.trim(); if (t !== it.title) save(patchItem(now.current, it.id, { title: t || 'Untitled' }), 'Frame renamed'); }} />
                  : <span className="b-frame-title" onDoubleClick={() => setEditing(it.id)}>{it.title || 'Untitled'}</span>)}
                {on && editing !== it.id && <span className="b-size" aria-hidden onPointerDown={ev => onSizeDown(ev, it)} />}
              </div>
            );
          })}
          {guides?.x !== undefined && <div className="b-guide-x" style={{ left: guides.x }} aria-hidden="true" />}
          {guides?.y !== undefined && <div className="b-guide-y" style={{ top: guides.y }} aria-hidden="true" />}
          {draft && <div className="b-item b-frame draft" style={{ left: draft.x, top: draft.y, width: draft.w, height: draft.h }} />}
          {marquee && (marquee.w >= 2 || marquee.h >= 2) && <div className="b-marquee" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} aria-hidden="true" />}
        </div>
      </div>
      {offOpen && hiddenRefs.length > 0 && (
        <div className="b-off-tray" role="dialog" aria-label="Off the board">
          <span className="b-off-h">Off the board</span>
          {hiddenRefs.map(e => (
            <button type="button" key={e.id} onClick={() => putBack(e)}>
              {e.imageFile && <img src={srcOf(e.imageFile)} alt="" />}
              <span>{displayTitle(e)}</span>
            </button>
          ))}
        </div>
      )}
      {/* One small bar, floating: the tools and the zoom, and for a text block its sizes. */}
      <div className="board-bar" role="toolbar" aria-label="Board">
        <div className="board-bar-scroll">
          <button type="button" className={tool === 'select' ? 'on' : ''} aria-pressed={tool === 'select'} onClick={() => setTool('select')} title="Select (V) · Shift+drag to marquee"><Icon d="M4 2.5 12.5 8 8.3 9 6 13.5Z" size={15} /><span>Select</span></button>
          <button type="button" className={tool === 'text' ? 'on' : ''} aria-pressed={tool === 'text'} onClick={() => setTool(tool === 'text' ? 'select' : 'text')} title="Text (T): click where it goes"><Icon d="M3 3.5h10M8 3.5v9.5M6 13h4" size={15} /><span>Text</span></button>
          <button type="button" className={tool === 'frame' ? 'on' : ''} aria-pressed={tool === 'frame'} onClick={() => setTool(tool === 'frame' ? 'select' : 'frame')} title="Frame (F): draw it around things"><Icon d="M2.5 4.5h11v9h-11ZM2.5 2.5h5" size={15} /><span>Frame</span></button>
          <i className="sep" aria-hidden />
          <button type="button" onClick={tidy} disabled={!hasRefs} title="Tidy references into columns"><Icon d="M2.5 2.5h4.5v5h-4.5ZM9 2.5h4.5v3.5h-4.5ZM2.5 9.5h4.5v4h-4.5ZM9 8h4.5v5.5h-4.5Z" size={14} /><span>Tidy</span></button>
          <button type="button" onClick={exportBoardPng} disabled={!items.length || exporting} title="Export board as PNG" aria-label="Export board as PNG"><Icon d={I.download} size={14} /><span>{exporting ? 'Exporting…' : 'Export'}</span></button>
          <i className="sep" aria-hidden />
          {oneText ? <span className="b-sizes" role="radiogroup" aria-label="Text size">{TEXT_SIZES.map(t => <button type="button" key={t.id} role="radio" aria-checked={oneText.size === t.id} className={oneText.size === t.id ? 'on' : ''} title={t.name} onClick={() => setSize(oneText, t.id)}>{t.name[0]}</button>)}</span>
            : <span className="b-zoom" role="group" aria-label="Zoom">
              <button type="button" onClick={() => zoomBy(0.8)} aria-label="Zoom out" title="Zoom out (-)"><Icon d="M3.5 8h9" size={14} /></button>
              <button type="button" className="b-pct" onClick={() => fit()} title="Reset view (0)" aria-label={`Zoom ${Math.round((view.k || 1) * 100)}%. Reset view`}>{Math.round((view.k || 1) * 100)}%</button>
              <button type="button" onClick={() => zoomBy(1.25)} aria-label="Zoom in" title="Zoom in (+)"><Icon d="M3.5 8h9M8 3.5v9" size={14} /></button>
            </span>}
          {hiddenRefs.length > 0 && <><i className="sep" aria-hidden /><button type="button" className={offOpen ? 'on' : ''} aria-expanded={offOpen} onClick={() => setOffOpen(v => !v)} title="Items taken off the board"><Icon d={I.plus} size={13} /><span>Off ({hiddenRefs.length})</span></button></>}
          {selected.length > 0 && !phone && <><i className="sep" aria-hidden /><button type="button" onClick={() => takeOff([...sel])} title="Take off the board (Delete)" aria-label="Take off the board"><Icon d={I.close} size={13} /></button></>}
        </div>
      </div>
    </div>
  );

  function finishText(it: BoardItem, value: string, el: HTMLTextAreaElement) {
    setEditing(null);
    const text = value.replace(/\s+$/, '');
    if (!text.trim()) { save(removeItems(now.current, [it.id]), 'Empty text removed'); return; }
    // The block grows to hold its words and generous padding.
    const minH = Math.ceil(pxOf(it.size) * 1.35 + 28);
    const h = Math.max(it.h, minH, Math.ceil(el.scrollHeight));
    if (text !== it.text || h !== it.h) save(patchItem(now.current, it.id, { text, h }), 'Text changed');
  }
  function setSize(it: BoardItem, size: TextSize) {
    const ratio = pxOf(size) / pxOf(it.size);
    save(patchItem(now.current, it.id, { size, w: Math.round(it.w * ratio), h: Math.round(it.h * ratio) }), 'Text resized');
  }
}

interface BoardTheme {
  paper: string; ink: string; ink2: string; line: string; floatBg: string; frameBg: string; cardBorder: string;
  r: number; display: string; sans: string;
}

function readBoardTheme(stageEl: HTMLElement): BoardTheme {
  const cs = getComputedStyle(stageEl);
  const probe = document.createElement('span');
  probe.style.position = 'fixed';
  probe.style.visibility = 'hidden';
  probe.style.pointerEvents = 'none';
  stageEl.appendChild(probe);
  const resolve = (expr: string, fallback: string) => {
    probe.style.color = '';
    probe.style.color = expr;
    return getComputedStyle(probe).color || fallback;
  };
  const paper = resolve('var(--paper)', '#fbfbf9');
  const ink = resolve('var(--ink)', '#121212');
  const ink2 = resolve('var(--ink2)', 'rgba(18, 18, 18, 0.7)');
  const line = resolve('var(--line)', 'rgba(18, 18, 18, 0.09)');
  const floatBg = resolve('var(--float, var(--paper))', paper);
  const frameBg = resolve('color-mix(in srgb, var(--ink) 4%, var(--paper))', 'rgba(18, 18, 18, 0.04)');
  const cardBorder = resolve('var(--frame, var(--line))', line);
  probe.remove();

  const rawR = parseFloat(cs.getPropertyValue('--r'));
  const r = Number.isFinite(rawR) ? rawR : 10;
  const display = cs.getPropertyValue('--display').trim() || '"Ghast Display", system-ui, sans-serif';
  const sans = cs.getPropertyValue('--sans').trim() || '"Ghast Sans", system-ui, sans-serif';
  return { paper, ink, ink2, line, floatBg, frameBg, cardBorder, r, display, sans };
}

const cssEscape = (s: string) => (typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(s) : s.replace(/["\\]/g, '\\$&'));
const isHTMLVideo = (el: Element): el is HTMLVideoElement => el.tagName === 'VIDEO';
const isHTMLImage = (el: Element): el is HTMLImageElement => el.tagName === 'IMG';

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawMediaCover(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sw: number,
  sh: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  radius: number,
  borderColor: string,
) {
  const srcRatio = sw / sh;
  const dstRatio = dw / dh;
  let sx = 0, sy = 0, cw = sw, ch = sh;
  if (srcRatio > dstRatio) {
    cw = sh * dstRatio;
    sx = (sw - cw) / 2;
  } else {
    ch = sw / dstRatio;
    sy = (sh - ch) / 2;
  }
  ctx.save();
  roundRectPath(ctx, dx, dy, dw, dh, radius);
  ctx.clip();
  ctx.drawImage(source, sx, sy, cw, ch, dx, dy, dw, dh);
  ctx.restore();

  roundRectPath(ctx, dx + 0.5, dy + 0.5, Math.max(0, dw - 1), Math.max(0, dh - 1), radius);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawRefCard(ctx: CanvasRenderingContext2D, it: BoardItem, e: Entry, theme: BoardTheme) {
  roundRectPath(ctx, it.x, it.y, it.w, it.h, theme.r);
  ctx.fillStyle = theme.floatBg;
  ctx.fill();
  roundRectPath(ctx, it.x + 0.5, it.y + 0.5, Math.max(0, it.w - 1), Math.max(0, it.h - 1), theme.r);
  ctx.strokeStyle = theme.cardBorder;
  ctx.lineWidth = 1;
  ctx.stroke();

  const padX = 20, padY = 18;
  const innerW = Math.max(0, it.w - padX * 2);
  const bottom = it.y + it.h - padY;
  let cy = it.y + padY;

  ctx.save();
  roundRectPath(ctx, it.x, it.y, it.w, it.h, theme.r);
  ctx.clip();
  ctx.textBaseline = 'top';

  const { heading, body } = refCardParts(e);
  if (heading && cy < bottom) {
    ctx.font = `500 15px ${theme.display}`;
    ctx.fillStyle = theme.ink;
    cy = drawWrappedText(ctx, heading, it.x + padX, cy, innerW, bottom - cy, 19.5);
  }
  if (body && cy + (heading ? 8 : 0) < bottom) {
    if (heading) cy += 8;
    ctx.font = heading ? `400 13px ${theme.sans}` : `400 14px ${theme.sans}`;
    ctx.fillStyle = heading ? theme.ink2 : theme.ink;
    cy = drawWrappedText(ctx, body, it.x + padX, cy, innerW, bottom - cy, 19.5);
  }
  if (e.rationale?.trim() && cy + 8 < bottom) {
    cy += 8;
    ctx.font = `400 13.5px ${theme.display}`;
    ctx.fillStyle = theme.ink;
    drawWrappedText(ctx, e.rationale.trim().slice(0, 200), it.x + padX, cy, innerW, bottom - cy, 18.6);
  }
  ctx.restore();
}

function drawEllipsizedLine(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number) {
  if (maxW <= 0) return;
  if (ctx.measureText(text).width <= maxW) { ctx.fillText(text, x, y); return; }
  const ell = '…';
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid) + ell).width <= maxW) lo = mid;
    else hi = mid - 1;
  }
  ctx.fillText(text.slice(0, lo) + ell, x, y);
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  maxH: number,
  lineHeight: number,
): number {
  if (maxW <= 0 || maxH <= 0) return y;
  const maxY = y + maxH;
  let cy = y;
  const paragraphs = text.split('\n');
  for (const para of paragraphs) {
    if (cy + lineHeight * 0.7 > maxY) break;
    if (!para.length) { cy += lineHeight; continue; }
    const words = para.split(/(\s+)/);
    let line = '';
    const flush = (next: string) => {
      if (cy + lineHeight * 0.7 > maxY) return false;
      ctx.fillText(next, x, cy);
      cy += lineHeight;
      return true;
    };
    for (const token of words) {
      if (!token) continue;
      const test = line + token;
      if (!line || ctx.measureText(test).width <= maxW) {
        if (!line && ctx.measureText(token).width > maxW) {
          // Break an overlong unbroken word (e.g. a URL) across lines.
          let chunk = '';
          for (const ch of token) {
            if (chunk && ctx.measureText(chunk + ch).width > maxW) {
              if (!flush(chunk)) return cy;
              chunk = ch;
            } else chunk += ch;
          }
          line = chunk;
        } else {
          line = test;
        }
      } else {
        if (!flush(line.trimEnd())) return cy;
        const trimmed = token.trimStart();
        if (ctx.measureText(trimmed).width > maxW) {
          let chunk = '';
          for (const ch of trimmed) {
            if (chunk && ctx.measureText(chunk + ch).width > maxW) {
              if (!flush(chunk)) return cy;
              chunk = ch;
            } else chunk += ch;
          }
          line = chunk;
        } else {
          line = trimmed;
        }
      }
    }
    if (line.trimEnd()) {
      if (!flush(line.trimEnd())) return cy;
    }
  }
  return cy;
}

function loadBoardImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const done = (val: HTMLImageElement | null) => { clearTimeout(timer); resolve(val); };
    const timer = setTimeout(() => done(null), 5000);
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = src;
  });
}

function refCardParts(e: Entry): { heading: string; body: string } {
  const rawTitle = e.title.trim();
  const rawWords = (e.kind === 'link' ? e.link?.replace(/^https?:\/\/(www\.)?/, '') : e.body)?.trim() ?? '';
  if (!rawTitle && e.kind !== 'link' && rawWords) {
    return { heading: '', body: rawWords.slice(0, 280) };
  }
  const heading = displayTitle(e).trim();
  const normHead = heading.replace(/…$/, '').trim().toLowerCase();
  const normWords = rawWords.toLowerCase();
  const dup = !rawWords || (!!normHead && (normWords === normHead || normWords === heading.toLowerCase() || (!rawTitle && normWords.startsWith(normHead))));
  return { heading, body: dup ? '' : rawWords.slice(0, 280) };
}

/** A reference on the board: its live video, its picture, or its words on a quiet card. */
function RefFace({ e, srcOf = media }: { e: Entry; srcOf?: (file: string) => string }) {
  if (isVideoFile(e.mediaFile)) {
    return (
      <>
        <video className="b-video" src={srcOf(e.mediaFile!)} poster={e.imageFile ? srcOf(e.imageFile) : undefined} autoPlay muted loop playsInline preload="metadata" draggable={false} />
        <span className="b-vid-mark" aria-hidden="true">
          <svg width="8" height="8" viewBox="0 0 8 8" fill="currentColor" aria-hidden="true"><path d="M2 1.2 6.8 4 2 6.8Z" /></svg>
        </span>
      </>
    );
  }
  if (e.imageFile) return <img src={srcOf(e.imageFile)} alt="" draggable={false} decoding="async" />;
  const { heading, body } = refCardParts(e);
  return (
    <div className="b-card">
      {heading && <b>{heading}</b>}
      {body && <span className={heading ? undefined : 'b-card-body'}>{body}</span>}
      {e.rationale?.trim() && <p className="b-why">{e.rationale.trim().slice(0, 200)}</p>}
    </div>
  );
}

