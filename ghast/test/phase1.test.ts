import { describe, expect, it } from 'vitest';
import { pathOf, routeOf, stepKind } from '../src/core/routes';
import { shareAsk } from '../src/core/share';
import { EDGE, place, pointRect } from '../src/renderer/anchor';
import { typeCounts, typeOf } from '../src/core/filter';
import { fillGaps, isFilmLink, standIn, titleFromPath } from '../src/core/embed';
import { appPlace } from '../service/src/web';
import { newEntry } from '../src/core/types';

describe('web addresses', () => {
  it('names every place, and reads each name back as the same place', () => {
    const places = [
      { at: 'library', lib: 'projects' }, { at: 'library', lib: 'blocks' }, { at: 'library', lib: 'lines' }, { at: 'library', lib: 'garden' },
      { at: 'room', room: 'r-1' }, { at: 'project', project: 'Posters and print', view: 'blocks' }, { at: 'project', project: 'A/B tests', view: 'timeline' },
      { at: 'project', project: 'Q4', view: 'board' }, { at: 'item', id: 'e-123' }, { at: 'settings' },
    ] as const;
    for (const p of places) expect(routeOf(pathOf(p)), JSON.stringify(p)).toEqual(p);
    expect(pathOf({ at: 'library', lib: 'blocks' })).toBe('/app/library/everything');
    expect(pathOf({ at: 'project', project: 'Posters and print', view: 'blocks' })).toBe('/app/p/Posters%20and%20print');
    expect(pathOf({ at: 'project', project: 'Q4', view: 'timeline' })).toBe('/app/p/Q4/timeline');
  });
  it('accepts a project view it doesn’t know yet (a board, later), and nothing that isn’t a place', () => {
    expect(routeOf('/app/p/Q4/board')).toEqual({ at: 'project', project: 'Q4', view: 'board' });
    for (const p of ['/app/', '/app', '/elsewhere', '/app/p', '/app/p/x/y/z', '/app/library/a/b', '/app/p/x/NOT A VIEW', '/app/i/%E0%A4%A']) expect(routeOf(p), p).toEqual({ at: 'none' });
  });
  it('pushes a new step for a new place, replaces the front door, and walks items in one step', () => {
    expect(stepKind('/app/', '/app/library')).toBe('replace');
    expect(stepKind('/app/library', '/app/p/X')).toBe('push');
    expect(stepKind('/app/p/X', '/app/p/X')).toBe('same');
    expect(stepKind('/app/i/a', '/app/i/b')).toBe('replace');
    expect(stepKind('/app/p/X', '/app/i/b')).toBe('push');
  });
  it('the service answers only places with the page', () => {
    for (const p of ['/app/library', '/app/p/Q4/timeline', '/app/i/x', '/app/rooms/r', '/app/settings', '/app/share']) expect(appPlace(p), p).toBe(true);
    for (const p of ['/app/x.js', '/app/p/../x', '/app/p/%2e%2e', '/app//x', '/app/nope', '/api/p/x']) expect(appPlace(p), p).toBe(false);
  });
});

describe('sharing asks in its own sheet', () => {
  it('asks before a page goes up or comes down, in words that say what goes', () => {
    expect(shareAsk('room', 'Brand', 'link', 'link')).toBeNull();
    const link = shareAsk('room', 'Brand', 'link', 'private', 3)!;
    expect(link.question).toBe('Share “Brand” by link?'); expect(link.go).toBe('Share by link');
    expect(link.detail).toMatch(/^Its 3 blocks, with their titles and your whys, go on one page that only people with the link can open\./);
    expect(shareAsk('project', 'Q4', 'public', 'private', 1)!.detail).toMatch(/^Its 1 block,.*anyone can find\. Nothing else is made public\.$/);
    expect(shareAsk('room', 'Brand', 'public', 'link')!.detail).toMatch(/The link that was shared stops working\.$/);
    expect(shareAsk('standards', 'Q4', 'link', 'private')!.question).toBe('Share the standards of Q4 by link?');
    expect(shareAsk('room', 'Brand', 'private', 'public')).toMatchObject({ question: 'Make “Brand” private?', go: 'Make private' });
  });
});

