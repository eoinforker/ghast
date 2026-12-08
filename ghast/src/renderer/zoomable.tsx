import { useEffect, useRef, useState } from 'react';
import { Look, MAX_ZOOM, REST, clamp, pan, zoomAt } from '../core/zoom';
import { call, ghast, media } from './api';
import { layered } from './dialog';

/**
 * One picture, looked at closely. Pinch, or scroll with Ctrl/⌘ held, zooms
 * about the pointer up to eight times; once in, scrolling and dragging
 * pan. A click goes in and comes back. At rest the picture can be dragged
 * out of the window as a file. Ctrl/⌘S saves a copy, Ctrl/⌘C copies it.
 */
export function Zoomable({ file, title, toast }: { file: string; title: string; toast: (t: string) => void }) {
  const box = useRef<HTMLDivElement>(null), img = useRef<HTMLImageElement>(null);
  const [v, setV] = useState<Look>(REST);
  const [smooth, setSmooth] = useState(false);
  const at = useRef(v); at.current = v;
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const sizes = () => ({ pic: { w: img.current?.offsetWidth ?? 1, h: img.current?.offsetHeight ?? 1 }, stage: { w: box.current?.clientWidth ?? 1, h: box.current?.clientHeight ?? 1 } });
  const centre = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - (r.left + r.width / 2), y: e.clientY - (r.top + r.height / 2) }; };
  const zoom = (factor: number, p = { x: 0, y: 0 }, animate = true) => { const s = sizes(); setSmooth(animate); setV(zoomAt(at.current, p.x, p.y, factor, s.pic, s.stage)); };
  const rest = () => { setSmooth(true); setV(REST); };
  const save = async () => { const to = await call<string | null>('saveImage', file, title); if (to) toast('Picture saved'); };
  const copy = () => { call('copyImage', file); toast('Picture copied'); };

  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      const s = sizes();
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); const p = centre(e); setSmooth(false); setV(cur => zoomAt(cur, p.x, p.y, Math.exp(-Math.max(-30, Math.min(30, e.deltaY)) * 0.01), s.pic, s.stage)); }
      else if (at.current.k > 1) { e.preventDefault(); setSmooth(false); setV(cur => pan(cur, -e.deltaX, -e.deltaY, s.pic, s.stage)); }
    };
    el.addEventListener('wheel', wheel, { passive: false });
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
    return () => { el.removeEventListener('wheel', wheel); window.removeEventListener('keydown', key, true); document.removeEventListener('copy', onCopy); window.removeEventListener('resize', resize); };
  }, [file]);

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    if (v.k > 1) { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || v.k <= 1) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    const s = sizes(); setSmooth(false);
    setV(cur => pan(cur, e.clientX - d.x, e.clientY - d.y, s.pic, s.stage));
    drag.current = { x: e.clientX, y: e.clientY, moved: true };
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null;
    if (!d || d.moved || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;
    if (v.k > 1) rest(); else zoom(2.5, centre(e));
  };

  return (
    <div className={`zoomer ${v.k > 1 ? 'in' : ''}`} ref={box}>
      <img ref={img} src={media(file)} alt={title} draggable={v.k === 1}
        style={{ transform: v.k > 1 ? `translate(${v.x}px, ${v.y}px) scale(${v.k})` : undefined, transition: smooth ? 'transform var(--t-gentle) var(--ease)' : 'none' }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }}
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
