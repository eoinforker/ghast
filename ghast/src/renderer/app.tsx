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
import { DocMode, Entry, ThemeBoard, byTime, displayTitle, hasWhy, isAutomatic, isVideoFile, own, validProjectName } from '../core/types';
import { call, ghast, media, onPhone, onWeb, useAppState } from './api';
import { THEMES } from '../core/cover';
import { coverStyle, useCover } from './cover';
import { Avatar } from './avatar';
import { GridLayer, GridOpts, clickSelect, quickLook, useGrid } from './grid';
import { layered } from './dialog';
import { crossfading, transitionFocus } from './motion';
import { installFingers } from './fingers';
import { Choose, ContextMenu, Focus, Ghost, Icon, I, Mark, MenuItem, Pop, Seg, SkeletonApp, knowCaptures, knowProjectWhys, useToast } from './parts';
import { installPictures, knowTinies } from './pictures';
import { Keys } from './keys';
import { cellOf, cells, selection, useSelection } from './selection';
import { AskState, AskView } from './views/ask';
import { FindState, FindView } from './views/find';
import { Blocks, DEFAULT_VIEW, ViewOptions } from './views/blocks';
import { Evolution } from './views/evolution';
import { Decisions, DirectionBar, DirectionRows } from './views/decisions';
import { Home, LibView, OpenArchiveWork, PROJECTS_ORDER_KEY } from './views/home';
import { LookBack } from './views/lookback';
import { Where } from './views/people';
import { routeLink, updateRow } from '../core/update';
import { Route, pathOf, routeOf, stepKind } from '../core/routes';
import { statusLine } from '../core/syncstatus';
import { FirstRun } from './views/firstrun';
import { OnComputer } from './web';
import { useVoiceRecorder, Waveform } from './voice';
import { voiceClock } from '../core/voice';
import { Cmd, Palette, rememberAsked } from './views/palette';
import { AccountSheet, ProjectSheet, SettingsPage } from './views/sheets';
import { AddToSheet, ExtensionSheet, NewCollectionSheet } from './views/collection';
import { ArenaSheet } from './views/arena';
import { ImportSheet } from './views/import';
import { Tell } from './views/tell';
import { MemoryPage } from './views/memory';
import { JoinSheet, TeamPage, TeamsPop } from './views/team';
import { inviteToken } from '../core/teams';
import { Board } from './views/board';
import { Timeline } from './views/timeline';
import { Standards } from './views/standards';
import { DeadEnds, LibHead, MoreIcon, OnlyLine, ProjectHead, useStandards } from './views/head';
import { YouMenu } from './views/you';
import { SORTS, TYPES, applyFilter, filterLabel, typeCounts } from '../core/filter';
import { FIND_COLORS } from '../core/find';
import { APPEARANCES, applyLook, themeFor } from '../core/look';
import { projectWhys } from '../core/why';
import { installNativeShareListener, nativeHaptic, syncNativeStatusBar } from './native-bridge';

type Tab = 'blocks' | 'board' | 'standards' | 'timeline' | 'versions' | 'decisions' | 'dropped' | 'missing' | 'export';
/** Every collection has three primary views: Grid, Board, and Timeline. */
const TABS: { id: Tab; name: string }[] = [{ id: 'blocks', name: 'Grid' }, { id: 'board', name: 'Board' }, { id: 'timeline', name: 'Timeline' }];
/** The Timeline's filters: each keeps its own route (/timeline, /versions, …) so Back and reloads preserve it. */
const TIMELINE: { id: Tab; name: string }[] = [{ id: 'timeline', name: 'All' }, { id: 'versions', name: 'Snapshots' }, { id: 'decisions', name: 'Decisions' }, { id: 'dropped', name: 'Tried and dropped' }, { id: 'missing', name: 'Missing notes' }];
const VIEWS: Tab[] = ['blocks', 'board', 'standards', 'timeline', 'versions', 'decisions', 'dropped', 'missing', 'export'];
/** Addresses from before the views had plain names: each still opens where it went. */
const WAS: Record<string, Tab> = { evolution: 'versions', lookback: 'missing', review: 'missing', themes: 'board', tell: 'export', references: 'blocks', items: 'blocks', grid: 'blocks', deadends: 'dropped' };
const tabOf = (v: string): Tab => (VIEWS as string[]).includes(v) ? v as Tab : WAS[v] ?? 'blocks';
/** The tab a view sits under. */
const groupOf = (t: Tab): Tab => TIMELINE.some(x => x.id === t) ? 'timeline' : t;
/** The library's own views. Rooms and people live under Explore; search is a place of its own. */
const LIB_VIEWS: LibView[] = ['projects', 'blocks', 'recap', 'shared', 'rooms', 'people'];
const CHEVRON = 'M4.5 6.5 8 10l3.5-3.5';
const MODES: { id: DocMode; name: string }[] = [{ id: 'quiet', name: 'Quiet' }, { id: 'remind', name: 'Remind' }, { id: 'off', name: 'Off' }];
type Pop = null | 'switch' | 'me' | 'add' | 'note' | 'link' | 'voice' | 'view' | 'teams' | 'project' | 'sources' | 'why';
/** Explore: minimalist compass mark for visual discovery & community gardens. */
const EXPLORE_ICON = 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2Zm2.3 3.7L9 9l-3.3 1.3L7 7l3.3-1.3Z';
/** A device held in the hand (its main pointer is a finger), where a camera is something you point. */
const touchFirst = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** How many keepsakes were on the shelf when the person last opened their page. */
const SHELF_SEEN = 'ghast.shelf.seen';
/** Pure visual masonry grid by default (false); toggle on to show stacked captions & whys under prints. */
const GRID_WHYS_KEY = 'ghast.gridWhys';
/** Set when an account has just been made in a browser: the first run opens once. */
export const WELCOME = 'ghast.welcome';
/** Session key shared with src/web/gate.tsx for incoming ?keep= viral-loop items. */
const PENDING_KEEP_KEY = 'ghast.pendingKeep';
interface PendingKeep { url: string; title: string; source: string }

function validKeepUrl(raw: string): string {
  const s = raw.trim().slice(0, 2000);
  if (!s) return '';
  if (/^https?:\/\/\S+$/i.test(s)) return s;
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  return '';
}

function takePendingKeep(): PendingKeep | null {
  try {
    const params = new URLSearchParams(location.search);
    const fromUrl = validKeepUrl(params.get('keep') ?? '');
    if (fromUrl) {
      const pending: PendingKeep = {
        url: fromUrl,
        title: (params.get('title') ?? '').trim().slice(0, 200),
        source: (params.get('source') ?? '').trim().slice(0, 120),
      };
      sessionStorage.removeItem(PENDING_KEEP_KEY);
      params.delete('keep'); params.delete('title'); params.delete('source'); params.delete('signup');
      const qs = params.toString();
      history.replaceState(history.state, '', location.pathname + (qs ? `?${qs}` : '') + location.hash);
      return pending;
    }
    const raw = sessionStorage.getItem(PENDING_KEEP_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_KEEP_KEY);
    const parsed = JSON.parse(raw);
    const url = validKeepUrl(String(parsed?.url ?? ''));
    if (!url) return null;
    return {
      url,
      title: String(parsed?.title ?? '').trim().slice(0, 200),
      source: String(parsed?.source ?? '').trim().slice(0, 120),
    };
  } catch {
    return null;
  }
}

