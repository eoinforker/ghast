import { useEffect, useMemo, useRef, useState } from 'react';
import { FIND_KINDS, FIND_WHEN, FindFilters, FindKind, FindWhen, Found, findEntries } from '../../core/find';
import { Entry } from '../../core/types';
import { layered } from '../dialog';
import { Block, Icon, I } from '../parts';
import './find.css';

export interface FindState { q: string; scope: string | null; seq: number }

/**
 * Search as a page (Are.na's search, GAPS-APP gap 20): the words at the top, large and still editable; plain columns
 * of filters at the side (what kind, which project, with a why or not, when), each with how many it holds; and every
 * capture that holds the words in the grid, a word's start first, with the reason it was found where that is not
 * the title. Escape goes back; nothing here moves but the words changing.
 */
export function FindView({ find, entries, blocked, onOpen, onMenu, onDismiss, onQuery }: {
  find: FindState; entries: Entry[]; blocked: boolean;
  onOpen: (id: string) => void; onMenu: (id: string, e: React.MouseEvent) => void; onDismiss: () => void; onQuery: (q: string) => void;
}) {
  const [f, setF] = useState<FindFilters>({ project: find.scope, when: 'any' });
  const [q, setQ] = useState(find.q);
  useEffect(() => { setQ(find.q); setF({ project: find.scope, when: 'any' }); }, [find.seq]);
  const mine = entries;
  const found = useMemo(() => findEntries(mine, q, f), [mine, q, f]);
  // Each filter says how many it would hold with the others as they are.
  const count = (o: FindFilters) => findEntries(mine, q, { ...f, ...o }).length;
  const kinds = useMemo(() => FIND_KINDS.map(k => ({ ...k, n: count({ kind: k.id }) })), [mine, q, f.project, f.why, f.when]);
  const projects = useMemo(() => {
    const by = new Map<string, number>();
    for (const x of findEntries(mine, q, { ...f, project: null })) by.set(x.e.project, (by.get(x.e.project) ?? 0) + 1);
    return [...by].sort((a, b) => b[1] - a[1]);
  }, [mine, q, f.kind, f.why, f.when]);
  const whys = useMemo(() => count({ why: true }), [mine, q, f.kind, f.project, f.when]);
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
  const inProjects = new Set(found.map(x => x.e.project)).size;
  const byWhy = found.filter(x => x.in === 'why').length;
  const opt = (on: boolean, label: string, n: number | null, pick: () => void, key?: string) => (
    <button key={key ?? label} className={`find-opt${on ? ' on' : ''}`} aria-pressed={on} disabled={!on && n === 0} onClick={pick}><span>{label}</span>{n !== null && <em>{n}</em>}</button>
  );
  return (
    <div className="find" key={find.seq}>
      <header className="find-head">
        <label className="find-q"><Icon d={I.search} size={22} /><input ref={field} value={q} aria-label="Search" spellCheck={false} placeholder="Search titles and whys"
          onChange={e => setQ(e.target.value)} onBlur={() => q.trim() && onQuery(q.trim())}
          onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (q) setQ(''); else onDismiss(); } if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} /></label>
        <p className="find-count" role="status">{!q.trim() ? 'Type to search every title and why.' : found.length ? <><b>{found.length} capture{found.length === 1 ? '' : 's'}</b>{inProjects > 1 ? ` in ${inProjects} projects` : ''}{byWhy ? `, ${byWhy} found by their why` : ''}</> : <>Nothing holds “{q.trim()}”{Object.values({ ...f, when: f.when === 'any' ? undefined : f.when }).some(Boolean) ? ' with these filters' : ''}.</>}</p>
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
            {opt(!f.why, 'With or without', null, () => set({ why: false }))}
            {opt(!!f.why, 'With a why', whys, () => set({ why: !f.why }))}
          </div>
          <div role="group" aria-label="When"><h4>When</h4>
            {FIND_WHEN.map(w => opt((f.when ?? 'any') === w.id, w.name, null, () => set({ when: w.id as FindWhen }), w.id))}
          </div>
        </aside>
        {found.length ? <div className="blocks find-grid">
          {found.map(x => <div key={x.e.id} className="find-cell" onContextMenu={ev => { ev.preventDefault(); onMenu(x.e.id, ev); }}>
            <Block entry={x.e} why onClick={() => onOpen(x.e.id)} />
            <span className="find-why">{[where(x), f.project ? '' : x.e.project].filter(Boolean).join(' · ')}</span>
          </div>)}
        </div> : <div className="find-empty"><p>{q.trim() ? 'Try fewer words, or the start of one: “pop” finds popup.' : ''}</p></div>}
      </div>
    </div>
  );
}

const where = (x: Found) => x.in === 'why' ? 'Found in its why' : x.in === 'words' ? 'Found in its details' : '';
