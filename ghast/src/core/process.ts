// A project's process, as its public page shows it: the trail from the first
// capture to what shipped, the directions tried (chosen and abandoned, each
// with its reason), and the decisions on the way. Pure: the app builds what
// it sends with it, the service cleans what arrives and lays the trail out
// with it, and the tests read both.
//
// Nothing here is public until the person says so. A project shared publicly
// is still only its blocks; its directions and their reasons go on its page,
// and it goes under Work on the person's page, only when they turn on "Show
// the process" for it (Shared.work). Blocks marked never share never leave.

import { Close, Direction, cleanDirections, directionsOf } from './directions';
import { Entry, EntryKind, KIND_LABEL, ProjectMeta, byTime } from './types';

/** What a block carries of the process, beside what a shared page already shows. Ids, dates and the person's own words. */
export interface BlockProcess {
  kind: EntryKind;
  direction?: string; closes?: Close; evidence?: string[]; keptAt?: string; pivot?: boolean; alternatives?: string; commit?: string;
}
/** A project's process as it travels to its page: its directions, and the block that shipped, if the person said. */
export interface ProjectProcess { directions: Direction[]; shipped?: string }

/** A block of a shared page, with its process. */
export interface ProcessBlock { id: string; title: string; why: string; body?: string; madeAt: string; file: string; w?: number; h?: number; p: BlockProcess }

export type StepKind = 'capture' | 'why' | 'decision' | 'opened' | 'merged' | 'abandoned';
export interface TrailStep {
  kind: StepKind;
  at: string;
  title: string;
  /** The person's own words: the why, or a decision's reason. Empty when they wrote none. */
  why: string;
  /** The block it is, for every step but a direction opened. */
  block?: string; file?: string; w?: number; h?: number;
  direction?: { id: string; name: string; state: Direction['state'] };
  alternatives?: string;
  evidence?: string[];
  pivot?: boolean;
  /** The first capture, and what shipped. */
  first?: boolean; shipped?: boolean;
}
export interface Trail {
  steps: TrailStep[];
  directions: (Direction & { blocks: number; reason: string })[];
  first?: string;
  shipped?: { id: string; at: string };
  counts: { blocks: number; whys: number; decisions: number; directions: number; chosen: number; abandoned: number };
}

const KINDS = new Set(Object.keys(KIND_LABEL));
const ID = /^d[a-z0-9]{4,20}$/;
const text = (v: unknown, most: number) => typeof v === 'string' ? v.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').trim().slice(0, most) : '';
const okDate = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v));

/** A block's process as it may be kept, whatever arrived. Anything else is taken off. */
export function cleanBlockProcess(raw: unknown): BlockProcess | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, any>;
  if (!KINDS.has(r.kind)) return null;
  const out: BlockProcess = { kind: r.kind };
  if (typeof r.direction === 'string' && ID.test(r.direction)) out.direction = r.direction;
  if (r.closes && typeof r.closes === 'object' && typeof r.closes.direction === 'string' && ID.test(r.closes.direction) && (r.closes.how === 'merged' || r.closes.how === 'abandoned')) out.closes = { direction: r.closes.direction, how: r.closes.how };
  if (Array.isArray(r.evidence)) { const ev = r.evidence.filter((x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 80).slice(0, 24); if (ev.length) out.evidence = ev; }
  if (okDate(r.keptAt)) out.keptAt = r.keptAt;
  if (r.pivot === true) out.pivot = true;
  const alt = text(r.alternatives, 600); if (alt) out.alternatives = alt;
  if (typeof r.commit === 'string' && /^[\w-]{4,64}$/.test(r.commit)) out.commit = r.commit;
  return out;
}
/** A project's process as it may be kept: its directions cleaned, and a shipped block named by id. */
export function cleanProjectProcess(raw: unknown): ProjectProcess {
  const r: any = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out: ProjectProcess = { directions: cleanDirections(r.directions).slice(0, 60) };
  if (typeof r.shipped === 'string' && r.shipped.length > 0 && r.shipped.length <= 80) out.shipped = r.shipped;
  return out;
}

/** What the app sends of a block's process. The why itself already travels as the block's why. */
export function blockProcessOf(e: Entry): BlockProcess {
  return cleanBlockProcess({ kind: e.kind, direction: e.direction, closes: e.closes, evidence: e.evidence, keptAt: e.keptAt, pivot: e.pivot, alternatives: e.alternatives, commit: e.commit }) ?? { kind: 'capture' };
}
/**
 * What the app sends of a project's process: its directions, and the shipped block when the person named one. A
 * direction with nothing of it left on the page (every block of it marked never share) still says it was tried.
 */
