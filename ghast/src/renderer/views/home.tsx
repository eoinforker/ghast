import { useEffect, useMemo, useRef, useState } from 'react';
import { projectStats } from '../../core/sense';
import { reorder } from '../../core/select';
import { Entry, ProjectMeta, RoomKind, ThemeBoard, byTime, displayTitle, hasWhy, isAutomatic, own } from '../../core/types';
import { ROOM_KINDS, Room, addRoom, kindOf, roomEntries, roomFace } from '../../core/rooms';
import { Connected } from '../../core/rewards';
import { AppState, call, fmtDay, media, onWeb, picture } from '../api';
import { useLayer, useLeave, useScrim } from '../dialog';
import { Block, Empty, Icon, I, Pop, Skeleton, Thumb, press } from '../parts';
import { CoverArt, coverItems } from '../cover';
import { BlockList, ViewOptions, applyView } from './blocks';
import { People, Where } from './people';
import { ConnectedLines } from './profile';
import { Seasons } from './seasons';
import { TeamSpaces, useTeams } from './team';
import { ShareSheet, whoCanSee } from './share';

/** Key in state.themes holding the person's custom Library order of user collections. */
export const PROJECTS_ORDER_KEY = '__ghast_projects__';

const GOAL_DISMISSED_KEY = 'ghast.goal.dismissed';

/**
 * Orders a collection's items by its saved drag-and-drop sequence (`board.order`) first,
 * followed by any unplaced items newest-first.
 */
export function orderProjectEntries(list: Entry[], board?: ThemeBoard): Entry[] {
  const newest = [...list].sort(byTime).reverse();
  const order = board?.order;
  if (!order?.length) return newest;
  const rank = new Map<string, number>();
  for (const id of order) if (!rank.has(id)) rank.set(id, rank.size);
  return newest
    .map((e, idx) => ({ e, k: rank.get(e.id) ?? rank.size + idx }))
    .sort((a, b) => a.k - b.k)
    .map(x => x.e);
}

/**
 * The library's views: its projects (Inbox first), every reference (a filter of it), and the monthly recap; and Shared,
 * a place of its own: shared collections (rooms), the people you follow (people) and teams.
 */
export type LibView = 'projects' | 'blocks' | 'recap' | 'shared' | 'rooms' | 'people';

