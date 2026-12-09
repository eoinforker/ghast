// How Ghast looks: four curated themes (Light, Dark, Dusk, Dawn), System, and a restrained Custom theme.
// A custom theme lets a person tune paper and accent while keeping Ghast's architectural restraint: paper saturation
// and lightness stay within quiet light or dark bands, and every ink, quiet grey and accent contrast is solved to pass
// WCAG AA (>= 4.5:1) against both paper and raised surfaces. The work is never tinted or dimmed by any of it.

export type Appearance = 'system' | 'light' | 'dark' | 'dusk' | 'dawn' | 'custom';
export type ThemeID = Exclude<Appearance, 'system' | 'custom'>;

/** A person's custom paper and accent colours, kept within quiet architectural bounds. */
export interface CustomTheme {
  paper: string;
  accent: string;
}

/** One theme: the page, the raised surface, ink, the quiet grey (ink at a strength), the accent and the words on it. */
export interface Theme {
  id: ThemeID | 'custom'; name: string; dark: boolean;
  paper: string; raised: string; ink: string;
  /** How strong the quiet grey is: ink mixed over the paper at this share. */
  quiet: number;
  /** Accent: the add button, a switch that is on, focus, selection. `goInk` is it as words; `onGo` is words on it. */
  go: string; goInk: string; onGo: string;
  danger: string;
}

/** Derived custom theme tokens applied as CSS custom properties on :root. */
export interface DerivedCustomTheme extends Theme {
  paper2: string; ink2: string; ink3: string; line: string; fill: string; fill2: string; goHover: string;
}

/**
 * The four. Light and Dark are the site's own paper and ink, and its green (#0c7a57 by day, #3ddba4 by night), so the
 * step from the website into the app is seamless. Dusk is a warm, low-light evening; Dawn a soft morning paper with a
 * cool ink. Each passes WCAG AA for the quiet grey on its paper and its raised surface, and for words on the green.
 */
export const THEMES: Theme[] = [
  { id: 'light', name: 'Light', dark: false, paper: '#fafaf8', raised: '#f1f1ee', ink: '#141514', quiet: .64, go: '#0c7a57', goInk: '#0c7a57', onGo: '#ffffff', danger: '#b3261e' },
  { id: 'dark', name: 'Dark', dark: true, paper: '#121312', raised: '#1b1c1b', ink: '#ededea', quiet: .6, go: '#3ddba4', goInk: '#3ddba4', onGo: '#08130e', danger: '#ff7b72' },
  { id: 'dusk', name: 'Dusk', dark: true, paper: '#1e1915', raised: '#28221d', ink: '#f3e7d7', quiet: .62, go: '#46d3a0', goInk: '#5fdcae', onGo: '#0b1711', danger: '#ff8f7e' },
  { id: 'dawn', name: 'Dawn', dark: false, paper: '#f6f3ee', raised: '#ece8e1', ink: '#1a2030', quiet: .71, go: '#0c7a57', goInk: '#0a6a4c', onGo: '#ffffff', danger: '#a8241c' },
];

export const APPEARANCES: [Exclude<Appearance, 'custom'>, string][] = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark'], ['dusk', 'Dusk'], ['dawn', 'Dawn']];

/** Curated quiet papers and accents for Custom theme tuning (every combination keeps editorial restraint). */
export const PAPER_SWATCHES: [string, string][] = [
  ['#fafaf8', 'Chalk'], ['#f5f1e8', 'Warm Stone'], ['#f1f4f6', 'Cool Linen'],
  ['#121312', 'Graphite'], ['#1b1613', 'Espresso'], ['#11161e', 'Deep Slate'],
];
export const ACCENT_SWATCHES: [string, string][] = [
  ['#0c7a57', 'Malachite'], ['#2456b2', 'Cobalt'], ['#a84b2c', 'Terracotta'],
  ['#6e3b7a', 'Plum'], ['#8b6012', 'Ochre'], ['#1c1d1c', 'Monochrome'],
];
export const DEFAULT_CUSTOM: CustomTheme = { paper: '#f5f1e8', accent: '#0c7a57' };

