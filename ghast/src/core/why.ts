// Every item's why is its own words — a project's description introduces the project,
// never standing in as a synthetic why for items inside it.
import { Entry, ProjectMeta, hasWhy, isAutomatic } from './types';

/** Each project's description, by name; kept for callers that display project notes. */
export function projectWhys(projects: Pick<ProjectMeta, 'name' | 'about'>[]): Map<string, string> {
  return new Map(projects.filter(p => p.about?.trim()).map(p => [p.name, p.about!.trim()]));
}

/** The why a capture carries: strictly its own rationale, never the project's description. */
export function whyOf(e: Entry, _whys?: Map<string, string>): { text: string; shared: boolean } {
  const own = e.rationale?.trim();
  return own ? { text: own, shared: false } : { text: '', shared: false };
}

/**
 * What waits for a why: kept on purpose lately, with no why of its own. Notes and decisions
 * are their own words. Dropped items are excluded since they were intentionally let go.
 */
export function waitingForWhy(entries: Entry[], _projects?: Pick<ProjectMeta, 'name' | 'about'>[], now = Date.now(), days = 14): Entry[] {
  const since = now - days * 864e5;
  return entries.filter(e => !e.example && !isAutomatic(e) && !hasWhy(e) && e.kind !== 'decision' && e.kind !== 'note' && e.status !== 'dropped' && (Date.parse(e.createdAt) || 0) > since);
}
