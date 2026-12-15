// Notes on a public room: the one line of critique a signed-in person leaves under the work.
// The rule that cleans it is pure; the page must show what was said, who said it, and a way in.
import { describe, expect, it } from 'vitest';
import { CRITIQUE_MAX, cleanCritique, type Critique } from '../service/src/critique';
import { roomPage, type Site } from '../service/src/pages';
import type { PublicBlock, PublicRoom } from '../service/src/app';

const HASH = 'a'.repeat(64);
const SITE: Site = { origin: 'https://ghast.test', home: '', fonts: true, card: true, icon: true };
const ME: Site = { ...SITE, me: { handle: 'sam', csrf: 'c'.repeat(24) } };

const block: PublicBlock = { id: 'b1', kind: 'capture', project: 'Kyoto', title: 'Rain on the steps', why: 'Late light', body: '', link: '', madeAt: '2026-12-01', file: HASH, w: 4, h: 3 };
const room: PublicRoom = {
  handle: 'mira', name: 'Mira Sato', slug: 'kyoto', title: 'Kyoto Light', note: '', updatedAt: '2026-12-09T10:00:00Z',
  count: 1, covers: [HASH], blocks: [block],
};

const notes: Critique[] = [
  { id: 'n1', handle: 'sam', name: 'Sam Park', body: 'The second frame holds the whole street.', at: '2026-12-10T09:00:00Z' },
];

describe('a note on a room', () => {
  it('says one plain line, and nothing when there is nothing to say', () => {
    expect(cleanCritique('  The   grid   holds. ')).toBe('The grid holds.');
    expect(cleanCritique('\n\n')).toBeNull();
    expect(cleanCritique(42)).toBeNull();
    expect(cleanCritique('a'.repeat(CRITIQUE_MAX + 50))).toHaveLength(CRITIQUE_MAX);
  });

  it('is shown under the work with the person who said it, and a way to answer when signed in', () => {
    const html = roomPage(ME, room, 'grid', false, undefined, undefined, notes);
    expect(html).toContain('class="notes"');
    expect(html).toContain('The second frame holds the whole street.');
    expect(html).toContain('@sam');
    expect(html).toContain('action="/web/critique"');
    expect(html).toContain('name="csrf" value="' + ME.me!.csrf + '"');
    expect(html).not.toMatch(/<script/i);
  });

  it('asks a reader who is not signed in to sign in, and still shows the notes', () => {
    const html = roomPage(SITE, room, 'grid', false, undefined, undefined, notes);
    expect(html).toContain('The second frame holds the whole street.');
    expect(html).toContain('to add a note');
    expect(html).not.toContain('action="/web/critique"');
  });

  it('says plainly when there are none yet, rather than leaving a gap', () => {
    const html = roomPage(SITE, room, 'grid', false, undefined, undefined, []);
    expect(html).toContain('No notes yet.');
  });
});
