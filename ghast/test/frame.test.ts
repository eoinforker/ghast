import { describe, expect, it } from 'vitest';
import { DEFAULT_FRAME, MAX_SIDE, backdropColor, captionSize, captionWidth, exportScale, frameName, frameStyle, isDark, layout, ratioOf, sameFrame, wordsColor, wrapLines } from '../src/core/frame';

const pic = { w: 1600, h: 1000 };
const flat = { ...DEFAULT_FRAME, padding: 0, radius: 0, shadow: 0 };
// Every letter is ten wide: easy to count.
const measure = (s: string) => s.length * 10;

describe('a frame’s settings', () => {
  it('come back as they were kept', () => {
    const s = { ...DEFAULT_FRAME, backdrop: 'sage', padding: 0.7, ratio: '1:1' as const, dark: true, caption: true, scale: 1 as const };
    expect(frameStyle(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
  it('are made safe when what was kept is not', () => {
    expect(frameStyle(null)).toEqual(DEFAULT_FRAME);
    const s = frameStyle({ backdrop: 'neon', color: 'red', padding: 9, radius: -2, shadow: 'x', ratio: '21:9', scale: 7 });
    expect(s.backdrop).toBe('paper'); expect(s.color).toBe(DEFAULT_FRAME.color);
    expect(s.padding).toBe(1); expect(s.radius).toBe(0); expect(s.shadow).toBe(DEFAULT_FRAME.shadow);
    expect(s.ratio).toBe('auto'); expect(s.scale).toBe(2);
  });
  it('fall back to paper when the picture behind is gone', () => {
    expect(frameStyle({ backdrop: 'image' }).backdrop).toBe('paper');
    expect(frameStyle({ backdrop: 'image', image: 'backdrop-1.png' }).backdrop).toBe('image');
  });
  it('know when nothing was changed', () => {
    expect(sameFrame(DEFAULT_FRAME, frameStyle({}))).toBe(true);
    expect(sameFrame(DEFAULT_FRAME, { ...DEFAULT_FRAME, shadow: 0.1 })).toBe(false);
  });
});

describe('the backdrop', () => {
  it('has a night version of every swatch', () => {
    expect(backdropColor({ ...DEFAULT_FRAME, backdrop: 'paper' })).toBe('#fcfbf9');
    expect(backdropColor({ ...DEFAULT_FRAME, backdrop: 'paper', dark: true })).toBe('#121317');
    expect(isDark(backdropColor({ ...DEFAULT_FRAME, backdrop: 'clay', dark: true })!)).toBe(true);
    expect(isDark(backdropColor({ ...DEFAULT_FRAME, backdrop: 'clay' })!)).toBe(false);
  });
  it('is the person’s colour when they chose one, and nothing flat otherwise', () => {
    expect(backdropColor({ ...DEFAULT_FRAME, backdrop: 'color', color: '#336699' })).toBe('#336699');
    expect(backdropColor({ ...DEFAULT_FRAME, backdrop: 'cover:own' })).toBeNull();
    // The picture blurred behind itself is no longer offered: a style that asks for it gets the picture's own colour.
    expect(frameStyle({ backdrop: 'blur' }).backdrop).toBe('cover:own');
    expect(backdropColor({ ...DEFAULT_FRAME, backdrop: 'none' })).toBeNull();
  });
  it('puts light words on dark', () => {
    expect(isDark('#000000')).toBe(true); expect(isDark('#ffffff')).toBe(false);
    expect(wordsColor({ ...DEFAULT_FRAME, dark: true })).not.toBe(wordsColor(DEFAULT_FRAME));
  });
});

describe('the layout', () => {
  it('with nothing asked is the picture itself', () => {
    const l = layout(pic, flat);
    expect([l.w, l.h]).toEqual([1600, 1000]); expect(l.pic).toEqual({ x: 0, y: 0, w: 1600, h: 1000 });
    expect(l.radius).toBe(0); expect(l.shadow).toBeNull(); expect(l.words).toBeNull();
  });
  it('never scales the picture, and leaves the same room on every side', () => {
    const l = layout(pic, { ...flat, padding: 0.5 });
    expect(l.pic.w).toBe(1600); expect(l.pic.h).toBe(1000);
    expect(l.pic.x).toBe(l.pic.y); expect(l.w).toBe(1600 + 2 * l.pic.x); expect(l.h).toBe(1000 + 2 * l.pic.y);
    expect(l.pic.x).toBeGreaterThan(80);
  });
  it('grows a fixed shape round the picture, centred', () => {
    for (const r of ['16:9', '4:3', '1:1', '9:16'] as const) {
      const l = layout(pic, { ...flat, padding: 0.3, ratio: r }), a = layout(pic, { ...flat, padding: 0.3 });
      expect(Math.abs(l.w / l.h - ratioOf(r)!)).toBeLessThan(0.002);
      expect(l.w).toBeGreaterThanOrEqual(a.w); expect(l.h).toBeGreaterThanOrEqual(a.h);
      expect(Math.abs(l.pic.x * 2 + l.pic.w - l.w)).toBeLessThanOrEqual(1);
      expect(Math.abs(l.pic.y * 2 + l.pic.h - l.h)).toBeLessThanOrEqual(1);
    }
  });
  it('rounds corners and drops a shadow in proportion to the picture', () => {
    const small = layout({ w: 400, h: 300 }, { ...flat, radius: 1, shadow: 1 }), big = layout({ w: 4000, h: 3000 }, { ...flat, radius: 1, shadow: 1 });
    expect(big.radius).toBe(small.radius * 10);
    expect(big.shadow!.blur).toBeGreaterThan(small.shadow!.blur * 9);
    expect(small.shadow!.alpha).toBeLessThanOrEqual(0.4);
  });
  it('makes room for the caption under the picture, with a margin even at no padding', () => {
    const size = captionSize(pic), l = layout(pic, flat, { lines: 2, size });
    expect(l.words).not.toBeNull();
    expect(l.words!.x).toBe(l.pic.x); expect(l.words!.w).toBe(captionWidth(pic)); expect(l.words!.w).toBeLessThanOrEqual(1600);
    expect(captionWidth({ w: 300, h: 600 })).toBe(300);
    expect(l.words!.y).toBeGreaterThan(l.pic.y + l.pic.h);
    expect(l.words!.y + 2 * l.words!.line).toBeLessThanOrEqual(l.h - l.pic.y + 1);
    expect(l.pic.x).toBeGreaterThanOrEqual(size);
    expect(layout(pic, flat, { lines: 0, size }).words).toBeNull();
  });
  it('keeps the caption readable on a small picture', () => {
    expect(captionSize({ w: 200, h: 120 })).toBe(13);
    expect(captionSize({ w: 3200, h: 2000 })).toBeGreaterThan(captionSize(pic));
  });
});

describe('the export', () => {
  it('is made at the scale asked for when it fits', () => {
    expect(exportScale({ w: 2000, h: 1200 }, 2)).toBe(2);
    expect(exportScale({ w: 2000, h: 1200 }, 1)).toBe(1);
  });
  it('is made smaller, never larger than a canvas can hold', () => {
    const k = exportScale({ w: 6000, h: 3000 }, 2);
    expect(k).toBeLessThan(2); expect(6000 * k).toBeLessThanOrEqual(MAX_SIDE);
    expect(exportScale({ w: 20000, h: 100 }, 1) * 20000).toBeLessThanOrEqual(MAX_SIDE);
  });
  it('gets a name any system will take', () => {
    expect(frameName('Pricing: v2 / final?')).toBe('Pricing v2 final framed.png');
    expect(frameName('')).toBe('Capture framed.png');
  });
});

describe('the person’s words, broken into lines', () => {
  it('are left exactly as written when they fit', () => {
    expect(wrapLines('Because it is calmer.', measure, 400)).toEqual(['Because it is calmer.']);
  });
  it('break between words', () => {
    expect(wrapLines('one two three four five', measure, 100)).toEqual(['one two', 'three four', 'five']);
  });
  it('keep the person’s own line breaks', () => {
    expect(wrapLines('first\n\nsecond', measure, 400)).toEqual(['first', 'second']);
  });
  it('break a word that is longer than the line', () => {
    const lines = wrapLines('see https://example.com/a/very/long/address now', measure, 120, 9);
    expect(lines.every(l => measure(l) <= 120)).toBe(true);
    expect(lines.join('').replace(/ /g, '')).toBe('seehttps://example.com/a/very/long/addressnow');
  });
  it('end in an ellipsis when there are too many lines, and still fit', () => {
    const lines = wrapLines('one two three four five six seven eight nine ten', measure, 100, 2);
    expect(lines.length).toBe(2); expect(lines[1].endsWith('…')).toBe(true);
    expect(lines.every(l => measure(l) <= 100)).toBe(true);
    expect(lines[0]).toBe('one two');
  });
  it('say nothing when there is nothing', () => { expect(wrapLines('   ', measure, 100)).toEqual([]); });
});
