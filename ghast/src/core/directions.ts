// Design version control, with reasons. Ghast's archive already holds the
// moments; this file gives them the shape of a history that can be read:
//
//   a commit      a capture kept with its why. Several captures can be kept
//                 together with one why (they share a `commit` id). The why is
//                 the person's, always; Ghast only notes when it was kept.
//   a direction   a named branch of a project ("dark onboarding", "three
//                 tiers"). While one is current, what is kept goes on it.
//   merged        "we chose this one, because…": a decision block, in the
//                 person's words, that closes the direction.
//   abandoned     "dead end, because…": the same, and the direction and its
//                 reason go to the design memory's dead ends.
//   the log       every decision, merge and abandonment, each with its reason
//                 and the blocks that are its evidence, in order.
//
// Git branches named direction/<name>, and Figma named versions called
// "[name] …" or "direction/<name>: …", land on the direction of that name.
//
// Pure: no clock it wasn't handed, no Electron, no network. The app, the web
// app, the agent server and the service all call the same rules.

import { Commit as GitCommit, commitsToEntries } from './gitlog';
import { Entry, ProjectMeta, byTime, displayTitle, hasWhy, iso, isAutomatic, newEntry } from './types';

export type DirectionState = 'open' | 'merged' | 'abandoned';
export interface Direction {
  id: string;
  name: string;
  /** When it was opened. */
  at: string;
  state: DirectionState;
  /** When it was merged or abandoned, and the block that did it (a decision, with the reason). */
  closedAt?: string;
  by?: string;
  /** It was not opened in Ghast: it is a git branch, or Figma versions were named for it. */
  from?: 'git' | 'figma';
  /** The git branch it is, when it is one. */
  branch?: string;
}
/** A direction being closed: chosen (merged into the project's line) or let go. */
export type Close = { direction: string; how: 'merged' | 'abandoned' };

export const NAME_MOST = 60, REASON_MOST = 4000;
const ID = /^d[a-z0-9]{4,20}$/;
const text = (v: unknown, most: number) => typeof v === 'string' ? v.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').trim().slice(0, most) : '';
const name = (v: unknown) => text(v, NAME_MOST).replace(/\s+/g, ' ');
const okDate = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v));
export const newDirectionID = (now: number, rnd = Math.random) => `d${now.toString(36)}${Math.floor(rnd() * 36 ** 4).toString(36).padStart(4, '0')}`;

/** Directions as they may be kept, whatever arrived (from another computer, the service, a hand-edited file). */
export function cleanDirections(raw: unknown): Direction[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>(), out: Direction[] = [];
  for (const d of raw.slice(0, 200)) {
    if (!d || typeof d !== 'object') continue;
    const id = typeof d.id === 'string' && ID.test(d.id) ? d.id : '', n = name(d.name);
    if (!id || !n || seen.has(id) || !okDate(d.at)) continue;
    const state: DirectionState = d.state === 'merged' || d.state === 'abandoned' ? d.state : 'open';
    seen.add(id);
    out.push({
      id, name: n, at: d.at, state,
      ...(state !== 'open' && okDate(d.closedAt) ? { closedAt: d.closedAt } : {}),
      ...(state !== 'open' && typeof d.by === 'string' && d.by.length <= 64 ? { by: d.by } : {}),
      ...(d.from === 'git' || d.from === 'figma' ? { from: d.from } : {}),
      ...(typeof d.branch === 'string' && /^[\w./-]{1,120}$/.test(d.branch) ? { branch: d.branch } : {}),
    });
  }
  return out;
}

/** The fields of a block that belong to this model, as they may be kept. Anything else is taken off. */
export function cleanVersioning(e: Record<string, any>): void {
  if (e.direction !== undefined && !(typeof e.direction === 'string' && ID.test(e.direction))) delete e.direction;
  if (e.commit !== undefined && !(typeof e.commit === 'string' && /^[\w-]{4,64}$/.test(e.commit))) delete e.commit;
  if (e.keptAt !== undefined && !okDate(e.keptAt)) delete e.keptAt;
  if (e.closes !== undefined && !(e.closes && typeof e.closes === 'object' && typeof e.closes.direction === 'string' && ID.test(e.closes.direction) && (e.closes.how === 'merged' || e.closes.how === 'abandoned'))) delete e.closes;
  else if (e.closes) e.closes = { direction: e.closes.direction, how: e.closes.how };
  if (e.evidence !== undefined) { if (Array.isArray(e.evidence)) e.evidence = e.evidence.filter((x: unknown) => typeof x === 'string' && x.length <= 64).slice(0, 24); else delete e.evidence; }
}

