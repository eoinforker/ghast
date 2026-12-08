// The themes map: every group as a cluster on one surface you can pan
// and zoom, with faint threads between groups that share meaning. Ghast
// lays it out once; anything you drag stays where you put it.

import { answer, planFor, root, summary } from './ask';
import { Rect, hits } from './select';
import { words } from './sense';
import { Entry, ThemeBoard } from './types';

export const CELL = { w: 208, gap: 16, caption: 34, words: 150, head: 64, between: 170 };

export interface Placed { id: string; x: number; y: number; w: number; h: number }
export interface Cluster { id: string; title: string; note?: string; x: number; y: number; w: number; h: number; pinned: boolean; items: Placed[]; /** From the top of the group down to its first picture. */ head: number }

/** The room a group's note takes above its pictures: up to four lines of the serif, none when there is no note. */
export function noteRoom(note: string | undefined, width: number): number {
  const t = (note ?? '').trim();
  if (!t) return 0;
  const perLine = Math.max(24, Math.floor(width / 7.2));
  const lines = t.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
  return Math.min(4, lines) * 20 + 16;
}
export interface MapLayout { clusters: Cluster[]; x: number; y: number; width: number; height: number }

/**
 * Where everything sits. Each group is a small pile laid out like a
 * moodboard: columns of one width, every picture at its own proportions,
 * each going into whichever column is shortest. Groups you pinned keep
 * their place; the rest are shelved around them.
 */
