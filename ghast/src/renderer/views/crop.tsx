import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CropRect, HANDLES, Handle, dragCrop, isWhole, nudgeCrop, whole } from '../../core/crop';
import { Entry, displayTitle } from '../../core/types';
import { media } from '../api';

// Cropping a picture on its page. The original is shown whole, the part
// that is kept is lit and the rest dimmed; eight handles and the middle
// can be dragged, the arrows move it (Alt grows it), Enter keeps it and
// Escape leaves it as it was. The cut is made on the computer beside the
// original (src/main/media.ts), so the crop can be changed or taken off.

export function CropStage({ entry, onKeep, onCancel }: { entry: Entry; onKeep: (r: CropRect) => void; onCancel: () => void }) {
  const original = entry.crop?.from ?? entry.imageFile!;
  const stage = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [fit, setFit] = useState({ k: 1, w: 0, h: 0 });
  const [rect, setRect] = useState<CropRect | null>(null);
  const held = useRef<{ handle: Handle; sx: number; sy: number; start: CropRect } | null>(null);

  // The picture's own size, from the original.
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const s = { w: img.naturalWidth, h: img.naturalHeight };
      setSize(s);
      setRect(entry.crop ? { x: entry.crop.x, y: entry.crop.y, w: entry.crop.w, h: entry.crop.h } : whole(s));
    };
    img.src = media(original);
  }, [original]);
  // As large as it fits.
  useLayoutEffect(() => {
    const el = stage.current; if (!el || !size) return;
    const read = () => { const k = Math.min(1, (el.clientWidth - 48) / size.w, (el.clientHeight - 48) / size.h); setFit({ k, w: Math.round(size.w * k), h: Math.round(size.h * k) }); };
    read(); const ro = new ResizeObserver(read); ro.observe(el);
    return () => ro.disconnect();
  }, [size]);
  useEffect(() => { box.current?.focus(); }, [!!rect]);

  const down = (handle: Handle) => (e: React.PointerEvent) => {
    if (e.button !== 0 || !rect) return;
    e.preventDefault(); e.stopPropagation();
    box.current?.setPointerCapture(e.pointerId); box.current?.focus();
    held.current = { handle, sx: e.clientX, sy: e.clientY, start: rect };
  };
  const move = (e: React.PointerEvent) => {
    const h = held.current; if (!h || !size) return;
    setRect(dragCrop(h.start, h.handle, (e.clientX - h.sx) / fit.k, (e.clientY - h.sy) / fit.k, size));
  };
  const up = () => { held.current = null; };
  const key = (e: React.KeyboardEvent) => {
    if (!rect || !size) return;
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onKeep(rect); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); return; }
    const next = nudgeCrop(rect, e.key, { shift: e.shiftKey, alt: e.altKey }, size);
    if (next) { e.preventDefault(); e.stopPropagation(); setRect(next); }
  };

  const r = rect && { left: rect.x * fit.k, top: rect.y * fit.k, width: rect.w * fit.k, height: rect.h * fit.k };
  return (
    <div className="cropper">
      <div className="cropper-stage" ref={stage}>
        {size && r && (
          <div className="cropper-box" ref={box} style={{ width: fit.w, height: fit.h }} tabIndex={0} role="application"
            aria-label={`Cropping ${displayTitle(entry)}. Arrows move the crop, Alt and the arrows change its size, Enter keeps it, Escape leaves it.`}
            onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
            <img src={media(original)} alt="" draggable={false} />
            {/* What is cut away is dimmed inside the picture's edge; the handles may stand over it. */}
            <div className="cropper-dim"><i style={r} /></div>
            <div className="cropper-keep" style={r} onPointerDown={down('move')}>
              <i className="third v1" /><i className="third v2" /><i className="third h1" /><i className="third h2" />
              {HANDLES.map(h => <span key={h} className={`cropper-h ${h}`} onPointerDown={down(h)} />)}
            </div>
          </div>
        )}
      </div>
      <div className="cropper-bar">
        <span className="mono">{rect ? `${rect.w} × ${rect.h}` : ''}{size && rect && !isWhole(rect, size) ? <em> of {size.w} × {size.h}</em> : null}</span>
        <button className="btn quiet" disabled={!size || !rect || isWhole(rect, size)} onClick={() => size && setRect(whole(size))}>Whole picture</button>
        <button className="btn quiet" onClick={onCancel}>Cancel</button>
        <button className="btn primary" disabled={!rect} onClick={() => rect && onKeep(rect)}>Crop <kbd>↵</kbd></button>
      </div>
    </div>
  );
}
