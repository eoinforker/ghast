import { describe, expect, it } from 'vitest';
import {
  cleanBrand, contrastRatio, contrastReport, designTokensCSS, designTokensJSON, extractBrandSuggestions, hasBrandContent,
} from '../src/core/brand';
import { buildMemory, checkAgainst, isDroppedEntry, memoryMarkdown } from '../src/core/memory';
import { buildStandards, cleanStandards, standardsBody, standardsHTML, standardsMarkdown } from '../src/core/standards';
import { Entry, ProjectMeta, newEntry } from '../src/core/types';
import { waitingForWhy, whyOf } from '../src/core/why';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const mk = (patch: Partial<Entry> = {}): Entry => ({
  ...newEntry('capture', 'Meadowell', new Date('2026-12-08T10:00:00Z')),
  ...patch,
});

describe('Wave 2 — Item 10: Chosen, Exploring, Dropped (no dropped leaks)', () => {
  it('keeps dropped neon colours and rejected typefaces strictly out of palette, principles, and liked type', () => {
    const entries: Entry[] = [
      mk({
        id: 'chosen-1',
        title: 'Forest packaging',
        status: 'chosen',
        imageFile: 'forest.jpg',
        colours: ['#1d4e3b', '#f4f1ea'],
        rationale: 'Calm #1d4e3b forest green on uncoated #f4f1ea paper. Set in Instrument Serif for warmth.',
      }),
      mk({
        id: 'dropped-neon',
        title: 'Neon rave test',
        status: 'dropped',
        imageFile: 'neon.jpg',
        colours: ['#39ff14', '#ff00ff'],
        tags: ['principle'],
        rationale: 'Too neon (#39ff14) and harsh. Comic Sans / Inter felt way too cold here, dropped.',
      }),
      mk({
        id: 'exploring-1',
        title: 'Paper grain sample',
        status: 'exploring',
        imageFile: 'grain.jpg',
        colours: ['#d8d1c5'],
        rationale: 'Exploring tactile uncoated stock.',
      }),
    ];

    expect(isDroppedEntry(entries[1])).toBe(true);
    expect(isDroppedEntry(entries[0])).toBe(false);

    const mem = buildMemory({ entries, scope: 'Meadowell', audience: 'agent', now: NOW });
    // Dropped neon hexes MUST NOT enter palette
    expect(mem.palette.map(p => p.hex)).not.toContain('#39ff14');
    expect(mem.palette.map(p => p.hex)).not.toContain('#ff00ff');
    // Chosen colours lead the palette
    expect(mem.palette[0].hex).toBe('#1d4e3b');
    // Dropped item tagged 'principle' MUST NOT become a positive rule
    expect(mem.principles.some(p => p.key === 'r:dropped-neon')).toBe(false);
    // Dropped typeface (Inter) MUST NOT be marked liked
    const inter = mem.type.find(t => t.name === 'Inter');
    expect(inter?.liked).toBe(false);
    // Chosen typeface (Instrument Serif) IS liked
    const serif = mem.type.find(t => t.name === 'Instrument Serif');
    expect(serif?.liked).toBe(true);
    // Dropped item IS recorded in deadEnds (rejected)
    expect(mem.rejected.some(r => r.cite.id === 'dropped-neon' && r.how === 'dropped')).toBe(true);
    // Chosen item with why IS recorded in decisions
    expect(mem.decisions.some(d => d.cite.id === 'chosen-1')).toBe(true);
  });
});