export function layoutMap(board: ThemeBoard, ratioOf: (id: string) => number | undefined = () => undefined): MapLayout {
  const piles = board.groups.map(g => {
    const cols = Math.min(5, Math.max(2, Math.ceil(Math.sqrt(g.ids.length * 0.9))));
    const tops = new Array(cols).fill(0);
    const items = g.ids.map(id => {
      const r = ratioOf(id);
      const h = Math.round(r ? CELL.w / Math.min(Math.max(r, 0.62), 2.4) : CELL.words) + CELL.caption;
      const c = tops.indexOf(Math.min(...tops));
      const at = { id, x: c * (CELL.w + CELL.gap), y: tops[c], w: CELL.w, h };
      tops[c] += h + CELL.gap;
      return at;
    });
    const w = cols * CELL.w + (cols - 1) * CELL.gap, head = CELL.head + noteRoom(g.note, w);
    return { g, items, w, head, h: head + Math.max(120, ...tops) };
  });
  const area = piles.reduce((a, s) => a + (s.w + CELL.between) * (s.h + CELL.between), 0);
  const wrap = Math.max(1400, Math.sqrt(area * 2.7));
  let x = 0, y = 0, rowH = 0;
  const clusters: Cluster[] = piles.map(({ g, items, w, h, head }) => {
    let cx: number, cy: number;
    if (g.x !== undefined && g.y !== undefined) { cx = g.x; cy = g.y; }
    else {
      if (x > 0 && x + w > wrap) { x = 0; y += rowH + CELL.between; rowH = 0; }
      cx = x; cy = y; x += w + CELL.between; rowH = Math.max(rowH, h);
    }
    return { id: g.id, title: g.title, note: g.note, x: cx, y: cy, w, h, pinned: g.x !== undefined, head, items: items.map(it => ({ ...it, x: cx + it.x, y: cy + head + it.y })) };
  });
  const x0 = Math.min(0, ...clusters.map(c => c.x)), y0 = Math.min(0, ...clusters.map(c => c.y));
  const x1 = Math.max(1, ...clusters.map(c => c.x + c.w)), y1 = Math.max(1, ...clusters.map(c => c.y + c.h));
  return { clusters, x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** The cluster a point belongs to: the one it's inside, else the nearest centre. */
export function nearestCluster(clusters: Cluster[], x: number, y: number): Cluster | null {
  let best: Cluster | null = null, bestD = Infinity;
  for (const c of clusters) {
    const dx = Math.max(c.x - x, 0, x - (c.x + c.w)), dy = Math.max(c.y - y, 0, y - (c.y + c.h));
    const d = Math.hypot(dx, dy);
    if (d < bestD) { best = c; bestD = d; }
  }
  return best;
}

export interface ThemeLink { a: string; b: string; strength: number; shared: string[] }

/** Threads between groups whose titles, notes and reasons use the same words. At most two per group, strongest first. */
export function themeLinks(board: ThemeBoard, entries: Entry[]): ThemeLink[] {
  const byID = new Map(entries.map(e => [e.id, e]));
  const bag = board.groups.map(g => {
    const count = new Map<string, number>();
    const add = (t: string, weight: number) => { for (const w of new Set(words(t))) count.set(w, (count.get(w) ?? 0) + weight); };
    add(`${g.title} ${g.note ?? ''}`, 2);
    for (const id of g.ids) { const e = byID.get(id); if (e) add(`${e.title} ${e.rationale} ${e.alternatives} ${e.kind === 'text' || e.kind === 'note' || e.kind === 'decision' ? e.body : ''}`, 1); }
    return { id: g.id, count };
  });
  const all: ThemeLink[] = [];
  for (let i = 0; i < bag.length; i++) for (let j = i + 1; j < bag.length; j++) {
    const shared: [string, number][] = [];
    for (const [w, n] of bag[i].count) { const m = bag[j].count.get(w); if (m) shared.push([w, Math.min(n, m)]); }
    const strength = shared.reduce((a, s) => a + s[1], 0);
    if (shared.length >= 2) all.push({ a: bag[i].id, b: bag[j].id, strength, shared: shared.sort((p, q) => q[1] - p[1]).slice(0, 4).map(s => s[0]) });
  }
  all.sort((p, q) => q.strength - p.strength);
  const used = new Map<string, number>(), out: ThemeLink[] = [];
  for (const l of all) {
    if ((used.get(l.a) ?? 0) >= 2 || (used.get(l.b) ?? 0) >= 2) continue;
    used.set(l.a, (used.get(l.a) ?? 0) + 1); used.set(l.b, (used.get(l.b) ?? 0) + 1); out.push(l);
  }
  return out;
}

/** Moves several captures into one group, in the order given. Each leaves the group it was in. */
export function moveCards(board: ThemeBoard, ids: string[], toGroup: string): ThemeBoard {
  if (!board.groups.some(g => g.id === toGroup)) return board;
  const moving = new Set(ids);
  // A capture taken out of a group by hand is not offered back to it.
  const groups = board.groups.map(g => {
    if (g.id === toGroup) return { ...g, ids: [...g.ids.filter(x => !moving.has(x)), ...ids.filter((x, i) => ids.indexOf(x) === i)], skipped: g.skipped?.filter(x => !moving.has(x)) };
    const left = g.ids.filter(x => moving.has(x));
    return left.length ? { ...g, ids: g.ids.filter(x => !moving.has(x)), skipped: [...new Set([...(g.skipped ?? []), ...left])] } : g;
  });
  return { ...board, groups, touched: true };
}

/** Turns an offer down: those captures are not offered to that group again. */
export function skipOffer(board: ThemeBoard, groupID: string, ids: string[]): ThemeBoard {
  return { ...board, touched: true, groups: board.groups.map(g => g.id === groupID ? { ...g, skipped: [...new Set([...(g.skipped ?? []), ...ids])] } : g) };
}

const UNNAMED = /^(unsorted|new group)$/i;
const saidBy = (e: Entry) => `${e.title} ${e.rationale} ${e.alternatives} ${e.label ?? ''} ${e.kind === 'text' || e.kind === 'note' || e.kind === 'decision' ? e.body : ''}`;

/**
 * Captures that might fit a group better than the one they are in: they
 * use the words of its name or its note, the more so if several of its
 * captures use them too. Read from titles and the designer's own words only. An offer is
 * only ever an offer: nothing moves until it is taken, and one turned
 * down is not made again. A capture is offered to one group at most.
 */
export function offers(board: ThemeBoard, entries: Entry[], limit = 6): Map<string, string[]> {
  const byID = new Map(entries.map(e => [e.id, e]));
  const rootsOf = (t: string) => new Set(words(t).map(root));
  const mine = new Map<string, Set<string>>();
  const home = new Map<string, string>();
  for (const g of board.groups) for (const id of g.ids) { const e = byID.get(id); if (e) { mine.set(id, rootsOf(saidBy(e))); home.set(id, g.id); } }
  const groups = board.groups.map(g => {
    const named = !UNNAMED.test(g.title.trim());
    const title = named ? rootsOf(g.title) : new Set<string>(), note = rootsOf(g.note ?? '');
    const held = new Map<string, number>();
    for (const id of g.ids) for (const r of mine.get(id) ?? []) held.set(r, (held.get(r) ?? 0) + 1);
    return { g, named, title, note, held, skipped: new Set(g.skipped ?? []) };
  });
  // How well one capture's words sit in a group. Its own words are left out of the count when it is already there.
  const fit = (id: string, at: typeof groups[number]): number => {
    const inside = home.get(id) === at.g.id, others = at.g.ids.length - (inside ? 1 : 0);
    let score = 0, shared = 0;
    for (const r of mine.get(id) ?? []) {
      if (at.title.has(r)) score += 3; else if (at.note.has(r)) score += 2;
      const n = (at.held.get(r) ?? 0) - (inside ? 1 : 0);
      if (n >= 2) shared += n / others;
    }
    // Words shared with the pile only back up a name or a note that already fits: on their own they offer nothing.
    return score ? score + Math.min(3, shared * 2) : 0;
  };
  const best = new Map<string, { group: string; score: number }>();
  for (const [id, from] of home) {
    const here = groups.find(x => x.g.id === from)!, base = here.named ? fit(id, here) : 0;
    for (const at of groups) {
      if (at.g.id === from || !at.named || at.skipped.has(id)) continue;
      const score = fit(id, at);
      if (score >= 3 && score >= base + 2 && score > (best.get(id)?.score ?? 0)) best.set(id, { group: at.g.id, score });
    }
  }
  const out = new Map<string, string[]>();
  for (const [id, b] of [...best].sort((p, q) => q[1].score - p[1].score)) { const l = out.get(b.group) ?? []; if (l.length < limit) { l.push(id); out.set(b.group, l); } }
  return out;
}

/** The captures a box drawn on the map takes in. */
export const boxed = (layout: MapLayout, box: { x: number; y: number; w: number; h: number }): string[] =>
  hits(layout.clusters.flatMap(c => c.items.map((it): Rect => ({ id: it.id, x: it.x, y: it.y, w: it.w, h: it.h - CELL.caption }))), box);

/** The whole map drawn small, to fit a panel: the scale, and where the map's corner goes so it sits in the middle. */
export function overview(layout: MapLayout, width: number, height: number, pad = 8): { k: number; x: number; y: number } {
  const k = Math.min((width - pad * 2) / Math.max(1, layout.width), (height - pad * 2) / Math.max(1, layout.height));
  return { k, x: (width - layout.width * k) / 2 - layout.x * k, y: (height - layout.height * k) / 2 - layout.y * k };
}

/** Where a set of captures sits on the map: the box round them, or null when none of them is there. */
export function boundsOf(layout: MapLayout, ids: string[]): { x: number; y: number; w: number; h: number } | null {
  const want = new Set(ids);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of layout.clusters) for (const it of c.items) if (want.has(it.id)) { x0 = Math.min(x0, it.x); y0 = Math.min(y0, it.y); x1 = Math.max(x1, it.x + it.w); y1 = Math.max(y1, it.y + it.h); }
  return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** The map, steered by a question: which captures on it answer, which only sit near an answer, and how that was found. */
export interface Steer {
  question: string;
  /** A name for the answer as a group. */
  label: string;
  /** Captures on the map that answer, best first. */
  ids: string[];
  /** Captures that only sit near an answer: shown quieter, never gathered. */
  near: string[];
  /** Two plain lines, as Ask says them: what came back, and how it was found. */
  found: string; how: string;
}

/**
 * Steers a project's map by a question, with Ask's own matcher and nothing
 * else: the question is read on this computer and set against titles, whys
 * and the groups' names. Nothing on the map moves; this only says which
 * captures to light. Captures that aren't on the map are left out.
 */
export function steer(question: string, board: ThemeBoard, entries: Entry[], project: string, now?: number): Steer {
  const q = question.trim(), onMap = new Set(board.groups.flatMap(g => g.ids));
  const a = answer(q, entries.filter(e => onMap.has(e.id)), project, planFor(q, now), { boards: { [project]: board }, now, limit: 400 });
  const said = summary(a);
  return {
    question: q, label: a.plan.label || q,
    ids: a.hits.filter(h => h.because !== 'near').map(h => h.id), near: a.hits.filter(h => h.because === 'near').map(h => h.id),
    found: said.found, how: said.how,
  };
}

/** Gathers what a question found into a group of its own, named for the question and carrying it as its note. Each capture leaves the group it was in. */
export function gather(board: ThemeBoard, s: Steer, id: string): ThemeBoard {
  if (!s.ids.length) return board;
  const title = s.label.length > 48 ? s.label.slice(0, 46).trimEnd() + '…' : s.label;
  return moveCards({ ...board, groups: [...board.groups, { id, title, ids: [], note: s.question }] }, s.ids, id);
}
