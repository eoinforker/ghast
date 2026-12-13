import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { ASK_SYSTEM, ask, answer, askPrompt, linesFor, planFor, reason, rememberQuestion, root, sentNote, summary, withModel } from '../src/core/ask';
import { flatten, fuzzy, looksLikeQuestion, match, oneRun, remember, runs, search, step, PaletteItem } from '../src/core/palette';
import { Entry, newEntry } from '../src/core/types';

const demo: Entry[] = JSON.parse(fs.readFileSync(path.join(__dirname, '../../Resources/Demo/entries.json'), 'utf8'));
const NOW = Date.parse('2026-11-06T12:00:00Z');

let seq = 0;
function make(patch: Partial<Entry>, daysAgo = 1): Entry {
  return { ...newEntry(patch.kind ?? 'capture', patch.project ?? 'Shop', new Date(NOW - daysAgo * 86400_000 - seq++ * 1000)), ...patch };
}
const shop: Entry[] = [
  make({ id: 'slider-a', title: 'Price slider A', rationale: 'A slider lets people feel the price change.' }, 20),
  make({ id: 'slider-b', title: 'Price slider, stepped', rationale: 'Steps read as tiers.' }, 12),
  make({ id: 'pill', kind: 'decision', title: 'Nudge as a pill', body: 'The nudge becomes a pill so it stops shouting.', pivot: true }, 3),
  make({ id: 'hero', title: 'Hero', rationale: 'The headline carries the pricing story.', tab: 'Website' }, 9),
  make({ id: 'footer', title: 'Footer links', tab: 'Website' }, 2),
  make({ id: 'note', kind: 'note', body: 'Parental controls came up twice in interviews.' }, 2),
  make({ id: 'auto', kind: 'snapshot', origin: 'auto', windowTitle: 'Figma: slider' }, 1),
  make({ id: 'fav', title: 'Type specimen', favorite: true }, 40),
  make({ id: 'other', project: 'Elsewhere', title: 'Slider in another project', rationale: 'Same slider idea.' }, 5),
];
const ids = (a: { hits: { id: string }[] }) => a.hits.map(h => h.id);

describe('ask: reading the question', () => {
  it('keeps the words that carry meaning, as roots', () => {
    const p = planFor('Where did I work out the price sliders?', NOW);
    expect(p.words).toEqual(['pric', 'slider']);
    expect(p.shown).toEqual(['price', 'sliders']);
    expect(p.by).toBe('local'); expect(p.picks).toEqual([]);
    expect(p.label).toBe('Where did I work out the price sliders');
  });
  it('finds relatives by their root', () => {
    expect(root('sliders')).toBe(root('slider'));
    expect(root('decided')).toBe(root('decide'));
    expect(root('framing')).toBe(root('frame'));
    expect(root('boxes')).toBe('box'); expect(root('glass')).toBe('glass');
  });
  it('reads kinds, marks and a stretch of time, and takes them out of the words', () => {
    const p = planFor('decisions about pricing last week', NOW);
    expect(p.kinds).toEqual(['decision']); expect(p.words).toEqual(['pric']);
    expect(p.read).toEqual(['decisions', 'last week']);
    expect(p.to! - p.from!).toBe(7 * 86400_000); expect(p.to!).toBeLessThanOrEqual(NOW);
    expect(planFor('turning points', NOW)).toMatchObject({ marks: ['pivot'], words: [] });
    expect(planFor('what has no why yet', NOW).marks).toEqual(['nowhy']);
    expect(planFor('favourites', NOW).marks).toEqual(['favorite']);
    const days = planFor('notes from the last 3 days', NOW);
    expect(days.kinds).toEqual(['note']); expect(days.read).toContain('the last 3 days');
    expect(days.from).toBeLessThan(NOW - 2 * 86400_000);
  });
  it('takes a month with no year as the latest one that has begun', () => {
    const p = planFor('everything in december', NOW); // asked in November 2026
    expect(new Date(p.from!).getFullYear()).toBe(2025); expect(new Date(p.from!).getMonth()).toBe(11);
    expect(new Date(planFor('in march 2024', NOW).from!).getFullYear()).toBe(2024);
  });
  it('still has something to look for when the question is all small words', () => {
    expect(planFor('the first line?', NOW).words.length).toBeGreaterThan(0);
    expect(planFor('?', NOW).words).toEqual([]);
  });
});

