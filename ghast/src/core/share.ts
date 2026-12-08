// Who can see a thing, said once, the same everywhere: the sharing sheet, a room's line, the Standards view.

export type How = 'private' | 'link' | 'public';
export type ShareWhat = 'project' | 'room' | 'standards';

const NOUN: Record<ShareWhat, string> = { project: 'this project', room: 'this room', standards: 'these standards' };

/** A list of names as a sentence says it: "A", "A and B", "A, B and C". */
const and = (xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

/**
 * Who can see a thing, in one sentence (Figma's model): the reach of its page and the teams that have it, together.
 * The sheet's heading, the line under a room's name and the Standards view's toolbar all say this same sentence.
 */
export function whoCanSee(what: ShareWhat, how: How, teams: string[] = []): string {
  const noun = NOUN[what];
  if (how === 'public') return `Anyone can find ${noun}.`;
  if (how === 'link') return teams.length ? `${and(teams)}, and anyone with the link, can open ${noun}.` : `Anyone with the link can open ${noun}.`;
  return teams.length ? `You and ${and(teams)} can see ${noun}.` : `Only you can see ${noun}.`;
}

