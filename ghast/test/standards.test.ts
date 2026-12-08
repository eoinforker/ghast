// A person's standards (src/core/standards.ts): a project, or the whole
// library, read as its own guidelines from the design memory. Every claim
// cites its blocks; the person's edits are the memory's; what leaves the
// computer never carries what they struck out, a suggestion they did not
// accept, a block marked never share, a project kept on this computer only,
// or the examples; and the same document is Markdown, a printable page, a
// published page and an agent's tool.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { addOwn, buildMemory, fromRecords, pin, reword, strike, suggest } from '../src/core/memory';
import { MEMORY_TOOLS, callMemoryTool, narrow } from '../src/core/memorytools';
import { ROOMS_KEY } from '../src/core/rooms';
import {
  EMPTY, SECTIONS, Standards, buildStandards, citedBy, cleanStandards, ensureStandardsRoom, howMade, nextStep, scopeOfRoom, shareableStandards, standardsBody, standardsHTML,
  standardsMarkdown, standardsRoomOf,
} from '../src/core/standards';
import { STANDARDS_CSS } from '../src/core/standardslook';
import { Entry, ProjectMeta, newEntry } from '../src/core/types';

const demo: Entry[] = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'Resources', 'Demo', 'entries.json'), 'utf8'));
// The example project, kept as the person's own (as the e2e does).
const mine = demo.filter(e => e.project === 'Margin').map(e => { const x = { ...e }; delete x.example; return x; });
const NOW = Date.parse('2026-12-08T12:00:00Z');
let n = 0;
const block = (fields: Partial<Entry>, project = 'Studio'): Entry => Object.assign(newEntry(fields.kind ?? 'capture', project, new Date(Date.parse('2026-11-01T10:00:00Z') + (n++) * 86_400_000)), fields);