export const directionsOf = (p?: ProjectMeta | null): Direction[] => p?.directions ?? [];
export const directionByID = (p: ProjectMeta | null | undefined, id?: string | null) => id ? directionsOf(p).find(d => d.id === id) ?? null : null;
/** The direction work goes on now, if one is open and current. */
export function currentDirection(p?: ProjectMeta | null): Direction | null {
  const d = directionByID(p, p?.direction);
  return d && d.state === 'open' ? d : null;
}
/** The blocks on a direction, or on the project's own line (null): oldest first. */
export const onLine = (entries: Entry[], project: string, id: string | null) => entries.filter(e => e.project === project && (e.direction ?? null) === id).sort(byTime);

export type Result = { patch: Partial<ProjectMeta>; id?: string; add?: Entry; entries?: { id: string; patch: Partial<Entry> }[] } | { error: string };

/** Opens a direction and makes it current. A name already open in the project is refused, in words. */
export function openDirection(p: ProjectMeta, raw: string, now: number, id = newDirectionID(now)): Result {
  const n = name(raw);
  if (!n) return { error: 'Give the direction a name.' };
  if (directionsOf(p).some(d => d.state === 'open' && d.name.toLowerCase() === n.toLowerCase())) return { error: `“${n}” is already a direction here.` };
  return { patch: { directions: [...directionsOf(p), { id, name: n, at: iso(new Date(now)), state: 'open' }], direction: id }, id };
}

/** Work goes on this direction from now on, or on the project's own line (null). Only an open direction can be gone on. */
export function switchDirection(p: ProjectMeta, id: string | null): Result {
  if (id === null) return { patch: { direction: undefined } };
  const d = directionByID(p, id);
  if (!d) return { error: 'That direction is gone.' };
  if (d.state !== 'open') return { error: `“${d.name}” was ${d.state === 'merged' ? 'chosen' : 'let go'}; nothing more goes on it.` };
  return { patch: { direction: id } };
}

/**
 * Merges ("we chose this one, because…") or abandons ("dead end, because…") a direction. The reason is the person's
 * and is required: a direction closed without one is exactly what this is here to prevent. It becomes a decision
 * block on the direction, with the blocks that are its evidence (those chosen, or the direction's latest kept work).
 */
export function closeDirection(p: ProjectMeta, entries: Entry[], id: string, how: 'merged' | 'abandoned', reason: string, now: number, evidence?: string[], make?: (at: Date) => Entry): Result {
  const d = directionByID(p, id);
  if (!d) return { error: 'That direction is gone.' };
  if (d.state !== 'open') return { error: `“${d.name}” is already ${d.state === 'merged' ? 'chosen' : 'let go'}.` };
  const why = text(reason, REASON_MOST);
  if (!why) return { error: how === 'merged' ? 'Say why this one was chosen.' : 'Say why it is a dead end.' };
  const on = onLine(entries, p.name, id).filter(e => !e.closes);
  const known = new Set(entries.filter(e => e.project === p.name).map(e => e.id));
  const chosen = (evidence ?? []).filter(x => known.has(x));
  const proof = chosen.length ? chosen.slice(0, 24) : on.filter(e => !isAutomatic(e) || e.imageFile).slice(-4).map(e => e.id);
  const at = new Date(now);
  const e = make ? make(at) : newEntry('decision', p.name, at);
  Object.assign(e, {
    kind: 'decision', project: p.name, title: how === 'merged' ? `Chose ${d.name}` : `Dead end: ${d.name}`, rationale: why, keptAt: iso(at),
    direction: id, closes: { direction: id, how }, evidence: proof, origin: 'manual',
  });
  // The other open directions are said, as what else was on the table, when one is chosen.
  if (how === 'merged') { const others = directionsOf(p).filter(x => x.state === 'open' && x.id !== id).map(x => x.name); if (others.length) e.alternatives = others.join(', '); }
  const directions = directionsOf(p).map(x => x.id === id ? { ...x, state: how, closedAt: iso(at), by: e.id } : x);
  return { patch: { directions, ...(p.direction === id ? { direction: undefined } : {}) }, add: e };
}

