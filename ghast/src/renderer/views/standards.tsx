import { useMemo, useState } from 'react';
import { Cite, MemoryEdits, addOwn, cleanEdits, pin, removeOwn, reword, strike } from '../../core/memory';
import { ROOMS_KEY, roomsOf } from '../../core/rooms';
import {
  EMPTY, SECTIONS, SectionID, StdPrinciple, Standards as Doc, basisOf, buildStandards, deadEndKind, ensureStandardsRoom, howMade, nextStep, shareableStandards, standardsMarkdown,
  standardsRoomOf, titleOf,
} from '../../core/standards';
import { STANDARDS_CSS } from '../../core/standardslook';
import { Entry, isImageFile, iso } from '../../core/types';
import { AppState, call, media, onWeb } from '../api';
import { Icon, I, Pop } from '../parts';
import { useColours } from './memory';
import './standards.css';

/**
 * The one sheet the standards are drawn in, shared with the published and printable pages, adopted once. Not a <style>
 * element: in a browser the page's Content-Security-Policy allows only its own files, and a constructed sheet is not one.
 */
let adopted = false;
function adoptLook() {
  if (adopted || typeof CSSStyleSheet === 'undefined') return;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(STANDARDS_CSS);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  adopted = true;
}

/**
 * The Standards view: a project (or the whole library) as its own standards, the page it is published as, with the
 * person's hand on it. Built here from the state the window already has (core/standards.ts, from the design memory),
 * drawn in the one sheet the published page and the printable page use (core/standardslook.ts), and corrected the way
 * the Memory page corrects it: pin, strike out, put in your words, add your own, never share. Ghast's words are
 * upright; the person's are the serif italic, and nothing else is.
 */
