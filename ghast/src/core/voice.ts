// A spoken why. The person holds a key on the island's card and says it;
// what is kept is their voice, as a small audio file on the block, with
// how loud it was along the way so it can be drawn as a waveform. It is
// only ever put into words if they have set a model's key, and then the
// words are kept apart (`heard`): what a model heard is not yet what the
// person wrote. This file is the rules; the microphone is in the island.

export interface Voice {
  /** The audio, a file in the archive's pictures folder. */
  file: string;
  seconds: number;
  /** How loud it was from start to end, 0 to 1 each, for drawing. */
  peaks: number[];
  /** What a model heard, if one was asked. Never the why itself until the person makes it so. */
  heard?: string;
}

/** A note is short: it stops by itself here. */
export const MAX_VOICE = 60;
/** Anything shorter was a key brushed, not a note. */
export const MIN_VOICE = 0.5;
/** How long the key is held before the microphone opens, so a tap does nothing. */
export const HOLD_MS = 220;
export const PEAKS = 48;

/**
 * Loudness readings, however many there were, as `count` bars: each the
 * loudest moment of its stretch, the whole set raised so the loudest bar
 * is full height (a quiet voice still draws), to two places.
 */
export function peaksOf(levels: ArrayLike<number>, count = PEAKS): number[] {
  const n = levels.length;
  if (!n) return [];
  const bars = Math.min(count, n), out = new Array<number>(bars).fill(0);
  for (let i = 0; i < n; i++) { const b = Math.min(bars - 1, Math.floor(i * bars / n)), v = Math.abs(levels[i]) || 0; if (v > out[b]) out[b] = v; }
  const top = Math.max(...out);
  return out.map(v => top > 0 ? Math.round(Math.min(1, v / top) * 100) / 100 : 0);
}

/** A voice note as it arrives from anywhere but the microphone: a bare file name, a length, bars between 0 and 1. Or nothing. */
export function voiceOf(raw: unknown): Voice | undefined {
  const r = raw as Partial<Voice> | null;
  if (!r || typeof r !== 'object' || typeof r.file !== 'string' || !/^[^/\\]+\.(webm|ogg|m4a|mp4|wav)$/i.test(r.file) || r.file.startsWith('.')) return undefined;
  const seconds = typeof r.seconds === 'number' && Number.isFinite(r.seconds) && r.seconds > 0 ? Math.min(r.seconds, 3600) : 0;
  const peaks = Array.isArray(r.peaks) ? r.peaks.slice(0, 200).map(v => typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0) : [];
  const heard = typeof r.heard === 'string' && r.heard.trim() ? r.heard.trim().slice(0, 4000) : undefined;
  return { file: r.file, seconds, peaks, ...(heard ? { heard } : {}) };
}

/** A length as it is read beside the waveform: 0:07 */
export const voiceClock = (seconds: number) => { const s = Math.max(0, Math.round(seconds)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export const TRANSCRIBE_PROMPT = 'Write down exactly what is said in this recording, in the language it is spoken in. Only the words spoken: no description, no summary, no quotation marks. If nothing is said, reply with nothing.';

/** The rate a voice note is kept at: enough for speech, and small enough to keep a minute of it. */
export const VOICE_RATE = 16000;

/** Samples taken at one rate, read at another: each new sample the mean of the stretch it stands for. */
export function resample(input: ArrayLike<number>, from: number, to = VOICE_RATE): Float32Array {
  if (from === to) return Float32Array.from(input);
  const n = Math.max(0, Math.floor(input.length * to / from)), out = new Float32Array(n), k = from / to;
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * k), b = Math.max(a + 1, Math.floor((i + 1) * k));
    let sum = 0, c = 0; for (let j = a; j < b && j < input.length; j++) { sum += input[j]; c++; }
    out[i] = c ? sum / c : 0;
  }
  return out;
}

/** A mono 16-bit WAV file: every system plays it, and a model that listens takes it as it is. */
export function wav(samples: ArrayLike<number>, rate = VOICE_RATE): Uint8Array {
  const n = samples.length, out = new Uint8Array(44 + n * 2), d = new DataView(out.buffer);
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); text(8, 'WAVE');
  text(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, rate, true); d.setUint32(28, rate * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
  text(36, 'data'); d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const v = Math.max(-1, Math.min(1, Number(samples[i]) || 0)); d.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
  return out;
}

/** Whether bytes are a WAV of the kind `wav` writes, and how long it plays. Null for anything else. */
export function wavSeconds(b: Uint8Array): number | null {
  if (b.length < 44) return null;
  const s = (at: number, t: string) => [...t].every((c, i) => b[at + i] === c.charCodeAt(0));
  if (!s(0, 'RIFF') || !s(8, 'WAVE') || !s(12, 'fmt ') || !s(36, 'data')) return null;
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), rate = d.getUint32(24, true), bytes = d.getUint32(28, true);
  if (d.getUint16(20, true) !== 1 || !rate || !bytes) return null;
  return Math.min(d.getUint32(40, true), b.length - 44) / bytes;
}
