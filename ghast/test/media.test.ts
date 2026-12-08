import { describe, expect, it } from 'vitest';
import { MIN_CROP, cropOf, cropRect, dragCrop, isWhole, nudgeCrop, whole } from '../src/core/crop';
import { MIN_CLIP, clock, exportSize, filmName, frameTimes, isTrimmed, looksLike, moveEdge, nudge, trimOf, trimToKeep } from '../src/core/film';
import { GifWriter, Palette, encodeGif, lzw } from '../src/core/gif';
import { mp4 } from '../src/core/mp4';
import { webm } from '../src/core/webm';
import { HOLD_MS, MAX_VOICE, peaksOf, voiceClock, voiceOf } from '../src/core/voice';
import { boundsOf, gather, layoutMap, steer } from '../src/core/map';
import { History } from '../src/core/undo';
import { Entry, ThemeBoard, filesOf, newEntry } from '../src/core/types';

// MARK: A GIF read back, the way a viewer would

/** Reads a GIF: the palette, and every frame composed onto the one before, as palette indices. */
function readGif(b: Uint8Array) {
  const text = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  expect(text(0, 6)).toBe('GIF89a');
  const w = b[6] | b[7] << 8, h = b[8] | b[9] << 8, flags = b[10];
  let at = 13;
  const palette: number[][] = [];
  if (flags & 0x80) { const n = 1 << ((flags & 7) + 1); for (let i = 0; i < n; i++) palette.push([b[at + i * 3], b[at + i * 3 + 1], b[at + i * 3 + 2]]); at += n * 3; }
  const canvas = new Int16Array(w * h).fill(-1), frames: { pixels: Int16Array; delay: number }[] = [];
  let loops = false, delay = 0, transparent = -1;
  const blocks = () => { const parts: number[] = []; while (b[at]) { const n = b[at]; parts.push(...b.subarray(at + 1, at + 1 + n)); at += n + 1; } at++; return Uint8Array.from(parts); };
  for (;;) {
    const kind = b[at++];
    if (kind === 0x3b) break;
    if (kind === 0x21) {
      const label = b[at++];
      if (label === 0xf9) { const f = b[at + 1]; delay = b[at + 2] | b[at + 3] << 8; transparent = f & 1 ? b[at + 4] : -1; at += 6; }
      else { const body = blocks(); if (label === 0xff && text(at - body.length - 2 - 11, 11) === 'NETSCAPE2.0') loops = true; else if (label === 0xff) loops = true; }
      continue;
    }
    expect(kind).toBe(0x2c);
    const x = b[at] | b[at + 1] << 8, y = b[at + 2] | b[at + 3] << 8, fw = b[at + 4] | b[at + 5] << 8, fh = b[at + 6] | b[at + 7] << 8;
    at += 9;
    const min = b[at++], data = blocks(), out = unlzw(data, min, fw * fh);
    for (let i = 0; i < fw * fh; i++) { const v = out[i]; if (v !== transparent) canvas[(y + Math.floor(i / fw)) * w + x + i % fw] = v; }
    frames.push({ pixels: canvas.slice(), delay });
  }
  return { w, h, palette, frames, loops };
}

/** GIF's LZW, decoded: the reference a viewer uses, written apart from the encoder. */
function unlzw(data: Uint8Array, min: number, count: number): number[] {
  const clear = 1 << min, end = clear + 1, out: number[] = [];
  let size = min + 1, dict: number[][] = [], prev: number[] | null = null, bit = 0;
  const reset = () => { dict = []; for (let i = 0; i < clear; i++) dict[i] = [i]; dict[clear] = []; dict[end] = []; size = min + 1; prev = null; };
  reset();
  while (bit + size <= data.length * 8) {
    let code = 0;
    for (let i = 0; i < size; i++, bit++) code |= (data[bit >> 3] >> (bit & 7) & 1) << i;
    if (code === clear) { reset(); continue; }
    if (code === end) break;
    let entry: number[];
    if (code < dict.length && dict[code]) entry = dict[code];
    else if (code === dict.length && prev) entry = [...prev, prev[0]];
    else throw new Error(`bad code ${code} at ${dict.length}`);
    out.push(...entry);
    if (prev && dict.length < 4096) dict.push([...prev, entry[0]]);
    prev = entry;
    if (dict.length === 1 << size && size < 12) size++;
  }
  expect(out.length).toBeGreaterThanOrEqual(count);
  return out.slice(0, count);
}

