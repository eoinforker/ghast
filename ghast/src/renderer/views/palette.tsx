import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Hit, PaletteItem, remember, oneRun, runs, search, step } from '../../core/palette';
import { Entry, KIND_LABEL, validProjectName } from '../../core/types';
import { fmtDay, media } from '../api';
import { useLayer, useScrim } from '../dialog';
import { Icon, I } from '../parts';

/** Something the palette can reach: an item to match, and what choosing it does. */
export interface Cmd extends PaletteItem { icon?: string; run: () => void; entry?: Entry }

type Row =
  | { key: string; type: 'cmd'; hit: Hit<Cmd> }
  | { key: string; type: 'new'; what: 'project' | 'room'; name: string }
  | { key: string; type: 'find'; q: string };

const RECENT = 'ghast.palette.recent';
const read = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? '') ?? fallback; } catch { return fallback; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* a full or closed store only costs the memory of it */ } };

/**
 * One field for the whole app: jump to a collection, an item or a view,
 * or run an action. Arrows move, Enter chooses, Shift+Enter searches all results, Escape leaves.
 */
export function Palette({ cmds, names, rooms, mac, start = '', onNew, onFind, onClose }: {
  cmds: Cmd[]; names: string[]; rooms: string[];
  mac: boolean; start?: string;
  onNew: (what: 'project' | 'room', name: string) => void; onClose: () => void;
  /** Every item that holds the words, as a page of results with filters. */
  onFind?: (q: string) => void;
}) {
  const [query, setQuery] = useState(start);
  useScrim(.3);
  const box = useRef<HTMLDivElement>(null);
  useLayer(box, onClose, { bare: true });
  const [at, setAt] = useState(0);
  const [only, setOnly] = useState<string | null>(null);
  const [recent] = useState(() => read<string[]>(RECENT, []));
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);

  const q = query.trim();

  const sections = useMemo(() => {
    const out: { label: string; rows: Row[] }[] = [];
    const found = search(cmds, q, recent).map(s => ({ label: s.label, rows: s.hits.map(hit => ({ key: hit.item.id, type: 'cmd' as const, hit })) }));
    if (!q) {
      out.push(...found);
      return out;
    }
    const all: { label: string; rows: Row[] } | null = onFind && (found.some(s => s.label === 'Blocks') || !found.length) ? { label: 'Search', rows: [{ key: 'find', type: 'find', q }] } : null;
    // A block named exactly what was typed is where Enter goes: the results page follows it.
    const top = found[0]?.rows[0], named = top?.type === 'cmd' && top.hit.item.title.trim().toLowerCase() === q.toLowerCase();
    const lead = all && found[0]?.label === 'Blocks' && !named;
    if (lead) out.push(all!);
    out.push(...found.slice(0, 1));
    if (all && !lead) out.push(all);
    out.push(...found.slice(1));
    const name = q.replace(/\s+/g, ' ');
    if (name.length <= 40) {
      const make: Row[] = [];
      if (!names.some(n => n.toLowerCase() === name.toLowerCase()) && validProjectName(name)) make.push({ key: 'new:project', type: 'new', what: 'project', name });
      if (!rooms.some(n => n.toLowerCase() === name.toLowerCase())) make.push({ key: 'new:room', type: 'new', what: 'room', name });
      if (make.length) out.push({ label: 'Create', rows: make });
    }
    return out;
  }, [cmds, q, recent, names, rooms, !!onFind]);

  const kinds = q ? sections.filter(s => s.rows.some(r => r.type === 'cmd')).map(s => s.label) : [];
  const shown = only && kinds.includes(only) ? sections.filter(s => s.label === only) : sections;
  const rows = useMemo(() => shown.flatMap(s => s.rows), [shown]);
  const nothing = !!q && !sections.some(s => s.rows.some(r => r.type === 'cmd'));
  useEffect(() => setAt(0), [q, only]);
  useLayoutEffect(() => { list.current?.querySelector('.pal-row.on')?.scrollIntoView({ block: 'nearest' }); }, [at, rows]);
  useEffect(() => { input.current?.focus(); const el = input.current; if (el) el.setSelectionRange(el.value.length, el.value.length); }, []);

  const choose = (row: Row | undefined) => {
    if (!row) return;
    if (row.type === 'cmd') { write(RECENT, remember(recent, row.hit.item.id)); onClose(); row.hit.item.run(); }
    else if (row.type === 'find') { onClose(); onFind?.(row.q); }
    else { onClose(); onNew(row.what, row.name); }
  };
  const key = (e: React.KeyboardEvent) => {
    const down = e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n'), up = e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p');
    if (down || up) { e.preventDefault(); setAt(step(at, down ? 1 : -1, rows.length)); }
    else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); setAt(Math.max(0, Math.min(rows.length - 1, at + (e.key === 'PageDown' ? 6 : -6)))); }
    else if (e.key === 'Home' && !query) { e.preventDefault(); setAt(0); }
    else if (e.key === 'End' && !query) { e.preventDefault(); setAt(Math.max(0, rows.length - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (e.shiftKey && q && onFind) { onClose(); onFind(q); } else choose(rows[at]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
  };

  const narrow = typeof window !== 'undefined' && window.innerWidth < 600;
  let n = -1;
  return (
    <div className="pal-scrim" onMouseDown={onClose}>
      <div ref={box} className="palette" role="dialog" aria-modal aria-label="Quick switcher" onMouseDown={e => e.stopPropagation()}>
        <label className="pal-field">
          <Icon d={I.search} size={17} />
          <input ref={input} value={query} spellCheck={false} placeholder={narrow ? 'Jump or search…' : 'Jump to a collection, item, or action'} role="combobox" aria-expanded aria-controls="pal-list" aria-activedescendant={rows[at] ? 'pal-' + at : undefined}
            onChange={e => setQuery(e.target.value)} onKeyDown={key} />
        </label>
        {kinds.length > 1 && <div className="pal-kinds" role="group" aria-label="Show only">
          <button type="button" className={only && kinds.includes(only) ? '' : 'on'} aria-pressed={!only || !kinds.includes(only)} onMouseDown={e => e.preventDefault()} onClick={() => setOnly(null)}>All</button>
          {kinds.map(k => <button type="button" key={k} className={only === k ? 'on' : ''} aria-pressed={only === k} onMouseDown={e => e.preventDefault()} onClick={() => setOnly(only === k ? null : k)}>{k}</button>)}
        </div>}
        <div className="pal-list" id="pal-list" role="listbox" ref={list}>
          {nothing && <div className="pal-none"><div><b>Nothing is called “{q.length > 38 ? q.slice(0, 36) + '…' : q}”.</b><span>Search everything, or create a new collection.</span></div></div>}
          {shown.map(s => (
            <section key={s.label}>
              <h4>{s.label}</h4>
              {s.rows.map(row => {
                n++; const i = n;
                return (
                  <button type="button" key={row.key} id={'pal-' + i} role="option" aria-selected={i === at} className={`pal-row r-${row.type} ${i === at ? 'on' : ''}`} onMouseMove={() => i !== at && setAt(i)} onClick={() => choose(row)}>
                    {row.type === 'cmd' ? <CmdRow hit={row.hit} />
                      : row.type === 'find' ? <>
                          <span className="pal-ic"><Icon d={I.search} size={15} /></span>
                          <span className="pal-t"><span className="lead">Search all items for</span><b>{row.q}</b></span>
                          <em>titles and notes</em>
                        </>
                      : <>
                          <span className="pal-ic"><Icon d={I.plus} size={15} /></span>
                          <span className="pal-t"><span className="lead">{row.what === 'project' ? 'New collection' : 'New shared collection'}</span><b>{row.name}</b></span>
                        </>}
                  </button>
                );
              })}
            </section>
          ))}
        </div>
        <footer className="pal-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> choose</span>{onFind && <span><kbd>⇧↵</kbd> all results</span>}<span><kbd>esc</kbd> close</span>
          <i />
          <span><kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd> anywhere</span>
        </footer>
      </div>
    </div>
  );
}

// A block with no picture is said by its kind's mark, never by letters that read as a broken picture.
const ENTRY_ICON: Partial<Record<string, string>> = { note: I.note, text: I.note, link: I.link, iteration: I.agent, recording: I.play, inspiration: I.star };
const KIND_ICON: Record<string, string> = { project: I.folder, room: 'M3.5 13.5v-11h9v11M2 13.5h12M10 8.2v.6', view: I.arrow, action: I.arrow };

function CmdRow({ hit }: { hit: Hit<Cmd> }) {
  const c = hit.item, e = c.entry;
  return <>
    {e ? e.imageFile ? <span className="pal-thumb"><img src={media(e.imageFile)} alt="" loading="lazy" /></span> : <span className="pal-ic" title={KIND_LABEL[e.kind]}><Icon d={ENTRY_ICON[e.kind] ?? I.note} size={15} /></span>
      : <span className="pal-ic"><Icon d={c.icon ?? KIND_ICON[c.kind]} size={15} /></span>}
    <span className="pal-t"><b>{runs(c.title, oneRun(hit.at) ? hit.at : []).map((r, i) => r.on ? <strong key={i}>{r.text}</strong> : r.text)}</b>{c.why && <i>{c.why}</i>}</span>
    {e ? <em>{e.project} · {fmtDay(e.createdAt)}</em> : c.sub && <em>{c.sub}</em>}
    {c.hint && <kbd>{c.hint}</kbd>}
  </>;
}