/** Reopens a direction closed by mistake: its decision block stays in the log, marked as undone by its absence of a close. Used by Undo. */
export function reopenDirection(p: ProjectMeta, id: string): Result {
  const d = directionByID(p, id);
  if (!d) return { error: 'That direction is gone.' };
  return { patch: { directions: directionsOf(p).map(x => x.id === id ? { id: x.id, name: x.name, at: x.at, state: 'open' as const, ...(x.from ? { from: x.from } : {}), ...(x.branch ? { branch: x.branch } : {}) } : x) } };
}

/** A new block goes on the project's current direction, unless it came from a history that says where it goes itself. */
export function placeOnDirection(e: Entry, projects: ProjectMeta[]): Entry {
  if (e.direction || e.origin === 'git' || e.origin === 'figma-history' || e.example || e.closes) return e;
  const d = currentDirection(projects.find(p => p.name === e.project));
  if (d) e.direction = d.id;
  return e;
}

// MARK: Commits

/** The why kept with a capture: the person's words, and, the first time, when they were kept. */
export function keepWhy(e: Pick<Entry, 'rationale' | 'keptAt'>, words: string, now: number): Partial<Entry> {
  const why = text(words, REASON_MOST);
  if (!why) return { rationale: '' };
  return { rationale: why, ...(e.keptAt && e.rationale?.trim() ? {} : { keptAt: iso(new Date(now)) }) };
}

/** Several captures kept together with one why: one commit. Returns the patches, or a sentence when it can't be. */
export function commitTogether(entries: Entry[], ids: string[], words: string, now: number, rnd = Math.random): { id: string; patches: { id: string; patch: Partial<Entry> }[] } | { error: string } {
  const why = text(words, REASON_MOST);
  if (!why) return { error: 'Write the why they share.' };
  const by = new Map(entries.map(e => [e.id, e]));
  const list = [...new Set(ids)].map(id => by.get(id)).filter((e): e is Entry => !!e);
  if (!list.length) return { error: 'Those blocks are gone.' };
  const id = list.length > 1 ? `c${now.toString(36)}${Math.floor(rnd() * 36 ** 4).toString(36)}` : '';
  const at = iso(new Date(now));
  return { id, patches: list.map(e => ({ id: e.id, patch: { rationale: why, keptAt: at, ...(id ? { commit: id } : { commit: undefined }) } })) };
}

export interface Commit {
  /** The commit's id: shared by blocks kept together, or the one block's id. */
  id: string;
  at: string;
  why: string;
  ids: string[];
  direction: string | null;
}
/** Every capture kept with a why, as commits: blocks kept together are one. Oldest first. Decisions that close a direction are not commits. */
export function commitsOf(entries: Entry[]): Commit[] {
  const out = new Map<string, Commit>();
  for (const e of [...entries].sort(byTime)) {
    if (!e.rationale?.trim() || e.closes) continue;
    const key = e.commit ?? e.id, c = out.get(key);
    if (c) { c.ids.push(e.id); continue; }
    out.set(key, { id: key, at: e.keptAt ?? e.createdAt, why: e.rationale.trim(), ids: [e.id], direction: e.direction ?? null });
  }
  return [...out.values()].sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
}

/** How a block was kept, in a few words for its page and the island: "Kept with a reason", with whom it was kept and where. */
export function keptLine(e: Entry, entries: Entry[], p?: ProjectMeta | null): string {
  if (!e.rationale?.trim()) return '';
  const d = directionByID(p, e.direction);
  const together = e.commit ? entries.filter(x => x.commit === e.commit).length : 1;
  return ['Kept with a reason', together > 1 ? `together with ${together - 1} other${together === 2 ? '' : 's'}` : '', d ? `on ${d.name}` : ''].filter(Boolean).join(' · ');
}

// MARK: Reading the history

/** One step in the history of reasons: something kept with a why, a decision, a direction opened, chosen or let go. */
export interface Step {
  kind: 'why' | 'decision' | 'opened' | 'merged' | 'abandoned';
  at: string;
  /** What the step is about, in Ghast's words or the block's title. */
  title: string;
  /** The person's own words. Empty when they wrote none. */
  why: string;
  /** The blocks it stands on: the commit's, or a decision's evidence. */
  ids: string[];
  /** The block that holds the words. */
  id?: string;
  direction: { id: string; name: string } | null;
  alternatives?: string;
  pivot?: boolean;
}

