import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Win, gridCols, windowOf } from '../../core/select';
import { Thread, reconcileBoard } from '../../core/sense';
import { findBlocks } from '../../core/palette';
import { Entry, ProjectMeta, ThemeBoard } from '../../core/types';
import { DEFAULT_FILTER, Filter, applyFilter, typeOf } from '../../core/filter';
import { Block, Empty, Icon, I } from '../parts';
import { useShown } from '../selection';

/** What a grid shows: one short filter (a kind, an order), and, from a standard, only the captures behind it. */
export interface ViewOptions extends Filter { only?: { label: string; ids: string[] } }
export const DEFAULT_VIEW: ViewOptions = { ...DEFAULT_FILTER };

export function applyView(entries: Entry[], v: ViewOptions, query: string, board?: ThemeBoard): Entry[] {
  // Searching is the palette's matcher over every block here, best match first: the filter's kind still holds.
  if (query.trim()) return findBlocks(entries, query).filter(e => v.type === 'all' || typeOf(e) === v.type);
  return applyFilter(entries, v, { board, only: v.only?.ids });
}

// Past this many blocks a grid draws only what is near the screen. Every cell is the same square with a caption of
// the same height under it, so rows can be counted without being drawn.
const WINDOW_FROM = 160;
interface Geo { cols: number; cell: number; pitch: number; win: Win }
/** The grid's measures, from the strict scale in look.css: the smallest cell, the gaps, and the caption under each. */
export const GRID = { min: 196, gapX: 32, gapY: 40, pureGapY: 20, caption: 74, phone: { gapX: 16, gapY: 28, pureGapY: 12 } };

/**
 * Blocks in the one grid: every capture gets the same square, its caption under it at the same height, as on Are.na.
 * A long grid keeps every row the same height and draws only the rows near the screen.
 */
export function BlockList({ list, view, showWhys = false, threadSize, onOpen, onQuickAdd, onMenu }: {
  list: Entry[]; view?: ViewOptions; showWhys?: boolean; threadSize?: Map<string, number>; selected?: Set<string>;
  onOpen: (id: string, e: React.MouseEvent) => void; onQuickAdd?: (id: string, e: React.MouseEvent) => void; onMenu?: (id: string, e: React.MouseEvent) => void;
}) {
  const ids = useMemo(() => list.map(e => e.id), [list]);
  const box = useRef<HTMLDivElement>(null);
  const windowed = list.length > WINDOW_FROM;
  const [geo, setGeo] = useState<Geo | null>(null);
  const at = useRef(geo); at.current = geo;
  const scroller = () => box.current?.closest<HTMLElement>('.content') ?? null;

  useLayoutEffect(() => {
    const el = box.current, sc = scroller();
    if (!windowed || !el || !sc) { setGeo(null); return; }
    let raf = 0;
    const read = () => {
      raf = 0;
      const width = el.clientWidth;
      if (!width) return;
      const narrow = width < 600;
      const gx = narrow ? GRID.phone.gapX : GRID.gapX;
      const gy = narrow ? (showWhys ? GRID.phone.gapY : GRID.phone.pureGapY) : (showWhys ? GRID.gapY : GRID.pureGapY);
      const cap = showWhys ? GRID.caption : 0;
      const cols = narrow ? 2 : gridCols(width, GRID.min, gx);
      const cell = Math.round((width - (cols - 1) * gx) / cols) + cap, pitch = cell + gy;
      const win = windowOf(list.length, cols, pitch, sc.getBoundingClientRect().top - el.getBoundingClientRect().top, sc.clientHeight, 2);
      setGeo(g => g && g.cols === cols && g.cell === cell && g.win.first === win.first && g.win.last === win.last && g.win.after === win.after ? g : { cols, cell, pitch, win });
    };
    const later = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    sc.addEventListener('scroll', later, { passive: true });
    const ro = new ResizeObserver(later); ro.observe(el); ro.observe(sc);
    return () => { sc.removeEventListener('scroll', later); ro.disconnect(); cancelAnimationFrame(raf); };
  }, [windowed, list.length, showWhys]);

  // The keyboard can go to a block that isn't drawn: scroll to where its row is.
  useShown(ids, id => {
    const g = at.current, el = box.current, sc = scroller(), i = ids.indexOf(id);
    if (!g || !el || !sc || i < 0) return;
    const y = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop + Math.floor(i / g.cols) * g.pitch;
    if (y < sc.scrollTop + 24) sc.scrollTop = y - 24; else if (y + g.cell > sc.scrollTop + sc.clientHeight - 110) sc.scrollTop = y + g.cell - sc.clientHeight + 110;
  });

  const shown = !windowed ? list : geo ? list.slice(geo.win.first, geo.win.last) : list.slice(0, 24);
  const space = windowed && geo ? { paddingTop: geo.win.before, paddingBottom: geo.win.after } : undefined;
  const cell = (e: Entry) => <div key={e.id} onContextMenu={ev => { ev.preventDefault(); onMenu?.(e.id, ev); }}><Block entry={e} why pure={!showWhys} count={threadSize?.get(e.id)} onClick={ev => onOpen(e.id, ev)} onQuickAdd={onQuickAdd} /></div>;
  return (
    <div className={`blocks grid ${!showWhys ? 'pure' : ''} ${space ? 'win' : ''}`} ref={box} style={space && geo ? { ...space, gridTemplateColumns: `repeat(${geo.cols}, minmax(0, 1fr))`, gridAutoRows: geo.cell } : undefined}>
      {shown.map(cell)}
    </div>
  );
}

