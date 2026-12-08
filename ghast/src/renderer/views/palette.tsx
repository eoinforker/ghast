import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { rememberQuestion } from '../../core/ask';
import { Hit, PaletteItem, flatten, looksLikeQuestion, remember, oneRun, runs, search, step } from '../../core/palette';
import { Entry, KIND_LABEL, validProjectName } from '../../core/types';
import { fmtDay, media } from '../api';
import { useLayer, useScrim } from '../dialog';
import { Icon, I, Mark } from '../parts';

/** Something the palette can reach: an item to match, and what choosing it does. */
export interface Cmd extends PaletteItem { icon?: string; run: () => void; entry?: Entry }
export interface Asked { q: string; scope: string | null }

type Row =
  | { key: string; type: 'cmd'; hit: Hit<Cmd> }
  | { key: string; type: 'ask'; q: string; scope: string | null; old?: boolean }
  | { key: string; type: 'new'; what: 'project' | 'room'; name: string }
  | { key: string; type: 'find'; q: string };

const RECENT = 'ghast.palette.recent', ASKED = 'ghast.palette.asked';
const read = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? '') ?? fallback; } catch { return fallback; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* a full or closed store only costs the memory of it */ } };

/** What was asked before, newest first. Kept in this window's storage: it is a convenience, not part of the archive. */
export const askedBefore = (): Asked[] => read<Asked[]>(ASKED, []).filter(a => a && typeof a.q === 'string');
export function rememberAsked(a: Asked) {
  const list = askedBefore();
  const order = rememberQuestion(list.map(x => x.q), a.q);
  write(ASKED, order.map(q => q.toLowerCase() === a.q.trim().toLowerCase() ? { q, scope: a.scope } : list.find(x => x.q === q)!));
}

/** Questions that need no knowledge of the work: a mark, a kind, a stretch of time. */
const TRY = ['Turning points', 'Decisions this month', 'What has no why yet', 'Notes from the last 2 weeks'];

/**
 * One field for the whole app: jump to a project, a room, a block or a
 * view, run an action, or ask the archive a question. Arrows move, Enter
 * chooses, Tab asks, Escape leaves. The mouse works but is never needed.
 */
