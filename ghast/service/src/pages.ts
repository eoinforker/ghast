// The public face: explore, a profile, a room, a single block, and the few
// pages that only say something. Plain HTML with its styles inline and no
// scripts, so a link works anywhere, loads at once, and passes a
// Content-Security-Policy of default-src 'none'. The look is the app's system
// (docs/BRAND.md, "The system"), read-only, in the website's frame: its
// floating pills and its footer.

import { coverOf } from '../../src/core/cover';
import { keepsakeSVG } from '../../src/core/keepsakeart';
import { KEEPSAKES, KeepsakeKind } from '../../src/core/rewards';
import { Canvas, bounds as boardBounds, pxOf } from '../../src/core/board';
import type { GrowthStage, ProfileFont } from '../../src/core/types';
import type { BlockView, GardenBlock, GardenRef, KeptBlock, Profile, PublicBlock, PublicRoom } from './app';
import { WORK_CSS, workSection } from './process';

/** What a page needs to know about where it is served. */
export interface Site {
  /** This service's own address, for absolute links in meta tags. */
  origin: string;
  /** The website's address (SITE_URL), or '' when there isn't one: then the links to it are left out. */
  home: string;
  /** Which static files this service was given to serve: the fonts, the preview card, the icon. */
  fonts: boolean; card: boolean; icon: boolean;
  /** Ghast for the browser is served here, at /app: the pages link into it. */
  app?: boolean;
  /** Who is reading, when they are signed in on the web: then a page carries its two forms (follow, keep), each with the value that proves it came from here. */
  me?: { handle: string; csrf: string };
  /** Render public profile, room, and block pages as a quiet standalone personal site. */
  standalone?: boolean;
  /** True when standalone mode was requested via ?site=1 preview param so internal links stay in preview. */
  sitePreview?: boolean;
}
export interface StandaloneHead {
  handle: string;
  name: string;
  here?: 'rooms' | 'garden';
  preview?: boolean;
}
export interface Head {
  title: string; desc: string;
  /** The page's one true address, without a query. Left out for pages that shouldn't be indexed. */
  path?: string;
  image?: { src: string; w?: number; h?: number; alt: string };
  type?: 'website' | 'article' | 'profile';
  /** Address of the feeds for this page, without the extension. */
  feed?: { base: string; title: string };
  noindex?: boolean;
  /** Which link in the navigation is this page. */
  here?: 'explore';
  foot?: string;
  /** Where in the app this page is: 'room/handle/slug' or 'person/handle'. */
  open?: string;
  /** Styles only this page needs, after the shared ones. */
  css?: string;
  /** When set, replaces Ghast's social chrome with a quiet personal site header and colophon. */
  standalone?: StandaloneHead;
  /** Optional profile typeface voice applied via data-font on the page container. */
  font?: ProfileFont;
}

export const esc = (s: string) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const enc = encodeURIComponent;
export const day = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); };
export const cut = (s: string, n: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
export const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const roomPath = (r: { handle: string; slug: string }) => `/${enc(r.handle)}/${enc(r.slug)}`;
export const blockPath = (r: { handle: string; slug: string }, id: string) => `${roomPath(r)}/${enc(id)}`;

// The ghost, as in ghast/src/renderer/ghost.tsx: one silhouette, two eyes.
const BODY = 'M24 62C24 32 40 14 60 14s36 18 36 48v38c0 6-6 7-10 2l-6-7c-2-2.5-6-2.5-8 0l-6 7c-3 3.5-9 3.5-12 0l-6-7c-2-2.5-6-2.5-8 0l-6 7c-4 5-10 4-10-2Z';
export const mark = (size: number) => `<svg class="mark" width="${size}" height="${size}" viewBox="8 4 104 108" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${BODY}M46 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20ZM74 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20Z"/></svg>`;
// Asleep, eyes shut, a small z: the one mood it has on an empty page.
/** The mascot, as the site and the app draw it: the ghost in one line, two ink eyes. It draws itself once (still under reduced motion). */
export const SLEEPY = `<svg class="ghost sketch" width="96" height="96" viewBox="8 4 104 108" aria-hidden="true"><path class="sk-body" pathLength="1" d="${BODY}" fill="var(--paper)" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/><ellipse cx="46" cy="54" rx="6" ry="8" fill="currentColor"/><ellipse cx="74" cy="54" rx="6" ry="8" fill="currentColor"/></svg>`;
const ARROW = (d: 'l' | 'r') => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d === 'l' ? 'M13 8H3m4-4L3 8l4 4' : 'M3 8h10M9 4l4 4-4 4'}"/></svg>`;
const EXPAND = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2h4v4M6 14H2v-4M14 2l-4.5 4.5M2 14l4.5-4.5"/></svg>`;
const CLOSE_X = `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>`;
const PLAY_GLYPH = `<span class="vid-play" aria-hidden="true"><svg width="10" height="10" viewBox="0 0 12 12" fill="currentColor"><path d="M3.2 2.1v7.8L9.8 6 3.2 2.1Z"/></svg></span>`;

/** Clean typographic monogram fallback avatar matching the in-app Avatar component (1–2 initials in a warm matte circle). */
export function monogramAvatarSVG(name: string, handle: string, size = 112): string {
  const src = String(name || handle || '').trim().replace(/^@/, '');
  const parts = src.split(/\s+/).filter(Boolean);
  const first = (s: string) => [...s][0] ?? '';
  const initial = parts.length >= 2 ? (first(parts[0]) + first(parts[1])).toUpperCase() : first(src).toUpperCase();
  const label = name ? `${name}’s picture` : handle ? `@${handle}’s picture` : 'Profile picture';
  const body = initial
    ? `<text x="60" y="62" text-anchor="middle" dominant-baseline="central" fill="var(--ink)" font-family="var(--display)" font-weight="500" font-size="${initial.length > 1 ? '42' : '52'}" letter-spacing="-0.04em">${esc(initial)}</text>`
    : `<g fill="var(--ink)" opacity=".82"><circle cx="60" cy="46" r="15"/><path d="M30 100c3-18 15-28 30-28s27 10 30 28Z"/></g>`;
  return `<svg class="avatar" width="${size}" height="${size}" viewBox="0 0 120 120" role="img" aria-label="${esc(label)}"><circle cx="60" cy="60" r="60" fill="var(--raised)"/>${body}</svg>`;
}

export const FONTS = `
@font-face{font-family:"Allo";src:url("/fonts/allo-variable.woff2") format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"Paper Mono";src:url("/fonts/paper-mono.woff2") format("woff2");font-weight:100 800;font-display:swap}
@font-face{font-family:"Ghast Display";src:url("/fonts/allo-variable.woff2") format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"Ghast Words";src:url("/fonts/gramercy-fine-italic.woff2") format("woff2");font-style:italic;font-weight:400;font-display:swap}
@font-face{font-family:"Ghast Argue";src:url("/fonts/gramercy-fine.woff2") format("woff2");font-weight:400;font-display:swap}`;

