// Making sense of an archive without doing the designer's thinking for
// them: how one thing evolved (threads), the shape of the process
// (days, chapters), suggested themes, and what recurs across projects.
// Nothing here needs an AI key.

import { ThemeBoard, ThemeGroup, byTime } from './types';
import { Entry, displayTitle, hasWhy, isAutomatic, isKeyMoment, own } from './types';
import { parseFigmaLink } from './detect';

// MARK: Threads — how one thing evolved

export interface Thread {
  id: string;
  title: string;
  project: string;
  /** Oldest first. */
  entries: Entry[];
  /** Why these belong together, in plain words. */
  basis: 'Same Figma frame' | 'Same page' | 'Same file' | 'Same name' | 'Same window';
}

const VERSION_TAIL = /[\s\-_]+(v\d+(\.\d+)?|\d{1,3}|[a-e]|final|draft|new|old|alt|copy|option\s+\w+|take\s+\d+|round\s+\d+|rev\s*\d+)$/i;
const GENERIC = new Set(['capture', 'screenshot', 'snapshot', 'untitled', 'image', 'frame', 'screen shot', 'screen recording']);

/** "Website v3: one-click download" → "website". The thing, without its version or its story. */
export function stem(title: string): string | null {
  let s = title.trim();
  if (!s) return null;
  const cut = s.search(/\s*[:·—–|]\s+|\s+-\s+|\?\s/);
  const hadSeparator = cut > 0;
  if (hadSeparator) s = s.slice(0, cut);
  s = s.replace(/\.[a-z0-9]{2,5}$/i, '').toLowerCase().trim();
  let hadVersion = false;
  for (let i = 0; i < 3 && VERSION_TAIL.test(s); i++) { s = s.replace(VERSION_TAIL, '').trim(); hadVersion = true; }
  s = s.replace(/[@]\dx$/, '').replace(/\s+/g, ' ').trim();
  if (s.length < 3 || GENERIC.has(s)) return null;
  // A plain sentence isn't a name. Only a title that names its thing
  // ("Nudge · as a pill", "Slider B") joins a thread by name.
  if (!hadSeparator && !hadVersion) return null;
  if (s.split(' ').length > 4) return null;
  return s;
}

/** "hero-v2@2x.png" → "hero". */
export function fileStem(name: string): string {
  let s = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/@\dx$/, '').toLowerCase().trim();
  for (let i = 0; i < 3 && VERSION_TAIL.test(s); i++) s = s.replace(VERSION_TAIL, '').trim();
  return s.replace(/[\s\-_]+$/, '');
}

function normalURL(link: string): string | null {
  try {
    const u = new URL(link);
    return (u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/$/, '')).toLowerCase();
  } catch { return null; }
}

type Basis = Thread['basis'];

function keysOf(e: Entry): { key: string; basis: Basis }[] {
  const keys: { key: string; basis: Basis }[] = [];
  const figma = e.link ? parseFigmaLink(e.link) : null;
  if (figma?.nodeID) keys.push({ key: `figma:${figma.fileKey}:${figma.nodeID}`, basis: 'Same Figma frame' });
  else if (e.link && !figma && e.kind === 'link') {
    const u = normalURL(e.link);
    if (u) keys.push({ key: `url:${u}`, basis: 'Same page' });
  }
  if (e.sourcePath) {
    const base = e.sourcePath.replace(/\\/g, '/').split('/').pop() ?? '';
    const s = fileStem(base); // a file name always names its thing
    const dir = e.sourcePath.replace(/\\/g, '/').split('/').slice(0, -1).join('/');
    if (s) keys.push({ key: `file:${dir}/${s}`, basis: 'Same file' });
  }
  const named = e.title.trim() || e.label?.trim() || '';
  const s = named ? stem(named) : null;
  if (s) keys.push({ key: `name:${s}`, basis: 'Same name' });
  if (e.label && e.label.trim() !== named) {
    const l = stem(e.label);
    if (l) keys.push({ key: `name:${l}`, basis: 'Same name' });
  }
  if (e.kind === 'snapshot' && e.windowTitle) keys.push({ key: `window:${e.sourceApp ?? ''}:${e.windowTitle.toLowerCase()}`, basis: 'Same window' });
  return keys;
}

const BASIS_RANK: Basis[] = ['Same Figma frame', 'Same page', 'Same file', 'Same name', 'Same window'];

