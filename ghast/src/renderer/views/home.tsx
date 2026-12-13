import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { FIND_COLORS } from '../../core/find';
import { projectStats } from '../../core/sense';
import { reorder } from '../../core/select';
import { Entry, ProjectMeta, RoomKind, ThemeBoard, byTime, displayTitle, isAutomatic, own } from '../../core/types';
import { ROOM_KINDS, Room, addRoom, kindOf, roomEntries, roomFace } from '../../core/rooms';
import { Connected } from '../../core/rewards';
import { AppState, call, fmtDay, media, onWeb, picture } from '../api';
import { useLayer, useScrim, useSheetDrag } from '../dialog';
import { nativeHaptic } from '../native-bridge';
import { ColorLoupeIcon, Empty, Icon, I, Pop, Skeleton, press } from '../parts';
import { ImageQuery, extractImageSignature } from '../colours';
import { CoverArt, coverItems } from '../cover';
import { ArenaSheet } from './arena';
import { BlockList, ViewOptions, applyView } from './blocks';
import { People, Where } from './people';
import { ConnectedLines } from './profile';
import { ProvenanceRail } from './provenance';
import { SharedWithYouShelf } from './collab';
import { Seasons } from './seasons';
import { ShareSheet, whoCanSee } from './share';

/** Key in state.themes holding the person's custom Library order of user collections. */
export const PROJECTS_ORDER_KEY = '__ghast_projects__';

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
export interface ExploreInit { q?: string; color?: string; colorOpen?: boolean; seq: number }

export function Home({ state, where, go, onAccount, onSettings, exploreInit, frame, view, rooms, saveRooms, room, setRoom, toast, entries, projects, query, opts, showWhys = false, onProject, onOpen, onOpenCollab, onMenu, onRemoveExamples, onNew, onNewSheet, inbox, onRecap, onRenameProject, onDeleteProject, onShareProject, onReorderProjects }: {
  state: AppState; where: Where; go: (w: Where) => void; onAccount: () => void; onSettings?: () => void; exploreInit?: ExploreInit | null; frame?: import('../../core/frame').FrameStyle;
  view: LibView; setView: (v: LibView) => void; rooms: Room[]; saveRooms: (r: Room[]) => void; room: string | null; setRoom: (id: string | null) => void; toast: (t: string) => void; entries: Entry[]; projects: ProjectMeta[]; query: string; opts: ViewOptions; showWhys?: boolean;
  onProject: (name: string) => void; onOpen: (id: string, e?: React.MouseEvent) => void; onOpenCollab?: (id: string) => void; onMenu: (id: string, e: React.MouseEvent) => void; onRemoveExamples: () => void;
  /** Starts a project by name, from the New project tile. */
  onNew?: (name: string) => void;
  /** Opens the Cosmos-inspired New Collection modal sheet. */
  onNewSheet?: () => void;
  /** Where things land when nothing else is said: it comes first. */
  inbox?: string | null;
  onRecap?: () => void;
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
  // The shipped examples are shown, marked, and never counted: every figure here is the person's own work.
  const mine = useMemo(() => own(entries), [entries]);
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
      m.set(proj, orderProjectEntries(list, state.themes[proj]));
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
  // Every project is a cover: full-bleed collage of its latest four captures, crisp Inter title, and effortless direct actions.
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
          <CoverArt seed={s.name} files={(recent.get(s.name) ?? []).filter(e => e.imageFile).slice(0, 3).map(e => e.imageFile!)} items={coverItems(recent.get(s.name) ?? [])} theme={looks.get(s.name)} picture={covers.get(s.name)} empty="" />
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
            {s.count > 0 ? <span className="cc-meta">{plural(s.count, 'item')}</span> : first ? <span className="cc-meta">Where new things land</span> : <span className="cc-meta">Empty</span>}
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
  const newTile = (onNewSheet || onNew) && (
    <div className="chan" key="+new">
      {!onNewSheet && naming && onNew
        ? <div className="chan-card cover-card new naming"><span className="cc-art new-art"><span className="cc-plus"><Icon d={I.plus} size={18} /></span></span>
            <input autoFocus className="cc-new-name" aria-label="Name the new collection" placeholder="Name it" onBlur={e => { if (!e.target.value.trim()) setNaming(false); }}
              onKeyDown={e => { if (e.key === 'Enter') { const v = (e.target as HTMLInputElement).value; if (v.trim()) { setNaming(false); onNew(v); } } else if (e.key === 'Escape') { e.stopPropagation(); setNaming(false); } }} /></div>
        : <button className="chan-card cover-card new new-project" onClick={() => onNewSheet ? onNewSheet() : setNaming(true)}><span className="cc-art new-art"><span className="cc-plus"><Icon d={I.plus} size={18} /></span></span><span className="cc-body"><b>New collection</b><span className="cc-meta">Give it a name</span></span></button>}
    </div>
  );

  return (
    <div className="home">
      {view === 'projects' && (
        <section className="chans" aria-label="Collections">
          {inboxStat && chan(inboxStat, true)}
          {rest.map(s => chan(s))}
          {yours.length < 4 && newTile}
          {shipped.length > 0 && <div className="ex-band" role="group" aria-label="Example projects">
            <span className="f-label">Examples</span>
            <p>To look around in. Not your work, and never counted.</p>
            <button className="btn" onClick={onRemoveExamples}>Remove the examples</button>
          </div>}
          {shipped.map(s => chan(s))}
        </section>
      )}
      {view === 'projects' && <SharedWithYouShelf state={state} onOpenCollab={onOpenCollab} />}
      {view === 'projects' && onWeb && <HomeScreenHint />}
      {view === 'projects' && onRecap && mine.length > 0 && <p className="lib-foot"><button className="link" onClick={onRecap}>Recap &amp; Year in review</button></p>}

      {/* Explore: pure visual discovery and Following. */}
      {view === 'shared' && (
        <section className="shared-sec shared-discover people" aria-labelledby="sh-people">
          <h2 id="sh-people" className="shared-sr">Explore</h2>
          {where.at === 'explore'
            ? <ExploreView state={state} go={go} onAccount={onAccount} onProject={onProject} toast={toast} inbox={inbox} exploreInit={exploreInit} />
            : <People state={state} where={where} go={go} rooms={rooms} onAccount={onAccount} onOpen={id => onOpen(id)} onOpenCollab={onOpenCollab} onSettings={onSettings} toast={toast} />}
        </section>
      )}
      {view === 'people' && <section className="people">
        {where.at === 'explore'
          ? <ExploreView state={state} go={go} onAccount={onAccount} onProject={onProject} toast={toast} inbox={inbox} exploreInit={exploreInit} />
          : <People state={state} where={where} go={go} rooms={rooms} onAccount={onAccount} onOpen={id => onOpen(id)} onOpenCollab={onOpenCollab} onSettings={onSettings} toast={toast} />}
      </section>}
      {view === 'rooms' && <Rooms state={state} account={state.account} onAccount={onAccount} onOpenCollab={onOpenCollab} rooms={rooms} save={saveRooms} open={room} setOpen={setRoom} entries={entries} opts={opts} showWhys={showWhys} onOpen={onOpen} onMenu={onMenu} toast={toast} />}

      {view === 'blocks' && (all.length ? <BlockList list={all} view={opts} showWhys={showWhys} onOpen={onOpen} onMenu={onMenu} />
        : <Empty title="Nothing matches"><p className="quiet">Try fewer words, or change what the view shows.</p></Empty>)}

      {view === 'recap' && <Seasons entries={mine} frame={frame} onOpen={id => onOpen(id)} toast={toast} />}
    </div>
  );
}

/**
 * Shared collections: curated sets gathered from across your library that can be published as a live page.
 */
function Rooms({ account, onAccount, onOpenCollab, rooms, save, open, setOpen, entries, opts, showWhys = false, onOpen, onMenu, toast, state }: {
  /** For sharing a room with a team. */
  state?: AppState;
  account: AppState['account']; onAccount: () => void; onOpenCollab?: (id: string) => void; rooms: Room[]; save: (r: Room[]) => void; open: string | null; setOpen: (id: string | null) => void; entries: Entry[]; opts: ViewOptions; showWhys?: boolean;
  onOpen: (id: string, e?: React.MouseEvent) => void; onMenu: (id: string, e: React.MouseEvent) => void; toast: (t: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [roomPop, setRoomPop] = useState<'more' | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [sharing, setSharing] = useState(false);
  useEffect(() => { setRoomPop(null); setConfirmClose(false); setSharing(false); }, [open]);
  // A menu goes with Escape or a press anywhere outside the row it came from; nothing is laid over the page to catch that press.
  useEffect(() => { if (!roomPop) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { setRoomPop(null); setConfirmClose(false); } }, p = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.('.room-acts')) { setRoomPop(null); setConfirmClose(false); } }; window.addEventListener('keydown', k); window.addEventListener('pointerdown', p, true); return () => { window.removeEventListener('keydown', k); window.removeEventListener('pointerdown', p, true); }; }, [roomPop]);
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
    const ensureRoomPublished = async (): Promise<string | null> => {
      if (room.pub?.slug) return room.pub.slug;
      if (!account) return null;
      setBusy(true);
      const r = await call('publishOnline', room.id, 'link').finally(() => setBusy(false));
      if (!r || r.error) {
        if (r?.error) toast(r.error);
        return null;
      }
      return r.pub?.slug ?? null;
    };
    return (
      <section className="room" key={room.id}>
        {/* The collection's head is its cover: its name and note set on the colour its pictures give, the pictures beside them. */}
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
            <button className="btn primary share-btn" aria-haspopup="dialog" onClick={() => { setRoomPop(null); setConfirmClose(false); setSharing(true); }}><Icon d={I.share} size={14} />Share</button>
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
        {sharing && state && <ShareSheet state={state} what="room" title={room.title} bio={room.note} entries={list} how={room.pub ? (linked ? 'link' : 'public') : 'private'} url={room.pub?.url} busy={busy} count={list.length}
          roomSlug={room.pub?.slug}
          ensurePublished={ensureRoomPublished}
          onOpenCollab={onOpenCollab}
          blocked={list.length || room.pub ? undefined : 'An empty collection has no page to give. Put something in it first.'}
          setHow={h => h === 'private' ? unpublish() : publish(h)} team={{ what: 'room', refName: room.id }} onAccount={onAccount} onClose={() => setSharing(false)} toast={toast} />}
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
interface DiscoverGardenCover {
  thumbUrl: string;
  title: string;
  palette?: string;
}
interface DiscoverGarden {
  handle: string;
  title: string;
  note: string;
  palette: string[];
  count: number;
  covers?: DiscoverGardenCover[];
}
interface DiscoverItem {
  id: string;
  title: string;
  creator: string;
  source: string;
  sourceLabel: string;
  sourceUrl: string;
  kind: 'image' | 'video';
  thumbUrl: string;
  mediaUrl: string;
  posterUrl?: string;
  width?: number;
  height?: number;
  palette: string[];
  tags: string[];
  garden?: string;
}
interface DiscoverArenaChannel {
  slug: string;
  title: string;
  author: string;
  length: number;
  url: string;
}
type DiscoverSource = 'all' | 'gardens' | 'arena' | 'open';
type ExploreTrouble = 'unreachable' | 'signed-out' | 'missing' | 'refused';
type DiscoverTopic = { id: string; label: string; kind: 'featured' | 'garden' };

const DISCOVER_TOPICS: readonly DiscoverTopic[] = [
  { id: 'featured', label: 'Featured', kind: 'featured' },
  { id: 'light', label: 'Light', kind: 'garden' },
  { id: 'architecture', label: 'Architecture', kind: 'garden' },
  { id: 'film', label: 'Film', kind: 'garden' },
  { id: 'print', label: 'Print', kind: 'garden' },
  { id: 'interiors', label: 'Interiors', kind: 'garden' },
  { id: 'objects', label: 'Objects', kind: 'garden' },
  { id: 'nature', label: 'Nature', kind: 'garden' },
  { id: 'type', label: 'Type', kind: 'garden' },
];

const DISCOVER_SOURCES: readonly { id: DiscoverSource; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'gardens', label: 'Gardens' },
  { id: 'arena', label: 'Are.na' },
  { id: 'open', label: 'Museums' },
];

const DEFAULT_STAFF_GARDENS: readonly DiscoverGarden[] = [
  { handle: 'light', title: 'Light', note: 'Atmosphere, shadow, dusk and glare.', palette: ['#e4964c', '#1f2b38', '#f2e7d5'], count: 0, covers: [] },
  { handle: 'architecture', title: 'Architecture', note: 'Concrete, glass, courtyards and structure.', palette: ['#8d867d', '#242629', '#dcd6cc'], count: 0, covers: [] },
  { handle: 'film', title: 'Film', note: 'Looping motion, quiet frames and cinema.', palette: ['#2e4052', '#c85a32', '#17191c'], count: 0, covers: [] },
  { handle: 'print', title: 'Print', note: 'Posters, risograph, woodblocks and paper.', palette: ['#c45335', '#ece7de', '#1c2433'], count: 0, covers: [] },
  { handle: 'interiors', title: 'Interiors', note: 'Rooms, timber, daylight and stillness.', palette: ['#b89b78', '#3c3128', '#ede6da'], count: 0, covers: [] },
  { handle: 'objects', title: 'Objects', note: 'Ceramics, brass, tools and industrial form.', palette: ['#7c644f', '#1d6f52', '#e5dfd6'], count: 0, covers: [] },
  { handle: 'nature', title: 'Nature', note: 'Botanicals, water, stone and horizon.', palette: ['#1d6f52', '#7d9986', '#d6cbb8'], count: 0, covers: [] },
  { handle: 'type', title: 'Type', note: 'Letterforms, signage, grids and book pages.', palette: ['#161616', '#d69b3a', '#ece7de'], count: 0, covers: [] },
];

const HEX6 = /^#[0-9a-f]{6}$/i;
const exploreHost = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');
const isLocalHost = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url);
const countWords = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Progressive-enhancement View Transition helper honoring prefers-reduced-motion. */
function startTransitionView(cb: () => void): void {
  const doc = typeof document !== 'undefined'
    ? (document as Document & { startViewTransition?: (update: () => void) => { finished?: Promise<void> } })
    : null;
  if (!doc || typeof doc.startViewTransition !== 'function' || prefersReducedMotion()) {
    cb();
    return;
  }
  try {
    doc.startViewTransition(() => {
      try { flushSync(cb); } catch { cb(); }
    });
  } catch {
    cb();
  }
}
const resolveDiscoverUrl = (raw: string | undefined, base: string) => {
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  return onWeb ? raw : `${base.replace(/\/$/, '')}${raw.startsWith('/') ? '' : '/'}${raw}`;
};