// The app's system (ghast/docs/BRAND.md, "The system"), read-only: the same paper, ink, one flat accent, serene type,
// hairlines rather than boxes, two radii (--r and round) and one shadow for what floats. A visitor sees what the
// owner sees in the app, minus the editing.
const CSS = `
:root{color-scheme:light dark;--paper:#fbfbf9;--raised:#f4f4f1;--card:#fff;--mat:#f4f4f1;--ink:#121212;--pill:color-mix(in srgb,var(--ink) 6%,transparent);--pill-hover:color-mix(in srgb,var(--ink) 10%,transparent);--pill-press:color-mix(in srgb,var(--ink) 15%,transparent);
--accent:#0c7a57;--on-accent:#fff;--g-deep:#0c7a57;--decision:#0c7a57;--mark:#ffe270;--mark-ink:#3d3000;--bad:#b3261e;
--ink2:color-mix(in srgb,var(--ink) 70%,transparent);--ink3:color-mix(in srgb,var(--ink) 63%,transparent);--line:color-mix(in srgb,var(--ink) 9%,transparent);--edge:color-mix(in srgb,var(--ink) 16%,transparent);
--sans:"Allo",system-ui,-apple-system,"Segoe UI",sans-serif;--mono:"Paper Mono",ui-monospace,"SF Mono",Consolas,monospace;--display:"Ghast Display","Allo",system-ui,sans-serif;--serif:"Ghast Words","Iowan Old Style",Georgia,serif;--argue:"Ghast Argue","Iowan Old Style",Georgia,serif;
--sh-3:0 0 0 1px var(--line),0 18px 40px -18px rgba(0,0,0,.3);--t-instant:0ms;--t-quick:120ms;--t-gentle:200ms;--t-draw:1.4s;--hold-draw:200ms;--ease:cubic-bezier(.2,.8,.2,1);--ease-swap:cubic-bezier(.4,0,.2,1);--ease-exit:cubic-bezier(.4,0,1,1);--ease-draw:cubic-bezier(.6,0,.3,1);--r:10px;--gutter:clamp(16px,2.6vw,40px);--inset:clamp(8px,.9vw,14px);--page:1480px}
@media(prefers-color-scheme:dark){:root{--paper:#0f0f0e;--raised:#161615;--card:#181817;--mat:#141413;--ink:#ededea;--ink2:color-mix(in srgb,var(--ink) 74%,transparent);--ink3:color-mix(in srgb,var(--ink) 60%,transparent);--line:color-mix(in srgb,var(--ink) 11%,transparent);--edge:color-mix(in srgb,var(--ink) 20%,transparent);--accent:#34c58a;--on-accent:#06140d;--g-deep:#4fd39b;--decision:#0b5a40;--bad:#ff7b72}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;max-width:100%;overflow-x:clip}
body{margin:0;max-width:100%;background:var(--paper);color:var(--ink);font:400 16px/1.5 var(--sans);font-optical-sizing:auto;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;overflow-x:clip}
h1,h2,h3,p,ul,dl,dd,figure{margin:0;padding:0}ul{list-style:none}a{color:inherit;text-decoration:none}img,svg{display:block}
em,i{font-family:var(--serif);font-style:italic;font-weight:400;letter-spacing:0}::selection{background:var(--mark);color:var(--mark-ink)}
:focus-visible{outline:2px solid var(--g-deep);outline-offset:3px;border-radius:var(--r)}
.skip{position:absolute;left:-999px;top:8px;z-index:30;background:var(--ink);color:var(--paper);padding:8px 14px;border-radius:999px;font-size:14px}.skip:focus{left:8px}
.label{font:400 13px/1.2 var(--sans);color:var(--ink3)}

/* The bar is the website's: the mark and the name left, two or three plain words and one pill right, on the paper. */
.nav{position:sticky;z-index:30;top:0;display:flex;align-items:center;gap:4px;height:60px;padding:0 clamp(16px,2.2vw,28px);background:var(--paper);min-width:0}
.brand{display:inline-flex;align-items:center;gap:8px;margin-right:auto;color:var(--ink2);font:700 20px/1 var(--display);letter-spacing:-.04em;min-width:0;transition:color var(--t-quick) var(--ease)}@media(hover:hover) and (pointer:fine){.brand:hover{color:var(--ink)}}
.links{display:flex;gap:2px;min-width:0}
.links a{display:inline-flex;align-items:center;height:34px;padding:0 12px;border-radius:999px;font:500 14.5px/1 var(--sans);color:var(--ink2);white-space:nowrap;transition:background-color var(--t-quick) var(--ease),color var(--t-quick) var(--ease)}.links a[aria-current]{background:var(--pill);color:var(--ink)}@media(hover:hover) and (pointer:fine){.links a:hover{background:var(--pill);color:var(--ink)}}
.nav>.pill{margin-left:6px;flex:none}
.pill{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 17px;border:0;border-radius:999px;background:var(--pill);font:500 14.5px/1 var(--sans);color:var(--ink);cursor:pointer;white-space:nowrap;transition:background-color var(--t-quick) var(--ease),color var(--t-quick) var(--ease)}
.pill:active{background:var(--pill-press);transition-duration:var(--t-instant)}.pill.ink{background:var(--ink);color:var(--paper)}.pill.ink:active{background:color-mix(in srgb,var(--ink) 78%,var(--paper))}@media(hover:hover) and (pointer:fine){.pill:hover{background:var(--pill-hover)}.pill.ink:hover{background:color-mix(in srgb,var(--ink) 84%,var(--paper))}}
.pill.big{height:52px;padding:0 24px;font-size:16px}.pill.round{width:40px;padding:0}.pill.off{opacity:.35;pointer-events:none}

main{max-width:var(--page);margin:0 auto;padding:clamp(36px,6.5vh,72px) clamp(16px,4.4vw,64px) 0;min-width:0}
.top{padding-bottom:clamp(22px,3vw,36px);min-width:0}
.top.top-room{padding-bottom:clamp(24px,3.2vw,38px);box-shadow:inset 0 -1px 0 var(--line)}
.top h1{font:700 clamp(38px,5.8vw,80px)/.96 var(--display);letter-spacing:-.048em;text-wrap:balance;overflow-wrap:anywhere}.top h1 a,.top h1 span{color:var(--ink3)}.top h1 span{padding:0 .2em;font-weight:500}@media(hover:hover) and (pointer:fine){.top h1 a:hover{color:var(--ink)}}
.top .label{display:block;margin-bottom:14px}
.words{margin-top:14px;max-width:35em;font:italic 400 clamp(21px,2vw,27px)/1.32 var(--serif);color:var(--ink2);text-wrap:pretty;overflow-wrap:anywhere}
.plain{margin-top:14px;max-width:34em;font-size:clamp(16px,1.4vw,18px);line-height:1.48;color:var(--ink2);text-wrap:pretty}
/* Quiet metadata strip: upright sans with tabular figures, calm horizontal cadence. */
.facts{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 0;margin-top:18px;font-size:13.5px;color:var(--ink3)}
.facts>div{display:flex;align-items:baseline;gap:6px;min-width:0}.facts>div+div:before{content:"·";padding:0 12px 0 10px;color:var(--edge)}
.facts .label{font:400 13px/1.4 var(--sans);color:var(--ink3)}.facts b{font:500 13.5px/1.4 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink);overflow-wrap:anywhere;letter-spacing:-.005em}
.facts a{text-decoration:underline;text-decoration-color:var(--edge);text-underline-offset:3px}@media(hover:hover) and (pointer:fine){.facts a:hover{text-decoration-color:var(--ink)}}.facts small{color:var(--ink3);font:400 12.5px/1.4 var(--sans)}
.pub-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px 24px;margin-top:20px}
.pub-bar .facts{margin-top:0}
.pub-bar .pub-view{margin-top:0}

/* Pure uninterrupted visual masonry (Cosmos x Editorial): uncropped full-bleed plates; subtle opacity-only hover veil on fine pointers. */
.grid{columns:4 240px;column-gap:20px;margin-top:clamp(28px,3.8vw,44px)}
.blk{position:relative;break-inside:avoid;margin-bottom:20px;min-width:0;max-width:100%}
.pic{display:block;position:relative;min-width:0}
.pic img,.pic video{display:block;width:100%;height:auto;max-width:100%;border-radius:0}
.blk-media .pic{overflow:hidden;border-radius:var(--r);background:var(--raised)}
.blk-media .pic::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px var(--line);pointer-events:none;z-index:2;transition:box-shadow var(--t-quick) var(--ease)}
.blk-text .pic .text{box-shadow:0 0 0 1px var(--line);transition:box-shadow var(--t-quick) var(--ease)}
.blk:not(.blk-media) .pic img,.blk:not(.blk-media) .pic video{border-radius:var(--r);box-shadow:0 0 0 1px var(--line);transition:box-shadow var(--t-quick) var(--ease)}
.why-veil{position:absolute;left:0;right:0;bottom:0;z-index:3;padding:9px 12px;background:rgba(17,17,17,.80);color:#fff;font:400 13px/1.35 var(--sans);letter-spacing:-.005em;opacity:0;pointer-events:none;transition:opacity var(--t-quick) var(--ease)}
.why-veil span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.blk-media .pic:focus-visible .why-veil{opacity:1}
@media(hover:hover) and (pointer:fine){.blk-media:hover .why-veil{opacity:1}.blk-media .pic:hover::after{box-shadow:inset 0 0 0 1px var(--ink2)}.blk:not(.blk-media) .pic:hover img,.blk:not(.blk-media) .pic:hover video,.blk .pic:hover .text{box-shadow:0 0 0 1px var(--ink2)}}
.vid-play{position:absolute;top:8px;right:8px;z-index:3;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:rgba(17,17,17,.58);color:#fff;opacity:.76;pointer-events:none}
@media(prefers-reduced-motion:reduce){.vid-play{opacity:1;background:rgba(17,17,17,.82)}}
.lb-stage .vid-play,.show .vid-play{display:none}
.pub-seq{position:relative;display:flex;gap:2px;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;scrollbar-width:none}.pub-seq::-webkit-scrollbar{display:none}
.pub-seq img{flex:none;width:100%;height:auto;scroll-snap-align:start}
.pub-seq-badge{position:absolute;top:10px;left:10px;z-index:3;padding:3px 9px;border-radius:999px;background:rgba(17,17,17,.74);color:#fff;font:500 11.5px/1.2 var(--sans);font-variant-numeric:tabular-nums;pointer-events:none}
.lb-open{position:absolute;top:8px;right:8px;z-index:3;width:30px;height:30px;border-radius:999px;display:grid;place-items:center;background:color-mix(in srgb,var(--paper) 94%,transparent);box-shadow:0 0 0 1px var(--line);color:var(--ink);opacity:0;transition:opacity var(--t-quick) var(--ease),background-color var(--t-quick) var(--ease),box-shadow var(--t-quick) var(--ease)}
.lb-open:focus-visible{opacity:1}
@media(hover:hover) and (pointer:fine){.blk:hover .lb-open{opacity:1}.lb-open:hover{background:var(--ink);color:var(--paper);box-shadow:0 0 0 1px var(--ink)}}
@media(hover:none){.lb-open{opacity:.92}}
.text{display:block;width:100%;border-radius:var(--r);background:var(--card);padding:18px 20px;overflow:hidden;text-align:left;font-size:14.5px;line-height:1.58;color:var(--ink);white-space:pre-wrap;overflow-wrap:break-word}.text .label{display:block;margin-bottom:10px;font:500 12px/1.2 var(--sans);color:var(--ink3)}
.text.k-note,.text.k-inspiration{background:#fffdf7}
.text.k-text{font:400 clamp(17px,1.4vw,19.5px)/1.38 var(--argue);letter-spacing:-.005em}
.text.k-decision{background:var(--decision);color:#fff;font:400 clamp(20px,1.8vw,24px)/1.2 var(--argue)}.text.k-decision .label{color:rgba(255,255,255,.78);font:500 12px/1.2 var(--sans)}
@media(prefers-color-scheme:dark){.text.k-note,.text.k-inspiration{background:#1b1a16}}
.cap{display:grid;gap:4px;padding-top:10px;text-align:left}.cap b{font:500 14.5px/1.32 var(--display);letter-spacing:-.015em;color:var(--ink);overflow-wrap:anywhere}.cap i{font:italic 400 17px/1.36 var(--serif);color:var(--ink2);overflow-wrap:anywhere}
.cap .said{font:400 13px/1.48 var(--sans);color:var(--ink2);overflow-wrap:anywhere;white-space:pre-wrap}.cap small{font:400 12px/1.45 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3)}.cap small a{text-decoration:underline;text-underline-offset:2px}@media(hover:hover) and (pointer:fine){.cap small a:hover{color:var(--ink)}}

/* Exhibition head: monumental display title, calm sans attribution, triptych prints. */
.hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,min(38%,440px));gap:clamp(20px,3vw,48px);align-items:end}.hero.bare{grid-template-columns:1fr}
.hero>div{min-width:0}.hero h1{font:700 clamp(40px,6.2vw,86px)/.95 var(--display);letter-spacing:-.048em;text-wrap:balance;overflow-wrap:anywhere}
.hero .by{display:inline-flex;align-items:center;gap:6px;margin-bottom:14px;font:400 13.5px/1.25 var(--sans);color:var(--ink3)}.hero .by a{color:var(--ink);text-decoration:underline;text-decoration-color:var(--edge);text-underline-offset:3px}@media(hover:hover) and (pointer:fine){.hero .by a:hover{text-decoration-color:var(--ink)}}

/* Cosmos-style 2px-split triptych covers: 1 photo/video full-bleed, 2 items 50/50 split, 3+ items 60/40 asymmetrical triptych. */
.art,.prints{position:relative;display:grid;gap:2px;aspect-ratio:4/3;overflow:hidden;border-radius:var(--r);background:var(--paper);grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}
.art::after,.prints::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px var(--line);pointer-events:none;z-index:4;transition:box-shadow var(--t-quick) var(--ease)}
.art img,.art video,.prints img,.prints video{width:100%;height:100%;min-width:0;min-height:0;object-fit:cover;object-position:center;background:var(--raised);border-radius:0;box-shadow:none}
.cover-vid{position:relative;display:block;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;background:var(--raised)}
.cover-vid .vid-play{top:6px;right:6px;width:20px;height:20px}
.art.n1,.prints.n1{grid-template-columns:1fr;grid-template-rows:1fr}
.art.n2,.prints.n2{grid-template-columns:1fr 1fr;grid-template-rows:1fr}
.art.n3,.prints.n3{grid-template-columns:3fr 2fr;grid-template-rows:1fr 1fr}
.art.n3 .p0,.prints.n3 .p0{grid-row:1/3}

/* Editorial 4:3 visual shelves and collections grid. */
.chans{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(248px,100%),1fr));gap:34px 24px;align-items:start;margin-top:clamp(28px,3.8vw,44px)}
.shelves-sec{margin-top:clamp(28px,3.4vw,44px);padding-bottom:clamp(24px,3vw,36px);box-shadow:inset 0 -1px 0 var(--line)}
.shelves-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:18px}
.shelves-head h2{font:600 15px/1.2 var(--display);letter-spacing:-.018em;color:var(--ink);display:inline-flex;align-items:baseline;gap:8px}
.shelves-head small{font:400 12.5px/1 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3)}
.shelves-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(284px,100%),1fr));gap:28px 22px;align-items:start}
.cover-card{display:flex;flex-direction:column;gap:11px;min-width:0}
.cover-card .art.n0{display:grid;place-items:center;grid-template-columns:1fr;grid-template-rows:1fr;padding:0;border:0;border-radius:var(--r);background:var(--raised)}
.cover-card .art .empty-mark{display:grid;place-items:center;color:var(--ink3);opacity:.42;transition:opacity var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.cover-card:hover .art::after{box-shadow:inset 0 0 0 1px var(--ink2)}.cover-card:hover .art .empty-mark{opacity:.68}}
.cover-card .body{display:grid;gap:3px;min-width:0}
.cover-card .body-top{display:flex;align-items:baseline;justify-content:space-between;gap:10px;min-width:0}
.cover-card b{font:550 16px/1.24 var(--display);letter-spacing:-.02em;color:var(--ink);overflow-wrap:anywhere}
.cover-card .body-meta{font:400 12.5px/1.3 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3);white-space:nowrap;flex:none}
.cover-card .body-sub{font:400 13px/1.4 var(--sans);color:var(--ink3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cover-card .body-note{font:400 13.5px/1.42 var(--sans);color:var(--ink2);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.cover-card .kind-tag{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:999px;background:var(--pill);font:500 11px/1 var(--sans);color:var(--ink2);vertical-align:1px;margin-left:6px}
.none{margin-top:clamp(28px,4vw,48px);color:var(--ink2)}.none p{font-size:15px}
.older{display:flex;justify-content:center;margin-top:clamp(40px,5vw,64px)}

/* Profile Masthead: optional 16:5 cover banner, 64px avatar, understated handle, bio, link-in-bio pill row, Follow/Share actions, and 4 typeface voices. */
.pf-banner{position:relative;width:100%;max-height:280px;aspect-ratio:16/5;overflow:hidden;border-radius:var(--r);margin-bottom:clamp(18px,2.4vw,28px);background:var(--raised)}
.pf-banner::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px var(--line);pointer-events:none}
.pf-banner img{width:100%;height:100%;object-fit:cover;object-position:center}
.pf{display:flex;align-items:flex-start;justify-content:space-between;gap:clamp(18px,3vw,44px);padding-bottom:clamp(24px,3.2vw,38px);box-shadow:inset 0 -1px 0 var(--line)}.pf .who{display:flex;align-items:flex-start;gap:20px;flex:1;min-width:0;max-width:780px}.pf .who>div{min-width:0;flex:1}
.pf .avatar{flex:none;width:64px;height:64px;margin-top:4px;aspect-ratio:1;border-radius:50%;overflow:hidden;box-shadow:0 0 0 1px var(--line)}
.pf .avatar-photo{object-fit:cover;object-position:center;background:var(--raised)}
.pf h1{font:600 clamp(34px,4.8vw,62px)/.98 var(--display);letter-spacing:-.045em;overflow-wrap:anywhere}.pf .handle{display:block;margin-bottom:7px;font:400 13.5px/1.2 var(--sans);color:var(--ink3);letter-spacing:-.005em}
.pf-acts{display:flex;flex-wrap:wrap;align-items:center;gap:8px;flex:none;margin-top:6px}.pf-acts form{display:contents}.pf-acts .pill{height:36px;padding:0 16px;font-size:14px}
.share-pop{display:none;position:fixed;inset:0;z-index:85;padding:16px;background:color-mix(in srgb,var(--paper) 88%,transparent);place-items:center}
.share-pop:target{display:grid;animation:lb-in var(--t-gentle) var(--ease)}
.share-card{width:min(420px,100%);display:grid;gap:14px;padding:20px;border-radius:var(--r);background:var(--paper);box-shadow:var(--sh-3)}
.share-head{display:flex;align-items:center;justify-content:space-between;gap:12px}.share-head b{font:600 16px/1.2 var(--display);letter-spacing:-.02em}
.share-url{display:block;padding:11px 12px;border-radius:var(--r);background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);font:400 13px/1.4 var(--mono);color:var(--ink);overflow-wrap:anywhere;user-select:all}
.share-links{display:flex;flex-wrap:wrap;gap:8px}
.share-links .pill{height:34px;padding:0 13px;font-size:13px}
[data-font="diatype"] .pf h1{font-family:var(--display);font-weight:600;letter-spacing:-.045em}
[data-font="allo"] .pf h1{font-family:var(--sans);font-weight:500;letter-spacing:-.03em}
[data-font="allo"] .words{font-family:var(--sans);font-style:normal;font-size:clamp(18px,1.7vw,22px);line-height:1.42}
[data-font="allo"] .shelves-head h2,[data-font="allo"] .cover-card b,[data-font="allo"] .garden-group h2{font-family:var(--sans);font-weight:500}
[data-font="gramercy"] .pf h1{font-family:var(--argue);font-weight:400;letter-spacing:-.025em}
[data-font="gramercy"] .shelves-head h2,[data-font="gramercy"] .cover-card b,[data-font="gramercy"] .garden-group h2{font-family:var(--argue);font-weight:400}
[data-font="mono"] .pf h1{font-family:var(--mono);font-weight:500;letter-spacing:-.035em}
[data-font="mono"] .pf .handle{font-family:var(--mono);font-size:13px;letter-spacing:-.01em}
[data-font="mono"] .words{font-family:var(--mono);font-style:normal;font-size:clamp(15.5px,1.45vw,18px);line-height:1.5;letter-spacing:-.01em}
[data-font="mono"] .shelves-head h2,[data-font="mono"] .cover-card b,[data-font="mono"] .garden-group h2{font-family:var(--mono);font-weight:500}
.from{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:16px;font:400 13px/1.3 var(--sans);color:var(--ink3)}
.from>span{display:inline-flex;align-items:center;height:30px;padding:0 2px;font:400 13px/1 var(--sans);color:var(--ink3)}
.from a{display:inline-flex;align-items:center;gap:5px;height:30px;padding:0 12px;border-radius:999px;background:var(--pill);box-shadow:inset 0 0 0 1px var(--line);font:500 13px/1 var(--sans);color:var(--ink);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;transition:background-color var(--t-quick) var(--ease),box-shadow var(--t-quick) var(--ease)}
.from a::after{content:"↗";font:400 11.5px/1 var(--sans);color:var(--ink3)}
@media(hover:hover) and (pointer:fine){.from a:hover{background:var(--pill-hover);box-shadow:inset 0 0 0 1px var(--edge)}}
.shelf{margin-top:clamp(26px,3.4vw,44px)}.shelf ul{display:flex;flex-wrap:wrap;gap:0 clamp(18px,2.6vw,36px);margin-top:12px}
.shelf li{display:grid;justify-items:center;align-content:start;gap:3px;width:118px;padding:6px 0 12px;text-align:center}.keepsake-art{color:var(--ink);margin-bottom:6px}.keepsake-art .mk{fill:var(--mark)}
.shelf b{font:500 13px/1.25 var(--sans)}.shelf small{font:400 12px/1.4 var(--sans);color:var(--ink3);overflow-wrap:anywhere}.shelf span{font:400 12px/1.3 var(--sans);color:var(--ink2);overflow-wrap:anywhere}
.tabs{display:flex;flex-wrap:wrap;gap:4px;margin-top:clamp(22px,2.8vw,34px)}.tabs a{display:inline-flex;align-items:center;height:34px;padding:0 14px;border-radius:999px;font:500 14px/1 var(--sans);color:var(--ink2);transition:background-color var(--t-quick) var(--ease-swap),color var(--t-quick) var(--ease-swap)}.tabs a[aria-current]{background:var(--ink);color:var(--paper)}.tabs a[data-count]::after{content:attr(data-count);margin-left:6px;font:400 12.5px/1 var(--sans);font-variant-numeric:tabular-nums;opacity:.68}.tabs a[aria-current][data-count]::after{opacity:.78}@media(hover:hover) and (pointer:fine){.tabs a:hover{background:var(--pill);color:var(--ink)}.tabs a[aria-current]:hover{background:var(--ink);color:var(--paper)}}
.garden-index{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin-top:16px;max-width:100%}.garden-index .label{margin-right:4px}.garden-index a{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 11px;border-radius:999px;background:var(--pill);box-shadow:inset 0 0 0 1px var(--line);font:400 13px/1 var(--sans);color:var(--ink2);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;transition:background-color var(--t-quick) var(--ease),color var(--t-quick) var(--ease)}.garden-index a small{color:var(--ink3);font:400 12px/1 var(--sans);font-variant-numeric:tabular-nums}@media(hover:hover) and (pointer:fine){.garden-index a:hover{background:var(--pill-hover);color:var(--ink)}}
.tabs+.chans,.tabs+.grid,.tabs+.none,.garden-index+.chans{margin-top:clamp(20px,2.6vw,30px)}

/* One block: the thing large on the paper on the left, its words and facts on the right, as in the app. */
.bar{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:40px}.crumb{font:400 15px/1.3 var(--sans);color:var(--ink3);min-width:0;overflow-wrap:anywhere}.crumb a{color:var(--ink2)}@media(hover:hover) and (pointer:fine){.crumb a:hover{color:var(--ink)}}.crumb span{padding:0 .35em}
.step{display:flex;align-items:center;gap:4px;flex:none}.step .label{margin-right:8px;white-space:nowrap;font:400 13px/1 var(--sans);font-variant-numeric:tabular-nums}.step .pill{background:none}@media(hover:hover) and (pointer:fine){.step .pill:hover{background:var(--pill)}}
.one{display:grid;grid-template-columns:minmax(0,1fr) clamp(300px,27vw,380px);margin-top:18px}
.show{display:grid;place-items:center;padding:clamp(22px,4vw,60px) clamp(0px,3vw,48px) clamp(22px,4vw,60px) 0;min-height:min(70vh,760px)}.show img,.show video{max-width:100%;max-height:min(76vh,900px);width:auto;height:auto;box-shadow:0 0 0 1px var(--line)}
.show .text{max-width:38em;height:auto;padding:clamp(22px,3vw,40px);border-radius:var(--r);box-shadow:0 0 0 1px var(--line);font-size:clamp(17px,1.5vw,20px);line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
.show .text.k-decision{box-shadow:none;font:400 clamp(30px,3.4vw,52px)/1.05 var(--argue);letter-spacing:-.01em;text-wrap:balance}
.side{border-left:1px solid var(--line);padding:26px 0 40px 28px;min-width:0}.side h1{font:650 clamp(26px,2.3vw,32px)/1.1 var(--display);letter-spacing:-.03em;overflow-wrap:anywhere}
.side .why{margin-top:12px;font:italic 400 clamp(21px,1.8vw,24px)/1.3 var(--serif);text-wrap:pretty;overflow-wrap:anywhere}.side .body{margin-top:12px;font-size:14.5px;color:var(--ink2);white-space:pre-wrap;overflow-wrap:anywhere}
.rows{margin-top:22px;font-size:14px}.rows>div{display:flex;justify-content:space-between;gap:18px;padding:9px 0}.rows dt{color:var(--ink3);flex:none}.rows dd{text-align:right;min-width:0;overflow-wrap:anywhere}.rows a{text-decoration:underline;text-decoration-color:var(--edge);text-underline-offset:3px}@media(hover:hover) and (pointer:fine){.rows a:hover{text-decoration-color:var(--ink)}}
.pill.keep{background:var(--accent);color:var(--on-accent)}@media(hover:hover) and (pointer:fine){.pill.keep:hover{background:color-mix(in srgb,var(--accent) 86%,var(--ink))}}
.acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:20px}.acts form{display:contents}.acts form .pill{height:40px;padding:0 17px}.kept{margin-top:14px;font-size:14px;color:var(--ink2)}
.side h2{margin-top:30px;padding-bottom:9px;font:600 15px/1 var(--display);letter-spacing:-.01em;display:flex;gap:8px;align-items:baseline}.side h2 small{font:400 13px/1 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3)}
/* Connections are ruled rows: the room's name, and whose it is in grey. */
.conn{display:grid}.conn a{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:12px 0;font:500 15px/1.25 var(--sans);transition:color var(--t-quick) var(--ease)}@media(hover:hover) and (pointer:fine){.conn a:hover span{text-decoration:underline;text-underline-offset:3px}}
.conn small{font:400 13px/1.2 var(--sans);color:var(--ink3);flex:none}.quiet{margin-top:10px;font-size:13.5px;color:var(--ink3)}
.turn{display:grid;grid-template-columns:1fr 1fr;gap:clamp(12px,2vw,28px);margin-top:clamp(36px,5vw,64px)}
.turn a{display:flex;align-items:center;gap:16px;min-width:0;padding:clamp(14px,1.6vw,20px) 0}@media(hover:hover) and (pointer:fine){.turn a:hover b{text-decoration:underline;text-underline-offset:3px}}.turn a.next{flex-direction:row-reverse;text-align:right}
.turn .pic{width:clamp(64px,7vw,96px);flex:none}.turn .pic img,.turn .pic video{max-width:100%;max-height:100%}.turn .text{padding:6px;font-size:7px;line-height:1.3}.turn div:last-child{min-width:0}.turn .label{display:block;margin-bottom:6px}
.turn b{display:block;font:600 clamp(16px,1.4vw,19px)/1.2 var(--display);letter-spacing:-.02em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

.lost{min-height:62vh;display:grid;place-items:center;text-align:center;padding:24px 0 0}.lost .ghost{margin:0 auto 24px;color:var(--ink);overflow:visible}@media (prefers-reduced-motion:no-preference){.lost .sk-body{stroke-dasharray:1;stroke-dashoffset:1;animation:gh-draw var(--t-draw) var(--ease-draw) var(--hold-draw) forwards}}@keyframes gh-draw{to{stroke-dashoffset:0}}
.lost h1{font:700 clamp(40px,7.4vw,104px)/.95 var(--display);letter-spacing:-.05em;text-wrap:balance}.lost h1 em{font-family:var(--display);font-style:normal;color:var(--ink3);letter-spacing:-.04em}
.lost p{margin:clamp(18px,2.2vw,28px) auto 0;max-width:24em;font:400 clamp(17px,1.6vw,20px)/1.35 var(--sans);color:var(--ink3);text-wrap:balance}
.cta{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:30px}
.say{max-width:470px;margin-top:28px}.say p{margin:0 0 24px;color:var(--ink2);font-size:17px;line-height:1.5;text-wrap:pretty}.say p.bad{color:var(--ink)}.say p.bad:before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--bad);margin-right:9px;vertical-align:2px}
form{display:grid;gap:18px}label{display:grid;gap:7px;font-size:14px;color:var(--ink2)}input,select,textarea{font:400 16px/1.4 var(--sans);color:var(--ink);background:var(--paper);border:1px solid var(--edge);border-radius:var(--r);padding:11px 12px;width:100%}textarea{min-height:120px;resize:vertical}
input:focus,select:focus,textarea:focus{outline:2px solid var(--g-deep);outline-offset:1px}form .pill{justify-self:start;height:44px;padding:0 20px}

/* The footer is the website's: a hairline, the mark and the name with one line, short columns, and one row of small print. No panel. */
.foot{max-width:var(--page);margin:0 auto;padding:clamp(90px,11vw,160px) clamp(16px,4.4vw,64px) 28px}
.foot-main{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:32px clamp(32px,6vw,96px);padding-top:28px}
.foot-brand .brand{color:var(--ink)}.foot-note{max-width:24em;margin-top:12px;font-size:14.5px;line-height:1.45;color:var(--ink3)}
.foot-cols{display:grid;grid-template-columns:repeat(4,max-content);gap:12px clamp(28px,4vw,64px)}.foot-cols ul{list-style:none;display:grid;gap:6px;align-content:start}.foot-cols a{font-size:15px;letter-spacing:-.01em;color:var(--ink3);transition:color var(--t-quick) var(--ease)}@media(hover:hover) and (pointer:fine){.foot-cols a:hover{color:var(--ink)}}
.foot-end{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 24px;margin-top:40px;padding-top:14px;font-size:13px;color:var(--ink3)}

/* Standalone personal site chrome: quiet personal header and a single colophon line. */
.nav.nav-site{justify-content:space-between;box-shadow:inset 0 -1px 0 var(--line)}
.site-brand{color:var(--ink);font:500 16.5px/1 var(--display);letter-spacing:-.025em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.foot-quiet{padding-top:clamp(56px,7vw,96px)}
.colophon{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font:400 13px/1.4 var(--sans);color:var(--ink3);padding-top:18px;box-shadow:inset 0 1px 0 var(--line)}.colophon a{color:var(--ink3);transition:color var(--t-quick) var(--ease)}@media(hover:hover) and (pointer:fine){.colophon a:hover{color:var(--ink)}}

/* Public Garden: Stripe Press / Are.na editorial shelf for Evergreen + scannable ruled ledger for Growing & Seeds. */
.garden-sections{display:grid;gap:clamp(40px,5vw,64px);margin-top:clamp(28px,3.6vw,44px)}
.garden-group h2{font:500 15px/1.2 var(--display);letter-spacing:-.015em;color:var(--ink2);display:flex;align-items:baseline;gap:8px;margin-bottom:20px}
.garden-group h2 small{font:400 13px/1 var(--sans);color:var(--ink3);font-variant-numeric:tabular-nums}
.garden-group .grid{margin-top:0}
.gd-shelf{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(340px,100%),1fr));gap:20px;align-items:start}
.gd-card{display:flex;flex-direction:column;justify-content:space-between;gap:16px;padding:24px;border-radius:0;background:var(--card);box-shadow:0 0 0 1px var(--line);transition:box-shadow var(--t-quick) var(--ease);min-width:0}
@media(hover:hover) and (pointer:fine){.gd-card:hover{box-shadow:0 0 0 1px var(--ink3)}}
.gd-card-meta{display:flex;align-items:center;justify-content:space-between;gap:12px;font:400 12.5px/1 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3)}
.gd-stage{color:var(--ink2)}
.gd-media{position:relative;display:block;margin-top:2px}
.gd-card-img{display:block;width:100%;aspect-ratio:16/10;object-fit:cover;box-shadow:0 0 0 1px var(--line);margin-top:2px}
.gd-media .gd-card-img{margin-top:0}
.gd-card h3{font:500 clamp(20px,1.8vw,24px)/1.18 var(--display);letter-spacing:-.03em;color:var(--ink);text-wrap:balance}
.gd-card-body{margin-top:10px;font:400 15px/1.55 var(--sans);color:var(--ink2);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:5;overflow:hidden}
.gd-card-foot{padding-top:14px;box-shadow:inset 0 1px 0 var(--line);display:grid;gap:4px}
.gd-card-foot i{font-size:17px;line-height:1.35;color:var(--ink);overflow-wrap:anywhere}
.gd-ledger{display:grid;max-width:980px;box-shadow:inset 0 1px 0 var(--line)}
.gd-lrow{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:12px 28px;padding:18px 8px;box-shadow:inset 0 -1px 0 var(--line);transition:background-color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.gd-lrow:hover{background:var(--pill)}}
.gd-lrow-main{display:grid;gap:5px;min-width:0}
.gd-lrow-main b{font:500 17px/1.25 var(--display);letter-spacing:-.02em;color:var(--ink);overflow-wrap:anywhere}
.gd-lrow-main i{font-size:16.5px;line-height:1.35;color:var(--ink2);overflow-wrap:anywhere}
.gd-lrow-main p{font:400 14px/1.45 var(--sans);color:var(--ink3);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1;overflow:hidden}
.gd-lrow-meta{display:flex;align-items:center;gap:14px;font:400 12.5px/1 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3);white-space:nowrap}

/* Readable note page: open essay measure directly on paper, with subtle stage tag and intra-garden links. */
.show.show-note{place-items:start;min-height:0;padding:clamp(16px,2.4vw,32px) clamp(0px,3vw,48px) clamp(24px,4vw,56px) 0}
.note-essay{width:100%;max-width:38em}
.stage-tag{display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:999px;background:var(--pill);font:500 12.5px/1 var(--sans);color:var(--ink2);margin-bottom:14px}
.stage-tag.stage-evergreen{background:color-mix(in srgb,var(--accent) 13%,transparent);color:var(--g-deep)}
.note-title{font:700 clamp(28px,3.6vw,44px)/1.06 var(--display);letter-spacing:-.035em;text-wrap:balance;overflow-wrap:anywhere}
.note-why{margin-top:14px;font:italic 400 clamp(20px,1.9vw,24px)/1.35 var(--serif);color:var(--ink2);text-wrap:pretty;overflow-wrap:anywhere}
.note-body{margin-top:22px;display:grid;gap:14px;font:400 clamp(16.5px,1.35vw,18px)/1.65 var(--sans);color:var(--ink);text-wrap:pretty;overflow-wrap:anywhere}
.glink{color:var(--g-deep);text-decoration:underline;text-decoration-color:color-mix(in srgb,var(--g-deep) 40%,transparent);text-underline-offset:3px;transition:text-decoration-color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.glink:hover{text-decoration-color:var(--g-deep)}}
.glink-miss{color:var(--ink2)}

/* Published Board: monograph spatial canvas with pure-CSS scale controls, crisp typography, and zero scripts. */
.pub-view{display:inline-flex;gap:2px;padding:3px;border-radius:999px;background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);margin-top:clamp(18px,2.4vw,28px)}
.pub-view a{display:inline-flex;align-items:center;height:30px;padding:0 14px;border-radius:999px;font:500 13px/1 var(--sans);color:var(--ink2);transition:background-color var(--t-quick) var(--ease),color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.pub-view a:hover{color:var(--ink)}}
.pub-view a[aria-current]{background:var(--ink);color:var(--paper)}
@media(hover:hover) and (pointer:fine){.pub-view a[aria-current]:hover{color:var(--paper)}}
.pub-dock{position:sticky;bottom:max(16px,env(safe-area-inset-bottom));z-index:25;display:flex;justify-content:center;margin-top:34px;pointer-events:none}
.pub-dock-in{pointer-events:auto;display:inline-flex;align-items:center;gap:2px;padding:4px;border-radius:999px;background:var(--paper);box-shadow:var(--sh-3)}
.pub-dock-in a{display:inline-flex;align-items:center;height:32px;padding:0 15px;border-radius:999px;font:500 13px/1 var(--sans);color:var(--ink2);transition:background-color var(--t-quick) var(--ease),color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.pub-dock-in a:hover{background:var(--pill);color:var(--ink)}}
.pub-dock-in a[aria-current]{background:var(--ink);color:var(--paper)}
@media(hover:hover) and (pointer:fine){.pub-dock-in a[aria-current]:hover{background:var(--ink);color:var(--paper)}}

.pb-wrap{margin-top:clamp(22px,3vw,34px);display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0;max-width:100%}
.pbz-in{position:absolute;opacity:0;width:1px;height:1px;pointer-events:none}
.pb-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 18px;min-width:0}
.pb-bar-meta{font:400 13px/1.3 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3)}
.pbz-group{display:inline-flex;flex-wrap:wrap;align-items:center;gap:2px;padding:3px;border-radius:999px;background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);max-width:100%}
.pbz-group label{display:inline-flex;align-items:center;justify-content:center;height:26px;padding:0 10px;border-radius:999px;font:500 12.5px/1 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink2);cursor:pointer;gap:0;transition:background-color var(--t-quick) var(--ease),color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.pbz-group label:hover{color:var(--ink)}}
#pbz-fit:checked~.pb-bar label[for="pbz-fit"],#pbz-75:checked~.pb-bar label[for="pbz-75"],#pbz-100:checked~.pb-bar label[for="pbz-100"],#pbz-150:checked~.pb-bar label[for="pbz-150"],#pbz-200:checked~.pb-bar label[for="pbz-200"]{background:var(--ink);color:var(--paper)}
.pub-board{overflow:auto;max-width:100%;min-width:0;max-height:min(82vh,980px);border-radius:var(--r);background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);padding:clamp(14px,2.2vw,28px);-webkit-overflow-scrolling:touch}
.pub-board-hint{display:none;margin:8px 0 0;font:400 12.5px/1.4 var(--sans);color:var(--ink3)}
.pub-board-stage{position:relative;width:100%;min-width:min(680px,100%);max-width:var(--fit-w);margin:0 auto;container-type:inline-size;border-radius:var(--r);background:var(--paper);box-shadow:0 0 0 1px var(--line);overflow:hidden}
#pbz-75:checked~.pub-board .pub-board-stage{width:calc(var(--bw) * .75);max-width:none;min-width:calc(var(--bw) * .75)}
#pbz-100:checked~.pub-board .pub-board-stage{width:var(--bw);max-width:none;min-width:var(--bw)}
#pbz-150:checked~.pub-board .pub-board-stage{width:calc(var(--bw) * 1.5);max-width:none;min-width:calc(var(--bw) * 1.5)}
#pbz-200:checked~.pub-board .pub-board-stage{width:calc(var(--bw) * 2);max-width:none;min-width:calc(var(--bw) * 2)}
.pb-item{position:absolute;box-sizing:border-box}
.pb-ref{display:block;text-decoration:none;overflow:hidden}
.pb-ref img,.pb-ref video{display:block;width:100%;height:100%;object-fit:cover;box-shadow:0 0 0 1px var(--line);transition:box-shadow var(--t-quick) var(--ease)}
.pb-cap{position:absolute;left:0;right:0;bottom:0;padding:8px 10px;background:rgba(17,17,17,.82);color:#fff;display:grid;gap:2px;opacity:0;transition:opacity var(--t-quick) var(--ease);pointer-events:none}
.pb-cap b{font:500 12px/1.25 var(--sans);color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pb-cap span{font:400 12px/1.25 var(--sans);color:rgba(255,255,255,.86);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pb-card{width:100%;height:100%;box-sizing:border-box;overflow:hidden;border-radius:var(--r);padding:clamp(10px,1.5cqw,20px);display:flex;flex-direction:column;gap:6px;background:var(--card);box-shadow:0 0 0 1px var(--line);color:var(--ink);font:400 clamp(12px,1.25cqw,14.5px)/1.45 var(--sans);transition:box-shadow var(--t-quick) var(--ease)}
.pb-card b{font-weight:600;font-size:clamp(13px,1.35cqw,15.5px);line-height:1.25;overflow-wrap:break-word}
.pb-card span{color:var(--ink2);overflow:hidden;white-space:pre-wrap;overflow-wrap:break-word;word-break:normal}
.pb-card i{font:italic 400 clamp(12.5px,1.35cqw,16px)/1.3 var(--serif);color:var(--ink);margin-top:auto;padding-top:4px;overflow-wrap:break-word}
@media(hover:hover) and (pointer:fine){a.pb-ref:hover img,a.pb-ref:hover video,a.pb-ref:hover .pb-card{box-shadow:0 0 0 1px var(--ink2)}a.pb-ref:hover .pb-cap{opacity:1}}
.pb-text{font-family:var(--display);font-weight:500;line-height:1.18;letter-spacing:-.02em;color:var(--ink);white-space:pre-wrap;overflow-wrap:break-word;word-break:normal;hyphens:none;padding:12px 14px;background:var(--paper);box-shadow:0 0 0 1px var(--line);border-radius:var(--r)}
.pb-frame{border-radius:var(--r);background:color-mix(in srgb,var(--ink) 2.5%,var(--paper));box-shadow:inset 0 0 0 1px var(--line)}
.pb-frame-t{position:absolute;left:0;bottom:calc(100% + 5px);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:500 clamp(11px,1.05cqw,13px)/1.2 var(--sans);letter-spacing:-.005em;color:var(--ink3)}
.pub-board-phone{display:none}

/* Full-screen Exhibition Lightbox (pure-CSS :target, zero scripts) with sticky top bar. */
.lb{display:none;position:fixed;inset:0;z-index:80;background:var(--paper);padding:0;overflow-y:auto;overflow-x:clip;overscroll-behavior:contain}
.lb:target{display:grid;grid-template-rows:auto 1fr;align-content:start;animation:lb-in var(--t-gentle) var(--ease)}
@keyframes lb-in{from{opacity:0}}
.lb-top{position:sticky;top:0;z-index:10;width:100%;background:var(--paper);box-shadow:inset 0 -1px 0 var(--line);padding:max(12px,env(safe-area-inset-top)) clamp(14px,2.8vw,34px) 12px}
.lb-top-in{display:flex;align-items:center;justify-content:space-between;gap:12px;max-width:1360px;width:100%;margin:0 auto}
.lb-count{font:500 13px/1 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3)}
.lb-nav{display:flex;align-items:center;gap:6px}
.lb-main{max-width:1360px;width:100%;margin:0 auto;padding:clamp(18px,2.8vw,34px) clamp(14px,2.8vw,34px) clamp(28px,4vw,48px);display:grid;grid-template-columns:minmax(0,1.45fr) minmax(280px,380px);gap:clamp(22px,3.6vw,52px);align-items:center}
.lb-stage{display:grid;place-items:center;min-width:0}
.lb-stage img,.lb-stage video{max-width:100%;max-height:calc(100dvh - 140px);width:auto;height:auto;border-radius:var(--r);box-shadow:0 0 0 1px var(--line);background:var(--raised)}
.lb-stage .text{max-width:34em;padding:clamp(20px,3vw,36px);font-size:clamp(17px,1.5vw,21px);line-height:1.55}
.lb-info{display:grid;gap:14px;align-content:start;min-width:0;padding:12px 0}
.lb-info h2{font:650 clamp(24px,2.2vw,32px)/1.08 var(--display);letter-spacing:-.032em;overflow-wrap:anywhere}
.lb-why{font:italic 400 clamp(20px,1.8vw,25px)/1.34 var(--serif);color:var(--ink);text-wrap:pretty;overflow-wrap:anywhere}
.lb-body{font:400 14.5px/1.55 var(--sans);color:var(--ink2);white-space:pre-wrap;overflow-wrap:anywhere}
.lb-meta{font:400 13px/1.5 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3)}
.lb-meta a{text-decoration:underline;text-decoration-color:var(--edge);text-underline-offset:3px}@media(hover:hover) and (pointer:fine){.lb-meta a:hover{color:var(--ink);text-decoration-color:var(--ink)}}
.lb-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}

@media(max-width:900px){.one,.lb-main{grid-template-columns:minmax(0,1fr)}.lb-main{align-items:start;gap:20px;padding:16px 14px 36px}.lb-stage img,.lb-stage video{max-height:62dvh}.lb-info{padding:0}.show{padding:22px 0;min-height:0}.show.show-note{padding:16px 0 24px}.side{border-left:0;padding:22px 0 0}}
@media(max-width:820px){.foot-main{grid-template-columns:1fr}.foot-cols{grid-template-columns:repeat(2,minmax(0,max-content));gap:16px 28px}}
@media(max-width:640px){.pub-board-stage{min-width:640px}.pub-board-hint{display:block}.pub-board-auto .pub-board-desktop{display:none}.pub-board-auto .pub-board-phone{display:block}.pub-board-phone .pub-board-hint{margin:16px 0 0}.pub-board-phone .pub-board-hint a{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 18px;border-radius:999px;background:var(--pill);box-shadow:inset 0 0 0 1px var(--line);font:500 14px/1 var(--sans);color:var(--ink);transition:background-color var(--t-quick) var(--ease)}.pub-board-phone .pub-board-hint a:active{background:var(--pill-press)}.pub-board-phone .grid{margin-top:16px}.pb-bar{gap:8px}}
@media(max-width:620px){
main{padding:20px 14px 0}
.foot{padding:clamp(56px,10vw,90px) 14px 28px}
.nav{height:52px;padding:0 14px;gap:4px;flex-wrap:nowrap}
.brand{font-size:18px;gap:6px;flex:none}
.links{flex:none;gap:2px}
.links a{height:32px;padding:0 10px;font-size:13.5px}
.links .more{display:none}
.nav>.pill{margin-left:4px;height:32px;padding:0 12px;font-size:13px}
.top{padding-bottom:16px}.top.top-room{padding-bottom:18px}
.top h1,.hero h1,.pf h1{font-size:clamp(26px,7.5vw,36px);line-height:1.02;letter-spacing:-.04em}
.hero .by{margin-bottom:8px;font-size:13px}
.words{font-size:clamp(17px,4.6vw,20px);margin-top:10px}
.plain{font-size:15px;margin-top:10px}
.facts{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 0;margin-top:12px;font-size:13px;line-height:1.45}
.facts>div{display:inline-flex;align-items:baseline;gap:5px;min-width:0}
.facts>div+div:before{content:"·";padding:0 8px 0 6px;color:var(--edge)}
.facts .label{font-size:12.5px}.facts b{font-size:13px}
.pub-bar{margin-top:12px;gap:10px 14px;align-items:center}
.pub-bar .pub-view{justify-self:start}
.grid{columns:2;column-gap:12px;margin-top:18px}
.blk{margin-bottom:12px}.blk-text{margin-bottom:18px}.cap i{font-size:15.5px}
.chans{grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 12px;margin-top:18px}
.shelves-grid{grid-template-columns:1fr;gap:20px}
.gd-shelf{grid-template-columns:1fr}.gd-lrow{grid-template-columns:1fr;gap:8px;padding:16px 4px}
.hero{grid-template-columns:1fr}.hero .prints{width:100%}
.pf-banner{max-height:150px;aspect-ratio:16/5;margin-bottom:14px}
.pf{flex-direction:column;align-items:stretch;gap:14px;padding-bottom:18px}
.pf .who{align-items:flex-start;gap:14px;max-width:100%}
.pf .avatar{width:56px;height:56px;margin-top:2px}
.pf-acts{margin-top:0}
.from{margin-top:12px;gap:6px}.from a{height:32px;padding:0 11px;font-size:12.5px}
.tabs{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;gap:6px;margin-top:16px;padding-bottom:2px;max-width:100%}.tabs::-webkit-scrollbar{display:none}.tabs a{flex:none;white-space:nowrap;height:36px;padding:0 14px}
.garden-index{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;gap:6px;margin-top:12px;padding-bottom:2px;max-width:100%}.garden-index::-webkit-scrollbar{display:none}.garden-index .label,.garden-index a{flex:none;white-space:nowrap}.garden-index a{height:32px;padding:0 12px}
.tabs+.chans,.tabs+.grid,.tabs+.none,.garden-index+.chans{margin-top:16px}
.bar{flex-wrap:wrap}.step{margin-left:auto}.turn{grid-template-columns:1fr}
.pbz-group label{padding:0 8px;font-size:11.5px}}
@media(max-width:390px){
.nav{padding:0 12px;gap:2px}
.brand{font-size:17px;gap:5px}.brand .mark{width:20px;height:20px}
.links a{padding:0 8px;font-size:13px}
.nav>.pill{height:32px;padding:0 11px;font-size:12.5px}
.grid{column-gap:10px}.blk{margin-bottom:10px}
.chans{gap:18px 10px}.cover-card b{font-size:14.5px}.cover-card .body-meta{font-size:11.5px}.cover-card .body-top{gap:6px}
.foot-cols{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 20px}
.lb-top{padding:max(10px,env(safe-area-inset-top)) 14px 10px}
.lb-main{padding:14px 14px 32px;gap:16px}}
@media(pointer:coarse){.lb-nav .pill.round{width:44px;height:44px}}
/* These pages only fade and change colour, in the tokens above; nothing travels, so reduced motion has nothing to stop. */
@media print{.nav,.foot-main,.step,.turn,.pub-dock,.pb-bar,.lb,.lb-open,.why-veil,.share-pop{display:none}}
`;

