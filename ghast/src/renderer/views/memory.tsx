import { useEffect, useMemo, useRef, useState } from 'react';
import { extractColours } from '../../core/cover';
import { Cite, Memory, MemoryEdits, Principle, accept, addOwn, buildMemory, cleanEdits, dismiss, pin, removeOwn, reword, strike } from '../../core/memory';
import { AgentRead, agentConfigs } from '../../core/memorytools';
import { roomsOf } from '../../core/rooms';
import { Entry, isImageFile, iso } from '../../core/types';
import { AppState, ago, call, onWeb } from '../api';

import { useLayer } from '../dialog';
import { Choose, Icon, I, Seg } from '../parts';
import { Sheet } from './sheets';
import './memory.css';

// The Memory page: what Ghast has learned of the person's taste, in plain
// sentences, each with the blocks it stands on, for them to correct. The
// sentences are Ghast's and set upright; the person's own words, and any
// principle they wrote or reworded, are in the serif italic. Built here,
// from the state the window already has (src/core/memory.ts): nothing is
// sent anywhere to make it.

const SECTIONS = [['principles', 'Principles'], ['decisions', 'Decisions'], ['dropped', 'Tried and dropped'], ['themes', 'Themes'], ['look', 'Colour and type'], ['references', 'References'], ['never', 'Never share'], ['agents', 'AI tools']] as const;
type SectionID = typeof SECTIONS[number][0];

/** Reads the colours of kept pictures that have none yet, a few at a time, and keeps them on their blocks (facts about the picture, like what a model saw). */
export function useColours(entries: Entry[]) {
  const busy = useRef(false);
  useEffect(() => {
    if (busy.current || typeof OffscreenCanvas === 'undefined') return;
    const todo = entries.filter(e => isImageFile(e.imageFile) && !e.colours && !/\.(heic|avif|bmp)$/i.test(e.imageFile!)).slice(-24);
    if (!todo.length) return;
    busy.current = true;
    (async () => {
      const out: { id: string; colours: string[] }[] = [];
      for (const e of todo) {
        try {
          const bytes = await call<Uint8Array | null>('readMedia', e.imageFile);
          if (!bytes) { out.push({ id: e.id, colours: [] }); continue; }
          const bmp = await createImageBitmap(new Blob([bytes as BlobPart]), { resizeWidth: 40, resizeHeight: 40, resizeQuality: 'low' });
          const c = new OffscreenCanvas(40, 40), ctx = c.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(bmp, 0, 0); bmp.close();
          out.push({ id: e.id, colours: extractColours(ctx.getImageData(0, 0, 40, 40).data) });
        } catch { out.push({ id: e.id, colours: [] }); }
      }
      if (out.length) await call('setColours', out);
    })().finally(() => { busy.current = false; });
  }, [entries]);
}

