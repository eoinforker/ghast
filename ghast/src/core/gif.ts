// A small GIF encoder, so a recording can leave as a GIF with nothing
// native behind it. One palette for the whole film (median cut over a
// sample of its frames), LZW as the format asks, and each frame after the
// first holds only what changed since the one before: a screen recording
// is mostly still, so that is most of the saving. No dithering: interface
// colours are flat, and dither would make every frame differ from the last.

/** Colours a film's palette may hold. One more index is kept for "same as before". */
export const MAX_COLOURS = 255;

/** 5 bits a channel: the grain the palette is worked out and looked up at. */
const bin = (r: number, g: number, b: number) => (r >> 3) << 10 | (g >> 3) << 5 | b >> 3;

/**
 * Gathers colours from as many pictures as it is shown, then cuts them
 * into a palette. Pixels are RGBA; anything see-through is read as it
 * would look on white.
 */
export class Palette {
  private n = new Uint32Array(32768);
  private sum = [new Float64Array(32768), new Float64Array(32768), new Float64Array(32768)];

  /** Counts a picture's colours. `step` skips pixels: a palette doesn't need every one. */
  sample(rgba: ArrayLike<number>, step = 1) {
    for (let i = 0; i + 3 < rgba.length; i += 4 * step) {
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2], k = bin(r, g, b);
      this.n[k]++; this.sum[0][k] += r; this.sum[1][k] += g; this.sum[2][k] += b;
    }
  }

  /** The palette: up to `max` colours as [r, g, b], the most used first. */
  cut(max = MAX_COLOURS): [number, number, number][] {
    const used: number[] = [];
    for (let k = 0; k < 32768; k++) if (this.n[k]) used.push(k);
    if (!used.length) return [[0, 0, 0]];
    const chan = (k: number, c: number) => c === 0 ? k >> 10 : c === 1 ? k >> 5 & 31 : k & 31;
    interface Box { bins: number[]; count: number; wide: number; by: number }
    const box = (bins: number[]): Box => {
      let count = 0, wide = -1, by = 0;
      for (let c = 0; c < 3; c++) {
        let lo = 31, hi = 0;
        for (const k of bins) { const v = chan(k, c); if (v < lo) lo = v; if (v > hi) hi = v; }
        // Green is what the eye is sharpest on, so a tie goes to it.
        const span = (hi - lo) * (c === 1 ? 1.2 : 1);
        if (span > wide) { wide = span; by = c; }
      }
      for (const k of bins) count += this.n[k];
      return { bins, count, wide, by };
    };
    const boxes = [box(used)];
    while (boxes.length < max) {
      // Split the box that holds the most pixels and still has more than one colour in it.
      let at = -1, most = 0;
      for (let i = 0; i < boxes.length; i++) { const b = boxes[i]; if (b.bins.length > 1 && b.count * (1 + b.wide) > most) { most = b.count * (1 + b.wide); at = i; } }
      if (at < 0) break;
      const b = boxes[at], bins = [...b.bins].sort((p, q) => chan(p, b.by) - chan(q, b.by));
      let half = 0, i = 0;
      while (i < bins.length - 1 && half + this.n[bins[i]] <= b.count / 2) half += this.n[bins[i++]];
      i = Math.max(1, i);
      boxes.splice(at, 1, box(bins.slice(0, i)), box(bins.slice(i)));
    }
    return boxes.sort((p, q) => q.count - p.count).map(b => {
      let r = 0, g = 0, bl = 0;
      for (const k of b.bins) { r += this.sum[0][k]; g += this.sum[1][k]; bl += this.sum[2][k]; }
      return [Math.round(r / b.count), Math.round(g / b.count), Math.round(bl / b.count)] as [number, number, number];
    });
  }
}

/** Bytes that grow as they are written. */
class Bytes {
  private buf = new Uint8Array(1 << 16); length = 0;
  private room(n: number) { if (this.length + n > this.buf.length) { const next = new Uint8Array(Math.max(this.buf.length * 2, this.length + n)); next.set(this.buf.subarray(0, this.length)); this.buf = next; } }
  byte(v: number) { this.room(1); this.buf[this.length++] = v; }
  short(v: number) { this.byte(v & 255); this.byte(v >> 8 & 255); }
  put(bytes: ArrayLike<number>) { this.room(bytes.length); this.buf.set(bytes, this.length); this.length += bytes.length; }
  text(s: string) { for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)); }
  done(): Uint8Array { return this.buf.slice(0, this.length); }
}

/**
 * GIF's LZW: codes that grow from `bits + 1` to 12 bits, a clear code when
 * the table is full, the lot packed low bit first into blocks of up to 255
 * bytes. `bits` is the size of a palette index, at least 2.
 */
