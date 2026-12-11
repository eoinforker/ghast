import { useEffect, useRef, useState } from 'react';
import { FORMATS, FilmFormat, Trim, clock, exportBitrate, exportFps, exportSize, frameTimes, isTrimmed, moveEdge, nudge, trimOf } from '../../core/film';
import { GifWriter, Palette } from '../../core/gif';
import { mp4 } from '../../core/mp4';
import { Entry, displayTitle } from '../../core/types';
import { webm } from '../../core/webm';
import { call, media, onWeb } from '../api';

// A recording on its page: it plays only the stretch that is kept, a
// filmstrip under it with an in and an out handle, and from the side it
// leaves as an MP4, a WebM or a GIF. Nothing here cuts the film: the cut
// is two numbers on the block (core/film.ts), and an export is drawn from
// the film frame by frame and encoded in this window. The files are put
// together by core/mp4.ts, core/webm.ts and core/gif.ts, so nothing native
// is needed beyond what the window already has.

const STRIP = 12;

/** Waits for a video to show the frame at a time. */
function seek(v: HTMLVideoElement, t: number): Promise<void> {
  return new Promise(resolve => {
    let done = false;
    const end = () => { if (done) return; done = true; v.removeEventListener('seeked', end); clearTimeout(timer); resolve(); };
    const timer = setTimeout(end, 4000);
    v.addEventListener('seeked', end);
    v.currentTime = Math.max(0, t);
  });
}

function loaded(v: HTMLVideoElement): Promise<void> {
  return new Promise((resolve, reject) => {
    if (v.readyState >= 1) return resolve();
    v.addEventListener('loadedmetadata', () => resolve(), { once: true });
    v.addEventListener('error', () => reject(new Error('That recording couldn’t be read.')), { once: true });
  });
}

/** A film's length. A recorder's WebM often doesn't say; the block does, and failing that the end is looked for. */
async function lengthOf(v: HTMLVideoElement, said?: number): Promise<number> {
  if (Number.isFinite(v.duration) && v.duration > 0) return v.duration;
  if (said && said > 0) return said;
  await new Promise<void>(r => { const t = setTimeout(r, 3000); v.addEventListener('durationchange', () => { clearTimeout(t); r(); }, { once: true }); v.currentTime = 1e9; });
  const d = Number.isFinite(v.duration) ? v.duration : 0;
  v.currentTime = 0;
  return d;
}

// A film is drawn from a copy held in this window: one played from ghast-media: is another origin's, and a canvas it
// is drawn on can't be read back. The copy is kept for the film last asked for.
let held: { file: string; url: Promise<string> } | null = null;
function source(file: string): Promise<string> {
  if (onWeb) return Promise.resolve(media(file));
  if (held?.file === file) return held.url;
  if (held) held.url.then(u => URL.revokeObjectURL(u)).catch(() => {});
  const type = /\.mp4$|\.m4v$|\.mov$/i.test(file) ? 'video/mp4' : 'video/webm';
  held = { file, url: call<Uint8Array | null>('readFilm', file).then(b => { if (!b) throw new Error('That recording couldn’t be read.'); return URL.createObjectURL(new Blob([b as BlobPart], { type })); }) };
  held.url.catch(() => { held = null; });
  return held.url;
}

async function hidden(file: string): Promise<HTMLVideoElement> {
  const v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.playsInline = true; v.src = await source(file);
  return v;
}

