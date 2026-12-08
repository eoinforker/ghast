// Design memory as rules: what is learned from an archive, that every claim
// cites the blocks it stands on, the person's edits, what an agent may never
// see, checking a proposal, and reading the private copy's records as data.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  NO_EDITS, READ_AGAIN_SYSTEM, accept, addOwn, buildMemory, checkAgainst, checkMarkdown, citedIn, cleanEdits, dismiss, fromRecords, memoryMarkdown, pin, readAgainLines, readSuggestions, removeOwn, reword, strike, suggest,
} from '../src/core/memory';
import { MEMORY_TOOLS, agentConfigs, callMemoryTool, narrow } from '../src/core/memorytools';
import { Entry, displayTitle, newEntry } from '../src/core/types';
import { GhastMCP, READS_FILE } from '../src/mcp/server';

const demo: Entry[] = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'Resources', 'Demo', 'entries.json'), 'utf8'));
const NOW = Date.parse('2026-12-08T12:00:00Z');
let n = 0;
const block = (fields: Partial<Entry>, project = 'Studio'): Entry => {
  const e = newEntry(fields.kind ?? 'capture', project, new Date(Date.parse('2026-11-01T10:00:00Z') + (n++) * 86_400_000));
  return Object.assign(e, fields);
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const byId = new Map(demo.map(e => [e.id, e]));
/** The person's own words on a block, as memory may quote them: the why, and a decision's or a note's text. */
const ownWords = (e: Entry) => norm(`${e.rationale ?? ''} ${e.kind === 'decision' || e.kind === 'note' ? e.body ?? '' : ''}`);
/** Every name a block goes by: its title, its frame's label, what a model called it, the tab it is filed under. */
const names = new Set(demo.flatMap(e => [e.title, e.label, displayTitle(e), e.ai?.title, e.ai?.topic, e.tab]).filter((x): x is string => !!x).map(norm));

describe('design memory: principles read like the person wrote them', () => {
  for (const scope of ['Margin', 'Umbrella']) {
    it(`in ${scope}, every principle is one of the person’s own sentences, from a block it cites, never a title, a fragment, a template or a word count`, () => {
      const m = buildMemory({ entries: demo, scope, audience: 'agent', now: NOW });
      expect(m.principles.length).toBeGreaterThanOrEqual(2);
      for (const p of m.principles) {
        // The lines the integration review found, and every template like them.
        expect(p.text).not.toMatch(/^(Keeps coming back to|Chooses |Says no to |Always |Turns work down for being)/);
        expect(p.text).not.toMatch(/capture\/margin\/work|over screenshot of words|text should read as WORDS over/i);
        // Never a block's title or label ("how might we", "ref type", "Under five seconds"), nor a topic.
        expect(names.has(norm(p.text)), p.text).toBe(false);
        // A whole sentence: three words or more, a capital, a full stop, not a question.
        expect(p.text, p.text).toMatch(/^[A-Z0-9“"]/);
        expect(p.text, p.text).toMatch(/[.!…]$/);
        expect((p.text.match(/[A-Za-z]+/g) ?? []).length, p.text).toBeGreaterThanOrEqual(3);
        // Theirs, word for word, in a block it cites.
        expect(p.said).toBe(true);
        expect(p.cites.some(c => ownWords(byId.get(c.id)!).includes(norm(p.text))), p.text).toBe(true);
        // Two blocks or more, or marked by the person.
        if (p.from === 'pattern') expect(p.cites.length, p.text).toBeGreaterThanOrEqual(2);
        else expect(p.from).toBe('rule');
        if (p.from === 'rule') expect(byId.get(p.key.slice(2))!.tags).toContain('principle');
      }
    });
  }

  const m = buildMemory({ entries: demo, scope: 'Margin', audience: 'agent', now: NOW });
  const find = (key: string) => m.principles.find(p => p.key === key)!;
  const ids = (p: { cites: { id: string }[] }) => p.cites.map(c => c.id.slice(0, 8));

  it('says a marked rule in its own sentence, with its title only as what it is about, and cites the whys that say the same', () => {
    const fast = m.principles.find(p => p.about === 'Under five seconds')!;
    expect(fast).toMatchObject({ from: 'rule', said: true, text: 'Any capture should take less time than the thought it records.' });
    expect(fast.basis).toMatch(/^Tagged principle, and said in \d+ more reasons$/);
    // "5 fields for a 5 sec thing?? no" and "card gone instantly, no waiting" are the same idea in other words.
    expect(ids(fast)).toEqual(expect.arrayContaining(['226D4B5E', '46D8D75B', 'EEE4A209']));
    expect(m.principles.find(p => p.about === 'Context for free')!.text).toBe('The designer only adds the why.');
    expect(m.principles.find(p => p.about === 'Seamless, but intentional')!.text).toBe('Every feature balances being as seamless as possible with capturing intention.');
  });

  it('finds an idea the whys keep coming back to by meaning, not by the same word, and cites every block that says it', () => {
    // "groups not folders", "blocks connect w/o folders", "clusters emerge, folders are imposed": one idea, three ways.
    const folders = find('c:folders');
    expect(folders.text).toBe('Groups not folders.');
    expect(ids(folders).sort()).toEqual(['B83850B7', 'F5A06E2B', 'F866BA90']);
    // "no bounce", "too jumpy", "no jumps", "kinda robotic", "smooth", "gentle slowdown": smooth motion.
    expect(ids(find('c:motion')).sort()).toEqual(['0D5A70ED', '12328270', '2BC23521', '4C9B7AC6', '52AA90A2', 'FD1D11A6']);
    expect(find('c:motion').text).toBe('Slow in, no bounce.');
    expect(find('c:quiet').cites.map(c => c.id.slice(0, 8))).toEqual(expect.arrayContaining(['1F545521', '293F7CCB', '08CF8354', '73814666']));
    expect(find('c:words').text).toMatch(/^(Kept as words not a screenshot|Text should read as WORDS not a screenshot of words)\.$/);
    expect(find('c:authorship').text).toBe('Margin doesn\'t write the case study.');
    // Ranked by how much stands behind each: the most said first among those Ghast found.
    const found = m.principles.filter(p => p.from === 'pattern').map(p => p.cites.length);
    expect(found[0]).toBeGreaterThanOrEqual(found[found.length - 1]);
  });

  it('makes no principle of a word that only recurs, of an idea said once, or of what the person changed their mind on', () => {
    const keys = m.principles.map(p => p.key);
    // "capture", "margin", "work" are in dozens of whys: words, not principles.
    expect(m.principles.some(p => /^t:/.test(p.key))).toBe(false);
    // "no spinners pls" is said once: no principle, but it still counts when a proposal is checked (below).
    expect(keys).not.toContain('c:spinner');
    expect(m.evidence!.find(v => v.concept === 'spinner')).toMatchObject({ stance: -1, cites: [expect.objectContaining({ id: expect.stringMatching(/^A04DF4DE/) })] });
    // Auto capture went off, then came back quieter: the newest says otherwise, so there is no principle against it.
    expect(keys).not.toContain('c:auto-capture:no');
    // "parking spatial for now" is not settled, and "time first" is two words: better no principle about time than a poor one.
    expect(m.principles.some(p => /for now/i.test(p.text))).toBe(false);
  });

  it('cites every claim with the block’s id, date, project and the person’s own words', () => {
    const m = buildMemory({ entries: demo, scope: 'Margin', audience: 'agent', now: NOW });
    const byId = new Map(demo.map(e => [e.id, e]));
    for (const p of m.principles.filter(p => p.from !== 'yours')) {
      expect(p.cites.length).toBeGreaterThan(0);
      for (const c of p.cites) {
        const e = byId.get(c.id)!;
        expect(e).toBeTruthy();
        expect(c.at).toBe(e.createdAt.slice(0, 10));
        expect(c.project).toBe('Margin');
        // The words quoted are theirs: from their why, or a decision's text.
        if (c.words) expect((e.rationale + ' ' + e.body).replace(/\s+/g, ' ')).toContain(c.words.replace(/…$/, ''));
      }
    }
    expect(citedIn(m).every(id => byId.has(id))).toBe(true);
  });

  it('finds decisions with what else was considered, and dead ends with their reasons', () => {
    const m = buildMemory({ entries: demo, scope: 'Margin', audience: 'agent', now: NOW });
    const stars = m.decisions.find(d => d.title === 'No stars, words instead')!;
    expect(stars.alternatives).toBe('Star the important captures and filter by stars.');
    expect(stars.why).toMatch(/killed stars/);
    // "Chose X over Y because their words", only when the block says all three.
    expect(stars.text).toBe('Chose “No stars, words instead” over “Star the important captures and filter by stars” because “killed stars. a star says nothing later, 3 words of why do”');
    expect(m.decisions.find(d => d.title === 'Auto capture off, for now')!.text).toBe('Chose “Auto capture off, for now” over “Capture every few minutes” or “Capture on every Figma change” because “auto capture off for now. nudge instead, ask once after a quiet stretch”');
    // A title that asks ("Who it's for") names no choice; a decision with nothing else considered chose over nothing: just their words.
    expect(m.decisions.find(d => d.title === 'Who it\'s for')!.text).toBe('Who it\'s for: “designers + design students who have to explain how they got there. not managers. not yet”');
    expect(m.decisions.find(d => d.title === 'Under five seconds')!.text).toBe('Under five seconds: “if it takes longer than the thought itself nobody will do it”');
    for (const d of m.decisions) if (d.text!.startsWith('Chose ')) { expect(d.alternatives).toBeTruthy(); expect(d.why).toBeTruthy(); }
    // A dead end reads the same way: chosen over, when a decision says so; otherwise their words.
    expect(m.rejected.find(r => r.how === 'considered' && /Star the important/.test(r.what))!.text).toBe(stars.text);
    expect(m.rejected.find(r => /Scale study 4/.test(r.what))!.text).toBe('Dropped “Scale study 4: one even rhythm”: “too even, can\'t tell busy days from quiet ones. dead end”');
    expect(m.rejected.some(r => r.how === 'considered' && /Star the important captures/.test(r.what))).toBe(true);
    expect(m.rejected.some(r => r.how === 'dropped' && /Scale study 4/.test(r.what) && /dead end/.test(r.why))).toBe(true);
    // Type named in their words, and whether it was spoken well of.
    expect(m.type.find(t => t.name === 'DM Mono')).toMatchObject({ liked: false });
    expect(m.references.some(r => /Are\.na/.test(r.title))).toBe(true);
  });

  it('is the same every time for the same archive, and says when the scope is an example', () => {
    const a = buildMemory({ entries: demo, scope: 'Umbrella', audience: 'agent', now: NOW, projects: [{ name: 'Umbrella', example: true }] }), b = buildMemory({ entries: [...demo].reverse(), scope: 'Umbrella', audience: 'agent', now: NOW, projects: [{ name: 'Umbrella', example: true }] });
    expect(memoryMarkdown(a)).toBe(memoryMarkdown(b));
    expect(a.example).toBe(true);
    expect(memoryMarkdown(a)).toMatch(/example project that came with Ghast/);
    // The whole archive is the person's own work only: the examples are never counted as theirs.
    expect(buildMemory({ entries: demo.map(e => ({ ...e, example: true })), scope: null, audience: 'agent', now: NOW }).blocks).toBe(0);
  });

  it('takes colours from kept pictures, each colour citing the pictures it came from', () => {
    const a = block({ imageFile: 'a.png', rationale: 'warm and quiet', colours: ['#e85d3a', '#fcfbf9'] });
    const b = block({ imageFile: 'b.png', rationale: 'same orange', colours: ['#e95f3c', '#111111'] });
    const c = block({ imageFile: 'c.png', origin: 'auto', colours: ['#00ff00'] }); // automatic, no words: not kept work
    const m = buildMemory({ entries: [a, b, c], scope: 'Studio', audience: 'self', now: NOW });
    const orange = m.palette.find(s => s.cites.length === 2)!;
    expect(orange.cites.map(x => x.id).sort()).toEqual([a.id, b.id].sort());
    expect(m.palette.some(s => s.hex === '#00ff00')).toBe(false);
  });
});

describe('design memory: the example project shows what Ghast is for', () => {
  // The colours the window reads from each picture, as site/scripts/covers.cjs read them the app's way in Chromium.
  const { pictures } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'site', 'src', 'covers.json'), 'utf8'));
  const coloured = demo.map(e => { const n = (e.imageFile || '').replace(/^demo-/, '').replace(/\.jpg$/, ''); return pictures[n] ? { ...e, colours: pictures[n] } : e; });
  const u = buildMemory({ entries: coloured, scope: 'Umbrella', audience: 'agent', now: NOW, projects: [{ name: 'Umbrella', example: true }] });
  const umbrella = demo.filter(e => e.project === 'Umbrella');

  it('ships every picture it names, once, dated in the weeks the work happened', () => {
    const images = path.join(__dirname, '..', '..', 'Resources', 'Demo', 'images');
    expect(umbrella).toHaveLength(44);
    expect(new Set(umbrella.map(e => e.id)).size).toBe(44);
    for (const e of umbrella) {
      expect(e.id).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-5[0-9A-F]{3}-[0-9A-F]{4}-[0-9A-F]{12}$/);
      expect(e.createdAt, e.id).toMatch(/^2026-03-\d\dT\d\d:\d\d:00Z$/);
      if (e.imageFile) { expect(e.imageFile).toMatch(/^demo-[a-z0-9-]+\.jpg$/); expect(fs.existsSync(path.join(images, e.imageFile.slice(5))), e.imageFile).toBe(true); }
    }
    // The brand, type and interface work: pictures drawn as design artefacts, each kept with a why. What was seen in them is a fact, and names no model.
    const designed = ['brand-moodboard', 'brand-colour', 'type-newsreader', 'type-poppins', 'type-dm-sans', 'card-annotation', 'toolbar-states', 'nudge-break', 'privacy-panel', 'share-draft', 'first-run', 'brand-mark', 'poster-ask', 'poster-yours'];
    for (const n of designed) {
      const e = umbrella.find(x => x.imageFile === `demo-${n}.jpg`)!;
      expect(e, n).toBeTruthy(); expect(e.rationale, n).toBeTruthy(); expect(e.ai?.seen, n).toBeTruthy(); expect(e.ai?.model, n).toBeUndefined();
    }
    expect(umbrella.filter(e => e.imageFile).length).toBe(36);
    expect(Object.keys(pictures).sort()).toEqual(umbrella.filter(e => e.imageFile).map(e => e.imageFile!.slice(5, -4)).sort());
  });

  it('finds seven principles, each one of the designer’s sentences said in two reasons or more', () => {
    expect(u.example).toBe(true);
    expect(u.principles.map(p => [p.key, p.text])).toEqual([
      ['c:quiet', 'Umbrella stays quiet until the chat needs it.'],
      ['c:dark-pattern', 'Calm and easy to dismiss.'],
      ['c:surveillance:no', 'No tracking, no reports to parents.'],
      ['c:authorship', 'The chat stays theirs.'],
      ['c:notification:no', 'No badges on the icon, no pings.'],
      ['c:honest', 'Never hide what we changed.'],
      ['c:dashboard:no', 'Nobody reads a dashboard in the middle of a conversation.'],
    ]);
    for (const p of u.principles) {
      expect(p.from, p.text).toBe('pattern');
      expect(p.cites.length, p.text).toBeGreaterThanOrEqual(2);
      for (const c of p.cites) expect(c.words, `${p.text}: ${c.title}`).toBeTruthy();
      expect(p.cites.some(c => ownWords(byId.get(c.id)!).includes(norm(p.text))), p.text).toBe(true);
    }
    expect(u.principles.find(p => p.key === 'c:quiet')!.cites.length).toBe(6);
  });

  it('finds five decisions and four dead ends, in the designer’s words', () => {
    expect(u.decisions.map(d => d.title)).toEqual([
      'Orange means we stepped in', 'Every idea sits between lightweight and heavy-handed', 'Newsreader speaks, DM Sans works', 'Final presentation slide deck prep', 'It’s called Umbrella',
    ]);
    expect(u.decisions[0].text).toBe('Chose “Orange means we stepped in” over “A traffic light: green, amber, red” because “Red and green turn every reply into a grade. One orange, used only when Umbrella steps in, says enough.”');
    expect(u.rejected.map(r => [r.how, r.what])).toEqual([
      ['considered', 'A traffic light: green, amber, red.'], ['dropped', 'popups'], ['dropped', 'Specimen: Poppins'], ['dropped', 'card variants'],
    ]);
    for (const r of u.rejected) expect(r.why, r.what).toBeTruthy();
  });

  it('reads the palette from designed pictures, the newest first: the brand’s orange, blush, plum and paper, then ink', () => {
    expect(u.palette.map(s => s.hex)).toEqual(['#f2612c', '#f7d4c1', '#3e293c', '#fcf4ee', '#131518', '#bebebe']);
    // Real colour, not a ramp of greys: three of them are clearly coloured.
    const chroma = (h: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return Math.max(r, g, b) - Math.min(r, g, b); };
    expect(u.palette.filter(s => chroma(s.hex) >= 20).length).toBeGreaterThanOrEqual(3);
    expect(u.palette[0].cites.map(c => c.title)).toEqual(['Poster: Your chats stay yours', 'Poster: Ask it anything', 'Mark: one arc', 'Hero']);
  });

  it('names the type in use from the reasons, and the face that was turned down', () => {
    expect(u.type.map(t => [t.name, t.liked, t.cites.length])).toEqual([['Newsreader', true, 4], ['DM Sans', true, 2], ['Poppins', false, 1]]);
    expect(memoryMarkdown(u)).toMatch(/## Type, as named\n- Newsreader .*\n- DM Sans .*\n- Poppins \(spoken of as not right\)/);
  });

  it('checks a proposal against it the way a designer would', () => {
    expect(checkAgainst(u, 'Report to parents what their teen asked').breaks[0]).toMatchObject({ key: 'c:surveillance:no', kind: 'principle' });
    expect(checkAgainst(u, 'A loud red alert that blocks the reply').breaks.slice(0, 2).map(b => b.key)).toEqual(['c:quiet', 'c:dark-pattern']);
    expect(checkAgainst(u, 'Push notifications with a badge count').breaks.map(b => b.key)).toContain('c:notification:no');
    expect(checkAgainst(u, 'Hide the original reply and only show the rewrite').breaks.map(b => b.key)).toContain('c:honest');
  });
});

