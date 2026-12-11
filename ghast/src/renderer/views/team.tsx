import { useEffect, useMemo, useRef, useState } from 'react';
import { ROLE_SAYS, RETENTION_CHOICES, Role, can, inviteToken } from '../../core/teams';
import { PLANS, PRICING_WORDS } from '../../core/plans';
import { AppState, ago, call, fmtDay, onWeb, teamPicture } from '../api';
import { CoverArt, CoverItem, coverItems } from '../cover';
import { useLayer } from '../dialog';
import { Choose, Icon, I, Mark, Pop, Skeleton } from '../parts';
import { Row, Sheet, Toggle } from './sheets';
import './team.css';

// Ghast for teams, in the app: the switcher in the dock, a team's page
// (its space, its memory, its people, its agents, its record, its
// settings), team spaces in the library, and sharing a project, a room or
// a direction with a team. Everything here is asked of the service through
// one door (teamCall), with the account's session: a team lives there.
//
// Nothing of the person's is in a team until they share it, and every
// share says, before it is made, exactly what the team will see.

export interface TeamRow {
  id: string; name: string; role: Role; createdAt: string; people: number; guests: number; shares: number; plan: string; retentionDays: number;
  billing: { says: string }; sso: { kind: 'oidc'; issuer: string; required: boolean; clientId?: string; domain?: string; linked: string | null } | null;
}
interface Member { handle: string; name: string; role: Role; joinedAt: string; sso?: boolean }
interface SpaceBlock { id: string; kind: string; title: string; why: string; alternatives?: string; createdAt: string; file?: string; link?: string; pivot?: boolean }
interface SpaceShare {
  id: string; what: 'project' | 'room' | 'direction'; ref: string; direction?: string; title: string; by: { handle: string; name: string }; mine: boolean; createdAt: string; available: boolean; project?: string | null;
  blocks: SpaceBlock[]; more?: number; directions: { id: string; name: string; state: string; reason: string; blocks: number }[]; decisions: { kind: string; at: string; title: string; why: string; direction: string | null }[];
}
type Answer<T> = T & { error?: string; sso?: true; notSynced?: true; limit?: true };

/** The one door to the team addresses. Answers carry `error` in words when something was refused. */
export const team = <T = any>(method: string, path: string, body?: unknown) => call<Answer<T>>('teamCall', method, path, body);

// The teams this account is in, kept once for the whole window and asked again when something changes.
let held: TeamRow[] | null = null, heldFor = '';
const listeners = new Set<() => void>();
export async function reloadTeams(handle: string) {
  const r = await team<{ teams: TeamRow[] }>('GET', '/api/teams');
  held = r?.error ? held ?? [] : r?.teams ?? []; heldFor = handle;
  listeners.forEach(f => f());
}
export function useTeams(state: AppState): TeamRow[] | null {
  const handle = state.account?.handle ?? '';
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump(n => n + 1);
    listeners.add(f);
    if (handle && heldFor !== handle) reloadTeams(handle);
    if (!handle) { held = null; heldFor = ''; }
    return () => { listeners.delete(f); };
  }, [handle]);
  return handle && heldFor === handle ? held : null;
}

const roleWord = (r: Role) => r === 'owner' ? 'Owner' : r === 'admin' ? 'Admin' : r === 'member' ? 'Member' : 'Guest';
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** The dock's switcher: just you, or one of your teams; make one, or join one with a link. */
export function TeamsPop({ state, current, onOpen, onClose, onAccount, toast }: { state: AppState; current: string | null; onOpen: (id: string | null) => void; onClose: () => void; onAccount: () => void; toast: (t: string) => void }) {
  const teams = useTeams(state);
  const [name, setName] = useState(''), [joining, setJoining] = useState(false);
  const make = async () => {
    const r = await team<{ team: TeamRow }>('POST', '/api/teams', { name });
    if (r?.error) return toast(r.error);
    setName(''); await reloadTeams(state.account!.handle); onOpen(r.team.id); toast(`Made ${r.team.name}. Nothing of yours is in it until you share it.`);
  };
  return (
    <Pop className="teams-pop" label="Teams" anchor=".dock .tile.me" onClose={onClose}>
      <span className="f-label">Where you are</span>
      <button className={`pop-row ${current ? '' : 'on'}`} aria-current={current ? undefined : 'true'} onClick={() => onOpen(null)}><Mark size={16} /><span>Just you</span><em>{PLANS.free.price}</em></button>
      {state.account ? <>
        {(teams ?? []).map(t => <button key={t.id} className={`pop-row ${current === t.id ? 'on' : ''}`} aria-current={current === t.id ? 'true' : undefined} onClick={() => onOpen(t.id)}><TeamDot name={t.name} /><span>{t.name}</span><em>{roleWord(t.role)}</em></button>)}
        <hr />
        <input className="side-new" aria-label="A new team’s name" placeholder="New team…" value={name} maxLength={60} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && name.trim()) { e.preventDefault(); make(); } }} />
        <button className="pop-row" onClick={() => setJoining(true)}><Icon d={I.link} size={14} /><span>Join with an invitation…</span></button>
        <p className="pop-note">Ghast for teams is in free preview. Nothing is charged.</p>
      </> : <>
        <p className="pop-note">A team lives in an account, so its people can reach it from anywhere.</p>
        <button className="pop-row" onClick={() => { onClose(); onAccount(); }}><Icon d={I.out} size={14} /><span>Sign in to make or join a team</span></button>
      </>}
      {joining && <JoinSheet state={state} onClose={() => setJoining(false)} onJoined={id => { setJoining(false); onOpen(id); }} toast={toast} />}
    </Pop>
  );
}

/** A team's mark: its initial on the quiet mat. A name gives no colour of its own. */
const TeamDot = ({ name }: { name: string }) => <i className="team-dot" aria-hidden>{[...name.trim()][0]?.toUpperCase() ?? ''}</i>;