/** 3-pigment Ghast Colour Loupe icon shared with Explore's search bar. */
function TopbarColorLoupeIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="8.8" cy="8.8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="8.8" cy="6.1" r="1.55" fill="#c45335" />
      <circle cx="6.4" cy="10.4" r="1.55" fill="#d69b3a" />
      <circle cx="11.2" cy="10.4" r="1.55" fill="#0c7a57" />
      <path d="M13.8 13.8L17.4 17.4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export function App({ initialRoute }: { initialRoute: string }) {
  const state = useAppState();
  // A ghast:// link that started Ghast opens on the room or person it names.
  const linked = useMemo(() => routeLink(initialRoute), [initialRoute]);
  const [view, setViewNow] = useState<'home' | 'project'>(linked ? 'home' : 'project');
  const [lib, setLibNow] = useState<LibView>(linked ? 'people' : 'projects');
  const [room, setRoom] = useState<string | null>(null);
  const [project, setProjectNow] = useState<string | null>(null);
  const [tab, setTabNow] = useState<Tab>(initialRoute === 'review' ? 'missing' : 'blocks');
  // A change of view crossfades in place (pick 6): no slide, and the bar and the dock stay still.
  const setView = crossfading(view, setViewNow), setLib = crossfading(lib, setLibNow), setProject = crossfading(project, setProjectNow), setTab = crossfading(tab, setTabNow);
  const [zoom, setZoom] = useState<Zoom>(1);
  const [query, setQuery] = useState('');
  const [focus, setFocusNow] = useState<string | null>(null);
  const [activity, setActivity] = useState<{ label: string; error?: string; retry?: () => void } | null>(null);
  const scrollAnchor = useRef<{ id: string; top: number } | null>(null);
  const setFocus = (id: string | null) => {
    if (id && !focus) {
      const sc = document.querySelector<HTMLElement>('.content');
      if (sc) {
        const sr = sc.getBoundingClientRect();
        const first = cells().find(c => c.getBoundingClientRect().bottom > sr.top + 8);
        if (first?.dataset.id) scrollAnchor.current = { id: first.dataset.id, top: first.getBoundingClientRect().top - sr.top };
      }
    }
    transitionFocus(focus, id, () => setFocusNow(id));
  };
  useEffect(() => {
    if (focus || !scrollAnchor.current) return;
    const anchor = scrollAnchor.current;
    scrollAnchor.current = null;
    requestAnimationFrame(() => {
      const sc = document.querySelector<HTMLElement>('.content'), el = cellOf(anchor.id);
      if (!sc || !el) return;
      const delta = (el.getBoundingClientRect().top - sc.getBoundingClientRect().top) - anchor.top;
      if (Math.abs(delta) > 2) sc.scrollTop += delta;
    });
  }, [focus]);
  useEffect(() => { document.querySelector<HTMLElement>('.content')?.scrollTo(0, 0); }, [view, tab, lib, project]);
  const [thread, setThread] = useState<string | null>(null);
  const [lens, setLens] = useState<LensID>('agent');
  const [sheet, setSheet] = useState<'project' | 'share' | 'account' | 'arena' | 'import' | 'newCollection' | 'extension' | null>(null);
  const [addToIds, setAddToIds] = useState<string[] | null>(null);
  const [pubSyncing, setPubSyncing] = useState(false);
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
  const [draftTitle, setDraftTitle] = useState('');
  // The why that goes with a note or a link, kept in the same breath (Things' quick entry: one card holds it all).
  const [draftWhy, setDraftWhy] = useState('');
  // Where a note or a link goes: the project on screen, unless another is chosen in the card.
  const [draftInto, setDraftInto] = useState<string | null>(null);
  // What was just brought in, waiting for its one line of why.
  const [whyFor, setWhyFor] = useState<{ ids: string[]; into: string; why?: string; note?: boolean } | null>(null);
  const [opts, setOpts] = useState<ViewOptions>(DEFAULT_VIEW);
  const [showWhys, setShowWhys] = useState<boolean>(() => {
    try { return localStorage.getItem(GRID_WHYS_KEY) === '1'; } catch { return false; }
  });
  const toggleWhys = () => setShowWhys(prev => {
    const next = !prev;
    try { localStorage.setItem(GRID_WHYS_KEY, next ? '1' : '0'); } catch { /* private window */ }
    return next;
  });
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  // A block to open straight into the export studio, from its menu, or straight into its why field (W).
  const [frameFirst, setFrameFirst] = useState<string | null>(null);
  const [whyFirst, setWhyFirst] = useState<string | null>(null);
  useEffect(() => { if (frameFirst && focus !== frameFirst) setFrameFirst(null); if (whyFirst && focus !== whyFirst) setWhyFirst(null); }, [focus]);
  const [dropping, setDropping] = useState(false);
  // In a browser the first run follows making an account (the sign-in page is its first step); src/web/gate.tsx asks for it.
  const [welcome, setWelcome] = useState(() => { try { return onWeb && localStorage.getItem(WELCOME) === '1'; } catch { return false; } });
  const [toastText, toast, toastAct, toastIs] = useToast();
  if (state) { knowCaptures(state.entries.map(e => e.id)); knowTinies(state.entries); knowProjectWhys(projectWhys(state.projects)); }
  // What was just deleted, moved or rearranged, and how to put it back.
  const undos = useRef(new History<() => Promise<string | void> | string | void>());
  const roomsNow = useRef<Room[]>([]);
  // References waiting to go into a project that is being named in the switcher (Move to project, New project…).
  const movingInto = useRef<string[] | null>(null);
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
  const openFind = (q: string, scope: string | null, color?: string) => { setAsked(null); setFocus(null); selection.clear(); setFound({ q, scope, ...(color ? { color } : {}), seq: ++findSeq.current }); };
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
    if (onWeb && routeOf(location.pathname).at !== 'none') return; // the address says where to open
    if (!state.entries.some(e => e.project === state.settings.currentProject) && state.entries.length) setView('home');
  }, [!!state]);

  useEffect(() => ghast.on('route', (r: string) => {
    if (r === 'review') { setView('project'); setTab('missing'); }
    const link = routeLink(r);
    if (link) { setAsked(null); setFound(null); setPalette(null); setSheet(null); setSettings(false); setPop(null); setFocus(null); setRoom(null); setWhere(link); setLib('people'); setView('home'); }
  }), []);
  // What the menu bar hands over (a Mac's takes these keys before the page sees them): Settings, and undo, redo and
  // select all, which mean text in a field and blocks anywhere else. Outside a field they are replayed as the key.
  // A few words from behind the window (in a browser: what a paste was kept as), said where everything else is said.
  // Words from behind the window; with blocks named, Undo takes them back (the phone's share sheet says what it kept so).
  const [dockHappy, setDockHappy] = useState(false);
  const dockHappyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const celebrateSave = () => {
    nativeHaptic('success');
    if (dockHappyTimer.current) clearTimeout(dockHappyTimer.current);
    setDockHappy(true);
    dockHappyTimer.current = setTimeout(() => { setDockHappy(false); dockHappyTimer.current = null; }, 1600);
  };
  useEffect(() => () => { if (dockHappyTimer.current) clearTimeout(dockHappyTimer.current); }, []);
  useEffect(() => { if (pop === 'why') celebrateSave(); }, [pop]);
  useEffect(() => ghast.on('said', (words: string, made?: unknown) => {
    if (typeof words !== 'string' || !words) return;
    const ids = Array.isArray(made) ? made.filter((x): x is string => typeof x === 'string') : [];
    if (ids.length) celebrateSave();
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
      if (!typing && !focus && !e.metaKey && !e.ctrlKey && !e.altKey && e.key >= '1' && e.key <= '3') { setAsked(null); setFound(null); setView('project'); setTab((['blocks', 'board', 'timeline'] as Tab[])[Number(e.key) - 1]); }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      // / goes to search, as on the web: the field in the bar, or Search itself where there is no field.
      if (e.key === '/' && !focus && !found) { e.preventDefault(); if (search.current && search.current.offsetParent) search.current.focus(); else openPalette(); return; }
      // ? shows every key; G then a letter goes somewhere, as in Linear.
      if (e.key === '?') { e.preventDefault(); setKeys(true); return; }
      const k = e.key.toLowerCase();
      if (Date.now() - goKey.current < 1200 && 'lprsy'.includes(k)) {
        goKey.current = 0; e.preventDefault(); setAsked(null); setFound(null); setFocus(null);
        if (k === 'p') setView('project');
        else if (k === 's') { setView('project'); setTab('standards'); }
        else if (k === 'y') setSettings(true);
        else { setLib(k === 'r' ? 'shared' : 'projects'); setRoom(null); setView('home'); }
        return;
      }
      if (k === 'g' && !focus) goKey.current = Date.now();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [focus, pop, onboarded, !!palette, settings, sheet, keys, view, !!found]);
  // An answer is a temporary group: going anywhere else lets it go.
  useEffect(() => { askSeq.current++; setAsked(null); setFound(null); selection.clear(); }, [view, tab, lib, room, project]);
  useEffect(() => { if (focus) setAsked(a => { const i = a ? a.answer.hits.findIndex(h => h.id === focus) : -1; return a && i >= 0 && i !== a.at ? { ...a, at: i } : a; }); }, [focus]);

  // The dock floats on a strip of its own at the foot of the window (look.css): the page scrolls above it, so nothing
  // is ever under it and it never needs to step aside.
  // A toast belongs to the screen it was said on: changing screen clears it.
  useEffect(() => { toastIs.clear(); }, [view, tab, lib, room, project, !!focus, settings, !!memory, teamOpen, where]);

  // A phone has its own bar: four places with their names, and the add button floating over the page (MOBILE-REFERENCE.md).
  const phone = usePhone(onWeb);
  const ownWhys = useMemo(() => own(state?.entries ?? []).filter(hasWhy).length, [state?.entries]);
  const phoneNewcomer = (phone || onPhone) && ownWhys < 10;
  useEffect(() => { installFingers(); installPictures(); }, []);

  // Live Garden auto-republish: whenever a published project's blocks, whys, or Board change,
  // quietly re-publish after a short pause (and flush on pagehide) so shared gardens never go stale.
  const pubSig = useRef<Map<string, string> | null>(null);
  const pubTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const pubPending = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!state?.account) return;
    const published = state.projects.filter(p => p.pub && !p.example && !p.localOnly);
    const next = new Map<string, string>();
    for (const p of published) {
      const items = state.entries.filter(e => e.project === p.name && !e.example);
      const sig = JSON.stringify({
        about: p.about ?? '',
        items: items.map(e => [e.id, e.title, e.rationale, e.body, e.imageFile ?? '', !!e.neverShare, e.stage ?? '']),
        order: state.themes[p.name]?.order ?? null,
        board: state.themes[p.name]?.canvas ?? null,
      });
      next.set(p.name, sig);
    }
    if (pubSig.current === null) { pubSig.current = next; return; }
    for (const [name, sig] of next) {
      const prev = pubSig.current.get(name);
      if (prev !== undefined && prev !== sig) {
        const old = pubTimers.current.get(name);
        if (old) clearTimeout(old);
        pubPending.current.add(name);
        pubTimers.current.set(name, setTimeout(async () => {
          pubTimers.current.delete(name);
          pubPending.current.delete(name);
          setPubSyncing(true);
          try { await call('shareProject', name); } catch { /* retry next edit */ } finally { setPubSyncing(false); }
        }, 2200));
      }
    }
    pubSig.current = next;
  }, [state?.account?.handle, state?.projects, state?.entries, state?.themes]);
  useEffect(() => {
    const flush = () => {
      if (!pubPending.current.size) return;
      for (const name of [...pubPending.current]) {
        const t = pubTimers.current.get(name);
        if (t) clearTimeout(t);
        pubTimers.current.delete(name);
        pubPending.current.delete(name);
        call('shareProject', name).catch(() => {});
      }
    };
    const onVis = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVis);
    return () => { window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  // The theme: the page carries it as attributes (core/look.ts), and <meta name="theme-color"> + native StatusBar stay synced.
  useEffect(() => {
    if (!state) return;
    const { appearance, customTheme } = state.settings;
    applyLook(document.documentElement, appearance, customTheme);
    const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
    const syncChrome = () => {
      const resolved = themeFor(appearance, !!mq?.matches, customTheme);
      syncNativeStatusBar(resolved.dark, resolved.paper);
    };
    syncChrome();
    if (appearance === 'system' && mq) {
      mq.addEventListener?.('change', syncChrome);
      return () => mq.removeEventListener?.('change', syncChrome);
    }
  }, [state?.settings.appearance, state?.settings.customTheme?.paper, state?.settings.customTheme?.accent]);
  const projectDoc = useStandards(state, view === 'project' ? (state?.projects.some(p => p.name === current) ? current : null) : null);
  const byId = useMemo(() => new Map((state?.entries ?? []).map(e => [e.id, e])), [state?.entries]);
  const userSort = useRef<Map<string, ViewOptions['sort']>>(new Map());
  const hasCustomOrder = !!(view === 'project' && current && state?.themes[current]?.order?.length);
  // A standard's captures belong to the project they came from: another project starts with everything.
  useEffect(() => { setOpts(o => o.only ? { ...o, only: undefined } : o); }, [current]);
  // Opening or reloading a collection with a saved custom order restores "Your order" unless the user chose another sort this session.
  useEffect(() => {
    if (view !== 'project' || !current) return;
    const picked = userSort.current.get(current);
    const want = picked ?? (hasCustomOrder ? 'yours' : 'new');
    setOpts(o => o.sort === want ? o : { ...o, sort: want });
  }, [view, current, hasCustomOrder]);
  // In a browser every place has an address (core/routes.ts): Back and Forward walk the app, and a reload opens where
  // you were. The address follows what is on screen; going Back or opening an address puts that on screen.
  const routeNow: Route = !state ? { at: 'none' } : settings ? { at: 'settings' } : focus ? { at: 'item', id: focus } : found ? { at: 'search' }
    : view === 'home' ? (lib === 'rooms' && room ? { at: 'room', room } : lib === 'rooms' || lib === 'shared' ? { at: 'shared' } : lib === 'people' ? { at: 'shared', people: true } : { at: 'library', lib })
    : current ? { at: 'project', project: current, view: tab } : { at: 'none' };
  const routePath = pathOf(routeNow);
  const stateNow = useRef(state); stateNow.current = state;
  const [routeGen, setRouteGen] = useState(0);
  const settling = useRef<number | null>(null), routed = useRef(false);
  const goRoute = (r: Route) => {
    const s = stateNow.current;
    if (!s || r.at === 'none') return;
    const gen = (settling.current ?? routeGen) + 1;
    settling.current = gen; setRouteGen(gen);
    setPalette(null); setPop(null); setMenu(null); setSheet(null); setAsked(null); setFound(null);
    setSettings(r.at === 'settings');
    if (r.at === 'settings') return;
    if (r.at === 'item') { if (s.entries.some(e => e.id === r.id)) setFocusNow(r.id); else setFocusNow(null); return; }
    setFocusNow(null); selection.clear();
    if (r.at === 'search') { setFound({ q: new URLSearchParams(location.search).get('q') ?? '', scope: null, seq: ++findSeq.current }); return; }
    if (r.at === 'library') { setRoom(null); setLibNow((LIB_VIEWS as string[]).includes(r.lib) && r.lib !== 'shared' && r.lib !== 'rooms' && r.lib !== 'people' ? r.lib as LibView : 'projects'); setViewNow('home'); }
    else if (r.at === 'shared') { setRoom(null); if (r.people) { setLibNow('people'); setWhere(w => w.at === 'explore' || w.at === 'following' ? { at: 'me' } : w); } else { setLibNow('shared'); setWhere(w => w.at === 'explore' || w.at === 'following' ? w : { at: 'explore' }); } setViewNow('home'); }
    else if (r.at === 'room') { setRoom(r.room); setLibNow('rooms'); setViewNow('home'); }
    else if (r.at === 'project') {
      if (!s.projects.some(p => p.name === r.project)) { setRoom(null); setLibNow('projects'); setViewNow('home'); return; }
      setProjectNow(r.project); setViewNow('project'); setTabNow(tabOf(r.view));
    }
  };
  const [topbarColorOpen, setTopbarColorOpen] = useState(false);
  const topbarSearchRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!topbarColorOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setTopbarColorOpen(false); } };
    const onDown = (e: PointerEvent) => { if (topbarSearchRef.current && !topbarSearchRef.current.contains(e.target as Node)) setTopbarColorOpen(false); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown, true);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown, true); };
  }, [topbarColorOpen]);

  // Incoming ?keep=<url>&title=<t>&source=<s> viral loop (from public /explore or a public garden, persisted across signup in sessionStorage ghast.pendingKeep):
  // auto-keep straight into Inbox on first boot and confirm with "Kept in your Inbox".
  const pendingKeepRef = useRef<PendingKeep | null>(onWeb ? takePendingKeep() : null);
  const pendingKeepToastRef = useRef(false);
  const welcomeNow = useRef(welcome); welcomeNow.current = welcome;
  useEffect(() => {
    const item = pendingKeepRef.current;
    if (!item || !state) return;
    pendingKeepRef.current = null;
    (async () => {
      const target = 'Inbox';
      if (!state.projects.some(p => p.name === target)) await call('createProject', target).catch(() => {});
      const resolvedUrl = item.url.startsWith('/') ? `${location.origin}${item.url}` : item.url;
      const title = item.title || resolvedUrl.replace(/^https?:\/\//i, '').slice(0, 120);
      const safeBase = title.replace(/[^\w\s-]/g, '').trim().slice(0, 72) || 'kept-item';
      let made: Entry | null = null;
      try {
        const r = await fetch(item.url, { credentials: 'same-origin' });
        if (r.ok) {
          const rawType = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
          const isVid = rawType.startsWith('video/');
          const isImg = rawType.startsWith('image/');
          if (isImg || isVid) {
            const buf = await r.arrayBuffer();
            if (buf.byteLength > 0 && buf.byteLength <= 25 * 1024 * 1024) {
              const ext = isVid
                ? (rawType === 'video/webm' ? 'webm' : rawType === 'video/quicktime' ? 'mov' : 'mp4')
                : (rawType === 'image/png' ? 'png' : rawType === 'image/webp' ? 'webp' : rawType === 'image/gif' ? 'gif' : 'jpg');
              made = await call<Entry | null>('keepPicture', target, `${safeBase}.${ext}`, buf, rawType, '');
              if (made?.id) {
                await call('update', made.id, {
                  title: title.slice(0, 300),
                  link: resolvedUrl,
                  ...(item.source ? { sourceApp: item.source, body: item.source } : {}),
                  label: (item.source ? `${title} · ${item.source}` : title).slice(0, 200),
                });
              }
            }
          }
        }
      } catch { /* fall back to saving as a link */ }
      if (!made?.id) {
        made = await call<Entry | null>('addNote', target, {
          kind: 'link',
          link: resolvedUrl,
          title: title.slice(0, 300),
          label: (item.source ? `${title} · ${item.source}` : title).slice(0, 200),
          ...(item.source ? { sourceApp: item.source, body: item.source } : {}),
        });
      }
      if (made?.id) {
        celebrateSave();
        if (welcomeNow.current) pendingKeepToastRef.current = true;
        else toast('Kept in your Inbox');
      }
    })();
  }, [!!state]);

  // Shared from another app (PWA share_target, Android /app/?share=..., or Capacitor ghast://share?...):
  // kept at once in the active collection, and the Saved sheet lets the user move it or add a note.
  const shared = useRef<URLSearchParams | null>(
    onWeb && (location.pathname === '/app/share' || new URLSearchParams(location.search).has('share'))
      ? new URLSearchParams(location.search)
      : null,
  );
  const consumeSharedParams = (q: URLSearchParams, into: string, cleanUrl = false) => {
    const said = [q.get('url'), q.get('share'), q.get('text'), q.get('title')].map(x => (x ?? '').trim());
    const link = said.map(x => detectURL(x) ?? (x.match(/https?:\/\/\S+/)?.[0] ? detectURL(x.match(/https?:\/\/\S+/)![0]) : null)).find(Boolean) ?? null;
    const words = said.filter((x, idx, arr) => x && arr.indexOf(x) === idx).join('\n').slice(0, 100_000);
    const hasFiles = q.get('shared') === '1' && Number(q.get('files') || 0) > 0;
    if (cleanUrl && onWeb) history.replaceState(null, '', '/app/');
    if (!into) return;
    (async () => {
      if (hasFiles && typeof caches !== 'undefined') {
        try {
          const sc = await caches.open('ghast-share-v1');
          const keys = await sc.keys();
          const ids: string[] = [];
          for (const req of keys) {
            const res = await sc.match(req);
            if (!res) continue;
            const buf = await res.arrayBuffer();
            const type = res.headers.get('content-type') || 'image/jpeg';
            const name = decodeURIComponent(res.headers.get('x-ghast-name') || 'shared.jpg');
            const made = await call<Entry | null>('keepPicture', into, name, buf, type, words);
            if (made?.id) ids.push(made.id);
          }
          await caches.delete('ghast-share-v1');
          if (ids.length) { setWhyFor({ ids, into, ...(words ? { why: words } : {}) }); setPop('why'); return; }
        } catch { /* fall through to text/link share */ }
      }
      if (!link && !words) return;
      const made = await call<Entry | null>('addNote', into, link ? { kind: 'link', link, label: (q.get('title') || link.replace(/^https?:\/\//i, '')).slice(0, 200) } : { kind: 'note', body: words });
      if (made?.id) { setWhyFor({ ids: [made.id], into }); setPop('why'); }
    })();
  };
  useEffect(() => {
    const q = shared.current;
    if (!q || !state) return;
    shared.current = null;
    consumeSharedParams(q, state.settings.currentProject, true);
  }, [!!state]);
  useEffect(() => installNativeShareListener(rawUrl => {
    try {
      const parsed = new URL(rawUrl, location.origin);
      const params = parsed.searchParams;
      if (![...params.keys()].length) return;
      const s = stateNow.current;
      if (s) consumeSharedParams(params, s.settings.currentProject, false);
      else shared.current = params;
    } catch { /* ignore malformed deep link */ }
  }), []);
  useEffect(() => {
    if (!onWeb || !state || routed.current) return;
    routed.current = true;
    goRoute(routeOf(location.pathname));
  }, [!!state]);
  useEffect(() => {
    if (!onWeb || !state || !routed.current) return;
    if (settling.current !== null) {
      if (routeGen !== settling.current) return; // what the address asked for isn't on screen yet
      settling.current = null;
      if (location.pathname !== routePath) history.replaceState(history.state, '', routePath + location.search + location.hash);
      return;
    }
    const k = stepKind(location.pathname, routePath);
    if (k === 'push') history.pushState({ ghast: routePath }, '', routePath);
    else if (k === 'replace') history.replaceState(history.state, '', routePath + location.search + location.hash);
  }, [routePath, routeGen, !!state]);
  useEffect(() => {
    if (!onWeb) return;
    const back = () => goRoute(routeOf(location.pathname));
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  });
  if (!state) return <SkeletonApp />;

  const open = (name: string) => { setAsked(null); setFound(null); setProject(name); setView('project'); setTab('blocks'); setFocus(null); selection.clear(); setQuery(''); setPop(null); call('saveSettings', { currentProject: name }); };
  // A new project by name. Some names can't be one (they start with @, or are words like "constructor"); say so rather than open nothing.
  const start = async (name: string) => {
    const n = name.replace(/\s+/g, ' ').trim();
    if (!n) return;
    if (!validProjectName(n)) { toast(`A project can’t be called “${n}”. Try another name.`); return; }
    const had = state.projects.some(p => p.name === n);
    await call('createProject', n);
    // Made from Move to project: what was being moved goes into it, and stays where it was on screen.
    const ids = movingInto.current; movingInto.current = null;
    if (ids?.length) { setPop(null); await moveIDs(ids, n); return; }
    open(n); if (!had) toast(`Started ${n}`);
  };
  const makeProject = async (name: string): Promise<string | null> => {
    const n = name.replace(/\s+/g, ' ').trim();
    if (!n) return null;
    if (!validProjectName(n)) { toast(`A project can’t be called “${n}”. Try another name.`); return null; }
    await call('createProject', n);
    return n;
  };
  const rename = async (from: string, to: string) => {
    moved.current = { from, to };
    await call('updateProject', from, { name: to });
    const projOrder = stateNow.current?.themes[PROJECTS_ORDER_KEY]?.order;
    if (projOrder?.includes(from)) call('saveThemes', PROJECTS_ORDER_KEY, { groups: [], order: projOrder.map(n => n === from ? to : n), touched: true });
    if (project === from) setProject(to);
  };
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
  const set = (patch: Partial<ViewOptions>) => {
    if (patch.sort && view === 'project' && current) userSort.current.set(current, patch.sort);
    setOpts(o => ({ ...o, ...patch }));
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault(); setDropping(false);
    const paths = [...e.dataTransfer.files].map(f => ghast.pathOf(f)).filter(Boolean);
    if (paths.length && current) { const n = await call<number>('importPaths', current, paths); if (n) celebrateSave(); toast(`${n} brought into ${current}`); }
  };
  const onSearch = (v: string) => {
    setQuery(v);
    if (v.trim()) {
      setAsked(null);
      setFocus(null);
      setFound(f => f ? { ...f, q: v } : { q: v, scope: null, seq: ++findSeq.current });
    } else {
      setFound(null);
    }
  };
  const shuffle = () => {
    const pool = (view === 'home' ? state.entries : entries).filter(e => !isAutomatic(e));
    if (pool.length) setFocus(pool[Math.floor(Math.random() * pool.length)].id);
  };
  const saveDraft = async () => {
    const text = draft.trim(), title = draftTitle.trim(), into = draftInto && names.includes(draftInto) ? draftInto : current;
    if ((!text && !(pop === 'note' && title)) || !into) return;
    // The why, if one was written, is kept as a why is kept anywhere else: with the moment it was given. A note is
    // its own words, so it has no second box for a why.
    const why = pop === 'link' && draftWhy.trim() ? keepWhy({ rationale: '' }, draftWhy, Date.now()) : {};
    let made: Entry | null = null;
    if (pop === 'link') {
      // Only an address is kept as a link; anything else would be a reference that opens nothing.
      const link = detectURL(text);
      if (!link) { toast('That doesn’t read as a web address. Plain words can be kept as a note.'); return; }
      made = await call<Entry | null>('addNote', into, { kind: 'link', link, label: text.replace(/^https?:\/\//i, ''), ...why });
    }
    else made = await call<Entry | null>('addNote', into, { kind: 'note', ...(title ? { title } : {}), body: text });
    const note = pop === 'note';
    setDraft(''); setDraftTitle(''); setDraftWhy(''); setDraftInto(null);
    celebrateSave();
    // Every add ends on the same small Saved sheet: where it went, the projects it can move to, and the why.
    if (made?.id) { setWhyFor({ ids: [made.id], into, why: why.rationale, note }); setPop('why'); }
    else { setPop(null); toast(`Saved to ${into}`); }
  };
  const compose = (w: 'note' | 'link') => { setDraft(''); setDraftTitle(''); setDraftWhy(''); setDraftInto(null); setPop(w); };
  const adding = pop === 'add' || pop === 'note' || pop === 'link' || pop === 'voice' || pop === 'sources' || pop === 'why';
  const bring = async (from?: 'camera' | 'photos') => {
    setPop(null);
    if (!current) return;
    const into = current, had = new Set((await call<{ entries: Entry[] }>('state')).entries.map(e => e.id));
    const n = await call<number>('pickFiles', current, from);
    if (!n) return;
    celebrateSave();
    // What just came in, whatever day it was made (a photo carries the day it was taken): the Saved sheet says where it
    // went and asks the why once, for all of it. An empty one keeps them as they are.
    const fresh = (await call<{ entries: Entry[] }>('state')).entries.filter(e => !had.has(e.id) && e.project === into && !hasWhy(e));
    if (fresh.length) { setDraftWhy(''); setWhyFor({ ids: fresh.map(e => e.id), into }); setPop('why'); } else toast(`${n} brought into ${into}`);
  };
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
  const newProject = () => { setFocus(null); setPop(null); setSheet('newCollection'); };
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
  const rearrangeProject = (proj: string, nextVisible: string[]) => {
    const s = stateNow.current;
    if (!s || !nextVisible.length) return;
    const projEntries = s.entries.filter(e => e.project === proj);
    const live = new Set(projEntries.map(e => e.id));
    const existing = s.themes[proj];
    const wasOrder = existing?.order?.length ? [...existing.order] : undefined;
    const wasSort = opts.sort;
    const base: string[] = [];
    const seen = new Set<string>();
    const add = (id: string) => { if (live.has(id) && !seen.has(id)) { seen.add(id); base.push(id); } };
    if (existing?.order?.length) existing.order.forEach(add);
    else if (existing?.groups?.length) for (const g of existing.groups) g.ids.forEach(add);
    for (const e of [...projEntries].sort(byTime).reverse()) add(e.id);
    const vis = nextVisible.filter(id => live.has(id));
    const visSet = new Set(vis);
    let vi = 0;
    const merged = base.map(id => visSet.has(id) ? vis[vi++] : id);
    while (vi < vis.length) merged.push(vis[vi++]);
    const saveOrder = (order: string[] | undefined) => {
      const curState = stateNow.current;
      const cur = curState?.themes[proj];
      const curEntries = (curState?.entries ?? []).filter(e => e.project === proj);
      const rec = cur?.groups?.length ? cur : reconcileBoard(cur, curEntries);
      const groups = rec.groups.length ? rec.groups : (order?.length ? [{ id: 'unsorted', title: 'Unsorted', ids: order }] : []);
      const nextBoard: ThemeBoard = { ...(cur ?? { groups: [], touched: true }), groups, touched: true };
      if (order?.length) nextBoard.order = order; else delete nextBoard.order;
      call('saveThemes', proj, nextBoard);
    };
    saveOrder(merged);
    userSort.current.set(proj, 'yours');
    setOpts(o => o.sort === 'yours' ? o : { ...o, sort: 'yours' });
    did(
      'Order updated',
      () => {
        saveOrder(wasOrder);
        const backSort = wasOrder?.length ? 'yours' : wasSort;
        userSort.current.set(proj, backSort);
        setOpts(o => o.sort === backSort ? o : { ...o, sort: backSort });
        return 'Back in the order it was';
      },
      () => {
        saveOrder(merged);
        userSort.current.set(proj, 'yours');
        setOpts(o => o.sort === 'yours' ? o : { ...o, sort: 'yours' });
      },
    );
  };
  const reorderProjects = (nextNames: string[]) => {
    const prev = stateNow.current?.themes[PROJECTS_ORDER_KEY]?.order;
    const was = prev ? [...prev] : undefined;
    const saveProjOrder = (order: string[] | undefined) => {
      call('saveThemes', PROJECTS_ORDER_KEY, { groups: [], ...(order?.length ? { order } : {}), touched: true });
    };
    saveProjOrder(nextNames);
    did(
      'Collection order updated',
      () => { saveProjOrder(was); return 'Back in the order it was'; },
      () => { saveProjOrder(nextNames); },
    );
  };
  const openRoom = view === 'home' && lib === 'rooms' && room ? rooms.find(r => r.id === room) ?? null : null;
  // One menu for a block, wherever it is met: a grid, the timeline, the map, what's related.
  const menuFor = (e: Entry): (MenuItem | null)[] => {
    const sel = selection.get().ids, many = sel.has(e.id) && sel.size > 1 ? [...sel] : null;
    // Where a block, or the selection, can go: any other project; any room, or a new one. Both can be taken back.
    const ids = many ?? [e.id], from = new Set(placesOf(state.entries, ids).map(p => p.project));
    const places: MenuItem[] = [
      { label: many ? `Add ${many.length} to collection…` : 'Add to collection…', icon: I.folder, run: () => setAddToIds(ids) },
      { label: many ? `Move ${many.length} to project…` : 'Move to project…', icon: I.folder, more: () => [...names.filter(n => !(from.size === 1 && from.has(n))).map((n): MenuItem => ({ label: n, run: () => moveIDs(ids, n) })), null,
        { label: 'New project…', icon: I.plus, run: () => { movingInto.current = ids; newProject(); } }] },
      { label: many ? `Add ${many.length} to a shared collection…` : 'Add to a shared collection…', icon: I.arrow, more: () => [
        ...rooms.map((r): MenuItem => { const inIt = ids.every(id => r.ids.includes(id)); return { label: r.title, on: inIt, note: String(r.ids.length), run: () => inIt ? disconnectIDs(ids, r.id) : connectIDs(ids, r.id) }; }),
        ...(rooms.length ? [null] : []),
        { label: 'A new collection', icon: I.plus, run: () => { const made = addRoom(roomsNow.current, 'New collection'); saveRooms(made.rooms.map(r => r.id === made.room.id ? { ...r, ids } : r)); toast(`${ids.length === 1 ? 'Added' : `${ids.length} added`} to a new collection`, { label: 'Open it', run: () => { setAsked(null); setFound(null); setFocus(null); setRoom(made.room.id); setLib('rooms'); setView('home'); } }); } },
      ] },
    ];
    if (many) {
      const picCount = many.filter(id => byId.get(id)?.imageFile).length;
      return [
      ...(picCount >= 2 && picCount <= 12 ? [{ label: `Combine ${picCount} into sequence`, icon: I.photo, run: async () => {
        const made = await call<Entry | null>('combineSequence', many);
        if (made) { selection.clear(); toast(`Combined ${picCount} frames into one sequence`); setFocus(made.id); }
      } }] : []),
      { label: `Favourite ${many.length}`, icon: I.star, run: () => { call('updateMany', many, { favorite: true }); } },
      null, ...places,
      ...(openRoom ? [null, { label: `Take ${many.length} out of this collection`, icon: I.close, run: () => disconnectIDs(many, openRoom.id) }] : []),
      null,
      { label: `Delete ${many.length}`, icon: I.trash, danger: true, hint: '⌫', run: () => removeIDs(many) },
    ];
    }
    return [
      { label: 'Open', icon: I.out, hint: '↵', run: () => { selection.setCursor(e.id); setFocus(e.id); } },
      ...(focus ? [] : [{ label: 'Quick look', icon: I.search, hint: 'Space', run: () => { selection.setCursor(e.id); quickLook(true); } }]),
      null,
      { label: e.favorite ? 'Remove favourite' : 'Favourite', icon: I.star, on: !!e.favorite, run: () => call('update', e.id, { favorite: !e.favorite }) },
      null, ...places, null,
      // Everything that sends it somewhere else, in one place: the menu stays one screen tall.
      { label: 'Share…', icon: I.share, more: () => [
        ...(e.imageFile && !/\.html?$/i.test(e.mediaFile ?? '') ? [{ label: isVideoFile(e.mediaFile) ? 'Frame the poster…' : 'Frame for sharing…', icon: I.frame, hint: 'E', run: () => { setFrameFirst(e.id); selection.setCursor(e.id); setFocus(e.id); } }] : []),
        ...(e.imageFile ? [{ label: 'Copy picture', icon: I.copy, run: () => { call('copyImage', e.imageFile); toast('Picture copied'); } },
          { label: 'Save picture…', icon: I.out, run: async () => { if (await call('saveImage', e.imageFile, displayTitle(e))) toast('Picture saved'); } }] : []),
        ...(onPhone ? [] : [{ label: 'Copy for an AI tool', icon: I.agent, run: async () => { await call('copyContext', e.project, [e.id]); toast('Copied for your AI tool'); } }]),
      ] },
      { label: 'Never share', icon: I.never, on: !!e.neverShare, run: () => { call('update', e.id, { neverShare: !e.neverShare }); toast(e.neverShare ? 'Can be shared again' : 'Never given to an AI tool, or put on a page'); } },
      ...(e.imageFile || e.mediaFile ? [{ label: 'Show file', icon: I.folder, run: () => call('reveal', e.mediaFile ?? e.imageFile) }] : []),
      null,
      ...(openRoom?.ids.includes(e.id) && e.imageFile ? [{ label: openRoom.cover === e.id ? 'The collection’s cover' : 'Use as the cover', icon: I.frame, on: openRoom.cover === e.id, run: () => { saveRooms(roomsNow.current.map(r => r.id === openRoom.id ? { ...r, cover: r.cover === e.id ? undefined : e.id } : r)); toast(openRoom.cover === e.id ? 'Back to the first picture as the cover' : `Cover of ${openRoom.title}`); } }] : []),
      ...(openRoom?.ids.includes(e.id) ? [{ label: 'Take out of this collection', icon: I.close, run: () => disconnectIDs([e.id], openRoom.id) }] : []),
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
    current: view === 'project' && tab === 'blocks' && !asked && !found ? current : null,
    open: id => { selection.setCursor(id); setFocus(id); }, openWhy: id => { selection.setCursor(id); setWhyFirst(id); setFocus(id); }, remove: removeIDs, moveTo: moveIDs, connect: connectIDs, rearrange, rearrangeProject, undo: undoLast, redo: redoLast,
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
    setRoom(made.room.id); setLib('rooms'); setView('home'); toast(`Kept as a shared collection: ${made.room.title}`);
  };
  const commands = (): Cmd[] => {
    const mac = state.platform === 'darwin', go = (t: Tab) => () => { setAsked(null); setFound(null); setView('project'); setTab(t); setFocus(null); };
    const lib_ = (v: LibView) => () => { setAsked(null); setFound(null); setLib(v); setRoom(null); setView('home'); setFocus(null); if (v === 'shared') setWhere({ at: 'explore' }); };
    const counts = new Map<string, number>(); for (const e of state.entries) counts.set(e.project, (counts.get(e.project) ?? 0) + 1);
    const blocks = (n: number) => n ? `${n} item${n === 1 ? '' : 's'}` : 'Empty';
    const VIEW_NAMES: [Tab, string][] = [['blocks', 'Grid'], ['board', 'Board'], ['timeline', 'Timeline'], ['versions', 'Snapshots'], ['standards', 'Standards & palette'], ['decisions', 'Decisions'], ['dropped', 'Tried and dropped'], ['missing', 'Missing notes'], ['export', 'Export & AI tools']];
    const PLACES: [LibView, string, string][] = [['projects', 'Library', 'library collections projects inbox home'], ['blocks', 'Everything', 'library everything all items references'], ['shared', 'Explore', 'explore discover shared collections people following teams'], ['recap', 'Monthly recap', 'month recap letter year']];
    const look = state.settings.appearance;
    return [
      ...state.projects.filter(p => !p.archived).map((p): Cmd => ({ id: 'project:' + p.name, kind: 'project', title: p.name, sub: blocks(counts.get(p.name) ?? 0) + (p.name === state.settings.currentProject ? ' · captures land here' : ''), words: 'project ' + (p.about ?? ''), run: () => open(p.name) })),
      ...rooms.map((r): Cmd => ({ id: 'room:' + r.id, kind: 'room', title: r.title, sub: blocks(r.ids.length), words: 'shared collection ' + (r.note ?? ''), run: () => { setAsked(null); setFound(null); setRoom(r.id); setLib('rooms'); setView('home'); setFocus(null); } })),
      ...(current ? VIEW_NAMES.map(([id, name]): Cmd => ({ id: 'view:' + id, kind: 'view', title: name, sub: current, hint: id === 'blocks' ? '1' : id === 'board' ? '2' : id === 'timeline' ? '3' : undefined, words: 'view tab ' + (id === 'board' ? 'canvas arrange garden map themes' : id === 'versions' ? 'evolution snapshots' : id === 'missing' ? 'look back whys' : id === 'dropped' ? 'dead ends' : id === 'export' ? 'tell hand off' : ''), run: go(id) })) : []),
      ...PLACES.map(([id, name, words]): Cmd => ({ id: 'lib:' + id, kind: 'view', title: name, sub: id === 'shared' ? undefined : 'Library', words, run: lib_(id) })),
      ...(web ? [] : [{ id: 'do:capture', kind: 'action' as const, title: 'Capture an area', icon: I.camera, hint: state.gesture, words: 'screenshot shoot grab picture', run: () => call('shoot') },
        { id: 'do:record', kind: 'action' as const, title: 'Record an area', icon: I.rec, words: 'film video screen recording', run: () => call('record') }]),
      { id: 'do:note', kind: 'action', title: 'Write a note', icon: I.note, sub: current ? `Into ${current}` : undefined, words: 'new note text', run: () => { setFocus(null); compose('note'); } },
      { id: 'do:link', kind: 'action', title: 'Paste a link', icon: I.link, sub: current ? `Into ${current}` : undefined, words: 'new website url bookmark', run: () => { setFocus(null); compose('link'); } },
      ...(onPhone ? [] : [{ id: 'go:memory', kind: 'view' as const, title: 'What AI tools read', sub: 'Your principles and reasons, as Claude or Cursor reads them', words: 'memory taste principles agents mcp token ai tools claude cursor', run: () => { setFocus(null); setMemory({ scope: view === 'project' ? current : null }); } }]),
      { id: 'do:ask', kind: 'action', title: 'Ask a question', icon: I.search, sub: model ? `${model} reads titles and whys` : 'On this computer', words: 'find search answer', run: () => openPalette('? ') },
      { id: 'do:files', kind: 'action', title: 'Add files', icon: I.clip, words: 'import bring in pictures', run: async () => { if (current) { const n = await call('pickFiles', current); if (n) toast(`${n} brought in`); } } },
      { id: 'do:folder', kind: 'action', title: 'Import a folder', icon: I.folder, words: 'folder directory subfolder import bring in pictures video files', run: async () => { const r = await call<{ projects: string[]; files: number } | null>('importFolder'); if (r?.projects.length) { toast(`${r.files} brought in, in ${r.projects.length === 1 ? r.projects[0] : `${r.projects.length} projects`}`); if (r.projects.length === 1) open(r.projects[0]); else toLibrary(); } } },
      { id: 'do:import', kind: 'action', title: 'Import…', icon: I.more, words: 'import bring in arena are.na folder channel', run: () => { setFocus(null); setPop('sources'); } },
      { id: 'do:project', kind: 'action', title: 'New collection', icon: I.plus, words: 'create add project', run: () => { setFocus(null); setPop('switch'); setTimeout(() => (document.querySelector('.switcher .side-new') as HTMLElement | null)?.focus(), 60); } },
      { id: 'do:room', kind: 'action', title: 'New shared collection', icon: I.plus, words: 'create add collection room', run: () => { const made = addRoom(rooms, 'New collection'); saveRooms(made.rooms); setRoom(made.room.id); setLib('rooms'); setView('home'); setFocus(null); } },
      ...APPEARANCES.map(([a, name]): Cmd => ({ id: 'do:theme-' + a, kind: 'action', title: a === 'system' ? 'Match the system theme' : `${name} theme`, sub: look === a ? 'On now' : undefined, words: 'appearance switch theme mode night day dusk dawn evening morning colour color', run: () => { call('saveSettings', { appearance: a }); } })),
      ...MODES.filter(() => canFront && !web).map((m): Cmd => ({ id: 'do:mode-' + m.id, kind: 'action', title: m.id === 'quiet' ? 'Document quietly' : m.id === 'remind' ? 'Document with reminders' : 'Turn automatic capture off', sub: mode === m.id ? 'On now' : undefined, words: `documenting mode ${m.name} automatic capture nudge`, run: () => { call('saveSettings', { mode: m.id }); toast(m.id === 'off' ? 'Automatic capture is off' : `Documenting: ${m.name.toLowerCase()}`); } })),
      ...TYPES.map(([id, name]): Cmd => ({ id: 'do:type-' + id, kind: 'action', title: id === 'all' ? 'Show every kind' : `Show only ${name.toLowerCase()}`, sub: opts.type === id ? 'On now' : undefined, words: 'filter view type kind', run: () => set({ type: id }) })),
      ...SORTS.map(([id, name]): Cmd => ({ id: 'do:sort-' + id, kind: 'action', title: `Sort: ${name}`, sub: opts.sort === id ? 'On now' : undefined, words: 'sort order view', run: () => set({ sort: id }) })),
      { id: 'do:grid-whys', kind: 'action', title: showWhys ? 'Hide notes on grid' : 'Show notes on grid', sub: showWhys ? 'Captions shown' : 'Pure visual grid', words: 'captions notes whys pure grid photography layout', run: toggleWhys },
      { id: 'do:settings', kind: 'action', title: 'Settings', icon: I.gear, hint: mac ? '⌘,' : 'Ctrl ,', words: 'preferences options shortcut key', run: () => setSettings(true) },
      ...(meta && !meta.example ? [{ id: 'do:share', kind: 'action' as const, title: `Share ${current}`, icon: I.out, words: 'share publish link public team who can see agents', run: () => setSheet('share') }] : []),
      ...(meta ? [{ id: 'do:sources', kind: 'action' as const, title: web ? `About ${current}` : `Sources for ${current}`, icon: I.git, words: 'git folder figma connect project settings', run: () => setSheet('project') }] : []),
      ...(state.account
        ? [{ id: 'do:profile', kind: 'action' as const, title: `Open your page, @${state.account.handle}`, icon: I.out, words: 'profile account me keepsakes shelf', run: toMyPage },
           { id: 'do:signout', kind: 'action' as const, title: 'Sign out', icon: I.close, words: 'account log out', run: async () => { await call('signOut'); toast('Signed out'); } }]
        : [{ id: 'do:profile', kind: 'action' as const, title: 'Open your page', icon: I.out, words: 'profile me keepsakes shelf weeks', run: toMyPage },
           { id: 'do:signin', kind: 'action' as const, title: 'Sign in to sync and share', icon: I.out, words: 'account log in sign up publish share rooms private copy everywhere', run: () => setSheet('account') }]),
      ...(onPhone ? [] : [{ id: 'do:handoff', kind: 'action' as const, title: 'Export for an AI tool', icon: I.agent, words: 'tell export context claude cursor mcp hand off', run: go('export') }]),
      { id: 'do:random', kind: 'action', title: 'Open something at random', icon: I.shuffle, words: 'shuffle surprise', run: shuffle },
      ...state.entries.filter(e => !isAutomatic(e)).map((e): Cmd => ({ ...blockItem(e), run: () => setFocus(e.id) })),
    ];
  };

  // The first run has the window to itself; it ends by opening the project it made. If all that came in
  // was a history, the view shows it, rather than the usual grid that waits for things to have words.
  const firstDone = (project: string | null, account = false, dest?: 'explore' | 'import') => {
    try { localStorage.removeItem(WELCOME); localStorage.removeItem('ghast.start.closed'); } catch { /* private window */ }
    setWelcome(false);
    if (!onWeb) call('saveSettings', { onboarded: true, firstRun: undefined });
    if (project) {
      open(project);
    } else if (dest === 'explore') {
      setAsked(null); setFound(null); setFocus(null); setRoom(null); setPop(null);
      setWhere({ at: 'explore' }); setLib('shared'); setView('home');
    } else {
      setView('home'); setLib('projects'); setRoom(null);
    }
    if (dest === 'import') setPop('sources');
    if (account) setSheet('account');
    if (pendingKeepToastRef.current) {
      pendingKeepToastRef.current = false;
      setTimeout(() => toast('Kept in your Inbox'), 80);
    }
  };
  if (!state.settings.onboarded) return <div className={`app ${state.platform} ${state.fullscreen ? 'fs' : ''}`}><FirstRun state={state} welcome onAccount={() => firstDone(null, true)} onExplore={() => firstDone(null, false, 'explore')} onImport={() => firstDone(null, false, 'import')} onDone={p => firstDone(p)} /></div>;

  // Inbox is where things land when nothing else is said: the project called Inbox, or the one captures go to.
  const inbox = names.includes('Inbox') ? 'Inbox' : state.settings.currentProject;
  const mine = view === 'home' && lib === 'people' && where.at === 'me';
  // Four places: Library (a project is in it), Search, Explore and You.
  const here = palette || found ? 'search' : pop === 'me' || mine ? 'you' : view === 'home' && (lib === 'rooms' || lib === 'shared' || lib === 'people') ? 'shared' : 'library';
  const toShared = () => { setAsked(null); setFound(null); setFocus(null); setRoom(null); setPop(null); setWhere({ at: 'explore' }); setLib('shared'); setView('home'); };
  const toSearch = () => { setPop(null); setMenu(null); openFind('', view === 'project' ? current : null); };

  const everything = lib !== 'blocks' ? '' : (() => {
    const mine = state.entries.filter(e => !e.example), all = mine.length ? mine : state.entries;
    const n = all.length, w = all.filter(hasWhy).length, p = new Set(all.map(e => e.project)).size;
    return n ? [`${n.toLocaleString()} item${n === 1 ? '' : 's'} in ${p} collection${p === 1 ? '' : 's'}`, ...(w ? [`${w.toLocaleString()} noted`] : [])].join(' · ') : 'Nothing kept yet';
  })();
  // Projects by when something last went into them: the chips a saved thing can be moved to in one tap.
  const recentNames = (() => { const at = new Map<string, string>(); for (const e of state.entries) if (!e.example && (at.get(e.project) ?? '') < e.createdAt) at.set(e.project, e.createdAt); return names.filter(n => !state.projects.find(p => p.name === n)?.example).sort((x, y) => (at.get(y) ?? '').localeCompare(at.get(x) ?? '')).slice(0, 6); })();
  const toLibrary = () => { setAsked(null); setFound(null); setFocus(null); setRoom(null); setPop(null); setLib('projects'); setView('home'); };
  // The grid's filter is there wherever the grid is.
  const gridShown = !asked && !found && ((view === 'project' && tab === 'blocks') || (view === 'home' && lib === 'blocks'));
  const shownCount = view === 'project' && (tab === 'blocks' || tab === 'board') ? applyFilter(entries, opts, { board: state.themes[current ?? ''], only: opts.only?.ids }).length : 0;
  // The head of every page: the place's name large and in lower case, one quiet line of facts. A project's adds its
  // description and the standards its whys add up to; the band of covers is gone, so the work starts sooner.
  const askHead = asked ? <LibHead title={asked.answer.scope ?? 'Library'} facts="Ask" /> : null;
  const libFacts = (() => {
    const mineE = state.entries.filter(e => !e.example), all = mineE.length ? mineE : state.entries;
    // As many projects as there are tiles of the person's own under it: an empty Inbox is a tile too. The examples
    // are in a band of their own and aren't counted.
    const n = all.length, p = state.projects.filter(x => !x.archived && !x.example).length;
    return [`${p} collection${p === 1 ? '' : 's'}`, `${n.toLocaleString()} item${n === 1 ? '' : 's'}`].join(' · ');
  })();
  const LIB_NAME: Partial<Record<LibView, string>> = { projects: 'Library', blocks: 'Everything', recap: 'Monthly recap', shared: 'Explore', rooms: 'Explore', people: 'Explore' };
  const libTitle = LIB_NAME[lib] ?? 'Library';
  const libHead = <LibHead title={lib === 'blocks' || lib === 'recap' ? 'Library' : libTitle} facts={lib === 'blocks' ? everything : lib === 'projects' ? libFacts : undefined} />;
  const goLib = (id: LibView) => { setAsked(null); setFound(null); setLib(id); setRoom(null); };
  const goTab = (id: Tab) => { setTab(id); setAsked(null); setFound(null); };
  const group = groupOf(tab);
  const projectTabs = (
    <nav className="tabs" aria-label="Collection views">
      {TABS.map(t => <button key={t.id} className={group === t.id && !asked ? 'on' : ''} aria-current={group === t.id && !asked ? 'page' : undefined} onClick={() => goTab(t.id)}>{t.name}</button>)}
      {tab === 'standards' && <button className="on" aria-current="page">Standards</button>}
      {tab === 'export' && <button className="on" aria-current="page">Export</button>}
      {tab === 'blocks' && shownCount !== entries.length && <span className="tabs-count">{shownCount.toLocaleString()} of {entries.length.toLocaleString()}</span>}
      {tab === 'blocks' && meta && <DirectionBar meta={meta} entries={entries} />}
    </nav>
  );
  // The Timeline's filters stay calm and lightweight (All | Snapshots), surfacing Decisions/Dropped only when present.
  const hasDecisions = entries.some(e => e.kind === 'decision');
  const hasDropped = (projectDoc?.deadEnds?.length ?? 0) > 0;
  const visibleTimeline = TIMELINE.filter(t =>
    t.id === 'timeline' || t.id === 'versions'
    || (t.id === 'decisions' && (hasDecisions || tab === 'decisions'))
    || (t.id === 'dropped' && (hasDropped || tab === 'dropped'))
    || (t.id === 'missing' && tab === 'missing')
  );
  const timelineFilters = group === 'timeline' && (
    <nav className="tl-filters" aria-label="Show on the timeline">
      {visibleTimeline.map(t => <button key={t.id} className={tab === t.id ? 'on' : ''} aria-pressed={tab === t.id} onClick={() => goTab(t.id)}>{t.name}</button>)}
    </nav>
  );
  // In the library, Everything is a filter of it, not a place: the collections, or every item in them.
  const libTabs = (lib === 'projects' || lib === 'blocks' || lib === 'recap') && (
    <nav className="tabs" aria-label="Library views">
      <button className={lib === 'projects' && !asked ? 'on' : ''} aria-current={lib === 'projects' && !asked ? 'page' : undefined} onClick={() => goLib('projects')}>Collections</button>
      <button className={lib === 'blocks' && !asked ? 'on' : ''} aria-current={lib === 'blocks' && !asked ? 'page' : undefined} onClick={() => goLib('blocks')}>Everything</button>
      {lib === 'recap' && <button className="on" aria-current="page">Monthly recap</button>}
    </nav>
  );
  const syncBusy = pubSyncing || state.sync?.state === 'sending' || state.sync?.state === 'receiving';
  const syncOff = state.sync?.state === 'offline';
  const showSync = !!state.account && (syncBusy || syncOff);
  const saveOpenWork = async (work: OpenArchiveWork): Promise<boolean> => {
    const into = (current && !state.projects.find(p => p.name === current)?.example ? current : inbox) || 'Inbox';
    const base = state.account?.url || state.serviceURL;
    const url = onWeb ? work.imageUrl : `${base}${work.imageUrl}`;
    try {
      const res = await fetch(url, { credentials: 'same-origin' });
      if (!res.ok) { toast('That artwork couldn’t be fetched.'); return false; }
      const type = (res.headers.get('content-type') ?? 'image/jpeg').split(';')[0].trim().toLowerCase() || 'image/jpeg';
      const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : type === 'image/gif' ? 'gif' : 'jpg';
      const buf = await res.arrayBuffer();
      const safeName = `${work.title.replace(/[^\w\s-]/g, '').trim().slice(0, 80) || `artwork-${work.id}`}.${ext}`;
      const made = await call<Entry | null>('keepPicture', into, safeName, buf, type, '');
      if (!made?.id) { toast('That artwork couldn’t be saved.'); return false; }
      const attribution = [work.artist, work.date].filter(Boolean).join(', ');
      await call('update', made.id, {
        title: work.title.slice(0, 300),
        link: work.sourceUrl,
        sourceApp: 'Art Institute of Chicago',
        label: (attribution ? `${work.title} — ${attribution}` : work.title).slice(0, 200),
        body: attribution ? `${attribution} · Art Institute of Chicago (CC0)` : 'Art Institute of Chicago (CC0)',
      });
      setDraftWhy('');
      setWhyFor({ ids: [made.id], into });
      setPop('why');
      return true;
    } catch {
      toast('That artwork couldn’t be saved.');
      return false;
    }
  };

  const isExplore = !asked && !found && view === 'home' && (lib === 'shared' || lib === 'people') && where.at === 'explore';
  const showCenterSearch = !found && !isExplore && !phone;

  return (
    <div className={`app ${state.platform} ${state.fullscreen ? 'fs' : ''}`} onContextMenu={blockMenu} onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDropping(true); } }} onDragLeave={e => { if (e.currentTarget === e.target) setDropping(false); }} onDrop={onDrop}>
      <header className={`topbar${showCenterSearch ? ' with-center-search' : ''}`}>
        {/* Where you are, small: the way back to the library and the place's name. The project's name switches project. */}
        <nav className="crumbs" aria-label="Where you are">
          {phone
            ? ((view === 'home' && (lib === 'projects' || lib === 'blocks' || lib === 'shared') && !asked) || found)
              ? <span className="crumb-here crumb-brand"><Mark size={16} />Ghast</span>
              : <button className="crumb-back" onClick={view === 'home' && (lib === 'rooms' || lib === 'people') ? toShared : toLibrary}><Icon d="M10 3.5 5.5 8l4.5 4.5" size={14} />{view === 'home' && (lib === 'rooms' || lib === 'people') ? 'Explore' : 'Library'}</button>
            : found ? <span className="crumb-here crumb-brand"><Mark size={16} />Ghast</span>
            : view === 'home' && !asked && !openRoom && (lib === 'projects' || lib === 'blocks' || lib === 'shared')
              ? <span className="crumb-here crumb-brand"><Mark size={16} />Ghast</span>
            : view === 'home' && (lib === 'shared' || lib === 'rooms' || lib === 'people')
              ? <>{lib === 'shared' && !asked ? <span className="crumb-here crumb-brand"><Mark size={16} />Ghast</span> : <button onClick={toShared}>Explore</button>}
                {openRoom && !asked && <><i aria-hidden>/</i><span className="crumb-here">{openRoom.title}</span></>}</>
              : <>{(view !== 'home' || lib !== 'projects' || asked) ? <button onClick={toLibrary}>Library</button> : <span className="crumb-here crumb-brand"><Mark size={16} />Ghast</span>}
                {(view !== 'home' || lib !== 'projects' || asked) && <><i aria-hidden>/</i>{asked ? <span className="crumb-here">Ask</span> : view === 'project'
                  ? <button className={`crumb-here proj-switch ${pop === 'switch' ? 'on' : ''}`} data-drop={`project:${current}`} onClick={() => setPop(pop === 'switch' ? null : 'switch')} title="Switch project" aria-haspopup="dialog" aria-expanded={pop === 'switch'}>{current}<MoreIcon /></button>
                  : <span className="crumb-here">{libTitle}</span>}</>}</>}
        </nav>
        {showCenterSearch && (
          <div className="topbar-search-shell" ref={topbarSearchRef}>
            <div className="search topbar-search">
              <label className="topbar-search-field">
                <Icon d={I.search} size={15} />
                <input ref={search} value={query} aria-label="Search everything" aria-keyshortcuts="/" placeholder="Search everything   /" onChange={e => onSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); if (query) { setQuery(''); setFound(null); } else e.currentTarget.blur(); } else if (e.key === 'Enter' && query.trim()) { e.preventDefault(); const q = query.trim(); if (/\?$|^(how|what|why|when|where|who|which|did|does|is|are)\b/i.test(q)) { setQuery(''); openPalette('? ' + q); } else { e.currentTarget.blur(); openFind(q, null); } } }} />
              </label>
              {query && <button type="button" className="icon" onClick={() => { setQuery(''); setFound(null); search.current?.focus(); }} aria-label="Clear the search" title="Clear"><Icon d={I.close} size={11} /></button>}
              <button
                type="button"
                className={`topbar-loupe-btn${topbarColorOpen ? ' on' : ''}`}
                aria-label="Search by colour"
                aria-haspopup="dialog"
                aria-expanded={topbarColorOpen}
                title="Search by colour"
                onClick={() => setTopbarColorOpen(o => !o)}
              >
                <TopbarColorLoupeIcon />
              </button>
            </div>
            {topbarColorOpen && (
              <div className="topbar-color-pop" role="dialog" aria-label="Filter library by colour">
                <div className="topbar-color-grid">
                  {FIND_COLORS.map(swatch => (
                    <button
                      key={swatch.hex}
                      type="button"
                      className="topbar-color-swatch"
                      style={{ background: swatch.hex }}
                      title={swatch.name}
                      aria-label={swatch.name}
                      onClick={() => {
                        setTopbarColorOpen(false);
                        openFind('', view === 'project' ? current : null, swatch.hex);
                      }}
                    />
                  ))}
                </div>
                <div className="topbar-color-foot">
                  <span>Pick a shade</span>
                  <button type="button" className="topbar-color-explore" onClick={() => { setTopbarColorOpen(false); toShared(); }}>Explore colours</button>
                </div>
              </div>
            )}
          </div>
        )}
        {phone && !found && view === 'project' && (
          <button type="button" className="m-search" onClick={toSearch} aria-label="Search this collection">
            <Icon d={I.search} size={15} /><span>Search</span>
          </button>
        )}
        <div className="tools">
          {showSync && <span className={`sync-pill${syncBusy ? ' busy' : ' off'}`} title={statusLine(state.sync) || (syncBusy ? 'Syncing' : 'Offline')} role="status" aria-live="polite"><span>{syncBusy ? 'Syncing…' : 'Offline'}</span></span>}
          {gridShown && <button className={`filter-btn ${pop === 'view' ? 'on' : ''}`} onClick={() => setPop(pop === 'view' ? null : 'view')} title="Filter and sort" aria-label={`Filter and sort: ${filterLabel(opts)}`} aria-haspopup="dialog" aria-expanded={pop === 'view'}><Icon d="M2 4.500h12M4.500 8h7M6.500 11.500h3" size={15} /><span>{filterLabel(opts)}</span></button>}
          {view === 'project' && meta && <button className={`icon more ${pop === 'project' ? 'on' : ''}`} onClick={() => setPop(pop === 'project' ? null : 'project')} title="This project" aria-label={`${current}: share, about, export`} aria-haspopup="menu" aria-expanded={pop === 'project'}><Icon d={I.more} /></button>}
        </div>
      </header>

      <main className="main" onPointerDown={gridDown}>
        {asked ? <div className="content" key="ask">{askHead}<AskView ask={asked} entries={state.entries} blocked={!!focus || !!palette || !!sheet || settings || !!pop} onStep={at => setAsked(a => a && { ...a, at })} onOpen={id => setFocus(id)} onKeep={keepAsk} onAgain={() => openPalette('? ' + asked.answer.question)} onDismiss={() => { askSeq.current++; setAsked(null); setFound(null); }} onMenu={openMenu} /></div>
        : found ? <div className="content" key={'find' + found.seq}><FindView find={found} entries={state.entries} blocked={!!focus || !!palette || !!sheet || settings || !!pop} baseUrl={onWeb ? '' : (state.account?.url || state.serviceURL || '')} onOpen={id => setFocus(id)} onMenu={openMenu} onDismiss={() => { setFound(null); setQuery(''); }} onQuery={q => { setQuery(q); setFound(f => f && { ...f, q }); }} onOpenProfile={handle => { setFound(null); setQuery(''); setView('home'); setLib('people'); setWhere({ at: 'person', handle }); }} onOpenGarden={(handle, slug) => { setFound(null); setQuery(''); setView('home'); setLib('people'); setWhere({ at: 'room', handle, slug }); }} onOpenExplore={qText => { setFound(null); setQuery(''); setView('home'); setLib('shared'); setWhere({ at: 'explore' }); if (qText) history.replaceState(null, '', `/app/shared?q=${encodeURIComponent(qText)}`); }} /></div>
        : view === 'home' ? <div className="content" key="lib">{lib !== 'people' && lib !== 'shared' && !openRoom && libHead}{libTabs}<Home state={state} where={where} go={w => { setWhere(w); if (w.at !== 'explore' && w.at !== 'following' && lib === 'shared') setLib('people'); }} onAccount={() => setSheet('account')} frame={state.settings.frame} view={lib} setView={setLib} rooms={rooms} saveRooms={saveRooms} room={room} setRoom={setRoom} toast={toast} entries={state.entries} projects={state.projects} query={query} opts={opts} showWhys={showWhys} onProject={open} onOpen={openEntry} onMenu={openMenu} onRemoveExamples={removeExamples} onTeam={setTeamOpen} onTeams={() => setPop(pop === 'teams' ? null : 'teams')} onNew={start} onNewSheet={() => setSheet('newCollection')} onAddFirst={() => setPop('add')} phoneNewcomer={phoneNewcomer} inbox={inbox} onRecap={() => goLib('recap')} onRenameProject={rename} onDeleteProject={async name => { await call('removeProject', name); if (project === name) setProject(null); toast(`${name} deleted`); }} onShareProject={name => { setProject(name); setSheet('share'); }} onReorderProjects={reorderProjects} onSaveOpenWork={saveOpenWork} /></div> : current && meta && (
          <div className="content" key={current}>
            <ProjectHead meta={meta} entries={entries.filter(e => !isAutomatic(e) || e.favorite)} doc={projectDoc!} only={opts.only?.label ?? null} onAbout={() => setSheet('project')}
              onStandards={() => goTab('standards')} onBoard={() => goTab('board')} onColor={hex => openFind('', current, hex)} onShare={() => setSheet('share')}
              onStandard={(label, ids) => { setOpts(o => o.only?.label === label ? { ...o, only: undefined } : { ...o, only: { label, ids } }); setTab('blocks'); }} />
            {projectTabs}
            {timelineFilters}
            {tab === 'blocks' && opts.only && <OnlyLine label={opts.only.label} n={shownCount} onAll={() => setOpts(o => ({ ...o, only: undefined }))} />}
            {tab === 'blocks' && <Blocks meta={meta} entries={entries} allEntries={state.entries} threads={threads} saved={state.themes[current]?.order?.length && !state.themes[current]?.groups?.length ? { ...state.themes[current], groups: [{ id: 'unsorted', title: 'Unsorted', ids: state.themes[current].order! }] } : state.themes[current]} view={opts} showWhys={showWhys} query={query} onOpen={openEntry} onQuickAdd={id => setAddToIds([id])} onMenu={openMenu}
              onThemes={() => setTab('board')} onDecisions={() => setTab('decisions')} toast={toast} onSources={() => setSheet('project')} onAdd={compose} onPhoto={() => onPhone ? call('phonePhotos', false) : bring('photos')} onImport={() => setPop('sources')} onSuggestAdd={id => moveIDs([id], current)} phone={phone || onPhone} gesture={state.gesture} fresh={web && !state.entries.some(e => !e.example)} onExample={web ? openExample : undefined} />}
            {tab === 'board' && <Board project={current} entries={entries.filter(e => !isAutomatic(e) || e.favorite)} saved={state.themes[current]} onOpen={openEntry} onMenu={openMenu} did={did} toast={toast} phone={phone} />}
            {tab === 'timeline' && <Timeline entries={entries} zoom={zoom} setZoom={setZoom} query={query} onOpen={openEntry} gesture={state.gesture} />}
            {tab === 'versions' && <Evolution threads={threads} active={thread} setActive={setThread} onOpen={id => setFocus(id)} meta={meta} entries={entries} />}
            {tab === 'decisions' && <Decisions state={state} meta={meta} entries={entries} frame={state.settings.frame} onOpen={id => setFocus(id)} onCompare={(a, b) => { setThread(`dirs:${a}:${b}`); setTab('versions'); }} toast={toast} />}
            {tab === 'dropped' && <DeadEnds list={projectDoc?.deadEnds ?? []} byId={byId} onOpen={openEntry} all />}
            {tab === 'standards' && <Standards state={state} scope={current} onOpen={id => setFocus(id)} onMemory={() => setMemory({ scope: current })} onAccount={() => setSheet('account')} toast={toast} />}
            {tab === 'missing' && <LookBack entries={entries} all={state.entries} projects={names} example={!!meta.example} onOpen={id => setFocus(id)} toast={toast} onBack={() => setTab('blocks')} />}
            {tab === 'export' && <Tell project={current} entries={entries} onOpen={id => setFocus(id)} toast={toast} lens={lens} setLens={setLens} />}
          </div>
        )}
      </main>

      {pop && <div className="pop-scrim" onMouseDown={() => setPop(null)} />}

      {/* Four places, the same on a computer and a phone: Library, Search, Explore and You, beside the round green add.
          Library always opens on Inbox first; a project is one of its tiles. */}
      {phone ? (
      <nav className="dock bar" aria-label="Places">
        <div className="dock-pill">
          <button className={`tile lib ${here === 'library' ? 'on' : ''}`} aria-current={here === 'library' ? 'page' : undefined} onClick={toLibrary}><Ghost size={21} mood={dockHappy ? 'happy' : 'idle'} /><span>Library</span></button>
          <button className={`tile find ${here === 'search' ? 'on' : ''}`} aria-current={here === 'search' ? 'page' : undefined} onClick={toSearch} aria-haspopup="dialog"><Icon d={I.search} size={20} /><span>Search</span></button>
          <button className={`tile shared ${here === 'shared' ? 'on' : ''}`} aria-current={here === 'shared' ? 'page' : undefined} onClick={toShared}><Icon d={EXPLORE_ICON} size={20} /><span>Explore</span></button>
          <button className={`tile me ${here === 'you' ? 'on' : ''}`} onClick={() => setPop(pop === 'me' ? null : 'me')} aria-label="You: your page, theme, account and settings" aria-haspopup="dialog" aria-expanded={pop === 'me'}><Avatar handle={state.account?.handle ?? ''} kept={0} size={22} picture={state.settings.profile?.picture} preset={state.settings.profile?.avatarPreset} name={state.settings.profile?.name ?? state.account?.name} /><span>You</span></button>
        </div>
        <button className={`round add fab ${adding ? 'on' : ''}`} onClick={() => setPop(adding ? null : 'add')} aria-label="Add" aria-haspopup="dialog" aria-expanded={adding}><Icon d={I.plus} size={22} /></button>
      </nav>
      ) : (
      <div className="dock-wrap">
        <nav className="dock" aria-label="Places">
          <button className={`tile lib ${here === 'library' ? 'on' : ''}`} data-spring data-drop={inbox ? `project:${inbox}` : undefined} aria-current={here === 'library' ? 'page' : undefined} onClick={toLibrary}><Ghost size={18} mood={dockHappy ? 'happy' : 'idle'} /><span>Library</span></button>
          <button className={`tile find ${here === 'search' ? 'on' : ''}`} aria-current={here === 'search' ? 'page' : undefined} onClick={toSearch} aria-haspopup="dialog" title="Search everything (/ or Ctrl K)"><Icon d={I.search} size={18} /><span>Search</span></button>
          <button className={`tile shared ${here === 'shared' ? 'on' : ''}`} data-spring aria-current={here === 'shared' ? 'page' : undefined} onClick={toShared}><Icon d={EXPLORE_ICON} size={18} /><span>Explore</span></button>
          <button className={`tile me ${pop === 'me' || pop === 'teams' || teamOpen || here === 'you' ? 'on' : ''}`} onClick={() => setPop(pop === 'me' ? null : 'me')} aria-label="You: your page, theme, AI tools, account and settings" aria-haspopup="dialog" aria-expanded={pop === 'me'}><Avatar handle={state.account?.handle ?? ''} kept={0} size={18} picture={state.settings.profile?.picture} preset={state.settings.profile?.avatarPreset} name={state.settings.profile?.name ?? state.account?.name} /><span>You</span></button>
        </nav>
        <button className={`fab ${adding ? 'on' : ''}`} onClick={() => setPop(adding ? null : 'add')} aria-label="Add" title="Add" aria-haspopup="dialog" aria-expanded={adding}><Icon d={I.plus} size={20} /></button>
        {activity && (
          <div className={`activity-pill ${activity.error ? 'err' : ''}`} role="status">
            <span>{activity.error ?? activity.label}</span>
            {activity.retry && <button onClick={activity.retry}>Retry</button>}
            {activity.error && <button className="icon" onClick={() => setActivity(null)} aria-label="Dismiss"><Icon d={I.close} size={11} /></button>}
          </div>
        )}
      </div>
      )}
      {pop === 'switch' && (
        <Pop className="switcher" label="Projects" anchor=".topbar .proj-switch" onClose={() => { movingInto.current = null; setPop(null); }}>
          <span className="f-label">{movingInto.current ? 'Move to a new project' : 'Projects'}</span>
          {!movingInto.current && <div className="side-list">
            {state.projects.filter(p => !p.archived).map(p => {
              const n = state.entries.reduce((c, e) => c + (e.project === p.name ? 1 : 0), 0);
              return <button key={p.name} className={`side-item pop-row ${p.name === current ? 'on' : ''}`} onClick={() => open(p.name)}><span>{p.name}</span>{p.example && <i className="ex-tag">Example</i>}<em>{n || ''}</em></button>;
            })}
          </div>}
          <input className="side-new" aria-label="New project" placeholder="New project…" autoFocus={!!movingInto.current} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); start((e.target as HTMLInputElement).value); } }} />
        </Pop>
      )}
      {pop === 'me' && <YouMenu state={state} web={web} mode={mode} canFront={canFront} update={update} shelfNew={shelfNew} onPage={toMyPage} onSettings={() => { setSettings(true); setPop(null); }}
        onAccount={() => { setSheet('account'); setPop(null); }} onAgents={() => { setMemory({ scope: null }); setPop(null); }} phone={phone || onPhone} onClose={() => setPop(null)} toast={toast} />}
      {pop === 'view' && (() => {
        const counts = typeCounts(view === 'project' ? applyFilter(entries, { type: 'all', sort: 'new' }) : state.entries.filter(e => !isAutomatic(e)));
        return (
          <Pop className="view-menu filter-menu" label="Filter and sort" anchor=".topbar .filter-btn" onClose={() => setPop(null)}>
            <div role="radiogroup" aria-label="Type" className="fm-group">{TYPES.map(([id, name]) => <button key={id} role="radio" aria-checked={opts.type === id} className={`pop-row radio ${opts.type === id ? 'on' : ''}`} onClick={() => set({ type: id })}><span>{name}</span><em>{counts[id] || ''}</em></button>)}</div>
            <div role="radiogroup" aria-label="Sort" className="fm-group fm-sort">{SORTS.map(([id, name]) => <button key={id} role="radio" aria-checked={opts.sort === id} className={`fm-sort-b ${opts.sort === id ? 'on' : ''}`} onClick={() => set({ sort: id })}>{name}</button>)}</div>
            <div className="fm-group fm-whys">
              <button type="button" role="switch" aria-checked={showWhys} className="pop-row fm-toggle" onClick={toggleWhys}>
                <span>Show notes</span>
                <span className={`toggle ${showWhys ? 'on' : ''}`} aria-hidden="true"><i /></span>
              </button>
            </div>
          </Pop>
        );
      })()}
      {pop === 'project' && meta && (
        <Pop className="view-menu project-menu" label={current ?? 'Collection'} anchor=".topbar .tools .more" onClose={() => setPop(null)}>
          {!meta.example && <button className="pop-row" onClick={() => { setSheet('share'); setPop(null); }}><span>Share {current}</span></button>}
          <button className="pop-row" onClick={() => { setSheet('project'); setPop(null); }}><span>{web ? `Rename & settings` : `Sources and settings`}</span></button>
          <button className="pop-row" onClick={() => { setPop(null); shuffle(); }}><span>Open something at random</span></button>
          <button className="pop-row" onClick={() => { goTab('standards'); setPop(null); }}><span>Standards &amp; palette</span></button>
          <button className="pop-row" onClick={() => { goTab('export'); setPop(null); }}><span>Export &amp; AI tools</span></button>
          {!(phone || onPhone) && <button className="pop-row" onClick={() => { setMemory({ scope: current }); setPop(null); }}><span>What AI tools read</span></button>}
          {!meta.example && <button className="pop-row" style={{ color: 'var(--danger)' }} onClick={() => { setSheet('project'); setPop(null); }}><span>Delete {current}…</span></button>}
          {/* Secondary direction/source actions when present. */}
          {!meta.example && !phoneNewcomer && <><hr /><DirectionRows meta={meta} entries={entries} onDecisions={() => goTab('decisions')} toast={toast} onSources={() => setSheet('project')} onDone={() => setPop(null)} /></>}
        </Pop>
      )}
      {pop === 'teams' && <TeamsPop state={state} current={teamOpen} onOpen={id => { setPop(null); setTeamOpen(id); }} onClose={() => setPop(null)} onAccount={() => setSheet('account')} toast={toast} />}
      <div className="fab-wrap">
        {pop === 'add' && (
          // Unified 1-tap Cosmos-style Create sheet: Photos | Link | Note tile strip + clean action rows underneath.
          <Pop className="add add-sheet" label="Create" onClose={() => setPop(null)}>
            <div className="add-tiles" role="group" aria-label="Quick add">
              <button type="button" className="add-tile" onClick={() => { if (onPhone) { setPop(null); call('phonePhotos', false); } else bring('photos'); }}>
                <Icon d={I.photo} size={20} />
                <span>Photos</span>
              </button>
              <button type="button" className="add-tile" onClick={() => compose('link')}>
                <Icon d={I.link} size={20} />
                <span>Link</span>
              </button>
              <button type="button" className="add-tile" onClick={() => compose('note')}>
                <Icon d={I.note} size={20} />
                <span>Note</span>
              </button>
            </div>
            <div className="add-rows">
              {!web && (
                <>
                  <button className="pop-row" onClick={() => { setPop(null); call('shoot'); }}><Icon d={I.camera} size={18} /><span>Capture an area</span></button>
                  <button className="pop-row" onClick={() => { setPop(null); call('record'); }}><Icon d={I.rec} size={18} /><span>Record an area</span></button>
                </>
              )}
              {web && (onPhone || touchFirst()) && (
                <button className="pop-row" onClick={() => { if (onPhone) { setPop(null); call('phonePhotos', true); } else bring('camera'); }}><Icon d={I.camera} size={18} /><span>Camera</span></button>
              )}
              <button className="pop-row" onClick={() => { setPop(null); setSheet('newCollection'); }}><Icon d={I.folder} size={18} /><span>New collection</span></button>
              <button className="pop-row" onClick={() => bring()}><Icon d={I.clip} size={18} /><span>Files</span></button>
              <button className="pop-row add-import" onClick={() => setPop('sources')} aria-haspopup="menu"><Icon d={I.more} size={18} /><span className="src-copy"><b>Import</b><em>Are.na, Pinterest, Instagram, Bookmarks</em></span></button>
              <button className="pop-row" onClick={() => { setPop(null); setSheet('extension'); }}><Icon d={I.out} size={18} /><span>Save from web</span></button>
            </div>
          </Pop>
        )}
        {pop === 'sources' && (
          // Import: one smart file/notes importer, Are.na channels, and folders.
          <Pop className="add add-sheet sources" label="Import" onClose={() => setPop(null)}>
            <button className="pop-row" onClick={() => { setPop(null); setSheet('import'); }}><Icon d={I.clip} size={18} /><span className="src-copy"><b>Import a file or notes</b><em>Instagram, Pinterest, bookmarks, CSV, Markdown, or Granola</em></span></button>
            <button className="pop-row" onClick={() => { setPop(null); setSheet('arena'); }}><Icon d={I.arena} size={18} /><span className="src-copy"><b>Are.na channel</b><em>Any public channel, with pictures and descriptions as notes</em></span></button>
            {!(phone || onPhone) && <button className="pop-row" onClick={() => {
              setPop(null);
              const runImport = async () => {
                setActivity({ label: 'Importing folder…' });
                try {
                  const r = await call<{ projects: string[]; files: number } | null>('importFolder');
                  setActivity(null);
                  if (r?.projects.length) { celebrateSave(); toast(`${r.files} brought in, in ${r.projects.length === 1 ? r.projects[0] : `${r.projects.length} collections`}`); if (r.projects.length === 1) open(r.projects[0]); else toLibrary(); }
                } catch {
                  setActivity({ label: 'Folder import failed', error: 'Folder import failed', retry: runImport });
                }
              };
              runImport();
            }}><Icon d={I.folder} size={18} /><span className="src-copy"><b>Import a folder</b><em>Images and files — each subfolder becomes a collection</em></span></button>}
          </Pop>
        )}
        {pop === 'why' && whyFor && <SavedSheet key={whyFor.ids.join()} kept={whyFor} start={whyFor.why ?? ''} noWhy={!!whyFor.note} items={whyFor.ids.map(id => byId.get(id)).filter((e): e is Entry => !!e)} projects={recentNames} onMove={async to => { await call('move', whyFor.ids, to); setWhyFor({ ...whyFor, into: to }); }}
          onNewProject={async name => { const created = await makeProject(name); if (created) { await call('move', whyFor.ids, created); setWhyFor({ ...whyFor, into: created }); } }}
          onDone={async why => { const w = whyFor; setPop(null); setWhyFor(null); if (why.trim() && why.trim() !== (w.why ?? '').trim()) await call('updateMany', w.ids, keepWhy({ rationale: '' }, why, Date.now())); toast(`Saved to ${w.into}`, { label: 'Undo', run: async () => { await call('remove', w.ids); toast('Taken back'); } }); }} />}
        {(pop === 'note' || pop === 'link') && (
          <Pop className={`add compose ${pop === 'note' ? 'compose-note' : ''}`} label={pop === 'note' ? 'Write a note' : 'Paste a link'} onClose={() => setPop(null)}>
            {pop === 'note' ? (
              <>
                <input className="cp-title" aria-label="Title (optional)" placeholder="Title (optional)" value={draftTitle} onChange={e => setDraftTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) saveDraft(); }} />
                <textarea autoFocus className="cp-note" rows={5} aria-label="A note" placeholder="A note, a thought, or a diary of the collection. [[A title]] links to another item." value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) saveDraft(); }} />
              </>
            ) : (
              <>
                <input autoFocus className="cp-link" aria-label="A link" placeholder="https://" value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') saveDraft(); }} />
                <p className="cp-sites">Works with YouTube, X, Instagram, TikTok, Figma, Spotify, Are.na, Cosmos, Pinterest, Dribbble, Behance + 12 more.</p>
              </>
            )}
            {/* The why, in the same card: optional, in the person's italic, kept with the note or the link by the same key. */}
            {pop === 'link' && <label className="cp-why"><textarea rows={1} aria-label="Why this?" placeholder="Add a note (optional)" value={draftWhy} onChange={e => setDraftWhy(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveDraft(); } }} /></label>}
            {/* Where it goes is a choice, not a label: the project on screen first, then the ones used lately, plus + New project. */}
            {current && <div className="saved-chips cp-into" role="radiogroup" aria-label="Into project">
              {[draftInto ?? current, current, ...recentNames].filter((p, i, a) => p && a.indexOf(p) === i).slice(0, 6).map(p => { const on = (draftInto ?? current) === p; return <button key={p} type="button" role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => setDraftInto(p)}>{p}</button>; })}
              <NewProjectChip onCreate={async name => { const created = await makeProject(name); if (created) setDraftInto(created); }} />
            </div>}
            <div className="row"><span /><button className="btn primary" disabled={!draft.trim() && !(pop === 'note' && draftTitle.trim())} onClick={saveDraft}>Keep</button></div>
          </Pop>
        )}
        {pop === 'voice' && current && <VoiceCard into={current} onClose={() => setPop(null)} toast={toast} onKept={id => { setWhyFor({ ids: [id], into: current }); setPop('why'); }} />}
      </div>

      {!focused && <SelBar phone={onPhone} current={current} entries={state.entries} projects={names} rooms={rooms} room={openRoom} toast={toast} onMove={moveIDs} onAddTo={ids => setAddToIds(ids)} onConnect={connectIDs} onTakeOut={disconnectIDs} onDelete={removeIDs} />}

      {focused && <Focus entry={focused} list={focusList} thread={focusThread} all={state.entries} board={reconcileBoard(state.themes[focused.project], focusEntries)} projects={names} rooms={rooms} saveRooms={saveRooms}
        onRoom={id => { setRoom(id); setLib('rooms'); setView('home'); setFocus(null); }}
        onClose={() => setFocus(null)} onGo={setFocus} toast={toast} did={did}
        meta={state.projects.find(p => p.name === focused.project)} frame={state.settings.frame} frameFirst={frameFirst} whyFirst={whyFirst}
        phoneNewcomer={phoneNewcomer} onAddTo={id => setAddToIds([id])} handle={state.account?.handle}
        onDelete={id => { setFocus(null); removeIDs([id]); }} onMove={(id, to) => moveIDs([id], to)}
        onProject={name => { open(name); }}
        onThemes={() => { if (focused.project !== current) open(focused.project); setTab('board'); setView('project'); setFocus(null); }}
        onEvolution={id => { if (focused.project !== current) open(focused.project); setThread(id); setTab('versions'); setView('project'); setFocus(null); }} />}
      {palette && <Palette key={palette.n} cmds={commands()} scope={view === 'project' ? current : null} names={state.projects.map(p => p.name)} rooms={rooms.map(r => r.title)} model={model} mac={state.platform === 'darwin'} start={palette.start}
        onAsk={runAsk} onNew={(what, name) => { if (what === 'project') start(name); else { const made = addRoom(rooms, name); saveRooms(made.rooms); setRoom(made.room.id); setLib('rooms'); setView('home'); setFocus(null); toast(`Made a shared collection: ${made.room.title}`); } }}
        onFind={q => openFind(q, null)} onClose={() => setPalette(null)} />}
      {keys && <Keys mac={state.platform === 'darwin'} web={onWeb} onClose={() => setKeys(false)} />}
      {menu && menuEntry && <ContextMenu at={menu} items={menuFor(menuEntry)} onClose={() => setMenu(null)} />}
      {memory && <MemoryPage state={state} scope={memory.scope} onClose={() => setMemory(null)} onOpen={id => { setMemory(null); setFocus(id); }} toast={toast} />}
      {settings && <SettingsPage state={state} onClose={() => setSettings(false)} toast={toast} onAccount={() => setSheet('account')} onArena={() => { setSettings(false); setSheet('arena'); }} onImport={() => { setSettings(false); setSheet('import'); }} onExtension={() => { setSettings(false); setSheet('extension'); }} onProfile={toMyPage} onTeam={id => { setSettings(false); setTeamOpen(id); }} />}
      {teamOpen && <TeamPage key={teamOpen} state={state} id={teamOpen} onClose={() => setTeamOpen(null)} onSwitch={setTeamOpen} toast={toast} />}
      {joinLink && state.account && <JoinSheet state={state} link={joinLink} onClose={() => { setJoinLink(null); history.replaceState(null, '', location.pathname + location.search); }} onJoined={id => { setJoinLink(null); history.replaceState(null, '', location.pathname + location.search); setTeamOpen(id); }} toast={toast} />}
      {sheet === 'newCollection' && (
        <NewCollectionSheet
          existing={state.projects.map(p => p.name)}
          canShare={!!state.account}
          onClose={() => { movingInto.current = null; setSheet(null); }}
          onCreate={async (name, isPrivate) => {
            await call('createProject', name);
            setSheet(null);
            const ids = movingInto.current; movingInto.current = null;
            if (ids?.length) {
              await moveIDs(ids, name);
            } else {
              open(name);
              toast(`Started ${name}`);
            }
            if (!isPrivate && state.account) {
              call('shareProject', name, 'public').catch(() => {});
            }
          }}
        />
      )}
      {addToIds && addToIds.length > 0 && (
        <AddToSheet
          ids={addToIds}
          currentProject={addToIds.length === 1 ? byId.get(addToIds[0])?.project : undefined}
          projects={state.projects}
          entries={state.entries}
          themes={state.themes}
          onPick={name => moveIDs(addToIds, name)}
          onNewCollection={() => { movingInto.current = addToIds; setAddToIds(null); setSheet('newCollection'); }}
          onClose={() => setAddToIds(null)}
        />
      )}
      {sheet === 'extension' && <ExtensionSheet onClose={() => setSheet(null)} toast={toast} />}
      {sheet === 'account' && <AccountSheet state={state} onClose={() => setSheet(null)} toast={toast} />}
      {sheet === 'arena' && <ArenaSheet state={state} project={view === 'project' ? current : null} onClose={() => setSheet(null)} onOpen={name => open(name)} toast={toast} />}
      {sheet === 'import' && <ImportSheet project={view === 'project' && current ? current : inbox ?? 'Inbox'} projects={state.projects.filter(p => !p.archived && !p.example).map(p => p.name)} onDone={name => open(name)} onClose={() => setSheet(null)} toast={toast} />}
      {(sheet === 'project' || sheet === 'share') && meta && <ProjectSheet key={sheet} sharing={sheet === 'share'} onAccount={() => setSheet('account')} project={meta} state={state} count={entries.length} onClose={() => setSheet(null)} toast={toast} onRename={to => rename(meta.name, to)} onDeleted={() => { setSheet(null); setProject(null); setFocus(null); setView('home'); setLib('projects'); toast(`${meta.name} deleted`); }} />}
      {dropping && <div className="dropzone" role="status"><div>Drop to bring into <b>{current}</b></div></div>}
      <GridLayer entries={state.entries} projects={names} rooms={rooms} current={current} onOpen={id => setFocus(id)} />
      {welcome && <FirstRun state={state} welcome={false} onExplore={() => firstDone(null, false, 'explore')} onImport={() => firstDone(null, false, 'import')} onDone={p => firstDone(p)} />}
      {toastText && <div key={`toast-${toastIs.n}`} className={`toast ${toastAct ? 'act' : ''} ${toastIs.leaving ? 'leaving' : ''}`} role="status" tabIndex={-1} title={toastText} onClick={e => e.currentTarget.focus()}
        onPointerEnter={() => toastIs.hold(true)} onPointerLeave={() => toastIs.hold(false)} onFocus={() => toastIs.hold(true)} onBlur={() => toastIs.hold(false)}><span>{toastText}</span>{toastAct && <button onClick={toastAct.run}>{toastAct.label}{toastAct.label === 'Undo' ? <kbd>{state.platform === 'darwin' ? '⌘Z' : 'Ctrl Z'}</kbd> : toastAct.label === 'Redo' ? <kbd>{state.platform === 'darwin' ? '⇧⌘Z' : 'Ctrl Shift Z'}</kbd> : null}</button>}
        {toastAct && <button className="toast-x" onClick={() => toastIs.clear(true)} aria-label="Close" title="Close"><Icon d={I.close} size={11} /></button>}</div>}
    </div>
  );
}