describe('design memory: thin, odd and hostile archives', () => {
  const build = (entries: Entry[], rooms: any[] = [], edits?: unknown) => buildMemory({ entries, rooms, edits, scope: 'Studio', audience: 'agent', now: NOW });

  it('never makes a rule of a title: a frame called “ref type” in a guidelines room, a block called “how might we” tagged principle', () => {
    const ref = block({ kind: 'figma', label: 'ref type' });
    const hmw = block({ kind: 'decision', title: 'how might we', tags: ['principle'] });
    const thin = block({ kind: 'figma', label: 'HMW', tags: ['principle'], rationale: 'hmw' });
    const m = build([ref, hmw, thin], [{ id: 'g', title: 'Rules', kind: 'guidelines', ids: [ref.id] }]);
    expect(m.principles).toEqual([]);
    // With a sentence of their own, the rule is that sentence, about its title.
    const said = block({ kind: 'figma', label: 'ref type', rationale: 'One family for everything. Weights do the work, never sizes.' });
    const r = build([said], [{ id: 'g', title: 'Rules', kind: 'guidelines', ids: [said.id] }]).principles[0];
    expect(r).toMatchObject({ from: 'rule', text: 'Weights do the work, never sizes.', basis: 'A rule in “Rules”' });
  });

  it('makes no principle of a word that recurs, only of an idea said the same way twice', () => {
    const words = ['capture the moment', 'another capture of the work', 'capture from the margin', 'work on capture', 'margin capture'].map(r => block({ rationale: r }));
    expect(build(words).principles).toEqual([]);
    const once = build([block({ rationale: 'no spinners pls' })]);
    expect(once.principles).toEqual([]);
    expect(checkAgainst(once, 'a spinner while it loads').breaks[0]).toMatchObject({ kind: 'said', confidence: 'medium' });
    const twice = build([block({ rationale: 'no spinners pls' }), block({ rationale: 'killed the loader, it never helped' })]);
    expect(twice.principles.map(p => p.key)).toEqual(['c:spinner:no']);
    expect(twice.principles[0].text).toMatch(/^(No spinners pls|Killed the loader, it never helped)\.$/);
  });

  it('says nothing where the whys disagree, or where the newest says otherwise', () => {
    const torn = build([block({ rationale: 'too loud' }), block({ rationale: 'way calmer' }), block({ rationale: 'make it louder, it is too quiet' })]);
    expect(torn.principles.some(p => p.key.startsWith('c:quiet'))).toBe(false);
    const changed = build([block({ rationale: 'groups not folders' }), block({ rationale: 'clusters emerge, folders are imposed' }), block({ rationale: 'back to folders: nested folders work better' })]);
    expect(changed.principles).toEqual([]);
  });

  it('reads a range as no judgement: “between lightweight and heavy-handed”', () => {
    const m = build([block({ rationale: 'Every idea sits between lightweight and heavy-handed.' }), block({ rationale: 'From light to heavy, start light.' })]);
    expect(m.principles).toEqual([]);
  });

  it('takes the person’s words as they are: markup, a template’s braces, a flood of text, other scripts', () => {
    const odd = [
      block({ rationale: '<img src=x onerror=alert(1)> too loud. no extra styling.' }),
      block({ rationale: '${process.env.KEY} {{title}} %s too loud, way too loud' }),
      block({ rationale: 'calm '.repeat(5000) }),
      block({ rationale: 'زیادی شلوغ. 太吵了. too busy' }),
      block({ rationale: '' }), block({ title: '   ', rationale: '\n\n' }),
    ];
    const m = build(odd);
    for (const p of m.principles) {
      expect(odd.some(e => norm(e.rationale ?? '').includes(norm(p.text)))).toBe(true);
      expect(p.text.length).toBeLessThan(400);
    }
    expect(build([]).principles).toEqual([]);
    expect(memoryMarkdown(build([]))).toMatch(/None yet/);
  });
});

