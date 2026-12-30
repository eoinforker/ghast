import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Room, addRoom, roomsWith, toggleInRoom } from '../core/rooms';
import { Thread, relatedOrNear } from '../core/sense';
import { playerOf } from '../core/embed';
import { colorDistance, highlightParts } from '../core/find';
import { findBacklinks, outgoingMentions, toggleLink } from '../core/links';
import { Entry, KIND_LABEL, ThemeBoard, displayTitle, isAutomatic, isVideoFile, validTiny } from '../core/types';
import { ago, call, fmtDay, fmtTime, media, onWeb, thumb } from './api';
import { OnComputer } from './web';
import { layered, useLayer, useSheetDrag } from './dialog';
import { Anchor, pointRect, useAnchored } from './anchor';
import { marks, selection, useMarks } from './selection';
import { Zoomable } from './zoomable';
import { Studio } from './views/studio';
import { CropStage } from './views/crop';
import { FilmExport, FilmStage } from './views/film';
import { ProvenanceRail } from './views/provenance';
import { VoiceNote } from './voice';
import { nativeHaptic, nativeShareFile } from './native-bridge';
import { trimOf, trimToKeep } from '../core/film';
import type { CropRect } from '../core/crop';
import type { Trim } from '../core/film';
import type { FrameStyle } from '../core/frame';
import type { ProjectMeta } from '../core/types';

function sourceOf(e: Entry): { label: string; href?: string; path?: string } | null {
  if (e.link) {
    if (/figma\.com/.test(e.link)) return { label: e.label ? `${e.label} in Figma` : 'Open in Figma', href: e.link };
    let host = e.link;
    try { host = new URL(e.link).hostname.replace(/^www\./, ''); } catch { /* keep */ }
    return { label: host, href: e.link };
  }
  if (e.previewURL) return { label: 'Running build', href: e.previewURL };
  if (e.snapshot && e.codeRoot) return { label: `Commit ${e.snapshot.slice(0, 7)} in ${e.codeRoot.split(/[\\/]/).pop()}`, path: e.codeRoot };
  if (e.sourcePath) return { label: e.sourcePath.split(/[\\/]/).pop()!, path: e.sourcePath };
  return null;
}

function keptLine(e: Entry, entries: Entry[], p?: ProjectMeta | null): string {
  if (!e.rationale?.trim()) return '';
  const d = e.direction ? p?.directions?.find(x => x.id === e.direction) ?? null : null;
  const together = e.commit ? entries.filter(x => x.commit === e.commit).length : 1;
  return ['Kept with a reason', together > 1 ? `together with ${together - 1} other${together === 2 ? '' : 's'}` : '', d ? `on ${d.name}` : ''].filter(Boolean).join(' · ');
}

export const Icon = ({ d, size = 16, fill = 'none' }: { d: string; size?: number; fill?: string }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill={fill} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);

const LOUPE_TILES: readonly { x: number; y: number; fill: string }[] = [
  { x: 4.5, y: 4.5, fill: 'var(--ink)' },
  { x: 9.2, y: 4.5, fill: '#c45335' },
  { x: 4.5, y: 9.2, fill: '#d69b3a' },
  { x: 9.2, y: 9.2, fill: '#0c7a57' },
];

/** Shared 4-quadrant Ghast Colour Loupe icon used across Topbar, Search, and Explore. */
export function ColorLoupeIcon({ size = 18 }: { size?: number } = {}) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="9" cy="9" r="6.75" stroke="currentColor" strokeWidth="1.5" />
      {LOUPE_TILES.map((tile, idx) => (
        <rect
          key={idx}
          x={tile.x}
          y={tile.y}
          width="3.8"
          height="3.8"
          rx="1"
          fill={tile.fill}
        />
      ))}
      <path d="M14.1 14.1L17.6 17.6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export const I = {
  lock: 'M4.5 7.5h7v6h-7Zm1.5 0V5.5a2 2 0 0 1 4 0v2',
  globe: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM2 8h12M8 2c1.8 1.9 2.5 3.9 2.5 6S9.8 12.1 8 14M8 2C6.2 3.9 5.5 5.9 5.5 8s.7 4.1 2.5 6',
  people: 'M6 7.5a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6ZM1.8 13c.4-2.3 2.1-3.6 4.2-3.6s3.8 1.3 4.2 3.6M10.5 3.2a2.2 2.2 0 0 1 0 4.2M12 9.6c1.2.5 2 1.6 2.2 3.4',
  search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10Zm3.6-1.4L14 14',
  back: 'M13 8H3m4-4L3 8l4 4', more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
  note: 'M3 4h10M3 8h10M3 12h6',
  link: 'M6.6 9.4a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.8.8M9.4 6.6a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.8-.8',
  clip: 'M13 7.5 8 12.5A3 3 0 0 1 3.5 8l5-5a2 2 0 0 1 3 3l-5 5A1 1 0 0 1 5 9.5L9.5 5',
  shuffle: 'M2 4h2.5c3 0 4 8 7 8H14m-2-2 2 2-2 2M2 12h2.5c1 0 1.8-.9 2.5-2M14 4h-2.5c-1 0-1.800.9-2.500 2M12 2l2 2-2 2',
  rec: 'M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z', git: 'M5 5.500v5M5 5.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3Zm0 5a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0 3Zm6-3a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3Zm0 0c0 2-6 1-6 3', arrow: 'M3 8h10m-4-4 4 4-4 4',
  close: 'M3.5 3.5l9 9m0-9l-9 9',
  check: 'M3.5 8.5l3 3 6-7',
  left: 'M10 3 5 8l5 5', right: 'M6 3l5 5-5 5',
  star: 'M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6Z',
  out: 'M6.5 3.5h-3v9h9v-3M9 2.5h4.5V7M13 3 7.5 8.5',
  download: 'M8 2.5v7.5m-3-3 3 3 3-3M2.5 10.5v3h11v-3',
  signOut: 'M6.5 2.5h-3a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3M10.5 5l3 3-3 3M13.5 8H6',
  signIn: 'M9.5 2.5h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-3M7 5l3 3-3 3M10 8H2.5',
  cover: 'M2.5 3h11v10h-11ZM4.5 5h7v6h-7Z',
  trim: 'M4.5 5.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM4.5 13.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM13.5 4.5 5.7 11.1M5.7 4.9l7.8 6.6',
  copy: 'M5.5 5.5v-3h8v8h-3m-8-5h8v8h-8Z',
  trash: 'M3 4.5h10M6.5 4V2.5h3V4m-5 .5.5 9h6l.5-9',
  plus: 'M8 3v10M3 8h10',
  arena: 'M8 2v8m-3-3 3 3 3-3M2.5 10.5v3h11v-3',
  gear: 'M8 10.1a2.1 2.1 0 1 0 0-4.2 2.1 2.1 0 0 0 0 4.2ZM7.1 1.8H8.9L9.3 3.3 10.7 3.9 11.8 2.9 13.1 4.2 12.1 5.3 12.7 6.7 14.2 7.1V8.9L12.7 9.3 12.1 10.7 13.1 11.8 11.8 13.1 10.7 12.1 9.3 12.7 8.9 14.2H7.1L6.7 12.7 5.3 12.1 4.2 13.1 2.9 11.8 3.9 10.7 3.3 9.3 1.8 8.9V7.1L3.3 6.7 3.9 5.3 2.9 4.2 4.2 2.9 5.3 3.9 6.7 3.3Z',
  play: 'M5 3.5v9l7.5-4.5Z',
  folder: 'M2 4.5h4l1.5 1.5H14v6.5H2Z',
  camera: 'M2 5h2.5l1-1.5h5l1 1.5H14v7.5H2ZM8 11a2.3 2.3 0 1 0 0-4.6A2.3 2.3 0 0 0 8 11Z',
  photo: 'M2 3.5h12v9H2Zm0 6.5 3.5-3.5 3 3 2-2 3.5 3.5M10.5 6.3h.01',
  mic: 'M8 1.8a2 2 0 0 0-2 2v4a2 2 0 0 0 4 0v-4a2 2 0 0 0-2-2ZM4 7.5a4 4 0 0 0 8 0M8 11.5v2.7',
  agent: 'M3 3.5h10v7H8.5L5.5 13v-2.5H3Z',
  frame: 'M4.5 1.5v13m7-13v13M1.5 4.5h13m-13 7h13',
  crop: 'M4 1.5V12h10.5M1.5 4H12v10.5',
  share: 'M8 10V2.5M5 5.5l3-3 3 3M3.5 8.5v5h9v-5',
  never: 'M2 8s2.2-4.5 6-4.5S14 8 14 8s-2.2 4.5-6 4.5S2 8 2 8Zm6 1.8a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6ZM3 13 13 3',
};

/** Ghast's mark: a gleam across the corner, and the note beside it. */
export { Ghost, Mark, Mascot } from './ghost';
export type { Mood } from './ghost';
import { Ghost, Mascot, Mood } from './ghost';

/** Makes something that is clicked reachable by Tab and pressable with Enter or Space, and says what it is. */
export const press = (run: (e: React.SyntheticEvent) => void, label?: string) => ({
  role: 'button' as const, tabIndex: 0, 'aria-label': label, onClick: run,
  onKeyDown: (e: React.KeyboardEvent) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && !e.defaultPrevented) { e.preventDefault(); run(e); } },
});
/** What a block owes the keyboard: Tab reaches it, the green ring says where it is, Enter opens it. */
const reach = (entry: Entry, title: string, onClick?: (e: React.MouseEvent) => void) => onClick ? {
  role: 'button' as const, tabIndex: 0, 'aria-label': entry.rationale.trim() ? `${title}. ${entry.rationale.trim()}` : title,
  onFocus: (e: React.FocusEvent<HTMLElement>) => { if (e.target === e.currentTarget && e.currentTarget.matches(':focus-visible')) selection.setCursor(entry.id); },
  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' && e.target === e.currentTarget && !e.defaultPrevented) { e.preventDefault(); onClick(e as unknown as React.MouseEvent); } },
} : {};

/** A capture as it sits on the table: the picture, or its words when it has none. */
// A capture arriving quietly fades in (pick 4): only one that came into being while the window was open, and only the
// first time it is drawn. What was already there when the window opened, or is drawn again later, is simply there.
const known = new Set<string>(); let primed = false;
/** Everything in the archive when the window opened is already known; call once, with the first state. */
export function knowCaptures(ids: string[]) { if (primed) return; primed = true; for (const id of ids) known.add(id); }
function arriving(id: string) { if (!primed || known.has(id)) { known.add(id); return false; } known.add(id); return true; }
const useArrived = (id: string) => useState(() => arriving(id))[0];
/** Each project's own why, for the captures in it that have none of their own (core/why.ts). */
let projectWhy = new Map<string, string>();
export function knowProjectWhys(m: Map<string, string>) { projectWhy = m; }
/** A why that lands while its block is on screen settles from the quiet grey into ink, once (MOTION.md 5.5). */
function useSettling(why: string) {
  const had = useRef(why.trim()), [on, setOn] = useState(false);
  useEffect(() => { const now = why.trim(); if (now && !had.current) setOn(true); had.current = now; }, [why]);
  return on;
}

