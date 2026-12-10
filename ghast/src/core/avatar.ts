// A person's ghost: the same silhouette as the mark, made theirs by their
// handle and by nothing else. The handle picks a tint from the brand's own
// colours, how the eyes are, and one small mark. How much has been kept adds
// a little ground under it, then a few things growing there. Nothing here
// is random and nothing is stored: the same handle draws the same ghost on
// every computer and on the web page.

/** The ghost's body, as in src/renderer/ghost.tsx. */
export const GHOST_BODY = 'M24 62C24 32 40 14 60 14s36 18 36 48v38c0 6-6 7-10 2l-6-7c-2-2.5-6-2.5-8 0l-6 7c-3 3.5-9 3.5-12 0l-6-7c-2-2.5-6-2.5-8 0l-6 7c-4 5-10 4-10-2Z';

/** A tile and the ghost on it. Every colour is one the brand already has: paper, ink, the rail, the two greens, and the studio's quiet swatches. */
export interface Tint { id: string; bg: string; body: string }
export const TINTS: Tint[] = [
  { id: 'paper', bg: '#f5f3ee', body: '#16171b' },
  { id: 'night', bg: '#121317', body: '#fcfbf9' },
  { id: 'sage', bg: '#dce7df', body: '#0c7a57' },
  { id: 'light', bg: '#121317', body: '#3ddba4' },
  { id: 'clay', bg: '#ecdccf', body: '#16171b' },
  { id: 'sky', bg: '#dbe4ec', body: '#16171b' },
  { id: 'linen', bg: '#efece5', body: '#0c7a57' },
  { id: 'stone', bg: '#dddbd6', body: '#121317' },
  { id: 'moss', bg: '#1b2923', body: '#3ddba4' },
  { id: 'ember', bg: '#30251f', body: '#ecdccf' },
  { id: 'dusk', bg: '#1b2531', body: '#dbe4ec' },
  { id: 'chalk', bg: '#2b2c32', body: '#efece5' },
];
export const EYES = ['open', 'left', 'right', 'smile', 'wink'] as const;
export type Eyes = typeof EYES[number];
export const MARKS = ['dot', 'freckles', 'star', 'brow', 'ring', 'stitch'] as const;
export type MarkKind = typeof MARKS[number];

/** How much has been kept, as steps: each one adds a little to the ground the ghost stands on. They only ever go up with the archive. */
export const GROWTH = [1, 10, 50, 150, 400, 1000];
export const growth = (kept: number) => { const n = Number.isFinite(kept) ? kept : 0; return GROWTH.filter(t => n >= t).length; };

export type Shape =
  | { t: 'path'; d: string; fill?: string; stroke?: string; w?: number }
  | { t: 'ellipse'; cx: number; cy: number; rx: number; ry: number; fill: string };
export interface AvatarSpec {
  tint: Tint; eyes: Eyes; mark: MarkKind; side: -1 | 1; level: number;
  /** Drawn in the ghost's own coordinates (the mark's 120 box), inside `fit`. */
  ghost: Shape[];
  /** Drawn on the 120 by 120 tile, behind and beside the ghost. */
  around: Shape[];
  /** How the ghost's own coordinates sit on the tile. */
  fit: string;
}

/** A handle as a number: FNV-1a, so one letter's difference moves everything. Case never matters; a handle has none. */
export function seedOf(handle: string): number {
  let h = 0x811c9dc5;
  for (const ch of String(handle ?? '').trim().toLowerCase()) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
/** A stream of numbers from 0 up to 1 that is the same every time for the same seed. */
function stream(seed: number): () => number {
  let s = seed || 0x9e3779b9;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 0x100000000; };
}
const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The ghost that belongs to a handle. With no handle (nobody is signed in) it is the plain ghost on paper, with no
 * mark: the tint and the mark come with a handle. `kept` is how many blocks its person has kept.
 */
