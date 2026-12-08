// Search, as a page of results (GAPS-APP gap 20, Are.na's search): every capture whose title, reason or other words
// hold the query, ranked so a word that starts with what was typed comes first ("pop" finds popup before
// presentation), then a word that holds it, then the title's letters in order. Pure, so it can be tested.

import { fuzzy } from './palette';
import { Entry, displayTitle, isImageFile, isVideoFile } from './types';

export type FindKind = 'picture' | 'film' | 'note' | 'link' | 'decision';
export const FIND_KINDS: { id: FindKind; name: string }[] = [
  { id: 'picture', name: 'Pictures' }, { id: 'film', name: 'Films' }, { id: 'note', name: 'Notes' }, { id: 'link', name: 'Links' }, { id: 'decision', name: 'Decisions' },
];
export type FindWhen = 'any' | 'week' | 'month' | 'year';
export const FIND_WHEN: { id: FindWhen; name: string; days: number }[] = [
  { id: 'any', name: 'Any time', days: 0 }, { id: 'week', name: 'Past week', days: 7 }, { id: 'month', name: 'Past month', days: 31 }, { id: 'year', name: 'Past year', days: 366 },
];

export interface FindFilters { kind?: FindKind | null; project?: string | null; why?: boolean; when?: FindWhen }
export interface Found { e: Entry; score: number; /** Where the best of it was found: the title, the person's reason, or other words. */ in: 'title' | 'why' | 'words' }

export function kindOfEntry(e: Entry): FindKind {
  if (e.kind === 'decision') return 'decision';
  if (isVideoFile(e.mediaFile)) return 'film';
  if (e.kind === 'link') return 'link';
  if (isImageFile(e.imageFile) || e.frames?.length) return 'picture';
  return 'note';
}

const isBreak = (c: string | undefined) => c === undefined || /[^\p{L}\p{N}]/u.test(c);

/** How well a word sits in a text: 3 at the start of a word, 1 inside one, 0 not there. And where. */
function wordAt(text: string, t: string): number {
  let inside = 0;
  for (let i = text.indexOf(t); i >= 0; i = text.indexOf(t, i + 1)) { if (isBreak(text[i - 1])) return 3; inside = 1; }
  return inside;
}

/**
 * The captures that hold every word of the query, best first. A word found at the start of a word in the title counts
 * most, then at a word's start in the reason, then inside a word, then the title's letters in order (never the
 * reason's: scattered letters in a sentence find everything). Ties go to the newer capture.
 */
export function findEntries(entries: Entry[], query: string, f: FindFilters = {}, now = Date.now()): Found[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const days = FIND_WHEN.find(w => w.id === (f.when ?? 'any'))?.days ?? 0, since = days ? now - days * 864e5 : 0;
  const out: Found[] = [];
  for (const e of entries) {
    if (f.project && e.project !== f.project) continue;
    if (f.why && !e.rationale?.trim()) continue;
    if (f.kind && kindOfEntry(e) !== f.kind) continue;
    if (since && (Date.parse(e.createdAt) || 0) < since) continue;
    const title = displayTitle(e).toLowerCase(), why = [e.rationale, e.alternatives].filter(Boolean).join(' ').toLowerCase();
    const words = [e.body, e.link, e.label, e.tab, e.summary, e.ai?.seen, e.ai?.topic, ...(e.ai?.tags ?? []), ...(e.tags ?? [])].filter(Boolean).join(' ').toLowerCase();
    let score = 0, best = 0, where: Found['in'] = 'words', ok = true;
    for (const t of tokens) {
      const inTitle = wordAt(title, t), inWhy = wordAt(why, t), inWords = wordAt(words, t);
      // A word's start beats anything inside a word, wherever it is; the title beats the reason, the reason other words.
      const s = Math.max(inTitle ? inTitle * 10 + 4 : 0, inWhy ? inWhy * 10 + 2 : 0, inWords ? inWords * 10 : 0);
      if (s) {
        score += s;
        const at: Found['in'] = s === inTitle * 10 + 4 ? 'title' : s === inWhy * 10 + 2 ? 'why' : 'words';
        if (s > best) { best = s; where = at; }
        continue;
      }
      const loose = t.length > 1 ? fuzzy(t, title) : null;
      if (!loose) { ok = false; break; }
      score += 4; if (!best) where = 'title';
    }
    if (ok) out.push({ e, score: score / tokens.length + (title.startsWith(tokens[0]) ? 1 : 0), in: where });
  }
  return out.sort((a, b) => b.score - a.score || (a.e.createdAt < b.e.createdAt ? 1 : -1));
}
