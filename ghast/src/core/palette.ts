// The command palette's matching: one field that reaches every project,
// room, block, view and action. Pure, so it can be tested: what the window
// does with a chosen item lives in the renderer.

import { Entry, displayTitle } from './types';

export type ItemKind = 'project' | 'room' | 'block' | 'view' | 'action';

export interface PaletteItem {
  /** Stable across sessions, so it can be remembered as recent: "project:Umbrella", "do:capture". */
  id: string;
  kind: ItemKind;
  title: string;
  /** Said quietly beside the title: a count, a project, a date. */
  sub?: string;
  /** The person's own words on a block. Set in the serif, searched as plain text. */
  why?: string;
  /** Other words that should find it ("dark" finds the theme switch). */
  words?: string;
  /** A shortcut, shown at the right. */
  hint?: string;
}

export interface Hit<T extends PaletteItem = PaletteItem> {
  item: T;
  score: number;
  /** Indices into the title that matched, for underlining. */
  at: number[];
}

export interface Section<T extends PaletteItem = PaletteItem> { label: string; hits: Hit<T>[] }

const lower = (s: string) => s.toLowerCase();
const isBreak = (c: string | undefined) => c === undefined || /[\s\-_/.:·,()“”"'’]/.test(c);

/**
 * How well `q` sits in `text`, as letters in order. Letters at the start of
 * a word and letters that follow each other count for more; gaps cost.
 * Null when it is not there, or only there as scattered letters.
 */
export function fuzzy(q: string, text: string): { score: number; at: number[] } | null {
  const a = lower(q), b = lower(text).slice(0, 160);
  const n = a.length, m = b.length;
  if (!n) return { score: 0, at: [] };
  if (n > m) return null;
  // The plain case first: it is there as typed. Earlier and on a word start is better.
  const whole = b.indexOf(a);
  if (whole >= 0) {
    let best = whole;
    for (let i = whole; i >= 0; i = b.indexOf(a, i + 1)) if (isBreak(b[i - 1])) { best = i; break; }
    const start = isBreak(b[best - 1]);
    return { score: n * 10 + (start ? 16 : 0) + (best === 0 ? 8 : 0) + (n === m ? 12 : 0) - Math.min(best, 12) * 0.25, at: range(best, n) };
  }
  // Letters in order: cheap to rule out, so most items never reach the table below.
  for (let i = 0, j = 0; i < n; i++, j++) { j = b.indexOf(a[i], j); if (j < 0) return null; }
  const t = b.slice(0, 80), w = t.length;
  // best[i][j]: the best score with a[i] placed on t[j], and where a[i-1] sat to get it.
  const NEG = -1e9;
  const best: number[][] = [], from: number[][] = [];
  for (let i = 0; i < n; i++) {
    best.push(new Array(w).fill(NEG)); from.push(new Array(w).fill(-1));
    for (let j = i; j < w; j++) {
      if (a[i] !== t[j]) continue;
      const own = 1 + (isBreak(t[j - 1]) ? 8 : 0);
      if (i === 0) { best[i][j] = own - Math.min(j, 6) * 0.3; continue; }
      for (let k = i - 1; k < j; k++) {
        if (best[i - 1][k] === NEG) continue;
        const s = best[i - 1][k] + own + (k === j - 1 ? 6 : -Math.min(j - k - 1, 3));
        if (s > best[i][j]) { best[i][j] = s; from[i][j] = k; }
      }
    }
  }
  let end = -1;
  for (let j = 0; j < w; j++) if (best[n - 1][j] > NEG && (end < 0 || best[n - 1][j] > best[n - 1][end])) end = j;
  if (end < 0) return null;
  const score = best[n - 1][end];
  // Scattered letters are not a match: on average each must have earned its place.
  if (score < n * 3.4) return null;
  const at: number[] = [];
  for (let i = n - 1, j = end; i >= 0; j = from[i][j], i--) at.unshift(j);
  // Letters in order rank under the word as typed, anywhere: "pop" finds popup, and lollipop, before presentation.
  return { score: Math.min(score, n * 8), at };
}

const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);

/** Every word of the query has to be found: in the title as letters in order, or whole in the other words. */
export function match<T extends PaletteItem>(item: T, query: string): Hit<T> | null {
  const tokens = lower(query).split(/\s+/).filter(Boolean);
  if (!tokens.length) return { item, score: 0, at: [] };
  // The whole query against the title first, so "look back" beats two loose words.
  const all = tokens.length > 1 ? fuzzy(tokens.join(' '), item.title) : null;
  if (all) return { item, score: all.score + 6, at: all.at };
  const rest = lower([item.words, item.why, item.sub].filter(Boolean).join(' '));
  let score = 0; const at = new Set<number>();
  for (const t of tokens) {
    const f = fuzzy(t, item.title);
    if (f) { score += f.score; f.at.forEach(i => at.add(i)); continue; }
    const i = rest.indexOf(t);
    if (i < 0 || t.length < 2) return null;
    score += t.length * 4 + (isBreak(rest[i - 1]) ? 6 : 0);
  }
  return { item, score: score / Math.sqrt(tokens.length), at: [...at].sort((x, y) => x - y) };
}