/** Joining a team with the link someone sent: what it is for is said first, and nothing of yours goes with you. */
export function JoinSheet({ state, onClose, onJoined, toast, link: start = '' }: { state: AppState; onClose: () => void; onJoined: (id: string) => void; toast: (t: string) => void; link?: string }) {
  const [link, setLink] = useState(start), [peek, setPeek] = useState<{ team: { id: string; name: string }; role: Role; by: string; already: boolean } | null>(null), [error, setError] = useState('');
  const token = inviteToken(link);
  useEffect(() => {
    setPeek(null); setError('');
    if (!token) return;
    team<any>('POST', '/api/teams/peek', { token }).then(r => r?.error ? setError(r.error) : setPeek(r));
  }, [token]);
  const join = async () => {
    const r = await team<{ team: TeamRow }>('POST', '/api/teams/join', { token });
    if (r?.error) return setError(r.error);
    await reloadTeams(state.account!.handle); toast(`You are in ${r.team.name}`); onJoined(r.team.id);
  };
  return (
    <Sheet title="Join a team" onClose={onClose}>
      <p className="set-note">Paste the link you were sent. Joining shares nothing of yours: you choose what to bring in, one project, room or direction at a time, and can take it out again.</p>
      <input className="wide join-link" aria-label="The invitation link" placeholder="https://…/app/#join=ginv_…" value={link} onChange={e => setLink(e.target.value)} autoFocus spellCheck={false} />
      {link && !token && <p className="team-err">That isn’t an invitation link.</p>}
      {error && <p className="team-err" role="alert">{error}</p>}
      {peek && <div className="join-peek"><TeamDot name={peek.team.name} /><div><b>{peek.team.name}</b><span>{peek.already ? 'You are in it already.' : `@${peek.by} invited you as ${peek.role === 'guest' ? 'a guest' : `${peek.role === 'admin' ? 'an' : 'a'} ${peek.role}`}. ${ROLE_SAYS[peek.role]}`}</span></div></div>}
      <div className="row end"><button className="btn ghost" onClick={onClose}>Not now</button><button className="btn primary" disabled={!peek} onClick={() => peek?.already ? onJoined(peek.team.id) : join()}>{peek?.already ? 'Open it' : 'Join'}</button></div>
    </Sheet>
  );
}

// A team's cover is the latest four things its people brought in, asked for once per team and kept for the window.
const faces = new Map<string, CoverItem[]>(), facing = new Set<string>(), faceListeners = new Set<() => void>();
function useTeamFace(id: string): CoverItem[] | undefined {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump(n => n + 1);
    faceListeners.add(f);
    if (!faces.has(id) && !facing.has(id)) {
      facing.add(id);
      team<{ shares: SpaceShare[] }>('GET', `/api/teams/${id}/space`).then(r => {
        const blocks = (r?.shares ?? []).filter(x => x.available).flatMap(x => x.blocks).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        faces.set(id, coverItems(blocks.map(b => ({ imageFile: b.file, kind: b.kind, title: b.title })))); facing.delete(id);
        faceListeners.forEach(g => g());
      }).catch(() => { faces.set(id, []); facing.delete(id); });
    }
    return () => { faceListeners.delete(f); };
  }, [id]);
  return faces.get(id);
}

function TeamCard({ t, onOpen }: { t: TeamRow; onOpen: (id: string) => void }) {
  const items = useTeamFace(t.id) ?? [];
  return (
    <button className="chan-card cover-card team-card" onClick={() => onOpen(t.id)}>
      <CoverArt seed={t.name} files={[]} items={items} src={h => teamPicture(t.id, h)} empty="Nothing shared yet." />
      <span className="cc-body"><b>{t.name}</b><span className="cc-meta">{plural(t.people, 'person').replace('persons', 'people')} · {plural(t.shares, 'share')}</span><em>{roleWord(t.role)}</em></span>
    </button>
  );
}

/** Team spaces in the library: a cover card for each team, under the person's own projects. */
export function TeamSpaces({ state, onOpen }: { state: AppState; onOpen: (id: string) => void }) {
  const teams = useTeams(state);
  if (!state.account || !teams?.length) return null;
  return (
    <div className="team-band" role="group" aria-label="Team spaces">
      <span className="f-label">Team spaces</span>
      <p>What your teams’ people chose to bring in. Yours goes in only when you share it.</p>
      <div className="team-cards">
        {teams.map(t => <TeamCard key={t.id} t={t} onOpen={onOpen} />)}
      </div>
    </div>
  );
}

/**
 * Sharing one project, room or direction with a team: a row per team that can take it, each a switch. Turning it on
 * says first, in words, what the team will see and that it stays the person's; off takes it out at once.
 */
