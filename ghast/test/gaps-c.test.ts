import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { notesMarkdown, slideDeck, slidesFileSlug } from '../src/core/slides';
import { buildStaticGarden } from '../src/core/staticgarden';
import { Entry } from '../src/core/types';
import { STAFF_GARDENS } from '../service/src/discover';
import { day, explorePage } from '../service/src/pages';
import type { PublicRoom } from '../service/src/app';

// The four parity gaps closed after the 0.8.0 pass: connections as rows on a block,
// owner and age on a garden card, speaker notes on Slides, and a visible library search field.

const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const at = (d: number) => new Date(Date.UTC(2026, 2, 1 + d)).toISOString();
const e = (id: string, o: Partial<Entry> = {}): Entry => ({
  id, kind: 'screenshot', project: 'P', createdAt: at(0), title: id, body: '', rationale: '', alternatives: '', link: '', tags: [], ...o,
} as Entry);

describe('connections are rows, collections stay cards', () => {
  it('draws mentions and citations as quiet text rows under their own heading', () => {
    const parts = read('src/renderer/parts.tsx');
    expect(parts).toMatch(/f-conns-head[\s\S]*Collections <em>\{1 \+ mine\.length\}<\/em>/);
    expect(parts).toMatch(/Collections[\s\S]*f-conns f-coll-list[\s\S]*mine\.map/);
    expect(parts).toMatch(/Connections <em>\{refs\.length \+ cited\.length\}<\/em>/);
    expect(parts).toMatch(/f-conns f-conn-rows[\s\S]*refs\.map\(r => \([\s\S]*Mentioned/);
    expect(parts).toMatch(/f-conn-rows[\s\S]*cited\.map\(c => \([\s\S]*Cited by/);
    // A mention is a line, not a cover card with an avatar placeholder.
    expect(parts).not.toMatch(/refs\.map\(r => collCard/);
    expect(parts).not.toMatch(/cited\.map\(c => collCard/);
    const css = read('src/renderer/surfaces.css');
    expect(css).toMatch(/\.f-conns button > span, \.f-conns button > em \{[^}]*text-overflow: ellipsis/);
    expect(css).toMatch(/\.f-conns button > i \{[^}]*margin-left: auto/);
  });
});

describe('a garden card says who keeps it and when it last changed', () => {
  it('gives every curated garden an owner and an update date', () => {
    expect(STAFF_GARDENS.length).toBeGreaterThan(0);
    for (const g of STAFF_GARDENS) {
      expect(g.owner).toBe('Ghast');
      expect(g.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(day(g.updatedAt)).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/);
    }
    expect(day('2026-12-01')).toBe('Dec 1, 2026');
    expect(day('not a date')).toBe('');
  });

  it('prints the byline on public room cards and curated garden cards', () => {
    const pages = read('service/src/pages.ts');
    expect(pages).toMatch(/const byline = \[r\.name, r\.updatedAt \? `Updated \$\{day\(r\.updatedAt\)\}` : ''\]\.filter\(Boolean\)\.join\(' · '\)/);
    expect(pages).toMatch(/const byline = \[g\.owner, g\.updatedAt \? `Updated \$\{day\(g\.updatedAt\)\}` : ''\]\.filter\(Boolean\)\.join\(' · '\)/);
    expect(pages).toMatch(/<span class="ex-fby">\$\{esc\(byline\)\}<\/span>/);
    expect(pages).toMatch(/<span class="ex-gby">\$\{esc\(byline\)\}<\/span>/);
    expect(pages).toMatch(/\.ex-fby\{[^}]*color:var\(--ink3\)/);
    expect(pages).toMatch(/\.ex-gby\{[^}]*text-overflow:ellipsis/);
    const site = { origin: 'https://ghast.test', home: 'https://ghast.example', fonts: true, card: true, icon: true, app: true };
    const room: PublicRoom = { handle: 'mira', name: 'Mira', slug: 'garden', title: 'Garden', note: '', updatedAt: '2026-12-01T09:00:00.000Z', count: 3, covers: [] };
    const html = explorePage(site, [room]);
    expect(html).toContain('<span class="body-sub">Mira · Updated Dec 1, 2026</span>');
  });
});

describe('speaker notes on Slides', () => {
  const deck = [
    e('one', { title: 'First plate', imageFile: 'a.png', rationale: 'Because the light', notes: 'Say hello first.' }),
    e('two', { title: 'A note', body: 'The words', notes: 'Pause here.' }),
    e('three', { title: 'Blank', body: '   ' }),
  ];

  it('keeps the deck to what can be shown and exports notes as a plain handout', () => {
    expect(slideDeck(deck).map(x => x.id)).toEqual(['one', 'two']);
    expect(slidesFileSlug('Winter Show / 2026')).toBe('winter-show-2026');
    expect(slidesFileSlug('')).toBe('slides');
    const md = notesMarkdown('Winter Show', deck);
    expect(md).toContain('# Winter Show: speaker notes');
    expect(md).toContain('## 1. First plate');
    expect(md).toContain('Because the light');
    expect(md).toContain('Say hello first.');
    expect(md).toContain('## 2. A note');
    expect(md).toContain('Pause here.');
    expect(md).not.toContain('Blank');
  });

  it('saves, toggles and downloads from the Slides view, with N and Escape', () => {
    const slides = read('src/renderer/views/slides.tsx');
    const css = read('src/renderer/views/slides.css');
    expect(slides).toMatch(/import '\.\/slides\.css'/);
    expect(slides).toMatch(/notesMarkdown\(projectName, deck\)/);
    expect(slides).toMatch(/call\('update', e\.id, \{ notes: draft \}\)/);
    expect(slides).toMatch(/ev\.key === 'n' \|\| ev\.key === 'N'/);
    expect(slides).toMatch(/aria-label="Speaker notes"/);
    expect(slides).toMatch(/setTimeout\(\(\) => URL\.revokeObjectURL\(url\), 1000\)/);
    expect(slides).toMatch(/useState\(\(\) => e\?\.notes \?\? ''\)/);
    expect(slides).toMatch(/useLayoutEffect\(\(\) => \{[\s\S]*setDraft\(notes\)/);
    expect(css).toMatch(/\.slide-notes textarea/);
    expect(css).toMatch(/@media \(max-width: 620px\)/);
    expect(read('src/core/types.ts')).toMatch(/notes\?: string;/);
  });

  it('never publishes speaker notes in a static garden or a shared room', () => {
    const secret = 'ONLY-FOR-THE-SPEAKER-7f3a';
    const html = buildStaticGarden({
      title: 'Winter Show',
      entries: [e('one', { title: 'First plate', rationale: 'Because the light', notes: secret })],
      rooms: [],
    });
    expect(html).not.toContain(secret);
    expect(html).not.toMatch(/notes/);
    const online = read('src/main/online.ts'), web = read('src/web/backend.ts');
    expect(online).not.toMatch(/\.notes\b|\bnotes\s*:/);
    expect(web).not.toMatch(/\.notes\b|\bnotes\s*:/);
  });
});

describe('a visible search field in the library head', () => {
  it('is a quiet field in LibHead, wired to the library query and the search page', () => {
    const head = read('src/renderer/views/head.tsx');
    const app = read('src/renderer/app.tsx');
    expect(head).toMatch(/<form\s*\n?\s*className="lib-search"\s*\n?\s*role="search"/);
    expect(head).toMatch(/aria-label="Search the library"/);
    expect(head).toMatch(/placeholder="Search the library"/);
    expect(head).toMatch(/if \(q\) onFind\?\.\(q\)/);
    expect(head).toMatch(/if \(query\) onQuery\(''\)/);
    expect(app).toMatch(/<LibHead title=\{lib === 'blocks' \|\| lib === 'recap' \? 'Library' : libTitle\} facts=\{lib === 'blocks' \? everything : lib === 'projects' \? libFacts : undefined\} query=\{query\} onQuery=\{setQuery\} onFind=\{q => openFind\(q, null\)\} \/>/);
    const css = read('src/renderer/look.css');
    expect(css).toMatch(/\.lib-search\s*\{[^}]*border-radius: 999px/);
    expect(css).toMatch(/\.lib-search:focus-within \{ box-shadow: inset 0 0 0 1px var\(--ink\)/);
    expect(css).toMatch(/@media \(max-width: 640px\)[\s\S]*\.lib-search \{ flex: 1 1 100%; margin-left: 0; \}/);
  });

  it('keeps the palette and topbar search as the keyboard paths', () => {
    const app = read('src/renderer/app.tsx');
    expect(app).toMatch(/\(e\.metaKey \|\| e\.ctrlKey\) && e\.key === 'k'[\s\S]*openPalette\(\)/);
    expect(app).toMatch(/e\.key === '\/' && !focus && !found[\s\S]*openPalette\(\)/);
    expect(app).toMatch(/className="topbar-search-shell"/);
  });
});