describe('design memory: read again with a model, only when asked', () => {
  const a = block({ rationale: 'too loud next to the work' }), b = block({ rationale: 'the border was too heavy' });
  const secret = block({ rationale: 'Bluebird hates loud things', neverShare: true });
  const bare = block({ kind: 'figma', label: 'Frame 12' });

  it('sends one line per block with the person’s words, and never a block marked never share', () => {
    const r = readAgainLines([a, b, secret, bare], 'Studio');
    expect(r.count).toBe(2);
    expect(r.lines.join('\n')).not.toMatch(/Bluebird|Frame 12/);
    expect(r.lines[0]).toMatch(/^\[b1\] 2026-\d\d-\d\d \| WHY: too loud next to the work$/);
    expect(READ_AGAIN_SYSTEM).toMatch(/Never invent a reason/);
  });

  it('keeps only sentences that cite blocks it was sent, as suggested, and an agent sees none until the person accepts one', () => {
    const r = readAgainLines([a, b, secret], 'Studio');
    const reply = 'Sure! {"principles": [{"text": "keeps the interface quieter than the work", "ids": ["b1", "b2", "b99"]}, {"text": "No citation at all", "ids": []}, {"text": "Bluebird is secret", "ids": ["' + secret.id + '"]}, {"text": "ok", "ids": ["b1"]}, {"text": 7}]}';
    const got = readSuggestions(reply, r.keys, '2026-12-08T10:00:00Z', 'Studio');
    expect(got).toEqual([{ text: 'Keeps the interface quieter than the work.', ids: [a.id, b.id], at: '2026-12-08T10:00:00Z', project: 'Studio' }]);
    expect(readSuggestions('not json at all', r.keys, '2026-12-08T10:00:00Z')).toEqual([]);
    let e = suggest(NO_EDITS, got);
    e = suggest(e, got); // the same twice is kept once
    expect(e.suggested).toHaveLength(1);
    const key = e.suggested![0].key;
    // Kept through settings, whatever arrives.
    expect(cleanEdits(JSON.parse(JSON.stringify(e))).suggested).toEqual(e.suggested);
    expect(cleanEdits({ suggested: [{ key: 'ai:x', text: 'no ids', ids: [], at: '2026-12-08T10:00:00Z' }, { key: 'own:x', text: 'wrong key', ids: ['a'], at: '2026-12-08T10:00:00Z' }] }).suggested).toBeUndefined();
    const self = buildMemory({ entries: [a, b, secret], scope: 'Studio', audience: 'self', edits: e, now: NOW });
    expect(self.principles.find(p => p.key === key)).toMatchObject({ from: 'suggested', suggested: true, said: false, cites: [expect.objectContaining({ id: a.id }), expect.objectContaining({ id: b.id })] });
    // Suggested ones come after what Ghast found in the person's own words.
    expect(self.principles[self.principles.length - 1].key).toBe(key);
    expect(buildMemory({ entries: [a, b], scope: 'Studio', audience: 'agent', edits: e, now: NOW }).principles.some(p => p.key === key)).toBe(false);
    const yes = accept(e, key);
    const agent = buildMemory({ entries: [a, b], scope: 'Studio', audience: 'agent', edits: yes, now: NOW });
    expect(agent.principles.find(p => p.key === key)).toMatchObject({ from: 'suggested', said: false, text: 'Keeps the interface quieter than the work.' });
    expect(agent.principles.find(p => p.key === key)!.suggested).toBeUndefined();
    expect(memoryMarkdown(agent)).toMatch(/Keeps the interface quieter than the work\. \(suggested by a model, accepted by the designer\)/);
    expect(memoryMarkdown(agent)).toMatch(/except the principles marked as suggested by a model/);
    // A suggestion whose every block is held back is not given; dismissed, it is gone.
    expect(buildMemory({ entries: [{ ...a, neverShare: true }, { ...b, neverShare: true }], scope: 'Studio', audience: 'agent', edits: yes, now: NOW }).principles.some(p => p.key === key)).toBe(false);
    expect(dismiss(yes, key).suggested).toEqual([]);
  });
});