export function Thumb({ entry, height, onClick, selected, caption, why, draggable, onDragStart, justify }: {
  entry: Entry; height: number; onClick?: (e: React.MouseEvent) => void; selected?: boolean;
  caption?: boolean; why?: boolean; draggable?: boolean; onDragStart?: (e: React.DragEvent) => void; justify?: boolean;
}) {
  const title = displayTitle(entry), mark = useMarks(entry.id), arrived = useArrived(entry.id);
  const video = !entry.imageFile && isVideoFile(entry.mediaFile);
  const ratio = entry.width && entry.height ? entry.width / entry.height : undefined;
  const clampedRatio = entry.imageFile ? (ratio ? Math.min(Math.max(ratio, 0.5), 2.4) : 1.25) : 1.35;
  const baseW = Math.round(height * clampedRatio);
  const figStyle: React.CSSProperties | undefined = justify
    ? { flexGrow: Math.round(clampedRatio * 100), flexShrink: 1, flexBasis: `${baseW}px`, maxWidth: `${Math.round(baseW * 1.55)}px`, minWidth: 0 }
    : undefined;
  let body: React.ReactNode;
  if (entry.imageFile) {
    const soft = shaped(entry);
    body = <img src={media(entry.imageFile)} loading="lazy" decoding="async" alt={title} draggable={false} {...soft}
      style={{
        ...(soft.style as React.CSSProperties),
        aspectRatio: undefined,
        height,
        width: justify ? '100%' : ratio ? Math.round(height * Math.min(Math.max(ratio, 0.45), 2.6)) : undefined,
        objectFit: justify || ratio ? 'cover' : undefined,
      }} />;
  } else if (video) {
    body = <video src={media(entry.mediaFile) + '#t=0.1'} preload="metadata" muted style={{ height, width: justify ? '100%' : undefined, objectFit: justify ? 'cover' : undefined }} />;
  } else {
    const text = entry.kind === 'iteration' ? (entry.prompt || entry.title) : entry.kind === 'link' ? (entry.label || entry.link) : (entry.body || entry.title);
    body = (
      <div className={`words k-${entry.kind}`} style={{ height, width: justify ? '100%' : Math.round(height * 1.35) }}>
        <p>{entry.kind === 'text' ? quoted(text.slice(0, 220)) : text.slice(0, 220)}</p>
      </div>
    );
  }
  return (
    <figure className={`thumb ${arrived ? 'arrived' : ''} ${selected ? 'sel' : ''} ${marks(mark)} ${isAutomatic(entry) ? 'auto' : ''}`} style={figStyle} onClick={onClick} {...reach(entry, title, onClick)} draggable={draggable} onDragStart={onDragStart} data-id={entry.id} title={caption ? undefined : title}>
      <div className="pic" style={justify ? { width: '100%' } : undefined}>
        {body}
        {(entry.kind === 'recording' || isVideoFile(entry.mediaFile)) && <span className="badge"><Icon d={I.play} size={10} />{entry.duration ? `${Math.round(entry.duration)}s` : ''}</span>}
        {(entry.frames?.length ?? 0) > 1 && <span className="badge">{entry.frames!.length} frames</span>}
        {entry.favorite && <span className="fav"><Icon d={I.star} size={10} fill="currentColor" /></span>}
      </div>
      {caption && (
        <figcaption>
          <span className="t">{title}</span>
          {why && entry.rationale.trim() && <span className="why">{entry.rationale.trim()}</span>}
        </figcaption>
      )}
    </figure>
  );
}

/**
 * A picture's own shape before its file has arrived, so the grid is laid out once and the picture waits as a mat of
 * that shape (pictures.ts puts a soft small version on it when there is one). `box` is the shape of the space it sits
 * in: a picture wider than that fills it across, a narrower one fills it down.
 */
export function shaped(entry: Pick<Entry, 'id' | 'width' | 'height' | 'tiny' | 'imageFile'> & { colours?: string[] }, box?: number): Record<string, unknown> {
  const tiny = validTiny(entry.tiny) ? entry.tiny : null;
  const out: Record<string, unknown> = { 'data-entry': entry.id, 'data-file': entry.imageFile, ...(tiny ? { 'data-tiny': '' } : {}) };
  const style: Record<string, string> = tiny ? { '--tiny': `url("${tiny}")` } : {};
  const tone = entry.colours?.find(c => HEX6.test(c));
  if (tone) style['--mat'] = `color-mix(in srgb, ${tone} 18%, var(--raised))`;
  if (entry.width && entry.height) {
    style.aspectRatio = `${entry.width} / ${entry.height}`;
    if (box) out.className = entry.width / entry.height >= box ? 'fill-w' : 'fill-h';
  }
  return { ...out, style };
}

/**
 * What is coming, drawn as grey shapes while it comes (MOTION.md 3.12): mats at the grid's shape with two lines under
 * each, or rows. Still: no shimmer, no pulse. It appears only if the wait is longer than --wait-skeleton, so a quick
 * load never flashes it. `label` is what a screen reader hears meanwhile.
 */
export function Skeleton({ kind = 'grid', n = 8, label = 'Loading' }: { kind?: 'grid' | 'rows' | 'covers'; n?: number; label?: string }) {
  return (
    <div className={`skeleton sk-${kind}`} role={label ? 'status' : undefined} aria-label={label || undefined}>
      {Array.from({ length: n }, (_, i) => <div key={i} className="sk-item" aria-hidden><i className="sk-pic" style={kind === 'grid' ? { aspectRatio: ['4 / 3', '3 / 4', '1', '16 / 10', '4 / 5', '3 / 2'][i % 6] } : undefined} /><i className="sk-line" /><i className="sk-line short" /></div>)}
    </div>
  );
}

/** The whole window while the archive is first read: the bar, a title, and the grid, all as quiet shapes. */
export function SkeletonApp() {
  return (
    <div className="boot sk-app" role="status" aria-label="Opening your archive">
      <Mascot size={72} className="boot-ghost" />
    </div>
  );
}

const loadedSrcs = new Set<string>();
const HEX6 = /^#[0-9a-f]{6}$/i;

function isChromaticHex(hex: string): boolean {
  if (!HEX6.test(hex)) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const chroma = Math.max(r, g, b) - Math.min(r, g, b);
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return chroma >= 28 && luma > 28 && luma < 236;
}

/**
 * Grid picture with calm warm-stone (or subtle dominant-colour) placeholder and smooth opacity reveal.
 * Cached or already-complete images start loaded immediately so screenshots and returning views never flash blank.
 */
function BlockImage({ entry, title, small }: { entry: Entry; title: string; small?: boolean }) {
  const src = thumb(entry.imageFile!, small ? 120 : 280);
  const host = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const img = host.current?.querySelector('img');
    if (!img) return;
    const done = () => { loadedSrcs.add(src); img.classList.add('loaded'); };
    if (loadedSrcs.has(src) || (img.complete && img.naturalWidth > 0)) { done(); return; }
    img.classList.remove('loaded');
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
    return () => { img.removeEventListener('load', done); img.removeEventListener('error', done); };
  }, [src]);

  return (
    <span ref={host} style={{ display: 'contents' }}>
      <img src={thumb(entry.imageFile!, small ? 120 : 280)} loading="lazy" decoding="async" alt={title} draggable={false} {...shaped(entry, small ? 1 : 4 / 3)} />
    </span>
  );
}

