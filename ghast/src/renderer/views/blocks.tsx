import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Win, gridCols, windowOf } from '../../core/select';
import { Thread, reconcileBoard } from '../../core/sense';
import { findBlocks } from '../../core/palette';
import { Entry, ProjectMeta, ThemeBoard, byTime, hasWhy, isAutomatic, isKeyMoment } from '../../core/types';
import { ago, call, fmtDay, onWeb } from '../api';
import { OnComputer } from '../web';
import { Block, Empty, Icon, I, press } from '../parts';
import { Near, chunks } from '../near';
import { marks, useMarks, useShown } from '../selection';
import { DirectionBar } from './decisions';

export interface ViewOptions { layout: 'grid' | 'mood' | 'list'; sort: 'new' | 'old'; show: 'all' | 'key' | 'nowhy' | 'fav' | 'auto'; whys: boolean }
export const DEFAULT_VIEW: ViewOptions = { layout: 'grid', sort: 'new', show: 'all', whys: true };

export function applyView(entries: Entry[], v: ViewOptions, query: string): Entry[] {
  // Searching is the palette's matcher over every block here, best match first: what the view shows and its order are for browsing.
  if (query.trim()) return findBlocks(entries, query);
  let list = entries.filter(e =>
    v.show === 'key' ? isKeyMoment(e) : v.show === 'nowhy' ? !hasWhy(e) && !isAutomatic(e) : v.show === 'fav' ? !!e.favorite : v.show === 'auto' ? true : !isAutomatic(e) || e.favorite);
  list = [...list].sort(byTime);
  return v.sort === 'new' ? list.reverse() : list;
}

// Past this many blocks a list draws only what is near the screen.
const WINDOW_FROM = 160, GRID = { min: 228, gapX: 34, gapY: 46 }, ROW = 61, RUN = 60;
interface Geo { cols: number; cell: number; pitch: number; win: Win }

function Row({ e, onOpen, onMenu }: { e: Entry; onOpen: (id: string, e: React.MouseEvent) => void; onMenu?: (id: string, e: React.MouseEvent) => void }) {
  const mark = useMarks(e.id);
  return (
    <button className={`row-block ${marks(mark)}`} data-id={e.id} onClick={ev => onOpen(e.id, ev)} onContextMenu={ev => { ev.preventDefault(); onMenu?.(e.id, ev); }}>
      {/* A decision has no picture to show small, and its card cut to a thumbnail only crops its words: a green dot says what it is. */}
      {e.kind === 'decision' && !e.imageFile ? <span className="row-dot" aria-hidden /> : <Block entry={e} small />}
      <span className="t">{e.favorite ? '★ ' : ''}{e.kind === 'decision' && !e.imageFile && <em className="row-kind">Decision · </em>}{e.title || e.body.slice(0, 80) || e.label || e.kind}</span>
      <span className="why">{e.rationale.trim()}</span>
      <span className="m">{e.project}</span><span className="m">{fmtDay(e.createdAt)}</span>
    </button>
  );
}

/**
 * Blocks laid out the way the view menu says: an even grid, a moodboard,
 * or a list. A long grid or list keeps every row the same height and
 * draws only the rows near the screen; a long moodboard is set in runs,
 * each drawn as it comes near.
 */
export function BlockList({ list, view, threadSize, onOpen, onMenu }: {
  list: Entry[]; view: ViewOptions; threadSize?: Map<string, number>; selected?: Set<string>;
  onOpen: (id: string, e: React.MouseEvent) => void; onMenu?: (id: string, e: React.MouseEvent) => void;
}) {
  const ids = useMemo(() => list.map(e => e.id), [list]);
  const box = useRef<HTMLDivElement>(null);
  const rows = view.layout === 'list', mood = view.layout === 'mood', windowed = list.length > WINDOW_FROM && !mood;
  const caption = view.whys ? 76 : 32;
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
      const cols = rows ? 1 : gridCols(width, GRID.min, GRID.gapX);
      const cell = rows ? ROW : Math.round((width - (cols - 1) * GRID.gapX) / cols * .75) + caption, pitch = rows ? ROW : cell + GRID.gapY;
      const win = windowOf(list.length, cols, pitch, sc.getBoundingClientRect().top - el.getBoundingClientRect().top, sc.clientHeight, rows ? 8 : 2);
      setGeo(g => g && g.cols === cols && g.cell === cell && g.win.first === win.first && g.win.last === win.last && g.win.after === win.after ? g : { cols, cell, pitch, win });
    };
    const later = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    sc.addEventListener('scroll', later, { passive: true });
    const ro = new ResizeObserver(later); ro.observe(el); ro.observe(sc);
    return () => { sc.removeEventListener('scroll', later); ro.disconnect(); cancelAnimationFrame(raf); };
  }, [windowed, rows, caption, list.length]);

  // The keyboard can go to a block that isn't drawn: scroll to where its row is.
  useShown(ids, id => {
    const g = at.current, el = box.current, sc = scroller(), i = ids.indexOf(id);
    if (!g || !el || !sc || i < 0) return;
    const y = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop + Math.floor(i / g.cols) * g.pitch;
    if (y < sc.scrollTop + 24) sc.scrollTop = y - 24; else if (y + g.cell > sc.scrollTop + sc.clientHeight - 110) sc.scrollTop = y + g.cell - sc.clientHeight + 110;
  });

  const shown = !windowed ? list : geo ? list.slice(geo.win.first, geo.win.last) : list.slice(0, 24);
  const space = windowed && geo ? { paddingTop: geo.win.before, paddingBottom: geo.win.after } : undefined;
  const cell = (e: Entry) => <div key={e.id} onContextMenu={ev => { ev.preventDefault(); onMenu?.(e.id, ev); }}><Block entry={e} why={view.whys} count={threadSize?.get(e.id)} onClick={ev => onOpen(e.id, ev)} /></div>;
  if (rows) return (
    <div className={`rows ${space ? 'win' : ''}`} ref={box} style={space && { ...space, gridAutoRows: ROW }}>
      {shown.map(e => <Row key={e.id} e={e} onOpen={onOpen} onMenu={onMenu} />)}
    </div>
  );
  if (mood && list.length > WINDOW_FROM) return (
    <div ref={box}>
      {chunks(list, RUN).map((run, i) => <Near key={run[0].id} className="blocks mood" first={i === 0} guess={Math.ceil(run.length / 4) * 320}>{() => run.map(cell)}</Near>)}
    </div>
  );
  return (
    <div className={`blocks ${view.layout} ${space ? 'win' : ''}`} ref={box} style={space && geo ? { ...space, gridTemplateColumns: `repeat(${geo.cols}, minmax(0, 1fr))`, gridAutoRows: geo.cell } : undefined}>
      {shown.map(cell)}
    </div>
  );
}