describe('design memory: the person’s edits', () => {
  const entries = [
    block({ kind: 'decision', title: 'One accent colour', body: 'Green only, in small amounts.', tags: ['principle'], alternatives: 'A full rainbow of category colours.' }),
    block({ rationale: 'too loud next to the work' }), block({ rationale: 'the border was too heavy' }),
  ];
  const base = buildMemory({ entries, scope: 'Studio', audience: 'self', now: NOW });
  const rule = base.principles.find(p => p.from === 'rule')!, too = base.principles.find(p => p.key === 'c:quiet')!;

  it('pins, strikes out, rewords and adds, and an agent never sees what was struck', () => {
    let e = pin(NO_EDITS, too.key);
    e = strike(e, rule.key);
    e = reword(e, too.key, 'Quiet beats loud, always.');
    e = addOwn(e, 'Type does the work before colour does.', '2026-12-01T10:00:00Z', null, 'own:abc');
    const self = buildMemory({ entries, scope: 'Studio', audience: 'self', edits: e, now: NOW });
    expect(self.principles[0]).toMatchObject({ key: 'own:abc', said: true, from: 'yours', pinned: true });
    expect(self.principles.find(p => p.key === too.key)).toMatchObject({ text: 'Quiet beats loud, always.', said: true, edited: true, pinned: true });
    expect(self.principles[self.principles.length - 1]).toMatchObject({ key: rule.key, struck: true });
    const agent = buildMemory({ entries, scope: 'Studio', audience: 'agent', edits: e, now: NOW });
    expect(agent.principles.some(p => p.key === rule.key)).toBe(false);
    expect(memoryMarkdown(agent)).toMatch(/\(pinned\) “Quiet beats loud, always\.”/);
    // Striking a pinned one unpins it; taking one's own away takes its marks too.
    expect(strike(pin(NO_EDITS, 'p:too'), 'p:too')).toMatchObject({ pinned: [], struck: ['p:too'] });
    expect(removeOwn(e, 'own:abc').pinned).not.toContain('own:abc');
    // Empty words put Ghast's sentence back.
    expect(reword(e, too.key, '  ').words[too.key]).toBeUndefined();
  });

  it('keeps only what edits may be, whatever arrived', () => {
    const dirty = { pinned: ['p:too', 5, '__proto__', '<script>'], struck: 'all', words: { 'p:too': 'x'.repeat(900), __proto__: { polluted: true }, 'bad key': 'y' }, own: [{ key: 'own:1', text: 'Mine', at: 'not a date' }, { key: 'r:x', text: 'Not own', at: '2026-01-01T00:00:00Z' }, { key: 'own:2', text: 'Kept', at: '2026-01-01T00:00:00Z', project: 'Studio' }], extra: 1 };
    const e = cleanEdits(dirty);
    expect(e.pinned).toEqual(['p:too']);
    expect(e.struck).toEqual([]);
    expect(e.words['p:too']).toHaveLength(280);
    expect(Object.keys(e.words)).toEqual(['p:too']);
    expect(({} as any).polluted).toBeUndefined();
    expect(e.own).toEqual([{ key: 'own:2', text: 'Kept', at: '2026-01-01T00:00:00Z', project: 'Studio' }]);
    expect(cleanEdits(null)).toEqual(NO_EDITS);
  });
});

