import { useEffect, useMemo, useRef, useState } from 'react';
import { answer as answerAsk, planFor, sentNote, withModel } from '../core/ask';
import { detectURL } from '../core/detect';
import { keepWhy } from '../core/directions';
import { blockItem } from '../core/palette';
import { questionsFor } from '../core/questions';
import { keepsakesFrom } from '../core/rewards';
import { ROOMS_KEY, Room, addRoom, roomsOf } from '../core/rooms';
import { History, placesOf, said } from '../core/undo';
import { Zoom, reconcileBoard, threadOf, threads as findThreads } from '../core/sense';
import { LensID } from '../core/story';
import { DocMode, Entry, byTime, displayTitle, hasWhy, isAutomatic, isVideoFile, own, validProjectName } from '../core/types';
import { call, ghast, media, onPhone, onWeb, useAppState } from './api';
import { THEMES } from '../core/cover';
import { coverStyle, useCover } from './cover';
import { Avatar } from './avatar';
import { GridLayer, GridOpts, clickSelect, quickLook, useGrid } from './grid';
import { layered } from './dialog';
import { crossfading } from './motion';
import { installFingers } from './fingers';
import { Choose, ContextMenu, Focus, Ghost, Icon, I, MenuItem, Pop, Seg, SkeletonApp, knowCaptures, useToast } from './parts';
import { installPictures, knowTinies } from './pictures';
import { Keys } from './keys';
import { selection, useSelection } from './selection';
import { AskState, AskView } from './views/ask';
import { GettingStarted } from './views/start-web';
import { FindState, FindView } from './views/find';
import { Blocks, DEFAULT_VIEW, ViewOptions } from './views/blocks';
import { Evolution } from './views/evolution';
import { CommitButton, Decisions } from './views/decisions';
import { Home, LibView } from './views/home';
import { LookBack } from './views/lookback';
import { Where } from './views/people';
import { routeLink, updateRow } from '../core/update';
import { statusLine } from '../core/syncstatus';
import { Onboarding } from './views/onboarding';
import { OnComputer } from './web';
import { useVoiceRecorder, Waveform } from './voice';
import { voiceClock } from '../core/voice';
import { Cmd, Palette, rememberAsked } from './views/palette';
import { AccountSheet, ProjectSheet, SettingsPage } from './views/sheets';
import { ArenaSheet } from './views/arena';
import { Tell } from './views/tell';
import { MemoryPage } from './views/memory';
import { JoinSheet, TeamPage, TeamsPop } from './views/team';
import { inviteToken } from '../core/teams';
import { Themes } from './views/themes';
import { Timeline } from './views/timeline';
import { Standards } from './views/standards';

type Tab = 'blocks' | 'timeline' | 'evolution' | 'decisions' | 'standards' | 'themes' | 'lookback' | 'tell';
const TABS: { id: Tab; name: string }[] = [
  { id: 'blocks', name: 'Blocks' }, { id: 'timeline', name: 'Timeline' }, { id: 'evolution', name: 'Evolution' }, { id: 'decisions', name: 'Decisions' },
  { id: 'standards', name: 'Standards' }, { id: 'themes', name: 'Themes' }, { id: 'lookback', name: 'Look back' }, { id: 'tell', name: 'Tell' },
];
const LIB: { id: LibView; name: string }[] = [{ id: 'projects', name: 'Projects' }, { id: 'rooms', name: 'Rooms' }, { id: 'people', name: 'People' }, { id: 'blocks', name: 'Everything' }, { id: 'lines', name: 'Throughlines' }, { id: 'standards', name: 'Standards' }, { id: 'seasons', name: 'Seasons' }];
/** On a phone the top row keeps the view open and one or two key ones; the rest are in one Views menu (Sublime, Are.na). */
const PHONE_TABS: Tab[] = ['blocks', 'standards'];
const PHONE_LIB: LibView[] = ['projects', 'blocks'];
/** The few shown in the row: the two key ones, or the first key one and the one open. */
const few = <T extends string>(keys: T[], open: T) => keys.includes(open) ? keys : [keys[0], open];
const CHEVRON = 'M4.5 6.5 8 10l3.5-3.5';
const MODES: { id: DocMode; name: string }[] = [{ id: 'quiet', name: 'Quiet' }, { id: 'remind', name: 'Remind' }, { id: 'off', name: 'Off' }];
type Pop = null | 'switch' | 'me' | 'add' | 'note' | 'link' | 'voice' | 'view' | 'views' | 'look' | 'teams';
/** Two people: the dock's way to the teams. */
const TEAM_ICON = 'M6 7.5a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4ZM1.8 13c.4-2.4 2-3.6 4.2-3.6s3.8 1.2 4.2 3.6M10.6 3.3a2.1 2.1 0 0 1 0 4M11.6 9.6c1.4.3 2.4 1.4 2.7 3.4';
/** How many keepsakes were on the shelf when the person last opened their page. */
const SHELF_SEEN = 'ghast.shelf.seen';