export function Standards({ state, scope, onOpen, onMemory, onAccount, toast }: {
  state: AppState; scope: string | null; onOpen: (id: string) => void; onMemory: () => void; onAccount: () => void; toast: (t: string) => void;
}) {
  adoptLook();
  const edits = useMemo(() => cleanEdits(state.settings.memory), [state.settings.memory]);
  const rooms = useMemo(() => roomsOf(state.themes), [state.themes]);
  const s = useMemo(() => buildStandards({ entries: state.entries, projects: state.projects, rooms, edits, scope, audience: 'self' }), [state.entries, state.projects, rooms, edits, scope]);
  const inScope = useMemo(() => scope === null ? state.entries.filter(e => !e.example) : state.entries.filter(e => e.project === scope), [state.entries, scope]);
  useColours(inScope);
  const byId = useMemo(() => new Map(state.entries.map(e => [e.id, e])), [state.entries]);
  const save = (next: MemoryEdits) => call('saveSettings', { memory: next });
  const never = (id: string, on: boolean) => { call('updateMany', [id], { neverShare: on }); toast(on ? 'Never shared: not on a page, not with an agent' : 'Can be shared again'); };
  const live = s.principles.filter(p => !p.struck), struck = s.principles.filter(p => p.struck);
  const next = nextStep(s);
  const cite = (c: Cite) => <CiteRow key={c.id} c={c} e={byId.get(c.id)} all={scope === null} onOpen={onOpen} onNever={never} />;
  const thumb = (c: Cite) => <Thumb key={c.id} c={c} e={byId.get(c.id)} onOpen={onOpen} />;
  const hasPic = (c: Cite) => isImageFile(byId.get(c.id)?.imageFile);
  const none = (id: SectionID) => <p className="std-none">{EMPTY[id]}</p>;
  const Sec = ({ i, children }: { i: number; children: React.ReactNode }) => {
    const x = SECTIONS[i];
    return <section className="std-sec" id={`std-${x.id}`} aria-labelledby={`std-${x.id}-h`}><div className="std-sec-h"><span className="std-num">{String(i + 1).padStart(2, '0')}</span><h2 id={`std-${x.id}-h`}>{x.name}</h2><p>{x.note}</p></div><div>{children}</div></section>;
  };
  const go = (id: string) => document.getElementById(`std-${id}`)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

  return (
    <div className="standards">
      <article className="std" aria-label={`Standards: ${titleOf(s)}`}>
        <Out s={s} scope={scope} state={state} rooms={rooms} onAccount={onAccount} onMemory={onMemory} toast={toast} />
        <header className="std-head">
          <p className="std-kicker">Standards{s.example && <span>An example that came with Ghast</span>}</p>
          <h1>{titleOf(s)}</h1>
          {s.about ? <p className="std-lede said">{s.about}</p> : <p className="std-lede">How {scope ? 'this project is' : 'your work is'} designed, from your own captures and reasons.</p>}
          <p className="std-made">{howMade(s)}</p>
          <nav className="std-toc" aria-label="Sections">{SECTIONS.map((x, i) => <a key={x.id} href={`#std-${x.id}`} onClick={e => { e.preventDefault(); go(x.id); }}><span>{String(i + 1).padStart(2, '0')}</span>{x.name}</a>)}</nav>
          {next && <p className="std-next" role="status">{next}</p>}
        </header>

        {Sec({ i: 0, children: <>
          {live.length ? <ol className="std-ps">{live.map((p, i) => <Principle key={p.key} n={i + 1} p={p} edits={edits} save={save} cite={cite} />)}</ol> : none('principles')}
          <AddOwn scope={scope} onAdd={text => { save(addOwn(edits, text, iso(new Date()), scope)); toast('Added to your principles, and pinned'); }} />
          {struck.length > 0 && <div className="std-struck"><p className="std-basis">Struck out: kept here for you, never on a page or given to an agent.</p>
            <ol className="std-ps">{struck.map(p => <Principle key={p.key} n={0} p={p} edits={edits} save={save} cite={cite} />)}</ol></div>}
        </> })}

        {Sec({ i: 1, children: s.palette.length ? <ul className="std-sws">{s.palette.map(x => (
          <li key={x.hex} className="std-sw"><span className="std-chip" style={{ background: x.hex }} aria-hidden /><span className="std-hex">{x.hex}</span>
            <small>Seen in {x.cites.slice(0, 2).map(c => c.title).join(', ')}{x.cites.length > 2 ? ` and ${x.cites.length - 2} more` : ''}</small><span className="std-from">{x.cites.map(thumb)}</span></li>))}</ul>
          : <p className="std-none">{inScope.some(e => isImageFile(e.imageFile) && !e.colours) ? 'Reading the colours of your kept pictures…' : EMPTY.palette}</p> })}

        {Sec({ i: 2, children: s.type.length ? <ul className="std-faces">{s.type.map(t => (
          <li key={t.name} className={`std-face${t.liked ? '' : ' not'}`}><div className="std-face-n"><b>{t.name}</b><span>{t.liked ? `Named in ${t.cites.length} reason${t.cites.length === 1 ? '' : 's'}` : 'Spoken of as not right'}</span></div><ul className="std-cites">{t.cites.map(cite)}</ul></li>))}</ul>
          : none('type') })}

        {Sec({ i: 3, children: s.decisions.length ? <ol className="std-rows">{s.decisions.map(d => (
          <li key={d.cite.id} className="std-row"><span className="std-date">{d.cite.at}</span><div className="std-rb">{d.pivot && <span className="std-tag">Turning point</span>}
            <h3><button className="std-open" onClick={() => onOpen(d.cite.id)}>{d.title}</button></h3>{d.why && <p className="std-why">{d.why}</p>}
            {d.alternatives && <p className="std-alt">Not chosen: <i>{d.alternatives}</i></p>}<span className="std-from">{hasPic(d.cite) && thumb(d.cite)}<Never c={d.cite} onNever={never} /></span></div></li>))}</ol>
          : none('decisions') })}

        {Sec({ i: 4, children: s.deadEnds.length ? <ol className="std-rows">{s.deadEnds.map(d => (
          <li key={d.cite.id + d.how} className="std-row dead"><span className="std-date">{d.cite.at}</span><div className="std-rb"><span className="std-kind">{deadEndKind(d.how)}</span>
            <h3><button className="std-open" onClick={() => onOpen(d.cite.id)}>{d.what}</button></h3>{d.why && <p className="std-why">{d.why}</p>}<span className="std-from">{hasPic(d.cite) && thumb(d.cite)}<Never c={d.cite} onNever={never} /></span></div></li>))}</ol>
          : none('dead-ends') })}

        <footer className="std-foot"><p><b>How this was made.</b> {howMade(s)} Worked out on this {onWeb ? 'page' : 'computer'} from what you wrote; every principle is one of your own sentences, and every line cites the captures it stands on.</p><p>Words in italics are your own. Pinned, struck out and reworded here is the same as on the <button className="std-inline" onClick={onMemory}>Memory page</button>.</p></footer>
      </article>
    </div>
  );
}

/** A cited capture, small, square-cornered: its picture, or its title on the mat. Opens the block. */
function Thumb({ c, e, onOpen }: { c: Cite; e?: Entry; onOpen: (id: string) => void }) {
  const pic = e?.imageFile && isImageFile(e.imageFile) ? media(e.imageFile) : '';
  return <button className="std-thumb" onClick={() => onOpen(c.id)} title={c.title} aria-label={`Open ${c.title}`}>{pic ? <img src={pic} alt="" loading="lazy" draggable={false} /> : <span aria-hidden>“</span>}</button>;
}