export function page(s: Site, h: Head, inner: string): string {
  const abs = (p: string) => s.origin + p;
  const img = h.image ?? (s.card ? { src: '/og.png', w: 1200, h: 630, alt: 'Ghast. Collect what moves you.' } : undefined);
  const title = cut(h.title, 110), desc = cut(h.desc, 200);
  const there = (p: string) => s.home + p;
  const st = h.standalone;
  const cols = [
    `<ul><li><a href="/">Explore</a></li>${h.feed ? `<li><a href="${h.feed.base}.xml">RSS</a></li><li><a href="${h.feed.base}.json">JSON feed</a></li>` : ''}${h.foot ?? ''}</ul>`,
    ...(s.home ? [
      `<ul><li><a href="${there('/download/')}">Mac</a></li><li><a href="${there('/download/')}">Windows</a></li><li><a href="${there('/download/')}">Linux</a></li></ul>`,
      `<ul><li><a href="${there('/')}">About Ghast</a></li><li><a href="${there('/manifesto/')}">Manifesto</a></li><li><a href="${there('/changelog/')}">Changelog</a></li></ul>`,
      `<ul><li><a href="${there('/privacy/')}">Privacy</a></li><li><a href="${there('/terms/')}">Terms</a></li></ul>`,
    ] : []),
  ];
  const header = st ? (() => {
    const base = `/${enc(st.handle)}`, q = st.preview ? '?site=1' : '';
    return `<header class="nav nav-site">
  <a class="brand site-brand" href="${base}${q}">${esc(st.name)}</a>
</header>`;
  })() : `<header class="nav">
  <a class="brand" href="${s.home ? there('/') : '/'}" aria-label="Ghast, home">${mark(22)}<span>Ghast</span></a>
  <nav class="links" aria-label="Site">
    <a href="/"${h.here === 'explore' ? ' aria-current="page"' : ''}>Explore</a>${s.home ? `
    <a class="more" href="${there('/manifesto/')}">Manifesto</a>` : ''}
  </nav>
  ${s.app ? `<a class="pill ink" href="/app/${h.open ? `#${esc(h.open)}` : ''}">Open in Ghast</a>` : s.home ? `<a class="pill ink" href="${there('/download/')}">Download</a>` : '<span></span>'}
</header>`;
  const footer = st
    ? `<footer class="foot foot-quiet">\n  <p class="colophon"><a href="${s.home ? there('/') : '/'}">Tended with Ghast</a>${h.feed ? `<span aria-hidden="true">·</span><a href="${esc(h.feed.base)}.xml">RSS</a><span aria-hidden="true">·</span><a href="${esc(h.feed.base)}.json">JSON</a>` : ''}</p>\n</footer>`
    : `<footer class="foot">
  <div class="foot-main">
    <div class="foot-brand"><a class="brand" href="${s.home ? there('/') : '/'}" aria-label="Ghast, home">${mark(22)}<span>Ghast</span></a><p class="foot-note">Collected with Ghast. Free forever, private until published.</p></div>
    <nav class="foot-cols" aria-label="More">
      ${cols.join('\n      ')}
    </nav>
  </div>
  <p class="foot-end"><span>&copy; Ghast ${new Date().getUTCFullYear()}</span>${s.home ? `<a href="${there('/colophon/')}">How Ghast is made</a>` : ''}</p>
</footer>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${h.noindex || !h.path ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(abs(h.path))}">`}
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#fbfbf9" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0f0f0e" media="(prefers-color-scheme: dark)">
<meta property="og:type" content="${h.type ?? 'website'}">
<meta property="og:site_name" content="${esc(st ? st.name : 'Ghast')}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
${h.path ? `<meta property="og:url" content="${esc(abs(h.path))}">\n` : ''}${img ? `<meta property="og:image" content="${esc(abs(img.src))}">
${img.w && img.h ? `<meta property="og:image:width" content="${img.w}">\n<meta property="og:image:height" content="${img.h}">\n` : ''}<meta property="og:image:alt" content="${esc(cut(img.alt, 200))}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(abs(img.src))}">
<meta name="twitter:image:alt" content="${esc(cut(img.alt, 200))}">` : '<meta name="twitter:card" content="summary">'}
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
${h.feed ? `<link rel="alternate" type="application/rss+xml" title="${esc(h.feed.title)}" href="${esc(abs(h.feed.base))}.xml">
<link rel="alternate" type="application/feed+json" title="${esc(h.feed.title)}" href="${esc(abs(h.feed.base))}.json">\n` : ''}${s.icon ? '<link rel="icon" href="/favicon.svg" type="image/svg+xml">\n' : ''}<style>${s.fonts ? FONTS : ''}${CSS}${h.css ?? ''}</style>
</head>
<body>
<a class="skip" href="#main">Skip to the page</a>
${header}
<main id="main"${h.font ? ` data-font="${esc(h.font)}"` : ''}>
${inner}
</main>
${footer}
</body>
</html>`;
}

/** A block's picture, sequence, video, or words. Uncropped plates; sequences scroll horizontally with CSS snap. */
export const thumb = (b: Pick<PublicBlock, 'file' | 'title' | 'kind' | 'body' | 'link' | 'w' | 'h' | 'frames' | 'mediaType' | 'poster'>, lazy = true, most = 400, controls = false) => {
  if (b.frames && b.frames.length > 1) {
    const imgs = b.frames.slice(0, 12).map((f, i) => `<img src="/files/${esc(f)}" alt="${esc(b.title)}${i ? ` (${i + 1})` : ''}"${lazy && i > 0 ? ' loading="lazy" decoding="async"' : ''}>`).join('');
    return `<span class="pub-seq-badge">${b.frames.length} frames</span><span class="pub-seq">${imgs}</span>`;
  }
  if (b.file && b.mediaType?.startsWith('video/')) {
    const poster = b.poster ? ` poster="/files/${esc(b.poster)}"` : '';
    return `<video src="/files/${esc(b.file)}"${poster} muted loop playsinline autoplay${controls ? ' controls' : ''} preload="metadata" aria-label="${esc(b.title)}"></video>${PLAY_GLYPH}`;
  }
  const kindLabel = b.kind ? b.kind.charAt(0).toUpperCase() + b.kind.slice(1) : 'Note';
  return b.file
    ? `<img src="/files/${esc(b.file)}" alt="${esc(b.title)}"${b.w && b.h ? ` width="${b.w}" height="${b.h}"` : ''}${lazy ? ' loading="lazy" decoding="async"' : ''}>`
    : `<span class="text k-${esc(b.kind)}"><span class="label">${esc(kindLabel)}</span>${esc((b.body || b.link || b.title).slice(0, most))}</span>`;
};
const host = (link: string) => link.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
const outside = (link: string) => /^https?:\/\//i.test(link);
const STAGE_LABEL: Record<GrowthStage, string> = { seed: 'Seed', growing: 'Growing', evergreen: 'Evergreen' };
const withSiteQ = (href: string, preview?: boolean) => !preview ? href : href.includes('?') ? `${href}&site=1` : `${href}?site=1`;

const normRef = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
function resolveGardenTarget(label: string, targets: GardenRef[]): GardenRef | null {
  const k = normRef(label);
  if (!k) return null;
  return targets.find(t => t.id.toLowerCase() === k) ?? targets.find(t => normRef(t.title) === k) ?? null;
}
function linkifyInline(raw: string, ownerHandle: string, targets: GardenRef[], preview?: boolean): string {
  if (!raw) return '';
  return raw.split(/(\[\[[^\[\]\n]{1,120}\]\])/g).map(part => {
    const m = /^\[\[([^\[\]\n]{1,120})\]\]$/.exec(part);
    if (!m) return esc(part);
    const label = m[1].trim(), hit = resolveGardenTarget(label, targets);
    if (!hit) return `<span class="glink-miss">${esc(label)}</span>`;
    return `<a class="glink" href="${withSiteQ(blockPath({ handle: ownerHandle, slug: hit.slug }, hit.id), preview)}">${esc(label)}</a>`;
  }).join('');
}
function linkifyParagraphs(raw: string, ownerHandle: string, targets: GardenRef[], preview?: boolean): string {
  const paras = raw.trim().split(/\r?\n\s*\r?\n+/).filter(Boolean);
  if (!paras.length) return '';
  return paras.map(p => `<p>${linkifyInline(p, ownerHandle, targets, preview).replace(/\r?\n/g, '<br>')}</p>`).join('\n');
}

/**
 * A room's cover, as the app draws it (src/core/cover.ts): the flat colour its address falls to, so the same room
 * has the same colour in the app's People and here, with its latest pictures edge to edge.
 */
export const coverFor = (r: { handle: string; slug: string }) => coverOf({ seed: `${r.handle}/${r.slug}` });
/** A cover's colour, kept on the page for what reads it (the embed card's head); a cover with no picture is the mat, and the prints sit on the paper. */
export const coverAttr = (c: ReturnType<typeof coverOf>) => `style="${esc(`--cover:${c.fill}`)}"`;
export const prints = (files: string[], types?: Record<string, string>, posters?: Record<string, string>) => files.slice(0, 3).map((f, i) => {
  if (types?.[f]?.startsWith('video/')) {
    const poster = posters?.[f] ? ` poster="/files/${esc(posters[f])}"` : '';
    return `<span class="cover-vid p${i}"><video src="/files/${esc(f)}"${poster} muted loop playsinline autoplay preload="metadata" aria-hidden="true"></video>${PLAY_GLYPH}</span>`;
  }
  return `<img class="p${i}" src="/files/${esc(f)}" alt="" loading="lazy" decoding="async">`;
}).join('');
const firstImageCover = (r?: Pick<PublicRoom, 'covers' | 'coverTypes'>) => r?.covers.find(f => !r.coverTypes?.[f]?.startsWith('video/'));
const chan = (r: PublicRoom, withOwner: boolean, preview = false) => {
  const kind = r.what === 'project' ? '<span class="kind-tag">Garden</span>' : '';
  const note = r.note?.trim() ? `<span class="body-note">${esc(cut(r.note, 96))}</span>` : '';
  const n = Math.min(3, r.covers.length);
  return `<a class="cover-card" href="${withSiteQ(roomPath(r), preview)}"><span class="art shelf-cover n${n}" ${coverAttr(coverFor(r))} aria-hidden="true">${r.covers.length ? prints(r.covers, r.coverTypes) : `<span class="empty-mark">${mark(34)}</span>`}</span><span class="body"><span class="body-top"><b>${esc(r.title)}${kind}</b><span class="body-meta">${count(r.count, 'item')}</span></span>${withOwner ? `<span class="body-sub">${esc(r.name)}</span>` : ''}${note}</span></a>`;
};
export const empty = (text: string) => `<div class="none"><p>${text}</p></div>`;
// Lists come a page at a time; the link carries the marker for the next one.
const older = (next?: string, preview = false) => next ? `<p class="older"><a class="pill" href="?cursor=${esc(enc(next))}${preview ? '&site=1' : ''}">Older rooms</a></p>` : '';

export function explorePage(s: Site, rooms: PublicRoom[], next?: string, paged = false): string {
  const ogFile = firstImageCover(rooms[0]);
  return page(s, { title: 'Explore · Ghast', desc: 'Public collections and digital gardens curated with Ghast.', path: '/', here: 'explore', noindex: paged, image: ogFile ? { src: `/files/${ogFile}`, alt: `${rooms[0].title}, a collection by ${rooms[0].name}` } : undefined },
    `<div class="top"><h1>Explore</h1><p class="plain">Public collections and digital gardens. Everything else stays private.</p></div>