/** The film on its page: plays cleanly in a loop by default; opens the trim strip only when requested. */
export function FilmStage({ entry, file, trim, setTrim, duration, setDuration, onKeep, trimming = false, onDoneTrim }: {
  entry: Entry; file: string; trim: Trim; setTrim: (t: Trim) => void; duration: number; setDuration: (d: number) => void;
  /** The cut is let go of: keep it on the block. */
  onKeep: (t: Trim) => void;
  trimming?: boolean;
  onDoneTrim?: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null), bar = useRef<HTMLDivElement>(null);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState<'from' | 'to' | null>(null);
  const live = useRef(trim); live.current = trim;

  // The strip: only extract filmstrip thumbnails when the user opens Trim clip.
  useEffect(() => {
    if (!trimming) return;
    let gone = false, v: HTMLVideoElement | null = null;
    (async () => {
      v = await hidden(file);
      if (gone) return;
      await loaded(v);
      const d = await lengthOf(v, entry.duration);
      if (gone) return;
      if (d > 0) setDuration(d);
      const c = document.createElement('canvas'), k = 54 / Math.max(1, v.videoHeight);
      c.width = Math.max(1, Math.round(v.videoWidth * k)); c.height = 54;
      const ctx = c.getContext('2d')!, out: string[] = [];
      for (let i = 0; i < STRIP && d > 0; i++) {
        await seek(v, (i + 0.5) / STRIP * d);
        if (gone) return;
        ctx.drawImage(v, 0, 0, c.width, c.height);
        out.push(c.toDataURL('image/jpeg', 0.7));
        setThumbs([...out]);
      }
    })().catch(() => {});
    return () => { gone = true; if (v) { v.removeAttribute('src'); v.load(); } };
  }, [file, trimming]);

  // It plays round and round inside the cut.
  useEffect(() => {
    const v = video.current; if (!v) return;
    const onMeta = () => { if (Number.isFinite(v.duration) && v.duration > 0) setDuration(v.duration); };
    const tick = () => {
      const t = live.current;
      if (t.to > 0 && (v.currentTime < t.from - 0.05 || v.currentTime >= t.to)) v.currentTime = t.from;
      setAt(v.currentTime);
    };
    v.addEventListener('loadedmetadata', onMeta);
    v.addEventListener('timeupdate', tick);
    return () => { v.removeEventListener('loadedmetadata', onMeta); v.removeEventListener('timeupdate', tick); };
  }, [setDuration]);
  useEffect(() => { const v = video.current; if (v && duration && (v.currentTime < trim.from || v.currentTime > trim.to)) v.currentTime = trim.from; }, [trim.from, trim.to, duration]);

  const timeAt = (clientX: number) => { const r = bar.current!.getBoundingClientRect(); return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * duration; };
  const grab = (edge: 'from' | 'to') => (e: React.PointerEvent) => {
    if (!duration || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setHeld(edge); video.current?.pause();
  };
  const drag = (edge: 'from' | 'to') => (e: React.PointerEvent) => {
    if (held !== edge) return;
    const next = moveEdge(live.current, edge, timeAt(e.clientX), duration);
    setTrim(next);
    const v = video.current; if (v) v.currentTime = next[edge] - (edge === 'to' ? 0.04 : 0);
  };
  const drop = () => { if (!held) return; setHeld(null); onKeep(live.current); video.current?.play().catch(() => {}); };
  const keys = (edge: 'from' | 'to') => (e: React.KeyboardEvent) => {
    const next = nudge(live.current, edge, e.key, e.shiftKey, duration);
    if (!next) return;
    e.preventDefault(); e.stopPropagation();
    setTrim(next); onKeep(next);
    const v = video.current; if (v) v.currentTime = next[edge] - (edge === 'to' ? 0.04 : 0);
  };
  // A click on the strip plays from there, inside the cut.
  const scrub = (e: React.PointerEvent) => { if (!duration || held) return; const v = video.current; if (v) v.currentTime = Math.max(trim.from, Math.min(trim.to - 0.05, timeAt(e.clientX))); };

  const pct = (t: number) => duration ? `${(t / duration) * 100}%` : '0%';
  const cut = isTrimmed(trim, duration);
  return (
    <div className={`film${trimming ? ' is-trimming' : ''}`}>
      <video ref={video} key={file} src={media(file)} poster={media(entry.imageFile) || undefined} controls autoPlay loop muted playsInline aria-label={displayTitle(entry)} />
      {trimming && (
        <div className="strip-wrap">
          <div className={`film-strip ${held ? 'holding' : ''}`} ref={bar} onPointerDown={scrub} aria-label="Trim clip">
            <div className="film-frames">{thumbs.map((t, i) => <img key={i} src={t} alt="" draggable={false} />)}</div>
            {duration > 0 && <>
              <i className="shade" style={{ left: 0, width: pct(trim.from) }} />
              <i className="shade" style={{ left: pct(trim.to), right: 0 }} />
              <i className="kept" style={{ left: pct(trim.from), width: `calc(${pct(trim.to)} - ${pct(trim.from)})` }} />
              <i className="playhead" style={{ left: pct(at) }} />
              {(['from', 'to'] as const).map(edge => (
                <button key={edge} className={`grip ${edge}`} style={{ left: pct(trim[edge]) }} role="slider"
                  aria-label={edge === 'from' ? 'Where it starts' : 'Where it ends'} aria-valuemin={0} aria-valuemax={Math.round(duration * 10) / 10} aria-valuenow={trim[edge]} aria-valuetext={clock(trim[edge])}
                  title={`${edge === 'from' ? 'In' : 'Out'}: drag, or use the arrows (Shift for a second)`}
                  onPointerDown={grab(edge)} onPointerMove={drag(edge)} onPointerUp={drop} onPointerCancel={drop} onKeyDown={keys(edge)} />
              ))}
            </>}
          </div>
          <div className="film-times">
            <span>{clock(trim.from)}</span>
            <span className="len">{duration ? `${clock(trim.to - trim.from)}${cut ? ` of ${clock(duration)}` : ''}` : ''}</span>
            <span>{clock(trim.to)}{onDoneTrim && <> · <button type="button" className="linkish" onClick={onDoneTrim}>Done</button></>}</span>
          </div>
        </div>
      )}
    </div>
  );
}

type Can = Record<FilmFormat, boolean>;
let support: Promise<Can> | null = null;
const MP4_CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.42001f'];
const WEBM_CODECS = ['vp09.00.31.08', 'vp8'];

async function pick(list: string[], w: number, h: number, extra: object = {}): Promise<string | null> {
  const VE = (globalThis as any).VideoEncoder;
  if (!VE) return null;
  for (const codec of list) {
    try { const r = await VE.isConfigSupported({ codec, width: w, height: h, bitrate: exportBitrate(w, h), framerate: 30, ...extra }); if (r.supported) return codec; } catch { /* not this one */ }
  }
  return null;
}

/** What this window can encode. A GIF always; a film where the window has an encoder for it. */
export function filmSupport(): Promise<Can> {
  return support ??= (async () => ({
    mp4: !!await pick(MP4_CODECS, 1280, 720, { avc: { format: 'avc' } }),
    webm: !!await pick(WEBM_CODECS, 1280, 720),
    gif: true,
  }))();
}

/**
 * Draws the kept stretch of a film frame by frame and encodes it. A GIF
 * looks at a dozen frames first to choose its colours, then writes each
 * frame as only what changed. Progress is said from 0 to 1.
 */
export async function encodeFilm(file: string, trim: Trim, format: FilmFormat, progress: (p: number) => void, stop: { stopped: boolean }): Promise<Uint8Array> {
  const v = await hidden(file);
  try {
    await loaded(v);
    const { w, h } = exportSize(v.videoWidth, v.videoHeight, format), fps = exportFps(format), times = frameTimes(trim, fps);
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: format === 'gif' })!;
    const draw = async (t: number) => { await seek(v, t); ctx.drawImage(v, 0, 0, w, h); };
    const halt = () => { if (stop.stopped) throw new Error('stopped'); };

    if (format === 'gif') {
      const pal = new Palette(), look = Math.min(times.length, 12);
      for (let i = 0; i < look; i++) { halt(); await draw(times[Math.floor(i * times.length / look)]); pal.sample(ctx.getImageData(0, 0, w, h).data, 3); progress(0.15 * (i + 1) / look); }
      const gif = new GifWriter(w, h, pal.cut());
      for (let i = 0; i < times.length; i++) { halt(); await draw(times[i]); gif.add(ctx.getImageData(0, 0, w, h).data, 1000 / fps); progress(0.15 + 0.85 * (i + 1) / times.length); }
      return gif.finish();
    }

    const VE = (globalThis as any).VideoEncoder, VF = (globalThis as any).VideoFrame;
    const codec = format === 'mp4' ? await pick(MP4_CODECS, w, h, { avc: { format: 'avc' } }) : await pick(WEBM_CODECS, w, h);
    if (!VE || !codec) throw new Error(`This computer can’t make ${format.toUpperCase()} here. A GIF can always be made.`);
    const chunks: { data: Uint8Array; us: number; key: boolean }[] = [];
    let description: Uint8Array | null = null, failed: Error | null = null;
    const enc = new VE({
      output: (chunk: any, meta: any) => {
        const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
        chunks.push({ data, us: chunk.timestamp, key: chunk.type === 'key' });
        const d = meta?.decoderConfig?.description;
        if (d && !description) description = d instanceof ArrayBuffer ? new Uint8Array(d.slice(0)) : new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
      },
      error: (e: Error) => { failed = e; },
    });
    enc.configure({ codec, width: w, height: h, bitrate: exportBitrate(w, h), framerate: fps, latencyMode: 'quality', ...(format === 'mp4' ? { avc: { format: 'avc' } } : {}) });
    for (let i = 0; i < times.length; i++) {
      halt(); if (failed) throw failed;
      await draw(times[i]);
      const frame = new VF(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      while (enc.encodeQueueSize > 6) await new Promise(r => setTimeout(r, 5));
      progress((i + 1) / times.length * 0.97);
    }
    await enc.flush(); enc.close();
    if (failed) throw failed;
    chunks.sort((a, b) => a.us - b.us);
    if (format === 'mp4') {
      if (!description) throw new Error('The encoder gave no description of the film.');
      return mp4({ width: w, height: h, fps, avcC: description, samples: chunks.map(c => ({ data: c.data, key: c.key })) });
    }
    return webm({ width: w, height: h, codec: codec.startsWith('vp09') ? 'V_VP9' : 'V_VP8', fps, packets: chunks.map(c => ({ data: c.data, ms: c.us / 1000, key: c.key })) });
  } finally { v.removeAttribute('src'); v.load(); }
}

