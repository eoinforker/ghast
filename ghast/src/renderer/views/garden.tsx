import { useMemo, useRef, useState } from 'react';
import { GardenFilter, GardenNode, buildGarden } from '../../core/garden';
import { Room } from '../../core/rooms';
import { Entry, GrowthStage } from '../../core/types';
import { media } from '../api';
import { Block, Empty, Icon, Pop } from '../parts';

const STAGE_LABEL: Record<GrowthStage, string> = { seed: 'Seed', growing: 'Growing', evergreen: 'Evergreen' };

/** Gentle architectural arc between two studio board cards (never a harsh straight laser line). */
function arcPath(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const dx = b.x - a.x, dy = b.y - a.y;
  const dist = Math.hypot(dx, dy) || 1;
  // Subtle perpendicular lift scaled smoothly by distance, capped so arcs stay calm.
  const lift = Math.min(44, dist * 0.14);
  const nx = -dy / dist, ny = dx / dist;
  const cx = Math.round(mx + nx * lift), cy = Math.round(my + ny * lift);
  return `M${a.x} ${a.y} Q${cx} ${cy} ${b.x} ${b.y}`;
}

/**
 * The Garden: your archive seen non-chronologically, built in Ghast's exact visual language.
 * Index uses Ghast's real Block gallery grid grouped by tending stage; Map is a calm architectural
 * pinboard with subtle drafting ticks and curved threads tracing your direct links and rooms.
 */
