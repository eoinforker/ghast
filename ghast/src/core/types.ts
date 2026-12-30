// The archive's data model. The file format is the one Margin wrote
// (entries.json, ISO-8601 dates, pictures in images/), so an existing
// archive opens unchanged. Ghast adds a few optional fields at the end.

export type EntryKind =
  | 'capture' | 'decision' | 'inspiration' | 'note' | 'snapshot'
  | 'figma' | 'text' | 'recording' | 'iteration' | 'link';

export const KIND_LABEL: Record<EntryKind, string> = {
  capture: 'Capture', decision: 'Decision', inspiration: 'Inspiration', note: 'Note',
  snapshot: 'Snapshot', figma: 'Figma frame', text: 'Text', recording: 'Recording',
  iteration: 'Iteration', link: 'Website',
};

export interface FrameRef {
  imageFile?: string; mediaFile?: string; duration?: number;
  name?: string; nodeID?: string; link?: string;
}

/** What Ghast saw in a capture. Facts only, never the designer's words. */
export interface CaptureNote {
  seen: string; title?: string; changed?: string; visibleText?: string;
  tags?: string[]; topic?: string; model?: string; createdAt?: string;
  sameThingAsBefore?: number;
}

/** How a capture got here. Only 'gesture' and 'manual' cost the designer anything. */
export type Origin = 'gesture' | 'manual' | 'auto' | 'screenshots' | 'folder' | 'git' | 'figma-history' | 'agent' | 'import';

/** Optional tending stage for a digital garden note, reference, or evolving thought. */
export type GrowthStage = 'seed' | 'growing' | 'evergreen';
export const STAGES: readonly [GrowthStage, string][] = [['seed', 'Seed'], ['growing', 'Growing'], ['evergreen', 'Evergreen']];
export const validStage = (s: unknown): s is GrowthStage => s === 'seed' || s === 'growing' || s === 'evergreen';

/** Editorial decision status on an item: Chosen feeds standards, Exploring stays open, Dropped never leaks into standards. */
export type EntryStatus = 'chosen' | 'exploring' | 'dropped';
export const ENTRY_STATUSES: readonly [EntryStatus, string][] = [['chosen', 'Chosen'], ['exploring', 'Exploring'], ['dropped', 'Dropped']];
export const validEntryStatus = (s: unknown): s is EntryStatus => s === 'chosen' || s === 'exploring' || s === 'dropped';

export interface Entry {
  id: string;
  kind: EntryKind;
  project: string;
  createdAt: string; // ISO-8601
  title: string;
  body: string;
  /** The designer's "why". Only ever written by the designer. */
  rationale: string;
  alternatives: string;
  link: string;
  imageFile?: string;
  sourceApp?: string;
  /** A link read as the thing itself (core/embed.ts): who made it, when, and which provider. A player is built from the link, never kept. */
  embed?: { provider: string; author?: string; authorLink?: string; date?: string; duration?: number };
  windowTitle?: string;
  tags: string[];
  changeScore?: number;
  label?: string;
  mediaFile?: string;
  duration?: number;
  prompt?: string; summary?: string; expectation?: string; verdict?: string;
  codeRoot?: string; snapshot?: string; baseSnapshot?: string; diffStat?: string;
  agent?: string; sessionID?: string; previewURL?: string; snapshotSource?: string;
  siteFolder?: string; sitePage?: string;
  frames?: FrameRef[];
  favorite?: boolean;
  ai?: CaptureNote;
  tab?: string;