type AiFilterMode = 'show' | 'blur' | 'hide';
const AI_FILTER_KEY = 'ghast.aiFilter';
const AI_ITEM_RE = /\b(ai[\s-]?generated|ai[\s-]?art|ai[\s-]?image|ai[\s-]?illustration|ai[\s-]?render|ai[\s-]?photo|generative[\s-]?ai|midjourney|dall[\s-]?e|stable[\s-]?diffusion|sdxl|comfyui|adobe[\s-]?firefly|leonardo\.?ai|runway[\s-]?ml|text[\s-]?to[\s-]?image|synthetic[\s-]?media)\b/i;
const AI_TAG_EXACT = new Set([
  'ai', 'ai-art', 'ai-generated', 'aiart', 'aigenerated', 'midjourney',
  'dalle', 'dall-e', 'stable-diffusion', 'stablediffusion', 'sdxl',
  'comfyui', 'generative-ai', 'synthetic-media',
]);

const parseAiFilter = (v: unknown): AiFilterMode | null =>
  v === 'blur' || v === 'hide' || v === 'show' ? v : null;

const readStoredAiFilter = (): AiFilterMode | null => {
  try { return parseAiFilter(localStorage.getItem(AI_FILTER_KEY)); } catch { return null; }
};

function isAiGeneratedItem(item: DiscoverItem): boolean {
  if (item.tags?.some(t => AI_TAG_EXACT.has(t.trim().toLowerCase()) || AI_ITEM_RE.test(t))) return true;
  const text = `${item.title || ''} ${item.creator || ''} ${item.sourceLabel || ''}`;
  return AI_ITEM_RE.test(text);
}

/** Uncropped discovery image with gentle opacity fade-in and fallback URL support. */
function DiscoverImage({ src, fallbackSrc, alt, aspect, eager, onFail }: { src: string; fallbackSrc?: string; alt: string; aspect?: string; eager?: boolean; onFail?: () => void }) {
  const ref = useRef<HTMLImageElement>(null);
  const [cur, setCur] = useState(src);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setCur(prev => {
      if (prev !== src) setLoaded(false);
      return src;
    });
  }, [src]);
  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth > 0) setLoaded(true);
  }, [cur]);
  return (
    <img
      ref={ref}
      src={cur}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      className={loaded ? 'loaded' : undefined}
      style={aspect ? { aspectRatio: aspect } : undefined}
      onLoad={() => setLoaded(true)}
      onError={() => {
        if (fallbackSrc && cur !== fallbackSrc) setCur(fallbackSrc);
        else { setLoaded(true); onFail?.(); }
      }}
    />
  );
}

/** Muted looping video card: plays on-screen, pauses off-screen and under prefers-reduced-motion with a crisp 24×24 play glyph. */
function DiscoverVideo({ src, poster, alt, aspect, onFail }: { src: string; poster?: string; alt: string; aspect?: string; onFail?: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    setLoaded(v.readyState >= 2);
    const syncPlay = (visible: boolean) => {
      if (visible && !document.hidden && !prefersReducedMotion()) {
        v.muted = true;
        const p = v.play();
        if (p) p.then(() => setPaused(false)).catch(() => setPaused(true));
      } else {
        if (!v.paused) v.pause();
        setPaused(true);
      }
    };
    let inView = true;
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(entries => { inView = !!entries[0]?.isIntersecting; syncPlay(inView); }, { rootMargin: '80px' })
      : null;
    if (io) io.observe(v);
    else syncPlay(true);
    const vis = () => syncPlay(inView);
    document.addEventListener('visibilitychange', vis);
    return () => { io?.disconnect(); document.removeEventListener('visibilitychange', vis); };
  }, [src]);
  return (
    <>
      <video
        ref={ref}
        src={src}
        poster={poster}
        aria-label={alt}
        className={loaded ? 'loaded' : undefined}
        style={aspect ? { aspectRatio: aspect } : undefined}
        onLoadedData={() => setLoaded(true)}
        onError={() => onFail?.()}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
        preload="metadata"
        autoPlay
        muted
        loop
        playsInline
      />
      {paused && (
        <span className="disc-vid-badge" aria-hidden="true">
          <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><path d="M2.5 1.5v7l6-3.5Z" /></svg>
        </span>
      )}
    </>
  );
}