/** A room as a cover on the shelf. */
function roomCard(r: Room, entries: Entry[], open: () => void) {
  const list = roomEntries(r, entries), face = roomFace(r, entries);
  // Its latest four at their shapes: the pictures where it has any, otherwise its words.
  const items = coverItems(face.length ? face : [...list].reverse());
  return (
    <div className="chan" key={r.id}>
      <button className="chan-card cover-card room-card" data-drop={`room:${r.id}`} onClick={open}>
        <CoverArt seed={r.title} files={face.map(e => e.imageFile!).filter(Boolean)} items={items} theme={r.look} empty="Nothing yet. Add something to it." />
        <span className="cc-body">
          <b className="cc-name">{r.title}{r.pub && <span className="pub">{r.pub.how === 'link' ? 'By link' : 'Public'}</span>}</b>
          <span className="cc-meta">{ROOM_KINDS.find(k => k.id === kindOf(r))!.name} · {list.length} item{list.length === 1 ? '' : 's'}</span>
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
export function Home({ state, where, go, onAccount, frame, view, rooms, saveRooms, room, setRoom, toast, entries, projects, query, opts, showWhys = false, onProject, onOpen, onMenu, onRemoveExamples, onTeam, onTeams, onNew, onNewSheet, onAddFirst, inbox, onRecap, phoneNewcomer, onRenameProject, onDeleteProject, onShareProject, onReorderProjects, onSaveOpenWork }: {
  state: AppState; where: Where; go: (w: Where) => void; onAccount: () => void; frame?: import('../../core/frame').FrameStyle;
  view: LibView; setView: (v: LibView) => void; rooms: Room[]; saveRooms: (r: Room[]) => void; room: string | null; setRoom: (id: string | null) => void; toast: (t: string) => void; entries: Entry[]; projects: ProjectMeta[]; query: string; opts: ViewOptions; showWhys?: boolean;
  onProject: (name: string) => void; onOpen: (id: string, e?: React.MouseEvent) => void; onMenu: (id: string, e: React.MouseEvent) => void; onRemoveExamples: () => void;
  /** Opens a team's page, from its card among the team spaces; and the list of teams, to start or join one. */
  onTeam?: (id: string) => void; onTeams?: () => void;
  /** Starts a project by name, from the New project tile. */
  onNew?: (name: string) => void;
  /** Opens the Cosmos-inspired New Collection modal sheet. */
  onNewSheet?: () => void;
  /** Opens the Add sheet when library is empty from the 5-whys goal tile. */
  onAddFirst?: () => void;
  /** Where things land when nothing else is said: it comes first. */
  inbox?: string | null;
  onRecap?: () => void;
  /** True on phone until the user has written 10 whys: keeps Teams & Explore out of the way. */
  phoneNewcomer?: boolean;
  /** Direct collection management from Library cards. */
  onRenameProject?: (from: string, to: string) => Promise<void> | void;
  onDeleteProject?: (name: string) => Promise<void> | void;
  onShareProject?: (name: string) => void;
  /** Reorders user collections in Library (excluding Inbox and shipped examples). */
  onReorderProjects?: (nextNames: string[]) => void;
  /** Saves a CC0 open museum archive artwork directly into Ghast. */
  onSaveOpenWork?: (work: OpenArchiveWork) => Promise<boolean>;
}) {
  const names = projects.filter(p => !p.archived).map(p => p.name);
  const teams = useTeams(state);
  // The shipped examples are shown, marked, and never counted: every figure here is the person's own work.
  const mine = useMemo(() => own(entries), [entries]);
  const ownWhys = useMemo(() => mine.filter(hasWhy).length, [mine]);
  const examples = useMemo(() => new Set(projects.filter(p => p.example).map(p => p.name)), [projects]);
  const { stats } = useMemo(() => projectStats(entries, names), [entries, names.join('|')]);
  const recent = useMemo(() => {
    const byProj = new Map<string, Entry[]>();
    for (const e of entries) {
      if (isAutomatic(e)) continue;
      let l = byProj.get(e.project);
      if (!l) { l = []; byProj.set(e.project, l); }
      l.push(e);
    }
    const m = new Map<string, Entry[]>();
    for (const [proj, list] of byProj) {
      m.set(proj, orderProjectEntries(list, state.themes[proj]).slice(0, 4));
    }
    return m;
  }, [entries, state.themes]);
  const covers = useMemo(() => new Map(projects.filter(p => p.cover?.file).map(p => [p.name, p.cover!.file])), [projects]);
  const all = useMemo(() => view === 'blocks' ? applyView(entries, opts, query) : [], [entries, opts, query, view]);
  const plural = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
  const looks = useMemo(() => new Map(projects.map(p => [p.name, p.look])), [projects]);
  const pubs = useMemo(() => new Map(projects.filter(p => p.pub).map(p => [p.name, p.pub!])), [projects]);
  const [naming, setNaming] = useState(false);
  const [cardMenu, setCardMenu] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ name: string; draft: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const draggedChan = useRef<string | null>(null);
  const [draggingChan, setDraggingChan] = useState<string | null>(null);
  const [dropChan, setDropChan] = useState<{ name: string; side: 'before' | 'after' } | null>(null);
  useEffect(() => {
    if (!cardMenu && !confirmDel) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setCardMenu(null); setConfirmDel(null); } };
    const onDown = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.('.chan-pop, .chan-more')) { setCardMenu(null); setConfirmDel(null); } };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown, true);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown, true); };
  }, [cardMenu, confirmDel]);
  const commitRename = async () => {
    if (!renaming) return;
    const { name, draft } = renaming;
    const next = draft.replace(/\s+/g, ' ').trim();
    setRenaming(null);
    if (!next || next === name) return;
    if (projects.some(p => p.name === next)) { toast(`There is already a collection called ${next}`); return; }
    await onRenameProject?.(name, next);
    toast(`Renamed to ${next}`);
  };
  // Inbox first, always, so it is one tap from the library; then the person's projects (in saved custom order); then the examples, marked.
  const yours = stats.filter(s => !examples.has(s.name)), shipped = stats.filter(s => examples.has(s.name));
  const inboxStat = yours.find(s => s.name === inbox);
  const savedProjectOrder = state.themes[PROJECTS_ORDER_KEY]?.order;
  const rest = useMemo(() => {
    const base = yours.filter(s => s !== inboxStat);
    if (!savedProjectOrder?.length) return base;
    const rank = new Map<string, number>();
    savedProjectOrder.forEach((n, i) => { if (!rank.has(n)) rank.set(n, i); });
    return base
      .map((s, idx) => ({ s, k: rank.get(s.name) ?? rank.size + idx }))
      .sort((a, b) => a.k - b.k)
      .map(x => x.s);
  }, [yours, inboxStat, savedProjectOrder]);
  const restNames = rest.map(s => s.name);
  const clearChanDrag = () => { draggedChan.current = null; setDraggingChan(null); setDropChan(null); };
  // Every project is a cover: full-bleed collage of its latest four captures, crisp Diatype title, and effortless direct actions.
  const chan = (s: typeof stats[number], first = false) => {
    const isEx = examples.has(s.name);
    const isRenaming = renaming?.name === s.name;
    const isMenuOpen = cardMenu === s.name;
    const isConfirm = confirmDel === s.name;
    const pub = pubs.get(s.name);
    const canManage = !isEx && (onRenameProject || onDeleteProject || onShareProject);
    const canReorder = !first && !isEx && !isRenaming && !isMenuOpen && !!onReorderProjects;
    const isDragging = draggingChan === s.name;
    const isDropTarget = dropChan?.name === s.name && draggingChan !== s.name;
    const sideOf = (e: React.DragEvent<HTMLDivElement>, from: string): 'before' | 'after' => {
      const rect = e.currentTarget.getBoundingClientRect();
      if (e.clientX < rect.left + rect.width * 0.35) return 'before';
      if (e.clientX > rect.left + rect.width * 0.65) return 'after';
      const fromIdx = restNames.indexOf(from), toIdx = restNames.indexOf(s.name);
      return fromIdx > toIdx ? 'before' : 'after';
    };
    return (
      <div
        className={`chan ${first ? 'inbox' : ''}${isMenuOpen ? ' menu-open' : ''}${isDragging ? ' chan-dragging' : ''}${isDropTarget ? ' chan-drop-target' : ''}`}
        key={s.name}
        data-collection={s.name}
        draggable={canReorder}
        onDragStart={e => {
          if (!canReorder) { e.preventDefault(); return; }
          const target = e.target as HTMLElement | null;
          if (target?.closest('.chan-more, .chan-pop, .cc-rename, input')) { e.preventDefault(); return; }
          draggedChan.current = s.name;
          setDraggingChan(s.name);
          e.dataTransfer.effectAllowed = 'move';
          try {
            e.dataTransfer.setData('application/x-ghast-collection', s.name);
            e.dataTransfer.setData('text/plain', s.name);
          } catch { /* synthetic drag event */ }
        }}
        onDragOver={e => {
          if (!canReorder) return;
          const from = draggedChan.current;
          if (!from || from === s.name) return;
          if (e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'move';
          const side = sideOf(e, from);
          setDropChan(prev => (prev && prev.name === s.name && prev.side === side ? prev : { name: s.name, side }));
        }}
        onDragLeave={e => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setDropChan(prev => (prev?.name === s.name ? null : prev));
        }}
        onDrop={e => {
          if (!canReorder) return;
          const from = draggedChan.current || e.dataTransfer.getData('application/x-ghast-collection');
          if (!from || from === s.name) return;
          e.preventDefault();
          e.stopPropagation();
          const fromIdx = restNames.indexOf(from), toIdx = restNames.indexOf(s.name);
          if (fromIdx < 0 || toIdx < 0) { clearChanDrag(); return; }
          const side = sideOf(e, from);
          const beforeName = side === 'before' ? s.name : (restNames[toIdx + 1] ?? null);
          const nextNames = reorder(restNames, [from], beforeName);
          clearChanDrag();
          if (nextNames.join('\0') !== restNames.join('\0')) onReorderProjects?.(nextNames);
        }}
        onDragEnd={clearChanDrag}
      >
        <button className={`chan-card cover-card ${isEx ? 'ex' : ''}`} data-drop={`project:${s.name}`} onClick={() => !isRenaming && onProject(s.name)}>
          <CoverArt seed={s.name} files={(recent.get(s.name) ?? []).filter(e => e.imageFile).map(e => e.imageFile!)} items={coverItems(recent.get(s.name) ?? [])} theme={looks.get(s.name)} picture={covers.get(s.name)} empty="" />
          <span className="cc-body">
            {isRenaming ? (
              <input
                autoFocus
                className="cc-rename"
                aria-label={`Rename ${s.name}`}
                value={renaming.draft}
                maxLength={60}
                onClick={e => e.stopPropagation()}
                onChange={e => setRenaming({ name: s.name, draft: e.target.value })}
                onBlur={commitRename}
                onKeyDown={e => {
                  e.stopPropagation();
                  if (e.key === 'Enter') { e.preventDefault(); commitRename(); }
                  else if (e.key === 'Escape') { e.preventDefault(); setRenaming(null); }
                }}
              />
            ) : (
              <b className="cc-name">
                {s.name}
                {isEx && <span className="ex-tag">Example</span>}
                {pub && <span className="pub">{pub.how === 'link' ? 'By link' : 'Public'}</span>}
              </b>
            )}
            {s.count > 0 ? <span className="cc-meta">{s.whys > 0 ? `${plural(s.count, 'item')} · ${plural(s.whys, 'note')}` : plural(s.count, 'item')}</span> : first ? <span className="cc-meta">Where new things land</span> : <span className="cc-meta">Empty</span>}
            {s.count > 0 && <span className="cc-when">{fmtDay(s.from!) === fmtDay(s.to!) ? fmtDay(s.from!) : `${fmtDay(s.from!)} – ${fmtDay(s.to!)}`}</span>}
          </span>
        </button>
        {canManage && (
          <button
            type="button"
            className={`chan-more${isMenuOpen ? ' on' : ''}`}
            aria-label={`Actions for ${s.name}`}
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            title="Collection actions"
            onClick={e => { e.stopPropagation(); setConfirmDel(null); setCardMenu(isMenuOpen ? null : s.name); }}
          >
            <Icon d={I.more} size={14} />
          </button>
        )}
        {isMenuOpen && (
          <div className="chan-pop pop" role="menu" aria-label={`Actions for ${s.name}`} onClick={e => e.stopPropagation()}>
            {isConfirm ? (
              <div className="chan-confirm" role="group" aria-label="Confirm delete collection">
                <p>Delete <b>{s.name}</b>? {s.count > 0 ? `${plural(s.count, 'item')} will be removed.` : 'This empty collection will be removed.'}</p>
                <div className="row">
                  <button type="button" className="btn danger" onClick={async () => { setCardMenu(null); setConfirmDel(null); await onDeleteProject?.(s.name); }}>Delete forever</button>
                  <button type="button" className="btn quiet" onClick={() => setConfirmDel(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <>
                {onRenameProject && <button type="button" role="menuitem" className="pop-row" onClick={() => { setCardMenu(null); setRenaming({ name: s.name, draft: s.name }); }}><span>Rename</span></button>}
                {onShareProject && <button type="button" role="menuitem" className="pop-row" onClick={() => { setCardMenu(null); onShareProject(s.name); }}><span>Share page…</span></button>}
                {onDeleteProject && !first && <button type="button" role="menuitem" className="pop-row danger" onClick={() => setConfirmDel(s.name)}><span>Delete collection</span></button>}
              </>
            )}
          </div>
        )}
      </div>
    );
  };
  const [goalDismissed, setGoalDismissed] = useState(() => {
    try { return localStorage.getItem(GOAL_DISMISSED_KEY) === '1'; } catch { return false; }
  });
  const dismissGoal = (ev: React.MouseEvent) => {
    ev.stopPropagation();
    setGoalDismissed(true);
    try { localStorage.setItem(GOAL_DISMISSED_KEY, '1'); } catch { /* private window */ }
  };
  const newTile = (onNewSheet || onNew) && (
    <div className="chan" key="+new">
      {!onNewSheet && naming && onNew
        ? <div className="chan-card cover-card new naming"><span className="cc-art new-art"><span className="cc-plus"><Icon d={I.plus} size={18} /></span></span>
            <input autoFocus className="cc-new-name" aria-label="Name the new collection" placeholder="Name it" onBlur={e => { if (!e.target.value.trim()) setNaming(false); }}
              onKeyDown={e => { if (e.key === 'Enter') { const v = (e.target as HTMLInputElement).value; if (v.trim()) { setNaming(false); onNew(v); } } else if (e.key === 'Escape') { e.stopPropagation(); setNaming(false); } }} /></div>
        : <button className="chan-card cover-card new new-project" onClick={() => onNewSheet ? onNewSheet() : setNaming(true)}><span className="cc-art new-art"><span className="cc-plus"><Icon d={I.plus} size={18} /></span></span><span className="cc-body"><b>New collection</b><span className="cc-meta">Give it a name</span></span></button>}
    </div>
  );

  const goalTile = !goalDismissed && mine.length < 10 && (
    <div className="chan goal-tile" key="+goal">
      <button
        type="button"
        className="goal-card"
        aria-label="Make it yours — save anything freely"
        onClick={() => onAddFirst?.()}
      >
        <span className="goal-art" style={{ background: 'var(--card)', color: 'var(--ink)', boxShadow: 'inset 0 0 0 1px var(--line)' }}>
          <span className="goal-top" style={{ paddingRight: 28 }}>
            <span className="goal-count" style={{ color: 'var(--ink3)' }}>
              {ownWhys > 0 ? `Your space · ${plural(ownWhys, 'note')}` : 'Your space'}
            </span>
          </span>
          <span className="goal-copy">
            <b style={{ color: 'var(--ink)' }}>Make it yours</b>
            <span style={{ color: 'var(--ink3)' }}>Save anything freely — add a line whenever something clicks</span>
          </span>
        </span>
      </button>
      <button
        type="button"
        className="icon"
        aria-label="Dismiss studio note"
        title="Dismiss"
        onClick={dismissGoal}
        style={{ position: 'absolute', top: 10, right: 10, width: 28, height: 28, color: 'var(--ink3)', borderRadius: 'var(--r)', zIndex: 2 }}
      >
        <Icon d={I.close} size={12} />
      </button>
    </div>
  );

  return (
    <div className="home">
      {view === 'projects' && (
        <section className="chans" aria-label="Collections">
          {inboxStat && chan(inboxStat, true)}
          {rest.map(s => chan(s))}
          {goalTile}
          {newTile}
          {shipped.length > 0 && <div className="ex-band" role="group" aria-label="Example projects">
            <span className="f-label">Examples</span>
            <p>To look around in. Not your work, and never counted.</p>
            <button className="btn" onClick={onRemoveExamples}>Remove the examples</button>
          </div>}
          {shipped.map(s => chan(s))}
        </section>
      )}
      {view === 'projects' && onWeb && <HomeScreenHint />}
      {view === 'projects' && onRecap && mine.length > 0 && <p className="lib-foot"><button className="link" onClick={onRecap}>Recap &amp; Year in review</button></p>}

      {/* Shared: discovery first; own shared collections and teams tucked cleanly when empty. */}
      {view === 'shared' && (() => {
        const hasRooms = rooms.length > 0;
        const hasTeams = !!(state.account && teams?.length);
        const makeShared = () => { const made = addRoom(rooms, 'New collection', ''); saveRooms(made.rooms); setRoom(made.room.id); };
        const discover = (
          <section className="shared-sec shared-discover people" aria-labelledby="sh-people">
            <h2 id="sh-people" className="shared-sr">People</h2>
            {where.at === 'explore'
              ? <ExploreView state={state} go={go} onAccount={onAccount} onSaveOpenWork={onSaveOpenWork} phoneNewcomer={phoneNewcomer} />
              : <People state={state} where={where} go={go} rooms={rooms} onAccount={onAccount} onOpen={id => onOpen(id)} toast={toast} phoneNewcomer={phoneNewcomer} />}
          </section>
        );
        const colls = hasRooms ? (
          <section className="shared-sec" aria-labelledby="sh-colls">
            <h2 id="sh-colls" className="shelf-h">Shared collections</h2>
            <Rooms state={state} account={state.account} onAccount={onAccount} rooms={rooms} save={saveRooms} open={null} setOpen={setRoom} entries={entries} opts={opts} showWhys={showWhys} onOpen={onOpen} onMenu={onMenu} toast={toast} />
          </section>
        ) : (
          <section className="shared-sec shared-compact" aria-labelledby="sh-colls">
            <div className="shared-quiet-lead">
              <h2 id="sh-colls" className="shelf-h">Shared collections</h2>
              <span className="shared-quiet-copy">No shared collections yet</span>
            </div>
            <button type="button" className="btn" onClick={makeShared}><Icon d={I.plus} size={13} />New shared collection</button>
          </section>
        );
        const teamSec = !phoneNewcomer && (hasTeams ? (
          <section className="shared-sec shared-teams" aria-labelledby="sh-teams">
            <h2 id="sh-teams" className="shelf-h">Teams {onTeams && <button className="link teams-btn" aria-haspopup="dialog" onClick={onTeams}>Manage</button>}</h2>
            <div className="chans">{onTeam && <TeamSpaces state={state} onOpen={onTeam} />}</div>
          </section>
        ) : (
          <section className="shared-sec shared-compact shared-teams" aria-labelledby="sh-teams">
            <div className="shared-quiet-lead">
              <h2 id="sh-teams" className="shelf-h">Teams</h2>
            </div>
            {onTeams && <button type="button" className="link teams-btn" aria-haspopup="dialog" onClick={onTeams}>Manage</button>}
          </section>
        ));
        const hasQuiet = !hasRooms || (!hasTeams && !phoneNewcomer);
        if (!hasRooms && !hasTeams) return <>{discover}{hasQuiet && <div className="shared-shelf">{colls}{teamSec}</div>}</>;
        return <>{hasRooms && colls}{hasTeams && teamSec}{discover}{hasQuiet && <div className="shared-shelf">{!hasRooms && colls}{!hasTeams && teamSec}</div>}</>;
      })()}
      {view === 'people' && <section className="people">
        {where.at === 'explore'
          ? <ExploreView state={state} go={go} onAccount={onAccount} onSaveOpenWork={onSaveOpenWork} phoneNewcomer={phoneNewcomer} />
          : <People state={state} where={where} go={go} rooms={rooms} onAccount={onAccount} onOpen={id => onOpen(id)} toast={toast} phoneNewcomer={phoneNewcomer} />}
      </section>}
      {view === 'rooms' && <Rooms state={state} account={state.account} onAccount={onAccount} rooms={rooms} save={saveRooms} open={room} setOpen={setRoom} entries={entries} opts={opts} showWhys={showWhys} onOpen={onOpen} onMenu={onMenu} toast={toast} />}

      {view === 'blocks' && (all.length ? <BlockList list={all} view={opts} showWhys={showWhys} onOpen={onOpen} onMenu={onMenu} />
        : <Empty title="Nothing matches"><p className="quiet">Try fewer words, or change what the view shows.</p></Empty>)}

      {view === 'recap' && <Seasons entries={mine} frame={frame} onOpen={id => onOpen(id)} toast={toast} />}
    </div>
  );
}

/**
 * Rooms: what you keep for good, whatever project it came from. Brand
 * guidelines, the context every agent should have, references. A room
 * can be copied as context or published as a page.
 */
function Rooms({ account, onAccount, rooms, save, open, setOpen, entries, opts, showWhys = false, onOpen, onMenu, toast, state }: {
  /** For sharing a room with a team. */
  state?: AppState;
  account: AppState['account']; onAccount: () => void; rooms: Room[]; save: (r: Room[]) => void; open: string | null; setOpen: (id: string | null) => void; entries: Entry[]; opts: ViewOptions; showWhys?: boolean;
  onOpen: (id: string, e?: React.MouseEvent) => void; onMenu: (id: string, e: React.MouseEvent) => void; toast: (t: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [showing, setShowing] = useState(false);
  const [roomPop, setRoomPop] = useState<'more' | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [sharing, setSharing] = useState(false);
  useEffect(() => { setRoomPop(null); setConfirmClose(false); setSharing(false); }, [open]);
  // A menu goes with Escape or a press anywhere outside the row it came from; nothing is laid over the page to catch that press.
  useEffect(() => { if (!roomPop) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setRoomPop(null); setConfirmClose(false); } }, p = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.('.room-acts')) { setRoomPop(null); setConfirmClose(false); } }; window.addEventListener('keydown', k); window.addEventListener('pointerdown', p, true); return () => { window.removeEventListener('keydown', k); window.removeEventListener('pointerdown', p, true); }; }, [roomPop]);
  // The sheet belongs to the room it was opened on; a room closed or gone from under it takes the sheet with it.
  useEffect(() => { if (showing && !rooms.some(r => r.id === open)) setShowing(false); }, [open, rooms]);
  const make = (title: string, note = '', kind?: RoomKind) => { const made = addRoom(rooms, title, note, kind); save(made.rooms); setOpen(made.room.id); };
  const room = rooms.find(r => r.id === open);
  if (room) {
    const list = roomEntries(room, entries);
    const patch = (p: Partial<Room>) => save(rooms.map(r => r.id === room.id ? { ...r, ...p } : r));
    const linked = room.pub?.how === 'link';
    // Public, or by a link nobody could guess. Either is asked about once, in words that say exactly what goes and who can see it.
    // Asked first in the sharing sheet itself; here it is only sent. What went wrong goes back to the sheet, said plainly.
    const publish = async (how: 'public' | 'link' = linked ? 'link' : 'public') => {
      if (!account) return onAccount();
      const was = room.pub ? (linked ? 'link' : 'public') : null;
      setBusy(true); const r = await call('publishOnline', room.id, how).catch((e: Error) => ({ error: e?.message || 'That didn’t go through.' })); setBusy(false);
      if (!r) return 'That didn’t go through. Try again.';
      if (r.error) return r.error as string;
      if (how === 'link' && was !== 'link') call('copy', r.url);
      const word = how === 'link' ? 'Shared by link' : 'Public';
      // What didn't go is said: a picture too large or not a picture, and anything past the most blocks a shared room holds.
      toast(r.kept ? `${word}, without ${r.kept} item${r.kept === 1 ? '' : 's'} of a collection kept on this computer only.` : r.dropped ? `${word}, with its first ${r.count} items. A shared collection holds no more; ${r.dropped} were left out.` : r.skipped ? `${word}. ${r.skipped} picture${r.skipped === 1 ? '' : 's'} couldn’t be sent.` : was === how ? (how === 'link' ? 'Shared page updated' : 'Public collection updated') : how === 'link' ? 'Shared by link. The link is copied' : 'This collection is public');
    };
    const unpublish = async () => {
      if (!room.pub || !account) return;
      setBusy(true); const r = await call('unpublish', room.id).catch((e: Error) => ({ error: e?.message || 'That didn’t go through.' })); setBusy(false);
      if (r?.error) return r.error as string;
      toast('Only you can see this collection now');
    };
    // Closing a public collection takes its page down with it: otherwise the page would stay up with nothing here left to take it down from.
    const close = async () => {
      if (room.pub) {
        if (!account) { toast('Sign in first, so the public page can be taken down with the collection.'); return onAccount(); }
        setBusy(true); const r = await call('unpublish', room.id); setBusy(false);
        if (r?.error) { toast(`${r.error} The collection is still here, and still ${linked ? 'shared' : 'public'}.`); return; }
      }
      setRoomPop(null); setConfirmClose(false);
      save(rooms.filter(r => r.id !== room.id)); setOpen(null);
      toast(`Closed “${room.title}”`);
    };
    const kind = kindOf(room);
    return (
      <section className="room" key={room.id}>
        {/* The collection's head is its cover: its name and note set on the colour its pictures give, the pictures beside them.
            Sharing is the one primary action; what AI tools are handed and the rest are each one menu beside it. */}
        <header>
          <div className="room-cover">
            <CoverArt seed={room.title} files={roomFace(room, entries).map(e => e.imageFile!).filter(Boolean)} theme={room.look} className="room-art">
            <div className="room-words">
              <input className="p-title" defaultValue={room.title} aria-label="Collection name" onBlur={e => e.target.value.trim() && e.target.value !== room.title && patch({ title: e.target.value.trim() })} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              <textarea className="g-note" rows={1} placeholder="What is this collection for?" defaultValue={room.note ?? ''} onBlur={e => e.target.value !== (room.note ?? '') && patch({ note: e.target.value })} />
            </div>
            </CoverArt>
            {room.pub && <span className="pub-pill">{linked ? 'By link' : 'Public'} · {room.pub.url.replace(/^https?:\/\//, '')}</span>}
          </div>
          <div className="row room-acts">
            {/* One Share: who can see it, its page, its teams and what AI tools are handed, in one sheet. The rest is one menu. */}
            <button className="btn primary share-btn" aria-haspopup="dialog" onClick={() => { setRoomPop(null); setConfirmClose(false); setSharing(true); }}><Icon d={I.out} size={14} />Share</button>
            <button className={`btn glass icon-btn ${roomPop === 'more' ? 'on' : ''}`} aria-haspopup="dialog" aria-expanded={roomPop === 'more'} aria-label="More for this collection" title="More" onClick={() => { setConfirmClose(false); setRoomPop(roomPop === 'more' ? null : 'more'); }}><Icon d={I.more} size={14} /></button>
            <p className="quiet small room-count">{whoCanSee('room', room.pub ? (linked ? 'link' : 'public') : 'private')} {list.length} item{list.length === 1 ? '' : 's'}.</p>
            {roomPop === 'more' && <Pop className="room-pop more-pop" label="More for this collection" anchor=".room > header .room-acts .icon-btn" onClose={() => { setRoomPop(null); setConfirmClose(false); }}>
              {confirmClose ? (
                <div className="chan-confirm" role="group" aria-label="Confirm close collection">
                  <p>Close <b>{room.title}</b>? {room.pub ? `Its ${linked ? 'shared' : 'public'} page is taken down too; your items stay in their collections.` : 'Your items stay in their collections.'}</p>
                  <div className="row">
                    <button type="button" className="btn danger" disabled={busy} onClick={close}>{busy ? 'Closing…' : 'Close collection'}</button>
                    <button type="button" className="btn quiet" onClick={() => setConfirmClose(false)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <>
                  {!onWeb && <button className="btn quiet" disabled={!list.length} onClick={async () => { const r = await call('publish', room.title, room.note ?? '', room.ids); if (r) toast('Saved as a page in your documents'); }}>Save as a page</button>}
                  <button className="btn quiet danger" disabled={busy} onClick={() => setConfirmClose(true)}>Close collection</button>
                </>
              )}
            </Pop>}
          </div>
        </header>
        {list.length ? <BlockList list={list} view={opts} showWhys={showWhys} onOpen={onOpen} onMenu={onMenu} />
          : <Empty title="Empty collection"><p className="quiet">Add items from any collection’s menu or detail view.</p></Empty>}
        {sharing && state && <ShareSheet state={state} what="room" title={room.title} how={room.pub ? (linked ? 'link' : 'public') : 'private'} url={room.pub?.url} busy={busy} count={list.length}
          blocked={list.length || room.pub ? undefined : 'An empty collection has no page to give. Put something in it first.'}
          setHow={h => h === 'private' ? unpublish() : publish(h)} team={{ what: 'room', refName: room.id }} onAccount={onAccount} onClose={() => setSharing(false)} toast={toast}
          agents={<div className="sh-agents">
            <div className="seg" role="radiogroup" aria-label="Handed to AI tools as">{ROOM_KINDS.map(k => <button key={k.id} role="radio" aria-checked={kind === k.id} className={kind === k.id ? 'on' : ''} onClick={() => kind !== k.id && patch({ kind: k.id })}>{k.name}</button>)}</div>
            <p className="sh-note">Any AI tool you connect can read this collection by name, handed over as {kindWord(kind)}. {ROOM_KINDS.find(k => k.id === kind)!.says}</p>
            <div className="row">
              <button className="btn" disabled={!list.length} onClick={async () => { await call('roomContext', room.id, true); toast(`${list.length} copied as ${kindWord(kind)}`); }}><Icon d={I.agent} size={14} />Copy for AI tool</button>
              <button className="btn quiet" disabled={!list.length} onClick={() => { setSharing(false); setShowing(true); }}>See what’s sent</button>
            </div>
          </div>} />}
        {showing && <RoomContext room={room} kind={kind} count={list.length} setKind={k => patch({ kind: k })} onClose={() => setShowing(false)} toast={toast} />}
      </section>
    );
  }
  if (!rooms.length) return (
    <div className="shared-quiet-row">
      <span className="quiet">No shared collections yet</span>
      <button type="button" className="btn" onClick={() => make('New collection')}><Icon d={I.plus} size={13} />New shared collection</button>
    </div>
  );
  return (
    <section className="chans">
      {rooms.map(r => roomCard(r, entries, () => setOpen(r.id)))}
      <div className="chan"><button className="chan-card cover-card new" onClick={() => make('New collection')}><span className="cc-art new-art"><span className="cc-plus"><Icon d={I.plus} size={18} /></span></span><span className="cc-body"><b>New collection</b><span className="cc-meta">Gather items to share</span></span></button></div>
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

const A2HS_KEY = 'ghast.a2hsDismissed';

/** Quiet one-line hint on mobile web (never shown once installed as a home-screen app or once dismissed). */
function HomeScreenHint() {
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(A2HS_KEY) === '1'; } catch { return false; }
  });
  const [narrow, setNarrow] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(max-width: 640px)').matches);
  const [prompt, setPrompt] = useState<any>(null);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const m = matchMedia('(max-width: 640px)'), f = () => setNarrow(m.matches);
    m.addEventListener('change', f);
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => { m.removeEventListener('change', f); window.removeEventListener('beforeinstallprompt', onPrompt); };
  }, []);
  const installed = typeof matchMedia !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true);
  if (!narrow || dismissed || installed) return null;
  const ios = typeof navigator !== 'undefined' && /iP(hone|ad|od)/i.test(navigator.userAgent);
  const hide = () => { setDismissed(true); try { localStorage.setItem(A2HS_KEY, '1'); } catch {} };
  const install = async () => {
    if (!prompt) return;
    prompt.prompt();
    try { await prompt.userChoice; } catch {}
    setPrompt(null); hide();
  };
  return (
    <div className="a2hs-hint" role="note">
      <span>{prompt ? 'Add Ghast to your home screen to share from any app.' : ios ? 'Add Ghast to your home screen from Safari’s Share menu for one-tap saving.' : 'Add Ghast to your home screen to share links and photos from any app.'}</span>
      {prompt && <button className="btn quiet" onClick={install}>Add</button>}
      <button className="icon" onClick={hide} aria-label="Dismiss home screen hint" title="Dismiss"><Icon d={I.close} size={12} /></button>
    </div>
  );
}

