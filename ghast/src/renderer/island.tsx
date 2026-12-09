import { useEffect, useRef, useState } from 'react';
import { displayTitle, Entry, KIND_LABEL } from '../core/types';
import { call, ghast, media } from './api';
import { useVoiceRecorder, Waveform } from './voice';
import { voiceClock } from '../core/voice';

type State =
  | { type: 'hidden' }
  | { type: 'card'; entry: Entry; ask: boolean; text?: string; projects?: string[] }
  | { type: 'kept'; entry: Entry; line: string }
  | { type: 'toast'; text: string; action?: string }
  | { type: 'recording'; sourceId: string; rect: Rect; display: Rect }
  | { type: 'nudge' }
  | { type: 'review'; moments: number; questions: number };
interface Rect { x: number; y: number; width: number; height: number }

import { Ghost, Mood } from './parts';
const Mark = ({ mood = 'happy' as Mood, size = 24 }: { mood?: Mood; size?: number }) => <Ghost size={size} mood={mood} />;

/** The pill at the top centre of the screen. */
export function IslandView() {
  const [state, setState] = useState<State & { mac?: boolean }>({ type: 'hidden' });
  const [shown, setShown] = useState<State & { mac?: boolean }>({ type: 'hidden' });
  const [open, setOpen] = useState(false);

  useEffect(() => ghast.on('island:state', (s: State) => setState(s)), []);
  useEffect(() => {
    if (state.type === 'hidden') { setOpen(false); return; }
    setShown(state);
    const t = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(t);
  }, [state]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') call('island:dismiss'); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const s = shown;
  return (
    <div className={`island ${open ? 'open' : ''} ${s.type} ${s.mac ? 'mac' : ''}`}>
      {s.type === 'card' && <Card key={s.entry.id} entry={s.entry} ask={s.ask} text={s.text} projects={s.projects} mac={!!s.mac} />}
      {s.type === 'kept' && <Kept entry={s.entry} line={s.line} />}
      {s.type === 'toast' && <button className="row" onClick={() => call('island:action', s.action ?? 'open')}><Mark /><span>{s.text}</span>{s.action === 'screen-access' && <b>Open Settings</b>}</button>}
      {s.type === 'nudge' && <div className="row"><Mark mood="curious" /><button className="grow" onClick={() => call('island:action', 'capture')}>Capture this step?</button><button className="x" onClick={() => call('island:dismiss')} aria-label="Not now">Not now</button></div>}
      {s.type === 'review' && <div className="row"><Mark mood="proud" /><button className="grow" onClick={() => call('island:action', 'review')}>{s.moments} moments this week{s.questions ? ` · ${s.questions} quick question${s.questions === 1 ? '' : 's'}` : ''}</button><button className="x" onClick={() => call('island:dismiss')}>Later</button></div>}
      {s.type === 'recording' && <Recorder key={s.sourceId + s.rect.x + s.rect.y} {...s} />}
    </div>
  );
}

function Card({ entry, ask, text, projects, mac }: { entry: Entry; ask: boolean; text?: string; projects?: string[]; mac: boolean }) {
  // A why can be said instead of typed: hold Alt (⌥ on a Mac) and speak, let go to keep it. It is kept as the voice it is.
  const [kept, setKept] = useState<{ seconds: number; peaks: number[] } | null>(null);
  const [into, setInto] = useState(entry.project);
  const voice = useVoiceRecorder(async said => {
    const r = await call<{ seconds: number } | null>('island:voice', entry.id, said.wav, said.peaks);
    if (r) setKept({ seconds: r.seconds, peaks: said.peaks });
  });
  useEffect(() => {
    if (!ask) return;
    const down = (e: KeyboardEvent) => { if (e.key === 'Alt' && !e.repeat) { e.preventDefault(); call('island:hold'); voice.start(); } };
    const up = (e: KeyboardEvent) => { if (e.key === 'Alt') { e.preventDefault(); voice.end(); } };
    // Let go of the key outside the card, or the card loses the keyboard: the note ends there, and is kept.
    const lost = () => voice.end();
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', lost);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', lost); };
  }, [ask]);
  const listening = voice.state === 'listening' || voice.state === 'opening';
  const [why, setWhy] = useState('');
  const [pivot, setPivot] = useState(!!entry.pivot);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ask) setTimeout(() => input.current?.focus(), 120); }, [ask]);
  // Words typed here are the person's. If another capture takes this card's place before Enter, they stay with
  // the capture they were about. Escape is the way to say they aren't wanted.
  const draft = useRef(''), done = useRef(false);
  draft.current = why;
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') done.current = true; };
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('keydown', key, true); if (!done.current && draft.current.trim()) call('island:keep', entry.id, draft.current); };
  }, []);
  const title = displayTitle(entry);
  const chips = (projects?.length ?? 0) > 1 ? projects! : [];
  const moveTo = (p: string) => { if (p === into) return; setInto(p); call('island:move', entry.id, p); };
  return (
    <div className="card">
      <div className="top">
        <Mark mood="wink" size={26} />
        {entry.imageFile ? <img src={media(entry.imageFile)} alt="" /> : <div className="ph">{entry.kind === 'text' ? '“”' : entry.kind === 'link' ? '↗' : '·'}</div>}
        <div className="what">
          <span className="kept">{into !== entry.project ? `Kept in ${into}` : (text ?? `Kept in ${into}`)}</span>
          <span className="name">{title === KIND_LABEL[entry.kind] && entry.sourceApp ? `${title} · ${entry.sourceApp}` : title}</span>
        </div>
        <button className={`pin ${pivot ? 'on' : ''}`} title="Mark as a turning point" onClick={() => { setPivot(!pivot); call('island:pivot', entry.id, !pivot); call('island:hold'); }}>◆</button>
      </div>
      {chips.length > 0 && (
        <div className="chips" role="radiogroup" aria-label="Move to project">
          {chips.map(p => <button key={p} type="button" role="radio" aria-checked={p === into} className={p === into ? 'on' : ''} onClick={() => moveTo(p)}>{p}</button>)}
        </div>
      )}
      {ask && (listening
        ? <div className="say" role="status" aria-label="Listening. Let go to keep it."><i className="dot" /><Waveform peaks={voice.levels} live /><span className="time">{voiceClock(voice.seconds)}</span><span className="hint">let go to keep</span></div>
        : <form onSubmit={e => { e.preventDefault(); done.current = true; call('island:why', entry.id, why); }}>
            <input ref={input} value={why} placeholder={lateWhy()} onChange={e => { setWhy(e.target.value); call('island:hold'); }} />
            <kbd>↵</kbd>
            <button type="button" className="mic" aria-label={`Hold to say it (or hold ${mac ? '⌥' : 'Alt'})`} title={`Hold to say it, or hold ${mac ? '⌥' : 'Alt'}`}
              onPointerDown={e => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); call('island:hold'); voice.start(); }} onPointerUp={() => voice.end()} onPointerCancel={() => voice.end()}>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true"><rect x="5.5" y="1.5" width="5" height="8.5" rx="2.5" /><path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2" /></svg>
            </button>
          </form>)}
      {ask && !listening && (kept
        ? <div className="said"><Waveform peaks={kept.peaks} /><span>Your voice is kept · {voiceClock(kept.seconds)}</span></div>
        : <div className="said quiet">{voice.state === 'denied' ? 'The microphone isn’t available to Ghast.' : `Or hold ${mac ? '⌥' : 'Alt'} and say it`}</div>)}
    </div>
  );
}