export function Palette({ cmds, scope, names, rooms, model, mac, start = '', onAsk, onNew, onFind, onClose }: {
  cmds: Cmd[]; scope: string | null; names: string[]; rooms: string[];
  /** Who plans an Ask when a key is set, e.g. "Claude". Null: everything stays on the computer. */
  model: string | null; mac: boolean; start?: string;
  onAsk: (q: string, scope: string | null) => void; onNew: (what: 'project' | 'room', name: string) => void; onClose: () => void;
  /** Every capture that holds the words, as a page of results with filters. */
  onFind?: (q: string) => void;
}) {
  const [query, setQuery] = useState(start);
  useScrim(.3);
  const box = useRef<HTMLDivElement>(null);
  useLayer(box, onClose, { bare: true });
  const [at, setAt] = useState(0);
  // Found things come in kinds (blocks, projects, rooms, places to go): a pill narrows the list to one, as Linear's search does.
  const [only, setOnly] = useState<string | null>(null);
  const [recent] = useState(() => read<string[]>(RECENT, []));
  const [asked] = useState(askedBefore);
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);

  const asking = query.trimStart().startsWith('?');
  const q = query.trim().replace(/^\?+\s*/, '');

  const sections = useMemo(() => {
    const out: { label: string; rows: Row[] }[] = [];
    const askRows = (): Row[] => q ? [
      ...(scope ? [{ key: 'ask:' + scope, type: 'ask' as const, q, scope }] : []),
      { key: 'ask:*', type: 'ask' as const, q, scope: null },
    ] : [];
    const old = (): Row[] => asked.slice(0, 5).map((a, i) => ({ key: 'old:' + i, type: 'ask' as const, q: a.q, scope: a.scope, old: true }));
    if (asking) {
      if (q) out.push({ label: 'Ask', rows: askRows() });
      else { if (asked.length) out.push({ label: 'Asked before', rows: old() }); out.push({ label: 'Try', rows: TRY.map((t, i) => ({ key: 'try:' + i, type: 'ask' as const, q: t, scope, old: true })) }); }
      return out;
    }
    const found = search(cmds, q, recent).map(s => ({ label: s.label, rows: s.hits.map(hit => ({ key: hit.item.id, type: 'cmd' as const, hit })) }));
    if (!q) {
      out.push(...found);
      if (asked.length) out.splice(found[0]?.label === 'Recent' ? 1 : 0, 0, { label: 'Asked before', rows: old().slice(0, 3) });
      return out;
    }
    const first = looksLikeQuestion(q) || !found.length;
    if (first) out.push({ label: 'Ask', rows: askRows() });
    // Every capture that holds it, as a page with filters: first when the best of what was found is a capture, so Enter
    // on words opens the results; after a project, a room or a block called exactly that, so Enter still goes there.
    const all: { label: string; rows: Row[] } | null = onFind && found.some(s => s.label === 'Blocks') ? { label: 'Search', rows: [{ key: 'find', type: 'find', q }] } : null;
    // A block named exactly what was typed is where Enter goes: the results page follows it.
    const top = found[0]?.rows[0], named = top?.type === 'cmd' && top.hit.item.title.trim().toLowerCase() === q.toLowerCase();
    const lead = all && found[0]?.label === 'Blocks' && !named;
    if (lead) out.push(all!);
    out.push(...found.slice(0, 1));
    if (all && !lead) out.push(all);
    out.push(...found.slice(1));
    // A short plain name that nothing is called yet can become a project or a room.
    const name = q.replace(/\s+/g, ' ');
    if (name.length <= 40 && !looksLikeQuestion(q)) {
      const make: Row[] = [];
      if (!names.some(n => n.toLowerCase() === name.toLowerCase()) && validProjectName(name)) make.push({ key: 'new:project', type: 'new', what: 'project', name });
      if (!rooms.some(n => n.toLowerCase() === name.toLowerCase())) make.push({ key: 'new:room', type: 'new', what: 'room', name });
      if (make.length) out.push({ label: 'Make', rows: make });
    }
    if (!first) out.push({ label: 'Ask', rows: askRows() });
    return out;
  }, [cmds, q, asking, scope, recent, asked, names, rooms, !!onFind]);

  const kinds = q && !asking ? sections.filter(s => s.rows.some(r => r.type === 'cmd')).map(s => s.label) : [];
  const shown = only && kinds.includes(only) ? sections.filter(s => s.label === only) : sections;
  const rows = useMemo(() => shown.flatMap(s => s.rows), [shown]);
  const nothing = !!q && !asking && !looksLikeQuestion(q) && !sections.some(s => s.rows.some(r => r.type === 'cmd'));
  useEffect(() => setAt(0), [q, asking, only]);
  useLayoutEffect(() => { list.current?.querySelector('.pal-row.on')?.scrollIntoView({ block: 'nearest' }); }, [at, rows]);
  useEffect(() => { input.current?.focus(); const el = input.current; if (el) el.setSelectionRange(el.value.length, el.value.length); }, []);

  const choose = (row: Row | undefined) => {
    if (!row) return;
    if (row.type === 'cmd') { write(RECENT, remember(recent, row.hit.item.id)); onClose(); row.hit.item.run(); }
    else if (row.type === 'ask') { onClose(); onAsk(row.q, row.scope); }
    else if (row.type === 'find') { onClose(); onFind?.(row.q); }
    else { onClose(); onNew(row.what, row.name); }
  };
  const key = (e: React.KeyboardEvent) => {
    const down = e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n'), up = e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p');
    if (down || up) { e.preventDefault(); setAt(step(at, down ? 1 : -1, rows.length)); }
    else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); setAt(Math.max(0, Math.min(rows.length - 1, at + (e.key === 'PageDown' ? 6 : -6)))); }
    else if (e.key === 'Home' && !query) { e.preventDefault(); setAt(0); }
    else if (e.key === 'End' && !query) { e.preventDefault(); setAt(Math.max(0, rows.length - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if ((e.metaKey || e.ctrlKey) && q) { onClose(); onAsk(q, scope); } else if (e.shiftKey && q && !asking && onFind) { onClose(); onFind(q); } else choose(rows[at]); }
    else if (e.key === 'Tab') {
      // Tab never leaves the field: with words it asks them, without it turns the field into a question.
      e.preventDefault();
      if (q) { onClose(); onAsk(q, scope); } else setQuery(asking ? '' : '? ');
    }
    // Escape closes, words and all (Linear's hands); clearing the words is the field's own work.
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
    else if (e.key === 'Backspace' && asking && !q) { e.preventDefault(); setQuery(''); }
  };

  // On a phone the field says only what fits.
  const narrow = typeof window !== 'undefined' && window.innerWidth < 600;
  let n = -1;
  return (
    <div className="pal-scrim" onMouseDown={onClose}>
      <div ref={box} className="palette" role="dialog" aria-modal aria-label="Go to, do, or ask" onMouseDown={e => e.stopPropagation()}>
        <label className="pal-field">
          {asking ? <Mark size={18} /> : <Icon d={I.search} size={17} />}
          <input ref={input} value={query} spellCheck={false} placeholder={narrow ? 'Search or ask' : 'Go to a project, do something, or ask a question'} role="combobox" aria-expanded aria-controls="pal-list" aria-activedescendant={rows[at] ? 'pal-' + at : undefined}
            onChange={e => setQuery(e.target.value)} onKeyDown={key} />
        </label>
        {kinds.length > 1 && <div className="pal-kinds" role="group" aria-label="Show only">
          <button className={only && kinds.includes(only) ? '' : 'on'} aria-pressed={!only || !kinds.includes(only)} onMouseDown={e => e.preventDefault()} onClick={() => setOnly(null)}>All</button>
          {kinds.map(k => <button key={k} className={only === k ? 'on' : ''} aria-pressed={only === k} onMouseDown={e => e.preventDefault()} onClick={() => setOnly(only === k ? null : k)}>{k}</button>)}
        </div>}
        <div className="pal-list" id="pal-list" role="listbox" ref={list}>
          {nothing && <div className="pal-none"><div><b>Nothing is called “{q.length > 38 ? q.slice(0, 36) + '…' : q}”.</b><span>It can still be asked of the archive, or made.</span></div></div>}
          {asking && !q && <div className="pal-none"><div><b>Ask in your own words.</b><span>The answer is your own blocks, gathered where they can be stepped through. {model ? `${model} reads titles and whys to plan the search.` : 'Matched on this computer.'}</span></div></div>}
          {shown.map(s => (
            <section key={s.label}>
              <h4>{s.label}</h4>
              {s.rows.map(row => {
                n++; const i = n;
                return (
                  <button key={row.key} id={'pal-' + i} role="option" aria-selected={i === at} className={`pal-row r-${row.type} ${i === at ? 'on' : ''}`} onMouseMove={() => i !== at && setAt(i)} onClick={() => choose(row)}>
                    {row.type === 'cmd' ? <CmdRow hit={row.hit} />
                      : row.type === 'ask' ? <>
                          <span className="pal-ic"><Mark size={16} /></span>
                          <span className="pal-t"><span className="lead">Ask {row.scope ?? 'everything'}</span><i>{row.q}</i></span>
                          <em>{row.old ? '' : model ? `${model} reads titles and whys` : 'On this computer'}</em>
                          {!row.old && row.scope === scope && <kbd>tab</kbd>}
                        </>
                      : row.type === 'find' ? <>
                          <span className="pal-ic"><Icon d={I.search} size={15} /></span>
                          <span className="pal-t"><span className="lead">Every capture that holds</span><b>{row.q}</b></span>
                          <em>in titles and whys</em>
                        </>
                      : <>
                          <span className="pal-ic"><Icon d={I.plus} size={15} /></span>
                          <span className="pal-t"><span className="lead">New {row.what}</span><b>{row.name}</b></span>
                        </>}
                  </button>
                );
              })}
            </section>
          ))}
        </div>
        <footer className="pal-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> choose</span><span><kbd>tab</kbd> ask</span>{onFind && <span><kbd>⇧↵</kbd> all results</span>}<span><kbd>esc</kbd> close</span>
          <i />
          <span><kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd> anywhere</span>
        </footer>
      </div>
    </div>
  );
}

// A block with no picture is said by its kind's mark, never by letters that read as a broken picture.
const ENTRY_ICON: Partial<Record<string, string>> = { note: I.note, text: I.note, decision: 'M3.5 8.5l3 3 6-7', link: I.link, iteration: I.agent, recording: I.play, inspiration: I.star };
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