${rooms.length ? `<div class="chans">${rooms.map(r => chan(r, true)).join('\n')}</div>${older(next)}` : empty('No public collections yet.')}`);
}

const month = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' }); };
/**
 * Someone's page: their avatar, their name and handle, a line in their own words, where they are from, and the plain
 * facts. Those are their archive's if they chose to show them, and otherwise only what the public collections themselves
 * show. No count of followers is on it. Keepsakes are there only if their owner put them there.
 */
export function profilePage(s: Site, p: Profile, paged = false, kept?: KeptBlock[], garden?: GardenBlock[]): string {
  const path = `/${enc(p.handle)}`, cover = p.rooms.find(r => firstImageCover(r)), f = p.facts;
  const coverImg = firstImageCover(cover);
  const isSite = !!(p.siteMode || s.standalone), preview = !!s.sitePreview;
  const link = (href: string) => withSiteQ(href, preview);
  const fact = (k: string, v: string) => `<div><span class="label">${k}</span><b>${v}</b></div>`;
  // The archive's facts only if its owner chose to show them, and then as one quiet line. Otherwise the page keeps no score: its collections say what there is.
  const facts = f ? [fact('Items', f.kept.toLocaleString('en')), fact('Whys written', f.whys.toLocaleString('en')), fact('Collections', f.rooms.toLocaleString('en')), fact('Since', esc(month(f.since) || month(p.joined)))] : [];
  const allLinks = [...(p.links ?? []), ...(p.link ? [p.link] : [])].filter((u, i, a) => outside(u) && a.indexOf(u) === i).slice(0, 5);
  const from = [p.place ? `<span>${esc(p.place)}</span>` : '', ...allLinks.map(u => `<a href="${esc(u)}" rel="nofollow noopener me">${esc(cut(host(u), 36))}</a>`)].filter(Boolean).join('');
  const shelf = p.keepsakes?.length ? `<section class="shelf" aria-label="Keepsakes"><span class="label">Keepsakes</span><ul>${p.keepsakes.map(k => {
    const what = KEEPSAKES[k.kind as KeepsakeKind];
    return what ? `<li>${keepsakeSVG(k.kind as KeepsakeKind)}<b>${esc(what.name)}</b>${k.title ? `<span>${esc(cut(k.title, 60))}</span>` : ''}<small>${esc(day(k.at))}</small></li>` : '';
  }).join('')}</ul></section>` : '';
  const blocks = (kept ?? []).map(b => {
    const to = link(blockPath({ handle: p.handle, slug: b.slug }, b.id));
    return `<figure class="blk"><a class="pic" href="${to}"${b.file ? '' : ` aria-label="${esc(b.title)}"`}>${thumb(b)}</a><figcaption class="cap"><b><a href="${to}">${esc(b.title)}</a></b><small>${b.via ? `from <a href="${blockPath(b.via, b.via.id)}">@${esc(b.via.handle)}</a> · ` : ''}in ${esc(cut(b.room, 40))}</small></figcaption></figure>`;
  }).join('\n');
  const gardenMarkup = garden ? (() => {
    if (!garden.length) return empty('Nothing shared here yet.');
    const byAlpha = (a: GardenBlock, b: GardenBlock) => (a.title || a.kind).localeCompare(b.title || b.kind, 'en', { sensitivity: 'base' });
    const groups: [string, 'shelf' | 'ledger' | 'grid', GardenBlock[]][] = [
      ['Evergreen', 'shelf', garden.filter(b => b.stage === 'evergreen').sort(byAlpha)],
      ['Growing', 'ledger', garden.filter(b => b.stage === 'growing').sort(byAlpha)],
      ['Seeds', 'ledger', garden.filter(b => b.stage === 'seed').sort(byAlpha)],
      ['Items', 'grid', garden.filter(b => !b.stage).sort(byAlpha)],
    ];
    return `<div class="garden-sections">${groups.filter(([, , list]) => list.length).map(([heading, mode, list]) => {
      if (mode === 'shelf') {
        const cards = list.map(b => {
          const to = link(blockPath({ handle: p.handle, slug: b.slug }, b.id)), why = b.why.trim(), body = (b.body || '').trim();
          const media = b.file
            ? (b.mediaType?.startsWith('video/')
              ? `<span class="gd-media"><video class="gd-card-img" src="/files/${esc(b.file)}"${b.poster ? ` poster="/files/${esc(b.poster)}"` : ''} muted loop playsinline autoplay preload="metadata" aria-label="${esc(b.title || 'Untitled')}"></video>${PLAY_GLYPH}</span>`
              : `<img class="gd-card-img" src="/files/${esc(b.file)}" alt="${esc(b.title || 'Untitled')}" loading="lazy" decoding="async">`)
            : '';
          return `<a class="gd-card" href="${to}"><div><div class="gd-card-meta"><span class="gd-stage">${esc(heading)}</span><span>${esc(cut(b.room, 36))}</span></div>${media}<h3 style="margin-top:14px">${esc(b.title || 'Untitled')}</h3>${body ? `<p class="gd-card-body">${esc(cut(body, 220))}</p>` : ''}</div>${why ? `<div class="gd-card-foot"><i>${esc(cut(why, 180))}</i></div>` : ''}</a>`;
        }).join('\n');
        return `<section class="garden-group"><h2>${esc(heading)} <small>${list.length}</small></h2><div class="gd-shelf">${cards}</div></section>`;
      }
      if (mode === 'ledger') {
        const rows = list.map(b => {
          const to = link(blockPath({ handle: p.handle, slug: b.slug }, b.id)), why = b.why.trim(), body = (b.body || '').trim();
          return `<a class="gd-lrow" href="${to}"><div class="gd-lrow-main"><b>${esc(b.title || 'Untitled')}</b>${why ? `<i>${esc(cut(why, 180))}</i>` : ''}${body ? `<p>${esc(cut(body, 140))}</p>` : ''}</div><div class="gd-lrow-meta"><span>${esc(cut(b.room, 32))}</span></div></a>`;
        }).join('\n');
        return `<section class="garden-group"><h2>${esc(heading)} <small>${list.length}</small></h2><div class="gd-ledger">${rows}</div></section>`;
      }
      const grid = list.map(b => {
        const to = link(blockPath({ handle: p.handle, slug: b.slug }, b.id)), why = b.why.trim();
        const col = link(roomPath({ handle: p.handle, slug: b.slug }));
        const isMedia = !!(b.file || (b.frames && b.frames.length > 1));
        if (isMedia) {
          const veil = why || b.title.trim();
          return `<figure class="blk blk-media"><a class="pic" href="${to}" aria-label="${esc(b.title || 'Untitled')}">${thumb(b)}${veil ? `<span class="why-veil"><span>${esc(veil)}</span></span>` : ''}</a></figure>`;
        }
        return `<figure class="blk blk-text"><a class="pic" href="${to}" aria-label="${esc(b.title || 'Untitled')}">${thumb(b)}</a><figcaption class="cap"><b><a href="${to}">${esc(b.title || 'Untitled')}</a></b>${why ? `<i>${esc(cut(why, 180))}</i>` : ''}<small><a href="${col}">${esc(cut(b.room, 48))}</a></small></figcaption></figure>`;
      }).join('\n');
      return `<section class="garden-group"><h2>${esc(heading)} <small>${list.length}</small></h2><div class="grid">${grid}</div></section>`;
    }).join('\n')}</div>`;
  })() : '';
  const showingRooms = !kept && !garden;
  const pinnedSet = new Set(p.pinned ?? []);
  const pinnedRooms = showingRooms && pinnedSet.size ? p.rooms.filter(r => pinnedSet.has(r.slug)) : [];
  const otherRooms = pinnedRooms.length ? p.rooms.filter(r => !pinnedSet.has(r.slug)) : p.rooms;
  const shelvesMarkup = pinnedRooms.length
    ? `<section class="shelves-sec" aria-label="Pinned shelves"><div class="shelves-head"><h2>Shelves <small>${pinnedRooms.length}</small></h2></div><div class="shelves-grid">${pinnedRooms.map(r => chan(r, false, preview)).join('\n')}</div></section>`
    : '';
  const colCountAttr = p.roomCount > 0 ? ` data-count="${p.roomCount}"` : '';
  const tabs = `<nav class="tabs" aria-label="${esc(p.name)}"><a href="${esc(link(path))}"${showingRooms ? ' aria-current="page"' : ''}${colCountAttr}>Collections</a><a href="${esc(link(`${path}?show=garden`))}"${garden ? ' aria-current="page"' : ''}>Garden</a><a href="${esc(link(`${path}?show=kept`))}"${kept ? ' aria-current="page"' : ''} rel="nofollow">Saved</a></nav>`;
  const gardenIndex = showingRooms && p.rooms.length >= 2
    ? `<nav class="garden-index" aria-label="Collection index"><span class="label">Index</span>${[...p.rooms].sort((a, b) => a.title.localeCompare(b.title)).map(r => `<a href="${link(roomPath(r))}">${esc(cut(r.title, 36))}<small>${r.count}</small></a>`).join('')}</nav>`
    : '';
  const bodyContent = kept
    ? (kept.length ? `<div class="grid">${blocks}</div>` : empty('Nothing saved from anyone else is public here.'))
    : garden
      ? gardenMarkup
      : otherRooms.length ? `<div class="chans">${otherRooms.map(r => chan(r, false, preview)).join('\n')}</div>${older(p.next, preview)}` : pinnedRooms.length ? older(p.next, preview) : empty('No public collections yet.');
  const font: ProfileFont = p.font ?? 'diatype';
  const picHash = p.picture && /^[a-f0-9]{64}$/.test(p.picture) ? p.picture : '';
  const banHash = p.banner && /^[a-f0-9]{64}$/.test(p.banner) ? p.banner : '';
  const avatar = picHash
    ? `<img class="avatar avatar-photo" src="/files/${esc(picHash)}" width="112" height="112" alt="${esc(p.name)}’s picture" decoding="async">`
    : monogramAvatarSVG(p.name, p.handle, 112);
  const banner = banHash
    ? `<div class="pf-banner"><img src="/files/${esc(banHash)}" alt="" decoding="async"></div>`
    : '';
  const follow = followForm(s, p, kept ? `${path}?show=kept` : garden ? `${path}?show=garden` : path);
  const shareBtn = !isSite ? `<a class="pill pf-share" href="#share-profile">Share</a>` : '';
  const pfActs = follow || shareBtn ? `<div class="pf-acts">${follow}${shareBtn}</div>` : '';
  const shareModal = !isSite
    ? `<section class="share-pop" id="share-profile" aria-label="Share ${esc(p.name)}"><div class="share-card"><div class="share-head"><b>Share ${esc(p.name)}</b><a class="pill round" href="#_" aria-label="Close share dialog">${CLOSE_X}</a></div><code class="share-url" tabindex="0">${esc(s.origin + path)}</code><div class="share-links"><a class="pill" href="${esc(path)}/feed.xml">RSS feed</a><a class="pill" href="${esc(path)}/feed.json">JSON feed</a><a class="pill" href="${esc(path)}?site=1">Personal site view</a></div></div></section>`
    : '';
  return page(s, { title: isSite ? p.name : `${p.name} (@${p.handle}) · Ghast`, desc: p.bio || `${count(p.roomCount, 'public collection')} by ${p.name} on Ghast.`, path, type: 'profile', noindex: paged || !!kept, feed: { base: `${path}/feed`, title: isSite ? p.name : `${p.name} on Ghast` },
    image: banHash ? { src: `/files/${banHash}`, w: 1200, h: 380, alt: p.name } : coverImg ? { src: `/files/${coverImg}`, alt: `${cover!.title}, a collection by ${p.name}` } : undefined, open: `person/${p.handle}`, ...(p.work?.length ? { css: WORK_CSS } : {}), font,
    standalone: isSite ? { handle: p.handle, name: p.name, preview, here: garden ? 'garden' : showingRooms ? 'rooms' : undefined } : undefined },
    `<div class="top" data-font="${esc(font)}">${banner}<header class="pf" ${coverAttr(coverOf({ seed: `@${p.handle}` }))}><div class="who">${avatar}<div><span class="handle">@${esc(p.handle)}</span><h1>${esc(p.name)}</h1>${p.bio ? `<p class="words">${esc(p.bio)}</p>` : ''}${from ? `<p class="from">${from}</p>` : ''}</div></div>${pfActs}</header>