import { media } from '../api';
import { SuggestedFill } from './collection';

/**
 * A project's front page, set out like a channel: what it is, where it
 * comes from, what it connects to, then every block in a natural masonry grid.
 */
export function Blocks({ meta, entries, allEntries, threads, saved, view, showWhys = false, query, onOpen, onQuickAdd, onMenu, onThemes, onDecisions, toast, onSources, onAdd, onPhoto, onImport, onSuggestAdd, phone, gesture, fresh, onExample }: {
  meta: ProjectMeta; entries: Entry[]; allEntries?: Entry[]; threads: Thread[]; saved?: ThemeBoard; view: ViewOptions; showWhys?: boolean; query: string;
  onOpen: (id: string, e: React.MouseEvent) => void; onQuickAdd?: (id: string, e: React.MouseEvent) => void; onMenu: (id: string, e: React.MouseEvent) => void;
  onThemes: () => void; onDecisions?: () => void; toast?: (t: string) => void; onSources: () => void; onAdd: (what: 'note' | 'link') => void;
  onPhoto?: () => void; onImport?: () => void; onSuggestAdd?: (id: string) => Promise<void> | void; phone?: boolean; gesture: string;
  /** In a browser: nothing of the person's anywhere yet, and the way to open the example. */
  fresh?: boolean; onExample?: () => void;
}) {
  const board = useMemo(() => reconcileBoard(saved, entries), [saved, entries]);
  const list = useMemo(() => applyView(entries, view, query, board), [entries, view, query, board]);
  const threadSize = useMemo(() => { const m = new Map<string, number>(); for (const t of threads) m.set(t.entries[t.entries.length - 1].id, t.entries.length); return m; }, [threads]);
  // When the first things arrive in an empty project, the page starts again from its cover.
  const had = useRef(entries.length);
  useEffect(() => { if (!had.current && entries.length) document.querySelector('.content')?.scrollTo(0, 0); had.current = entries.length; }, [entries.length]);
  if (!entries.length) {
    if (query.trim() || view.type !== 'all' || view.only) {
      return (
        <div className="channel">
          <Empty title="Nothing matches"><p className="quiet">Try fewer words, or another kind.</p></Empty>
        </div>
      );
    }
    return <Start project={meta.name} allEntries={allEntries ?? []} onSources={onSources} onAdd={onAdd} onPhoto={onPhoto} onImport={onImport} onSuggestAdd={onSuggestAdd} phone={phone} gesture={gesture} fresh={!!fresh} onExample={onExample} />;
  }
  return (
    <div className="channel">
      {query.trim() && <p className="tl-count">{list.length} of {entries.length} match “{query.trim()}”</p>}
      {list.length ? <BlockList list={list} view={view} showWhys={showWhys} threadSize={threadSize} onOpen={onOpen} onQuickAdd={onQuickAdd} onMenu={onMenu} />
        : <Empty title="Nothing matches"><p className="quiet">Try fewer words, or another kind.</p></Empty>}
    </div>
  );
}

