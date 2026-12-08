// Framing a picture for sharing: a backdrop, room around it, rounded
// corners, a shadow, a frame shape and, if wanted, the person's own why
// set under it. This file is the arithmetic; the drawing is done on a
// canvas in the window (src/renderer/views/studio.tsx). Sizes here are in
// the picture's own pixels, so the same layout serves the preview and
// the export.

import { themeOf } from './cover';

export type Ratio = 'auto' | '16:9' | '4:3' | '1:1' | '9:16';
export const RATIOS: Ratio[] = ['auto', '16:9', '4:3', '1:1', '9:16'];

/** A named backdrop is one quiet colour, with a night version of itself. */
export interface Swatch { id: string; name: string; light: string; dark: string }
export const SWATCHES: Swatch[] = [
  { id: 'paper', name: 'Paper', light: '#fcfbf9', dark: '#121317' },
  { id: 'linen', name: 'Linen', light: '#efece5', dark: '#1c1d22' },
  { id: 'stone', name: 'Stone', light: '#dddbd6', dark: '#2b2c32' },
  { id: 'sage', name: 'Sage', light: '#dce7df', dark: '#1b2923' },
  { id: 'clay', name: 'Clay', light: '#ecdccf', dark: '#30251f' },
  { id: 'sky', name: 'Sky', light: '#dbe4ec', dark: '#1b2531' },
];

/**
 * A swatch id, or: nothing at all, one colour, a picture of the person's own, or a cover's flat colour
 * (core/cover.ts): `cover:own` sampled from the picture itself, or `cover:<theme>` in one of the themes. The picture
 * blurred behind itself was offered once; a style that still asks for it gets the picture's own colour instead.
 */
export type Backdrop = string;
export const SPECIAL = ['none', 'color', 'image'] as const;
/** The theme a cover backdrop is in, 'own' for the picture's own colours, or null when the backdrop is not a cover. */
export const coverBackdrop = (b: string): string | null => b.startsWith('cover:') && (b === 'cover:own' || !!themeOf(b.slice(6))) ? b.slice(6) : null;

export interface FrameStyle {
  backdrop: Backdrop;
  /** With `color`: #rrggbb. */
  color: string;
  /** With `image`: a file in the archive's pictures. */
  image?: string;
  /** 0 to 1 each. */
  padding: number; radius: number; shadow: number;
  ratio: Ratio;
  /** The person's why under the picture, when there is one. */
  caption: boolean;
  /** The night version of the swatches, and light words. */
  dark: boolean;
  scale: 1 | 2;
}

export const DEFAULT_FRAME: FrameStyle = { backdrop: 'paper', color: '#e8e6e1', padding: 0.4, radius: 0.25, shadow: 0.45, ratio: 'auto', caption: false, dark: false, scale: 2 };

const unit = (v: unknown, d: number) => typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d;
export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

/** Whatever was stored last time, made safe to draw with. */
export function frameStyle(raw: unknown): FrameStyle {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<FrameStyle>, d = DEFAULT_FRAME;
  const image = typeof r.image === 'string' && r.image ? r.image : undefined;
  let backdrop = r.backdrop === 'blur' ? 'cover:own' : typeof r.backdrop === 'string' && (SWATCHES.some(s => s.id === r.backdrop) || (SPECIAL as readonly string[]).includes(r.backdrop) || coverBackdrop(r.backdrop)) ? r.backdrop : d.backdrop;
  if (backdrop === 'image' && !image) backdrop = d.backdrop;
  return {
    backdrop, color: isHex(r.color) ? r.color.toLowerCase() : d.color, image,
    padding: unit(r.padding, d.padding), radius: unit(r.radius, d.radius), shadow: unit(r.shadow, d.shadow),
    ratio: RATIOS.includes(r.ratio as Ratio) ? r.ratio as Ratio : d.ratio,
    caption: !!r.caption, dark: !!r.dark, scale: r.scale === 1 ? 1 : 2,
  };
}

export const sameFrame = (a: FrameStyle, b: FrameStyle) => (Object.keys(DEFAULT_FRAME) as (keyof FrameStyle)[]).every(k => a[k] === b[k]) && a.image === b.image;

/** 0 (black) to 1 (white), the way an eye weighs it. */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16), lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(n >> 16 & 255) + 0.7152 * lin(n >> 8 & 255) + 0.0722 * lin(n & 255);
}
/** A colour dark enough that words on it should be light. */
export const isDark = (hex: string) => luminance(hex) < 0.3;