const rgba = (w: number, h: number, at: (x: number, y: number) => [number, number, number]) => {
  const p = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = at(x, y), i = (y * w + x) * 4; p[i] = c[0]; p[i + 1] = c[1]; p[i + 2] = c[2]; p[i + 3] = 255; }
  return p;
};

describe('gif: a small encoder with nothing native behind it', () => {
  it('writes a file a decoder reads back pixel for pixel', () => {
    const colours: [number, number, number][] = [[252, 251, 249], [22, 23, 27], [61, 219, 164], [255, 226, 112]];
    const a = rgba(37, 23, (x, y) => colours[(x * 7 + y * 3) % 4]);
    const gif = encodeGif(37, 23, [{ rgba: a, ms: 100 }]);
    const read = readGif(gif);
    expect([read.w, read.h]).toEqual([37, 23]);
    expect(read.loops).toBe(true);
    expect(read.frames).toHaveLength(1);
    const px = read.frames[0].pixels;
    for (let y = 0; y < 23; y++) for (let x = 0; x < 37; x++) expect(read.palette[px[y * 37 + x]]).toEqual(colours[(x * 7 + y * 3) % 4]);
  });

  it('writes only what changed after the first frame, and the composed frames are the film', () => {
    const w = 64, h = 40;
    const one = rgba(w, h, () => [252, 251, 249]);
    const two = rgba(w, h, (x, y) => x >= 10 && x < 20 && y >= 5 && y < 9 ? [22, 23, 27] : [252, 251, 249]);
    const pal = new Palette(); pal.sample(one); pal.sample(two);
    const writer = new GifWriter(w, h, pal.cut());
    writer.add(one, 80); writer.add(two, 80); writer.add(two, 80);
    const gif = writer.finish(), read = readGif(gif);
    expect(read.frames).toHaveLength(3);
    expect(read.frames[0].delay).toBe(8);
    const ink = (f: Int16Array, x: number, y: number) => read.palette[f[y * w + x]];
    expect(ink(read.frames[1].pixels, 12, 6)).toEqual([22, 23, 27]);
    expect(ink(read.frames[1].pixels, 40, 30)).toEqual([252, 251, 249]);
    expect(ink(read.frames[2].pixels, 12, 6)).toEqual([22, 23, 27]);
    // The second frame is a 10 x 4 patch, not the whole picture: a still screen costs almost nothing.
    expect(gif.length).toBeLessThan(encodeGif(w, h, [{ rgba: two, ms: 80 }]).length + 120);
  });

  it('survives a table that fills: noise past 4096 codes still decodes', () => {
    let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const indices = Uint8Array.from({ length: 30000 }, () => Math.floor(rnd() * 200));
    const bytes: number[] = [];
    lzw(indices, 8, { byte: v => bytes.push(v), put: b => bytes.push(...Array.from(b)) });
    const min = bytes[0], data: number[] = [];
    let at = 1; while (bytes[at]) { data.push(...bytes.slice(at + 1, at + 1 + bytes[at])); at += bytes[at] + 1; }
    expect(unlzw(Uint8Array.from(data), min, indices.length)).toEqual(Array.from(indices));
  });

  it('keeps a palette to what it is asked for, the most used first', () => {
    const pal = new Palette();
    pal.sample(rgba(50, 50, (x, y) => [x * 5, y * 5, (x + y) * 2]));
    const cut = pal.cut(16);
    expect(cut.length).toBeLessThanOrEqual(16);
    expect(cut.length).toBeGreaterThan(8);
    expect(new Palette().cut()).toEqual([[0, 0, 0]]);
  });

  it('refuses what a GIF cannot be', () => {
    expect(() => new GifWriter(0, 10, [[0, 0, 0]])).toThrow();
    expect(() => new GifWriter(10, 10, [])).toThrow();
    expect(() => new GifWriter(4, 4, [[0, 0, 0]]).add(new Uint8Array(8), 50)).toThrow();
  });
});

