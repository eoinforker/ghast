import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Win, gridCols, windowOf } from '../../core/select';
import { Thread, reconcileBoard } from '../../core/sense';
import { findBlocks } from '../../core/palette';
import { Entry, ProjectMeta, ThemeBoard } from '../../core/types';
import { DEFAULT_FILTER, Filter, applyFilter, typeOf } from '../../core/filter';
import { ago, call, fmtDay, onWeb } from '../api';
import { LibraryStart } from './start-web';
import { Block, Empty, Icon, I, press } from '../parts';
import { useShown } from '../selection';
import { DirectionBar } from './decisions';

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
export const GRID = { min: 196, gapX: 32, gapY: 40, caption: 74, phone: { gapX: 16, gapY: 28 } };

/**
 * Blocks in the one grid: every capture gets the same square, its caption under it at the same height, as on Are.na.
 * A long grid keeps every row the same height and draws only the rows near the screen.
 */
export function BlockList({ list, view, threadSize, onOpen, onMenu }: {
  list: Entry[]; view?: ViewOptions; threadSize?: Map<string, number>; selected?: Set<string>;
  onOpen: (id: string, e: React.MouseEvent) => void; onMenu?: (id: string, e: React.MouseEvent) => void;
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
      const narrow = width < 600, gx = narrow ? GRID.phone.gapX : GRID.gapX, gy = narrow ? GRID.phone.gapY : GRID.gapY;
      const cols = narrow ? 2 : gridCols(width, GRID.min, gx);
      const cell = Math.round((width - (cols - 1) * gx) / cols) + GRID.caption, pitch = cell + gy;
      const win = windowOf(list.length, cols, pitch, sc.getBoundingClientRect().top - el.getBoundingClientRect().top, sc.clientHeight, 2);
      setGeo(g => g && g.cols === cols && g.cell === cell && g.win.first === win.first && g.win.last === win.last && g.win.after === win.after ? g : { cols, cell, pitch, win });
    };
    const later = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    sc.addEventListener('scroll', later, { passive: true });
    const ro = new ResizeObserver(later); ro.observe(el); ro.observe(sc);
    return () => { sc.removeEventListener('scroll', later); ro.disconnect(); cancelAnimationFrame(raf); };
  }, [windowed, list.length]);

  // The keyboard can go to a block that isn't drawn: scroll to where its row is.
  useShown(ids, id => {
    const g = at.current, el = box.current, sc = scroller(), i = ids.indexOf(id);
    if (!g || !el || !sc || i < 0) return;
    const y = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop + Math.floor(i / g.cols) * g.pitch;
    if (y < sc.scrollTop + 24) sc.scrollTop = y - 24; else if (y + g.cell > sc.scrollTop + sc.clientHeight - 110) sc.scrollTop = y + g.cell - sc.clientHeight + 110;
  });

  const shown = !windowed ? list : geo ? list.slice(geo.win.first, geo.win.last) : list.slice(0, 24);
  const space = windowed && geo ? { paddingTop: geo.win.before, paddingBottom: geo.win.after } : undefined;
  const cell = (e: Entry) => <div key={e.id} onContextMenu={ev => { ev.preventDefault(); onMenu?.(e.id, ev); }}><Block entry={e} why count={threadSize?.get(e.id)} onClick={ev => onOpen(e.id, ev)} /></div>;
  return (
    <div className={`blocks grid ${space ? 'win' : ''}`} ref={box} style={space && geo ? { ...space, gridTemplateColumns: `repeat(${geo.cols}, minmax(0, 1fr))`, gridAutoRows: geo.cell } : undefined}>
      {shown.map(cell)}
    </div>
  );
}

/**
 * A project's front page, set out like a channel: what it is, where it
 * comes from, what it connects to, then every block in an even grid.
 */
