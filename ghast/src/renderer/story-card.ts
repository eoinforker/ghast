import { createElement as h, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { extractColours, mergePalettes } from '../core/cover';
import './story-card.css';

export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;

export type StoryThemeId = 'obsidian' | 'paper' | 'malachite';

export interface StoryTheme {
  id: StoryThemeId;
  label: string;
  bg: string;
  surface: string;
  ink: string;
  inkMuted: string;
  inkFaint: string;
  hairline: string;
  pillBg: string;
  accent: string;
}

export const STORY_THEMES: Record<StoryThemeId, StoryTheme> = {
  obsidian: {
    id: 'obsidian',
    label: 'Obsidian',
    bg: '#0f0f0e',
    surface: '#191917',
    ink: '#f5f4f0',
    inkMuted: 'rgba(245, 244, 240, 0.72)',
    inkFaint: 'rgba(245, 244, 240, 0.48)',
    hairline: 'rgba(245, 244, 240, 0.13)',
    pillBg: 'rgba(245, 244, 240, 0.08)',
    accent: '#34c58a',
  },
  paper: {
    id: 'paper',
    label: 'Paper',
    bg: '#f6f4ef',
    surface: '#ebe7de',
    ink: '#111110',
    inkMuted: 'rgba(17, 17, 16, 0.66)',
    inkFaint: 'rgba(17, 17, 16, 0.48)',
    hairline: 'rgba(17, 17, 16, 0.11)',
    pillBg: 'rgba(17, 17, 16, 0.06)',
    accent: '#0c7a57',
  },
  malachite: {
    id: 'malachite',
    label: 'Malachite',
    bg: '#0a3629',
    surface: '#0f4636',
    ink: '#f5f4f0',
    inkMuted: 'rgba(245, 244, 240, 0.74)',
    inkFaint: 'rgba(245, 244, 240, 0.50)',
    hairline: 'rgba(245, 244, 240, 0.16)',
    pillBg: 'rgba(245, 244, 240, 0.10)',
    accent: '#57e2b0',
  },
};

export const STORY_THEME_LIST: readonly StoryTheme[] = [
  STORY_THEMES.obsidian,
  STORY_THEMES.paper,
  STORY_THEMES.malachite,
];

export function resolveStoryTheme(id?: string): StoryTheme {
  if (id === 'paper' || id === 'malachite' || id === 'obsidian') return STORY_THEMES[id];
  return STORY_THEMES.obsidian;
}

/** Ghast Ghost mark silhouette + eye cutouts (viewBox 8 4 104 108, matching ghost.tsx). */
export const GHAST_MARK_BODY =
  'M24 62C24 32 40 14 60 14s36 18 36 48v38c0 6-6 7-10 2l-6-7c-2-2.5-6-2.5-8 0l-6 7c-3 3.5-9 3.5-12 0l-6-7c-2-2.5-6-2.5-8 0l-6 7c-4 5-10 4-10-2Z';
export const GHAST_MARK_PATH =
  `${GHAST_MARK_BODY}M46 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20ZM74 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20Z`;

const FONT_DISPLAY = '"Ghast Display", "ABC Diatype", "Ghast Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const FONT_SANS = '"Ghast Sans", "ABC Diatype", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const FONT_ARGUE = '"Ghast Argue", Georgia, serif';
const FONT_MONO = '"Ghast Label", ui-monospace, "SF Mono", Menlo, Consolas, monospace';

const DEFAULT_STORY_HOST = 'ghast.eoinfr7.workers.dev';

export interface CollageBox {
  x: number;
  y: number;
  w: number;
  h: number;
  gap?: number;
  radius?: number;
}

export interface CollageFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
  index: number;
}

export const DEFAULT_COLLAGE_BOX: Readonly<Required<CollageBox>> = {
  x: 76,
  y: 216,
  w: 928,
  h: 1048,
  gap: 22,
  radius: 22,
};

/**
 * Editorial masonry-feel frame layout for 0..4+ items inside the collage stage.
 * Outer edges always stay flush to `box` with consistent `gap` and `radius`.
 */
