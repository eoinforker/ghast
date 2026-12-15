// Motion is quiet (docs/MOTION.md, docs/TASTE.md picks 3 to 6): fades and colour, two durations and one family of
// curves, all named once as tokens. This reads every sheet of the app and the web app, the public pages' inline
// styles, the website's sheet and script, and every inline style in the app's code, so that a spring, an overshoot, a
// hover that lifts or leans, a press that shrinks, a raw duration, or a hover a finger can leave behind can't creep
// back in. The allow-list is short and each entry says why it is not the thing being kept out.
import * as fs from 'node:fs';
import * as path from 'node:path';
import postcss, { type Declaration, type Rule } from 'postcss';
import { describe, expect, it } from 'vitest';

const root = path.join(__dirname, '..');
const site = path.join(root, '..', 'site', 'public', 'assets');
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const rel = (f: string) => path.relative(path.join(root, '..'), f).replace(/\\/g, '/');
const read = (f: string) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const app = [...walk(path.join(root, 'src', 'renderer')), ...walk(path.join(root, 'src', 'web'))];
const code = app.filter(f => /\.tsx?$/.test(f));

// Every style sheet, as [name, css]: the app's sheets, the website's, and the public pages' strings.
const inline = (f: string) => [...read(f).matchAll(/(?:const (?:CSS|VCSS)|export const STANDARDS_CSS) = `([\s\S]*?)`;/g)].map((m, i) => [`${rel(f)}#${i}`, m[1].replace(/\$\{[^}]*\}/g, '')] as const);
const sheets: (readonly [string, string])[] = [
  ...app.filter(f => f.endsWith('.css')).map(f => [rel(f), read(f)] as const),
  [rel(path.join(site, 'site.css')), read(path.join(site, 'site.css'))],
  ...['pages.ts', 'process.ts', 'standards.ts'].flatMap(f => inline(path.join(root, 'service', 'src', f))),
  ...inline(path.join(root, 'src', 'core', 'standardslook.ts')),
];
const parsed = sheets.map(([name, css]) => [name, postcss.parse(css)] as const);

const inRoot = (n: postcss.Node) => { for (let p = n.parent; p; p = p.parent) if (p.type === 'rule' && /^:root\b/.test((p as Rule).selector.trim())) return true; return false; };
const ancestors = (n: postcss.Node) => { const out: postcss.Node[] = []; for (let p = n.parent; p; p = p.parent) out.push(p); return out; };
const inKeyframes = (n: postcss.Node) => ancestors(n).some(p => p.type === 'atrule' && /keyframes$/.test((p as postcss.AtRule).name));
/** A selector that matches while the pointer is over something (not one that matches while it is not). */
const hovering = (sel: string) => { let s = sel, prev; do { prev = s; s = s.replace(/:not\([^()]*\)/g, ''); } while (s !== prev); return /:hover\b/.test(s); };

/** Every cubic-bezier in the sources whose curve leaves 0 to 1 on the way: an overshoot, a spring. */
const overshoots = (text: string) => [...text.matchAll(/cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/g)].filter(m => +m[2] < 0 || +m[2] > 1 || +m[4] < 0 || +m[4] > 1).map(m => m[0]);