describe('Wave 2 — Item 11: Brand blocks, WCAG contrast, and typed hex/font suggestions', () => {
  it('computes accurate WCAG 2.1 contrast ratios and grades', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBe(21);
    const forest = contrastReport('#1d4e3b');
    expect(forest.bestBg).toBe('#ffffff');
    expect(forest.bestRatio).toBeGreaterThan(9);
    expect(forest.grade).toBe('AAA');

    const neonYellow = contrastReport('#ffff00');
    expect(neonYellow.bestBg).toBe('#121212');
    expect(neonYellow.grade).toBe('AAA');

    const midGrey = contrastReport('#727272');
    expect(midGrey.bestRatio).toBeLessThan(5);
    expect(midGrey.grade).toBe('AA');
    expect(contrastRatio('#999999', '#ffffff')).toBeLessThan(3);
  });

  it('extracts typed hex codes and font names from non-dropped whys while skipping dropped items and negated mentions', () => {
    const entries: Entry[] = [
      mk({
        id: 'e1',
        status: 'chosen',
        rationale: 'Primary ink #1d4e3b on #f4f1ea paper. Heading is Instrument Serif, never Inter.',
      }),
      mk({
        id: 'e2',
        status: 'dropped',
        rationale: 'Rejected #ff00ff and Helvetica.',
      }),
    ];
    const sug = extractBrandSuggestions(entries, undefined, isDroppedEntry);
    expect(sug.hexes.map(h => h.hex)).toEqual(['#1d4e3b', '#f4f1ea']);
    expect(sug.hexes.map(h => h.hex)).not.toContain('#ff00ff');
    expect(sug.fonts.map(f => f.family)).toContain('Instrument Serif');
    expect(sug.fonts.map(f => f.family)).not.toContain('Inter');
    expect(sug.fonts.map(f => f.family)).not.toContain('Helvetica');

    // Already-confirmed hexes and fonts are excluded from suggestions
    const sug2 = extractBrandSuggestions(entries, {
      colours: [{ id: 'c1', name: 'Forest', hex: '#1d4e3b', role: 'primary' }],
      typeScale: [{ id: 't1', role: 'Display', family: 'Instrument Serif' }],
    }, isDroppedEntry);
    expect(sug2.hexes.map(h => h.hex)).toEqual(['#f4f1ea']);
    expect(sug2.fonts.map(f => f.family)).not.toContain('Instrument Serif');
  });

  it('sanitizes BrandSpec strictly and detects brand content', () => {
    const cleaned = cleanBrand({
      client: 'Meadowell',
      version: 'v1.2',
      approval: 'approved',
      colours: [
        { id: 'c1', name: 'Forest', hex: '#1D4E3B', role: 'primary' },
        { id: 'bad', name: 'Invalid', hex: 'not-a-hex', role: 'accent' },
      ],
      typeScale: [{ id: 't1', role: 'Display', family: 'Instrument Serif', weight: '400', size: '42px', lineHeight: '1.1' }],
      voice: { summary: 'Warm, grounded, never salesy.', traits: ['Warm', 'Direct'], dos: ['Lead with craft'], donts: ['Avoid exclamation marks'] },
      pairs: [{ id: 'p1', title: 'Photography', doNote: 'Natural window light', dontNote: 'Harsh studio flash' }],
      logos: [{ id: 'l1', label: 'Primary wordmark', clearSpace: '1× mark height', minSize: '24px', bg: 'light' }],
    });
    expect(cleaned).toBeDefined();
    expect(hasBrandContent(cleaned)).toBe(true);
    expect(cleaned!.colours).toHaveLength(1);
    expect(cleaned!.colours![0].hex).toBe('#1d4e3b');
    expect(cleaned!.approval).toBe('approved');
  });
});

