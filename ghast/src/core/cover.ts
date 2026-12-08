// Covers: every project and room gets one. Pure, so it can be tested and so the
// app and the service's public pages draw the same cover from the same inputs.
//
// A cover is the work itself: its latest pictures, laid edge to edge (drawn by
// the renderer). What this file decides is the one flat colour under and around
// them: sampled from those pictures, or a theme the person chose, or, with
// nothing to draw from, one picked by the name. No gradients, no mesh. Words set
// on that colour are in white or ink, whichever reads; when neither reads at AA
// the colour itself is moved darker or lighter until one does, so there is never
// a veil or a shadow behind the words.

export type RGB = [number, number, number];

export interface CoverTheme { id: string; name: string; fill: string }

/**
 * The curated colours, for a person who would rather choose. Each is one flat
 * fill. Garden is Ghast's own and comes first. The ids are kept from earlier
 * versions, since projects and rooms remember them.
 */
export const THEMES: readonly CoverTheme[] = [
  { id: 'garden', name: 'Garden', fill: '#0c7a57' },
  { id: 'dusk', name: 'Dusk', fill: '#5b3a8e' },
  { id: 'tide', name: 'Tide', fill: '#1d4ed8' },
  { id: 'ember', name: 'Ember', fill: '#c2410c' },
  { id: 'orchid', name: 'Orchid', fill: '#e9b8e4' },
  { id: 'citrus', name: 'Citrus', fill: '#f2c230' },
  { id: 'rose', name: 'Rose', fill: '#b4233f' },
  { id: 'sky', name: 'Sky', fill: '#a9c8f0' },
  { id: 'clay', name: 'Clay', fill: '#d9825b' },
  { id: 'lagoon', name: 'Lagoon', fill: '#0f6b64' },
  { id: 'sage', name: 'Sage', fill: '#b9c9a4' },
  { id: 'night', name: 'Night', fill: '#1f2230' },
];

export const INK = '#16171b', WHITE = '#ffffff';
/** What words on a cover are held to: AA for body text, with a little to spare. */
export const COVER_AA = 4.8;

// MARK: Colour arithmetic

export const parseHex = (h: string): RGB => {
  const s = h.replace('#', '');
  const f = s.length === 3 ? s.split('').map(c => c + c).join('') : s.padEnd(6, '0').slice(0, 6);
  return [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16) || 0) as RGB;
};
export const toHex = (c: RGB) => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
export const validHex = (h: unknown): h is string => typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h);

const lin = (v: number) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
export const luminance = (c: RGB) => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
export const contrastOf = (a: RGB, b: RGB) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
/** `top` at `alpha` over `under`, as a browser composites in sRGB. */
export const over = (under: RGB, top: RGB, alpha: number): RGB => [0, 1, 2].map(i => under[i] * (1 - alpha) + top[i] * alpha) as RGB;

export function toHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > .5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export function fromHsl(h: number, s: number, l: number): RGB {
  h = ((h % 360) + 360) % 360 / 360;
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const t = (x: number) => { x = (x + 1) % 1; return 255 * (x < 1 / 6 ? p + (q - p) * 6 * x : x < .5 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p); };
  return [t(h + 1 / 3), t(h), t(h - 1 / 3)];
}
/** How colourful a colour reads, 0 to 1: chroma, so a pale grey and a near-black both count as grey. */
export const vividness = ([r, g, b]: RGB) => (Math.max(r, g, b) - Math.min(r, g, b)) / 255;

/** A stable 32-bit hash of a string (FNV-1a), for every choice a cover makes. */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

// MARK: Colours from pictures

/**
 * The colours a picture is made of, most telling first: pixels (RGBA, as a
 * canvas gives them) are counted in buckets, near buckets are merged, and each
 * is weighed by how much of the picture it is and how vivid it is, so a small
 * orange in a screenshot of white and black still comes through. Transparent
 * pixels are left out. At most `most`, as #rrggbb.
 */