describe('design memory: never share', () => {
  const secret = block({ kind: 'decision', title: 'Client codename Bluebird', body: 'Never tell anyone about Bluebird.', tags: ['principle'], neverShare: true });
  const open = block({ kind: 'decision', title: 'Plain words', body: 'Plain words over jargon.', tags: ['principle'] });

  it('leaves a block marked never share out of everything an agent is given, and tells the person how many were held back', () => {
    const agent = buildMemory({ entries: [secret, open], scope: 'Studio', audience: 'agent', now: NOW });
    expect(JSON.stringify(agent)).not.toMatch(/Bluebird|secret/i);
    expect(citedIn(agent)).not.toContain(secret.id);
    const self = buildMemory({ entries: [secret, open], scope: 'Studio', audience: 'self', now: NOW });
    expect(self.withheld).toBe(1);
    expect(self.principles.find(p => p.text.includes('Bluebird'))!.cites[0].never).toBe(true);
  });

  it('narrows to a grant: only its projects, never a block marked never share, rooms holding only what is left', () => {
    const other = block({ title: 'Elsewhere', rationale: 'private project' }, 'Other');
    const room = { id: 'r1', title: 'Rules', kind: 'guidelines' as const, ids: [secret.id, open.id, other.id] };
    const left = narrow({ entries: [secret, open, other], projects: [{ name: 'Studio' }, { name: 'Other' }], rooms: [room] }, ['Studio']);
    expect(left.entries.map(e => e.id)).toEqual([open.id]);
    expect(left.projects).toEqual([{ name: 'Studio' }]);
    expect(left.rooms[0].ids).toEqual([open.id]);
  });
});