export function Garden({ entries, rooms, onOpen, onProject, onCompose }: {
  entries: Entry[];
  rooms: Room[];
  onOpen: (id: string, e?: React.MouseEvent) => void;
  onProject: (name: string) => void;
  onCompose: () => void;
}) {
  const [mode, setMode] = useState<'index' | 'map'>('index');
  const [filter, setFilter] = useState<GardenFilter>('all');
  const [menuOpen, setMenuOpen] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  const graph = useMemo(
    () => buildGarden(entries, rooms, {
      filter,
      focusTended: mode === 'map',
      maxNodes: mode === 'map' ? 20 : 60,
    }),
    [entries, rooms, filter, mode],
  );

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

  const filterOpts: [GardenFilter, string, number][] = [
    ['all', 'Everything', graph.counts.total],
    ['connected', 'Connected', graph.counts.connected],
    ['evergreen', 'Evergreen', graph.counts.evergreen],
    ['growing', 'Growing', graph.counts.growing],
    ['seed', 'Seeds', graph.counts.seeds],
    ['notes', 'Notes', graph.counts.notes],
  ];
  const filterName = filterOpts.find(([id]) => id === filter)?.[1] ?? 'Everything';

  const grouped = useMemo(() => {
    const out: { key: string; title: string; items: GardenNode[] }[] = [];
    const byStage = (s: GrowthStage) => graph.nodes.filter(n => n.stage === s);
    const ev = byStage('evergreen'), gr = byStage('growing'), sd = byStage('seed');
    const rest = graph.nodes.filter(n => !n.stage);
    if (ev.length) out.push({ key: 'evergreen', title: 'Evergreen', items: ev });
    if (gr.length) out.push({ key: 'growing', title: 'Growing', items: gr });
    if (sd.length) out.push({ key: 'seed', title: 'Seeds', items: sd });
    if (rest.length) {
      const linked = rest.filter(n => n.degree > 0);
      const shown = out.length ? linked.slice(0, 16) : (linked.length ? linked : rest.slice(0, 24));
      if (shown.length) out.push({ key: 'tended', title: out.length ? 'Connected' : 'In your garden', items: shown });
    }
    return out;
  }, [graph.nodes]);

  if (!graph.counts.total) {
    return (
      <Empty title="Your garden is quiet">
        <p className="quiet">Keep a reference, write a note, or link two thoughts with <code>[[Title]]</code>.</p>
        <button className="btn primary" onClick={onCompose}>Write a note</button>
      </Empty>
    );
  }

  return (
    <div className="garden">
      <div className="gd-bar">
        <div className="gd-mode" role="tablist" aria-label="Garden view">
          <button type="button" role="tab" aria-selected={mode === 'index'} className={mode === 'index' ? 'on' : ''} onClick={() => setMode('index')}>Index</button>
          <button type="button" role="tab" aria-selected={mode === 'map'} className={mode === 'map' ? 'on' : ''} onClick={() => setMode('map')}>Map</button>
        </div>

        <div className="gd-filter-wrap">
          <button type="button" className={`gd-filter-btn ${menuOpen || filter !== 'all' ? 'on' : ''}`}
            aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(o => !o)}>
            <Icon d="M2 4.500h12M4.500 8h7M6.500 11.500h3" size={14} />
            <span>{filterName}</span>
          </button>
          {menuOpen && (
            <Pop className="view-menu gd-filter-menu" label="Filter garden" anchor=".gd-filter-btn" onClose={() => setMenuOpen(false)}>
              <div role="radiogroup" aria-label="Show" className="fm-group">
                {filterOpts.map(([id, label, count]) => (
                  <button key={id} type="button" role="radio" aria-checked={filter === id}
                    className={`pop-row radio ${filter === id ? 'on' : ''}`}
                    onClick={() => { setFilter(id); setMenuOpen(false); }}>
                    <span>{label}</span><em>{count || ''}</em>
                  </button>
                ))}
              </div>
            </Pop>
          )}
        </div>
      </div>

      {mode === 'map' ? (
        <div className="gd-stage-wrap">
          <div className="gd-stage" role="region" aria-label="Garden map"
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
                <defs>
                  <pattern id="gd-draft" width="48" height="48" patternUnits="userSpaceOnUse">
                    <path d="M24 21v6M21 24h6" className="gd-tick" vectorEffect="non-scaling-stroke" />
                  </pattern>
                </defs>
                <rect width={graph.width} height={graph.height} fill="url(#gd-draft)" />
                {graph.edges.map((ed, idx) => {
                  const a = byId.get(ed.from), b = byId.get(ed.to);
                  if (!a || !b) return null;
                  const lit = !activeSet || (activeSet.has(ed.from) && activeSet.has(ed.to));
                  return (
                    <path key={idx} d={arcPath(a, b)} vectorEffect="non-scaling-stroke"
                      className={`gd-edge e-${ed.kind} ${lit ? 'lit' : 'dim'}`} />
                  );
                })}
              </svg>

              {graph.clusters.map(c => (
                <button key={c.project} type="button" className="gd-cluster"
                  style={{ left: `${(c.x / graph.width) * 100}%`, top: `${(c.y / graph.height) * 100}%` }}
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
                    {n.imageFile ? (
                      <img src={media(n.imageFile)} alt="" loading="lazy" draggable={false} />
                    ) : (
                      <span className="gd-plate">
                        <b className="gd-card-t">{n.title}</b>
                        {n.why && <i className="gd-card-why">{n.why}</i>}
                      </span>
                    )}
                    {n.stage && <i className={`gd-dot st-${n.stage}`} title={STAGE_LABEL[n.stage]} />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="gd-foot">
            <div className="gd-peek" aria-live="polite">
              {activeNode ? (
                <>
                  <span className="gd-peek-title">
                    <b>{activeNode.title}</b>
                    <span>{activeNode.project}{activeNode.stage ? ` · ${STAGE_LABEL[activeNode.stage]}` : ''}{activeNode.degree > 0 ? ` · ${activeNode.degree} linked` : ''}</span>
                  </span>
                  {activeNode.why && <i className="why">{activeNode.why}</i>}
                </>
              ) : (
                <span className="quiet">Point at any block to trace its links across projects.</span>
              )}
            </div>
            <div className="gd-controls" role="group" aria-label="Map zoom">
              <button type="button" aria-label="Zoom out" onClick={() => setZoom(z => Math.max(0.7, +(z - 0.15).toFixed(2)))}>−</button>
              <button type="button" aria-label="Reset view" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>Fit</button>
              <button type="button" aria-label="Zoom in" onClick={() => setZoom(z => Math.min(1.6, +(z + 0.15).toFixed(2)))}>+</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="gd-index">
          {grouped.map(sec => (
            <section key={sec.key} className="gd-sec">
              <header className="gd-sec-h">
                <h2>{sec.title}</h2>
                <span>{sec.items.length}</span>
              </header>
              <div className="blocks grid">
                {sec.items.map(n => (
                  <Block key={n.id} entry={n.entry} why onClick={e => onOpen(n.id, e)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