  // Ghast
  /** How it arrived. */
  origin?: Origin;
  /** Kept from someone else's public room: whose, which room, which block. */
  via?: { handle: string; slug: string; id: string };
  /** Brought in from Are.na (core/arena.ts): the block's id, its channel and its page. Matched by id, so a channel brought in twice adds only what is new. */
  arena?: import('./arena').ArenaMark;
  /** A file on disk this capture was taken from (a watched export, an import). */
  sourcePath?: string;
  /** A turning point: the designer marked it, it leads the story. */
  pivot?: boolean;
  /** Picture size in pixels, for laying out and for comparing versions. */
  width?: number; height?: number;
  /** The picture drawn tiny and soft, as a small JPEG data address: what is shown in its place while the picture itself loads. */
  tiny?: string;
  /** Shipped with Ghast to look around in. Never the person's own work, and never counted as it. */
  example?: boolean;
  /** Cut down from a larger picture: `imageFile` is the cut, `crop.from` the original, kept so the crop can change or come off. */
  crop?: import('./crop').Crop;
  /** Where a recording starts and ends when it is played and exported. The film itself is never cut. */
  trim?: import('./film').Trim;
  /** A why that was said rather than typed: the person's voice, kept as audio. */
  voice?: import('./voice').Voice;
  /** Never given to an agent or put on a shared page: the person said so. It stays in their own archive and private copy. */
  neverShare?: boolean;
  /** The colours the picture is made of, as #rrggbb, read by the window (core/cover.ts). Facts about the picture, like `ai`. */
  colours?: string[];
  /** The direction it was kept on (core/directions.ts): a named branch of its project. None is the project's own line. */
  direction?: string;
  /** Kept together with other blocks under one why: the commit they share. */
  commit?: string;
  /** Optional tending stage for a digital garden note or evolving idea: seed, growing, or evergreen. */
  stage?: GrowthStage;
  /** Editorial decision status: Chosen, Exploring, or Dropped. Dropped items never leak into Standards. */
  status?: EntryStatus;
  /** Explicit cross-links to other blocks (by entry ID) across any project, shown bidirectionally with [[mentions]]. */
  links?: string[];
  /** Speaker notes for Slides. Private to the person's archive: never published with a room or a static garden. */
  notes?: string;
  /** When the why was first kept with it. The why itself is still only ever the person's. */
  keptAt?: string;
  /** This decision chose (merged) or let go (abandoned) a direction. */
  closes?: import('./directions').Close;
  /** The blocks a decision stands on. */
  evidence?: string[];
}

/** The person's own work: everything but the shipped examples. Totals, throughlines and look-backs are built from this. */
export function own(entries: Entry[]): Entry[] {
  return entries.some(e => e.example) ? entries.filter(e => !e.example) : entries;
}

export function newEntry(kind: EntryKind, project: string, at: Date = new Date()): Entry {
  return {
    id: uuid(), kind, project, createdAt: iso(at),
    title: '', body: '', rationale: '', alternatives: '', link: '', tags: [],
  };
}

export function iso(d: Date): string {
  // Swift's .iso8601 has no fractional seconds; keep to that.
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function uuid(): string {
  const c: any = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID().toUpperCase();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  }).toUpperCase();
}

const t = (s?: string) => (s ?? '').trim();

/**
 * Whether a project may be called this. A name is a key in themes.json beside
 * the rooms ("@rooms"), so it can't start with @, and it can't be a word every
 * object already answers to ("constructor"), which would be read as a board.
 */
export function validProjectName(raw: string): boolean {
  const n = raw.trim();
  return !!n && !n.startsWith('@') && !(n in Object.prototype);
}

/** A table keyed by project name that answers only to the names put in it. */
export function byName<T>(from?: Record<string, T> | null): Record<string, T> {
  return Object.assign(Object.create(null), from ?? {});
}

/** Raw device/camera-roll filenames (e.g. 1796771601234, IMG_4821, PXL_20261210, UUIDs) read as noise in the grid. */
export function isRawFilename(s: string): boolean {
  const clean = s.trim().replace(/\.[a-z0-9]{2,5}$/i, '');
  if (!clean) return true;
  if (/^\d{6,}$/.test(clean)) return true;
  if (/^(img|pxl|dsc|dji|mov|vid|mvi|dcim|photo|image|video|picture|screenshot|screen[\s_-]?shot|capture|untitled|file)[_\s-]*\d[\d_\s-]*$/i.test(clean)) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)) return true;
  if (/^[0-9a-f]{16,}$/i.test(clean)) return true;
  return false;
}

export function displayTitle(e: Entry): string {
  const media = !!(e.imageFile || e.kind === 'capture' || e.kind === 'inspiration' || e.kind === 'recording');
  const human = (s?: string) => { const v = t(s); return v && !(media && isRawFilename(v)) ? v : ''; };
  if (human(e.title)) return human(e.title);
  if (t(e.prompt)) {
    const line = t(e.prompt).split(/\r?\n/)[0];
    return line.length > 120 ? line.slice(0, 118) + '…' : line;
  }
  if (human(e.label)) return human(e.label);
  const named = t(e.ai?.title);
  if (e.kind === 'text' && named) return named;
  const first = t((e.body ?? '').split('\n')[0]);
  if (first) return first.length > 140 ? first.slice(0, 138) + '…' : first;
  if (named) return named;
  if (human(e.windowTitle)) return human(e.windowTitle);
  if (e.kind === 'recording' || (e.imageFile && isVideoFile(e.imageFile))) return 'Video';
  if (e.imageFile && (e.kind === 'inspiration' || e.kind === 'capture')) return 'Photo';
  return KIND_LABEL[e.kind] ?? 'Capture';
}

