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
