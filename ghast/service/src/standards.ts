// A person's standards, published as a room page: the same document they read
// in Ghast (src/core/standards.ts, drawn in src/core/standardslook.ts's one
// sheet), read-only, in the public pages' frame. Plain HTML, no scripts. The
// document is kept as data the service cleaned (cleanStandards); its
// pictures are the room's own blocks, so a citation opens the block's page
// on a public room and the picture itself on a page shared by link.

import { contrastReport, designTokensCSS, designTokensJSON } from '../../src/core/brand';
import { parseHex, validHex } from '../../src/core/cover';
import { Standards, howMade, standardsBody, titleOf } from '../../src/core/standards';
import { STANDARDS_CSS } from '../../src/core/standardslook';
import type { PublicRoom } from './app';
import { Site, blockPath, cut, day, esc, page, roomPath } from './pages';

/** Exact sRGB hex to RGB and OKLCH spec strings for colour plates. */
function colorSpecs(hex: string): { rgb: string; oklch: string } | null {
  if (!validHex(hex)) return null;
  const [r, g, b] = parseHex(hex);
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const R = lin(r), G = lin(g), B = lin(b);
  const l_ = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m_ = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s_ = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_;
  const bk = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_;
  const C = Math.hypot(a, bk);
  const H = C < 0.0005 ? 0 : ((Math.atan2(bk, a) * 180 / Math.PI) + 360) % 360;
  return {
    rgb: `rgb(${r}, ${g}, ${b})`,
    oklch: `oklch(${(L * 100).toFixed(1)}% ${C.toFixed(3)} ${Math.round(H)})`,
  };
}

