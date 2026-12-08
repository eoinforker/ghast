import { describe, expect, it } from 'vitest';
import { blend, contrast, tabNext } from '../src/core/chrome';
import { accelLabel } from '../src/core/gesture';

describe('a shortcut, as the system writes it', () => {
  it('uses symbols in Apple\'s order on a Mac', () => {
    expect(accelLabel('CommandOrControl+Shift+G', 'darwin')).toBe('⇧⌘G');
    expect(accelLabel('Alt+CommandOrControl+2', 'darwin')).toBe('⌥⌘2');
    expect(accelLabel('Control+Alt+Shift+Command+K', 'darwin')).toBe('⌃⌥⇧⌘K');
  });
  it('uses words joined with plus signs elsewhere', () => {
    expect(accelLabel('CommandOrControl+Shift+G', 'win32')).toBe('Ctrl+Shift+G');
    expect(accelLabel('Shift+CommandOrControl+g', 'linux')).toBe('Ctrl+Shift+G');
    expect(accelLabel('Alt+F4', 'win32')).toBe('Alt+F4');
  });
  it('says a modifier once, and survives nonsense', () => {
    expect(accelLabel('Control+CommandOrControl+S', 'linux')).toBe('Ctrl+S');
    expect(accelLabel('', 'darwin')).toBe('');
  });
});

describe('Tab inside a sheet', () => {
  it('goes round and comes back', () => {
    expect(tabNext(0, 3, false)).toBe(1);
    expect(tabNext(2, 3, false)).toBe(0);
    expect(tabNext(0, 3, true)).toBe(2);
  });
  it('starts at an end when focus was nowhere in it', () => {
    expect(tabNext(-1, 3, false)).toBe(0);
    expect(tabNext(-1, 3, true)).toBe(2);
  });
  it('has nowhere to go in an empty sheet', () => { expect(tabNext(0, 0, false)).toBe(-1); });
});

describe('the colours', () => {
  const paper = '#fcfbf9', raised = '#f5f3ee', ink = '#16171b', night = '#131418', nightRaised = '#191a1f', nightInk = '#f0efeb';
  it('lays one over another', () => {
    expect(blend('#ffffff', '#000000', .5)).toBe('#808080');
    expect(blend(paper, '#0c0d10', 0)).toBe(paper);
    expect(blend(paper, '#0c0d10', 1)).toBe('#0c0d10');
  });
  it('measures contrast as WCAG does', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });
  // The numbers in styles.css, held to AA: quiet text is ink at 63% by day and 56% by night.
  it('keeps quiet text at 4.5:1 on paper and on the raised tone, day and night', () => {
    for (const bg of [paper, raised]) expect(contrast(blend(bg, ink, .63), bg)).toBeGreaterThanOrEqual(4.5);
    for (const bg of [night, nightRaised]) expect(contrast(blend(bg, nightInk, .56), bg)).toBeGreaterThanOrEqual(4.5);
    // and on the faint fill that pills and fields sit on (ink at 8% over paper)
    const fill = blend(paper, ink, .08);
    expect(contrast(blend(fill, ink, .63), fill)).toBeGreaterThanOrEqual(4.5);
  });
  it('keeps secondary text, the deep green and the danger red readable', () => {
    expect(contrast(blend(paper, ink, .7), paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#0c7a57', paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#57e2b0', night)).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#b3261e', paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#ff7b72', night)).toBeGreaterThanOrEqual(4.5);
  });
});

// ghast/docs/TASTE.md: "Separate with space and type, not lines." A rule across the top or bottom of something is
// allowed only as the edge of a field you type in; sections, rows, page heads and menus are set apart by space.
describe('no dividing lines', () => {
  const fs = require('node:fs') as typeof import('node:fs'), path = require('node:path') as typeof import('node:path');
  const root = path.join(__dirname, '..');
  const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap(f => f.isDirectory() ? walk(path.join(d, f.name)) : [path.join(d, f.name)]);
  const files = [...walk(path.join(root, 'src')), ...walk(path.join(root, 'service', 'src'))].filter(f => /\.(css|ts|tsx)$/.test(f));
  const fields = /^(\.ob-line|\.dir-card\.new input|\.pal-field)$/;
  it('draws no rule above or below a section, a row, a page head or a menu group, in the app, the web app or a published page', () => {
    const found: string[] = [];
    for (const f of files) {
      const s = fs.readFileSync(f, 'utf8');
      for (const m of s.matchAll(/border-(?:top|bottom)\s*:\s*([^;}"'`]+)/g)) {
        if (/^(none|0|transparent)\b/.test(m[1].trim())) continue;
        const open = s.lastIndexOf('{', m.index!), sel = s.slice(s.lastIndexOf('}', open) + 1, open).trim().split('\n').pop()!.trim();
        if (!fields.test(sel)) found.push(`${path.relative(root, f)} ${sel}`);
      }
    }
    expect(found).toEqual([]);
  });
});

describe('the example once called Margin', () => {
  it('takes Ghast’s name and words, keeping what the person wrote, unless it is theirs now or Ghast is taken', async () => {
    const { freshenOldExample } = await import('../src/core/examples');
    const ships = [{ id: 'a', project: 'Ghast', title: 'Ghast suggests, you decide', rationale: 'ghast suggests', imageFile: 'demo-margin-x.png' }] as any[];
    const had = () => ({ projects: [{ name: 'Margin', example: true }], entries: [{ id: 'a', project: 'Margin', example: true, title: 'Margin suggests, you decide', rationale: 'my own why', imageFile: 'demo-margin-x.png' }] as any[] });
    const x = had();
    expect(freshenOldExample(x.projects, x.entries, ships)).toBe('Margin');
    expect(x.entries[0]).toMatchObject({ title: 'Ghast suggests, you decide', rationale: 'my own why', imageFile: 'demo-margin-x.png', project: 'Margin' });
    const mine = had(); mine.entries.push({ id: 'b', project: 'Margin', title: 'Mine' });
    expect(freshenOldExample(mine.projects, mine.entries, ships)).toBeNull();
    const taken = had(); taken.projects.push({ name: 'Ghast' } as any);
    expect(freshenOldExample(taken.projects, taken.entries, ships)).toBeNull();
    expect(taken.entries[0].title).toBe('Margin suggests, you decide');
  });
});

describe('a theme picked in the browser', () => {
  it('holds in every rule written for a dark system: Dark picked on a light one, and Light picked on a dark one', async () => {
    const { forcedThemes } = await import('../scripts/themed-css.mjs' as string);
    const css = forcedThemes(':root { --ink: #000; }\n.n { color: #000; }\n@media (prefers-color-scheme: dark) {\n  :root { --ink: #fff; }\n  .n, .m p { background: #222; }\n}\n.after { color: red; }');
    expect(css).toContain('@media (prefers-color-scheme: dark) {:root:not([data-theme="light"]) {');
    expect(css).toContain(':where(:root:not([data-theme="light"])) .n, :where(:root:not([data-theme="light"])) .m p {');
    expect(css).toContain(':root[data-theme="dark"] {');
    expect(css).toContain(':where(:root[data-theme="dark"]) .n, :where(:root[data-theme="dark"]) .m p {');
    expect(css.indexOf(':where(:root[data-theme="dark"]) .n')).toBeLessThan(css.indexOf('.after'));
    expect(forcedThemes('.x { color: red; }')).toBe('.x { color: red; }');
  });
});
