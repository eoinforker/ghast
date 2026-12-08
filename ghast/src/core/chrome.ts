// Small rules of the window itself, kept here so they can be tested without a window.

/** Where Tab goes from `at` in a list of `n`, wrapping. From nowhere (-1) it starts at the first, or the last going back. -1 when the list is empty. */
export const tabNext = (at: number, n: number, back: boolean) => n ? (at < 0 ? (back ? n - 1 : 0) : (at + (back ? n - 1 : 1)) % n) : -1;

const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
/** Two colours laid over one another: `top` at `alpha` over `under`, as #rrggbb. */
export function blend(under: string, top: string, alpha: number): string {
  const u = rgb(under), t = rgb(top);
  return '#' + u.map((v, i) => Math.round(v * (1 - alpha) + t[i] * alpha).toString(16).padStart(2, '0')).join('');
}

/** WCAG contrast between two #rrggbb colours, 1 to 21. Text wants 4.5; large text and the edges of controls want 3. */
export function contrast(a: string, b: string): number {
  const lum = (h: string) => { const [r, g, bl] = rgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * bl; };
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}