export function computeCollageFrames(count: number, box: CollageBox = DEFAULT_COLLAGE_BOX): CollageFrame[] {
  const x = box.x;
  const y = box.y;
  const w = Math.max(1, box.w);
  const h = Math.max(1, box.h);
  const gap = Math.max(0, box.gap ?? DEFAULT_COLLAGE_BOX.gap);
  const radius = Math.max(0, box.radius ?? DEFAULT_COLLAGE_BOX.radius);
  const n = Math.min(4, Math.max(0, Math.floor(count)));

  if (n <= 1) {
    return [{ x, y, w, h, radius, index: 0 }];
  }

  if (n === 2) {
    const availH = Math.max(2, h - gap);
    const topH = Math.round(availH * 0.57);
    const botH = availH - topH;
    return [
      { x, y, w, h: topH, radius, index: 0 },
      { x, y: y + topH + gap, w, h: botH, radius, index: 1 },
    ];
  }

  if (n === 3) {
    const availW = Math.max(2, w - gap);
    const leftW = Math.round(availW * 0.55);
    const rightW = availW - leftW;
    const availH = Math.max(2, h - gap);
    const topRightH = Math.round(availH * 0.52);
    const botRightH = availH - topRightH;
    return [
      { x, y, w: leftW, h, radius, index: 0 },
      { x: x + leftW + gap, y, w: rightW, h: topRightH, radius, index: 1 },
      { x: x + leftW + gap, y: y + topRightH + gap, w: rightW, h: botRightH, radius, index: 2 },
    ];
  }

  // 4+ items: staggered 2-column editorial masonry (tall/short left, short/tall right)
  const availW = Math.max(2, w - gap);
  const leftW = Math.round(availW * 0.52);
  const rightW = availW - leftW;
  const availH = Math.max(2, h - gap);
  const leftTopH = Math.round(availH * 0.58);
  const leftBotH = availH - leftTopH;
  const rightTopH = Math.round(availH * 0.40);
  const rightBotH = availH - rightTopH;

  return [
    { x, y, w: leftW, h: leftTopH, radius, index: 0 },
    { x: x + leftW + gap, y, w: rightW, h: rightTopH, radius, index: 1 },
    { x, y: y + leftTopH + gap, w: leftW, h: leftBotH, radius, index: 2 },
    { x: x + leftW + gap, y: y + rightTopH + gap, w: rightW, h: rightBotH, radius, index: 3 },
  ];
}

export interface CoverCrop {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/** Center-crops a source image into a destination frame without distortion. */
export function computeCoverCrop(srcW: number, srcH: number, dstW: number, dstH: number): CoverCrop {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(0, srcW), sh: Math.max(0, srcH) };
  }
  const srcRatio = srcW / srcH;
  const dstRatio = dstW / dstH;
  if (srcRatio > dstRatio) {
    const sw = srcH * dstRatio;
    return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH };
  }
  const sh = srcW / dstRatio;
  return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh };
}