/** What can be done to a selection, in the dark of the dock. It listens for the selection itself, so the page behind it doesn't redraw. */
function SelBar({ entries, projects, rooms, room, toast, onMove, onAddTo, onConnect, onTakeOut, onDelete }: {
  phone?: boolean; current: string | null; entries: Entry[]; projects: string[]; rooms: Room[]; room: Room | null; toast: (t: string) => void;
  onMove: (ids: string[], to: string) => void; onAddTo?: (ids: string[]) => void; onConnect: (ids: string[], roomID: string) => void; onTakeOut: (ids: string[], roomID: string) => void; onDelete: (ids: string[]) => void;
}) {
  const sel = useSelection();
  if (!sel.ids.size) return null;
  const ids = [...sel.ids];
  const allHidden = ids.every(id => entries.find(e => e.id === id)?.neverShare);
  return (
    <div className="selbar" role="toolbar" aria-label="Selection">
      <b aria-live="polite">{ids.length} selected</b>
      {onAddTo ? <button title="Add to collection" onClick={() => onAddTo(ids)}><Icon d={I.folder} /><span>Add to…</span></button>
        : <Choose up icon={I.folder} label="Move to a collection" title="Move to…" options={projects.map(n => [n, n] as const)} set={n => onMove(ids, n)} />}
      {rooms.some(r => r.id !== room?.id) && <Choose up icon={I.arrow} label="Add to a shared collection" title="Shared…" options={rooms.filter(r => r.id !== room?.id).map(r => [r.id, r.title] as const)} set={id => { onConnect(ids, id); selection.clear(); }} />}
      <button title="Favourite" onClick={() => { call('updateMany', ids, { favorite: true }); selection.clear(); }}><Icon d={I.star} /><span>Favourite</span></button>
      <button title={allHidden ? 'Allow sharing again' : 'Never share'} onClick={async () => { await call('updateMany', ids, { neverShare: !allHidden }); selection.clear(); toast(!allHidden ? 'Never shared: off pages and AI tools' : 'Can be shared again'); }}><Icon d={I.lock} /><span>{allHidden ? 'Allow sharing' : 'Never share'}</span></button>
      {room && <button title="Take out of this collection" onClick={() => onTakeOut(ids, room.id)}><Icon d={I.close} /><span>Take out</span></button>}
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
function VoiceCard({ into, onClose, toast, onKept }: { into: string; onClose: () => void; toast: (t: string) => void; onKept: (id: string) => void }) {
  const voice = useVoiceRecorder(async said => {
    const made = await call<Entry>('addNote', into, { kind: 'note', body: `A voice note, ${voiceClock(said.seconds)}` });
    const r = made && await call<{ seconds: number } | null>('keepVoice', made.id, said.wav, said.peaks);
    if (r && made) onKept(made.id);
    else { onClose(); toast('That voice note couldn’t be kept'); }
  });
  const on = voice.state === 'listening' || voice.state === 'opening';
  const hold = (e: React.PointerEvent) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); voice.start(); };
  return (
    <Pop className="add compose voice-card" label="Voice note" onClose={onClose}>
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

/** One-tap "+ New collection" chip inside save/compose sheets: expands inline so destination + creation happen in one step. */
function NewProjectChip({ onCreate, onTouch }: { onCreate: (name: string) => Promise<void> | void; onTouch?: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const go = async () => {
    const v = name.trim();
    if (!v) return setOpen(false);
    setOpen(false); setName('');
    await onCreate(v);
  };
  if (!open) return <button type="button" className="chip-new" onClick={() => { onTouch?.(); setOpen(true); }}>+ New collection</button>;
  return <input autoFocus className="chip-new-in" aria-label="New collection name" placeholder="Collection name" value={name} maxLength={60}
    onChange={e => { onTouch?.(); setName(e.target.value); }}
    onBlur={() => { if (!name.trim()) setOpen(false); }}
    onKeyDown={e => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setName(''); setOpen(false); }
    }} />;
}

/**
 * Saved: what was chosen is already saved. This says where it went, with recent collections as one-tap chips to move it,
 * a "+ New collection" chip always in reach, and one optional note line. Nothing here holds the save up: left alone, it closes itself.
 */
function SavedSheet({ kept, items, projects, onMove, onNewProject, onDone, start = '', noWhy }: {
  kept: { ids: string[]; into: string }; items: Entry[]; projects: string[];
  onMove: (to: string) => void; onNewProject?: (name: string) => Promise<void> | void; onDone: (why: string) => void; start?: string; noWhy?: boolean;
}) {
  const [why, setWhy] = useState(start);
  const [touched, setTouched] = useState(false);
  const done = useRef(onDone); done.current = onDone;
  const text = useRef(why); text.current = why;
  useEffect(() => { if (touched) return; const t = setTimeout(() => done.current(text.current), 4000); return () => clearTimeout(t); }, [touched]);
  const chips = [kept.into, ...projects.filter(p => p !== kept.into)].slice(0, 6);
  return (
    <Pop className="add compose saved-sheet" label="Saved" onClose={() => onDone(why)}>
      {/* What was saved, as itself: a picture or two, small. */}
      {items.length > 0 && <div className={`saved-things ${items.length === 1 ? 'one' : ''}`}>
        {items.slice(0, 4).map(e => e.imageFile ? <img key={e.id} src={media(e.imageFile)} alt={displayTitle(e)} /> : <span key={e.id} className="saved-thing-word">{displayTitle(e)}</span>)}
        {items.length > 4 && <em>+{items.length - 4}</em>}
      </div>}
      <p className="saved-where" role="status"><Mark size={18} mood="happy" style={{ color: 'var(--ink)' }} /><span>{kept.ids.length === 1 ? 'Saved to' : `${kept.ids.length} saved to`} <b>{kept.into}</b></span></p>
      <div className="saved-chips" role="radiogroup" aria-label="Move to">
        {chips.map(p => <button key={p} role="radio" aria-checked={p === kept.into} className={p === kept.into ? 'on' : ''} onClick={() => { setTouched(true); if (p !== kept.into) onMove(p); }}>{p}</button>)}
        {onNewProject && <NewProjectChip onTouch={() => setTouched(true)} onCreate={onNewProject} />}
      </div>
      {!noWhy && <textarea rows={1} className="cp-why-line" aria-label="Add a note (optional)" placeholder="Add a note (optional)" value={why} onFocus={() => setTouched(true)} onChange={e => { setWhy(e.target.value); setTouched(true); }} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onDone(why); } }} />}
      <div className="row"><span /><button className="btn primary" onClick={() => onDone(why)}>Done</button></div>
    </Pop>
  );
}
