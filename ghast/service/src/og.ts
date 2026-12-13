// The picture a process link unfurls as (Open Graph, 1200 × 630): the
// project's cover, its handle and title, and its trail as a row of marks,
// filled where Ghast verified the step. Drawn here, pixel by pixel, into a
// PNG, so the service needs no image library: a cover is one flat colour
// (src/core/cover.ts chooses it, and the ink that reads on it), words are set
// in a small bitmap face, and the PNG is compressed with the platform's own deflate.

import { coverOf, parseHex, RGB } from '../../src/core/cover';
import type { Process } from './process';

const W = 1200, H = 630;

// A 5 × 7 face: each glyph is seven rows of five bits, most significant on the left.
const FACE: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17], Y: [17, 17, 10, 4, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],
  0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31], 3: [30, 1, 1, 14, 1, 1, 30], 4: [2, 6, 10, 18, 31, 2, 2],
  5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
  ' ': [0, 0, 0, 0, 0, 0, 0], '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 12, 4, 8], ':': [0, 12, 12, 0, 12, 12, 0], '·': [0, 0, 0, 12, 12, 0, 0],
  '-': [0, 0, 0, 31, 0, 0, 0], '/': [1, 1, 2, 4, 8, 16, 16], '@': [14, 17, 23, 21, 23, 16, 15], '&': [12, 18, 20, 8, 21, 18, 13], "'": [4, 4, 8, 0, 0, 0, 0],
  '!': [4, 4, 4, 4, 4, 0, 4], '?': [14, 17, 1, 2, 4, 0, 4], '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8], '+': [0, 4, 4, 31, 4, 4, 0], '#': [10, 10, 31, 10, 31, 10, 10],
};
/** Words as the face can set them: capitals, digits and a little punctuation. Letters with marks lose them; what can't be set is left out. */
export const faceText = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').toUpperCase().split('').filter(c => c in FACE).join('').replace(/\s+/g, ' ').trim();

