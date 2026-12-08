import { useEffect, useMemo, useRef, useState } from 'react';
import { projectStats, throughlines } from '../../core/sense';
import { Entry, ProjectMeta, RoomKind, byTime, displayTitle, isAutomatic, own } from '../../core/types';
import { ROOM_KINDS, Room, STARTER_ROOMS, addRoom, kindOf, roomEntries, roomFace } from '../../core/rooms';
import { AppState, call, fmtDay, media, onWeb } from '../api';
import { useLayer, useLeave, useScrim } from '../dialog';
import { Block, Empty, Icon, I, Thumb, press } from '../parts';
import { CoverArt, coverItems } from '../cover';
import { BlockList, ViewOptions, applyView } from './blocks';
import { People, Where } from './people';
import { Seasons } from './seasons';
import { ShareToTeam, TeamSpaces } from './team';

export type LibView = 'projects' | 'rooms' | 'people' | 'blocks' | 'lines' | 'standards' | 'seasons';

/** A room as a cover on the shelf. */
function roomCard(r: Room, entries: Entry[], open: () => void) {
  const list = roomEntries(r, entries), face = roomFace(r, entries);
  // Its latest four at their shapes: the pictures where it has any, otherwise its words.
  const items = coverItems(face.length ? face : [...list].reverse());
  return (
    <div className="chan" key={r.id}>
      <button className="chan-card cover-card room-card" data-drop={`room:${r.id}`} onClick={open}>
        <CoverArt seed={r.title} files={face.map(e => e.imageFile!).filter(Boolean)} items={items} theme={r.look} empty="Nothing yet. Connect something to it." />
        <span className="cc-body">
          <b className="cc-name">{r.title}{r.pub && <span className="pub">{r.pub.how === 'link' ? 'By link' : 'Public'}</span>}</b>
          <span className="cc-meta">{ROOM_KINDS.find(k => k.id === kindOf(r))!.name} · {list.length} block{list.length === 1 ? '' : 's'}</span>
          {!list.length && r.note && <span className="cc-note">{r.note}</span>}
        </span>
      </button>
    </div>
  );
}

/**
 * The library: every project at once. Projects read as channels, each
 * with its latest blocks beside it; Everything is one grid across all of
 * them; Throughlines is what keeps coming back.
 */
