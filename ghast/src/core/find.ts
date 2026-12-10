// Search, as a page of results (GAPS-APP gap 20, Are.na's search + Cosmos visual colour search): every capture
// whose title, reason or other words hold the query, ranked so a word that starts with what was typed comes first
// ("pop" finds popup before presentation), then a word that holds it, then the title's letters in order. Supports
// Are.na-grade inline operators (what:, channel:/in:, file:, before:, after:, fields:, sort:, why:, status:, color:)
// and perceptual multi-colour CIE Lab matching. Pure, so it can be tested.

import { fuzzy } from './palette';
import { Entry, EntryStatus, displayTitle, isImageFile, isVideoFile } from './types';

export type FindKind = 'picture' | 'film' | 'note' | 'link' | 'decision';
export type FindWhat = FindKind | 'quote';
export const FIND_KINDS: { id: FindKind; name: string }[] = [
  { id: 'picture', name: 'Pictures' }, { id: 'film', name: 'Films' }, { id: 'note', name: 'Notes' }, { id: 'link', name: 'Links' }, { id: 'decision', name: 'Decisions' },
];
export type FindWhen = 'any' | 'week' | 'month' | 'year';
export const FIND_WHEN: { id: FindWhen; name: string; days: number }[] = [
  { id: 'any', name: 'Any time', days: 0 }, { id: 'week', name: 'Past week', days: 7 }, { id: 'month', name: 'Past month', days: 31 }, { id: 'year', name: 'Past year', days: 366 },
];

export type FindFieldScope = 'all' | 'why' | 'title' | 'content' | 'url';
export type FindSort = 'relevance' | 'new' | 'old' | 'title' | 'random' | 'updated';

export const COLOR_MATCH_THRESHOLD = 34;
export const MAX_FIND_COLORS = 4;

export const FIND_COLORS: readonly { hex: string; name: string }[] = [
  { hex: '#161616', name: 'Ink' },
  { hex: '#ece7de', name: 'Bone' },
  { hex: '#c45335', name: 'Terracotta' },
  { hex: '#d69b3a', name: 'Ochre' },
  { hex: '#1d6f52', name: 'Forest' },
  { hex: '#2553a8', name: 'Cobalt' },
  { hex: '#4b3cc4', name: 'Ultramarine' },
  { hex: '#cf6a87', name: 'Rose' },
  { hex: '#7d9986', name: 'Sage' },
  { hex: '#5e6977', name: 'Slate' },
];

export interface SearchOperator {
  token: string;
  insert: string;
  values: string;
  description: string;
}

export const SEARCH_OPERATORS: readonly SearchOperator[] = [
  { token: 'what:', insert: 'what:', values: 'image, video, note, link, quote, decision, all', description: 'Filter by kind of block' },
  { token: 'channel:', insert: 'channel:', values: '"Collection name" (repeatable)', description: 'Match items in listed collections' },
  { token: 'file:', insert: 'file:', values: 'png, webp, jpg, mp4, gif, pdf, svg, mp3', description: 'Filter by file extension' },
  { token: 'after:', insert: 'after:', values: 'YYYY-MM-DD', description: 'Saved on or after this date' },
  { token: 'before:', insert: 'before:', values: 'YYYY-MM-DD', description: 'Saved on or before this date' },
  { token: 'fields:', insert: 'fields:', values: 'why, title, content, url, all', description: 'Limit where words are matched' },
  { token: 'sort:', insert: 'sort:', values: 'new, old, title, random, relevance', description: 'Order matching items' },
  { token: 'status:', insert: 'status:', values: 'chosen, exploring, dropped', description: 'Filter by decision status' },
  { token: 'why:', insert: 'why:', values: 'yes, no', description: 'Items with or without notes' },
  { token: 'color:', insert: 'color:', values: '#c45335 (repeatable)', description: 'Match dominant image colour' },
];

export type FindWhy = 'any' | 'yes' | 'no';
export interface FindFilters {
  kind?: FindWhat | null;
  project?: string | null;
  /** Repeatable collection/channel names (`channel:A channel:B` matches either). */
  channels?: string[];
  /** Backwards-compatible boolean (`true` means with a why) or explicit `'any' | 'yes' | 'no'`. */
  why?: boolean | FindWhy;
  deadEnd?: boolean;
  source?: string | null;
  when?: FindWhen;
  /** Single colour filter (backward-compatible; merged with `colors`). */
  color?: string | null;
  /** Multi-colour filter (up to 4 `#RRGGBB` hexes; every colour must match within ΔE76 <= 34). */
  colors?: string[];
  /** File extension filter (e.g. `png`, `webp`, `mp4`, `pdf`). */
  file?: string | null;
  /** Multiple file extensions when `file:` is repeated. */
  files?: string[];
  /** Inclusive upper date bound (`YYYY-MM-DD`). */
  before?: string | null;
  /** Inclusive lower date bound (`YYYY-MM-DD`). */
  after?: string | null;
  /** Search field scope (`why`, `title`, `content`, `url`, `all`). */
  fields?: FindFieldScope;
  /** Ordering mode (`relevance`, `new`, `old`, `title`, `random`, `updated`). */
  sort?: FindSort;
  /** Editorial status filter (`chosen`, `exploring`, `dropped`). */
  status?: EntryStatus | null;
  /** True when `what:all` was explicitly supplied so a filter-only query still returns items. */
  all?: boolean;
}

export interface Found {
  e: Entry; score: number;
  /** Where the best of it was found: the title, the person's reason, or other words. */
  in: 'title' | 'why' | 'words';
  /** Closest perceptual CIE Lab ΔE76 distance (or average closest distance across multi-colour filters). */
  colorDist?: number;
}

const HEX6 = /^#([0-9a-f]{6})$/i;