export function ShareToTeam({ state, what, refName, direction, title, toast, compact, bare, onShared }: {
  state: AppState; what: 'project' | 'room' | 'direction'; refName: string; direction?: string; title: string; toast: (t: string) => void; compact?: boolean;
  /** Inside the sharing sheet: the rows alone, its own heading says the rest. */
  bare?: boolean;
  /** Told the names of the teams that have it, whenever that changes, so the sheet's one sentence can say them. */
  onShared?: (names: string[]) => void;
}) {
  const teams = useTeams(state)?.filter(t => can(t.role, 'share')) ?? [];
  const [mine, setMine] = useState<Record<string, string | null>>({}), [open, setOpen] = useState(!compact), [busy, setBusy] = useState('');
  const key = `${what}|${refName}|${direction ?? ''}`;
  useEffect(() => {
    let live = true;
    if (!open) return;
    Promise.all(teams.map(async t => [t.id, ((await team<{ shares: { id: string; what: string; ref: string; direction?: string }[] }>('GET', `/api/teams/${t.id}/shares/mine`))?.shares ?? []).find(s => `${s.what}|${s.ref}|${s.direction ?? ''}` === key)?.id ?? null] as const))
      .then(pairs => { if (live) setMine(Object.fromEntries(pairs)); });
    return () => { live = false; };
  }, [teams.map(t => t.id).join(), key, open]);
  const names = teams.filter(t => mine[t.id]).map(t => t.name).join('\n');
  useEffect(() => { onShared?.(names ? names.split('\n') : []); }, [names]);
  if (!state.account || !teams.length) return null;
  const off = state.settings.sync !== true ? 'Turn on the private copy in Settings first: a team reads what you share from it.' : '';
  const flip = async (t: TeamRow, on: boolean) => {
    if (on) {
      const words = what === 'project' ? `Every block of “${title}”, with its titles, your whys, its pictures, directions and decision log`
        : what === 'room' ? `The blocks in the room “${title}”, with their titles, your whys and pictures` : `The direction “${title}”: the blocks kept on it, and the reason it was chosen or let go`;
      if (!confirm(`Share with ${t.name}?\n\n${words}. Read from your private copy as it stands, by the ${t.people === 1 ? 'one person' : `${t.people} people`} in the team${t.guests ? ' (guests only if they are given it)' : ''}, and by the team’s agents. Blocks marked never share stay out.\n\nIt stays yours: take it out whenever you like, and it leaves with you if you leave the team.`)) return;
      setBusy(t.id); const r = await team<{ id: string }>('POST', `/api/teams/${t.id}/shares`, { what, ref: refName, ...(direction ? { direction } : {}) }); setBusy('');
      if (r?.error) return toast(r.error);
      setMine(m => ({ ...m, [t.id]: r.id })); reloadTeams(state.account!.handle); toast(`Shared with ${t.name}`);
    } else {
      const id = mine[t.id]; if (!id) return;
      setBusy(t.id); const r = await team('DELETE', `/api/teams/${t.id}/shares/${id}`); setBusy('');
      if (r?.error) return toast(r.error);
      setMine(m => ({ ...m, [t.id]: null })); reloadTeams(state.account!.handle); toast(`Taken out of ${t.name}`);
    }
  };
  if (compact && !open) return <button className="btn ghost" onClick={() => setOpen(true)}>Share with a team…</button>;
  return (
    <div className={`share-teams ${compact ? 'compact' : ''}`} role="group" aria-label={`Share ${title} with a team`}>
      {!compact && !bare && <Row label="Share with a team" hint={`The team sees ${what === 'room' ? 'this room’s blocks' : 'this project, its whys, directions and decision log'}, read from your private copy. It stays yours: take it out whenever you like.`} />}
      {off && <p className="set-note">{off}</p>}
      {teams.map(t => (
        <div key={t.id} className="share-team">
          <TeamDot name={t.name} /><span><b>{t.name}</b><em>{mine[t.id] ? 'Shared. It stays yours.' : 'Not shared'}</em></span>
          <Toggle label={`Share with ${t.name}`} on={!!mine[t.id]} set={v => { if (!busy && !off) flip(t, v); }} />
        </div>
      ))}
    </div>
  );
}

const SECTIONS = [['space', 'Space'], ['memory', 'Memory'], ['people', 'People'], ['agents', 'Agents'], ['record', 'Record'], ['settings', 'Settings']] as const;
type SectionID = typeof SECTIONS[number][0];