export function Home({ state, where, go, onAccount, frame, view, setView, rooms, saveRooms, room, setRoom, toast, entries, projects, query, opts, onProject, onOpen, onMenu, onRemoveExamples, onTeam }: {
  state: AppState; where: Where; go: (w: Where) => void; onAccount: () => void; frame?: import('../../core/frame').FrameStyle;
  view: LibView; setView: (v: LibView) => void; rooms: Room[]; saveRooms: (r: Room[]) => void; room: string | null; setRoom: (id: string | null) => void; toast: (t: string) => void; entries: Entry[]; projects: ProjectMeta[]; query: string; opts: ViewOptions;
  onProject: (name: string) => void; onOpen: (id: string, e?: React.MouseEvent) => void; onMenu: (id: string, e: React.MouseEvent) => void; onRemoveExamples: () => void;
  /** Opens a team's page, from its card among the team spaces. */
  onTeam?: (id: string) => void;
}) {
  const names = projects.filter(p => !p.archived).map(p => p.name);
  // The shipped examples are shown, marked, and never counted: every figure and every throughline here is the person's own work.
  const mine = useMemo(() => own(entries), [entries]);
  const examples = useMemo(() => new Set(projects.filter(p => p.example).map(p => p.name)), [projects]);
  const shippedCount = entries.length - mine.length;
  const { stats } = useMemo(() => projectStats(entries, names), [entries, names.join('|')]);
  const { stats: lanes, start, weekCount } = useMemo(() => projectStats(mine, names), [mine, names.join('|')]);
  const lines = useMemo(() => throughlines(mine), [mine]);
  const [term, setTerm] = useState<string | null>(null);
  const active = lines.find(l => l.term === term) ?? null;
  const live = lanes.filter(s => s.count);
  const whys = mine.filter(e => e.rationale.trim()).length;
  const maxWeek = live.reduce((m, s) => s.weeks.reduce((a: number, n: number) => Math.max(a, n), m), 1);
  const months = useMemo(() => {
    const out: { label: string; at: number }[] = [];
    const d = new Date(start); d.setDate(1); d.setHours(0, 0, 0, 0);
    const end = start + weekCount * 7 * 86400_000;
    for (d.setMonth(d.getMonth() + 1); d.getTime() < end; d.setMonth(d.getMonth() + 1)) out.push({ label: d.toLocaleDateString(undefined, { month: 'short' }), at: (d.getTime() - start) / (end - start) });
    return out;
  }, [start, weekCount]);

  const recent = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of [...entries].sort(byTime).reverse()) { if (isAutomatic(e)) continue; const l = m.get(e.project) ?? []; if (l.length < 4) { l.push(e); m.set(e.project, l); } }
    return m;
  }, [entries]);
  const covers = useMemo(() => new Map(projects.filter(p => p.cover?.file).map(p => [p.name, p.cover!.file])), [projects]);
  const all = useMemo(() => view === 'blocks' ? applyView(entries, opts, query) : [], [entries, opts, query, view]);
  const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
  const looks = useMemo(() => new Map(projects.map(p => [p.name, p.look])), [projects]);
  // Every project is a cover: its latest four captures at their real shapes, its name under it (pick 1).
  const chan = (s: typeof stats[number]) => (
    <div className="chan" key={s.name}>
      <button className={`chan-card cover-card ${examples.has(s.name) ? 'ex' : ''}`} data-drop={`project:${s.name}`} onClick={() => onProject(s.name)}>
        <CoverArt seed={s.name} files={(recent.get(s.name) ?? []).filter(e => e.imageFile).map(e => e.imageFile!)} items={coverItems(recent.get(s.name) ?? [])} theme={looks.get(s.name)} picture={covers.get(s.name)} empty="Nothing yet. Drop something in." />
        <span className="cc-body">
          <b className="cc-name">{s.name}{examples.has(s.name) && <span className="ex-tag">Example</span>}</b>
          {s.count > 0 && <span className="cc-meta">{`${plural(s.count, 'block')} · ${s.whys} with a why`}</span>}
          {s.count > 0 && <span className="cc-when">{fmtDay(s.from!) === fmtDay(s.to!) ? fmtDay(s.from!) : `${fmtDay(s.from!)} – ${fmtDay(s.to!)}`}</span>}
          {!!s.themes.length && <em>{s.themes.slice(0, 3).join(' · ')}</em>}
        </span>
      </button>
    </div>
  );
  const yours = stats.filter(s => !examples.has(s.name)), shipped = stats.filter(s => examples.has(s.name));

  return (
    <div className="home">
      {/* A shelf, not a dashboard: what it is and how much is on it, and what keeps coming back, said once, when there is any. */}
      {view === 'projects' && <header className="shelf-head">
        <h2 className="greet">Library <span>{yours.length || rooms.length ? `${plural(live.length || yours.length, 'project')}${rooms.length ? `, ${plural(rooms.length, 'room')}` : ''}` : 'Nothing of yours yet'}</span></h2>
        {lines.length > 0 && <button className="pull" onClick={() => { setTerm(lines[0].term); setView('lines'); }}>
          <span className="pull-k">Keeps coming back</span>
          <span className="pull-q">“{lines[0].term}”</span>
          <span className="pull-m">in {lines[0].projects.length} of your projects{lines.length > 1 ? `, with ${lines.slice(1, 3).map(l => l.term).join(' and ')}` : ''}</span>
        </button>}
      </header>}

      {view === 'projects' && (
        <section className="chans">
          {yours.map(s => chan(s))}
          {onTeam && <TeamSpaces state={state} onOpen={onTeam} />}
          {shipped.length > 0 && <div className="ex-band" role="group" aria-label="Example projects">
            <span className="f-label">Examples</span>
            <p>To look around in. Not your work, and never counted.</p>
            <button className="btn" onClick={onRemoveExamples}>Remove the examples</button>
          </div>}
          {shipped.map(s => chan(s))}
        </section>
      )}
      {view === 'projects' && rooms.length > 0 && <>
        <h3 className="shelf-h">Rooms <button className="link" onClick={() => setView('rooms')}>All rooms</button></h3>
        <section className="chans rooms-row">{rooms.slice(0, 6).map(r => roomCard(r, entries, () => { setRoom(r.id); setView('rooms'); }))}</section>
      </>}

      {view === 'people' && <section className="people"><People state={state} where={where} go={go} rooms={rooms} onAccount={onAccount} onOpen={id => onOpen(id)} toast={toast} /></section>}
      {view === 'rooms' && <Rooms state={state} account={state.account} onAccount={onAccount} rooms={rooms} save={saveRooms} open={room} setOpen={setRoom} entries={entries} opts={opts} onOpen={onOpen} onMenu={onMenu} toast={toast} />}

      {view === 'blocks' && (all.length ? <BlockList list={all} view={opts} onOpen={onOpen} onMenu={onMenu} />
        : <Empty title="Nothing matches"><p className="quiet">Try fewer words, or change what the view shows.</p></Empty>)}

      {view === 'seasons' && <Seasons entries={mine} frame={frame} onOpen={id => onOpen(id)} toast={toast} />}

      {view === 'lines' && <>
      {live.length > 0 && (
        <section className="lanes">
          <h3>When the work happened</h3>
          <div className="lane-axis">{months.map(m => <span key={m.at} style={{ left: `${m.at * 100}%` }}>{m.label}</span>)}</div>
          {live.map(s => (
            <div className="lane" key={s.name} {...press(() => onProject(s.name), `Open ${s.name}`)}>
              <span className="l-name">{s.name}</span>
              <div className="l-track">{s.weeks.map((n, i) => <i key={i} style={{ opacity: n ? 0.18 + 0.82 * (n / maxWeek) : 0.05, height: n ? `${30 + 70 * (n / maxWeek)}%` : '8%' }} title={n ? `${n} captures` : undefined} />)}</div>
            </div>
          ))}
        </section>
      )}

      <section className="lines">
        <h3>Throughlines</h3>
        {lines.length ? <>
          <p className="quiet">Themes and words that come back in more than one of your projects. Read from your own titles and reasons only.</p>
          <div className="line-chips">
            {lines.map(l => <button key={l.kind + l.term} className={`chip ${term === l.term ? 'on' : ''} ${l.kind}`} onClick={() => setTerm(term === l.term ? null : l.term)}>{l.term}<span>{l.projects.length} projects · {l.entries.length}</span></button>)}
          </div>
          {active && (
            <div className="line-detail">
              {active.projects.map(p => (
                <div className="line-row" key={p}>
                  <span className="l-name">{p}</span>
                  <div className="table">{active.entries.filter(e => e.project === p).slice(0, 12).map(e => <Thumb key={e.id} entry={e} height={96} caption why onClick={ev => onOpen(e.id, ev)} />)}</div>
                </div>
              ))}
            </div>
          )}
        </> : <p className="quiet">Once two of your projects share a theme or a turn of phrase, it shows up here.{shippedCount ? ' The example projects are left out: they are not your work.' : ''}</p>}
      </section>
      </>}
    </div>
  );
}

