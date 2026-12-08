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