// MARK: The containers

describe('film containers: the bytes around encoded frames', () => {
  const avcC = Uint8Array.from([1, 0x42, 0xc0, 0x1e, 0xff, 0xe1, 0, 4, 0x67, 0x42, 0xc0, 0x1e, 1, 0, 4, 0x68, 0xce, 0x3c, 0x80]);
  const boxes = (b: Uint8Array, from = 0, to = b.length) => {
    const out: { type: string; at: number; size: number }[] = [], d = new DataView(b.buffer, b.byteOffset);
    for (let at = from; at + 8 <= to;) { const size = d.getUint32(at); out.push({ type: String.fromCharCode(...b.subarray(at + 4, at + 8)), at, size }); if (size < 8) break; at += size; }
    return out;
  };

  it('an MP4 has its index first, and the index points at the pictures', () => {
    const samples = [{ data: Uint8Array.from([0, 0, 0, 2, 0x65, 1]), key: true }, { data: Uint8Array.from([0, 0, 0, 1, 0x41]), key: false }, { data: Uint8Array.from([0, 0, 0, 1, 0x41]), key: false }];
    const file = mp4({ width: 320, height: 200, fps: 30, avcC, samples });
    expect(looksLike(file, 'mp4')).toBe(true);
    const top = boxes(file);
    expect(top.map(b => b.type)).toEqual(['ftyp', 'moov', 'mdat']);
    expect(top.reduce((n, b) => n + b.size, 0)).toBe(file.length);
    // stco is the one number that says where the frames begin.
    const at = Buffer.from(file).indexOf('stco'), d = new DataView(file.buffer);
    expect(d.getUint32(at + 12)).toBe(top[2].at + 8);
    expect(Array.from(file.subarray(top[2].at + 8, top[2].at + 14))).toEqual([0, 0, 0, 2, 0x65, 1]);
    // Three frames at 30 a second: a tenth of a second long.
    const mvhd = Buffer.from(file).indexOf('mvhd');
    expect(d.getUint32(mvhd + 20) / d.getUint32(mvhd + 16)).toBeCloseTo(0.1, 5);
    expect(() => mp4({ width: 2, height: 2, fps: 30, avcC, samples: [] })).toThrow();
    expect(() => mp4({ width: 2, height: 2, fps: 30, avcC, samples: [{ data: new Uint8Array(4), key: false }] })).toThrow();
  });

  it('a WebM carries its length, a cluster at every whole frame, and an index to scrub by', () => {
    const packets = [0, 33, 67, 100, 133].map((ms, i) => ({ data: Uint8Array.from([i, i, i]), ms, key: i === 0 || i === 3 }));
    const file = webm({ width: 320, height: 200, codec: 'V_VP9', fps: 30, packets });
    expect(looksLike(file, 'webm')).toBe(true);
    expect(looksLike(file, 'mp4')).toBe(false);
    const s = Buffer.from(file);
    expect(s.includes('webm')).toBe(true); expect(s.includes('V_VP9')).toBe(true);
    const cluster = Buffer.from([0x1f, 0x43, 0xb6, 0x75]);
    let n = 0; for (let i = s.indexOf(cluster); i >= 0; i = s.indexOf(cluster, i + 1)) n++;
    expect(n).toBe(2);
    expect(s.includes(Buffer.from([0x1c, 0x53, 0xbb, 0x6b]))).toBe(true);
    expect(() => webm({ width: 2, height: 2, codec: 'V_VP8', fps: 30, packets: [] })).toThrow();
  });

  it('knows a GIF, an MP4 and a WebM by their first bytes, and nothing else', () => {
    expect(looksLike(encodeGif(2, 2, [{ rgba: new Uint8Array(16), ms: 10 }]), 'gif')).toBe(true);
    expect(looksLike(Uint8Array.from([0x3c, 0x68, 0x74, 0x6d, 0x6c]), 'gif')).toBe(false);
    expect(looksLike(new Uint8Array(12), 'webm')).toBe(false);
  });
});

// MARK: Trimming

