// Cropping a picture without losing it. The original file is never
// changed: the cut-down picture is written beside it, the block shows that
// one, and remembers the rectangle and the original's name (`crop`), so the
// crop can be changed or taken off again. This file is the arithmetic of
// the rectangle; the window draws it (src/renderer/views/crop.tsx).

export interface Size { w: number; h: number }
/** A rectangle in the original picture's own pixels. */
export interface CropRect { x: number; y: number; w: number; h: number }
/** What a cropped block keeps: the rectangle, and the file it was cut from. */
export interface Crop extends CropRect { from: string }

/** The smallest a crop may be on a side: still a picture, and still something to take hold of. */
export const MIN_CROP = 16;
export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw' | 'move';
export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

const least = (size: Size) => ({ w: Math.min(MIN_CROP, size.w), h: Math.min(MIN_CROP, size.h) });

/** Whatever was stored or dragged, as whole pixels inside the picture. */
export function cropRect(raw: unknown, size: Size): CropRect {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<CropRect>, m = least(size);
  const n = (v: unknown, d: number) => typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : d;
  const w = Math.min(size.w, Math.max(m.w, n(r.w, size.w))), h = Math.min(size.h, Math.max(m.h, n(r.h, size.h)));
  return { x: Math.min(size.w - w, Math.max(0, n(r.x, 0))), y: Math.min(size.h - h, Math.max(0, n(r.y, 0))), w, h };
}

/** The whole picture: no crop at all. */
export const whole = (size: Size): CropRect => ({ x: 0, y: 0, w: size.w, h: size.h });
export const isWhole = (r: CropRect, size: Size) => r.x <= 0 && r.y <= 0 && r.w >= size.w && r.h >= size.h;

/**
 * A handle dragged by (dx, dy) of the picture's pixels, from where the
 * rectangle was when the drag began. An edge stops at the picture's edge
 * and short of the edge opposite; dragging the middle moves it whole.
 */
export function dragCrop(start: CropRect, handle: Handle, dx: number, dy: number, size: Size): CropRect {
  const m = least(size);
  if (handle === 'move') return cropRect({ ...start, x: start.x + dx, y: start.y + dy }, size);
  let x0 = start.x, y0 = start.y, x1 = start.x + start.w, y1 = start.y + start.h;
  if (handle.includes('w')) x0 = Math.min(Math.max(0, x0 + dx), x1 - m.w);
  if (handle.includes('e')) x1 = Math.max(Math.min(size.w, x1 + dx), x0 + m.w);
  if (handle.includes('n')) y0 = Math.min(Math.max(0, y0 + dy), y1 - m.h);
  if (handle.includes('s')) y1 = Math.max(Math.min(size.h, y1 + dy), y0 + m.h);
  return cropRect({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, size);
}

/** What an arrow does: moves the rectangle a pixel (ten with Shift), or with Alt held moves its right and bottom edges. Null for any other key. */
export function nudgeCrop(r: CropRect, key: string, o: { shift?: boolean; alt?: boolean }, size: Size): CropRect | null {
  const by = o.shift ? 10 : 1;
  const d = key === 'ArrowLeft' ? [-by, 0] : key === 'ArrowRight' ? [by, 0] : key === 'ArrowUp' ? [0, -by] : key === 'ArrowDown' ? [0, by] : null;
  return d ? dragCrop(r, o.alt ? 'se' : 'move', d[0], d[1], size) : null;
}

/** A crop as it arrives from anywhere but this window: a rectangle of plain numbers and a file's bare name, or nothing. */
export function cropOf(raw: unknown): Crop | undefined {
  const r = raw as Partial<Crop> | null;
  if (!r || typeof r !== 'object' || typeof r.from !== 'string' || !/^[^/\\]+\.[a-z0-9]+$/i.test(r.from) || r.from.startsWith('.')) return undefined;
  if (![r.x, r.y, r.w, r.h].every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0) || !(r.w! > 0 && r.h! > 0)) return undefined;
  return { x: Math.round(r.x!), y: Math.round(r.y!), w: Math.round(r.w!), h: Math.round(r.h!), from: r.from };
}