export function MemoryPage({ state, scope: start, onClose, onOpen, toast }: { state: AppState; scope: string | null; onClose: () => void; onOpen: (id: string) => void; toast: (t: string) => void }) {
  const [scope, setScope] = useState<string | null>(start);
  const [at, setAt] = useState<SectionID>('principles');
  const [connect, setConnect] = useState(false);
  const page = useRef<HTMLDivElement>(null), main = useRef<HTMLDivElement>(null);
  useLayer(page, onClose, { blurFirst: true });
  const edits = useMemo(() => cleanEdits(state.settings.memory), [state.settings.memory]);
  const rooms = useMemo(() => roomsOf(state.themes), [state.themes]);
  const m = useMemo(() => buildMemory({ entries: state.entries, projects: state.projects, rooms, edits, scope, audience: 'self' }), [state.entries, state.projects, rooms, edits, scope]);
  const inScope = useMemo(() => scope === null ? state.entries.filter(e => !e.example) : state.entries.filter(e => e.project === scope), [state.entries, scope]);
  useColours(inScope);
  const save = (next: MemoryEdits) => call('saveSettings', { memory: next });
  const never = (id: string, on: boolean) => { call('updateMany', [id], { neverShare: on }); toast(on ? 'Never shared with an agent, or on a page' : 'Can be shared again'); };
  const names = state.projects.filter(p => !p.archived).map(p => p.name);
  // The optional second reading by a model: only with the person's own key, on this computer, when they ask.
  const hasAI = !onWeb && state.settings.ai.provider !== 'none' && !!state.settings.ai.key;

  const onScroll = () => {
    const el = main.current; if (!el) return;
    const top = el.getBoundingClientRect().top + 90;
    let now: SectionID = SECTIONS[0][0];
    for (const [id] of SECTIONS) { const sec = el.querySelector<HTMLElement>(`#mem-${id}`); if (sec && sec.getBoundingClientRect().top <= top) now = id; }
    setAt(now);
  };
  const go = (id: SectionID) => { const sec = main.current?.querySelector<HTMLElement>(`#mem-${id}`); sec?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); sec?.focus({ preventScroll: true }); };
  const Section = ({ id, note, children }: { id: SectionID; note?: React.ReactNode; children: React.ReactNode }) => (
    <section id={`mem-${id}`} tabIndex={-1} aria-labelledby={`mem-${id}-h`}>
      <h2 id={`mem-${id}-h`}>{SECTIONS.find(x => x[0] === id)![1]}</h2>
      {note && <p className="set-note">{note}</p>}
      {children}
    </section>
  );
  // A new person's memory is seven empty sections; until theirs has three principles, the example's shows what it becomes.
  const example = state.projects.find(p => p.example && state.entries.some(e => e.project === p.name))?.name ?? null;
  const own = m.principles.filter(p => !p.struck).length;
  const glimpse = useMemo(() => scope === null && own < 3 && example ? buildMemory({ entries: state.entries, projects: state.projects, rooms, edits, scope: example, audience: 'self' }).principles.filter(p => !p.struck).slice(0, 3) : [], [scope, own, example, state.entries, state.projects, rooms, edits]);
  const cites = (list: Cite[], most = 3) => <Cites list={list.slice(0, most)} onOpen={onOpen} onNever={never} />;
  const marked = inScope.filter(e => e.neverShare);

  return (
    <div className="settings memory" ref={page} tabIndex={-1} role="dialog" aria-modal aria-label="Memory">
      <div className="focus-top">
        <button className="round" onClick={onClose} aria-label="Back" title="Back"><Icon d={I.back} /></button>
        <span className="where"><button onClick={onClose}>Ghast</button> / Memory</span>
        <Choose label="Whose memory" value={scope ?? '\u0000all'} options={[['\u0000all', 'The whole archive'] as const, ...names.map(n => [n, n] as const)]} set={v => setScope(v === '\u0000all' ? null : v)} />
        <button className="btn primary" onClick={() => setConnect(true)}><Icon d={I.agent} size={14} /><span>Connect an agent</span></button>
      </div>
      <div className="set-page" ref={main} onScroll={onScroll}>
        <nav className="set-nav" aria-label="Memory sections">
          {SECTIONS.map(([id, name]) => <button key={id} className={at === id ? 'on' : ''} aria-current={at === id ? 'true' : undefined} onClick={() => go(id)}>{name}</button>)}
        </nav>
        <div className="set-main">
          <header className="mem-head">
            <h1>What Ghast has learned</h1>
            <p>{m.blocks ? <>From {m.blocks} block{m.blocks === 1 ? '' : 's'} {scope ? <>in {scope}</> : 'across your projects'}, {m.worded} with your own words. Worked out on this {onWeb ? 'page' : 'computer'} from what you wrote; {m.principles.some(p => p.from === 'suggested') ? 'no model wrote any of it, except the principles marked suggested by a model.' : 'no model wrote any of it.'}</>
              : scope ? <>Nothing kept in {scope} yet.</> : <>Nothing of your own yet. The examples are never counted as yours: choose one above to see what Ghast would learn from it.</>}</p>
            {m.example && <span className="ex-tag">Example</span>}
          </header>
          {glimpse.length > 0 && <aside className="mem-glimpse" aria-label={`What Ghast learned from ${example}, an example`}>
            <p className="mem-glimpse-say">{own ? `Yours has ${own} so far.` : 'Nothing of yours to read yet.'} This is what three look like, from <b>{example}</b>, the example that came with Ghast:</p>
            <ol>{glimpse.map((p, i) => <li key={p.key}><span>{i + 1}</span><p className={p.said ? 'said' : ''}>{p.text}</p></li>)}</ol>
            <p className="mem-glimpse-say">Yours fill in the same way, from the whys you keep. <button className="mem-inline" onClick={() => setScope(example)}>Read all of {example}’s</button></p>
          </aside>}

          {Section({ id: 'principles', note: 'Ghast’s reading of your reasons, with the blocks each stands on. Pin what is right, strike out what is not, or say it in your own words. Agents are given pinned ones first, and never one you struck out.', children: <>
            <ol className="mem-principles">
              {m.principles.map(p => <PrincipleCard key={p.key} p={p} edits={edits} save={save} cites={cites} />)}
            </ol>
            {!m.principles.length && <p className="mem-none">No principles yet. They come from whys: a few written reasons are enough to start.</p>}
            <AddPrinciple onAdd={text => { save(addOwn(edits, text, iso(new Date()), scope)); toast('Added, and pinned'); }} scope={scope} />
            {hasAI && <ReadAgain scope={scope} provider={state.settings.ai.provider === 'anthropic' ? 'Claude' : 'Gemini'} toast={toast} />}
          </> })}

          {Section({ id: 'decisions', note: 'Decisions and turning points, with your reasons and what else was on the table.', children:
            m.decisions.length ? <ul className="mem-rows">{m.decisions.slice().reverse().map(d => (
              <li key={d.cite.id}><span className="mem-date">{d.cite.at}</span><div><button className="mem-title" onClick={() => onOpen(d.cite.id)}>{d.title}</button>{d.pivot && <i className="mem-tag pivot">Turning point</i>}
                {d.why && <p className="said">{d.why}</p>}{d.alternatives && <p className="mem-alt"><b>Not chosen</b> <span className="said">{d.alternatives}</span></p>}</div></li>))}</ul>
              : <p className="mem-none">No decisions recorded{scope ? ` in ${scope}` : ''}.</p> })}

          {Section({ id: 'dropped', note: 'What was tried and dropped, or considered and not chosen. Agents read this so they don’t walk back into it.', children:
            m.rejected.length ? <ul className="mem-rows">{m.rejected.slice().reverse().map((r, i) => (
              <li key={r.cite.id + r.how + i}><span className="mem-date">{r.cite.at}</span><div><span className="mem-kind">{r.how === 'considered' ? 'Considered, not chosen' : 'Dropped'}</span>
                {r.how === 'considered' ? <p className="said">{r.what}</p> : <button className="mem-title" onClick={() => onOpen(r.cite.id)}>{r.what}</button>}
                {r.why && r.why !== r.what && <p className="said quiet">{r.why}</p>}</div>
                <NeverToggle cite={r.cite} onNever={never} /></li>))}</ul>
              : <p className="mem-none">Nothing recorded as dropped yet. Words like “too busy”, “dead end” or an alternative on a decision put it here.</p> })}

          {Section({ id: 'themes', note: 'What your work is filed under most, and the tags you use.', children:
            m.themes.length ? <div className="mem-chips">{m.themes.map(t => <span key={t.term} className="mem-chip"><b>{t.term}</b><em>{t.count}</em></span>)}</div> : <p className="mem-none">No themes recur yet.</p> })}

          {Section({ id: 'look', note: 'Colours drawn from the pictures you kept with a word or a mark, and type you named. Each points back to where it was seen.', children: <>
            {m.palette.length ? <div className="mem-swatches">{m.palette.map(s => (
              <figure key={s.hex} className="mem-swatch"><span style={{ background: s.hex }} aria-hidden /><figcaption><code>{s.hex}</code>{cites(s.cites, 2)}</figcaption></figure>))}</div>
              : <p className="mem-none">{inScope.some(e => isImageFile(e.imageFile) && !e.colours) ? 'Reading the colours of your kept pictures…' : 'No colours yet: they come from pictures kept with a why or a mark.'}</p>}
            {m.type.length > 0 && <ul className="mem-rows type">{m.type.map(t => <li key={t.name}><span className="mem-face">{t.name}</span><div><span className="mem-kind">{t.liked ? 'Named' : 'Spoken of as not right'}</span>{cites(t.cites, 2)}</div></li>)}</ul>}
          </> })}

          {Section({ id: 'references', note: 'Links and inspiration you collected, with what you said about them.', children:
            m.references.length ? <ul className="mem-rows">{m.references.slice().reverse().map(r => <li key={r.cite.id}><span className="mem-date">{r.cite.at}</span><div><button className="mem-title" onClick={() => onOpen(r.cite.id)}>{r.title}</button>{r.host && <span className="mem-host">{r.host}</span>}{r.cite.words && <p className="said">{r.cite.words}</p>}</div><NeverToggle cite={r.cite} onNever={never} /></li>)}</ul>
              : <p className="mem-none">No references collected{scope ? ` in ${scope}` : ''}.</p> })}

          {Section({ id: 'never', note: 'Blocks you marked never share are never given to an agent, here or through the account, and never put on a shared page. They stay in your archive and your private copy. Mark one from its row above, or from its menu.', children:
            marked.length ? <ul className="mem-rows">{marked.map(e => <li key={e.id}><span className="mem-date">{e.createdAt.slice(0, 10)}</span><div><button className="mem-title" onClick={() => onOpen(e.id)}>{e.title || e.id.slice(0, 8)}</button></div><button className="btn" onClick={() => never(e.id, false)}>Share again</button></li>)}</ul>
              : <p className="mem-none">Nothing is marked never share{scope ? ` in ${scope}` : ''}.</p> })}

          {Section({ id: 'agents', note: 'Agents read this memory only when you let them: on this computer with a switch, from anywhere with a token you can revoke. Every read is written down here.', children: <Agents state={state} onConnect={() => setConnect(true)} /> })}
        </div>
      </div>
      {connect && <ConnectSheet state={state} scope={scope} onClose={() => setConnect(false)} toast={toast} />}
    </div>
  );
}