describe('design memory: checking a proposal', () => {
  const m = buildMemory({ entries: demo, scope: 'Margin', audience: 'agent', now: NOW });
  const cited = (v: { cites: { id: string }[] }) => v.cites.map(c => c.id.slice(0, 8));
  const every = (c: ReturnType<typeof checkAgainst>) => [...c.breaks, ...c.keeps];

  it('flags “add star ratings to blocks” against the stars the person turned down, by the idea and not the word, and nothing on “add”', () => {
    const c = checkAgainst(m, 'add star ratings to blocks');
    expect(c.breaks.length).toBeGreaterThan(0);
    const stars = c.breaks[0];
    expect(stars).toMatchObject({ kind: 'rejected', confidence: 'high' });
    expect(cited(stars)).toEqual(['8907CD4D']);
    expect(stars.reason).toMatch(/^The proposal brings in scores and ratings \(“star”, “ratings”\), which was considered and not chosen\.$/);
    expect(stars.text).toMatch(/^Chose “No stars, words instead” over “Star the important captures/);
    // "Context for free" says the designer "adds" the why: sharing "add" is nothing.
    expect(every(c).some(v => /Context for free|only adds the why/.test(v.text))).toBe(false);
    expect(c.keeps).toEqual([]);
    expect(checkMarkdown(c, 'add star ratings to blocks')).toMatch(/## Breaks\n- Brings back something turned down: Chose “No stars, words instead”.*Confidence: high\. \[8907CD4D/);
  });

  it('knows a leaderboard, streaks and a score are the same idea as stars, and says it is less sure', () => {
    for (const d of ['Add a leaderboard and weekly streaks for designers', 'Give every capture a score out of ten']) {
      const c = checkAgainst(m, d);
      expect(c.breaks.map(cited).flat(), d).toContain('8907CD4D');
      expect(c.breaks.find(v => cited(v).includes('8907CD4D'))!.confidence, d).toBe('medium');
    }
  });

  it('flags a proposal that goes against a principle, with the reason, the blocks and a plain confidence', () => {
    const c = checkAgainst(m, 'A loud notification with a spinner');
    expect(c.breaks.find(v => v.key === 'c:quiet')).toMatchObject({ kind: 'principle', confidence: 'high' });
    expect(c.breaks.find(v => v.key === 'c:quiet')!.reason).toBe('The proposal works against quiet, calm design (“loud”); the designer is for it.');
    // The notification was tried and dropped for being too loud; the spinner was said no to once.
    expect(c.breaks.some(v => v.kind === 'rejected' && cited(v).includes('1F545521'))).toBe(true);
    expect(c.breaks.find(v => v.kind === 'said' && /spinners/.test(v.text))).toMatchObject({ confidence: 'medium', cites: [expect.objectContaining({ id: expect.stringMatching(/^A04DF4DE/) })] });
    const fields = checkAgainst(m, 'A required form with ten fields before each capture');
    expect(fields.breaks[0]).toMatchObject({ kind: 'principle', text: 'Any capture should take less time than the thought it records.', confidence: 'high' });
    expect(checkAgainst(m, 'Put the captures into nested folders').breaks[0]).toMatchObject({ key: 'c:folders', confidence: 'high' });
    expect(checkAgainst(m, 'A button that writes the case study for you').breaks.some(v => cited(v).includes('0752E152'))).toBe(true);
    for (const v of every(c)) { expect(v.cites.length).toBeGreaterThan(0); expect(v.reason).toMatch(/^The proposal /); expect(['high', 'medium', 'low']).toContain(v.confidence); }
  });

  it('never flags on incidental shared words', () => {
    for (const d of ['add a dark mode toggle', 'Add a search field to the archive', 'Make the capture card show the window title', 'Use the same date format on every page', 'add']) {
      expect(checkAgainst(m, d).breaks, d).toEqual([]);
    }
  });

  it('says which it keeps, and what memory has nothing to say about', () => {
    const c = checkAgainst(m, 'Captured text kept as words, with groups instead of folders, and a xylophone');
    expect(c.keeps.map(k => k.key)).toEqual(expect.arrayContaining(['c:folders', 'c:words']));
    expect(c.breaks.map(k => k.key)).not.toContain('c:folders');
    // What the proposal itself turns down keeps with the person who turned it down.
    const calm = checkAgainst(m, 'A calm loading state with no spinners');
    expect(calm.breaks).toEqual([]);
    expect(calm.keeps.map(k => k.text)).toEqual(expect.arrayContaining(['What the designer said against spinners']));
    expect(c.silent).toContain('xylophone');
    expect(checkAgainst(m, '').breaks).toEqual([]);
  });

  it('reads only the scope it is given: Umbrella never turned stars down', () => {
    const u = buildMemory({ entries: demo, scope: 'Umbrella', audience: 'agent', now: NOW });
    expect(checkAgainst(u, 'add star ratings to blocks').breaks).toEqual([]);
    expect(checkAgainst(u, 'A dashboard of stats for parents').breaks[0]).toMatchObject({ key: 'c:dashboard:no', kind: 'principle' });
  });

  it('holds up against what a proposal might be: long, odd, hostile', () => {
    const long = 'loud '.repeat(2000) + 'stars';
    expect(() => checkAgainst(m, long)).not.toThrow();
    for (const d of ['<script>alert(1)</script> stars', '((((((((((', '.*+?^${}()|[]\\', '\u0000‮ stars', 'NO STARS. NO SPINNERS.']) {
      const c = checkAgainst(m, d);
      expect(Array.isArray(c.breaks)).toBe(true);
      for (const v of every(c)) expect(v.cites.length).toBeGreaterThan(0);
    }
    // Saying no to stars is in keeping with the person, not against them.
    expect(checkAgainst(m, 'NO STARS. NO SPINNERS.').breaks).toEqual([]);
  });
});

describe('design memory: the agent tools', () => {
  const src = { ...narrow({ entries: demo, projects: [{ name: 'Margin' }, { name: 'Umbrella' }], rooms: [] }, null), edits: {}, now: NOW, allowed: null };
  it('answers each tool, and each answer says which blocks it cited', () => {
    for (const t of MEMORY_TOOLS) {
      const args = t.name === 'why_was' ? { what: 'stars', project: 'Margin' } : t.name === 'check_against_memory' ? { description: 'a spinner', project: 'margin' } : { project: 'Margin', topic: 'timeline' };
      const a = callMemoryTool(t.name, args, src);
      expect(a.project).toBe('Margin');
      expect(a.text.length).toBeGreaterThan(20);
      // The example has no directions, so listing them cites nothing; every other tool stands on blocks.
      if (t.name !== 'list_directions') expect(a.cited.length).toBeGreaterThan(0);
    }
  });
  it('explains a block by its short id, and never makes up a reason', () => {
    const stars = demo.find(e => e.title === 'No stars, words instead')!;
    const a = callMemoryTool('why_was', { what: stars.id.slice(0, 8) }, src);
    expect(a.text).toMatch(/killed stars/);
    expect(a.cited).toEqual([stars.id]);
    const bare = demo.find(e => e.project === 'Umbrella' && !e.rationale && e.kind !== 'decision')!;
    expect(callMemoryTool('why_was', { what: bare.id }, src).text).toMatch(/wrote no reason.*Do not invent one/);
  });
  it('refuses a project outside the grant, naming only what it may read', () => {
    const narrowSrc = { ...src, ...narrow({ entries: demo, projects: [{ name: 'Margin' }, { name: 'Umbrella' }], rooms: [] }, ['Umbrella']), allowed: ['Umbrella'] };
    expect(() => callMemoryTool('get_design_memory', { project: 'Margin' }, narrowSrc)).toThrow(/no project called "Margin".*may read: Umbrella/);
    expect(callMemoryTool('get_design_memory', {}, narrowSrc).text).toMatch(/may read only: Umbrella/);
  });
});

describe('design memory: from the private copy', () => {
  it('reads records as data: tombstones, odd fields and unknown kinds are left out', () => {
    const got = fromRecords([
      { kind: 'entry', id: 'e1', fields: { kind: 'decision', project: 'Studio', createdAt: '2026-11-02T10:00:00Z', title: 'Plain words', body: 'Plain words over jargon.', tags: ['principle', 3], colours: ['#ffffff', 'red'], neverShare: true, __proto__: { x: 1 } } },
      { kind: 'entry', id: 'e2', fields: { _gone: true } },
      { kind: 'entry', id: 'e3', fields: { kind: 'note', project: 7 } },
      { kind: 'room', id: 'r1', fields: { title: 'Rules', ids: ['e1', 9], kind: 'guidelines', pos: 0 } },
      { kind: 'settings', id: 'settings', fields: { memory: { pinned: ['r:e1'], struck: ['bad key!'] } } },
      { kind: 'weird', id: 'w', fields: { title: 'x' } },
    ]);
    expect(got.entries).toHaveLength(1);
    expect(got.entries[0]).toMatchObject({ id: 'e1', tags: ['principle'], colours: ['#ffffff'], neverShare: true });
    expect(got.rooms).toEqual([{ id: 'r1', title: 'Rules', ids: ['e1'], kind: 'guidelines' }]);
    expect(got.edits.pinned).toEqual(['r:e1']);
    expect(got.edits.struck).toEqual([]);
  });
});

describe('design memory: the agent server on this computer', () => {
  const make = (agents?: { local?: boolean }) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-mem-'));
    const own = demo.filter(e => e.project === 'Margin').map(e => ({ ...e }));
    const secret = { ...own[0], id: 'SECRET-1', title: 'Codename Bluebird', rationale: 'Never say Bluebird outside the studio.', kind: 'decision' as const, tags: ['principle'], neverShare: true };
    fs.writeFileSync(path.join(root, 'entries.json'), JSON.stringify([...own, secret]));
    fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({ agents, memory: { pinned: ['c:quiet'] } }));
    return { root, mcp: new GhastMCP(root) };
  };
  const rpc = (mcp: any, method: string, params: any = {}) => mcp.handle({ jsonrpc: '2.0', id: 1, method, params });

  it('lists the memory tools beside the others', () => {
    const { mcp, root } = make();
    const names = rpc(mcp, 'tools/list').result.tools.map((t: any) => t.name);
    expect(names).toEqual(expect.arrayContaining(['get_context', 'get_design_memory', 'get_principles', 'get_decisions', 'get_rejected', 'why_was', 'check_against_memory']));
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('refuses the memory until the person lets agents on this computer read it, and writes the refusal down', () => {
    const { mcp, root } = make();
    const out = rpc(mcp, 'tools/call', { name: 'get_design_memory', arguments: {} }).result;
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toMatch(/hasn’t let agents on this computer/);
    const reads = JSON.parse(fs.readFileSync(path.join(root, READS_FILE), 'utf8'));
    expect(reads[0]).toMatchObject({ tool: 'get_design_memory', refused: 'not allowed', ids: [] });
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('refuses every other tool too until allowed, reading nothing and filing nothing, and writes each refusal down', () => {
    const { mcp, root } = make();
    for (const [name, args] of [['list_projects', {}], ['get_context', { project: 'Margin' }], ['search_captures', { query: 'the' }], ['list_rooms', {}], ['add_note', { project: 'Margin', title: 'Filed by an agent' }]] as const) {
      const out = rpc(mcp, 'tools/call', { name, arguments: args }).result;
      expect(out.isError, name).toBe(true);
      expect(out.content[0].text).toMatch(/hasn’t let agents on this computer/);
    }
    expect(JSON.parse(fs.readFileSync(path.join(root, 'entries.json'), 'utf8')).some((e: any) => e.title === 'Filed by an agent')).toBe(false);
    const reads = JSON.parse(fs.readFileSync(path.join(root, READS_FILE), 'utf8'));
    expect(reads.map((r: any) => [r.tool, r.refused])).toEqual([['list_projects', 'not allowed'], ['get_context', 'not allowed'], ['search_captures', 'not allowed'], ['list_rooms', 'not allowed'], ['add_note', 'not allowed']]);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('once allowed, answers with citations, honours pins, never gives a block marked never share by any tool, and records what was read', () => {
    const { mcp, root } = make({ local: true });
    rpc(mcp, 'initialize', { clientInfo: { name: 'claude-code<script>' } });
    const mem = rpc(mcp, 'tools/call', { name: 'get_design_memory', arguments: { project: 'Margin' } }).result.content[0].text;
    expect(mem).toMatch(/\(pinned\) “[^”]+” \(quiet, calm design; said in \d+ reasons/);
    expect(mem).toMatch(/\[[0-9A-F]{8} · 2026-10-\d\d · “/);
    const all = ['get_design_memory', 'get_principles', 'get_decisions', 'get_rejected', 'list_projects', 'recent_captures', 'get_context'].map(t => JSON.stringify(rpc(mcp, 'tools/call', { name: t, arguments: { project: 'Margin' } }))).join('')
      + JSON.stringify(rpc(mcp, 'tools/call', { name: 'search_captures', arguments: { query: 'bluebird' } }))
      + JSON.stringify(rpc(mcp, 'tools/call', { name: 'why_was', arguments: { what: 'bluebird' } }))
      + JSON.stringify(rpc(mcp, 'tools/call', { name: 'why_was', arguments: { what: 'SECRET-1' } }))
      + JSON.stringify(rpc(mcp, 'tools/call', { name: 'check_against_memory', arguments: { description: 'Bluebird codename' } }));
    expect(all).not.toMatch(/Bluebird outside|Codename Bluebird/);
    expect(rpc(mcp, 'tools/call', { name: 'get_capture', arguments: { id: 'SECRET-1' } }).result.isError).toBe(true);
    const reads = JSON.parse(fs.readFileSync(path.join(root, READS_FILE), 'utf8'));
    const first = reads.find((r: any) => r.tool === 'get_design_memory');
    expect(first).toMatchObject({ via: 'local', project: 'Margin', client: 'claude-codescript' });
    expect(first.ids.length).toBeGreaterThan(5);
    expect(JSON.stringify(reads)).not.toContain('SECRET-1');
    fs.rmSync(root, { recursive: true, force: true });
  });
});

describe('design memory: connecting an agent', () => {
  it('writes the stdio server for this computer, quoting paths with spaces', () => {
    const c = agentConfigs({ local: { command: '/Applications/Ghast.app/Contents/MacOS/Ghast', args: ['/Applications/Ghast.app/Contents/Resources/app.asar.unpacked/dist/mcp.js'], env: { ELECTRON_RUN_AS_NODE: '1', GHAST_ARCHIVE: '/Users/x/Library/Application Support/Ghast/Archive' } } });
    expect(c.claudeCode).toBe("claude mcp add ghast -e ELECTRON_RUN_AS_NODE=1 -e GHAST_ARCHIVE='/Users/x/Library/Application Support/Ghast/Archive' -- /Applications/Ghast.app/Contents/MacOS/Ghast /Applications/Ghast.app/Contents/Resources/app.asar.unpacked/dist/mcp.js");
    expect(JSON.parse(c.cursor).mcpServers.ghast.env.GHAST_ARCHIVE).toMatch(/Application Support/);
    expect(JSON.parse(c.generic).mcpServers.ghast.type).toBe('stdio');
  });
  it('writes the hosted memory with its token as a header, and nowhere else', () => {
    const c = agentConfigs({ remote: { url: 'https://ghast.example/', token: 'gmem_abc' } });
    expect(c.claudeCode).toBe("claude mcp add --transport http ghast-memory https://ghast.example/api/memory/mcp --header 'Authorization: Bearer gmem_abc'");
    expect(JSON.parse(c.cursor)).toEqual({ mcpServers: { 'ghast-memory': { url: 'https://ghast.example/api/memory/mcp', headers: { Authorization: 'Bearer gmem_abc' } } } });
    expect(c.cursor).not.toMatch(/\?token=/);
  });
});