const dirRef = (p: ProjectMeta | null | undefined, id?: string | null) => { const d = directionByID(p, id); return d ? { id: d.id, name: d.name } : null; };

/** Every reason in a project, in the order it happened: whys kept, decisions, directions opened, merged and abandoned. */
export function history(p: ProjectMeta, entries: Entry[]): Step[] {
  const mine = entries.filter(e => e.project === p.name);
  const steps: Step[] = [];
  for (const d of directionsOf(p)) steps.push({ kind: 'opened', at: d.at, title: `Opened ${d.name}${d.from === 'git' ? ` (the git branch ${d.branch ?? ''})` : d.from === 'figma' ? ' (named in Figma)' : ''}`, why: '', ids: [], direction: { id: d.id, name: d.name } });
  const by = new Map(mine.map(e => [e.id, e]));
  for (const c of commitsOf(mine)) {
    const lead = by.get(c.ids[0])!;
    const decided = lead.kind === 'decision' || !!lead.pivot;
    steps.push({ kind: decided ? 'decision' : 'why', at: c.at, title: c.ids.length > 1 ? `${displayTitle(lead)} and ${c.ids.length - 1} more` : displayTitle(lead), why: c.why, ids: c.ids, id: lead.id, direction: dirRef(p, c.direction), ...(lead.alternatives?.trim() ? { alternatives: lead.alternatives.trim() } : {}), ...(lead.pivot ? { pivot: true } : {}) });
  }
  // Decisions written as a block's words (a decision with no why but a body), and turning points with no why yet.
  for (const e of mine) if (!e.rationale?.trim() && !e.closes && (e.kind === 'decision' || e.pivot) && !isAutomatic(e))
    steps.push({ kind: 'decision', at: e.keptAt ?? e.createdAt, title: displayTitle(e), why: e.kind === 'decision' ? e.body.trim() : '', ids: [e.id], id: e.id, direction: dirRef(p, e.direction), ...(e.alternatives?.trim() ? { alternatives: e.alternatives.trim() } : {}), ...(e.pivot ? { pivot: true } : {}) });
  for (const e of mine) if (e.closes) steps.push({ kind: e.closes.how, at: e.keptAt ?? e.createdAt, title: displayTitle(e), why: e.rationale.trim(), ids: e.evidence ?? [], id: e.id, direction: dirRef(p, e.closes.direction), ...(e.alternatives?.trim() ? { alternatives: e.alternatives.trim() } : {}) });
  const rank = { opened: 0, why: 1, decision: 2, merged: 3, abandoned: 3 };
  return steps.sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : rank[a.kind] - rank[b.kind]);
}

/**
 * Evolution as a diff of reasons: between two points (blocks), every reason kept after the first and up to the
 * second, in order. When the later point is on a direction, the reasons are those of the project's own line and of
 * that direction (what led to it); otherwise, everything in the project.
 */
export function reasonsBetween(p: ProjectMeta, entries: Entry[], fromID: string, toID: string): Step[] {
  const by = new Map(entries.map(e => [e.id, e]));
  let a = by.get(fromID), b = by.get(toID);
  if (!a || !b) return [];
  if (b.createdAt < a.createdAt) [a, b] = [b, a];
  const lines = b.direction ? new Set([null, b.direction, a.direction ?? null]) : null;
  const from = a.createdAt, to = b.createdAt;
  return history(p, entries).filter(s => {
    const at = s.kind === 'why' || s.kind === 'decision' ? (by.get(s.ids[0])?.createdAt ?? s.at) : s.at;
    return at > from && at <= to && (!lines || lines.has(s.direction?.id ?? null));
  });
}

export interface Side {
  direction: Direction;
  /** Its blocks, oldest first, and the latest picture on it: what it looked like when it stopped, or now. */
  blocks: Entry[];
  latest: Entry | null;
  steps: Step[];
}
/** Two directions side by side: each one's blocks, latest picture and reasons, and the project's own reasons since the earlier one opened. */
export function compareDirections(p: ProjectMeta, entries: Entry[], a: string, b: string): { a: Side; b: Side; shared: Step[] } | null {
  const da = directionByID(p, a), db = directionByID(p, b);
  if (!da || !db || da.id === db.id) return null;
  const steps = history(p, entries);
  const side = (d: Direction): Side => {
    const blocks = onLine(entries, p.name, d.id).filter(e => !e.closes);
    const pics = blocks.filter(e => e.imageFile);
    return { direction: d, blocks, latest: pics[pics.length - 1] ?? null, steps: steps.filter(s => s.direction?.id === d.id && s.kind !== 'opened') };
  };
  const since = da.at < db.at ? da.at : db.at;
  return { a: side(da), b: side(db), shared: steps.filter(s => !s.direction && s.at >= since) };
}

