// Topography for the whole archive: projects, rooms, explicit [[mentions]] / links, and recurring
// threads laid out as one calm, deterministic constellation. Pure, so the Garden view and tests agree.

import { outgoingMentions } from './links';
import { Room } from './rooms';
import { throughlines } from './sense';
import { Entry, GrowthStage, displayTitle, isAutomatic } from './types';

export type GardenFilter = 'all' | 'seed' | 'growing' | 'evergreen' | 'notes' | 'connected';
export type EdgeKind = 'link' | 'room' | 'thread';

export interface GardenNode {
  id: string;
  entry: Entry;
  title: string;
  project: string;
  stage?: GrowthStage;
  why: string;
  imageFile?: string;
  x: number;
  y: number;
  degree: number;
  rooms: string[];
  patterns: string[];
}

export interface GardenEdge {
  from: string;
  to: string;
  kind: EdgeKind;
  label?: string;
}

export interface GardenCluster {
  project: string;
  x: number;
  y: number;
  count: number;
}

export interface GardenPattern {
  term: string;
  count: number;
  ids: string[];
}

export interface GardenCounts {
  total: number;
  seeds: number;
  growing: number;
  evergreen: number;
  notes: number;
  connected: number;
}

export interface GardenGraph {
  width: number;
  height: number;
  nodes: GardenNode[];
  edges: GardenEdge[];
  clusters: GardenCluster[];
  patterns: GardenPattern[];
  counts: GardenCounts;
}

const WIDTH = 1200;
const HEIGHT = 540;
const MAX_NODES = 42;
const STOP = new Set([
  'about', 'after', 'again', 'against', 'almost', 'alone', 'along', 'already', 'also', 'always', 'another',
  'around', 'back', 'because', 'been', 'before', 'behind', 'being', 'between', 'both', 'came', 'come', 'could',
  'does', 'done', 'down', 'each', 'even', 'ever', 'every', 'feel', 'felt', 'first', 'found', 'from', 'give',
  'goes', 'going', 'good', 'great', 'have', 'here', 'house', 'instead', 'into', 'just', 'keep', 'keeps', 'kept',
  'know', 'last', 'later', 'left', 'less', 'like', 'little', 'long', 'look', 'looks', 'made', 'make', 'makes',
  'many', 'might', 'more', 'most', 'much', 'must', 'need', 'never', 'next', 'none', 'nothing', 'once', 'only',
  'onto', 'open', 'other', 'over', 'part', 'people', 'place', 'project', 'really', 'right', 'said', 'same',
  'says', 'seem', 'seen', 'should', 'show', 'since', 'small', 'some', 'something', 'still', 'such', 'take',
  'than', 'that', 'their', 'them', 'then', 'there', 'these', 'they', 'thing', 'things', 'think', 'this',
  'those', 'three', 'through', 'time', 'took', 'under', 'until', 'used', 'using', 'very', 'want', 'well',
  'were', 'what', 'when', 'where', 'which', 'while', 'whole', 'will', 'with', 'without', 'work', 'works',
  'would', 'write', 'your',
]);