export function avatarOf(handle: string, kept = 0): AvatarSpec {
  const named = !!String(handle ?? '').trim();
  const next = stream(seedOf(handle)), pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length) % list.length];
  const tint = named ? pick(TINTS) : TINTS[0], eyes: Eyes = named ? pick(EYES) : 'open', mark = pick(MARKS), side: -1 | 1 = next() < 0.5 ? -1 : 1;
  const level = growth(kept), cut = tint.bg;
  const ghost: Shape[] = [{ t: 'path', d: GHOST_BODY, fill: tint.body }];
  const line = (d: string, w = 5.5): Shape => ({ t: 'path', d, stroke: cut, w });
  const open = (x: number, dx = 0, dy = 0): Shape => ({ t: 'ellipse', cx: x + dx, cy: 54 + dy, rx: 8, ry: 10, fill: cut });
  const arc = (x: number) => line(`M${x - 8} 58q8-11 16 0`);
  if (eyes === 'open') ghost.push(open(46), open(74));
  else if (eyes === 'left') ghost.push(open(46, -4, -2), open(74, -4, -2));
  else if (eyes === 'right') ghost.push(open(46, 4, -2), open(74, 4, -2));
  else if (eyes === 'smile') ghost.push(arc(46), arc(74));
  else ghost.push(open(46), arc(74));
  if (named) {
    // One small mark, cut out of the body like the eyes: on a cheek, the brow, the forehead or low on one side.
    // Never under the eyes in the middle, where it would read as a mouth: the ghost has none.
    const x = 60 + side * 22, low = 60 + side * 17;
    if (mark === 'dot') ghost.push({ t: 'ellipse', cx: x, cy: 74, rx: 3.4, ry: 3.4, fill: cut });
    else if (mark === 'freckles') for (const [dx, dy] of [[-3, 0], [3, -2], [1, 5]]) ghost.push({ t: 'ellipse', cx: x + dx, cy: 74 + dy, rx: 1.9, ry: 1.9, fill: cut });
    else if (mark === 'star') ghost.push({ t: 'path', d: `M${60 + side * 14} 23l1.8 4.2 4.2 1.8-4.2 1.8-1.8 4.2-1.8-4.2-4.2-1.8 4.2-1.8Z`, fill: cut });
    else if (mark === 'brow') ghost.push(line(`M${60 + side * 14 - 7} ${side < 0 ? 37 : 39}l14 ${side < 0 ? 2 : -2}`, 3.6));
    else if (mark === 'ring') ghost.push(line(`M${low - 4} 88a4 4 0 1 0 8 0a4 4 0 1 0-8 0Z`, 2.6));
    else ghost.push(line(`M${low - 5} 85h10M${low - 5} 91h10`, 2.8));
  }

  // The ground and what grows on it. Where things stand is the handle's; how many there are is the archive's.
  const around: Shape[] = [], ink = tint.body, at = [next(), next(), next(), next(), next(), next()];
  const GROUND = 97, stroke = (d: string, w = 2): Shape => ({ t: 'path', d, stroke: ink, w });
  /** A leaf from a point on a stem, up and out to one side. */
  const leaf = (x: number, y: number, dir: -1 | 1, s = 6): Shape => ({ t: 'path', d: `M${r1(x)} ${r1(y)}c${r1(dir * s * 0.55)} ${r1(-s * 0.1)} ${r1(dir * s)} ${r1(-s * 0.5)} ${r1(dir * s)} ${r1(-s)}c${r1(-dir * s * 0.55)} ${r1(s * 0.1)} ${r1(-dir * s)} ${r1(s * 0.5)} ${r1(-dir * s)} ${r1(s)}Z`, fill: ink });
  const stem = (x: number, h: number) => around.push(stroke(`M${r1(x)} ${GROUND}v${r1(-h)}`));
  const near = side < 0 ? 22 + at[0] * 4 : 98 - at[0] * 4, far = side < 0 ? 98 - at[1] * 4 : 22 + at[1] * 4, inward: -1 | 1 = side < 0 ? 1 : -1;
  if (level >= 1) around.push(stroke(`M20 ${GROUND}h80`, 1.6));
  // A seedling: a short stem and two leaves.
  if (level >= 2) { stem(near, 6); around.push(leaf(near, GROUND - 5, 1, 5.5), leaf(near, GROUND - 5, -1, 5.5)); }
  // A second, a little taller, on the other side, and a blade of grass beside the first.
  if (level >= 3) { stem(far, 9); around.push(leaf(far, GROUND - 8, 1, 6), leaf(far, GROUND - 8, -1, 6), stroke(`M${r1(near + inward * 7)} ${GROUND}q${inward * 1.5} -4 ${inward * 3.5} -7`)); }
  // Something that has had a season: a taller stem with leaves up it.
  if (level >= 4) { const x = far - inward * 6; stem(x, 21); around.push(leaf(x, GROUND - 7, 1, 5), leaf(x, GROUND - 12, -1, 5), leaf(x, GROUND - 19, 1, 4.5), leaf(x, GROUND - 19, -1, 4.5)); }
  // A flower.
  if (level >= 5) { const x = near + inward * 6.5; stem(x, 15); around.push({ t: 'ellipse', cx: r1(x), cy: GROUND - 18, rx: 3.6, ry: 3.6, fill: ink }, leaf(x, GROUND - 6, inward, 5.5)); }
  // And, in the end, a few lights in the air.
  if (level >= 6) for (const [i, [x, y]] of ([[17 + at[2] * 9, 24 + at[3] * 10], [97 + at[4] * 7, 30 + at[5] * 12], [20 + at[5] * 7, 54 + at[2] * 8]] as const).entries()) around.push({ t: 'ellipse', cx: r1(x), cy: r1(y), rx: i ? 1.6 : 2.2, ry: i ? 1.6 : 2.2, fill: ink });
  return { tint, eyes, mark, side, level, ghost, around, fit: 'translate(60 56) scale(.64) translate(-60 -60)' };
}