export function projectProcessOf(p: ProjectMeta, shipped?: string): ProjectProcess {
  return cleanProjectProcess({ directions: directionsOf(p), shipped });
}

/**
 * What shipped: the block the person named; else the latest picture among the evidence of the last direction chosen;
 * else the latest picture on the project's own line; else the latest picture. Nothing, for a page with no pictures.
 */
export function shippedOf(blocks: ProcessBlock[], meta: ProjectProcess): ProcessBlock | null {
  const by = new Map(blocks.map(b => [b.id, b]));
  const named = meta.shipped ? by.get(meta.shipped) : undefined;
  if (named) return named;
  const time = (a: ProcessBlock, b: ProcessBlock) => a.madeAt < b.madeAt ? -1 : a.madeAt > b.madeAt ? 1 : 0;
  const pics = blocks.filter(b => b.file).sort(time);
  const merges = blocks.filter(b => b.p.closes?.how === 'merged').sort(time);
  for (const m of merges.reverse()) {
    const ev = (m.p.evidence ?? []).map(id => by.get(id)).filter((b): b is ProcessBlock => !!b && !!b.file).sort(time);
    if (ev.length) return ev[ev.length - 1];
    const on = pics.filter(b => b.p.direction === m.p.closes!.direction);
    if (on.length) return on[on.length - 1];
  }
  const own = pics.filter(b => !b.p.direction);
  return own[own.length - 1] ?? pics[pics.length - 1] ?? null;
}

/** The trail: every block in the order it was made, the directions opened where they were, the first and what shipped marked. */
export function trailOf(blocks: ProcessBlock[], meta: ProjectProcess): Trail {
  const dirs = new Map(meta.directions.map(d => [d.id, d]));
  const ref = (id?: string) => { const d = id ? dirs.get(id) : undefined; return d ? { id: d.id, name: d.name, state: d.state } : undefined; };
  const list = [...blocks].sort((a, b) => a.madeAt < b.madeAt ? -1 : a.madeAt > b.madeAt ? 1 : 0);
  const shipped = shippedOf(list, meta);
  const steps: TrailStep[] = [];
  for (const d of meta.directions) steps.push({ kind: 'opened', at: d.at, title: `Opened ${d.name}`, why: '', direction: { id: d.id, name: d.name, state: d.state } });
  list.forEach((b, i) => {
    const why = b.why.trim() || (b.p.kind === 'decision' && !b.p.closes ? (b.body ?? '').trim() : '');
    const kind: StepKind = b.p.closes ? b.p.closes.how : b.p.kind === 'decision' || b.p.pivot ? 'decision' : why ? 'why' : 'capture';
    steps.push({
      kind, at: b.madeAt, title: b.title, why, block: b.id, ...(b.file ? { file: b.file, w: b.w, h: b.h } : {}),
      ...(ref(b.p.closes?.direction ?? b.p.direction) ? { direction: ref(b.p.closes?.direction ?? b.p.direction) } : {}),
      ...(b.p.alternatives ? { alternatives: b.p.alternatives } : {}), ...(b.p.evidence?.length ? { evidence: b.p.evidence } : {}), ...(b.p.pivot ? { pivot: true } : {}),
      ...(i === 0 ? { first: true } : {}), ...(shipped?.id === b.id ? { shipped: true } : {}),
    });
  });
  const rank: Record<StepKind, number> = { opened: 0, capture: 1, why: 1, decision: 2, merged: 3, abandoned: 3 };
  steps.sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : rank[a.kind] - rank[b.kind]);
  const reasonOf = (d: Direction) => { const c = list.find(b => b.p.closes?.direction === d.id && (!d.by || b.id === d.by)) ?? list.find(b => b.p.closes?.direction === d.id); return c?.why.trim() ?? ''; };
  const directions = meta.directions.map(d => ({ ...d, blocks: list.filter(b => b.p.direction === d.id && !b.p.closes).length, reason: d.state === 'open' ? '' : reasonOf(d) }));
  return {
    steps, directions, first: list[0]?.madeAt, ...(shipped ? { shipped: { id: shipped.id, at: shipped.madeAt } } : {}),
    counts: { blocks: list.length, whys: list.filter(b => b.why.trim()).length, decisions: steps.filter(s => s.kind === 'decision').length, directions: meta.directions.length,
      chosen: meta.directions.filter(d => d.state === 'merged').length, abandoned: meta.directions.filter(d => d.state === 'abandoned').length },
  };
}

/** The blocks of a project as its process is sent: the person's own, never the examples, never one marked never share. Oldest first. */
export const processEntries = (entries: Entry[], project: string) => entries.filter(e => e.project === project && !e.example && !e.neverShare).sort(byTime);