describe('film: where a recording starts and ends', () => {
  it('makes whatever was stored safe to play', () => {
    expect(trimOf(undefined, 12)).toEqual({ from: 0, to: 12 });
    expect(trimOf({ from: 8, to: 2 }, 12)).toEqual({ from: 2, to: 8 });
    expect(trimOf({ from: -3, to: 99 }, 12)).toEqual({ from: 0, to: 12 });
    expect(trimOf({ from: 'x', to: NaN }, 12)).toEqual({ from: 0, to: 12 });
    const tight = trimOf({ from: 5, to: 5 }, 12);
    expect(tight.to - tight.from).toBeCloseTo(MIN_CLIP, 5);
    expect(trimOf({ from: 12, to: 12 }, 12).from).toBeCloseTo(12 - MIN_CLIP, 5);
  });

  it('keeps nothing on the block when the film is whole again', () => {
    expect(isTrimmed({ from: 0, to: 10 }, 10)).toBe(false);
    expect(trimToKeep({ from: 0, to: 10 }, 10)).toBeUndefined();
    expect(trimToKeep({ from: 1.234, to: 9 }, 10)).toEqual({ from: 1.23, to: 9 });
  });

  it('moves an edge, never past the other or the film’s ends', () => {
    const t = { from: 2, to: 6 };
    expect(moveEdge(t, 'from', 7, 10)).toEqual({ from: 6 - MIN_CLIP, to: 6 });
    expect(moveEdge(t, 'to', 1, 10)).toEqual({ from: 2, to: 2 + MIN_CLIP });
    expect(moveEdge(t, 'to', 40, 10)).toEqual({ from: 2, to: 10 });
    expect(moveEdge(t, 'from', -1, 10)).toEqual({ from: 0, to: 6 });
  });

  it('nudges by a tenth, a second with Shift, and Home and End go to the ends', () => {
    const t = { from: 2, to: 6 };
    expect(nudge(t, 'from', 'ArrowRight', false, 10)).toEqual({ from: 2.1, to: 6 });
    expect(nudge(t, 'to', 'ArrowLeft', true, 10)).toEqual({ from: 2, to: 5 });
    expect(nudge(t, 'from', 'Home', false, 10)).toEqual({ from: 0, to: 6 });
    expect(nudge(t, 'to', 'End', false, 10)).toEqual({ from: 2, to: 10 });
    expect(nudge(t, 'to', 'a', false, 10)).toBeNull();
  });

  it('draws one frame every 1/fps of the cut, and reads times as a clock', () => {
    const times = frameTimes({ from: 1, to: 2 }, 12);
    expect(times).toHaveLength(12);
    expect(times[0]).toBe(1); expect(times[11]).toBeLessThan(2);
    expect(frameTimes({ from: 0, to: 0.01 }, 30)).toHaveLength(1);
    expect(clock(63.42)).toBe('1:03.4'); expect(clock(0)).toBe('0:00.0'); expect(clock(NaN)).toBe('0:00.0');
  });

  it('sizes and names an export so any system takes it', () => {
    expect(exportSize(2880, 1800, 'mp4')).toEqual({ w: 1920, h: 1200 });
    expect(exportSize(2880, 1800, 'gif')).toEqual({ w: 720, h: 450 });
    expect(exportSize(301, 199, 'webm')).toEqual({ w: 302, h: 200 });
    expect(filmName('A/B: "test"', 'gif')).toBe('A B test .gif'.replace(' .', '.'));
    expect(filmName('', 'mp4')).toBe('Recording.mp4');
  });
});

// MARK: Cropping

