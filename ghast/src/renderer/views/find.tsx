import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FIND_COLORS, FIND_KINDS, FIND_WHEN, FindFilters, FindKind, FindWhen, Found, findEntries } from '../../core/find';
import { Entry, isImageFile } from '../../core/types';
import { layered } from '../dialog';
import { Block, Icon, I } from '../parts';
import { useColours } from './memory';
import './find.css';

export interface FindState { q: string; scope: string | null; seq: number }

/**
 * Search as a page (Are.na's search, GAPS-APP gap 20): the words at the top, large and still editable; quiet chips
 * for Ghast's own dimensions (No why yet, Decisions, Dead ends, Past week); results held smoothly between keystrokes
 * with matched words marked right in the serif why.
 */
export function FindView({ find, entries, blocked, onOpen, onMenu, onDismiss, onQuery }: {
  find: FindState; entries: Entry[]; blocked: boolean;
  onOpen: (id: string) => void; onMenu: (id: string, e: React.MouseEvent) => void; onDismiss: () => void; onQuery: (q: string) => void;
}) {
  const [f, setF] = useState<FindFilters>({ project: find.scope, when: 'any' });
  const [q, setQ] = useState(find.q);
  const dq = useDeferredValue(q);
  useEffect(() => { setQ(find.q); setF({ project: find.scope, when: 'any' }); }, [find.seq]);
  useEffect(() => { setQ(find.q); }, [find.q]);
  const mine = entries;
  useColours(mine);
  const readingColours = useMemo(() => mine.some(e => isImageFile(e.imageFile) && !e.colours && !/\.(heic|avif|bmp)$/i.test(e.imageFile!)), [mine]);
  const activeColor = f.color?.toLowerCase() ?? null;
  const isCustomColor = !!activeColor && !FIND_COLORS.some(sw => sw.hex === activeColor);
  const activeFilter = !!(f.kind || (f.why && f.why !== 'any') || f.deadEnd || f.source || (f.when && f.when !== 'any') || activeColor);
  const found = useMemo(() => {
    const hits = findEntries(mine, dq, f);
    if (hits.length || dq.trim() || activeFilter) return hits;
    return mine
      .filter(e => !f.project || e.project === f.project)
      .slice()
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
      .slice(0, 60)
      .map(e => ({ e, score: 1, in: 'title' as const, snippet: '' }));
  }, [mine, dq, f, activeFilter]);
  // Hold the last hits briefly while refining a query so the grid never blinks blank mid-word.
  const held = useRef<{ q: string; list: Found[] }>({ q: '', list: [] });
  const shown = useMemo(() => {
    if (found.length) { held.current = { q: dq, list: found }; return found; }
    if (dq !== q && dq.trim() && held.current.list.length) return held.current.list;
    held.current = { q: dq, list: [] };
    return found;
  }, [found, dq, q]);
  // Each filter says how many it would hold with the others as they are.
  const count = (o: FindFilters) => findEntries(mine, dq, { ...f, ...o }).length;
  const kinds = useMemo(() => FIND_KINDS.map(k => ({ ...k, n: count({ kind: k.id }) })), [mine, dq, f.project, f.why, f.deadEnd, f.when, f.source, f.color]);
  const projects = useMemo(() => {
    const by = new Map<string, number>();
    for (const x of findEntries(mine, dq, { ...f, project: null })) by.set(x.e.project, (by.get(x.e.project) ?? 0) + 1);
    return [...by].sort((a, b) => b[1] - a[1]);
  }, [mine, dq, f.kind, f.why, f.deadEnd, f.when, f.source, f.color]);
  const whys = useMemo(() => count({ why: 'yes' }), [mine, dq, f.kind, f.project, f.deadEnd, f.when, f.source, f.color]);
  const noWhys = useMemo(() => count({ why: 'no' }), [mine, dq, f.kind, f.project, f.deadEnd, f.when, f.source, f.color]);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (blocked) return;
    const key = (e: KeyboardEvent) => {
      if (layered() || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape' && !(e.target as HTMLElement).closest?.('input')) { e.preventDefault(); onDismiss(); }
      if (e.key === '/' && !/INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) { e.preventDefault(); field.current?.focus(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [blocked]);

  const set = (o: FindFilters) => setF(x => ({ ...x, ...o }));
  const inProjects = new Set(shown.map(x => x.e.project)).size;
  const byWhy = shown.filter(x => x.in === 'why').length;
  const opt = (on: boolean, label: string, n: number | null, pick: () => void, key?: string) => (
    <button key={key ?? label} className={`find-opt${on ? ' on' : ''}`} aria-pressed={on} disabled={!on && n === 0} onClick={pick}><span>{label}</span>{n !== null && <em>{n}</em>}</button>
  );
  return (
    <div className="find" key={find.seq}>
      <header className="find-head">
        <label className="find-q"><Icon d={I.search} size={22} />
          {f.project && <button type="button" className="find-scope-chip" onClick={e => { e.preventDefault(); set({ project: null }); }} aria-label={`Remove ${f.project} filter and search everything`}><span>{f.project}</span><Icon d={I.close} size={11} /></button>}
          {f.color && <button type="button" className="find-scope-chip find-color-chip" onClick={e => { e.preventDefault(); set({ color: null }); }} aria-label={`Remove ${f.color.toUpperCase()} colour filter`}><i className="find-color-dot" style={{ background: f.color }} /><span>{f.color.toUpperCase()}</span><Icon d={I.close} size={11} /></button>}
          <input ref={field} value={q} aria-label="Search" spellCheck={false} placeholder={f.project ? 'Search…' : 'Search everything…'}
            onChange={e => setQ(e.target.value)} onBlur={() => q.trim() && onQuery(q.trim())}
            onKeyDown={e => {
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (q) setQ(''); else onDismiss(); }
              if (e.key === 'Backspace' && !q) { if (f.color) set({ color: null }); else if (f.project) set({ project: null }); }
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            }} />
        </label>
        <div className="find-colors" role="group" aria-label="Search by colour">
          {FIND_COLORS.map(sw => {
            const on = activeColor === sw.hex;
            return (
              <button
                key={sw.hex}
                type="button"
                className={`find-swatch${on ? ' on' : ''}`}
                style={{ background: sw.hex }}
                title={`${sw.name} (${sw.hex.toUpperCase()})`}
                aria-label={`Search by ${sw.name}`}
                aria-pressed={on}
                onClick={() => set({ color: on ? null : sw.hex })}
              />
            );
          })}
          <label
            className={`find-swatch find-swatch-custom${isCustomColor ? ' on' : ''}`}
            style={isCustomColor && activeColor ? { background: activeColor } : undefined}
            title={isCustomColor && activeColor ? `Custom colour (${activeColor.toUpperCase()})` : 'Pick any colour'}
          >
            <input
              type="color"
              value={activeColor ?? '#c45335'}
              aria-label="Pick any colour"
              onChange={e => set({ color: e.target.value.toLowerCase() })}
            />
            {!isCustomColor && <Icon d={I.plus} size={11} />}
          </label>
        </div>
        <div className="find-chips" role="group" aria-label="Quick filters">
          <button className={f.why === 'no' ? 'on' : ''} aria-pressed={f.why === 'no'} onClick={() => set({ why: f.why === 'no' ? 'any' : 'no' })}>Missing reasons</button>
          <button className={f.kind === 'decision' ? 'on' : ''} aria-pressed={f.kind === 'decision'} onClick={() => set({ kind: f.kind === 'decision' ? null : 'decision' })}>Decisions</button>
          <button className={f.deadEnd ? 'on' : ''} aria-pressed={!!f.deadEnd} onClick={() => set({ deadEnd: !f.deadEnd })}>Tried and dropped</button>
          <button className={f.when === 'week' ? 'on' : ''} aria-pressed={f.when === 'week'} onClick={() => set({ when: f.when === 'week' ? 'any' : 'week' })}>Past week</button>
        </div>
        <p className="find-count" role="status">{shown.length ? <><b>{shown.length} item{shown.length === 1 ? '' : 's'}</b>{inProjects > 1 ? ` in ${inProjects} collections` : f.project ? ` in ${f.project}` : ''}{byWhy ? `, ${byWhy} found by their why` : ''}</> : !q.trim() && !activeFilter ? 'Type to search every title and why, or pick a filter.' : <>Nothing holds {q.trim() ? `“${q.trim()}”` : 'these filters'}{q.trim() && activeFilter ? ' with these filters' : ''}.</>}</p>
      </header>
      <div className="find-body">
        <aside className="find-filters" aria-label="Filters">
          <div role="group" aria-label="Kind"><h4>Kind</h4>
            {opt(!f.kind, 'Everything', null, () => set({ kind: null }))}
            {kinds.filter(k => k.n || f.kind === k.id).map(k => opt(f.kind === k.id, k.name, k.n, () => set({ kind: f.kind === k.id ? null : k.id as FindKind }), k.id))}
          </div>
          {(projects.length > 1 || f.project) && <div role="group" aria-label="Project"><h4>Project</h4>
            {opt(!f.project, 'All projects', null, () => set({ project: null }))}
            {projects.slice(0, 12).map(([p, n]) => opt(f.project === p, p, n, () => set({ project: f.project === p ? null : p }), 'p:' + p))}
            {f.project && !projects.some(([p]) => p === f.project) && opt(true, f.project, 0, () => set({ project: null }), 'p:' + f.project)}
          </div>}
          <div role="group" aria-label="Why"><h4>Why</h4>
            {opt(!f.why || f.why === 'any', 'With or without', null, () => set({ why: 'any' }))}
            {opt(f.why === true || f.why === 'yes', 'With a why', whys, () => set({ why: (f.why === true || f.why === 'yes') ? 'any' : 'yes' }))}
            {opt(f.why === 'no', 'Waiting for a why', noWhys, () => set({ why: f.why === 'no' ? 'any' : 'no' }))}
          </div>
          <div role="group" aria-label="When"><h4>When</h4>
            {FIND_WHEN.map(w => opt((f.when ?? 'any') === w.id, w.name, null, () => set({ when: w.id as FindWhen }), w.id))}
          </div>
        </aside>
        {shown.length ? <div className="blocks find-grid">
          {shown.map(x => <div key={x.e.id} className="find-cell" onContextMenu={ev => { ev.preventDefault(); onMenu(x.e.id, ev); }}>
            <Block entry={x.e} why highlight={dq} onClick={() => onOpen(x.e.id)} />
            <span className="find-why">{[where(x), f.project ? '' : x.e.project].filter(Boolean).join(' · ')}</span>
          </div>)}
        </div> : <div className="find-empty"><p>{f.color && readingColours ? 'Reading the colours of your kept pictures…' : q.trim() ? 'Try fewer words, or the start of one: “pop” finds popup.' : f.color ? 'No kept pictures match that colour closely yet.' : ''}</p></div>}
      </div>
    </div>
  );
}

const where = (x: Found) => x.in === 'why' ? 'Found in its why' : x.in === 'words' ? 'Found in its details' : '';