${facts.length ? `<div class="facts quietfacts">${facts.join('')}</div>` : ''}${shelf}</div>
${shelvesMarkup}
${showingRooms ? workSection(p.handle, p.work ?? []) : ''}
${tabs}${gardenIndex}
${bodyContent}${shareModal}`);
}

/** Follow, for someone signed in on the web who is looking at somebody else. One plain form: the page stays without scripts. */
const followForm = (s: Site, p: Profile, back: string) => !s.me || s.me.handle === p.handle ? '' : `<form method="post" action="/web/follow"><input type="hidden" name="csrf" value="${esc(s.me.csrf)}"><input type="hidden" name="handle" value="${esc(p.handle)}"><input type="hidden" name="on" value="${p.followed ? '0' : '1'}"><input type="hidden" name="back" value="${esc(back)}"><button class="pill${p.followed ? '' : ' ink'}">${p.followed ? 'Following' : 'Follow'}</button></form>`;

/** A room's cover across the top of its page, its name set large on it and its latest pictures laid to one side. */
export const hero = (r: { handle: string; slug: string }, words: string, files: string[]) => `<header class="hero${files.length ? '' : ' bare'}" ${coverAttr(coverFor(r))}><div>${words}</div>${files.length ? `<span class="prints n${Math.min(3, files.length)}" aria-hidden="true">${prints(files)}</span>` : ''}</header>`;

/** Pure-CSS Exhibition Lightbox dialogs (#lb-1 .. #lb-N) with sticky header, frame counter, stepping, italic note, and source link. */
function lightboxMarkup(list: PublicBlock[], blockHref?: (b: PublicBlock) => string | null): string {
  if (!list.length) return '';
  const total = list.length;
  return list.map((b, i) => {
    const n = i + 1;
    const prev = n > 1 ? `<a class="pill round" href="#lb-${n - 1}" aria-label="Previous">${ARROW('l')}</a>` : `<span class="pill round off" aria-hidden="true">${ARROW('l')}</span>`;
    const next = n < total ? `<a class="pill round" href="#lb-${n + 1}" aria-label="Next">${ARROW('r')}</a>` : `<span class="pill round off" aria-hidden="true">${ARROW('r')}</span>`;
    const why = b.why.trim(), text = (b.body || '').trim();
    const to = blockHref?.(b) ?? null;
    const kindLabel = b.kind ? b.kind.charAt(0).toUpperCase() + b.kind.slice(1) : '';
    const meta = [
      b.stage ? esc(STAGE_LABEL[b.stage]) : '',
      esc(day(b.madeAt)),
      esc(kindLabel),
      b.via ? `via <a href="${blockPath(b.via, b.via.id)}">@${esc(b.via.handle)}</a>` : '',
      b.connections ? `connected ${b.connections}×` : '',
    ].filter(Boolean).join(' · ');
    const media = thumb(b, true, 1200, true);
    const acts = [
      to ? `<a class="pill ink" href="${esc(to)}">View details</a>` : '',
      outside(b.link) ? `<a class="pill" href="${esc(b.link)}" rel="nofollow noopener noreferrer">${esc(cut(host(b.link), 28))} ↗</a>` : '',
      b.file ? `<a class="pill" href="/files/${esc(b.file)}">Full size</a>` : '',
    ].filter(Boolean).join('');
    return `<section class="lb" id="lb-${n}" aria-label="${esc(b.title || `Item ${n}`)}"><div class="lb-top"><div class="lb-top-in"><span class="lb-count">${n} / ${total}</span><div class="lb-nav">${prev}${next}<a class="pill round" href="#_" aria-label="Close lightbox">${CLOSE_X}</a></div></div></div><div class="lb-main"><div class="lb-stage">${media}</div><div class="lb-info"><h2>${esc(b.title || 'Untitled')}</h2>${why ? `<p class="lb-why">${esc(why)}</p>` : ''}${b.file && text ? `<p class="lb-body">${esc(cut(text, 600))}</p>` : ''}${meta ? `<p class="lb-meta">${meta}</p>` : ''}${acts ? `<div class="lb-acts">${acts}</div>` : ''}</div></div></section>`;
  }).join('\n');
}

/** Pure-HTML rendering of a shared project's Board arrangement with CSS scale controls, non-clipping typography, and Exhibition Lightbox triggers. */
function boardMarkup(board: Canvas, list: PublicBlock[], hrefOf: (b: PublicBlock, index: number) => string | null): string {
  const byId = new Map(list.map((b, idx) => [b.id, { b, idx }]));
  const items = board.items.filter(i => i.kind !== 'ref' || (!!i.ref && byId.has(i.ref)));
  const box = boardBounds(items);
  if (!box) return '';
  const pad = 56, x0 = box.x - pad, y0 = box.y - pad, bw = Math.max(360, box.w + pad * 2), bh = Math.max(260, box.h + pad * 2);
  const pct = (v: number, total: number) => `${((v / total) * 100).toFixed(3)}%`;
  const cells = [...items].sort((a, b) => a.z - b.z).map(it => {
    const basePos = `left:${pct(it.x - x0, bw)};top:${pct(it.y - y0, bh)};width:${pct(it.w, bw)};z-index:${it.z + (it.kind === 'frame' ? 0 : 100000)}`;
    if (it.kind === 'frame') {
      return `<div class="pb-item pb-frame" style="${basePos};height:${pct(it.h, bh)}">${it.title ? `<span class="pb-frame-t">${esc(it.title)}</span>` : ''}</div>`;
    }
    if (it.kind === 'text') {
      const px = pxOf(it.size), cqw = ((px / bw) * 100).toFixed(2);
      return `<div class="pb-item pb-text" style="${basePos};min-height:${pct(it.h, bh)};font-size:clamp(12px,${cqw}cqw,${px}px)">${esc(it.text ?? '')}</div>`;
    }
    const found = byId.get(it.ref!);
    if (!found) return '';
    const { b, idx } = found;
    const to = hrefOf(b, idx);
    const why = b.why.trim();
    const cap = b.title || why ? `<span class="pb-cap">${b.title ? `<b>${esc(cut(b.title, 48))}</b>` : ''}${why ? `<span>${esc(cut(why, 72))}</span>` : ''}</span>` : '';
    const face = b.file
      ? (b.mediaType?.startsWith('video/')
        ? `<video src="/files/${esc(b.file)}" autoplay muted loop playsinline preload="metadata" aria-label="${esc(b.title || 'Untitled')}"></video>${PLAY_GLYPH}${cap}`
        : `<img src="/files/${esc(b.file)}" alt="${esc(b.title || 'Untitled')}" loading="lazy" decoding="async">${cap}`)
      : `<div class="pb-card"><b>${esc(b.title || 'Untitled')}</b>${b.body ? `<span>${esc(cut(b.body, 220))}</span>` : b.link ? `<span>${esc(cut(host(b.link), 48))}</span>` : ''}${why ? `<i>${esc(cut(why, 160))}</i>` : ''}</div>`;
    const pos = `${basePos};height:${pct(it.h, bh)}`;
    return to
      ? `<a class="pb-item pb-ref" style="${pos}" href="${esc(to)}" title="${esc(b.title || 'Untitled')}">${face}</a>`
      : `<div class="pb-item pb-ref" style="${pos}" title="${esc(b.title || 'Untitled')}">${face}</div>`;
  }).join('\n');
  const fitW = Math.max(780, Math.min(1320, Math.round(bw * 1.15)));
  const natW = Math.round(bw);
  const pieces = items.filter(i => i.kind === 'ref').length;
  return `<div class="pb-wrap">
