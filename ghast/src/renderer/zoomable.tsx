import { useEffect, useRef, useState } from 'react';
import { Look, MAX_ZOOM, REST, clamp, pan, zoomAt } from '../core/zoom';
import { call, ghast, media } from './api';
import { layered } from './dialog';

/**
 * One picture, looked at closely. Pinch (two fingers on touch, or trackpad/wheel with Ctrl/⌘),
 * zooms about the midpoint up to eight times; once in, scrolling and dragging pan. A mouse click
 * (or double-tap on touch) goes in and comes back. At rest, dragging down from the top on touch
 * dismisses Focus, and on desktop the picture can be dragged out of the window as a file.
 * Ctrl/⌘S saves a copy, Ctrl/⌘C copies it.
 */
export function Zoomable({ file, title, toast, onDismiss }: { file: string; title: string; toast: (t: string) => void; onDismiss?: () => void }) {
  const box = useRef<HTMLDivElement>(null), img = useRef<HTMLImageElement>(null);
  const [v, setV] = useState<Look>(REST);
  const [smooth, setSmooth] = useState(false);
  const [pullY, setPullY] = useState(0);
  const [pulling, setPulling] = useState(false);
  const at = useRef(v); at.current = v;
  const dismissRef = useRef(onDismiss); dismissRef.current = onDismiss;
  const drag = useRef<{ id: number; x: number; y: number; sx: number; sy: number; moved: boolean } | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; mx: number; my: number } | null>(null);
  const pinchEndedAt = useRef(0);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const pull = useRef<{ id: number; startX: number; startY: number; lastY: number; lastT: number; vy: number; active: boolean } | null>(null);

  const sizes = () => ({ pic: { w: img.current?.offsetWidth ?? 1, h: img.current?.offsetHeight ?? 1 }, stage: { w: box.current?.clientWidth ?? 1, h: box.current?.clientHeight ?? 1 } });
  const centre = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - (r.left + r.width / 2), y: e.clientY - (r.top + r.height / 2) }; };
  const zoom = (factor: number, p = { x: 0, y: 0 }, animate = true) => { const s = sizes(); setSmooth(animate); setV(zoomAt(at.current, p.x, p.y, factor, s.pic, s.stage)); };
  const rest = () => { setSmooth(true); setV(REST); };
  const save = async () => { const to = await call<string | null>('saveImage', file, title); if (to) toast('Picture saved'); };
  const copy = () => { call('copyImage', file); toast('Picture copied'); };

  const spanOf = () => {
    const [a, b] = [...fingers.current.values()];
    return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  };

  useEffect(() => {
    setV(REST); setSmooth(false); setPullY(0); setPulling(false);
    drag.current = null; pinch.current = null; pull.current = null; lastTap.current = null;
    fingers.current.clear();
  }, [file]);

  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      const s = sizes();
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); const p = centre(e); setSmooth(false); setV(cur => zoomAt(cur, p.x, p.y, Math.exp(-Math.max(-30, Math.min(30, e.deltaY)) * 0.01), s.pic, s.stage)); }
      else if (at.current.k > 1) { e.preventDefault(); setSmooth(false); setV(cur => pan(cur, -e.deltaX, -e.deltaY, s.pic, s.stage)); }
    };
    const touchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2 || pull.current?.active || at.current.k > 1.01) e.preventDefault();
    };
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('touchmove', touchMove, { passive: false });
    let copied = 0;
    const once = () => { if (Date.now() - copied > 400) { copied = Date.now(); copy(); } };
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || layered()) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
      else if (mod && e.key.toLowerCase() === 'c' && !String(getSelection() ?? '')) { e.preventDefault(); once(); }
      else if (mod || e.altKey) return;
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoom(1.6); }
      else if (e.key === '-') { e.preventDefault(); zoom(1 / 1.6); }
      else if (e.key === '0') { e.preventDefault(); rest(); }
      else if (e.key === 'Escape' && at.current.k > 1) { e.preventDefault(); e.stopPropagation(); rest(); }
    };
    // Where the Edit menu takes the key first, the copy still arrives as an event.
    const onCopy = (e: ClipboardEvent) => { if (/INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName ?? '') || String(getSelection() ?? '')) return; e.preventDefault(); once(); };
    const resize = () => { const s = sizes(); setV(cur => clamp(cur, s.pic, s.stage)); };
    window.addEventListener('keydown', key, true); document.addEventListener('copy', onCopy); window.addEventListener('resize', resize);
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('touchmove', touchMove); window.removeEventListener('keydown', key, true); document.removeEventListener('copy', onCopy); window.removeEventListener('resize', resize); };
  }, [file]);

  const down = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch' && e.button !== 0) return;
    if (e.pointerType === 'touch') {
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.current.size === 2) {
        pinch.current = spanOf();
        drag.current = null;
        pull.current = null;
        lastTap.current = null;
        setPulling(false);
        setPullY(0);
        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic */ }
        return;
      }
      if (fingers.current.size > 2) return;
      const scroller = box.current?.closest<HTMLElement>('.focus');
      const scrollTop = scroller?.scrollTop ?? 0;
      if (dismissRef.current && at.current.k <= 1.01 && scrollTop <= 0) {
        pull.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, lastY: e.clientY, lastT: performance.now(), vy: 0, active: false };
      } else {
        pull.current = null;
      }
    }
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
    if (at.current.k > 1) {
      e.preventDefault();
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    }
  };

  const move = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' && fingers.current.has(e.pointerId)) {
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.current.size >= 2 && pinch.current) {
        const was = pinch.current;
        const nowS = spanOf();
        pinch.current = nowS;
        const s = sizes();
        const p = centre({ clientX: was.mx, clientY: was.my });
        const factor = nowS.d / was.d;
        const dmx = nowS.mx - was.mx;
        const dmy = nowS.my - was.my;
        setSmooth(false);
        setV(cur => pan(zoomAt(cur, p.x, p.y, factor, s.pic, s.stage), dmx, dmy, s.pic, s.stage));
        return;
      }
      const pl = pull.current;
      if (pl && pl.id === e.pointerId && fingers.current.size === 1 && at.current.k <= 1.01) {
        const dx = e.clientX - pl.startX;
        const dy = e.clientY - pl.startY;
        if (!pl.active) {
          const scroller = box.current?.closest<HTMLElement>('.focus');
          const scrollTop = scroller?.scrollTop ?? 0;
          if (dy > 14 && dy > Math.abs(dx) * 1.35 && scrollTop <= 0) {
            pl.active = true;
            drag.current = null;
            setPulling(true);
            try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic */ }
          } else if (dy < -10 || Math.abs(dx) > 14) {
            pull.current = null;
          }
        }
        if (pl.active) {
          const now = performance.now();
          const dt = Math.max(1, now - pl.lastT);
          pl.vy = (e.clientY - pl.lastY) / dt;
          pl.lastY = e.clientY;
          pl.lastT = now;
          setPullY(Math.max(0, dy));
          return;
        }
      }
    }
    const d = drag.current;
    if (!d || d.id !== e.pointerId || at.current.k <= 1) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
    const s = sizes(); setSmooth(false);
    setV(cur => pan(cur, dx, dy, s.pic, s.stage));
    drag.current = { ...d, x: e.clientX, y: e.clientY, moved: true };
  };

  const endPointer = (e: React.PointerEvent, cancelled: boolean) => {
    if (e.pointerType === 'touch') {
      fingers.current.delete(e.pointerId);
      if (pinch.current && fingers.current.size < 2) {
        pinch.current = null;
        pinchEndedAt.current = performance.now();
        if (at.current.k < 1.04) rest();
      }
      const pl = pull.current;
      if (pl && pl.id === e.pointerId) {
        pull.current = null;
        if (pl.active) {
          const offset = Math.max(0, e.clientY - pl.startY);
          setPulling(false);
          setPullY(0);
          if (!cancelled && (offset > 96 || (offset > 36 && pl.vy > 0.5))) {
            dismissRef.current?.();
          }
          drag.current = null;
          return;
        }
      }
    }
    const d = drag.current;
    if (d && d.id === e.pointerId) drag.current = null;
    if (cancelled || !d || d.id !== e.pointerId || d.moved || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) return;
    if (e.pointerType === 'touch') {
      if (performance.now() - pinchEndedAt.current < 320) return;
      const now = performance.now();
      const prev = lastTap.current;
      if (prev && now - prev.t < 300 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 36) {
        lastTap.current = null;
        if (at.current.k > 1.01) rest(); else zoom(2.5, centre(e), true);
      } else {
        lastTap.current = { t: now, x: e.clientX, y: e.clientY };
      }
      return;
    }
    if (at.current.k > 1) rest(); else zoom(2.5, centre(e));
  };

  const pullScale = pullY > 0 ? Math.max(0.88, 1 - pullY / 900) : 1;
  const imgTransform = v.k > 1
    ? `translate(${v.x}px, ${v.y}px) scale(${v.k})`
    : pullY > 0
      ? `translateY(${pullY}px) scale(${pullScale})`
      : undefined;
  const imgTransition = pulling
    ? 'none'
    : smooth || pullY === 0
      ? 'transform var(--t-gentle) var(--ease)'
      : 'none';

  return (
    <div className={`zoomer ${v.k > 1 ? 'in' : ''}`} ref={box}
      onPointerDown={down} onPointerMove={move} onPointerUp={e => endPointer(e, false)} onPointerCancel={e => endPointer(e, true)}>
      <img ref={img} src={media(file)} alt={title} draggable={v.k === 1}
        style={{ transform: imgTransform, transition: imgTransition }}
        onDragStart={e => { e.preventDefault(); drag.current = null; ghast.dragOut(file); }} />
      {v.k > 1 && (
        <div className="map-tools zoom-tools" onPointerDown={e => e.stopPropagation()}>
          <button onClick={() => zoom(1 / 1.6)} aria-label="Zoom out" title="Zoom out">−</button>
          <button className="pct" onClick={rest} title="Back to the whole picture">{Math.round(v.k * 100)}%</button>
          <button onClick={() => zoom(1.6)} disabled={v.k >= MAX_ZOOM} aria-label="Zoom in" title="Zoom in">+</button>
          <i />
          <button className="fit" onClick={rest}>Fit</button>
        </div>
      )}
    </div>
  );
}
