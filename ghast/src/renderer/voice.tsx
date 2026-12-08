import { useEffect, useRef, useState } from 'react';
import { HOLD_MS, MAX_VOICE, MIN_VOICE, PEAKS, Voice, peaksOf, resample, voiceClock, wav } from '../core/voice';
import { media } from './api';

// A why said aloud. On the island's card the person holds a key and
// speaks; letting go keeps it. What is kept is their voice, as a small
// WAV on the block, with its loudness for a waveform. The rules are in
// core/voice.ts; the main process keeps the file (src/main/media.ts).

export interface Said { wav: ArrayBuffer; peaks: number[]; seconds: number }

/**
 * The microphone, held open only while the key is: a moment after it goes
 * down (so a tap does nothing) until it comes up, or a minute has passed.
 * `levels` is how loud it is now, for drawing as it is said.
 */
export function useVoiceRecorder(onSaid: (s: Said) => void) {
  const [state, setState] = useState<'idle' | 'opening' | 'listening' | 'denied'>('idle');
  const [levels, setLevels] = useState<number[]>([]);
  const [seconds, setSeconds] = useState(0);
  const run = useRef<{ stop: () => void } | null>(null), timer = useRef(0), said = useRef(onSaid);
  said.current = onSaid;

  const start = () => {
    if (run.current || timer.current) return;
    timer.current = window.setTimeout(open, HOLD_MS);
  };
  const open = async () => {
    timer.current = 0;
    setState('opening'); setLevels([]); setSeconds(0);
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false }); }
    catch { setState('denied'); return; }
    const ctx = new AudioContext(), source = ctx.createMediaStreamSource(stream);
    // A ScriptProcessor is old, but it needs no module loaded from elsewhere, which this window's policy wouldn't allow.
    const tap = ctx.createScriptProcessor(4096, 1, 1), chunks: Float32Array[] = [], loud: number[] = [];
    let ended = false;
    const began = performance.now();
    tap.onaudioprocess = ev => {
      if (ended) return;
      const data = ev.inputBuffer.getChannelData(0);
      chunks.push(new Float32Array(data));
      let peak = 0; for (let i = 0; i < data.length; i += 16) peak = Math.max(peak, Math.abs(data[i]));
      loud.push(peak); setLevels(loud.slice(-PEAKS)); setSeconds((performance.now() - began) / 1000);
      if ((performance.now() - began) / 1000 >= MAX_VOICE) stop();
    };
    source.connect(tap); tap.connect(ctx.destination);
    const stop = () => {
      if (ended) return;
      ended = true; run.current = null;
      tap.disconnect(); source.disconnect(); stream.getTracks().forEach(t => t.stop());
      const rate = ctx.sampleRate; ctx.close().catch(() => {});
      const n = chunks.reduce((s, c) => s + c.length, 0), all = new Float32Array(n);
      let at = 0; for (const c of chunks) { all.set(c, at); at += c.length; }
      setState('idle');
      const secs = n / rate;
      if (secs < MIN_VOICE) return;
      const file = wav(resample(all, rate));
      said.current({ wav: file.buffer as ArrayBuffer, peaks: peaksOf(loud), seconds: secs });
    };
    run.current = { stop };
    setState('listening');
  };
  const end = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = 0; return; }
    run.current?.stop();
  };
  useEffect(() => () => { clearTimeout(timer.current); run.current?.stop(); }, []);
  return { state, levels, seconds, start, end };
}

/** Loudness as bars. */
export function Waveform({ peaks, played = 0, live }: { peaks: number[]; played?: number; live?: boolean }) {
  const n = live ? PEAKS : Math.max(1, peaks.length);
  return (
    <svg className={`wave ${live ? 'live' : ''}`} viewBox={`0 0 ${n * 4} 24`} preserveAspectRatio="none" aria-hidden="true">
      {peaks.map((p, i) => { const h = Math.max(2, p * 22); return <rect key={i} x={i * 4 + 0.5} y={12 - h / 2} width="2.4" height={h} rx="1.2" className={!live && i / n < played ? 'on' : ''} />; })}
    </svg>
  );
}

/** A voice note on its block: play it, see how long, take it off. What a model heard is said apart, as the model's. */
export function VoiceNote({ voice, onRemove }: { voice: Voice; onRemove?: () => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false), [played, setPlayed] = useState(0);
  const toggle = () => { const a = audio.current; if (!a) return; if (a.paused) a.play().catch(() => {}); else a.pause(); };
  return (
    <div className="voice">
      <div className="voice-row">
        <button className="voice-play" onClick={toggle} aria-label={playing ? 'Pause the voice note' : 'Play the voice note'}>
          <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">{playing ? <path d="M5 3.5v9M11 3.5v9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /> : <path d="M5 3v10l8.5-5Z" fill="currentColor" />}</svg>
        </button>
        <Waveform peaks={voice.peaks} played={played} />
        <span className="mono">{voiceClock(voice.seconds)}</span>
        {onRemove && <button className="voice-x" onClick={onRemove} aria-label="Take the voice note off" title="Take the voice note off">×</button>}
        <audio ref={audio} src={media(voice.file)} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setPlayed(0); }}
          onTimeUpdate={e => setPlayed(e.currentTarget.currentTime / Math.max(0.1, voice.seconds))} />
      </div>
      {voice.heard && <p className="voice-heard"><span className="f-label">Heard</span>{voice.heard}</p>}
    </div>
  );
}