<input class="pbz-in" type="radio" name="pbz" id="pbz-fit" checked><input class="pbz-in" type="radio" name="pbz" id="pbz-75"><input class="pbz-in" type="radio" name="pbz" id="pbz-100"><input class="pbz-in" type="radio" name="pbz" id="pbz-150"><input class="pbz-in" type="radio" name="pbz" id="pbz-200">
<div class="pb-bar"><span class="pb-bar-meta">${count(pieces, 'piece')} arranged · Click any piece to inspect</span><div class="pbz-group" role="group" aria-label="Board zoom"><label for="pbz-fit">Fit</label><label for="pbz-75">75%</label><label for="pbz-100">100%</label><label for="pbz-150">150%</label><label for="pbz-200">200%</label></div></div>
<div class="pub-board"><div class="pub-board-stage" style="aspect-ratio:${natW}/${Math.round(bh)};--bw:${natW}px;--fit-w:${fitW}px">${cells}</div></div>
<p class="pub-board-hint">Scroll to explore the Board, use zoom above, or switch to Grid.</p>
</div>`;
}

export function roomPage(s: Site, r: PublicRoom, viewMode?: 'grid' | 'board' | boolean): string {
  const path = roomPath(r), list = r.blocks ?? [], cover = list.find(b => b.file && !b.mediaType?.startsWith('video/'));
  const isSite = !!s.standalone, preview = !!s.sitePreview;
  const link = (href: string) => withSiteQ(href, preview);
  const hasBoard = !!r.board?.items.length;
  const forceGrid = viewMode === true || viewMode === 'grid';
  const forceBoard = viewMode === 'board';
  const showBoard = hasBoard && !forceGrid;
  const whyCount = list.filter(b => b.why.trim()).length;
  const viewSwitch = hasBoard ? `<nav class="pub-view" aria-label="View"><a href="${link(path)}"${showBoard ? ' aria-current="page"' : ''}>Board</a><a href="${link(`${path}?view=grid`)}"${!showBoard ? ' aria-current="page"' : ''}>Grid</a></nav>` : '';
  const dock = hasBoard ? `<div class="pub-dock"><nav class="pub-dock-in" aria-label="Switch exhibition view"><a href="${link(path)}"${showBoard ? ' aria-current="page"' : ''}>Board</a><a href="${link(`${path}?view=grid`)}"${!showBoard ? ' aria-current="page"' : ''}>Grid</a></nav></div>` : '';
  const blocks = list.map((b, i) => {
    const to = link(blockPath(r, b.id)), why = b.why.trim();
    const isMedia = !!(b.file || (b.frames && b.frames.length > 1));
    if (isMedia) {
      const veil = why || b.title.trim();
      const label = b.title ? `Inspect ${b.title}` : `Inspect item ${i + 1}`;
      return `<figure class="blk blk-media" id="${esc(b.id)}"><a class="pic" href="#lb-${i + 1}" aria-label="${esc(label)}">${thumb(b)}${veil ? `<span class="why-veil"><span>${esc(veil)}</span></span>` : ''}</a></figure>`;
    }
    const small = [b.stage ? esc(STAGE_LABEL[b.stage]) : '', esc(day(b.madeAt)), b.via ? `via <a href="${blockPath(b.via, b.via.id)}">@${esc(b.via.handle)}</a>` : '', b.connections ? `connected ${b.connections}×` : ''].filter(Boolean).join(' · ');
    return `<figure class="blk blk-text" id="${esc(b.id)}"><a class="pic" href="${to}" aria-label="${esc(b.title || 'Untitled')}">${thumb(b)}</a><a class="lb-open" href="#lb-${i + 1}" aria-label="Inspect ${esc(b.title || 'item')}">${EXPAND}</a><figcaption class="cap"><b><a href="${to}">${esc(b.title)}</a></b>${why ? `<i>${esc(why)}</i>` : ''}${small ? `<small>${small}</small>` : ''}</figcaption></figure>`;
  }).join('\n');
  const gridHtml = list.length ? `<div class="grid">${blocks}</div>` : empty('Nothing in this collection yet.');
  const boardHtml = showBoard ? boardMarkup(r.board!, list, (_b, idx) => `#lb-${idx + 1}`) : '';
  const lightboxes = lightboxMarkup(list, b => link(blockPath(r, b.id)));
  const body = showBoard
    ? (forceBoard ? boardHtml : `<div class="pub-board-auto"><div class="pub-board-desktop">${boardHtml}</div><div class="pub-board-phone"><p class="pub-board-hint"><a href="${link(`${path}?view=board`)}">View arranged Board</a></p>${gridHtml}</div></div>`)
    : gridHtml;
  return page(s, { title: isSite ? `${r.title} · ${r.name}` : `${r.title} · ${r.name} · Ghast`, desc: r.note || `${count(r.count, 'item')} curated by ${r.name} on Ghast.`, path, feed: { base: `${path}/feed`, title: `${r.title} · ${r.name}` },
    image: cover ? { src: `/files/${cover.file}`, w: cover.w, h: cover.h, alt: cover.title || r.title } : undefined,
    foot: `<li><a href="/report${path}" rel="nofollow">Report</a></li>`, open: `room/${r.handle}/${r.slug}`,
    standalone: isSite ? { handle: r.handle, name: r.name, preview, here: 'rooms' } : undefined },
    `<div class="top top-room">${hero(r, `<span class="by"><a href="${link(`/${enc(r.handle)}`)}">${esc(r.name)}</a> · ${r.what === 'project' ? 'garden' : 'collection'}</span><h1>${esc(r.title)}</h1>`, [])}${r.note ? `<p class="words">${esc(r.note)}</p>` : ''}
<div class="pub-bar"><div class="facts"><div><span class="label">By</span><b><a href="${link(`/${enc(r.handle)}`)}">${esc(r.name)}</a> <small>@${esc(r.handle)}</small></b></div><div><span class="label">Items</span><b>${r.count}</b></div>${whyCount ? `<div><span class="label">Notes</span><b>${whyCount}</b></div>` : ''}<div><span class="label">Updated</span><b>${esc(day(r.updatedAt))}</b></div></div>${viewSwitch}</div></div>
${body}${dock}${lightboxes}`);
}

