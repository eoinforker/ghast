import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast } from '../src/core/chrome';
import {
  DEFAULT_COLLAGE_BOX,
  GHAST_MARK_PATH,
  STORY_HEIGHT,
  STORY_THEMES,
  STORY_THEME_LIST,
  STORY_WIDTH,
  buildStoryFilename,
  canShareStoryFiles,
  computeCollageFrames,
  computeCoverCrop,
  fallbackPaletteForTheme,
  formatHandle,
  formatItemCount,
  formatStoryUrl,
  loadStoryImage,
  normalizeHex,
  normalizePalette,
  pickStoryNotes,
  renderStoryCardToCanvas,
  resolveStoryTheme,
  wrapTextLines,
} from '../src/renderer/story-card';

describe('Story Card dimensions & themes', () => {
  it('targets crisp 1080x1920 (exact 9:16) Instagram Story output', () => {
    expect(STORY_WIDTH).toBe(1080);
    expect(STORY_HEIGHT).toBe(1920);
    expect(STORY_WIDTH / STORY_HEIGHT).toBeCloseTo(9 / 16, 6);
    expect(GHAST_MARK_PATH.length).toBeGreaterThan(40);
  });

  it('defines the three on-brand themes with high-contrast ink on background', () => {
    expect(STORY_THEME_LIST.map(t => t.id)).toEqual(['obsidian', 'paper', 'malachite']);
    expect(STORY_THEMES.obsidian).toMatchObject({ bg: '#0f0f0e', ink: '#f5f4f0', label: 'Obsidian' });
    expect(STORY_THEMES.paper).toMatchObject({ bg: '#f6f4ef', ink: '#111110', label: 'Paper' });
    expect(STORY_THEMES.malachite).toMatchObject({ bg: '#0a3629', ink: '#f5f4f0', label: 'Malachite' });
    for (const theme of STORY_THEME_LIST) {
      expect(contrast(theme.ink, theme.bg)).toBeGreaterThanOrEqual(10);
    }
  });

  it('falls back to obsidian when given an unknown or empty theme id', () => {
    expect(resolveStoryTheme('paper').id).toBe('paper');
    expect(resolveStoryTheme('malachite').id).toBe('malachite');
    expect(resolveStoryTheme('unknown').id).toBe('obsidian');
    expect(resolveStoryTheme(undefined).id).toBe('obsidian');
  });
});

describe('Collage layout math', () => {
  const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

  it('returns a single full editorial frame for 0 or 1 items', () => {
    for (const count of [0, 1]) {
      const frames = computeCollageFrames(count);
      expect(frames).toHaveLength(1);
      expect(frames[0]).toMatchObject({
        x: DEFAULT_COLLAGE_BOX.x,
        y: DEFAULT_COLLAGE_BOX.y,
        w: DEFAULT_COLLAGE_BOX.w,
        h: DEFAULT_COLLAGE_BOX.h,
      });
    }
  });

  it('lays out 2, 3, and 4+ items flush to the outer collage box with zero overlap', () => {
    const box = DEFAULT_COLLAGE_BOX;
    for (const [input, expected] of [[2, 2], [3, 3], [4, 4], [9, 4]] as const) {
      const frames = computeCollageFrames(input, box);
      expect(frames).toHaveLength(expected);
      const minX = Math.min(...frames.map(f => f.x));
      const minY = Math.min(...frames.map(f => f.y));
      const maxX = Math.max(...frames.map(f => f.x + f.w));
      const maxY = Math.max(...frames.map(f => f.y + f.h));
      expect(minX).toBe(box.x);
      expect(minY).toBe(box.y);
      expect(maxX).toBe(box.x + box.w);
      expect(maxY).toBe(box.y + box.h);

      for (let i = 0; i < frames.length; i++) {
        expect(frames[i].w).toBeGreaterThan(0);
        expect(frames[i].h).toBeGreaterThan(0);
        for (let j = i + 1; j < frames.length; j++) {
          expect(overlaps(frames[i], frames[j])).toBe(false);
        }
      }
    }
  });

  it('creates an asymmetric staggered masonry rhythm for 4 frames', () => {
    const frames = computeCollageFrames(4, DEFAULT_COLLAGE_BOX);
    // Top-left is taller than top-right; bottom-right is taller than bottom-left
    expect(frames[0].h).toBeGreaterThan(frames[1].h);
    expect(frames[3].h).toBeGreaterThan(frames[2].h);
    // Both columns sum to the exact same total height including gap
    expect(frames[0].h + DEFAULT_COLLAGE_BOX.gap + frames[2].h).toBe(DEFAULT_COLLAGE_BOX.h);
    expect(frames[1].h + DEFAULT_COLLAGE_BOX.gap + frames[3].h).toBe(DEFAULT_COLLAGE_BOX.h);
  });

  it('computes distortion-free cover crops for landscape, portrait, and edge cases', () => {
    // Wide 2000x1000 into square 500x500 -> center 1000x1000 slice
    expect(computeCoverCrop(2000, 1000, 500, 500)).toEqual({ sx: 500, sy: 0, sw: 1000, sh: 1000 });
    // Tall 1000x2000 into square 500x500 -> center 1000x1000 slice
    expect(computeCoverCrop(1000, 2000, 500, 500)).toEqual({ sx: 0, sy: 500, sw: 1000, sh: 1000 });
    // Exact match
    expect(computeCoverCrop(800, 600, 400, 300)).toEqual({ sx: 0, sy: 0, sw: 800, sh: 600 });
    // Guard zero/negative dimensions safely
    expect(computeCoverCrop(0, 100, 400, 300)).toEqual({ sx: 0, sy: 0, sw: 0, sh: 100 });
  });
});

