// How Ghast looks: four themes, as Are.na has them, and System, which follows the computer between Light and Dark.
// Nothing else about the look can be changed: no accent, density, corners, typeface or picture options. The colours
// live in src/renderer/look.css; this file names them, keeps a choice clean, and holds the values the contrast test
// reads. The work is never tinted or dimmed by any of it.

export type Appearance = 'system' | 'light' | 'dark' | 'dusk' | 'dawn';
export type ThemeID = Exclude<Appearance, 'system'>;

/** One theme: the page, the raised surface, ink, the quiet grey (ink at a strength), the accent and the words on it. */
export interface Theme {
  id: ThemeID; name: string; dark: boolean;
  paper: string; raised: string; ink: string;
  /** How strong the quiet grey is: ink mixed over the paper at this share. */
  quiet: number;
  /** Malachite: the add button, a switch that is on, focus, selection. `goInk` is it as words; `onGo` is words on it. */
  go: string; goInk: string; onGo: string;
  danger: string;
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
  { id: 'dawn', name: 'Dawn', dark: false, paper: '#f6f3ee', raised: '#ece8e1', ink: '#1a2030', quiet: .66, go: '#0c7a57', goInk: '#0a6a4c', onGo: '#ffffff', danger: '#a8241c' },
];

export const APPEARANCES: [Appearance, string][] = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark'], ['dusk', 'Dusk'], ['dawn', 'Dawn']];

/** A choice as it may be kept: one of the five, or System. */
export function cleanAppearance(v: unknown): Appearance {
  return APPEARANCES.some(([a]) => a === v) ? v as Appearance : 'system';
}

/** What the system's own light or dark should be for a choice: Dusk is a night theme, Dawn a day one. */
export function schemeOf(a: unknown): 'system' | 'light' | 'dark' {
  const c = cleanAppearance(a);
  return c === 'dusk' ? 'dark' : c === 'dawn' ? 'light' : c;
}

/** The theme in use for a choice, given whether the system is dark. */
export function themeFor(a: unknown, systemDark: boolean): Theme {
  const c = cleanAppearance(a);
  const id: ThemeID = c === 'system' ? (systemDark ? 'dark' : 'light') : c;
  return THEMES.find(t => t.id === id)!;
}

/** Sets the page's attributes for a choice: data-theme (light or dark, which every dark rule follows) and data-look. */
export function applyLook(root: HTMLElement, a: unknown) {
  const c = cleanAppearance(a), s = schemeOf(c);
  if (s === 'system') delete root.dataset.theme; else root.dataset.theme = s;
  if (c === 'dusk' || c === 'dawn') root.dataset.look = c; else delete root.dataset.look;
}