function PrincipleCard({ p, edits, save, cites }: { p: Principle; edits: MemoryEdits; save: (e: MemoryEdits) => void; cites: (l: Cite[], most?: number) => React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(p.text);
  const own = p.from === 'yours';
  const done = () => { setEditing(false); if (text.trim() !== p.text) save(reword(edits, p.key, text)); };
  return (
    <li className={`mem-p ${p.pinned ? 'pinned' : ''} ${p.struck ? 'struck' : ''} from-${p.from}`}>
      <div className="mem-p-head">
        {editing
          ? <textarea autoFocus rows={2} aria-label="The principle, in your words" value={text} onChange={e => setText(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(); } if (e.key === 'Escape') { e.stopPropagation(); setText(p.text); setEditing(false); } }} />
          : <p className={p.said ? 'said big' : 'ghast'}>{p.struck ? <s>{p.text}</s> : p.text}</p>}
        {p.suggested ? <div className="mem-p-acts">
          <button className="btn quiet" onClick={() => save(accept(edits, p.key))}>Accept</button>
          <button className="btn quiet" onClick={() => save(dismiss(edits, p.key))}>Dismiss</button>
        </div> : <div className="mem-p-acts">
          {!p.struck && <button className={`btn quiet ${p.pinned ? 'on' : ''}`} aria-pressed={!!p.pinned} onClick={() => save(pin(edits, p.key, !p.pinned))}>{p.pinned ? 'Pinned' : 'Pin'}</button>}
          {!p.struck && <button className="btn quiet" onClick={() => { setText(p.text); setEditing(true); }}>{own || p.edited ? 'Edit' : 'In my words'}</button>}
          {own ? <button className="btn quiet danger" onClick={() => save(removeOwn(edits, p.key))}>Remove</button>
            : <button className="btn quiet" onClick={() => save(strike(edits, p.key, !p.struck))}>{p.struck ? 'Put back' : 'Strike out'}</button>}
        </div>}
      </div>
      <span className="mem-basis">{p.suggested ? p.basis : p.struck ? 'Struck out: never given to an agent' : own ? p.basis : p.edited ? `In your words · ${p.basis}` : p.basis}{p.edited && !own && <> · <button className="mem-link" onClick={() => save(reword(edits, p.key, ''))}>Ghast’s words back</button></>}</span>
      {p.cites.length > 0 && !p.struck && cites(p.cites)}
    </li>
  );
}