describe('menus open next to what opened them, on the screen', () => {
  const view = { width: 1440, height: 900 };
  const at = (left: number, top: number, w = 60, h = 28) => ({ left, top, right: left + w, bottom: top + h, width: w, height: h });
  const inside = (p: { left: number; top: number }, s: { width: number; height: number }) => p.left >= EDGE && p.top >= EDGE && p.left + s.width <= view.width - EDGE && p.top + s.height <= view.height - EDGE;
  it('opens below its button, lined up with it', () => {
    expect(place(at(297, 299), { width: 250, height: 300 }, view)).toEqual({ left: 297, top: 333 });
  });
  it('lines up with the right edge rather than run off the window (the tab row ···)', () => {
    const p = place(at(1364, 299, 36), { width: 320, height: 400 }, view);
    expect(p.left + 320).toBe(1400); expect(inside(p, { width: 320, height: 400 })).toBe(true);
  });
  it('opens above when there is no room below (the dock), and is held on the screen whatever its size', () => {
    const p = place(at(186, 828, 50, 48), { width: 280, height: 360 }, view);
    expect(p.top + 360).toBeLessThanOrEqual(828); expect(inside(p, { width: 280, height: 360 })).toBe(true);
    for (const t of [at(0, 0), at(1430, 890, 10, 10), at(700, 450)]) for (const s of [{ width: 200, height: 200 }, { width: 600, height: 880 }]) expect(inside(place(t, s, view), s)).toBe(true);
  });
  it('opens a second list beside the first, on whichever side has room', () => {
    expect(place(at(400, 200, 236, 32), { width: 230, height: 200 }, view, 'beside').left).toBe(642);
    expect(place(at(1180, 200, 236, 32), { width: 230, height: 200 }, view, 'beside').left).toBe(1180 - 6 - 230);
  });
  it('a menu at the pointer stays on the screen', () => {
    expect(inside(place(pointRect(1435, 880), { width: 240, height: 300 }, view), { width: 240, height: 300 })).toBe(true);
  });
});

describe('the Video filter', () => {
  const link = (url: string, withPoster = true) => { const e = newEntry('link', 'P'); e.link = url; if (withPoster) e.imageFile = 'poster.jpg'; return e; };
  it('counts a YouTube or Vimeo link as a video, even with its poster drawn', () => {
    expect(typeOf(link('https://www.youtube.com/watch?v=dQw4w9WgXcQ'))).toBe('video');
    expect(typeOf(link('https://youtu.be/dQw4w9WgXcQ'))).toBe('video');
    expect(typeOf(link('https://vimeo.com/76979871'))).toBe('video');
    expect(typeOf(link('https://www.youtube.com/@channel'))).toBe('images');
    expect(typeOf(link('https://open.spotify.com/track/abc', false))).toBe('links');
    expect(typeOf(link('https://example.com/a', false))).toBe('links');
    const pic = newEntry('capture', 'P'); pic.imageFile = 'a.png';
    const counts = typeCounts([link('https://vimeo.com/76979871'), link('https://youtu.be/dQw4w9WgXcQ'), pic]);
    expect(counts.video).toBe(2); expect(counts.images).toBe(1);
    expect(isFilmLink('https://www.loom.com/share/abc')).toBe(false); // no player id: not a film that plays
  });
});

describe('links that say too little', () => {
  it('a YouTube film has its poster by its fixed address', () => {
    expect(fillGaps('https://www.youtube.com/watch?v=dQw4w9WgXcQ', {})).toMatchObject({ thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg', site: 'YouTube' });
    expect(fillGaps('https://www.youtube.com/watch?v=dQw4w9WgXcQ', { title: 'Song', thumbnail: 'https://i.ytimg.com/x.jpg' }).thumbnail).toBe('https://i.ytimg.com/x.jpg');
  });
  it('an article whose page can’t be read takes its title from its address, and a bot check is never a title', () => {
    expect(titleFromPath('https://www.theguardian.com/artanddesign/2023/dec/31/the-best-architecture-of-2023')).toBe('The best architecture of 2023');
    expect(fillGaps('https://www.theguardian.com/artanddesign/2023/dec/31/the-best-architecture-of-2023', { title: 'Client Challenge' }).title).toBe('The best architecture of 2023');
    expect(standIn('Just a moment...')).toBe(true); expect(standIn('Swiss Style')).toBe(false);
    expect(titleFromPath('https://example.com/')).toBeUndefined();
    expect(fillGaps('https://example.com/a', { title: 'Real title' }).title).toBe('Real title');
  });
});