export function Blocks({ meta, entries, threads, saved, view, query, onOpen, onMenu, onThemes, onDecisions, toast, onSources, onAdd, gesture, fresh, onExample }: {
  meta: ProjectMeta; entries: Entry[]; threads: Thread[]; saved?: ThemeBoard; view: ViewOptions; query: string;
  onOpen: (id: string, e: React.MouseEvent) => void; onMenu: (id: string, e: React.MouseEvent) => void;
  onThemes: () => void; onDecisions?: () => void; toast?: (t: string) => void; onSources: () => void; onAdd: (what: 'note' | 'link') => void; gesture: string;
  /** In a browser: nothing of the person's anywhere yet, and the way to open the example. */
  fresh?: boolean; onExample?: () => void;
}) {
  const board = useMemo(() => reconcileBoard(saved, entries), [saved, entries]);
  const list = useMemo(() => applyView(entries, view, query, board), [entries, view, query, board]);
  const threadSize = useMemo(() => { const m = new Map<string, number>(); for (const t of threads) m.set(t.entries[t.entries.length - 1].id, t.entries.length); return m; }, [threads]);
  // When the first things arrive in an empty project, the page starts again from its cover.
  const had = useRef(entries.length);
  useEffect(() => { if (!had.current && entries.length) document.querySelector('.content')?.scrollTo(0, 0); had.current = entries.length; }, [entries.length]);
  if (!entries.length) return onWeb ? <LibraryStart project={meta.name} fresh={!!fresh} onAdd={onAdd} onExample={onExample} /> : <Start project={meta.name} onSources={onSources} onAdd={onAdd} gesture={gesture} />;
  const first = entries[0], last = entries[entries.length - 1];
  const groups = board.groups.filter(g => g.ids.length).slice(0, 3);
  // One group that Ghast named for everything is not yet a theme worth listing.
  const sorted = groups.length > 1 || groups.some(g => g.title !== 'Unsorted');
  const leaf = (f: string) => f.split(/[\\/]/).filter(Boolean).pop() ?? f;
  const sources: [string, string][] = [...(meta.repo ? [['Git', leaf(meta.repo)] as [string, string]] : []), ...(meta.folders?.length ? [['Folders', meta.folders.map(leaf).join(', ')] as [string, string]] : []), ...(meta.figmaFile ? [['Figma', 'Connected'] as [string, string]] : [])];
  return (
    <div className="channel">
      {query.trim() && <p className="tl-count">{list.length} of {entries.length} match “{query.trim()}”</p>}
      {list.length ? <BlockList list={list} view={view} threadSize={threadSize} onOpen={onOpen} onMenu={onMenu} />
        : <Empty title="Nothing matches"><p className="quiet">Try fewer words, or another kind.</p></Empty>}
    </div>
  );
}

/** An empty project: most of its history already exists somewhere, so offer to bring it. */
export function Start({ project, onSources, onAdd, gesture }: { project: string; onSources: () => void; onAdd: (what: 'note' | 'link') => void; gesture: string }) {
  const pick = (method: string) => () => call(method, project);
  // What anyone can do, as plain rows; on a computer, the past it can bring in sits under them.
  const doors = (
    <div className="tiles doors">
      <button className="door" onClick={pick('pickFiles')}><Icon d={I.clip} size={16} /><b>{onWeb ? 'Add pictures or files' : 'Add files'}</b><span>or drop them anywhere on the page</span></button>
      <button className="door" onClick={() => onAdd('note')}><Icon d={I.note} size={16} /><b>Write a note</b></button>
      <button className="door" onClick={() => onAdd('link')}><Icon d={I.link} size={16} /><b>Paste a link</b></button>
    </div>
  );
  return (
    <div className="start">
      <h2>Nothing in {project} yet</h2>
      {doors}
      <p className="or">Or bring in what already exists</p>
      <div className="tiles doors past">
        <button className="door" onClick={() => call('shoot')}><Icon d={I.camera} size={16} /><b>Capture the screen</b><span>{gesture}, from any app</span></button>
        <button className="door" onClick={pick('pickRepo')}><Icon d={I.git} size={16} /><b>Git history</b><span>each commit as a block</span></button>
        <button className="door" onClick={pick('pickWatchFolder')}><Icon d={I.folder} size={16} /><b>A folder of exports</b><span>what is saved there arrives here</span></button>
        <button className="door" onClick={onSources}><Icon d={I.out} size={16} /><b>A Figma file’s versions</b><span>through Sources</span></button>
      </div>
    </div>
  );
}
