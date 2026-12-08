import { describe, expect, it } from 'vitest';
import { frameStyle } from '../src/core/frame';
import { COVER_AA, INK, THEMES, WHITE, contrastOf, coverOf, firstWords, extractColours, fillFrom, mergePalettes, parseHex, readable, themeFor, toHsl, vividness } from '../src/core/cover';

/** A picture as a canvas would hand it over: RGBA, one pixel after another. */
function picture(parts: [string, number][], alpha = 255): Uint8ClampedArray {
  const total = parts.reduce((n, [, k]) => n + k, 0), out = new Uint8ClampedArray(total * 4);
  let i = 0;
  for (const [hex, k] of parts) { const [r, g, b] = parseHex(hex); for (let j = 0; j < k; j++, i += 4) out.set([r, g, b, alpha], i); }
  return out;
}

describe('colours drawn from a picture', () => {
  it('finds the colours a picture is made of', () => {
    const got = extractColours(picture([['#1d4ed8', 600], ['#f97316', 400]]));
    expect(got).toHaveLength(2);
    expect(got.map(parseHex).map(c => c[2] > c[0] ? 'blue' : 'orange').sort()).toEqual(['blue', 'orange']);
  });

  it('lets a small vivid accent in a screenshot of white and black come first', () => {
    const got = extractColours(picture([['#ffffff', 700], ['#111111', 250], ['#ff5a1f', 50]]));
    expect(vividness(parseHex(got[0]))).toBeGreaterThan(.6);
    expect(got).toHaveLength(3);
  });

  it('merges what the eye calls one colour, and leaves out specks and see-through pixels', () => {
    const got = extractColours(picture([['#2050d0', 300], ['#2252d4', 300], ['#2454d8', 300], ['#ff0000', 1]]));
    expect(got).toHaveLength(1);
    expect(extractColours(picture([['#ff0000', 50]], 0))).toEqual([]);
    expect(extractColours([])).toEqual([]);
  });

  it('is the same every time', () => {
    const px = picture([['#0c7a57', 300], ['#fde68a', 120], ['#16171b', 500]]);
    expect(extractColours(px)).toEqual(extractColours(px));
  });

  it('merges several pictures into one palette, the shared colours first', () => {
    const merged = mergePalettes([['#ff0000', '#00ff00'], ['#fe0101', '#0000ff']]);
    expect(merged[0]).toBe('#ff0000');
    expect(merged).toHaveLength(3);
  });
});

