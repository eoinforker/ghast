import { useEffect, useRef, useState } from 'react';
import { call } from './api';

interface Rect { x: number; y: number; width: number; height: number }

/** Capture mode: the screen, frozen. Drag over what you want. */
export function OverlayView({ token, mode: initial }: { token: string; mode: 'shot' | 'record' }) {
  const [mode, setMode] = useState(initial);
  const [rect, setRect] = useState<Rect | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const modeRef = useRef(mode); modeRef.current = mode;

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') call('overlay:cancel');
      if (e.key === 'Enter') call('overlay:done', token, null, modeRef.current);
      if (e.key === 'r' || e.key === 'R') setMode('record');
      if (e.key === 's' || e.key === 'S') setMode('shot');
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [token]);

  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('.ov-bar')) return;
    start.current = { x: e.clientX, y: e.clientY };
    setRect({ x: e.clientX, y: e.clientY, width: 0, height: 0 });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const s = start.current; if (!s) return;
    setRect({ x: Math.min(s.x, e.clientX), y: Math.min(s.y, e.clientY), width: Math.abs(e.clientX - s.x), height: Math.abs(e.clientY - s.y) });
  };
  const up = () => {
    if (!start.current) return;
    start.current = null;
    if (rect && rect.width >= 6 && rect.height >= 6) call('overlay:done', token, rect, mode); else setRect(null);
  };

  const has = rect && rect.width > 0;
  return (
    <div className={`ov ${mode}`} onPointerDown={down} onPointerMove={move} onPointerUp={up}>
      <img className="ov-shot" src={`ghast-media://shot/${token}`} draggable={false} alt="" />
      <div className="ov-dim" style={has ? { clipPath: `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${rect!.x}px ${rect!.y}px, ${rect!.x}px ${rect!.y + rect!.height}px, ${rect!.x + rect!.width}px ${rect!.y + rect!.height}px, ${rect!.x + rect!.width}px ${rect!.y}px, ${rect!.x}px ${rect!.y}px)` } : undefined} />
      {has && <div className="ov-sel" style={{ left: rect!.x, top: rect!.y, width: rect!.width, height: rect!.height }}><span className="ov-size">{Math.round(rect!.width)} × {Math.round(rect!.height)}</span></div>}
      {!start.current && (
        <div className="ov-bar">
          <div className="seg">
            <button className={mode === 'shot' ? 'on' : ''} onClick={() => setMode('shot')}>Screenshot</button>
            <button className={mode === 'record' ? 'on' : ''} onClick={() => setMode('record')}><i className="dot" />Record</button>
          </div>
          <span className="ov-hint">Drag over an area · <kbd>↵</kbd> whole screen · <kbd>esc</kbd></span>
        </div>
      )}
    </div>
  );
}
