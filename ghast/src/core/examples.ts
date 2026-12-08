// The projects that come with Ghast, to look around in (Resources/Demo). The desktop app puts both in a first
// archive; the browser offers Glasshouse, from small copies of its pictures (Resources/Demo/web).
import type { Entry, ProjectMeta } from './types';

export const EXAMPLE_PROJECTS: ProjectMeta[] = [
  { name: 'Glasshouse', example: true, about: 'An example project: six posters for a glasshouse’s summer evenings, researched in real works from open collections.',
    directions: [
      { id: 'dcutpaper', name: 'Cut paper', at: '2026-03-05T11:00:00Z', state: 'merged', closedAt: '2026-03-14T18:00:00Z', by: '5551A67B-AFA5-53E5-AAAF-736B686B8D60' },
      { id: 'dbotanical', name: 'Botanical line', at: '2026-03-06T10:00:00Z', state: 'abandoned', closedAt: '2026-03-12T17:30:00Z', by: 'D383067B-C7CC-58C4-AADC-625580AE97F8' },
    ] },
  { name: 'Ghast', example: true, about: 'An example project: how Ghast was designed, captured with itself.' },
];

/**
 * The example about Ghast itself shipped as "Margin", Ghast's working name. A desktop archive seeded then still has
 * it under that name: the project is renamed and the words of its untouched blocks are brought up to date, unless
 * the person has put their own work in it or already has a project called Ghast. Returns the old name to rename, or
 * null. Blocks are matched by id; only a text that still says "Margin" is replaced, so a why the person wrote stays.
 */
export const OLD_EXAMPLE = 'Margin';
export function freshenOldExample(projects: ProjectMeta[], entries: Entry[], shipped: Entry[]): string | null {
  const old = projects.find(p => p.name === OLD_EXAMPLE && p.example);
  if (!old || projects.some(p => p.name === 'Ghast') || entries.some(e => e.project === OLD_EXAMPLE && !e.example)) return null;
  const now = new Map(shipped.map(e => [e.id, e]));
  const fresh = (had: unknown, ships: unknown): unknown => {
    if (typeof had === 'string') return typeof ships === 'string' && /\bmargin\b/i.test(had) ? ships : had;
    if (Array.isArray(had)) return Array.isArray(ships) && ships.length === had.length ? had.map((v, i) => fresh(v, ships[i])) : had;
    if (had && typeof had === 'object' && ships && typeof ships === 'object') {
      const o = had as Record<string, unknown>, s = ships as Record<string, unknown>;
      for (const k of Object.keys(o)) if (!/File$|^link$|^id$|^project$/.test(k)) o[k] = fresh(o[k], s[k]);
    }
    return had;
  };
  for (const e of entries) if (e.project === OLD_EXAMPLE && now.has(e.id)) fresh(e, now.get(e.id));
  return OLD_EXAMPLE;
}
