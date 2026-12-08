import { useMemo } from 'react';
import { Shape, avatarOf } from '../core/avatar';
import { KEEPSAKE_ART } from '../core/keepsakeart';
import type { KeepsakeKind } from '../core/rewards';

const shape = (s: Shape, i: number) => s.t === 'ellipse' ? <ellipse key={i} cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} fill={s.fill} />
  : <path key={i} d={s.d} fill={s.fill ?? 'none'} stroke={s.stroke} strokeWidth={s.stroke ? s.w ?? 2 : undefined} strokeLinecap="round" strokeLinejoin="round" />;

/**
 * Someone's ghost: drawn from their handle and from how much they have kept, the same here as on their web page
 * (the rules are in core/avatar.ts). Its colours are its own, so it looks the same by day and by night.
 */
export function Avatar({ handle, kept = 0, size = 96 }: { handle: string; kept?: number; size?: number }) {
  const a = useMemo(() => avatarOf(handle, kept), [handle, kept]);
  return (
    <svg className="avatar" width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={handle ? `@${handle}’s ghost` : 'Your ghost'}>
      <rect width="120" height="120" fill={a.tint.bg} />
      {a.around.map(shape)}
      <g transform={a.fit}>{a.ghost.map(shape)}</g>
    </svg>
  );
}

/** A keepsake's small drawn object: ink hairlines and one touch of the highlighter. */
export const KeepsakeArt = ({ kind, size = 44 }: { kind: KeepsakeKind; size?: number }) => (
  <svg className="keepsake-art" width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {(KEEPSAKE_ART[kind] ?? []).map((s, i) => <path key={i} d={s.d} className={s.as === 'mark' ? 'mk' : undefined} />)}
  </svg>
);