/** Normalizes `#rgb` or `#rrggbb` strings into lowercase `#rrggbb`, or returns null if invalid. */
export function normalizeHex(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const raw = trimmed.slice(1);
    return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`.toLowerCase();
  }
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return null;
}

/** Deduplicates, validates, and caps a dominant colour palette to at most `max` #rrggbb entries. */
export function normalizePalette(colors?: readonly string[] | null, max = 5): string[] {
  if (!colors?.length || max <= 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of colors) {
    const hex = normalizeHex(c);
    if (!hex || seen.has(hex)) continue;
    seen.add(hex);
    out.push(hex);
    if (out.length >= max) break;
  }
  return out;
}

/** Tasteful architectural fallback palette when a collection is text-only or images are cross-origin blocked. */
export function fallbackPaletteForTheme(themeId: StoryThemeId): string[] {
  switch (themeId) {
    case 'paper':
      return ['#111110', '#0c7a57', '#8c8375', '#d7d1c5', '#f6f4ef'];
    case 'malachite':
      return ['#06261d', '#0c7a57', '#34c58a', '#b9c9a4', '#f5f4f0'];
    case 'obsidian':
    default:
      return ['#1d1d1b', '#0c7a57', '#6c6a63', '#c8c3b8', '#f5f4f0'];
  }
}

/** Formats a handle cleanly with a single leading `@`, or returns empty string. */
export function formatHandle(handle?: string | null): string {
  const clean = (handle ?? '').trim().replace(/^@+/, '');
  return clean ? `@${clean}` : '';
}

/** Formats the subtle bottom URL line (`ghast.eoinfr7.workers.dev/@handle` or stripped public URL). */
export function formatStoryUrl(handle?: string | null, url?: string | null): string {
  const cleanUrl = (url ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (cleanUrl) return cleanUrl;
  const hdl = formatHandle(handle);
  return hdl ? `${DEFAULT_STORY_HOST}/${hdl}` : DEFAULT_STORY_HOST;
}

/** Formats a human-readable item count (`43 items`, `1 item`) with optional fallback label. */
export function formatItemCount(count?: number, fallbackLabel = ''): string {
  if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0) return fallbackLabel;
  const n = Math.floor(count);
  return `${n.toLocaleString('en-US')} ${n === 1 ? 'item' : 'items'}`;
}

/** Produces a clean PNG download filename for a Story card. */
export function buildStoryFilename(title: string, theme: StoryThemeId): string {
  const slug = (title || 'ghast-story')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'story';
  return `ghast-${slug}-${theme}.png`;
}

/**
 * Wraps text into at most `maxLines` lines, appending `…` if truncated.
 * Accepts either a pixel measure function `(s) => number` with `maxWidth`, or a plain max-character count.
 */
export function wrapTextLines(
  text: string,
  measureOrMaxChars: number | ((line: string) => number),
  maxWidth = 100,
  maxLines = 2,
): string[] {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean || maxLines <= 0) return [];
  const measure = typeof measureOrMaxChars === 'number'
    ? (s: string) => s.length
    : measureOrMaxChars;
  const limit = typeof measureOrMaxChars === 'number' ? Math.max(1, measureOrMaxChars) : Math.max(1, maxWidth);

  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  const clipToLimit = (s: string): string => {
    let out = s.trim();
    while (out.length > 1 && measure(`${out}…`) > limit) {
      out = out.slice(0, -1).trimEnd();
    }
    return `${out}…`;
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate) <= limit) {
      current = candidate;
      continue;
    }
    if (!current) {
      // Single word wider than limit
      if (lines.length === maxLines - 1) {
        lines.push(clipToLimit(word));
        return lines;
      }
      lines.push(clipToLimit(word));
      continue;
    }
    if (lines.length === maxLines - 1) {
      lines.push(clipToLimit(candidate));
      return lines;
    }
    lines.push(current);
    current = word;
  }

  if (current) {
    lines.push(measure(current) <= limit ? current : clipToLimit(current));
  }
  return lines.slice(0, maxLines);
}

export interface StoryCardOptions {
  title: string;
  subtitle?: string;
  note?: string;
  handle?: string;
  url?: string;
  count?: number;
  images?: string[];
  notes?: string[];
  palette?: string[];
  theme?: StoryThemeId;
}

export interface StoryCardResult {
  width: number;
  height: number;
  theme: StoryThemeId;
  loadedImages: number;
  palette: string[];
}

/** Picks up to 3 clean typographic note snippets for text-only collections or image-load fallback. */
export function pickStoryNotes(options: Pick<StoryCardOptions, 'title' | 'subtitle' | 'note' | 'notes'>): string[] {
  const pool = [
    ...(options.notes ?? []),
    options.note ?? '',
    options.subtitle ?? '',
    options.title ?? '',
  ]
    .map(s => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of pool) {
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
    if (unique.length >= 3) break;
  }
  return unique.length ? unique : ['Curated on Ghast'];
}

function isLocalDataOrBlobUrl(url: string): boolean {
  return /^(data|blob):/i.test(url.trim());
}

/** Loads an image safely without tainting `<canvas>`; resolves `null` on CORS/network errors or timeout. */
export function loadStoryImage(src: string, timeoutMs = 6000): Promise<HTMLImageElement | null> {
  if (!src || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    const img = new Image();
    let settled = false;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    if (!isLocalDataOrBlobUrl(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.decoding = 'async';
    img.onload = () => finish(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = src;
  });
}

function extractPaletteFromImages(images: HTMLImageElement[], max = 5): string[] {
  if (!images.length || typeof document === 'undefined') return [];
  const lists: string[][] = [];
  for (const img of images) {
    try {
      const sample = document.createElement('canvas');
      sample.width = 48;
      sample.height = 48;
      const sctx = sample.getContext('2d', { willReadFrequently: true });
      if (!sctx) continue;
      sctx.drawImage(img, 0, 0, 48, 48);
      const pixels = sctx.getImageData(0, 0, 48, 48).data;
      const cols = extractColours(pixels, max);
      if (cols.length) lists.push(cols);
    } catch {
      // SecurityError on tainted canvas or unsupported context — fall back gracefully.
    }
  }
  return lists.length ? normalizePalette(mergePalettes(lists, max), max) : [];
}

function drawRoundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, rad);
    return;
  }
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawGhastMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  ctx.save();
  const scale = size / 108;
  ctx.translate(x - 8 * scale, y - 4 * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  if (typeof Path2D !== 'undefined') {
    const path = new Path2D(GHAST_MARK_PATH);
    ctx.fill(path, 'evenodd');
  } else {
    // Minimal fallback silhouette if Path2D is unavailable
    ctx.beginPath();
    ctx.arc(60, 54, 34, Math.PI, 0);
    ctx.lineTo(94, 98);
    ctx.lineTo(26, 98);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

async function waitForFontsBrief(timeoutMs = 350): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document) || !document.fonts?.ready) return;
  await Promise.race([
    document.fonts.ready.catch(() => undefined),
    new Promise<void>(resolve => setTimeout(resolve, timeoutMs)),
  ]);
}

/**
 * Pure high-DPI `<canvas>` renderer outputting a crisp 1080×1920 (9:16) Instagram Story card.
 */
export async function renderStoryCardToCanvas(
  canvas: HTMLCanvasElement,
  options: StoryCardOptions,
): Promise<StoryCardResult> {
  const theme = resolveStoryTheme(options.theme);
  canvas.width = STORY_WIDTH;
  canvas.height = STORY_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { width: STORY_WIDTH, height: STORY_HEIGHT, theme: theme.id, loadedImages: 0, palette: [] };
  }

  await waitForFontsBrief();

  // Deduplicate candidate URLs and attempt up to 6 so broken/blocked URLs gracefully skip to next.
  const candidates = [...new Set((options.images ?? []).map(s => (s ?? '').trim()).filter(Boolean))].slice(0, 6);
  const settled = await Promise.all(candidates.map(src => loadStoryImage(src)));
  const loaded = settled.filter((img): img is HTMLImageElement => img !== null).slice(0, 4);

  // 1. Flat architectural background
  ctx.save();
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

  // 2. Top header: Ghast Ghost mark + "ghast" wordmark + optional @handle pill
  const padX = DEFAULT_COLLAGE_BOX.x;
  const innerW = DEFAULT_COLLAGE_BOX.w;
  const headerY = 114;
  drawGhastMark(ctx, padX, headerY, 44, theme.ink);

  ctx.fillStyle = theme.ink;
  ctx.font = `500 34px ${FONT_DISPLAY}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('ghast', padX + 56, headerY + 23);

  const handleLabel = formatHandle(options.handle);
  if (handleLabel) {
    ctx.font = `500 24px ${FONT_SANS}`;
    const pillTextW = ctx.measureText(handleLabel).width;
    const pillW = Math.min(380, Math.round(pillTextW + 40));
    const pillH = 46;
    const pillX = padX + innerW - pillW;
    const pillY = headerY;

    drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fillStyle = theme.pillBg;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = theme.hairline;
    ctx.stroke();

    const clippedHandle = wrapTextLines(handleLabel, s => ctx.measureText(s).width, pillW - 32, 1)[0] ?? handleLabel;
    ctx.fillStyle = theme.inkMuted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clippedHandle, pillX + pillW / 2, pillY + pillH / 2 + 1);
    ctx.textAlign = 'left';
  }

  // 3. Center editorial collage (images or clean typographic note cards)
  if (loaded.length > 0) {
    const frames = computeCollageFrames(loaded.length, DEFAULT_COLLAGE_BOX);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      const img = loaded[i];
      ctx.save();
      drawRoundedRectPath(ctx, f.x, f.y, f.w, f.h, f.radius);
      ctx.clip();
      ctx.fillStyle = theme.surface;
      ctx.fillRect(f.x, f.y, f.w, f.h);
      const crop = computeCoverCrop(img.naturalWidth, img.naturalHeight, f.w, f.h);
      ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, f.x, f.y, f.w, f.h);
      ctx.restore();

      ctx.save();
      drawRoundedRectPath(ctx, f.x + 0.75, f.y + 0.75, f.w - 1.5, f.h - 1.5, Math.max(0, f.radius - 0.75));
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = theme.hairline;
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // Text-only / image-unavailable graceful typographic note cards
    const notes = pickStoryNotes(options);
    const frames = computeCollageFrames(notes.length, DEFAULT_COLLAGE_BOX);
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      const text = notes[i] ?? notes[0];
      ctx.save();
      drawRoundedRectPath(ctx, f.x, f.y, f.w, f.h, f.radius);
      ctx.fillStyle = theme.surface;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = theme.hairline;
      ctx.stroke();

      const cardPadX = 48;
      const cardPadY = 48;
      // Subtle architectural index numeral
      ctx.fillStyle = theme.accent;
      ctx.font = `500 22px ${FONT_MONO}`;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillText(String(i + 1).padStart(2, '0'), f.x + cardPadX, f.y + cardPadY);

      const bigCard = frames.length === 1;
      const fontSize = bigCard ? 50 : frames.length === 2 ? 38 : 32;
      const lineH = Math.round(fontSize * 1.32);
      const maxLines = Math.max(2, Math.floor((f.h - cardPadY * 2 - 58) / lineH));
      ctx.fillStyle = theme.ink;
      ctx.font = `400 ${fontSize}px ${FONT_ARGUE}`;
      const wrapped = wrapTextLines(text, s => ctx.measureText(s).width, f.w - cardPadX * 2, maxLines);
      const textStartY = f.y + cardPadY + 54;
      wrapped.forEach((line, li) => {
        ctx.fillText(line, f.x + cardPadX, textStartY + li * lineH);
      });
      ctx.restore();
    }
  }

  // 4. Dominant hex colour palette strip (up to 5 rounded swatches with subtle hex labels)
  const suppliedPalette = normalizePalette(options.palette, 5);
  const extractedPalette = suppliedPalette.length ? suppliedPalette : extractPaletteFromImages(loaded, 5);
  const palette = extractedPalette.length ? extractedPalette : fallbackPaletteForTheme(theme.id);

  const paletteY = 1304;
  const swatchGap = 16;
  const swatchH = 58;
  const swatchR = 14;
  const swatchW = (innerW - swatchGap * (palette.length - 1)) / palette.length;

  palette.forEach((hex, idx) => {
    const sx = padX + idx * (swatchW + swatchGap);
    ctx.save();
    drawRoundedRectPath(ctx, sx, paletteY, swatchW, swatchH, swatchR);
    ctx.fillStyle = hex;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = theme.hairline;
    ctx.stroke();

    ctx.fillStyle = theme.inkFaint;
    ctx.font = `400 19px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(hex.toUpperCase(), sx + swatchW / 2, paletteY + swatchH + 14);
    ctx.restore();
  });

  // 5. Bottom editorial footer: Collection/Profile title, item count, optional 1-line note, subtle URL
  const footerTop = 1442;
  const cleanTitle = (options.title || 'Untitled collection').trim();
  const titleSize = cleanTitle.length > 26 ? 48 : 58;
  const titleLineH = Math.round(titleSize * 1.14);

  ctx.fillStyle = theme.ink;
  ctx.font = `500 ${titleSize}px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const titleLines = wrapTextLines(cleanTitle, s => ctx.measureText(s).width, innerW, 2);
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, padX, footerTop + idx * titleLineH);
  });

  let metaY = footerTop + titleLines.length * titleLineH + 18;
  const countLine = (options.subtitle ?? '').trim() || formatItemCount(options.count);
  if (countLine) {
    ctx.fillStyle = theme.inkMuted;
    ctx.font = `500 28px ${FONT_SANS}`;
    const metaWrapped = wrapTextLines(countLine, s => ctx.measureText(s).width, innerW, 1);
    if (metaWrapped[0]) {
      ctx.fillText(metaWrapped[0], padX, metaY);
      metaY += 40;
    }
  }

  const noteLine = (options.note ?? '').replace(/\s+/g, ' ').trim();
  if (noteLine && noteLine !== countLine && noteLine !== cleanTitle) {
    ctx.fillStyle = theme.inkFaint;
    ctx.font = `400 26px ${FONT_SANS}`;
    const wrappedNote = wrapTextLines(noteLine, s => ctx.measureText(s).width, innerW, 1);
    if (wrappedNote[0]) {
      ctx.fillText(wrappedNote[0], padX, metaY + 2);
    }
  }

  // Subtle bottom hairline + Ghast URL
  const ruleY = 1756;
  ctx.fillStyle = theme.hairline;
  ctx.fillRect(padX, ruleY, innerW, 1.5);

  const urlText = formatStoryUrl(options.handle, options.url);
  ctx.fillStyle = theme.inkFaint;
  ctx.font = `400 22px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const fittedUrl = wrapTextLines(urlText, s => ctx.measureText(s).width, innerW - 220, 1)[0] ?? urlText;
  ctx.fillText(fittedUrl, padX, 1808);

  ctx.textAlign = 'right';
  ctx.font = `400 21px ${FONT_SANS}`;
  ctx.fillText('Curated on Ghast', padX + innerW, 1808);

  ctx.restore();

  return {
    width: STORY_WIDTH,
    height: STORY_HEIGHT,
    theme: theme.id,
    loadedImages: loaded.length,
    palette,
  };
}

/** Checks whether the current browser supports Web Share API Level 2 with PNG file attachments. */
export function canShareStoryFiles(): boolean {
  if (typeof navigator === 'undefined' || typeof File === 'undefined') return false;
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
  try {
    const probe = new File([new Uint8Array(1)], 'ghast-story.png', { type: 'image/png' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/** Safely encodes a rendered Story canvas to a PNG Blob, returning `null` if tainted or unsupported. */
export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise(resolve => {
    try {
      canvas.toBlob(blob => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

function triggerDownloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const CloseGlyph = () =>
  h(
    'svg',
    {
      width: 14,
      height: 14,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.5,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
    },
    h('path', { d: 'M3.5 3.5l9 9m0-9l-9 9' }),
  );

const ShareGlyph = () =>
  h(
    'svg',
    {
      width: 14,
      height: 14,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.5,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
    },
    h('path', { d: 'M8 10V2.5M5 5.5l3-3 3 3M3.5 8.5v5h9v-5' }),
  );

const DownloadGlyph = () =>
  h(
    'svg',
    {
      width: 14,
      height: 14,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.5,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
    },
    h('path', { d: 'M8 2.5V10m-3-3 3 3 3-3M3.5 11.5v2h9v-2' }),
  );

export interface StoryCardSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  note?: string;
  handle?: string;
  url?: string;
  count?: number;
  images: string[];
  notes?: string[];
  palette: string[];
  onClose: () => void;
  toast?: (message: string) => void;
}

/**
 * Floating Cosmos-style modal with a live 9:16 canvas preview, 3 on-brand theme pills,
 * native Web Share (when supported on mobile), and 1-tap crisp 1080×1920 PNG export.
 */
export function StoryCardSheet({
  open,
  title,
  subtitle,
  note,
  handle,
  url,
  count,
  images,
  notes,
  palette,
  onClose,
  toast,
}: StoryCardSheetProps) {
  const [theme, setTheme] = useState<StoryThemeId>('obsidian');
  const [rendering, setRendering] = useState(false);
  const [exporting, setExporting] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const canShare = useMemo(() => canShareStoryFiles(), []);
  const imagesKey = images.join('|');
  const paletteKey = palette.join('|');
  const notesKey = (notes ?? []).join('|');

  useEffect(() => {
    if (!open) return;
    const prev = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    sheetRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (prev && prev.isConnected) prev.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let live = true;
    setRendering(true);
    renderStoryCardToCanvas(canvas, {
      title,
      subtitle,
      note,
      handle,
      url,
      count,
      images,
      notes,
      palette,
      theme,
    })
      .catch(() => undefined)
      .finally(() => {
        if (live) setRendering(false);
      });
    return () => {
      live = false;
    };
  }, [open, title, subtitle, note, handle, url, count, imagesKey, paletteKey, notesKey, theme]);

  const exportBlob = useCallback(async (): Promise<Blob | null> => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    return canvasToPngBlob(canvas);
  }, []);

  const savePng = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const blob = await exportBlob();
      if (!blob) {
        toast?.('Could not export Story card PNG');
        return;
      }
      triggerDownloadBlob(blob, buildStoryFilename(title, theme));
      toast?.('Story card PNG saved');
    } finally {
      setExporting(false);
    }
  }, [exportBlob, exporting, theme, title, toast]);

  const shareStory = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const blob = await exportBlob();
      if (!blob) {
        toast?.('Could not prepare Story card');
        return;
      }
      const filename = buildStoryFilename(title, theme);
      const file = new File([blob], filename, { type: 'image/png' });
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: title || 'Ghast Story' });
          toast?.('Shared Story card');
          return;
        } catch (err) {
          if ((err as { name?: string })?.name === 'AbortError') return;
        }
      }
      triggerDownloadBlob(blob, filename);
      toast?.('Story card PNG saved');
    } finally {
      setExporting(false);
    }
  }, [exportBlob, exporting, theme, title, toast]);

  const moveTheme = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    e.stopPropagation();
    const next = STORY_THEME_LIST[(idx + dir + STORY_THEME_LIST.length) % STORY_THEME_LIST.length];
    setTheme(next.id);
    const siblings = e.currentTarget.parentElement?.children;
    const target = siblings?.[(idx + dir + STORY_THEME_LIST.length) % STORY_THEME_LIST.length] as HTMLElement | undefined;
    target?.focus();
  };

  if (!open || typeof document === 'undefined') return null;

  const portalTarget = document.querySelector('.app') ?? document.body;

  return createPortal(
    h(
      'div',
      {
        className: 'scard-scrim',
        onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => {
          if (e.target === e.currentTarget) onClose();
        },
      },
      h(
        'div',
        {
          ref: sheetRef,
          className: 'scard-sheet',
          role: 'dialog',
          'aria-modal': true,
          'aria-label': `Story card for ${title}`,
          tabIndex: -1,
        },
        h(
          'div',
          { className: 'scard-head' },
          h(
            'div',
            { className: 'scard-title-wrap' },
            h('h2', { className: 'scard-title' }, 'Story card'),
            h('span', { className: 'scard-dims' }, '9:16 · 1080×1920'),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'scard-close',
              onClick: onClose,
              'aria-label': 'Close Story card',
            },
            h(CloseGlyph),
          ),
        ),
        h(
          'div',
          { className: 'scard-stage' },
          h(
            'div',
            { className: 'scard-frame' },
            h('canvas', {
              ref: canvasRef,
              className: 'scard-canvas',
              width: STORY_WIDTH,
              height: STORY_HEIGHT,
              'aria-label': `${title} 9:16 Instagram Story preview`,
            }),
            rendering ? h('div', { className: 'scard-busy', role: 'status' }, 'Rendering…') : null,
          ),
        ),
        h(
          'div',
          { className: 'scard-themes', role: 'radiogroup', 'aria-label': 'Story card theme' },
          ...STORY_THEME_LIST.map((t, idx) =>
            h(
              'button',
              {
                key: t.id,
                type: 'button',
                role: 'radio',
                'aria-checked': theme === t.id,
                tabIndex: theme === t.id ? 0 : -1,
                className: `scard-pill${theme === t.id ? ' on' : ''}`,
                onClick: () => setTheme(t.id),
                onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => moveTheme(e, idx),
              },
              h('i', { className: 'scard-dot', style: { background: t.bg }, 'aria-hidden': true }),
              h('span', null, t.label),
            ),
          ),
        ),
        h(
          'div',
          { className: 'scard-acts' },
          canShare
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'scard-btn primary',
                  disabled: rendering || exporting,
                  onClick: shareStory,
                },
                h(ShareGlyph),
                h('span', null, exporting ? 'Preparing…' : 'Share to Story'),
              )
            : null,
          h(
            'button',
            {
              type: 'button',
              className: `scard-btn${canShare ? '' : ' primary'}`,
              disabled: rendering || exporting,
              onClick: savePng,
            },
            h(DownloadGlyph),
            h('span', null, exporting && !canShare ? 'Saving…' : 'Save PNG'),
          ),
        ),
      ),
    ),
    portalTarget,
  );
}
