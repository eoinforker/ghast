// A recording, cut and sent out. Trimming never touches the film: where it
// starts and ends is kept on the block (`trim`), the page plays only that
// stretch, and an export is made from it. This file is the arithmetic; the
// frames are drawn and encoded in the window (src/renderer/views/film.tsx),
// and the files are put together by webm.ts, mp4.ts and gif.ts.

/** Where a film starts and ends, in seconds from its own start. */
export interface Trim { from: number; to: number }

/** The shortest a film may be cut to. */
export const MIN_CLIP = 0.2;
/** What one press of an arrow moves an edge by, and with Shift held. */
export const NUDGE = 0.1, NUDGE_FAR = 1;

const tenth = (v: number) => Math.round(v * 100) / 100;

/** Whatever was stored, made safe to play: inside the film, the right way round, never shorter than the least. */
export function trimOf(raw: unknown, duration: number): Trim {
  const d = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Trim>;
  let from = typeof r.from === 'number' && Number.isFinite(r.from) ? r.from : 0, to = typeof r.to === 'number' && Number.isFinite(r.to) ? r.to : d;
  if (to < from) [from, to] = [to, from];
  from = Math.min(Math.max(0, from), Math.max(0, d - MIN_CLIP)); to = Math.min(d, Math.max(to, from + Math.min(MIN_CLIP, d)));
  return { from: tenth(from), to: tenth(to) };
}

/** True when anything is cut off either end. */
export const isTrimmed = (t: Trim, duration: number) => t.from > 0.005 || t.to < duration - 0.005;

/** What to keep on the block: the cut, or nothing at all when it is the whole film again. */
export const trimToKeep = (t: Trim, duration: number): Trim | undefined => isTrimmed(t, duration) ? { from: tenth(t.from), to: tenth(t.to) } : undefined;

/** Moves one edge to a time. It stops short of the other edge, and at the film's own ends. */
export function moveEdge(t: Trim, edge: 'from' | 'to', at: number, duration: number): Trim {
  const least = Math.min(MIN_CLIP, duration);
  if (edge === 'from') return { from: tenth(Math.min(Math.max(0, at), t.to - least)), to: t.to };
  return { from: t.from, to: tenth(Math.max(Math.min(duration, at), t.from + least)) };
}

/** What a key does to an edge: arrows nudge, Shift goes further, Home and End put it back at the film's own end. Null for any other key. */
export function nudge(t: Trim, edge: 'from' | 'to', key: string, shift: boolean, duration: number): Trim | null {
  const by = shift ? NUDGE_FAR : NUDGE, at = t[edge];
  if (key === 'ArrowLeft' || key === 'ArrowDown') return moveEdge(t, edge, at - by, duration);
  if (key === 'ArrowRight' || key === 'ArrowUp') return moveEdge(t, edge, at + by, duration);
  if (key === 'Home') return moveEdge(t, edge, edge === 'from' ? 0 : t.from, duration);
  if (key === 'End') return moveEdge(t, edge, edge === 'from' ? t.to : duration, duration);
  return null;
}

/** The moments an export draws: one every 1/fps from the start of the cut, none at or past its end. Always at least one. */
export function frameTimes(t: Trim, fps: number, most = 3600): number[] {
  const n = Math.min(most, Math.max(1, Math.round((t.to - t.from) * fps)));
  return Array.from({ length: n }, (_, i) => t.from + i / fps);
}

/** A time as it is read on the filmstrip: 0:03.4 */
export function clock(seconds: number): string {
  const s = Math.max(0, Number.isFinite(seconds) ? seconds : 0), whole = Math.floor(s + 0.0001), d = Math.floor((s - whole + 0.0001) * 10);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}.${d}`;
}

export type FilmFormat = 'mp4' | 'webm' | 'gif';
export const FORMATS: { id: FilmFormat; name: string; note: string }[] = [
  { id: 'mp4', name: 'MP4', note: 'Plays anywhere' },
  { id: 'webm', name: 'WebM', note: 'Smaller, for the web' },
  { id: 'gif', name: 'GIF', note: 'Loops where a film can’t go' },
];

/** How large an export is drawn. Encoders want even sides; a GIF is kept small enough to send. */
export function exportSize(width: number, height: number, format: FilmFormat, wide?: number): { w: number; h: number } {
  const most = wide ?? (format === 'gif' ? 720 : 1920), k = Math.min(1, most / Math.max(1, width));
  const even = (v: number) => Math.max(2, Math.round(v * k / 2) * 2);
  return { w: even(width), h: even(height) };
}
/** Frames a second: a film at 30, a GIF at 12 (a GIF of a screen needs no more, and every frame is paid for). */
export const exportFps = (format: FilmFormat) => format === 'gif' ? 12 : 30;
/** Bits a second asked of the encoder: enough for text on a screen to stay sharp. */
export const exportBitrate = (w: number, h: number) => Math.round(Math.min(12_000_000, Math.max(1_500_000, w * h * 4)));

/** A file name for the exported film that any system will take. */
export function filmName(title: string, format: FilmFormat): string {
  return ((title || '').replace(/[\\/:*?"<>|\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 72) || 'Recording') + '.' + format;
}

/** What the first bytes of an exported film must be, so main never writes something else under that name. */
export function looksLike(bytes: Uint8Array, format: FilmFormat): boolean {
  const at = (i: number, s: string) => [...s].every((c, n) => bytes[i + n] === c.charCodeAt(0));
  if (format === 'gif') return at(0, 'GIF89a');
  if (format === 'mp4') return at(4, 'ftyp');
  return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
}