describe('Wave 2 — Item 12: Client-ready guidelines, PDF/HTML, Design Tokens (JSON & CSS), and AI Brand Check', () => {
  const project: ProjectMeta = {
    name: 'Meadowell',
    about: 'Botanical skincare rooted in quiet print craft.',
    brand: {
      client: 'Meadowell Apothecary',
      version: 'v1.0',
      approval: 'approved',
      colours: [
        { id: 'c1', name: 'Forest', hex: '#1d4e3b', role: 'primary' },
        { id: 'c2', name: 'Cream Paper', hex: '#f4f1ea', role: 'surface' },
      ],
      typeScale: [
        { id: 't1', role: 'Display', family: 'Instrument Serif', weight: '400', size: '42px', lineHeight: '1.1' },
        { id: 't2', role: 'Body', family: 'Allo', weight: '400', size: '16px', lineHeight: '1.55' },
      ],
      voice: {
        summary: 'Warm, unhurried, and concrete.',
        traits: ['Warm', 'Unhurried', 'Specific'],
        dos: ['Name real ingredients and textures'],
        donts: ['Never use exclamation marks or hype buzzwords'],
      },
      pairs: [
        { id: 'p1', title: 'Photography', doNote: 'Soft daylight on linen', dontNote: 'Neon studio gradients' },
      ],
      logos: [
        { id: 'l1', label: 'Primary wordmark', clearSpace: '1× mark height', minSize: '24px', bg: 'light' },
      ],
    },
  };
  const entries: Entry[] = [
    mk({ id: 'chosen-1', status: 'chosen', rationale: 'Keep typography generous and calm.' }),
  ];

  it('hides empty sections on client-ready guidelines and renders cover metadata + all 5 brand blocks', () => {
    const std = buildStandards({ entries, projects: [project], scope: 'Meadowell', audience: 'agent', now: NOW });
    expect(cleanStandards(std)?.brand?.client).toBe('Meadowell Apothecary');

    const body = standardsBody(std, { who: 'designer', client: true, by: 'by Jake' });
    expect(body).toContain('Meadowell Apothecary');
    expect(body).toContain('v1.0');
    expect(body).toContain('Approved');
    expect(body).toContain('Forest');
    expect(body).toContain('#1d4e3b');
    expect(body).toContain('Instrument Serif');
    expect(body).toContain('Warm, unhurried, and concrete.');
    expect(body).toContain('Soft daylight on linen');
    expect(body).toContain('Primary wordmark');
    // Empty sections (e.g., Recurring themes, Tried and dropped) are hidden on client guidelines!
    expect(body).not.toContain('No recurring themes yet');
    expect(body).not.toContain('Nothing tried and dropped yet');

    const html = standardsHTML(std);
    expect(html).toContain('@media print');
    expect(html).toContain('Meadowell Apothecary');

    const md = standardsMarkdown(std);
    expect(md).toContain('Client: Meadowell Apothecary');
    expect(md).toContain('## Voice');
    expect(md).toContain('## Do’s and Don’ts');
    expect(md).toContain('## Logos');
  });

  it('exports W3C Design Tokens JSON and CSS custom properties', () => {
    const std = buildStandards({ entries, projects: [project], scope: 'Meadowell', audience: 'agent', now: NOW });
    const jsonStr = designTokensJSON(std);
    const parsed = JSON.parse(jsonStr);
    expect(parsed.color.forest.$value).toBe('#1d4e3b');
    expect(parsed.color.forest.$type).toBe('color');
    expect(parsed.color.forest.$extensions['ghast.contrast'].grade).toBe('AAA');
    expect(parsed.typography.display.$type).toBe('typography');
    expect(parsed.typography.display.$value.fontFamily).toBe('Instrument Serif');

    const css = designTokensCSS(std);
    expect(css).toContain(':root {');
    expect(css).toContain('--color-forest: #1d4e3b;');
    expect(css).toContain('--font-display: "Instrument Serif"');
  });

  it('checks proposals against Brand Voice Don’ts, Do/Don’t pairs, and off-brand hex codes', () => {
    const mem = buildMemory({ entries, projects: [project], scope: 'Meadowell', audience: 'agent', now: NOW });
    const md = memoryMarkdown(mem);
    expect(md).toContain('## Brand voice');
    expect(md).toContain('Never use exclamation marks or hype buzzwords');
    expect(md).toContain('## Do’s and Don’ts');

    const offBrand = checkAgainst(mem, 'Use #ff00ff neon studio gradients and hype buzzwords with exclamation marks');
    expect(offBrand.breaks.some(b => /#ff00ff/i.test(`${b.text} ${b.reason}`))).toBe(true);
    expect(offBrand.breaks.some(b => /brand voice/i.test(b.reason))).toBe(true);
    expect(offBrand.breaks.some(b => /photography/i.test(b.reason))).toBe(true);

    const onBrand = checkAgainst(mem, 'Use #1d4e3b with soft daylight on linen and real ingredients');
    expect(onBrand.keeps.some(k => /#1d4e3b/i.test(`${k.text} ${k.reason}`))).toBe(true);
  });
});

describe('Wave 2 — Item 13: Project description never becomes a synthetic why or principle', () => {
  it('never falls back to project.about in whyOf, waitingForWhy, or standards principles', () => {
    const projects: ProjectMeta[] = [{ name: 'Meadowell', about: 'Warm apothecary identity' }];
    const bare = mk({ id: 'b1', imageFile: 'photo.jpg', rationale: '' });
    expect(whyOf(bare)).toEqual({ text: '', shared: false });
    expect(waitingForWhy([bare], projects, NOW).map(e => e.id)).toEqual(['b1']);
    const std = buildStandards({ entries: [bare], projects, scope: 'Meadowell', audience: 'self', now: NOW });
    expect(std.about).toBe('Warm apothecary identity');
    expect(std.principles.some(p => p.key === 'about:Meadowell')).toBe(false);
  });
});