export function extractColours(data: ArrayLike<number>, most = 5): string[] {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  let seen = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const k = (r >> 4) << 8 | (g >> 4) << 4 | (b >> 4);
    const c = buckets.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
    c.n++; c.r += r; c.g += g; c.b += b; buckets.set(k, c); seen++;
  }
  if (!seen) return [];
  const found = [...buckets.values()].map(c => ({ n: c.n, c: [c.r / c.n, c.g / c.n, c.b / c.n] as RGB }))
    .sort((a, b) => b.n - a.n || luminance(a.c) - luminance(b.c));
  // Merge what the eye would call one colour.
  const merged: { n: number; c: RGB }[] = [];
  for (const f of found) {
    const near = merged.find(m => dist(m.c, f.c) < 40);
    if (near) { const t = near.n + f.n; near.c = near.c.map((v, i) => (v * near.n + f.c[i] * f.n) / t) as RGB; near.n = t; }
    else merged.push({ ...f });
  }
  const score = (m: { n: number; c: RGB }) => (m.n / seen) ** .55 * (.12 + vividness(m.c) ** 1.1 * 2.4);
  return merged.filter(m => m.n / seen >= .004).sort((a, b) => score(b) - score(a) || luminance(a.c) - luminance(b.c)).slice(0, most).map(m => toHex(m.c));
}
const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Several pictures' colours as one palette: what they share counts for more, and the first picture leads. */
export function mergePalettes(lists: string[][], most = 5): string[] {
  const out: { c: RGB; w: number }[] = [];
  lists.forEach((list, li) => list.forEach((h, i) => {
    const c = parseHex(h), w = (1 / (1 + i)) * (1 / (1 + li * .35));
    const near = out.find(o => dist(o.c, c) < 48);
    if (near) near.w += w; else out.push({ c, w });
  }));
  return out.sort((a, b) => b.w - a.w || luminance(a.c) - luminance(b.c)).slice(0, most).map(o => toHex(o.c));
}

// MARK: Covers

export interface Cover {
  /** The theme it was drawn from, or 'pictures'. */
  from: string;
  /** The one flat colour. */
  fill: string;
  /** The colour words are set in on it: white or ink, whichever reads at AA. */
  ink: string;
  /** The CSS background: the fill, and nothing else. */
  css: string;
}
export interface CoverInput { seed: string; colours?: string[]; theme?: string | null }

/** A theme by its id, or null. */
export const themeOf = (id?: string | null) => THEMES.find(t => t.id === id) ?? null;
/** The theme a name falls to when there is nothing else to go on. */
export const themeFor = (seed: string) => THEMES[hash(seed.trim().toLowerCase()) % THEMES.length];

/**
 * The fill a set of picture colours gives: the most telling vivid one, made
 * a little steadier (not neon, not mud). With nothing vivid, null: a page of
 * white and black has no colour to lend.
 */
export function fillFrom(colours: string[]): string | null {
  const vivid = colours.filter(validHex).map(parseHex).filter(c => vividness(c) > .16);
  if (!vivid.length) return null;
  const [h, s, l] = toHsl(vivid[0]);
  return toHex(fromHsl(h, Math.min(.82, Math.max(.32, s)), Math.min(.74, Math.max(.26, l))));
}

/**
 * White or ink on a fill, whichever reads better; and the fill itself moved
 * (darker under white, lighter under ink, keeping its hue) by the least that
 * makes it read at COVER_AA. Most fills are left exactly as they are.
 */
export function readable(fill: string): { fill: string; ink: string } {
  const c = parseHex(fill), w = contrastOf(c, parseHex(WHITE)), k = contrastOf(c, parseHex(INK));
  const ink = w >= k ? WHITE : INK;
  if (Math.max(w, k) >= COVER_AA) return { fill: toHex(c), ink };
  const [h, s, l] = toHsl(c);
  for (let step = 1; step <= 100; step++) {
    const moved = fromHsl(h, s, ink === WHITE ? Math.max(0, l - step / 100) : Math.min(1, l + step / 100));
    if (contrastOf(moved, parseHex(ink)) >= COVER_AA) return { fill: toHex(moved), ink };
  }
  return { fill: ink === WHITE ? '#000000' : '#ffffff', ink };
}

/**
 * The cover for a project or a room. The same input always draws the same
 * cover. A chosen theme wins; then the pictures' own colour; then a theme
 * picked by the name.
 */
export function coverOf({ seed, colours, theme }: CoverInput): Cover {
  const chosen = themeOf(theme), fromPics = !chosen && colours?.length ? fillFrom(colours) : null;
  const t = chosen ?? (fromPics ? null : themeFor(seed));
  const { fill, ink } = readable(chosen?.fill ?? fromPics ?? t!.fill);
  return { from: chosen?.id ?? (fromPics ? 'pictures' : t!.id), fill, ink, css: fill };
}

/** The first words of a capture, cut at a word with an ellipsis, never in the middle of one. */
export function firstWords(text: string, most = 90): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= most) return t;
  const cut = t.slice(0, most + 1), at = cut.lastIndexOf(' ');
  return (at > most * .6 ? cut.slice(0, at) : t.slice(0, most)).replace(/[\s,.;:–—-]+$/, '') + '…';
}