function wordsOf(e: Entry): string[] {
  const src = `${e.title} ${e.rationale} ${e.tags.join(' ')}`.toLowerCase();
  const seen = new Set<string>();
  for (const w of src.match(/[a-z]{4,}/g) ?? []) {
    if (!STOP.has(w)) seen.add(w);
  }
  return [...seen];
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/**
 * Builds the Library-wide Garden topography from all non-automatic blocks and rooms.
 * Explicit links/mentions form the strongest edges; shared rooms and recurring concepts weave the rest.
 */
export function buildGarden(
  entries: Entry[],
  rooms: Room[],
  opts: { filter?: GardenFilter; query?: string; pattern?: string | null; focusTended?: boolean; maxNodes?: number } = {},
): GardenGraph {
  const pool = entries.filter(e => !isAutomatic(e));
  const byId = new Map(pool.map(e => [e.id, e]));

  // Map rooms per block.
  const roomsByBlock = new Map<string, string[]>();
  for (const r of rooms) {
    for (const id of r.ids) {
      if (!byId.has(id)) continue;
      const list = roomsByBlock.get(id) ?? [];
      if (!list.includes(r.title)) list.push(r.title);
      roomsByBlock.set(id, list);
    }
  }

  // Recurring patterns across the archive (using throughlines + shared distinctive words).
  const tl = throughlines(pool);
  const patternMap = new Map<string, Set<string>>();
  for (const t of tl.slice(0, 14)) {
    const ids = new Set<string>();
    for (const e of t.entries) if (byId.has(e.id)) ids.add(e.id);
    if (ids.size >= 2) patternMap.set(t.term, ids);
  }
  // If an archive has only 1 project (e.g. a brand-new garden or Glasshouse alone), surface recurring words inside it too.
  if (patternMap.size < 6) {
    const wordHits = new Map<string, Set<string>>();
    for (const e of pool) {
      for (const w of wordsOf(e)) {
        const s = wordHits.get(w) ?? new Set<string>();
        s.add(e.id);
        wordHits.set(w, s);
      }
    }
    const ranked = [...wordHits.entries()]
      .filter(([w, s]) => s.size >= 2 && !patternMap.has(w))
      .sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))
      .slice(0, 10 - patternMap.size);
    for (const [w, s] of ranked) patternMap.set(w, s);
  }

  const patterns: GardenPattern[] = [...patternMap.entries()]
    .map(([term, set]) => ({ term, count: set.size, ids: [...set] }))
    .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term))
    .slice(0, 12);

  const patternsByBlock = new Map<string, string[]>();
  for (const p of patterns) {
    for (const id of p.ids) {
      const list = patternsByBlock.get(id) ?? [];
      list.push(p.term);
      patternsByBlock.set(id, list);
    }
  }

  // Build deduplicated undirected edges with priority: link > room > thread.
  const edgeMap = new Map<string, GardenEdge>();
  const addEdge = (a: string, b: string, kind: EdgeKind, label?: string) => {
    if (a === b || !byId.has(a) || !byId.has(b)) return;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    const prev = edgeMap.get(key);
    const rank: Record<EdgeKind, number> = { link: 3, room: 2, thread: 1 };
    if (!prev || rank[kind] > rank[prev.kind]) edgeMap.set(key, { from: a < b ? a : b, to: a < b ? b : a, kind, label });
  };

  // 1) Explicit links & [[mentions]]
  for (const e of pool) {
    for (const target of outgoingMentions(e, pool)) addEdge(e.id, target.id, 'link');
  }
  // 2) Shared rooms (chain adjacent blocks in each room so large rooms stay clean instead of O(n^2) hairballs)
  for (const r of rooms) {
    const valid = r.ids.filter(id => byId.has(id));
    for (let i = 0; i < valid.length - 1; i++) addEdge(valid[i], valid[i + 1], 'room', r.title);
    if (valid.length >= 3) addEdge(valid[0], valid[valid.length - 1], 'room', r.title);
  }
  // 3) Shared recurring concepts (connect top few occurrences cleanly)
  for (const p of patterns.slice(0, 8)) {
    const ids = p.ids.slice(0, 6);
    for (let i = 0; i < ids.length - 1; i++) addEdge(ids[i], ids[i + 1], 'thread', p.term);
  }

  // Degree count across full pool for filtering & hub ranking.
  const degAll = new Map<string, number>();
  const direct = new Set<string>();
  for (const ed of edgeMap.values()) {
    degAll.set(ed.from, (degAll.get(ed.from) ?? 0) + 1);
    degAll.set(ed.to, (degAll.get(ed.to) ?? 0) + 1);
    if (ed.kind === 'link' || ed.kind === 'room') {
      direct.add(ed.from);
      direct.add(ed.to);
    }
  }

  const counts: GardenCounts = {
    total: pool.length,
    seeds: pool.filter(e => e.stage === 'seed').length,
    growing: pool.filter(e => e.stage === 'growing').length,
    evergreen: pool.filter(e => e.stage === 'evergreen').length,
    notes: pool.filter(e => e.kind === 'note' || e.kind === 'text' || e.kind === 'decision').length,
    connected: pool.filter(e => (degAll.get(e.id) ?? 0) > 0).length,
  };

  // Apply filter, pattern, and query.
  const filter = opts.filter ?? 'all';
  const q = (opts.query ?? '').trim().toLowerCase();
  const pat = opts.pattern ? opts.pattern.toLowerCase() : null;

  let kept = pool.filter(e => {
    if (filter === 'seed' && e.stage !== 'seed') return false;
    if (filter === 'growing' && e.stage !== 'growing') return false;
    if (filter === 'evergreen' && e.stage !== 'evergreen') return false;
    if (filter === 'notes' && e.kind !== 'note' && e.kind !== 'text' && e.kind !== 'decision') return false;
    if (filter === 'connected' && (degAll.get(e.id) ?? 0) === 0) return false;
    if (pat && !(patternsByBlock.get(e.id) ?? []).some(t => t.toLowerCase() === pat)) return false;
    if (q) {
      const hay = `${displayTitle(e)} ${e.rationale} ${e.body} ${e.project} ${(roomsByBlock.get(e.id) ?? []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (opts.focusTended && filter === 'all' && !q && !pat) {
    const tended = kept.filter(e => e.stage || direct.has(e.id));
    if (tended.length >= 2) kept = tended;
  }

  // Prioritize directly connected, staged, and reasoned items when capping for visual calm.
  kept.sort((a, b) => {
    const score = (e: Entry) => (direct.has(e.id) ? 8 : 0) + (degAll.get(e.id) ?? 0) * 3 + (e.stage ? 4 : 0) + (e.rationale.trim() ? 2 : 0);
    return score(b) - score(a) || (b.createdAt > a.createdAt ? 1 : -1);
  });
  kept = kept.slice(0, opts.maxNodes ?? MAX_NODES);
  const keptIds = new Set(kept.map(e => e.id));

  const edges = [...edgeMap.values()].filter(ed => keptIds.has(ed.from) && keptIds.has(ed.to));
  const deg = new Map<string, number>();
  for (const ed of edges) {
    deg.set(ed.from, (deg.get(ed.from) ?? 0) + 1);
    deg.set(ed.to, (deg.get(ed.to) ?? 0) + 1);
  }

  // Deterministic cluster centers per project, with golden-angle spiral inside each cluster (zero overlap).
  const byProj = new Map<string, Entry[]>();
  for (const e of kept) {
    const list = byProj.get(e.project) ?? [];
    list.push(e);
    byProj.set(e.project, list);
  }
  const projList = [...byProj.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const clusters: GardenCluster[] = [];
  const nodes: GardenNode[] = [];
  const cx = WIDTH / 2, cy = HEIGHT / 2;
  const golden = Math.PI * (3 - Math.sqrt(5));

  projList.forEach(([project, items], pIdx) => {
    let gx = cx, gy = cy;
    if (projList.length === 2) {
      gx = pIdx === 0 ? WIDTH * 0.32 : WIDTH * 0.68;
      gy = cy;
    } else if (projList.length > 2) {
      const angle = (pIdx / projList.length) * Math.PI * 2 - Math.PI / 2;
      const rx = WIDTH * 0.31, ry = HEIGHT * 0.28;
      gx = cx + Math.cos(angle) * rx;
      gy = cy + Math.sin(angle) * ry;
    }
    clusters.push({ project, x: Math.round(gx), y: Math.round(gy), count: items.length });

    // Place highest-degree nodes closest to their cluster hub.
    const ordered = [...items].sort((a, b) => (deg.get(b.id) ?? 0) - (deg.get(a.id) ?? 0) || hashStr(a.id) - hashStr(b.id));
    const spread = projList.length === 1 ? 68 : Math.max(44, 62 - projList.length * 3);
    ordered.forEach((entry, idx) => {
      const r = idx === 0 && projList.length > 1 ? 0 : Math.sqrt(idx + 0.65) * spread;
      const theta = idx * golden + (hashStr(project) % 100) * 0.01;
      const x = Math.max(92, Math.min(WIDTH - 92, gx + Math.cos(theta) * r * (projList.length === 1 ? 1.32 : 1.05)));
      const y = Math.max(76, Math.min(HEIGHT - 76, gy + Math.sin(theta) * r * 0.88));
      nodes.push({
        id: entry.id,
        entry,
        title: displayTitle(entry),
        project: entry.project,
        stage: entry.stage,
        why: entry.rationale.trim(),
        imageFile: entry.imageFile,
        x: Math.round(x),
        y: Math.round(y),
        degree: deg.get(entry.id) ?? 0,
        rooms: roomsByBlock.get(entry.id) ?? [],
        patterns: patternsByBlock.get(entry.id) ?? [],
      });
    });
  });

  const box = (n: GardenNode) => (n.imageFile ? { w: 118, h: 118 } : { w: 220, h: 116 });
  const repel = (passes: number) => {
    for (let pass = 0; pass < passes; pass++) {
      let moved = false;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i], b = nodes[j];
          const ba = box(a), bb = box(b);
          const minX = (ba.w + bb.w) / 2;
          const minY = (ba.h + bb.h) / 2;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const ox = minX - Math.abs(dx);
          const oy = minY - Math.abs(dy);
          if (ox > 0 && oy > 0) {
            moved = true;
            if (ox < oy) {
              const sx = dx === 0 ? (i % 2 ? 1 : -1) : Math.sign(dx);
              const push = ox * 0.56;
              a.x -= sx * push;
              b.x += sx * push;
            } else {
              const sy = dy === 0 ? (j % 2 ? 1 : -1) : Math.sign(dy);
              const push = oy * 0.56;
              a.y -= sy * push;
              b.y += sy * push;
            }
            a.x = Math.max(130, Math.min(WIDTH - 130, a.x));
            b.x = Math.max(130, Math.min(WIDTH - 130, b.x));
            a.y = Math.max(88, Math.min(HEIGHT - 84, a.y));
            b.y = Math.max(88, Math.min(HEIGHT - 84, b.y));
          }
        }
      }
      if (!moved) break;
    }
  };

  repel(24);

  // Gently center & balance small/medium constellations, then run a final separation pass.
  if (nodes.length >= 2) {
    const minX = Math.min(...nodes.map(n => n.x)), maxX = Math.max(...nodes.map(n => n.x));
    const minY = Math.min(...nodes.map(n => n.y)), maxY = Math.max(...nodes.map(n => n.y));
    const spanX = Math.max(1, maxX - minX), spanY = Math.max(1, maxY - minY);
    const padX = 156, padY = 92;
    const availW = WIDTH - padX * 2, availH = HEIGHT - padY * 2;
    const scale = Math.min(1.18, availW / spanX, availH / spanY);
    const midX = (minX + maxX) / 2, midY = (minY + maxY) / 2;
    for (const n of nodes) {
      n.x = Math.max(padX, Math.min(WIDTH - padX, cx + (n.x - midX) * scale));
      n.y = Math.max(padY, Math.min(HEIGHT - padY, cy + (n.y - midY) * scale));
    }
    repel(24);
  } else if (nodes.length === 1) {
    nodes[0].x = cx;
    nodes[0].y = cy;
  }

  for (const n of nodes) {
    n.x = Math.round(n.x);
    n.y = Math.round(n.y);
  }

  // Anchor each project label cleanly above its settled nodes (never touching a card).
  for (const c of clusters) {
    const mine = nodes.filter(n => n.project === c.project);
    if (!mine.length) continue;
    c.x = Math.round(mine.reduce((s, n) => s + n.x, 0) / mine.length);
    const topY = Math.min(...mine.map(n => n.y - (n.imageFile ? 54 : 50)));
    c.y = Math.max(22, Math.round(topY - 18));
  }

  return { width: WIDTH, height: HEIGHT, nodes, edges, clusters, patterns, counts };
}