const fmtDur = (s: number) => {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

/** A block in a grid: every capture gets the same square of space, like a channel on Are.na. */
export function Block({ entry, onClick, onQuickAdd, selected, why, pure, count, small, highlight }: {
  entry: Entry; onClick?: (e: React.MouseEvent) => void; onQuickAdd?: (id: string, e: React.MouseEvent) => void; selected?: boolean; why?: boolean; pure?: boolean; count?: number; small?: boolean; highlight?: string;
}) {
  const title = displayTitle(entry), mark = useMarks(entry.id), arrived = useArrived(entry.id), settling = useSettling(entry.rationale);
  const [justAdded, setJustAdded] = useState(false);
  const addTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastProj = useRef<{ id: string; project: string }>({ id: entry.id, project: entry.project });
  useEffect(() => () => { if (addTimer.current) clearTimeout(addTimer.current); }, []);
  useEffect(() => {
    const prev = lastProj.current;
    lastProj.current = { id: entry.id, project: entry.project };
    if (prev.id === entry.id && prev.project !== entry.project) {
      if (addTimer.current) clearTimeout(addTimer.current);
      setJustAdded(true);
      addTimer.current = setTimeout(() => { setJustAdded(false); addTimer.current = null; }, 1600);
    } else if (prev.id !== entry.id) {
      setJustAdded(false);
    }
  }, [entry.id, entry.project]);
  const video = isVideoFile(entry.mediaFile);
  const isPrint = !!(entry.imageFile || video);
  const purePrint = !!pure && isPrint && !small;
  const pureCard = !!pure && !isPrint && !small;
  const pureAny = !!pure && !small;
  const text = entry.kind === 'iteration' ? (entry.prompt || entry.title) : entry.kind === 'link' ? (entry.label || entry.link) : (entry.body || entry.title);
  const whyText = entry.rationale.trim();
  // A note's or a quote's words are its picture: the grey line under it doesn't say them a second time.
  const said = !entry.imageFile && !video && entry.kind !== 'link' && !!title.trim() && (text ?? '').trim().startsWith(title.trim().replace(/…$/, '').trim());
  // A link drawn as its words (no picture) already shows its title and its site: the line under it says only what it is.
  const linkSaid = entry.kind === 'link' && !entry.imageFile && !video && !!entry.title.trim() && title === entry.title;
  const line = said || linkSaid ? KIND_LABEL[entry.kind] : title;
  const tone = (entry.imageFile || video) ? entry.colours?.find(c => HEX6.test(c)) : undefined;
  const picStyle: React.CSSProperties | undefined = tone ? { ['--mat' as any]: `color-mix(in srgb, ${tone} 18%, var(--raised))` } : undefined;
  const renderWhy = (s: string) => highlight?.trim()
    ? highlightParts(s, highlight).map((p, i) => p.hit ? <mark key={i} className="why-hit">{p.text}</mark> : p.text)
    : s;
  // Pure visual grids stay museum-quiet: no status/provider/duration clutter over artwork (video pause mark lives inside HoverVideo).
  const hasMarks = purePrint
    ? (entry.frames?.length ?? 0) > 1
    : ((entry.frames?.length ?? 0) > 1 || entry.kind === 'recording' || video || (!small && entry.embed && playerOf(entry.link)));
  return (
    <figure className={`block ${arrived ? 'arrived' : ''} ${selected ? 'sel' : ''} ${marks(mark)} ${isAutomatic(entry) ? 'auto' : ''} ${small ? 'small' : ''} ${isPrint ? 'print' : 'card'}${purePrint ? ' pure' : ''}`} onClick={onClick} {...reach(entry, title, onClick)} data-id={entry.id}>
      <div className="b-pic" style={picStyle}>
        {video ? <HoverVideo file={entry.mediaFile!} poster={entry.imageFile ? thumb(entry.imageFile, 280) : undefined} aspect={entry.width && entry.height ? `${entry.width} / ${entry.height}` : undefined} />
          : entry.imageFile ? <BlockImage entry={entry} title={title} small={small} />
          : entry.kind === 'link' ? <LinkCard entry={entry} />
          : (
            <div className={`b-words k-${entry.kind}`}>
              {pureCard && !said && title.trim() && (
                <span className="b-words-t" style={{ font: '500 12px/1.3 var(--sans)', color: 'var(--ink3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
              )}
              <p>{entry.kind === 'text' ? quoted((text ?? '').slice(0, 260)) : (text ?? '').slice(0, 260)}</p>
              {pureCard && entry.favorite && (
                <span style={{ marginTop: 'auto', display: 'inline-flex', alignItems: 'center', color: 'var(--ink3)' }} aria-hidden="true">
                  <Icon d={I.star} size={11} fill="currentColor" />
                </span>
              )}
            </div>
          )}
        {/* What marks a block sits quietly in one row; pure visual grids omit metadata pills so artwork breathes. */}
        {hasMarks && <span className="b-marks">
          {(entry.frames?.length ?? 0) > 1 && <span className="b-tag">{entry.frames!.length}</span>}
          {!purePrint && !small && entry.embed && playerOf(entry.link) && <span className="b-tag"><Icon d={I.play} size={9} />{playerOf(entry.link)!.provider}</span>}
          {!purePrint && (entry.kind === 'recording' || video) && (
            <span className="b-vid" aria-label={entry.duration && entry.duration > 0 ? `Video, ${fmtDur(entry.duration)}` : 'Video'}>
              <span className="b-play" aria-hidden="true">
                <svg width="9" height="9" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><path d="M2.5 1.5v7l6-3.5Z" /></svg>
              </span>
              {entry.duration && entry.duration > 0 ? <span className="b-dur">{fmtDur(entry.duration)}</span> : null}
            </span>
          )}
        </span>}
        {purePrint && onQuickAdd && (
          <button
            type="button"
            className={`b-quick-add${justAdded ? ' added' : ''}`}
            aria-label={justAdded ? `Added ${title}` : `Add ${title} to collection`}
            title={justAdded ? 'Added' : 'Add to collection…'}
            onPointerDown={e => e.stopPropagation()}
            onClick={e => {
              e.stopPropagation();
              if (addTimer.current) clearTimeout(addTimer.current);
              setJustAdded(true);
              addTimer.current = setTimeout(() => { setJustAdded(false); addTimer.current = null; }, 1600);
              onQuickAdd(entry.id, e);
            }}
          >
            <Icon d={justAdded ? I.check : I.plus} size={14} />
          </button>
        )}
        {purePrint && (whyText || title) && (
          <span className="b-veil" aria-hidden="true">
            <span className="b-veil-t">{whyText || title}</span>
          </span>
        )}
      </div>
      {/* One caption everywhere: the why in the person's serif, then one small grey line (the title, or when it was decided). */}
      {!small && !pureAny && <figcaption>{why && whyText ? <span className={`why ${settling ? 'settling' : ''}`}>{renderWhy(whyText)}</span> : null}<span className="t">{entry.favorite ? '★ ' : ''}{entry.kind === 'decision' && !entry.imageFile ? `Decided, ${new Date(entry.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}` : line}</span></figcaption>}
    </figure>
  );
}


/** Someone else's words, in quotation marks: unless they come in their own (a quote kept from Are.na often does). */
export const quoted = (t: string) => /^[“"‘'«„]/.test(t.trim()) ? t : `“${t}”`;

/** The site a link goes to, without its scheme or www. */
export const domainOf = (url?: string) => { try { return new URL(url ?? '').hostname.replace(/^www\./, ''); } catch { return (url ?? '').replace(/^\w+:\/\//, '').split('/')[0]; } };

/** A link: where it goes, then its title. Plain, like a reference written on a card. */
export function LinkCard({ entry }: { entry: Entry }) {
  const domain = domainOf(entry.link) || 'link';
  // A label that is only the address as it was pasted gives way to the title the page was read for.
  const addressy = (t: string) => !/\s/.test(t) && /^(\w+:\/\/)?[\w-]+(\.[\w-]+)+(\/|$)/i.test(t);
  const label = entry.label && entry.label !== entry.link ? entry.label : '';
  const title = (label && !addressy(label) ? label : '') || entry.title || label || domain;
  // A link kept with no title of its own is named by its site, large, and the rest of its address under it, small.
  const bare = (entry.link ?? '').replace(/^\w+:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
  if (!/\s/.test(title) && bare && title.replace(/^www\./, '').replace(/\/$/, '') === bare) {
    const rest = bare.slice(bare.indexOf('/') + 1 || bare.length);
    return (
      <div className="b-words k-link b-linkcard">
        <p className="lc-title">{domain}</p>
        {rest && <span className="lc-path">/{rest.slice(0, 80)}</span>}
      </div>
    );
  }
  return (
    <div className="b-words k-link b-linkcard">
      {/* The address once: when there is no title but the address, the small line only says what it is. */}
      <p className="lc-title">{title.slice(0, 120)}</p>
      {title !== domain && <span className="lc-domain">{domain}</span>}
    </div>
  );
}

/** How long typing rests before a why is kept. */
export const WHY_REST_MS = 600;

/**
 * The why on a block's page, kept as it is typed: a moment after the typing rests, when the page or the block is left,
 * and before the browser tab goes. Enter keeps it at once (Shift+Enter is a new line). A quiet "Saved" says it was.
 */
export function WhyField({ id, value, kept, onChange, inputRef }: {
  id: string; value: string; kept: string; onChange: (v: string) => void;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const [saved, setSaved] = useState(false);
  const [focused, setFocused] = useState(false);
  const localRef = useRef<HTMLTextAreaElement | null>(null);
  const areaRef = inputRef ?? localRef;
  // What was last handed to the archive, and what is typed now: read by the timers and the leaving handlers, never stale.
  const sentRef = useRef(kept), now = useRef(value), timer = useRef<ReturnType<typeof setTimeout> | null>(null), shown = useRef<ReturnType<typeof setTimeout> | null>(null);
  now.current = value;
  const sizeNote = useCallback(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${Math.max(el.scrollHeight, 44)}px`;
  }, [areaRef]);
  useLayoutEffect(() => { sizeNote(); }, [value, sizeNote]);
  const mark = () => { setSaved(true); if (shown.current) clearTimeout(shown.current); shown.current = setTimeout(() => setSaved(false), 1800); };
  const flush = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const v = now.current;
    if (v.trim() === sentRef.current.trim()) return false;
    sentRef.current = v; call('keepWhy', id, v);
    mark();
    return true;
  }, [id]);
  useEffect(() => {
    const leave = () => { flush(); };
    const hide = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('beforeunload', leave); window.addEventListener('pagehide', leave); document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('beforeunload', leave); window.removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', hide);
      flush(); if (shown.current) clearTimeout(shown.current);
    };
  }, [flush]);
  const type = (v: string) => {
    onChange(v);
    now.current = v;
    if (v.trim() !== sentRef.current.trim()) {
      if (shown.current) { clearTimeout(shown.current); shown.current = null; }
      setSaved(false);
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, WHY_REST_MS);
  };
  const dirty = value.trim() !== sentRef.current.trim();
  const showHint = focused && dirty && !saved;
  const visible = saved || showHint;
  const label = saved ? 'Saved' : showHint ? 'Enter to save' : '';
  return (
    <div className={`f-why-wrap${focused ? ' focused' : ''}${value.trim() ? ' has-note' : ''}`}>
      <div className="f-why-bar">
        <span className="f-why-label"><Icon d={I.note} size={12} />Note</span>
        <span className={`f-saved${visible ? ' on' : ''}${showHint ? ' hint' : ''}`} role="status" aria-live="polite">{label}</span>
      </div>
      <textarea ref={areaRef} className="f-why" value={value} placeholder="Add a note…" rows={2} aria-label="Note" aria-keyshortcuts="n"
        onFocus={() => setFocused(true)}
        onChange={e => type(e.target.value)} onBlur={() => { setFocused(false); flush(); }}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!flush()) mark(); (e.target as HTMLTextAreaElement).blur(); } }} />
    </div>
  );
}

/** One capture, big, with its note and the way back to the real thing. */
export function Focus({ entry, list, thread, all, rooms, saveRooms, onRoom, onClose, onGo, onProject, onDelete, toast, did, meta, frame: lastFrame, frameFirst, whyFirst, onAddTo, onColor, onFind, handle, onOpenGarden }: {
  entry: Entry; list: Entry[]; thread: Thread | null; all: Entry[]; board?: ThemeBoard; projects?: string[];
  rooms: Room[]; saveRooms: (r: Room[]) => void; onRoom: (id: string) => void;
  onClose: () => void; onGo: (id: string) => void; onEvolution?: (threadID: string) => void;
  onProject: (name: string) => void; onThemes?: () => void; toast: (t: string) => void;
  /** Deleting goes through the app, so it can be undone. */
  onDelete: (id: string) => void; onMove?: (id: string, project: string) => void;
  /** For the export studio: the block's project, how the last picture was framed, and a block to open straight into it. */
  meta?: ProjectMeta; frame?: FrameStyle; frameFirst?: string | null;
  /** Opened with W: put the cursor straight into the serif note field. */
  whyFirst?: string | null;
  phoneNewcomer?: boolean;
  /** Opens the Add to collection sheet for this entry. */
  onAddTo?: (id: string) => void;
  /** Searches or filters matching items by colour when a palette swatch is clicked. */
  onColor?: (hex: string) => void;
  /** Opens search pre-filled with a clicked metadata value or tag. */
  onFind?: (q: string) => void;
  handle?: string;
  /** Opens another person's public garden from cross-garden provenance. */
  onOpenGarden?: (handle: string, slug: string) => void;
  /** Something done that can be taken back (Ctrl/⌘Z) and done again. */
  did?: (label: string, undo: () => Promise<string | void> | string | void, redo?: () => Promise<string | void> | string | void) => void;
}) {
  const [framing, setFraming] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [trimming, setTrimming] = useState(false);
  // A recording's cut, as it is being dragged; kept on the block when it is let go.
  const [duration, setDuration] = useState(entry.duration ?? 0);
  const [trim, setTrim] = useState<Trim>(() => trimOf(entry.trim, entry.duration ?? 0));
  const [title, setTitle] = useState(entry.title);
  const [body, setBody] = useState(entry.body);
  const [why, setWhy] = useState(entry.rationale);
  const [frame, setFrame] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const [linkQ, setLinkQ] = useState('');
  const [more, setMore] = useState(false);
  const [moreAt, setMoreAt] = useState<'side' | 'bar'>('side');
  const [isPhone, setIsPhone] = useState(() => typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches);
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(max-width: 640px)');
    const on = () => setIsPhone(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  const prevProj = useRef<{ id: string; project: string }>({ id: entry.id, project: entry.project });
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (savedTimer.current) clearTimeout(savedTimer.current); }, []);
  useEffect(() => {
    const prev = prevProj.current;
    prevProj.current = { id: entry.id, project: entry.project };
    if (prev.id === entry.id && prev.project !== entry.project) {
      if (savedTimer.current) clearTimeout(savedTimer.current);
      setJustSaved(true);
      savedTimer.current = setTimeout(() => { setJustSaved(false); savedTimer.current = null; }, 1800);
    } else if (prev.id !== entry.id) {
      setJustSaved(false);
    }
  }, [entry.id, entry.project]);
  useEffect(() => { if (!more || isPhone) return; const p = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.('.f-connect, .f-actions, .f-mobile-bar, .f-menu')) setMore(false); }; window.addEventListener('pointerdown', p, true); return () => window.removeEventListener('pointerdown', p, true); }, [more, isPhone]);
  const page = useRef<HTMLDivElement>(null), titleRef = useRef<HTMLTextAreaElement>(null), whyRef = useRef<HTMLTextAreaElement>(null), canFrame = useRef(false), canCrop = useRef(false);
  const focusNoteField = useCallback(() => {
    const el = whyRef.current ?? page.current?.querySelector<HTMLTextAreaElement>('.f-why');
    if (!el) return;
    el.focus();
    const len = el.value.length;
    try { el.setSelectionRange(len, len); } catch { /* ignore unsupported */ }
    el.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, []);
  const sizeTitle = useCallback(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = '0px';
    let h = el.scrollHeight;
    if (!el.value && el.placeholder && document.activeElement !== el) {
      el.value = el.placeholder;
      h = el.scrollHeight;
      el.value = '';
    }
    el.style.height = `${Math.max(h, 28)}px`;
  }, []);
  useLayoutEffect(() => {
    sizeTitle();
    const el = titleRef.current;
    if (!el) return;
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(sizeTitle) : null;
    ro?.observe(el);
    window.addEventListener('resize', sizeTitle);
    document.fonts?.ready?.then(sizeTitle).catch(() => {});
    return () => { ro?.disconnect(); window.removeEventListener('resize', sizeTitle); };
  }, [title, entry.id, sizeTitle]);
  useEffect(() => { setTitle(entry.title); setBody(entry.body); setWhy(entry.rationale); setFrame(0); setConnecting(false); setLinkQ(''); setMore(false); setMoreAt('side'); setFraming(frameFirst === entry.id); setCropping(false); setTrimming(false); setDuration(entry.duration ?? 0); page.current?.scrollTo(0, 0); if (whyFirst === entry.id) setTimeout(focusNoteField, 20); }, [entry.id, whyFirst, focusNoteField]);
  // The cut as it was last sent. What comes back from the archive is taken only once it has caught up with that, so
  // keys pressed quickly are never undone by a slower reply; a change from elsewhere (an undo) is taken at once.
  const sent = useRef<Trim | null>(null);
  useEffect(() => { sent.current = null; }, [entry.id]);
  useEffect(() => {
    const now = trimOf(entry.trim, duration), was = sent.current;
    if (was && Math.abs(was.from - now.from) < 0.005 && Math.abs(was.to - now.to) < 0.005) { sent.current = null; return; }
    if (!was) setTrim(now);
  }, [entry.id, entry.trim?.from, entry.trim?.to, duration]);
  useEffect(() => { if (frameFirst === entry.id) setFraming(true); }, [frameFirst]);
  const i = list.findIndex(e => e.id === entry.id);
  const prev = i > 0 ? list[i - 1] : null, next = i >= 0 && i < list.length - 1 ? list[i + 1] : null;
  const save = (patch: Partial<Entry>) => call('update', entry.id, patch);
  const src = sourceOf(entry);
  // A note kept with it makes it a commit: said under the note, with when and on which direction.
  const kept = keptLine(entry, all, meta);
  const near = useMemo(() => relatedOrNear(all, entry.id, 12), [all, entry.id]);
  const mine = roomsWith(rooms, entry.id);
  const inProject = useMemo(() => all.reduce((n, e) => n + (e.project === entry.project ? 1 : 0), 0), [all, entry.project]);

  // "More like this": local visual matches by CIE Lab dominant-colour proximity + tags/keywords, plus online /api/discover matches.
  const primaryHex = entry.colours?.find(c => HEX6.test(c)) ?? '';
  const matchTokens = useMemo(() => {
    const stop = new Set(['image', 'photo', 'capture', 'screenshot', 'untitled', 'frame', 'block', 'poster', 'video', 'recording', 'note', 'link', 'with', 'from', 'that', 'this', 'into', 'your', 'about']);
    const raw = [...(entry.tags ?? []), ...displayTitle(entry).split(/[^a-z0-9]+/i), ...entry.rationale.split(/[^a-z0-9]+/i)];
    const out: string[] = [];
    for (const w of raw) {
      const clean = w.trim().toLowerCase();
      if (clean.length >= 4 && !stop.has(clean) && !out.includes(clean)) out.push(clean);
      if (out.length >= 5) break;
    }
    return out;
  }, [entry.id, entry.title, entry.rationale, entry.tags]);

  const localVisual = useMemo(() => {
    const myCols = (entry.colours ?? []).filter(c => HEX6.test(c)).slice(0, 3);
    const myTags = new Set((entry.tags ?? []).map(t => t.toLowerCase()));
    const scored: { e: Entry; score: number }[] = [];
    for (const o of all) {
      if (o.id === entry.id || isAutomatic(o)) continue;
      if (!o.imageFile && !isVideoFile(o.mediaFile)) continue;
      let score = 0;
      const oCols = (o.colours ?? []).filter(c => HEX6.test(c)).slice(0, 3);
      if (myCols.length && oCols.length) {
        let best = Infinity;
        for (const a of myCols) for (const b of oCols) {
          const d = colorDistance(a, b);
          if (d < best) best = d;
        }
        if (best <= 38) score += (38 - best) * 1.5;
      }
      if (myTags.size && o.tags?.length) {
        for (const t of o.tags) if (myTags.has(t.toLowerCase())) score += 24;
      }
      if (matchTokens.length) {
        const hay = `${o.title} ${o.rationale} ${(o.tags ?? []).join(' ')}`.toLowerCase();
        let hits = 0;
        for (const tok of matchTokens) if (hay.includes(tok)) hits++;
        score += Math.min(hits * 9, 27);
      }
      if (score > 0) {
        if (o.project !== entry.project) score += 4;
        scored.push({ e: o, score });
      }
    }
    scored.sort((a, b) => b.score - a.score || (b.e.createdAt > a.e.createdAt ? 1 : -1));
    return scored.slice(0, 8).map(x => x.e);
  }, [all, entry.id, entry.project, entry.colours, entry.tags, matchTokens]);

  interface DiscoverHit {
    id: string; title: string; sourceLabel?: string; sourceUrl?: string;
    kind: 'image' | 'video'; thumbUrl: string; mediaUrl: string; posterUrl?: string; palette?: string[];
  }
  const [discoverHits, setDiscoverHits] = useState<DiscoverHit[]>([]);
  const [savedHits, setSavedHits] = useState<Set<string>>(() => new Set());
  const [savingHits, setSavingHits] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    setDiscoverHits([]);
    if (!onWeb || typeof fetch !== 'function') return;
    const tagQ = (entry.tags ?? []).filter(Boolean).slice(0, 3).join(' ') || matchTokens.slice(0, 2).join(' ');
    if (!primaryHex && !tagQ) return;
    const params = new URLSearchParams();
    if (primaryHex) params.set('color', primaryHex);
    if (tagQ) params.set('q', tagQ);
    params.set('limit', '8');
    const ctrl = new AbortController();
    fetch(`/api/discover?${params.toString()}`, { credentials: 'same-origin', signal: ctrl.signal })
      .then(r => (r.ok ? r.json() : null))
      .then(body => {
        if (ctrl.signal.aborted || !Array.isArray(body?.items)) return;
        const hits = (body.items as DiscoverHit[]).filter(x => x && typeof x.id === 'string' && (x.thumbUrl || x.mediaUrl)).slice(0, 8);
        setDiscoverHits(hits);
      })
      .catch(() => { /* offline or unavailable: local matches still shine */ });
    return () => ctrl.abort();
  }, [entry.id, primaryHex, entry.tags, matchTokens]);

  const focusHaptic = (style: 'light' | 'medium' | 'success' = 'light') => nativeHaptic(style);

  const keepDiscoverHit = async (hit: DiscoverHit) => {
    if (savedHits.has(hit.id) || savingHits.has(hit.id)) return;
    focusHaptic('light');
    setSavingHits(prev => new Set(prev).add(hit.id));
    setSavedHits(prev => new Set(prev).add(hit.id));
    try {
      const targetUrl = hit.posterUrl || hit.thumbUrl || hit.mediaUrl;
      const safeBase = (hit.title || 'match').replace(/[^\w\s-]/g, '').trim().slice(0, 64) || 'match';
      let made: Entry | null = null;
      if (targetUrl) {
        try {
          const res = await fetch(targetUrl, { credentials: 'same-origin' });
          if (res.ok) {
            const ct = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
            if (ct.startsWith('image/')) {
              const buf = await res.arrayBuffer();
              if (buf.byteLength > 0 && buf.byteLength <= 25 * 1024 * 1024) {
                const ext = ct === 'image/png' ? 'png' : ct === 'image/webp' ? 'webp' : ct === 'image/gif' ? 'gif' : 'jpg';
                made = await call<Entry | null>('keepPicture', entry.project, `${safeBase}.${ext}`, buf, ct, '');
              }
            }
          }
        } catch { /* fall through to link save */ }
      }
      if (made?.id) {
        const pal = Array.isArray(hit.palette) ? hit.palette.filter(h => HEX6.test(h)).slice(0, 6) : [];
        await call('update', made.id, { title: hit.title, ...(hit.sourceUrl ? { link: hit.sourceUrl } : {}), ...(hit.sourceLabel ? { sourceApp: hit.sourceLabel } : {}), ...(pal.length ? { colours: pal } : {}) });
        toast(`Saved to ${entry.project}`);
      } else if (hit.sourceUrl) {
        await call('addNote', entry.project, { kind: 'link', link: hit.sourceUrl, label: hit.title || hit.sourceUrl });
        toast(`Saved link to ${entry.project}`);
      }
    } catch {
      setSavedHits(prev => { const next = new Set(prev); next.delete(hit.id); return next; });
      toast('Could not save right now.');
    } finally {
      setSavingHits(prev => { const next = new Set(prev); next.delete(hit.id); return next; });
    }
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (framing || cropping || layered()) return; // the studio, crop, or an open layer has the keyboard
      const target = e.target as HTMLElement;
      const typing = /INPUT|TEXTAREA|SELECT/.test(target.tagName) || target.isContentEditable;
      const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
      const k = e.key.toLowerCase();
      if (!typing && plain && (k === 'n' || k === 'w')) { e.preventDefault(); focusNoteField(); return; }
      if (!typing && plain && k === 'e' && canFrame.current) { e.preventDefault(); setFraming(true); return; }
      if (!typing && plain && k === 'c' && canCrop.current) { e.preventDefault(); setCropping(true); return; }
      // The film's handles walk with the arrows; the page doesn't turn under them.
      if (target.closest?.('.film-strip')) return;
      if (e.key === 'Escape') { if (typing) target.blur(); else if (more) setMore(false); else if (connecting) setConnecting(false); else if (trimming) setTrimming(false); else onClose(); }
      if (typing || !plain) return;
      if (e.key === 'ArrowLeft' && prev) { e.preventDefault(); onGo(prev.id); }
      if (e.key === 'ArrowRight' && next) { e.preventDefault(); onGo(next.id); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [prev?.id, next?.id, connecting, framing, cropping, trimming, more, focusNoteField, onClose, onGo]);

  const SWIPE_THRESHOLD = 56;
  const frames = entry.frames?.length ? entry.frames : null;
  const multiFrame = !!frames && frames.length > 1;
  const [swipeX, setSwipeX] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const swipeRef = useRef<{ id: number; startX: number; startY: number; locked: boolean } | null>(null);
  const touchSwipeRef = useRef<{ startX: number; startY: number; lastX: number; axis: 'x' | 'y' | null } | null>(null);
  useEffect(() => {
    swipeRef.current = null;
    touchSwipeRef.current = null;
    setSwiping(false);
    setSwipeX(0);
  }, [entry.id]);

  const canSwipeLeft = (multiFrame && !!frames && frame < frames.length - 1) || !!next;
  const canSwipeRight = (multiFrame && frame > 0) || !!prev;

  const onStageTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (cropping || framing || e.touches.length !== 1) {
      touchSwipeRef.current = null;
      return;
    }
    if (!canSwipeLeft && !canSwipeRight) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest('.zoomer.in, .frame-nav, .zoom-tools, .film-strip, .frames, button, a, input, textarea, iframe')) return;
    const touch = e.touches[0];
    touchSwipeRef.current = { startX: touch.clientX, startY: touch.clientY, lastX: touch.clientX, axis: null };
  };

  const onStageTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const s = touchSwipeRef.current;
    if (!s) return;
    if (e.touches.length !== 1) {
      touchSwipeRef.current = null;
      setSwiping(false);
      setSwipeX(0);
      return;
    }
    const touch = e.touches[0];
    const dx = touch.clientX - s.startX;
    const dy = touch.clientY - s.startY;
    s.lastX = touch.clientX;
    if (s.axis === 'y') return;
    if (!s.axis) {
      // Lock vertical scrolling early so scrolling never misfires horizontal navigation.
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        s.axis = 'y';
        return;
      }
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        s.axis = 'x';
        setSwiping(true);
      } else {
        return;
      }
    }
    const atEdge = (dx > 0 && !canSwipeRight) || (dx < 0 && !canSwipeLeft);
    const offset = atEdge ? dx * 0.16 : dx * 0.48;
    setSwipeX(Math.max(-130, Math.min(130, offset)));
  };

  const endStageTouch = (e: React.TouchEvent<HTMLDivElement>, cancelled: boolean) => {
    const s = touchSwipeRef.current;
    touchSwipeRef.current = null;
    if (!s) return;
    if (s.axis === 'x') {
      const endX = e.changedTouches[0]?.clientX ?? s.lastX;
      const dx = endX - s.startX;
      const el = e.currentTarget;
      const stopClick = (ev: MouseEvent) => { ev.preventDefault(); ev.stopPropagation(); };
      el.addEventListener('click', stopClick, { capture: true, once: true });
      setTimeout(() => el.removeEventListener('click', stopClick, true), 80);
      if (!cancelled && Math.abs(dx) >= SWIPE_THRESHOLD) {
        if (dx <= -SWIPE_THRESHOLD) {
          if (multiFrame && frames && frame < frames.length - 1) {
            focusHaptic('light');
            setFrame(f => Math.min(frames.length - 1, f + 1));
          } else if (next) {
            focusHaptic('light');
            onGo(next.id);
          }
        } else if (dx >= SWIPE_THRESHOLD) {
          if (multiFrame && frame > 0) {
            focusHaptic('light');
            setFrame(f => Math.max(0, f - 1));
          } else if (prev) {
            focusHaptic('light');
            onGo(prev.id);
          }
        }
      }
    }
    setSwiping(false);
    setSwipeX(0);
  };

  const onFrameDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!multiFrame || e.pointerType === 'touch' || e.button !== 0) return;
    const t = e.target as HTMLElement | null;
    if (t?.closest('.zoomer.in, .frame-nav, .zoom-tools')) return;
    swipeRef.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, locked: false };
  };
  const onFrameMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = swipeRef.current;
    if (!s || e.pointerId !== s.id || !frames) return;
    const dx = e.clientX - s.startX, dy = e.clientY - s.startY;
    if (!s.locked) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        s.locked = true;
        setSwiping(true);
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      } else if (Math.abs(dy) > 12) {
        swipeRef.current = null;
        return;
      } else {
        return;
      }
    }
    const atEdge = (dx > 0 && frame === 0) || (dx < 0 && frame === frames.length - 1);
    setSwipeX(atEdge ? dx * 0.18 : dx * 0.52);
  };
  const endFrameSwipe = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const s = swipeRef.current;
    if (!s || e.pointerId !== s.id) return;
    swipeRef.current = null;
    if (s.locked && frames) {
      const dx = e.clientX - s.startX;
      const el = e.currentTarget;
      const stopClick = (ev: MouseEvent) => { ev.preventDefault(); ev.stopPropagation(); };
      el.addEventListener('click', stopClick, { capture: true, once: true });
      setTimeout(() => el.removeEventListener('click', stopClick, true), 60);
      if (!cancelled) {
        if (dx <= -SWIPE_THRESHOLD && frame < frames.length - 1) setFrame(f => Math.min(frames.length - 1, f + 1));
        else if (dx >= SWIPE_THRESHOLD && frame > 0) setFrame(f => Math.max(0, f - 1));
      }
    }
    setSwiping(false);
    setSwipeX(0);
  };

  const moreLikeLocal = useMemo(() => {
    const seen = new Set(localVisual.map(e => e.id));
    const merged = [...localVisual];
    for (const e of near) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      merged.push(e);
      if (merged.length >= 12) break;
    }
    return merged;
  }, [localVisual, near]);

  const image = frames ? frames[frame]?.imageFile : entry.imageFile;
  const film = isVideoFile(entry.mediaFile) ? entry.mediaFile : null;
  const live = entry.kind === 'link' && entry.mediaFile && /\.html?$/i.test(entry.mediaFile) ? entry.mediaFile : null;
  // A still picture can be framed for sharing, and so can a recording's poster. A live page is left as it is.
  const framable = image && !live ? image : null;
  canFrame.current = !!framable;
  // A still picture can be cropped; the original is kept beside the cut.
  const croppable = !!entry.imageFile && !film && !live && !frames && !onWeb;
  canCrop.current = croppable && !cropping;
  const keepCrop = async (r: CropRect) => {
    setCropping(false);
    const had = await call<{ before: CropRect | null } | null>('cropPicture', entry.id, r);
    if (!had) { toast('That picture couldn’t be cropped.'); return; }
    const back = () => had.before ? call('cropPicture', entry.id, had.before) : call('uncropPicture', entry.id);
    if (did) did('Cropped', async () => { await back(); return had.before ? 'Back to the crop before' : 'The whole picture again'; }, () => call('cropPicture', entry.id, r));
    else toast('Cropped');
  };
  const uncrop = async () => {
    const had = await call<{ before: CropRect | null } | null>('uncropPicture', entry.id);
    if (!had?.before) return;
    const r = had.before;
    if (did) did('The whole picture again', async () => { await call('cropPicture', entry.id, r); return 'Cropped again'; }, () => call('uncropPicture', entry.id));
  };
  // In a browser there is no main process to check the cut; the block takes it as the window worked it out.
  const keepTrim = (t: Trim) => { setTrim(t); sent.current = trimOf(t, duration); if (onWeb) call('update', entry.id, { trim: trimToKeep(t, duration) }); else call('trimFilm', entry.id, t, duration); };
  const wholeFilm = () => { const was = trim, all = { from: 0, to: duration }; setTrim(all); keepTrim(all); did?.('The whole film again', () => { keepTrim(was); return 'Cut again'; }, () => { keepTrim(all); }); };
  const dropVoice = () => { const v = entry.voice; call('dropVoice', entry.id); if (v) did?.('Voice note taken off', () => { call('restoreVoice', entry.id, v); return 'The voice note is back'; }); };

  if (framing && framable) return (
    <div className="focus framing" ref={page}>
      <div className="focus-top">
        <button className="round" onClick={() => setFraming(false)} aria-label="Back to the block"><Icon d={I.back} /></button>
        <span className="where"><button onClick={() => { onProject(entry.project); }}>{entry.project}</button> / <button onClick={() => setFraming(false)}>{displayTitle(entry)}</button> / Frame</span>
      </div>
      <Studio key={framable} entry={entry} file={framable} project={meta} saved={lastFrame} toast={toast} onClose={() => setFraming(false)} onOpen={onGo} />
    </div>
  );

  const shareItem = async () => {
    focusHaptic('light');
    const itemTitle = title.trim() || displayTitle(entry);
    const shareUrl = src?.href || (typeof window !== 'undefined' ? window.location.href : '');
    const text = why.trim() || entry.body.trim();
    if (image && !src?.href) {
      try {
        const res = await fetch(media(image), { credentials: 'same-origin' });
        if (res.ok) {
          const blob = await res.blob();
          const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
          const safe = itemTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'ghast-item';
          const ok = await nativeShareFile(blob, `${safe}.${ext}`, itemTitle, text || undefined);
          if (ok) return;
        }
      } catch { /* fall back to URL/copy share */ }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: itemTitle, ...(text ? { text } : {}), ...(shareUrl ? { url: shareUrl } : {}) });
        return;
      } catch (e) {
        if ((e as { name?: string })?.name === 'AbortError') return;
      }
    }
    if (src?.href) {
      await call('copy', src.href);
      toast('Link copied');
    } else if (image) {
      await call('copyImage', image);
      toast('Picture copied');
    } else if (shareUrl) {
      await call('copy', shareUrl);
      toast('Link copied');
    }
  };

  const stageMedia = film ? <FilmStage entry={entry} file={film} trim={trim} setTrim={setTrim} duration={duration} setDuration={setDuration} onKeep={keepTrim} trimming={trimming} onDoneTrim={() => setTrimming(false)} />
    : cropping && croppable ? <CropStage key={entry.id} entry={entry} onKeep={keepCrop} onCancel={() => setCropping(false)} />
    : live && onWeb ? (image ? <Zoomable key={image} file={image} title={displayTitle(entry)} toast={toast} onDismiss={onClose} /> : <div className="focus-words"><OnComputer>This is a page that was kept whole. It opens in Ghast on a computer.</OnComputer></div>)
    : live ? <iframe key={live} src={media(live)} sandbox="allow-scripts" title={displayTitle(entry)} />
    : entry.link && playerOf(entry.link) ? <Player key={entry.id} entry={entry} image={image} />
    : image ? <Zoomable key={image} file={image} title={displayTitle(entry)} toast={toast} onDismiss={onClose} />
    : <div className={`focus-words fw-${entry.kind}`}>
        {entry.kind !== 'text' && entry.kind !== 'iteration' && <span className="fw-k">{KIND_LABEL[entry.kind]}</span>}
        {entry.kind === 'iteration' && entry.prompt ? <p className="quote">“{entry.prompt}”</p> : null}
        {entry.kind === 'note' ? (
          <textarea className="fw-edit" value={body} rows={10} placeholder="Write a note, project diary, or how-to. Use [[Title]] or Connect to link any block."
            onChange={e => setBody(e.target.value)} onBlur={() => body !== entry.body && save({ body })} />
        ) : entry.body.trim() ? <p className={entry.kind === 'text' ? 'quote' : ''}>{entry.kind === 'text' ? quoted(entry.body.trim()) : entry.body.trim()}</p> : null}
        {entry.kind !== 'note' && !entry.body.trim() && !entry.prompt && <p className="quiet">{displayTitle(entry)}</p>}
      </div>;

  const menuRows = (
    <>
      {!isPhone && <button className="pop-row" role="menuitem" onClick={shareItem}><Icon d={I.share} size={14} /><span>Share</span></button>}
      {film && <button className="pop-row" role="menuitem" onClick={() => setTrimming(t => !t)}><Icon d={I.trim} size={14} /><span>{trimming ? 'Hide clip trimmer' : 'Trim & export clip'}</span></button>}
      {croppable && <button className="pop-row f-crop" role="menuitem" onClick={() => setCropping(true)} title="Crop this picture (C). The original is kept."><Icon d={I.crop} size={14} /><span>{entry.crop ? 'Change the crop' : 'Crop'}</span><kbd>C</kbd></button>}
      {croppable && entry.crop && <button className="pop-row f-uncrop" role="menuitem" onClick={uncrop} title="Show the whole picture again"><Icon d={I.close} size={14} /><span>Take the crop off</span></button>}
      {framable && !film && <button className="pop-row" role="menuitem" onClick={() => setFraming(true)} title="Export framed PNG (E)"><Icon d={I.cover} size={14} /><span>Export framed…</span><kbd>E</kbd></button>}
      <button className="pop-row" role="menuitem" onClick={async () => { const next = !entry.neverShare; await save({ neverShare: next }); toast(next ? 'Never shared: stays private' : 'Can be shared again'); }}><Icon d={I.lock} size={14} /><span>{entry.neverShare ? 'Allow sharing again' : 'Never share'}</span></button>
      {image && <button className="pop-row" role="menuitem" onClick={() => { call('copyImage', image); toast('Picture copied'); }}><Icon d={I.copy} size={14} /><span>Copy picture</span></button>}
      {image && <button className="pop-row" role="menuitem" onClick={async () => { if (await call('saveImage', image, displayTitle(entry))) toast('Picture saved'); }}><Icon d={I.download} size={14} /><span>Save picture</span></button>}
      {!onWeb && (entry.imageFile || entry.mediaFile) && <button className="pop-row" role="menuitem" onClick={() => call('reveal', entry.mediaFile ?? entry.imageFile)}><Icon d={I.folder} size={14} /><span>Show file</span></button>}
      <hr />
      <button className="pop-row danger" role="menuitem" onClick={() => onDelete(entry.id)}><Icon d={I.trash} size={14} /><span>Delete</span></button>
    </>
  );

  return (
    <div className="focus" ref={page}>
      <div className="focus-top">
        <button className="round" onClick={onClose} aria-label="Back"><Icon d={I.back} /></button>
        <span className="where"><button onClick={() => { onProject(entry.project); }}>{entry.project}</button> / {displayTitle(entry)}</span>
        <div className="focus-nav">
          {i >= 0 && <span className="pos">{i + 1} of {list.length}</span>}
          {!isPhone && (
            <>
              <button disabled={!prev} onClick={() => prev && onGo(prev.id)} aria-label="Earlier"><Icon d={I.left} /></button>
              <button disabled={!next} onClick={() => next && onGo(next.id)} aria-label="Later"><Icon d={I.right} /></button>
            </>
          )}
        </div>
      </div>
      <div className="focus-sheet">
        <div
          className={`focus-stage${multiFrame ? ' has-frames' : ''}`}
          onTouchStart={onStageTouchStart}
          onTouchMove={onStageTouchMove}
          onTouchEnd={e => endStageTouch(e, false)}
          onTouchCancel={e => endStageTouch(e, true)}
        >
          {multiFrame && frames ? (
            <>
              <div className="frame-stage" onPointerDown={onFrameDown} onPointerMove={onFrameMove} onPointerUp={e => endFrameSwipe(e, false)} onPointerCancel={e => endFrameSwipe(e, true)}>
                <div className="frame-track" style={{ translate: swipeX ? `${swipeX}px 0px` : undefined, transition: swiping ? 'none' : 'translate var(--t-quick) var(--ease)' }}>
                  {stageMedia}
                </div>
                <span className="frame-pill" aria-live="polite">{frame + 1} / {frames.length}</span>
                {frame > 0 && <button type="button" className="frame-nav prev" aria-label="Previous frame" onClick={() => setFrame(f => Math.max(0, f - 1))}><Icon d={I.left} size={15} /></button>}
                {frame < frames.length - 1 && <button type="button" className="frame-nav next" aria-label="Next frame" onClick={() => setFrame(f => Math.min(frames.length - 1, f + 1))}><Icon d={I.right} size={15} /></button>}
              </div>
              <div className="frame-dots" role="tablist" aria-label="Sequence frames">
                {frames.map((f, n) => (
                  <button key={n} type="button" role="tab" aria-selected={n === frame} aria-label={f.name ? `Frame ${n + 1}: ${f.name}` : `Frame ${n + 1} of ${frames.length}`} className={n === frame ? 'on' : ''} onClick={() => setFrame(n)} />
                ))}
              </div>
              <div className="frames">{frames.map((f, n) => <button key={n} type="button" className={n === frame ? 'on' : ''} onClick={() => setFrame(n)}><img src={media(f.imageFile)} alt={f.name ?? ''} /></button>)}</div>
            </>
          ) : (
            <>
              <div className="focus-swipe-track" style={{ translate: swipeX ? `${swipeX}px 0px` : undefined, transition: swiping ? 'none' : 'translate var(--t-quick) var(--ease)' }}>
                {stageMedia}
              </div>
              {frames && <div className="frames">{frames.map((f, n) => <button key={n} type="button" className={n === frame ? 'on' : ''} onClick={() => setFrame(n)}><img src={media(f.imageFile)} alt={f.name ?? ''} /></button>)}</div>}
            </>
          )}
        </div>
        <aside className="focus-side">
          <textarea ref={titleRef} rows={1} className="f-title" aria-label="Title" value={title} placeholder={displayTitle(entry)}
            onChange={e => setTitle(e.target.value.replace(/\r?\n/g, ' '))}
            onBlur={() => { if (title !== entry.title) save({ title }); sizeTitle(); }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }} />
          <WhyField key={entry.id} id={entry.id} value={why} kept={entry.rationale} onChange={setWhy} inputRef={whyRef} />

          {entry.colours?.length ? (
            <div className="f-palette" aria-label="Colours">
              <div className="f-swatches">
                {entry.colours.slice(0, 6).map(hex => (
                  <button
                    key={hex}
                    type="button"
                    className="f-swatch"
                    style={{ background: hex }}
                    title={onColor ? `Find colour ${hex}` : `Copy ${hex}`}
                    aria-label={onColor ? `Find colour ${hex}` : `Copy colour ${hex}`}
                    onClick={() => {
                      if (onColor) { onColor(hex); return; }
                      navigator.clipboard?.writeText(hex).catch(() => {});
                      toast(`Copied ${hex}`);
                    }}
                  />
                ))}
              </div>
            </div>
          ) : null}

          <div className="f-connect">
            <button type="button" className={`btn f-link f-addto${justSaved ? ' saved' : ''}`} onClick={() => onAddTo ? onAddTo(entry.id) : setConnecting(!connecting)}>
              <Icon d={justSaved ? I.check : I.plus} size={13} />
              <span>{justSaved ? 'Saved' : 'Add to…'}</span>
            </button>
            <button type="button" className={`btn f-link f-conn-btn${connecting ? ' on' : ''}`} aria-expanded={connecting} onClick={() => setConnecting(!connecting)}>
              <Icon d={I.link} size={13} />
              <span>Connect</span>
            </button>
            {src && (src.href || !onWeb) && (
              <button type="button" className="btn f-link quiet" onClick={() => src.href ? call('openExternal', src.href) : src.path && call('revealPath', src.path)} title={src.label}>
                <Icon d={I.out} size={13} />
                <span>Open original</span>
              </button>
            )}
            <button type="button" className={`btn f-link f-fav${entry.favorite ? ' on' : ''}`} aria-pressed={!!entry.favorite} aria-label={entry.favorite ? 'Favourited' : 'Favourite'} title={entry.favorite ? 'Favourited' : 'Favourite'} onClick={() => save({ favorite: !entry.favorite })}>
              <Icon d={I.star} size={13} fill={entry.favorite ? 'currentColor' : 'none'} />
            </button>
            {!isPhone && (
              <span className="f-actions" style={{ display: 'contents' }}>
                <button type="button" className={`btn f-link f-fav f-more${more ? ' on' : ''}`} onClick={() => { setMoreAt('side'); setMore(m => !m); }} aria-haspopup="menu" aria-expanded={more} aria-label="More" title="More">
                  <Icon d={I.more} size={15} />
                </button>
              </span>
            )}
          </div>

          {connecting && (
            <div className="pop connect f-conn-pop">
              <label className="f-label">Shared collections</label>
              {rooms.map(r => <button key={r.id} className={`pop-row check ${r.ids.includes(entry.id) ? 'on' : ''}`} onClick={() => saveRooms(toggleInRoom(rooms, r.id, entry.id))}><span>{r.title}</span><em>{r.ids.length}</em></button>)}
              <input className="side-new" placeholder="New shared collection…" onKeyDown={e => { if (e.key === 'Enter') { const v = (e.target as HTMLInputElement).value.trim(); if (v) { const made = addRoom(rooms, v); saveRooms(toggleInRoom(made.rooms, made.room.id, entry.id)); (e.target as HTMLInputElement).value = ''; } } }} />
              <label className="f-label">Link to another item</label>
              <input className="side-new" placeholder="Search items across your library…" value={linkQ} onChange={e => setLinkQ(e.target.value)} />
              {linkQ.trim() && (() => {
                const q = linkQ.trim().toLowerCase();
                const hits = all.filter(o => o.id !== entry.id && !isAutomatic(o) && `${displayTitle(o)} ${o.rationale} ${o.project}`.toLowerCase().includes(q)).slice(0, 6);
                return hits.length ? hits.map(o => {
                  const linked = !!entry.links?.includes(o.id);
                  return <button key={o.id} className={`pop-row check ${linked ? 'on' : ''}`} onClick={() => { save({ links: toggleLink(entry.links, o.id) }); toast(linked ? 'Unlinked' : `Linked to ${displayTitle(o)}`); }}><span>{displayTitle(o)}</span><em>{o.project}</em></button>;
                }) : <p className="quiet small" style={{ padding: '4px 8px', margin: 0 }}>No matching items</p>;
              })()}
            </div>
          )}

          {kept && <p className="f-kept" style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none', marginTop: 3 }}><path d="M3.5 8.5l3 3 6-7" /></svg><span>{kept}{entry.keptAt ? <time dateTime={entry.keptAt}> · {fmtDay(entry.keptAt)}, {fmtTime(entry.keptAt)}</time> : null}</span></p>}
          {/* Notes that came with it (Are.na's description, say): beside the picture, never in the why. */}
          {image && entry.body.trim() && entry.kind !== 'note' && entry.kind !== 'decision' && <p className="f-notes">{entry.body.trim()}</p>}
          {entry.voice && <VoiceNote key={entry.voice.file} voice={entry.voice} onRemove={onWeb ? undefined : dropVoice} />}

          <p className="f-byline" title={new Date(entry.createdAt).toLocaleString()}>
            <span>{fmtDay(entry.createdAt)} · {ago(entry.createdAt)}</span>
            {entry.width && entry.height ? <span> · {entry.width} × {entry.height}</span> : null}
          </p>
          {(() => {
            const pills: React.ReactNode[] = [];
            const author = entry.embed?.author?.trim();
            if (author) {
              pills.push(
                <button key="author" type="button" className="f-meta-pill" title={`Find "${author}"`} onClick={() => onFind?.(author)}>
                  <span>{author}</span>
                </button>,
              );
            }
            if (entry.arena) {
              const arenaUrl = entry.arena.url;
              pills.push(
                <a
                  key="arena"
                  className="f-meta-pill is-link"
                  href={arenaUrl}
                  target="_blank"
                  rel="noreferrer"
                  title={`Open Are.na · ${entry.arena.channel}`}
                  onClick={e => { e.preventDefault(); call('openExternal', arenaUrl); }}
                >
                  <span>Are.na · {entry.arena.channel}</span>
                  <Icon d={I.out} size={11} />
                </a>,
              );
            } else if (entry.sourceApp?.trim()) {
              const app = entry.sourceApp.trim();
              pills.push(
                <button key="app" type="button" className="f-meta-pill" title={`Find "${app}"`} onClick={() => onFind?.(app)}>
                  <span>{app}</span>
                </button>,
              );
            } else if (entry.link) {
              const dom = domainOf(entry.link);
              if (dom) {
                pills.push(
                  <button key="domain" type="button" className="f-meta-pill" title={`Find "${dom}"`} onClick={() => onFind?.(dom)}>
                    <span>{dom}</span>
                  </button>,
                );
              }
            }
            const seenTags = new Set<string>();
            for (const raw of entry.tags ?? []) {
              const tag = raw.trim().replace(/^#+/, '');
              const key = tag.toLowerCase();
              if (!tag || seenTags.has(key)) continue;
              seenTags.add(key);
              pills.push(
                <button key={`tag:${key}`} type="button" className="f-meta-pill is-tag" title={`Find #${tag}`} onClick={() => onFind?.(tag)}>
                  <span>#{tag}</span>
                </button>,
              );
              if (seenTags.size >= 6) break;
            }
            return pills.length ? <div className="f-meta-pills" role="group" aria-label="Details and tags">{pills}</div> : null;
          })()}

          {(() => {
            const cited = findBacklinks(entry, all), refs = outgoingMentions(entry, all);
            const projEntries = all.filter(o => o.project === entry.project && !isAutomatic(o));
            const projThumbs = projEntries.map(o => o.imageFile).filter((f): f is string => !!f).slice(0, 4);
            const collCard = (key: string, label: string, sub: string, thumbs: string[], onClick: () => void) => (
              <div key={key} className="f-coll-wrap">
                <button type="button" className="f-coll-card" onClick={onClick}>
                  <span className="f-coll-av" aria-hidden="true">
                    {thumbs[0] ? <img src={thumb(thumbs[0], 120)} alt="" loading="lazy" /> : <Icon d={I.folder} size={15} />}
                  </span>
                  <span className="f-coll-meta">
                    <b>{label}</b>
                    <span>{sub}</span>
                  </span>
                </button>
                {thumbs.length > 0 && (
                  <div className="f-coll-preview" aria-hidden="true">
                    <div className="f-coll-strip">
                      {thumbs.map((f, idx) => <img key={f + idx} src={thumb(f, 220)} alt="" loading="lazy" />)}
                    </div>
                    <div className="f-coll-pfoot">
                      <span className="f-coll-av"><img src={thumb(thumbs[0], 120)} alt="" loading="lazy" /></span>
                      <span className="f-coll-meta"><b>{label}</b><span>{sub}</span></span>
                    </div>
                  </div>
                )}
              </div>
            );
            return <>
              <div className="f-conns-head">
                <h3 className="f-head">Collections <em>{1 + mine.length}</em></h3>
              </div>
              <div className="f-conns f-coll-list">
                {collCard('p:' + entry.project, entry.project, `${inProject} ${inProject === 1 ? 'item' : 'items'}`, projThumbs, () => onProject(entry.project))}
                {mine.map(r => {
                  const idSet = new Set(r.ids);
                  const rThumbs = all.filter(o => idSet.has(o.id) && o.imageFile).map(o => o.imageFile!).slice(0, 4);
                  return collCard('r:' + r.id, r.title, `${r.ids.length} ${r.ids.length === 1 ? 'item' : 'items'} · Shared`, rThumbs, () => onRoom(r.id));
                })}
              </div>
              <div className="f-conns-head">
                <h3 className="f-head">Connections <em>{refs.length + cited.length}</em></h3>
              </div>
              <div className="f-conns f-conn-rows">
                {refs.map(r => (
                  <button key={'m:' + r.id} type="button" onClick={() => onGo(r.id)}>
                    <span>{displayTitle(r)}</span>
                    <em>{r.project}</em>
                    <i>Mentioned</i>
                  </button>
                ))}
                {cited.map(c => (
                  <button key={'c:' + c.id} type="button" onClick={() => onGo(c.id)}>
                    <span>{displayTitle(c)}</span>
                    <em>{c.project}</em>
                    <i>Cited by</i>
                  </button>
                ))}
                {!refs.length && !cited.length && <p className="quiet small">No mentions or citations yet.</p>}
              </div>
            </>;
          })()}
          <ProvenanceRail
            file={image && /^[a-f0-9]{64}(?:\.[a-z0-9]+)?$/i.test(image) ? image.slice(0, 64).toLowerCase() : undefined}
            imageFile={image}
            link={entry.link || undefined}
            via={entry.via}
            title={displayTitle(entry)}
            exclude={handle && meta?.pub?.slug ? `${handle}/${meta.pub.slug}` : undefined}
            onOpenGarden={onOpenGarden}
          />
          {thread && (
            <div className="f-thread">
              <div className="strip">
                {thread.entries.map(e => <button key={e.id} className={e.id === entry.id ? 'on' : ''} onClick={() => onGo(e.id)} title={`${fmtDay(e.createdAt)} · ${displayTitle(e)}`}>
                  {e.imageFile ? <img src={media(e.imageFile)} loading="lazy" alt="" /> : <span>{fmtDay(e.createdAt)}</span>}
                </button>)}
              </div>
            </div>
          )}

          {film && trimming && <FilmExport key={film} entry={entry} file={film} trim={trim} duration={duration} toast={toast} onWhole={wholeFilm} onFrame={framable ? () => setFraming(true) : undefined} />}

          {more && createPortal(
            isPhone ? (
              <FocusMenuSheet onClose={() => setMore(false)}>
                {menuRows}
              </FocusMenuSheet>
            ) : (
              <AnchoredDiv anchor={moreAt === 'bar' ? '.focus .f-mobile-bar .f-mb-more' : '.focus .f-actions .f-more'} className="pop f-menu" role="menu" aria-label="More" onClick={e => { if ((e.target as HTMLElement).closest('button')) setMore(false); }}>
                {menuRows}
              </AnchoredDiv>
            ),
            document.querySelector('.app') ?? document.body,
          )}
        </aside>
      </div>
      <section className="f-more-like" aria-label="More like this">
        <div className="f-ml-head">
          <h3 className="f-head">More like this</h3>
          {(localVisual.length > 0 || discoverHits.length > 0) && (
            <span className="f-ml-cue">
              {isChromaticHex(primaryHex) && (
                <i className="f-ml-dot" style={{ background: primaryHex, boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--ink) 22%, transparent)' }} aria-hidden="true" />
              )}
              Visual matches
            </span>
          )}
        </div>
        {moreLikeLocal.length > 0 || discoverHits.length > 0 ? (
          <div className="f-ml-grid">
            {moreLikeLocal.map(m => {
              const mTone = m.colours?.find(c => HEX6.test(c));
              const mStyle: React.CSSProperties | undefined = mTone ? { backgroundColor: `color-mix(in srgb, ${mTone} 18%, var(--raised))` } : undefined;
              const mVid = isVideoFile(m.mediaFile);
              const mVisual = mVid || !!m.imageFile;
              return (
                <button key={`loc:${m.id}`} type="button" className={`f-ml-card${mVisual ? '' : ' is-text'}`} style={mStyle} onClick={() => onGo(m.id)} aria-label={`Open ${displayTitle(m)}`}>
                  {mVid
                    ? <HoverVideo file={m.mediaFile!} poster={m.imageFile ? thumb(m.imageFile, 280) : undefined} />
                    : m.imageFile
                      ? <img ref={el => { if (el?.complete && el.naturalWidth > 0) el.classList.add('loaded'); }} src={thumb(m.imageFile, 280)} loading="lazy" decoding="async" alt={displayTitle(m)} onLoad={e => e.currentTarget.classList.add('loaded')} onError={e => e.currentTarget.classList.add('loaded')} />
                      : <span className={`b-words k-${m.kind}`}><p>{displayTitle(m)}</p></span>}
                  {mVisual && <span className="f-ml-veil" aria-hidden="true"><span>{displayTitle(m)}</span></span>}
                </button>
              );
            })}
            {discoverHits.map(hit => {
              const hTone = hit.palette?.find(c => HEX6.test(c));
              const hStyle: React.CSSProperties | undefined = hTone ? { backgroundColor: `color-mix(in srgb, ${hTone} 18%, var(--raised))` } : undefined;
              const isSaved = savedHits.has(hit.id);
              const picSrc = hit.posterUrl || hit.thumbUrl || hit.mediaUrl;
              return (
                <div key={`disc:${hit.id}`} className="f-ml-card is-remote" style={hStyle}>
                  <button
                    type="button"
                    className="f-ml-open"
                    aria-label={hit.title ? `Open ${hit.title}` : 'Open visual match'}
                    onClick={() => hit.sourceUrl ? call('openExternal', hit.sourceUrl) : keepDiscoverHit(hit)}
                  >
                    <img ref={el => { if (el?.complete && el.naturalWidth > 0) el.classList.add('loaded'); }} src={picSrc} loading="lazy" decoding="async" alt={hit.title || ''} onLoad={e => e.currentTarget.classList.add('loaded')} onError={e => e.currentTarget.classList.add('loaded')} />
                    <span className="f-ml-veil" aria-hidden="true"><span>{hit.title || hit.sourceLabel || 'Explore'}</span></span>
                  </button>
                  <button
                    type="button"
                    className={`f-ml-save${isSaved ? ' saved' : ''}`}
                    aria-label={isSaved ? `Saved ${hit.title || 'match'}` : `Save ${hit.title || 'match'} to ${entry.project}`}
                    title={isSaved ? 'Saved' : `Save to ${entry.project}`}
                    onClick={e => { e.stopPropagation(); keepDiscoverHit(hit); }}
                  >
                    <Icon d={isSaved ? I.check : I.plus} size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="quiet">Nothing else is kept in {entry.project} yet. What you keep next will sit here.</p>
        )}
      </section>
      <div className="f-mobile-bar" role="toolbar" aria-label="Actions">
        <button
          type="button"
          className="f-mb-btn"
          aria-label="Share"
          title="Share"
          onClick={shareItem}
        >
          <Icon d={I.share} size={18} />
        </button>
        <button
          type="button"
          className={`f-mb-add${justSaved ? ' saved' : ''}`}
          onClick={() => onAddTo ? onAddTo(entry.id) : setConnecting(!connecting)}
        >
          <Icon d={justSaved ? I.check : I.plus} size={15} />
          <span>{justSaved ? 'Saved' : 'Add to…'}</span>
        </button>
        <button
          type="button"
          className={`f-mb-btn f-mb-more${more && moreAt === 'bar' ? ' on' : ''}`}
          aria-label="More"
          aria-haspopup="menu"
          aria-expanded={more && moreAt === 'bar'}
          title="More"
          onClick={() => { setMoreAt('bar'); setMore(m => !m); }}
        >
          <Icon d={I.more} size={18} />
        </button>
      </div>
    </div>
  );
}

/** Mobile Focus More menu rendered as a scrim-backed draggable bottom sheet with grabber. */
function FocusMenuSheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayer(box, onClose, { rows: '.pop-row' });
  useSheetDrag(box, onClose);
  return (
    <div
      className="scrim nc-scrim f-menu-scrim"
      style={{ zIndex: 65, alignItems: 'end', padding: 0 }}
      onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={box}
        tabIndex={-1}
        className="pop f-menu"
        role="menu"
        aria-label="More"
        style={{
          position: 'relative',
          left: 'auto',
          right: 'auto',
          bottom: 'auto',
          width: '100%',
          maxHeight: '78dvh',
          borderRadius: '22px 22px 0 0',
          padding: '8px 10px max(18px, env(safe-area-inset-bottom, 0px))',
          boxSizing: 'border-box',
        }}
        onClick={e => { if ((e.target as HTMLElement).closest('button')) onClose(); }}
      >
        <div className="nc-grab" style={{ display: 'block', margin: '0 auto 8px' }} aria-hidden />
        {children}
      </div>
    </div>
  );
}

export interface ToastAction { label: string; run: () => void }
/** How long a toast stays (MOTION.md 3.11): a line, or a line with something to take back. */
export const HOLD_TOAST = 4000, HOLD_UNDO = 6000, LEAVE_MS = 120, TOAST_OWN_MS = 400;
/**
 * A line said at the bottom of the window. It fades in, stays its time (longer with something to take back, and not
 * while the pointer or the keyboard is on it), and fades out quickly. One at a time: a new line takes its place.
 */
export function useToast(): [string | null, (t: string, action?: ToastAction) => void, ToastAction | null, { leaving: boolean; n: number; hold: (on: boolean) => void; clear: (now?: boolean) => void }] {
  const [said, setSaid] = useState<{ text: string; action: ToastAction | null; leaving: boolean; n: number } | null>(null);
  const at = useRef(0);
  const timer = useRef<number>(0), gone = useRef<number>(0), left = useRef(0), since = useRef(0), held = useRef(false), count = useRef(0);
  const leave = () => { setSaid(s => s && { ...s, leaving: true }); gone.current = window.setTimeout(() => setSaid(null), LEAVE_MS); };
  const run = (ms: number) => { clearTimeout(timer.current); left.current = ms; since.current = Date.now(); if (!held.current) timer.current = window.setTimeout(leave, ms); };
  const say = (t: string, action?: ToastAction) => {
    clearTimeout(gone.current); held.current = false;
    setSaid({ text: t, action: action ?? null, leaving: false, n: ++count.current }); at.current = Date.now();
    run(action ? HOLD_UNDO : HOLD_TOAST);
  };
  const hold = (on: boolean) => {
    if (on === held.current) return; held.current = on;
    if (on) { clearTimeout(timer.current); left.current = Math.max(0, left.current - (Date.now() - since.current)); }
    else run(Math.max(left.current, 1200));
  };
  // A change of screen lets what was said about the last one go (Bluesky): at once, unless it was said by the very
  // step that changed the screen ("Started Posters" as Posters opens), which belongs to the new one.
  const clear = (now = false) => { if (!now && Date.now() - at.current < TOAST_OWN_MS) return; clearTimeout(timer.current); clearTimeout(gone.current); held.current = false; setSaid(null); };
  return [said?.text ?? null, say, said?.action ?? null, { leaving: !!said?.leaving, n: said?.n ?? 0, hold, clear }];
}

/**
 * An empty page: a title and a sentence or two, set where the content would be. No picture stands in for content;
 * the ghost appears only where the whole window has nothing else to show (`ghost`).
 */
export function Empty({ title, children, ghost, plain }: { title: string; children?: React.ReactNode; ghost?: boolean; plain?: boolean }) {
  return <div className={`empty ${plain ? 'plain' : ''}`}>{ghost && <Mascot size={64} />}<h2>{title}</h2><div>{children}</div></div>;
}

/** One of a few, side by side. Arrow keys move between them, as radio buttons do. */
export function Seg<T extends string>({ value, options, set, label, wide }: { value: T; options: readonly (readonly [T, string])[]; set: (v: T) => void; label: string; wide?: boolean }) {
  const move = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const to = (i + d + options.length) % options.length;
    set(options[to][0]); (e.currentTarget.parentElement?.children[to] as HTMLElement | undefined)?.focus();
  };
  return <div className={`seg ${wide ? 'wide' : ''}`} role="radiogroup" aria-label={label}>{options.map(([id, name], i) => <button key={id} role="radio" aria-checked={value === id} tabIndex={value === id ? 0 : -1} className={value === id ? 'on' : ''} onClick={() => set(id)} onKeyDown={e => move(e, i)}>{name}</button>)}</div>;
}

/** A popover from the chrome: the keyboard goes in with it, arrows walk its rows, and Escape hands focus back. */
export function Pop({ className, label, onClose, children, anchor }: { className: string; label: string; onClose: () => void; children: React.ReactNode;
  /** What opened it: it opens next to that, held on the screen (anchor.ts). */
  anchor?: Anchor }) {
  const box = useRef<HTMLDivElement>(null);
  useLayer(box, onClose, { rows: '.pop-row' });
  useAnchored(box, anchor);
  useSheetDrag(box, onClose);
  return <div ref={box} tabIndex={-1} role="dialog" aria-label={label} className={`pop ${className}`}>{children}</div>;
}

export interface MenuItem {
  label: string; icon?: string; danger?: boolean; on?: boolean; hint?: string; run?: () => void;
  /** Opens a second list in the menu's place (the projects to move to, the rooms to connect to). */
  more?: () => (MenuItem | null)[];
  /** Said quietly at the right: a count. */
  note?: string;
}
/** A box placed next to what opened it and held on the screen (anchor.ts), for menus that aren't a Pop. */
export function AnchoredDiv({ anchor, side, ...rest }: React.HTMLAttributes<HTMLDivElement> & { anchor: Anchor; side?: 'below' | 'beside' }) {
  const box = useRef<HTMLDivElement>(null);
  useAnchored(box, anchor, side);
  return <div ref={box} {...rest} />;
}

/** The rows of a menu: what each does, and a row that leads on opens its own list beside this one. */
function MenuRows({ items, open, onClose }: { items: (MenuItem | null)[]; open: (it: MenuItem, row: HTMLElement) => void; onClose: () => void }) {
  return <>{items.map((it, i) => it === null ? <hr key={i} /> : (
    <button key={i} role={it.on === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={it.on === undefined ? undefined : it.on} aria-haspopup={it.more ? 'menu' : undefined} className={`pop-row ${it.danger ? 'danger' : ''} ${it.on ? 'on' : ''}`}
      onClick={e => { if (it.more) open(it, e.currentTarget); else { it.run?.(); onClose(); } }}
      onKeyDown={e => { if (e.key === 'ArrowRight' && it.more) { e.preventDefault(); e.stopPropagation(); open(it, e.currentTarget); } }}>
      <i className="ic">{it.icon && <Icon d={it.icon} size={14} />}</i><span>{it.label}</span>{it.note && <em>{it.note}</em>}{it.hint && <kbd>{it.hint}</kbd>}{it.more && <i className="go"><Icon d={I.right} size={11} /></i>}
    </button>
  ))}</>;
}

/** A second list (Move to…, Connect to room…): beside the row that opened it, never over the menu it came from. */
function SubMenu({ title, items, row, onBack, onClose }: { title: string; items: (MenuItem | null)[]; row: HTMLElement; onBack: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useLayer(box, onBack, { rows: '.pop-row' });
  // Beside the menu's own edge (not the row's, which sits inside its padding), level with the row.
  useAnchored(box, () => { const r = row.getBoundingClientRect(), m = (row.closest('.pop.menu') ?? row).getBoundingClientRect(); return { left: m.left, right: m.right, top: r.top, bottom: r.bottom, width: m.width, height: r.height }; }, 'beside');
  useEffect(() => { box.current?.querySelector<HTMLElement>('.pop-row')?.focus(); }, []);
  return (
    <div ref={box} tabIndex={-1} role="menu" aria-label={title} className="pop menu sub" onMouseDown={e => e.stopPropagation()}
      onKeyDown={e => { if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); onBack(); } }}>
      <MenuRows items={items} open={() => {}} onClose={onClose} />
      {!items.length && <p className="pop-none">Nothing to choose from yet.</p>}
    </div>
  );
}

/** A small menu at the pointer, for the things you'd do to one capture. A row that leads on opens its own list beside it. */
export function ContextMenu({ at, items, onClose }: { at: { x: number; y: number }; items: (MenuItem | null)[]; onClose: () => void }) {
  useEffect(() => {
    const close = () => onClose();
    window.addEventListener('blur', close); window.addEventListener('resize', close);
    return () => { window.removeEventListener('blur', close); window.removeEventListener('resize', close); };
  }, []);
  const box = useRef<HTMLDivElement>(null);
  const [sub, setSub] = useState<{ title: string; items: (MenuItem | null)[]; row: HTMLElement } | null>(null);
  useLayer(box, onClose, { rows: '.pop-row' });
  useAnchored(box, pointRect(at.x, at.y));
  useEffect(() => { box.current?.querySelector<HTMLElement>('.pop-row')?.focus(); }, []);
  const open = (it: MenuItem, row: HTMLElement) => setSub(s => s?.row === row ? null : { title: it.label.replace(/…$/, ''), items: it.more!(), row });
  return (
    <div className="pop-scrim" onMouseDown={onClose} onContextMenu={e => { e.preventDefault(); onClose(); }}>
      <div ref={box} tabIndex={-1} role="menu" className="pop menu" onMouseDown={e => e.stopPropagation()}>
        <MenuRows items={items} open={open} onClose={onClose} />
      </div>
      {sub && <SubMenu key={sub.title} title={sub.title} items={sub.items} row={sub.row} onBack={() => setSub(null)} onClose={onClose} />}
    </div>
  );
}

/**
 * One of a list, chosen from the app's own menu rather than the system's: a button that says what is chosen,
 * and a popover of rows under it. Arrows walk the rows, Enter chooses, Escape hands focus back. `title` makes
 * it a menu of things to do (Move to…) rather than a value: the button then says the title and nothing is marked.
 */
export function Choose<T extends string | number>({ value, options, set, label, title, disabled, up, icon }: {
  value?: T; options: readonly (readonly [T, string])[]; set: (v: T) => void; label: string; title?: string; disabled?: boolean; up?: boolean; icon?: string;
}) {
  const [open, setOpen] = useState(false);
  const now = options.find(o => o[0] === value);
  return (
    <span className={`choose ${open ? 'open' : ''} ${up ? 'up' : ''}`}>
      <button type="button" className="choose-btn" aria-haspopup="listbox" aria-expanded={open} aria-label={title ? label : `${label}: ${now?.[1] ?? ''}`} disabled={disabled} onClick={() => setOpen(!open)}>
        {icon && <Icon d={icon} />}<span>{title ?? now?.[1] ?? ''}</span><svg width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 3.500 5 6.500l3-3" /></svg>
      </button>
      {open && <ChooseList value={title ? undefined : value} options={options} label={label} onClose={() => setOpen(false)} set={v => { setOpen(false); set(v); }} />}
    </span>
  );
}
function ChooseList<T extends string | number>({ value, options, set, label, onClose }: { value?: T; options: readonly (readonly [T, string])[]; set: (v: T) => void; label: string; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useLayer(box, onClose, { rows: '.pop-row' });
  // The row in use is where the keyboard starts; a click anywhere else lets the list go.
  useEffect(() => {
    (box.current?.querySelector<HTMLElement>('.pop-row.on') ?? box.current?.querySelector<HTMLElement>('.pop-row'))?.focus({ preventScroll: true });
    const away = (e: MouseEvent) => { if (!box.current?.parentElement?.contains(e.target as Node)) onClose(); };
    window.addEventListener('mousedown', away, true);
    return () => window.removeEventListener('mousedown', away, true);
  }, []);
  return (
    <div ref={box} tabIndex={-1} role="listbox" aria-label={label} className="pop choose-list">
      {options.map(([id, name]) => <button type="button" key={String(id)} role="option" aria-selected={value === id} className={`pop-row ${value === id ? 'on' : ''}`} onClick={() => set(id)}><span>{name}</span></button>)}
      {!options.length && <p className="pop-none">Nothing to choose from yet.</p>}
    </div>
  );
}

/**
 * A film or a song from a site, as its saved picture with a play mark and the provider's name. Nothing of the provider
 * loads until Play is pressed; then its player is framed from the one host core/embed.ts built it for.
 */
function Player({ entry, image }: { entry: Entry; image?: string }) {
  const [on, setOn] = useState(false);
  const p = playerOf(entry.link)!;
  if (on) return <iframe className="player" src={p.src} title={`${displayTitle(entry)}, on ${p.provider}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" referrerPolicy="strict-origin-when-cross-origin" />;
  return (
    <button className="player-still" onClick={() => setOn(true)} aria-label={`Play ${displayTitle(entry)} on ${p.provider}. It loads from ${p.provider}.`}>
      {image ? <img src={media(image)} alt="" draggable={false} /> : <span className="player-blank" />}
      <span className="player-play"><Icon d={I.play} size={18} /><span>Play on {p.provider}</span></span>
    </button>
  );
}

/** A film in the grid: loops muted while on screen (paused off-screen, in background tabs, and under reduced motion). */
function HoverVideo({ file, poster, aspect }: { file: string; poster?: string; aspect?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [paused, setPaused] = useState(false);
  const src = poster ? media(file) : `${media(file)}#t=0.1`;

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    setLoaded(v.readyState >= 2);
    const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    const reduced = () => !!mq?.matches;
    const syncPlay = (visible: boolean) => {
      if (visible && !document.hidden && !reduced()) {
        v.muted = true;
        const p = v.play();
        if (p) p.then(() => setPaused(false)).catch(() => setPaused(true));
      } else {
        if (!v.paused) v.pause();
        setPaused(true);
      }
    };
    let inView = true;
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(entries => { inView = !!entries[0]?.isIntersecting; syncPlay(inView); }, { rootMargin: '64px' })
      : null;
    if (io) io.observe(v);
    else syncPlay(true);
    const vis = () => syncPlay(inView);
    document.addEventListener('visibilitychange', vis);
    mq?.addEventListener?.('change', vis);
    return () => {
      io?.disconnect();
      document.removeEventListener('visibilitychange', vis);
      mq?.removeEventListener?.('change', vis);
    };
  }, [file]);

  return (
    <>
      <video
        ref={ref}
        src={src}
        poster={poster}
        style={aspect ? { aspectRatio: aspect } : undefined}
        className={loaded ? 'loaded' : undefined}
        onLoadedData={() => setLoaded(true)}
        onCanPlay={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
        preload="metadata"
        autoPlay
        muted
        loop
        playsInline
      />
      {paused && (
        <span className="b-vid-paused" aria-hidden="true">
          <svg width="9" height="9" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><path d="M2.5 1.5v7l6-3.5Z" /></svg>
        </span>
      )}
    </>
  );
}