function CiteRow({ c, e, all, onOpen, onNever }: { c: Cite; e?: Entry; all: boolean; onOpen: (id: string) => void; onNever: (id: string, on: boolean) => void }) {
  return (
    <li className={`std-cite${c.never ? ' never' : ''}`}><Thumb c={c} e={e} onOpen={onOpen} />
      <span className="std-ct"><small><span className="std-date">{c.at}</span><b>{c.title}</b>{all && c.project && <span>in {c.project}</span>}<Never c={c} onNever={onNever} /></small>{c.words && <i>{c.words}</i>}</span></li>
  );
}

const Never = ({ c, onNever }: { c: Cite; onNever: (id: string, on: boolean) => void }) => (
  <button className={`std-never${c.never ? ' on' : ''}`} aria-pressed={!!c.never} onClick={() => onNever(c.id, !c.never)} title={c.never ? 'Never shared. Click to share again.' : 'Never share this capture: not on a page, not with an agent'}>{c.never ? 'Never shared' : 'Never share'}</button>
);

/** One principle: the sentence, how Ghast came to it, the captures it stands on, and the person's hand on it. */
function Principle({ n, p, edits, save, cite }: { n: number; p: StdPrinciple; edits: MemoryEdits; save: (e: MemoryEdits) => void; cite: (c: Cite) => React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(p.text);
  const own = p.from === 'yours';
  const done = () => { setEditing(false); if (text.trim() && text.trim() !== p.text) save(reword(edits, p.key, text)); };
  return (
    <li className={`std-p${p.pinned ? ' pinned' : ''}${p.struck ? ' struck' : ''}`}>
      <span className="std-pn">{p.struck ? '–' : n}</span>
      <div className="std-pb">
        {editing
          ? <textarea className="std-edit" autoFocus rows={2} aria-label="The principle, in your words" value={text} onChange={e => setText(e.target.value)} onBlur={done}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(); } if (e.key === 'Escape') { e.stopPropagation(); setText(p.text); setEditing(false); } }} />
          : <p className={`std-pt${p.said ? '' : ' ghast'}`}>{p.text}</p>}
        <div className="std-meta">
        <span className="std-basis">{p.struck ? 'Struck out' : basisOf(p, 'you')}{p.pinned && !p.struck ? ' · Pinned' : ''}{p.edited && !own && !p.struck && <> · <button className="std-inline" onClick={() => save(reword(edits, p.key, ''))}>Ghast’s words back</button></>}</span>
        <div className="std-acts" role="group" aria-label="Correct this principle">
          {!p.struck && <button className={`btn quiet${p.pinned ? ' on' : ''}`} aria-pressed={!!p.pinned} onClick={() => save(pin(edits, p.key, !p.pinned))}>{p.pinned ? 'Pinned' : 'Pin'}</button>}
          {!p.struck && <button className="btn quiet" onClick={() => { setText(p.text); setEditing(true); }}>{own || p.edited ? 'Edit' : 'In my words'}</button>}
          {own ? <button className="btn quiet danger" onClick={() => save(removeOwn(edits, p.key))}>Remove</button>
            : <button className="btn quiet" onClick={() => save(strike(edits, p.key, !p.struck))}>{p.struck ? 'Put back' : 'Strike out'}</button>}
        </div>
        </div>
        {p.cites.length > 0 && !p.struck && <ul className="std-cites">{p.cites.map(cite)}</ul>}
      </div>
    </li>
  );
}

function AddOwn({ scope, onAdd }: { scope: string | null; onAdd: (t: string) => void }) {
  const [text, setText] = useState('');
  const add = () => { if (text.trim()) { onAdd(text); setText(''); } };
  return (
    <div className="std-add">
      <input aria-label="A principle of your own" placeholder={`A principle of your own${scope ? ` for ${scope}` : ''}`} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
      <button className="btn" disabled={!text.trim()} onClick={add}>Add</button>
    </div>
  );
}