class Canvas {
  readonly px = new Uint8Array(W * H * 3);
  set(x: number, y: number, c: RGB, a = 1) {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 3;
    for (let k = 0; k < 3; k++) this.px[i + k] = Math.round(this.px[i + k] * (1 - a) + c[k] * a);
  }
  rect(x: number, y: number, w: number, h: number, c: RGB, a = 1) { for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) for (let i = Math.max(0, x); i < Math.min(W, x + w); i++) this.set(i, j, c, a); }
  /** A filled circle, its edge smoothed over a pixel. */
  disc(cx: number, cy: number, r: number, c: RGB, a = 1) {
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      const d = Math.hypot(x + .5 - cx, y + .5 - cy), cover = Math.max(0, Math.min(1, r - d + .5));
      if (cover > 0) this.set(x, y, c, a * cover);
    }
  }
  ring(cx: number, cy: number, r: number, w: number, c: RGB) {
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      const d = Math.abs(Math.hypot(x + .5 - cx, y + .5 - cy) - (r - w / 2)), cover = Math.max(0, Math.min(1, w / 2 - d + .5));
      if (cover > 0) this.set(x, y, c, cover);
    }
  }
  diamond(cx: number, cy: number, r: number, c: RGB) {
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      const d = Math.abs(x + .5 - cx) + Math.abs(y + .5 - cy), cover = Math.max(0, Math.min(1, r - d + .5));
      if (cover > 0) this.set(x, y, c, cover);
    }
  }
  /** A rounded rectangle with anti-aliased corners. */
  roundedRect(x: number, y: number, w: number, h: number, r: number, c: RGB, a = 1) {
    const rad = Math.max(0, Math.min(r, w / 2, h / 2));
    const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(W, Math.ceil(x + w)), y1 = Math.min(H, Math.ceil(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const cx = px + 0.5, cy = py + 0.5;
        let dx = 0, dy = 0;
        if (cx < x + rad) dx = x + rad - cx;
        else if (cx > x + w - rad) dx = cx - (x + w - rad);
        if (cy < y + rad) dy = y + rad - cy;
        else if (cy > y + h - rad) dy = cy - (y + h - rad);
        if (dx === 0 || dy === 0) {
          this.set(px, py, c, a);
        } else {
          const d = Math.hypot(dx, dy);
          const cover = Math.max(0, Math.min(1, rad - d + 0.5));
          if (cover > 0) this.set(px, py, c, a * cover);
        }
      }
    }
  }
  /** Draws the Ghast ghost silhouette + two eyes cleanly at (x, y) inside a size x size box. */
  ghost(x: number, y: number, size: number, fg: RGB, bg: RGB) {
    const cx = x + size * 0.5;
    const headR = size * 0.36;
    const headCy = y + size * 0.42;
    this.disc(cx, headCy, headR, fg);
    this.rect(Math.round(cx - headR), Math.round(headCy), Math.round(headR * 2), Math.round(size * 0.38), fg);
    // Scalloped hem: three rounded lobes along the foot.
    const lobeR = headR / 3;
    const lobeY = headCy + size * 0.38;
    for (let k = -1; k <= 1; k++) this.disc(cx + k * lobeR * 2, lobeY, lobeR, fg);
    // Two calm upright eyes punched out in background colour.
    const eyeRx = Math.max(2, size * 0.068);
    const eyeCy = headCy + size * 0.02;
    for (const side of [-1, 1]) {
      const ex = cx + side * size * 0.135;
      this.disc(ex, eyeCy - eyeRx * 0.3, eyeRx, bg);
      this.disc(ex, eyeCy + eyeRx * 0.3, eyeRx, bg);
    }
  }
  /** Sets words in the bitmap face, `scale` pixels to a dot. Returns how wide they were. */
  text(x: number, y: number, words: string, scale: number, c: RGB, a = 1): number {
    let at = x;
    for (const ch of words) {
      const g = FACE[ch];
      if (!g) continue;
      for (let row = 0; row < 7; row++) for (let col = 0; col < 5; col++) if (g[row] & (16 >> col)) this.rect(at + col * scale, y + row * scale, scale, scale, c, a);
      at += 6 * scale;
    }
    return at - x - scale;
  }
  /** Draws a pill with centered text and returns its total width. */
  pill(x: number, y: number, label: string, scale: number, bg: RGB, fg: RGB, padX = 24, padY = 14): number {
    const tw = width(label, scale);
    const th = 7 * scale;
    const pw = tw + padX * 2;
    const ph = th + padY * 2;
    this.roundedRect(x, y, pw, ph, ph / 2, bg);
    this.text(Math.round(x + padX), Math.round(y + padY), label, scale, fg);
    return pw;
  }
}
const width = (words: string, scale: number) => Math.max(0, words.length * 6 * scale - scale);
/** Words broken into lines of at most `most` characters, at spaces where there are any. */
function lines(words: string, most: number, max: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of words.split(' ')) {
    const next = line ? `${line} ${w}` : w;
    if (next.length <= most) { line = next; continue; }
    if (line) out.push(line);
    line = w.length > most ? w.slice(0, most) : w;
    if (out.length === max) break;
  }
  if (line && out.length < max) out.push(line);
  if (out.length === max && words.length > out.join(' ').length) out[max - 1] = out[max - 1].slice(0, most - 3).trimEnd() + '...';
  return out;
}