describe('standards: built from the memory, every claim citing its blocks', () => {
  const s = buildStandards({ entries: mine, scope: 'Margin', audience: 'self', now: NOW });
  const m = buildMemory({ entries: mine, scope: 'Margin', audience: 'self', now: NOW });

  it('has the memory’s principles, in the person’s own sentences, each citing at most four blocks', () => {
    expect(s.principles.map(p => p.text)).toEqual(m.principles.filter(p => !p.suggested).map(p => p.text));
    expect(s.principles.length).toBeGreaterThan(5);
    for (const p of s.principles) {
      expect(p.said).toBe(true);
      expect(p.cites.length).toBeGreaterThan(0);
      expect(p.cites.length).toBeLessThanOrEqual(4);
    }
    expect(s.principles.find(p => p.text === 'Any capture should take less time than the thought it records.')?.basis).toMatch(/Tagged principle/);
  });

  it('counts what it was made from, and says no model wrote it', () => {
    expect(s.captures).toBe(m.blocks); expect(s.worded).toBe(m.worded);
    expect(howMade(s)).toBe(`From ${m.blocks} captures, ${m.worded} with a why. No model wrote it.`);
    expect(s.example).toBe(false);
  });

  it('has decisions newest first and dead ends, once each, each citing the block it is from', () => {
    expect(s.decisions.length).toBeGreaterThan(3);
    expect(s.decisions.map(d => d.cite.at)).toEqual([...s.decisions.map(d => d.cite.at)].sort().reverse());
    expect(s.decisions.some(d => d.title === 'No stars, words instead' && /Star the important captures/.test(d.alternatives))).toBe(true);
    const keys = s.deadEnds.map(d => `${d.cite.id}:${d.how}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(s.deadEnds.some(d => /Scale study 4/.test(d.what))).toBe(true);
    for (const d of s.deadEnds) expect(d.why).not.toBe(d.what);
  });

  it('takes the palette from kept pictures and the type from the person’s words, with where each was seen', () => {
    const a = block({ imageFile: 'a.png', rationale: 'warm orange, quiet otherwise', colours: ['#e85d3a', '#fcfbf9'] });
    const b = block({ imageFile: 'b.png', rationale: 'same orange again', colours: ['#e95f3c', '#111111'] });
    const c = block({ rationale: 'Inter is too cold here, Söhne reads warmer' });
    const t = buildStandards({ entries: [a, b, c], scope: 'Studio', audience: 'self', now: NOW });
    const orange = t.palette.find(x => x.cites.length === 2)!;
    expect(orange.cites.map(x => x.id).sort()).toEqual([a.id, b.id].sort());
    expect(t.type.map(x => x.name).sort()).toEqual(['Inter', 'Söhne']);
    expect(t.type.every(x => x.cites[0].id === c.id)).toBe(true);
  });

  it('cites every block it stands on once, and every one is in scope', () => {
    const ids = citedBy(s);
    expect(new Set(ids).size).toBe(ids.length);
    const here = new Set(mine.map(e => e.id));
    for (const id of ids) expect(here.has(id)).toBe(true);
  });
});

describe('standards: the person’s edits are the memory’s', () => {
  const key = 'c:motion';
  it('pins, strikes, rewords and adds, and the page shows each; what is struck stays for the person and leaves nobody else', () => {
    let e = pin({ pinned: [], struck: [], words: {}, own: [] }, 'c:quiet');
    e = strike(e, key);
    e = reword(e, 'r:226D4B5E-5D9C-4D93-A6B6-3E7E2C9F0E01', 'ignored, no such principle');
    e = addOwn(e, 'Type does the work before colour does.', '2026-12-01T10:00:00Z', 'Margin', 'own:test1');
    e = suggest(e, [{ text: 'Quiet by default, loud only when asked.', ids: [mine[3].id, mine[4].id], at: '2026-12-02T10:00:00Z', project: 'Margin' }]);
    const self = buildStandards({ entries: mine, scope: 'Margin', edits: e, audience: 'self', now: NOW });
    expect(self.principles[0].pinned || self.principles[0].from === 'yours').toBe(true);
    expect(self.principles.find(p => p.key === 'own:test1')?.text).toBe('Type does the work before colour does.');
    expect(self.principles.find(p => p.key === key)?.struck).toBe(true);
    expect(self.principles.at(-1)?.struck).toBe(true);
    // A model's suggestion waits on the Memory page; it is never on the standards until accepted.
    expect(self.principles.some(p => p.from === 'suggested')).toBe(false);
    const other = buildStandards({ entries: mine, scope: 'Margin', edits: e, audience: 'agent', now: NOW });
    expect(other.principles.some(p => p.key === key)).toBe(false);
    // Its Markdown and its page never carry the struck principle, even when built for the person.
    expect(standardsMarkdown(self)).not.toContain('Slow in, no bounce.');
    expect(standardsBody(self)).not.toContain('Slow in, no bounce.');
  });

  it('says so when a model’s accepted suggestion is in it', () => {
    let e = suggest({ pinned: [], struck: [], words: {}, own: [] }, [{ text: 'Quiet by default, loud only when asked.', ids: [mine[3].id, mine[4].id], at: '2026-12-02T10:00:00Z', project: 'Margin' }]);
    e = { ...e, suggested: e.suggested!.map(x => ({ ...x, accepted: true })) };
    const s = buildStandards({ entries: mine, scope: 'Margin', edits: e, audience: 'agent', now: NOW });
    expect(s.suggested).toBe(1);
    expect(howMade(s, 'designer')).toMatch(/No model wrote it, except 1 principle a model suggested and the designer accepted\./);
    const p = s.principles.find(x => x.from === 'suggested')!;
    expect(p.said).toBe(false);
    // Not the person's words, so not in their italic.
    expect(standardsBody(s)).toContain(`<p class="std-pt ghast">${p.text}</p>`);
  });
});

describe('standards: empty and thin say what to do next, in one line', () => {
  it('for nothing, no reasons, no principle, and a few reasons', () => {
    const none = buildStandards({ entries: [], scope: 'New', audience: 'self', now: NOW });
    expect(nextStep(none)).toBe('Nothing kept in New yet. Capture something, and add one line about why.');
    expect(nextStep(buildStandards({ entries: [], scope: null, audience: 'self', now: NOW }))).toMatch(/^Nothing of your own yet\./);
    const quiet = buildStandards({ entries: [block({ imageFile: 'x.png', favorite: true }, 'New')], scope: 'New', audience: 'self', now: NOW });
    expect(nextStep(quiet)).toBe('No reasons yet. Add one line of why to a capture, and the standards begin.');
    const one = buildStandards({ entries: [block({ rationale: 'The grid is tighter now.' }, 'New')], scope: 'New', audience: 'self', now: NOW });
    expect(nextStep(one)).toMatch(/^Thin so far: 1 reason, and no principle yet\./);
    const few = buildStandards({ entries: [block({ rationale: 'Never a spinner here.', tags: ['principle'] }, 'New'), block({ rationale: 'calm' }, 'New')], scope: 'New', audience: 'self', now: NOW });
    expect(nextStep(few)).toBe('Thin so far: 2 reasons. A few more whys will fill this in.');
    expect(nextStep(buildStandards({ entries: mine, scope: 'Margin', audience: 'self', now: NOW }))).toBe('');
    // Every empty section says what fills it, on the page and in the Markdown.
    const page = standardsBody(none), md = standardsMarkdown(none);
    for (const x of SECTIONS) { expect(page).toContain(EMPTY[x.id].replace(/“/g, '“')); expect(md).toContain(EMPTY[x.id]); }
  });
});

describe('standards: what leaves the computer', () => {
  const projects: ProjectMeta[] = [{ name: 'Margin' }, { name: 'Diary', localOnly: true }, { name: 'Glasshouse', example: true }];
  const secret = mine.find(e => /no spinners pls/.test(e.rationale))!;
  const entries = [...mine.map(e => e.id === secret.id ? { ...e, neverShare: true } : e), block({ rationale: 'Never a spinner anywhere, ever.', tags: ['principle'] }, 'Diary'),
    ...demo.filter(e => e.project === 'Glasshouse')];

  it('never a block marked never share, and only the blocks it cites, in order', () => {
    const r = shareableStandards({ entries, projects, rooms: [], edits: undefined, now: NOW }, 'Margin');
    if ('error' in r) throw new Error(r.error);
    expect(JSON.stringify(r.doc)).not.toContain(secret.id);
    expect(standardsMarkdown(r.doc)).not.toContain('no spinners pls');
    expect(r.entries.map(e => e.id)).toEqual(citedBy(r.doc));
    expect(r.entries.some(e => e.neverShare)).toBe(false);
  });

  it('never a project kept on this computer only, nor an example', () => {
    expect(shareableStandards({ entries, projects, rooms: [], edits: undefined }, 'Diary')).toEqual({ error: 'This project is kept on this computer only. Turn that off to share its standards.' });
    expect('error' in shareableStandards({ entries, projects, rooms: [], edits: undefined }, 'Glasshouse')).toBe(true);
    expect('error' in shareableStandards({ entries, projects, rooms: [], edits: undefined }, 'Nowhere')).toBe(true);
    const all = shareableStandards({ entries, projects, rooms: [], edits: undefined, now: NOW }, null);
    if ('error' in all) throw new Error(all.error);
    expect(all.entries.every(e => e.project === 'Margin')).toBe(true);
    expect(JSON.stringify(all.doc)).not.toMatch(/Never a spinner anywhere/);
  });

  it('is published through a room of its own, made once for each scope', () => {
    const one = ensureStandardsRoom([], 'Margin');
    expect(one.room).toMatchObject({ title: 'Margin standards', kind: 'guidelines', standards: 'Margin' });
    expect(ensureStandardsRoom(one.rooms, 'Margin').room.id).toBe(one.room.id);
    const all = ensureStandardsRoom(one.rooms, null);
    expect(all.rooms).toHaveLength(2);
    expect(all.room.title).toBe('My standards');
    expect(scopeOfRoom(all.room)).toBeNull(); expect(scopeOfRoom(one.room)).toBe('Margin');
    expect(standardsRoomOf(all.rooms, null)?.id).toBe(all.room.id);
    expect(ROOMS_KEY).toBe('@rooms');
  });

  it('never reads its own room back as rules: what a published page cites does not become a principle of its own', () => {
    const before = buildStandards({ entries: mine, scope: 'Margin', audience: 'self', now: NOW });
    const { room } = ensureStandardsRoom([], 'Margin');
    const after = buildStandards({ entries: mine, scope: 'Margin', rooms: [{ ...room, ids: citedBy(before) }], audience: 'self', now: NOW });
    expect(after.principles.map(p => p.text)).toEqual(before.principles.map(p => p.text));
    expect(after.principles.some(p => /Margin standards/.test(p.basis))).toBe(false);
  });

  it('is known for what it is in the private copy too, so the memory an agent reads through the account is the same', () => {
    const { room } = ensureStandardsRoom([], 'Margin');
    const got = fromRecords([{ kind: 'room', id: room.id, fields: { ...room, ids: citedBy(buildStandards({ entries: mine, scope: 'Margin', audience: 'agent', now: NOW })) } }]);
    expect(got.rooms[0].standards).toBe('Margin');
    const viaAccount = buildStandards({ entries: mine, scope: 'Margin', rooms: got.rooms, audience: 'agent', now: NOW });
    expect(viaAccount.principles.map(p => p.text)).toEqual(buildStandards({ entries: mine, scope: 'Margin', audience: 'agent', now: NOW }).principles.map(p => p.text));
  });

  it('is kept by the service only as clean data: nothing struck, no bad colour, no stray field, every word cut to length', () => {
    const r = shareableStandards({ entries, projects, rooms: [], edits: undefined, now: NOW }, 'Margin');
    if ('error' in r) throw new Error(r.error);
    expect(cleanStandards(JSON.parse(JSON.stringify(r.doc)))).toEqual(r.doc);
    expect(cleanStandards(null)).toBeNull(); expect(cleanStandards({ v: 2 })).toBeNull(); expect(cleanStandards([])).toBeNull();
    const hostile: any = { v: 1, scope: 'X', built: 'nope', captures: -4, worded: 1.5, extra: 'x', __proto__: { polluted: true },
      principles: [{ text: 'Struck.', struck: true }, { text: '<script>alert(1)</script>'.repeat(40), cites: [{ id: '../../etc', at: 'x' }, { id: 'ok-1', at: '2026-01-01', title: 't' }] }],
      palette: [{ hex: 'red' }, { hex: '#ABCDEF', cites: [] }, { hex: 'url(x)' }], type: [{ name: '' }], decisions: [{ title: 'D', cite: { id: 'a b' } }], deadEnds: [{ what: 'W', how: 'exploded', cite: { id: 'z' } }] };
    const c = cleanStandards(hostile)!;
    expect(c.captures).toBe(0); expect(c.worded).toBe(0); expect(c.built).toBe('1970-01-01T00:00:00.000Z');
    expect(c.principles).toHaveLength(1); expect(c.principles[0].text.length).toBe(300); expect(c.principles[0].cites.map(x => x.id)).toEqual(['ok-1']);
    expect(c.palette).toEqual([{ hex: '#abcdef', cites: [] }]);
    expect(c.type).toEqual([]); expect(c.decisions).toEqual([]);
    expect(c.deadEnds[0].how).toBe('dropped');
    expect((c as any).extra).toBeUndefined(); expect(({} as any).polluted).toBeUndefined();
    // And drawn, every word is text: nothing runs.
    expect(standardsBody(c)).not.toContain('<script>');
  });
});

describe('standards: the same document as Markdown, a printable page and an agent’s tool', () => {
  const s = buildStandards({ entries: mine, scope: 'Margin', projects: [{ name: 'Margin', about: 'A Mac app that keeps a <designer’s> process.' }], audience: 'agent', now: NOW });

  it('as Markdown: the five sections, the person’s words in quotes, each line citing its blocks, and how it was made', () => {
    const md = standardsMarkdown(s);
    expect(md.split('\n')[0]).toBe('# Margin: standards');
    for (const h of ['## Principles', '## Palette', '## Type', '## Decisions', '## Dead ends']) expect(md).toContain(h);
    expect(md).toContain('1. “Page stays light until you click the video.”');
    expect(md).toMatch(/\[[0-9A-F]{8} · 2026-\d\d-\d\d\] /);
    expect(md).toMatch(/How this was made: From \d+ captures, \d+ with a why\. No model wrote it\./);
    const withPics = standardsMarkdown(s, { media: id => `captures/${id}.png` });
    expect(withPics).toMatch(/!\[\]\(captures\/[0-9A-F-]+\.png\)/);
  });

  it('as a page: escaped, scripts never, italic only where the words are the person’s, light and dark, printable', () => {
    const html = standardsHTML(s, { pic: id => ({ src: `captures/${id}.png` }), fonts: 'fonts/' });
    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain('A Mac app that keeps a &lt;designer’s&gt; process.');
    expect(html).not.toMatch(/<script/i);
    expect(html).toContain("default-src 'none'");
    expect(html).toContain('prefers-color-scheme:dark');
    expect(html).toContain('@media print');
    expect(html).toContain('url("fonts/bricolage-grotesque.woff2")');
    expect(html).toMatch(/<img src="captures\/[0-9A-F-]+\.png"/);
    // Every principle the person said is in the italic class; Ghast's words are not.
    expect(html.match(/<p class="std-pt">/g)?.length).toBe(s.principles.length);
    expect(html).toContain('<p class="std-lede said">');
    expect(html).toContain('Words in italics are the designer’s own.');
    const page = standardsBody(s, { href: id => `/mira/margin-standards/${id}` });
    expect(page).toMatch(/<a class="std-thumb" href="\/mira\/margin-standards\/[0-9A-F-]+"/);
  });

  it('in the system: tokens only, two radii, no shadow with a blur, no uppercase, italic only in the serif', () => {
    expect(STANDARDS_CSS).not.toMatch(/text-transform|gradient|backdrop-filter|blur\(|drop-shadow/);
    for (const m of STANDARDS_CSS.matchAll(/border-radius:([^;}]+)/g)) expect(['var(--r)', '999px', '50%']).toContain(m[1].trim());
    for (const m of STANDARDS_CSS.matchAll(/font:([^;}]+)/g)) expect(m[1]).toMatch(/var\(--(display|argue|serif|sans|mono)\)/);
    for (const m of STANDARDS_CSS.matchAll(/font:italic[^;}]*/g)) expect(m[0]).toMatch(/var\(--serif\)/);
    for (const m of STANDARDS_CSS.matchAll(/box-shadow:([^;}]+)/g)) expect(m[1]).toMatch(/^(inset )?0 0 0 1px var\(--line\)$/);
  });

  it('as an agent’s tool: get_standards, after the tools that were there, never what the grant leaves out', () => {
    expect(MEMORY_TOOLS.map(t => t.name).slice(-2)).toEqual(['check_against_memory', 'get_standards']);
    const secret = mine.find(e => /no spinners pls/.test(e.rationale))!;
    const src = { ...narrow({ entries: mine.map(e => e.id === secret.id ? { ...e, neverShare: true } : e), projects: [{ name: 'Margin' }], rooms: [] }, ['Margin']), edits: strike({ pinned: [], struck: [], words: {}, own: [] }, 'c:motion'), allowed: ['Margin'], now: NOW };
    const a = callMemoryTool('get_standards', { project: 'margin' }, src);
    expect(a.project).toBe('Margin');
    expect(a.text).toMatch(/^# Margin: standards/);
    expect(a.text).not.toContain('Slow in, no bounce.');
    expect(a.cited).not.toContain(secret.id);
    expect(a.cited.length).toBeGreaterThan(10);
    expect(a.text).toContain('This agent may read only: Margin.');
  });
});

void ({} as Standards);