/** Groups a project's captures into threads: versions of the same thing over time. */
export function threads(entries: Entry[]): Thread[] {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  const union = (a: string, b: string) => { parent.set(find(a), find(b)); };
  const keyOwner = new Map<string, string>();
  const basisOf = new Map<string, Basis>();
  const stemOf = new Map<string, string>();

  for (const e of entries) {
    parent.set(e.id, e.id);
    for (const { key, basis } of keysOf(e)) {
      const scoped = `${e.project}|${key}`;
      const owner = keyOwner.get(scoped);
      if (owner) {
        union(e.id, owner);
        const root = find(e.id);
        const prev = basisOf.get(root);
        if (!prev || BASIS_RANK.indexOf(basis) < BASIS_RANK.indexOf(prev)) basisOf.set(root, basis);
      } else keyOwner.set(scoped, e.id);
      if (key.startsWith('name:')) stemOf.set(e.id, key.slice(5));
    }
  }

  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    const r = find(e.id);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(e);
  }

  const out: Thread[] = [];
  for (const [root, list] of groups) {
    if (list.length < 2) continue;
    list.sort(byTime);
    // A union can move the root; the basis may sit under an older one.
    let basis: Basis | undefined;
    for (const [k, b] of basisOf) if (find(k) === root && (!basis || BASIS_RANK.indexOf(b) < BASIS_RANK.indexOf(basis))) basis = b;
    const named = list.map(e => stemOf.get(e.id)).find(Boolean);
    const title = named ? named.replace(/^\w/, c => c.toUpperCase()) : displayTitle(list[list.length - 1]);
    out.push({ id: list[0].id, title, project: list[0].project, entries: list, basis: basis ?? 'Same name' });
  }
  return out.sort((a, b) => b.entries.length - a.entries.length || (a.entries[0].createdAt < b.entries[0].createdAt ? -1 : 1));
}

export function threadOf(all: Thread[], id: string): Thread | null {
  return all.find(t => t.entries.some(e => e.id === id)) ?? null;
}

// MARK: The shape of the process

export interface Day { key: string; date: Date; entries: Entry[] }

export function localDayKey(isoDate: string): string {
  const d = new Date(isoDate);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function days(entries: Entry[]): Day[] {
  const map = new Map<string, Entry[]>();
  for (const e of [...entries].sort(byTime)) {
    const k = localDayKey(e.createdAt);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(e);
  }
  return [...map].map(([key, list]) => ({ key, date: new Date(key + 'T00:00:00'), entries: list }));
}

export interface Chapter {
  id: string;
  /** The stretch's dominant theme, or its dates when it has none. */
  title: string;
  /** The designer's own words from the moment that leads it; never written by Ghast. */
  lead?: Entry;
  from: string; to: string;
  entries: Entry[];
  keyMoments: Entry[];
  themes: string[];
}

export const themeOf = (e: Entry) => e.tab?.trim() || e.ai?.topic?.trim() || '';

/**
 * Sequential chunks of the process. A new chapter starts after a break of
 * two days, or when the work settles on a different theme for a while.
 */
export function chapters(entries: Entry[]): Chapter[] {
  const sorted = [...entries].sort(byTime);
  const out: Entry[][] = [];
  let cur: Entry[] = [];
  let curTheme = '';
  let run = 0; let runTheme = '';
  for (const e of sorted) {
    const prev = cur[cur.length - 1];
    const gap = prev ? Date.parse(e.createdAt) - Date.parse(prev.createdAt) : 0;
    const th = themeOf(e);
    if (th && th === runTheme) run++; else if (th) { runTheme = th; run = 1; }
    const themeShift = cur.length >= 6 && run >= 3 && runTheme !== curTheme && curTheme !== '';
    if (prev && (gap > 2 * 86400_000 || themeShift)) {
      // The run that announced the shift belongs to the new chapter.
      let moved: Entry[] = [];
      if (themeShift && gap <= 2 * 86400_000) {
        while (cur.length && themeOf(cur[cur.length - 1]) === runTheme && moved.length < run - 1) moved.unshift(cur.pop()!);
      }
      if (cur.length) out.push(cur);
      cur = moved; curTheme = themeShift ? runTheme : '';
    }
    cur.push(e);
    if (!curTheme) curTheme = dominant(cur.map(themeOf));
  }
  if (cur.length) out.push(cur);

  return out.map((list, i) => {
    const themes = ranked(list.map(themeOf));
    const keyMoments = list.filter(isKeyMoment);
    const lead = list.find(e => e.pivot) ?? list.find(e => e.kind === 'decision') ?? keyMoments[0];
    return {
      id: `ch${i}-${list[0].id}`, title: themes[0] ?? '', lead,
      from: list[0].createdAt, to: list[list.length - 1].createdAt,
      entries: list, keyMoments, themes,
    };
  });
}

function ranked(values: string[]): string[] {
  const n = new Map<string, number>();
  for (const v of values) if (v) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(x => x[0]);
}
const dominant = (values: string[]) => ranked(values)[0] ?? '';

export type Zoom = 0 | 1 | 2 | 3;

/** What shows at a zoom level: everything, or only what carries the story. */
export function visibleAt(entries: Entry[], zoom: Zoom, showAutomatic: boolean): Entry[] {
  if (zoom === 0) return showAutomatic ? entries : entries.filter(e => !isAutomatic(e) || e.favorite);
  return entries.filter(isKeyMoment);
}

// MARK: Themes — a first arrangement, then the designer's

/** A starting arrangement by the themes already on the captures. The designer takes it from there. */
export function suggestBoard(entries: Entry[]): ThemeBoard {
  const groups = new Map<string, string[]>();
  for (const e of [...entries].sort(byTime)) {
    if (isAutomatic(e)) continue;
    const key = themeOf(e) || 'Unsorted';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e.id);
  }
  const list: ThemeGroup[] = [...groups].map(([title, ids]) => ({ id: slug(title), title, ids }));
  list.sort((a, b) => (a.title === 'Unsorted' ? 1 : 0) - (b.title === 'Unsorted' ? 1 : 0));
  return { groups: list };
}

