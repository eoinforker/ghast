import { useEffect, useMemo, useState } from 'react';
import { Cover, coverOf, extractColours, mergePalettes, themeOf, firstWords } from '../core/cover';
import { call, media } from './api';

// A cover's colours come from its own pictures. Reading a picture's colours means
// drawing it small and counting; that is done once per picture, remembered here and
// on this computer, and shared by every cover the picture appears on.

const KEY = 'ghast.colours.v1', MOST = 600;
const known = new Map<string, string[]>(load());
const waiting = new Map<string, Promise<string[]>>();
const listeners = new Set<() => void>();
let saveSoon = 0;

function load(): [string, string[]][] {
  try { const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(raw) ? raw.filter(x => Array.isArray(x) && typeof x[0] === 'string' && Array.isArray(x[1])) : []; } catch { return []; }
}
function save() {
  clearTimeout(saveSoon);
  saveSoon = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify([...known].slice(-MOST))); } catch { /* full or private: it is only a cache */ } }, 400);
}

/** One picture's colours: read through the main process (so the canvas stays clean), drawn at 40 pixels, counted. */
function read(file: string): Promise<string[]> {
  const had = known.get(file); if (had) return Promise.resolve(had);
  let p = waiting.get(file);
  if (!p) {
    p = (async () => {
      try {
        const bytes = await call<Uint8Array | null>('readMedia', file);
        if (!bytes) return [];
        const bmp = await createImageBitmap(new Blob([bytes as BlobPart]), { resizeWidth: 40, resizeHeight: 40, resizeQuality: 'low' });
        const c = new OffscreenCanvas(40, 40), ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(bmp, 0, 0); bmp.close();
        return extractColours(ctx.getImageData(0, 0, 40, 40).data);
      } catch { return []; }
    })().then(cs => { known.set(file, cs); waiting.delete(file); save(); listeners.forEach(f => f()); return cs; });
    waiting.set(file, p);
  }
  return p;
}

/** The colours of a few pictures, as one palette; undefined until the first of them has been read. */
export function usePalette(files: string[]): string[] | undefined {
  const key = files.join('\n');
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick(n => n + 1);
    listeners.add(f);
    for (const file of files) if (!known.has(file)) read(file);
    return () => { listeners.delete(f); };
  }, [key]);
  const lists = files.map(f => known.get(f)).filter((x): x is string[] => !!x);
  return lists.length || !files.length ? mergePalettes(lists) : undefined;
}

/** The cover for a name, its colour drawn from its pictures unless a theme was chosen. */
export function useCover(seed: string, files: string[], theme?: string | null): Cover {
  const colours = usePalette(theme ? [] : files.slice(0, 4));
  return useMemo(() => coverOf({ seed, colours, theme }), [seed, (colours ?? []).join(), theme]);
}

/** What a cover puts in a style: its one colour, and the ink for words set on it. */
export const coverStyle = (c: Cover): React.CSSProperties => ({ background: c.fill, ['--cover-ink' as any]: c.ink, ['--cover-fill' as any]: c.fill });
/** The quiet mat, for a cover with no colour of its own: the name in ink on it. */
export const MAT_STYLE: React.CSSProperties = { background: 'var(--card-2)', ['--cover-ink' as any]: 'var(--ink)', ['--cover-fill' as any]: 'var(--card-2)' };
/**
 * Whether a cover's colour came from the work: sampled from its pictures, or a theme the person chose. A colour
 * picked by the name alone is not the work's, so where there is no picture the cover is the mat instead.
 */
export const fromWork = (c: Cover, theme?: string | null) => c.from === 'pictures' || !!themeOf(theme);
/** A cover's style where it stands alone: its colour if the work gave one, the mat if not. */
export const workStyle = (c: Cover, theme?: string | null): React.CSSProperties => fromWork(c, theme) ? coverStyle(c) : MAT_STYLE;

/** One capture on a cover: a picture, or the first words of a capture that has none. */
export interface CoverItem { file?: string; text?: string; kind?: string }

