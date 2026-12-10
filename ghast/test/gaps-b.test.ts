import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { whoCanSee } from '../src/core/share';
import { relatedOrNear } from '../src/core/sense';
import type { Entry } from '../src/core/types';

// What GAPS-APP's second pass fixed, held here: the Standards view with its name once and one primary action, one
// sharing sheet that says who can see a thing in one sentence, a block page whose Related is never empty, and search.

const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const at = (d: number) => new Date(Date.UTC(2026, 2, 1 + d)).toISOString();
const e = (id: string, o: Partial<Entry> = {}): Entry => ({ id, kind: 'screenshot', project: 'P', createdAt: at(0), title: id, body: '', rationale: '', alternatives: '', link: '', tags: [], ...o } as Entry);

describe('who can see it, in one sentence', () => {
  it('says the reach and the teams together, the same words everywhere', () => {
    expect(whoCanSee('room', 'private')).toBe('Only you can see this room.');
    expect(whoCanSee('project', 'private', ['Studio North'])).toBe('You and Studio North can see this project.');
    expect(whoCanSee('project', 'private', ['A', 'B', 'C'])).toBe('You and A, B and C can see this project.');
    expect(whoCanSee('standards', 'link')).toBe('Anyone with the link can open these standards.');
    expect(whoCanSee('room', 'link', ['Studio North'])).toBe('Studio North, and anyone with the link, can open this room.');
    expect(whoCanSee('standards', 'public', ['Studio North'])).toBe('Anyone can find these standards.');
  });

  it('is one sheet for a project, a room and the standards, in place of three controls', () => {
    const home = read('src/renderer/views/home.tsx'), sheets = read('src/renderer/views/sheets.tsx'), std = read('src/renderer/views/standards.tsx');
    for (const f of [home, sheets, std]) expect(f).toMatch(/<ShareSheet /);
    expect(home).not.toMatch(/ShareToTeam|agents-pop|share-pop|>Agents</);
    expect(sheets).not.toMatch(/<ShareToTeam|Who can see this project/);
    expect(std).not.toMatch(/className="pop std-pub|<Pop /);
  });
});

describe('the Standards view', () => {
  it('says the name once, with no label over it, in the app and on the published page', () => {
    const std = read('src/renderer/views/standards.tsx'), body = read('src/core/standards.ts'), look = read('src/core/standardslook.ts');
    expect(std).not.toMatch(/std-kicker/); expect(body).not.toMatch(/std-kicker/); expect(look).not.toMatch(/std-kicker/);
    expect(read('src/renderer/look.css')).toMatch(/\.head \+ \.tabs \+ \.standards \.std-head h1, \.head \+ \.tabs \+ \.standards \.std-lede \{ display: none; \}/);
    expect(read('src/renderer/app.tsx')).toMatch(/tab === 'standards' && <Standards /);
  });

  it('keeps Copy, Markdown and Page as quiet words, and Publish as its one button, in the accent', () => {
    const std = read('src/renderer/views/standards.tsx');
    const acts = std.slice(std.indexOf('<div className="std-out-acts">'), std.indexOf('</div>', std.indexOf('<div className="std-out-acts">')));
    expect(acts.match(/className="std-act"/g)).toHaveLength(3);
    expect(acts.match(/className="btn[ "]/g)).toHaveLength(1);
    expect(acts).toMatch(/className="btn accent std-publish"/);
    expect(read('src/renderer/views/standards.css')).toMatch(/\.btn\.accent \{ background: var\(--accent\); color: var\(--on-accent\);/);
  });

  it('separates principles, rows and sections with space, not rules', () => {
    const look = read('src/core/standardslook.ts');
    for (const sel of ['.std-head', '.std-sec', '.std-p', '.std-face', '.std-row']) expect(look.match(new RegExp(`\\n\\${sel}\\{[^}]*\\}`))![0]).not.toMatch(/border/);
  });
});

describe('Related on the block page', () => {
  it('finds what is related first, then fills from the same project: same theme, same direction, nearest in time', () => {
    const list = [
      e('me', { tab: 'Popups', direction: 'd1', createdAt: at(10) }),
      e('theme', { tab: 'Popups', createdAt: at(1) }),
      e('dir', { direction: 'd1', createdAt: at(2) }),
      e('near', { createdAt: at(11) }), e('far', { createdAt: at(30) }),
      e('other', { project: 'Q', tab: 'Popups', createdAt: at(10) }),
    ];
    const ids = relatedOrNear(list, 'me', 12).map(x => x.id);
    expect(ids[0]).toBe('other'); // a theme shared across projects is related in its own right
    expect(ids.slice(1)).toEqual(['theme', 'dir', 'near', 'far']);
    expect(relatedOrNear(list, 'me', 2)).toHaveLength(2);
  });

  it('is never empty while the project holds anything else', () => {
    const list = [e('a', { createdAt: at(1) }), e('b', { createdAt: at(5) })];
    expect(relatedOrNear(list, 'a').map(x => x.id)).toEqual(['b']);
    expect(relatedOrNear([e('alone')], 'alone')).toEqual([]);
  });
});

describe('search, as a page of results', () => {
  const list = [
    e('presentation', { title: 'Final presentation slide deck prep', createdAt: at(9) }),
    e('popup', { title: 'popup3', createdAt: at(1) }),
    e('lolli', { title: 'Lollipop colours', createdAt: at(2) }),
    e('why', { title: 'Tier 1', rationale: 'Popups get louder only when the chat does.', createdAt: at(3), imageFile: 'a.png' }),
    e('none', { title: 'Something else', createdAt: at(4) }),
  ];

  it('ranks a word that starts with the query first, then the reasons, then inside a word, then letters in order', async () => {
    const { findEntries } = await import('../src/core/find');
    expect(findEntries(list, 'pop').map(x => x.e.id)).toEqual(['popup', 'why', 'lolli', 'presentation']);
    expect(findEntries(list, 'pop').find(x => x.e.id === 'why')!.in).toBe('why');
    expect(findEntries(list, 'louder chat').map(x => x.e.id)).toEqual(['why']);
    expect(findEntries(list, 'zzqx')).toEqual([]);
  });

  it('filters by kind, project, a why and date', async () => {
    const { findEntries } = await import('../src/core/find');
    expect(findEntries(list, 'pop', { why: true }).map(x => x.e.id)).toEqual(['why']);
    expect(findEntries(list, 'pop', { kind: 'picture' }).map(x => x.e.id)).toEqual(['why']);
    expect(findEntries(list, 'pop', { project: 'Q' })).toEqual([]);
    expect(findEntries(list, 'pop', { when: 'week' }, Date.parse(at(9))).map(x => x.e.id)).toEqual(['why', 'lolli', 'presentation']);
  });

  it('ranks the palette the same way: letters in order never beat the word as typed', async () => {
    const { fuzzy } = await import('../src/core/palette');
    const word = fuzzy('pop', 'lollipop colours')!, scattered = fuzzy('pop', 'Final presentation slide deck prep')!;
    expect(word.score).toBeGreaterThan(scattered.score);
  });

  it('opens from the palette and from Enter in the search field, and Escape closes the palette at once', () => {
    const pal = read('src/renderer/views/palette.tsx'), app = read('src/renderer/app.tsx');
    expect(pal).toMatch(/type: 'find'/);
    // A block named exactly what was typed keeps Enter; otherwise Enter on words opens the results.
    expect(pal).toMatch(/named = top\?\.type === 'cmd' && top\.hit\.item\.title\.trim\(\)\.toLowerCase\(\) === q\.toLowerCase\(\)/);
    expect(pal).toMatch(/const lead = all && found\[0\]\?\.label === 'Blocks' && !named;/);
    expect(pal).toMatch(/else if \(e\.key === 'Escape'\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); onClose\(\); \}/);
    expect(pal).not.toMatch(/onKeyDown=\{key\} \/>\s*<kbd>/);
    expect(app).toMatch(/onFind=\{q => openFind\(q, null\)\}/);
  });
});

