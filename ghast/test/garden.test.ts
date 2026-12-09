import { describe, expect, it } from 'vitest';
import { buildGarden } from '../src/core/garden';
import { findBacklinks, outgoingMentions, toggleLink } from '../src/core/links';
import { Room } from '../src/core/rooms';
import { newEntry } from '../src/core/types';
import { profilePage } from '../service/src/pages';

describe('digital garden topography & links', () => {
  it('resolves explicit entry.links bidirectionally alongside [[Title]] mentions', () => {
    const a = newEntry('note', 'Garden', new Date('2026-04-01T10:00:00Z'));
    a.title = 'Sweater Curse';
    a.body = 'A folk superstition about knitting for a partner.';
    a.stage = 'seed';

    const b = newEntry('capture', 'Film', new Date('2026-04-02T10:00:00Z'));
    b.title = 'Costume Study';
    b.rationale = 'Reminds me of [[Sweater Curse]] from last week.';
    b.stage = 'growing';

    const c = newEntry('note', 'Research', new Date('2026-04-03T10:00:00Z'));
    c.title = 'Craft Myths';
    c.links = toggleLink(undefined, a.id);
    c.stage = 'evergreen';

    const all = [a, b, c];
    expect(outgoingMentions(c, all).map(e => e.id)).toEqual([a.id]);
    expect(findBacklinks(a, all).map(e => e.id)).toEqual([c.id, b.id]);
    expect(toggleLink(c.links, a.id)).toBeUndefined();
  });

  it('builds deterministic cross-project topography with links, rooms, patterns, and stage filters', () => {
    const a = newEntry('note', 'Signet', new Date('2026-04-01T10:00:00Z'));
    a.title = 'Vintage Metal Boxes';
    a.rationale = 'Tiny hinged silver pillboxes keep showing up.';
    a.stage = 'seed';

    const b = newEntry('capture', 'Posters', new Date('2026-04-02T10:00:00Z'));
    b.title = 'Hinged Brass Case';
    b.rationale = 'Brass case with hinged lid, tiny silver clasp.';
    b.links = [a.id];
    b.stage = 'growing';

    const c = newEntry('note', 'How-tos', new Date('2026-04-03T10:00:00Z'));
    c.title = 'Lost-wax casting notes';
    c.rationale = 'Where I got the silver cast for the signet ring.';
    c.stage = 'evergreen';

    const rooms: Room[] = [{ id: 'r1', title: 'Metal & wax', ids: [a.id, c.id] }];
    const g1 = buildGarden([a, b, c], rooms);
    const g2 = buildGarden([a, b, c], rooms);

    // Deterministic coordinates
    expect(g1.nodes.map(n => [n.id, n.x, n.y])).toEqual(g2.nodes.map(n => [n.id, n.x, n.y]));
    expect(g1.counts).toEqual({ total: 3, seeds: 1, growing: 1, evergreen: 1, notes: 2, connected: 3 });
    expect(g1.edges.some(e => e.kind === 'link')).toBe(true);
    expect(g1.edges.some(e => e.kind === 'room' && e.label === 'Metal & wax')).toBe(true);
    expect(g1.patterns.some(p => p.term === 'silver')).toBe(true);

    // Stage filter
    const onlySeeds = buildGarden([a, b, c], rooms, { filter: 'seed' });
    expect(onlySeeds.nodes.map(n => n.id)).toEqual([a.id]);

    // Pattern spotlight filter
    const onlySilver = buildGarden([a, b, c], rooms, { pattern: 'silver' });
    expect(onlySilver.nodes.length).toBeGreaterThanOrEqual(2);
  });

  it('renders a non-chronological public garden room index on profilePage when 2+ rooms exist', () => {
    const site = { origin: 'https://ghast.example', home: 'https://ghast.example', fonts: true, card: true, icon: true };
    const mkRoom = (slug: string, title: string, count: number) => ({
      handle: 'margaret', name: 'Margaret', slug, title, note: '', count, updatedAt: '2026-04-03T00:00:00Z', covers: [],
    });
    const base = {
      handle: 'margaret', name: 'Margaret', bio: 'Notes, metal boxes, and casting diaries.', place: '', link: '',
      joined: '2026-01-01T00:00:00Z', open: { blocks: 12, whys: 8 }, roomCount: 2, work: [],
      rooms: [mkRoom('wax-signets', 'Wax signets', 5), mkRoom('brass-boxes', 'Brass boxes', 7)],
    };
    const html = profilePage(site, base);
    expect(html).toContain('class="garden-index"');
    // Alphabetical order: Brass boxes precedes Wax signets in the non-chronological index.
    expect(html.indexOf('Brass boxes<small>7</small>')).toBeLessThan(html.indexOf('Wax signets<small>5</small>'));

    const single = profilePage(site, { ...base, roomCount: 1, rooms: [mkRoom('wax-signets', 'Wax signets', 5)] });
    expect(single).not.toContain('class="garden-index"');
  });
});