describe('crop: a rectangle kept beside the original', () => {
  const size = { w: 400, h: 300 };
  it('keeps a stored rectangle inside the picture, in whole pixels', () => {
    expect(cropRect({ x: -10, y: 5.6, w: 1000, h: 20 }, size)).toEqual({ x: 0, y: 6, w: 400, h: 20 });
    expect(cropRect({ x: 390, y: 290, w: 50, h: 50 }, size)).toEqual({ x: 350, y: 250, w: 50, h: 50 });
    expect(cropRect(null, size)).toEqual(whole(size));
    expect(cropRect({ w: 1, h: 1 }, size)).toEqual({ x: 0, y: 0, w: MIN_CROP, h: MIN_CROP });
    expect(isWhole(whole(size), size)).toBe(true);
  });

  it('drags an edge to the picture’s edge and no further, and stops short of the opposite edge', () => {
    const r = { x: 100, y: 100, w: 100, h: 100 };
    expect(dragCrop(r, 'nw', -500, -500, size)).toEqual({ x: 0, y: 0, w: 200, h: 200 });
    expect(dragCrop(r, 'e', -500, 0, size)).toEqual({ x: 100, y: 100, w: MIN_CROP, h: 100 });
    expect(dragCrop(r, 'move', 1000, 0, size)).toEqual({ x: 300, y: 100, w: 100, h: 100 });
    expect(dragCrop(r, 's', 0, 20, size)).toEqual({ x: 100, y: 100, w: 100, h: 120 });
  });

  it('arrows move it, Shift goes ten, Alt grows the far corner', () => {
    const r = { x: 100, y: 100, w: 100, h: 100 };
    expect(nudgeCrop(r, 'ArrowLeft', {}, size)).toEqual({ x: 99, y: 100, w: 100, h: 100 });
    expect(nudgeCrop(r, 'ArrowDown', { shift: true }, size)).toEqual({ x: 100, y: 110, w: 100, h: 100 });
    expect(nudgeCrop(r, 'ArrowRight', { alt: true }, size)).toEqual({ x: 100, y: 100, w: 101, h: 100 });
    expect(nudgeCrop(r, 'Enter', {}, size)).toBeNull();
  });

  it('takes a crop from elsewhere only as plain numbers and a bare file name', () => {
    expect(cropOf({ x: 1, y: 2, w: 3, h: 4, from: 'a.png' })).toEqual({ x: 1, y: 2, w: 3, h: 4, from: 'a.png' });
    expect(cropOf({ x: 1, y: 2, w: 3, h: 4, from: '../a.png' })).toBeUndefined();
    expect(cropOf({ x: 1, y: 2, w: 3, h: 4, from: '.hidden.png' })).toBeUndefined();
    expect(cropOf({ x: 1, y: 2, w: 0, h: 4, from: 'a.png' })).toBeUndefined();
    expect(cropOf({ x: '1', y: 2, w: 3, h: 4, from: 'a.png' })).toBeUndefined();
  });

  it('a cropped block names its original too, so sync and the bin keep it', () => {
    const e: Entry = { ...newEntry('capture', 'P'), imageFile: 'cut.png', crop: { x: 0, y: 0, w: 10, h: 10, from: 'whole.png' }, voice: { file: 'say.webm', seconds: 2, peaks: [] } };
    expect(filesOf(e).sort()).toEqual(['cut.png', 'say.webm', 'whole.png']);
  });
});

// MARK: A spoken why

describe('voice: a why kept as the person said it', () => {
  it('draws loudness as bars, the loudest full height', () => {
    expect(peaksOf([])).toEqual([]);
    const bars = peaksOf(Array.from({ length: 480 }, (_, i) => i % 10 === 0 ? 0.2 : 0.05), 48);
    expect(bars).toHaveLength(48);
    expect(Math.max(...bars)).toBe(1);
    expect(peaksOf([0.1, -0.4, 0.2], 48)).toEqual([0.25, 1, 0.5]);
    expect(peaksOf([0, 0, 0], 2)).toEqual([0, 0]);
  });

  it('takes a voice note from elsewhere only as a bare audio file, a length and bars', () => {
    expect(voiceOf({ file: 'v.webm', seconds: 3.2, peaks: [0.1, 2, -1, 'x'] })).toEqual({ file: 'v.webm', seconds: 3.2, peaks: [0.1, 1, 0, 0] });
    expect(voiceOf({ file: 'v.exe', seconds: 1, peaks: [] })).toBeUndefined();
    expect(voiceOf({ file: '../v.webm', seconds: 1, peaks: [] })).toBeUndefined();
    expect(voiceOf({ file: 'v.ogg', seconds: 1, peaks: [], heard: '  hello  ' })?.heard).toBe('hello');
    expect(voiceClock(67.6)).toBe('1:08');
    expect(MAX_VOICE).toBeGreaterThan(HOLD_MS / 1000);
  });
});

