import { useEffect, useMemo, useRef } from 'react';
import { AskAnswer, reason, summary } from '../../core/ask';
import { Entry } from '../../core/types';
import { layered } from '../dialog';
import { Block, Ghost, Icon, I } from '../parts';

export interface AskState {
  answer: AskAnswer;
  /** The answer stepped to. */
  at: number;
  /** Where the matching happened and what, if anything, was sent. */
  note: string;
  /** Said while a model is still planning; the local answer is already on screen. */
  busy: string | null;
  /** Changes with every answer, so each one comes in afresh. */
  seq: number;
}

/**
 * Ask's answer. Not a chat: the archive is the answer. The question stays
 * in the person's own words at the top, the blocks that answer it are
 * gathered under it as one temporary group, best first, each saying why it
 * is there. Arrows step through them, Enter opens one, and the bar at the
 * bottom keeps the group as a room or lets it go.
 */
export function AskView({ ask, entries, blocked, onStep, onOpen, onKeep, onAgain, onDismiss, onMenu }: {
  ask: AskState; entries: Entry[]; blocked: boolean;
  onStep: (at: number) => void; onOpen: (id: string) => void; onKeep: () => void; onAgain: () => void; onDismiss: () => void;
  onMenu: (id: string, e: React.MouseEvent) => void;
}) {
  const a = ask.answer;
  const by = useMemo(() => new Map(entries.map(e => [e.id, e])), [entries]);
  const hits = a.hits.filter(h => by.has(h.id));
  const said = summary(a);
  const grid = useRef<HTMLDivElement>(null);
  const at = Math.min(ask.at, Math.max(0, hits.length - 1));

  useEffect(() => {
    if (blocked) return;
    const key = (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName) || e.metaKey || e.ctrlKey || e.altKey || layered()) return;
      const cols = grid.current ? getComputedStyle(grid.current).gridTemplateColumns.split(' ').length : 1;
      const move = e.key === 'ArrowRight' || e.key === 'j' ? 1 : e.key === 'ArrowLeft' || e.key === 'k' ? -1 : e.key === 'ArrowDown' ? cols : e.key === 'ArrowUp' ? -cols : 0;
      if (move && hits.length) { e.preventDefault(); const next = at + move; onStep(Math.abs(move) === 1 ? (next + hits.length) % hits.length : Math.max(0, Math.min(hits.length - 1, next))); }
      else if (e.key === 'Enter' && hits[at]) { e.preventDefault(); onOpen(hits[at].id); }
      else if (e.key === 'Escape') { e.preventDefault(); onDismiss(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [blocked, at, hits.length, hits[at]?.id]);
  useEffect(() => { grid.current?.querySelector('.ask-cell.on')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [at, ask.seq]);

  return (
    <div className="ask" key={ask.seq}>
      <header className="ask-head">
        <span className="eyebrow">Asked of {a.scope ?? 'the library'}</span>
        <h2 title={a.question.length > 160 ? a.question : undefined}>{a.question}</h2>
        <p className="ask-found"><b>{said.found}</b>{hits.length > 0 && <span>{said.how}</span>}</p>
        {!hits.length && <p className="ask-how">{said.how}</p>}
        <p className="ask-note">{ask.busy ? <><i className="ask-busy" />{ask.busy}</> : ask.note}</p>
      </header>
      {hits.length > 0 ? (
        <div className="blocks ask-grid" ref={grid}>
          {hits.map((h, i) => {
            const e = by.get(h.id)!;
            return (
              <div key={h.id} className={`ask-cell ${i === at ? 'on' : ''} ${h.because}`} onContextMenu={ev => { ev.preventDefault(); onMenu(h.id, ev); }}>
                <Block entry={e} why onClick={() => { onStep(i); onOpen(h.id); }} />
                <span className="ask-why">{[reason(h, by), a.scope === null ? e.project : ''].filter(Boolean).join(' · ')}</span>
              </div>
            );
          })}
        </div>
      ) : null}

      <div className="askbar" role="toolbar" aria-label="This answer">
        {hits.length > 1 && <>
          <button className="icon" onClick={() => onStep((at - 1 + hits.length) % hits.length)} aria-label="Previous answer"><Icon d={I.left} /></button>
          <b>{at + 1} of {hits.length}</b>
          <button className="icon" onClick={() => onStep((at + 1) % hits.length)} aria-label="Next answer"><Icon d={I.right} /></button>
          <i />
        </>}
        {hits.length > 0 && <button onClick={onKeep}><Icon d={I.plus} />Keep as a room</button>}
        <button onClick={onAgain}><Icon d={I.search} />Ask again</button>
        <button onClick={onDismiss}>Dismiss<kbd>esc</kbd></button>
      </div>
    </div>
  );
}