import { startersFor } from '../../core/starters';

/** An empty project: calm visual backdrop from your library (or starters on Day 1), four clean ways to start, and Suggested matches to fill it in one tap. */
export function Start({ project, allEntries = [], onSources, onAdd, onPhoto, onImport, onSuggestAdd, phone, fresh, onExample }: {
  project: string; allEntries?: Entry[]; onSources: () => void; onAdd: (what: 'note' | 'link') => void; onPhoto?: () => void; onImport?: () => void; onSuggestAdd?: (id: string) => Promise<void> | void; phone?: boolean; gesture: string;
  fresh?: boolean; onExample?: () => void;
}) {
  const drift = useMemo(() => {
    const pics = allEntries.filter(e => e.imageFile).slice(0, 4).map(e => ({ id: e.id, src: media(e.imageFile!) }));
    return pics.length ? pics : startersFor(null).slice(0, 4).map(s => ({ id: s.id, src: s.src }));
  }, [allEntries]);
  return (
    <section className="channel starter-empty" aria-label={`Start ${project}`}>
      {drift.length > 0 && (
        <div className="drift-bg" aria-hidden>
          {drift.map(e => <img key={e.id} src={e.src} alt="" loading="lazy" />)}
        </div>
      )}
      <div className="starter-fg">
        <p className="starter-lead">Save anything that catches your eye, with a line of why — arrange a Board, share a garden, or let your standards emerge.</p>
        <div className="blocks starter-grid">
          <button type="button" className="starter-card" onClick={() => onPhoto ? onPhoto() : onSources()}>
            <Icon d={I.photo} size={17} />
            <span className="starter-body">
              <b className="starter-title">Add photos</b>
              <span className="starter-desc">{phone ? 'Pick from your photos or files.' : 'Pick images, or drag them onto this page.'}</span>
            </span>
          </button>
          <button type="button" className="starter-card" onClick={() => onAdd('link')}>
            <Icon d={I.link} size={17} />
            <span className="starter-body">
              <b className="starter-title">Paste a link</b>
              <span className="starter-desc">YouTube, X, Instagram, Figma, Are.na + 18 more.</span>
            </span>
          </button>
          <button type="button" className="starter-card" onClick={() => onAdd('note')}>
            <Icon d={I.note} size={17} />
            <span className="starter-body">
              <b className="starter-title">Write a note</b>
              <span className="starter-desc">Jot down a thought, quote, or decision.</span>
            </span>
          </button>
          <button type="button" className="starter-card" onClick={() => onImport ? onImport() : onSources()}>
            <Icon d={I.folder} size={17} />
            <span className="starter-body">
              <b className="starter-title">Import…</b>
              <span className="starter-desc">Are.na, bookmarks, CSV, Notion, or Granola.</span>
            </span>
          </button>
        </div>
        {onSuggestAdd && <SuggestedFill project={project} allEntries={allEntries} onAdd={onSuggestAdd} />}
        {fresh && onExample && (
          <div className="starter-example">
            <button type="button" className="starter-example-btn" onClick={onExample}>
              <b>Look round the example</b>
              <span>Glasshouse, six posters and why</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
