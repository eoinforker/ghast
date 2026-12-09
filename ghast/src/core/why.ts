// A why can be shared. A project's description, its "why this project", stands for every capture in it that has none of
// its own: such a capture is not missing anything, and is never asked about. Sometimes the folder tells the story.
import { Entry, ProjectMeta, hasWhy, isAutomatic } from './types';

/** Each project's own why (its description), by name; only the ones that have one. */
export function projectWhys(projects: Pick<ProjectMeta, 'name' | 'about'>[]): Map<string, string> {
  return new Map(projects.filter(p => p.about?.trim()).map(p => [p.name, p.about!.trim()]));
}

/** The why a capture carries: its own, else its project's. `shared` says which. */
export function whyOf(e: Entry, whys: Map<string, string>): { text: string; shared: boolean } {
  const own = e.rationale?.trim();
  if (own) return { text: own, shared: false };
  const p = whys.get(e.project);
  return p ? { text: p, shared: true } : { text: '', shared: false };
}

/**
 * What waits for a why: kept on purpose lately, with no why of its own and none from its project. Notes and decisions
 * are their own words. Never a nag: the library says it once, and it can be left.
 */
export function waitingForWhy(entries: Entry[], projects: Pick<ProjectMeta, 'name' | 'about'>[], now = Date.now(), days = 14): Entry[] {
  const whys = projectWhys(projects), since = now - days * 864e5;
  return entries.filter(e => !e.example && !isAutomatic(e) && !hasWhy(e) && e.kind !== 'decision' && e.kind !== 'note' && !whys.has(e.project) && (Date.parse(e.createdAt) || 0) > since);
}
