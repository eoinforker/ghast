import { useMemo, useRef, useState } from 'react';
import { GardenFilter, GardenNode, buildGarden } from '../../core/garden';
import { Room } from '../../core/rooms';
import { Entry, GrowthStage } from '../../core/types';
import { fmtDay, media } from '../api';
import { Empty, Icon, I, Seg } from '../parts';

const STAGE_LABEL: Record<GrowthStage, string> = { seed: 'Seed', growing: 'Growing', evergreen: 'Evergreen' };

/**
 * The Garden: your entire archive seen topographically rather than chronologically.
 * Projects, rooms, explicit [[links]], and recurring concepts weave into one calm constellation,
 * alongside a non-chronological Index grouped by tending stage (Evergreen, Growing, Seeds).
 */
export function Garden({ entries, rooms, onOpen, onProject, onCompose }: {
  entries: Entry[];
  rooms: Room[];
  onOpen: (id: string, e?: React.MouseEvent) => void;
  onProject: (name: string) => void;
  onCompose: () => void;
}) {
  const [mode, setMode] = useState<'map' | 'index'>('map');
  const [filter, setFilter] = useState<GardenFilter>('all');
  const [pattern, setPattern] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [hover, setHover] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  const graph = useMemo(() => buildGarden(entries, rooms, { filter, query: q, pattern }), [entries, rooms, filter, q, pattern]);

  const byId = useMemo(() => new Map(graph.nodes.map(n => [n.id, n])), [graph.nodes]);
  const neighbours = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const ed of graph.edges) {
      if (!m.has(ed.from)) m.set(ed.from, new Set());
      if (!m.has(ed.to)) m.set(ed.to, new Set());
      m.get(ed.from)!.add(ed.to);
      m.get(ed.to)!.add(ed.from);
    }
    return m;
  }, [graph.edges]);

  const activeNode: GardenNode | null = hover ? byId.get(hover) ?? null : null;
  const activeSet = useMemo(() => {
    if (!hover) return null;
    const s = new Set<string>([hover]);
    for (const n of neighbours.get(hover) ?? []) s.add(n);
    return s;
  }, [hover, neighbours]);

  const filters: [GardenFilter, string, number][] = [
    ['all', 'All', graph.counts.total],
    ['connected', 'Connected', graph.counts.connected],
    ['notes', 'Notes', graph.counts.notes],
    ['evergreen', 'Evergreen', graph.counts.evergreen],
    ['growing', 'Growing', graph.counts.growing],
    ['seed', 'Seeds', graph.counts.seeds],
  ];

  const grouped = useMemo(() => {
    const out: { key: string; title: string; note: string; items: GardenNode[] }[] = [];
    const byStage = (s: GrowthStage) => graph.nodes.filter(n => n.stage === s);
    const ev = byStage('evergreen'), gr = byStage('growing'), sd = byStage('seed');
    const rest = graph.nodes.filter(n => !n.stage);
    if (ev.length) out.push({ key: 'evergreen', title: 'Evergreen', note: 'Ideas and references you keep returning to.', items: ev });
    if (gr.length) out.push({ key: 'growing', title: 'Growing', note: 'Work in progress, project diaries, and threads being pulled.', items: gr });
    if (sd.length) out.push({ key: 'seed', title: 'Seeds', note: 'First sparks, quotes, and early questions.', items: sd });
    if (rest.length) out.push({ key: 'tended', title: out.length ? 'Everything else' : 'In your garden', note: 'Mark any block Seed, Growing or Evergreen inside Focus to tend it over time.', items: rest });
    return out;
  }, [graph.nodes]);

  if (!graph.counts.total) {
    return (
      <Empty title="Your garden is quiet">
        <p className="quiet">Keep a reference, write a note, or connect two thoughts with <code>[[Title]]</code> — your topography grows here automatically.</p>
        <button className="btn primary" onClick={onCompose}>Write a note</button>
      </Empty>
    );
  }

  return (
    <div className="garden">
      <div className="gd-bar">
        <Seg label="Garden view" value={mode} options={[['map', 'Topography'], ['index', 'Index']] as const} set={setMode} />
        <div className="find-chips gd-chips" role="group" aria-label="Filter garden">
          {filters.map(([id, label, count]) => (
            <button key={id} type="button" className={filter === id ? 'on' : ''} onClick={() => setFilter(id)}>
              {label}{count > 0 ? ` · ${count}` : ''}
            </button>
          ))}
        </div>
        <div className="gd-right">
          <input className="gd-search" type="search" aria-label="Filter your garden" placeholder="Filter…" value={q} onChange={e => setQ(e.target.value)} />
          <button type="button" className="btn" onClick={onCompose}><Icon d={I.note} size={14} />Note</button>
        </div>
      </div>

      {graph.patterns.length > 0 && (
        <div className="gd-patterns" role="group" aria-label="Recurring concepts">
          <span className="gd-pat-lbl">Recurring</span>
          {graph.patterns.map(p => (
            <button key={p.term} type="button" className={`gd-pat ${pattern === p.term ? 'on' : ''}`}
              onClick={() => setPattern(cur => cur === p.term ? null : p.term)}>
              {p.term}<em>{p.count}</em>
            </button>
          ))}
          {pattern && <button type="button" className="gd-pat-clear" onClick={() => setPattern(null)}>Clear</button>}
        </div>
      )}

      {mode === 'map' ? (
        <div className="gd-stage-wrap">
          <div className="gd-stage" role="region" aria-label="Garden topography map"
            onPointerDown={e => {
              if ((e.target as HTMLElement).closest('button')) return;
              drag.current = { sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={e => {
              if (!drag.current) return;
              setPan({ x: drag.current.ox + (e.clientX - drag.current.sx), y: drag.current.oy + (e.clientY - drag.current.sy) });
            }}
            onPointerUp={() => { drag.current = null; }}
            onPointerCancel={() => { drag.current = null; }}>
            <div className="gd-canvas" style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})` }}>
              <svg className="gd-edges" viewBox={`0 0 ${graph.width} ${graph.height}`} preserveAspectRatio="none" aria-hidden>
                {graph.edges.map((ed, idx) => {
                  const a = byId.get(ed.from), b = byId.get(ed.to);
                  if (!a || !b) return null;
                  const lit = !activeSet || (activeSet.has(ed.from) && activeSet.has(ed.to));
                  return (
                    <line key={idx} x1={a.x} y1={a.y} x2={b.x} y2={b.y} vectorEffect="non-scaling-stroke"
                      className={`gd-edge e-${ed.kind} ${lit ? 'lit' : 'dim'}`} />
                  );
                })}
              </svg>

              {graph.clusters.map(c => (
                <button key={c.project} type="button" className="gd-cluster" style={{ left: `${(c.x / graph.width) * 100}%`, top: `${Math.max(4, ((c.y - 110) / graph.height) * 100)}%` }}
                  onClick={() => onProject(c.project)}>
                  {c.project}
                </button>
              ))}

              {graph.nodes.map(n => {
                const dim = activeSet && !activeSet.has(n.id);
                return (
                  <button key={n.id} type="button"
                    className={`gd-node ${n.imageFile ? 'has-pic' : 'is-text'} ${n.stage ? `st-${n.stage}` : ''} ${hover === n.id ? 'on' : ''} ${dim ? 'dim' : ''}`}
                    style={{ left: `${(n.x / graph.width) * 100}%`, top: `${(n.y / graph.height) * 100}%` }}
                    onMouseEnter={() => setHover(n.id)}
                    onMouseLeave={() => setHover(cur => cur === n.id ? null : cur)}
                    onFocus={() => setHover(n.id)}
                    onBlur={() => setHover(cur => cur === n.id ? null : cur)}
                    onClick={e => onOpen(n.id, e)}
                    aria-label={`${n.title}, in ${n.project}${n.stage ? `, ${STAGE_LABEL[n.stage]}` : ''}`}>
                    {n.imageFile ? <img src={media(n.imageFile)} alt="" loading="lazy" draggable={false} />
                      : <span className="gd-card-t">{n.title}</span>}
                    {n.stage && <i className={`gd-dot st-${n.stage}`} title={STAGE_LABEL[n.stage]} />}
                  </button>
                );
              })}
            </div>

            <div className="gd-controls" role="group" aria-label="Map controls">
              <button type="button" aria-label="Zoom out" onClick={() => setZoom(z => Math.max(0.65, +(z - 0.15).toFixed(2)))}>−</button>
              <button type="button" aria-label="Reset view" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>Fit</button>
              <button type="button" aria-label="Zoom in" onClick={() => setZoom(z => Math.min(1.8, +(z + 0.15).toFixed(2)))}>+</button>
            </div>

            <div className="gd-legend" aria-hidden>
              <span><i className="lg-link" />Direct link</span>
              <span><i className="lg-room" />Shared room</span>
              <span><i className="lg-thread" />Recurring thread</span>
            </div>
          </div>

          <div className="gd-peek" aria-live="polite">
            {activeNode ? (
              <>
                <div className="gd-peek-head">
                  <b>{activeNode.title}</b>
                  <span className="gd-peek-meta">
                    {activeNode.project}
                    {activeNode.stage ? ` · ${STAGE_LABEL[activeNode.stage]}` : ''}
                    {activeNode.degree > 0 ? ` · ${activeNode.degree} connection${activeNode.degree === 1 ? '' : 's'}` : ''}
                  </span>
                </div>
                {activeNode.why && <p className="why">{activeNode.why}</p>}
              </>
            ) : (
              <p className="quiet">Point at any block to trace its connections across projects, or click to open it.</p>
            )}
          </div>
        </div>
      ) : (
        <div className="gd-index">
          {grouped.map(sec => (
            <section key={sec.key} className="gd-sec">
              <header className="gd-sec-h">
                <h2>{sec.title}</h2>
                <span>{sec.items.length}</span>
                <p>{sec.note}</p>
              </header>
              <ul className="gd-list">
                {sec.items.map(n => (
                  <li key={n.id}>
                    <button type="button" className="gd-row" onClick={e => onOpen(n.id, e)}>
                      {n.imageFile ? <img className="gd-th" src={media(n.imageFile)} alt="" loading="lazy" /> : <span className="gd-th text" aria-hidden>{n.entry.kind === 'decision' ? '◆' : '¶'}</span>}
                      <span className="gd-row-body">
                        <b>{n.title}</b>
                        {n.why ? <i className="why">{n.why}</i> : n.entry.body.trim() ? <span className="gd-snip">{n.entry.body.trim().slice(0, 140)}</span> : null}
                      </span>
                      <span className="gd-row-meta">
                        <span>{n.project}</span>
                        {n.degree > 0 && <span>{n.degree} linked</span>}
                        <span>{fmtDay(n.entry.createdAt)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