/** The latest captures to put on a shelf cover, newest first: pictures at their shape, words as a small card. */
export function coverItems(list: { imageFile?: string; kind?: string; title?: string; body?: string; label?: string; link?: string }[], most = 4): CoverItem[] {
  return list.slice(0, most).map(e => e.imageFile ? { file: e.imageFile } : { text: firstWords(e.body || e.title || e.label || e.link || ''), kind: e.kind });
}


/** Four quiet 1px corner registration ticks for architectural empty and new-collection museum tiles. */
export function TileTicks() {
  return (
    <span className="cc-ticks" aria-hidden>
      <svg className="cc-tk tl" width="8" height="8" viewBox="0 0 8 8" fill="none"><path d="M.5 7.5V.5h7" stroke="currentColor" strokeWidth="1" /></svg>
      <svg className="cc-tk tr" width="8" height="8" viewBox="0 0 8 8" fill="none"><path d="M7.5 7.5V.5h-7" stroke="currentColor" strokeWidth="1" /></svg>
      <svg className="cc-tk bl" width="8" height="8" viewBox="0 0 8 8" fill="none"><path d="M.5.5v7h7" stroke="currentColor" strokeWidth="1" /></svg>
      <svg className="cc-tk br" width="8" height="8" viewBox="0 0 8 8" fill="none"><path d="M7.5.5v7h-7" stroke="currentColor" strokeWidth="1" /></svg>
    </span>
  );
}

/**
 * A cover as it is drawn: the work itself. On a shelf (pick 1) it is the latest four captures at their real shapes,
 * each with a hairline, on the paper: no mat, no colour field. A picture chosen as the cover fills it instead. With
 * nothing in it yet it is a quiet architectural museum tile with corner registration ticks (`empty`). Away from a shelf
 * (a room's header, a profile) the colour the pictures give is kept for where there is no work to show.
 */
export function CoverArt({ seed, files, items, theme, picture, src = media, className = '', say, empty, children }: {
  seed: string; files: string[]; theme?: string | null; picture?: string | null; className?: string; children?: React.ReactNode;
  /** The captures to show, words included; without it, the pictures in `files`. */
  items?: CoverItem[];
  /** With no pictures yet, the cover is its colour with this set on it (a project's name). */
  say?: string;
  /** On a shelf: with nothing in it yet, the one line a quiet architectural tile says. */
  empty?: string;
  /** Where a picture is drawn from: this archive's own, or another person's public room. */
  src?: (file: string) => string;
}) {
  const cover = useCover(seed, picture ? [picture, ...files] : files, theme);
  const shown: CoverItem[] = (items ?? files.map(file => ({ file }))).slice(0, 4);
  const pics = shown.filter(i => i.file);
  const none = !shown.length && !picture;
  return (
    <span className={`cc-art ${picture ? 'has-picture' : ''} ${shown.length ? `n${shown.length}` : 'none'} ${none && empty !== undefined ? 'vacant' : ''} ${none && !fromWork(cover, theme) ? 'mat' : ''} ${className}`} style={pics.length || picture ? coverStyle(cover) : workStyle(cover, theme)} data-from={cover.from}>
      {picture ? <span className="chan-cover" title="The cover, framed in the export studio"><img className="cc-picture" src={src(picture)} alt="" loading="lazy" decoding="async" draggable={false} /></span>
        : shown.length ? <span className="cc-stack" aria-hidden>{shown.map((it, i) => it.file
          ? <img key={it.file + i} className={`p${i}`} data-file={it.file} src={src(it.file)} alt="" loading="lazy" decoding="async" draggable={false} />
          : <span key={'w' + i} className={`p${i} cc-word k-${it.kind ?? 'note'}`}><span>{it.text}</span></span>)}</span>
        : empty !== undefined ? (
          <span className="cc-vacant-in">
            <TileTicks />
            <span className="cc-mini" aria-hidden><i className="m1" /><i className="m2" /><i className="m3" /></span>
            <span className="cc-empty">{empty}</span>
          </span>
        )
        : say ? <span className="cc-say" aria-hidden>{say}</span> : null}
      {children}
    </span>
  );
}