/** Enriches the rendered standards HTML with RGB/OKLCH specs, WCAG badges for extracted swatches, and type glyph strips. */
function enrichSpecimen(html: string): string {
  const withColors = html.replace(
    /<span class="std-hex">(#[0-9a-f]{6})<\/span>(<small class="std-contrast">)?/gi,
    (match, hex: string, hasContrast?: string) => {
      const sp = colorSpecs(hex);
      if (!sp) return match;
      const specHtml = `<div class="std-sw-spec"><span>${esc(sp.rgb)}</span><span>${esc(sp.oklch)}</span></div>`;
      if (hasContrast) return `<span class="std-hex">${esc(hex)}</span>${specHtml}${hasContrast}`;
      const cr = contrastReport(hex);
      const badge = `<small class="std-contrast${cr.grade === 'Fail' ? ' fail' : ''}">${cr.bestRatio}:1 · ${esc(cr.grade)} on ${cr.bestBg === '#ffffff' ? 'light' : 'dark'}</small>`;
      return `<span class="std-hex">${esc(hex)}</span>${specHtml}${badge}`;
    },
  );
  return withColors.replace(
    /(<p class="std-specimen"[^>]*>[\s\S]*?<\/p>)/g,
    '$1<p class="std-glyphs">ABCDEFGHIJKLMNOPQRSTUVWXYZ · abcdefghijklmnopqrstuvwxyz · 0123456789</p>',
  );
}

/** The page's own rules over the shared sheet: specimen export toolbar, colour specs, and ink-on-white print fidelity. */
const CSS = `${STANDARDS_CSS}
.std{padding-top:clamp(24px,4vw,48px)}
.std-link{max-width:1160px;margin:0 auto 12px;padding:0 clamp(18px,4.2vw,52px);font:400 13px/1.5 var(--mono);color:var(--ink3)}
.std-link a{color:var(--ink2);text-decoration:underline;text-underline-offset:2px}
.std-tools{max-width:1160px;margin:0 auto;padding:12px clamp(18px,4.2vw,52px) 16px;display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:10px 18px;box-shadow:inset 0 -1px 0 var(--line)}
.std-tools-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;min-height:32px;font:400 12.5px/1 var(--mono);font-variant-numeric:tabular-nums;color:var(--ink3)}
.std-tools-meta b{font-weight:500;color:var(--ink)}
.std-tools-row{display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px;max-width:100%}
.std-tok{position:relative;max-width:100%}
.std-tok>summary{list-style:none;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 13px;border-radius:999px;background:var(--pill);box-shadow:inset 0 0 0 1px var(--line);font:500 13px/1 var(--sans);color:var(--ink);cursor:pointer;white-space:nowrap;transition:background-color var(--t-quick) var(--ease),color var(--t-quick) var(--ease)}
.std-tok>summary::-webkit-details-marker{display:none}
@media(hover:hover) and (pointer:fine){.std-tok>summary:hover{background:var(--pill-hover)}}
.std-tok[open]>summary{background:var(--ink);color:var(--paper)}
.std-tok-body{margin-top:10px;width:min(540px,calc(100vw - 36px));padding:14px 16px;border-radius:var(--r);background:var(--card);box-shadow:0 0 0 1px var(--edge);display:grid;gap:8px}
.std-tok-head{display:flex;align-items:center;justify-content:space-between;gap:12px;font:500 12px/1.2 var(--mono);color:var(--ink3)}
.std-code{margin:0;max-height:320px;overflow:auto;padding:12px 14px;border-radius:var(--r);background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);font:400 12px/1.55 var(--mono);color:var(--ink);white-space:pre;user-select:all;tab-size:2}
.std-print-tip{margin:0;font:400 13.5px/1.5 var(--sans);color:var(--ink2)}
.std-print-tip kbd{display:inline-block;padding:1px 6px;border-radius:var(--r);background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);font:500 12px/1.4 var(--mono);color:var(--ink)}
@media(max-width:620px){.std-tools{padding:10px 18px 14px}.std-tok-body{width:calc(100vw - 36px)}}
@media print{:root{--paper:#ffffff;--raised:#f6f6f3;--card:#ffffff;--ink:#121212;--ink2:#3c3c3c;--ink3:#606060;--line:rgba(18,18,18,.14);--edge:rgba(18,18,18,.24);--accent:#0c7a57;--g-deep:#0c7a57;--danger:#b3261e}body{background:#ffffff;color:#121212}.nav,.foot,.std-tools,.std-link{display:none}}`;

/** A published standards page. `link` is the address it was shared by, when it was shared by link rather than made public. */
export function standardsPage(s: Site, r: PublicRoom, doc: Standards, link?: string): string {
  const blocks = new Map((r.blocks ?? []).map(b => [b.id, b]));
  const by = `by ${r.name}`;
  const rawBody = standardsBody(doc, {
    who: 'designer', client: true, by, at: r.updatedAt,
    pic: id => { const b = blocks.get(id); return b?.file ? { src: `/files/${b.file}`, w: b.w, h: b.h } : null; },
    // On a public room a citation opens its block's page; by link, the page stays the only address, and a picture opens only itself.
    href: id => { const b = blocks.get(id); return !b ? null : link ? (b.file ? `/files/${b.file}` : null) : blockPath(r, id); },
  });
  const body = enrichSpecimen(rawBody);
  const cover = (r.blocks ?? []).find(b => b.file);
  const live = doc.principles.length;
  const desc = `${titleOf(doc)}: standards by ${r.name}. ${live ? `${live} principle${live === 1 ? '' : 's'}, ` : ''}the palette and type in use, decisions and dead ends, from their own captures and reasons. ${howMade(doc, 'designer')}`;
  const cssTokens = designTokensCSS(doc);
  const jsonTokens = designTokensJSON(doc);
  const updated = day(r.updatedAt);
  const ver = doc.brand?.version ? `<span>${esc(doc.brand.version)}</span>` : '';
  const toolbar = `<div class="std-tools" role="region" aria-label="Brand guidelines export">
  <div class="std-tools-meta"><b>Brand specimen</b>${ver}${updated ? `<span>Updated ${esc(updated)}</span>` : ''}</div>
  <div class="std-tools-row">
    <details class="std-tok"><summary>Copy CSS tokens</summary><div class="std-tok-body"><div class="std-tok-head"><span>CSS custom properties</span><span>Click code to select all</span></div><pre class="std-code"><code>${esc(cssTokens)}</code></pre></div></details>
    <details class="std-tok"><summary>Copy JSON</summary><div class="std-tok-body"><div class="std-tok-head"><span>W3C Design Tokens JSON</span><span>Click code to select all</span></div><pre class="std-code"><code>${esc(jsonTokens)}</code></pre></div></details>
    <details class="std-tok"><summary>Print / Save PDF</summary><div class="std-tok-body"><p class="std-print-tip">Press <kbd>⌘P</kbd> or <kbd>Ctrl+P</kbd> and choose <b>Save as PDF</b>. Colour swatch plates, type specimens, and margins are laid out for print with screen controls hidden.</p></div></details>
  </div>
</div>`;
  return page(s, {
    title: `${titleOf(doc)}: standards · ${r.name} · Ghast`, desc: cut(desc, 200), type: 'article', css: CSS,
    ...(link ? { noindex: true } : { path: roomPath(r), feed: { base: `${roomPath(r)}/feed`, title: `${r.title} · ${r.name}` }, open: `room/${r.handle}/${r.slug}` }),
    image: cover ? { src: `/files/${cover.file}`, w: cover.w, h: cover.h, alt: cover.title || r.title } : undefined,
    foot: link ? `<li><a href="/report/s/${esc(encodeURIComponent(link))}" rel="nofollow">Report this page</a></li>` : `<li><a href="/report${roomPath(r)}" rel="nofollow">Report this page</a></li>`,
  }, `${link ? `<p class="std-link">Shared with you by ${esc(r.name)}, by a link. It is not public.</p>` : ''}${toolbar}
${body}`);
}