/**
 * A project's front page, set out like a channel: what it is, where it
 * comes from, what it connects to, then every block in an even grid.
 */
export function Blocks({ meta, entries, threads, saved, view, query, onOpen, onMenu, onThemes, onDecisions, toast, onSources, onAdd, gesture }: {
  meta: ProjectMeta; entries: Entry[]; threads: Thread[]; saved?: ThemeBoard; view: ViewOptions; query: string;
  onOpen: (id: string, e: React.MouseEvent) => void; onMenu: (id: string, e: React.MouseEvent) => void;
  onThemes: () => void; onDecisions?: () => void; toast?: (t: string) => void; onSources: () => void; onAdd: (what: 'note' | 'link') => void; gesture: string;
}) {
  const list = useMemo(() => applyView(entries, view, query), [entries, view, query]);
  const board = useMemo(() => reconcileBoard(saved, entries), [saved, entries]);
  const threadSize = useMemo(() => { const m = new Map<string, number>(); for (const t of threads) m.set(t.entries[t.entries.length - 1].id, t.entries.length); return m; }, [threads]);
  // When the first things arrive in an empty project, the page starts again from its cover.
  const had = useRef(entries.length);
  useEffect(() => { if (!had.current && entries.length) document.querySelector('.content')?.scrollTo(0, 0); had.current = entries.length; }, [entries.length]);
  if (!entries.length) return <Start project={meta.name} onSources={onSources} onAdd={onAdd} gesture={gesture} />;
  const first = entries[0], last = entries[entries.length - 1];
  const groups = board.groups.filter(g => g.ids.length).slice(0, 3);
  // One group that Ghast named for everything is not yet a theme worth listing.
  const sorted = groups.length > 1 || groups.some(g => g.title !== 'Unsorted');
  const leaf = (f: string) => f.split(/[\\/]/).filter(Boolean).pop() ?? f;
  const sources: [string, string][] = [...(meta.repo ? [['Git', leaf(meta.repo)] as [string, string]] : []), ...(meta.folders?.length ? [['Folders', meta.folders.map(leaf).join(', ')] as [string, string]] : []), ...(meta.figmaFile ? [['Figma', 'Connected'] as [string, string]] : [])];
  return (
    <div className="channel">
      {/* What is known about the project, as one editorial line under its cover: the person's words, a quiet line of
          facts, then what can be reached from here as chips. Never a database's columns. */}
      <section className="deck" aria-label="About this project">
        <p className={meta.about ? 'deck-about' : 'deck-about none'} {...press(onSources, meta.about ? `About this project: ${meta.about}. Change it` : 'Say what this project is, in your words')}>{meta.about || 'What is this project, in your words?'}</p>
        <p className="deck-facts">Started {fmtDay(first.createdAt)} · Modified {ago(last.createdAt)}</p>
        <div className="deck-chips">
          {sorted
            ? <>{groups.map(g => <button key={g.id} className="chip theme-chip" onClick={onThemes}>{g.title}<em>{g.ids.length}</em></button>)}
                {board.groups.length > groups.length && <button className="chip" onClick={onThemes}>{board.groups.length - groups.length} more</button>}</>
            : <button className="chip theme-chip" onClick={onThemes}>Groups form on the map</button>}
          {sources.map(([k, v]) => <button key={k} className="chip src-chip" onClick={onWeb ? undefined : onSources} title={v}><Icon d={k === 'Git' ? I.git : k === 'Folders' ? I.folder : I.out} size={13} />{k}<em>{v}</em></button>)}
          {onDecisions && toast ? <DirectionBar meta={meta} entries={entries} onDecisions={onDecisions} toast={toast} onSources={!onWeb && !sources.length ? onSources : undefined} />
            : !onWeb && !sources.length && <button className="chip src-chip" onClick={onSources}><Icon d={I.plus} size={13} />Connect a source</button>}
        </div>
      </section>
      {query.trim() && <p className="tl-count">{list.length} of {entries.length} match “{query.trim()}”</p>}
      {list.length ? <BlockList list={list} view={view} threadSize={threadSize} onOpen={onOpen} onMenu={onMenu} />
        : <Empty title="Nothing matches"><p className="quiet">Try fewer words, or change what the view shows.</p></Empty>}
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
  // In a browser there is no repository, folder or screen to reach: what can be brought is what the person hands over.
  if (onWeb) return (
    <div className="start">
      <h2>Nothing in {project} yet</h2>
      {doors}
      <p className="quiet">A picture, a link or some words can also be pasted.</p>
      <OnComputer>Capturing the screen, a git history, a followed folder and a Figma file’s versions come in through Ghast on a computer, and appear here.</OnComputer>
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