/** The designer put words to this moment. Captured text is someone else's. */
export function hasWords(e: Entry): boolean {
  return !!(t(e.title) || t(e.rationale) || (e.kind !== 'text' && t(e.body)) || t(e.prompt) || t(e.expectation));
}

/** Has a reason in the designer's own words. */
export function hasWhy(e: Entry): boolean {
  return !!t(e.rationale) || (e.kind === 'decision' && !!t(e.body)) || (e.kind === 'note' && !!t(e.body));
}

/** Taken by Ghast or pulled from a history: no effort, and no words yet. */
export function isAutomatic(e: Entry): boolean {
  if (t(e.title) || t(e.rationale)) return false;
  if (e.kind === 'snapshot') return true;
  if (e.kind === 'iteration' && !t(e.prompt)) return true;
  return e.origin === 'auto' || e.origin === 'screenshots' || e.origin === 'folder' || e.origin === 'git' || e.origin === 'figma-history';
}

/** A moment that carries the story: marked, decided, or explained. */
export function isKeyMoment(e: Entry): boolean {
  return !!e.pivot || e.kind === 'decision' || !!e.favorite || hasWhy(e) || !!t(e.verdict);
}

export function searchText(e: Entry): string {
  return [
    e.title, e.body, e.rationale, e.alternatives, e.link, e.sourceApp, e.windowTitle, e.label,
    e.prompt, e.expectation, e.summary, e.tab, e.ai?.seen, e.ai?.changed, e.ai?.visibleText,
    ...(e.ai?.tags ?? []), ...(e.tags ?? []),
  ].filter(Boolean).join(' ').toLowerCase();
}

export function isVideoFile(f?: string): boolean {
  return !!f && /\.(mp4|mov|webm|m4v)$/i.test(f);
}
export function isImageFile(f?: string): boolean {
  return !!f && /\.(png|jpe?g|gif|webp|heic|avif|bmp)$/i.test(f);
}

/** Where a room or project is shared on the service. `how` is absent for public (as it was before links), or 'link': an address nobody could guess, in no list. */
export interface Shared { slug: string; url: string; at: string; how?: 'link';
  /** A public project whose process is shown on its page and under Work on the person's page (core/process.ts). Off until chosen. */
  work?: boolean }

/** What a room is for. It decides how the room is worded when it is handed to an agent. */
export type RoomKind = 'guidelines' | 'context' | 'references' | 'collection';
/**
 * A named group of captures. On the map it can be pinned where you dragged it (x, y), and remembers the captures it
 * offered that were turned down (skipped). A room that has been made public remembers where (pub); a room can also
 * say what it is for (kind) and which of its blocks stands for it (cover).
 */
export interface ThemeGroup {
  id: string; title: string; ids: string[]; note?: string; x?: number; y?: number; pub?: Shared;
  skipped?: string[]; kind?: RoomKind; cover?: string;
  /** A room's cover theme, as a project's (core/cover.ts). */
  look?: string;
  /** When a room was opened. Rooms from before this was kept have none. */
  at?: string;
  /** A room that publishes a scope's standards (core/standards.ts): the project's name, or "*" for the whole library. */
  standards?: string;
}
export interface ThemeBoard { groups: ThemeGroup[]; touched?: boolean;
  /** Custom item order for the collection grid ("Your order"), persisted across reloads and sync. */
  order?: string[];
  /** The project's Board, as it was arranged by hand (core/board.ts). Absent until something on it is moved. */
  canvas?: import('./board').Canvas }

export function filesOf(e: Entry): string[] {
  const out: string[] = [];
  if (e.imageFile) out.push(e.imageFile);
  if (e.mediaFile) out.push(e.mediaFile);
  for (const f of e.frames ?? []) {
    if (f.imageFile) out.push(f.imageFile);
    if (f.mediaFile) out.push(f.mediaFile);
  }
  if (e.crop?.from) out.push(e.crop.from);
  if (e.voice?.file) out.push(e.voice.file);
  return out;
}

export const byTime = (a: Entry, b: Entry) => a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;


