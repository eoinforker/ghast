import { useEffect, useMemo, useRef, useState } from 'react';
import { Chapter, Zoom, chapters, days } from '../../core/sense';
import { findBlocks } from '../../core/palette';
import { Entry, displayTitle, hasWhy, isAutomatic, isKeyMoment } from '../../core/types';
import { fmtDay, fmtLong, onWeb } from '../api';
import { Empty, Thumb, press } from '../parts';
import { Near, chunks } from '../near';
import { useShown } from '../selection';

// Past this many captures on screen, days are drawn in runs as they come near.
const LONG = 300, RUN = 48;

const LEVELS: { zoom: Zoom; name: string; hint: string }[] = [
  { zoom: 0, name: 'Steps', hint: 'Everything, in order' },
  { zoom: 1, name: 'Moments', hint: 'Notes, decisions, and turning points' },
  { zoom: 2, name: 'Chapters', hint: 'Stretches of work, by theme' },
  { zoom: 3, name: 'Weeks', hint: 'Week by week' },
];

export interface TimelineProps {
  entries: Entry[]; zoom: Zoom; setZoom: (z: Zoom) => void; query: string;
  onOpen: (id: string, e: React.MouseEvent) => void; gesture: string;
}

/**
 * The process in order. One slider takes it from every step to the whole
 * project, so a thousand captures over six months still read as a story.
 */
export function Timeline({ entries, zoom, setZoom, query, onOpen, gesture }: TimelineProps) {
  const [showAuto, setShowAuto] = useState(false);
  const [filter, setFilter] = useState<'all' | 'fav' | 'nowhy'>('all');
  const userPickedZoom = useRef(false);

  const filtered = useMemo(() => {
    // The same matcher as the palette decides what is found; the timeline keeps it in the order it happened.
    const found = query.trim() ? new Set(findBlocks(entries, query).map(e => e.id)) : null;
    return entries.filter(e => {
      if (filter === 'fav' && !e.favorite) return false;
      if (filter === 'nowhy' && (hasWhy(e) || isAutomatic(e) || e.kind === 'text')) return false;
      return !found || found.has(e.id);
    });
  }, [entries, query, filter]);

  const searching = !!query.trim() || filter !== 'all';
  const autoCount = useMemo(() => filtered.filter(isAutomatic).length, [filtered]);
  const visible = useMemo(() => {
    if (searching) return filtered;
    if (zoom === 0) return showAuto ? filtered : filtered.filter(e => !isAutomatic(e) || e.favorite);
    return filtered.filter(isKeyMoment);
  }, [filtered, zoom, showAuto, searching]);

  // When a collection has saves but no noted moments yet, default smoothly to Steps instead of an empty Moments screen.
  useEffect(() => {
    if (!userPickedZoom.current && !searching && zoom === 1 && entries.length > 0 && visible.length === 0) {
      setZoom(0);
    }
  }, [searching, zoom, entries.length, visible.length, setZoom]);

  const byDay = zoom <= 1 || searching;
  const dayList = useMemo(() => byDay ? days(visible) : [], [visible, byDay]);
  // What the arrows and a shift-click walk through, in the order it is drawn. A long timeline draws its days in runs, only near the screen.
  useShown(useMemo(() => byDay ? dayList.flatMap(d => d.entries.map(e => e.id)) : null, [dayList, byDay]));
  const long = visible.length > LONG;

  if (!entries.length && onWeb) return <Empty title="Nothing here yet"><p>What is added to this collection appears here in order.</p></Empty>;
  if (!entries.length) {
    return <Empty title="Nothing here yet">
      <p>Tap <kbd>{gesture}</kbd> anywhere to keep what you’re looking at. Select a frame, some text or a link first and Ghast keeps it as what it is.</p>
      <p className="quiet">Or just work. Ghast keeps a picture when your work moves on, and picks up the screenshots you already take.</p>
    </Empty>;
  }

  return (
    <div className="timeline">
      <div className="tl-bar">
        <div className="zoom" role="group" aria-label="Timeline view">
          <div className="zoom-track">
            {LEVELS.map(l => <button key={l.zoom} className={zoom === l.zoom ? 'on' : ''} title={l.hint} onClick={() => { userPickedZoom.current = true; setZoom(l.zoom); }}>{l.name}</button>)}
          </div>
        </div>
        <div className="tl-filters">
          <button className={`chip ${filter === 'fav' ? 'on' : ''}`} onClick={() => setFilter(filter === 'fav' ? 'all' : 'fav')}>★ Favourites</button>
          <button className={`chip ${filter === 'nowhy' ? 'on' : ''}`} onClick={() => setFilter(filter === 'nowhy' ? 'all' : 'nowhy')}>Unnoted</button>
          {zoom === 0 && autoCount > 0 && !searching && <button className={`chip ${showAuto ? 'on' : ''}`} onClick={() => setShowAuto(!showAuto)}>{showAuto ? 'Hide' : 'Show'} {autoCount} automatic</button>}
        </div>
      </div>

      {searching && <p className="tl-count">{visible.length} of {entries.length} captures</p>}
      {!visible.length && (
        searching
          ? <Empty title="Nothing matches"><p className="quiet">Try fewer words, or clear the filter.</p></Empty>
          : zoom === 1
            ? <Empty title="No moments yet"><p className="quiet">Add a note on any save to see moments here.</p><button type="button" className="btn" onClick={() => { userPickedZoom.current = true; setZoom(0); }}>Show all steps</button></Empty>
            : <Empty title="Nothing here yet"><p className="quiet">Items added to this collection appear here in order.</p></Empty>
      )}

      {byDay && dayList.map((d, n) => {
        const key = zoom === 1 && !searching, height = key ? 190 : 132;
        const thumb = (e: Entry) => <Thumb key={e.id} entry={e} height={height} caption why={zoom === 1 || searching} onClick={ev => onOpen(e.id, ev)} />;
        return (
          <section className="day" key={d.key}>
            <header><h3>{fmtLong(d.date)}</h3><span className="n">{d.entries.length}</span></header>
            {long
              ? <div className="runs">{chunks(d.entries, RUN).map((run, i) => <Near key={run[0].id} className={`table ${key ? 'key' : ''}`} first={n < 3 && i === 0} guess={Math.ceil(run.length / 4) * (height + (key ? 110 : 60))}>{() => run.map(thumb)}</Near>)}</div>
              : <div className={`table ${key ? 'key' : ''}`}>{d.entries.map(thumb)}</div>}
          </section>
        );
      })}

      {zoom === 2 && !searching && <Chapters list={chapters(entries.filter(e => !isAutomatic(e)))} onOpen={onOpen} />}
      {zoom === 3 && !searching && <Weeks entries={entries} onOpen={onOpen} />}
    </div>
  );
}

