// Looking closely at one picture: zoom about the pointer, pan, and never
// lose the picture off the edge. `x` and `y` are how far the picture's
// centre sits from the centre of the stage, in screen pixels.

export interface Look { k: number; x: number; y: number }
export interface Size { w: number; h: number }
export const MAX_ZOOM = 8;
export const REST: Look = { k: 1, x: 0, y: 0 };

/** Keeps the picture over the stage: centred while it fits, edge to edge once it is larger. */
export function clamp(v: Look, picture: Size, stage: Size): Look {
  const k = Math.min(MAX_ZOOM, Math.max(1, v.k));
  if (k === 1) return REST;
  const mx = Math.max(0, (picture.w * k - stage.w) / 2), my = Math.max(0, (picture.h * k - stage.h) / 2);
  return { k, x: Math.min(mx, Math.max(-mx, v.x)), y: Math.min(my, Math.max(-my, v.y)) };
}

/** Zooms by `factor`, holding still the point under the pointer (`px`, `py` from the stage's centre). */
export function zoomAt(v: Look, px: number, py: number, factor: number, picture: Size, stage: Size): Look {
  const k = Math.min(MAX_ZOOM, Math.max(1, v.k * factor));
  const ux = (px - v.x) / v.k, uy = (py - v.y) / v.k;
  return clamp({ k, x: px - ux * k, y: py - uy * k }, picture, stage);
}

export const pan = (v: Look, dx: number, dy: number, picture: Size, stage: Size): Look => clamp({ ...v, x: v.x + dx, y: v.y + dy }, picture, stage);