describe('the merely correct screens, raised', () => {
  it('Memory for a new person shows three principles from the example, labelled, until their own has three', () => {
    const m = read('src/renderer/views/memory.tsx');
    expect(m).toMatch(/scope === null && own < 3 && example \? buildMemory\(/);
    expect(m).toMatch(/className="mem-glimpse" aria-label=\{`What Ghast learned from \$\{example\}, an example`\}/);
  });

  it('Decisions leads with the log while there are no directions, and opening one is a quiet line under it', () => {
    const d = read('src/renderer/views/decisions.tsx');
    expect(d).toMatch(/\{dirs\.length \? <>[\s\S]*dl-dirs[\s\S]*dl-log[\s\S]*<\/> : <>[\s\S]*dl-log[\s\S]*dl-dirs[\s\S]*<\/>\}/);
    expect(read('src/renderer/directions.css')).toMatch(/\.dl-dirs\.none \.dir-card\.new \.dir-state, \.dl-dirs\.none \.dir-card\.new \.dir-meta \{ display: none; \}/);
  });

  it('the Library stays calm without a waiting-for-a-why banner, syncs covers to custom order, and Everything says what it holds', () => {
    const home = read('src/renderer/views/home.tsx');
    expect(home).not.toMatch(/className="waiting"|waiting for a why/i);
    expect(home).toMatch(/orderProjectEntries\(list, state\.themes\[proj\]\)/);
    expect(read('src/renderer/app.tsx')).toMatch(/<LibHead title=\{lib === 'blocks' \|\| lib === 'recap' \? 'Library' : libTitle\} facts=\{lib === 'blocks' \? everything : lib === 'projects' \? libFacts :/);
  });

  it('Settings chooses how much Ghast does the way the sharing sheet chooses a reach, and on a phone is rows that open pages', () => {
    const css = read('src/renderer/settings.css'), sheets = read('src/renderer/views/sheets.tsx');
    expect(css).toMatch(/\.set-main \.modes button\.on i \{ background: none; box-shadow: inset 0 0 0 5px var\(--accent\); \}/);
    expect(read('src/renderer/views/share.css')).toMatch(/\.sh-opt\.on \.sh-dot \{ box-shadow: inset 0 0 0 5px var\(--accent\); \}/);
    expect(sheets).toMatch(/matchMedia\('\(max-width: 600px\)'\)/);
    expect(css).toMatch(/\.settings\.phone-sub \.set-main > h1, \.settings\.phone-sub \.set-main > section:not\(\.shown\) \{ display: none; \}/);
  });

  it('underlines no link on the band or the web gate', () => {
    expect(read('src/renderer/cover.css')).not.toMatch(/\.trail button \{[^}]*text-decoration: underline/);
    const web = read('src/web/web.css');
    // The sign-in page's quiet words (Sign in, Forgot it?, the download) are words that darken, never underlined.
    expect(web).toMatch(/\.gate-quiet \{[^}]*text-decoration: none/);
    expect(web).not.toMatch(/\.gate[^{]*\{[^}]*text-decoration: underline/);
  });

  it('underlines no link at rest: a link, the way to a memory, the prompt for what a project is, the way to the computer', () => {
    // An underline may come on hover; at rest a link is set apart by colour or weight (TASTE: no underlined links).
    const rest = (file: string, sel: string) => { const m = read(file).match(new RegExp('(^|[\\s}])' + sel.replace(/[.]/g, '\\.') + ' \\{([^}]*)\\}')); expect(m, sel).toBeTruthy(); return m![2]; };
    expect(rest('src/renderer/styles.css', '.link')).not.toMatch(/underline/);
    expect(rest('src/renderer/views/memory.css', '.mem-link')).not.toMatch(/underline/);
    expect(rest('src/renderer/occasion.css', '.deck-about.none')).not.toMatch(/underline/);
    expect(rest('src/web/web.css', '.on-computer a')).not.toMatch(/text-decoration: underline/);
  });
});