describe('ask: answering from the archive', () => {
  it('answers with real captures, the best first, and says why each is there', () => {
    const a = ask('where did I work out the price sliders?', shop, 'Shop', { now: NOW });
    expect(ids(a).slice(0, 2).sort()).toEqual(['slider-a', 'slider-b']);
    expect(a.hits[0].because).toBe('words'); expect(a.hits[0].words).toEqual(['price', 'sliders']);
    expect(ids(a)).not.toContain('other'); // another project is out of scope
    expect(a.read).toBe(8);
    for (const h of a.hits) expect(shop.some(e => e.id === h.id)).toBe(true);
    expect(reason(a.hits[0], new Map(shop.map(e => [e.id, e])))).toBe('Says price and sliders');
  });
  it('looks across every project when asked of the library', () => {
    expect(ids(ask('slider', shop, null, { now: NOW }))).toContain('other');
  });
  it('lets a theme answer for what is filed under it, the board before the suggestion', () => {
    const a = ask('website', shop, 'Shop', { now: NOW });
    expect(ids(a).sort()).toEqual(['footer', 'hero']);
    expect(a.hits.every(h => h.because === 'theme' && h.theme === 'Website')).toBe(true);
    const b = ask('checkout', shop, 'Shop', { now: NOW, boards: { Shop: { groups: [{ id: 'g', title: 'Checkout flow', ids: ['fav'] }] } } });
    expect(ids(b)).toEqual(['fav']);
    expect(reason(b.hits[0], new Map())).toBe('Filed under Checkout flow');
  });
  it('finds a longer relative of the word', () => {
    expect(ids(ask('parents', shop, 'Shop', { now: NOW }))).toContain('note');
  });
  it('brings what sits near a thin answer, marked as near and never as a match', () => {
    const a = ask('stepped', shop, 'Shop', { now: NOW });
    expect(a.hits[0]).toMatchObject({ id: 'slider-b', because: 'words' });
    const near = a.hits.filter(h => h.because === 'near');
    expect(near.map(h => h.id)).toContain('slider-a');
    expect(near.every(h => h.near === 'slider-b' && h.score < a.hits[0].score)).toBe(true);
    expect(reason(near[0], new Map(shop.map(e => [e.id, e])))).toBe('Near “Price slider, stepped”');
  });
  it('answers a kind, a mark or a time with no words at all, newest first', () => {
    expect(ids(ask('turning points', shop, 'Shop', { now: NOW }))).toEqual(['pill']);
    expect(ids(ask('favourites', shop, null, { now: NOW }))).toEqual(['fav']);
    const turns = [...shop, make({ id: 'turn', title: 'Dropped the sidebar', pivot: true }, 6), make({ id: 'call', kind: 'decision', body: 'Ship without it.' }, 7)];
    expect(ids(ask('turning points and decisions', turns, 'Shop', { now: NOW }))).toEqual(['pill', 'turn', 'call']);
    expect(summary(ask('turning points', [], null, { now: NOW })).how).toBe('Looked for turning points across 0 blocks.');
    const week = ask('this week', shop, 'Shop', { now: NOW });
    expect(ids(week)).toEqual(['footer', 'note', 'pill']); // the automatic snapshot stays out
    expect(week.hits.every(h => h.because === 'kind')).toBe(true);
    expect(ids(ask('decisions about the nudge', shop, 'Shop', { now: NOW }))).toEqual(['pill']);
    expect(ids(ask('notes about the nudge', shop, 'Shop', { now: NOW }))).toEqual([]);
  });
  it('holds automatic captures back, and never invents an answer', () => {
    const a = ask('slider', shop, 'Shop', { now: NOW });
    expect(ids(a).indexOf('auto')).toBeGreaterThan(ids(a).indexOf('slider-a'));
    const none = ask('zeppelin', shop, 'Shop', { now: NOW });
    expect(none.hits).toEqual([]);
    expect(summary(none).found).toBe('Nothing in Shop answers that.');
    expect(summary(none).how).toMatch(/Looked for the word zeppelin across 8 blocks/);
    expect(ask('', shop, 'Shop', { now: NOW }).hits).toEqual([]);
  });
  it('says what it did in counts and the asked words only', () => {
    const s = summary(ask('price sliders', shop, 'Shop', { now: NOW }));
    expect(s.found).toMatch(/^\d+ blocks? of 8 in Shop$/);
    expect(s.how).toMatch(/matched on price and sliders/);
    expect(summary(ask('turning points', shop, null, { now: NOW }))).toEqual({ found: '1 block of 9 in the library', how: '1 that are turning points.' });
    expect(summary(ask('decisions about the nudge', shop, 'Shop', { now: NOW })).how).toBe('1 matched on nudge. Kept to decisions.');
  });
  it('works on the shipped examples', () => {
    const a = ask('why did the nudge become a pill', demo, null, { now: NOW });
    expect(a.hits.length).toBeGreaterThan(0);
    const top = demo.find(e => e.id === a.hits[0].id)!;
    expect(top.title.toLowerCase()).toContain('nudge');
    expect(ask('research', demo, 'Ghast', { now: NOW }).hits.some(h => h.because === 'theme')).toBe(true);
    expect(ask('x', demo, null, { limit: 5 }).hits.length).toBeLessThanOrEqual(5);
  });
});