/** Parses a `#RRGGBB` hex string into `[r, g, b]` (0–255), or `null` when invalid. */
export function parseHex(hex: string): [number, number, number] | null {
  if (typeof hex !== 'string') return null;
  const m = HEX6.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Converts 0–255 RGB channels into a lowercase `#rrggbb` hex string. */
export function rgbToHex(r: number, g: number, b: number): string {
  const cl = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${cl(r)}${cl(g)}${cl(b)}`;
}

/** Converts HSV (`h` in 0–360, `s` in 0–1, `v` in 0–1) to `[r, g, b]` (0–255). */
export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const val = Math.max(0, Math.min(1, v));
  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;
  let r = 0, g = 0, b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/** Converts `[r, g, b]` (0–255) to `[h (0–360), s (0–1), v (0–1)]`. */
export function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === R) h = 60 * (((G - B) / d) % 6);
    else if (max === G) h = 60 * ((B - R) / d + 2);
    else h = 60 * ((R - G) / d + 4);
  }
  if (h < 0) h += 360;
  return [h, max === 0 ? 0 : d / max, max];
}

function rgbToLab([r, g, b]: [number, number, number]): [number, number, number] {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const R = lin(r), G = lin(g), B = lin(b);
  const x = (R * 0.4124564 + G * 0.3575761 + B * 0.1804375) / 0.95047;
  const y = R * 0.2126729 + G * 0.7151522 + B * 0.0721750;
  const z = (R * 0.0193339 + G * 0.1191920 + B * 0.9503041) / 1.08883;
  const f = (t: number) => t > 0.008856451679035631 ? Math.cbrt(t) : 7.787037037037037 * t + 16 / 116;
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** Perceptual CIE Lab ΔE76 distance between two `#RRGGBB` hex strings (`Infinity` if either is invalid). */
export function colorDistance(a: string, b: string): number {
  const ra = parseHex(a), rb = parseHex(b);
  if (!ra || !rb) return Infinity;
  const [l1, a1, b1] = rgbToLab(ra), [l2, a2, b2] = rgbToLab(rb);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

export function kindOfEntry(e: Entry): FindKind {
  if (e.kind === 'decision') return 'decision';
  if (isVideoFile(e.mediaFile)) return 'film';
  if (e.kind === 'link') return 'link';
  if (isImageFile(e.imageFile) || e.frames?.length) return 'picture';
  return 'note';
}

const isBreak = (c: string | undefined) => c === undefined || /[^\p{L}\p{N}]/u.test(c);

const KNOWN_OPS = new Set([
  'what', 'channel', 'collection', 'in', 'file', 'ext',
  'before', 'after', 'fields', 'field', 'sort', 'order',
  'why', 'status', 'color', 'colour',
]);

function normalizeColorToken(val: string): string | null {
  const v = val.trim();
  if (!v) return null;
  if (parseHex(v)) return v.toLowerCase();
  if (/^[0-9a-f]{6}$/i.test(v)) return `#${v.toLowerCase()}`;
  const named = FIND_COLORS.find(c => c.name.toLowerCase() === v.toLowerCase());
  return named ? named.hex : null;
}

function parseDateBound(raw: string, bound: 'after' | 'before'): number | null {
  const s = raw.trim();
  if (!s) return null;
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (ymd) {
    const y = +ymd[1], m = +ymd[2], d = +ymd[3];
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const ms = bound === 'after'
      ? Date.UTC(y, m - 1, d, 0, 0, 0, 0)
      : Date.UTC(y, m - 1, d, 23, 59, 59, 999);
    const check = new Date(ms);
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
    return ms;
  }
  const ym = /^(\d{4})-(\d{2})$/.exec(s);
  if (ym) {
    const y = +ym[1], m = +ym[2];
    if (m < 1 || m > 12) return null;
    return bound === 'after'
      ? Date.UTC(y, m - 1, 1, 0, 0, 0, 0)
      : Date.UTC(y, m, 0, 23, 59, 59, 999);
  }
  const yr = /^(\d{4})$/.exec(s);
  if (yr) {
    const y = +yr[1];
    return bound === 'after'
      ? Date.UTC(y, 0, 1, 0, 0, 0, 0)
      : Date.UTC(y, 11, 31, 23, 59, 59, 999);
  }
  const iso = Date.parse(s);
  return Number.isFinite(iso) ? iso : null;
}

function validDateSpec(raw: string): boolean {
  return parseDateBound(raw, 'after') !== null;
}

/**
 * Parses Are.na-grade inline search operators (`what:`, `channel:`/`collection:`/`in:`, `file:`,
 * `before:`, `after:`, `fields:`, `sort:`, `why:`, `status:`, `color:`) with quoted value support
 * as well as deterministic plain-language phrases ("no why", "last week", "dead ends", "from are.na"),
 * returning the remaining free-text query and extracted filters.
 */
export function parseSearchQuery(raw: string): { query: string; filters: Partial<FindFilters> } {
  const filters: Partial<FindFilters> = {};
  const channels: string[] = [];
  const colors: string[] = [];
  const files: string[] = [];
  const free: string[] = [];

  const s = raw.trim();
  let i = 0;
  while (i < s.length) {
    while (i < s.length && /\s/.test(s[i])) i++;
    if (i >= s.length) break;
    const start = i;
    // Check if an operator starts here: letters followed by ':'
    let colon = i;
    while (colon < s.length && /[a-z]/i.test(s[colon])) colon++;
    const key = colon > i && s[colon] === ':' ? s.slice(i, colon).toLowerCase() : '';

    if (key && KNOWN_OPS.has(key)) {
      let j = colon + 1;
      let val = '';
      if (j < s.length && (s[j] === '"' || s[j] === "'")) {
        const quote = s[j++];
        const valStart = j;
        while (j < s.length && s[j] !== quote) j++;
        val = s.slice(valStart, j).trim();
        if (j < s.length && s[j] === quote) j++;
      } else {
        const valStart = j;
        while (j < s.length && !/\s/.test(s[j])) j++;
        val = s.slice(valStart, j).trim();
      }
      i = j;
      if (!val) continue;

      const low = val.toLowerCase();
      switch (key) {
        case 'what': {
          if (/^(image|images|photo|photos|picture|pictures|img)$/.test(low)) { filters.kind = 'picture'; delete filters.all; }
          else if (/^(video|videos|film|films|movie|recording)$/.test(low)) { filters.kind = 'film'; delete filters.all; }
          else if (/^(note|notes|text)$/.test(low)) { filters.kind = 'note'; delete filters.all; }
          else if (/^(link|links|url|website|web)$/.test(low)) { filters.kind = 'link'; delete filters.all; }
          else if (/^(quote|quotes)$/.test(low)) { filters.kind = 'quote'; delete filters.all; }
          else if (/^(decision|decisions)$/.test(low)) { filters.kind = 'decision'; delete filters.all; }
          else if (/^(all|any|everything)$/.test(low)) { filters.kind = null; filters.all = true; }
          break;
        }
        case 'channel':
        case 'collection':
        case 'in': {
          if (!channels.some(c => c.toLowerCase() === low)) channels.push(val);
          break;
        }
        case 'file':
        case 'ext': {
          const ext = low.replace(/^\.+/, '');
          if (/^[a-z0-9]{1,8}$/.test(ext) && !files.includes(ext)) files.push(ext);
          break;
        }
        case 'before': {
          if (validDateSpec(val)) filters.before = val;
          break;
        }
        case 'after': {
          if (validDateSpec(val)) filters.after = val;
          break;
        }
        case 'fields':
        case 'field': {
          if (/^(why|rationale|reason)$/.test(low)) filters.fields = 'why';
          else if (/^(title|label|name)$/.test(low)) filters.fields = 'title';
          else if (/^(content|body|prompt|text)$/.test(low)) filters.fields = 'content';
          else if (/^(url|link)$/.test(low)) filters.fields = 'url';
          else if (/^(all|any)$/.test(low)) filters.fields = 'all';
          break;
        }
        case 'sort':
        case 'order': {
          if (/^(new|newest|recent|latest|desc)$/.test(low)) filters.sort = 'new';
          else if (/^(old|oldest|earliest|asc)$/.test(low)) filters.sort = 'old';
          else if (/^(updated|modified)$/.test(low)) filters.sort = 'updated';
          else if (/^(title|az|a-z|alpha|name)$/.test(low)) filters.sort = 'title';
          else if (/^(random|shuffle)$/.test(low)) filters.sort = 'random';
          else if (/^(relevance|rel|best|score)$/.test(low)) filters.sort = 'relevance';
          break;
        }
        case 'why': {
          if (/^(yes|true|1|present|with)$/.test(low)) filters.why = 'yes';
          else if (/^(no|false|0|missing|none|empty|without)$/.test(low)) filters.why = 'no';
          else if (/^(any|all)$/.test(low)) filters.why = 'any';
          break;
        }
        case 'status': {
          if (low === 'chosen' || low === 'exploring' || low === 'dropped') filters.status = low;
          break;
        }
        case 'color':
        case 'colour': {
          const hex = normalizeColorToken(val);
          if (hex && !colors.includes(hex) && colors.length < MAX_FIND_COLORS) colors.push(hex);
          break;
        }
      }
      continue;
    }

    // Consume a regular free-text token (respecting quotes if any)
    let j = start;
    if (s[j] === '"' || s[j] === "'") {
      const quote = s[j++];
      while (j < s.length && s[j] !== quote) j++;
      if (j < s.length && s[j] === quote) j++;
    } else {
      while (j < s.length && !/\s/.test(s[j])) j++;
    }
    free.push(s.slice(start, j));
    i = j;
  }

  if (channels.length) filters.channels = channels;
  if (colors.length) filters.colors = colors;
  if (files.length === 1) filters.file = files[0];
  else if (files.length > 1) { filters.file = files[0]; filters.files = files; }

  let q = free.join(' ').replace(/\s+/g, ' ').trim();
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = q.match(re);
    if (!m) return;
    fn(m);
    q = q.replace(re, ' ').replace(/\s+/g, ' ').trim();
  };
  if (filters.why === undefined) {
    take(/\b(?:waiting for a why|no why yet|no why|without a why)\b/i, () => { filters.why = 'no'; });
    if (filters.why === undefined) take(/\b(?:with a why|has a? ?why)\b/i, () => { filters.why = 'yes'; });
  }
  take(/\b(?:dead ends?|abandoned)\b/i, () => { filters.deadEnd = true; });
  take(/\b(?:past|last|this) week\b/i, () => { filters.when = 'week'; });
  take(/\b(?:past|last|this) month\b/i, () => { filters.when = 'month'; });
  take(/\b(?:past|last|this) year\b/i, () => { filters.when = 'year'; });
  take(/\bfrom (are\.na|youtube|vimeo|tiktok|figma|pinterest|instagram|cosmos|savee|dribbble|behance|substack|bluesky|reddit|tumblr|threads|github|spotify|soundcloud|x)\b/i, m => { filters.source = m[1].toLowerCase(); });
  return { query: q, filters };
}

/** Deterministic plain-language phrases and inline operators turned into filters. */
export function parseFindQuery(raw: string): { query: string; filters: Partial<FindFilters> } {
  return parseSearchQuery(raw);
}

/** Splits a sentence into plain and matched runs so matched words can be marked inside the serif why. */
export function highlightParts(text: string, query: string): { text: string; hit: boolean }[] {
  const { query: cleaned } = parseSearchQuery(query);
  const tokens = cleaned.toLowerCase().split(/\s+/).filter(t => t.length >= 2);
  if (!text || !tokens.length) return [{ text, hit: false }];
  const escaped = tokens.sort((a, b) => b.length - a.length).map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  return text.split(re).filter(Boolean).map(part => ({ text: part, hit: tokens.some(t => part.toLowerCase() === t) }));
}

/** How well a word sits in a text: 3 at the start of a word, 1 inside one, 0 not there. */
function wordAt(text: string, t: string): number {
  let inside = 0;
  for (let i = text.indexOf(t); i >= 0; i = text.indexOf(t, i + 1)) { if (isBreak(text[i - 1])) return 3; inside = 1; }
  return inside;
}

const whyModeOf = (w?: boolean | FindWhy): FindWhy => w === true ? 'yes' : w === false || !w ? 'any' : w;

function extFromPath(p?: string): string | null {
  if (!p) return null;
  const clean = p.split(/[?#]/)[0];
  const slash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  const base = slash >= 0 ? clean.slice(slash + 1) : clean;
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return null;
  const ext = base.slice(dot + 1).toLowerCase();
  return /^[a-z0-9]{1,8}$/.test(ext) ? ext : null;
}

function extFromUrl(link?: string): string | null {
  if (!link) return null;
  try {
    const u = new URL(link);
    return extFromPath(u.pathname);
  } catch {
    return null;
  }
}

function extensionsOf(e: Entry): Set<string> {
  const out = new Set<string>();
  const add = (ext: string | null) => { if (ext) out.add(ext); };
  add(extFromPath(e.imageFile));
  add(extFromPath(e.mediaFile));
  add(extFromPath(e.sourcePath));
  add(extFromPath(e.voice?.file));
  for (const fr of e.frames ?? []) {
    add(extFromPath(fr.imageFile));
    add(extFromPath(fr.mediaFile));
  }
  add(extFromUrl(e.link));
  return out;
}

function extMatches(have: Set<string>, target: string): boolean {
  if (have.has(target)) return true;
  if (target === 'jpg' && have.has('jpeg')) return true;
  if (target === 'jpeg' && have.has('jpg')) return true;
  return false;
}

function matchesKind(e: Entry, kind: FindWhat): boolean {
  if (kind === 'quote') return e.kind === 'text' || (e.tags ?? []).some(t => t.toLowerCase() === 'quote');
  return kindOfEntry(e) === kind;
}

function entryDateMs(e: Entry, useUpdated: boolean): number {
  if (useUpdated) {
    const u = (e as Entry & { updatedAt?: string }).updatedAt ?? e.keptAt ?? e.createdAt;
    const ms = Date.parse(u);
    if (Number.isFinite(ms)) return ms;
  }
  return Date.parse(e.createdAt) || 0;
}

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Collects up to MAX_FIND_COLORS unique valid `#rrggbb` hex strings from filters + parsed query. */
export function resolveActiveColors(f: FindFilters, parsedColors?: string[]): string[] {
  const out: string[] = [];
  const add = (raw?: string | null) => {
    if (!raw || out.length >= MAX_FIND_COLORS) return;
    if (!parseHex(raw)) return;
    const hex = raw.trim().toLowerCase();
    if (!out.includes(hex)) out.push(hex);
  };
  for (const c of f.colors ?? []) add(c);
  add(f.color);
  for (const c of parsedColors ?? []) add(c);
  return out;
}

/**
 * The captures that hold every word of the query, best first. A word found at the start of a word in the title or
 * reason counts most, then inside a word, then the title's letters in order (never the reason's: scattered letters in
 * a sentence find everything). Ties go to the newer capture unless `sort:` specifies another order.
 */
export function findEntries(entries: Entry[], query: string, f: FindFilters = {}, now = Date.now()): Found[] {
  const parsed = parseSearchQuery(query);
  const activeHexes = resolveActiveColors(f, parsed.filters.colors);
  const targetLabs = activeHexes.map(h => rgbToLab(parseHex(h)!));

  const channels: string[] = [];
  for (const c of [...(f.channels ?? []), ...(parsed.filters.channels ?? [])]) {
    const t = c.trim();
    if (t && !channels.some(x => x.toLowerCase() === t.toLowerCase())) channels.push(t);
  }

  const fileExts: string[] = [];
  const addExt = (x?: string | null) => {
    if (!x) return;
    const clean = x.trim().toLowerCase().replace(/^\.+/, '');
    if (clean && !fileExts.includes(clean)) fileExts.push(clean);
  };
  for (const x of f.files ?? []) addExt(x);
  addExt(f.file);
  for (const x of parsed.filters.files ?? []) addExt(x);
  addExt(parsed.filters.file);

  const beforeSpec = f.before ?? parsed.filters.before ?? null;
  const afterSpec = f.after ?? parsed.filters.after ?? null;
  const beforeMs = beforeSpec ? parseDateBound(beforeSpec, 'before') : null;
  const afterMs = afterSpec ? parseDateBound(afterSpec, 'after') : null;

  const fields: FindFieldScope = f.fields ?? parsed.filters.fields ?? 'all';
  const sort: FindSort = f.sort ?? parsed.filters.sort ?? 'relevance';
  const hasExplicitSort = !!(f.sort || parsed.filters.sort);
  const status: EntryStatus | null = f.status ?? parsed.filters.status ?? null;
  const allFlag = !!(f.all || parsed.filters.all);

  const effKind: FindWhat | null = f.kind ?? parsed.filters.kind ?? null;
  const effProject: string | null = f.project ?? null;
  const effWhy: FindWhy = whyModeOf(f.why) !== 'any' ? whyModeOf(f.why) : whyModeOf(parsed.filters.why);
  const effDeadEnd = !!(f.deadEnd ?? parsed.filters.deadEnd ?? false);
  const effSource = f.source ?? parsed.filters.source ?? null;
  const effWhen: FindWhen = (f.when && f.when !== 'any') ? f.when : (parsed.filters.when ?? 'any');

  const tokens = parsed.query.toLowerCase().split(/\s+/).filter(Boolean);
  const hasFilter = !!(
    effKind || allFlag || channels.length || effWhy !== 'any' || effDeadEnd || effSource ||
    (effWhen && effWhen !== 'any') || targetLabs.length || fileExts.length ||
    beforeMs !== null || afterMs !== null || status || hasExplicitSort
  );
  if (!tokens.length && !hasFilter) return [];

  const days = FIND_WHEN.find(w => w.id === effWhen)?.days ?? 0;
  const since = days ? now - days * 864e5 : 0;
  const useUpdated = sort === 'updated';
  const lowerChannels = channels.map(c => c.toLowerCase());
  const out: Found[] = [];

  for (const e of entries) {
    if (effProject && e.project !== effProject) continue;
    if (lowerChannels.length) {
      const proj = (e.project ?? '').toLowerCase();
      const arenaCh = (e.arena?.channel ?? '').toLowerCase();
      if (!lowerChannels.some(c => proj === c || proj.includes(c) || (!!arenaCh && (arenaCh === c || arenaCh.includes(c))))) continue;
    }
    if (effWhy === 'yes' && !e.rationale?.trim()) continue;
    if (effWhy === 'no' && e.rationale?.trim()) continue;
    if (effDeadEnd && e.closes?.how !== 'abandoned' && !/\b(dead end|dropped|ruled out|abandoned)\b/i.test(`${e.rationale} ${e.alternatives}`)) continue;
    if (effKind && !matchesKind(e, effKind)) continue;
    if (status && e.status !== status) continue;
    if (effSource) {
      const src = `${e.sourceApp ?? ''} ${e.embed?.provider ?? ''} ${e.link ?? ''} ${e.arena ? 'are.na' : ''}`.toLowerCase();
      if (!src.includes(effSource)) continue;
    }
    if (fileExts.length) {
      const have = extensionsOf(e);
      if (!fileExts.some(ext => extMatches(have, ext))) continue;
    }
    const createdMs = Date.parse(e.createdAt) || 0;
    if (since && createdMs < since) continue;
    if (afterMs !== null || beforeMs !== null) {
      const ts = entryDateMs(e, useUpdated);
      if (!ts) continue;
      if (afterMs !== null && ts < afterMs) continue;
      if (beforeMs !== null && ts > beforeMs) continue;
    }

    let avgDist = Infinity;
    if (targetLabs.length) {
      if (!e.colours?.length) continue;
      const entryLabs: [number, number, number][] = [];
      for (const c of e.colours) {
        const rgb = parseHex(c);
        if (rgb) entryLabs.push(rgbToLab(rgb));
      }
      if (!entryLabs.length) continue;
      let distSum = 0;
      let allMatched = true;
      for (const tLab of targetLabs) {
        let minD = Infinity;
        for (const eLab of entryLabs) {
          const d = Math.hypot(tLab[0] - eLab[0], tLab[1] - eLab[1], tLab[2] - eLab[2]);
          if (d < minD) minD = d;
        }
        if (minD > COLOR_MATCH_THRESHOLD) { allMatched = false; break; }
        distSum += minD;
      }
      if (!allMatched) continue;
      avgDist = distSum / targetLabs.length;
    }

    if (!tokens.length) {
      const score = targetLabs.length ? 10 + (COLOR_MATCH_THRESHOLD - avgDist) : 10;
      out.push(targetLabs.length ? { e, score, in: 'title', colorDist: avgDist } : { e, score, in: 'title' });
      continue;
    }

    let score = 0, best = 0, where: Found['in'] = 'words', ok = true;

    if (fields === 'why') {
      const whyOnly = (e.rationale ?? '').toLowerCase();
      for (const t of tokens) {
        const w = wordAt(whyOnly, t);
        if (!w) { ok = false; break; }
        score += w * 10 + 3;
      }
      where = 'why';
    } else if (fields === 'title') {
      const titleOnly = [e.title, e.label].filter(Boolean).join(' ').toLowerCase();
      for (const t of tokens) {
        const w = wordAt(titleOnly, t);
        if (w) { score += w * 10 + 4; continue; }
        const loose = t.length > 1 ? fuzzy(t, titleOnly) : null;
        if (!loose) { ok = false; break; }
        score += 4;
      }
      where = 'title';
      if (ok && titleOnly.startsWith(tokens[0])) score += 1;
    } else if (fields === 'content') {
      const contentOnly = [e.body, e.prompt].filter(Boolean).join(' ').toLowerCase();
      for (const t of tokens) {
        const w = wordAt(contentOnly, t);
        if (!w) { ok = false; break; }
        score += w * 10;
      }
      where = 'words';
    } else if (fields === 'url') {
      const urlOnly = (e.link ?? '').toLowerCase();
      for (const t of tokens) {
        const w = wordAt(urlOnly, t);
        if (!w) { ok = false; break; }
        score += w * 10;
      }
      where = 'words';
    } else {
      const title = displayTitle(e).toLowerCase();
      const why = [e.rationale, e.alternatives].filter(Boolean).join(' ').toLowerCase();
      const words = [e.body, e.link, e.label, e.tab, e.summary, e.ai?.seen, e.ai?.topic, ...(e.ai?.tags ?? []), ...(e.tags ?? [])].filter(Boolean).join(' ').toLowerCase();
      for (const t of tokens) {
        const inTitle = wordAt(title, t), inWhy = wordAt(why, t), inWords = wordAt(words, t);
        // A word's start beats anything inside a word, wherever it is; the reason and title lead other words.
        const s = Math.max(inTitle ? inTitle * 10 + 4 : 0, inWhy ? inWhy * 10 + 3 : 0, inWords ? inWords * 10 : 0);
        if (s) {
          score += s;
          const at: Found['in'] = s === inTitle * 10 + 4 ? 'title' : s === inWhy * 10 + 3 ? 'why' : 'words';
          if (s > best) { best = s; where = at; }
          continue;
        }
        const loose = t.length > 1 ? fuzzy(t, title) : null;
        if (!loose) { ok = false; break; }
        score += 4; if (!best) where = 'title';
      }
      if (ok && title.startsWith(tokens[0])) score += tokens.length;
    }

    if (ok) {
      const colorBoost = targetLabs.length ? ((COLOR_MATCH_THRESHOLD - avgDist) / COLOR_MATCH_THRESHOLD) * 4 : 0;
      const total = score / tokens.length + colorBoost;
      out.push(targetLabs.length ? { e, score: total, in: where, colorDist: avgDist } : { e, score: total, in: where });
    }
  }

  switch (sort) {
    case 'new':
      return out.sort((a, b) => (b.e.createdAt ?? '').localeCompare(a.e.createdAt ?? ''));
    case 'old':
      return out.sort((a, b) => (a.e.createdAt ?? '').localeCompare(b.e.createdAt ?? ''));
    case 'updated':
      return out.sort((a, b) => entryDateMs(b.e, true) - entryDateMs(a.e, true));
    case 'title':
      return out.sort((a, b) => displayTitle(a.e).localeCompare(displayTitle(b.e), undefined, { sensitivity: 'base' }));
    case 'random': {
      const seed = query.trim() || 'ghast';
      return out.sort((a, b) => fnv1a(`${seed}:${a.e.id}`) - fnv1a(`${seed}:${b.e.id}`));
    }
    default:
      return out.sort((a, b) => b.score - a.score || (a.e.createdAt < b.e.createdAt ? 1 : -1));
  }
}

export interface SearchCollection {
  name: string;
  count: number;
}

export interface SearchSuggestion {
  id: string;
  group: 'collections' | 'filters' | 'values';
  action: 'scope' | 'insert';
  label: string;
  detail: string;
  project?: string;
  insert?: string;
  keepOpen?: boolean;
  swatch?: string;
}

export interface SearchSuggestionsResult {
  replaceStart: number;
  replaceEnd: number;
  inValueMode: boolean;
  emptyMode: boolean;
  items: SearchSuggestion[];
}

const OP_VALUE_CATALOG: Record<string, readonly { value: string; detail: string }[]> = {
  what: [
    { value: 'image', detail: 'Pictures & images' },
    { value: 'video', detail: 'Films & videos' },
    { value: 'note', detail: 'Notes & text' },
    { value: 'link', detail: 'Saved links' },
    { value: 'quote', detail: 'Quotes' },
    { value: 'decision', detail: 'Decisions' },
    { value: 'all', detail: 'All items' },
  ],
  file: [
    { value: 'mp4', detail: 'MP4 video' },
    { value: 'png', detail: 'PNG image' },
    { value: 'webp', detail: 'WebP image' },
    { value: 'jpg', detail: 'JPEG image' },
    { value: 'gif', detail: 'Animated GIF' },
    { value: 'pdf', detail: 'PDF document' },
    { value: 'svg', detail: 'Vector SVG' },
    { value: 'mp3', detail: 'MP3 audio' },
  ],
  fields: [
    { value: 'why', detail: 'Notes only' },
    { value: 'title', detail: 'Titles only' },
    { value: 'content', detail: 'Body & prompts' },
    { value: 'url', detail: 'Links & URLs' },
    { value: 'all', detail: 'Every field' },
  ],
  sort: [
    { value: 'old', detail: 'Oldest first' },
    { value: 'new', detail: 'Newest first' },
    { value: 'random', detail: 'Shuffled order' },
    { value: 'title', detail: 'Alphabetical A–Z' },
    { value: 'updated', detail: 'Recently updated' },
    { value: 'relevance', detail: 'Best match' },
  ],
  status: [
    { value: 'chosen', detail: 'Chosen direction' },
    { value: 'exploring', detail: 'Still exploring' },
    { value: 'dropped', detail: 'Tried and dropped' },
  ],
  why: [
    { value: 'yes', detail: 'With notes' },
    { value: 'no', detail: 'No notes' },
  ],
};

const STARTER_FILTERS: readonly {
  id: string;
  opKey: string;
  repeatable?: boolean;
  label: string;
  insert: string;
  detail: string;
  keepOpen?: boolean;
}[] = [
  { id: 'f:what:image', opKey: 'what', label: 'what:image', insert: 'what:image ', detail: 'Pictures & images' },
  { id: 'f:channel', opKey: 'channel', repeatable: true, label: 'channel:…', insert: 'channel:', detail: 'Collection', keepOpen: true },
  { id: 'f:file', opKey: 'file', repeatable: true, label: 'file:…', insert: 'file:', detail: 'File extension', keepOpen: true },
  { id: 'f:after', opKey: 'after', label: 'after:…', insert: 'after:', detail: 'Saved after date', keepOpen: true },
  { id: 'f:before', opKey: 'before', label: 'before:…', insert: 'before:', detail: 'Saved before date', keepOpen: true },
  { id: 'f:fields:why', opKey: 'fields', label: 'fields:why', insert: 'fields:why ', detail: 'Search in notes' },
  { id: 'f:sort:old', opKey: 'sort', label: 'sort:old', insert: 'sort:old ', detail: 'Oldest first' },
];

function formatChannelValue(name: string): string {
  const clean = name.replace(/"/g, '').trim();
  return /\s/.test(clean) ? `"${clean}"` : clean;
}

function isoDateUtc(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dateSuggestions(op: 'after' | 'before', now: number): { value: string; detail: string }[] {
  const day = 864e5;
  const d = new Date(now);
  const yearStart = `${d.getUTCFullYear()}-01-01`;
  if (op === 'after') {
    return [
      { value: isoDateUtc(now - 7 * day), detail: 'Past 7 days' },
      { value: isoDateUtc(now - 30 * day), detail: 'Past 30 days' },
      { value: yearStart, detail: 'This year' },
    ];
  }
  return [
    { value: isoDateUtc(now), detail: 'Today' },
    { value: isoDateUtc(now - 7 * day), detail: 'A week ago' },
    { value: isoDateUtc(now - 30 * day), detail: '30 days ago' },
  ];
}

function extractActiveToken(query: string, cursor: number): { token: string; start: number; end: number } {
  const pos = Math.max(0, Math.min(cursor, query.length));
  let i = 0;
  while (i < query.length) {
    while (i < query.length && /\s/.test(query[i])) i++;
    if (i >= query.length) break;
    const start = i;
    let colon = i;
    while (colon < query.length && /[a-z]/i.test(query[colon])) colon++;
    if (colon > i && query[colon] === ':') {
      let j = colon + 1;
      if (j < query.length && (query[j] === '"' || query[j] === "'")) {
        const quote = query[j++];
        while (j < query.length && query[j] !== quote) j++;
        if (j < query.length && query[j] === quote) j++;
      } else {
        while (j < query.length && !/\s/.test(query[j])) j++;
      }
      if (start <= pos && pos <= j) return { token: query.slice(start, j), start, end: j };
      i = j;
      continue;
    }
    let j = start;
    if (query[j] === '"' || query[j] === "'") {
      const quote = query[j++];
      while (j < query.length && query[j] !== quote) j++;
      if (j < query.length && query[j] === quote) j++;
    } else {
      while (j < query.length && !/\s/.test(query[j])) j++;
    }
    if (start <= pos && pos <= j) return { token: query.slice(start, j), start, end: j };
    i = j;
  }
  return { token: '', start: pos, end: pos };
}

function usedOperatorKeys(query: string): Set<string> {
  const used = new Set<string>();
  for (const m of query.matchAll(/(?:^|\s)([a-z]+):/gi)) {
    const k = m[1].toLowerCase();
    if (k === 'order') used.add('sort');
    else if (k === 'field') used.add('fields');
    else if (k === 'ext') used.add('file');
    else if (k === 'in' || k === 'collection') used.add('channel');
    else if (k === 'colour') used.add('color');
    else used.add(k);
  }
  return used;
}

/**
 * Pure unified inline autocomplete for Ghast's search input:
 * - Empty input: matching collections (1-click scope) + starter search filters.
 * - After a space: compact unused search filters to chain cleanly.
 * - Inside `op:` / `op:val`: matching operator values, collection names, dates, or colour swatches.
 * - Typing a partial token: matching operator prefixes or matching collection names; returns empty for ordinary words.
 */
export function suggestSearchItems(
  query: string,
  cursor: number,
  collections: readonly SearchCollection[],
  opts: { activeProject?: string | null; now?: number } = {},
): SearchSuggestionsResult {
  const now = opts.now ?? Date.now();
  const { token, start, end } = extractActiveToken(query, cursor);

  // 1. Completely empty search input: show Collections + compact Search filters.
  if (!query.trim()) {
    const items: SearchSuggestion[] = [];
    for (const c of collections) {
      if (opts.activeProject && c.name === opts.activeProject) continue;
      items.push({
        id: `scope:${c.name}`,
        group: 'collections',
        action: 'scope',
        label: c.name,
        detail: `${c.count} item${c.count === 1 ? '' : 's'}`,
        project: c.name,
      });
      if (items.length >= 6) break;
    }
    for (const f of STARTER_FILTERS) {
      items.push({
        id: f.id,
        group: 'filters',
        action: 'insert',
        label: f.label,
        detail: f.detail,
        insert: f.insert,
        keepOpen: f.keepOpen,
      });
    }
    return { replaceStart: 0, replaceEnd: query.length, inValueMode: false, emptyMode: true, items };
  }

  // 2. Trailing space (empty active token after existing query): suggest remaining operators cleanly.
  if (!token) {
    const used = usedOperatorKeys(query);
    const items: SearchSuggestion[] = [];
    for (const f of STARTER_FILTERS) {
      if (!f.repeatable && used.has(f.opKey)) continue;
      items.push({
        id: f.id,
        group: 'filters',
        action: 'insert',
        label: f.label,
        detail: f.detail,
        insert: f.insert,
        keepOpen: f.keepOpen,
      });
    }
    return { replaceStart: start, replaceEnd: end, inValueMode: false, emptyMode: true, items };
  }

  // 3. Operator value mode (`op:` or `op:partial`).
  const colonMatch = /^([a-z]+):(.*)$/i.exec(token);
  if (colonMatch) {
    const rawOp = colonMatch[1].toLowerCase();
    const rawVal = colonMatch[2];
    if (!KNOWN_OPS.has(rawOp)) {
      return { replaceStart: start, replaceEnd: end, inValueMode: false, emptyMode: false, items: [] };
    }
    const valQuery = rawVal.replace(/^["']|["']$/g, '').trim().toLowerCase();
    const canonicalOp =
      rawOp === 'ext' ? 'file'
        : rawOp === 'field' ? 'fields'
          : rawOp === 'order' ? 'sort'
            : rawOp === 'colour' ? 'color'
              : rawOp;

    if (canonicalOp === 'channel' || canonicalOp === 'in' || canonicalOp === 'collection') {
      const prefix = `${rawOp}:`;
      const matched = collections
        .filter(c => !valQuery || c.name.toLowerCase().includes(valQuery))
        .sort((a, b) => {
          const as = a.name.toLowerCase().startsWith(valQuery) ? 0 : 1;
          const bs = b.name.toLowerCase().startsWith(valQuery) ? 0 : 1;
          return as - bs || b.count - a.count || a.name.localeCompare(b.name);
        })
        .slice(0, 8);
      if (
        matched.length === 1 &&
        valQuery &&
        matched[0].name.toLowerCase() === valQuery &&
        token.toLowerCase() === `${prefix}${formatChannelValue(matched[0].name)}`.toLowerCase()
      ) {
        return { replaceStart: start, replaceEnd: end, inValueMode: true, emptyMode: false, items: [] };
      }
      const items: SearchSuggestion[] = matched.map(c => {
        const formatted = `${prefix}${formatChannelValue(c.name)}`;
        return {
          id: `val:${prefix}${c.name}`,
          group: 'values',
          action: 'insert',
          label: formatted,
          detail: `${c.count} item${c.count === 1 ? '' : 's'}`,
          insert: `${formatted} `,
        };
      });
      return { replaceStart: start, replaceEnd: end, inValueMode: true, emptyMode: false, items };
    }

    if (canonicalOp === 'color') {
      const prefix = `${rawOp}:`;
      const matched = FIND_COLORS.filter(sw =>
        !valQuery || sw.name.toLowerCase().includes(valQuery) || sw.hex.toLowerCase().includes(valQuery),
      );
      if (matched.length === 1 && valQuery && (matched[0].name.toLowerCase() === valQuery || matched[0].hex.toLowerCase() === valQuery)) {
        return { replaceStart: start, replaceEnd: end, inValueMode: true, emptyMode: false, items: [] };
      }
      const items: SearchSuggestion[] = matched.slice(0, 8).map(sw => ({
        id: `val:color:${sw.hex}`,
        group: 'values',
        action: 'insert',
        label: `${prefix}${sw.name.toLowerCase()}`,
        detail: `${sw.name} · ${sw.hex.toUpperCase()}`,
        insert: `${prefix}${sw.name.toLowerCase()} `,
        swatch: sw.hex,
      }));
      return { replaceStart: start, replaceEnd: end, inValueMode: true, emptyMode: false, items };
    }

    if (canonicalOp === 'after' || canonicalOp === 'before') {
      const prefix = `${canonicalOp}:`;
      const presets = dateSuggestions(canonicalOp, now).filter(p =>
        !valQuery || p.value.startsWith(valQuery) || p.detail.toLowerCase().includes(valQuery),
      );
      if (valQuery && /^\d{4}-\d{2}-\d{2}$/.test(valQuery)) {
        return { replaceStart: start, replaceEnd: end, inValueMode: true, emptyMode: false, items: [] };
      }
      const items: SearchSuggestion[] = presets.map(p => ({
        id: `val:${prefix}${p.value}`,
        group: 'values',
        action: 'insert',
        label: `${prefix}${p.value}`,
        detail: p.detail,
        insert: `${prefix}${p.value} `,
      }));
      return { replaceStart: start, replaceEnd: end, inValueMode: true, emptyMode: false, items };
    }

    const list = OP_VALUE_CATALOG[canonicalOp] ?? [];
    const prefix = `${rawOp}:`;
    const matched = list.filter(v =>
      !valQuery || v.value.startsWith(valQuery) || v.detail.toLowerCase().includes(valQuery),
    );
    if (matched.length === 1 && valQuery && matched[0].value === valQuery) {
      return { replaceStart: start, replaceEnd: end, inValueMode: true, emptyMode: false, items: [] };
    }
    const items: SearchSuggestion[] = matched.map(v => ({
      id: `val:${prefix}${v.value}`,
      group: 'values',
      action: 'insert',
      label: `${prefix}${v.value}`,
      detail: v.detail,
      insert: `${prefix}${v.value} `,
    }));
    return { replaceStart: start, replaceEnd: end, inValueMode: true, emptyMode: false, items };
  }

  // 4. Partial token without colon: match operator prefixes (w, wh, ch, fi, af, be, so, st, co) + matching collections.
  const low = token.toLowerCase();
  const items: SearchSuggestion[] = [];

  for (const op of SEARCH_OPERATORS) {
    const name = op.token.slice(0, -1);
    if (name.startsWith(low)) {
      items.push({
        id: `op:${op.token}`,
        group: 'filters',
        action: 'insert',
        label: op.token,
        detail: op.description,
        insert: op.insert,
        keepOpen: true,
      });
    }
  }

  const matchedCollections = collections
    .filter(c => {
      const cn = c.name.toLowerCase();
      if (cn.startsWith(low)) return true;
      if (low.length < 2) return false;
      return cn.split(/[\s/_-]+/).some(w => w.startsWith(low));
    })
    .sort((a, b) => {
      const as = a.name.toLowerCase().startsWith(low) ? 0 : 1;
      const bs = b.name.toLowerCase().startsWith(low) ? 0 : 1;
      return as - bs || b.count - a.count || a.name.localeCompare(b.name);
    })
    .slice(0, 4);

  for (const c of matchedCollections) {
    const formatted = `channel:${formatChannelValue(c.name)}`;
    items.push({
      id: `col:${c.name}`,
      group: 'collections',
      action: 'insert',
      label: formatted,
      detail: `${c.count} item${c.count === 1 ? '' : 's'}`,
      insert: `${formatted} `,
    });
  }

  return { replaceStart: start, replaceEnd: end, inValueMode: false, emptyMode: false, items };
}

/** Replaces the active token slice in `query` with a selected suggestion and returns the next query + caret position. */
export function applySearchSuggestion(
  query: string,
  res: Pick<SearchSuggestionsResult, 'replaceStart' | 'replaceEnd'>,
  item: Pick<SearchSuggestion, 'insert'>,
): { nextQuery: string; nextCursor: number } {
  const ins = item.insert ?? '';
  const before = query.slice(0, res.replaceStart);
  let after = query.slice(res.replaceEnd);
  if (ins.endsWith(' ') && after.startsWith(' ')) after = after.slice(1);
  const nextQuery = `${before}${ins}${after}`;
  const nextCursor = before.length + ins.length;
  return { nextQuery, nextCursor };
}