/** Pure zero-clutter uncropped masonry artwork tile: artwork only at rest, clean 38% hover scrim on fine pointers. */
function DiscoverTile({ item, base, isSaving, isSaved, aiBlurred = false, onRevealAi, onOpen, onSave }: {
  item: DiscoverItem;
  base: string;
  isSaving: boolean;
  isSaved: boolean;
  aiBlurred?: boolean;
  onRevealAi?: (id: string) => void;
  onOpen: (item: DiscoverItem) => void;
  onSave: (item: DiscoverItem) => void;
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [item.id, item.thumbUrl, item.mediaUrl]);
  if (broken) return null;
  const tone = item.palette?.[0] && HEX6.test(item.palette[0]) ? item.palette[0] : '';
  const frameStyle: React.CSSProperties | undefined = tone
    ? { background: `color-mix(in srgb, ${tone} 28%, var(--raised))` }
    : undefined;
  const aspect = item.width && item.height && item.width > 0 && item.height > 0
    ? `${item.width} / ${item.height}`
    : undefined;
  const thumbSrc = resolveDiscoverUrl(item.thumbUrl || item.mediaUrl, base);
  const mediaSrc = resolveDiscoverUrl(item.mediaUrl || item.thumbUrl, base);
  const posterSrc = resolveDiscoverUrl(item.posterUrl || item.thumbUrl, base);
  const baseLabel = item.source === 'staff' && item.garden
    ? `@${item.garden}`
    : (item.sourceLabel || (item.garden ? `@${item.garden}` : item.source));
  const hoverLabel = !baseLabel.startsWith('@') && item.sourceUrl ? `${baseLabel} ↗` : baseLabel;

  return (
    <article className={`disc-card${isSaved ? ' is-saved' : ''}${aiBlurred ? ' ai-blurred' : ''}`}>
      <div
        className="disc-frame"
        style={frameStyle}
        {...press(
          () => (aiBlurred && onRevealAi ? onRevealAi(item.id) : onOpen(item)),
          aiBlurred ? `Reveal AI-generated item ${item.title}` : `Inspect ${item.title}`,
        )}
      >
        {item.kind === 'video' ? (
          <DiscoverVideo src={mediaSrc} poster={posterSrc} alt={item.title} aspect={aspect} onFail={() => setBroken(true)} />
        ) : (
          <DiscoverImage src={thumbSrc} fallbackSrc={mediaSrc} alt={item.title} aspect={aspect} onFail={() => setBroken(true)} />
        )}
        {aiBlurred && (
          <span className="disc-ai-veil" aria-hidden="true">
            <span className="disc-ai-pill">AI · Reveal</span>
          </span>
        )}
        <span className="disc-scrim" aria-hidden="true" />
        <span className="disc-hover-src" aria-hidden="true">{hoverLabel}</span>
      </div>
      {!aiBlurred && (
        <button
          type="button"
          className={`disc-save-pill${isSaved ? ' saved' : ''}`}
          disabled={isSaved || isSaving}
          onClick={e => { e.stopPropagation(); onSave(item); }}
          aria-label={isSaved ? `Kept ${item.title}` : `Keep ${item.title} in your Ghast`}
        >
          <span className="disc-save-ico" aria-hidden="true">{isSaved ? '✓' : '+'}</span>
          <span className="disc-save-txt">{isSaved ? 'Kept' : 'Keep'}</span>
        </button>
      )}
    </article>
  );
}