describe('ask: planning with a model', () => {
  it('sends titles and whys, and nothing else', () => {
    const secret = make({ id: 'secret', title: 'Card', rationale: 'Tighter.', body: 'BODY-TEXT', ai: { seen: 'SEEN-TEXT', visibleText: 'VISIBLE' }, windowTitle: 'WINDOW', link: 'https://example.com/LINK', imageFile: 'x.png' });
    const { lines, keys, count } = linesFor([...shop, secret], 'Shop');
    const text = lines.join('\n');
    expect(text).toContain('TITLE: Card | WHY: Tighter.');
    for (const hidden of ['BODY-TEXT', 'SEEN-TEXT', 'VISIBLE', 'WINDOW', 'LINK', 'x.png']) expect(text).not.toContain(hidden);
    expect(text).not.toContain('Slider in another project'); // out of scope
    expect(count).toBe(8); expect(keys.size).toBe(8); // the automatic snapshot is left out
    expect(lines[0]).toMatch(/^\[c1\] \d{4}-\d\d-\d\d \| /);
    expect(linesFor(shop, null).lines.find(l => l.includes('another project'))).toContain('PROJECT: Elsewhere');
    expect(linesFor(demo, null, 50).count).toBe(50);
    expect(askPrompt(' why the pill? ', lines)).toMatch(/The designer asks: why the pill\?$/);
    expect(ASK_SYSTEM).toMatch(/never describe, summarise or judge/);
  });
  it('takes only picks that were sent, and words that are words', () => {
    const { keys } = linesFor(shop, 'Shop');
    const key = (id: string) => [...keys].find(([, v]) => v === id)![0];
    const reply = `Here you go: {"ids": ["${key('hero')}", "c999", "[${key('pill')}]", "${key('hero')}", 7], "words": ["Headline", "drop table;", "tiers"], "label": "pricing story."}`;
    const p = withModel(planFor('how is pricing told', NOW), reply, keys);
    expect(p.by).toBe('model');
    expect(p.picks).toEqual(['hero', 'pill']);
    expect(p.shown).toEqual(['pricing', 'told', 'headline', 'tiers']);
    expect(p.label).toBe('Pricing story');
    const a = answer('how is pricing told', shop, 'Shop', p, { now: NOW });
    expect(ids(a).slice(0, 2)).toEqual(['hero', 'pill']);
    expect(a.hits[0].because).toBe('picked');
    expect(ids(a)).toContain('slider-b'); // "tiers" widened the word search
    expect(summary(a).how).toMatch(/^2 picked from titles and whys, /);
  });
  it('drops a pick that is outside what was asked, and survives a reply that is not the object', () => {
    const p = { ...planFor('slider', NOW), picks: ['other', 'ghost', 'slider-a'], by: 'model' as const };
    expect(ids(answer('slider', shop, 'Shop', p, { now: NOW }))[0]).toBe('slider-a');
    expect(ids(answer('slider', shop, 'Shop', p, { now: NOW }))).not.toContain('ghost');
    const base = planFor('slider', NOW);
    expect(withModel(base, 'I could not find anything.', new Map())).toBe(base);
    expect(withModel(base, '{not json}', new Map())).toBe(base);
    expect(withModel(base, '{"ids": "c1", "words": null, "label": 4}', new Map())).toMatchObject({ picks: [], words: base.words, label: base.label });
  });
  it('says exactly what was sent', () => {
    expect(sentNote({ count: 212, model: 'claude-opus-5-5', provider: 'anthropic' }, 'Shop'))
      .toBe('Sent to Claude (claude-opus-5-5): the question, and the date, kind, title and why of 212 blocks in Shop. No pictures, no notes, nothing else.');
    expect(sentNote({ count: 1, model: 'm', provider: 'gemini' }, null)).toMatch(/^Sent to Gemini \(m\).* of 1 block in the library\./);
  });
  it('remembers what was asked, newest first, once', () => {
    expect(rememberQuestion(['b', 'a'], ' A ')).toEqual(['A', 'b']);
    expect(rememberQuestion(['a'], '  ')).toEqual(['a']);
    expect(rememberQuestion(['1', '2', '3'], '4', 3)).toEqual(['4', '1', '2']);
  });
});