function Chapters({ list, onOpen }: { list: Chapter[]; onOpen: TimelineProps['onOpen'] }) {
  return (
    <div className="chapters">
      {list.map((c, i) => {
        const shown = (c.keyMoments.length ? c.keyMoments : c.entries).filter(e => e.imageFile).slice(0, 7);
        const lead = c.lead && c.lead.rationale.trim() ? c.lead : c.keyMoments.find(e => e.rationale.trim());
        return (
          <section className="chapter" key={c.id}>
            <div className="ch-head">
              <span className="ch-n">{String(i + 1).padStart(2, '0')}</span>
              <h3>{c.title || 'Untitled stretch'}</h3>
              <span className="ch-meta">{fmtDay(c.from)}{fmtDay(c.to) !== fmtDay(c.from) ? ` – ${fmtDay(c.to)}` : ''} · {c.entries.length} captures · {c.keyMoments.length} key</span>
            </div>
            {lead && <blockquote className="ch-lead" {...press(ev => onOpen(lead.id, ev as React.MouseEvent))}>{lead.rationale.trim()}<cite>{displayTitle(lead)}</cite></blockquote>}
            <div className="table">
              {shown.map(e => <Thumb key={e.id} entry={e} height={112} onClick={ev => onOpen(e.id, ev)} />)}
              {c.entries.length > shown.length && <span className="more">+{c.entries.length - shown.length}</span>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Weeks({ entries, onOpen }: { entries: Entry[]; onOpen: TimelineProps['onOpen'] }) {
  const weeks = useMemo(() => {
    const map = new Map<number, Entry[]>();
    for (const e of entries) {
      const d = new Date(e.createdAt); d.setHours(0, 0, 0, 0);
      const start = d.getTime() - ((d.getDay() + 6) % 7) * 86400_000;
      if (!map.has(start)) map.set(start, []);
      map.get(start)!.push(e);
    }
    return [...map].sort((a, b) => a[0] - b[0]);
  }, [entries]);
  const max = Math.max(...weeks.map(w => w[1].length), 1);
  return (
    <div className="weeks">
      {weeks.map(([start, list]) => {
        const key = list.filter(isKeyMoment);
        const pics = (key.length ? key : list).filter(e => e.imageFile).slice(0, 12);
        return (
          <div className="week" key={start}>
            <span className="w-date">{new Date(start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
            <span className="w-bar" title={`${list.length} captures`}><i style={{ width: `${Math.max(4, (list.length / max) * 100)}%` }} /></span>
            <div className="w-pics">{pics.map(e => <Thumb key={e.id} entry={e} height={44} onClick={ev => onOpen(e.id, ev)} />)}</div>
            <span className="w-n">{list.length} · {key.length} key</span>
          </div>
        );
      })}
    </div>
  );
}