export function App({ initialRoute }: { initialRoute: string }) {
  const state = useAppState();
  // A ghast:// link that started Ghast opens on the room or person it names.
  const linked = useMemo(() => routeLink(initialRoute), [initialRoute]);
  const [view, setViewNow] = useState<'home' | 'project'>(linked ? 'home' : 'project');
  const [lib, setLibNow] = useState<LibView>(linked ? 'people' : 'projects');
  const [room, setRoom] = useState<string | null>(null);
  const [project, setProjectNow] = useState<string | null>(null);
  const [tab, setTabNow] = useState<Tab>(initialRoute === 'review' ? 'lookback' : 'blocks');
  // A change of view crossfades in place (pick 6): no slide, and the bar and the dock stay still.
  const setView = crossfading(view, setViewNow), setLib = crossfading(lib, setLibNow), setProject = crossfading(project, setProjectNow), setTab = crossfading(tab, setTabNow);
  const [zoom, setZoom] = useState<Zoom>(1);
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState<string | null>(null);
  const [thread, setThread] = useState<string | null>(null);
  const [lens, setLens] = useState<LensID>('agent');
  const [sheet, setSheet] = useState<'project' | 'share' | 'account' | 'arena' | null>(null);
  const [keys, setKeys] = useState(false);
  const goKey = useRef(0);
  // Settings is a page of its own, so a sheet (signing in) can open over it.
  const [settings, setSettings] = useState(false);
  // The Memory page, for one project or the whole archive (null).
  const [memory, setMemory] = useState<{ scope: string | null } | null>(null);
  // A team's page, by its id; and an invitation link that arrived with the address (#join=…), to be said before anything is joined.
  const [teamOpen, setTeamOpen] = useState<string | null>(null);
  const [joinLink, setJoinLink] = useState<string | null>(() => inviteToken(location.hash) ? location.hash : null);
  const [where, setWhere] = useState<Where>(linked ?? { at: 'explore' });
  const [pop, setPop] = useState<Pop>(null);
  const [draft, setDraft] = useState('');
  // The why that goes with a note or a link, kept in the same breath (Things' quick entry: one card holds it all).
  const [draftWhy, setDraftWhy] = useState('');
  const [opts, setOpts] = useState<ViewOptions>(DEFAULT_VIEW);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  // A block to open straight into the export studio, from its menu.
  const [frameFirst, setFrameFirst] = useState<string | null>(null);
  useEffect(() => { if (frameFirst && focus !== frameFirst) setFrameFirst(null); }, [focus]);
  const [dropping, setDropping] = useState(false);
  const [toastText, toast, toastAct, toastIs] = useToast();
  if (state) { knowCaptures(state.entries.map(e => e.id)); knowTinies(state.entries); }
  // What was just deleted, moved or rearranged, and how to put it back.
  const undos = useRef(new History<() => Promise<string | void> | string | void>());
  const roomsNow = useRef<Room[]>([]);
  const gridOpts = useRef<GridOpts | null>(null);
  const gridDown = useGrid(gridOpts);
  const search = useRef<HTMLInputElement>(null);
  // On a narrow screen the rail scrolls: the view in use is always brought into it.
  const rail = useRef<HTMLElement>(null);
  useEffect(() => { const on = rail.current?.querySelector<HTMLElement>('button.on'), r = rail.current; if (on && r && r.scrollWidth > r.clientWidth) r.scrollTo({ left: on.offsetLeft - (r.clientWidth - on.offsetWidth) / 2, behavior: 'smooth' }); }, [view, tab, lib]);
  // The palette: open or not, and what its field starts with. `n` remounts it so a reopen starts clean.
  const [palette, setPalette] = useState<{ start: string; n: number } | null>(null);
  const [asked, setAsked] = useState<AskState | null>(null);
  const [found, setFound] = useState<FindState | null>(null);
  const findSeq = useRef(0);
  const openFind = (q: string, scope: string | null) => { setAsked(null); setFocus(null); selection.clear(); setFound({ q, scope, seq: ++findSeq.current }); };
  const askSeq = useRef(0);
  const openPalette = (start = '') => { setPop(null); setMenu(null); setPalette(p => ({ start, n: (p?.n ?? 0) + 1 })); };

  // The project on screen can be renamed or deleted while it is open. A rename is followed (`moved` says where to,
  // from the moment it is asked for); anything else that is gone falls back to where captures land.
  const moved = useRef<{ from: string; to: string } | null>(null);
  const exists = (n: string | null | undefined) => !!n && !!state?.projects.some(p => p.name === n);
  const wanted = project && moved.current?.from === project && exists(moved.current.to) ? moved.current.to : project;
  const current = (exists(wanted) ? wanted : state?.settings.currentProject) ?? null;
  const entries = useMemo(() => (state?.entries ?? []).filter(e => e.project === current).sort(byTime), [state?.entries, current]);
  const threads = useMemo(() => findThreads(entries), [entries]);
  const focused = focus ? state?.entries.find(e => e.id === focus) ?? null : null;
  const onboarded = !!state?.settings.onboarded;
  const onboardedNow = useRef(onboarded); onboardedNow.current = onboarded;
  // The look-back asks about the person's own work; an example project has no questions waiting.
  const asks = useMemo(() => questionsFor(own(entries), { limit: 30 }).length, [entries]);

  // A project with nothing in it yet opens on the library rather than a blank page.
  useEffect(() => {
    if (!state || project !== null) return;
    if (!state.entries.some(e => e.project === state.settings.currentProject) && state.entries.length) setView('home');
  }, [!!state]);

  useEffect(() => ghast.on('route', (r: string) => {
    if (r === 'review') { setView('project'); setTab('lookback'); }
    const link = routeLink(r);
    if (link) { setAsked(null); setFound(null); setPalette(null); setSheet(null); setSettings(false); setPop(null); setFocus(null); setRoom(null); setWhere(link); setLib('people'); setView('home'); }
  }), []);
  // What the menu bar hands over (a Mac's takes these keys before the page sees them): Settings, and undo, redo and
  // select all, which mean text in a field and blocks anywhere else. Outside a field they are replayed as the key.
  // A few words from behind the window (in a browser: what a paste was kept as), said where everything else is said.
  // Words from behind the window; with blocks named, Undo takes them back (the phone's share sheet says what it kept so).
  useEffect(() => ghast.on('said', (words: string, made?: unknown) => {
    if (typeof words !== 'string' || !words) return;
    const ids = Array.isArray(made) ? made.filter((x): x is string => typeof x === 'string') : [];
    toast(words, ids.length ? { label: 'Undo', run: async () => { await call('remove', ids); toast(ids.length === 1 ? 'Taken back' : `${ids.length} taken back`); } } : undefined);
  }), []);
  useEffect(() => ghast.on('menu', (what: string) => {
    if (!onboardedNow.current) return;
    if (what === 'settings') { setPop(null); setMenu(null); setSettings(true); return; }
    if (what !== 'undo' && what !== 'redo' && what !== 'selectAll') return;
    const el = document.activeElement as HTMLElement | null;
    if (el && (/INPUT|TEXTAREA/.test(el.tagName) || el.isContentEditable)) { document.execCommand(what); return; }
    (el ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: what === 'selectAll' ? 'a' : 'z', metaKey: true, shiftKey: what === 'redo', bubbles: true, cancelable: true }));
  }), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!onboarded) return; // the first run has its own keys
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName);
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); if (palette) setPalette(null); else if (!sheet) { setSettings(false); openPalette(); } return; }
      if (palette || settings || sheet) return; // the palette, or a page or sheet over the window, has the keyboard
      if (!focus && document.querySelector('.focus.framing')) return; // a letter in the export studio: the studio has it
      if ((e.metaKey || e.ctrlKey) && e.key === 'f') { e.preventDefault(); setFocus(null); setAsked(null); setFound(null); setTimeout(() => search.current?.focus(), 30); }
      if ((e.metaKey || e.ctrlKey) && e.key === ',') { e.preventDefault(); setPop(null); setMenu(null); setSettings(true); return; }
      if (layered()) return; // a menu or popover is open: its keys are its own
      if (!typing && !focus && !e.metaKey && !e.ctrlKey && e.key >= '1' && e.key <= '8') { setAsked(null); setFound(null); setView('project'); setTab(TABS[Number(e.key) - 1].id); }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      // ? shows every key; G then a letter goes somewhere, as in Linear.
      if (e.key === '?') { e.preventDefault(); setKeys(true); return; }
      const k = e.key.toLowerCase();
      if (Date.now() - goKey.current < 1200 && 'lpr'.includes(k)) {
        goKey.current = 0; e.preventDefault(); setAsked(null); setFound(null); setFocus(null);
        if (k === 'p') setView('project'); else { setLib(k === 'r' ? 'rooms' : 'projects'); setRoom(null); setView('home'); }
        return;
      }
      if (k === 'g' && !focus) goKey.current = Date.now();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [focus, pop, onboarded, !!palette, settings, sheet, keys]);
  // An answer is a temporary group: going anywhere else lets it go.
  useEffect(() => { askSeq.current++; setAsked(null); setFound(null); selection.clear(); }, [view, tab, lib, room, project]);
  useEffect(() => { if (focus) setAsked(a => { const i = a ? a.answer.hits.findIndex(h => h.id === focus) : -1; return a && i >= 0 && i !== a.at ? { ...a, at: i } : a; }); }, [focus]);

  // The dock floats over the page. While the page is being read downwards it steps aside; it is back on the way up,
  // at either end, when the pointer comes for it, and whenever the keyboard is in it.
  const [away, setAway] = useState(false);
  useEffect(() => {
    const tops = new WeakMap<Element, number>();
    const scroll = (e: Event) => {
      const el = e.target as HTMLElement;
      if (!(el instanceof HTMLElement) || !el.matches('.content')) return;
      const top = el.scrollTop, was = tops.get(el) ?? 0;
      tops.set(el, top);
      if (top <= 24 || top + el.clientHeight >= el.scrollHeight - 24 || top < was - 4) setAway(false);
      else if (top > was + 4) setAway(true);
    };
    const near = (e: MouseEvent) => { if (e.clientX < 400 && e.clientY > window.innerHeight - 120) setAway(false); };
    document.addEventListener('scroll', scroll, true); window.addEventListener('mousemove', near);
    return () => { document.removeEventListener('scroll', scroll, true); window.removeEventListener('mousemove', near); };
  }, []);
  useEffect(() => { setAway(false); }, [view, tab, lib, room, project, focus]);
  // A toast belongs to the screen it was said on: changing screen clears it.
  useEffect(() => { toastIs.clear(); }, [view, tab, lib, room, project, !!focus, settings, !!memory, teamOpen, where]);

  // A phone has its own bar: four places with their names, and the add button floating over the page (MOBILE-REFERENCE.md).
  const phone = usePhone(onWeb);
  useEffect(() => { installFingers(); installPictures(); }, []);

  if (!state) return <SkeletonApp />;

  const open = (name: string) => { setAsked(null); setFound(null); setProject(name); setView('project'); setTab('blocks'); setFocus(null); selection.clear(); setQuery(''); setPop(null); call('saveSettings', { currentProject: name }); };
  // A new project by name. Some names can't be one (they start with @, or are words like "constructor"); say so rather than open nothing.
  const start = async (name: string) => {
    const n = name.replace(/\s+/g, ' ').trim();
    if (!n) return;
    if (!validProjectName(n)) { toast(`A project can’t be called “${n}”. Try another name.`); return; }
    const had = state.projects.some(p => p.name === n);
    await call('createProject', n); open(n); if (!had) toast(`Started ${n}`);
  };
  const rename = async (from: string, to: string) => { moved.current = { from, to }; await call('updateProject', from, { name: to }); if (project === from) setProject(to); };
  const openEntry = (id: string, e?: React.MouseEvent) => {
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey)) { clickSelect(id, e); return; }
    if (selection.get().ids.size) selection.set({ ids: new Set(), anchor: null });
    selection.setCursor(id);
    setFocus(id);
  };
  const openMenu = (id: string, e: React.MouseEvent) => setMenu({ id, x: e.clientX, y: e.clientY });
  const meta = state.projects.find(p => p.name === current);
  const rooms = roomsOf(state.themes);
  roomsNow.current = rooms;
  const saveRooms = (next: Room[]) => call('saveThemes', ROOMS_KEY, { groups: next, touched: true });
  const names = state.projects.filter(p => !p.archived).map(p => p.name);
  const askList = asked ? asked.answer.hits.map(h => state.entries.find(e => e.id === h.id)).filter((e): e is Entry => !!e) : null;
  const focusList = focused && askList?.some(e => e.id === focused.id) ? askList : focused ? (focused.project === current && view === 'project' ? entries.filter(e => !isAutomatic(e) || e.id === focused.id) : state.entries.filter(e => e.project === focused.project).sort(byTime)) : [];
  const focusEntries = focused ? (focused.project === current ? entries : state.entries.filter(e => e.project === focused.project).sort(byTime)) : [];
  const focusThread = focused ? threadOf(focused.project === current ? threads : findThreads(focusEntries), focused.id) : null;
  const whys = entries.filter(hasWhy).length;
  // The band's pictures: the latest three kept on purpose, newest first.
  const bandFiles = entries.filter(e => e.imageFile && !isAutomatic(e)).slice(-4).reverse().map(e => e.imageFile!);
  // Where the app in front can't be known (Wayland, no X11 tool), quiet and remind can't run: what is in effect is Off, and that is what is said.
  const canFront = state.front?.ok !== false;
  // In a browser nothing is captured on its own: there is no screen to watch, so documenting has no modes there.
  const web = state.platform === 'web';
  const mode: DocMode = canFront && !web ? state.settings.mode : 'off';
  const update = updateRow(state.update);
  // Your own page: from the me menu, the palette and Settings. It is there with or without an account.
  const toMyPage = () => { localStorage.setItem(SHELF_SEEN, String(shelf.length)); setAsked(null); setFound(null); setPalette(null); setSettings(false); setPop(null); setFocus(null); setRoom(null); setWhere({ at: 'me' }); setLib('people'); setView('home'); };
  const shelf = keepsakesFrom(state.settings.keepsakes), shelfNew = shelf.length > (Number(localStorage.getItem(SHELF_SEEN)) || 0);
  const set = (patch: Partial<ViewOptions>) => setOpts({ ...opts, ...patch });

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault(); setDropping(false);
    const paths = [...e.dataTransfer.files].map(f => ghast.pathOf(f)).filter(Boolean);
    if (paths.length && current) { const n = await call('importPaths', current, paths); toast(`${n} brought into ${current}`); }
  };
  const onSearch = (v: string) => {
    setQuery(v); if (v) setAsked(null); setFound(null);
    if (view === 'home') { if (v && lib !== 'blocks') setLib('blocks'); }
    else if (v && tab !== 'blocks' && tab !== 'timeline') setTab('blocks');
  };
  const shuffle = () => {
    const pool = (view === 'home' ? state.entries : entries).filter(e => !isAutomatic(e));
    if (pool.length) setFocus(pool[Math.floor(Math.random() * pool.length)].id);
  };
  const saveDraft = async () => {
    const text = draft.trim();
    if (!text || !current) return;
    // The why, if one was written, is kept as a why is kept anywhere else: with the moment it was given.
    const why = draftWhy.trim() ? keepWhy({ rationale: '' }, draftWhy, Date.now()) : {};
    if (pop === 'link') {
      // Only an address is kept as a link; anything else would be a block that opens nothing.
      const link = detectURL(text);
      if (!link) { toast('That doesn’t read as a web address. Plain words can be kept as a note.'); return; }
      await call('addNote', current, { kind: 'link', link, label: text.replace(/^https?:\/\//i, ''), ...why });
    }
    else await call('addNote', current, { kind: 'note', body: text, ...why });
    setDraft(''); setDraftWhy(''); setPop(null); toast(why.rationale ? `Kept in ${current}, with its why` : `Kept in ${current}`);
  };
  const compose = (w: 'note' | 'link') => { setDraft(''); setDraftWhy(''); setPop(w); };
  const adding = pop === 'add' || pop === 'note' || pop === 'link' || pop === 'voice';
  const bring = async (from?: 'camera' | 'photos') => { setPop(null); if (current) { const n = await call<number>('pickFiles', current, from); if (n) toast(`${n} brought into ${current}`); } };
  // Deleting, moving and connecting are not asked about: each says what it did and can be taken back.
  // A step that says how to do it again can be redone (Ctrl/⌘ Shift Z) until something new is done.
  type Step = () => Promise<string | void> | string | void;
  const did = (label: string, undo: Step, redo?: Step, quiet = false) => { undos.current.did(label, undo, redo); if (!quiet) toast(label, { label: 'Undo', run: undoLast }); };
  const undoLast = async () => {
    const last = undos.current.back();
    if (!last) { toast('Nothing to undo'); return; }
    const words = await last.undo();
    toast(words || `Undone: ${last.label}`, last.redo ? { label: 'Redo', run: redoLast } : undefined);
  };
  const redoLast = async () => {
    const next = undos.current.forward();
    if (!next?.redo) { toast('Nothing to redo'); return; }
    await next.redo();
    undos.current.did(next.label, next.undo, next.redo, true);
    toast(next.label, { label: 'Undo', run: undoLast });
  };
  const removeIDs = async (ids: string[]) => {
    const n = await call<number>('remove', ids);
    if (!n) return;
    selection.set({ ids: new Set([...selection.get().ids].filter(id => !ids.includes(id))), anchor: null });
    did(said.deleted(n), async () => { const back = await call<number>('restore', ids); return back === 1 ? '1 block put back' : `${back} blocks put back`; }, async () => { await call('remove', ids); });
  };
  const moveIDs = async (ids: string[], to: string) => {
    const places = placesOf(state.entries, ids).filter(p => p.project !== to);
    if (!places.length) return;
    await call('move', places.map(p => p.id), to);
    selection.clear();
    did(said.moved(places.length, to), async () => { await call('place', places); return places.length === 1 ? 'Moved back' : `${places.length} blocks moved back`; }, async () => { await call('move', places.map(p => p.id), to); });
  };
  // The shipped examples go in one action, and come back with Undo like anything else.
  // In a browser the example is fetched when asked for, and opened.
  const openExample = async () => {
    const r = await call<{ ok?: boolean; project?: string; error?: string }>('openExample');
    if (r?.error) return toast(r.error);
    if (r?.project) open(r.project);
  };
  const newProject = () => { setFocus(null); setPop('switch'); setTimeout(() => (document.querySelector('.switcher .side-new') as HTMLElement | null)?.focus(), 60); };
  const removeExamples = async () => {
    const n = await call<number>('removeExamples');
    if (!n) return;
    selection.clear(); setFocus(null);
    did(`The examples are removed: ${n} blocks`, async () => (await call<number>('restoreExamples')) ? 'The examples are back' : 'The examples couldn’t be put back');
  };
  // Rooms are read afresh when something is taken back, so an undo never brings back a stale copy of the others.
  const patchRoom = (id: string, ids: (now: string[]) => string[]) => saveRooms(roomsNow.current.map(r => r.id === id ? { ...r, ids: ids(r.ids) } : r));
  const connectIDs = (ids: string[], roomID: string) => {
    const r = rooms.find(x => x.id === roomID);
    if (!r) return;
    const add = ids.filter(id => !r.ids.includes(id));
    if (!add.length) { toast(`Already in ${r.title}`); return; }
    patchRoom(roomID, now => [...now, ...add.filter(id => !now.includes(id))]);
    did(said.connected(add.length, r.title), () => { patchRoom(roomID, now => now.filter(id => !add.includes(id))); return `Taken out of ${r.title} again`; }, () => { patchRoom(roomID, now => [...now, ...add.filter(id => !now.includes(id))]); });
  };
  const disconnectIDs = (ids: string[], roomID: string) => {
    const r = rooms.find(x => x.id === roomID);
    if (!r) return;
    const was = r.ids, out = ids.filter(id => was.includes(id));
    if (!out.length) return;
    patchRoom(roomID, now => now.filter(id => !out.includes(id)));
    selection.clear();
    did(said.removed(out.length, r.title), () => { patchRoom(roomID, now => was.filter(id => out.includes(id) || now.includes(id)).concat(now.filter(id => !was.includes(id)))); return `Back in ${r.title}`; }, () => { patchRoom(roomID, now => now.filter(id => !out.includes(id))); });
  };
  const rearrange = (roomID: string, next: string[]) => {
    const r = rooms.find(x => x.id === roomID);
    if (!r) return;
    const was = r.ids;
    patchRoom(roomID, () => next);
    did(said.reordered(r.title), () => { patchRoom(roomID, now => was.filter(id => now.includes(id)).concat(now.filter(id => !was.includes(id)))); return 'Back in the order it was'; }, () => { patchRoom(roomID, now => next.filter(id => now.includes(id)).concat(now.filter(id => !next.includes(id)))); });
  };
  const openRoom = view === 'home' && lib === 'rooms' && room ? rooms.find(r => r.id === room) ?? null : null;
  // One menu for a block, wherever it is met: a grid, the timeline, the map, what's related.
  const menuFor = (e: Entry): (MenuItem | null)[] => {
    const sel = selection.get().ids, many = sel.has(e.id) && sel.size > 1 ? [...sel] : null;
    // Where a block, or the selection, can go: any other project; any room, or a new one. Both can be taken back.
    const ids = many ?? [e.id], from = new Set(placesOf(state.entries, ids).map(p => p.project));
    const places: MenuItem[] = [
      { label: many ? `Move ${many.length} to…` : 'Move to…', icon: I.folder, more: () => names.filter(n => !(from.size === 1 && from.has(n))).map(n => ({ label: n, run: () => moveIDs(ids, n) })) },
      { label: many ? `Connect ${many.length} to room…` : 'Connect to room…', icon: I.arrow, more: () => [
        ...rooms.map((r): MenuItem => { const inIt = ids.every(id => r.ids.includes(id)); return { label: r.title, on: inIt, note: String(r.ids.length), run: () => inIt ? disconnectIDs(ids, r.id) : connectIDs(ids, r.id) }; }),
        ...(rooms.length ? [null] : []),
        { label: 'A new room', icon: I.plus, run: () => { const made = addRoom(roomsNow.current, 'New room'); saveRooms(made.rooms.map(r => r.id === made.room.id ? { ...r, ids } : r)); toast(`${ids.length === 1 ? 'Connected' : `${ids.length} connected`} to a new room`, { label: 'Open it', run: () => { setAsked(null); setFound(null); setFocus(null); setRoom(made.room.id); setLib('rooms'); setView('home'); } }); } },
      ] },
    ];
    if (many) return [
      { label: `Copy ${many.length} for agent`, icon: I.agent, run: async () => { await call('copyContext', e.project, many); toast(`${many.length} copied for your agent`); } },
      { label: `Favourite ${many.length}`, icon: I.star, run: () => { call('updateMany', many, { favorite: true }); } },
      null, ...places,
      ...(openRoom ? [null, { label: `Take ${many.length} out of this room`, icon: I.close, run: () => disconnectIDs(many, openRoom.id) }] : []),
      null,
      { label: `Delete ${many.length}`, icon: I.trash, danger: true, hint: '⌫', run: () => removeIDs(many) },
    ];
    return [
      { label: 'Open', icon: I.out, hint: '↵', run: () => { selection.setCursor(e.id); setFocus(e.id); } },
      ...(focus ? [] : [{ label: 'Quick look', icon: I.search, hint: 'Space', run: () => { selection.setCursor(e.id); quickLook(true); } }]),
      null,
      { label: e.favorite ? 'Remove favourite' : 'Favourite', icon: I.star, on: !!e.favorite, run: () => call('update', e.id, { favorite: !e.favorite }) },
      { label: e.pivot ? 'Not a turning point' : 'Turning point', icon: I.pivot, on: !!e.pivot, run: () => call('update', e.id, { pivot: !e.pivot }) },
      null, ...places, null,
      // Everything that sends it somewhere else, in one place: the menu stays one screen tall.
      { label: 'Share…', icon: I.share, more: () => [
        ...(e.imageFile && !/\.html?$/i.test(e.mediaFile ?? '') ? [{ label: isVideoFile(e.mediaFile) ? 'Frame the poster…' : 'Frame for sharing…', icon: I.frame, hint: 'E', run: () => { setFrameFirst(e.id); selection.setCursor(e.id); setFocus(e.id); } }] : []),
        ...(e.imageFile ? [{ label: 'Copy picture', icon: I.copy, run: () => { call('copyImage', e.imageFile); toast('Picture copied'); } },
          { label: 'Save picture…', icon: I.out, run: async () => { if (await call('saveImage', e.imageFile, displayTitle(e))) toast('Picture saved'); } }] : []),
        { label: 'Copy for agent', icon: I.agent, run: async () => { await call('copyContext', e.project, [e.id]); toast('Copied for your agent'); } },
      ] },
      { label: 'Never share', icon: I.never, on: !!e.neverShare, run: () => { call('update', e.id, { neverShare: !e.neverShare }); toast(e.neverShare ? 'Can be shared again' : 'Never given to an agent, or put on a page'); } },
      ...(e.imageFile || e.mediaFile ? [{ label: 'Show file', icon: I.folder, run: () => call('reveal', e.mediaFile ?? e.imageFile) }] : []),
      null,
      ...(openRoom?.ids.includes(e.id) && e.imageFile ? [{ label: openRoom.cover === e.id ? 'The room’s cover' : 'Use as the room’s cover', icon: I.frame, on: openRoom.cover === e.id, run: () => { saveRooms(roomsNow.current.map(r => r.id === openRoom.id ? { ...r, cover: r.cover === e.id ? undefined : e.id } : r)); toast(openRoom.cover === e.id ? 'Back to the first picture as the cover' : `Cover of ${openRoom.title}`); } }] : []),
      ...(openRoom?.ids.includes(e.id) ? [{ label: 'Take out of this room', icon: I.close, run: () => disconnectIDs([e.id], openRoom.id) }] : []),
      { label: 'Delete', icon: I.trash, danger: true, hint: '⌫', run: () => { if (focus === e.id) setFocus(null); removeIDs([e.id]); } },
    ];
  };
  // A right-click on a block anywhere in the window, unless the view has a menu of its own for it.
  const blockMenu = (e: React.MouseEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
    if (!el || e.defaultPrevented || el.closest('.palette, .onboarding') || !state.entries.some(x => x.id === el.dataset.id)) return;
    e.preventDefault(); openMenu(el.dataset.id!, e);
  };
  gridOpts.current = {
    on: onboarded && !focus && !palette && !sheet && !settings && !pop && !asked && !menu && !keys,
    entries: state.entries, rooms, room: openRoom,
    open: id => { selection.setCursor(id); setFocus(id); }, remove: removeIDs, moveTo: moveIDs, connect: connectIDs, rearrange, undo: undoLast, redo: redoLast,
  };
  const menuEntry = menu ? state.entries.find(e => e.id === menu.id) : null;

  // Ask. The answer from this computer is on screen at once; if a key is set, a model's plan is folded in when it arrives.
  const model = state.settings.ai.provider !== 'none' && state.settings.ai.key ? (state.settings.ai.provider === 'anthropic' ? 'Claude' : 'Gemini') : null;
  const HERE = 'Matched on this computer. Nothing was sent anywhere.';
  const runAsk = async (question: string, scope: string | null) => {
    const q = question.trim();
    if (!q) return;
    const seq = ++askSeq.current, all = state.entries, boards = state.themes;
    const plan = planFor(q);
    rememberAsked({ q, scope });
    setFocus(null); selection.clear(); setPop(null);
    setAsked({ answer: answerAsk(q, all, scope, plan, { boards }), at: 0, seq, note: HERE, busy: model ? `${model} is reading titles and whys to plan the search` : null });
    if (!model) return;
    const r = await call<{ reply?: string; keys?: [string, string][]; error?: string; sent: { count: number; model: string; provider: string } } | null>('askPlan', q, scope).catch(() => null);
    if (askSeq.current !== seq) return; // let go, or asked again, while it was away
    if (!r) setAsked(a => a && { ...a, busy: null, note: HERE });
    else if (r.error !== undefined || !r.reply) setAsked(a => a && { ...a, busy: null, note: `${r.error ?? `${model} had nothing to add.`} So these are matched on this computer. ${sentNote(r.sent, scope)}` });
    else setAsked({ answer: answerAsk(q, all, scope, withModel(plan, r.reply, new Map(r.keys)), { boards }), at: 0, seq: seq + 0.5, busy: null, note: sentNote(r.sent, scope) });
  };
  const keepAsk = () => {
    if (!asked) return;
    const made = addRoom(rooms, asked.answer.plan.label || asked.answer.question, asked.answer.question);
    saveRooms(made.rooms.map(r => r.id === made.room.id ? { ...r, ids: asked.answer.hits.map(h => h.id) } : r));
    setRoom(made.room.id); setLib('rooms'); setView('home'); toast(`Kept as a room: ${made.room.title}`);
  };
  const commands = (): Cmd[] => {
    const mac = state.platform === 'darwin', go = (t: Tab) => () => { setAsked(null); setFound(null); setView('project'); setTab(t); setFocus(null); };
    const lib_ = (v: LibView) => () => { setAsked(null); setFound(null); setLib(v); setRoom(null); setView('home'); setFocus(null); if (v === 'people') setWhere({ at: 'explore' }); };
    const counts = new Map<string, number>(); for (const e of state.entries) counts.set(e.project, (counts.get(e.project) ?? 0) + 1);
    const blocks = (n: number) => n ? `${n} block${n === 1 ? '' : 's'}` : 'Empty';
    const look = state.settings.appearance;
    return [
      ...state.projects.filter(p => !p.archived).map((p): Cmd => ({ id: 'project:' + p.name, kind: 'project', title: p.name, sub: blocks(counts.get(p.name) ?? 0) + (p.name === state.settings.currentProject ? ' · captures land here' : ''), words: 'project ' + (p.about ?? ''), run: () => open(p.name) })),
      ...rooms.map((r): Cmd => ({ id: 'room:' + r.id, kind: 'room', title: r.title, sub: blocks(r.ids.length), words: 'room ' + (r.note ?? ''), run: () => { setAsked(null); setFound(null); setRoom(r.id); setLib('rooms'); setView('home'); setFocus(null); } })),
      ...(current ? TABS.map((t, i): Cmd => ({ id: 'view:' + t.id, kind: 'view', title: t.name, sub: current, hint: String(i + 1), words: 'view tab', run: go(t.id) })) : []),
      ...LIB.map((t): Cmd => ({ id: 'lib:' + t.id, kind: 'view', title: t.name, sub: 'Library', words: 'library view all', run: lib_(t.id) })),
      ...(web ? [] : [{ id: 'do:capture', kind: 'action' as const, title: 'Capture an area', icon: I.camera, hint: state.gesture, words: 'screenshot shoot grab picture', run: () => call('shoot') },
        { id: 'do:record', kind: 'action' as const, title: 'Record an area', icon: I.rec, words: 'film video screen recording', run: () => call('record') }]),
      { id: 'do:note', kind: 'action', title: 'Write a note', icon: I.note, sub: current ? `Into ${current}` : undefined, words: 'new note text', run: () => { setFocus(null); compose('note'); } },
      { id: 'do:link', kind: 'action', title: 'Paste a link', icon: I.link, sub: current ? `Into ${current}` : undefined, words: 'new website url bookmark', run: () => { setFocus(null); compose('link'); } },
      { id: 'go:memory', kind: 'view', title: 'Design memory', sub: 'What Ghast has learned, and what agents read', words: 'memory taste principles agents mcp token', run: () => { setFocus(null); setMemory({ scope: view === 'project' ? current : null }); } },
      { id: 'do:ask', kind: 'action', title: 'Ask a question', icon: I.search, sub: model ? `${model} reads titles and whys` : 'On this computer', words: 'find search answer', run: () => openPalette('? ') },
      { id: 'do:files', kind: 'action', title: 'Add files', icon: I.clip, words: 'import bring in pictures', run: async () => { if (current) { const n = await call('pickFiles', current); if (n) toast(`${n} brought in`); } } },
      { id: 'do:arena', kind: 'action', title: 'Import from Are.na', icon: I.arena, words: 'arena are.na channel import bring in blocks', run: () => setSheet('arena') },
      { id: 'do:project', kind: 'action', title: 'New project', icon: I.plus, words: 'create add', run: () => { setFocus(null); setPop('switch'); setTimeout(() => (document.querySelector('.switcher .side-new') as HTMLElement | null)?.focus(), 60); } },
      { id: 'do:room', kind: 'action', title: 'New room', icon: I.plus, words: 'create add collection', run: () => { const made = addRoom(rooms, 'New room'); saveRooms(made.rooms); setRoom(made.room.id); setLib('rooms'); setView('home'); setFocus(null); } },
      ...(['light', 'dark', 'system'] as const).map((a): Cmd => ({ id: 'do:theme-' + a, kind: 'action', title: a === 'system' ? 'Match the system theme' : `${a[0].toUpperCase() + a.slice(1)} theme`, sub: look === a ? 'On now' : undefined, words: 'appearance switch theme mode night day colour color', run: () => { call('saveSettings', { appearance: a }); } })),
      ...MODES.filter(() => canFront && !web).map((m): Cmd => ({ id: 'do:mode-' + m.id, kind: 'action', title: m.id === 'quiet' ? 'Document quietly' : m.id === 'remind' ? 'Document with reminders' : 'Turn automatic capture off', sub: mode === m.id ? 'On now' : undefined, words: `documenting mode ${m.name} automatic capture nudge`, run: () => { call('saveSettings', { mode: m.id }); toast(m.id === 'off' ? 'Automatic capture is off' : `Documenting: ${m.name.toLowerCase()}`); } })),
      ...(['grid', 'mood', 'list'] as const).map((l): Cmd => ({ id: 'do:layout-' + l, kind: 'action', title: l === 'grid' ? 'Show as a grid' : l === 'mood' ? 'Show as a moodboard' : 'Show as a list', sub: opts.layout === l ? 'On now' : undefined, words: 'view layout', run: () => set({ layout: l }) })),
      { id: 'do:settings', kind: 'action', title: 'Settings', icon: I.gear, hint: mac ? '⌘,' : 'Ctrl ,', words: 'preferences options shortcut key', run: () => setSettings(true) },
      ...(meta && !meta.example ? [{ id: 'do:share', kind: 'action' as const, title: `Share ${current}`, icon: I.out, words: 'share publish link public team who can see agents', run: () => setSheet('share') }] : []),
      ...(meta ? [{ id: 'do:sources', kind: 'action' as const, title: web ? `About ${current}` : `Sources for ${current}`, icon: I.git, words: 'git folder figma connect project settings', run: () => setSheet('project') }] : []),
      ...(state.account
        ? [{ id: 'do:profile', kind: 'action' as const, title: `Open your page, @${state.account.handle}`, icon: I.out, words: 'profile account me keepsakes shelf', run: toMyPage },
           { id: 'do:signout', kind: 'action' as const, title: 'Sign out', icon: I.close, words: 'account log out', run: async () => { await call('signOut'); toast('Signed out'); } }]
        : [{ id: 'do:profile', kind: 'action' as const, title: 'Open your page', icon: I.out, words: 'profile me keepsakes shelf weeks', run: toMyPage },
           { id: 'do:signin', kind: 'action' as const, title: 'Sign in to sync and share', icon: I.out, words: 'account log in sign up publish share rooms private copy everywhere', run: () => setSheet('account') }]),
      { id: 'do:handoff', kind: 'action', title: 'Hand off to your agent', icon: I.agent, words: 'tell context claude cursor mcp', run: go('tell') },
      { id: 'do:random', kind: 'action', title: 'Open something at random', icon: I.shuffle, words: 'shuffle surprise', run: shuffle },
      ...state.entries.filter(e => !isAutomatic(e)).map((e): Cmd => ({ ...blockItem(e), run: () => setFocus(e.id) })),
    ];
  };

  // The first run has the window to itself; it ends by opening the project it made. If all that came in
  // was a history, the view shows it, rather than the usual grid that waits for things to have words.
  if (!state.settings.onboarded) return <div className={`app ${state.platform} ${state.fullscreen ? 'fs' : ''}`}><Onboarding state={state} onDone={(name, everything) => { if (name) open(name); if (everything) setOpts({ ...opts, show: 'auto' }); }} /></div>;

  // The phone bar's places. Inbox is where things land when nothing else is said: the project called Inbox, or the one captures go to.
  const inbox = names.includes('Inbox') ? 'Inbox' : state.settings.currentProject;
  const waiting = own(state.entries.filter(e => e.project === inbox && !isAutomatic(e))).filter(e => !hasWhy(e)).length;
  const mine = view === 'home' && lib === 'people' && where.at === 'me';
  const here = palette ? 'search' : pop === 'me' || mine ? 'you' : view === 'project' && current === inbox ? 'inbox' : 'library';

  const everything = lib !== 'blocks' ? '' : (() => {
    const mine = state.entries.filter(e => !e.example), all = mine.length ? mine : state.entries;
    const n = all.length, w = all.filter(hasWhy).length, p = new Set(all.map(e => e.project)).size;
    return n ? `${n.toLocaleString()} block${n === 1 ? '' : 's'} in ${p} project${p === 1 ? '' : 's'} · ${w.toLocaleString()} with a why` : 'Nothing kept yet';
  })();
  // The cover band heads every page and scrolls away with it, so the work has the whole window once it is being read.
  const band = (
    <Band slim={!asked && view === 'home' && ((lib === 'rooms' && !!room) || lib === 'projects')} compact={!!asked || (view === 'home' ? lib !== 'projects' : tab !== 'blocks')} plain={!!asked || view === 'home'} seed={asked || view === 'home' || !current ? 'Ghast' : current} theme={asked || view === 'home' || !meta ? 'garden' : meta.look} files={asked || view === 'home' ? [] : bandFiles}
      look={!asked && view === 'project' && meta ? { open: pop === 'look', toggle: () => setPop(pop === 'look' ? null : 'look') } : undefined}>
      <h1>
        {/* The trail names the place, not the app or the tab (the rail already says that): the way back to the library. */}
        {/* One pattern on every page: "Library / where you are", small and above (or before, on one line, when the head is compact). */}
        {(asked || view !== 'home' || lib !== 'projects') && <span className="trail"><button onClick={() => { setAsked(null); setFound(null); setView('home'); setLib('projects'); setRoom(null); }}>Library</button><i>/</i>
          {asked && <span>Ask</span>}</span>}
        <span className="title">
          {asked ? <button onClick={() => setAsked(null)}>{asked.answer.scope ?? 'Library'}</button> : view === 'home' ? <span>{lib === 'projects' ? 'Library' : LIB.find(t => t.id === lib)?.name ?? 'Library'}</span>
            : tab === 'blocks' ? <span>{current}</span> : <button onClick={() => setTab('blocks')}>{current}</button>}
          {!asked && view === 'project' && meta?.example && <em className="ex-tag" title="This project came with Ghast, to look around in. It is not counted as your work.">Example</em>}
        </span>
      </h1>
      {/* Everything says what it holds, as the project's head does. */}
      {!asked && view === 'home' && lib === 'blocks' && <span className="sub">{everything}</span>}
      {!asked && view === 'project' && <span className="sub">{entries.length ? `${entries.length} block${entries.length === 1 ? '' : 's'} · ${whys} with a why` : 'Empty'}</span>}
    </Band>
  );

  const goLib = (id: LibView) => { setAsked(null); setFound(null); setLib(id); setRoom(null); if (id === 'people') setWhere({ at: 'explore' }); };
  const goTab = (id: Tab) => { setTab(id); setAsked(null); setFound(null); };

  return (
    <div className={`app ${state.platform} ${state.fullscreen ? 'fs' : ''}`} onContextMenu={blockMenu} onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDropping(true); } }} onDragLeave={e => { if (e.currentTarget === e.target) setDropping(false); }} onDrop={onDrop}>
      <header className="topbar">
        <nav className="tabs" ref={rail} aria-label={view === 'home' ? 'Library' : 'Project views'}>
          {view === 'home'
            ? LIB.filter(t => !phone || few(PHONE_LIB, lib).includes(t.id)).map(t => <button key={t.id} data-spring={t.id === 'projects' || t.id === 'rooms' ? '' : undefined} className={lib === t.id && !asked ? 'on' : ''} aria-current={lib === t.id && !asked ? 'page' : undefined} onClick={() => goLib(t.id)}>{t.name}</button>)
            : TABS.filter(t => !phone || few(PHONE_TABS, tab).includes(t.id)).map(t => <button key={t.id} className={tab === t.id && !asked ? 'on' : ''} aria-current={tab === t.id && !asked ? 'page' : undefined} onClick={() => goTab(t.id)}>{t.name}{t.id === 'lookback' && asks > 0 && <em aria-label={`${asks} question${asks === 1 ? '' : 's'} waiting`}>{asks}</em>}</button>)}
          {phone && <button className={`views-more ${pop === 'views' ? 'on' : ''}`} onClick={() => setPop(pop === 'views' ? null : 'views')} aria-haspopup="menu" aria-expanded={pop === 'views'} aria-label={view === 'project' && asks > 0 && tab !== 'lookback' ? `More views, ${asks} question${asks === 1 ? '' : 's'} waiting in Look back` : 'More views'}>
            <span>Views</span>{view === 'project' && asks > 0 && tab !== 'lookback' ? <i className="dot" aria-hidden /> : <Icon d={CHEVRON} size={12} />}</button>}
        </nav>
        <div className="tools">
          <button className="jump" onClick={() => openPalette()} title="Go to, do, or ask" aria-label="Go to, do, or ask"><span>Go to or ask</span></button>
          <label className="search"><Icon d={I.search} size={15} /><input ref={search} value={query} aria-label={view === 'home' ? 'Search everything' : `Search ${current}`} placeholder={view === 'home' ? 'Search or ask everything' : `Search or ask ${current}`} onChange={e => onSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); if (query) setQuery(''); else e.currentTarget.blur(); } else if (e.key === 'Enter' && query.trim()) { e.preventDefault(); const q = query.trim(); setQuery(''); if (/\?$|^(how|what|why|when|where|who|which|did|does|is|are)\b/i.test(q)) openPalette('? ' + q); else { e.currentTarget.blur(); openFind(q, view === 'project' ? current : null); } } }} />{query ? <button className="icon" onClick={() => { setQuery(''); search.current?.focus(); }} aria-label="Clear the search" title="Clear"><Icon d={I.close} size={11} /></button>
            : null}</label>
          <button className="icon" onClick={shuffle} title="Open something at random" aria-label="Random"><Icon d={I.shuffle} /></button>
          <button className={`icon ${pop === 'view' ? 'on' : ''}`} onClick={() => setPop(pop === 'view' ? null : 'view')} title="View" aria-label="View options" aria-haspopup="dialog" aria-expanded={pop === 'view'}><Icon d="M2 4.500h12M4.500 8h7M6.500 11.500h3" /></button>
          {view === 'project' && <button className="icon" onClick={() => setSheet('project')} title="Project settings and sources" aria-label="Project"><Icon d={I.more} /></button>}
        </div>
      </header>

      <main className="main" onPointerDown={gridDown}>
        {asked ? <div className="content" key="ask">{band}<AskView ask={asked} entries={state.entries} blocked={!!focus || !!palette || !!sheet || settings || !!pop} onStep={at => setAsked(a => a && { ...a, at })} onOpen={id => setFocus(id)} onKeep={keepAsk} onAgain={() => openPalette('? ' + asked.answer.question)} onDismiss={() => { askSeq.current++; setAsked(null); setFound(null); }} onMenu={openMenu} /></div>
        : found ? <div className="content" key={'find' + found.seq}><FindView find={found} entries={state.entries} blocked={!!focus || !!palette || !!sheet || settings || !!pop} onOpen={id => setFocus(id)} onMenu={openMenu} onDismiss={() => setFound(null)} onQuery={q => setFound(f => f && { ...f, q })} /></div>
        : view === 'home' && lib === 'standards' ? <div className="content" key="lib-standards"><Standards state={state} scope={null} onOpen={id => setFocus(id)} onMemory={() => setMemory({ scope: null })} onAccount={() => setSheet('account')} toast={toast} /></div>
        : view === 'home' ? <div className="content" key={'lib' + lib}>{band}{web && phone && lib === 'projects' && <GettingStarted inline state={state} onNote={() => compose('note')} onExample={openExample} onProject={newProject} />}<Home state={state} where={where} go={setWhere} onAccount={() => setSheet('account')} frame={state.settings.frame} view={lib} setView={setLib} rooms={rooms} saveRooms={saveRooms} room={room} setRoom={setRoom} toast={toast} entries={state.entries} projects={state.projects} query={query} opts={opts} onProject={open} onOpen={openEntry} onMenu={openMenu} onRemoveExamples={removeExamples} onTeam={setTeamOpen} /></div> : current && meta && (
          <div className="content" key={current + tab}>
            {/* The standards are a document with their own title: the band would say the name twice. */}
            {tab !== 'standards' && band}
            {tab === 'blocks' && <Blocks meta={meta} entries={entries} threads={threads} saved={state.themes[current]} view={opts} query={query} onOpen={openEntry} onMenu={openMenu}
              onThemes={() => setTab('themes')} onDecisions={() => setTab('decisions')} toast={toast} onSources={() => setSheet('project')} onAdd={compose} gesture={state.gesture} fresh={web && !state.entries.some(e => !e.example)} onExample={web ? openExample : undefined} />}
            {tab === 'timeline' && <Timeline entries={entries} zoom={zoom} setZoom={setZoom} query={query} onOpen={openEntry} gesture={state.gesture} />}
            {tab === 'evolution' && <Evolution threads={threads} active={thread} setActive={setThread} onOpen={id => setFocus(id)} meta={meta} entries={entries} />}
            {tab === 'decisions' && <Decisions state={state} meta={meta} entries={entries} frame={state.settings.frame} onOpen={id => setFocus(id)} onCompare={(a, b) => { setThread(`dirs:${a}:${b}`); setTab('evolution'); }} toast={toast} />}
            {tab === 'standards' && <Standards state={state} scope={current} onOpen={id => setFocus(id)} onMemory={() => setMemory({ scope: current })} onAccount={() => setSheet('account')} toast={toast} />}
            {tab === 'themes' && <Themes project={current} entries={entries} saved={state.themes[current]} onOpen={openEntry} did={did} onRemove={removeIDs} />}
            {tab === 'lookback' && <LookBack entries={entries} all={state.entries} example={!!meta.example} onOpen={id => setFocus(id)} toast={toast} onBack={() => setTab('blocks')} />}
            {tab === 'tell' && <Tell project={current} entries={entries} onOpen={id => setFocus(id)} toast={toast} lens={lens} setLens={setLens} />}
          </div>
        )}
      </main>

      {pop && <div className="pop-scrim" onMouseDown={() => setPop(null)} />}

      {phone ? (
      <nav className="dock bar" aria-label="Places">
        <button className={`tile lib ${here === 'library' ? 'on' : ''}`} aria-current={here === 'library' ? 'page' : undefined} onClick={() => { setAsked(null); setFound(null); setFocus(null); setRoom(null); setPop(null); setLib('projects'); setView('home'); }}><Ghost size={22} /><span>Library</span></button>
        <button className={`round find ${here === 'search' ? 'on' : ''}`} onClick={() => openPalette()} aria-label="Search" aria-haspopup="dialog"><Icon d={I.search} size={19} /><span className="lab" aria-hidden>Search</span></button>
        <button className={`round inbox ${here === 'inbox' ? 'on' : ''}`} aria-current={here === 'inbox' ? 'page' : undefined} data-drop={inbox ? `project:${inbox}` : undefined} onClick={() => { if (inbox) open(inbox); }} aria-label={waiting ? `Inbox, ${waiting} without a why` : 'Inbox'}><Icon d={I.inbox} size={19} /><span className="lab" aria-hidden>Inbox</span>{waiting > 0 && <em aria-hidden>{waiting > 99 ? '99+' : waiting}</em>}</button>
        <button className={`round me ${here === 'you' ? 'on' : ''}`} onClick={() => setPop(pop === 'me' ? null : 'me')} aria-label="You: your page, theme, teams, account and settings" aria-haspopup="dialog" aria-expanded={pop === 'me'}><Avatar handle={state.account?.handle ?? ''} kept={0} size={22} /><span className="lab" aria-hidden>You</span></button>
        {/* Adding is one quiet round at the end of the same pill, not a loud button of its own. */}
        <button className={`round add ${adding ? 'on' : ''}`} onClick={() => setPop(adding ? null : 'add')} aria-label="Add" aria-haspopup="dialog" aria-expanded={adding}><Icon d={I.plus} size={19} /><span className="lab" aria-hidden>Add</span></button>
      </nav>
      ) : (
      <nav className={`dock ${away && !pop ? 'away' : ''}`} aria-label="Places">
        <button className={`tile lib ${view === 'home' ? 'on' : ''}`} aria-current={view === 'home' ? 'page' : undefined} onClick={() => { setAsked(null); setFound(null); setView('home'); setPop(null); }}><Ghost size={22} /><span>Library</span></button>
        <button className={`tile proj ${view === 'project' ? 'on' : ''}`} data-drop={current ? `project:${current}` : undefined} onClick={() => setPop(pop === 'switch' ? null : 'switch')} title="Switch project" aria-haspopup="dialog" aria-expanded={pop === 'switch'}><Icon d={I.folder} size={20} /><span>{current ?? 'Project'}</span></button>
        <i className="gap" />
        <button className={`round team ${teamOpen || pop === 'teams' ? 'on' : ''}`} onClick={() => setPop(pop === 'teams' ? null : 'teams')} title="Teams" aria-label="Teams: just you, or a team" aria-haspopup="dialog" aria-expanded={pop === 'teams'}><Icon d={TEAM_ICON} size={18} /><span className="lab" aria-hidden>Teams</span></button>
        <button className="round look-back" onClick={() => { setView('project'); setTab('lookback'); setPop(null); }} title="Look back" aria-label={asks > 0 ? `Look back, ${asks} question${asks === 1 ? '' : 's'} waiting` : 'Look back'}><Icon d={I.inbox} size={18} /><span className="lab" aria-hidden>Look back</span>{asks > 0 && <em aria-hidden>{asks}</em>}</button>
        <button className={`round me ${pop === 'me' ? 'on' : ''}`} onClick={() => setPop(pop === 'me' ? null : 'me')} title="Ghast" aria-label="Ghast: documenting, theme, account and settings" aria-haspopup="dialog" aria-expanded={pop === 'me'}><Icon d={I.gear} size={18} /><span className="lab" aria-hidden>Ghast</span>{!web && <i className={`dot ${mode}`} />}</button>
      </nav>
      )}
      {pop === 'switch' && (
        <Pop className="switcher" label="Projects" onClose={() => setPop(null)}>
          <span className="f-label">Projects</span>
          <div className="side-list">
            {state.projects.filter(p => !p.archived).map(p => {
              const n = state.entries.reduce((c, e) => c + (e.project === p.name ? 1 : 0), 0);
              return <button key={p.name} className={`side-item pop-row ${p.name === current ? 'on' : ''}`} onClick={() => open(p.name)}><span>{p.name}</span>{p.example && <i className="ex-tag">Example</i>}{p.name === state.settings.currentProject && <i className="live" title="New captures land here" />}<em>{n || ''}</em></button>;
            })}
          </div>
          <input className="side-new" aria-label="New project" placeholder="New project…" onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); start((e.target as HTMLInputElement).value); } }} />
        </Pop>
      )}
      {pop === 'me' && (
        <Pop className="me-menu" label="Ghast" onClose={() => setPop(null)}>
          <div className="me-card"><div><b>Ghast</b><span>{web ? 'Your archive, in this browser' : mode === 'quiet' ? 'Documenting quietly' : mode === 'remind' ? 'Documenting, with reminders' : 'Automatic capture is off'}</span></div></div>
          {update && <div className="pop-line update"><span>{update.text}</span><button className="btn" onClick={() => call(update.action === 'restart' ? 'updateRestart' : 'updateDownload')}>{update.button}</button></div>}
          {web ? null : canFront ? <div className="pop-line"><span>Documenting</span><Seg label="Documenting" value={mode} options={MODES.map(m => [m.id, m.name] as const)} set={m => call('saveSettings', { mode: m })} /></div>
            : <div className="pop-line"><span>Quiet and Remind can’t run on this desktop</span><button className="btn" onClick={() => { setSettings(true); setPop(null); }}>Why</button></div>}
          <div className="pop-line"><span>Theme</span><Seg label="Theme" value={state.settings.appearance} options={[['light', 'Light'], ['dark', 'Dark'], ['system', 'System']] as const} set={a => call('saveSettings', { appearance: a })} /></div>
          <hr />
          {/* Your page, with its shelf. A keepsake that has just come to be is said here, quietly, until the page has been seen: never anywhere that interrupts. */}
          <button className="pop-row me-page" onClick={toMyPage}><Avatar handle={state.account?.handle ?? ''} kept={0} size={18} /><span>Your page</span><em>{shelfNew ? 'New on the shelf' : state.account ? `@${state.account.handle}` : ''}</em></button>
          {state.account
            ? <>
                {/* How the private copy stands, in a few words. Quiet: it is something to glance at, never something to answer. */}
                <div className="pop-line sync-line" role="status"><span>Private copy</span><em>{state.settings.sync === true ? statusLine(state.sync) || 'Starting' : 'Off'}</em></div>
                <button className="pop-row" onClick={async () => { await call('signOut'); setPop(null); toast('Signed out'); }}><Icon d={I.close} size={14} /><span>Sign out</span></button></>
            : <>{state.sessionEnded && <div className="pop-line sync-line" role="status"><span>The account was signed out elsewhere</span></div>}
                <button className="pop-row" onClick={() => { setSheet('account'); setPop(null); }}><Icon d={I.out} size={14} /><span>Sign in to sync and share</span></button></>}
          <hr />
          <button className="pop-row" onClick={() => { setSettings(true); setPop(null); }}><Icon d={I.gear} size={14} /><span>Settings</span><kbd>{state.platform === 'darwin' ? '⌘,' : 'Ctrl ,'}</kbd></button>
          {meta && <button className="pop-row" onClick={() => { setSheet('project'); setPop(null); }}><Icon d={I.git} size={14} /><span>{web ? `About ${current}` : `Sources for ${current}`}</span></button>}
          <button className="pop-row" onClick={() => { setView('project'); setTab('tell'); setPop(null); }}><Icon d={I.agent} size={14} /><span>Hand off to your agent</span></button>
          <button className="pop-row" onClick={() => { setMemory({ scope: null }); setPop(null); }}><Icon d={I.note} size={14} /><span>Design memory</span></button>
          {phone && <button className="pop-row" onClick={() => setPop('teams')}><Icon d={TEAM_ICON} size={14} /><span>Teams</span></button>}
        </Pop>
      )}
      {pop === 'teams' && <TeamsPop state={state} current={teamOpen} onOpen={id => { setPop(null); setTeamOpen(id); }} onClose={() => setPop(null)} onAccount={() => setSheet('account')} toast={toast} />}
      {pop === 'views' && (
        <Pop className="view-menu views-menu" label="Views" onClose={() => setPop(null)}>
          {view === 'home'
            ? LIB.map(t => <button key={t.id} role="menuitemradio" aria-checked={lib === t.id && !asked} className={`pop-row radio ${lib === t.id && !asked ? 'on' : ''}`} onClick={() => { goLib(t.id); setPop(null); }}><span>{t.name}</span></button>)
            : TABS.map(t => <button key={t.id} role="menuitemradio" aria-checked={tab === t.id && !asked} className={`pop-row radio ${tab === t.id && !asked ? 'on' : ''}`} onClick={() => { goTab(t.id); setPop(null); }}><span>{t.name}</span>{t.id === 'lookback' && asks > 0 && <em>{asks} waiting</em>}</button>)}
        </Pop>
      )}
      {pop === 'view' && (
        <Pop className="view-menu" label="View options" onClose={() => setPop(null)}>
          <span className="f-label">View</span>
          <Seg wide label="Layout" value={opts.layout} options={[['grid', 'Grid'], ['mood', 'Moodboard'], ['list', 'List']] as const} set={l => set({ layout: l })} />
          <span className="f-label" id="vm-sort">Sort by</span>
          {([['new', 'Newest first'], ['old', 'Oldest first']] as const).map(([id, name]) => <button key={id} role="radio" aria-checked={opts.sort === id} className={`pop-row radio ${opts.sort === id ? 'on' : ''}`} onClick={() => set({ sort: id })}><span>{name}</span></button>)}
          <span className="f-label" id="vm-show">Show</span>
          {([['all', 'Everything you kept'], ['key', 'Key moments'], ['nowhy', 'No why yet'], ['fav', 'Favourites'], ['auto', 'Automatic captures too']] as const).map(([id, name]) => <button key={id} role="radio" aria-checked={opts.show === id} className={`pop-row radio ${opts.show === id ? 'on' : ''}`} onClick={() => set({ show: id })}><span>{name}</span></button>)}
          <hr />
          <button role="checkbox" aria-checked={opts.whys} className={`pop-row check ${opts.whys ? 'on' : ''}`} onClick={() => set({ whys: !opts.whys })}><span>Your whys under each block</span></button>
        </Pop>
      )}

      {pop === 'look' && meta && (
        <Pop className="looks" label="The cover’s colour" onClose={() => setPop(null)}>
          <span className="f-label">The cover’s colour</span>
          <div className="looks-grid">
            {[undefined, ...THEMES.map(t => t.id)].map(id => (
              <button key={id ?? 'auto'} className={`pop-row ${(meta.look ?? undefined) === id ? 'on' : ''}`} aria-pressed={(meta.look ?? undefined) === id} onClick={() => call('updateProject', meta.name, { look: id })}>
                <Swatch seed={meta.name} theme={id} files={id ? [] : bandFiles} /><span>{id ? THEMES.find(t => t.id === id)!.name : 'Its pictures'}</span>
              </button>))}
          </div>
        </Pop>
      )}
      <div className="fab-wrap">
        {pop === 'add' && (
          <Pop className="add" label="Add" onClose={() => setPop(null)}>
            {!web && <><button className="pop-row" onClick={() => { setPop(null); call('shoot'); }}><Icon d={I.camera} size={15} /><span>Capture an area</span><kbd>{state.gesture}</kbd></button>
            <button className="pop-row" onClick={() => { setPop(null); call('record'); }}><Icon d={I.rec} size={15} /><span>Record an area</span></button>
            <hr /></>}
            {/* On a phone the camera and the photo library are the main ways in, so they come first. The Android app asks
                its own camera and library; a phone's browser asks through the file picker. */}
            {onPhone ? <><button className="pop-row" onClick={() => { setPop(null); call('phonePhotos', true); }}><Icon d={I.camera} size={15} /><span>Camera</span></button>
            <button className="pop-row" onClick={() => { setPop(null); call('phonePhotos', false); }}><Icon d={I.photo} size={15} /><span>Photos</span></button></>
            : phone && <><button className="pop-row" onClick={() => bring('camera')}><Icon d={I.camera} size={15} /><span>Camera</span></button>
            <button className="pop-row" onClick={() => bring('photos')}><Icon d={I.photo} size={15} /><span>Photos</span></button></>}
            <button className="pop-row" onClick={() => bring()}><Icon d={I.clip} size={15} /><span>{phone ? 'Files' : 'Add files'}</span></button>
            <button className="pop-row" onClick={() => compose('link')}><Icon d={I.link} size={15} /><span>Paste a link</span></button>
            <button className="pop-row" onClick={() => compose('note')}><Icon d={I.note} size={15} /><span>Write a note</span></button>
            {web && <button className="pop-row" onClick={() => setPop('voice')}><Icon d={I.mic} size={15} /><span>Say a voice note</span></button>}
            <button className="pop-row" onClick={() => { setPop(null); setSheet('arena'); }}><Icon d={I.arena} size={15} /><span>Import from Are.na</span></button>
            {web && !onPhone && !phone && <><hr /><OnComputer>Capturing and recording the screen happen in Ghast on a computer, and what is kept there appears here.</OnComputer></>}
          </Pop>
        )}
        {(pop === 'note' || pop === 'link') && (
          <Pop className="add compose" label={pop === 'note' ? 'Write a note' : 'Paste a link'} onClose={() => setPop(null)}>
            {pop === 'note'
              ? <textarea autoFocus className="cp-note" rows={3} aria-label="A note" placeholder="A note, in your words." value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) saveDraft(); }} />
              : <input autoFocus className="cp-link" aria-label="A link" placeholder="https://" value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') saveDraft(); }} />}
            {/* The why, in the same card: optional, in the person's italic, kept with the note or the link by the same key. */}
            <label className="cp-why"><span>Why</span><textarea rows={1} aria-label="Why keep it" placeholder="Why keep it? Optional." value={draftWhy} onChange={e => setDraftWhy(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveDraft(); } }} /></label>
            <div className="row"><span className="quiet small">Into {current}</span><button className="btn primary" disabled={!draft.trim()} onClick={saveDraft}>Keep</button></div>
          </Pop>
        )}
        {pop === 'voice' && current && <VoiceCard into={current} onClose={() => setPop(null)} toast={toast} />}
        {web && !phone && !pop && !focused && <GettingStarted state={state} onNote={() => compose('note')} onExample={openExample} onProject={newProject} />}
        {!phone && <button className={`fab ${adding ? 'on' : ''}`} onClick={() => setPop(adding ? null : 'add')} aria-label="Add" title="Add" aria-haspopup="dialog" aria-expanded={adding}><Icon d={I.plus} size={22} /></button>}
      </div>

      {!focused && <SelBar current={current} projects={names} rooms={rooms} room={openRoom} toast={toast} onMove={moveIDs} onConnect={connectIDs} onTakeOut={disconnectIDs} onDelete={removeIDs} />}

      {focused && <Focus entry={focused} list={focusList} thread={focusThread} all={state.entries} board={reconcileBoard(state.themes[focused.project], focusEntries)} projects={names} rooms={rooms} saveRooms={saveRooms}
        onRoom={id => { setRoom(id); setLib('rooms'); setView('home'); setFocus(null); }}
        onClose={() => setFocus(null)} onGo={setFocus} toast={toast} did={did}
        meta={state.projects.find(p => p.name === focused.project)} frame={state.settings.frame} frameFirst={frameFirst}
        onDelete={id => { setFocus(null); removeIDs([id]); }} onMove={(id, to) => moveIDs([id], to)}
        onProject={name => { open(name); }}
        onThemes={() => { if (focused.project !== current) open(focused.project); setTab('themes'); setView('project'); setFocus(null); }}
        onEvolution={id => { if (focused.project !== current) open(focused.project); setThread(id); setTab('evolution'); setView('project'); setFocus(null); }} />}
      {palette && <Palette key={palette.n} cmds={commands()} scope={view === 'project' ? current : null} names={state.projects.map(p => p.name)} rooms={rooms.map(r => r.title)} model={model} mac={state.platform === 'darwin'} start={palette.start}
        onAsk={runAsk} onNew={(what, name) => { if (what === 'project') start(name); else { const made = addRoom(rooms, name); saveRooms(made.rooms); setRoom(made.room.id); setLib('rooms'); setView('home'); setFocus(null); toast(`Made a room: ${made.room.title}`); } }}
        onFind={q => openFind(q, view === 'project' ? current : null)} onClose={() => setPalette(null)} />}
      {keys && <Keys mac={state.platform === 'darwin'} web={onWeb} onClose={() => setKeys(false)} />}
      {menu && menuEntry && <ContextMenu at={menu} items={menuFor(menuEntry)} onClose={() => setMenu(null)} />}
      {memory && <MemoryPage state={state} scope={memory.scope} onClose={() => setMemory(null)} onOpen={id => { setMemory(null); setFocus(id); }} toast={toast} />}
      {settings && <SettingsPage state={state} onClose={() => setSettings(false)} toast={toast} onAccount={() => setSheet('account')} onArena={() => { setSettings(false); setSheet('arena'); }} onProfile={toMyPage} onTeam={id => { setSettings(false); setTeamOpen(id); }} />}
      {teamOpen && <TeamPage key={teamOpen} state={state} id={teamOpen} onClose={() => setTeamOpen(null)} onSwitch={setTeamOpen} toast={toast} />}
      {joinLink && state.account && <JoinSheet state={state} link={joinLink} onClose={() => { setJoinLink(null); history.replaceState(null, '', location.pathname + location.search); }} onJoined={id => { setJoinLink(null); history.replaceState(null, '', location.pathname + location.search); setTeamOpen(id); }} toast={toast} />}
      {sheet === 'account' && <AccountSheet state={state} onClose={() => setSheet(null)} toast={toast} />}
      {sheet === 'arena' && <ArenaSheet state={state} onClose={() => setSheet(null)} onOpen={name => open(name)} toast={toast} />}
      {(sheet === 'project' || sheet === 'share') && meta && <ProjectSheet key={sheet} sharing={sheet === 'share'} onAccount={() => setSheet('account')} project={meta} state={state} count={entries.length} onClose={() => setSheet(null)} toast={toast} onRename={to => rename(meta.name, to)} onDeleted={() => { setSheet(null); setProject(null); setFocus(null); setView('home'); setLib('projects'); toast(`${meta.name} deleted`); }} />}
      {dropping && <div className="dropzone" role="status"><div>Drop to bring into <b>{current}</b></div></div>}
      <GridLayer entries={state.entries} projects={names} rooms={rooms} current={current} onOpen={id => setFocus(id)} />
      {toastText && <div key={`toast-${toastIs.n}`} className={`toast ${toastAct ? 'act' : ''} ${toastIs.leaving ? 'leaving' : ''}`} role="status" tabIndex={-1} title={toastText} onClick={e => e.currentTarget.focus()}
        onPointerEnter={() => toastIs.hold(true)} onPointerLeave={() => toastIs.hold(false)} onFocus={() => toastIs.hold(true)} onBlur={() => toastIs.hold(false)}><span>{toastText}</span>{toastAct && <button onClick={toastAct.run}>{toastAct.label}{toastAct.label === 'Undo' ? <kbd>{state.platform === 'darwin' ? '⌘Z' : 'Ctrl Z'}</kbd> : toastAct.label === 'Redo' ? <kbd>{state.platform === 'darwin' ? '⇧⌘Z' : 'Ctrl Shift Z'}</kbd> : null}</button>}
        {toastAct && <button className="toast-x" onClick={() => toastIs.clear(true)} aria-label="Close" title="Close"><Icon d={I.close} size={11} /></button>}</div>}
    </div>
  );
}

