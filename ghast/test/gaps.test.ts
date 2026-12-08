import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { activeWindowID, appFromClass, barAddress, frontSays, frontSupport, noActiveWindow, parseXprop } from '../src/core/front';
import { blockItem, findBlocks, match, search } from '../src/core/palette';
import { questionsFor } from '../src/core/questions';
import { Sealer, isSealed, open, seal, sealSettings } from '../src/core/secret';
import { FILLER, STOP, projectStats, throughlines, words } from '../src/core/sense';
import { DEFAULT_SETTINGS, Entry, newEntry, own } from '../src/core/types';

// What an independent review found missing, held here: examples that are never counted as the person's work,
// throughlines without filler, knowing the app in front on Linux (and saying when it can't be known), keys
// sealed like the session token, and one matcher for the palette and the search beside it.

const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const mk = (project: string, fields: Partial<Entry> = {}): Entry => Object.assign(newEntry('capture', project), fields);
const demo: Entry[] = JSON.parse(fs.readFileSync(path.join(__dirname, '../../Resources/Demo/entries.json'), 'utf8'));

describe('examples are not the person’s work', () => {
  const shipped = demo.map(e => ({ ...e, example: true }));
  const mine = [mk('Checkout', { title: 'Pricing table', rationale: 'The middle plan should be the obvious choice.' })];

  it('counts only what is the person’s own', () => {
    expect(own([...shipped, ...mine])).toEqual(mine);
    expect(own(mine)).toBe(mine); // nothing to leave out, nothing copied
    const { stats } = projectStats(own([...shipped, ...mine]), ['Glasshouse', 'Margin', 'Checkout']);
    expect(stats.map(s => s.count)).toEqual([0, 0, 1]);
  });

  it('finds no throughline in two shipped projects, however much they share', () => {
    expect(throughlines(demo).length).toBeGreaterThan(0); // the same blocks, were they someone's own
    expect(throughlines(shipped)).toEqual([]);
    expect(throughlines([...shipped, ...mine])).toEqual([]);
  });

  it('asks nothing about them in the look-back', () => {
    expect(questionsFor(demo.filter(e => e.project === 'Margin'), { limit: 50 }).length).toBeGreaterThan(0);
    expect(questionsFor(own(shipped.filter(e => e.project === 'Margin')), { limit: 50 })).toEqual([]);
  });

  it('the app marks them when it seeds them, removes them in one request, and never counts them', () => {
    const main = read('src/main/main.ts');
    expect(main).toContain('.map(e => ({ ...e, example: true }))');
    expect(main).toContain('removeExamples: () => removeExamples()');
    expect(main).toContain('restoreExamples: () => restoreExamples()');
    // The weekly look-back's count, the library's figures and the look-back's questions all go through own().
    expect(read('src/main/sources.ts')).toContain('own(this.archive.entries)');
    expect(read('src/renderer/views/home.tsx')).toContain('const mine = useMemo(() => own(entries), [entries]);');
    expect(read('src/renderer/views/lookback.tsx')).toContain('own(props.entries)');
  });

  it('nothing in the library keeps score', () => {
    const home = read('src/renderer/views/home.tsx');
    expect(home).not.toMatch(/How documenting has gone|rhythm\(|className="beat"|%`?\}?<\/dd>/);
    expect(read('src/core/sense.ts')).not.toMatch(/export function rhythm/);
  });
});

describe('throughlines leave filler out', () => {
  it('has a stop list that covers grammar, and a filler list for words that name nothing', () => {
    for (const w of ['should', 'would', 'could', 'because', 'their', "don't", 'through', 'which']) expect(STOP.has(w), w).toBe(true);
    for (const w of ['said', 'asked', 'name', 'named', 'tried', 'think', 'thought', 'started', 'called']) expect(FILLER.has(w), w).toBe(true);
    expect(words('We should ask whether it’s the client’s call')).toEqual(['client', 'call']);
  });

  it('never puts a filler word forward as something the person keeps coming back to', () => {
    const say = (project: string, rationale: string) => mk(project, { rationale });
    const list = [
      say('A', 'She said the name should be shorter, and asked about contrast.'), say('A', 'He asked for the name again and said contrast was fine.'),
      say('B', 'They said it should have a name. Contrast is still too low.'), say('B', 'Asked what the name said about us.'),
    ];
    const terms = throughlines(list).map(t => t.term);
    expect(terms).toContain('contrast');
    for (const w of ['should', 'said', 'asked', 'name']) expect(terms, w).not.toContain(w);
  });
});

describe('the app in front, on Linux', () => {
  const tools = { xprop: true, xdotool: false };
  it('can be known on X11 with xprop or xdotool, and nowhere else on Linux', () => {
    expect(frontSupport({ platform: 'darwin', env: {}, tools: { xprop: false, xdotool: false } })).toEqual({ ok: true });
    expect(frontSupport({ platform: 'win32', env: {}, tools: { xprop: false, xdotool: false } })).toEqual({ ok: true });
    expect(frontSupport({ platform: 'linux', env: { DISPLAY: ':0', XDG_SESSION_TYPE: 'x11' }, tools })).toEqual({ ok: true });
    expect(frontSupport({ platform: 'linux', env: { DISPLAY: ':0' }, tools: { xprop: false, xdotool: true } })).toEqual({ ok: true });
    expect(frontSupport({ platform: 'linux', env: { DISPLAY: ':0', XDG_SESSION_TYPE: 'x11' }, tools: { xprop: false, xdotool: false } })).toEqual({ ok: false, why: 'tools' });
    // Wayland, with or without XWayland's DISPLAY, and with the tools installed: an app is not told.
    expect(frontSupport({ platform: 'linux', env: { DISPLAY: ':0', XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0' }, tools })).toEqual({ ok: false, why: 'wayland' });
    expect(frontSupport({ platform: 'linux', env: { DISPLAY: ':0', WAYLAND_DISPLAY: 'wayland-0' }, tools })).toEqual({ ok: false, why: 'wayland' });
    expect(frontSupport({ platform: 'linux', env: {}, tools })).toEqual({ ok: false, why: 'wayland' });
  });

  it('says plainly why not, and what still works', () => {
    expect(frontSays(undefined)).toBeNull();
    expect(frontSays('wayland')!.title).toMatch(/Wayland/);
    expect(frontSays('tools')!.text).toMatch(/xprop.*x11-utils.*xdotool/);
    for (const why of ['wayland', 'tools', 'desktop'] as const) expect(frontSays(why)!.text).toMatch(/Capturing by hand.*work/);
  });

  it('reads what xprop prints', () => {
    expect(activeWindowID('_NET_ACTIVE_WINDOW(WINDOW): window id # 0x3a00007')).toBe('0x3a00007');
    expect(activeWindowID('_NET_ACTIVE_WINDOW(CARDINAL) = 2097164')).toBe('0x20000c');
    expect(activeWindowID('_NET_ACTIVE_WINDOW(WINDOW): window id # 0x0')).toBeNull(); // nothing is in front
    expect(activeWindowID('_NET_ACTIVE_WINDOW:  no such atom on any window.')).toBeNull();
    expect(noActiveWindow('_NET_ACTIVE_WINDOW:  no such atom on any window.')).toBe(true);
    expect(noActiveWindow('')).toBe(true);
    expect(noActiveWindow('_NET_ACTIVE_WINDOW(WINDOW): window id # 0x0')).toBe(false);
    expect(parseXprop('WM_CLASS(STRING) = "figma-linux", "figma-linux"\n_NET_WM_NAME(UTF8_STRING) = "Checkout – Figma"\nWM_NAME(STRING) = "Checkout"')).toEqual({ app: 'Figma', title: 'Checkout – Figma' });
    expect(parseXprop('WM_CLASS(STRING) = "google-chrome", "Google-chrome"\n_NET_WM_NAME:  not found.\nWM_NAME(STRING) = "A \\"quoted\\" page - Google Chrome"')).toEqual({ app: 'Google Chrome', title: 'A "quoted" page - Google Chrome' });
    expect(parseXprop('WM_CLASS:  not found.')).toEqual({ app: undefined, title: undefined });
    // A plain STRING title prints what isn't ASCII as octal bytes; it is read back as the words it was.
    expect(parseXprop('WM_CLASS(STRING) = "xterm", "Figma"\n_NET_WM_NAME:  not found.\nWM_NAME(STRING) = "Checkout \\342\\200\\223 Figma"')).toEqual({ app: 'Figma', title: 'Checkout – Figma' });
    expect(parseXprop('WM_CLASS(STRING) = "a", "Sketch"\n_NET_WM_NAME(UTF8_STRING) = "Übersicht – 日本"')).toEqual({ app: 'Sketch', title: 'Übersicht – 日本' });
    expect(appFromClass('Blender')).toBe('Blender');
    expect(appFromClass('org.inkscape.Inkscape')).toBe('Inkscape');
  });

  it('the tracker has a Linux branch that uses only those tools, and Windows reads a browser’s address bar', () => {
    const platform = read('src/main/platform.ts');
    expect(platform).toMatch(/else if \(this\.support\.ok\) \{\s*this\.startX11\(\);/);
    expect(platform).toContain("run('xprop', ['-root', '_NET_ACTIVE_WINDOW']");
    expect(platform).toContain("run('xdotool', ['getactivewindow', 'getwindowpid', 'getwindowname']");
    expect(platform).toContain('UIAutomationClient');
    expect(platform).toContain('done(barAddress(said))');
    // The address is asked for at capture time, by a shell of its own: the one that watches the foreground window is as it was.
    const tracker = platform.slice(platform.indexOf('private startWindows()'), platform.indexOf('private windowsAddress()'));
    expect(tracker).not.toMatch(/UIAutomation|ReadLine/); expect(tracker).toContain('Start-Sleep -Milliseconds 2500');
    expect(JSON.parse(read('package.json')).dependencies).toEqual({ '@anthropic-ai/sdk': expect.any(String), 'electron-updater': expect.any(String), 'uiohook-napi': expect.any(String) });
  });

  it('takes an address bar’s words as an address only when they read as one', () => {
    expect(barAddress('example.org/pricing?plan=2')).toBe('https://example.org/pricing?plan=2');
    expect(barAddress('https://example.org/')).toBe('https://example.org/');
    expect(barAddress('how to kern a headline')).toBeNull(); // being typed in, or a search
    expect(barAddress('chrome://settings')).toBeNull();
    expect(barAddress('about:blank')).toBeNull();
    expect(barAddress('')).toBeNull();
    expect(barAddress(undefined)).toBeNull();
  });
});

describe('keys are sealed like the session token', () => {
  const box: Sealer = { available: () => true, encrypt: s => Buffer.from([...s].reverse().join(''), 'utf8'), decrypt: b => [...Buffer.from(b).toString('utf8')].reverse().join('') };
  const none: Sealer = { available: () => false, encrypt: () => { throw new Error('no keychain'); }, decrypt: () => { throw new Error('no keychain'); } };

  it('seals once, opens again, and leaves a value alone where nothing can seal it', () => {
    const s = seal('sk-ant-123', box)!;
    expect(isSealed(s)).toBe(true);
    expect(s).not.toContain('sk-ant-123');
    expect(seal(s, box)).toBe(s);
    expect(open(s, box)).toBe('sk-ant-123');
    expect(open('typed-long-ago', box)).toBe('typed-long-ago');
    expect(seal('sk-ant-123', none)).toBe('sk-ant-123');
    expect(open(s, none)).toBeNull(); // sealed by a keychain that is gone: no key, rather than nonsense sent as one
    expect(seal(undefined, box)).toBeUndefined();
    expect(open(undefined, box)).toBeNull();
  });

  it('seals values an older version left as typed, the first time they are read', () => {
    const old = { ...DEFAULT_SETTINGS, ai: { provider: 'anthropic' as const, key: 'sk-ant-123' }, figmaToken: 'figd_abc', service: { url: 'https://s', handle: 'mira', token: 'tok' } };
    const patch = sealSettings(old, box)!;
    expect(isSealed(patch.ai!.key)).toBe(true); expect(patch.ai!.provider).toBe('anthropic');
    expect(isSealed(patch.figmaToken)).toBe(true);
    expect(isSealed(patch.service!.token)).toBe(true); expect(patch.service!.handle).toBe('mira');
    expect(JSON.stringify(patch)).not.toMatch(/sk-ant-123|figd_abc|"tok"/);
    expect(sealSettings({ ...old, ...patch }, box)).toBeNull(); // nothing left to do
    expect(sealSettings(old, none)).toBeNull();
    expect(sealSettings(DEFAULT_SETTINGS, box)).toBeNull();
  });

  it('the app seals a key on its way to disk and opens it only where it is sent', () => {
    const main = read('src/main/main.ts');
    expect(main).toContain('sealStored(archive);');
    expect(main).toContain('sealed(next.ai.key)');
    expect(main).toContain('next.figmaToken = sealed(next.figmaToken)');
    expect(main).toContain('const ai = aiOf(archive.settings);');
    expect(read('src/main/capture.ts')).toContain('aiOf(this.archive.settings)');
    expect(read('src/main/sources.ts')).toContain('figmaTokenOf(this.archive.settings)');
    // Nothing in main reads either straight from settings to send it.
    for (const f of ['capture.ts', 'sources.ts', 'ai.ts']) expect(read('src/main/' + f)).not.toMatch(/settings\.figmaToken|settings\.ai\b(?!\))/);
  });
});

describe('search is the palette’s matcher', () => {
  const list = [
    mk('Shop', { title: 'Pricing table', rationale: 'Three tiers, the middle one loudest.' }),
    mk('Shop', { title: 'Hero', body: 'A headline about pricing.' }),
    mk('Shop', { title: 'Nudge as a small pill', windowTitle: 'Checkout flow' }),
    mk('Shop', { title: 'Footer' }),
  ];

  it('finds exactly the blocks the palette would, best first', () => {
    for (const q of ['pricing', 'prc tbl', 'nudge pill', 'checkout', 'tiers', 'zzqx', 'hero pricing']) {
      const want = list.map(e => match(blockItem(e), q)).filter(h => !!h).sort((a, b) => b!.score - a!.score).map(h => h!.item.entry.id);
      expect(findBlocks(list, q).map(e => e.id), q).toEqual(want);
    }
    expect(findBlocks(list, 'prc tbl').map(e => e.title)).toEqual(['Pricing table']); // letters in order, as in the palette
    expect(findBlocks(list, 'pricing')[0].title).toBe('Pricing table'); // in the title beats in the words
    expect(findBlocks(list, '  ')).toBe(list);
    // And the palette itself reads a block through the same item.
    const hits = search(list.map(blockItem), 'checkout').flatMap(s => s.hits).map(h => h.item.entry.title);
    expect(hits).toEqual(findBlocks(list, 'checkout').map(e => e.title));
  });

  it('is what the grid, the library and the timeline all use', () => {
    expect(read('src/renderer/views/blocks.tsx')).toContain('if (query.trim()) return findBlocks(entries, query);');
    expect(read('src/renderer/views/timeline.tsx')).toContain('findBlocks(entries, query)');
    expect(read('src/renderer/app.tsx')).toContain('({ ...blockItem(e), run: () => setFocus(e.id) })');
    for (const f of ['views/blocks.tsx', 'views/timeline.tsx', 'views/home.tsx', 'app.tsx']) expect(read('src/renderer/' + f), f).not.toContain('searchText');
  });
});

/** Just enough of a PNG reader for an 8-bit RGBA picture: its size, and the colour at a point. */
function png(file: Buffer): { width: number; height: number; at: (x: number, y: number) => number[] } {
  const zlib = require('node:zlib') as typeof import('node:zlib');
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20);
  expect([file[24], file[25]]).toEqual([8, 6]); // 8 bits a channel, RGBA
  const parts: Buffer[] = [];
  for (let o = 8; o < file.length;) { const n = file.readUInt32BE(o), type = file.toString('latin1', o + 4, o + 8); if (type === 'IDAT') parts.push(file.subarray(o + 8, o + 8 + n)); o += 12 + n; }
  const raw = zlib.inflateSync(Buffer.concat(parts)), row = width * 4, px = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (row + 1)];
    for (let i = 0; i < row; i++) {
      const v = raw[y * (row + 1) + 1 + i], a = i >= 4 ? px[y * row + i - 4] : 0, b = y ? px[(y - 1) * row + i] : 0, c = y && i >= 4 ? px[(y - 1) * row + i - 4] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      px[y * row + i] = (v + (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0)) & 255;
    }
  }
  return { width, height, at: (x, y) => [...px.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)] };
}

describe('craft', () => {
  it('the icon is one flat fill: no gradient, no glow', () => {
    const tile = read('scripts/icons.cjs').split('\n').find(l => l.startsWith('const tile'))!;
    expect(tile).not.toMatch(/gradient|shadow|blur|rgba/);
    expect(tile).toContain('background:#121317');
    // And the pictures that ship were drawn that way: every opaque pixel that isn't the ghost's white, or the soft edge between the two, is that one colour.
    for (const f of ['assets/icon-256.png', 'assets/icons/128x128.png', 'assets/icons/512x512.png', 'assets/icon.png']) {
      const { width, height, at } = png(fs.readFileSync(path.join(__dirname, '..', f)));
      let dark = 0, flat = 0, tinted = 0;
      for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
        const [r, g, b, a] = at(x, y);
        if (a !== 255 || Math.max(r, g, b) > 90) continue;
        dark++;
        if (r === 18 && g === 19 && b === 23) flat++;
        // Anything else may only be the tile's colour mixed with the ghost's white along its edge: never a colour of its own.
        const t = (r - 18) / 237; if (Math.abs(g - (19 + t * 236)) > 3 || Math.abs(b - (23 + t * 232)) > 3) tinted++;
      }
      expect(dark, f).toBeGreaterThan(500);
      expect(tinted, f).toBe(0);
      expect(flat / dark, f).toBeGreaterThan(0.97);
    }
  });

  it('nothing in the windows is a system menu', () => {
    for (const f of fs.readdirSync(path.join(__dirname, '../src/renderer'), { recursive: true }) as string[]) {
      if (/\.tsx$/.test(f)) expect(read('src/renderer/' + f), f).not.toMatch(/<select[\s>]/);
    }
  });

  it('captions start where their picture does, in every grid', () => {
    const css = ['ghast.css', 'palette.css', 'craft.css', 'styles.css'].map(f => read('src/renderer/' + f)).join('\n');
    expect(css).toMatch(/\.block figcaption \{[^}]*text-align: left/);
    expect(css).toMatch(/\.ask-why \{[^}]*text-align: left/);
    expect(css).not.toMatch(/\.(block|thumb|pin|sk-grid|sk-strip) figcaption[^{]*\{[^}]*text-align: center/);
    // And a picture stands on the foot of its square, so no band is left between it and its caption.
    expect(css).toMatch(/\.b-pic \{[^}]*place-items: end start/);
  });

  it('signing in asks for a name, a handle, an address and a password; which service is under Advanced', () => {
    const sheets = read('src/renderer/views/sheets.tsx');
    const form = sheets.slice(sheets.indexOf('<Sheet title="Ghast account"'));
    const at = (s: string) => { const i = form.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i; };
    expect([at('>Name<'), at("'Handle' : 'Handle or email'"), at('>Email<'), at('>Password<'), at('>Advanced<'), at('>Service address<')]).toEqual([...[at('>Name<'), at("'Handle' : 'Handle or email'"), at('>Email<'), at('>Password<'), at('>Advanced<'), at('>Service address<')]].sort((a, b) => a - b));
    expect(form).toMatch(/\{advanced && <div id="acct-adv">\s*<label>Service address/);
  });
});