export interface ProjectMeta {
  name: string;
  about?: string;
  /** A git repository whose commits are pulled in as iterations. */
  repo?: string;
  /** Folders whose new pictures become captures. */
  folders?: string[];
  /** A Figma file whose named versions are pulled in. */
  figmaFile?: string;
  archived?: boolean;
  /** One of the projects shipped with Ghast to look around in. It becomes the person's own once it holds only their work. */
  example?: boolean;
  /** A framed picture that stands for the project in the library: the file, and the block it was made from. */
  cover?: { file: string; from: string };
  /** Last commit / file time already pulled, so nothing comes in twice. */
  cursor?: Record<string, string>;
  /** Kept on this computer only: nothing of it is sent to the account, and what was there is removed. */
  localOnly?: boolean;
  /** Shared as a read-only page: by link, or publicly. */
  pub?: Shared;
  /** The curated theme its cover is drawn in (core/cover.ts). With none, the cover takes its colours from its pictures. */
  look?: string;
  /** Its directions: named branches, open, chosen or let go (core/directions.ts). */
  directions?: import('./directions').Direction[];
  /** The direction work goes on now. None is the project's own line. */
  direction?: string;
  /** Pinned as a featured shelf at the top of the person's link-in-bio profile. */
  pinned?: boolean;
  /** Structured brand guidelines blocks for this project (colours, type scale, voice, do's & don'ts, logos). */
  brand?: import('./brand').BrandSpec;
}

export type DocMode = 'quiet' | 'remind' | 'off';
export type AiContentFilter = 'show' | 'blur' | 'hide';

export interface Settings {
  currentProject: string;
  /** quiet: capture for me and never ask. remind: also ask, rarely. off: only my own captures. */
  mode: DocMode;
  autoMinutes: number;
  /** Apps where automatic capture and reminders apply (matched in the app name). */
  workApps: string[];
  /** Pictures the system screenshot shortcut saves come in on their own. */
  watchScreenshots: boolean;
  screenshotFolder?: string;
  nudgeDailyLimit: number;
  /** Ask for the why right after a capture. Off: the card just confirms. */
  askWhy: boolean;
  weeklyReview: boolean;
  /** 0 = Sunday … 5 = Friday */
  reviewDay: number;
  reviewHour: number;
  lastReviewAt?: string;
  /** Light, Dark, Dusk, Dawn, Custom, or System (core/look.ts). It travels. */
  appearance: import('./look').Appearance;
  /** Custom paper and accent colours when appearance is 'custom' (contrast-clamped in core/look.ts). It travels. */
  customTheme?: import('./look').CustomTheme;
  /** How to treat AI-generated content in public gardens and imports: Show, Blur, or Hide. */
  aiFilter?: AiContentFilter;
  doubleTap: boolean;
  shortcut: string;
  ai: { provider: 'none' | 'anthropic' | 'gemini'; key?: string; model?: string };
  figmaToken?: string;
  /** The Ghast service you're signed in to, if any. The token is encrypted by the system keychain where there is one. */
  service?: { url: string; handle: string; name?: string; token: string };
  /** Keep a private copy of the archive in the account. Set when signing in; a session from before this existed leaves it unset, and nothing is sent until the person says so. */
  sync?: boolean;
  onboarded: boolean;
  /** Where the first run was left, until it's finished. */
  firstRun?: import('./firstrun').FirstRun;
  examples: boolean;
  /** Look for new versions of Ghast. Only an explicit false stops it; builds that can't update never look. */
  updates?: boolean;
  nudge?: { day: string; shown: number; ignored: number; lastAt?: string };
  /** How the last picture was framed for sharing, so the next one starts the same way. */
  frame?: import('./frame').FrameStyle;
  /** The most weeks tended ever counted here, so the figure never goes down, whatever is deleted afterwards. */
  tended?: number;
  /** Firsts that happened, each kept once. Absent until the first look for them; nothing is ever taken off. */
  keepsakes?: import('./rewards').Keepsake[];
  /**
   * What the person chose for themselves and their public page: display name, bio note, picture or avatar preset,
   * banner cover image, typeface voice, up to 5 links, pinned shelves, and whether their public page shows
   * the plain facts of their archive and their keepsakes.
   */
  profile?: {
    handle?: string; showFacts?: boolean; showKeepsakes?: boolean; siteMode?: boolean;
    name?: string; note?: string; picture?: string; banner?: string; font?: ProfileFont;
    avatarPreset?: string; links?: string[]; shelves?: string[];
  };
  /** What the person changed in their design memory: pinned, struck out, reworded, written (core/memory.ts). It travels. */
  memory?: import('./memory').MemoryEdits;
  /** Agents on this computer (the stdio server) may read the design memory. Off until the person connects one; for this computer only. */
  agents?: { local?: boolean; at?: string };
  /** The small Getting started list a new person sees in the browser: closed for good, and the steps it can't see done for itself. It travels. */
  started?: { closed?: boolean; example?: boolean; computer?: boolean };
}

