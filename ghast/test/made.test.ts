// Brand v6, made by people (docs/BRAND.md): the look the owner asked for is
// held here, so the effects that read as machine-made can't creep back in.
// Every sheet and every component of the app and the web app is read, with the
// public pages the service draws. The allow-list is short, and each entry says
// why it is not the thing being kept out.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.join(__dirname, '..');
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const rel = (f: string) => path.relative(root, f).replace(/\\/g, '/');
const sheets = [...walk(path.join(root, 'src', 'renderer')), ...walk(path.join(root, 'src', 'web'))].filter(f => f.endsWith('.css'));
const code = [...walk(path.join(root, 'src', 'renderer')), ...walk(path.join(root, 'src', 'web'))].filter(f => /\.tsx?$/.test(f));
// The public pages carry their styles inline, as strings.
const pages = [...['pages.ts', 'process.ts', 'standards.ts'].map(f => path.join(root, 'service', 'src', f)), path.join(root, 'src', 'core', 'standardslook.ts')];
const styled = [...sheets, ...pages];
const read = (f: string) => fs.readFileSync(f, 'utf8');
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** Every declaration in a sheet, with the selector it sits under (media queries looked through). */
function declarations(css: string): { sel: string; prop: string; value: string }[] {
  const out: { sel: string; prop: string; value: string }[] = [];
  for (const m of strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim();
    for (const d of m[2].split(/;(?![^(]*\))/)) {
      const i = d.indexOf(':'); if (i < 0) continue;
      out.push({ sel, prop: d.slice(0, i).trim(), value: d.slice(i + 1).trim() });
    }
  }
  return out;
}

/**
 * Where a linear gradient is allowed, and why each is not a gradient as decoration:
 * - a mask that fades a row of tabs or chips out at the edge of what scrolls;
 * - the ruled lines of a note, drawn as a repeating pattern (a page from a notebook);
 * - the fade that cuts long words off at the foot of a card, in the card's own colour;
 * - the filled part of a slider's track, a hard stop between two flat colours.
 */
