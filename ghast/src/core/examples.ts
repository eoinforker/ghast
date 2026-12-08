// The projects that come with Ghast, to look around in (Resources/Demo). The desktop app puts both in a first
// archive; the browser offers Glasshouse, from small copies of its pictures (Resources/Demo/web).
import type { ProjectMeta } from './types';

export const EXAMPLE_PROJECTS: ProjectMeta[] = [
  { name: 'Glasshouse', example: true, about: 'An example project: six posters for a glasshouse’s summer evenings, researched in real works from open collections.',
    directions: [
      { id: 'dcutpaper', name: 'Cut paper', at: '2026-03-05T11:00:00Z', state: 'merged', closedAt: '2026-03-14T18:00:00Z', by: '5551A67B-AFA5-53E5-AAAF-736B686B8D60' },
      { id: 'dbotanical', name: 'Botanical line', at: '2026-03-06T10:00:00Z', state: 'abandoned', closedAt: '2026-03-12T17:30:00Z', by: 'D383067B-C7CC-58C4-AADC-625580AE97F8' },
    ] },
  { name: 'Margin', example: true, about: 'An example project: how Ghast’s predecessor, Margin, was designed, captured with itself.' },
];