/**
 * Rooms: what you keep for good, whatever project it came from. Brand
 * guidelines, the context every agent should have, references. A room
 * can be copied as context or published as a page.
 */
function Rooms({ account, onAccount, rooms, save, open, setOpen, entries, opts, onOpen, onMenu, toast, state }: {
  /** For sharing a room with a team. */
  state?: AppState;
  account: AppState['account']; onAccount: () => void; rooms: Room[]; save: (r: Room[]) => void; open: string | null; setOpen: (id: string | null) => void; entries: Entry[]; opts: ViewOptions;
  onOpen: (id: string, e?: React.MouseEvent) => void; onMenu: (id: string, e: React.MouseEvent) => void; toast: (t: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [showing, setShowing] = useState(false);
  const [roomPop, setRoomPop] = useState<'share' | 'agents' | 'more' | null>(null);
  useEffect(() => { setRoomPop(null); }, [open]);
  // A menu goes with Escape or a press anywhere outside the row it came from; nothing is laid over the page to catch that press.
  useEffect(() => { if (!roomPop) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setRoomPop(null); }, p = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.('.room-acts')) setRoomPop(null); }; window.addEventListener('keydown', k); window.addEventListener('pointerdown', p, true); return () => { window.removeEventListener('keydown', k); window.removeEventListener('pointerdown', p, true); }; }, [roomPop]);
  // The sheet belongs to the room it was opened on; a room closed or gone from under it takes the sheet with it.
  useEffect(() => { if (showing && !rooms.some(r => r.id === open)) setShowing(false); }, [open, rooms]);
  const make = (title: string, note = '', kind?: RoomKind) => { const made = addRoom(rooms, title, note, kind); save(made.rooms); setOpen(made.room.id); };
  const room = rooms.find(r => r.id === open);
  if (room) {
    const list = roomEntries(room, entries);
    const patch = (p: Partial<Room>) => save(rooms.map(r => r.id === room.id ? { ...r, ...p } : r));
    const linked = room.pub?.how === 'link';
    // Public, or by a link nobody could guess. Either is asked about once, in words that say exactly what goes and who can see it.
    const publish = async (how: 'public' | 'link' = linked ? 'link' : 'public') => {
      if (!account) return onAccount();
      const was = room.pub ? (linked ? 'link' : 'public') : null, n = `${list.length} block${list.length === 1 ? '' : 's'}`;
      if (was !== how && !confirm(how === 'link'
        ? `Share “${room.title}” by link?\n\nIts ${n}, with their titles and your whys, go on a page that only people with the link can open. It is in no list.${was ? ' Its public address stops working.' : ' Nothing else is shared.'}`
        : `Make “${room.title}” public?\n\nIts ${n}, with their titles and your whys, go on a page anyone can find.${was ? ' The link that was shared stops working.' : ' Nothing else is made public.'}`)) return;
      setBusy(true); const r = await call('publishOnline', room.id, how); setBusy(false);
      if (!r?.error && how === 'link' && was !== 'link') call('copy', r.url);
      const word = how === 'link' ? 'Shared by link' : 'Public';
      // What didn't go is said: a picture too large or not a picture, and anything past the most blocks a shared room holds.
      toast(r?.error ?? (r.kept ? `${word}, without ${r.kept} block${r.kept === 1 ? '' : 's'} of a project kept on this computer only.` : r.dropped ? `${word}, with its first ${r.count} blocks. A shared room holds no more; ${r.dropped} were left out.` : r.skipped ? `${word}. ${r.skipped} picture${r.skipped === 1 ? '' : 's'} couldn’t be sent.` : was === how ? (how === 'link' ? 'Shared page updated' : 'Public room updated') : how === 'link' ? 'Shared by link. The link is copied' : 'This room is public'));
    };
    // Closing a public room takes its page down with it: otherwise the page would stay up with nothing here left to take it down from.
    const close = async () => {
      if (!confirm(room.pub ? `Close the room “${room.title}”?\n\nIt is ${linked ? 'shared by link' : 'public'}. Its page is taken down with it; the blocks stay where they are.` : `Close the room “${room.title}”? Its blocks stay where they are.`)) return;
      if (room.pub) {
        if (!account) { toast('Sign in first, so the public page can be taken down with the room.'); return onAccount(); }
        setBusy(true); const r = await call('unpublish', room.id); setBusy(false);
        if (r?.error) { toast(`${r.error} The room is still here, and still ${linked ? 'shared' : 'public'}.`); return; }
      }
      save(rooms.filter(r => r.id !== room.id)); setOpen(null);
    };
    const kind = kindOf(room);
    return (
      <section className="room" key={room.id}>
        {/* The room's head is its cover: its name and note set on the colour its pictures give, the pictures beside them.
            Sharing is the one primary action; what agents are handed and the rest are each one menu beside it. */}
        <header>
          <div className="room-cover">
            <CoverArt seed={room.title} files={roomFace(room, entries).map(e => e.imageFile!).filter(Boolean)} theme={room.look} className="room-art">
            <div className="room-words">
              <span className="room-trail"><button className="link" onClick={() => setOpen(null)}>Rooms</button><i aria-hidden>/</i></span>
              <input className="p-title" defaultValue={room.title} aria-label="Room name" onBlur={e => e.target.value.trim() && e.target.value !== room.title && patch({ title: e.target.value.trim() })} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              <textarea className="g-note" rows={1} placeholder="What is this room for?" defaultValue={room.note ?? ''} onBlur={e => e.target.value !== (room.note ?? '') && patch({ note: e.target.value })} />
            </div>
            </CoverArt>
            {room.pub && <span className="pub-pill"><i className="live" />{linked ? 'By link' : 'Public'} · {room.pub.url.replace(/^https?:\/\//, '')}</span>}
          </div>
          <div className="row room-acts">
            <button className={`btn primary share-btn ${roomPop === 'share' ? 'on' : ''}`} aria-haspopup="dialog" aria-expanded={roomPop === 'share'} onClick={() => setRoomPop(roomPop === 'share' ? null : 'share')}><Icon d={I.out} size={14} />Share</button>
            <button className={`btn glass ${roomPop === 'agents' ? 'on' : ''}`} aria-haspopup="dialog" aria-expanded={roomPop === 'agents'} onClick={() => setRoomPop(roomPop === 'agents' ? null : 'agents')}><Icon d={I.agent} size={14} />Agents<em>{ROOM_KINDS.find(k => k.id === kind)!.name}</em></button>
            {state && <ShareToTeam compact state={state} what="room" refName={room.id} title={room.title} toast={toast} />}
            <button className={`btn glass icon-btn ${roomPop === 'more' ? 'on' : ''}`} aria-haspopup="dialog" aria-expanded={roomPop === 'more'} aria-label="More for this room" title="More" onClick={() => setRoomPop(roomPop === 'more' ? null : 'more')}><Icon d={I.more} size={14} /></button>
            <p className="quiet small room-count">{list.length} block{list.length === 1 ? '' : 's'} · agents can read this room by name</p>
            {roomPop === 'share' && <div className="pop room-pop share-pop" role="dialog" aria-label="Share this room">
              {/* Who can see it, said first and in one sentence; what that means in a grey line under it. */}
              <h3 className="share-who"><Icon d={room.pub ? (linked ? I.link : I.out) : I.never} size={15} />{room.pub ? (linked ? 'Anyone with the link can open it' : 'Anyone can find it') : 'Only you can see this room'}</h3>
              <p className="quiet small share-means">{room.pub ? (linked ? 'It is in no list and no search. Nobody can change it.' : 'It is listed under Explore and on your page. Nobody can change it.') : 'Shared, it becomes one page that can be read and not changed: by a link, or in public.'}</p>
              {room.pub && <div className="pub-line"><i className="live" /><span>{linked ? 'Anyone with the link, and nobody else:' : 'Public at'} <b>{room.pub.url.replace(/^https?:\/\//, '')}</b></span>
                <button className="link" onClick={() => { call('copy', room.pub!.url); toast('Link copied'); }}>Copy link</button>
                <button className="link" onClick={() => call('openExternal', room.pub!.url)}>Open</button>
                <button className="link" disabled={busy} onClick={() => publish(linked ? 'public' : 'link')}>{linked ? 'Make public' : 'Link only'}</button>
                <button className="link" onClick={async () => { if (confirm(`Take this room down? The ${linked ? 'shared' : 'public'} page stops working; the room stays here.`)) { const r = await call('unpublish', room.id); toast(r?.error ?? 'Room is private again'); } }}>Make private</button></div>}
              <div className="row">
                <button className="btn primary" disabled={!list.length || busy} onClick={() => publish()}>{busy ? 'Sending…' : room.pub ? (linked ? 'Update shared page' : 'Update public room') : 'Make public'}</button>
                {!room.pub && <button className="btn" disabled={!list.length || busy} onClick={() => publish('link')}>Share by link</button>}
              </div>
              <p className="quiet small">{room.pub ? 'What changes here is sent when you update.' : 'Only this room is sent, with its titles and your whys. Nothing else.'}</p>
            </div>}
            {roomPop === 'agents' && <div className="pop room-pop agents-pop" role="dialog" aria-label="What agents are handed">
              <div className="room-kind">
                <label className="f-label">Handed to agents as</label>
                <div className="seg" role="radiogroup" aria-label="What this room is for">{ROOM_KINDS.map(k => <button key={k.id} role="radio" aria-checked={kind === k.id} className={kind === k.id ? 'on' : ''} onClick={() => kind !== k.id && patch({ kind: k.id })}>{k.name}</button>)}</div>
                <p className="quiet small">{ROOM_KINDS.find(k => k.id === kind)!.says}</p>
              </div>
              <div className="row">
                <button className="btn primary" disabled={!list.length} onClick={async () => { await call('roomContext', room.id, true); toast(`${list.length} copied as ${kindWord(kind)}`); }}><Icon d={I.agent} size={14} />Copy as context</button>
                <button className="btn" disabled={!list.length} onClick={() => { setRoomPop(null); setShowing(true); }}>See what’s sent</button>
              </div>
            </div>}
            {roomPop === 'more' && <div className="pop room-pop more-pop" role="dialog" aria-label="More for this room">
              {!onWeb && <button className="btn quiet" disabled={!list.length} onClick={async () => { const r = await call('publish', room.title, room.note ?? '', room.ids); if (r) toast('Saved as a page in your documents'); }}>Save as a page</button>}
              <button className="btn quiet danger" disabled={busy} onClick={close}>Close room</button>
            </div>}
          </div>
        </header>
        {list.length ? <BlockList list={list} view={opts} onOpen={onOpen} onMenu={onMenu} />
          : <Empty title="An empty room"><p className="quiet">Drag blocks onto the project button in the dock and let go on this room, or open a block, choose Connect, and tick it. A block can sit in as many rooms as you like.</p></Empty>}
        {showing && <RoomContext room={room} kind={kind} count={list.length} setKind={k => patch({ kind: k })} onClose={() => setShowing(false)} toast={toast} />}
      </section>
    );
  }
  if (!rooms.length) return (
    <div className="start">
      <h2>No rooms yet</h2>
      <p>A room keeps things for good, from any project: guidelines, references, context for an agent.</p>
      <div className="tiles doors">{STARTER_ROOMS.map(r => <button key={r.title} className="door" onClick={() => make(r.title, r.note, r.kind)}><Icon d={I.plus} size={16} /><b>{r.title}</b></button>)}</div>
    </div>
  );
  return (
    <section className="chans">
      {rooms.map(r => roomCard(r, entries, () => setOpen(r.id)))}
      <div className="chan"><button className="chan-card cover-card new" onClick={() => make('New room')}><span className="cc-art new-art"><span className="cc-plus"><Icon d={I.plus} size={22} /></span></span><span className="cc-body"><b>New room</b><span className="cc-meta">Keep things for good</span></span></button></div>
    </section>
  );
}

const kindWord = (k: RoomKind) => k === 'guidelines' ? 'guidelines' : k === 'references' ? 'references' : 'context';

/**
 * What an agent receives when this room is handed over, word for word.
 * The lines are the text that is copied and that the agent server gives;
 * they are only dressed here: the person's own reasons in the serif.
 */
function RoomContext({ room, kind, count, setKind, onClose, toast }: { room: Room; kind: RoomKind; count: number; setKind: (k: RoomKind) => void; onClose: () => void; toast: (t: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => { let live = true; call<string | null>('roomContext', room.id).then(t => { if (live) setText(t ?? ''); }); return () => { live = false; }; }, [room.id, kind, room.note, room.title, room.ids.join()]);
  const box = useRef<HTMLDivElement>(null), scrim = useRef<HTMLDivElement>(null);
  useLayer(box, onClose);
  useScrim(.46);
  useLeave(scrim);
  const lines = (text ?? '').split('\n'), gap = lines.indexOf('');
  const cls = (l: string, i: number) => i < gap || gap < 0 ? 'say' : /^\d+\. /.test(l) ? 'n' : /^ {3}(Why|Note|Decided|Also considered): /.test(l) ? 'why' : /^ {3}/.test(l) ? 'k' : l ? 'say' : 'sp';
  const words = (text ?? '').split(/\s+/).filter(Boolean).length;
  return (
    <div className="scrim" ref={scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} className="sheet wide ctx-sheet" role="dialog" aria-modal aria-label="What an agent receives">
        <header><h2>What an agent receives</h2><button className="icon" onClick={onClose} aria-label="Close"><Icon d={I.close} /></button></header>
        <div className="ctx-kind">
          <div className="seg">{ROOM_KINDS.map(k => <button key={k.id} className={kind === k.id ? 'on' : ''} onClick={() => kind !== k.id && setKind(k.id)}>{k.name}</button>)}</div>
          <p className="quiet small">{ROOM_KINDS.find(k => k.id === kind)!.says}</p>
        </div>
        <div className="ctx" tabIndex={0}>
          {text === null ? <p className="quiet">Reading the room…</p> : lines.map((l, i) => {
            const c = cls(l, i), why = c === 'why';
            return <div key={i} className={c}>{why ? <><span>{l.trim().split(': ')[0]}</span><em>{l.trim().split(': ').slice(1).join(': ')}</em></> : c === 'k' ? <><span>{l.trim().split(': ')[0]}</span><i>{l.trim().split(': ').slice(1).join(': ')}</i></> : l}</div>;
          })}
        </div>
        <footer>
          <span className="quiet small">{count} block{count === 1 ? '' : 's'} · {words} words · pictures go as file paths on this computer, in the room’s order. The same words are given when an agent reads this room by name.</span>
          <button className="btn primary" onClick={async () => { await call('roomContext', room.id, true); toast(`${count} copied as ${kindWord(kind)}`); onClose(); }}><Icon d={I.copy} size={14} />Copy</button>
        </footer>
      </div>
    </div>
  );
}

void displayTitle;