interface ExploreRoom { handle: string; name: string; slug: string; title: string; note: string; updatedAt: string; count: number; covers: string[] }
export interface OpenArchiveWork {
  id: number;
  imageId: string;
  title: string;
  artist: string;
  date: string;
  kind: string;
  sourceUrl: string;
  thumbUrl: string;
  imageUrl: string;
}
type ExploreTrouble = 'unreachable' | 'signed-out' | 'missing' | 'refused';

const exploreHost = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');
const isLocalHost = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url);
const countWords = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/**
 * Shared -> Explore: curated public Ghast gardens (excluding raw inbox rooms) with instant local filtering
 * and debounced live search across CC0 public-domain museum archives (Art Institute of Chicago) for 1-tap saving.
 */
function ExploreView({ state, go, onAccount, onSaveOpenWork, phoneNewcomer }: {
  state: AppState; go: (w: Where) => void; onAccount: () => void; onSaveOpenWork?: (work: OpenArchiveWork) => Promise<boolean>; phoneNewcomer?: boolean;
}) {
  const [tick, setTick] = useState(0);
  const [ended, setEnded] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [res, setRes] = useState<{ key: string; rooms: ExploreRoom[] | null; error: string | null; code: ExploreTrouble | null }>({ key: '', rooms: null, error: null, code: null });
  const [connected, setConnected] = useState<Connected[]>([]);
  const [search, setSearch] = useState('');
  const [openWorks, setOpenWorks] = useState<OpenArchiveWork[]>([]);
  const [openBusy, setOpenBusy] = useState(false);
  const [openDone, setOpenDone] = useState(false);
  const [savingIds, setSavingIds] = useState<Set<number>>(() => new Set());
  const [savedIds, setSavedIds] = useState<Set<number>>(() => new Set());

  const signedIn = !!state.account;
  const base = state.account?.url || state.serviceURL;
  const offline = !online && !isLocalHost(base);

  useEffect(() => {
    const f = () => setOnline(navigator.onLine);
    window.addEventListener('online', f); window.addEventListener('offline', f);
    return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, []);
  const wasOnline = useRef(online);
  useEffect(() => { if (online && !wasOnline.current) setTick(t => t + 1); wasOnline.current = online; }, [online]);
  useEffect(() => { if (signedIn) setEnded(false); }, [signedIn]);

  const fetchKey = base && !offline ? `/api/explore#${tick}` : '';
  useEffect(() => {
    if (!fetchKey) return;
    let live = true;
    call('remote', '/api/explore').then((r: any) => {
      if (r?.code === 'signed-out') setEnded(true);
      if (!live) return;
      if (r?.error) setRes({ key: fetchKey, rooms: null, error: r.error, code: r.code ?? 'refused' });
      else setRes({ key: fetchKey, rooms: Array.isArray(r?.rooms) ? r.rooms : [], error: null, code: null });
    });
    return () => { live = false; };
  }, [fetchKey]);

  useEffect(() => {
    if (!signedIn || offline) return;
    let live = true;
    call('remote', '/api/connections').then((r: any) => {
      if (!live || r?.error || !Array.isArray(r?.connections) || !r.connections.length) return;
      setConnected(r.connections.map((c: any) => ({ ...c, id: `${c.handle}/${c.slug}/${c.block}` })));
      call('connectionsSeen', r.until);
    });
    return () => { live = false; };
  }, [signedIn, offline]);

  const q = search.trim();
  useEffect(() => {
    if (q.length < 2 || !signedIn || offline || !base) {
      setOpenWorks([]); setOpenBusy(false); setOpenDone(false);
      return;
    }
    const ctrl = new AbortController();
    setOpenBusy(true); setOpenDone(false);
    const timer = window.setTimeout(async () => {
      try {
        const endpoint = onWeb ? `/api/open/search?q=${encodeURIComponent(q)}` : `${base}/api/open/search?q=${encodeURIComponent(q)}`;
        const r = await fetch(endpoint, { credentials: 'same-origin', signal: ctrl.signal });
        if (!r.ok) { if (!ctrl.signal.aborted) { setOpenWorks([]); setOpenDone(true); } return; }
        const body = await r.json().catch(() => null);
        if (!ctrl.signal.aborted) {
          setOpenWorks(Array.isArray(body?.works) ? body.works : []);
          setOpenDone(true);
        }
      } catch {
        if (!ctrl.signal.aborted) { setOpenWorks([]); setOpenDone(true); }
      } finally {
        if (!ctrl.signal.aborted) setOpenBusy(false);
      }
    }, 350);
    return () => { window.clearTimeout(timer); ctrl.abort(); };
  }, [q, signedIn, offline, base]);

  const saveWork = async (work: OpenArchiveWork) => {
    if (!onSaveOpenWork || savingIds.has(work.id) || savedIds.has(work.id)) return;
    setSavingIds(prev => new Set(prev).add(work.id));
    try {
      const ok = await onSaveOpenWork(work);
      if (ok) setSavedIds(prev => new Set(prev).add(work.id));
    } finally {
      setSavingIds(prev => { const next = new Set(prev); next.delete(work.id); return next; });
    }
  };

  if (!base) return (
    <Empty title="Sign in to explore">
      <p className="quiet">Public gardens live on a Ghast service.</p>
      <button className="btn primary" onClick={onAccount}>Sign in</button>
    </Empty>
  );

  const me = state.account;
  const bar = (
    <div className="people-bar">
      {!phoneNewcomer && <div className="seg people-seg">
        <button className="on" onClick={() => go({ at: 'explore' })}>Explore</button>
        <button onClick={() => go({ at: 'following' })}>Following</button>
      </div>}
      {offline ? <span className="people-state">Offline</span>
        : me ? <button className="people-state" onClick={() => go({ at: 'me' })} title="Your page">@{me.handle}{!onWeb && <span>{exploreHost(me.url)}</span>}</button>
        : <span className="people-state">Browsing as guest<button className="link" onClick={onAccount}>Sign in</button></span>}
    </div>
  );

  if (offline) return <>{bar}<Empty title="Offline">
    <p className="quiet">Your library works offline. Shared gardens return when connected.</p>
    <button className="btn" onClick={() => setTick(t => t + 1)}>Try again</button>
  </Empty></>;
  if ((ended || state.sessionEnded) && !signedIn) return <>{bar}<Empty title="Session ended">
    <p className="quiet">Sign in again to sync. Nothing was lost.</p>
    <button className="btn primary" onClick={onAccount}>Sign in</button><button className="btn" onClick={() => { setEnded(false); call('sessionSeen'); setTick(t => t + 1); }}>Browse Explore</button>
  </Empty></>;

  const loading = !!fetchKey && res.key !== fetchKey;
  if (!loading && res.error) return <>{bar}<Empty title={res.code === 'unreachable' ? `Couldn’t reach ${exploreHost(base)}` : 'Could not load'}>
    <p className="quiet">{res.error}{res.code === 'unreachable' ? ' Your local library is unaffected.' : ''}</p>
    <button className="btn" onClick={() => setTick(t => t + 1)}>Try again</button>
  </Empty></>;
  if (loading || !res.rooms) return <>{bar}<Skeleton kind="covers" n={6} label={`Fetching from ${exploreHost(base)}`} /></>;

  const curated = res.rooms.filter(r => r.slug !== 'inbox');
  const ql = q.toLowerCase();
  const gardens = ql
    ? curated.filter(r => `${r.title} ${r.handle} ${r.name} ${r.note}`.toLowerCase().includes(ql))
    : curated;

  return (
    <>
      {bar}
      <ConnectedLines list={connected} go={go} />
      <label className="explore-search">
        <Icon d={I.search} size={15} />
        <input
          value={search}
          aria-label="Search gardens and open archives"
          placeholder="Search gardens & open archives…"
          spellCheck={false}
          onChange={e => setSearch(e.target.value)}
          onKeyDown={e => { if (e.key === 'Escape' && search) { e.stopPropagation(); setSearch(''); } }}
        />
        {search && <button type="button" className="icon" onClick={() => setSearch('')} aria-label="Clear search" title="Clear"><Icon d={I.close} size={11} /></button>}
      </label>

      {gardens.length > 0 ? (
        <section className="chans" aria-label="Public Ghast gardens">
          {gardens.map(r => (
            <div className="chan" key={r.handle + r.slug}>
              <button className="chan-card cover-card room-card" onClick={() => go({ at: 'room', handle: r.handle, slug: r.slug })}>
                <CoverArt seed={`${r.handle}/${r.slug}`} files={r.covers} src={picture} empty="" />
                <span className="cc-body"><b>{r.title}</b><span className="cc-meta">@{r.handle} · {countWords(r.count, 'item')}</span></span>
              </button>
            </div>
          ))}
        </section>
      ) : q ? (
        <p className="explore-none">No gardens match “{q}”.</p>
      ) : (
        <Empty title="No public gardens yet">
          <p className="quiet">Publish any collection to share it here.</p>
        </Empty>
      )}

      {q.length >= 2 && (
        <section className="explore-open" aria-label="Open archive · Art Institute of Chicago">
          <div className="explore-open-head">
            <h3 className="explore-sub">Open archive · Art Institute of Chicago</h3>
            <span className="explore-open-src">CC0</span>
          </div>
          {!signedIn ? (
            <p className="explore-open-note">Sign in to search open archives. <button type="button" className="link" onClick={onAccount}>Sign in</button></p>
          ) : openBusy ? (
            <p className="explore-open-note" role="status">Searching open archive…</p>
          ) : openWorks.length > 0 ? (
            <ul className="open-grid">
              {openWorks.map(w => {
                const isSaving = savingIds.has(w.id);
                const isSaved = savedIds.has(w.id);
                const imgSrc = onWeb ? w.thumbUrl : `${base}${w.thumbUrl}`;
                const attribution = [w.artist, w.date].filter(Boolean).join(' · ') || w.kind || 'Public domain';
                return (
                  <li key={w.id} className="open-card">
                    <div className="open-frame">
                      <img src={imgSrc} alt={w.title} loading="lazy" decoding="async" />
                    </div>
                    <div className="open-body">
                      <div className="open-copy">
                        <b className="open-title" title={w.title}>{w.title}</b>
                        <span className="open-meta" title={attribution}>{attribution}</span>
                      </div>
                      <button
                        type="button"
                        className={`open-save-btn${isSaved ? ' saved' : ''}`}
                        disabled={isSaving || isSaved}
                        onClick={() => saveWork(w)}
                        aria-label={isSaved ? `Saved ${w.title}` : `Save ${w.title} to Ghast`}
                      >
                        {isSaving ? 'Saving…' : isSaved ? 'Saved' : '+ Save'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : openDone ? (
            <p className="explore-open-note">No works found for “{q}”.</p>
          ) : null}
        </section>
      )}
    </>
  );
}

void displayTitle;