// MARK: The decision log

export interface Evidence { id: string; title: string; at: string; imageFile?: string }
export interface LogItem extends Omit<Step, 'ids'> { evidence: Evidence[] }
export interface DecisionLog {
  project: string;
  items: LogItem[];
  directions: (Direction & { blocks: number; reason: string })[];
  /** Decisions, merges and abandonments that have the person's reason, of all of them. */
  reasoned: number; total: number;
}

/**
 * A project's decision log: every decision, merge and abandonment, with its reason and evidence, in order, and
 * the directions it went in. For anyone outside the person (an export, an agent), blocks marked never share are
 * left out before it is built, by the caller.
 */
export function decisionLog(p: ProjectMeta, entries: Entry[]): DecisionLog {
  const mine = entries.filter(e => e.project === p.name);
  const by = new Map(mine.map(e => [e.id, e]));
  const ev = (ids: string[]): Evidence[] => ids.map(id => by.get(id)).filter((e): e is Entry => !!e).map(e => ({ id: e.id, title: displayTitle(e), at: e.createdAt, ...(e.imageFile ? { imageFile: e.imageFile } : {}) }));
  const items: LogItem[] = history(p, mine).filter(s => s.kind !== 'why').map(({ ids, ...s }) => ({ ...s, evidence: ev(ids) }));
  const directions = directionsOf(p).map(d => ({ ...d, blocks: onLine(mine, p.name, d.id).filter(e => !e.closes).length, reason: d.by ? by.get(d.by)?.rationale.trim() ?? '' : '' }));
  const closing = items.filter(i => i.kind !== 'opened');
  return { project: p.name, items, directions, reasoned: closing.filter(i => !!i.why).length, total: closing.length };
}

const KIND_WORD: Record<Step['kind'], string> = { why: 'Kept with a reason', decision: 'Decided', opened: 'Direction opened', merged: 'Chosen', abandoned: 'Dead end' };
const day = (s: string) => s.slice(0, 10);
const one = (s: string) => s.replace(/\s*\n+\s*/g, ' ').trim();