describe('motion is quiet', () => {
  it('names its durations and curves once, as tokens: two durations, an ease, a swap and an exit', () => {
    const app = postcss.parse(read(path.join(root, 'src', 'renderer', 'styles.css')));
    const tokens: Record<string, string> = {};
    app.walkRules(r => { if (r.selector.trim() === ':root' && !r.parent?.type.includes('atrule')) r.walkDecls(d => { tokens[d.prop] = d.value; }); });
    expect(tokens['--t-quick']).toBe('120ms');
    expect(tokens['--t-gentle']).toBe('200ms');
    expect(tokens['--t-instant']).toBe('0ms');
    expect(tokens['--ease']).toBe('cubic-bezier(.2, .8, .2, 1)');
    expect(tokens['--ease-swap']).toBe('cubic-bezier(.4, 0, .2, 1)');
    expect(tokens['--ease-exit']).toBe('cubic-bezier(.4, 0, 1, 1)');
    expect(tokens).not.toHaveProperty('--spring');
    expect(tokens).not.toHaveProperty('--t');
    // The website and the public pages keep the same two durations.
    const siteCss = read(path.join(site, 'site.css')), pages = read(path.join(root, 'service', 'src', 'pages.ts'));
    for (const t of [siteCss, pages]) { expect(t).toMatch(/--t-quick:\s*120ms/); expect(t).toMatch(/--t-gentle:\s*200ms/); }
  });

  it('has no spring and no curve that overshoots, anywhere', () => {
    const found: string[] = [];
    const texts: [string, string][] = [...sheets.map(([n, c]) => [n, c] as [string, string]), ...code.map(f => [rel(f), read(f)] as [string, string]), [rel(path.join(site, 'site.js')), read(path.join(site, 'site.js'))]];
    for (const [name, text] of texts) {
      if (/--spring/.test(text)) found.push(`${name}: --spring`);
      for (const c of overshoots(text)) found.push(`${name}: ${c}`);
      if (/\blinear\([^)]*\b1\.\d/.test(text)) found.push(`${name}: a linear() easing that overshoots`);
    }
    expect(found).toEqual([]);
  });

  it('never moves content on hover or press: no lift, lean, zoom or shrink; one press, a darker fill', () => {
    const found: string[] = [];
    for (const [name, sheet] of parsed) sheet.walkDecls(/^(transform|translate|scale|rotate)$/, (d: Declaration) => {
      const r = d.parent as Rule; if (r.type !== 'rule' || inKeyframes(d)) return;
      for (const sel of r.selectors) if ((hovering(sel) || /:active\b/.test(sel)) && !/^(none|0|0 0|1)$/.test(d.value.trim())) found.push(`${name} ${sel} { ${d.prop}: ${d.value} }`);
    });
    expect(found).toEqual([]);
  });

  it('writes no raw duration or curve outside the tokens', () => {
    // Allowed: the token names, zero (nothing at all), and plain keywords. Each loop the specification keeps (the
    // breathing dot of work in progress, the ghost drawing itself once, the slow marquee of reasons) has a token too.
    const found: string[] = [];
    for (const [name, sheet] of parsed) sheet.walkDecls(/^(transition|animation)(-duration|-delay|-timing-function)?$/, (d: Declaration) => {
      if (inRoot(d)) return;
      const v = d.value.replace(/var\([^)]*\)/g, '').replace(/!important/, '');
      if (/(^|[\s,(])\.?\d*\.?\d+m?s\b/.test(v.replace(/(^|[\s,(])0m?s\b/g, ''))) found.push(`${name} ${(d.parent as Rule).selector}: ${d.prop}: ${d.value}`);
      // A loop that breathes eases both ways, as a breath does: the one curve allowed outside the tokens.
      const breath = /^breathe\b/.test(v.trim()) && /\bease-in-out infinite$/.test(v.trim());
      if (/cubic-bezier|steps\(|\bease(-in|-out|-in-out)?\b/.test(v) && !breath) found.push(`${name} ${(d.parent as Rule).selector}: ${d.prop}: ${d.value} (a curve that is not a token)`);
    });
    // Inline styles in the app's code: a transition or an animation there takes the tokens too.
    for (const f of code) for (const m of read(f).matchAll(/\b(transition|animation|animationDelay|animationDuration|transitionDuration)\s*:\s*([^,}\n]*)/g))
      if (/\d+m?s\b|cubic-bezier/.test(m[2].replace(/var\([^)]*\)/g, ''))) found.push(`${rel(f)}: ${m[0]}`);
    expect(found).toEqual([]);
  });

  it('keeps every hover for a pointer that can hover, so a finger never leaves one behind', () => {
    const found: string[] = [];
    for (const [name, sheet] of parsed) sheet.walkRules((r: Rule) => {
      if (inKeyframes(r) || !r.selectors.some(hovering)) return;
      if (!ancestors(r).some(p => p.type === 'atrule' && (p as postcss.AtRule).name === 'media' && /hover:\s*hover/.test((p as postcss.AtRule).params))) found.push(`${name} ${r.selector}`);
    });
    expect(found).toEqual([]);
  });

  it('shows the focus ring to the keyboard only: a tapped tab or button is left without one', () => {
    // :focus without -visible is only for fields, which show where the caret is with an edge; for the toast, whose
    // words unfold when it is tapped; for the skip link, which is only ever reached by Tab; and for a container that
    // holds focus only so keys have somewhere to go, which says it shows nothing.
    const fields = /input|textarea|select|\.f-title|\.p-title|\.g-note|\.side-new|\.st-hex|\.st-scrub \.n|\.said-here|\.ob-line|\.f-why|\.f-alt|\.p-about|\.toast|\.skip|\[tabindex="-1"\]/;
    const found: string[] = [];
    for (const [name, sheet] of parsed) sheet.walkRules((r: Rule) => {
      for (const sel of r.selectors) if (/:focus(?![-\w])/.test(sel) && !fields.test(sel)) found.push(`${name} ${sel}`);
    });
    expect(found).toEqual([]);
  });

  it('fades content in and out, and lets only what floats rise or grow a few pixels', () => {
    const styles = read(path.join(root, 'src', 'renderer', 'styles.css'));
    expect(styles).toMatch(/@keyframes fade-in \{ from \{ opacity: 0; \} \}/);
    expect(styles).toMatch(/@keyframes rise-in \{ from \{ opacity: 0; transform: translateY\(var\(--rise\)\); \} \}/);
    expect(styles).toMatch(/@keyframes grow-in \{ from \{ opacity: 0; transform: scale\(var\(--grow\)\); \} \}/);
    expect(styles).toMatch(/--rise: 6px; --grow: \.98;/);
    // No other keyframes in the app move anything.
    const moving: string[] = [];
    for (const [name, sheet] of parsed) sheet.walkAtRules(/keyframes$/, a => {
      if (!name.startsWith('ghast/src/')) return;
      let moves = false; a.walkDecls(/^(transform|translate|scale|rotate|top|left|bottom|right)$/, () => { moves = true; });
      if (moves && !['rise-in', 'grow-in', 'disc-keep-pop', 'gh-curious', 'gh-sleep', 'gh-hop', 'gh-shy'].includes(a.params)) moving.push(`${name} @keyframes ${a.params}`);
    });
    expect(moving).toEqual([]);
    // A capture arriving fades in (pick 4); a view changes by crossfading in place (pick 6).
    expect(read(path.join(root, 'src', 'renderer', 'occasion.css'))).toMatch(/\.block\.arrived, \.thumb\.arrived \{ animation: fade-in var\(--t-gentle\) var\(--ease\); \}/);
    expect(styles).toMatch(/\.content\.view-in \{ animation: fade-in var\(--t-gentle\) var\(--ease-swap\); \}/);
    const motion = read(path.join(root, 'src', 'renderer', 'motion.ts'));
    expect(motion).toMatch(/export function crossfade\(change: \(\) => void\) \{\n  change\(\);/); // the change is made at once; only the fade follows
    expect(read(path.join(root, 'src', 'renderer', 'app.tsx'))).toMatch(/setView = crossfading\(view, setViewNow\), setLib = crossfading\(lib, setLibNow\), setProject = crossfading\(project, setProjectNow\), setTab = crossfading\(tab, setTabNow\)/);
    // No view slides: nothing that holds a view carries an animation that moves it.
    for (const [name, sheet] of parsed) if (name.startsWith('ghast/src/')) sheet.walkDecls('animation', d => { if (/^(\.content|\.focus|\.settings|\.studio|\.question|\.line-detail|#acct-adv)\b/.test((d.parent as Rule).selector) && /rise-in|grow-in/.test(d.value)) throw new Error(`${name} ${(d.parent as Rule).selector} slides: ${d.value}`); });
  });

  it('keeps reduced motion still without making things vanish: distances go, fades stay', () => {
    const styles = read(path.join(root, 'src', 'renderer', 'styles.css'));
    expect(styles).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*:root \{ --t-gentle: var\(--t-quick\);[^}]*--rise: 0px; --grow: 1; \}/);
    for (const [name, sheet] of parsed) if (name.startsWith('ghast/src/')) sheet.walkRules(r => {
      if (/^\*/.test(r.selector.trim())) r.walkDecls(/^(animation|transition)$/, d => { throw new Error(`${name}: a blanket ${d.prop}: ${d.value} on everything`); });
    });
  });
});