/**
 * Drop-in room embed for Cargo, Framer, Webflow, or personal sites: zero scripts, may be framed anywhere,
 * showing the room's title, owner, and a compact visual grid of its latest blocks linking back to the room.
 */
export function roomEmbedPage(s: Site, r: PublicRoom): string {
  const path = roomPath(r), roomUrl = s.origin + path, list = (r.blocks ?? []).slice(0, 6);
  const cells = list.map(b => {
    const to = s.origin + blockPath(r, b.id), title = b.title || b.kind;
    const media = b.file
      ? (b.mediaType?.startsWith('video/')
        ? `<video src="/files/${esc(b.file)}" muted loop playsinline autoplay preload="metadata" aria-label="${esc(title)}"></video>`
        : `<img src="/files/${esc(b.file)}" alt="${esc(title)}"${b.w && b.h ? ` width="${b.w}" height="${b.h}"` : ''} loading="lazy" decoding="async">`)
      : `<span class="em-txt"><span class="em-k">${esc(b.kind)}</span>${esc(cut(b.body || b.why || b.title, 110))}</span>`;
    return `<a class="em-blk" href="${esc(to)}" target="_blank" rel="noopener"><span class="em-pic">${media}</span><span class="em-t">${esc(cut(title, 44))}</span></a>`;
  }).join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(r.title)} · ${esc(r.name)}</title><style>
