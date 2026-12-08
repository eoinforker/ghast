import { useEffect, useMemo, useRef, useState } from 'react';
import { moveCard, reconcileBoard, suggestBoard } from '../../core/sense';
import { Entry, ThemeBoard } from '../../core/types';
import { call } from '../api';
import { Empty, Icon, I, Thumb } from '../parts';
import { ThemeMap } from './map';

/**
 * The table you rearrange. Ghast lays the captures out in a first guess;
 * the grouping, the names and what they mean are the designer's. Nothing
 * here is decided for you, and what you move stays where you put it.
 */
type Step = () => Promise<string | void> | string | void;
export function Themes({ project, entries, saved, onOpen, did, onRemove }: {
  project: string; entries: Entry[]; saved?: ThemeBoard; onOpen: (id: string, e: React.MouseEvent) => void;
  /** A change to the arrangement, so it can be taken back and done again. Quiet ones are only remembered, not said. */
  did?: (label: string, undo: Step, redo?: Step, quiet?: boolean) => void;
  /** Deleting captures from the map: the app's own delete, which can be undone. */
  onRemove?: (ids: string[]) => void;
}) {
  const [board, setBoard] = useState<ThemeBoard>(() => reconcileBoard(saved, entries));
  const byID = useMemo(() => new Map(entries.map(e => [e.id, e])), [entries]);
  const [over, setOver] = useState<string | null>(null);
  const dragging = useRef<string | null>(null);
  const [mode, setMode] = useState<'map' | 'board'>('map');

  useEffect(() => { setBoard(reconcileBoard(saved, entries)); }, [project, entries.length]);
  // The board is read afresh when a change is taken back, so an undo puts back exactly what was there.
  const now = useRef(board); now.current = board;
  const put = (b: ThemeBoard) => { setBoard(b); now.current = b; call('saveThemes', project, b); };
  const commit = (b: ThemeBoard, label?: string, quiet = false) => {
    const before = now.current, after = { ...b, touched: true };
    put(after);
    if (label && did) did(label, () => { put(before); return `Undone: ${label}`; }, () => { put(after); }, quiet);
  };

  if (!entries.length) return <Empty title="Nothing to arrange yet"><p className="quiet">Captures land here once the project has some.</p></Empty>;

  const drop = (group: string, before?: string) => {
    const id = dragging.current; dragging.current = null; setOver(null);
    if (!id) return;
    if (group === '+new') {
      const g = { id: `g${Date.now().toString(36)}`, title: 'New group', ids: [] as string[] };
      commit(moveCard({ ...board, groups: [...board.groups, g] }, id, g.id), 'Moved to a new group');
    } else commit(moveCard(board, id, group, before), `Moved to ${board.groups.find(g => g.id === group)?.title ?? 'a group'}`, true);
  };

  return (
    <div className={`themes as-${mode}`}>
      <div className="th-bar">
        <div className="seg"><button className={mode === 'map' ? 'on' : ''} onClick={() => setMode('map')}>Map</button><button className={mode === 'board' ? 'on' : ''} onClick={() => setMode('board')}>Board</button></div>
        <p>{board.touched ? 'Your arrangement.' : 'A first guess, from where each capture was filed.'} <span className="quiet">Rename, drag, add a group. It’s yours.</span></p>
        <div className="row">
          <button className="btn" onClick={() => commit({ ...board, groups: [...board.groups, { id: `g${Date.now().toString(36)}`, title: 'New group', ids: [] }] }, 'Group added', true)}><Icon d={I.plus} />Group</button>
          {board.touched && <button className="btn quiet" onClick={() => { if (confirm('Go back to Ghast’s first guess? Your arrangement is replaced.')) { const b = suggestBoard(entries); setBoard(b); call('saveThemes', project, b); } }}>Start over</button>}
        </div>
      </div>
      {mode === 'map' ? <ThemeMap project={project} board={board} entries={entries} commit={commit} onOpen={onOpen} onRemove={onRemove} /> :
      <div className="th-canvas">
        {board.groups.map(g => (
          <section key={g.id} className={`group ${over === g.id ? 'over' : ''}`}
            onDragOver={e => { e.preventDefault(); setOver(g.id); }} onDragLeave={() => setOver(o => o === g.id ? null : o)} onDrop={e => { e.preventDefault(); drop(g.id); }}>
            <header>
              <input value={g.title} aria-label="Group name" onChange={e => setBoard({ ...board, groups: board.groups.map(x => x.id === g.id ? { ...x, title: e.target.value } : x) })}
                onBlur={() => commit(board)} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              <span className="n">{g.ids.length}</span>
              {!g.ids.length && <button className="icon" title="Remove this group" onClick={() => commit({ ...board, groups: board.groups.filter(x => x.id !== g.id) }, 'Group removed')}><Icon d={I.close} size={12} /></button>}
            </header>
            <textarea className="g-note" rows={1} placeholder="What ties these together?" value={g.note ?? ''}
              onChange={e => setBoard({ ...board, groups: board.groups.map(x => x.id === g.id ? { ...x, note: e.target.value } : x) })} onBlur={() => commit(board)} />
            <div className="pile">
              {g.ids.map(id => {
                const e = byID.get(id);
                if (!e) return null;
                return <div key={id} onDragOver={ev => ev.preventDefault()} onDrop={ev => { ev.preventDefault(); ev.stopPropagation(); drop(g.id, id); }}>
                  <Thumb entry={e} height={78} draggable onDragStart={ev => { dragging.current = id; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', id); }} onClick={ev => onOpen(id, ev)} />
                </div>;
              })}
              {!g.ids.length && <span className="drop-here">Drop captures here</span>}
            </div>
          </section>
        ))}
        <section className={`group new ${over === '+new' ? 'over' : ''}`} onDragOver={e => { e.preventDefault(); setOver('+new'); }} onDragLeave={() => setOver(null)} onDrop={e => { e.preventDefault(); drop('+new'); }}>
          <span>Drop here to start a new group</span>
        </section>
      </div>}
    </div>
  );
}