export const DEFAULT_SETTINGS: Settings = {
  currentProject: 'Inbox',
  mode: 'quiet',
  autoMinutes: 10,
  workApps: ['Figma', 'Sketch', 'Framer', 'Photoshop', 'Illustrator', 'Affinity', 'Cursor', 'Code', 'Claude', 'Xcode', 'Blender', 'After Effects', 'Webflow'],
  watchScreenshots: true,
  nudgeDailyLimit: 2,
  askWhy: true,
  weeklyReview: true,
  reviewDay: 5,
  reviewHour: 16,
  appearance: 'system',
  aiFilter: 'show',
  doubleTap: true,
  shortcut: 'CommandOrControl+Shift+G',
  ai: { provider: 'none' },
  onboarded: false,
  examples: true,
};

/** Typeface voice for a person's profile and public page. */
export type ProfileFont = 'inter' | 'allo' | 'newsreader' | 'mono';
export const PROFILE_FONTS: readonly { id: ProfileFont; name: string; note: string }[] = [
  { id: 'inter', name: 'Inter', note: 'Swiss grotesk' },
  { id: 'allo', name: 'Allo', note: 'Humanist sans' },
  { id: 'newsreader', name: 'Newsreader', note: 'Editorial serif' },
  { id: 'mono', name: 'Mono', note: 'Archival mono' },
];
export const validProfileFont = (v: unknown): v is ProfileFont =>
  v === 'inter' || v === 'allo' || v === 'newsreader' || v === 'mono';
/** Maps legacy stored profile font ids cleanly onto the SIL OFL faces. */
export const normalizeProfileFont = (v: unknown): ProfileFont => {
  if (validProfileFont(v)) return v;
  if (v === 'gramercy') return 'newsreader';
  return 'inter';
};

/** A capture's soft small picture: only a JPEG data address, only small. Anything else is not drawn and not kept. */
export const validTiny = (s: unknown): s is string => typeof s === 'string' && s.length <= 6000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(s);

/** A profile picture: a small cropped raster data URL (<= 140 KB). Anything else is ignored. */
export const validProfilePicture = (s: unknown): s is string =>
  typeof s === 'string' && s.length <= 140_000 && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(s);

/** A profile banner/cover image: a cropped raster data URL (<= 280 KB). Anything else is ignored. */
export const validProfileBanner = (s: unknown): s is string =>
  typeof s === 'string' && s.length <= 280_000 && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(s);

/** Merges a window's profile patch safely over the existing profile settings. */
export function cleanProfile(patch: unknown, prev?: Settings['profile']): Settings['profile'] | undefined {
  if (!patch || typeof patch !== 'object') return prev;
  const p = patch as Record<string, unknown>;
  const next: NonNullable<Settings['profile']> = { ...(prev ?? {}) };
  if ('handle' in p) {
    const h = typeof p.handle === 'string' ? p.handle.trim().toLowerCase().slice(0, 40) : '';
    if (h) next.handle = h; else delete next.handle;
  }
  if ('showFacts' in p && typeof p.showFacts === 'boolean') next.showFacts = p.showFacts;
  if ('showKeepsakes' in p && typeof p.showKeepsakes === 'boolean') next.showKeepsakes = p.showKeepsakes;
  if ('siteMode' in p && typeof p.siteMode === 'boolean') next.siteMode = p.siteMode;
  if ('name' in p) {
    const n = typeof p.name === 'string' ? p.name.trim().slice(0, 80) : '';
    if (n) next.name = n; else delete next.name;
  }
  if ('note' in p) {
    const b = typeof p.note === 'string' ? p.note.trim().slice(0, 400) : '';
    if (b) next.note = b; else delete next.note;
  }
  if ('picture' in p) {
    if (validProfilePicture(p.picture)) next.picture = p.picture;
    else delete next.picture;
  }
  if ('banner' in p) {
    if (validProfileBanner(p.banner)) next.banner = p.banner;
    else delete next.banner;
  }
  if ('font' in p) {
    if (validProfileFont(p.font)) next.font = p.font;
    else delete next.font;
  }
  if ('avatarPreset' in p) {
    const k = typeof p.avatarPreset === 'string' ? p.avatarPreset.trim() : '';
    if (/^(mono|mark):[a-z]{2,16}$/.test(k)) next.avatarPreset = k;
    else delete next.avatarPreset;
  }
  if ('links' in p) {
    const list = Array.isArray(p.links) ? p.links.map(x => typeof x === 'string' ? x.trim().slice(0, 200) : '').filter(Boolean).slice(0, 5) : [];
    if (list.length) next.links = list; else delete next.links;
  }
  if ('shelves' in p) {
    const list = Array.isArray(p.shelves) ? p.shelves.map(x => typeof x === 'string' ? x.trim().slice(0, 60) : '').filter(Boolean).slice(0, 8) : [];
    if (list.length) next.shelves = list; else delete next.shelves;
  }
  return Object.keys(next).length ? next : undefined;
}