/** What can be done to a selection, in the dark of the dock. It listens for the selection itself, so the page behind it doesn't redraw. */
function SelBar({ current, projects, rooms, room, toast, onMove, onConnect, onTakeOut, onDelete }: {
  current: string | null; projects: string[]; rooms: Room[]; room: Room | null; toast: (t: string) => void;
  onMove: (ids: string[], to: string) => void; onConnect: (ids: string[], roomID: string) => void; onTakeOut: (ids: string[], roomID: string) => void; onDelete: (ids: string[]) => void;
}) {
  const sel = useSelection();
  if (!sel.ids.size) return null;
  const ids = [...sel.ids];
  return (
    <div className="selbar" role="toolbar" aria-label="Selection">
      <b aria-live="polite">{ids.length} selected</b>
      <button title="Copy for agent" onClick={async () => { await call('copyContext', current, ids); toast(`${ids.length} copied for your agent`); }}><Icon d={I.agent} /><span>Copy for agent</span></button>
      <CommitButton ids={ids} toast={toast} />
      <button title="Favourite" onClick={() => { call('updateMany', ids, { favorite: true }); selection.clear(); }}><Icon d={I.star} /><span>Favourite</span></button>
      <Choose up icon={I.folder} label="Move to a project" title="Move to…" options={projects.map(n => [n, n] as const)} set={n => onMove(ids, n)} />
      {rooms.some(r => r.id !== room?.id) && <Choose up icon={I.arrow} label="Connect to a room" title="Connect to…" options={rooms.filter(r => r.id !== room?.id).map(r => [r.id, r.title] as const)} set={id => { onConnect(ids, id); selection.clear(); }} />}
      {room && <button title="Take out of this room" onClick={() => onTakeOut(ids, room.id)}><Icon d={I.close} /><span>Take out</span></button>}
      <button title="Delete" onClick={() => onDelete(ids)}><Icon d={I.trash} /><span>Delete</span></button>
      <button className="icon" onClick={() => selection.clear()} aria-label="Clear the selection" title="Clear the selection"><Icon d={I.close} /></button>
    </div>
  );
}

