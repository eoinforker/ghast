import { type CSSProperties, useEffect, useRef } from 'react';
const BODY = 'M24 62C24 32 40 14 60 14s36 18 36 48v38c0 6-6 7-10 2l-6-7c-2-2.5-6-2.5-8 0l-6 7c-3 3.5-9 3.5-12 0l-6-7c-2-2.5-6-2.5-8 0l-6 7c-4 5-10 4-10-2Z';

export type GhostMood = 'idle' | 'happy' | 'curious' | 'wink' | 'sleepy' | 'shy';
export type Mood = GhostMood | 'proud';

const resolveMood = (mood?: Mood, fallback: GhostMood = 'idle'): GhostMood =>
  !mood ? fallback : mood === 'proud' ? 'happy' : mood;

const ovalCut = (cx: number, cy: number, rx = 8, ry = 10) =>
  `M${cx} ${cy - ry}a${rx} ${ry} 0 1 0 0 ${ry * 2} ${rx} ${ry} 0 1 0 0 ${-ry * 2}Z`;
const happyCut = (x: number) =>
  `M${x - 9.5} 56.5Q${x} 41.5 ${x + 9.5} 56.5A2.9 2.9 0 0 1 ${x + 5.2} 60.2Q${x} 50.5 ${x - 5.2} 60.2A2.9 2.9 0 0 1 ${x - 9.5} 56.5Z`;
const sleepyCut = (x: number) =>
  `M${x - 9.2} 54.8Q${x} 66.8 ${x + 9.2} 54.8A2.6 2.6 0 0 0 ${x + 5.8} 51.2Q${x} 58.8 ${x - 5.8} 51.2A2.6 2.6 0 0 0 ${x - 9.2} 54.8Z`;

function markEyes(mood: GhostMood): string {
  switch (mood) {
    case 'happy': return happyCut(46) + happyCut(74);
    case 'curious': return ovalCut(51, 52) + ovalCut(79, 52);
    case 'wink': return ovalCut(46, 54) + happyCut(74);
    case 'sleepy': return sleepyCut(46) + sleepyCut(74);
    case 'shy': return ovalCut(47.5, 44, 7, 8.5) + ovalCut(72.5, 44, 7, 8.5);
    default: return ovalCut(46, 54) + ovalCut(74, 54);
  }
}

/** The mark: the ghost in one colour, eyes cut out. Menu bar, wordmark, icons. */
export const Mark = ({ size = 18, mood = 'idle', className = '', style }: {
  size?: number; mood?: GhostMood; className?: string; style?: CSSProperties;
}) => (
  <svg
    className={`mark${className ? ` ${className}` : ''}`}
    width={size}
    height={size}
    viewBox="8 4 104 108"
    data-mood={mood}
    style={style}
    aria-hidden
  >
    <path fill="currentColor" fillRule="evenodd" d={`${BODY}${markEyes(mood)}`} />
  </svg>
);

const happyArc = (x: number) => `M${x - 8.5} 58.5Q${x} 45.5 ${x + 8.5} 58.5`;
const sleepyArc = (x: number) => `M${x - 8.5} 53.5Q${x} 63 ${x + 8.5} 53.5`;

/**
 * Ghast itself: the same silhouette as the mark, with eyes that can do a
 * little. One flat colour (--ghost) and nothing else: no arms, no props.
 * It is still, and now and then it says how things are going.
 */
