// Puts H.264 frames into an MP4 file: one video track, every frame the
// same length, the index (moov) before the pictures so it starts playing
// at once wherever it is put. Pure bytes; the frames come from the window's
// encoder, already in the length-prefixed form MP4 keeps them in.

export interface Sample { data: Uint8Array; key: boolean }

const cat = (parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const u32 = (...v: number[]): Uint8Array => { const b = new Uint8Array(v.length * 4), d = new DataView(b.buffer); v.forEach((x, i) => d.setUint32(i * 4, x >>> 0)); return b; };
const u16 = (...v: number[]): Uint8Array => { const b = new Uint8Array(v.length * 2), d = new DataView(b.buffer); v.forEach((x, i) => d.setUint16(i * 2, x)); return b; };
const text = (s: string): Uint8Array => Uint8Array.from(s, c => c.charCodeAt(0));
const box = (type: string, ...body: Uint8Array[]): Uint8Array => { const b = cat(body); return cat([u32(b.length + 8), text(type), b]); };
/** A box that starts with a version and flags. */
const full = (type: string, flags: number, ...body: Uint8Array[]) => box(type, u32(flags), ...body);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/**
 * An MP4 file. `avcC` is the decoder's description as the encoder gave it;
 * `fps` is how many of the samples are shown a second.
 */
export function mp4(o: { width: number; height: number; fps: number; avcC: Uint8Array; samples: Sample[] }): Uint8Array {
  const n = o.samples.length;
  if (!n) throw new Error('A film needs at least one frame.');
  if (!o.samples[0].key) throw new Error('A film starts on a whole frame.');
  if (o.avcC.length < 7 || o.avcC[0] !== 1) throw new Error('That is not an H.264 description.');
  // Ticks a second, chosen so one frame is a whole number of them.
  const scale = Math.round(o.fps * 1000), tick = 1000, length = n * tick;
  const keys = o.samples.flatMap((s, i) => s.key ? [i + 1] : []);
  const stbl = (dataAt: number) => box('stbl',
    full('stsd', 0, u32(1), box('avc1',
      new Uint8Array(6), u16(1), new Uint8Array(16), u16(o.width, o.height), u32(0x480000, 0x480000), u32(0), u16(1), new Uint8Array(32), u16(24, 0xffff),
      box('avcC', o.avcC))),
    full('stts', 0, u32(1, n, tick)),
    full('stss', 0, u32(keys.length, ...keys)),
    full('stsc', 0, u32(1, 1, n, 1)),
    full('stsz', 0, u32(0, n, ...o.samples.map(s => s.data.length))),
    full('stco', 0, u32(1, dataAt)));
  const moov = (dataAt: number) => box('moov',
    full('mvhd', 0, u32(0, 0, scale, length, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, new Uint8Array(24), u32(2)),
    box('trak',
      full('tkhd', 3, u32(0, 0, 1, 0, length, 0, 0), u16(0, 0, 0, 0), MATRIX, u32(o.width << 16, o.height << 16)),
      box('mdia',
        full('mdhd', 0, u32(0, 0, scale, length), u16(0x55c4, 0)),
        full('hdlr', 0, u32(0), text('vide'), new Uint8Array(12), text('Ghast\0')),
        box('minf', full('vmhd', 1, u16(0, 0, 0, 0)), box('dinf', full('dref', 0, u32(1), full('url ', 1))), stbl(dataAt)))));
  const ftyp = box('ftyp', text('isom'), u32(0x200), text('isomiso2avc1mp41'));
  // The index says where the pictures start, and the pictures come after it: its length is the same whatever that number is.
  const dataAt = ftyp.length + moov(0).length + 8;
  return cat([ftyp, moov(dataAt), box('mdat', ...o.samples.map(s => s.data))]);
}