// MARK: The map, steered and taken back

describe('map: steered by a question, and every change can be taken back', () => {
  const at = Date.parse('2026-11-06T12:00:00Z');
  const make = (id: string, title: string, rationale = '') => ({ ...newEntry('capture', 'Shop', new Date(at - 86400_000)), id, title, rationale });
  const entries = [
    make('a', 'Pricing table', 'Three tiers read faster than a slider.'),
    make('b', 'Price slider', 'People feel the price change.'),
    make('c', 'Footer links'),
    make('d', 'Onboarding step one'),
    make('off', 'Pricing on no map'),
  ];
  const board: ThemeBoard = { groups: [{ id: 'g1', title: 'Website', ids: ['a', 'c'] }, { id: 'g2', title: 'Early', ids: ['b', 'd'] }] };

  it('lights what answers with Ask’s matcher, and leaves out what is not on the map', () => {
    const s = steer('show me everything about pricing', board, entries, 'Shop', at);
    expect(s.ids).toContain('a'); expect(s.ids).toContain('b');
    expect(s.ids).not.toContain('off'); expect(s.ids).not.toContain('c');
    expect(s.found).toMatch(/\d/);
    expect(s.how).toMatch(/matched/i);
  });

  it('gathers what was found into a group named for the question, carrying it as its note', () => {
    const s = steer('pricing', board, entries, 'Shop', at);
    const next = gather(board, s, 'gq');
    const g = next.groups.find(x => x.id === 'gq')!;
    expect(g.note).toBe('pricing');
    expect(g.ids.sort()).toEqual(s.ids.slice().sort());
    expect(next.groups.find(x => x.id === 'g1')!.ids).not.toContain('a');
    expect(gather(board, { ...s, ids: [] }, 'gq')).toBe(board);
  });

  it('knows where a set of captures sits', () => {
    const layout = layoutMap(board, () => 1.5);
    const b = boundsOf(layout, ['a', 'b'])!;
    expect(b.w).toBeGreaterThan(0); expect(b.h).toBeGreaterThan(0);
    expect(boundsOf(layout, ['nowhere'])).toBeNull();
  });

  it('undoes and redoes in order, and something new forgets what could be redone', () => {
    const h = new History<string>();
    h.did('one', 'undo one', 'redo one'); h.did('two', 'undo two', 'redo two');
    expect(h.back()!.undo).toBe('undo two');
    expect(h.canRedo).toBe(true);
    const again = h.forward()!; expect(again.redo).toBe('redo two');
    h.did(again.label, again.undo, again.redo, true);
    expect(h.back()!.label).toBe('two'); expect(h.back()!.label).toBe('one');
    expect(h.canUndo).toBe(false);
    h.did('three', 'u3');
    expect(h.canRedo).toBe(false);
    // A step that can't be redone takes the redo of anything older with it.
    h.did('four', 'u4', 'r4'); h.did('five', 'u5'); h.back(); expect(h.canRedo).toBe(false);
  });

  it('keeps only so many steps', () => {
    const h = new History<number>(3);
    for (let i = 0; i < 5; i++) h.did(String(i), i);
    expect([h.back()!.undo, h.back()!.undo, h.back()!.undo, h.back()]).toEqual([4, 3, 2, null]);
  });
});

describe('voice: kept as a WAV any system plays', () => {
  it('writes a WAV that says how long it is, and refuses anything else', async () => {
    const { wav, wavSeconds, resample, VOICE_RATE } = await import('../src/core/voice');
    const tone = Float32Array.from({ length: 48000 }, (_, i) => Math.sin(i / 10) * 0.5);
    const down = resample(tone, 48000);
    expect(down.length).toBe(VOICE_RATE);
    const file = wav(down);
    expect(file.length).toBe(44 + VOICE_RATE * 2);
    expect(wavSeconds(file)).toBeCloseTo(1, 5);
    expect(wavSeconds(Uint8Array.from(Buffer.from('<html>' + ' '.repeat(60))))).toBeNull();
    expect(new DataView(wav([1, -1]).buffer).getInt16(44, true)).toBe(0x7fff);
  });
});
