// The keepsakes, drawn. Each is one small object in the house's manner: a
// few ink hairlines on a 48 box and one touch of the highlighter. They are
// data, so the app and the public page draw the same thing.

import type { KeepsakeKind } from './rewards';

/** `ink` is a hairline, `mark` is the highlighter fill with an ink edge. */
export interface ArtStroke { d: string; as: 'ink' | 'mark' }
const ring = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0-${r * 2} 0Z`;

export const KEEPSAKE_ART: Record<KeepsakeKind, ArtStroke[]> = {
  // A slip of paper with one line marked.
  why: [{ d: 'M12 7h17l8 8v26H12Z', as: 'ink' }, { d: 'M29 7v8h8', as: 'ink' }, { d: 'M17 22h14v5H17Z', as: 'mark' }, { d: 'M17 33h9', as: 'ink' }],
  // A key.
  room: [{ d: ring(16, 24, 8), as: 'ink' }, { d: ring(16, 24, 2.5), as: 'mark' }, { d: 'M24 24h17M35 24v6M40 24v5', as: 'ink' }],
  // A signpost with two ways to go.
  pivot: [{ d: 'M24 7v35M17 42h14', as: 'ink' }, { d: 'M24 11h12l4 4.5-4 4.5H24Z', as: 'mark' }, { d: 'M24 24H13l-4 4.5 4 4.5h11Z', as: 'ink' }],
  // A folded letter with a seal.
  told: [{ d: 'M7 13h34v23H7Z', as: 'ink' }, { d: 'M7 13l17 13 17-13', as: 'ink' }, { d: ring(24, 31, 3.5), as: 'mark' }],
  // Two things, and the thread between them.
  connection: [{ d: 'M7 9h13v13H7Z', as: 'ink' }, { d: 'M28 26h13v13H28Z', as: 'mark' }, { d: 'M20 15.5c12 0-4 17 8 17', as: 'ink' }],
  // The first ring of a tree.
  year: [{ d: ring(24, 24, 16), as: 'ink' }, { d: 'M14.5 24a9.5 9 0 1 0 19 0a9.5 10 0 1 0-19 0Z', as: 'ink' }, { d: ring(24, 24, 3.5), as: 'mark' }],
};

/** A keepsake as SVG text, for the web page. Its colours are the page's own: the hairlines take the text colour, and `.mk` is filled with the highlighter by the page's styles. */
export function keepsakeSVG(kind: KeepsakeKind, size = 44): string {
  return `<svg class="keepsake-art" width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${
    (KEEPSAKE_ART[kind] ?? []).map(s => `<path d="${s.d}"${s.as === 'mark' ? ' class="mk"' : ''}/>`).join('')}</svg>`;
}
