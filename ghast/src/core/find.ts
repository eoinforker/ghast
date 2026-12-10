// Search, as a page of results (GAPS-APP gap 20, Are.na's search): every capture whose title, reason or other words
// hold the query, ranked so a word that starts with what was typed comes first ("pop" finds popup before
// presentation), then a word that holds it, then the title's letters in order. Pure, so it can be tested.

import { fuzzy } from './palette';
import { Entry, displayTitle, isImageFile, isVideoFile } from './types';

export type FindKind = 'picture' | 'film' | 'note' | 'link' | 'decision';
export const FIND_KINDS: { id: FindKind; name: string }[] = [
  { id: 'picture', name: 'Pictures' }, { id: 'film', name: 'Films' }, { id: 'note', name: 'Notes' }, { id: 'link', name: 'Links' }, { id: 'decision', name: 'Decisions' },
];
export type FindWhen = 'any' | 'week' | 'month' | 'year';
export const FIND_WHEN: { id: FindWhen; name: string; days: number }[] = [
  { id: 'any', name: 'Any time', days: 0 }, { id: 'week', name: 'Past week', days: 7 }, { id: 'month', name: 'Past month', days: 31 }, { id: 'year', name: 'Past year', days: 366 },
];

export const COLOR_MATCH_THRESHOLD = 34;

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

export type FindWhy = 'any' | 'yes' | 'no';
export interface FindFilters {
  kind?: FindKind | null; project?: string | null;
  /** Backwards-compatible boolean (`true` means with a why) or explicit `'any' | 'yes' | 'no'`. */
  why?: boolean | FindWhy;
  deadEnd?: boolean;
  source?: string | null;
  when?: FindWhen;
  color?: string | null;
}
export interface Found {
  e: Entry; score: number;
  /** Where the best of it was found: the title, the person's reason, or other words. */
  in: 'title' | 'why' | 'words';
  /** Closest perceptual CIE Lab ΔE76 distance when filtering by colour. */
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

/** Deterministic plain-language phrases turned into filters ("no why", "last week", "dead ends", "from are.na"). */
export function parseFindQuery(raw: string): { query: string; filters: Partial<FindFilters> } {
  let q = raw.trim();
  const filters: Partial<FindFilters> = {};
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = q.match(re);
    if (!m) return;
    fn(m);
    q = q.replace(re, ' ').replace(/\s+/g, ' ').trim();
  };
  take(/\b(?:waiting for a why|no why yet|no why|without a why)\b/i, () => { filters.why = 'no'; });
  take(/\b(?:with a why|has a? ?why)\b/i, () => { filters.why = 'yes'; });
  take(/\b(?:dead ends?|abandoned)\b/i, () => { filters.deadEnd = true; });
  take(/\b(?:past|last|this) week\b/i, () => { filters.when = 'week'; });
  take(/\b(?:past|last|this) month\b/i, () => { filters.when = 'month'; });
  take(/\b(?:past|last|this) year\b/i, () => { filters.when = 'year'; });
  take(/\bfrom (are\.na|youtube|vimeo|tiktok|figma|pinterest|instagram|cosmos|savee|dribbble|behance|substack|bluesky|reddit|tumblr|threads|github|spotify|soundcloud|x)\b/i, m => { filters.source = m[1].toLowerCase(); });
  return { query: q, filters };
}

/** Splits a sentence into plain and matched runs so matched words can be marked inside the serif why. */
export function highlightParts(text: string, query: string): { text: string; hit: boolean }[] {
  const { query: cleaned } = parseFindQuery(query);
  const tokens = cleaned.toLowerCase().split(/\s+/).filter(t => t.length >= 2);
  if (!text || !tokens.length) return [{ text, hit: false }];
  const escaped = tokens.sort((a, b) => b.length - a.length).map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  return text.split(re).filter(Boolean).map(part => ({ text: part, hit: tokens.some(t => part.toLowerCase() === t) }));
}

/** How well a word sits in a text: 3 at the start of a word, 1 inside one, 0 not there. And where. */
function wordAt(text: string, t: string): number {
  let inside = 0;
  for (let i = text.indexOf(t); i >= 0; i = text.indexOf(t, i + 1)) { if (isBreak(text[i - 1])) return 3; inside = 1; }
  return inside;
}