describe('a cover', () => {
  const seeds = ['Umbrella', 'Margin', 'Inbox', 'Checkout redesign', 'Brand guidelines', 'References', 'a', '名前', 'x'.repeat(300)];

  it('is the same for the same input, and differs between names', () => {
    expect(coverOf({ seed: 'Umbrella' })).toEqual(coverOf({ seed: 'Umbrella' }));
    const csss = new Set(seeds.map(s => coverOf({ seed: s }).css));
    expect(csss.size).toBeGreaterThan(5);
  });

  it('takes a chosen theme first, then the pictures, then a theme picked by the name', () => {
    expect(coverOf({ seed: 'Umbrella', theme: 'ember', colours: ['#1d4ed8'] }).from).toBe('ember');
    const pics = coverOf({ seed: 'Umbrella', colours: ['#1d4ed8', '#ffffff'] });
    expect(pics.from).toBe('pictures');
    expect(pics.css).not.toBe(coverOf({ seed: 'Umbrella' }).css);
    // Pictures with no colour in them (white, black, grey) give nothing to draw from: the name's theme is used.
    expect(coverOf({ seed: 'Umbrella', colours: ['#ffffff', '#111111', '#808080'] }).from).toBe(themeFor('Umbrella').id);
    expect(coverOf({ seed: 'Umbrella', theme: 'nonsense' }).from).toBe(themeFor('Umbrella').id);
  });

  it('takes its colour from the most telling vivid colour of the pictures, and none from white and black', () => {
    const f = fillFrom(['#ff5a1f', '#1d4ed8'])!;
    expect(Math.abs(toHsl(parseHex(f))[0] - toHsl(parseHex('#ff5a1f'))[0])).toBeLessThan(4);
    expect(fillFrom(['#ffffff', '#000000'])).toBeNull();
  });

  it('keeps words on it at AA, whatever it is drawn from, by moving the colour and never by veiling it', () => {
    const inputs = [
      ...THEMES.map(t => ({ seed: 'x', theme: t.id })),
      ...seeds.map(seed => ({ seed })),
      // Hard cases: a pale palette, a mid-grey-ish one, a clash of dark and light, a pure green.
      { seed: 'pale', colours: ['#fde68a', '#fecdd3', '#bae6fd'] },
      { seed: 'mid', colours: ['#3b82f6', '#22c55e', '#ef4444'] },
      { seed: 'clash', colours: ['#facc15', '#1e1b4b', '#f0abfc'] },
      { seed: 'one', colours: ['#00ff00'] },
      { seed: 'grey-blue', colours: ['#6b7f99'] },
    ];
    for (const input of inputs) {
      const c = coverOf(input);
      expect([WHITE, INK]).toContain(c.ink);
      expect(contrastOf(parseHex(c.fill), parseHex(c.ink)), JSON.stringify(input)).toBeGreaterThanOrEqual(COVER_AA);
    }
    // A colour that already reads is left exactly as it is.
    expect(readable('#0c7a57')).toEqual({ fill: '#0c7a57', ink: WHITE });
    // One that doesn't keeps its hue and moves only as far as it must.
    const moved = readable('#7a8a9a');
    expect(contrastOf(parseHex(moved.fill), parseHex(moved.ink))).toBeGreaterThanOrEqual(COVER_AA);
    expect(contrastOf(parseHex(moved.fill), parseHex(moved.ink))).toBeLessThan(COVER_AA + .5);
  });

  it('uses every theme’s own colour as it is, so the colours on the chooser are the colours on the cover', () => {
    for (const t of THEMES) expect(coverOf({ seed: 'x', theme: t.id }).fill, t.id).toBe(t.fill);
  });

  it('is one flat colour: its CSS is a hex and never a gradient', () => {
    for (const input of [{ seed: 'Umbrella', colours: ['#f97316'] }, { seed: 'Umbrella' }, ...THEMES.map(t => ({ seed: 'x', theme: t.id }))]) {
      const c = coverOf(input);
      expect(c.css).toMatch(/^#[0-9a-f]{6}$/);
      expect(c.css).toBe(c.fill);
    }
  });
});

describe('a cover behind a framed picture', () => {
  it('is kept as a backdrop when it names a theme or the picture’s own colours, and nothing else', () => {
    expect(frameStyle({ backdrop: 'cover:garden' }).backdrop).toBe('cover:garden');
    expect(frameStyle({ backdrop: 'cover:own' }).backdrop).toBe('cover:own');
    expect(frameStyle({ backdrop: 'cover:nonsense' }).backdrop).toBe('paper');
    expect(frameStyle({ backdrop: 'cover:' }).backdrop).toBe('paper');
  });
});

describe('a words card on a cover', () => {
  it('is cut at a word with an ellipsis, never in the middle of one', () => {
    const long = 'A built prototype or a captured website opens as the real page inside Ghast, in a laptop-sized frame you can scroll';
    const t = firstWords(long);
    expect(t.endsWith('…')).toBe(true);
    expect(t.length).toBeLessThanOrEqual(91);
    expect(long.startsWith(t.slice(0, -1))).toBe(true);
    expect(long[t.length - 1]).toBe(' ');
    expect(firstWords('Short and whole.')).toBe('Short and whole.');
    expect(firstWords('  spaced\n\nout  ')).toBe('spaced out');
  });
});