/** Cosmos-caliber split-pane Discover Detail Overlay with interactive colour/tag filters and live "More like this" masonry. */
function DiscoverDetail({ item, canGoBack, base, savingIds, savedIds, aiFilter, revealedAiIds, onRevealAi, onBack, onClose, onSave, onNavigate, onPickColor, onPickTag, onPickGarden, onOpenGarden, onSimilar }: {
  item: DiscoverItem;
  canGoBack: boolean;
  base: string;
  savingIds: Set<string>;
  savedIds: Set<string>;
  aiFilter: AiFilterMode;
  revealedAiIds: Set<string>;
  onRevealAi: (id: string) => void;
  onBack: () => void;
  onClose: () => void;
  onSave: (item: DiscoverItem) => void;
  onNavigate: (next: DiscoverItem) => void;
  onPickColor: (hex: string) => void;
  onPickTag: (tag: string) => void;
  onPickGarden: (handle: string) => void;
  onOpenGarden: (handle: string, slug: string) => void;
  onSimilar: (item: DiscoverItem) => void;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useLayer(sheetRef, () => closeRef.current());
  useSheetDrag(sheetRef, () => closeRef.current());
  useScrim(.46);

  const mediaSrc = resolveDiscoverUrl(item.mediaUrl || item.thumbUrl, base);
  const thumbSrc = resolveDiscoverUrl(item.thumbUrl || item.mediaUrl, base);
  const posterSrc = resolveDiscoverUrl(item.posterUrl || item.thumbUrl, base);

  const [stageSrc, setStageSrc] = useState(mediaSrc);
  const [moreItems, setMoreItems] = useState<DiscoverItem[]>([]);
  const [moreBusy, setMoreBusy] = useState(true);

  useEffect(() => {
    setStageSrc(mediaSrc);
    if (backdropRef.current) backdropRef.current.scrollTop = 0;
  }, [item.id, mediaSrc]);

  useEffect(() => {
    const ctrl = new AbortController();
    setMoreBusy(true);
    setMoreItems([]);
    const path = `/api/discover?similar=${encodeURIComponent(item.id)}&limit=15`;
    const endpoint = onWeb ? path : `${base.replace(/\/$/, '')}${path}`;
    fetch(endpoint, { credentials: 'same-origin', signal: ctrl.signal })
      .then(r => (r.ok ? r.json() : null))
      .then(body => {
        if (ctrl.signal.aborted) return;
        const list = Array.isArray(body?.items) ? (body.items as DiscoverItem[]).filter(x => x.id !== item.id) : [];
        setMoreItems(list);
      })
      .catch(() => { /* degrade silently */ })
      .finally(() => { if (!ctrl.signal.aborted) setMoreBusy(false); });
    return () => ctrl.abort();
  }, [item.id, base]);

  const isSaving = savingIds.has(item.id);
  const isSaved = savedIds.has(item.id);
  const swatches = (item.palette ?? []).filter(h => HEX6.test(h)).slice(0, 6);
  const tags = (item.tags ?? []).filter(Boolean).slice(0, 12);
  const tone = swatches[0] ?? '';
  const stageBg: React.CSSProperties | undefined = tone
    ? { background: `color-mix(in srgb, ${tone} 14%, var(--raised))` }
    : undefined;
  const sourceText = item.sourceLabel || (item.garden ? `@${item.garden}` : item.source);
  const gardenNorm = (item.garden ?? '').trim().toLowerCase();
  const srcNorm = sourceText.trim().replace(/^@/, '').toLowerCase();
  const showSource = Boolean(sourceText) && (!gardenNorm || srcNorm !== gardenNorm);
  const visibleMore = aiFilter === 'hide' ? moreItems.filter(x => !isAiGeneratedItem(x)) : moreItems;

  const modal = (
    <div
      className="disc-detail-backdrop"
      ref={backdropRef}
      onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={sheetRef}
        tabIndex={-1}
        className="disc-detail-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={item.title}
      >
        <header className="disc-detail-bar">
          {canGoBack ? (
            <button type="button" className="disc-detail-back" onClick={onBack}>
              <Icon d={I.back} size={14} />
              <span>Back</span>
            </button>
          ) : (
            <button type="button" className="disc-detail-back" onClick={onClose} aria-label="Close detail">
              <Icon d={I.back} size={14} />
              <span>Explore</span>
            </button>
          )}
          <span className="nc-grab disc-detail-grab" aria-hidden="true" />
          {canGoBack && (
            <div className="disc-detail-bar-right">
              <button type="button" className="disc-detail-close" onClick={onClose} aria-label="Close detail">
                <Icon d={I.close} size={14} />
              </button>
            </div>
          )}
        </header>

        <div className="disc-detail-split">
          <div className="disc-detail-stage" style={stageBg}>
            {item.kind === 'video' ? (
              <video
                key={mediaSrc}
                src={mediaSrc}
                poster={posterSrc}
                aria-label={item.title}
                controls={false}
                autoPlay
                muted
                loop
                playsInline
              />
            ) : (
              <img
                key={stageSrc}
                src={stageSrc}
                alt={item.title}
                decoding="async"
                onError={() => { if (thumbSrc && stageSrc !== thumbSrc) setStageSrc(thumbSrc); }}
              />
            )}
          </div>

          <aside className="disc-detail-rail">
            <div className="disc-detail-head">
              <h2 className="disc-detail-title">{item.title}</h2>
              <div className="disc-detail-by">
                {item.creator && <span className="disc-detail-creator">{item.creator}</span>}
                {item.garden && (
                  <button
                    type="button"
                    className="disc-detail-garden"
                    onClick={() => onPickGarden(item.garden!)}
                  >
                    @{item.garden}
                  </button>
                )}
                {showSource && (item.sourceUrl ? (
                  <a
                    className="disc-detail-src-link"
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    onClick={e => { e.preventDefault(); call('openExternal', item.sourceUrl); }}
                  >
                    {sourceText} ↗
                  </a>
                ) : (
                  <span className="disc-detail-src-plain">{sourceText}</span>
                ))}
              </div>
            </div>

            <div className="disc-detail-cta">
              <button
                type="button"
                className={`disc-detail-save${isSaved ? ' saved' : ''}`}
                disabled={isSaved || isSaving}
                onClick={() => onSave(item)}
              >
                {isSaved ? '✓ Kept' : '+ Keep in Ghast'}
              </button>
              <button
                type="button"
                className="disc-detail-sim"
                onClick={() => onSimilar(item)}
              >
                Similar
              </button>
            </div>

            {swatches.length > 0 && (
              <div className="disc-detail-group">
                <span className="disc-detail-label">Palette</span>
                <div className="disc-detail-palette">
                  {swatches.map(hex => (
                    <button
                      key={hex}
                      type="button"
                      className="disc-detail-swatch"
                      onClick={() => onPickColor(hex)}
                      title={`Filter Explore by ${hex.toUpperCase()}`}
                      aria-label={`Filter Explore by colour ${hex}`}
                    >
                      <i style={{ background: hex }} aria-hidden="true" />
                      <span>{hex.toUpperCase()}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {tags.length > 0 && (
              <div className="disc-detail-group">
                <span className="disc-detail-label">Tags</span>
                <div className="disc-detail-tags">
                  {tags.map(tag => (
                    <button
                      key={tag}
                      type="button"
                      className="disc-detail-tag"
                      onClick={() => onPickTag(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <ProvenanceRail
              link={item.sourceUrl || undefined}
              title={item.title}
              base={onWeb ? '' : base}
              onOpenGarden={(handle, slug) => { onClose(); onOpenGarden(handle, slug); }}
            />
          </aside>
        </div>

        <section className="disc-detail-more" aria-label="More like this">
          <div className="disc-sec-head">
            <h3 className="disc-sec-title">More like this</h3>
            {!moreBusy && visibleMore.length > 0 && (
              <span className="disc-sec-meta">{countWords(visibleMore.length, 'item')}</span>
            )}
          </div>
          {moreBusy ? (
            <Skeleton kind="covers" n={5} label="Finding visually similar works" />
          ) : visibleMore.length > 0 ? (
            <div className="disc-masonry disc-more-masonry">
              {visibleMore.map(sim => (
                <DiscoverTile
                  key={sim.id}
                  item={sim}
                  base={base}
                  isSaving={savingIds.has(sim.id)}
                  isSaved={savedIds.has(sim.id)}
                  aiBlurred={aiFilter === 'blur' && isAiGeneratedItem(sim) && !revealedAiIds.has(sim.id)}
                  onRevealAi={onRevealAi}
                  onOpen={onNavigate}
                  onSave={onSave}
                />
              ))}
            </div>
          ) : (
            <p className="quiet small">No similar works available right now.</p>
          )}
        </section>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : null;
}

/**
 * Shared -> Explore: Cosmos-caliber visual discovery translated into Ghast Brand v6,
 * featuring an airy topic bar, centered search pill with embedded 4-swatch Colour Loupe,
 * 3-slice triptych Staff & Community Garden shelves, zero-clutter 5-column uncropped masonry,
 * and a split-pane Detail Overlay with live "More like this" visual similarity.
 */
const DISCOVER_PAGE_SIZE = 36;

const EXPLORE_PROMPTS: readonly string[] = [
  "Try 'sunset film'",
  "Try 'brutalist concrete'",
  "Try 'quiet interiors'",
  "Try 'woodblock print'",
  "Try 'ceramic vessel'",
];

function ExploreViewfinderIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 7V5a1.5 1.5 0 0 1 1.5-1.5h2M13 3.5h2A1.5 1.5 0 0 1 16.5 5v2M16.5 13v2a1.5 1.5 0 0 1-1.5 1.5h-2M7 16.5H5A1.5 1.5 0 0 1 3.5 15v-2" />
      <circle cx="10" cy="10" r="2.75" />
    </svg>
  );
}

const pickExploreImageFile = (files: FileList | null | undefined): File | null => {
  if (!files?.length) return null;
  for (const file of Array.from(files)) {
    if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(file.name)) return file;
  }
  return null;
};

function ExploreView({ state, go, onAccount, onProject, toast, inbox, exploreInit }: {
  state: AppState;
  go: (w: Where) => void;
  onAccount: () => void;
  onProject: (name: string) => void;
  toast: (t: string) => void;
  inbox?: string | null;
  exploreInit?: ExploreInit | null;
}) {
  const [tick, setTick] = useState(0);
  const [ended, setEnded] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [res, setRes] = useState<{ key: string; rooms: ExploreRoom[] | null; error: string | null; code: ExploreTrouble | null }>({ key: '', rooms: null, error: null, code: null });
  const [connected, setConnected] = useState<Connected[]>([]);

  // AI content preference ('show' | 'blur' | 'hide'): reads localStorage('ghast.aiFilter'), Settings, and live events.
  const [aiFilter, setAiFilter] = useState<AiFilterMode>(
    () => readStoredAiFilter() ?? parseAiFilter(state.settings.aiFilter) ?? 'show',
  );
  const [revealedAiIds, setRevealedAiIds] = useState<Set<string>>(() => new Set());
  const prevSettingsAiRef = useRef(state.settings.aiFilter);

  // Discovery filter state
  const [search, setSearch] = useState(() => {
    if (exploreInit?.q) return exploreInit.q;
    try { return new URLSearchParams(location.search).get('q') ?? ''; } catch { return ''; }
  });
  const [searchFocused, setSearchFocused] = useState(false);
  const [promptIdx, setPromptIdx] = useState(0);
  const [garden, setGarden] = useState('');
  const [color, setColor] = useState(() => {
    if (exploreInit?.color && HEX6.test(exploreInit.color)) return exploreInit.color.toLowerCase();
    try { const c = new URLSearchParams(location.search).get('color') ?? ''; return HEX6.test(c) ? c.toLowerCase() : ''; } catch { return ''; }
  });
  const [imgMatch, setImgMatch] = useState<ImageQuery | null>(null);
  const [imgDrag, setImgDrag] = useState(false);
  const [customColor, setCustomColor] = useState('#356b9c');
  const [source, setSource] = useState<DiscoverSource>('all');
  const [similar, setSimilar] = useState<{ id: string; title: string } | null>(null);
  const [colorOpen, setColorOpen] = useState(() => {
    if (exploreInit?.colorOpen) return true;
    try { return new URLSearchParams(location.search).get('colorOpen') === '1'; } catch { return false; }
  });
  useEffect(() => {
    if (!exploreInit) return;
    if (exploreInit.q !== undefined) setSearch(exploreInit.q);
    if (exploreInit.color && HEX6.test(exploreInit.color)) {
      setImgMatch(null);
      setColor(exploreInit.color.toLowerCase());
    }
    if (exploreInit.colorOpen) setColorOpen(true);
  }, [exploreInit?.seq]);

  useEffect(() => {
    if (search || searchFocused || prefersReducedMotion()) return;
    const id = window.setInterval(() => {
      setPromptIdx(i => (i + 1) % EXPLORE_PROMPTS.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, [search, searchFocused]);

  // Discovery payload & pagination state
  const [staffGardens, setStaffGardens] = useState<DiscoverGarden[]>(() => [...DEFAULT_STAFF_GARDENS]);
  const [items, setItems] = useState<DiscoverItem[]>([]);
  const [arenaChannels, setArenaChannels] = useState<DiscoverArenaChannel[]>([]);
  const [discProfiles, setDiscProfiles] = useState<{ handle: string; name: string; bio?: string; avatarUrl?: string; roomCount: number; url: string }[]>([]);
  const [discGardens, setDiscGardens] = useState<{ handle: string; name: string; slug: string; title: string; note?: string; count: number; covers: string[]; url: string }[]>([]);
  const [discBusy, setDiscBusy] = useState(false);
  const [discDone, setDiscDone] = useState(false);
  const [discError, setDiscError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [totalCount, setTotalCount] = useState<number | null>(null);

  // Detail overlay history stack & back-to-top state
  const [detailStack, setDetailStack] = useState<DiscoverItem[]>([]);
  const [showBackTop, setShowBackTop] = useState(false);

  // Save & Are.na import state
  const [savingIds, setSavingIds] = useState<Set<string>>(() => new Set());
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set());
  const [arenaImport, setArenaImport] = useState<string | null>(null);

  const colorWrapRef = useRef<HTMLDivElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const shelfRef = useRef<HTMLDivElement>(null);
  const prevQRef = useRef('');
  const offsetRef = useRef(0);
  const knownIdsRef = useRef<Set<string>>(new Set());
  const moreCtrlRef = useRef<AbortController | null>(null);

  const signedIn = !!state.account;
  const base = state.account?.url || state.serviceURL;
  const offline = !online && !isLocalHost(base);

  useEffect(() => {
    if (state.settings.aiFilter !== prevSettingsAiRef.current) {
      prevSettingsAiRef.current = state.settings.aiFilter;
      const next = parseAiFilter(state.settings.aiFilter);
      if (next) setAiFilter(next);
    }
  }, [state.settings.aiFilter]);

  useEffect(() => {
    const syncAiFilter = (e: Event) => {
      if (e.type === 'storage') {
        const se = e as StorageEvent;
        if (se.key && se.key !== AI_FILTER_KEY) return;
        setAiFilter(parseAiFilter(se.newValue) ?? readStoredAiFilter() ?? 'show');
        return;
      }
      const detail = (e as CustomEvent).detail;
      const next = parseAiFilter(detail)
        ?? parseAiFilter(detail?.mode)
        ?? parseAiFilter(detail?.value)
        ?? readStoredAiFilter()
        ?? 'show';
      setAiFilter(next);
    };
    window.addEventListener('ghast:aifilter', syncAiFilter);
    window.addEventListener('storage', syncAiFilter);
    return () => {
      window.removeEventListener('ghast:aifilter', syncAiFilter);
      window.removeEventListener('storage', syncAiFilter);
    };
  }, []);

  const revealAiItem = (id: string) => {
    setRevealedAiIds(prev => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  useEffect(() => {
    const f = () => setOnline(navigator.onLine);
    window.addEventListener('online', f); window.addEventListener('offline', f);
    return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, []);
  const wasOnline = useRef(online);
  useEffect(() => { if (online && !wasOnline.current) setTick(t => t + 1); wasOnline.current = online; }, [online]);
  useEffect(() => { if (signedIn) setEnded(false); }, [signedIn]);

  // Track scroll depth on nearest `.content` container and window for the quiet floating Back-to-top pill.
  useEffect(() => {
    const scroller = topRef.current?.closest('.content') as HTMLElement | null;
    const check = () => {
      const y = Math.max(scroller?.scrollTop ?? 0, window.scrollY || 0);
      setShowBackTop(y > 600);
    };
    check();
    scroller?.addEventListener('scroll', check, { passive: true });
    window.addEventListener('scroll', check, { passive: true });
    return () => {
      scroller?.removeEventListener('scroll', check);
      window.removeEventListener('scroll', check);
    };
  }, []);

  // Close Colour Loupe popover on Escape or outside pointerdown.
  useEffect(() => {
    if (!colorOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setColorOpen(false); } };
    const onDown = (e: PointerEvent) => {
      if (colorWrapRef.current && !colorWrapRef.current.contains(e.target as Node)) setColorOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown, true);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown, true); };
  }, [colorOpen]);

  // Community public gardens (`/api/explore`).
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

  // Federated Discovery Engine (`/api/discover`).
  const q = search.trim();
  const buildDiscoverUrl = (offset: number) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (garden) params.set('garden', garden);
    if (color) params.set('color', color);
    if (source && source !== 'all') params.set('source', source);
    if (similar?.id) params.set('similar', similar.id);
    params.set('limit', String(DISCOVER_PAGE_SIZE));
    if (offset > 0) params.set('offset', String(offset));
    const qs = params.toString();
    const path = qs ? `/api/discover?${qs}` : '/api/discover';
    return onWeb ? path : `${base.replace(/\/$/, '')}${path}`;
  };

  useEffect(() => {
    if (!base || offline) return;
    moreCtrlRef.current?.abort();
    const ctrl = new AbortController();
    const qChanged = prevQRef.current !== q;
    prevQRef.current = q;
    const delay = qChanged && q.length > 0 ? 220 : 0;

    setDiscBusy(true);
    setDiscError(null);
    setLoadingMore(false);
    setHasMore(false);
    setTotalCount(null);
    offsetRef.current = 0;

    const run = async () => {
      try {
        const endpoint = buildDiscoverUrl(0);
        const r = await fetch(endpoint, { credentials: 'same-origin', signal: ctrl.signal });
        if (ctrl.signal.aborted) return;
        if (!r.ok) {
          setDiscError(r.status === 404 ? 'Discovery is not enabled on this server yet.' : `Could not load discovery (${r.status}).`);
          setDiscDone(true);
          return;
        }
        const body = await r.json().catch(() => null);
        if (ctrl.signal.aborted) return;
        if (Array.isArray(body?.gardens) && body.gardens.length > 0) setStaffGardens(body.gardens);
        const list: DiscoverItem[] = Array.isArray(body?.items) ? body.items : [];
        knownIdsRef.current = new Set(list.map(i => i.id));
        offsetRef.current = list.length;
        setItems(list);
        setArenaChannels(Array.isArray(body?.arenaChannels) ? body.arenaChannels : []);
        setDiscProfiles(Array.isArray(body?.profiles) ? body.profiles : []);
        setDiscGardens(Array.isArray(body?.publicGardens) ? body.publicGardens : []);
        const total = typeof body?.total === 'number' ? body.total : null;
        setTotalCount(total);
        const more = typeof body?.hasMore === 'boolean'
          ? body.hasMore
          : total !== null
            ? list.length < total
            : list.length >= DISCOVER_PAGE_SIZE;
        setHasMore(more);
        setDiscDone(true);
      } catch {
        if (!ctrl.signal.aborted) {
          setDiscError(`Couldn’t reach ${exploreHost(base)}.`);
          setDiscDone(true);
        }
      } finally {
        if (!ctrl.signal.aborted) setDiscBusy(false);
      }
    };

    if (delay > 0) {
      const timer = window.setTimeout(run, delay);
      return () => { window.clearTimeout(timer); ctrl.abort(); };
    }
    run();
    return () => { ctrl.abort(); };
  }, [base, offline, tick, q, garden, color, source, similar?.id]);

  const loadMore = async () => {
    if (loadingMore || discBusy || !hasMore || !base || offline) return;
    moreCtrlRef.current?.abort();
    const ctrl = new AbortController();
    moreCtrlRef.current = ctrl;
    setLoadingMore(true);
    try {
      const endpoint = buildDiscoverUrl(offsetRef.current);
      const r = await fetch(endpoint, { credentials: 'same-origin', signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      if (!r.ok) { setHasMore(false); return; }
      const body = await r.json().catch(() => null);
      if (ctrl.signal.aborted) return;
      const incoming: DiscoverItem[] = Array.isArray(body?.items) ? body.items : [];
      const added = incoming.filter(i => !knownIdsRef.current.has(i.id));
      for (const it of added) knownIdsRef.current.add(it.id);
      if (added.length > 0) setItems(prev => [...prev, ...added]);
      offsetRef.current += incoming.length;
      const total = typeof body?.total === 'number' ? body.total : totalCount;
      if (typeof body?.total === 'number') setTotalCount(body.total);
      const serverMore = typeof body?.hasMore === 'boolean'
        ? body.hasMore
        : total !== null
          ? offsetRef.current < total
          : incoming.length >= DISCOVER_PAGE_SIZE;
      setHasMore(serverMore && added.length > 0);
    } catch {
      /* keep current items intact; user can retry Load more */
    } finally {
      if (!ctrl.signal.aborted) setLoadingMore(false);
    }
  };

  // Instant 0ms optimistic 1-tap Keep for any Discovery image, video, or URL with attribution & sourceUrl preserved.
  const saveDiscoverItem = async (item: DiscoverItem) => {
    if (savingIds.has(item.id) || savedIds.has(item.id)) return;
    if (!signedIn && onWeb) { onAccount(); return; }
    const curProj = state.settings.currentProject;
    const into = (curProj && !state.projects.find(p => p.name === curProj)?.example ? curProj : inbox) || 'Inbox';
    const attribution = [item.creator, item.sourceLabel].filter(Boolean).join(' · ');
    const safeBase = item.title.replace(/[^\w\s-]/g, '').trim().slice(0, 72) || `ghast-${item.id.replace(/[^\w-]/g, '').slice(0, 24)}`;
    const mediaSrc = resolveDiscoverUrl(item.mediaUrl || item.thumbUrl, base);
    const posterSrc = resolveDiscoverUrl(item.posterUrl || item.thumbUrl, base);
    const palette = Array.isArray(item.palette) ? item.palette.filter(h => HEX6.test(h)).slice(0, 6) : [];

    // 0ms optimistic ✓ Kept flip + subtle native haptic before any network round-trip.
    nativeHaptic('success');
    setSavedIds(prev => new Set(prev).add(item.id));
    setSavingIds(prev => new Set(prev).add(item.id));
    toast(`Kept in ${into}`);
    try {
      let made: Entry | null = null;
      const trySaveBinary = async (url: string, allowVideo: boolean) => {
        if (!url) return null;
        try {
          const r = await fetch(url, { credentials: 'same-origin' });
          if (!r.ok) return null;
          const rawType = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
          const isVid = rawType.startsWith('video/');
          if (isVid && (!allowVideo || !onWeb)) return null;
          if (!isVid && !rawType.startsWith('image/')) return null;
          const buf = await r.arrayBuffer();
          if (!buf.byteLength || buf.byteLength > 25 * 1024 * 1024) return null;
          const ext = isVid
            ? (rawType === 'video/webm' ? 'webm' : rawType === 'video/quicktime' ? 'mov' : 'mp4')
            : (rawType === 'image/png' ? 'png' : rawType === 'image/webp' ? 'webp' : rawType === 'image/gif' ? 'gif' : 'jpg');
          return await call<Entry | null>('keepPicture', into, `${safeBase}.${ext}`, buf, rawType, '');
        } catch {
          return null;
        }
      };

      if (item.kind === 'video') {
        made = await trySaveBinary(mediaSrc, true);
        if (!made?.id && posterSrc) made = await trySaveBinary(posterSrc, false);
      } else {
        made = await trySaveBinary(mediaSrc, false);
        if (!made?.id && posterSrc && posterSrc !== mediaSrc) made = await trySaveBinary(posterSrc, false);
      }

      if (made?.id) {
        try {
          await call('update', made.id, {
            title: item.title.slice(0, 300),
            link: item.sourceUrl || mediaSrc,
            sourceApp: item.sourceLabel || item.source,
            label: (attribution ? `${item.title} · ${attribution}` : item.title).slice(0, 200),
            body: attribution || item.sourceLabel || '',
            ...(palette.length ? { colours: palette } : {}),
          });
        } catch { /* binary already saved; keep optimistic state */ }
      } else {
        const linkTarget = item.sourceUrl || mediaSrc;
        if (linkTarget) {
          made = await call<Entry | null>('addNote', into, {
            kind: 'link',
            link: linkTarget,
            title: item.title.slice(0, 300),
            label: (attribution ? `${item.title} · ${attribution}` : item.title).slice(0, 200),
            sourceApp: item.sourceLabel || item.source,
            body: attribution || item.sourceLabel || '',
          });
        }
      }

      if (!made?.id) {
        setSavedIds(prev => { const next = new Set(prev); next.delete(item.id); return next; });
        toast('Could not keep that item. Please try again.');
      }
    } catch {
      setSavedIds(prev => { const next = new Set(prev); next.delete(item.id); return next; });
      toast('Could not keep that item. Please try again.');
    } finally {
      setSavingIds(prev => { const next = new Set(prev); next.delete(item.id); return next; });
    }
  };

  const openDetail = (it: DiscoverItem) => startTransitionView(() => setDetailStack([it]));
  const closeDetail = () => startTransitionView(() => setDetailStack([]));
  const backDetail = () => startTransitionView(() => setDetailStack(prev => (prev.length > 1 ? prev.slice(0, -1) : [])));
  const navigateDetail = (next: DiscoverItem) => startTransitionView(() => setDetailStack(prev => [...prev, next]));

  const scrollToTop = () => {
    const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
    const scroller = topRef.current?.closest('.content') as HTMLElement | null;
    if (scroller && scroller.scrollTop > 0) scroller.scrollTo({ top: 0, behavior });
    else window.scrollTo({ top: 0, behavior });
  };

  const scrollShelf = (dir: -1 | 1) => {
    const el = shelfRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 320, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const triggerSimilar = (item: DiscoverItem) => {
    startTransitionView(() => {
      setDetailStack([]);
      setGarden('');
      setColor('');
      setImgMatch(null);
      setSearch('');
      setSource('all');
      setSimilar({ id: item.id, title: item.title || item.sourceLabel });
    });
    scrollToTop();
  };

  const selectTopic = (t: DiscoverTopic) => {
    setSimilar(null);
    if (t.kind === 'featured') {
      setGarden('');
      setSource('all');
      return;
    }
    setGarden(prev => (prev === t.id ? '' : t.id));
  };

  const openGarden = (handle: string) => {
    const apply = () => {
      setDetailStack([]);
      setSimilar(null);
      if (source === 'arena') setSource('all');
      setGarden(handle);
    };
    if (detailStack.length > 0) startTransitionView(apply);
    else apply();
    scrollToTop();
  };

  const pickColor = (hex: string) => {
    const norm = hex.toLowerCase();
    setImgMatch(null);
    setColor(prev => (prev.toLowerCase() === norm ? '' : norm));
    setColorOpen(false);
  };

  const pickColorFromDetail = (hex: string) => {
    startTransitionView(() => {
      setDetailStack([]);
      setSimilar(null);
      setImgMatch(null);
      setColor(hex.toLowerCase());
    });
    scrollToTop();
  };

  const pickTagFromDetail = (tag: string) => {
    startTransitionView(() => {
      setDetailStack([]);
      setSimilar(null);
      setGarden('');
      setSearch(tag);
    });
    scrollToTop();
  };

  const runExploreImageMatch = async (file: File | Blob | null | undefined) => {
    if (!file) return;
    const sig = await extractImageSignature(file);
    if (!sig || !sig.hexes.length) {
      toast('Couldn’t read that image.');
      return;
    }
    setColorOpen(false);
    setSimilar(null);
    setImgMatch(sig);
    setColor(sig.hexes[0].toLowerCase());
  };

  const clearImgMatch = () => {
    setImgMatch(null);
    setColor('');
  };

  const clearAllFilters = () => {
    setSearch('');
    setGarden('');
    setColor('');
    setImgMatch(null);
    setSource('all');
    setSimilar(null);
  };

  const visibleItems = useMemo(
    () => (aiFilter === 'hide' ? items.filter(it => !isAiGeneratedItem(it)) : items),
    [items, aiFilter],
  );

  const [activityUnread, setActivityUnread] = useState(0);
  useEffect(() => {
    if (!signedIn || offline || !base) { setActivityUnread(0); return; }
    let live = true;
    call<{ unread?: number; error?: string }>('collabCall', 'GET', '/api/activity?limit=1').then(r => {
      if (live && r && !r.error) setActivityUnread(Number(r.unread) || 0);
    }).catch(() => {});
    return () => { live = false; };
  }, [signedIn, offline, base, tick]);

  if (!base) return (
    <Empty title="Sign in to explore">
      <p className="quiet">Public gardens live on a Ghast service.</p>
      <button className="btn primary" onClick={onAccount}>Sign in</button>
    </Empty>
  );

  const me = state.account;
  const bar = (
    <div className="people-bar" ref={topRef}>
      <div className="seg people-seg">
        <button className="on" onClick={() => go({ at: 'explore' })}>Explore</button>
        <button onClick={() => go({ at: 'following' })}>
          Following{activityUnread > 0 && <span className="act-num" aria-label={`${activityUnread} new`}>{activityUnread}</span>}
        </button>
      </div>
      {offline ? <span className="people-state">Offline</span>
        : !me ? <span className="people-state">Browsing as guest<button className="link" onClick={onAccount}>Sign in</button></span>
        : null}
    </div>
  );

  if (offline) return <>{bar}<Empty title="Offline">
    <p className="quiet">Your library works offline. Discovery and shared gardens return when connected.</p>
    <button className="btn" onClick={() => setTick(t => t + 1)}>Try again</button>
  </Empty></>;
  if ((ended || state.sessionEnded) && !signedIn) return <>{bar}<Empty title="Session ended">
    <p className="quiet">Sign in again to sync. Nothing was lost.</p>
    <button className="btn primary" onClick={onAccount}>Sign in</button><button className="btn" onClick={() => { setEnded(false); call('sessionSeen'); setTick(t => t + 1); }}>Browse Explore</button>
  </Empty></>;

  const EXPLORE_SWATCHES: readonly { hex: string; name: string }[] = [
    { hex: '#f2d5cf', name: 'Blush' }, { hex: '#f2dfc9', name: 'Sand' }, { hex: '#efe6b8', name: 'Straw' }, { hex: '#cde0c8', name: 'Sage' },
    { hex: '#c6dfe0', name: 'Mist' }, { hex: '#ccd9eb', name: 'Sky' }, { hex: '#ddd2e8', name: 'Lilac' }, { hex: '#eceae4', name: 'Paper' },
    { hex: '#c94032', name: 'Vermilion' }, { hex: '#d46a34', name: 'Terracotta' }, { hex: '#d6a332', name: 'Ochre' }, { hex: '#2f7a53', name: 'Emerald' },
    { hex: '#2c7b82', name: 'Teal' }, { hex: '#356b9c', name: 'Cobalt' }, { hex: '#6e4e8c', name: 'Plum' }, { hex: '#8a867e', name: 'Stone' },
    { hex: '#6b1d1a', name: 'Oxblood' }, { hex: '#7a371b', name: 'Umber' }, { hex: '#755712', name: 'Bronze' }, { hex: '#1b4730', name: 'Pine' },
    { hex: '#19444c', name: 'Abyss' }, { hex: '#1c3252', name: 'Prussian' }, { hex: '#3b2752', name: 'Indigo' }, { hex: '#1f1f1e', name: 'Ink' },
  ];
  const activeGarden = staffGardens.find(g => g.handle === garden) ?? null;
  const activeColorMeta = color
    ? (EXPLORE_SWATCHES.find(c => c.hex.toLowerCase() === color.toLowerCase()) ?? FIND_COLORS.find(c => c.hex.toLowerCase() === color.toLowerCase()))
    : null;
  const hasFilters = !!(q || garden || color || similar || source !== 'all');
  const isUnfilteredFeatured = !garden && !q && !color && !similar && source === 'all';

  const curatedCommunity = (res.rooms ?? []).filter(r => r.slug !== 'inbox');
  const showCommunity = !q && !garden && !color && !similar && (source === 'all' || source === 'gardens') && curatedCommunity.length > 0;
  const showArenaRow = arenaChannels.length > 0 || source === 'arena';
  const activeDetail = detailStack.length > 0 ? detailStack[detailStack.length - 1] : null;

  return (
    <div className="disc-wrap">
      {bar}
      <ConnectedLines list={connected} go={go} />

      {/* 1. Centered Rounded Search Pill with Embedded Image Search, 4-Swatch Colour Loupe + Compact Source Switcher */}
      <div className="disc-search-stage">
        <div className="disc-search-shell" ref={colorWrapRef}>
          <div
            className={`disc-search${imgDrag ? ' img-drag' : ''}`}
            onDragOver={e => {
              if (!e.dataTransfer.types.includes('Files')) return;
              e.preventDefault();
              e.stopPropagation();
              if (!imgDrag) setImgDrag(true);
            }}
            onDragLeave={e => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
              setImgDrag(false);
            }}
            onDrop={e => {
              const file = pickExploreImageFile(e.dataTransfer.files);
              setImgDrag(false);
              if (!file) return;
              e.preventDefault();
              e.stopPropagation();
              void runExploreImageMatch(file);
            }}
            onPaste={e => {
              const items = e.clipboardData?.items;
              let imgFile: File | null = null;
              if (items) {
                for (const item of Array.from(items)) {
                  if (item.kind === 'file' && item.type.startsWith('image/')) {
                    imgFile = item.getAsFile();
                    if (imgFile) break;
                  }
                }
              }
              if (!imgFile) imgFile = pickExploreImageFile(e.clipboardData?.files);
              if (imgFile) {
                e.preventDefault();
                void runExploreImageMatch(imgFile);
              }
            }}
          >
            <label className="disc-search-field">
              <Icon d={I.search} size={16} />
              <input
                value={search}
                aria-label="Search photos, films, people, or gardens"
                placeholder={EXPLORE_PROMPTS[promptIdx]}
                spellCheck={false}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                onChange={e => { setSearch(e.target.value); if (similar) setSimilar(null); }}
                onKeyDown={e => { if (e.key === 'Escape' && search) { e.stopPropagation(); setSearch(''); } }}
              />
            </label>
            {search && (
              <button type="button" className="disc-search-clear" onClick={() => setSearch('')} aria-label="Clear search" title="Clear">
                <Icon d={I.close} size={12} />
              </button>
            )}
            <input
              ref={imgInputRef}
              type="file"
              accept="image/*"
              hidden
              aria-hidden="true"
              tabIndex={-1}
              onChange={e => {
                const file = pickExploreImageFile(e.target.files);
                e.target.value = '';
                if (file) void runExploreImageMatch(file);
              }}
            />
            <button
              type="button"
              className={`disc-img-btn${imgMatch ? ' on' : ''}`}
              aria-label="Search by image"
              title="Search by image"
              onClick={() => {
                setColorOpen(false);
                imgInputRef.current?.click();
              }}
            >
              <ExploreViewfinderIcon size={18} />
            </button>
            <button
              type="button"
              className={`disc-loupe-btn${colorOpen || (color && !imgMatch) ? ' on' : ''}`}
              aria-label={activeColorMeta ? `Filter by colour: ${activeColorMeta.name}` : color ? `Filter by colour: ${color}` : 'Filter by colour'}
              aria-haspopup="dialog"
              aria-expanded={colorOpen}
              title="Filter by colour"
              onClick={() => setColorOpen(o => !o)}
            >
              <ColorLoupeIcon size={19} />
              {color && !imgMatch && <i className="disc-color-dot" style={{ background: color }} aria-hidden="true" />}
            </button>
          </div>

          {colorOpen && (
            <div className="disc-color-pop" role="dialog" aria-label="Colour Loupe">
              <div className="disc-color-head">
                <span>{activeColorMeta ? activeColorMeta.name : color ? color.toUpperCase() : 'Colour loupe'}</span>
                {color && (
                  <button type="button" className="disc-color-clear" onClick={() => { setImgMatch(null); setColor(''); setColorOpen(false); }}>
                    Clear
                  </button>
                )}
              </div>
              <div className="disc-color-grid">
                {EXPLORE_SWATCHES.map(swatch => {
                  const selected = color.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      className={`disc-color-swatch${selected ? ' on' : ''}`}
                      style={{ background: swatch.hex }}
                      title={swatch.name}
                      aria-label={swatch.name}
                      aria-pressed={selected}
                      onClick={() => { nativeHaptic('selection'); setCustomColor(swatch.hex); pickColor(swatch.hex); }}
                    />
                  );
                })}
              </div>
              <div className="disc-color-custom">
                <input
                  type="color"
                  aria-label="Pick any colour"
                  value={color && HEX6.test(color) ? color : customColor}
                  onChange={e => setCustomColor(e.target.value.toLowerCase())}
                />
                <span className="disc-color-hex">{(customColor || color || '#356b9c').toUpperCase()}</span>
                <button
                  type="button"
                  className="disc-color-apply"
                  onClick={() => {
                    nativeHaptic('light');
                    const hex = customColor.toLowerCase();
                    setSimilar(null);
                    setImgMatch(null);
                    setColor(hex);
                    setColorOpen(false);
                  }}
                >
                  Match
                </button>
              </div>
            </div>
          )}
        </div>

        {imgMatch && (
          <div className="disc-img-chip-row" role="region" aria-label="Visual image match">
            <button
              type="button"
              className="disc-img-chip"
              onClick={clearImgMatch}
              aria-label={`Clear image match for ${imgMatch.name}`}
            >
              <img src={imgMatch.thumb} alt="" />
              <span>Matching image</span>
              <Icon d={I.close} size={11} />
            </button>
          </div>
        )}

        {(q || color || similar || source !== 'all') ? (
          <div className="disc-sources" role="group" aria-label="Filter by source">
            {DISCOVER_SOURCES.map(s => {
              const on = source === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`disc-src-pill${on ? ' on' : ''}`}
                  aria-pressed={on}
                  onClick={() => setSource(s.id)}
                >
                  {s.label}
                </button>
              );
            })}
            {discBusy && discDone && <span className="disc-status" role="status">Updating…</span>}
          </div>
        ) : (discBusy && discDone ? <span className="disc-status" role="status">Updating…</span> : null)}
      </div>

      {/* 2. Cosmos-caliber Horizontal Topic Bar */}
      <nav className="disc-topics" aria-label="Explore topics">
        {DISCOVER_TOPICS.map(t => {
          const on = t.kind === 'featured'
            ? (!garden && !similar)
            : garden === t.id;
          return (
            <button
              key={t.id}
              type="button"
              className={`disc-topic${on ? ' on' : ''}`}
              aria-pressed={on}
              onClick={() => selectTopic(t)}
            >
              {t.label}
            </button>
          );
        })}
      </nav>

      {/* Active Colour Bar & Filter Context Strip */}
      {((color && !imgMatch) || similar || activeGarden) && (
        <div className="disc-context" role="region" aria-label="Active discovery filters">
          {color && !imgMatch && (
            <span className="disc-color-bar-chip">
              <i className="disc-color-dot" style={{ background: color }} aria-hidden="true" />
              <b>{color.toUpperCase()}</b>
              {activeColorMeta && <span className="disc-color-name">{activeColorMeta.name}</span>}
              <button
                type="button"
                className="disc-chip-x"
                onClick={() => setColor('')}
                aria-label={`Clear colour filter ${color}`}
                title="Clear colour"
              >
                <Icon d={I.close} size={11} />
              </button>
            </span>
          )}
          {similar && (
            <button
              type="button"
              className="disc-active-chip"
              onClick={() => setSimilar(null)}
              aria-label={`Clear similar filter for ${similar.title}`}
            >
              <span>Similar to “{similar.title}”</span>
              <Icon d={I.close} size={11} />
            </button>
          )}
          {activeGarden && (
            <span className="disc-garden-lead">
              <b>{activeGarden.title}</b>
              <span className="disc-garden-lead-handle">@{activeGarden.handle}</span>
              {activeGarden.note && <span>{activeGarden.note}</span>}
              <button type="button" className="disc-chip-x" onClick={() => setGarden('')} aria-label={`Clear @${activeGarden.handle} filter`} title="Show all gardens">
                <Icon d={I.close} size={11} />
              </button>
            </span>
          )}
        </div>
      )}

      {/* 3. Curated by Ghast: 3-Slice Triptych Staff Garden Shelf (unfiltered Featured) */}
      {isUnfilteredFeatured && staffGardens.length > 0 && (
        <section className="disc-shelf" aria-label="Curated by Ghast">
          <div className="disc-sec-head">
            <h3 className="disc-sec-title">Curated by Ghast</h3>
            <div className="disc-shelf-nav">
              <button type="button" className="disc-shelf-btn" onClick={() => scrollShelf(-1)} aria-label="Scroll curated gardens left">
                <Icon d={I.left} size={13} />
              </button>
              <button type="button" className="disc-shelf-btn" onClick={() => scrollShelf(1)} aria-label="Scroll curated gardens right">
                <Icon d={I.right} size={13} />
              </button>
            </div>
          </div>
          <div className="disc-shelf-track" ref={shelfRef}>
            {staffGardens.map((g, gIdx) => {
              const covers = (g.covers ?? []).slice(0, 3);
              const fallbackPalette = (g.palette ?? []).filter(h => HEX6.test(h)).slice(0, 3);
              return (
                <button
                  key={g.handle}
                  type="button"
                  className="disc-triptych-card"
                  onClick={() => openGarden(g.handle)}
                  title={g.note ? `${g.title} · ${g.note}` : g.title}
                >
                  <span className="disc-triptych-art">
                    {[0, 1, 2].map(idx => {
                      const cover = covers[idx];
                      const tone = (cover?.palette && HEX6.test(cover.palette) ? cover.palette : fallbackPalette[idx]) || '';
                      const sliceStyle: React.CSSProperties | undefined = tone
                        ? { background: `color-mix(in srgb, ${tone} 28%, var(--raised))` }
                        : undefined;
                      return (
                        <span key={idx} className="disc-triptych-slice" style={sliceStyle}>
                          {cover?.thumbUrl && (
                            <DiscoverImage src={resolveDiscoverUrl(cover.thumbUrl, base)} alt={cover.title || g.title} eager={gIdx < 4} />
                          )}
                        </span>
                      );
                    })}
                  </span>
                  <span className="disc-triptych-body">
                    <span className="disc-triptych-top">
                      <b>{g.title}</b>
                      {g.count > 0 && <span className="disc-triptych-count">{countWords(g.count, 'item')}</span>}
                    </span>
                    {g.note && <span className="disc-triptych-note">{g.note}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Matching Ghast Profiles & Published Gardens when searching */}
      {q && (discProfiles.length > 0 || discGardens.length > 0) && (
        <section className="disc-people" aria-label="People and public gardens">
          <div className="disc-sec-head">
            <h3 className="disc-sec-title">People &amp; gardens</h3>
          </div>
          {discProfiles.length > 0 && (
            <div className="disc-people-row">
              {discProfiles.map(p => (
                <button
                  key={p.handle}
                  type="button"
                  className="disc-person-pill"
                  onClick={() => go({ at: 'person', handle: p.handle })}
                >
                  <span className="disc-person-av">
                    {p.avatarUrl ? <img src={resolveDiscoverUrl(p.avatarUrl, base)} alt="" /> : (p.name || p.handle).slice(0, 2).toUpperCase()}
                  </span>
                  <span className="disc-person-meta">
                    <b>{p.name || p.handle}</b>
                    <span>@{p.handle}{p.roomCount > 0 ? ` · ${countWords(p.roomCount, 'garden')}` : ''}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {discGardens.length > 0 && (
            <div className="disc-pub-row">
              {discGardens.map(g => (
                <button
                  key={`${g.handle}/${g.slug}`}
                  type="button"
                  className="disc-pub-card"
                  onClick={() => go({ at: 'room', handle: g.handle, slug: g.slug })}
                >
                  <span className="disc-pub-thumb">
                    {g.covers[0] ? <img src={resolveDiscoverUrl(g.covers[0], base)} alt="" /> : '✦'}
                  </span>
                  <span className="disc-pub-copy">
                    <b>{g.title}</b>
                    <span>@{g.handle} · {countWords(g.count, 'item')}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Live Are.na Channels Row */}
      {showArenaRow && (
        <section className="disc-arena" aria-label="Are.na channels">
          <div className="disc-sec-head">
            <h3 className="disc-sec-title">Are.na channels</h3>
            {arenaChannels.length > 0 && <span className="disc-sec-meta">{countWords(arenaChannels.length, 'channel')}</span>}
          </div>
          {arenaChannels.length > 0 ? (
            <div className="disc-arena-row">
              {arenaChannels.map(ch => (
                <div key={ch.slug} className="disc-arena-card">
                  <div className="disc-arena-copy">
                    <a
                      className="disc-arena-title"
                      href={ch.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={e => { e.preventDefault(); call('openExternal', ch.url); }}
                      title={ch.title}
                    >
                      {ch.title}
                    </a>
                    <span className="disc-arena-meta">
                      {ch.author ? `@${ch.author} · ` : ''}{countWords(ch.length, 'block')}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="disc-arena-import"
                    onClick={() => {
                      if (!signedIn && onWeb) { onAccount(); return; }
                      setArenaImport(ch.url || ch.slug);
                    }}
                  >
                    Import
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="disc-arena-hint">
              {q ? (discBusy ? 'Searching Are.na…' : `No public Are.na channels found for “${q}”.`) : 'Type a word above to search live public Are.na channels and blocks.'}
            </p>
          )}
        </section>
      )}

      {/* 4. Pure Zero-Clutter 5-Column Uncropped Masonry Discovery Grid */}
      {!discDone && discBusy ? (
        <Skeleton kind="covers" n={10} label={`Fetching discovery from ${exploreHost(base)}`} />
      ) : discError && items.length === 0 ? (
        <Empty title="Could not load discovery">
          <p className="quiet">{discError}</p>
          <button type="button" className="btn" onClick={() => setTick(t => t + 1)}>Try again</button>
        </Empty>
      ) : visibleItems.length > 0 ? (
        <>
          <section className={`disc-masonry${discBusy ? ' busy' : ''}`} aria-label="Visual discovery">
            {visibleItems.map(item => (
              <DiscoverTile
                key={item.id}
                item={item}
                base={base}
                isSaving={savingIds.has(item.id)}
                isSaved={savedIds.has(item.id)}
                aiBlurred={aiFilter === 'blur' && isAiGeneratedItem(item) && !revealedAiIds.has(item.id)}
                onRevealAi={revealAiItem}
                onOpen={openDetail}
                onSave={saveDiscoverItem}
              />
            ))}
          </section>
          {hasMore && (
            <div className="disc-more-wrap">
              <button
                type="button"
                className="disc-load-more"
                disabled={loadingMore || discBusy}
                onClick={loadMore}
              >
                {loadingMore ? 'Loading more…' : 'Load more'}
              </button>
              {totalCount !== null && totalCount > items.length && (
                <span className="disc-more-meta">Showing {visibleItems.length.toLocaleString()} of {totalCount.toLocaleString()}</span>
              )}
            </div>
          )}
        </>
      ) : (
        <Empty title="Nothing matches">
          <p className="quiet">Try a different word, colour, or source.</p>
          {hasFilters && <button type="button" className="btn" onClick={clearAllFilters}>Reset filters</button>}
        </Empty>
      )}

      {/* 5. Community Gardens in Matching 3-Slice Triptych Language (`/api/explore`) */}
      {showCommunity && (
        <section className="disc-community" aria-label="Community public gardens">
          <div className="disc-sec-head">
            <h3 className="disc-sec-title">Community gardens</h3>
            <span className="disc-sec-meta">{countWords(curatedCommunity.length, 'garden')}</span>
          </div>
          <div className="disc-triptych-grid">
            {curatedCommunity.map(r => {
              const slices = r.covers.slice(0, 3);
              return (
                <button
                  key={r.handle + r.slug}
                  type="button"
                  className="disc-triptych-card"
                  onClick={() => go({ at: 'room', handle: r.handle, slug: r.slug })}
                >
                  <span className={`disc-triptych-art${slices.length === 1 ? ' n1' : slices.length === 2 ? ' n2' : ''}`}>
                    {slices.length > 0 ? (
                      slices.map((hash, idx) => (
                        <span key={hash + idx} className="disc-triptych-slice">
                          <DiscoverImage src={picture(hash)} alt={r.title} />
                        </span>
                      ))
                    ) : (
                      [0, 1, 2].map(idx => <span key={idx} className="disc-triptych-slice" />)
                    )}
                  </span>
                  <span className="disc-triptych-body">
                    <b>{r.title}</b>
                    <span>@{r.handle} · {countWords(r.count, 'item')}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Split-Pane Discover Detail Overlay + Live "More like this" Masonry */}
      {activeDetail && (
        <DiscoverDetail
          item={activeDetail}
          canGoBack={detailStack.length > 1}
          base={base}
          savingIds={savingIds}
          savedIds={savedIds}
          aiFilter={aiFilter}
          revealedAiIds={revealedAiIds}
          onRevealAi={revealAiItem}
          onBack={backDetail}
          onClose={closeDetail}
          onSave={saveDiscoverItem}
          onNavigate={navigateDetail}
          onPickColor={pickColorFromDetail}
          onPickTag={pickTagFromDetail}
          onPickGarden={openGarden}
          onOpenGarden={(handle, slug) => go({ at: 'room', handle, slug })}
          onSimilar={triggerSimilar}
        />
      )}

      {/* Quiet Floating Back-to-top Pill */}
      {showBackTop && !activeDetail && (
        <button
          type="button"
          className="disc-top-btn"
          onClick={scrollToTop}
          aria-label="Back to top"
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M8 13V3m-4 4 4-4 4 4" />
          </svg>
          <span>Back to top</span>
        </button>
      )}

      {arenaImport && (
        <ArenaSheet
          state={state}
          initialChannel={arenaImport}
          onClose={() => setArenaImport(null)}
          onOpen={name => { setArenaImport(null); onProject(name); }}
          toast={toast}
        />
      )}
    </div>
  );
}

void displayTitle;