const whyModeOf = (w?: boolean | FindWhy): FindWhy => w === true ? 'yes' : w === false || !w ? 'any' : w;

/**
 * The captures that hold every word of the query, best first. A word found at the start of a word in the title or
 * reason counts most, then inside a word, then the title's letters in order (never the reason's: scattered letters in
 * a sentence find everything). Ties go to the newer capture.
 */
export function findEntries(entries: Entry[], query: string, f: FindFilters = {}, now = Date.now()): Found[] {
  const parsed = parseFindQuery(query);
  const targetRgb = f.color ? parseHex(f.color) : null;
  const targetLab = targetRgb ? rgbToLab(targetRgb) : null;
  const eff: FindFilters = {
    kind: f.kind ?? parsed.filters.kind ?? null,
    project: f.project ?? null,
    why: whyModeOf(f.why) !== 'any' ? f.why : parsed.filters.why,
    deadEnd: f.deadEnd ?? parsed.filters.deadEnd ?? false,
    source: f.source ?? parsed.filters.source ?? null,
    when: (f.when && f.when !== 'any') ? f.when : (parsed.filters.when ?? 'any'),
    color: targetRgb ? f.color!.trim() : null,
  };
  const whyMode = whyModeOf(eff.why);
  const tokens = parsed.query.toLowerCase().split(/\s+/).filter(Boolean);
  const hasFilter = !!(eff.kind || whyMode !== 'any' || eff.deadEnd || eff.source || (eff.when && eff.when !== 'any') || targetLab);
  if (!tokens.length && !hasFilter) return [];
  const days = FIND_WHEN.find(w => w.id === (eff.when ?? 'any'))?.days ?? 0, since = days ? now - days * 864e5 : 0;
  const out: Found[] = [];
  for (const e of entries) {
    if (eff.project && e.project !== eff.project) continue;
    if (whyMode === 'yes' && !e.rationale?.trim()) continue;
    if (whyMode === 'no' && e.rationale?.trim()) continue;
    if (eff.deadEnd && e.closes?.how !== 'abandoned' && !/\b(dead end|dropped|ruled out|abandoned)\b/i.test(`${e.rationale} ${e.alternatives}`)) continue;
    if (eff.kind && kindOfEntry(e) !== eff.kind) continue;
    if (eff.source) {
      const src = `${e.sourceApp ?? ''} ${e.embed?.provider ?? ''} ${e.link ?? ''} ${e.arena ? 'are.na' : ''}`.toLowerCase();
      if (!src.includes(eff.source)) continue;
    }
    if (since && (Date.parse(e.createdAt) || 0) < since) continue;
    let minDist = Infinity;
    if (targetLab) {
      if (!e.colours?.length) continue;
      for (const c of e.colours) {
        const rgb = parseHex(c);
        if (!rgb) continue;
        const [l, a, b] = rgbToLab(rgb);
        const d = Math.hypot(targetLab[0] - l, targetLab[1] - a, targetLab[2] - b);
        if (d < minDist) minDist = d;
      }
      if (minDist > COLOR_MATCH_THRESHOLD) continue;
    }
    if (!tokens.length) {
      const score = targetLab ? 10 + (COLOR_MATCH_THRESHOLD - minDist) : 10;
      out.push(targetLab ? { e, score, in: 'title', colorDist: minDist } : { e, score, in: 'title' });
      continue;
    }
    const title = displayTitle(e).toLowerCase(), why = [e.rationale, e.alternatives].filter(Boolean).join(' ').toLowerCase();
    const words = [e.body, e.link, e.label, e.tab, e.summary, e.ai?.seen, e.ai?.topic, ...(e.ai?.tags ?? []), ...(e.tags ?? [])].filter(Boolean).join(' ').toLowerCase();
    let score = 0, best = 0, where: Found['in'] = 'words', ok = true;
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
    if (ok) {
      const colorBoost = targetLab ? ((COLOR_MATCH_THRESHOLD - minDist) / COLOR_MATCH_THRESHOLD) * 4 : 0;
      const total = score / tokens.length + (title.startsWith(tokens[0]) ? 1 : 0) + colorBoost;
      out.push(targetLab ? { e, score: total, in: where, colorDist: minDist } : { e, score: total, in: where });
    }
  }
  return out.sort((a, b) => b.score - a.score || (a.e.createdAt < b.e.createdAt ? 1 : -1));
}