export function Ghost({ size = 48, mood = 'idle' }: { size?: number; mood?: Mood }) {
  const m = resolveMood(mood, 'idle');
  const line = { fill: 'none', stroke: 'var(--eye)', strokeWidth: 5.8, strokeLinecap: 'round' as const };
  const open = m === 'idle' || m === 'curious' || m === 'shy';
  const renderEyes = () => {
    switch (m) {
      case 'happy':
        return <><path d={happyArc(46)} {...line} /><path d={happyArc(74)} {...line} /></>;
      case 'curious':
        return <><ellipse cx={51} cy={52} rx="8" ry="10" fill="var(--eye)" /><ellipse cx={79} cy={52} rx="8" ry="10" fill="var(--eye)" /></>;
      case 'wink':
        return <><ellipse cx={46} cy={54} rx="8" ry="10" fill="var(--eye)" /><path d={happyArc(74)} {...line} /></>;
      case 'sleepy':
        return <><path d={sleepyArc(46)} {...line} /><path d={sleepyArc(74)} {...line} /></>;
      case 'shy':
        return <><ellipse cx={47.5} cy={44} rx="7" ry="8.5" fill="var(--eye)" /><ellipse cx={72.5} cy={44} rx="7" ry="8.5" fill="var(--eye)" /></>;
      default:
        return <><ellipse cx={46} cy={54} rx="8" ry="10" fill="var(--eye)" /><ellipse cx={74} cy={54} rx="8" ry="10" fill="var(--eye)" /></>;
    }
  };
  return (
    <svg className={`ghost ${m}`} width={size} height={size} viewBox="-4 -8 128 128" data-mood={m} role="img" aria-label="Ghast">
      <g className="g-all">
        <path d={BODY} fill="currentColor" />
        <g className={open ? 'g-eyes' : ''}>{renderEyes()}</g>
      </g>
      {m === 'sleepy' && <g className="g-zzz" fill="currentColor"><path d="M100 14h9l-9 10h9" fill="none" stroke="currentColor" strokeWidth="2.500" strokeLinecap="round" strokeLinejoin="round" /><path d="M113 0h6l-6 7h6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></g>}
    </svg>
  );
}

const mascotHappyArc = (x: number) => `M${x - 7.5} 58Q${x} 46.5 ${x + 7.5} 58`;
const mascotSleepyArc = (x: number) => `M${x - 7.5} 53Q${x} 61.5 ${x + 7.5} 53`;

/**
 * The mascot, as on the site's hero: the same silhouette drawn as one line, with two ink eyes. It draws itself once and
 * blinks as its eyes open; after that only its eyes move, a few pixels toward the pointer. Under reduced motion it is
 * simply there, still. `smile` draws a small smile under the eyes (a why has landed).
 */
export function Mascot({ size, className = '', label, smile, mood }: {
  size?: number; className?: string; label?: string; smile?: boolean; mood?: GhostMood;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => follow(ref.current), []);
  const m: GhostMood = mood ?? (smile ? 'happy' : 'idle');
  const box = size ? { width: size, height: size } : undefined;
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const };
  const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 4.4, strokeLinecap: 'round' as const, style: { fill: 'none' } as CSSProperties };
  const renderEyes = () => {
    switch (m) {
      case 'happy':
        return <><path d={mascotHappyArc(46)} {...stroke} /><path d={mascotHappyArc(74)} {...stroke} /></>;
      case 'curious':
        return <><ellipse cx="51" cy="52" rx="6" ry="8" /><ellipse cx="79" cy="52" rx="6" ry="8" /></>;
      case 'wink':
        return <><ellipse cx="46" cy="54" rx="6" ry="8" /><path d={mascotHappyArc(74)} {...stroke} /></>;
      case 'sleepy':
        return <><path d={mascotSleepyArc(46)} {...stroke} /><path d={mascotSleepyArc(74)} {...stroke} /></>;
      case 'shy':
        return <><ellipse cx="47.5" cy="44" rx="5.4" ry="7" /><ellipse cx="72.5" cy="44" rx="5.4" ry="7" /></>;
      default:
        return <><ellipse cx="46" cy="54" rx="6" ry="8" /><ellipse cx="74" cy="54" rx="6" ry="8" /></>;
    }
  };
  return (
    <span ref={ref} className={`gh ${smile ? 'smiling' : ''} ${className}`} data-mood={m} style={box} {...a11y}>
      <svg className="sketch" viewBox="8 4 104 108" focusable="false">
        <path className="sk-body" pathLength={1} d={BODY} />
        <g className="sk-eye">{renderEyes()}</g>
        <path className="sk-smile" pathLength={1} d="M51 70 Q60 78 69 70" />
      </svg>
    </span>
  );
}

// One listener for every line ghost on the page: each one's eyes turn toward the pointer, at most a few pixels.
const watching = new Set<HTMLElement>();
let px = 0, py = 0, frame = 0;
const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
function look() {
  frame = 0;
  for (const el of watching) {
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > innerHeight) continue;
    const dx = px - (r.left + r.width / 2), dy = py - (r.top + r.height * .45), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 160);
    el.style.setProperty('--ex', (dx / d * 3.5 * k).toFixed(2) + 'px'); el.style.setProperty('--ey', (dy / d * 3.5 * k).toFixed(2) + 'px');
  }
}
const moved = (e: PointerEvent) => { px = e.clientX; py = e.clientY; if (!frame) frame = requestAnimationFrame(look); };
function follow(el: HTMLElement | null) {
  if (!el || still()) return;
  if (!watching.size) document.addEventListener('pointermove', moved, { passive: true });
  watching.add(el);
  return () => { watching.delete(el); if (!watching.size) document.removeEventListener('pointermove', moved); };
}