/** Keeps the designer's arrangement and files anything new where it's suggested to go. */
export function reconcileBoard(board: ThemeBoard | undefined, entries: Entry[]): ThemeBoard {
  const savedGroups = Array.isArray(board?.groups) ? board.groups : [];
  if (!board || !savedGroups.length) return suggestBoard(entries);
  const live = new Map(entries.map(e => [e.id, e]));
  const placed = new Set<string>();
  const groups = savedGroups.map(g => {
    const ids = (g.ids ?? []).filter(id => live.has(id) && !placed.has(id));
    ids.forEach(id => placed.add(id));
    return { ...g, ids };
  });
  for (const e of entries) {
    if (placed.has(e.id) || isAutomatic(e)) continue;
    const want = themeOf(e) || 'Unsorted';
    let g = groups.find(g => g.title.toLowerCase() === want.toLowerCase());
    if (!g) { g = { id: slug(want) + '-' + groups.length, title: want, ids: [] }; groups.push(g); }
    g.ids.push(e.id);
  }
  return { ...board, groups };
}

export function moveCard(board: ThemeBoard, id: string, toGroup: string, before?: string): ThemeBoard {
  const groups = (board.groups ?? []).map(g => ({ ...g, ids: (g.ids ?? []).filter(x => x !== id) }));
  const g = groups.find(g => g.id === toGroup);
  if (!g) return board;
  const at = before ? g.ids.indexOf(before) : -1;
  if (at >= 0) g.ids.splice(at, 0, id); else g.ids.push(id);
  return { groups, touched: true };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'group';

// MARK: Throughlines — across every project

export interface ProjectStat {
  name: string; count: number; keyMoments: number; decisions: number; whys: number;
  from?: string; to?: string; themes: string[]; cover?: Entry;
  /** Captures per week, oldest first, over the whole archive's span. */
  weeks: number[];
}

export interface Throughline {
  /** A word or theme the designer keeps coming back to. */
  term: string;
  kind: 'theme' | 'word';
  projects: string[];
  entries: Entry[];
}

// Words that carry no subject. The first set is grammar: articles, pronouns, auxiliaries, prepositions,
// conjunctions, contractions. It is used wherever words are compared (related blocks, the map, Ask).
const GRAMMAR = `a about above across after again against all almost alone along already also although always am among an and
another any anybody anyone anything anywhere are aren't around as at away back be became because become becomes been before
behind being below beside besides between beyond both but by can can't cannot could couldn't did didn't do does doesn't doing
don don't done down during each either else enough even ever every everybody everyone everything everywhere few for from further
had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself him himself his how however i i'd i'll
i'm i've if in indeed instead into is isn't it it'd it'll it's its itself just least less let let's like many may maybe me might
mine more most much must mustn't my myself neither never no nobody none nor not nothing now nowhere of off often on once one only
onto or other others otherwise ought our ours ourselves out over own per perhaps pls quite rather really s same shall shan't she
she'd she'll she's should shouldn't since so some somebody somehow someone something sometimes somewhere still such t than that
that's the their theirs them themselves then there there's therefore these they they'd they'll they're they've this those though
three through throughout thus to together too toward towards two under until unless up upon us very via vs w was wasn't we we'd
we'll we're we've were weren't what what's whatever when whenever where wherever whether which while who who's whoever whom whose
why will with within without won't would wouldn't yes yet you you'd you'll you're you've your yours yourself yourselves`;
// The second set is filler: verbs and nouns so general that sharing them says nothing about the work.
const GENERAL = `back bit feel feels felt first get go going got keep keeps kind kinda last line look looks lot made make need needs new
next old saw see sort stays thing things time use used using want wants way went`;
export const STOP = new Set(`${GRAMMAR} ${GENERAL}`.split(/\s+/).filter(Boolean));
// The third is only for throughlines, where a word is put forward as something the person keeps coming back to. A word
// that reports speech or names nothing (said, asked, name, tried, think) is common to all writing, so it is never one.
// Ask keeps these: "how is pricing told" is a fair thing to ask for.
export const FILLER = new Set(`actually added adding ask asked asking basically call called calls came come comes coming day days
ended end ends find finds found gave gets getting give given gives goes gone guess happen happened happens kept know known knows
later looked looking lots mean means meant name named names needed part parts pretty probably put puts said say saying says second
seem seemed seems seen set sets show showed shown shows start started starts stay stuff take taken takes tell tells think thinking
thinks thought times told took tried tries try trying turn turned turns uses wanted ways whole wrote today yesterday tomorrow week
weeks month months year years okay still done note notes idea ideas version versions change changed changes update updated`.split(/\s+/).filter(Boolean));

export function words(text: string): string[] {
  return (text.toLowerCase().replace(/’/g, "'").match(/[a-z][a-z'-]{2,}/g) ?? []).map(w => w.replace(/'s$/, '')).filter(w => !STOP.has(w) && w.length > 3);
}

/** The most weeks a lane is drawn for: ten years. */
export const MAX_LANE_WEEKS = 522;

export function projectStats(entries: Entry[], names: string[], now = Date.now()): { stats: ProjectStat[]; start: number; weekCount: number } {
  const WEEK = 7 * 86400_000;
  // One stray date (a file stamped 1970, a clock set to 2999) must not stretch the lanes over centuries:
  // nothing is later than now, and the span is the last ten years at most.
  let start = Infinity, end = -Infinity;
  for (const e of entries) { const t = Date.parse(e.createdAt); if (Number.isFinite(t)) { if (t < start) start = t; if (t > end) end = t; } }
  if (!Number.isFinite(start)) start = end = now;
  end = Math.min(end, Math.max(now, start));
  start = Math.max(start, end - MAX_LANE_WEEKS * WEEK + 1);
  const weekCount = Math.max(1, Math.min(MAX_LANE_WEEKS, Math.ceil((end - start + 1) / WEEK)));
  const stats = names.map(name => {
    const list = entries.filter(e => e.project === name).sort(byTime);
    const weeks = new Array(weekCount).fill(0);
    for (const e of list) { const t = Date.parse(e.createdAt); if (Number.isFinite(t)) weeks[Math.max(0, Math.min(weekCount - 1, Math.floor((t - start) / WEEK)))]++; }
    const cover = [...list].reverse().find(e => e.imageFile && (e.pivot || e.favorite)) ?? [...list].reverse().find(e => e.imageFile && !isAutomatic(e)) ?? list.find(e => e.imageFile);
    return {
      name, count: list.length, keyMoments: list.filter(isKeyMoment).length,
      decisions: list.filter(e => e.kind === 'decision' || e.pivot).length,
      whys: list.filter(hasWhy).length,
      from: list[0]?.createdAt, to: list[list.length - 1]?.createdAt,
      themes: ranked(list.map(themeOf)).slice(0, 6), cover, weeks,
    };
  });
  return { stats, start, weekCount };
}

/**
 * What recurs across projects: themes filed under the same name, and
 * words the designer keeps using in their own reasons. Only the
 * designer's words are read, never what Ghast saw, and never the words
 * that carry no subject (should, said, asked, name: see STOP).
 */
export function throughlines(all: Entry[]): Throughline[] {
  const entries = own(all); // the shipped examples are not the person's work, and say nothing about what they come back to
  const byTerm = new Map<string, { kind: 'theme' | 'word'; entries: Map<string, Entry> }>();
  const add = (term: string, kind: 'theme' | 'word', e: Entry) => {
    const k = `${kind}:${term}`;
    if (!byTerm.has(k)) byTerm.set(k, { kind, entries: new Map() });
    byTerm.get(k)!.entries.set(e.id, e);
  };
  for (const e of entries) {
    const th = themeOf(e);
    if (th) add(th.toLowerCase(), 'theme', e);
    for (const tag of e.tags ?? []) add(tag.toLowerCase(), 'theme', e);
    const mine = [e.title, e.rationale, e.alternatives, e.kind === 'text' ? '' : e.body].join(' ');
    for (const w of new Set(words(mine))) if (!FILLER.has(w)) add(w, 'word', e);
  }
  const out: Throughline[] = [];
  for (const [k, v] of byTerm) {
    const list = [...v.entries.values()].sort(byTime);
    const projects = [...new Set(list.map(e => e.project))];
    if (projects.length < 2) continue;
    if (v.kind === 'word' && list.length < 3) continue;
    out.push({ term: k.slice(k.indexOf(':') + 1), kind: v.kind, projects, entries: list });
  }
  const score = (t: Throughline) => t.projects.length * 100 + (t.kind === 'theme' ? 40 : 0) + Math.min(t.entries.length, 39);
  return out.sort((a, b) => score(b) - score(a)).slice(0, 24);
}

// MARK: Related — what sits near a capture

const said = (e: Entry) => [e.title, e.rationale, e.alternatives, e.body, e.prompt, e.label, e.ai?.seen].filter(Boolean).join(' ');

/**
 * The captures nearest to one, by what can honestly be compared without
 * a model: another version of the same thing, the same theme, the same
 * words in your titles and reasons, the same day. Looks across projects,
 * because the interesting neighbour is often in an older one.
 */
export function related(entries: Entry[], id: string, limit = 8): Entry[] {
  const me = entries.find(e => e.id === id);
  if (!me) return [];
  const mine = new Set(words(said(me)));
  const myStem = stem(me.title || ''), myTheme = themeOf(me).toLowerCase(), myDay = localDayKey(me.createdAt);
  const scored: { e: Entry; score: number }[] = [];
  for (const e of entries) {
    if (e.id === id) continue;
    let score = 0;
    if (myStem && e.project === me.project && stem(e.title || '') === myStem) score += 6;
    if (myTheme && themeOf(e).toLowerCase() === myTheme) score += e.project === me.project ? 2 : 3;
    let shared = 0;
    for (const w of new Set(words(said(e)))) if (mine.has(w)) shared++;
    score += Math.min(shared, 5) * 1.5;
    if (score && e.project === me.project && localDayKey(e.createdAt) === myDay) score += 1;
    if (isAutomatic(e)) score -= 2;
    if (score >= 2) scored.push({ e, score });
  }
  return scored.sort((a, b) => b.score - a.score || (a.e.createdAt < b.e.createdAt ? 1 : -1)).slice(0, limit).map(x => x.e);
}

/**
 * What the block page shows under Related: what `related` finds first, and, while there is room, the rest of the same
 * project in a plain order of nearness: the same theme, then the same direction, then the nearest in time. So Related
 * is never empty while the project holds anything else; the closest matches still come first. Automatic captures last.
 */
export function relatedOrNear(entries: Entry[], id: string, limit = 12): Entry[] {
  const me = entries.find(e => e.id === id);
  if (!me) return [];
  const out = related(entries, id, limit);
  if (out.length >= limit) return out;
  const seen = new Set([id, ...out.map(e => e.id)]);
  const at = Date.parse(me.createdAt) || 0, theme = themeOf(me).toLowerCase();
  const rest = entries.filter(e => !seen.has(e.id) && e.project === me.project);
  const rank = (e: Entry) => (isAutomatic(e) ? 8 : 0) + (theme && themeOf(e).toLowerCase() === theme ? 0 : me.direction && e.direction === me.direction ? 1 : 2);
  rest.sort((a, b) => rank(a) - rank(b) || Math.abs((Date.parse(a.createdAt) || 0) - at) - Math.abs((Date.parse(b.createdAt) || 0) - at));
  return [...out, ...rest.slice(0, limit - out.length)];
}