:root{color-scheme:light dark;--paper:#fbfbf9;--card:#fff;--ink:#121212;--ink2:color-mix(in srgb,var(--ink) 70%,transparent);--ink3:color-mix(in srgb,var(--ink) 60%,transparent);--line:color-mix(in srgb,var(--ink) 10%,transparent);--pill:color-mix(in srgb,var(--ink) 6%,transparent);--pill-hover:color-mix(in srgb,var(--ink) 11%,transparent);--serif:"Iowan Old Style",Georgia,serif;--t-quick:120ms;--ease:cubic-bezier(.2,.8,.2,1);--r:10px}
@media(prefers-color-scheme:dark){:root{--paper:#0f0f0e;--card:#181817;--ink:#ededea;--ink3:color-mix(in srgb,var(--ink) 56%,transparent)}}
*{box-sizing:border-box;margin:0;padding:0}body{background:transparent;color:var(--ink);font:400 14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}img,video{display:block}
.em-card{display:grid;grid-template-rows:auto 1fr auto;gap:14px;min-height:100vh;padding:16px;border-radius:10px;background:var(--paper);box-shadow:0 0 0 1px var(--line)}
.em-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.em-head b{display:block;font:650 18px/1.15 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:-.025em;overflow-wrap:anywhere}
.em-head small{display:block;margin-top:3px;font:400 12.5px/1.3 system-ui,sans-serif;color:var(--ink3)}
.em-go{flex:none;display:inline-flex;align-items:center;height:30px;padding:0 12px;border-radius:999px;background:var(--pill);font:500 12.5px/1 system-ui,sans-serif;color:var(--ink);transition:background-color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.em-go:hover{background:var(--pill-hover)}}
.em-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;align-content:start}
.em-blk{display:grid;gap:6px;min-width:0}
.em-pic{position:relative;display:block;aspect-ratio:4/3;min-width:0}
.em-pic img,.em-pic video{position:absolute;left:0;bottom:0;max-width:100%;max-height:100%;width:auto;height:auto;box-shadow:0 0 0 1px var(--line);transition:box-shadow var(--t-quick) var(--ease)}
.em-txt{position:absolute;inset:0;display:block;padding:10px;border-radius:var(--r);background:var(--card);box-shadow:0 0 0 1px var(--line);font-size:12px;line-height:1.38;color:var(--ink);overflow:hidden;transition:box-shadow var(--t-quick) var(--ease)}
.em-k{display:block;margin-bottom:4px;font-size:11px;color:var(--ink3)}
@media(hover:hover) and (pointer:fine){.em-blk:hover .em-pic img,.em-blk:hover .em-pic video,.em-blk:hover .em-txt{box-shadow:0 0 0 1px var(--ink3)}}
.em-t{font:500 12px/1.3 system-ui,sans-serif;color:var(--ink2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.em-empty{font:400 13px/1.4 system-ui,sans-serif;color:var(--ink3)}
.em-foot{display:flex;justify-content:space-between;align-items:center;font:400 12px/1.3 system-ui,sans-serif;color:var(--ink3)}
@media(max-width:420px){.em-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style></head><body><section class="em-card"><header class="em-head"><div><b><a href="${esc(roomUrl)}" target="_blank" rel="noopener">${esc(cut(r.title, 70))}</a></b><small>${esc(r.name)} · @${esc(r.handle)} · ${count(r.count, 'block')}</small></div><a class="em-go" href="${esc(roomUrl)}" target="_blank" rel="noopener">Open collection</a></header>
${list.length ? `<div class="em-grid">${cells}</div>` : '<p class="em-empty">Nothing in this collection yet.</p>'}
<footer class="em-foot"><a href="${esc(roomUrl)}" target="_blank" rel="noopener">Tended with Ghast</a></footer></section></body></html>`;
}

/**
 * A room or project shared by a link: the same blocks, read-only, at an address nobody could guess. It is in no list
 * and no feed, tells search engines to stay away, and links to nothing that would give the address to another site.
 */
export function linkPage(s: Site, r: PublicRoom, token: string, viewMode?: 'grid' | 'board' | boolean): string {
  const list = r.blocks ?? [];
  const hasBoard = !!r.board?.items.length;
  const forceGrid = viewMode === true || viewMode === 'grid';
  const forceBoard = viewMode === 'board';
  const showBoard = hasBoard && !forceGrid;
  const base = `/s/${enc(token)}`;
  const whyCount = list.filter(b => b.why.trim()).length;
  const viewSwitch = hasBoard ? `<nav class="pub-view" aria-label="View"><a href="${base}"${showBoard ? ' aria-current="page"' : ''}>Board</a><a href="${base}?view=grid"${!showBoard ? ' aria-current="page"' : ''}>Grid</a></nav>` : '';
  const dock = hasBoard ? `<div class="pub-dock"><nav class="pub-dock-in" aria-label="Switch exhibition view"><a href="${base}"${showBoard ? ' aria-current="page"' : ''}>Board</a><a href="${base}?view=grid"${!showBoard ? ' aria-current="page"' : ''}>Grid</a></nav></div>` : '';
  const blocks = list.map((b, i) => {
    const why = b.why.trim();
    const isMedia = !!(b.file || (b.frames && b.frames.length > 1));
    if (isMedia) {
      const veil = why || b.title.trim();
      const label = b.title ? `Inspect ${b.title}` : `Inspect item ${i + 1}`;
      return `<figure class="blk blk-media" id="${esc(b.id)}"><a class="pic" href="#lb-${i + 1}" aria-label="${esc(label)}">${thumb(b)}${veil ? `<span class="why-veil"><span>${esc(veil)}</span></span>` : ''}</a></figure>`;
    }
    const small = [esc(day(b.madeAt)), esc(b.project), outside(b.link) ? `<a href="${esc(b.link)}" rel="nofollow noopener noreferrer">${esc(cut(host(b.link), 34))}</a>` : ''].filter(Boolean).join(' · ');
    return `<figure class="blk blk-text" id="${esc(b.id)}"><span class="pic">${thumb(b)}</span><a class="lb-open" href="#lb-${i + 1}" aria-label="Inspect ${esc(b.title || 'item')}">${EXPAND}</a><figcaption class="cap"><b>${esc(b.title)}</b>${why ? `<i>${esc(why)}</i>` : ''}${small ? `<small>${small}</small>` : ''}</figcaption></figure>`;
  }).join('\n');
  const gridHtml = list.length ? `<div class="grid">${blocks}</div>` : empty(r.what === 'project' ? 'Nothing in this garden yet.' : 'Nothing in this collection yet.');
  const boardHtml = showBoard ? boardMarkup(r.board!, list, (_b, idx) => `#lb-${idx + 1}`) : '';
  const lightboxes = lightboxMarkup(list);
  const body = showBoard
    ? (forceBoard ? boardHtml : `<div class="pub-board-auto"><div class="pub-board-desktop">${boardHtml}</div><div class="pub-board-phone"><p class="pub-board-hint"><a href="${base}?view=board">View arranged Board</a></p>${gridHtml}</div></div>`)
    : gridHtml;
  return page(s, { title: `${r.title} · ${r.name} · Ghast`, desc: `Shared with you by ${r.name}.`, noindex: true,
    foot: `<li><a href="/report/s/${esc(enc(token))}" rel="nofollow">Report</a></li>` },
    `<div class="top top-room">${hero(r, `<span class="by">${esc(r.name)} · shared by link, not public</span><h1>${esc(r.title)}</h1>`, [])}${r.note ? `<p class="words">${esc(r.note)}</p>` : ''}
<div class="pub-bar"><div class="facts"><div><span class="label">By</span><b>${esc(r.name)} <small>@${esc(r.handle)}</small></b></div><div><span class="label">Items</span><b>${r.count}</b></div>${whyCount ? `<div><span class="label">Notes</span><b>${whyCount}</b></div>` : ''}<div><span class="label">Updated</span><b>${esc(day(r.updatedAt))}</b></div><div><span class="label">Who can see this</span><b>Anyone with the link</b></div></div>${viewSwitch}</div></div>
${body}${dock}${lightboxes}`);
}

/** One block on its own page: the thing large, its facts and the owner's note beside it, and the way on through the collection. */
export function blockPage(s: Site, v: BlockView, kept = false): string {
  const { room: r, block: b } = v, path = blockPath(r, b.id), why = b.why.trim(), text = (b.body || '').trim();
  const isSite = !!s.standalone, preview = !!s.sitePreview, isNote = b.kind === 'note' && !b.file;
  const link = (href: string) => withSiteQ(href, preview);
  const targets = v.mentions ?? [];
  const row = (k: string, val: string) => val ? `<div><dt>${k}</dt><dd>${val}</dd></div>` : '';
  const step = (n: BlockView['prev'], d: 'l' | 'r') => n ? `<a class="pill round" href="${link(blockPath(r, n.id))}" rel="${d === 'l' ? 'prev' : 'next'}" aria-label="${d === 'l' ? 'Previous' : 'Next'}: ${esc(n.title)}">${ARROW(d)}</a>` : `<span class="pill round off">${ARROW(d)}</span>`;
  // Keep, for someone signed in on the web: a copy in their own archive, marked with where it came from. Not offered on one's own block.
  const keep = s.me && s.me.handle !== r.handle ? `<form method="post" action="/web/keep"><input type="hidden" name="csrf" value="${esc(s.me.csrf)}"><input type="hidden" name="handle" value="${esc(r.handle)}"><input type="hidden" name="slug" value="${esc(r.slug)}"><input type="hidden" name="block" value="${esc(b.id)}"><input type="hidden" name="back" value="${esc(path)}"><button class="pill keep">Keep</button></form>` : '';
  const turn = (n: BlockView['prev'], d: 'l' | 'r') => n ? `<a class="${d === 'l' ? 'prev' : 'next'}" href="${link(blockPath(r, n.id))}"><div class="pic">${thumb({ ...n, link: '' }, true, 60)}</div><div><span class="label">${d === 'l' ? 'Previous' : 'Next'}</span><b>${esc(n.title || 'Untitled')}</b></div></a>` : '<span></span>';
  const stageRow = b.stage ? row('Stage', esc(STAGE_LABEL[b.stage])) : '';
  const mentionsSection = v.mentions?.length
    ? `<h2>Mentions <small>${v.mentions.length}</small></h2><div class="conn">${v.mentions.map(m => `<a href="${link(blockPath({ handle: r.handle, slug: m.slug }, m.id))}"><span>${esc(m.title || 'Untitled')}</span><small>${esc(cut(m.room, 28))}</small></a>`).join('')}</div>`
    : '';
  const backlinksSection = v.backlinks?.length
    ? `<h2>Cited by <small>${v.backlinks.length}</small></h2><div class="conn">${v.backlinks.map(m => `<a href="${link(blockPath({ handle: r.handle, slug: m.slug }, m.id))}"><span>${esc(m.title || 'Untitled')}</span><small>${esc(cut(m.room, 28))}</small></a>`).join('')}</div>`
    : '';
  const isVideo = !!(b.file && b.mediaType?.startsWith('video/'));
  const mainShow = isNote
    ? `<div class="show show-note"><div class="note-essay">${b.stage ? `<span class="stage-tag stage-${esc(b.stage)}">${esc(STAGE_LABEL[b.stage])}</span>` : ''}<h1 class="note-title">${esc(b.title || 'Untitled')}</h1>${why ? `<p class="note-why">${linkifyInline(why, r.handle, targets, preview)}</p>` : ''}${text || b.link ? `<div class="note-body">${linkifyParagraphs(text || b.link, r.handle, targets, preview)}</div>` : ''}</div></div>`
    : `<div class="show">${b.file ? (isVideo ? thumb(b, false, 400, true) : `<a href="/files/${esc(b.file)}">${thumb(b, false)}</a>`) : `<div class="text k-${esc(b.kind)}"><span class="label">${esc(b.kind)}</span>${targets.length ? linkifyInline(text || b.link || b.title, r.handle, targets, preview) : esc(text || b.link || b.title)}</div>`}</div>`;
  const sideHead = isNote
    ? ''
    : `<h1>${esc(b.title || 'Untitled')}</h1>${why ? `<p class="why">${targets.length ? linkifyInline(why, r.handle, targets, preview) : esc(why)}</p>` : ''}${b.file && text ? `<p class="body">${targets.length ? linkifyInline(cut(text, 1200), r.handle, targets, preview) : esc(cut(text, 1200))}</p>` : ''}`;
  return page(s, { title: `${b.title || 'Item'} · ${r.title} · ${r.name}`, desc: why || cut(text, 200) || `In ${r.title}, collected by ${r.name} on Ghast.`, path, type: 'article',
    image: b.file && !isVideo ? { src: `/files/${b.file}`, w: b.w, h: b.h, alt: b.title || r.title } : undefined,
    foot: `<li><a href="/report${roomPath(r)}" rel="nofollow">Report</a></li>`, open: `room/${r.handle}/${r.slug}`,
    standalone: isSite ? { handle: r.handle, name: r.name, preview } : undefined },
    `<div class="bar"><p class="crumb"><a href="${link(`/${enc(r.handle)}`)}">${esc(r.name)}</a><span>/</span><a href="${link(roomPath(r))}#${esc(enc(b.id))}">${esc(r.title)}</a></p>
<div class="step"><span class="label">${v.index} of ${v.total}</span>${step(v.prev, 'l')}${step(v.next, 'r')}</div></div>
<article class="one">${mainShow}
<div class="side">${sideHead}
<dl class="rows">${stageRow}${row('Added', esc(day(b.madeAt)))}${row('Kind', esc(b.kind.charAt(0).toUpperCase() + b.kind.slice(1)))}${row('Project', esc(b.project))}${row('Kept by', `<a href="${link(`/${enc(r.handle)}`)}">${esc(r.name)}</a>`)}${b.via ? row('First kept by', `<a href="${blockPath(b.via, b.via.id)}">@${esc(b.via.handle)}</a>`) : ''}${outside(b.link) ? row('Source', `<a href="${esc(b.link)}" rel="nofollow noopener">${esc(cut(host(b.link), 34))}</a>`) : ''}</dl>
${outside(b.link) || b.file || keep ? `<div class="acts">${keep}${outside(b.link) ? `<a class="pill" href="${esc(b.link)}" rel="nofollow noopener">Open source ↗</a>` : ''}${b.file ? `<a class="pill" href="/files/${esc(b.file)}">Full size</a>` : ''}</div>` : ''}${kept && s.me ? '<p class="kept" role="status">Kept in your Inbox. It is in Ghast wherever you are signed in.</p>' : ''}
${mentionsSection}${backlinksSection}
<h2>Connections <small>${v.rooms.length + 1}</small></h2>
<div class="conn"><a href="${link(roomPath(r))}"><span>${esc(r.title)}</span><small>${esc(r.name)}</small></a>${v.rooms.map(c => `<a href="${blockPath(c, c.id)}"><span>${esc(c.title)}</span><small>${esc(c.name)}</small></a>`).join('')}</div>
${v.rooms.length ? '' : '<p class="quiet">Nobody else has connected this to a collection of their own yet.</p>'}</div></article>
<nav class="turn" aria-label="More in this collection">${turn(v.prev, 'l')}${turn(v.next, 'r')}</nav>`);
}

const lost = (s: Site, title: string, head: string, text: string) => page(s, { title: `${title} · Ghast`, desc: text, noindex: true },
  `<section class="lost"><div>${SLEEPY}<h1>${head}</h1><p>${esc(text)}</p><div class="cta"><a class="pill ink big" href="/">Explore public rooms</a>${s.home ? `<a class="pill big" href="${s.home}/">About Ghast</a>` : ''}</div></div></section>`);
/** 404: nothing was ever here, as far as anyone may know. */
export const notFoundPage = (s: Site) => lost(s, 'Nothing here', 'Nothing kept here. <em>Yet.</em>', 'There is no public room at this address. It may be private, or it may never have existed.');
/** 410: something was public here and no longer is. It doesn't say whether its owner or Ghast took it down. */
export const gonePage = (s: Site) => lost(s, 'No longer public', 'This was public. <em>It isn’t now.</em>', 'What was at this address has been made private or removed, and it is not coming back here.');

const narrow = (s: Site, title: string, crumb: string, inner: string) => page(s, { title: `${title} · Ghast`, desc: title, noindex: true }, `<div class="top"><h1>${crumb}</h1></div><div class="say">${inner}</div>`);
/** A page that only says something: an address confirmed, a link expired, a report received. */
export const messagePage = (s: Site, title: string, text: string) => narrow(s, title, esc(title), `<p>${esc(text)}</p>`);

/** Where the link in a password email lands. The token rides in a hidden field; the page is never cached. */
export const resetPage = (s: Site, token: string, error = '') => narrow(s, 'New password', 'New password',
  `${error ? `<p class="bad">${esc(error)}</p>` : '<p>Choose a new password. Every device signed in to your account will be signed out.</p>'}
<form method="post" action="/reset"><input type="hidden" name="token" value="${esc(token)}">
<label>New password<input type="password" name="password" minlength="8" maxlength="200" autocomplete="new-password" required autofocus></label>
<button class="pill ink">Change password</button></form>`);

const REASON: Record<string, string> = { spam: 'Spam or advertising', harassment: 'Harassment or hate', copyright: 'Someone else’s work, used without permission', sexual: 'Sexual content', violence: 'Violence or threats', illegal: 'Something illegal', other: 'Something else' };
export const reportPage = (s: Site, r: PublicRoom, reasons: readonly string[], error = '', at = roomPath(r)) => narrow(s, `Report ${r.title}`, `<a href="${esc(at)}">${esc(r.title)}</a><span>/</span>Report`,
  `${error ? `<p class="bad">${esc(error)}</p>` : `<p>Tell us what is wrong with this room by @${esc(r.handle)}. Reports go to the people who run this service, not to the room’s owner, who isn’t told who sent it.</p>`}
<form method="post" action="/report${esc(at)}">
<label>What is wrong<select name="reason" required><option value="">Choose one</option>${reasons.map(k => `<option value="${esc(k)}">${esc(REASON[k] ?? k)}</option>`).join('')}</select></label>
<label>Anything that helps us find it (optional)<textarea name="details" maxlength="2000"></textarea></label>
<button class="pill ink">Send report</button></form>`);