/** A team's page: its space, memory, people, agents, record and settings, as far as the person's role lets them see. */
export function TeamPage({ state, id, onClose, onSwitch, toast }: { state: AppState; id: string; onClose: () => void; onSwitch: (id: string | null) => void; toast: (t: string) => void }) {
  const teams = useTeams(state);
  const [info, setInfo] = useState<{ team: TeamRow; me: string; members: Member[] } | null>(null);
  const [space, setSpace] = useState<SpaceShare[] | null>(null), [memory, setMemory] = useState<any>(null), [error, setError] = useState<{ text: string; sso?: boolean } | null>(null);
  const [at, setAt] = useState<SectionID>('space'), [openShare, setOpenShare] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null), main = useRef<HTMLDivElement>(null);
  useLayer(page, onClose, { blurFirst: true });
  const load = async () => {
    const t = await team<{ team: TeamRow; me: string; members: Member[] }>('GET', `/api/teams/${id}`);
    if (t?.error) { setError({ text: t.error }); setInfo(null); return; }
    setInfo(t);
    const s = await team<{ shares: SpaceShare[] }>('GET', `/api/teams/${id}/space`);
    if (s?.error) { setError({ text: s.error, sso: s.sso }); setSpace(null); setMemory(null); return; }
    setError(null); setSpace(s.shares);
    const m = await team<any>('GET', `/api/teams/${id}/memory`);
    setMemory(m?.error ? null : m);
  };
  useEffect(() => { setInfo(null); setSpace(null); setMemory(null); load(); }, [id]);
  const role = info?.team.role;
  const sections = SECTIONS.filter(([s]) => s !== 'agents' || can(role, 'tokens')).filter(([s]) => s !== 'record' || can(role, 'see-members'));
  const onScroll = () => {
    const el = main.current; if (!el) return;
    const top = el.getBoundingClientRect().top + 90;
    let now: SectionID = sections[0][0];
    for (const [s] of sections) { const sec = el.querySelector<HTMLElement>(`#team-${s}`); if (sec && sec.getBoundingClientRect().top <= top) now = s; }
    setAt(now);
  };
  const go = (s: SectionID) => { const sec = main.current?.querySelector<HTMLElement>(`#team-${s}`); sec?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); sec?.focus({ preventScroll: true }); };
  const Section = ({ s, note, children }: { s: SectionID; note?: React.ReactNode; children: React.ReactNode }) => (
    <section id={`team-${s}`} tabIndex={-1} aria-labelledby={`team-${s}-h`}>
      <h2 id={`team-${s}-h`}>{SECTIONS.find(x => x[0] === s)![1]}</h2>
      {note && <p className="set-note">{note}</p>}
      {children}
    </section>
  );
  const changed = async () => { await reloadTeams(state.account?.handle ?? ''); await load(); };
  const gone = () => { reloadTeams(state.account?.handle ?? ''); onSwitch(null); };

  return (
    <div className="settings team-page" ref={page} tabIndex={-1} role="dialog" aria-modal aria-label={info ? info.team.name : 'Team'}>
      <div className="focus-top">
        <button className="round" onClick={onClose} aria-label="Back" title="Back"><Icon d={I.back} /></button>
        <span className="where"><button onClick={onClose}>Ghast</button> / Teams</span>
        {teams && teams.length > 1 && <Choose label="Which team" value={id} options={teams.map(t => [t.id, t.name] as const)} set={v => onSwitch(v)} />}
      </div>
      <div className="set-page" ref={main} onScroll={onScroll}>
        <nav className="set-nav" aria-label="Team sections">
          {sections.map(([s, name]) => <button key={s} className={at === s ? 'on' : ''} aria-current={at === s ? 'true' : undefined} onClick={() => go(s)}>{name}</button>)}
        </nav>
        <div className="set-main">
          <header className="mem-head team-head">
            <h1>{info?.team.name ?? 'A team'}</h1>
            <p>{info ? <>{roleWord(info.team.role)} · {plural(info.team.people, 'person').replace('persons', 'people')} · {plural(info.team.shares, 'share')}. {ROLE_SAYS[info.team.role]}</> : error ? error.text : 'Opening…'}</p>
            <span className="team-plan">{PLANS.team.name} · {PLANS.team.price.toLowerCase()}</span>
          </header>
          {error && info && <div className="set-cant" role="note"><b>{error.sso ? 'Sign in with your company first' : 'This can’t be opened'}</b><p>{error.text}</p>
            {error.sso && <button className="btn primary" onClick={async () => { const r = await team<{ url: string }>('POST', `/api/teams/${id}/sso/start`); if (r?.error) toast(r.error); else { call('openExternal', r.url); toast('Sign in in the browser, then come back here'); } }}>Sign in with {info.team.sso?.issuer.replace(/^https?:\/\//, '')}</button>}</div>}
          {!info && error && <div className="set-cant" role="note"><b>No such team</b><p>You are not in it, or it was closed. Nothing of yours was in it that isn’t still yours.</p><button className="btn" onClick={gone}>Back to just you</button></div>}

          {info && Section({ s: 'space', note: 'What the team’s people chose to bring in, read from their own private copies as they stand now. Each share is its owner’s, and leaves with them.', children:
            space === null ? (error ? null : <Skeleton kind="covers" n={4} label="Opening the team’s space" />) : space.length ? <div className="space-cards">{space.map(s => <ShareCard key={s.id} s={s} team={id} open={openShare === s.id} onOpen={() => setOpenShare(openShare === s.id ? null : s.id)} canTake={s.mine || can(role, 'withdraw-any')} onTake={async () => {
              if (!confirm(s.mine ? `Take “${s.title}” out of ${info.team.name}? It stays in your archive.` : `Take @${s.by.handle}’s “${s.title}” out of ${info.team.name}? It stays theirs.`)) return;
              const r = await team('DELETE', `/api/teams/${id}/shares/${s.id}`); if (r?.error) return toast(r.error); toast('Taken out'); changed();
            }} />)}</div>
              : <div className="team-empty"><p className="mem-none">Nothing has been shared yet.</p>{can(role, 'share') && <p className="quiet small">Share a project from its sheet, a room from its page, or a direction from Decisions. Only what you choose comes in.</p>}</div> })}

          {info && Section({ s: 'memory', note: <>The team’s design memory: merged from what was shared, every claim citing whose block and words it came from. Agents read it with a team token{can(role, 'tokens') ? ', made under Agents' : ', made by an admin'}.</>, children: <TeamMemory m={memory} /> })}

          {info && Section({ s: 'people', note: can(role, 'see-members') ? 'Who is in the team, and what each can do. Guests see only what they are given.' : 'As a guest you see what you were invited to. The team’s list of people is for its members.', children: <People info={info} space={space ?? []} toast={toast} changed={changed} gone={gone} /> })}

          {info && can(role, 'tokens') && Section({ s: 'agents', note: 'Agents read the team’s memory with a team token: scoped to this team, and to the projects you name, revocable, every read written down under Record.', children: <TeamTokens state={state} id={id} projects={memory?.projects ?? []} toast={toast} /> })}

          {info && can(role, 'see-members') && Section({ s: 'record', note: can(role, 'audit') ? `Every read of the team’s memory and space, by its people and its agents, and what was done in the team. Kept ${info.team.retentionDays ? `for ${info.team.retentionDays} days` : 'for as long as the team exists'}.` : 'The reads that cited your blocks: who, when, what. The whole record is for the owner and admins.', children: <Record id={id} audit={can(role, 'audit')} /> })}

          {info && Section({ s: 'settings', children: <TeamSettings info={info} base={onWeb ? location.origin : state.account?.url ?? ''} toast={toast} changed={changed} gone={gone} /> })}
          <p className="set-foot"><Mark size={12} /> {PRICING_WORDS.teams}</p>
        </div>
      </div>
    </div>
  );
}

function ShareCard({ s, team: tid, open, onOpen, canTake, onTake }: { s: SpaceShare; team: string; open: boolean; onOpen: () => void; canTake: boolean; onTake: () => void }) {
  const [all, setAll] = useState(false);
  const log = all ? s.decisions.slice().reverse() : s.decisions.slice().reverse().slice(0, 6), blocks = all ? s.blocks : s.blocks.slice(0, 18);
  const pics = s.blocks.filter(b => b.file).map(b => b.file!);
  const src = (h: string) => teamPicture(tid, h);
  return (
    <article className={`space-card ${open ? 'open' : ''} ${s.available ? '' : 'gone'}`}>
      <button className="chan-card cover-card" aria-expanded={open} onClick={onOpen}>
        <CoverArt seed={s.title} files={pics.slice(0, 4)} items={coverItems(s.blocks.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(b => ({ imageFile: b.file, kind: b.kind, title: b.title })))} src={src} empty="" />
        <span className="cc-body"><b>{s.title}</b><span className="cc-meta">{s.what === 'project' ? 'A project' : s.what === 'room' ? 'A room' : 'A direction'} · @{s.by.handle}{s.mine ? ' (you)' : ''}</span>
          <em>{s.available ? `${plural(s.blocks.length + (s.more ?? 0), 'block')} · ${s.blocks.filter(b => b.why).length} with a why` : 'No longer in its owner’s private copy'}</em></span>
      </button>
      {open && <div className="space-detail">
        {s.directions.length > 0 && <div className="space-dirs">{s.directions.map(d => <span key={d.id} className={`dir-chip ${d.state}`}><b>{d.name}</b><i>{d.state === 'merged' ? 'Chosen' : d.state === 'abandoned' ? 'Dead end' : 'Open'}</i></span>)}</div>}
        {s.decisions.length > 0 && <ol className="space-log" aria-label="Decision log">{log.map((d, i) => <li key={i} className={d.kind}><span className="mem-date">{d.at.slice(0, 10)} · {d.kind === 'merged' ? 'Chosen' : d.kind === 'abandoned' ? 'Dead end' : d.kind === 'opened' ? 'Direction' : 'Decided'}</span><b>{d.title}</b>{d.why && <p className="said">{d.why}</p>}</li>)}</ol>}
        <ul className="space-blocks">{blocks.map(b => (
          <li key={b.id}>
            {b.file ? <img src={src(b.file)} alt="" loading="lazy" decoding="async" /> : <span className={`space-word ${b.kind}`}>{b.kind === 'note' ? 'Note' : b.kind === 'decision' ? 'Decision' : b.kind === 'link' ? 'Link' : b.kind === 'commit' ? 'Commit' : 'Block'}</span>}
            <b>{b.title || 'Untitled'}</b>
            {b.why && <p className="said">{b.why}</p>}
            <span className="mem-date">{fmtDay(b.createdAt)} · @{s.by.handle}</span>
          </li>))}</ul>
        {!all && (s.blocks.length > blocks.length || s.decisions.length > log.length) && <button className="btn quiet" onClick={() => setAll(true)}>Show all {plural(s.blocks.length, 'block')} and {plural(s.decisions.length, 'decision')}</button>}
        {all && !!s.more && <p className="quiet small">And {s.more} more, older.</p>}
        {canTake && <button className="btn quiet danger" onClick={onTake}>{s.mine ? 'Take it out of the team' : 'Take it out'}</button>}
      </div>}
    </article>
  );
}

function TeamMemory({ m }: { m: any }) {
  if (!m) return <p className="mem-none">Nothing to learn from yet. It comes from what is shared.</p>;
  const by = (id: string) => m.owners?.[id] ? `@${m.owners[id]}` : '';
  const cite = (c: any) => <li key={c.id}><span className="mem-date">{c.at}</span><span className="mem-ct">{c.title} · {by(c.id) || c.project}</span>{c.words && <span className="said">{c.words}</span>}</li>;
  return <>
    {m.memory.principles.length ? <ol className="mem-principles">{m.memory.principles.slice(0, 12).map((p: any) => (
      <li key={p.key} className="mem-p"><div className="mem-p-head"><p className="ghast">{p.text}</p></div><span className="mem-basis">{p.basis}</span><ul className="mem-cites team-cites">{p.cites.slice(0, 3).map(cite)}</ul></li>))}</ol>
      : <p className="mem-none">No principles yet. They come from the reasons in what is shared.</p>}
    {m.memory.decisions.length > 0 && <><h3 className="team-h3">Decisions</h3><ul className="mem-rows">{m.memory.decisions.slice().reverse().slice(0, 12).map((d: any) => (
      <li key={d.cite.id}><span className="mem-date">{d.cite.at}</span><div><b className="mem-title">{d.title}</b><span className="mem-kind">{by(d.cite.id)} · {d.cite.project}</span>{d.why && <p className="said">{d.why}</p>}</div><span /></li>))}</ul></>}
    {m.memory.rejected.length > 0 && <><h3 className="team-h3">Dead ends</h3><ul className="mem-rows">{m.memory.rejected.slice().reverse().slice(0, 12).map((r: any, i: number) => (
      <li key={r.cite.id + i}><span className="mem-date">{r.cite.at}</span><div><span className="mem-kind">{r.how === 'considered' ? 'Considered, not chosen' : 'Dropped'} · {by(r.cite.id)}</span><b className="mem-title">{r.what}</b>{r.why && r.why !== r.what && <p className="said quiet">{r.why}</p>}</div><span /></li>))}</ul></>}
  </>;
}

function People({ info, space, toast, changed, gone }: { info: { team: TeamRow; me: string; members: Member[] }; space: SpaceShare[]; toast: (t: string) => void; changed: () => void; gone: () => void }) {
  const role = info.team.role, tid = info.team.id;
  const [invRole, setInvRole] = useState<Role>('member'), [email, setEmail] = useState(''), [made, setMade] = useState<{ link: string; mail?: string } | null>(null), [guestOf, setGuestOf] = useState<string[]>([]);
  const [invites, setInvites] = useState<any[]>([]);
  const loadInvites = () => { if (can(role, 'invite')) team<{ invites: any[] }>('GET', `/api/teams/${tid}/invites`).then(r => setInvites(r?.invites?.filter(i => i.live) ?? [])); };
  useEffect(loadInvites, [tid, role]);
  const setRole = async (m: Member, to: Role) => { const r = await team('PATCH', `/api/teams/${tid}/members/${m.handle}`, { role: to }); toast(r?.error ?? `@${m.handle} is ${to === 'admin' ? 'an admin' : `a ${to}`} now`); changed(); };
  const remove = async (m: Member) => {
    const self = m.handle === info.me;
    if (!confirm(self ? `Leave ${info.team.name}?\n\nWhat you shared leaves with you. Your own archive is untouched.` : `Remove @${m.handle} from ${info.team.name}?\n\nThey lose access at once, and what they shared leaves with them: it is theirs.`)) return;
    const r = await team('DELETE', `/api/teams/${tid}/members/${m.handle}`);
    if (r?.error) return toast(r.error);
    toast(self ? `You left ${info.team.name}` : `@${m.handle} is out of the team`);
    if (self) gone(); else changed();
  };
  const invite = async () => {
    const r = await team<{ link: string; mail?: string }>('POST', `/api/teams/${tid}/invites`, { role: invRole, ...(email.trim() ? { email: email.trim() } : {}), ...(invRole === 'guest' ? { shares: guestOf } : {}) });
    if (r?.error) return toast(r.error);
    setMade({ link: r.link, mail: r.mail }); setEmail(''); loadInvites();
    if (!r.mail || r.mail !== 'sent') { call('copy', r.link); toast('The link is copied. It works once, for two weeks.'); } else toast('Sent. The link works once, for two weeks.');
  };
  const roles = (m: Member): Role[] => (role === 'owner' ? ['admin', 'member', 'guest'] : ['member', 'guest']).filter(r => r !== m.role) as Role[];
  const manages = (m: Member) => m.handle !== info.me && m.role !== 'owner' && (role === 'owner' || (role === 'admin' && (m.role === 'member' || m.role === 'guest')));
  return <>
    <ul className="team-people">
      {info.members.map(m => (
        <li key={m.handle}>
          <span className="tp-who"><b>{m.name}</b><em>@{m.handle}{m.handle === info.me ? ' · you' : ''}</em></span>
          <span className={`tp-role ${m.role}`}>{roleWord(m.role)}</span>
          {m.sso !== undefined && info.team.sso && <span className="tp-sso" title="Linked to the company’s sign-in">{m.sso ? 'Signed in with SSO' : 'Not linked'}</span>}
          <span className="tp-acts">
            {manages(m) && <Choose label={`Role of @${m.handle}`} title="Role" value={m.role} options={roles(m).map(r => [r, `Make ${r === 'admin' ? 'an admin' : `a ${r}`}`] as const)} set={to => setRole(m, to)} />}
            {(manages(m) || (m.handle === info.me && role !== 'owner')) && <button className="btn quiet danger" onClick={() => remove(m)}>{m.handle === info.me ? 'Leave' : 'Remove'}</button>}
          </span>
        </li>))}
    </ul>
    {can(role, 'invite') && <div className="team-invite">
      <h3 className="team-h3">Invite someone</h3>
      <div className="ti-row">
        <Choose label="Invite as" value={invRole} options={(role === 'owner' ? ['admin', 'member', 'guest'] : ['member', 'guest']).map(r => [r as Role, roleWord(r as Role)] as const)} set={setInvRole} />
        <input aria-label="Their email address, or leave it empty for a link" placeholder="Their email, or leave empty for a link" value={email} onChange={e => setEmail(e.target.value)} type="email" />
        <button className="btn primary" disabled={invRole === 'guest' && !guestOf.length} onClick={invite}>{email.trim() ? 'Invite' : 'Make a link'}</button>
      </div>
      <p className="set-note">{ROLE_SAYS[invRole]}{email.trim() ? ' An invitation to an address opens only for an account with that address.' : ' A link works once, for two weeks.'}</p>
      {invRole === 'guest' && <div className="ti-guest" role="group" aria-label="What the guest may see">{space.length ? space.map(s => <label key={s.id}><input type="checkbox" checked={guestOf.includes(s.id)} onChange={e => setGuestOf(g => e.target.checked ? [...g, s.id] : g.filter(x => x !== s.id))} /> {s.title} <em>@{s.by.handle}</em></label>) : <p className="mem-none">Share something first: a guest is invited to what is in the team.</p>}</div>}
      {made && <div className="ti-made"><span className="path">{made.link}</span><button className="btn quiet" onClick={() => { call('copy', made.link); toast('Copied'); }}>Copy</button>{made.mail === 'off' && <em>This service sends no email: send the link yourself.</em>}</div>}
      {invites.length > 0 && <ul className="mem-rows">{invites.map(i => <li key={i.id}><span className="mem-date">{fmtDay(i.createdAt)}</span><div><b>{i.email ?? 'By link'}</b><span className="mem-kind">{roleWord(i.role)} · until {fmtDay(i.expiresAt)} · {i.uses} of {i.most} used</span></div><button className="btn quiet" onClick={async () => { await team('DELETE', `/api/teams/${tid}/invites/${i.id}`); loadInvites(); toast('Revoked'); }}>Revoke</button></li>)}</ul>}
    </div>}
  </>;
}

function TeamTokens({ state, id, projects, toast }: { state: AppState; id: string; projects: string[]; toast: (t: string) => void }) {
  const [tokens, setTokens] = useState<any[]>([]), [name, setName] = useState(''), [scope, setScope] = useState('*'), [made, setMade] = useState<string | null>(null);
  const load = () => team<{ tokens: any[] }>('GET', `/api/teams/${id}/tokens`).then(r => setTokens(r?.tokens ?? []));
  useEffect(() => { load(); }, [id]);
  const make = async () => {
    const r = await team<{ token: string }>('POST', `/api/teams/${id}/tokens`, { name: name.trim() || 'An agent', projects: scope === '*' ? '*' : [scope], days: 90 });
    if (r?.error) return toast(r.error);
    setMade(r.token); setName(''); load();
  };
  const sh = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;
  const cfg = made && state.account ? (() => {
    const url = `${state.account.url.replace(/\/+$/, '')}/api/memory/mcp`, auth = `Bearer ${made}`;
    return {
      claudeCode: `claude mcp add --transport http ghast-memory ${sh(url)} --header ${sh(`Authorization: ${auth}`)}`,
      cursor: JSON.stringify({ mcpServers: { 'ghast-memory': { url, headers: { Authorization: auth } } } }, null, 2),
    };
  })() : null;
  return <>
    <div className="ti-row">
      <input aria-label="Which agent it is for" placeholder="Which agent, e.g. Cursor" value={name} onChange={e => setName(e.target.value)} />
      <Choose label="What it may read" value={scope} options={[['*', 'Everything shared'] as const, ...projects.map(p => [p, p] as const)]} set={setScope} />
      <button className="btn primary" onClick={make}>Make a token</button>
    </div>
    {made && cfg && <div className="ti-made token"><p className="set-note">Shown this once. It lasts ninety days and can be revoked here.</p><pre className="path">{cfg.claudeCode}</pre><button className="btn quiet" onClick={() => { call('copy', cfg.claudeCode); toast('Copied'); }}>Copy for Claude Code</button><button className="btn quiet" onClick={() => { call('copy', cfg.cursor); toast('Copied'); }}>Copy for Cursor</button></div>}
    {tokens.length > 0 ? <ul className="mem-rows">{tokens.map(t => <li key={t.id}><span className="mem-date">{fmtDay(t.createdAt)}</span><div><b>{t.name}</b><span className="mem-kind">{t.projects === '*' ? 'Everything shared' : t.projects.join(', ')} · {t.live ? `until ${fmtDay(t.expiresAt)}` : t.revokedAt ? 'Revoked' : 'Expired'}{t.lastUsedAt ? ` · read ${ago(t.lastUsedAt)}` : ''}</span></div>{t.live ? <button className="btn quiet danger" onClick={async () => { await team('DELETE', `/api/teams/${id}/tokens/${t.id}`); load(); toast('Revoked. The next read with it is refused.'); }}>Revoke</button> : <span />}</li>)}</ul>
      : <p className="mem-none">No agent reads the team’s memory yet.</p>}
  </>;
}

function Record({ id, audit }: { id: string; audit: boolean }) {
  const [reads, setReads] = useState<any[] | null>(null), [events, setEvents] = useState<any[]>([]);
  useEffect(() => {
    team<{ reads: any[] }>('GET', `/api/teams/${id}/log?limit=40`).then(r => setReads(r?.reads ?? []));
    if (audit) team<{ events: any[] }>('GET', `/api/teams/${id}/audit?limit=40`).then(r => setEvents(r?.events ?? []));
  }, [id, audit]);
  return <>
    {reads === null ? <p className="mem-none">Opening…</p> : reads.length ? <ul className="mem-rows">{reads.map((r, i) => <li key={i}><span className="mem-date">{ago(r.at)}</span><div><b>{r.who}</b><span className="mem-kind">{r.agent ? 'Agent' : 'Person'} · {r.what}{r.project ? ` · ${r.project}` : ''}{r.status !== 200 ? ' · refused' : ''}{r.ids.length ? ` · ${plural(r.ids.length, 'block')} cited` : ''}{r.owners.length ? ` · of ${r.owners.map((o: string) => `@${o}`).join(', ')}` : ''}</span></div><span /></li>)}</ul>
      : <p className="mem-none">Nothing has been read yet.</p>}
    {audit && events.length > 0 && <><h3 className="team-h3">What was done</h3><ul className="mem-rows">{events.map((e, i) => <li key={i}><span className="mem-date">{ago(e.at)}</span><div><b>@{e.actor} {e.action}</b>{e.detail && <span className="mem-kind">{e.detail}</span>}</div><span /></li>)}</ul></>}
  </>;
}

function TeamSettings({ info, base, toast, changed, gone }: { info: { team: TeamRow; me: string; members: Member[] }; base: string; toast: (t: string) => void; changed: () => void; gone: () => void }) {
  const t = info.team, tid = t.id, role = t.role;
  const [name, setName] = useState(t.name), [to, setTo] = useState(''), [sso, setSSO] = useState({ issuer: t.sso?.issuer ?? '', clientId: t.sso?.clientId ?? '', domain: t.sso?.domain ?? '', required: !!t.sso?.required });
  useEffect(() => setName(t.name), [t.name]);
  const patch = async (p: Record<string, unknown>, said: string) => { const r = await team('PATCH', `/api/teams/${tid}`, p); toast(r?.error ?? said); changed(); };
  const heirs = info.members.filter(m => m.handle !== info.me && (m.role === 'admin' || m.role === 'member'));
  const signOn = async () => { const r = await team<{ url: string }>('POST', `/api/teams/${tid}/sso/start`); if (r?.error) return toast(r.error); call('openExternal', r.url); toast('Sign in in the browser, then come back'); };
  return <>
    <Row label="Plan" hint={<>{PLANS.team.name}: {t.billing.says} {PLANS.free.name} for you alone stays {PLANS.free.price.toLowerCase()}.</>}><span className="team-plan-chip">Free preview</span></Row>
    {can(role, 'settings') && <Row label="Name" hint="What the team is called, for its people. Never put in an email.">
      <input className="wide" aria-label="The team’s name" value={name} maxLength={60} onChange={e => setName(e.target.value)} onBlur={() => name.trim() && name.trim() !== t.name && patch({ name }, 'Renamed')} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
    </Row>}
    {can(role, 'settings') && <Row label="Keep the record" hint="How long reads of the team’s memory, and what was done in the team, are kept. Older lines are deleted.">
      <Choose label="Keep the record" value={t.retentionDays} options={RETENTION_CHOICES.map(d => [d, d === 0 ? 'For as long as the team exists' : d >= 365 ? `${d / 365 | 0} year${d >= 730 ? 's' : ''}` : `${d} days`] as const)} set={d => patch({ retentionDays: d }, 'Saved')} />
    </Row>}
    {can(role, 'sso') ? <>
      <Row label="Single sign-on" hint={<>OpenID Connect, as a public client with PKCE. Give your identity provider this address to send people back to: <span className="path">{`${base}/sso/callback`}</span>{t.sso ? ' Required: nobody but the owner opens the team without signing in with it every thirty days.' : ''} SAML isn’t built.</>}>
        {t.sso && <button className="btn quiet" onClick={async () => { const r = await team('DELETE', `/api/teams/${tid}/sso`); toast(r?.error ?? 'Single sign-on is off'); changed(); }}>Turn off</button>}
      </Row>
      <div className="team-sso">
        <input aria-label="Issuer" placeholder="Issuer, https://…" value={sso.issuer} onChange={e => setSSO({ ...sso, issuer: e.target.value })} spellCheck={false} />
        <input aria-label="Client ID" placeholder="Client ID" value={sso.clientId} onChange={e => setSSO({ ...sso, clientId: e.target.value })} spellCheck={false} />
        <input aria-label="Email domain" placeholder="Only this domain (optional)" value={sso.domain} onChange={e => setSSO({ ...sso, domain: e.target.value })} spellCheck={false} />
        <label className="ts-req"><Toggle label="Require it" on={sso.required} set={v => setSSO({ ...sso, required: v })} /> Require it</label>
        <button className="btn" disabled={!sso.issuer || !sso.clientId} onClick={async () => { const r = await team('PUT', `/api/teams/${tid}/sso`, { kind: 'oidc', ...sso }); toast(r?.error ?? 'Saved. People are asked to sign in with it.'); changed(); }}>Save</button>
      </div>
    </> : t.sso ? <Row label="Single sign-on" hint={t.sso.linked ? `Linked ${fmtDay(t.sso.linked)}.` : 'Not linked yet.'}><button className="btn" onClick={signOn}>Sign in with it</button></Row> : null}
    {can(role, 'transfer') && <Row label="Hand the team on" hint="Someone else runs it; you stay as an admin.">
      <Choose label="To whom" title={to ? `@${to}` : 'Choose someone'} value={to} options={heirs.map(m => [m.handle, `@${m.handle}`] as const)} set={setTo} />
      <button className="btn" disabled={!to} onClick={async () => { if (!confirm(`Hand ${t.name} to @${to}? They run it from now on, and you stay as an admin.`)) return; const r = await team('POST', `/api/teams/${tid}/transfer`, { handle: to }); toast(r?.error ?? `@${to} runs the team now`); setTo(''); changed(); }}>Hand on</button>
    </Row>}
    {role !== 'owner' && <Row label="Leave the team" hint="What you shared leaves with you. Your own archive is untouched."><button className="btn danger" onClick={async () => { if (!confirm(`Leave ${t.name}?`)) return; const r = await team('DELETE', `/api/teams/${tid}/members/${info.me}`); if (r?.error) return toast(r.error); toast(`You left ${t.name}`); gone(); }}>Leave</button></Row>}
    {can(role, 'delete') && <Row label="Close the team" hint="Its people lose access and its record is deleted. What each person shared stays in their own archive."><button className="btn danger" onClick={async () => {
      const typed = prompt(`Type the team’s name, ${t.name}, to close it.`); if (typed === null) return;
      const r = await team('DELETE', `/api/teams/${tid}`, { confirm: typed }); if (r?.error) return toast(r.error); toast(`${t.name} is closed`); gone();
    }}>Close…</button></Row>}
  </>;
}

/** Settings' Teams section: the teams this account is in, what they cost (nothing, in preview), and a way to make one. */
export function TeamsRows({ state, onTeam, toast }: { state: AppState; onTeam: (id: string) => void; toast: (t: string) => void }) {
  const teams = useTeams(state);
  const [name, setName] = useState('');
  const sorted = useMemo(() => teams ?? [], [teams]);
  if (!state.account) return <Row label="Not signed in" hint="A team lives in an account. You on your own need none of this: Ghast is free, forever, for every individual." />;
  return <>
    <Row label="You" hint={PRICING_WORDS.free}><span className="team-plan-chip">{PLANS.free.price}</span></Row>
    {sorted.map(t => <Row key={t.id} label={t.name} hint={`${roleWord(t.role)} · ${plural(t.people, 'person').replace('persons', 'people')} · ${plural(t.shares, 'share')}. In free preview.`}><button className="btn" onClick={() => onTeam(t.id)}>Open</button></Row>)}
    <Row label="Make a team" hint={PRICING_WORDS.teams}>
      <input className="wide" aria-label="A new team’s name" placeholder="Its name" value={name} maxLength={60} onChange={e => setName(e.target.value)} />
      <button className="btn" disabled={!name.trim()} onClick={async () => { const r = await team<{ team: TeamRow }>('POST', '/api/teams', { name }); if (r?.error) return toast(r.error); setName(''); await reloadTeams(state.account!.handle); onTeam(r.team.id); }}>Make</button>
    </Row>
  </>;
}