/** The flat colour behind the picture, or null when the backdrop isn't one. */
export function backdropColor(s: FrameStyle): string | null {
  if (s.backdrop === 'color') return s.color;
  const sw = SWATCHES.find(x => x.id === s.backdrop);
  return sw ? (s.dark ? sw.dark : sw.light) : null;
}
/** The colour of the caption: ink on light, paper on dark. */
export const wordsColor = (s: FrameStyle) => s.dark ? '#f3f1ec' : '#16171b';

export interface Size { w: number; h: number }
export interface Box { x: number; y: number; w: number; h: number }
export interface Caption { lines: number; size: number }
export interface Layout {
  w: number; h: number; pic: Box; radius: number;
  shadow: { blur: number; y: number; alpha: number } | null;
  /** Where the first line of the caption sits (its top left), and how far apart lines are. */
  words: { x: number; y: number; w: number; size: number; line: number } | null;
}

const LINE = 1.36, GAP = 1.05;
/** The caption's type size for a picture: large enough to read when the picture is shown small. */
export const captionSize = (pic: Size) => Math.max(13, Math.round(Math.sqrt(pic.w * pic.h) * 0.03));

/** How wide a line of the caption may be: the picture's width, but never so long it stops being read. */
export const captionWidth = (pic: Size) => Math.min(pic.w, captionSize(pic) * 32);

export function ratioOf(r: Ratio): number | null {
  if (r === 'auto') return null;
  const [a, b] = r.split(':').map(Number);
  return a / b;
}

/**
 * Where everything goes. The picture is never scaled: the frame grows
 * round it. A fixed shape is the smallest one that still leaves the asked
 * room on every side; the picture and its caption sit in the middle.
 */
export function layout(pic: Size, s: FrameStyle, cap?: Caption | null): Layout {
  const base = Math.sqrt(pic.w * pic.h);
  const c = cap && cap.lines > 0 ? cap : null;
  // Words need a margin even when the picture is asked to go edge to edge.
  const pad = Math.max(Math.round(s.padding * 0.2 * base), c ? Math.round(c.size * 1.3) : 0);
  const line = c ? Math.round(c.size * LINE) : 0, gap = c ? Math.round(c.size * GAP) : 0;
  const innerH = pic.h + (c ? gap + c.lines * line : 0);
  let w = pic.w + 2 * pad, h = innerH + 2 * pad;
  const r = ratioOf(s.ratio);
  if (r) { if (w / h < r) w = Math.round(h * r); else h = Math.round(w / r); }
  const x = Math.round((w - pic.w) / 2), y = Math.round((h - innerH) / 2);
  return {
    w, h, pic: { x, y, w: pic.w, h: pic.h },
    radius: Math.round(s.radius * 0.1 * Math.min(pic.w, pic.h)),
    shadow: s.shadow > 0.005 ? { blur: Math.round(s.shadow * 0.09 * base), y: Math.round(s.shadow * 0.032 * base), alpha: 0.1 + 0.28 * s.shadow } : null,
    words: c ? { x, y: y + pic.h + gap, w: captionWidth(pic), size: c.size, line } : null,
  };
}

/** The most a canvas is asked to hold on one side; past it the export is made smaller and says so. */
export const MAX_SIDE = 8192;
/** The scale an export is really made at: the one asked for, unless that would be too large to draw. */
export function exportScale(l: Size, asked: number): number {
  const most = MAX_SIDE / Math.max(l.w, l.h, 1);
  return most >= asked ? asked : Math.max(0.1, Math.floor(most * 100) / 100);
}

/**
 * Breaks the person's words into lines that fit. Their words are never
 * changed; when there are too many, the last line ends in an ellipsis.
 */
export function wrapLines(text: string, measure: (s: string) => number, width: number, most = 4): string[] {
  const out: string[] = [];
  const fits = (s: string) => measure(s) <= width;
  const hard = (word: string) => { let cut = word; while (cut.length > 1 && !fits(cut)) cut = cut.slice(0, -1); return cut; };
  for (const para of text.trim().split(/\s*\n\s*/)) {
    let line = '';
    for (let word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (fits(next)) { line = next; continue; }
      if (line) { out.push(line); line = ''; }
      // A word longer than the line (an address, say) is broken where it must be.
      while (!fits(word)) { const head = hard(word); out.push(head); word = word.slice(head.length); }
      line = word;
    }
    if (line) out.push(line);
  }
  if (out.length <= most) return out;
  const kept = out.slice(0, most);
  let last = kept[most - 1].replace(/[\s.,;:!?…]+$/, '');
  while (last.length > 1 && !fits(last + '…')) last = last.slice(0, -1).replace(/\s+$/, '');
  kept[most - 1] = last + '…';
  return kept;
}

/** A file name for the framed picture that any system will take. */
export function frameName(title: string): string {
  return ((title || '').replace(/[\\/:*?"<>|\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 72) || 'Capture') + ' framed.png';
}