const LINEAR_OK: { why: string; ok: (d: { sel: string; prop: string; value: string }) => boolean }[] = [
  { why: 'a scroll fade mask', ok: d => /^(-webkit-)?mask(-image)?$/.test(d.prop) },
  { why: 'the ruled lines of a note', ok: d => /\.(k|fw)-(note|inspiration)\b/.test(d.sel) && /^repeating-linear-gradient\(transparent 0 \d+px, [^,]+(\([^)]*\))?[^,]* \d+px \d+px\)/.test(d.value.replace(/^#[0-9a-f]{6} /i, '')) },
  { why: 'the fade that cuts off long words', ok: d => /\.b-words::after$/.test(d.sel) || /\.pin-words$/.test(d.sel) && /^(-webkit-)?mask/.test(d.prop) },
  { why: 'the paper fade behind the floating dock', ok: d => /\.main::after$/.test(d.sel) && /var\(--paper\)/.test(d.value) },
  { why: 'a slider track filled to its value', ok: d => /slider-runnable-track/.test(d.sel) && /var\(--v\), var\(--edge\) var\(--v\)\)/.test(d.value) },
];

describe('Brand v6: made by people', () => {
  it('reads the places it guards', () => {
    expect(sheets.length).toBeGreaterThan(15);
    expect(code.length).toBeGreaterThan(40);
    expect(sheets.map(rel)).toEqual(expect.arrayContaining(['src/renderer/cover.css', 'src/renderer/occasion.css', 'src/web/web.css']));
  });

  it('has no mesh, radial or conic gradient: colour is flat, and comes from the work', () => {
    const found: string[] = [];
    for (const f of styled) for (const d of declarations(read(f))) {
      if (!/(radial|conic)-gradient\(/.test(d.value)) continue;
      // The one exception: the checkerboard that says "see-through here" behind a PNG in the export studio.
      if (rel(f) === 'src/renderer/studio.css' && /^\.st-stage canvas\.clear(\.dark)?$/.test(d.sel) && /^repeating-conic-gradient\(/.test(d.value)) continue;
      found.push(`${rel(f)} ${d.sel}`);
    }
    for (const f of code) if (/(radial|conic)-gradient\(|createRadialGradient|createConicGradient/.test(read(f))) found.push(rel(f));
    expect(found).toEqual([]);
  });

  it('uses a linear gradient only where it is a mask, a ruled line, a cut-off fade or a slider, never as a cover, a glow or a fill', () => {
    const found: string[] = [];
    for (const f of styled) for (const d of declarations(read(f))) {
      if (!/linear-gradient\(/.test(d.value)) continue;
      if (!LINEAR_OK.some(a => a.ok(d))) found.push(`${rel(f)} ${d.sel} { ${d.prop} }`);
    }
    for (const f of code) if (/linear-gradient\(|createLinearGradient/.test(read(f))) found.push(rel(f));
    expect(found).toEqual([]);
  });

  it('has no glass: nothing is blurred behind, or blended, or blurred as a backdrop', () => {
    const found: string[] = [];
    for (const f of styled) {
      const css = strip(read(f));
      for (const m of css.matchAll(/(-webkit-)?backdrop-filter\s*:\s*([^;}"`]+)/g)) if (m[2].trim() !== 'none') found.push(`${rel(f)}: ${m[0]}`);
      for (const m of css.matchAll(/mix-blend-mode\s*:\s*([^;}"`]+)/g)) if (m[1].trim() !== 'normal') found.push(`${rel(f)}: ${m[0]}`);
      for (const m of css.matchAll(/(?<![-\w])filter\s*:\s*[^;}"`]*(blur|drop-shadow)\(/g)) found.push(`${rel(f)}: ${m[0]}`);
    }
    for (const f of code) if (/\.filter\s*=\s*[`'"][^`'"]*blur\(/.test(read(f))) found.push(`${rel(f)}: a canvas blur`);
    expect(found).toEqual([]);
  });

  it('never sets words in a gradient, or makes a wordmark of one', () => {
    for (const f of styled) expect(strip(read(f)), rel(f)).not.toMatch(/background-clip\s*:\s*text|text-fill-color\s*:\s*transparent/);
  });

  it('has nothing that tilts toward the pointer, drifts, shimmers or throws confetti', () => {
    const found: string[] = [];
    for (const f of [...styled, ...code]) {
      const s = read(f);
      for (const re of [/perspective\(/, /rotate[XY]\(/, /--(tx|ty|lx|ly)\b/, /@keyframes\s+(drift|gcdrift|shimmer|sheen|bob|fling|float|glow|twinkle|blink|zzz)\b/, /\bConfetti\b|className="confetti"/, /export const tilt\b|\{\.\.\.tilt\}|\{\.\.\.lean\}/])
        if (re.test(s)) found.push(`${rel(f)}: ${re}`);
    }
    expect(found).toEqual([]);
  });

  it('keeps corners modest: no card, cover or panel rounder than 12px; only a pill (999px, or half its height) or a circle is round', () => {
    const found: string[] = [];
    for (const f of styled) for (const m of strip(read(f)).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const body = m[2], radius = body.match(/(?<![-\w])border-radius\s*:\s*([^;]+)/);
      if (!radius) continue;
      // A pill: the radius is half the height (or the width) of the thing it rounds.
      const h = body.match(/(?<![-\w])(?:height|width|min-height)\s*:\s*(\d+)px/g)?.map(x => +x.replace(/\D+/g, '')) ?? [];
      for (const px of [...radius[1].matchAll(/(\d+)px/g)].map(x => +x[1])) {
        if (px <= 12 || px >= 999 || h.some(v => Math.abs(v - 2 * px) <= 2)) continue;
        found.push(`${rel(f)} ${m[1].trim().slice(0, 60)}: ${px}px`);
      }
    }
    expect(found).toEqual([]);
  });

  // The system (docs/BRAND.md, "The system"): held for the app and the web app, whose sheets are all in src/.
  const app = sheets;
  it('has near-square radii (--r, --r-float) and round; a capture keeps its square corners', () => {
    const defs = app.flatMap(f => [...strip(read(f)).matchAll(/--r(-[a-z]+)?\s*:\s*([^;}]+)/g)].map(m => `${rel(f)} --r${m[1] ?? ''}: ${m[2].trim()}`));
    expect(defs).toEqual(['src/renderer/look.css --r: 8px', 'src/renderer/look.css --r-float: 14px', 'src/renderer/styles.css --r: 10px']);
    const found: string[] = [];
    for (const f of app) for (const d of declarations(read(f))) {
      if (!/^border(-(top|bottom)-(left|right))?-radius$/.test(d.prop)) continue;
      for (const t of d.value.replace(/\s*!important$/, '').split(/\s+/)) if (!['0', 'var(--r)', 'var(--r-float)', '999px', '50%', 'inherit'].includes(t)) found.push(`${rel(f)} ${d.sel.slice(0, 60)}: ${d.value}`);
    }
    expect(found).toEqual([]);
  });

  it('has one shadow, --sh-3, and only for what floats; everything else is a hairline', () => {
    // A layer with a blur is a shadow; a hairline is a ring with none.
    const layers = (v: string) => { const out: string[] = []; let d = 0, cur = ''; for (const ch of v) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { out.push(cur.trim()); cur = ''; } else cur += ch; } return [...out, cur.trim()]; };
    const blurred = (l: string) => { const n = l.replace(/(rgba?|color-mix|var)\((?:[^()]|\([^()]*\))*\)/g, 'C').replace(/inset/g, '').match(/-?\d*\.?\d+(?=px|\s|$)/g)?.map(Number) ?? []; return n.length >= 3 && n[2] > 0; };
    const found: string[] = [];
    for (const f of app) for (const d of declarations(read(f))) {
      if (d.prop === 'text-shadow' && d.value !== 'none') found.push(`${rel(f)} ${d.sel}: text-shadow`);
      if (d.prop === '--sh-3') { expect(layers(d.value).filter(blurred), `${rel(f)} --sh-3 is one shadow`).toHaveLength(1); continue; }
      if (d.prop !== 'box-shadow' && !/^--sh-[12]$/.test(d.prop)) continue;
      if (layers(d.value.replace(/\s*!important$/, '')).some(blurred)) found.push(`${rel(f)} ${d.sel.slice(0, 60)}: ${d.value}`);
    }
    expect(found).toEqual([]);
    const defined = app.flatMap(f => declarations(read(f)).filter(d => d.prop === '--sh-3').map(() => rel(f)));
    expect([...new Set(defined)].sort()).toEqual(['src/renderer/cover.css', 'src/renderer/look.css', 'src/web/web.css']);
  });

  it('sets Inter for display, Allo for the interface, Newsreader for statements and your words, and Paper Mono for metadata and machine data, with SIL OFL licences beside them', () => {
    // Only these files are ever asked for, and every one ships beside its SIL OFL licence (zero trial fonts).
    const files = new Set(app.flatMap(f => [...read(f).matchAll(/url\("fonts\/([^"]+)"\)/g)].map(m => m[1])));
    for (const f of files) expect(f, 'a face of the system').toMatch(/^(inter-variable|allo-variable|paper-mono|newsreader(-italic)?-variable)\.woff2$/);
    expect([...files]).toContain('inter-variable.woff2');
    expect([...files]).toContain('allo-variable.woff2');
    expect([...files]).toContain('newsreader-variable.woff2');
    expect([...files]).toContain('newsreader-italic-variable.woff2');
    expect([...files]).toContain('paper-mono.woff2');
    const shipped = fs.readdirSync(path.join(root, 'assets', 'fonts'));
    for (const lic of ['Inter-OFL.txt', 'Allo-OFL.txt', 'Newsreader-OFL.txt', 'PaperMono-OFL.txt']) { expect(shipped).toContain(lic); expect(read(path.join(root, 'assets', 'fonts', lic))).toMatch(/SIL Open Font License, Version 1\.1/); }
    expect(shipped.filter(f => /diatype|gramercy|TRIAL/i.test(f))).toEqual([]);
    // Every face is named through the system's tokens, never by hand in a rule.
    const found: string[] = [];
    for (const f of app) for (const d of declarations(read(f))) {
      if (d.sel.startsWith('@font-face') || !/^font(-family)?$/.test(d.prop)) continue;
      const fam = d.prop === 'font-family' ? d.value : d.value.match(/var\(--[a-z]+\)|inherit|initial/)?.[0] ?? (/\d+px/.test(d.value) && /[a-z]{3,}/i.test(d.value.replace(/italic|normal|bold|small-caps|\d+px(\/[\d.]+(px)?)?|[\d.]+/g, '')) ? d.value : '');
      if (fam && !/^(var\(--(display|argue|serif|sans|mono)\)|inherit|initial)(,.*)?$/.test(fam.trim())) found.push(`${rel(f)} ${d.sel.slice(0, 50)}: ${d.value}`);
      // Italic words are the person's, in the serif.
      if (/\bitalic\b/.test(d.value) && /var\(--(display|sans|mono)\)/.test(d.value)) found.push(`${rel(f)} ${d.sel.slice(0, 50)}: italic in ${d.value}`);
    }
    expect(found).toEqual([]);
  });

  it('keeps Paper Mono for machine data and quiet archival metadata only', () => {
    // The only rules that may set var(--mono): machine data, keys, addresses, and quiet archival plate metadata.
    const MONO_OK = new Set([
      'kbd', '.st-go .btn kbd',                                       // keys
      '.set-main .set-row .path', '.ti-made .path',                   // file paths
      '.agent-box pre', '.mem-token, .mem-config, .mem-preview pre',  // code and tokens
      '.mem-swatch code', '.st-hex',                                  // a colour's hex
      '.ov-size', '.cropper-bar .mono',                               // a pixel readout
      '.mem-log td:first-child',                                      // times in a log
      '.film-times', '.f-film-cut .mono', '.voice-row .mono', '.island .time', '.island .say .time', // a clock while recording or trimming
      '.mem-host', '.b-words.k-link p', '.b-words.b-linkcard .lc-path', '.block:not(.small) .b-linkcard .lc-domain, .block:not(.small) .b-linkcard .lc-path', '.app .pop-row em.mono', '.thumb .words.k-link p', '.sheet input.join-link, .join-link', '.sh-url', // an address
      '.fault-said',                                                  // an error, as the machine said it
      '.head-meta', '.app .content > .tabs .tabs-count', '.block:not(.small) figcaption .t', // quiet archival plate metadata
      '.sc-card .set-row .path',                                      // a file path, in the settings card
      '.quick-copied',                                                // the colour just copied, as a hex
      '.disc-color-hex', '.collab-words-link',                        // a colour's hex, an address
    ]);
    const found: string[] = [];
    for (const f of app) for (const d of declarations(read(f))) {
      if (d.sel.startsWith('@font-face') || !/var\(--mono\)/.test(d.value) || d.prop.startsWith('--')) continue;
      const sel = d.sel.replace(/\s+/g, ' ');
      if (!MONO_OK.has(sel)) found.push(`${rel(f)} ${sel}`);
    }
    expect(found).toEqual([]);
    // And in the components: no inline mono, and the one clock-like span class is the only way in.
    for (const f of code) expect(read(f), rel(f)).not.toMatch(/fontFamily:\s*['"`]?var\(--mono\)/);
  });

  it('never swipes the highlighter over words: it is a small label colour, and no animation paints it', () => {
    for (const f of styled) {
      const css = strip(read(f));
      for (const m of css.matchAll(/@keyframes\s+[\w-]+\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)) expect(m[1], `${rel(f)}: a keyframe that paints the highlighter`).not.toMatch(/var\(--mark\)|#ffe270/i);
    }
  });

  // The public pages are the app, read-only: the same system, held as strictly.
  it('draws the public pages in the same system: Inter, Allo, Newsreader, Paper Mono, two radii, one shadow, and zero trial fonts', () => {
    const src = pages.map(read).join('\n');
    expect(src).not.toMatch(/\b(diatype|gramercy)\b|diatype-|gramercy-fine/i);
    expect(src).toMatch(/inter-variable\.woff2/); expect(src).toMatch(/allo-variable\.woff2/); expect(src).toMatch(/newsreader-italic-variable\.woff2/); expect(src).toMatch(/newsreader-variable\.woff2/); expect(src).toMatch(/paper-mono\.woff2/);
    expect(src).toMatch(/--r:10px/);
    const radii = [...src.matchAll(/(?<![-\w])border-radius\s*:\s*([^;}"]+)/g)].map(m => m[1].trim()).filter(v => !v.split(/\s+/).every(t => ['0', 'var(--r)', '999px', '50%', '10px', 'inherit'].includes(t.replace(/!important$/, ''))));
    expect(radii).toEqual([]);
    const blurred = (l: string) => { const n = l.replace(/(rgba?|color-mix|var)\((?:[^()]|\([^()]*\))*\)/g, 'C').replace(/inset/g, '').match(/-?\d*\.?\d+(?=px|\s|$)/g)?.map(Number) ?? []; return n.length >= 3 && n[2] > 0; };
    const shadows = [...src.matchAll(/(?<![-\w])box-shadow\s*:\s*([^;}"]+)/g)].map(m => m[1]).filter(v => v.split(/,(?![^(]*\))/).some(blurred));
    expect(shadows).toEqual([]);
    expect([...src.matchAll(/--sh-[12]\s*:/g)]).toHaveLength(0);
    // Italic is only ever the person's words, in the serif; a cover's colour is a frame, never a field behind a name.
    for (const m of src.matchAll(/font\s*:\s*italic[^;}"]*/g)) expect(m[0]).toMatch(/var\(--serif\)/);
    expect(src).not.toMatch(/export const coverAttr[^\n]*background:/);
  });

  it('has one accent, flat: the add button, a switch that is on and a decision are the same green', () => {
    const all = app.map(read).join('\n');
    expect(all).toMatch(/\.fab \{ background: var\(--accent\)/);
    expect(all).toMatch(/\.toggle\.on \{ background: var\(--accent\)/);
    expect(all).toMatch(/\.b-words\.k-decision \{[^}]*background: var\(--decision\)/);
    expect(all).not.toMatch(/\.toggle\.on \{ background: var\(--ink\)/);
  });

  it('keeps the ghost to the logo and the one empty page where the window has nothing else to show', () => {
    // Where the drawn ghost (with eyes and moods) may appear; the flat mark (Mark) is the logo and goes where a logo goes.
    const allowed = new Map([
      ['src/renderer/parts.tsx', 'Empty, only when asked for with `ghost`'],
      ['src/renderer/app.tsx', 'the library button in the dock, and the window while it opens'],
      ['src/web/main.tsx', 'the page while it opens'],
      ['src/renderer/island.tsx', 'the island: the wink when something is kept'],
    ]);
    const found = code.filter(f => /<Ghost\b/.test(read(f)) && !allowed.has(rel(f))).map(rel);
    expect(found).toEqual([]);
    // Of the empty pages, only the one that says the window could not be drawn asks for the ghost.
    const asking = code.filter(f => /<Empty\b[^>]*\bghost\b/.test(read(f))).map(rel).sort();
    expect(asking).toEqual(['src/renderer/main.tsx', 'src/web/main.tsx']);
  });

  it('has no eyebrows: no label in spaced capitals over a heading', () => {
    const found: string[] = [];
    for (const f of styled) for (const d of declarations(read(f))) if (d.prop === 'text-transform' && d.value === 'uppercase') found.push(`${rel(f)} ${d.sel}`);
    expect(found).toEqual([]);
  });

  it('says things plainly: none of the generated cadence the owner named', () => {
    const said = [...code, ...pages].map(f => [rel(f), read(f)] as const);
    for (const [f, s] of said) expect(s, f).not.toMatch(/ready when you are|has a beginning|Ghast keeps it\.|tripped over something|Good (morning|afternoon|evening|night)\./i);
  });
});