/** The ways out: copied or saved as Markdown, opened as a printable page, and published as a room page. */
function Out({ s, scope, state, rooms, onAccount, onMemory, toast }: { s: Doc; scope: string | null; state: AppState; rooms: ReturnType<typeof roomsOf>; onAccount: () => void; onMemory: () => void; toast: (t: string) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const room = standardsRoomOf(rooms, scope), pub = room?.pub, linked = pub?.how === 'link';
  const exportAs = async (format: 'md' | 'html') => {
    const r = await call<{ file?: string; folder?: string; error?: string }>('standardsOut', scope, format);
    toast(r?.error ?? (format === 'html' ? (onWeb ? 'Downloaded as a page' : 'Opened as a page, ready to print') : onWeb ? 'Downloaded as Markdown' : `Saved to ${r?.folder ?? 'Documents'}`));
  };
  const copy = () => {
    const made = shareableStandards({ entries: state.entries, projects: state.projects, rooms, edits: state.settings.memory }, scope);
    if ('error' in made) return toast(made.error);
    call('copy', standardsMarkdown(made.doc)); toast('Copied as Markdown');
  };
  const publish = async (how: 'public' | 'link') => {
    if (!state.account) { setOpen(false); return onAccount(); }
    const was = pub ? (linked ? 'link' : 'public') : null;
    if (was !== how && !confirm(`${how === 'link' ? 'Share' : 'Publish'} the standards of ${titleOf(s)}${how === 'link' ? ' by link' : ''}?\n\nThe principles, palette, type, decisions and dead ends, with the captures they cite and your words on them, go on one page ${how === 'link' ? 'that only people with the link can open' : 'anyone can find'}. What you struck out, and captures marked never share, are left out.`)) return;
    setBusy(true);
    let target = room;
    if (!target) { const made = ensureStandardsRoom(rooms, scope); await call('saveThemes', ROOMS_KEY, { groups: made.rooms, touched: true }); target = made.room; }
    const r = await call<{ url?: string; error?: string; skipped?: number }>('publishOnline', target.id, how);
    setBusy(false);
    if (r?.error) return toast(r.error);
    if (how === 'link' && was !== 'link' && r?.url) call('copy', r.url);
    toast(was === how ? 'The page is up to date' : how === 'link' ? 'Shared by link. The link is copied' : 'Published. Anyone can find it');
  };
  const unpublish = async () => {
    if (!room) return;
    setBusy(true); const r = await call<{ error?: string }>('unpublish', room.id); setBusy(false);
    toast(r?.error ?? 'Private again. The page is down');
  };
  return (
    <div className="std-out" role="toolbar" aria-label="Your standards">
      <p className="std-out-note">{pub ? <><i className="live" aria-hidden />{linked ? 'Shared by link' : 'Published'} at <a href={pub.url} target="_blank" rel="noopener noreferrer">{pub.url.replace(/^https?:\/\//, '')}</a></> : <>What you see is what a page of it would show. Correct it here or on the <button className="std-inline" onClick={onMemory}>Memory page</button>.</>}</p>
      <div className="std-out-acts">
        <button className="btn" onClick={copy}><Icon d={I.copy} size={13} />Copy</button>
        <button className="btn" onClick={() => exportAs('md')}>{onWeb ? 'Download Markdown' : 'Save Markdown'}</button>
        <button className="btn" onClick={() => exportAs('html')}>{onWeb ? 'Download as a page' : 'Open as a page'}</button>
        <span className="std-pub-wrap">
          <button className="btn primary" aria-haspopup="dialog" aria-expanded={open} disabled={busy} onClick={() => setOpen(!open)}><Icon d={I.out} size={13} />{busy ? 'Publishing…' : pub ? 'Published' : 'Publish'}</button>
          {open && (
            <Pop className="std-pub" label="Publish these standards" onClose={() => setOpen(false)}>
              <h3>{pub ? (linked ? 'Anyone with the link can open it' : 'Anyone can find it') : 'Only you can see these standards'}</h3>
              <p className="quiet small">{pub ? 'One page, read-only, as you see it here. It is worked out again each time you update it.' : 'Published, they become one page as you see it here, through a room of their own: public, or by a link nobody could guess. Struck principles and captures marked never share stay off it.'}</p>
              {!state.account && <p className="quiet small">Sign in first: a page is kept by your account.</p>}
              <button className="pop-row" onClick={() => { setOpen(false); publish('public'); }}><Icon d={I.out} size={14} /><span>{pub && !linked ? 'Update the public page' : 'Publish, public'}</span></button>
              <button className="pop-row" onClick={() => { setOpen(false); publish('link'); }}><Icon d={I.link} size={14} /><span>{linked ? 'Update the shared page' : 'Share by link only'}</span></button>
              {pub && <button className="pop-row" onClick={() => { call('copy', pub.url); toast('Link copied'); setOpen(false); }}><Icon d={I.copy} size={14} /><span>Copy the link</span></button>}
              {pub && <button className="pop-row danger" onClick={() => { setOpen(false); unpublish(); }}><Icon d={I.never} size={14} /><span>Make private, take the page down</span></button>}
            </Pop>
          )}
        </span>
      </div>
    </div>
  );
}