export function lzw(indices: Uint8Array, bits: number, out: { byte(v: number): void; put(b: ArrayLike<number>): void }) {
  const clear = 1 << bits, end = clear + 1;
  // (prefix code, next index) -> code, as one flat table that is wiped by the list of what was put in it.
  const table = lzwTable, used = lzwUsed; let filled = 0;
  const block = new Uint8Array(255); let fill = 0, acc = 0, held = 0;
  const flush = () => { if (fill) { out.byte(fill); out.put(fill === 255 ? block : block.subarray(0, fill)); fill = 0; } };
  let size = bits + 1, next = end + 1;
  const emit = (code: number) => {
    acc |= code << held; held += size;
    while (held >= 8) { block[fill++] = acc & 255; if (fill === 255) flush(); acc >>>= 8; held -= 8; }
  };
  const reset = () => { for (let i = 0; i < filled; i++) table[used[i]] = 0; filled = 0; size = bits + 1; next = end + 1; };
  out.byte(bits);
  emit(clear);
  if (indices.length) {
    let cur = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i], key = cur << 8 | k, hit = table[key];
      if (hit) { cur = hit; continue; }
      emit(cur);
      if (next < 4096) { table[key] = next; used[filled++] = key; if (next === 1 << size && size < 12) size++; next++; }
      else { emit(clear); reset(); }
      cur = k;
    }
    emit(cur);
  }
  emit(end);
  if (held) { block[fill++] = acc & 255; if (fill === 255) flush(); }
  flush();
  out.byte(0);
  for (let i = 0; i < filled; i++) table[used[i]] = 0;
}
const lzwTable = new Uint16Array(4096 << 8), lzwUsed = new Int32Array(4096);

/**
 * Writes a GIF a frame at a time, so a film never has to be held whole as
 * pictures. Give it the palette first (`Palette.cut`), then each frame as
 * RGBA with how long it stays up.
 */
export class GifWriter {
  private out = new Bytes();
  private last: Uint8Array | null = null;
  private near = new Int16Array(32768).fill(-1);
  private readonly bits: number;
  private readonly clearIndex: number;
  frames = 0;

  constructor(readonly width: number, readonly height: number, readonly palette: [number, number, number][], loop = true) {
    if (!(width > 0 && height > 0 && width < 65536 && height < 65536)) throw new Error('A GIF is between 1 and 65535 pixels a side.');
    if (!palette.length || palette.length > MAX_COLOURS) throw new Error(`A palette here holds 1 to ${MAX_COLOURS} colours.`);
    this.clearIndex = palette.length;
    let bits = 2; while (1 << bits < palette.length + 1) bits++;
    this.bits = bits;
    const o = this.out;
    o.text('GIF89a'); o.short(width); o.short(height);
    o.byte(0x80 | (bits - 1) << 4 | (bits - 1)); o.byte(0); o.byte(0);
    for (let i = 0; i < 1 << bits; i++) { const c = palette[i] ?? [0, 0, 0]; o.byte(c[0]); o.byte(c[1]); o.byte(c[2]); }
    // Played round and round, as a GIF of a screen is expected to be.
    if (loop) { o.byte(0x21); o.byte(0xff); o.byte(11); o.text('NETSCAPE2.0'); o.byte(3); o.byte(1); o.short(0); o.byte(0); }
  }

  /** The palette index nearest a colour, remembered by its 5-bit bin. */
  private indexOf(r: number, g: number, b: number): number {
    const k = bin(r, g, b), had = this.near[k];
    if (had >= 0) return had;
    let best = 0, d = Infinity;
    for (let i = 0; i < this.palette.length; i++) {
      const p = this.palette[i], dr = p[0] - r, dg = p[1] - g, db = p[2] - b, e = dr * dr * 2 + dg * dg * 4 + db * db * 3;
      if (e < d) { d = e; best = i; }
    }
    return this.near[k] = best;
  }

  /** Adds a frame: `width * height` RGBA pixels, up for `ms` milliseconds. */
  add(rgba: ArrayLike<number>, ms: number) {
    const count = this.width * this.height;
    if (rgba.length < count * 4) throw new Error('That frame is smaller than the film.');
    const now = new Uint8Array(count), last = this.last;
    for (let i = 0, p = 0; i < count; i++, p += 4) now[i] = this.indexOf(rgba[p], rgba[p + 1], rgba[p + 2]);
    // After the first frame only what changed is written; the rest is "leave what is there".
    let x0 = 0, y0 = 0, x1 = this.width - 1, y1 = this.height - 1, same = false;
    if (last) {
      x0 = this.width; y0 = this.height; x1 = -1; y1 = -1;
      for (let y = 0, i = 0; y < this.height; y++) for (let x = 0; x < this.width; x++, i++) if (now[i] !== last[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < 0) { same = true; x0 = y0 = x1 = y1 = 0; }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1, part = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y0 + y) * this.width + x0 + x; part[y * w + x] = last && (same || now[i] === last[i]) ? this.clearIndex : now[i]; }
    const o = this.out, cs = Math.max(2, Math.round(ms / 10));
    o.byte(0x21); o.byte(0xf9); o.byte(4); o.byte(1 << 2 | (last ? 1 : 0)); o.short(cs); o.byte(last ? this.clearIndex : 0); o.byte(0);
    o.byte(0x2c); o.short(x0); o.short(y0); o.short(w); o.short(h); o.byte(0);
    lzw(part, this.bits, o);
    this.last = now; this.frames++;
  }

  /** The finished file. */
  finish(): Uint8Array { this.out.byte(0x3b); return this.out.done(); }
}

/** A whole GIF from frames already in hand: for short things, and for tests. */
export function encodeGif(width: number, height: number, frames: { rgba: ArrayLike<number>; ms: number }[], loop = true): Uint8Array {
  const pal = new Palette();
  for (const f of frames) pal.sample(f.rgba);
  const w = new GifWriter(width, height, pal.cut(), loop);
  for (const f of frames) w.add(f.rgba, f.ms);
  return w.finish();
}
