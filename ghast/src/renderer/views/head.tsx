import { useMemo } from 'react';
import { cleanEdits } from '../../core/memory';
import { roomsOf } from '../../core/rooms';
import { StdDeadEnd, Standards as Doc, buildStandards, deadEndKind } from '../../core/standards';
import { Entry, ProjectMeta, hasWhy } from '../../core/types';
import { AppState } from '../api';
import { Block, Empty, Icon, press } from '../parts';

/** Keeps the person's own capitalisation intact across project and library headings. */
export const lower = (name: string) => name;

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });

/** A project's standards, worked out once per change from the window's state (the same document as the Standards view). */
export function useStandards(state: AppState | null, scope: string | null): Doc | null {
  return useMemo(() => state && scope ? buildStandards({ entries: state.entries, projects: state.projects, rooms: roomsOf(state.themes), edits: cleanEdits(state.settings.memory), scope, audience: 'self' }) : null,
    [state?.entries, state?.projects, state?.themes, state?.settings.memory, scope]);
}

/**
 * The head of a project: its name set large in the person's own capitalisation, its description in the serif, one quiet line of
 * facts, and, set quietly to the side, the standards its whys add up to. A standard is a way into the grid: choosing it
 * shows only the captures behind it.
 */
export function ProjectHead({ meta, entries, doc, only, onStandard, onAbout, onStandards, onBoard, onShare }: {
  meta: ProjectMeta; entries: Entry[]; doc: Doc; only?: string | null;
  onStandard: (label: string, ids: string[]) => void; onAbout: () => void;
  onStandards?: () => void; onBoard?: () => void; onShare?: () => void;
}) {
  const kept = entries.length, whys = entries.filter(hasWhy).length;
  const first = entries[0];
  const facts = [kept ? `${kept.toLocaleString()} reference${kept === 1 ? '' : 's'}` : 'Empty', ...(kept ? [`${whys.toLocaleString()} with a why`] : []), ...(first ? [`since ${day(first.createdAt)}`] : [])].join(' · ');
  const standards = doc.principles.filter(p => !p.struck && p.cites.length).slice(0, 3);
  const swatches = doc.palette.slice(0, 5);
  const showTaste = kept >= 2 && (swatches.length > 0 || standards.length > 0 || whys > 0 || !meta.example);
  return (
    <header className="head proj-head">
      <div className="head-main">
        <div className="head-row">
          <h1 className="head-name"><span>{meta.name}</span>{meta.example && <em className="ex-tag" title="This project came with Ghast, to look around in. It is not counted as your work.">Example</em>}</h1>
          <p className="head-meta">{facts}</p>
        </div>
        {meta.about ? <p className="head-about" {...press(onAbout, `About this project: ${meta.about}. Change it`)}>{meta.about}</p>
          : <p className="head-about none" {...press(onAbout, 'Say what this project is, in your words')}>What is it, in your words?</p>}
        {showTaste && (
          <div className="taste-strip" role="group" aria-label="Project taste and garden">
            {swatches.length > 0 && (
              <button type="button" className="ts-pal" onClick={onStandards} title="View extracted palette in Standards">
                {swatches.map(s => <i key={s.hex} style={{ background: s.hex }} />)}
              </button>
            )}
            <button type="button" className="ts-pill" onClick={onStandards}>
              {standards.length ? `${standards.length} principle${standards.length === 1 ? '' : 's'}` : whys ? 'Standards' : 'Add whys → standards'}
            </button>
            {onBoard && <button type="button" className="ts-pill" onClick={onBoard}>Board</button>}
            {!meta.example && onShare && <button type="button" className="ts-pill" onClick={onShare}>{meta.pub ? <><i className="live-dot" aria-hidden />Live garden</> : 'Share'}</button>}
          </div>
        )}
      </div>
      {standards.length > 0 && <aside className="head-std" aria-label="Standards from your whys">
        <h2><b>Standards</b> from your whys</h2>
        <ul>{standards.map(p => <li key={p.key}><button className={only === p.text ? 'on' : ''} aria-pressed={only === p.text} onClick={() => onStandard(p.text, p.cites.map(c => c.id))}>{p.text}</button></li>)}</ul>
      </aside>}
    </header>
  );
}

/** The library's head: the word, large, and one quiet line of what is in it. */
export function LibHead({ title, facts, children }: { title: string; facts?: string; children?: React.ReactNode }) {
  return (
    <header className="head lib-head">
      <div className="head-main">
        <h1 className="head-name"><span>{title}</span></h1>
        {facts && <p className="head-meta">{facts}</p>}
      </div>
      {children}
    </header>
  );
}

/** "Showing the captures behind a standard", with the way back to all of them. */
export function OnlyLine({ label, n, onAll }: { label: string; n: number; onAll: () => void }) {
  return (
    <p className="only-line" role="status"><span>{n} reference{n === 1 ? '' : 's'} behind <i>{label}</i></span><button onClick={onAll}>Show all</button></p>
  );
}

/** What was tried and let go: the Timeline's "Tried and dropped", so nobody walks back into it. */
export function DeadEnds({ list, byId, onOpen, all }: { list: StdDeadEnd[]; byId: Map<string, Entry>; onOpen: (id: string, e: React.MouseEvent) => void; /** Every one, as a page of its own. */ all?: boolean }) {
  if (!list.length) return all ? <Empty title="Nothing tried and dropped yet"><p className="quiet">When a reason says something was dropped, or a decision names what wasn’t chosen, it shows here.</p></Empty> : null;
  return (
    <section className="dead-ends" aria-labelledby="dead-h">
      <h2 id="dead-h" className="sec-h">Tried and dropped</h2>
      <div className="blocks grid">
        {list.slice(0, all ? 200 : 12).map(d => {
          const e = byId.get(d.cite.id);
          return <div key={d.cite.id + d.how} title={deadEndKind(d.how)}>{e ? <Block entry={e} why onClick={ev => onOpen(e.id, ev)} /> : null}</div>;
        })}
      </div>
    </section>
  );
}

/** The small chevron beside a name that opens a menu. */
export const CHEV = 'M4.5 6.5 8 10l3.5-3.5';
export const MoreIcon = () => <Icon d={CHEV} size={12} />;
