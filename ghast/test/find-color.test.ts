import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COLOR_MATCH_THRESHOLD, FIND_COLORS, MAX_FIND_COLORS, SEARCH_OPERATORS,
  applySearchSuggestion, colorDistance, findEntries, highlightParts, hsvToRgb,
  parseHex, parseSearchQuery, rgbToHex, rgbToHsv, suggestSearchItems,
} from '../src/core/find';
import { Entry, newEntry } from '../src/core/types';

function entry(
  id: string,
  opts: Partial<Entry> & { updatedAt?: string } = {},
): Entry {
  return {
    ...newEntry('capture', opts.project ?? 'Studio'),
    id,
    title: opts.title ?? id,
    createdAt: opts.createdAt ?? '2026-10-01T12:00:00Z',
    imageFile: 'imageFile' in opts ? opts.imageFile : `${id}.png`,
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

describe('HSV / RGB / Hex helpers', () => {
  it('round-trips editorial palette swatches cleanly', () => {
    for (const sw of FIND_COLORS) {
      const rgb = parseHex(sw.hex)!;
      const [h, s, v] = rgbToHsv(rgb[0], rgb[1], rgb[2]);
      const [r, g, b] = hsvToRgb(h, s, v);
      expect(rgbToHex(r, g, b)).toBe(sw.hex);
    }
    expect(hsvToRgb(0, 0, 1)).toEqual([255, 255, 255]);
    expect(hsvToRgb(0, 1, 0)).toEqual([0, 0, 0]);
    expect(hsvToRgb(120, 1, 1)).toEqual([0, 255, 0]);
    expect(hsvToRgb(240, 1, 1)).toEqual([0, 0, 255]);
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

  it('supports multi-colour palette matching (Red + Ink) ranked by average perceptual distance', () => {
    const paletteSet = [
      entry('exact-both', { title: 'Lava print', colours: ['#c45335', '#161616'] }),
      entry('close-both', { title: 'Dark ceramic', colours: ['#d26546', '#28282a'] }),
      entry('only-red', { title: 'Bright red', colours: ['#c45335', '#ece7de'] }),
      entry('only-ink', { title: 'Black litho', colours: ['#161616', '#ece7de'] }),
    ];
    const viaFilter = findEntries(paletteSet, '', { colors: ['#c45335', '#161616'] });
    expect(viaFilter.map(h => h.e.id)).toEqual(['exact-both', 'close-both']);
    expect(viaFilter[0].colorDist).toBe(0);
    expect(viaFilter[1].colorDist!).toBeGreaterThan(0);

    const viaInline = findEntries(paletteSet, 'color:#c45335 color:#161616');
    expect(viaInline.map(h => h.e.id)).toEqual(['exact-both', 'close-both']);

    // Merging single color filter + inline color operator
    const merged = findEntries(paletteSet, 'color:#161616', { color: '#c45335' });
    expect(merged.map(h => h.e.id)).toEqual(['exact-both', 'close-both']);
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

describe('parseSearchQuery (Are.na-grade operators)', () => {
  it('parses quoted and repeatable operators while leaving free-text words untouched', () => {
    const parsed = parseSearchQuery(
      'what:image channel:"Editorial Archive" in:Glasshouse file:webp after:2026-01-10 before:2026-06-20 fields:why sort:old status:chosen why:yes color:#c45335 color:#161616 brutalist grid',
    );
    expect(parsed.query).toBe('brutalist grid');
    expect(parsed.filters).toEqual({
      kind: 'picture',
      channels: ['Editorial Archive', 'Glasshouse'],
      file: 'webp',
      after: '2026-01-10',
      before: '2026-06-20',
      fields: 'why',
      sort: 'old',
      status: 'chosen',
      why: 'yes',
      colors: ['#c45335', '#161616'],
    });
  });

  it('parses every what:, fields:, sort:, why:, status:, and color: alias cleanly', () => {
    expect(parseSearchQuery('what:photo').filters.kind).toBe('picture');
    expect(parseSearchQuery('what:video').filters.kind).toBe('film');
    expect(parseSearchQuery('what:film').filters.kind).toBe('film');
    expect(parseSearchQuery('what:text').filters.kind).toBe('note');
    expect(parseSearchQuery('what:link').filters.kind).toBe('link');
    expect(parseSearchQuery('what:quote').filters.kind).toBe('quote');
    expect(parseSearchQuery('what:decision').filters.kind).toBe('decision');
    expect(parseSearchQuery('what:all').filters).toEqual({ kind: null, all: true });

    expect(parseSearchQuery('fields:title').filters.fields).toBe('title');
    expect(parseSearchQuery('fields:content').filters.fields).toBe('content');
    expect(parseSearchQuery('fields:url').filters.fields).toBe('url');
    expect(parseSearchQuery('fields:all').filters.fields).toBe('all');

    expect(parseSearchQuery('sort:newest').filters.sort).toBe('new');
    expect(parseSearchQuery('sort:oldest').filters.sort).toBe('old');
    expect(parseSearchQuery('sort:az').filters.sort).toBe('title');
    expect(parseSearchQuery('sort:random').filters.sort).toBe('random');
    expect(parseSearchQuery('sort:relevance').filters.sort).toBe('relevance');

    expect(parseSearchQuery('why:missing').filters.why).toBe('no');
    expect(parseSearchQuery('why:no').filters.why).toBe('no');
    expect(parseSearchQuery('status:exploring').filters.status).toBe('exploring');
    expect(parseSearchQuery('status:dropped').filters.status).toBe('dropped');

    // Named swatch + 4-color cap
    const many = parseSearchQuery('color:terracotta color:#161616 color:#2553a8 color:#1d6f52 color:#d69b3a');
    expect(many.filters.colors).toHaveLength(MAX_FIND_COLORS);
    expect(many.filters.colors![0]).toBe('#c45335');
  });

  it('preserves URLs and unknown colon tokens in free-text query and strips operators from highlightParts', () => {
    const p = parseSearchQuery('what:link https://are.na/studio channel:"Glass House" layout');
    expect(p.query).toBe('https://are.na/studio layout');
    expect(p.filters.kind).toBe('link');
    expect(p.filters.channels).toEqual(['Glass House']);

    const parts = highlightParts('Swiss layout rhythm in print.', 'what:image channel:Studio layout');
    expect(parts).toEqual([
      { text: 'Swiss ', hit: false },
      { text: 'layout', hit: true },
      { text: ' rhythm in print.', hit: false },
    ]);
  });

  it('exposes the full operator catalog for the UI dropdown', () => {
    const tokens = SEARCH_OPERATORS.map(o => o.token);
    expect(tokens).toEqual(expect.arrayContaining([
      'what:', 'channel:', 'file:', 'after:', 'before:', 'fields:', 'sort:', 'why:', 'color:',
    ]));
    expect(tokens).not.toContain('status:');
  });
});

describe('findEntries Are.na-grade operator execution', () => {
  const archive: Entry[] = [
    entry('img-png', {
      title: 'Beta Poster',
      label: 'Swiss Grid',
      project: 'Glasshouse',
      kind: 'capture',
      imageFile: 'poster.png',
      createdAt: '2026-03-10T09:00:00Z',
      rationale: 'Tighter margins keep the ink calm.',
      body: 'Body words about typography.',
      link: 'https://type.example/poster',
      status: 'chosen',
      colours: ['#c45335', '#161616'],
    }),
    entry('img-webp', {
      title: 'Alpha Clay',
      project: 'Editorial Archive',
      kind: 'inspiration',
      imageFile: 'vessel.webp',
      createdAt: '2026-05-15T18:30:00Z',
      updatedAt: '2026-09-01T12:00:00Z',
      rationale: '',
      body: 'Glaze test notes from Kyoto.',
      status: 'exploring',
      colours: ['#d69b3a'],
    }),
    entry('vid-mp4', {
      title: 'Gamma Motion',
      project: 'Interfaces',
      kind: 'recording',
      imageFile: undefined,
      mediaFile: 'scroll.mp4',
      createdAt: '2026-05-20T14:00:00Z',
      rationale: 'Motion settles in 120ms without bounce.',
      status: 'chosen',
    }),
    entry('quote-block', {
      title: 'Dieter Rams Quote',
      project: 'Editorial Archive',
      kind: 'text',
      imageFile: undefined,
      createdAt: '2026-01-05T10:00:00Z',
      body: 'Good design is as little design as possible.',
      rationale: 'Anchors the spacing rules.',
      status: 'chosen',
    }),
    entry('note-block', {
      title: 'Studio Memo',
      project: 'Glasshouse',
      kind: 'note',
      imageFile: undefined,
      createdAt: '2026-06-01T08:00:00Z',
      body: 'Audit margin tokens across views.',
      prompt: 'Check mobile gutter padding',
      rationale: '',
      status: 'dropped',
    }),
    entry('link-pdf', {
      title: 'Archive Monograph',
      project: 'Interfaces',
      kind: 'link',
      imageFile: undefined,
      link: 'https://monograph.example/issues/04.pdf',
      createdAt: '2026-04-02T11:00:00Z',
      rationale: 'Reference for archival plate captions.',
      status: 'exploring',
    }),
    entry('decision-svg', {
      title: 'Use Flat Hairlines',
      project: 'Glasshouse',
      kind: 'decision',
      imageFile: undefined,
      sourcePath: '/exports/logo.svg',
      createdAt: '2026-02-14T16:00:00Z',
      rationale: 'Drop shadows clutter quiet photography.',
      status: 'chosen',
    }),
    entry('jpg-audio', {
      title: 'Voice Sketch',
      project: 'Field Notes',
      kind: 'capture',
      imageFile: 'frame.jpeg',
      mediaFile: 'ambient.mp3',
      createdAt: '2026-05-15T00:00:00Z',
      rationale: 'Recorded outside the studio.',
      status: 'exploring',
    }),
  ];

  it('filters by what:<kind>', () => {
    expect(findEntries(archive, 'what:image').map(h => h.e.id).sort()).toEqual(['img-png', 'img-webp', 'jpg-audio']);
    expect(findEntries(archive, 'what:video').map(h => h.e.id)).toEqual(['vid-mp4']);
    expect(findEntries(archive, 'what:quote').map(h => h.e.id)).toEqual(['quote-block']);
    expect(findEntries(archive, 'what:note').map(h => h.e.id).sort()).toEqual(['note-block', 'quote-block']);
    expect(findEntries(archive, 'what:link').map(h => h.e.id)).toEqual(['link-pdf']);
    expect(findEntries(archive, 'what:decision').map(h => h.e.id)).toEqual(['decision-svg']);
    expect(findEntries(archive, 'what:all')).toHaveLength(archive.length);
  });

  it('combines repeatable channel:/in:/collection: operators as union with quoted & substring matching', () => {
    const union = findEntries(archive, 'channel:Glasshouse channel:Interfaces');
    expect(union.map(h => h.e.id).sort()).toEqual(['decision-svg', 'img-png', 'link-pdf', 'note-block', 'vid-mp4']);

    const quoted = findEntries(archive, 'channel:"Editorial Archive"');
    expect(quoted.map(h => h.e.id).sort()).toEqual(['img-webp', 'quote-block']);

    const substr = findEntries(archive, 'in:editorial collection:field');
    expect(substr.map(h => h.e.id).sort()).toEqual(['img-webp', 'jpg-audio', 'quote-block']);
  });

  it('filters by file:<ext> across imageFile, mediaFile, sourcePath, and link pathname (including jpg/jpeg)', () => {
    expect(findEntries(archive, 'file:png').map(h => h.e.id)).toEqual(['img-png']);
    expect(findEntries(archive, 'file:webp').map(h => h.e.id)).toEqual(['img-webp']);
    expect(findEntries(archive, 'file:mp4').map(h => h.e.id)).toEqual(['vid-mp4']);
    expect(findEntries(archive, 'file:pdf').map(h => h.e.id)).toEqual(['link-pdf']);
    expect(findEntries(archive, 'file:svg').map(h => h.e.id)).toEqual(['decision-svg']);
    expect(findEntries(archive, 'file:jpg').map(h => h.e.id)).toEqual(['jpg-audio']);
    expect(findEntries(archive, 'file:mp3').map(h => h.e.id)).toEqual(['jpg-audio']);
  });

  it('filters inclusively with after:YYYY-MM-DD and before:YYYY-MM-DD (and uses updatedAt when sort:updated)', () => {
    // Exact single day 2026-05-15 includes both 00:00:00Z and 18:30:00Z
    expect(findEntries(archive, 'after:2026-05-15 before:2026-05-15').map(h => h.e.id).sort()).toEqual(['img-webp', 'jpg-audio']);
    expect(findEntries(archive, 'after:2026-05-16').map(h => h.e.id).sort()).toEqual(['note-block', 'vid-mp4']);
    expect(findEntries(archive, 'before:2026-02-14').map(h => h.e.id).sort()).toEqual(['decision-svg', 'quote-block']);

    // With sort:updated, img-webp's updatedAt (2026-09-01) falls inside after:2026-08-01
    expect(findEntries(archive, 'sort:updated after:2026-08-01').map(h => h.e.id)).toEqual(['img-webp']);
  });

  it('restricts matching strictly when fields:<scope> is specified', () => {
    // "margins" is in img-png's rationale, while "margin" is in note-block's body
    expect(findEntries(archive, 'fields:why margin').map(h => h.e.id)).toEqual(['img-png']);
    // "Swiss" is in img-png's label; "typography" is ONLY in its body -> excluded by fields:title
    expect(findEntries(archive, 'fields:title swiss').map(h => h.e.id)).toEqual(['img-png']);
    expect(findEntries(archive, 'fields:title typography')).toEqual([]);
    // fields:content searches body & prompt, NOT title or rationale
    expect(findEntries(archive, 'fields:content gutter').map(h => h.e.id)).toEqual(['note-block']);
    expect(findEntries(archive, 'fields:content typography').map(h => h.e.id)).toEqual(['img-png']);
    expect(findEntries(archive, 'fields:content calm')).toEqual([]);
    // fields:url searches ONLY link
    expect(findEntries(archive, 'fields:url monograph').map(h => h.e.id)).toEqual(['link-pdf']);
    expect(findEntries(archive, 'fields:url poster').map(h => h.e.id)).toEqual(['img-png']);
    expect(findEntries(archive, 'fields:url kyoto')).toEqual([]);
  });

  it('sorts results with sort:new, sort:old, sort:title, and sort:random', () => {
    const newest = findEntries(archive, 'sort:new').map(h => h.e.id);
    expect(newest[0]).toBe('note-block');
    expect(newest[newest.length - 1]).toBe('quote-block');

    const oldest = findEntries(archive, 'sort:old').map(h => h.e.id);
    expect(oldest[0]).toBe('quote-block');
    expect(oldest[oldest.length - 1]).toBe('note-block');

    const alpha = findEntries(archive, 'sort:title').map(h => h.e.id);
    expect(alpha[0]).toBe('img-webp'); // Alpha Clay
    expect(alpha[1]).toBe('link-pdf'); // Archive Monograph
    expect(alpha[2]).toBe('img-png');  // Beta Poster

    const rand = findEntries(archive, 'sort:random').map(h => h.e.id);
    expect(rand).toHaveLength(archive.length);
    expect([...rand].sort()).toEqual(archive.map(e => e.id).sort());
  });

  it('filters by why:yes, why:no/missing, and status:chosen/exploring/dropped', () => {
    expect(findEntries(archive, 'why:missing').map(h => h.e.id).sort()).toEqual(['img-webp', 'note-block']);
    expect(findEntries(archive, 'why:yes channel:Glasshouse').map(h => h.e.id).sort()).toEqual(['decision-svg', 'img-png']);
    expect(findEntries(archive, 'status:dropped').map(h => h.e.id)).toEqual(['note-block']);
    expect(findEntries(archive, 'status:exploring').map(h => h.e.id).sort()).toEqual(['img-webp', 'jpg-audio', 'link-pdf']);
    expect(findEntries(archive, 'status:chosen channel:Glasshouse').map(h => h.e.id).sort()).toEqual(['decision-svg', 'img-png']);
  });
});

describe('suggestSearchItems (unified inline search autocomplete)', () => {
  const collections = [
    { name: 'Glasshouse', count: 14 },
    { name: 'Editorial Archive', count: 9 },
    { name: 'Interfaces', count: 6 },
    { name: 'Field Notes', count: 3 },
  ];
  const now = Date.UTC(2026, 5, 15, 12, 0, 0);

  it('shows collections (1-click scope) and starter filters when input is empty', () => {
    const res = suggestSearchItems('', 0, collections, { now });
    expect(res.emptyMode).toBe(true);
    expect(res.inValueMode).toBe(false);
    const cols = res.items.filter(i => i.group === 'collections');
    expect(cols.map(c => c.project)).toEqual(['Glasshouse', 'Editorial Archive', 'Interfaces', 'Field Notes']);
    expect(cols.every(c => c.action === 'scope')).toBe(true);

    const filters = res.items.filter(i => i.group === 'filters');
    expect(filters.map(f => f.label)).toEqual([
      'what:image', 'channel:…', 'file:…', 'after:…', 'before:…', 'fields:why', 'sort:old',
    ]);

    // Excludes active project scope from collection suggestions
    const scoped = suggestSearchItems('', 0, collections, { activeProject: 'Glasshouse', now });
    expect(scoped.items.filter(i => i.group === 'collections').map(c => c.project)).not.toContain('Glasshouse');
  });

  it('suggests matching operators for partial prefixes and hides for normal non-matching words', () => {
    expect(suggestSearchItems('wh', 2, collections, { now }).items.map(i => i.label)).toEqual(['what:', 'why:']);
    expect(suggestSearchItems('ch', 2, collections, { now }).items.map(i => i.label)).toEqual(['channel:']);
    expect(suggestSearchItems('fi', 2, collections, { now }).items.map(i => i.label)).toEqual(['file:', 'fields:', 'channel:"Field Notes"']);
    expect(suggestSearchItems('so', 2, collections, { now }).items.map(i => i.label)).toEqual(['sort:']);
    expect(suggestSearchItems('st', 2, collections, { now }).items.map(i => i.label)).toEqual([]);
    expect(suggestSearchItems('af', 2, collections, { now }).items.map(i => i.label)).toEqual(['after:']);
    expect(suggestSearchItems('be', 2, collections, { now }).items.map(i => i.label)).toEqual(['before:']);
    expect(suggestSearchItems('co', 2, collections, { now }).items.map(i => i.label)).toEqual(['color:']);

    // Collection name match without operator prefix
    expect(suggestSearchItems('gl', 2, collections, { now }).items.map(i => i.label)).toEqual(['channel:Glasshouse']);

    // Ordinary search words and URLs return zero suggestions so the results grid leads unobstructed
    expect(suggestSearchItems('brutalist', 9, collections, { now }).items).toEqual([]);
    expect(suggestSearchItems('ceramic', 7, collections, { now }).items).toEqual([]);
    expect(suggestSearchItems('https://are.na/studio', 21, collections, { now }).items).toEqual([]);
  });

  it('dynamically suggests operator values, collections (with auto-quoting), dates, and colours', () => {
    const whatAll = suggestSearchItems('what:', 5, collections, { now });
    expect(whatAll.inValueMode).toBe(true);
    expect(whatAll.items.map(i => i.label)).toEqual([
      'what:image', 'what:video', 'what:note', 'what:link', 'what:quote', 'what:all',
    ]);
    expect(suggestSearchItems('what:im', 7, collections, { now }).items.map(i => i.label)).toEqual(['what:image']);
    // Exact unambiguous value hides tray cleanly
    expect(suggestSearchItems('what:image', 10, collections, { now }).items).toEqual([]);

    const fileVals = suggestSearchItems('file:', 5, collections, { now });
    expect(fileVals.items.map(i => i.label)).toEqual(expect.arrayContaining(['file:mp4', 'file:png', 'file:pdf']));

    const chVals = suggestSearchItems('channel:ed', 10, collections, { now });
    expect(chVals.items.map(i => i.label)).toEqual(['channel:"Editorial Archive"']);
    expect(chVals.items[0].insert).toBe('channel:"Editorial Archive" ');

    const afterVals = suggestSearchItems('after:', 6, collections, { now });
    expect(afterVals.items.map(i => i.label)).toEqual(['after:2026-06-08', 'after:2026-05-16', 'after:2026-01-01']);

    const colorVals = suggestSearchItems('color:ter', 9, collections, { now });
    expect(colorVals.items[0]).toMatchObject({ label: 'color:terracotta', swatch: '#c45335' });
  });

  it('chains remaining operators after a trailing space and replaces mid-query tokens cleanly', () => {
    const afterSpace = suggestSearchItems('what:image ', 11, collections, { now });
    expect(afterSpace.emptyMode).toBe(true);
    expect(afterSpace.items.map(i => i.label)).not.toContain('what:image');
    expect(afterSpace.items.map(i => i.label)).toContain('channel:…');
    expect(afterSpace.items.map(i => i.label)).toContain('sort:old');

    const mid = suggestSearchItems('what:im poster', 7, collections, { now });
    const applied = applySearchSuggestion('what:im poster', mid, mid.items[0]);
    expect(applied.nextQuery).toBe('what:image poster');
    expect(applied.nextCursor).toBe('what:image '.length);
  });

  it('ships Ghast original 2x2 colour swatch icon with zero Operators button and zero pushy why copy', () => {
    const findTsx = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'views', 'find.tsx'), 'utf8');
    const partsTsx = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'parts.tsx'), 'utf8');
    const findCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'views', 'find.css'), 'utf8');
    expect(findTsx).not.toMatch(/find-ops-btn|OperatorsPopover|WHEEL_DOTS|ColorWheelIcon/);
    expect(findTsx).not.toMatch(/Missing reasons|Waiting for a why/);
    expect(findTsx).toContain('<ColorLoupeIcon');
    expect(partsTsx).toMatch(/viewBox="0 0 20 20"/);
    expect(partsTsx).toContain("fill: 'var(--ink)'");
    expect(partsTsx).toContain('#c45335');
    expect(partsTsx).toContain('#d69b3a');
    expect(partsTsx).toContain('#0c7a57');
    expect(findCss).toMatch(/\.find-swatch\s*\{[^}]*inset 0 0 0 1px var\(--edge\)/);
  });
});

