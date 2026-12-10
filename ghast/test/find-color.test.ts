import { describe, expect, it } from 'vitest';
import { COLOR_MATCH_THRESHOLD, FIND_COLORS, colorDistance, findEntries, parseHex } from '../src/core/find';
import { Entry, newEntry } from '../src/core/types';

function entry(
  id: string,
  opts: Partial<Entry> = {},
): Entry {
  return {
    ...newEntry('capture', opts.project ?? 'Studio'),
    id,
    title: opts.title ?? id,
    createdAt: opts.createdAt ?? '2026-10-01T12:00:00Z',
    imageFile: opts.imageFile ?? `${id}.png`,
    ...opts,
  };
}

describe('parseHex', () => {
  it('parses valid #RRGGBB hex strings case-insensitively and ignores outer whitespace', () => {
    expect(parseHex('#161616')).toEqual([22, 22, 22]);
    expect(parseHex('#ECE7DE')).toEqual([236, 231, 222]);
    expect(parseHex('  #c45335  ')).toEqual([196, 83, 53]);
    expect(parseHex('#000000')).toEqual([0, 0, 0]);
    expect(parseHex('#ffffff')).toEqual([255, 255, 255]);
  });

  it('returns null for invalid or non-6-digit hex strings', () => {
    for (const bad of ['', '   ', 'c45335', '#fff', '#12345', '#1234567', '#gggggg', 'rgb(1,2,3)', 'terracotta']) {
      expect(parseHex(bad), bad).toBeNull();
    }
  });
});

describe('colorDistance (perceptual CIE Lab ΔE76)', () => {
  it('returns 0 for identical colours regardless of case', () => {
    expect(colorDistance('#c45335', '#c45335')).toBe(0);
    expect(colorDistance('#c45335', '#C45335')).toBe(0);
  });

  it('ranks perceptually close hues well within threshold and opposite hues far apart', () => {
    expect(colorDistance('#c45335', '#cf5d3f')).toBeLessThan(10);
    expect(colorDistance('#2553a8', '#1e4b9e')).toBeLessThan(10);
    expect(colorDistance('#d69b3a', '#cc8f32')).toBeLessThan(10);
    expect(colorDistance('#1d6f52', '#0c7a57')).toBeLessThan(18);

    expect(colorDistance('#c45335', '#2553a8')).toBeGreaterThan(60);
    expect(colorDistance('#161616', '#ece7de')).toBeGreaterThan(60);
    expect(colorDistance('#1d6f52', '#cf6a87')).toBeGreaterThan(50);
  });

  it('is symmetric and returns Infinity when either hex is invalid', () => {
    expect(colorDistance('#c45335', '#d69b3a')).toBeCloseTo(colorDistance('#d69b3a', '#c45335'), 10);
    expect(colorDistance('#c45335', 'invalid')).toBe(Infinity);
    expect(colorDistance('#fff', '#c45335')).toBe(Infinity);
  });
});

describe('FIND_COLORS curated palette', () => {
  it('ships 10 valid unique curated editorial swatches', () => {
    expect(FIND_COLORS).toHaveLength(10);
    const hexes = FIND_COLORS.map(s => s.hex);
    expect(new Set(hexes).size).toBe(10);
    for (const sw of FIND_COLORS) expect(parseHex(sw.hex)).not.toBeNull();
  });
});

