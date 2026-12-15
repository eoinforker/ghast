// Notes on a public room: one line of critique from a signed-in person, shown under the work with their
// handle. Kept apart from blocks so a note never becomes part of the collection it is about.
export const CRITIQUE_MAX = 600;

/** What a note may say: one plain line, trimmed to something a person would read. Null when it says nothing. */
export function cleanCritique(input: unknown): string | null {
  const text = typeof input === 'string' ? input.replace(/\s+/g, ' ').trim() : '';
  return text ? text.slice(0, CRITIQUE_MAX) : null;
}

export interface Critique {
  id: string; handle: string; name: string; body: string; at: string;
}