/** "Read it again with AI": asks once, says what is sent and where, and leaves what comes back as suggestions to accept one by one. */
function ReadAgain({ scope, provider, toast }: { scope: string | null; provider: string; toast: (t: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const go = async () => {
    setBusy(true); setSaid('');
    type Got = { suggested?: number; sent?: { count: number }; error?: string };
    const r: Got = await call<Got>('memoryReadAgain', scope).catch(e => ({ error: String(e?.message ?? e) }));
    setBusy(false);
    if (r.error) { setSaid(r.error); return; }
    const n = r.suggested ?? 0;
    setSaid(n ? `${n} suggested principle${n === 1 ? '' : 's'} from ${r.sent?.count ?? 0} whys. Accept or dismiss each one above.` : `Nothing new came back from ${r.sent?.count ?? 0} whys.`);
    if (n) toast(`${n} suggested`);
  };
  return (
    <div className="mem-again">
      <button className="btn" disabled={busy} onClick={go}>{busy ? 'Reading…' : 'Read it again with AI'}</button>
      <p className="set-note">Sends the whys {scope ? `in ${scope}` : 'in your projects'} to {provider} with your key, never a block marked never share. What comes back is marked suggested and is not given to agents until you accept it.</p>
      {said && <p className="set-note" role="status">{said}</p>}
    </div>
  );
}

function AddPrinciple({ onAdd, scope }: { onAdd: (t: string) => void; scope: string | null }) {
  const [text, setText] = useState('');
  const add = () => { if (text.trim()) { onAdd(text); setText(''); } };
  return (
    <div className="mem-add">
      <input aria-label="A principle of your own" placeholder={`A principle of your own${scope ? ` for ${scope}` : ''}`} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
      <button className="btn" disabled={!text.trim()} onClick={add}>Add</button>
    </div>
  );
}

function Cites({ list, onOpen, onNever }: { list: Cite[]; onOpen: (id: string) => void; onNever: (id: string, on: boolean) => void }) {
  return (
    <ul className="mem-cites">
      {list.map(c => (
        <li key={c.id} className={c.never ? 'never' : ''}>
          <button className="mem-cite" onClick={() => onOpen(c.id)} title="Open the block"><span className="mem-date">{c.at}</span><span className="mem-ct">{c.title}</span>{c.words && c.words !== c.title && <span className="said">{c.words}</span>}</button>
          <NeverToggle cite={c} onNever={onNever} />
        </li>
      ))}
    </ul>
  );
}

const NeverToggle = ({ cite, onNever }: { cite: Cite; onNever: (id: string, on: boolean) => void }) => (
  <button className={`mem-never ${cite.never ? 'on' : ''}`} aria-pressed={!!cite.never} onClick={() => onNever(cite.id, !cite.never)} title={cite.never ? 'Never shared with an agent. Click to share again.' : 'Never share this block with an agent, or on a page'}>{cite.never ? 'Never shared' : 'Never share'}</button>
);

// MARK: Agents

interface RemoteRead { token: string; name: string; at: string; what: string; project: string | null; ids: string[]; status: number }
interface Reads { local: AgentRead[]; remote: RemoteRead[] | null; error: string }
export interface MemToken { id: string; name: string; projects: string[] | '*'; createdAt: string; expiresAt: string; revokedAt: string | null; lastUsedAt: string | null; live: boolean; token?: string }

function useReads(): [Reads | null, () => void] {
  const [reads, setReads] = useState<Reads | null>(null);
  const load = () => { call<Reads | { error: string }>('memoryReads').then(r => setReads('local' in r ? r : { local: [], remote: null, error: r.error })); };
  useEffect(load, []);
  return [reads, load];
}

function Agents({ state, onConnect }: { state: AppState; onConnect: () => void }) {
  const [reads, load] = useReads();
  const local = state.settings.agents?.local === true;
  const rows = [...(reads?.local ?? []).map(r => ({ at: r.at, who: r.client || 'An agent on this computer', where: 'This computer', what: r.tool, project: r.project, n: r.ids.length, refused: r.refused ? 'Refused: not allowed yet' : '' })),
    ...(reads?.remote ?? []).map(r => ({ at: r.at, who: r.name, where: 'Through the account', what: r.what.replace(/^mcp:/, ''), project: r.project, n: r.ids.length, refused: r.status === 200 ? '' : r.status === 403 ? 'Refused: outside its projects' : 'Refused' }))]
    .sort((a, b) => a.at < b.at ? 1 : -1).slice(0, 60);
  return (
    <>
      <div className="mem-agents">
        {!onWeb && <div className="mem-switch"><div><b>Agents on this computer</b><p>{local ? 'May read your archive and its memory through Ghast’s agent server. Turn off to stop them at once.' : 'Can’t read anything through Ghast’s agent server until this is on.'}</p></div>
          <button className={`toggle ${local ? 'on' : ''}`} role="switch" aria-checked={local} aria-label="Agents on this computer may read the archive" onClick={() => call('saveSettings', { agents: { local: !local } })}><i /></button></div>}
        <div className="mem-switch"><div><b>From anywhere</b><p>{state.account ? 'Agents in the cloud read the copy in your account with a token: the projects you choose, read-only, until it expires or you revoke it.' : 'Sign in to give a cloud agent a token. Without an account nothing leaves this computer.'}</p></div>
          <button className="btn" onClick={onConnect}>Connect an agent</button></div>
      </div>
      <h3 className="mem-sub">What agents have read <button className="mem-link" onClick={load}>Refresh</button></h3>
      {reads?.error && <p className="mem-none">{reads.error}</p>}
      {rows.length ? <table className="mem-log"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Blocks</th></tr></thead><tbody>
        {rows.map((r, i) => <tr key={i} className={r.refused ? 'refused' : ''}><td title={r.at}>{ago(r.at)}</td><td>{r.who}<small>{r.where}</small></td><td>{r.what}{r.project && <small>{r.project}</small>}{r.refused && <small className="no">{r.refused}</small>}</td><td>{r.n}</td></tr>)}
      </tbody></table> : <p className="mem-none">{reads ? 'No agent has read anything yet.' : 'Looking…'}</p>}
    </>
  );
}

/** The account's tokens, with their scope and dates, and a way to end each one. */
export function TokenList({ tokens, onRevoke, onPreview }: { tokens: MemToken[]; onRevoke: (t: MemToken) => void; onPreview?: (t: MemToken) => void }) {
  if (!tokens.length) return <p className="mem-none">No tokens yet.</p>;
  return (
    <ul className="mem-tokens">
      {tokens.map(t => (
        <li key={t.id} className={t.live ? '' : 'dead'}>
          <div><b>{t.name}</b><span>{t.projects === '*' ? 'Every project' : t.projects.join(', ')} · {t.revokedAt ? `revoked ${t.revokedAt.slice(0, 10)}` : t.live ? `until ${t.expiresAt.slice(0, 10)}` : `expired ${t.expiresAt.slice(0, 10)}`}{t.lastUsedAt ? ` · last read ${ago(t.lastUsedAt)}` : ' · never used'}</span></div>
          {t.live && onPreview && <button className="btn quiet" onClick={() => onPreview(t)}>What it sees</button>}
          {t.live && <button className="btn quiet danger" onClick={() => onRevoke(t)}>Revoke</button>}
        </li>
      ))}
    </ul>
  );
}

export function useTokens(on: boolean): [MemToken[] | null, string, () => void] {
  const [tokens, setTokens] = useState<MemToken[] | null>(null);
  const [error, setError] = useState('');
  const load = () => { if (!on) return; call<{ tokens: MemToken[] } & { error?: string }>('memoryTokens').then(r => { if (r?.error) setError(r.error); else { setError(''); setTokens(r.tokens); } }); };
  useEffect(load, [on]);
  return [tokens, error, load];
}

type Agent = 'claudeCode' | 'cursor' | 'generic';
const AGENTS: readonly (readonly [Agent, string])[] = [['claudeCode', 'Claude Code'], ['cursor', 'Cursor'], ['generic', 'Any MCP client']];
const WHERE_TO: Record<Agent, string> = { claudeCode: 'Run this in a terminal.', cursor: 'Put this in .cursor/mcp.json, or Cursor Settings, MCP.', generic: 'Put this where your client keeps its MCP servers.' };

/** One sheet to connect an agent: on this computer, or from anywhere with a token; the config to paste; and what it would see. */
export function ConnectSheet({ state, scope, onClose, toast }: { state: AppState; scope: string | null; onClose: () => void; toast: (t: string) => void }) {
  const [where, setWhere] = useState<'local' | 'remote'>(onWeb ? 'remote' : 'local');
  const [agent, setAgent] = useState<Agent>('claudeCode');
  const [local, setLocal] = useState<{ claudeCode: string; cursor: string; generic: string } | null>(null);
  const [made, setMade] = useState<MemToken | null>(null);
  const [preview, setPreview] = useState<{ title: string; text: string } | null>(null);
  const [name, setName] = useState('Claude Code');
  const [all, setAll] = useState(scope === null);
  const [chosen, setChosen] = useState<string[]>(scope ? [scope] : []);
  const [days, setDays] = useState(30);
  const [tokens, error, reload] = useTokens(where === 'remote' && !!state.account);
  const allowed = state.settings.agents?.local === true;
  const names = state.projects.filter(p => !p.archived && !p.example && !p.localOnly).map(p => p.name);
  useEffect(() => { if (!onWeb) call('mcpConfig').then(c => c && setLocal(c)); }, []);
  const configs = where === 'local' ? local : made?.token && state.account ? agentConfigs({ remote: { url: state.account.url, token: made.token } }) : null;
  const copy = (t: string) => { call('copy', t); toast('Copied'); };
  const make = async () => {
    const r = await call<MemToken & { error?: string }>('memoryTokenCreate', name, all ? '*' : chosen, days);
    if (r?.error) return toast(r.error);
    setMade(r); reload();
  };
  const test = async () => {
    if (where === 'local') { const r = await call<{ text: string; error?: string }>('memoryPreview', scope); if (r.error) toast(r.error); else setPreview({ title: allowed ? 'What an agent on this computer is given' : 'What an agent on this computer would be given, once allowed', text: r.text }); }
    else if (made) seeToken(made);
  };
  const seeToken = async (t: MemToken) => { const r = await call<{ text: string; error?: string }>('memoryTokenPreview', t.id); if (r.error) toast(r.error); else setPreview({ title: `What “${t.name}” is given`, text: r.text }); };

  return (
    <Sheet title="Connect an agent" onClose={onClose} wide>
      <div className="mem-connect">
        {!onWeb && <Seg wide label="Where the agent runs" value={where} options={[['local', 'On this computer'], ['remote', 'From anywhere, with a token']] as const} set={w => { setWhere(w); setPreview(null); }} />}
        {where === 'local' ? <>
          <p className="set-note">Claude Code, Cursor or another agent on this computer starts Ghast’s agent server itself and reads the archive here. Nothing goes through the internet.</p>
          <div className="mem-switch"><div><b>Let agents on this computer read your archive and its memory</b><p>{allowed ? 'On. Turn it off and the next call to any tool is refused.' : 'Off. Every tool is refused until this is on.'}</p></div>
            <button className={`toggle ${allowed ? 'on' : ''}`} role="switch" aria-checked={allowed} aria-label="Let agents on this computer read your archive and its memory" onClick={() => call('saveSettings', { agents: { local: !allowed } })}><i /></button></div>
        </> : !state.account ? <p className="set-note">A cloud agent reads the private copy in your account, so this needs you signed in. Nothing about the memory leaves this computer until you make a token.</p> : <>
          <p className="set-note">The token reads only the projects you choose, only reads, and ends when it expires or you revoke it. It is shown once. Each read is written down on the Memory page.</p>
          {!made ? <div className="mem-form">
            <label><span>Name</span><input value={name} onChange={e => setName(e.target.value)} aria-label="What the token is for" /></label>
            <div className="mem-scope" role="group" aria-label="Which projects it may read">
              <label><input type="radio" name="mem-scope" checked={all} onChange={() => setAll(true)} /> Every project</label>
              <label><input type="radio" name="mem-scope" checked={!all} onChange={() => setAll(false)} /> Only these</label>
              {!all && <div className="mem-projects">{names.map(n => <label key={n}><input type="checkbox" checked={chosen.includes(n)} onChange={e => setChosen(e.target.checked ? [...chosen, n] : chosen.filter(x => x !== n))} /> {n}</label>)}{!names.length && <span className="mem-none">No projects of your own in the account yet.</span>}</div>}
            </div>
            <label><span>Lasts</span><Choose label="How long it lasts" value={days} options={[[7, '7 days'], [30, '30 days'], [90, '90 days'], [365, 'A year']] as const} set={setDays} /></label>
            <button className="btn primary" disabled={!all && !chosen.length} onClick={make}>Make a token</button>
          </div> : <div className="mem-made"><b>“{made.name}” can read {made.projects === '*' ? 'every project' : made.projects.join(', ')} until {made.expiresAt.slice(0, 10)}.</b><p>Copy it now: Ghast keeps only a fingerprint of it and can’t show it again.</p>
            <code className="mem-token">{made.token}</code><button className="btn" onClick={() => copy(made.token!)}>Copy the token</button> <button className="btn quiet" onClick={() => setMade(null)}>Make another</button></div>}
        </>}

        {configs && <>
          <Seg label="Agent" value={agent} options={AGENTS} set={setAgent} />
          <p className="mem-where">{WHERE_TO[agent]}</p>
          <pre className="mem-config" aria-label="Config to paste">{configs[agent]}</pre>
          <div className="row"><button className="btn" onClick={() => copy(configs[agent])}><Icon d={I.copy} size={13} /> Copy</button>
            <button className="btn" onClick={test}>Test: see what it sees</button></div>
        </>}

        {where === 'remote' && state.account && <>
          <h3 className="mem-sub">Tokens</h3>
          {error ? <p className="mem-none">{error}</p> : tokens ? <TokenList tokens={tokens} onPreview={seeToken} onRevoke={async t => { const r = await call<{ error?: string }>('memoryTokenRevoke', t.id); if (r?.error) toast(r.error); else { toast(`Revoked: ${t.name}`); if (made?.id === t.id) setMade(null); reload(); } }} /> : <p className="mem-none">Looking…</p>}
        </>}

        {preview && <div className="mem-preview"><div className="row"><b>{preview.title}</b><button className="btn quiet" onClick={() => setPreview(null)}>Close</button></div><pre>{preview.text}</pre></div>}
      </div>
    </Sheet>
  );
}

/** For Settings: the two ways in, and the tokens. The rest is on the Memory page. */
export function AgentAccess({ state, toast }: { state: AppState; toast: (t: string) => void }) {
  const [tokens, error, reload] = useTokens(!!state.account);
  const [connect, setConnect] = useState(false);
  const local = state.settings.agents?.local === true;
  return (
    <>
      {!onWeb && <div className="set-row" role="group" aria-label="Agents on this computer"><div><b>Agents on this computer</b><p>{local ? 'May read your archive and its design memory through Ghast’s agent server.' : 'Can’t read anything through Ghast’s agent server until this is on.'}</p></div>
        <div className="ctl"><button className={`toggle ${local ? 'on' : ''}`} role="switch" aria-checked={local} aria-label="Agents on this computer may read the archive" onClick={() => call('saveSettings', { agents: { local: !local } })}><i /></button></div></div>}
      <div className="set-row" role="group" aria-label="Memory tokens"><div><b>Memory tokens</b><p>{state.account ? 'For agents in the cloud: read-only, for the projects you chose, until they expire or are revoked.' : 'Sign in to make one. Without an account nothing leaves this computer.'}</p></div>
        <div className="ctl"><button className="btn" onClick={() => setConnect(true)}>Connect an agent</button></div></div>
      {state.account && <div className="mem-settings-tokens">{error ? <p className="mem-none">{error}</p> : tokens ? <TokenList tokens={tokens} onRevoke={async t => { const r = await call<{ error?: string }>('memoryTokenRevoke', t.id); if (r?.error) toast(r.error); else { toast(`Revoked: ${t.name}`); reload(); } }} /> : null}</div>}
      {connect && <ConnectSheet state={state} scope={null} onClose={() => { setConnect(false); reload(); }} toast={toast} />}
    </>
  );
}

void ({} as Memory);