/**
 * A project's cover, across the top of its pages: one flat colour sampled from its latest pictures (or the colour
 * chosen for it), the name set large on it, and those pictures edge to edge on the right. Pages that are not a
 * project's (the library, an answer) have no cover: their title is set on the paper.
 */
function Band({ seed, theme, files, look, slim, compact, plain, children }: { seed: string; theme?: string; files: string[]; look?: { open: boolean; toggle: () => void }; slim?: boolean; compact?: boolean; plain?: boolean; children: React.ReactNode }) {
  const cover = useCover(seed, files, theme);
  const pics = files.slice(0, compact ? 3 : 4);
  return (
    <div className={`crumb cover-band ${slim ? 'slim' : ''} ${compact ? 'compact' : ''} ${plain ? 'plain' : ''}`} style={plain ? undefined : coverStyle(cover)} data-from={plain ? undefined : cover.from}>
      {children}
      {!plain && pics.length > 0 && <span className={`band-pics n${pics.length}`} aria-hidden>{pics.map((f, i) => <img key={f} className={`p${i}`} src={media(f)} alt="" draggable={false} />)}</span>}
      {look && <button className="band-look" onClick={look.toggle} aria-haspopup="dialog" aria-expanded={look.open} aria-label="Choose the cover’s colour" title="Choose the cover’s colour">Colour</button>}
    </div>
  );
}

