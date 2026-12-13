// Who can see a thing, said once, the same everywhere: the sharing sheet, a room's line, the Standards view.

export type How = 'private' | 'link' | 'public';
export type ShareWhat = 'project' | 'room' | 'standards';

const NOUN: Record<ShareWhat, string> = { project: 'this collection', room: 'this room', standards: 'these standards' };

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


/** What the sharing sheet asks before it changes who can open a page: the question, what goes, and the button's words. */
export interface ShareAsk { question: string; detail: string; go: string }

/**
 * The words the sharing sheet asks in, inside the sheet itself (never a browser dialog, which a browser may quietly
 * refuse to show): null when nothing changes, so an update to a page that is already up is sent without asking.
 */
export function shareAsk(what: ShareWhat, title: string, to: How, from: How, count?: number): ShareAsk | null {
  if (to === from) return null;
  const name = what === 'standards' ? `the standards of ${title}` : `“${title}”`;
  if (to === 'private') return { question: `Make ${name} private?`, detail: `The ${from === 'link' ? 'shared' : 'public'} page stops working. ${what === 'standards' ? 'They stay' : 'It stays'} here, as ${what === 'standards' ? 'they are' : 'it is'}.`, go: 'Make private' };
  const where = to === 'link' ? 'one page that only people with the link can open. It is in no list.' : 'one page anyone can find.';
  const what_ = what === 'standards'
    ? `The principles, palette, type, decisions and dead ends, with the captures they cite and your words on them, go on ${where} What you struck out, and captures marked never share, are left out.`
    : `${count === undefined ? 'Its blocks' : `Its ${count} block${count === 1 ? '' : 's'}`}, with their titles and your whys, go on ${where}`;
  const after = from === 'private' ? (what === 'standards' ? '' : to === 'link' ? ' Nothing else is shared.' : ' Nothing else is made public.') : to === 'link' ? ' Its public address stops working.' : ' The link that was shared stops working.';
  return { question: to === 'link' ? `Share ${name} by link?` : `Make ${name} public?`, detail: what_ + after, go: to === 'link' ? 'Share by link' : 'Make public' };
}

/** Concise one-line confirmation shown in the sharing sheet before changing visibility. */
export interface ShareConfirm { label: string; go: string }

export function shareConfirm(what: ShareWhat, to: How, from: How, count?: number): ShareConfirm | null {
  if (to === from) return null;
  if (to === 'private') return { label: 'Make private? The live link stops working.', go: 'Make private' };
  const n = count === undefined ? '' : ` ${count} ${count === 1 ? 'item' : 'items'}`;
  if (to === 'link') return { label: what === 'standards' ? 'Share standards by link?' : `Share${n} by link?`, go: 'Share link' };
  return { label: what === 'standards' ? 'Publish standards publicly?' : `Publish${n}?`, go: 'Publish' };
}

