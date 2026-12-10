import { buildStandards, offerPrinciples } from './standards';
import { Entry, ProjectMeta, hasWhy, isAutomatic, newEntry, validProjectName } from './types';

/**
 * The first run, as a sequence. It is something the person does rather
 * than reads: name a project, put one thing in it, write one why, choose
 * how much Ghast does on its own. The rules live here so they can be
 * tested without a window.
 */
export type Step = 'hello' | 'name' | 'first' | 'why' | 'rhythm' | 'ready';
export const STEPS: Step[] = ['hello', 'name', 'first', 'why', 'rhythm', 'ready'];
/** The steps that are counted in the corner. Arriving and leaving aren't work. */
export const COUNTED: Step[] = ['name', 'first', 'why', 'rhythm'];

/** Where a first run was left, kept in settings so a restart (macOS asks for one after a permission) picks up there. */
export interface FirstRun {
  step: Step; project?: string;
  /** True when this run made the project. One that was already there (an example, say) was only chosen, and is never renamed from here. */
  made?: boolean;
}

/** A project name as typed: one line, no stray space, not endless. */
export function cleanName(raw: string): string {
  // Cut by character, not by code unit, so an emoji at the limit isn't left as half of one.
  return [...raw.replace(/\s+/g, ' ').trim()].slice(0, 60).join('').trim();
}

/**
 * What the person kept or brought in, newest first. Commits and followed
 * files count: they chose to bring them. Only the quiet pictures Ghast
 * takes by itself are left out, since nobody asked for those.
 */
export function blocksIn(entries: Entry[], project: string | undefined): Entry[] {
  if (!project) return [];
  return entries.filter(e => e.project === project && e.origin !== 'auto' && e.kind !== 'snapshot').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** True when the channel's usual view would show none of this: it hides what came in on its own until it has words. */
export function allQuiet(list: Entry[]): boolean {
  return list.length > 0 && list.every(isAutomatic);
}

/**
 * The block the why is asked about: the newest thing made by hand that has
 * no reason yet, else the newest with a picture, else the newest. A commit
 * already says what changed, so it's asked about last. A note is the
 * person's own words already: with only those, there is nothing to ask.
 */
export function firstBlock(entries: Entry[], project: string | undefined): Entry | null {
  const list = blocksIn(entries, project).filter(e => !hasWhy(e));
  return list.find(e => e.origin === 'gesture' || e.origin === 'manual') ?? list.find(e => !!e.imageFile) ?? list[0] ?? null;
}

export interface Progress { name: string; blocks: number }

/** Whether the main button does anything yet. */
export function canContinue(step: Step, p: Progress): boolean {
  if (step === 'name') return validProjectName(cleanName(p.name));
  if (step === 'first') return p.blocks > 0;
  return true;
}

/** The step after this one. The why is only asked when there is a block waiting for one. */
export function after(step: Step, ask: boolean): Step {
  const next = STEPS[Math.min(STEPS.indexOf(step) + 1, STEPS.length - 1)];
  return next === 'why' && !ask ? 'rhythm' : next;
}

export function before(step: Step, ask: boolean): Step {
  const prev = STEPS[Math.max(STEPS.indexOf(step) - 1, 0)];
  return prev === 'why' && !ask ? 'first' : prev;
}

/** "2 / 4" for the corner, or nothing on the way in and out. */
export function counter(step: Step): string {
  const i = COUNTED.indexOf(step);
  return i < 0 ? '' : `${i + 1} / ${COUNTED.length}`;
}

/** Picks a first run back up, distrusting what was saved: the project may be gone, or emptied. */
export function resume(saved: FirstRun | undefined, projects: ProjectMeta[], entries: Entry[]): FirstRun {
  if (!saved || !STEPS.includes(saved.step)) return { step: 'hello' };
  const project = saved.project && projects.some(p => p.name === saved.project) ? saved.project : undefined;
  if (!project) return { step: saved.step === 'hello' ? 'hello' : 'name' };
  const made = saved.made ? { made: true } : {};
  if (saved.step === 'why' && !firstBlock(entries, project)) return { step: 'first', project, ...made };
  return { step: saved.step, project, ...made };
}

/**
 * What naming the project does. Going back and changing the name renames the
 * project this run made, rather than leave a stray one behind; a project that
 * was already there is opened as it is, and never renamed.
 */
export function naming(typed: string, run: Pick<FirstRun, 'project' | 'made'>, projects: ProjectMeta[]): { name: string; do: 'keep' | 'rename' | 'create' | 'adopt'; made: boolean } {
  const name = cleanName(typed), exists = projects.some(p => p.name === name);
  if (run.project === name) return { name, do: 'keep', made: !!run.made };
  if (exists) return { name, do: 'adopt', made: false };
  if (run.project && run.made && projects.some(p => p.name === run.project)) return { name, do: 'rename', made: true };
  return { name, do: 'create', made: true };
}

const NOUN: Record<string, [string, string]> = {
  capture: ['capture', 'captures'], iteration: ['commit', 'commits'], note: ['note', 'notes'], link: ['link', 'links'],
  recording: ['recording', 'recordings'], text: ['quote', 'quotes'], figma: ['frame', 'frames'],
};

/** "1 capture", "24 commits and 2 files": what came in, said plainly. */
export function tally(list: Entry[]): string {
  const counts = new Map<string, number>();
  for (const e of list) {
    const k = e.origin === 'import' || e.origin === 'folder' ? 'file' : e.kind;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const parts = [...counts].sort((a, b) => b[1] - a[1]).map(([k, n]) => {
    const [one, many] = NOUN[k] ?? (k === 'file' ? ['file', 'files'] : ['block', 'blocks']);
    return `${n} ${n === 1 ? one : many}`;
  });
  if (parts.length <= 1) return parts[0] ?? 'Nothing yet';
  if (parts.length > 3) return `${list.length} blocks`;
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** The line under the project's name, the same one the channel shows. */
export function standing(list: Entry[]): string {
  if (!list.length) return 'Empty';
  return `${list.length} ${list.length === 1 ? 'block' : 'blocks'} · ${list.filter(hasWhy).length} with a why`;
}

/**
 * The first principle, from the whys kept in onboarding: first runs Standards' built-in concept detector; if two or
 * more whys repeat a concrete idea outside the built-in list, offers that principle right away.
 */
export function firstStandard(project: string, whys: string[]): { text: string; from: number; offered?: boolean } | null {
  const now = Date.now();
  const entries = whys.map((w, i) => {
    const e = newEntry('capture', project, new Date(now - (whys.length - i) * 60_000));
    e.rationale = w; e.imageFile = `first-${i}.jpg`; e.origin = 'manual';
    return e;
  });
  const s = buildStandards({ entries, projects: [{ name: project }], scope: project, audience: 'self', now });
  const p = s.principles.find(x => !x.struck && x.cites.length >= 2) ?? null;
  if (p) return { text: p.text, from: p.cites.length };
  const offer = offerPrinciples(entries, s.principles, new Set(), 2)[0] ?? null;
  return offer ? { text: offer.text, from: offer.cites.length, offered: true } : null;
}