// PNG: a signature, then chunks, each with its length, type, data and CRC-32.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(parts: Uint8Array[]): number { let c = 0xffffffff; for (const p of parts) for (const b of p) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type: string, data: Uint8Array): Uint8Array {
  const t = new TextEncoder().encode(type), out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length); out.set(t, 4); out.set(data, 8); v.setUint32(8 + data.length, crc32([t, data]));
  return out;
}
async function deflate(raw: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate');
  const done = new Response(cs.readable).arrayBuffer();
  const w = cs.writable.getWriter(); await w.write(raw as BufferSource); await w.close();
  return new Uint8Array(await done);
}
export async function png(px: Uint8Array, w = W, h = H): Promise<Uint8Array> {
  const raw = new Uint8Array((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; raw.set(px.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1); }
  const head = new Uint8Array(13), v = new DataView(head.buffer);
  v.setUint32(0, w); v.setUint32(4, h); head[8] = 8; head[9] = 2; head[10] = 0; head[11] = 0; head[12] = 0;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', await deflate(raw)), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// Warm Paper + Studio Ink + Signal Green palette for Ghast OG cards.
const PAPER: RGB = [251, 251, 249];     // #FBFBF9
const RAISED: RGB = [244, 244, 241];    // #F4F4F1
const INK: RGB = [18, 18, 18];          // #121212
const INK_MUTED: RGB = [104, 102, 97];  // #686661
const LINE: RGB = [226, 224, 218];      // #E2E0DA
const ACCENT: RGB = [12, 122, 87];      // #0C7A57
const WHITE: RGB = [255, 255, 255];

const blend = (a: RGB, b: RGB, t: number): RGB => [
  Math.round(a[0] * (1 - t) + b[0] * t),
  Math.round(a[1] * (1 - t) + b[1] * t),
  Math.round(a[2] * (1 - t) + b[2] * t),
];

function drawGalleryTriptych(cv: Canvas, x: number, y: number, w: number, h: number, seed: string) {
  const c0 = parseHex(coverOf({ seed }).fill);
  const c1 = parseHex(coverOf({ seed: `${seed}:b` }).fill);
  const c2 = parseHex(coverOf({ seed: `${seed}:c` }).fill);
  const gap = 8;
  const leftW = Math.round((w - gap) * 0.58);
  const rightW = w - gap - leftW;
  const rightH = Math.round((h - gap) * 0.5);
  // Subtle mat frame
  cv.roundedRect(x - 10, y - 10, w + 20, h + 20, 22, RAISED);
  // 60/40 asymmetrical gallery triptych
  cv.roundedRect(x, y, leftW, h, 14, c0);
  cv.roundedRect(x + leftW + gap, y, rightW, rightH, 14, blend(c1, PAPER, 0.16));
  cv.roundedRect(x + leftW + gap, y + rightH + gap, rightW, h - rightH - gap, 14, blend(c2, PAPER, 0.24));
  // Subtle geometric editorial accents inside the plates
  cv.disc(x + leftW * 0.5, y + h * 0.52, Math.min(leftW, h) * 0.22, PAPER, 0.22);
  cv.roundedRect(x + leftW + gap + 22, y + 22, Math.max(24, rightW - 44), Math.max(12, Math.round(rightH * 0.22)), 6, PAPER, 0.32);
  cv.disc(x + leftW + gap + rightW * 0.5, y + rightH + gap + (h - rightH - gap) * 0.5, Math.min(rightW, rightH) * 0.24, INK, 0.12);
}

function drawPaperBase(cv: Canvas) {
  cv.rect(0, 0, W, H, PAPER);
  // Subtle architectural corner framing inset on Warm Paper
  cv.rect(40, 40, W - 80, 1, LINE);
  cv.rect(40, H - 41, W - 80, 1, LINE);
}

function plural(n: number, one: string): string {
  return `${n} ${one}${n === 1 ? '' : 'S'}`;
}

export interface OgRoomInput {
  handle: string;
  name: string;
  slug: string;
  title: string;
  note?: string;
  count: number;
  what?: string;
  covers?: string[];
}

export interface OgProfileInput {
  handle: string;
  name: string;
  bio?: string;
  roomCount: number;
  rooms?: { title: string; slug: string; count?: number }[];
  place?: string;
}

export interface OgJoinInput {
  token?: string;
  valid?: boolean;
  already?: boolean;
  isOwner?: boolean;
  room: {
    id?: string;
    handle: string;
    name: string;
    slug: string;
    title: string;
    note?: string;
    count: number;
    covers?: string[];
    collaboratorCount?: number;
    ownerPicture?: string;
  };
}

/** Dynamic 1200x630 Warm Paper OG card for a public or collaborative collection. */
export async function roomOgPNG(r: OgRoomInput, collaborators?: { handle: string; name: string }[]): Promise<Uint8Array> {
  const cv = new Canvas();
  drawPaperBase(cv);

  // Top brand row: Ghast ghost mark + wordmark + collection label
  cv.ghost(72, 68, 44, INK, PAPER);
  cv.text(128, 79, faceText('GHAST'), 4, INK);

  const others = (collaborators ?? []).filter(c => c.handle && c.handle !== r.handle);
  const badgeText = faceText(others.length ? 'COLLABORATIVE COLLECTION' : r.what === 'project' ? 'PUBLIC GARDEN' : 'PUBLIC COLLECTION');
  cv.pill(288, 66, badgeText, 3, RAISED, INK_MUTED, 18, 12);

  // Right-side 60/40 gallery palette triptych
  drawGalleryTriptych(cv, 780, 118, 348, 394, `${r.handle}/${r.slug}`);

  // Left editorial column: title, note, and attribution
  const titleLines = lines(faceText(r.title) || 'COLLECTION', 17, 2);
  titleLines.forEach((l, i) => cv.text(72, 166 + i * 82, l, 9, INK));

  let cursorY = 166 + titleLines.length * 82 + 18;
  const noteText = faceText(r.note ?? '');
  if (noteText) {
    const noteLines = lines(noteText, 36, 2);
    noteLines.forEach((l, i) => cv.text(72, cursorY + i * 34, l, 3, INK_MUTED));
    cursorY += noteLines.length * 34 + 22;
  }

  // Attribution: @owner + collaborators
  const collabNames = others.slice(0, 2).map(c => `@${c.handle}`);
  const extra = others.length > 2 ? ` +${others.length - 2}` : '';
  const byLine = faceText(others.length ? `BY @${r.handle} WITH ${collabNames.join(', ')}${extra}` : `CURATED BY @${r.handle}`);
  cv.text(72, Math.min(cursorY + 6, 446), byLine, 3, INK, 0.84);

  // Footer pills: item count + Signal Green collector badge
  const itemsLabel = faceText(plural(r.count, 'ITEM'));
  const w1 = cv.pill(72, 514, itemsLabel, 3, INK, PAPER, 22, 14);
  if (others.length) {
    cv.pill(72 + w1 + 14, 514, faceText(plural(others.length + 1, 'COLLECTOR')), 3, ACCENT, WHITE, 22, 14);
  } else {
    cv.pill(72 + w1 + 14, 514, faceText(`@${r.handle}`), 3, RAISED, INK, 22, 14);
  }

  return png(cv.px);
}

/** Dynamic 1200x630 Warm Paper OG card for a public profile. */
export async function profileOgPNG(p: OgProfileInput): Promise<Uint8Array> {
  const cv = new Canvas();
  drawPaperBase(cv);

  // Top brand row
  cv.ghost(72, 68, 44, INK, PAPER);
  cv.text(128, 79, faceText('GHAST'), 4, INK);
  const place = faceText(p.place ?? '');
  const headerTag = faceText(place ? `@${p.handle} · ${place}` : `@${p.handle}`);
  cv.pill(288, 66, headerTag, 3, RAISED, INK_MUTED, 18, 12);

  // Right-side editorial monogram disc + collection palette strip
  const discCx = 954, discCy = 264, discR = 118;
  cv.disc(discCx, discCy, discR + 10, RAISED);
  const accent = parseHex(coverOf({ seed: `@${p.handle}` }).fill);
  cv.disc(discCx, discCy, discR, accent);
  const parts = (p.name || p.handle || 'G').trim().split(/\s+/).filter(Boolean);
  const rawInit = parts.length >= 2 ? `${parts[0][0] ?? ''}${parts[1][0] ?? ''}` : (parts[0]?.[0] ?? 'G');
  const init = faceText(rawInit) || 'G';
  const initScale = init.length > 1 ? 11 : 13;
  const iw = width(init, initScale);
  const initInk = parseHex(coverOf({ seed: `@${p.handle}` }).ink);
  cv.text(Math.round(discCx - iw / 2), Math.round(discCy - (7 * initScale) / 2), init, initScale, initInk);

  // Three quiet collection swatches below monogram
  const rooms = p.rooms ?? [];
  for (let i = 0; i < 3; i++) {
    const seed = rooms[i] ? `${p.handle}/${rooms[i].slug}` : `@${p.handle}:${i}`;
    const sw = parseHex(coverOf({ seed }).fill);
    cv.roundedRect(816 + i * 96, 422, 82, 82, 12, blend(sw, PAPER, 0.12));
  }

  // Left editorial column: name + bio
  const nameLines = lines(faceText(p.name) || faceText(p.handle) || 'COLLECTOR', 17, 2);
  nameLines.forEach((l, i) => cv.text(72, 174 + i * 82, l, 9, INK));

  const bioY = 174 + nameLines.length * 82 + 20;
  const bio = faceText(p.bio ?? '');
  if (bio) {
    lines(bio, 36, 3).forEach((l, i) => cv.text(72, bioY + i * 34, l, 3, INK_MUTED));
  }

  // Bottom metadata pills
  const colsLabel = faceText(plural(p.roomCount, 'PUBLIC COLLECTION'));
  const w1 = cv.pill(72, 514, colsLabel, 3, INK, PAPER, 22, 14);
  cv.pill(72 + w1 + 14, 514, faceText(`@${p.handle}`), 3, ACCENT, WHITE, 22, 14);

  return png(cv.px);
}

/** Dynamic 1200x630 Warm Paper OG card for a collaborative collection invite link (/join/:token). */
export async function joinOgPNG(j: OgJoinInput): Promise<Uint8Array> {
  const cv = new Canvas();
  drawPaperBase(cv);
  const r = j.room;

  // Top brand row + Signal Green invite badge
  cv.ghost(72, 68, 44, INK, PAPER);
  cv.text(128, 79, faceText('GHAST'), 4, INK);
  cv.pill(288, 66, faceText('INVITED TO COLLECT'), 3, ACCENT, WHITE, 20, 12);

  // Right-side 60/40 gallery cover triptych
  drawGalleryTriptych(cv, 780, 118, 348, 394, `${r.handle}/${r.slug}`);

  // Left editorial column: collection title, note, owner
  const titleLines = lines(faceText(r.title) || 'COLLECTION', 17, 2);
  titleLines.forEach((l, i) => cv.text(72, 166 + i * 82, l, 9, INK));

  let cursorY = 166 + titleLines.length * 82 + 18;
  const note = faceText(r.note ?? '');
  if (note) {
    const noteLines = lines(note, 36, 2);
    noteLines.forEach((l, i) => cv.text(72, cursorY + i * 34, l, 3, INK_MUTED));
    cursorY += noteLines.length * 34 + 20;
  }

  const hostLine = faceText(`STARTED BY @${r.handle}`);
  cv.text(72, Math.min(cursorY + 6, 446), hostLine, 3, INK, 0.85);

  // Bottom CTA pill + item & collector counts
  const w1 = cv.pill(72, 514, faceText('JOIN COLLECTION'), 3, ACCENT, WHITE, 24, 14);
  const totalCollectors = (r.collaboratorCount ?? 0) + 1;
  const stats = faceText(`${plural(r.count, 'ITEM')} · ${plural(totalCollectors, 'COLLECTOR')}`);
  cv.pill(72 + w1 + 14, 514, stats, 3, RAISED, INK, 20, 14);

  return png(cv.px);
}

/** The link card for a process: drawn from what is public about it, and nothing else. */
export async function ogPNG(p: Process): Promise<Uint8Array> {
  const cv = new Canvas(), r = p.room, cover = coverOf({ seed: `${r.handle}/${r.slug}` });
  cv.rect(0, 0, W, H, parseHex(cover.fill));
  const ink = parseHex(cover.ink), white = ink[0] > 128;
  cv.text(72, 66, faceText(`@${r.handle} · the process`), 4, ink, .86);
  const title = lines(faceText(r.title) || 'A PROJECT', 26, 2);
  title.forEach((l, i) => cv.text(72, 140 + i * 92, l, 11, ink));
  const t = p.trail, verified = Object.keys(p.marks).length;
  const facts = faceText(`${t.counts.blocks} steps · ${t.counts.directions} directions · ${t.counts.abandoned} let go`);
  cv.text(72, 140 + title.length * 92 + 10, facts, 4, ink, .86);
  // The trail: one mark a step along a line, filled where verified; a dead end a diamond, what shipped ringed in the highlighter.
  const steps = t.steps.slice(-48), y = 486, x0 = 84, x1 = W - 84, gap = steps.length > 1 ? Math.min(44, (x1 - x0) / (steps.length - 1)) : 0;
  cv.rect(x0, y - 1, Math.max(2, Math.round(gap * (steps.length - 1))), 3, ink, .45);
  const green: RGB = white ? [200, 241, 105] : [12, 122, 87], red: RGB = white ? [255, 138, 115] : [200, 68, 47], mark: RGB = [255, 226, 112];
  steps.forEach((s, i) => {
    const x = x0 + i * gap, v = !!(s.block && p.marks[s.block]);
    if (s.shipped) cv.ring(x, y, 17, 4, mark);
    if (s.kind === 'abandoned') { cv.diamond(x, y, 11, v ? red : ink); return; }
    if (s.kind === 'opened') { cv.rect(Math.round(x - 6), y - 6, 12, 12, ink, .9); return; }
    if (v) cv.disc(x, y, 10, green); else { cv.disc(x, y, 10, ink, .9); cv.disc(x, y, 6.5, parseHex(cover.fill)); }
  });
  // The seal and what it means, in a pill at the foot.
  const say = faceText(p.key ? `${verified} verified by Ghast` : 'Kept with Ghast'), sw = width(say, 4) + 84;
  cv.rect(72, 540, sw, 52, white ? [255, 255, 255] : [22, 23, 27]);
  for (const cx of [72, 72 + sw]) cv.disc(cx, 566, 26, white ? [255, 255, 255] : [22, 23, 27]);
  cv.disc(96, 566, 13, [12, 122, 87]);
  cv.text(124, 552, say, 4, white ? [22, 23, 27] : [252, 251, 249]);
  return png(cv.px);
}