type RGB = [number, number, number];
const HEX = /^#[0-9a-fA-F]{6}$/;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const hexToRgb = (hex: string): RGB => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const rgbToHex = ([r, g, b]: RGB) => '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
const mixRgb = (a: RGB, b: RGB, t: number): RGB => [a[0] * t + b[0] * (1 - t), a[1] * t + b[1] * (1 - t), a[2] * t + b[2] * (1 - t)];

function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255, max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min, l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = (max === R ? ((G - B) / d + (G < B ? 6 : 0)) : max === G ? ((B - R) / d + 2) : ((R - G) / d + 4)) * 60;
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): RGB {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

const lum = (c: RGB) => { const f = (v: number) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
export const contrastOf = (a: RGB, b: RGB) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

/** Clean a custom theme from storage or user input. */
export function cleanCustomTheme(v: unknown): CustomTheme | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const paper = typeof o.paper === 'string' && HEX.test(o.paper.trim()) ? o.paper.trim().toLowerCase() : DEFAULT_CUSTOM.paper;
  const accent = typeof o.accent === 'string' && HEX.test(o.accent.trim()) ? o.accent.trim().toLowerCase() : DEFAULT_CUSTOM.accent;
  return { paper, accent };
}

/**
 * Turns any custom paper + accent pair into a restrained, contrast-guaranteed theme.
 * Paper stays in quiet architectural bands (light >= 91% L, dark <= 16% L, saturation <= 16%).
 * Quiet grey, accent ink, and accent button text are all solved to WCAG AA (>= 4.6:1).
 */
export function deriveCustomTheme(raw?: CustomTheme | null): DerivedCustomTheme {
  const c = cleanCustomTheme(raw) ?? DEFAULT_CUSTOM;
  const [ph, ps0, pl0] = rgbToHsl(hexToRgb(c.paper));
  const dark = pl0 < .5;
  const ps = Math.min(ps0, .16);
  const pl = dark ? clamp(pl0, .06, .16) : clamp(pl0, .91, .99);
  const paperRgb = hslToRgb(ph, ps, pl);
  const raisedRgb = hslToRgb(ph, Math.min(ps, .14), dark ? Math.min(.22, pl + .045) : Math.max(.86, pl - .038));
  const paper2Rgb = hslToRgb(ph, Math.min(ps, .12), dark ? Math.min(.20, pl + .03) : Math.max(.88, pl - .022));
  const inkRgb = hslToRgb(ph, Math.min(ps * .5, .08), dark ? .93 : .08);

  let quiet = .62;
  while (quiet < .88 && (contrastOf(mixRgb(inkRgb, paperRgb, quiet), paperRgb) < 4.7 || contrastOf(mixRgb(inkRgb, paperRgb, quiet), raisedRgb) < 4.7)) quiet = +(quiet + .02).toFixed(2);
  const ink2Rgb = mixRgb(inkRgb, paperRgb, Math.min(.92, quiet + .16));
  const ink3Rgb = mixRgb(inkRgb, paperRgb, quiet);

  const [ah, as0, al0] = rgbToHsl(hexToRgb(c.accent));
  let goRgb: RGB, goInkRgb: RGB, onGoRgb: RGB, goHoverRgb: RGB;
  if (as0 < .08) {
    goRgb = dark ? hslToRgb(ph, .04, .90) : hslToRgb(ph, .06, .12);
    goInkRgb = goRgb;
    onGoRgb = dark ? [16, 17, 16] : [255, 255, 255];
    goHoverRgb = dark ? hslToRgb(ph, .04, .82) : hslToRgb(ph, .06, .22);
  } else {
    const as = clamp(as0, .24, .72);
    // Accent as words/icons on paper and raised surfaces: solve for >= 4.65:1 on both.
    let li = clamp(al0, dark ? .52 : .20, dark ? .82 : .48);
    goInkRgb = hslToRgb(ah, as, li);
    while ((contrastOf(goInkRgb, paperRgb) < 4.65 || contrastOf(goInkRgb, raisedRgb) < 4.65) && (dark ? li < .90 : li > .14)) {
      li = +(li + (dark ? .02 : -.02)).toFixed(2);
      goInkRgb = hslToRgb(ah, as, li);
    }
    // Accent as filled control surface with onGo text: white on light themes, deep ink on dark themes.
    onGoRgb = dark ? [8, 19, 14] : [255, 255, 255];
    let lg = clamp(al0, dark ? .54 : .24, dark ? .78 : .44);
    goRgb = hslToRgb(ah, as, lg);
    while ((contrastOf(goRgb, onGoRgb) < 4.65 || contrastOf(goRgb, paperRgb) < (dark ? 4.65 : 3.0)) && (dark ? lg < .88 : lg > .14)) {
      lg = +(lg + (dark ? .02 : -.02)).toFixed(2);
      goRgb = hslToRgb(ah, as, lg);
    }
    const lh = dark ? clamp(lg + .06, .58, .92) : clamp(lg - .06, .12, .40);
    goHoverRgb = hslToRgb(ah, as, lh);
  }

  return {
    id: 'custom', name: 'Custom', dark,
    paper: rgbToHex(paperRgb), raised: rgbToHex(raisedRgb), paper2: rgbToHex(paper2Rgb),
    ink: rgbToHex(inkRgb), ink2: rgbToHex(ink2Rgb), ink3: rgbToHex(ink3Rgb), quiet,
    line: rgbToHex(mixRgb(inkRgb, paperRgb, dark ? .16 : .12)),
    fill: rgbToHex(mixRgb(inkRgb, paperRgb, dark ? .08 : .05)),
    fill2: rgbToHex(mixRgb(inkRgb, paperRgb, dark ? .14 : .09)),
    go: rgbToHex(goRgb), goHover: rgbToHex(goHoverRgb), goInk: rgbToHex(goInkRgb), onGo: rgbToHex(onGoRgb),
    danger: dark ? '#ff7b72' : '#b3261e',
  };
}

/** A choice as it may be kept: one of the presets, Custom, or System. */
export function cleanAppearance(v: unknown): Appearance {
  return v === 'custom' || APPEARANCES.some(([a]) => a === v) ? v as Appearance : 'system';
}

/** What the system's own light or dark should be for a choice: Dusk is a night theme, Dawn a day one. */
export function schemeOf(a: unknown, custom?: CustomTheme | null): 'system' | 'light' | 'dark' {
  const c = cleanAppearance(a);
  if (c === 'custom') return deriveCustomTheme(custom).dark ? 'dark' : 'light';
  return c === 'dusk' ? 'dark' : c === 'dawn' ? 'light' : c;
}

/** The theme in use for a choice, given whether the system is dark. */
export function themeFor(a: unknown, systemDark: boolean, custom?: CustomTheme | null): Theme {
  const c = cleanAppearance(a);
  if (c === 'custom') return deriveCustomTheme(custom);
  const id: ThemeID = c === 'system' ? (systemDark ? 'dark' : 'light') : c;
  return THEMES.find(t => t.id === id)!;
}

const CUSTOM_VARS = ['--paper', '--paper2', '--raised', '--ink', '--ink2', '--ink3', '--line', '--fill', '--fill2', '--go', '--go-hover', '--g-deep', '--on-accent', '--danger'] as const;

/** Sets the page's attributes for a choice: data-theme (light or dark, which every dark rule follows) and data-look. */
export function applyLook(root: HTMLElement, a: unknown, custom?: CustomTheme | null) {
  const c = cleanAppearance(a), s = schemeOf(c, custom);
  if (s === 'system') delete root.dataset.theme; else root.dataset.theme = s;
  if (c === 'dusk' || c === 'dawn' || c === 'custom') root.dataset.look = c; else delete root.dataset.look;
  if (c === 'custom') {
    const t = deriveCustomTheme(custom);
    const map: Record<(typeof CUSTOM_VARS)[number], string> = {
      '--paper': t.paper, '--paper2': t.paper2, '--raised': t.raised,
      '--ink': t.ink, '--ink2': t.ink2, '--ink3': t.ink3,
      '--line': t.line, '--fill': t.fill, '--fill2': t.fill2,
      '--go': t.go, '--go-hover': t.goHover, '--g-deep': t.goInk, '--on-accent': t.onGo, '--danger': t.danger,
    };
    for (const k of CUSTOM_VARS) root.style.setProperty(k, map[k]);
  } else {
    for (const k of CUSTOM_VARS) root.style.removeProperty(k);
  }
}