/** The log as Markdown. Quoted words are the person's; the rest is Ghast's record of when and where. */
export function logMarkdown(log: DecisionLog, o: { media?: (file: string) => string } = {}): string {
  const out = [`# ${log.project}: the decision log`, `Every decision, direction chosen and dead end in ${log.project}, in order, with the reason in the designer’s own words (in quotes) and the work it stands on. Kept by Ghast as the work happened; nothing here was written for them.`];
  if (log.directions.length) out.push('## Directions\n' + log.directions.map(d => `- **${d.name}**: ${d.state === 'open' ? 'open' : d.state === 'merged' ? `chosen ${day(d.closedAt ?? '')}` : `abandoned ${day(d.closedAt ?? '')}`}, ${d.blocks} block${d.blocks === 1 ? '' : 's'}${d.reason ? `. “${one(d.reason)}”` : ''}${d.branch ? ` (git branch \`${d.branch}\`)` : ''}`).join('\n'));
  out.push('## The log');
  if (!log.items.length) out.push('Nothing decided yet.');
  for (const i of log.items) {
    let s = `### ${day(i.at)} · ${i.kind === 'decision' ? `Decided${i.pivot ? ' (turning point)' : ''}: ` : ''}${i.title}\n\n`;
    if (i.direction && i.kind !== 'opened') s += `_On ${i.direction.name}_\n\n`;
    if (i.why) s += `> “${one(i.why)}”\n\n`; else if (i.kind !== 'opened') s += `_No reason written._\n\n`;
    if (i.alternatives) s += `Also on the table: ${one(i.alternatives)}\n\n`;
    if (i.evidence.length) s += 'Evidence:\n' + i.evidence.map(e => `- ${day(e.at)} ${e.title}${e.imageFile && o.media ? ` ![](${o.media(e.imageFile)})` : ''} [${e.id.slice(0, 8)}]`).join('\n') + '\n\n';
    out.push(s.trimEnd());
  }
  return out.join('\n\n') + '\n';
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
/** The log as one page to open or send, pictures beside it (given where they are). Every word from the archive is escaped; the page runs nothing. */
export function logHTML(log: DecisionLog, o: { media?: (file: string) => string } = {}): string {
  // Without a way to the pictures (a download from a browser), the evidence is named and dated, not drawn.
  const media = o.media;
  const item = (i: LogItem) => `<article class="${i.kind}"><p class="meta">${esc(day(i.at))} · ${esc(KIND_WORD[i.kind])}${i.direction && i.kind !== 'opened' ? ` · on ${esc(i.direction.name)}` : ''}${i.pivot ? ' · turning point' : ''}</p><h3>${esc(i.title)}</h3>`
    + (i.why ? `<blockquote>${esc(i.why)}</blockquote>` : i.kind === 'opened' ? '' : `<p class="none">No reason written.</p>`)
    + (i.alternatives ? `<p class="alt">Also on the table: ${esc(i.alternatives)}</p>` : '')
    + (i.evidence.length ? `<div class="ev">${i.evidence.map(e => `<figure>${e.imageFile && media ? `<img src="${esc(media(e.imageFile))}" alt="${esc(e.title)}" loading="lazy">` : ''}<figcaption>${esc(day(e.at))} · ${esc(e.title)}</figcaption></figure>`).join('')}</div>` : '')
    + `</article>`;
  const dirs = log.directions.length ? `<section><h2>Directions</h2><ul class="dirs">${log.directions.map(d => `<li class="${d.state}"><b>${esc(d.name)}</b> <span class="meta">${d.state === 'open' ? 'open' : d.state === 'merged' ? 'chosen' : 'abandoned'} · ${d.blocks} block${d.blocks === 1 ? '' : 's'}</span>${d.reason ? `<blockquote>${esc(d.reason)}</blockquote>` : ''}</li>`).join('')}</ul></section>` : '';
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data: file:; style-src 'unsafe-inline'"><title>${esc(log.project)}: the decision log</title><style>
:root{color-scheme:light dark;--ink:#16171b;--paper:#fcfbf9;--line:rgba(22,23,27,.14);--q:rgba(22,23,27,.63);--g:#0c7a57}
@media(prefers-color-scheme:dark){:root{--ink:#ededed;--paper:#131418;--line:rgba(255,255,255,.14);--q:rgba(237,237,237,.6);--g:#3ddba4}}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.55 ui-sans-serif,system-ui,sans-serif}main{max-width:820px;margin:0 auto;padding:72px 24px 120px}
h1{font:500 52px/1.05 ui-serif,Georgia,serif;margin:0 0 12px;letter-spacing:-.02em}h2{font:500 26px/1.2 ui-serif,Georgia,serif;margin:56px 0 12px;padding-top:18px;border-top:1px solid var(--line)}
h3{font-size:17px;margin:2px 0 6px}.meta{font:12px ui-monospace,Menlo,Consolas,monospace;color:var(--q);margin:0;text-transform:uppercase;letter-spacing:.04em}
blockquote{font:italic 20px/1.4 ui-serif,Georgia,serif;margin:6px 0 8px;padding-left:14px;border-left:2px solid var(--g)}.none,.alt{color:var(--q);margin:4px 0}
article{padding:20px 0;border-bottom:1px solid var(--line)}article.abandoned h3{text-decoration:line-through;text-decoration-thickness:1px}
.ev{display:flex;gap:12px;flex-wrap:wrap;margin-top:10px}.ev figure{margin:0;width:180px}.ev img{width:100%;border-radius:6px;display:block;box-shadow:0 1px 2px rgba(0,0,0,.12)}.ev figcaption{font-size:12px;color:var(--q);margin-top:4px}
.dirs{list-style:none;padding:0;margin:0}.dirs li{padding:10px 0;border-bottom:1px solid var(--line)}.sum{color:var(--q);max-width:60ch}
</style><main><header><p class="meta">The decision log</p><h1>${esc(log.project)}</h1><p class="sum">Every decision, direction chosen and dead end, in order, with the reason in the designer’s own words (in italics) and the work it stands on. ${log.reasoned} of ${log.total} have a reason written.</p></header>${dirs}<section><h2>The log</h2>${log.items.length ? log.items.map(item).join('') : '<p class="none">Nothing decided yet.</p>'}</section></main></html>\n`;
}

/** The directions as an agent reads them: each with its state, its blocks and, once closed, the reason in quotes. */
export function directionsText(projects: ProjectMeta[], entries: Entry[]): string {
  const withAny = projects.filter(p => directionsOf(p).length);
  if (!withAny.length) return 'No directions have been opened. A direction is a named branch of a project (“dark onboarding”, “bolder type”); the designer opens one in Ghast, or names a git branch direction/<name>.\n';
  return withAny.map(p => {
    const log = decisionLog(p, entries), cur = currentDirection(p);
    return `# ${p.name}\n` + log.directions.map(d => `- ${d.name} [${d.id}]: ${d.state === 'open' ? (cur?.id === d.id ? 'open, current' : 'open') : d.state === 'merged' ? `chosen on ${day(d.closedAt ?? '')}` : `abandoned on ${day(d.closedAt ?? '')}`}; ${d.blocks} block${d.blocks === 1 ? '' : 's'}${d.reason ? `. Why: “${one(d.reason)}”` : d.state === 'open' ? '' : '. No reason the agent may read.'}${d.branch ? ` (git branch ${d.branch})` : ''}`).join('\n');
  }).join('\n\n') + '\n\nAn abandoned direction is a dead end: do not bring it back without asking.\n';
}

// MARK: Git and Figma

/** A git branch is a direction when it is named so: direction/<name> (or directions/, dir/). Dashes and underscores read as spaces. */
export function directionOfBranch(ref: string): string | null {
  const m = /^(?:refs\/heads\/)?(?:directions?|dir)\/(.+)$/i.exec(ref.trim());
  if (!m) return null;
  const n = name(m[1].replace(/[-_]+/g, ' '));
  return n || null;
}
/** A merge of a direction's branch, from its subject: the branch, if the merge says which. */
export function mergedBranch(subject: string): string | null {
  const m = /^Merge (?:branch|remote-tracking branch|pull request #\d+ from) '?(?:[\w.-]+\/)??((?:directions?|dir)\/[^'\s]+)'?/i.exec(subject.trim());
  return m ? m[1] : null;
}
/** A Figma named version that says its direction: "[dark onboarding] Welcome v2" or "direction/dark onboarding: Welcome v2". */
export function directionOfVersion(label: string): { name: string; label: string } | null {
  const t = label.trim();
  const m = /^\[([^\]]{1,60})\]\s*(.*)$/.exec(t) ?? /^(?:directions?|dir)\s*\/\s*([^:]{1,60}):\s*(.*)$/i.exec(t);
  if (!m) return null;
  const n = name(m[1]);
  return n ? { name: n, label: m[2].trim() || n } : null;
}

/** The direction of that name in the project, made if there is none (from git or Figma). Returns the project's patch if it had to be made. */
export function ensureDirection(p: ProjectMeta, n: string, from: 'git' | 'figma', at: string, branch?: string, now = Date.parse(at)): { id: string; patch?: Partial<ProjectMeta> } {
  const have = directionsOf(p).find(d => d.name.toLowerCase() === n.toLowerCase() && (d.state === 'open' || (branch && d.branch === branch)));
  if (have) return { id: have.id };
  const id = newDirectionID(now);
  return { id, patch: { directions: [...directionsOf(p), { id, name: n, at, state: 'open', from, ...(branch ? { branch } : {}) }] } };
}

/** Says whether a block counts as kept with a reason (a commit). */
export const isCommit = (e: Entry) => hasWhy(e) && !!e.rationale?.trim() && !e.closes;

/** What a window may ask of a project's directions, checked here so a computer and a browser answer the same. */
export type DirectionOp =
  | { act: 'open'; name: string }
  | { act: 'switch'; id: string | null }
  | { act: 'merge' | 'abandon'; id: string; reason: string; evidence?: string[] }
  | { act: 'reopen'; id: string };
export function directionOp(p: ProjectMeta, entries: Entry[], raw: unknown, now: number, make?: (at: Date) => Entry): Result {
  const op: any = raw && typeof raw === 'object' ? raw : {};
  const id = typeof op.id === 'string' ? op.id : null;
  switch (op.act) {
    case 'open': return openDirection(p, String(op.name ?? ''), now);
    case 'switch': return switchDirection(p, id);
    case 'merge': case 'abandon':
      return id ? closeDirection(p, entries, id, op.act === 'merge' ? 'merged' : 'abandoned', String(op.reason ?? ''), now, Array.isArray(op.evidence) ? op.evidence.filter((x: unknown): x is string => typeof x === 'string') : undefined, make) : { error: 'Which direction?' };
    case 'reopen': return id ? reopenDirection(p, id) : { error: 'Which direction?' };
  }
  return { error: 'Ghast can’t do that to a direction.' };
}

/**
 * What a repository says, put on the project's directions: commits on a branch named direction/<name> go on that
 * direction (made if there is none); commits on the ordinary line go on no direction; a merge of a direction's
 * branch closes it as chosen, with the merge's own message as its reason when one was written (none is made up).
 * Every commit comes in once, as before.
 */
export function gitPlan(p: ProjectMeta, entries: Entry[], repo: string, git: { head: GitCommit[]; branches: { branch: string; commits: GitCommit[] }[]; merges: GitCommit[] }, now: number): { patch?: Partial<ProjectMeta>; add: Entry[] } {
  let meta: ProjectMeta = { ...p, directions: [...directionsOf(p)] }, touched = false;
  const onBranch = new Map<string, string>();
  for (const b of git.branches) {
    const n = directionOfBranch(b.branch);
    if (!n || !b.commits.length) continue;
    const first = [...b.commits].sort((x, y) => x.date < y.date ? -1 : 1)[0];
    const at = Number.isFinite(Date.parse(first.date)) ? iso(new Date(first.date)) : iso(new Date(now));
    const d = ensureDirection(meta, n, 'git', at, b.branch, now + onBranch.size);
    if (d.patch) { meta = { ...meta, ...d.patch }; touched = true; }
    for (const c of b.commits) onBranch.set(c.hash, d.id);
  }
  const all = [...git.head, ...git.branches.flatMap(b => b.commits)];
  const fresh = commitsToEntries([...new Map(all.map(c => [c.hash, c])).values()], p.name, repo, entries);
  for (const e of fresh) { const d = onBranch.get(e.snapshot!); if (d) e.direction = d; }
  const add: Entry[] = [...fresh];
  const have = new Set(entries.filter(e => e.snapshot).map(e => e.snapshot));
  for (const m of git.merges) {
    const branch = mergedBranch(m.subject);
    const d = branch ? directionsOf(meta).find(x => x.branch === branch && x.state === 'open') : null;
    if (!d || have.has(m.hash)) continue;
    const at = Number.isFinite(Date.parse(m.date)) ? new Date(m.date) : new Date(now);
    const e = newEntry('decision', p.name, at);
    const evidence = [...entries, ...add].filter(x => x.project === p.name && x.direction === d.id && !x.closes).sort(byTime).slice(-4).map(x => x.id);
    // The merge's message is the person's words, when they wrote more than git's own line. It is never made up.
    Object.assign(e, { title: `Chose ${d.name}`, rationale: text(m.body, REASON_MOST), ...(m.body.trim() ? { keptAt: iso(at) } : {}), direction: d.id, closes: { direction: d.id, how: 'merged' }, evidence, origin: 'git', sourceApp: 'Git', snapshot: m.hash, codeRoot: repo });
    add.push(e);
    meta = { ...meta, directions: directionsOf(meta).map(x => x.id === d.id ? { ...x, state: 'merged' as const, closedAt: iso(at), by: e.id } : x), ...(meta.direction === d.id ? { direction: undefined } : {}) };
    touched = true;
  }
  return { ...(touched ? { patch: { directions: meta.directions, ...(p.direction && meta.direction !== p.direction ? { direction: undefined } : {}) } } : {}), add };
}

/** A Figma named version on its direction: "[dark onboarding] Welcome v2" goes on "dark onboarding", titled "Welcome v2". */
export function figmaVersion(p: ProjectMeta, label: string, at: string, now: number): { title: string; direction?: string; patch?: Partial<ProjectMeta> } {
  const v = directionOfVersion(label);
  if (!v) return { title: label };
  const d = ensureDirection(p, v.name, 'figma', at, undefined, now);
  return { title: v.label, direction: d.id, ...(d.patch ? { patch: d.patch } : {}) };
}