describe('findEntries perceptual colour search', () => {
  const entries: Entry[] = [
    entry('exact-terra', {
      title: 'Ceramic tile',
      createdAt: '2026-10-01T10:00:00Z',
      colours: ['#c45335', '#161616'],
    }),
    entry('close-terra', {
      title: 'Clay vase',
      createdAt: '2026-10-05T10:00:00Z',
      colours: ['#ece7de', '#d06244'],
    }),
    entry('warm-terra', {
      title: 'Poster crop',
      createdAt: '2026-10-09T10:00:00Z',
      colours: ['#e28162'],
    }),
    entry('cobalt-card', {
      title: 'Cobalt poster',
      createdAt: '2026-10-10T10:00:00Z',
      colours: ['#2553a8'],
    }),
    entry('no-colours', {
      title: 'Plain note',
      kind: 'note',
      imageFile: undefined,
      createdAt: '2026-10-11T10:00:00Z',
    }),
  ];

  it('filters entries by perceptual threshold and orders by closest colour distance', () => {
    const hits = findEntries(entries, '', { color: '#c45335' });
    expect(hits.map(h => h.e.id)).toEqual(['exact-terra', 'close-terra', 'warm-terra']);
    expect(hits[0].colorDist).toBe(0);
    expect(hits[1].colorDist!).toBeGreaterThan(0);
    expect(hits[1].colorDist!).toBeLessThan(hits[2].colorDist!);
    for (const h of hits) expect(h.colorDist!).toBeLessThanOrEqual(COLOR_MATCH_THRESHOLD);
  });

  it('breaks equal colour distance ties by newer createdAt', () => {
    const tied = [
      entry('older', { createdAt: '2026-09-01T10:00:00Z', colours: ['#2553a8'] }),
      entry('newer', { createdAt: '2026-10-12T10:00:00Z', colours: ['#2553a8'] }),
    ];
    expect(findEntries(tied, '', { color: '#2553a8' }).map(h => h.e.id)).toEqual(['newer', 'older']);
  });

  it('skips malformed values in entry.colours while still matching valid ones', () => {
    const mixed = [
      entry('has-valid', { colours: ['bad', '#fff', '#2553a8'] }),
      entry('only-bad', { colours: ['bad', '#123'] }),
    ];
    expect(findEntries(mixed, '', { color: '#2553a8' }).map(h => h.e.id)).toEqual(['has-valid']);
  });

  it('combines text queries and colour filters, keeping strong text matches first and boosting closer colours on ties', () => {
    const set = [
      entry('poster-far', { title: 'Poster grid', createdAt: '2026-10-08T10:00:00Z', colours: ['#e28162'] }),
      entry('poster-exact', { title: 'Poster layout', createdAt: '2026-10-01T10:00:00Z', colours: ['#c45335'] }),
      entry('poster-blue', { title: 'Poster blue', createdAt: '2026-10-09T10:00:00Z', colours: ['#2553a8'] }),
      entry('fuzzy-exact', { title: 'P_o_s_t_e_r', createdAt: '2026-10-10T10:00:00Z', colours: ['#c45335'] }),
      entry('unrelated-terra', { title: 'Ceramic bowl', createdAt: '2026-10-10T10:00:00Z', colours: ['#c45335'] }),
    ];
    const hits = findEntries(set, 'poster', { color: '#c45335' });
    // Blue poster and non-matching title are excluded; exact-colour word-start beats farther word-start,
    // and both word-start matches still outrank the fuzzy title match.
    expect(hits.map(h => h.e.id)).toEqual(['poster-exact', 'poster-far', 'fuzzy-exact']);
  });

  it('combines colour search with project, kind, and why filters', () => {
    const set = [
      entry('a', { project: 'Alpha', rationale: 'warm clay tone', colours: ['#c45335'] }),
      entry('b', { project: 'Beta', rationale: 'warm clay tone', colours: ['#c45335'] }),
      entry('c', { project: 'Alpha', rationale: '', colours: ['#c45335'] }),
    ];
    expect(findEntries(set, '', { color: '#c45335', project: 'Alpha', why: 'yes' }).map(h => h.e.id)).toEqual(['a']);
    expect(findEntries(set, '', { color: '#c45335', why: 'no' }).map(h => h.e.id)).toEqual(['c']);
  });

  it('preserves full backward compatibility when filters.color is unset or invalid', () => {
    expect(findEntries(entries, '', {})).toEqual([]);
    expect(findEntries(entries, '', { color: null })).toEqual([]);
    expect(findEntries(entries, '', { color: 'not-a-color' })).toEqual([]);
    expect(findEntries(entries, '', { color: '#fff' })).toEqual([]);

    const baseline = findEntries(entries, 'poster', {}).map(h => h.e.id);
    expect(findEntries(entries, 'poster', { color: undefined }).map(h => h.e.id)).toEqual(baseline);
    expect(findEntries(entries, 'poster', { color: null }).map(h => h.e.id)).toEqual(baseline);
    expect(findEntries(entries, 'poster', { color: 'not-a-color' }).map(h => h.e.id)).toEqual(baseline);
    expect(findEntries(entries, 'poster', { color: '#123' }).map(h => h.e.id)).toEqual(baseline);
  });
});
