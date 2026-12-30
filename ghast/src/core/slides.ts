// The deck and its speaker notes: pure helpers shared by the Slides view and the tests.
// Notes stay in the person's archive and are exported only when they ask for them.

import { Entry, displayTitle, isVideoFile } from './types';

/** The blocks that make a slide: pictures, recordings, words and links. */
export function slideDeck(entries: Entry[]): Entry[] {
  return entries.filter(e => !!e.imageFile || isVideoFile(e.mediaFile) || !!e.body.trim() || !!e.link);
}

export function slidesFileSlug(project: string): string {
  return (project || 'slides').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'slides';
}

/** A plain Markdown handout: one heading per slide, its why, and the speaker's own notes. */
export function notesMarkdown(project: string, entries: Entry[]): string {
  const deck = slideDeck(entries);
  const out: string[] = [`# ${project || 'Slides'}: speaker notes`];
  if (!deck.length) {
    out.push('Nothing to present yet.');
    return out.join('\n\n') + '\n';
  }
  deck.forEach((e, i) => {
    const lines = [`## ${i + 1}. ${displayTitle(e)}`];
    const why = (e.rationale ?? '').trim();
    if (why) lines.push(why);
    const notes = (e.notes ?? '').trim();
    if (notes) lines.push(notes);
    out.push(lines.join('\n\n'));
  });
  return out.join('\n\n') + '\n';
}