const ORDER: ItemKind[] = ['project', 'room', 'view', 'action', 'block'];
const LABEL: Record<ItemKind, string> = { project: 'Collections', room: 'Shared', view: 'Go to', action: 'Do', block: 'Items' };
/** Places come before things: a project called "Type" outranks forty blocks that mention type. */
const WEIGHT: Record<ItemKind, number> = { project: 8, room: 7, view: 6, action: 5, block: 0 };
const LIMIT: Record<ItemKind, number> = { project: 5, room: 5, view: 6, action: 6, block: 8 };

/**
 * What the palette shows. With nothing typed: what was used lately, then
 * where one can go and what one can do, blocks left out. With something
 * typed: the best of each kind, the kind holding the best match first.
 */
export function search<T extends PaletteItem>(items: T[], query: string, recent: string[] = []): Section<T>[] {
  const q = query.trim();
  if (!q) {
    const by = new Map(items.map(i => [i.id, i]));
    const seen = new Set<string>();
    const lately = recent.map(id => by.get(id)).filter((i): i is T => !!i).slice(0, 5);
    lately.forEach(i => seen.add(i.id));
    const out: Section<T>[] = lately.length ? [{ label: 'Recent', hits: lately.map(blank) }] : [];
    for (const kind of ORDER) {
      if (kind === 'block') continue;
      const list = items.filter(i => i.kind === kind && !seen.has(i.id)).slice(0, kind === 'action' ? 7 : LIMIT[kind]);
      if (list.length) out.push({ label: LABEL[kind], hits: list.map(blank) });
    }
    return out;
  }
  const lately = new Map(recent.map((id, i) => [id, i]));
  const groups = new Map<ItemKind, Hit<T>[]>();
  for (const item of items) {
    const hit = match(item, q);
    if (!hit) continue;
    hit.score += WEIGHT[item.kind] + (lately.has(item.id) ? Math.max(1, 6 - lately.get(item.id)!) : 0);
    if (!groups.has(item.kind)) groups.set(item.kind, []);
    groups.get(item.kind)!.push(hit);
  }
  const out: { kind: ItemKind; hits: Hit<T>[] }[] = [];
  for (const [kind, hits] of groups) out.push({ kind, hits: hits.sort((a, b) => b.score - a.score).slice(0, LIMIT[kind]) });
  out.sort((a, b) => b.hits[0].score - a.hits[0].score || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  return out.map(g => ({ label: LABEL[g.kind], hits: g.hits }));
}

const blank = <T extends PaletteItem>(item: T): Hit<T> => ({ item, score: 0, at: [] });

/** The rows in the order the arrow keys walk them. */
export const flatten = <T extends PaletteItem>(sections: Section<T>[]): Hit<T>[] => sections.flatMap(s => s.hits);

/** Moves the cursor, wrapping at both ends. */
export function step(index: number, by: number, count: number): number {
  if (count <= 0) return 0;
  return ((index + by) % count + count) % count;
}

/** Most recent first, no repeats, never more than `max`. */
export function remember(recent: string[], id: string, max = 8): string[] {
  return [id, ...recent.filter(x => x !== id)].slice(0, max);
}

/** Whether the matched letters are one unbroken run (what was typed, found as it was typed): only then is it bolded. */
export const oneRun = (at: number[]): boolean => at.length > 0 && at.every((p, i) => i === 0 || p === at[i - 1] + 1);

/** The title cut into matched and unmatched runs, for underlining what was typed. */
export function runs(title: string, at: number[]): { text: string; on: boolean }[] {
  if (!at.length) return [{ text: title, on: false }];
  const on = new Set(at);
  const out: { text: string; on: boolean }[] = [];
  for (let i = 0; i < title.length; i++) {
    const hit = on.has(i), last = out[out.length - 1];
    if (last && last.on === hit) last.text += title[i]; else out.push({ text: title[i], on: hit });
  }
  return out;
}

/** A line that reads as a question rather than a name: Ask goes first. */
export function looksLikeQuestion(query: string): boolean {
  const q = query.trim().toLowerCase();
  if (q.startsWith('?')) return true;
  if (q.endsWith('?')) return true;
  return /^(where|when|why|how|what|which|who|show|find|did|everything|anything|all)\b.+\s/.test(q) && q.split(/\s+/).length >= 3;
}

// MARK: Blocks

/**
 * A block as the matcher reads it: its title to match letters in, the person's why, and every other word it can
 * be found by. The palette and the search field beside it both read blocks through this, so they agree.
 */
export function blockItem(e: Entry): PaletteItem & { entry: Entry } {
  return {
    id: 'block:' + e.id, kind: 'block', title: displayTitle(e), why: e.rationale.trim() || undefined, entry: e,
    words: [e.project, e.tab, e.body.slice(0, 400), e.alternatives, e.label, e.link, e.prompt, e.sourceApp, e.windowTitle, e.ai?.seen, e.ai?.visibleText, ...(e.ai?.tags ?? []), ...(e.tags ?? [])].filter(Boolean).join(' '),
  };
}

/**
 * The search field's answer: the blocks the palette's matcher would find for these words, best first.
 * Unlike the palette it has the whole page, so nothing is cut off at eight.
 */
export function findBlocks(entries: Entry[], query: string): Entry[] {
  const q = query.trim();
  if (!q) return entries;
  const hits: Hit<PaletteItem & { entry: Entry }>[] = [];
  for (const e of entries) { const h = match(blockItem(e), q); if (h) hits.push(h); }
  return hits.sort((a, b) => b.score - a.score).map(h => h.item.entry);
}