describe('Palette normalization & theme fallbacks', () => {
  it('expands 3-digit hex, normalizes case, removes invalid entries, deduplicates, and caps at 5', () => {
    expect(normalizeHex(' #ABC ')).toBe('#aabbcc');
    expect(normalizeHex('#0C7A57')).toBe('#0c7a57');
    expect(normalizeHex('bad')).toBeNull();
    expect(normalizeHex('0c7a57')).toBeNull();
    expect(normalizeHex('not-a-color')).toBeNull();
    expect(normalizeHex('#12345')).toBeNull();

    const palette = normalizePalette([
      ' #FFF ',
      '#ffffff',
      '#0C7A57',
      'bad',
      '#111',
      '#111111',
      '#223344',
      '#556677',
      '#8899aa',
    ]);
    expect(palette).toEqual(['#ffffff', '#0c7a57', '#111111', '#223344', '#556677']);
    expect(normalizePalette([], 5)).toEqual([]);
    expect(normalizePalette(undefined, 5)).toEqual([]);
  });

  it('supplies valid 5-colour fallback palettes for every theme', () => {
    for (const theme of STORY_THEME_LIST) {
      const fb = fallbackPaletteForTheme(theme.id);
      expect(fb).toHaveLength(5);
      expect(normalizePalette(fb, 5)).toEqual(fb);
    }
  });
});

describe('Formatting & graceful fallback helpers', () => {
  it('formats handles, URLs, counts, and filenames cleanly', () => {
    expect(formatHandle('eoin')).toBe('@eoin');
    expect(formatHandle('@@eoin ')).toBe('@eoin');
    expect(formatHandle('  ')).toBe('');

    expect(formatStoryUrl('eoin')).toBe('ghast.eoinfr7.workers.dev/@eoin');
    expect(formatStoryUrl('@eoin', 'https://ghast.eoinfr7.workers.dev/eoin/type/')).toBe('ghast.eoinfr7.workers.dev/eoin/type');
    expect(formatStoryUrl('')).toBe('ghast.eoinfr7.workers.dev');

    expect(formatItemCount(1)).toBe('1 item');
    expect(formatItemCount(43)).toBe('43 items');
    expect(formatItemCount(0, 'Curated garden')).toBe('Curated garden');

    expect(buildStoryFilename('Swiss Grid & Type!', 'malachite')).toBe('ghast-swiss-grid-type-malachite.png');
    expect(buildStoryFilename('   ', 'obsidian')).toBe('ghast-story-obsidian.png');
  });

  it('wraps text cleanly and ellipsizes when exceeding maxLines', () => {
    expect(wrapTextLines('Short title', 20, 20, 2)).toEqual(['Short title']);
    const lines = wrapTextLines('One two three four five six seven eight nine', 14, 14, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith('…')).toBe(true);
    expect(lines.every(l => l.length <= 14)).toBe(true);
  });

  it('builds deduplicated typographic fallback notes for text-only collections', () => {
    expect(pickStoryNotes({
      title: 'Type study',
      note: 'Warm serif pairings for editorial layouts.',
      notes: ['Warm serif pairings for editorial layouts.', 'Keep corners quiet and square.'],
    })).toEqual([
      'Warm serif pairings for editorial layouts.',
      'Keep corners quiet and square.',
      'Type study',
    ]);
    expect(pickStoryNotes({ title: '' })).toEqual(['Curated on Ghast']);
  });

  it('handles missing browser globals gracefully in Node', async () => {
    expect(canShareStoryFiles()).toBe(false);
    expect(await loadStoryImage('https://example.com/photo.jpg')).toBeNull();
  });

  it('renders cleanly to a mock 2D canvas context with text-only fallback', async () => {
    const fills: string[] = [];
    const texts: string[] = [];
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'top',
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
      save() {},
      restore() {},
      translate() {},
      scale() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      arc() {},
      closePath() {},
      clip() {},
      fill() { fills.push(this.fillStyle); },
      stroke() {},
      fillRect() { fills.push(this.fillStyle); },
      fillText(t: string) { texts.push(t); },
      measureText(t: string) { return { width: t.length * 14 }; },
      drawImage() {},
    };
    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement;

    const result = await renderStoryCardToCanvas(mockCanvas, {
      title: 'Architectural Surfaces',
      count: 43,
      note: 'Stone, lime plaster, and quiet shadows.',
      handle: 'eoin',
      images: ['https://example.com/blocked.jpg'],
      palette: ['#2c2a29', '#0c7a57', '#d9d3c7'],
      theme: 'malachite',
    });

    expect(mockCanvas.width).toBe(1080);
    expect(mockCanvas.height).toBe(1920);
    expect(result).toEqual({
      width: 1080,
      height: 1920,
      theme: 'malachite',
      loadedImages: 0,
      palette: ['#2c2a29', '#0c7a57', '#d9d3c7'],
    });
    expect(fills).toContain('#0a3629');
    expect(texts).toContain('ghast');
    expect(texts).toContain('@eoin');
    expect(texts).toContain('Architectural Surfaces');
    expect(texts).toContain('43 items');
    expect(texts).toContain('#2C2A29');
    expect(texts).toContain('ghast.eoinfr7.workers.dev/@eoin');
  });

  it('keeps story-card.css free of border-top and border-bottom rules', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'story-card.css'), 'utf8');
    expect(css).not.toMatch(/border-(?:top|bottom)\s*:/);
  });
});