const shapeSVG = (s: Shape) => s.t === 'ellipse' ? `<ellipse cx="${s.cx}" cy="${s.cy}" rx="${s.rx}" ry="${s.ry}" fill="${s.fill}"/>`
  : `<path d="${s.d}" fill="${s.fill ?? 'none'}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.w ?? 2}" stroke-linecap="round" stroke-linejoin="round"` : ''}/>`;

/** Refined minimalist color-field composition for a person's public page (never a ghost silhouette; no handle text enters the SVG). */
export function avatarSVG(handle: string, kept = 0, size = 96, cls = 'avatar'): string {
  const a = avatarOf(handle, kept);
  const c = a.tint.body;
  const variant = (EYES.indexOf(a.eyes) * 3 + MARKS.indexOf(a.mark)) % 6;
  const flip = a.side < 0 ? ' transform="translate(120 0) scale(-1 1)"' : '';
  let comp = '';
  if (variant === 0) {
    // Soft overlapping Swiss circles (quiet monochrome depth)
    comp = `<circle cx="46" cy="54" r="34" fill="${c}" opacity=".14"/><circle cx="78" cy="70" r="24" fill="${c}" opacity=".85"/>`;
  } else if (variant === 1) {
    // Diagonal architectural half-plane + crisp horizon dot
    comp = `<path d="M0 120 120 26V120Z" fill="${c}" opacity=".12"/><circle cx="42" cy="44" r="18" fill="${c}" opacity=".86"/>`;
  } else if (variant === 2) {
    // Asymmetric editorial grid blocks (Mondrian-inspired proportion)
    comp = `<rect x="0" y="0" width="66" height="72" fill="${c}" opacity=".12"/><rect x="66" y="72" width="54" height="48" fill="${c}" opacity=".86"/>`;
  } else if (variant === 3) {
    // Quiet architectural arch shadow + off-center sphere
    comp = `<path d="M22 120V64a38 38 0 0 1 76 0v56Z" fill="${c}" opacity=".14"/><circle cx="74" cy="48" r="14" fill="${c}" opacity=".86"/>`;
  } else if (variant === 4) {
    // Layered vertical bands
    comp = `<rect x="0" y="0" width="44" height="120" fill="${c}" opacity=".12"/><rect x="44" y="0" width="32" height="120" fill="${c}" opacity=".24"/><circle cx="88" cy="60" r="16" fill="${c}" opacity=".86"/>`;
  } else {
    // Minimalist quarter-circle light plane
    comp = `<path d="M0 0h92A92 92 0 0 1 0 92Z" fill="${c}" opacity=".14"/><circle cx="78" cy="78" r="18" fill="${c}" opacity=".86"/>`;
  }
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 120 120" aria-hidden="true"><rect width="120" height="120" fill="${a.tint.bg}"/><g${flip}>${comp}</g>${a.around.length ? `<g opacity=".45">${a.around.map(shapeSVG).join('')}</g>` : ''}</svg>`;
}