/** The right word at the right time (MOTION.md 5.4): after eleven at night the island asks it the way a friend would. */
const lateWhy = (at = new Date()) => at.getHours() >= 23 || at.getHours() < 4 ? 'Late one. Why this? (esc to skip)' : 'Why? One line, or esc to skip';

/** A why kept with a capture: a commit. The picture, the line that says so, and the person's own words, for a moment. */
function Kept({ entry, line }: { entry: Entry; line: string }) {
  return (
    <div className="commit" role="status">
      <Mark mood="wink" size={26} />
      {entry.imageFile ? <img src={media(entry.imageFile)} alt="" /> : <div className="ph">{entry.kind === 'text' ? '“”' : '·'}</div>}
      <div className="what">
        <span className="kept">{line}</span>
        <q className="why">{entry.rationale.trim()}</q>
      </div>
      <svg className="tick" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9.5l3.2 3L14 5.5" pathLength={1} /></svg>
    </div>
  );
}

/** Records the chosen area: the screen's stream, cropped on a canvas, into a film. */
function Recorder({ sourceId, rect, display }: { sourceId: string; rect: Rect; display: Rect }) {
  const [seconds, setSeconds] = useState(0);
  const stop = useRef<() => void>(() => {});

  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    const started = performance.now();
    const tick = setInterval(() => setSeconds(Math.floor((performance.now() - started) / 1000)), 250);
    (async () => {
      let stream: MediaStream;
      try {
        stream = await (navigator.mediaDevices as any).getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: sourceId, maxFrameRate: 30 } } });
      } catch { call('island:recorded', null, null, 'webm', 0); return; }
      if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
      const video = document.createElement('video');
      video.srcObject = stream; video.muted = true;
      await video.play();
      const sx = video.videoWidth / display.width, sy = video.videoHeight / display.height;
      const canvas = document.createElement('canvas');
      // Even sizes: encoders need them.
      canvas.width = Math.max(2, Math.round(rect.width * sx / 2) * 2);
      canvas.height = Math.max(2, Math.round(rect.height * sy / 2) * 2);
      const ctx = canvas.getContext('2d')!;
      const draw = () => { ctx.drawImage(video, rect.x * sx, rect.y * sy, rect.width * sx, rect.height * sy, 0, 0, canvas.width, canvas.height); raf = requestAnimationFrame(draw); };
      draw();
      const poster: Promise<Blob | null> = new Promise(r => setTimeout(() => canvas.toBlob(r, 'image/png'), 150));
      const type = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) ?? 'video/webm';
      const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 8_000_000 });
      const chunks: Blob[] = [];
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = async () => {
        cancelAnimationFrame(raf);
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunks, { type });
        const p = await poster;
        call('island:recorded', await blob.arrayBuffer(), p ? await p.arrayBuffer() : null, type.includes('mp4') ? 'mp4' : 'webm', (performance.now() - started) / 1000, { width: canvas.width, height: canvas.height });
      };
      rec.start(500);
      stop.current = () => { if (rec.state !== 'inactive') rec.stop(); };
    })();
    const off = ghast.on('recording:stop', () => stop.current());
    // If the recorder is ever taken off the island while it runs, the film is finished and kept, not left running unseen.
    return () => { cancelled = true; clearInterval(tick); off(); stop.current(); };
  }, [sourceId]);

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0'), ss = String(seconds % 60).padStart(2, '0');
  return <div className="row rec"><i className="dot" /><span className="time">{mm}:{ss}</span><button className="stop" onClick={() => stop.current()}>Stop</button></div>;
}
