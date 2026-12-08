// Puts encoded video frames into a WebM file. Only what a film of a
// screen needs: one video track, a length, and an index (cues) so it can
// be scrubbed, which is what a recorder's own output lacks. Pure bytes;
// the frames come from the window's encoder.

export interface Packet { data: Uint8Array; /** When it is shown, in milliseconds from the start. */ ms: number; key: boolean }

const cat = (parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
/** A whole number in as few bytes as hold it (or exactly `fixed`), big end first. */
const uint = (v: number, fixed?: number): Uint8Array => {
  let n = fixed ?? 1; if (!fixed) while (n < 8 && v >= 2 ** (8 * n)) n++;
  const out = new Uint8Array(n);
  for (let i = n - 1; i >= 0; i--) { out[i] = v % 256; v = Math.floor(v / 256); }
  return out;
};
/** How long an element is, in EBML's own way of writing a size. */
const size = (v: number): Uint8Array => {
  let n = 1; while (n < 8 && v >= 2 ** (7 * n) - 1) n++;
  const out = uint(v, n); out[0] |= 1 << (8 - n);
  return out;
};
const float = (v: number): Uint8Array => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v); return b; };
const text = (s: string): Uint8Array => Uint8Array.from(s, c => c.charCodeAt(0));
const el = (id: number[], body: Uint8Array | Uint8Array[]): Uint8Array => { const b = Array.isArray(body) ? cat(body) : body; return cat([Uint8Array.from(id), size(b.length), b]); };

const ID = {
  ebml: [0x1a, 0x45, 0xdf, 0xa3], segment: [0x18, 0x53, 0x80, 0x67], seekHead: [0x11, 0x4d, 0x9b, 0x74], info: [0x15, 0x49, 0xa9, 0x66],
  tracks: [0x16, 0x54, 0xae, 0x6b], cluster: [0x1f, 0x43, 0xb6, 0x75], cues: [0x1c, 0x53, 0xbb, 0x6b],
};

/** A WebM file from encoded frames, in the order they are shown. `codec` is Matroska's name for it. */
export function webm(o: { width: number; height: number; codec: 'V_VP8' | 'V_VP9'; fps: number; packets: Packet[] }): Uint8Array {
  if (!o.packets.length) throw new Error('A film needs at least one frame.');
  if (!o.packets[0].key) throw new Error('A film starts on a whole frame.');
  const frame = 1000 / o.fps, length = o.packets[o.packets.length - 1].ms + frame;
  const head = el(ID.ebml, [el([0x42, 0x86], uint(1)), el([0x42, 0xf7], uint(1)), el([0x42, 0xf2], uint(4)), el([0x42, 0xf3], uint(8)), el([0x42, 0x82], text('webm')), el([0x42, 0x87], uint(2)), el([0x42, 0x85], uint(2))]);
  const info = el(ID.info, [el([0x2a, 0xd7, 0xb1], uint(1_000_000)), el([0x4d, 0x80], text('Ghast')), el([0x57, 0x41], text('Ghast')), el([0x44, 0x89], float(length))]);
  const tracks = el(ID.tracks, el([0xae], [
    el([0xd7], uint(1)), el([0x73, 0xc5], uint(1)), el([0x9c], uint(0)), el([0x86], text(o.codec)), el([0x83], uint(1)),
    el([0x23, 0xe3, 0x83], uint(Math.round(1e9 / o.fps))), el([0xe0], [el([0xb0], uint(o.width)), el([0xba], uint(o.height))]),
  ]));
  // A cluster starts at every whole frame, and before a block's time would no longer fit in its sixteen bits.
  const groups: Packet[][] = [];
  for (const p of o.packets) { const g = groups[groups.length - 1]; if (!g || p.key || p.ms - g[0].ms > 30_000) groups.push([p]); else g.push(p); }
  const clusters = groups.map(g => {
    const t0 = Math.round(g[0].ms);
    return el(ID.cluster, [el([0xe7], uint(t0)), ...g.map(p => {
      const rel = Math.round(p.ms) - t0, b = new Uint8Array(4 + p.data.length);
      b[0] = 0x81; b[1] = rel >> 8 & 255; b[2] = rel & 255; b[3] = p.key ? 0x80 : 0; b.set(p.data, 4);
      return el([0xa3], b);
    })]);
  });
  // Everything is found from the start of the segment: the seek head says where, so its own length is fixed.
  const seek = (id: number[], at: number) => el([0x4d, 0xbb], [el([0x53, 0xab], Uint8Array.from(id)), el([0x53, 0xac], uint(at, 8))]);
  const seekLength = el(ID.seekHead, [seek(ID.info, 0), seek(ID.tracks, 0), seek(ID.cues, 0)]).length;
  const infoAt = seekLength, tracksAt = infoAt + info.length;
  let at = tracksAt + tracks.length;
  const cuePoints = groups.map((g, i) => { const here = at; at += clusters[i].length; return el([0xbb], [el([0xb3], uint(Math.round(g[0].ms))), el([0xb7], [el([0xf7], uint(1)), el([0xf1], uint(here))])]); });
  const cues = el(ID.cues, cuePoints);
  const seekHead = el(ID.seekHead, [seek(ID.info, infoAt), seek(ID.tracks, tracksAt), seek(ID.cues, at)]);
  return cat([head, el(ID.segment, [seekHead, info, tracks, ...clusters, cues])]);
}