/** A cover drawn small, to choose by. */
function Swatch({ seed, theme, files }: { seed: string; theme?: string; files: string[] }) {
  const c = useCover(seed, files, theme);
  return <span style={coverStyle(c)} />;
}

/** Whether the page is as narrow as a phone. Only a browser is ever that narrow; the desktop window stops wider. */
function usePhone(on: boolean) {
  const q = '(max-width: 640px)';
  const [is, setIs] = useState(() => on && matchMedia(q).matches);
  useEffect(() => {
    if (!on) return;
    const m = matchMedia(q), f = () => setIs(m.matches);
    f(); m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [on]);
  return is;
}

/** A voice note, said into the add sheet: hold, speak, let go. What is kept is the voice, on a note of its own. */
function VoiceCard({ into, onClose, toast }: { into: string; onClose: () => void; toast: (t: string) => void }) {
  const voice = useVoiceRecorder(async said => {
    const made = await call<Entry>('addNote', into, { kind: 'note', body: `A voice note, ${voiceClock(said.seconds)}` });
    const r = made && await call<{ seconds: number } | null>('keepVoice', made.id, said.wav, said.peaks);
    onClose();
    toast(r ? `Voice note kept in ${into}` : 'That voice note couldn’t be kept');
  });
  const on = voice.state === 'listening' || voice.state === 'opening';
  const hold = (e: React.PointerEvent) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); voice.start(); };
  return (
    <Pop className="add compose voice-card" label="Say a voice note" onClose={onClose}>
      <div className={`vc-stage ${on ? 'on' : ''}`} role="status">
        {on ? <><Waveform peaks={voice.levels} live /><span className="mono">{voiceClock(voice.seconds)}</span></>
          : <span className="quiet">{voice.state === 'denied' ? 'The microphone wasn’t allowed. Your browser’s settings for this page can allow it.' : 'Hold the button and say it. Let go to keep it.'}</span>}
      </div>
      <div className="row"><span className="quiet small">Into {into}</span>
        <button className={`btn primary vc-hold ${on ? 'on' : ''}`} onPointerDown={hold} onPointerUp={() => voice.end()} onPointerCancel={() => voice.end()} onContextMenu={e => e.preventDefault()}
          onKeyDown={e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); voice.start(); } }} onKeyUp={e => { if (e.key === ' ' || e.key === 'Enter') voice.end(); }}><Icon d={I.mic} size={15} />{on ? 'Let go to keep' : 'Hold to speak'}</button></div>
    </Pop>
  );
}
