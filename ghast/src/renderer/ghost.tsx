import { useEffect, useRef } from 'react';
const BODY = 'M24 62C24 32 40 14 60 14s36 18 36 48v38c0 6-6 7-10 2l-6-7c-2-2.5-6-2.5-8 0l-6 7c-3 3.5-9 3.5-12 0l-6-7c-2-2.5-6-2.5-8 0l-6 7c-4 5-10 4-10-2Z';

export type Mood = 'happy' | 'curious' | 'proud' | 'sleepy' | 'wink';

/** The mark: the ghost in one colour, eyes cut out. Menu bar, wordmark, icons. */
export const Mark = ({ size = 18 }: { size?: number }) => (
  <svg className="mark" width={size} height={size} viewBox="8 4 104 108" aria-hidden>
    <path fill="currentColor" fillRule="evenodd" d={`${BODY}M46 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20ZM74 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20Z`} />
  </svg>
);

const arc = (x: number) => `M${x - 8} 58q8-11 16 0`;
const shut = (x: number) => `M${x - 8} 55h16`;

/**
 * Ghast itself: the same silhouette as the mark, with eyes that can do a
 * little. One flat colour (--ghost) and nothing else: no arms, no props.
 * It is still, and now and then it says how things are going.
 */
export function Ghost({ size = 48, mood = 'happy' }: { size?: number; mood?: Mood }) {
  const dx = mood === 'curious' ? 4 : 0, dy = mood === 'curious' ? -3 : 0;
  const line = { fill: 'none', stroke: 'var(--eye)', strokeWidth: 5.5, strokeLinecap: 'round' as const };
  const eye = (x: number, kind: 'open' | 'arc' | 'shut') =>
    kind === 'open' ? <ellipse cx={x + dx} cy={54 + dy} rx="8" ry="10" fill="var(--eye)" />
      : <path d={kind === 'arc' ? arc(x) : shut(x)} {...line} />;
  const left = mood === 'proud' ? 'arc' : mood === 'sleepy' ? 'shut' : 'open';
  const right = mood === 'proud' || mood === 'wink' ? 'arc' : mood === 'sleepy' ? 'shut' : 'open';
  return (
    <svg className={`ghost ${mood}`} width={size} height={size} viewBox="-4 -8 128 128" role="img" aria-label="Ghast">
      <g className="g-all">
        <path d={BODY} fill="currentColor" />
        <g className={left === 'open' && right === 'open' ? 'g-eyes' : ''}>{eye(46, left)}{eye(74, right)}</g>
      </g>
      {mood === 'sleepy' && <g className="g-zzz" fill="currentColor"><path d="M100 14h9l-9 10h9" fill="none" stroke="currentColor" strokeWidth="2.500" strokeLinecap="round" strokeLinejoin="round" /><path d="M113 0h6l-6 7h6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></g>}
    </svg>
  );
}

/**
 * The mascot, as on the site's hero: the same silhouette drawn as one line, with two ink eyes. It draws itself once and
 * blinks as its eyes open; after that only its eyes move, a few pixels toward the pointer. Under reduced motion it is
 * simply there, still. `smile` draws a small smile under the eyes (a why has landed).
 */
export function Mascot({ size, className = '', label, smile }: { size?: number; className?: string; label?: string; smile?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => follow(ref.current), []);
  const box = size ? { width: size, height: size } : undefined;
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const };
  return (
    <span ref={ref} className={`gh ${smile ? 'smiling' : ''} ${className}`} style={box} {...a11y}>
      <svg className="sketch" viewBox="8 4 104 108" focusable="false">
        <path className="sk-body" pathLength={1} d={BODY} />
        <ellipse className="sk-eye" cx="46" cy="54" rx="6" ry="8" /><ellipse className="sk-eye" cx="74" cy="54" rx="6" ry="8" />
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
