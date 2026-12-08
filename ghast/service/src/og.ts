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