describe('palette', () => {
  const items: PaletteItem[] = [
    { id: 'project:Umbrella', kind: 'project', title: 'Umbrella', sub: '27 blocks' },
    { id: 'project:Type study', kind: 'project', title: 'Type study' },
    { id: 'room:r1', kind: 'room', title: 'Brand guidelines' },
    { id: 'view:timeline', kind: 'view', title: 'Timeline', hint: '2' },
    { id: 'view:lookback', kind: 'view', title: 'Look back', hint: '5' },
    { id: 'view:tell', kind: 'view', title: 'Tell' },
    { id: 'do:capture', kind: 'action', title: 'Capture an area', words: 'screenshot shoot' },
    { id: 'do:dark', kind: 'action', title: 'Dark theme', words: 'appearance night' },
    { id: 'do:settings', kind: 'action', title: 'Settings', words: 'preferences' },
    { id: 'do:room', kind: 'action', title: 'New room' },
    { id: 'block:1', kind: 'block', title: 'Halftone type', sub: 'Umbrella', why: 'The type should feel printed.' },
    { id: 'block:2', kind: 'block', title: 'Type specimen', sub: 'Umbrella' },
  ];
  const titles = (q: string, recent: string[] = []) => flatten(search(items, q, recent)).map(h => h.item.title);

  it('matches letters in order, and prefers word starts and runs', () => {
    expect(fuzzy('umb', 'Umbrella')!.at).toEqual([0, 1, 2]);
    expect(fuzzy('lb', 'Look back')!.at).toEqual([0, 5]);
    expect(fuzzy('newr', 'New room')!.at).toEqual([0, 1, 2, 4]);
    expect(fuzzy('tl', 'Timeline')).not.toBeNull();
    expect(fuzzy('room', 'New room')!.score).toBeGreaterThan(fuzzy('room', 'Showroom')!.score);
    expect(fuzzy('tell', 'Tell')!.score).toBeGreaterThan(fuzzy('tell', 'Tell it again')!.score);
  });
  it('does not call scattered letters a match', () => {
    expect(fuzzy('xq', 'Timeline')).toBeNull();
    expect(fuzzy('eoe', 'Evolution')).toBeNull();
    expect(fuzzy('umbrellas', 'Umbrella')).toBeNull();
    expect(fuzzy('', 'Anything')).toEqual({ score: 0, at: [] });
  });
  it('needs every word, in the title or in the other words', () => {
    expect(match(items[6], 'screenshot')).not.toBeNull();
    expect(match(items[6], 'capture screenshot')).not.toBeNull();
    expect(match(items[6], 'capture zebra')).toBeNull();
    expect(match(items[10], 'printed')).not.toBeNull(); // a block is found by its why
    expect(match(items[4], 'look back')!.at).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });
  it('puts places before things, and the best kind first', () => {
    expect(titles('type')[0]).toBe('Type study');
    expect(titles('type')).toEqual(expect.arrayContaining(['Halftone type', 'Type specimen']));
    expect(titles('dark')).toEqual(['Dark theme']);
    expect(titles('night')).toEqual(['Dark theme']);
    expect(titles('zzz')).toEqual([]);
    expect(search(items, 'umb')[0].label).toBe('Collections');
  });
  it('with nothing typed, shows what was used lately, then places and actions, and no blocks', () => {
    const s = search(items, '', ['do:dark', 'gone', 'project:Umbrella']);
    expect(s.map(x => x.label)).toEqual(['Recent', 'Collections', 'Shared', 'Go to', 'Do']);
    expect(s[0].hits.map(h => h.item.id)).toEqual(['do:dark', 'project:Umbrella']);
    expect(flatten(s).filter(h => h.item.id === 'do:dark').length).toBe(1);
    expect(flatten(s).some(h => h.item.kind === 'block')).toBe(false);
    expect(search(items, '   ')[0].label).toBe('Collections');
  });
  it('lifts what was used lately', () => {
    expect(titles('t')[0]).not.toBe('Tell');
    expect(titles('te', ['view:tell'])[0]).toBe('Tell');
  });
  it('walks, remembers and underlines', () => {
    expect(step(0, -1, 5)).toBe(4); expect(step(4, 1, 5)).toBe(0); expect(step(3, 1, 0)).toBe(0);
    expect(remember(['a', 'b', 'c'], 'c', 3)).toEqual(['c', 'a', 'b']);
    expect(remember(['a', 'b', 'c'], 'd', 3)).toEqual(['d', 'a', 'b']);
    expect(runs('Look back', [0, 5])).toEqual([{ text: 'L', on: true }, { text: 'ook ', on: false }, { text: 'b', on: true }, { text: 'ack', on: false }]);
    expect(runs('Tell', [])).toEqual([{ text: 'Tell', on: false }]);
    // Only an unbroken run of what was typed is bolded; letters scattered by a fuzzy match are not.
    expect(oneRun([3, 4, 5])).toBe(true); expect(oneRun([0, 5])).toBe(false); expect(oneRun([])).toBe(false);
  });
  it('knows a question from a name', () => {
    expect(looksLikeQuestion('where did the slider go')).toBe(true);
    expect(looksLikeQuestion('pricing?')).toBe(true);
    expect(looksLikeQuestion('? pricing')).toBe(true);
    expect(looksLikeQuestion('umbrella')).toBe(false);
    expect(looksLikeQuestion('show')).toBe(false);
  });
});