/** The side of a recording's page: the cut in words, and the three ways out. */
export function FilmExport({ entry, file, trim, duration, onWhole, onFrame, toast }: {
  entry: Entry; file: string; trim: Trim; duration: number; onWhole: () => void; onFrame?: () => void; toast: (t: string) => void;
}) {
  const [can, setCan] = useState<Can | null>(null);
  const [busy, setBusy] = useState<{ format: FilmFormat; p: number } | null>(null);
  const stop = useRef({ stopped: false });
  useEffect(() => { let on = true; filmSupport().then(c => on && setCan(c)); return () => { on = false; stop.current.stopped = true; }; }, []);
  const cut = duration > 0 && isTrimmed(trim, duration);

  const go = async (format: FilmFormat) => {
    if (busy || !duration) return;
    stop.current = { stopped: false };
    setBusy({ format, p: 0 });
    try {
      const bytes = await encodeFilm(file, trimOf(trim, duration), format, p => setBusy({ format, p }), stop.current);
      const r = await call<{ path?: string; error?: string } | null>('filmOut', bytes.buffer, format, entry.id);
      if (r?.error) toast(r.error); else if (r) toast(`${format.toUpperCase()} saved`);
    } catch (e) {
      if (!stop.current.stopped) toast(e instanceof Error ? e.message : 'That film couldn’t be made.');
    } finally { setBusy(null); }
  };

  return (
    <div className="f-film">
      <div className="f-film-cut">
        <span className="f-label">Cut</span>
        {cut ? <><span className="mono">{clock(trim.from)} – {clock(trim.to)}</span><button className="linkish" onClick={onWhole}>Whole film</button></>
          : <span className="quiet">The whole film. Drag the handles under it to cut.</span>}
      </div>
      {!onWeb && (
        <div className="f-film-out" role="group" aria-label="Export the recording">
          {FORMATS.map(f => {
            const off = can ? !can[f.id] : true;
            return (
              <button key={f.id} disabled={!!busy || off || !duration} onClick={() => go(f.id)} title={can && off ? `This computer has no ${f.name} encoder Ghast can use` : f.note}
                className={busy?.format === f.id ? 'busy' : ''} style={busy?.format === f.id ? { ['--p' as any]: busy.p } : undefined}>
                <b>{f.name}</b><span>{f.note}</span><em>{busy?.format === f.id ? `${Math.round(busy.p * 100)}%` : 'Export'}</em>
              </button>
            );
          })}
        </div>
      )}
      {busy && <button className="linkish" onClick={() => { stop.current.stopped = true; }}>Stop</button>}
      {can && !can.mp4 && !onWeb && <p className="quiet small">MP4 needs an H.264 encoder this computer doesn’t offer Ghast. WebM and GIF still work.</p>}
      {onFrame && <button className="btn f-frame-poster" onClick={onFrame}>Frame the poster</button>}
    </div>
  );
}
