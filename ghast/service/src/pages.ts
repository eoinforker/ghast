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
import type { DiscoveryItem, DiscoveryResponse, ProvenanceGarden, StaffGardenMeta } from './discover';
import type { Critique } from './critique';
import { WORK_CSS, workSection } from './process';

export type { ProvenanceGarden };

export interface CollabMember {
  handle: string;
  name: string;
  picture?: string;
  role?: string;
  joinedAt?: string;
}

export interface JoinPreview {
  token?: string;
  valid?: boolean;
  already?: boolean;
  isOwner?: boolean;
  room: {
    id: string;
    handle: string;
    name: string;
    slug: string;
    title: string;
    note?: string;
    count: number;
    covers: string[];
    collaboratorCount?: number;
    ownerPicture?: string;
  };
}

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
@font-face{font-family:"Ghast Display";src:url("/fonts/inter-variable.woff2") format("woff2");font-weight:100 900;font-display:swap}
@font-face{font-family:"Ghast Words";src:url("/fonts/newsreader-italic-variable.woff2") format("woff2");font-style:italic;font-weight:200 800;font-display:swap}
@font-face{font-family:"Ghast Argue";src:url("/fonts/newsreader-variable.woff2") format("woff2");font-weight:200 800;font-display:swap}`;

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
body{margin:0;max-width:100%;background:var(--paper);color:var(--ink);font:400 16px/1.5 var(--sans);font-feature-settings:"cv02","cv03","cv04","cv11";font-optical-sizing:auto;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;overflow-x:clip}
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
.top.top-room{padding-bottom:clamp(28px,3.8vw,44px)}
.top h1{font:700 clamp(46px,7.2vw,108px)/.9 var(--display);letter-spacing:-.052em;text-wrap:balance;overflow-wrap:anywhere}.top h1 a,.top h1 span{color:var(--ink3)}.top h1 span{padding:0 .2em;font-weight:500}@media(hover:hover) and (pointer:fine){.top h1 a:hover{color:var(--ink)}}
.top .label{display:block;margin-bottom:14px}
.words{margin-top:18px;max-width:32em;font:italic 400 clamp(23px,2.3vw,31px)/1.3 var(--serif);color:var(--ink2);text-wrap:pretty;overflow-wrap:anywhere}
.plain{margin-top:16px;max-width:32em;font-size:clamp(17px,1.5vw,20px);line-height:1.48;color:var(--ink2);text-wrap:pretty}
/* Quiet metadata strip: upright sans with tabular figures, calm horizontal cadence. */
.facts{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 0;margin-top:18px;font-size:13.5px;color:var(--ink3)}
.facts>div{display:flex;align-items:baseline;gap:6px;min-width:0}.facts>div+div:before{content:"·";padding:0 12px 0 10px;color:var(--edge)}
.facts .label{font:400 13px/1.4 var(--sans);color:var(--ink3)}.facts b{font:500 13.5px/1.4 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink);overflow-wrap:anywhere;letter-spacing:-.005em}
.facts a{color:var(--ink);font-weight:500;text-decoration:none;transition:color var(--t-quick) var(--ease)}@media(hover:hover) and (pointer:fine){.facts a:hover{text-decoration:underline;text-decoration-color:var(--edge);text-underline-offset:3px}}.facts small{color:var(--ink3);font:400 12.5px/1.4 var(--sans)}
.pub-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px 24px;margin-top:20px}
.pub-bar .facts{margin-top:0}
.pub-bar .pub-view{margin-top:0}

/* Pure uninterrupted visual masonry (Cosmos x Editorial): uncropped full-bleed plates; subtle opacity-only hover veil on fine pointers. */
.grid{columns:3 340px;column-gap:26px;margin-top:clamp(32px,4.2vw,56px)}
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
.blk-media .vid-play{right:auto;left:8px}
@media(prefers-reduced-motion:reduce){.vid-play{opacity:1;background:rgba(17,17,17,.82)}}
.lb-stage .vid-play,.show .vid-play{display:none}
.pub-seq{position:relative;display:flex;gap:2px;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;scrollbar-width:none}.pub-seq::-webkit-scrollbar{display:none}
.pub-seq img{flex:none;width:100%;height:auto;scroll-snap-align:start}
.pub-seq-badge{position:absolute;top:10px;left:10px;z-index:3;padding:3px 9px;border-radius:999px;background:rgba(17,17,17,.74);color:#fff;font:500 11.5px/1.2 var(--sans);font-variant-numeric:tabular-nums;pointer-events:none}
.lb-open{position:absolute;top:8px;right:8px;z-index:3;width:30px;height:30px;border-radius:999px;display:grid;place-items:center;background:color-mix(in srgb,var(--paper) 94%,transparent);box-shadow:0 0 0 1px var(--line);color:var(--ink);opacity:0;transition:opacity var(--t-quick) var(--ease),background-color var(--t-quick) var(--ease),box-shadow var(--t-quick) var(--ease)}
.lb-open:focus-visible{opacity:1}
.blk-keep-form{display:contents}
.blk-keep{position:absolute;top:8px;right:8px;z-index:4;display:inline-flex;align-items:center;justify-content:center;height:28px;padding:0 11px;border:0;border-radius:999px;background:color-mix(in srgb,var(--paper) 94%,transparent);box-shadow:0 0 0 1px var(--line);color:var(--ink);font:500 12.5px/1 var(--sans);cursor:pointer;white-space:nowrap;opacity:0;transition:opacity var(--t-quick) var(--ease),background-color var(--t-quick) var(--ease),color var(--t-quick) var(--ease),box-shadow var(--t-quick) var(--ease)}
.blk-text .blk-keep{right:44px}
.blk-keep:focus-visible{opacity:1}
.blk-keep:active{background:var(--ink);color:var(--paper);transition-duration:var(--t-instant)}
@media(hover:hover) and (pointer:fine){.blk:hover .lb-open,.blk:hover .blk-keep,.blk:focus-within .blk-keep{opacity:1}.lb-open:hover,.blk-keep:hover{background:var(--ink);color:var(--paper);box-shadow:0 0 0 1px var(--ink)}}
@media(hover:none){.lb-open,.blk-keep{opacity:.92}}
.kept-banner{margin-top:16px;padding:10px 14px;border-radius:var(--r);background:color-mix(in srgb,var(--accent) 12%,var(--paper));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--accent) 26%,transparent);font:500 13.5px/1.4 var(--sans);color:var(--g-deep)}
.text{display:block;width:100%;border-radius:var(--r);background:var(--card);padding:18px 20px;overflow:hidden;text-align:left;font-size:14.5px;line-height:1.58;color:var(--ink);white-space:pre-wrap;overflow-wrap:break-word}.text .label{display:block;margin-bottom:10px;font:500 12px/1.2 var(--sans);color:var(--ink3)}
.text.k-note,.text.k-inspiration{background:#fffdf7}
.text.k-text{font:400 clamp(17px,1.4vw,19.5px)/1.38 var(--argue);letter-spacing:-.005em}
.text.k-decision{background:var(--decision);color:#fff;font:400 clamp(20px,1.8vw,24px)/1.2 var(--argue)}.text.k-decision .label{color:rgba(255,255,255,.78);font:500 12px/1.2 var(--sans)}
@media(prefers-color-scheme:dark){.text.k-note,.text.k-inspiration{background:#1b1a16}}
.cap{display:grid;gap:4px;padding-top:10px;text-align:left}.cap b{font:500 14.5px/1.32 var(--display);letter-spacing:-.015em;color:var(--ink);overflow-wrap:anywhere}.cap i{font:italic 400 17px/1.36 var(--serif);color:var(--ink2);overflow-wrap:anywhere}
.cap .said{font:400 13px/1.48 var(--sans);color:var(--ink2);overflow-wrap:anywhere;white-space:pre-wrap}.cap small{font:400 12px/1.45 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3)}.cap small a{color:var(--ink2);font-weight:500;text-decoration:none;transition:color var(--t-quick) var(--ease)}@media(hover:hover) and (pointer:fine){.cap small a:hover{color:var(--ink);text-decoration:underline;text-decoration-color:var(--edge);text-underline-offset:2px}}

/* Exhibition head: monumental display title, calm sans attribution, triptych prints. */
.hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,min(38%,440px));gap:clamp(20px,3vw,48px);align-items:end}.hero.bare{grid-template-columns:1fr}
.hero>div{min-width:0}.hero h1{font:700 clamp(40px,6.2vw,86px)/.95 var(--display);letter-spacing:-.048em;text-wrap:balance;overflow-wrap:anywhere}
.hero .by{display:inline-flex;align-items:center;gap:6px;margin-bottom:14px;font:400 13.5px/1.25 var(--sans);color:var(--ink3)}.hero .by a{color:var(--ink);font-weight:500;text-decoration:none;transition:color var(--t-quick) var(--ease)}@media(hover:hover) and (pointer:fine){.hero .by a:hover{text-decoration:underline;text-decoration-color:var(--edge);text-underline-offset:3px}}

/* Cosmos-style 2px-split triptych covers: 1 photo/video full-bleed, 2 items 50/50 split, 3+ items 60/40 asymmetrical triptych. */
.art,.prints{position:relative;display:grid;gap:2px;aspect-ratio:4/3;overflow:hidden;border-radius:var(--r);background:var(--paper);grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}
.art::after,.prints::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px var(--line);pointer-events:none;z-index:4;transition:box-shadow var(--t-quick) var(--ease)}
.art img,.art video,.prints img,.prints video{width:100%;height:100%;min-width:0;min-height:0;object-fit:cover;object-position:center;background:var(--raised);color:transparent;border-radius:0;box-shadow:none}
.art img[hidden],.prints img[hidden]{display:none}
.cover-vid{position:relative;display:block;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;background:var(--raised)}
.cover-vid .vid-play{top:6px;right:6px;width:20px;height:20px}
.art.n1,.prints.n1{grid-template-columns:1fr;grid-template-rows:1fr}
.art.n2,.prints.n2{grid-template-columns:1fr 1fr;grid-template-rows:1fr}
.art.n3,.prints.n3{grid-template-columns:3fr 2fr;grid-template-rows:1fr 1fr}
.art.n3 .p0,.prints.n3 .p0{grid-row:1/3}

/* Editorial 4:3 visual shelves and collections grid. */
.chans{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(248px,100%),1fr));gap:34px 24px;align-items:start;margin-top:clamp(28px,3.8vw,44px)}
.shelves-sec{margin-top:clamp(28px,3.4vw,44px);padding-bottom:clamp(28px,3.6vw,44px)}
.shelves-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:18px}
.shelves-head h2{font:600 18px/1.15 var(--display);letter-spacing:-.024em;color:var(--ink);display:inline-flex;align-items:baseline;gap:8px}
.shelves-head small{font:400 12.5px/1 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3)}
.shelves-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(284px,100%),1fr));gap:28px 22px;align-items:start}
.cover-card{display:flex;flex-direction:column;gap:11px;min-width:0}
.cover-card .art.n0{display:grid;place-items:center;grid-template-columns:1fr;grid-template-rows:1fr;padding:0;border:0;border-radius:var(--r);background:var(--raised)}
.cover-card .art .empty-mark{display:grid;place-items:center;color:var(--ink3);opacity:.42;transition:opacity var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.cover-card:hover .art::after{box-shadow:inset 0 0 0 1px var(--ink2)}.cover-card:hover .art .empty-mark{opacity:.68}}
.cover-card .body{display:grid;gap:3px;min-width:0}
.cover-card .body-top{display:flex;align-items:baseline;justify-content:space-between;gap:10px;min-width:0}
.cover-card b{font:600 19px/1.2 var(--display);letter-spacing:-.026em;color:var(--ink);overflow-wrap:anywhere}
.cover-card .body-meta{font:400 13.5px/1.3 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3);white-space:nowrap;flex:none}
.cover-card .body-sub{font:400 13px/1.4 var(--sans);color:var(--ink3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cover-card .body-note{font:400 13.5px/1.42 var(--sans);color:var(--ink2);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.cover-card .kind-tag{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:999px;background:var(--pill);font:500 11px/1 var(--sans);color:var(--ink2);vertical-align:1px;margin-left:6px}
.none{margin-top:clamp(28px,4vw,48px);color:var(--ink2)}.none p{font-size:15px}
.older{display:flex;justify-content:center;margin-top:clamp(40px,5vw,64px)}

/* Profile Masthead: optional 16:5 cover banner, 64px avatar, understated handle, bio, link-in-bio pill row, Follow/Share actions, and 4 typeface voices. */
.pf-banner{position:relative;width:100%;max-height:280px;aspect-ratio:16/5;overflow:hidden;border-radius:var(--r);margin-bottom:clamp(18px,2.4vw,28px);background:var(--raised)}
.pf-banner::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px var(--line);pointer-events:none}
.pf-banner img{width:100%;height:100%;object-fit:cover;object-position:center}
.pf{display:flex;align-items:flex-start;justify-content:space-between;gap:clamp(18px,3vw,44px);padding-bottom:clamp(26px,3.4vw,40px)}.pf .who{display:flex;align-items:flex-start;gap:20px;flex:1;min-width:0;max-width:780px}.pf .who>div{min-width:0;flex:1}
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
[data-font="inter"] .pf h1{font-family:var(--display);font-weight:600;letter-spacing:-.045em}
[data-font="allo"] .pf h1{font-family:var(--sans);font-weight:500;letter-spacing:-.03em}
[data-font="allo"] .words{font-family:var(--sans);font-style:normal;font-size:clamp(18px,1.7vw,22px);line-height:1.42}
[data-font="allo"] .shelves-head h2,[data-font="allo"] .cover-card b,[data-font="allo"] .garden-group h2{font-family:var(--sans);font-weight:500}
[data-font="newsreader"] .pf h1{font-family:var(--argue);font-weight:400;letter-spacing:-.025em}
[data-font="newsreader"] .shelves-head h2,[data-font="newsreader"] .cover-card b,[data-font="newsreader"] .garden-group h2{font-family:var(--argue);font-weight:400}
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
.rows{margin-top:22px;font-size:14px}.rows>div{display:flex;justify-content:space-between;gap:18px;padding:9px 0}.rows dt{color:var(--ink3);flex:none}.rows dd{text-align:right;min-width:0;overflow-wrap:anywhere}.rows a{color:var(--ink);font-weight:500;text-decoration:none;transition:color var(--t-quick) var(--ease)}@media(hover:hover) and (pointer:fine){.rows a:hover{text-decoration:underline;text-decoration-color:var(--edge);text-underline-offset:3px}}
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
.glink{color:var(--g-deep);font-weight:500;text-decoration:none;transition:color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.glink:hover{text-decoration:underline;text-decoration-color:color-mix(in srgb,var(--g-deep) 55%,transparent);text-underline-offset:3px}}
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
.lb-meta a{color:var(--ink2);font-weight:500;text-decoration:none;transition:color var(--t-quick) var(--ease)}@media(hover:hover) and (pointer:fine){.lb-meta a:hover{color:var(--ink);text-decoration:underline;text-decoration-color:var(--edge);text-underline-offset:3px}}
.lb-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}.lb-acts form{display:contents}.lb-acts form .pill{height:40px;padding:0 17px}

/* Collaborator attribution, cross-garden provenance rail, and zero-JS invite landing page. */
.collab-chip{display:inline-flex;flex-wrap:wrap;align-items:center;gap:4px;margin-left:8px;padding:3px 10px;border-radius:999px;background:var(--pill);font:400 12.5px/1.25 var(--sans);color:var(--ink2)}
.collab-chip a{color:var(--ink);font-weight:500;text-decoration:none}
@media(hover:hover) and (pointer:fine){.collab-chip a:hover{text-decoration:underline;text-decoration-color:var(--edge);text-underline-offset:2px}}
.blk-by-row{padding-top:6px;font:400 12px/1.3 var(--sans);color:var(--ink3)}
.blk-by-row a{color:var(--ink2);font-weight:500;text-decoration:none}
@media(hover:hover) and (pointer:fine){.blk-by-row a:hover{color:var(--ink);text-decoration:underline;text-decoration-color:var(--edge);text-underline-offset:2px}}
.prov-rail{margin-top:22px;display:grid;gap:10px}
.prov-head{font:600 13.5px/1.2 var(--display);letter-spacing:-.012em;color:var(--ink2)}
.prov-list{display:grid;gap:6px}
.prov-pill{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:var(--r);background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);transition:background-color var(--t-quick) var(--ease),box-shadow var(--t-quick) var(--ease);min-width:0}
@media(hover:hover) and (pointer:fine){.prov-pill:hover{background:var(--pill-hover);box-shadow:inset 0 0 0 1px var(--edge)}}
.prov-thumb,.prov-swatch{flex:none;width:36px;height:36px;border-radius:var(--r);overflow:hidden}
.prov-thumb{object-fit:cover;object-position:center;background:var(--paper);box-shadow:0 0 0 1px var(--line)}
.prov-swatch{display:grid;place-items:center;background:var(--prov-c,var(--pill));color:var(--paper);font:600 13px/1 var(--display);letter-spacing:-.02em}
.prov-meta{display:grid;gap:2px;min-width:0;flex:1}
.prov-meta b{font:500 13.5px/1.25 var(--display);letter-spacing:-.012em;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.prov-meta small{font:400 12px/1.25 var(--sans);color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.prov-meta i{font:italic 400 13px/1.3 var(--serif);color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

.join-shell{max-width:740px;margin:clamp(12px,3vh,36px) auto 0}
.join-card{display:grid;border-radius:var(--r);background:var(--card);box-shadow:0 0 0 1px var(--line);overflow:hidden}
.join-art{padding:clamp(14px,2.2vw,22px) clamp(14px,2.2vw,22px) 0}
.join-art .art{aspect-ratio:16/9}
.join-art .art.n0{display:grid;place-items:center;grid-template-columns:1fr;grid-template-rows:1fr;background:var(--raised)}
.join-art .empty-mark{display:grid;place-items:center;color:var(--ink3);opacity:.48}
.join-body{padding:clamp(22px,3.2vw,36px);display:grid;gap:16px}
.join-eyebrow{font:500 13px/1.2 var(--sans);color:var(--g-deep);letter-spacing:-.005em}
.join-body h1{font:700 clamp(30px,4.4vw,52px)/.98 var(--display);letter-spacing:-.042em;text-wrap:balance;overflow-wrap:anywhere}
.join-body .words{margin-top:0;font-size:clamp(19px,1.8vw,23px)}
.join-who{display:flex;align-items:center;gap:12px;margin-top:2px}
.join-who .avatar{width:40px;height:40px;border-radius:50%;overflow:hidden;box-shadow:0 0 0 1px var(--line);flex:none}
.join-who .avatar-photo{object-fit:cover;object-position:center;background:var(--raised)}
.join-who-meta{display:grid;gap:2px;min-width:0}
.join-who-meta a{font:500 14.5px/1.25 var(--display);color:var(--ink)}
.join-who-meta span{font:400 13px/1.25 var(--sans);color:var(--ink3)}
.join-body .facts{margin-top:4px}
.join-acts{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:8px}
.join-form{display:contents}
.join-err{padding:10px 14px;border-radius:var(--r);background:color-mix(in srgb,var(--bad) 10%,var(--paper));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--bad) 26%,transparent);font:500 13.5px/1.4 var(--sans);color:var(--bad)}
.join-foot{font:400 13px/1.45 var(--sans);color:var(--ink3);margin-top:2px}

@media(max-width:900px){.one,.lb-main{grid-template-columns:minmax(0,1fr)}.lb-main{align-items:start;gap:20px;padding:16px 14px 36px}.lb-stage img,.lb-stage video{max-height:62dvh}.lb-info{padding:0}.show{padding:22px 0;min-height:0}.show.show-note{padding:16px 0 24px}.side{border-left:0;padding:22px 0 0}}
@media(max-width:820px){.foot-main{grid-template-columns:1fr}.foot-cols{grid-template-columns:repeat(2,minmax(0,max-content));gap:16px 28px}}
@media(max-width:640px){
.pub-board-stage{min-width:640px}.pub-board-hint{display:block}.pub-board-auto .pub-board-desktop{display:none}.pub-board-auto .pub-board-phone{display:block}.pub-board-phone .pub-board-hint{margin:16px 0 0}.pub-board-phone .pub-board-hint a{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 18px;border-radius:999px;background:var(--pill);box-shadow:inset 0 0 0 1px var(--line);font:500 14px/1 var(--sans);color:var(--ink);transition:background-color var(--t-quick) var(--ease)}.pub-board-phone .pub-board-hint a:active{background:var(--pill-press)}.pub-board-phone .grid{margin-top:16px}.pb-bar{gap:8px}
.nav{height:56px;padding:0 14px;gap:4px;flex-wrap:nowrap}
.links a{position:relative;height:36px;padding:0 10px;font-size:13.5px}
.links a::after,.nav>.pill::after{content:"";position:absolute;inset:-4px 0}
.nav>.pill{position:relative;margin-left:4px;height:36px;padding:0 12px;font-size:13px}
.facts{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 14px;margin-top:12px;font-size:13px;line-height:1.45}
.facts>div{display:inline-flex;align-items:baseline;gap:5px;min-width:0}
.facts>div+div:before{content:none;padding:0}
.facts .label{font-size:12.5px}.facts b{font-size:13px}
.blk-keep{height:36px;padding:0 12px;font-size:13px}
.lb-open{width:36px;height:36px}
.blk-keep::after,.lb-open::after{content:"";position:absolute;inset:-4px}
.blk-text .blk-keep{left:8px;right:auto;top:8px}
.blk-text .lb-open{top:8px;right:8px}
.blk-text .text{padding:52px 14px 16px}
}
@media(max-width:620px){
main{padding:20px 14px 0}
.foot{padding:clamp(56px,10vw,90px) 14px 28px}
.brand{font-size:18px;gap:6px;flex:none}
.links{flex:none;gap:2px}
.links .more{display:none}
.top{padding-bottom:16px}.top.top-room{padding-bottom:20px}
.top h1,.hero h1,.pf h1{font-size:clamp(26px,7.5vw,36px);line-height:1.02;letter-spacing:-.04em}
.hero .by{margin-bottom:8px;font-size:13px}
.words{font-size:clamp(17px,4.6vw,20px);margin-top:10px}
.plain{font-size:15px;margin-top:10px}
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
.pbz-group label{padding:0 8px;font-size:11.5px}
.join-body{padding:20px 18px 24px}.join-acts .pill{width:100%}}
@media(max-width:390px){
.nav{padding:0 12px;gap:2px}
.brand{font-size:17px;gap:5px}.brand .mark{width:20px;height:20px}
.links a{padding:0 8px;font-size:13px}
.nav>.pill{height:36px;padding:0 11px;font-size:12.5px}
.grid{column-gap:10px}.blk{margin-bottom:10px}
.chans{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:26px 22px;align-items:start}.chans>.cover-card:first-child{grid-column:span 2}@media(max-width:700px){.chans>.cover-card:first-child{grid-column:span 1}}.cover-card b{font-size:14.5px}.cover-card .body-meta{font-size:11.5px}.cover-card .body-top{gap:6px}
.foot-cols{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 20px}
.lb-top{padding:max(10px,env(safe-area-inset-top)) 14px 10px}
.lb-main{padding:14px 14px 32px;gap:16px}}
@media(pointer:coarse){.lb-nav .pill.round{width:44px;height:44px}}
/* These pages only fade and change colour, in the tokens above; nothing travels, so reduced motion has nothing to stop. */
.notes{margin-top:clamp(40px,6vw,72px);max-width:46em}
.notes h2{font:600 15px/1.2 var(--sans);color:var(--ink);margin-bottom:12px}
.notes-list{display:grid;gap:16px}
.notes-list li{display:grid;gap:3px}
.notes-list li p{font:400 15px/1.5 var(--sans);color:var(--ink2);overflow-wrap:anywhere}
.notes-list li small{font:400 12.5px/1.3 var(--sans);color:var(--ink3)}
.notes-empty{font:400 14px/1.4 var(--sans);color:var(--ink3)}
.notes-form{display:grid;gap:8px;margin-top:18px;max-width:34em}
.notes-form textarea{width:100%;padding:10px 12px;border:0;border-radius:var(--r);background:var(--card);box-shadow:inset 0 0 0 1px var(--line);font:400 14.5px/1.4 var(--sans);color:var(--ink);resize:vertical}
.notes-form textarea:focus{outline:none;box-shadow:inset 0 0 0 1px var(--ink3)}
.notes-form .pill{justify-self:start}
.notes-signin{font:400 14px/1.4 var(--sans);color:var(--ink3)}
.notes-signin a{color:var(--ink);font-weight:500;text-decoration:none}
@media print{.nav,.foot-main,.step,.turn,.pub-dock,.pb-bar,.lb,.lb-open,.blk-keep,.why-veil,.share-pop{display:none}}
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
  <nav class="links" aria-label="Ghast">${s.app ? `
    <a href="/app/${h.open ? `#${esc(h.open)}` : ''}">Open Ghast</a>` : ''}
  </nav>
</header>`;
  })() : `<header class="nav">
  <a class="brand" href="${s.home ? there('/') : '/'}" aria-label="Ghast, home">${mark(22)}<span>Ghast</span></a>
  <nav class="links" aria-label="Site">
    <a href="/"${h.here === 'explore' ? ' aria-current="page"' : ''}>Explore</a>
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
const COVER_FILE_RE = /^[a-zA-Z0-9._-]+$/;
const isValidCoverFile = (f: string, types?: Record<string, string>): boolean => {
  const s = typeof f === 'string' ? f.trim() : '';
  if (!s || !COVER_FILE_RE.test(s)) return false;
  const mime = types?.[s];
  if (mime && !mime.startsWith('image/') && !mime.startsWith('video/')) return false;
  return true;
};
/** Selects up to `max` valid visual covers, prioritizing crisp static images ahead of video covers so mosaics never stall on black video frames. */
const selectCoverFiles = (files: string[], types?: Record<string, string>, max = 3): string[] => {
  const seen = new Set<string>();
  const imgs: string[] = [];
  const vids: string[] = [];
  for (const raw of files ?? []) {
    if (!isValidCoverFile(raw, types)) continue;
    const f = raw.trim();
    if (seen.has(f)) continue;
    seen.add(f);
    if (types?.[f]?.startsWith('video/')) vids.push(f);
    else imgs.push(f);
  }
  return [...imgs, ...vids].slice(0, max);
};
export const prints = (files: string[], types?: Record<string, string>, posters?: Record<string, string>, eager = false) => selectCoverFiles(files, types, 3).map((f, i) => {
  if (types?.[f]?.startsWith('video/')) {
    const poster = posters?.[f] ? ` poster="/files/${esc(posters[f])}"` : '';
    const src = posters?.[f] ? `/files/${esc(f)}` : `/files/${esc(f)}#t=0.001`;
    return `<span class="cover-vid p${i}"><video src="${src}"${poster} muted loop playsinline autoplay preload="metadata" aria-hidden="true"></video>${PLAY_GLYPH}</span>`;
  }
  return `<img class="p${i}" src="/files/${esc(f)}" alt=""${eager ? '' : ' loading="lazy"'} decoding="async">`;
}).join('');
const firstImageCover = (r?: Pick<PublicRoom, 'covers' | 'coverTypes'>) => selectCoverFiles(r?.covers ?? [], r?.coverTypes, 6).find(f => !r?.coverTypes?.[f]?.startsWith('video/'));
const chan = (r: PublicRoom, withOwner: boolean, preview = false, eager = false) => {
  const note = r.note?.trim() ? `<span class="body-note">${esc(cut(r.note, 96))}</span>` : '';
  const covers = selectCoverFiles(r.covers, r.coverTypes, 3);
  const n = covers.length;
  const byline = [r.name, r.updatedAt ? `Updated ${day(r.updatedAt)}` : ''].filter(Boolean).join(' · ');
  return `<a class="cover-card" href="${withSiteQ(roomPath(r), preview)}"><span class="art shelf-cover n${n}" ${coverAttr(coverFor(r))} aria-hidden="true">${n ? prints(covers, r.coverTypes, undefined, eager) : `<span class="empty-mark">${mark(34)}</span>`}</span><span class="body"><span class="body-top"><b>${esc(r.title)}</b><span class="body-meta">${count(r.count, 'item')}</span></span>${withOwner ? `<span class="body-sub">${esc(byline)}</span>` : ''}${note}</span></a>`;
};
export const empty = (text: string) => `<div class="none"><p>${text}</p></div>`;
// Lists come a page at a time; the link carries the marker for the next one.
const older = (next?: string, preview = false) => next ? `<p class="older"><a class="pill" href="?cursor=${esc(enc(next))}${preview ? '&site=1' : ''}">Older rooms</a></p>` : '';

export function explorePage(s: Site, rooms: PublicRoom[], next?: string, paged = false): string {
  const ogFile = firstImageCover(rooms[0]);
  return page(s, { title: 'Explore · Ghast', desc: 'Public collections and digital gardens curated with Ghast.', path: '/', here: 'explore', noindex: paged, image: ogFile ? { src: `/files/${ogFile}`, alt: `${rooms[0].title}, a collection by ${rooms[0].name}` } : undefined },
    `<div class="top"><h1>Explore</h1><p class="plain">Public collections and digital gardens. Everything else stays private.</p></div>
${rooms.length ? `<div class="chans">${rooms.map((r, i) => chan(r, true, false, i < 6)).join('\n')}</div>${older(next)}` : empty('No public collections yet.')}`);
}

export interface PublicExploreOptions {
  rooms: PublicRoom[];
  initial: DiscoveryResponse & { hasMore?: boolean; total?: number };
  query: { q: string; color: string; garden: string; source: string };
  nonce: string;
}

const EXPLORE_TOPICS: readonly { id: string; label: string; garden?: string; source?: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'light', label: 'Light', garden: 'light' },
  { id: 'architecture', label: 'Architecture', garden: 'architecture' },
  { id: 'film', label: 'Film', garden: 'film' },
  { id: 'print', label: 'Print', garden: 'print' },
  { id: 'interiors', label: 'Interiors', garden: 'interiors' },
  { id: 'objects', label: 'Objects', garden: 'objects' },
  { id: 'nature', label: 'Nature', garden: 'nature' },
  { id: 'type', label: 'Type', garden: 'type' },
  { id: 'arena', label: 'Are.na', source: 'arena' },
];

// 2D museum-grade pigment matrix (3 tonal rows x 8 hue columns) for the Colour Loupe.
const EXPLORE_SWATCHES: readonly { hex: string; name: string }[] = [
  { hex: '#f2d5cf', name: 'Blush' }, { hex: '#f2dfc9', name: 'Sand' }, { hex: '#efe6b8', name: 'Straw' }, { hex: '#cde0c8', name: 'Sage' },
  { hex: '#c6dfe0', name: 'Mist' }, { hex: '#ccd9eb', name: 'Sky' }, { hex: '#ddd2e8', name: 'Lilac' }, { hex: '#eceae4', name: 'Paper' },
  { hex: '#c94032', name: 'Vermilion' }, { hex: '#d46a34', name: 'Terracotta' }, { hex: '#d6a332', name: 'Ochre' }, { hex: '#2f7a53', name: 'Emerald' },
  { hex: '#2c7b82', name: 'Teal' }, { hex: '#356b9c', name: 'Cobalt' }, { hex: '#6e4e8c', name: 'Plum' }, { hex: '#8a867e', name: 'Stone' },
  { hex: '#6b1d1a', name: 'Oxblood' }, { hex: '#7a371b', name: 'Umber' }, { hex: '#755712', name: 'Bronze' }, { hex: '#1b4730', name: 'Pine' },
  { hex: '#19444c', name: 'Abyss' }, { hex: '#1c3252', name: 'Prussian' }, { hex: '#3b2752', name: 'Indigo' }, { hex: '#1f1f1e', name: 'Ink' },
];

const LOUPE_ICON = `<svg class="ex-loupe-svg" width="19" height="19" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="6.75" stroke="currentColor" stroke-width="1.5"/><rect x="4.5" y="4.5" width="3.8" height="3.8" rx="1" fill="var(--ink)"/><rect x="9.2" y="4.5" width="3.8" height="3.8" rx="1" fill="#c45335"/><rect x="4.5" y="9.2" width="3.8" height="3.8" rx="1" fill="#d69b3a"/><rect x="9.2" y="9.2" width="3.8" height="3.8" rx="1" fill="#0c7a57"/><path d="M14.1 14.1L17.6 17.6" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg>`;
const SEARCH_ICON = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="7.2" cy="7.2" r="4.8"/><path d="M10.9 10.9 14 14"/></svg>`;

const EXPLORE_CSS = `
.ex-nav{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:6px;height:60px;padding:0 clamp(16px,2.4vw,32px);background:var(--paper);min-width:0}
.ex-nav .ex-signin{display:inline-flex;align-items:center;height:34px;padding:0 12px;border-radius:999px;font:500 14.5px/1 var(--sans);color:var(--ink2);white-space:nowrap;transition:background-color var(--t-quick) var(--ease),color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.ex-nav .ex-signin:hover{background:var(--pill);color:var(--ink)}}
.ex-nav>.pill{margin-left:4px;height:36px;padding:0 16px;font-size:14px;flex:none}
.ex-ethic{margin:0;padding:2px clamp(16px,3vw,40px) 4px;text-align:center;font:400 12.5px/1.35 var(--sans);color:var(--ink3);letter-spacing:-.005em}
.ex-main{max-width:1560px;margin:0 auto;padding:4px clamp(16px,3vw,40px) 0;min-width:0}
.ex-head{display:grid;justify-items:center;gap:12px;padding:2px 0 6px}
.ex-search-wrap{position:relative;width:100%;max-width:620px}
.ex-search-pill{display:flex;align-items:center;gap:8px;height:48px;padding:0 8px 0 18px;border-radius:999px;background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);transition:background-color var(--t-quick) var(--ease),box-shadow var(--t-quick) var(--ease)}
.ex-search-pill:focus-within{background:var(--paper);box-shadow:inset 0 0 0 1px var(--ink2)}
.ex-search-ico{flex:none;display:grid;place-items:center;color:var(--ink3)}
.ex-q{flex:1;min-width:0;height:100%;border:0;border-radius:0;background:transparent;padding:0;font:400 16px/1.2 var(--sans);color:var(--ink)}
.ex-q:focus{outline:none}
.ex-q::placeholder{color:var(--ink3)}
.ex-q::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none}
.ex-ico-btn{flex:none;width:34px;height:34px;border:0;border-radius:999px;background:transparent;color:var(--ink2);display:grid;place-items:center;cursor:pointer;padding:0;transition:background-color var(--t-quick) var(--ease),color var(--t-quick) var(--ease)}
.ex-ico-btn[hidden]{display:none}
@media(hover:hover) and (pointer:fine){.ex-ico-btn:hover{background:var(--pill);color:var(--ink)}}
.ex-loupe-dot{width:18px;height:18px;border-radius:50%;box-shadow:inset 0 0 0 1px var(--edge)}
.ex-loupe-pop{position:absolute;top:calc(100% + 8px);right:0;z-index:45;width:min(320px,calc(100vw - 28px));padding:14px;border-radius:var(--r);background:var(--paper);box-shadow:var(--sh-3);display:grid;gap:12px}
.ex-loupe-pop[hidden]{display:none}
.ex-loupe-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font:500 13px/1 var(--sans);color:var(--ink2)}
.ex-loupe-clear{border:0;background:transparent;color:var(--ink3);font:500 12.5px/1 var(--sans);cursor:pointer;padding:4px 8px;border-radius:999px;transition:background-color var(--t-quick) var(--ease),color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.ex-loupe-clear:hover{background:var(--pill);color:var(--ink)}}
.ex-swatches{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:6px}
.ex-sw{aspect-ratio:1;width:100%;border:0;border-radius:50%;cursor:pointer;padding:0;box-shadow:inset 0 0 0 1px rgba(0,0,0,.12);transition:box-shadow var(--t-quick) var(--ease)}
.ex-sw[aria-pressed="true"]{box-shadow:0 0 0 2px var(--paper),0 0 0 4px var(--ink)}
@media(hover:hover) and (pointer:fine){.ex-sw:hover{box-shadow:0 0 0 2px var(--paper),0 0 0 3px var(--ink2)}}
.ex-loupe-custom{display:flex;align-items:center;gap:10px;padding-top:10px;box-shadow:inset 0 1px 0 var(--line)}
.ex-loupe-custom input[type="color"]{width:30px;height:30px;padding:0;border:0;border-radius:50%;background:transparent;cursor:pointer;flex:none}
.ex-loupe-hex{font:400 12.5px/1 var(--mono);color:var(--ink2);flex:1}
.ex-loupe-apply{height:30px;padding:0 12px;border:0;border-radius:999px;background:var(--pill);color:var(--ink);font:500 12.5px/1 var(--sans);cursor:pointer;transition:background-color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.ex-loupe-apply:hover{background:var(--pill-hover)}}
.ex-topics{display:flex;align-items:center;justify-content:center;gap:4px;max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding:2px 0;-webkit-mask-image:linear-gradient(to right,transparent 0,#000 16px,#000 calc(100% - 16px),transparent 100%);mask-image:linear-gradient(to right,transparent 0,#000 16px,#000 calc(100% - 16px),transparent 100%)}
.ex-topics::-webkit-scrollbar{display:none}
.ex-topic{flex:none;display:inline-flex;align-items:center;justify-content:center;height:40px;padding:0 15px;border:0;border-radius:999px;background:transparent;color:var(--ink2);font:500 14.5px/1 var(--sans);cursor:pointer;white-space:nowrap;transition:background-color var(--t-quick) var(--ease-swap),color var(--t-quick) var(--ease-swap)}
.ex-topic[aria-pressed="true"]{background:var(--ink);color:var(--paper)}
@media(hover:hover) and (pointer:fine){.ex-topic:hover{background:var(--pill);color:var(--ink)}.ex-topic[aria-pressed="true"]:hover{background:var(--ink);color:var(--paper)}}
.ex-active{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px;margin-top:6px}
.ex-active[hidden]{display:none}
.ex-chip{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 12px;border:0;border-radius:999px;background:var(--pill);color:var(--ink);font:500 13px/1 var(--sans);cursor:pointer;transition:background-color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.ex-chip:hover{background:var(--pill-hover)}}
.ex-chip-dot{width:12px;height:12px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(0,0,0,.15)}
.ex-chip-thumb{width:20px;height:20px;border-radius:50%;object-fit:cover;display:block;flex:none;box-shadow:inset 0 0 0 1px rgba(0,0,0,.15)}
.ex-search-pill.drag-over{box-shadow:0 0 0 2px var(--accent)}
.ex-garden-note{font:400 13.5px/1.4 var(--sans);color:var(--ink3);text-align:center}
.ex-sec{margin-top:26px}
.ex-sec[hidden]{display:none}
.ex-sec-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}
.ex-sec-title{font:600 19px/1.2 var(--display);letter-spacing:-.024em;color:var(--ink);display:inline-flex;align-items:baseline;gap:8px}
.ex-sec-meta{font:400 13px/1 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3)}
.ex-shelf-nav{display:inline-flex;gap:6px}
.ex-shelf-btn{width:32px;height:32px;border:0;border-radius:999px;background:var(--pill);color:var(--ink);display:grid;place-items:center;cursor:pointer;transition:background-color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.ex-shelf-btn:hover{background:var(--pill-hover)}}
.ex-shelf-track{display:flex;gap:20px;overflow-x:auto;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding-bottom:4px;padding-right:48px;-webkit-mask-image:linear-gradient(to right,#000 0,#000 calc(100% - 48px),transparent 100%);mask-image:linear-gradient(to right,#000 0,#000 calc(100% - 48px),transparent 100%)}
.ex-shelf-track.ex-shelf-end{-webkit-mask-image:none;mask-image:none}
.ex-shelf-track::-webkit-scrollbar{display:none}
.ex-feature{margin:8px 0 34px}
.ex-feature-card{display:grid;gap:0;border:0;background:transparent;padding:0;text-align:left;color:inherit;cursor:pointer;width:100%;grid-template-rows:auto auto}
.ex-fart{position:relative;display:grid;grid-template-columns:3fr 2fr 2fr;gap:3px;aspect-ratio:21/9;border-radius:var(--r);overflow:hidden;background:var(--paper)}
.ex-fplate{position:relative;display:grid;overflow:hidden;min-width:0}
.ex-fplate img{width:100%;height:100%;object-fit:cover;transition:opacity var(--t-gentle) var(--ease)}
@media(hover:hover) and (pointer:fine){.ex-feature-card:hover .ex-fplate img{opacity:.92}}
.ex-fbody{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:4px 16px;padding-top:16px}
.ex-fbody b{font:650 clamp(24px,3vw,40px)/1.02 var(--display);letter-spacing:-.038em;color:var(--ink)}
.ex-fnote{grid-column:1;font:400 clamp(14px,1.25vw,17px)/1.45 var(--sans);color:var(--ink2);max-width:44em;text-wrap:pretty}
.ex-fby{grid-column:1;font:400 12.5px/1.4 var(--sans);color:var(--ink3);font-variant-numeric:tabular-nums}
.ex-fmeta{grid-column:2;grid-row:1;font:400 13px/1 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3);white-space:nowrap}
.ex-garden-card{flex:none;width:316px;display:flex;flex-direction:column;gap:10px;border:0;background:transparent;padding:0;text-align:left;cursor:pointer;color:inherit;scroll-snap-align:start}
.ex-triptych{position:relative;display:grid;grid-template-columns:3fr 2fr;grid-template-rows:1fr 1fr;gap:2px;aspect-ratio:4/3;border-radius:var(--r);overflow:hidden;background:var(--paper)}
.ex-triptych::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px var(--line);pointer-events:none;z-index:3;transition:box-shadow var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.ex-garden-card:hover .ex-triptych::after{box-shadow:inset 0 0 0 1px var(--ink2)}}
.ex-tslice{position:relative;overflow:hidden;background:var(--raised);min-width:0;min-height:0}
.ex-tslice.s0{grid-row:1/3}
.ex-tslice img{width:100%;height:100%;object-fit:cover;object-position:center;display:block;background:var(--raised)}
.ex-gbody{display:grid;gap:3px;min-width:0}
.ex-gtop{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.ex-gtop b{font:550 15.5px/1.2 var(--display);letter-spacing:-.02em;color:var(--ink)}
.ex-gtop span{font:400 12.5px/1 var(--sans);font-variant-numeric:tabular-nums;color:var(--ink3);white-space:nowrap}
.ex-gnote{font:400 13px/1.38 var(--sans);color:var(--ink3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ex-gby{font:400 12px/1.35 var(--sans);color:var(--ink3);font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ex-people-stack{display:grid;gap:14px}
.ex-people-row{display:flex;flex-wrap:wrap;gap:10px}
.ex-person-pill{display:inline-flex;align-items:center;gap:10px;padding:7px 14px 7px 8px;border-radius:999px;background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);transition:box-shadow var(--t-quick) var(--ease),background-color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.ex-person-pill:hover{box-shadow:inset 0 0 0 1px var(--ink2);background:var(--pill-hover)}}
.ex-person-av{width:34px;height:34px;border-radius:50%;overflow:hidden;flex:none;display:grid;place-items:center;background:var(--pill);color:var(--ink);font:600 13px/1 var(--display);box-shadow:inset 0 0 0 1px var(--line)}
.ex-person-av img{width:100%;height:100%;object-fit:cover;display:block}
.ex-person-meta{display:grid;gap:1px;min-width:0}
.ex-person-meta b{font:550 14px/1.2 var(--display);color:var(--ink);white-space:nowrap}
.ex-person-meta span{font:400 12px/1.2 var(--sans);color:var(--ink3);white-space:nowrap}
.ex-pub-row{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr));gap:12px}
.ex-pub-card{display:flex;align-items:center;gap:12px;padding:10px 14px 10px 10px;border-radius:var(--r);background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);transition:box-shadow var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.ex-pub-card:hover{box-shadow:inset 0 0 0 1px var(--ink2)}}
.ex-pub-thumb{width:52px;height:52px;border-radius:var(--r);overflow:hidden;flex:none;background:var(--pill);display:grid;place-items:center;color:var(--ink3)}
.ex-pub-thumb img{width:100%;height:100%;object-fit:cover;display:block}
.ex-pub-thumb img[hidden],.ex-tslice img[hidden],.ex-person-av img[hidden]{display:none}
.ex-arena-row{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr));gap:12px}
.ex-arena-card{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-radius:var(--r);background:var(--raised);box-shadow:inset 0 0 0 1px var(--line);transition:box-shadow var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.ex-arena-card:hover{box-shadow:inset 0 0 0 1px var(--ink2)}}
.ex-arena-copy{display:grid;gap:2px;min-width:0}
.ex-arena-copy b{font:500 14px/1.25 var(--display);color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ex-arena-copy span{font:400 12.5px/1.3 var(--sans);color:var(--ink3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@keyframes ex-shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
@keyframes ex-progress-slide{0%{transform:translateX(-100%)}100%{transform:translateX(360%)}}
.ex-progress{position:relative;height:2px;width:100%;max-width:620px;margin-top:2px;border-radius:999px;overflow:hidden;background:var(--line);opacity:0;pointer-events:none;transition:opacity var(--t-quick) var(--ease)}
.ex-progress.on{opacity:1}
.ex-progress::after{content:"";position:absolute;inset:0;width:36%;border-radius:999px;background:var(--accent);animation:ex-progress-slide 1.15s var(--ease) infinite}
.ex-status{font:400 12.5px/1.2 var(--sans);color:var(--ink3);text-align:center}
.ex-status[hidden]{display:none}
.ex-masonry{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:24px;align-items:start;margin-top:26px;transition:opacity var(--t-quick) var(--ease)}
.ex-masonry.busy{opacity:.58;pointer-events:none}
.ex-col{display:flex;flex-direction:column;gap:24px;min-width:0}
.ex-skel{border-radius:var(--r);width:100%;background:var(--raised);box-shadow:inset 0 0 0 1px var(--line)}
@media(prefers-reduced-motion:reduce){.ex-progress::after,.ex-skel{animation:none}}
.ex-card{--r:3px;position:relative;display:block;border-radius:var(--r);overflow:hidden;background:var(--raised);cursor:pointer;min-width:0}
.ex-card[hidden]{display:none!important}
.ex-card::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 1px var(--line);pointer-events:none;z-index:2;transition:box-shadow var(--t-quick) var(--ease)}
.ex-mat{display:block;position:relative;width:100%;overflow:hidden;background:var(--raised)}
.ex-mat img,.ex-mat video{display:block;width:100%;height:auto;border-radius:0;transition:opacity var(--t-gentle) var(--ease)}
.ex-mat img.ex-loading{opacity:0}
.ex-mat img.ex-loaded{opacity:1}
.ex-card .vid-play{right:auto;left:10px;top:10px}
.ex-keep{position:absolute;top:10px;right:10px;z-index:4;display:inline-flex;align-items:center;justify-content:center;gap:3px;height:32px;padding:0 13px;border-radius:999px;background:var(--ink);color:var(--paper);font:500 13px/1 var(--sans);white-space:nowrap;opacity:0;transition:opacity var(--t-quick) var(--ease),background-color var(--t-quick) var(--ease)}
.ex-keep:focus-visible{opacity:1}
.ex-keep-plus{font-weight:500;line-height:1}
.ex-veil{position:absolute;left:0;right:0;bottom:0;z-index:3;padding:10px 12px;background:rgba(15,15,14,.78);color:#fff;display:grid;gap:2px;opacity:0;pointer-events:none;transition:opacity var(--t-quick) var(--ease)}
.ex-veil b{font:500 13px/1.25 var(--sans);color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ex-veil span{font:400 12px/1.2 var(--sans);color:rgba(255,255,255,.74);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ex-card:focus-visible .ex-keep,.ex-card:focus-visible .ex-veil{opacity:1}
@media(hover:hover) and (pointer:fine){.ex-card:hover::after{box-shadow:inset 0 0 0 1px var(--ink2)}.ex-card:hover .ex-keep,.ex-card:hover .ex-veil{opacity:1}.ex-keep:hover{background:var(--accent);color:var(--on-accent)}}
.ex-more-wrap{display:flex;justify-content:center;margin-top:40px}
.ex-more-wrap[hidden]{display:none}
.ex-more-btn{height:44px;padding:0 24px;font-size:14.5px}
.ex-empty{text-align:center;padding:56px 16px;color:var(--ink2);display:grid;justify-items:center;gap:12px}
.ex-empty[hidden]{display:none}
.ex-empty b{font:600 18px/1.2 var(--display);color:var(--ink)}
.ex-comm{margin-top:56px;padding-top:28px;box-shadow:inset 0 1px 0 var(--line)}
.ex-comm[hidden]{display:none}
.ex-modal{position:fixed;inset:0;z-index:90;background:var(--paper);overflow-y:auto;overflow-x:clip;overscroll-behavior:contain;animation:lb-in var(--t-gentle) var(--ease)}
.ex-modal[hidden]{display:none}
.ex-m-top{position:sticky;top:0;z-index:10;background:var(--paper);box-shadow:inset 0 -1px 0 var(--line);padding:max(12px,env(safe-area-inset-top)) clamp(14px,2.8vw,34px) 12px}
.ex-m-top-in{max-width:1360px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px}
.ex-m-left{display:flex;align-items:center;gap:10px;min-width:0}
.ex-m-crumb{font:500 13.5px/1 var(--sans);color:var(--ink3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ex-m-body{max-width:1360px;margin:0 auto;padding:clamp(18px,2.8vw,34px) clamp(14px,2.8vw,34px) 56px}
.ex-m-split{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(290px,390px);gap:clamp(22px,3.6vw,52px);align-items:start}
.ex-m-stage{display:grid;place-items:center;min-width:0;border-radius:var(--r);background:var(--raised);padding:clamp(12px,2vw,24px);box-shadow:inset 0 0 0 1px var(--line)}
.ex-m-stage img,.ex-m-stage video{max-width:100%;max-height:calc(100dvh - 180px);width:auto;height:auto;border-radius:0;display:block}
.ex-m-rail{display:grid;gap:18px;align-content:start;min-width:0;padding-top:4px}
.ex-m-rail h2{font:650 clamp(22px,2.2vw,30px)/1.12 var(--display);letter-spacing:-.03em;overflow-wrap:anywhere}
.ex-m-by{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;font:400 14px/1.4 var(--sans);color:var(--ink2)}
.ex-m-by a{color:var(--ink);font-weight:500;text-decoration:none;transition:color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.ex-m-by a:hover{text-decoration:underline;text-decoration-color:var(--edge);text-underline-offset:3px}}
.ex-m-acts{display:flex;flex-wrap:wrap;gap:8px}
.ex-m-group{display:grid;gap:8px}
.ex-m-label{font:500 12.5px/1 var(--sans);color:var(--ink3)}
.ex-m-palette{display:flex;flex-wrap:wrap;gap:8px}
.ex-m-sw{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 11px 0 7px;border:0;border-radius:999px;background:var(--pill);color:var(--ink);font:400 12.5px/1 var(--mono);cursor:pointer;transition:background-color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.ex-m-sw:hover{background:var(--pill-hover)}}
.ex-m-sw i{width:18px;height:18px;border-radius:50%;display:block;box-shadow:inset 0 0 0 1px rgba(0,0,0,.15)}
.ex-m-tags{display:flex;flex-wrap:wrap;gap:6px}
.ex-m-tag{height:30px;padding:0 12px;border:0;border-radius:999px;background:var(--pill);color:var(--ink2);font:500 13px/1 var(--sans);cursor:pointer;transition:background-color var(--t-quick) var(--ease),color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.ex-m-tag:hover{background:var(--pill-hover);color:var(--ink)}}
.ex-m-more{margin-top:44px;padding-top:28px;box-shadow:inset 0 1px 0 var(--line)}
.ex-m-more .ex-masonry{margin-top:16px}
@media(max-width:1239px){.ex-masonry{grid-template-columns:repeat(4,minmax(0,1fr));gap:22px}.ex-col{gap:22px}}
@media(max-width:959px){.ex-masonry{grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.ex-col{gap:18px}}
@media(max-width:900px){.ex-m-split{grid-template-columns:minmax(0,1fr);gap:20px}.ex-m-stage img,.ex-m-stage video{max-height:60dvh}}
@media(max-width:840px){.ex-topics{justify-content:flex-start}}
@media(max-width:640px){
.ex-nav{height:56px;padding:0 14px;gap:4px}
.ex-nav .ex-signin{position:relative;height:36px;padding:0 10px;font-size:13.5px}
.ex-nav .ex-signin::after,.ex-nav>.pill::after{content:"";position:absolute;inset:-4px 0}
.ex-nav>.pill{position:relative;height:36px;padding:0 12px;font-size:13px}
.ex-ethic{font-size:12px;padding:0 14px 4px}
.ex-main{padding:2px 14px 0}
.ex-masonry{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:18px}
.ex-col{gap:14px}
.ex-garden-card{width:244px}
.ex-shelf-track{gap:14px;padding-right:32px;-webkit-mask-image:linear-gradient(to right,#000 0,#000 calc(100% - 32px),transparent 100%);mask-image:linear-gradient(to right,#000 0,#000 calc(100% - 32px),transparent 100%)}
.ex-shelf-nav{display:none}
.ex-keep{height:36px;padding:0 12px;font-size:12.5px;top:8px;right:8px}
}
@media(hover:none),(pointer:coarse){
.ex-keep{top:8px;right:8px;width:36px;height:36px;padding:0;gap:0;border-radius:50%;background:rgba(15,15,14,.56);color:#fff;font-size:19px;opacity:.9}
.ex-keep::after{content:"";position:absolute;inset:-4px}
.ex-keep-txt{display:none}
}
@media(max-width:390px){.ex-nav{padding:0 12px;gap:2px}.ex-nav .ex-signin{padding:0 8px;font-size:13px}.ex-nav>.pill{height:36px;padding:0 10px;font-size:12.5px}}
`;

const safeHex = (h: string | undefined) => (typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h) ? h.toLowerCase() : '');

function renderStaffGardenFeature(g: StaffGardenMeta): string {
  const covers = (g.covers ?? []).slice(0, 3);
  const plates = [0, 1, 2].map(idx => {
    const c = covers[idx];
    const hex = safeHex(c?.palette) || safeHex(g.palette?.[idx]);
    const mat = hex ? ` style="background:color-mix(in srgb,${hex} 24%,var(--raised))"` : '';
    const img = c?.thumbUrl ? `<img src="${esc(c.thumbUrl)}" alt="${esc(c.title || g.title)}" loading="eager" decoding="async">` : '';
    return `<span class="ex-fplate s${idx}"${mat}>${img}</span>`;
  }).join('');
  const byline = [g.owner, g.updatedAt ? `Updated ${day(g.updatedAt)}` : ''].filter(Boolean).join(' · ');
  return `<button type="button" class="ex-feature-card" data-garden-card="${esc(g.handle)}"><span class="ex-fart">${plates}</span><span class="ex-fbody"><b>${esc(g.title)}</b><span class="ex-fnote">${esc(g.note)}</span><span class="ex-fby">${esc(byline)}</span><span class="ex-fmeta">${count(g.count, 'item')}</span></span></button>`;
}

function renderStaffGardenCard(g: StaffGardenMeta): string {
  const covers = (g.covers ?? []).slice(0, 3);
  const slices = [0, 1, 2].map(idx => {
    const c = covers[idx];
    const hex = safeHex(c?.palette) || safeHex(g.palette?.[idx]);
    const mat = hex ? ` style="background:color-mix(in srgb,${hex} 26%,var(--raised))"` : '';
    const img = c?.thumbUrl ? `<img src="${esc(c.thumbUrl)}" alt="${esc(c.title || g.title)}" loading="lazy" decoding="async">` : '';
    return `<span class="ex-tslice s${idx}"${mat}>${img}</span>`;
  }).join('');
  const byline = [g.owner, g.updatedAt ? `Updated ${day(g.updatedAt)}` : ''].filter(Boolean).join(' · ');
  return `<button type="button" class="ex-garden-card" data-garden-card="${esc(g.handle)}"><span class="ex-triptych">${slices}</span><span class="ex-gbody"><span class="ex-gtop"><b>${esc(g.title)}</b><span>${count(g.count, 'item')}</span></span><span class="ex-gnote">${esc(g.note)}</span><span class="ex-gby">${esc(byline)}</span></span></button>`;
}

function renderDiscoverCardSSR(s: Site, item: DiscoveryItem): string {
  const mediaSrc = item.kind === 'video' ? (item.mediaUrl || '') : (item.thumbUrl || item.mediaUrl || '');
  if (!mediaSrc) return '';
  const hex = safeHex(item.palette?.[0]);
  const w = item.width && item.width > 0 ? Math.round(item.width) : 4;
  const h = item.height && item.height > 0 ? Math.round(item.height) : 5;
  const bg = hex ? `;background:color-mix(in srgb,${hex} 24%,var(--raised))` : '';
  const absMedia = item.mediaUrl?.startsWith('/') ? `${s.origin}${item.mediaUrl}` : (item.mediaUrl || item.thumbUrl);
  const keepHref = keepSignupHref(absMedia, item.title || 'Untitled', item.sourceUrl || `${s.origin}/explore`);
  const media = item.kind === 'video'
    ? `<video src="${esc(item.mediaUrl)}${item.posterUrl ? '' : '#t=0.001'}"${item.posterUrl ? ` poster="${esc(item.posterUrl)}"` : ''} muted loop playsinline autoplay preload="metadata" aria-label="${esc(item.title)}"></video>${PLAY_GLYPH}`
    : `<img src="${esc(mediaSrc)}" alt="${esc(item.title)}" width="${w}" height="${h}" loading="lazy" decoding="async">`;
  const sub = item.creator ? `${item.creator} · ${item.sourceLabel}` : item.sourceLabel;
  return `<article class="ex-card" data-item-id="${esc(item.id)}" tabindex="0" role="button" aria-label="Inspect ${esc(item.title)}"><span class="ex-mat" style="aspect-ratio:${w}/${h}${bg}">${media}</span><a class="ex-keep" href="${esc(keepHref)}" aria-label="Keep ${esc(item.title)} in Ghast"><span class="ex-keep-plus" aria-hidden="true">+</span><span class="ex-keep-txt">Keep</span></a><span class="ex-veil"><b>${esc(item.title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span></article>`;
}

/**
 * Public logged-out visual Discovery front door (/explore): backed live by /api/discover + community public gardens.
 * Uses a per-request CSP nonce (no unsafe-inline scripts, zero inline event handlers).
 */
export function publicExplorePage(s: Site, opts: PublicExploreOptions): string {
  const { rooms, initial, query, nonce } = opts;
  const siteBase = s.home || 'https://ghast-site.eoinfr7.workers.dev';
  const abs = (p: string) => s.origin + p;
  const ogImg = s.card ? { src: '/og.png', w: 1200, h: 630, alt: 'Explore visual discovery on Ghast.' } : undefined;
  const activeTopic = query.source === 'arena' ? 'arena' : query.garden || 'all';
  const hasInitialFilter = !!(query.q || query.color || query.garden || query.source === 'arena');
  const boot = {
    origin: s.origin,
    q: query.q,
    color: safeHex(query.color) || '',
    garden: query.garden,
    source: query.source || 'all',
    gardens: initial.gardens ?? [],
    items: (initial.items ?? []).filter(it => Boolean(it && (it.thumbUrl || it.mediaUrl))),
    arenaChannels: initial.arenaChannels ?? [],
    profiles: initial.profiles ?? [],
    publicGardens: initial.publicGardens ?? [],
    hasMore: typeof initial.hasMore === 'boolean' ? initial.hasMore : (initial.items?.length ?? 0) >= 24,
  };
  const safeBoot = JSON.stringify(boot).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

  // Distribute initial SSR items across 5 columns for clean first paint before hydration.
  const cols: DiscoveryItem[][] = [[], [], [], [], []];
  const heights = [0, 0, 0, 0, 0];
  for (const item of boot.items) {
    let minI = 0;
    for (let i = 1; i < 5; i++) if (heights[i] < heights[minI]) minI = i;
    cols[minI].push(item);
    const ratio = item.width && item.height ? Math.min(2.2, Math.max(0.45, item.height / item.width)) : 1.25;
    heights[minI] += ratio;
  }
  const ssrColsHtml = cols.map(list => `<div class="ex-col">${list.map(it => renderDiscoverCardSSR(s, it)).join('')}</div>`).join('');

  const topicsHtml = EXPLORE_TOPICS.map(t => {
    const on = t.id === activeTopic;
    return `<button type="button" class="ex-topic" data-topic="${esc(t.id)}"${t.garden ? ` data-garden="${esc(t.garden)}"` : ''}${t.source ? ` data-source="${esc(t.source)}"` : ''} aria-pressed="${on ? 'true' : 'false'}">${esc(t.label)}</button>`;
  }).join('');

  const swatchesHtml = EXPLORE_SWATCHES.map(sw => {
    const on = boot.color === sw.hex;
    return `<button type="button" class="ex-sw" data-swatch="${sw.hex}" style="background:${sw.hex}" title="${esc(sw.name)} (${sw.hex.toUpperCase()})" aria-label="Filter by ${esc(sw.name)} ${sw.hex}" aria-pressed="${on ? 'true' : 'false'}"></button>`;
  }).join('');

  const gardens = boot.gardens ?? [];
  const lead = gardens[0];
  const featureHtml = lead ? renderStaffGardenFeature(lead) : '';
  const shelfHtml = gardens.slice(lead ? 1 : 0).map(renderStaffGardenCard).join('');
  const communityHtml = rooms.length
    ? `<section id="ex-comm" class="ex-comm" aria-label="Community public gardens"${hasInitialFilter ? ' hidden' : ''}><div class="ex-sec-head"><h2 class="ex-sec-title">Community gardens <span class="ex-sec-meta">${count(rooms.length, 'collection')}</span></h2><a class="label" href="/">All public rooms</a></div><div class="chans">${rooms.slice(0, 12).map((r, i) => chan(r, true, false, i < 4)).join('\n')}</div></section>`
    : '';

  const navRight = s.me
    ? `<a class="pill ink" href="/app/">Open Ghast</a>`
    : `<a class="ex-signin" href="/app/">Sign in</a><a class="pill ink" href="/app/?signup=1">Get Ghast</a>`;

  const footCols = [
    `<ul><li><a href="/explore">Explore</a></li><li><a href="/">Community rooms</a></li></ul>`,
    `<ul><li><a href="${esc(siteBase)}/download/">Mac</a></li><li><a href="${esc(siteBase)}/download/">Windows</a></li><li><a href="${esc(siteBase)}/download/">Linux</a></li></ul>`,
    `<ul><li><a href="${esc(siteBase)}/">About Ghast</a></li><li><a href="${esc(siteBase)}/manifesto/">Manifesto</a></li><li><a href="${esc(siteBase)}/pricing/">Pricing</a></li></ul>`,
    `<ul><li><a href="${esc(siteBase)}/privacy/">Privacy</a></li><li><a href="${esc(siteBase)}/terms/">Terms</a></li></ul>`,
  ];

  const script = `(function(){
var bootEl=document.getElementById('ex-boot');
if(!bootEl)return;
var boot;
try{boot=JSON.parse(bootEl.textContent||'{}');}catch(_){return;}
var origin=boot.origin||location.origin;
var state={q:boot.q||'',color:boot.color||'',garden:boot.garden||'',source:boot.source||'all',imageMatch:null,items:boot.items||[],gardens:boot.gardens||[],arenaChannels:boot.arenaChannels||[],profiles:boot.profiles||[],publicGardens:boot.publicGardens||[],offset:(boot.items||[]).length,hasMore:!!boot.hasMore,busy:false,loadingMore:false,stack:[],reqId:0};
var itemMap=new Map();
for(var i=0;i<state.items.length;i++)itemMap.set(state.items[i].id,state.items[i]);

var searchForm=document.getElementById('ex-search-form');
var qInput=document.getElementById('ex-q');
var clearBtn=document.getElementById('ex-clear');
var imgBtn=document.getElementById('ex-img-btn');
var imgFile=document.getElementById('ex-img-file');
var loupeBtn=document.getElementById('ex-loupe-btn');
var loupePop=document.getElementById('ex-loupe-pop');
var loupeClear=document.getElementById('ex-loupe-clear');
var colorNative=document.getElementById('ex-color-native');
var colorHexLabel=document.getElementById('ex-loupe-hex');
var colorApply=document.getElementById('ex-loupe-apply');
var topicsEl=document.getElementById('ex-topics');
var activeEl=document.getElementById('ex-active');
var progressEl=document.getElementById('ex-progress');
var statusEl=document.getElementById('ex-status');
var shelfSec=document.getElementById('ex-shelf');
var shelfTrack=document.getElementById('ex-shelf-track');
var peopleSec=document.getElementById('ex-people');
var peopleRow=document.getElementById('ex-people-row');
var pubRow=document.getElementById('ex-pub-row');
var arenaSec=document.getElementById('ex-arena');
var arenaRow=document.getElementById('ex-arena-row');
var commSec=document.getElementById('ex-comm');
var masonryEl=document.getElementById('ex-masonry');
var emptyEl=document.getElementById('ex-empty');
var moreWrap=document.getElementById('ex-more-wrap');
var moreBtn=document.getElementById('ex-more');
var modalEl=document.getElementById('ex-modal');
var mBack=document.getElementById('ex-m-back');
var mCrumb=document.getElementById('ex-m-crumb');
var mClose=document.getElementById('ex-m-close');
var mStage=document.getElementById('ex-m-stage');
var mRail=document.getElementById('ex-m-rail');
var mMore=document.getElementById('ex-m-more');
var mMoreGrid=document.getElementById('ex-m-more-grid');
var reducedMotion=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
var HEX=/^#[0-9a-f]{6}$/i;

function safeUrl(u){if(!u||typeof u!=='string')return '';if(u.startsWith('/api/')||u.startsWith('/files/')||u.startsWith('/app/'))return u;if(/^https?:\\/\\//i.test(u))return u;return '';}
function itemMediaSrc(item){if(!item)return '';return item.kind==='video'?safeUrl(item.mediaUrl):safeUrl(item.thumbUrl||item.mediaUrl);}
function matchesQuery(hay,rawQ,handle){
  var clean=(rawQ||'').trim().replace(/^@+/,'').toLowerCase();
  if(!clean)return false;
  var terms=clean.split(/\\s+/).filter(Boolean);
  if(!terms.length)return false;
  var low=String(hay||'').toLowerCase();
  var hLow=String(handle||'').toLowerCase();
  var words=low.split(/[^a-z0-9_]+/).filter(Boolean);
  for(var i=0;i<terms.length;i++){
    var t=terms[i],ok=false;
    if(t.length<=3){
      if(hLow&&hLow.indexOf(t)===0){ok=true;}
      else{for(var w=0;w<words.length;w++){if(words[w]===t){ok=true;break;}}}
    }else{
      ok=low.indexOf(t)!==-1;
    }
    if(!ok)return false;
  }
  return true;
}
function keepHref(item){
  var raw=item.mediaUrl||item.thumbUrl||'';
  var keepUrl=raw.startsWith('/')?(origin+raw):raw;
  var title=item.title||'Untitled';
  var src=(item.source==='staff'&&item.sourceLabel)?item.sourceLabel:(item.sourceUrl||(origin+'/explore'));
  return '/app/?signup=1&keep='+encodeURIComponent(keepUrl)+'&title='+encodeURIComponent(title)+'&source='+encodeURIComponent(src);
}
function colCount(){var w=window.innerWidth||1280;return w>=1240?5:w>=960?4:w>=640?3:2;}
var curCols=0;
var colEls=[];
var colHeights=[];

function handleStaticMosaicError(img){
  if(!img||!img.tagName||img.tagName!=='IMG')return;
  var inStatic=img.closest('.ex-tslice, #ex-comm .art');
  if(!inStatic)return;
  if(!img.dataset.retried&&img.src){
    img.dataset.retried='1';
    var retrySrc=img.src;
    setTimeout(function(){img.src=retrySrc;},600);
    return;
  }
  img.hidden=true;
  var artBox=img.closest('#ex-comm .art');
  if(artBox){
    var alive=artBox.querySelectorAll('img:not([hidden]), video');
    if(!alive.length){
      artBox.classList.remove('n1','n2','n3');
      artBox.classList.add('n0');
      if(!artBox.querySelector('.empty-mark')){
        var em=document.createElement('span');em.className='empty-mark';em.textContent='\\u2726';artBox.appendChild(em);
      }
    }
  }
}
document.addEventListener('error',function(e){handleStaticMosaicError(e.target);},true);

function buildCard(item,onInspect){
  var art=document.createElement('article');
  art.className='ex-card';
  art.setAttribute('data-item-id',item.id);
  art.tabIndex=0;
  art.setAttribute('role','button');
  art.setAttribute('aria-label','Inspect '+(item.title||'item'));

  var mat=document.createElement('span');
  mat.className='ex-mat';
  var hasDim=Boolean(item.width&&item.width>0&&item.height&&item.height>0);
  var w=hasDim?Math.round(item.width):4;
  var h=hasDim?Math.round(item.height):5;
  mat.style.aspectRatio=w+'/'+h;
  var hex=item.palette&&HEX.test(item.palette[0]||'')?item.palette[0]:'';
  if(hex)mat.style.background='color-mix(in srgb,'+hex+' 24%,var(--raised))';

  if(item.kind==='video'){
    var v=document.createElement('video');
    var vSrc=safeUrl(item.mediaUrl);
    v.src=item.posterUrl?vSrc:(vSrc?vSrc+'#t=0.001':'');
    if(item.posterUrl)v.poster=safeUrl(item.posterUrl);
    v.muted=true;v.loop=true;v.playsInline=true;v.preload='metadata';
    if(!reducedMotion)v.autoplay=true;
    v.setAttribute('aria-label',item.title||'Video');
    v.addEventListener('error',function(){art.hidden=true;});
    mat.appendChild(v);
    if(!reducedMotion){v.play().catch(function(){});}
    var pg=document.createElement('span');
    pg.className='vid-play';
    pg.setAttribute('aria-hidden','true');
    pg.innerHTML='<svg width="10" height="10" viewBox="0 0 12 12" fill="currentColor"><path d="M3.2 2.1v7.8L9.8 6 3.2 2.1Z"/></svg>';
    mat.appendChild(pg);
  }else{
    var img=document.createElement('img');
    var primarySrc=safeUrl(item.thumbUrl||item.mediaUrl);
    var fallbackSrc=safeUrl(item.mediaUrl);
    img.className='ex-loading';
    img.src=primarySrc;
    img.alt=item.title||'';
    img.width=w;img.height=h;
    img.loading='lazy';img.decoding='async';
    var hideCard=function(){
      art.hidden=true;
      if(!state.busy&&masonryEl.contains(art)){
        var visible=masonryEl.querySelector('.ex-card:not([hidden])');
        if(!visible)syncChrome();
      }
    };
    var onImgReady=function(){
      if(img.naturalWidth===0){hideCard();return;}
      if(!hasDim&&img.naturalWidth>0&&img.naturalHeight>0){
        mat.style.aspectRatio=img.naturalWidth+'/'+img.naturalHeight;
      }
      img.className='ex-loaded';
    };
    img.addEventListener('load',onImgReady);
    img.addEventListener('error',function(){
      if(!img.dataset.fallback&&fallbackSrc&&fallbackSrc!==primarySrc){
        img.dataset.fallback='1';
        img.src=fallbackSrc;
      }else if(!img.dataset.retried&&primarySrc){
        img.dataset.retried='1';
        setTimeout(function(){img.src=primarySrc;},600);
      }else{
        hideCard();
      }
    });
    if(img.complete&&img.naturalWidth>0)onImgReady();
    mat.appendChild(img);
  }
  art.appendChild(mat);

  var keep=document.createElement('a');
  keep.className='ex-keep';
  keep.href=keepHref(item);
  var kPlus=document.createElement('span');
  kPlus.className='ex-keep-plus';
  kPlus.setAttribute('aria-hidden','true');
  kPlus.textContent='+';
  var kTxt=document.createElement('span');
  kTxt.className='ex-keep-txt';
  kTxt.textContent='Keep';
  keep.appendChild(kPlus);
  keep.appendChild(kTxt);
  keep.setAttribute('aria-label','Keep '+(item.title||'item')+' in Ghast');
  keep.addEventListener('click',function(e){e.stopPropagation();});
  art.appendChild(keep);

  var veil=document.createElement('span');
  veil.className='ex-veil';
  var bt=document.createElement('b');
  bt.textContent=item.title||'Untitled';
  veil.appendChild(bt);
  var subText=item.creator?(item.creator+' \\u00b7 '+(item.sourceLabel||'')):(item.sourceLabel||'');
  if(subText){var sp=document.createElement('span');sp.textContent=subText;veil.appendChild(sp);}
  art.appendChild(veil);

  art.addEventListener('click',function(){onInspect(item);});
  art.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();onInspect(item);}});
  return art;
}

function renderSkeletonMasonry(){
  curCols=colCount();
  colEls=[];colHeights=[];
  masonryEl.textContent='';
  var ratios=['4/5','3/4','1/1','4/3','5/6','3/4','4/5','5/4','2/3','1/1','4/5','3/4'];
  for(var c=0;c<curCols;c++){
    var col=document.createElement('div');
    col.className='ex-col';
    masonryEl.appendChild(col);
    colEls.push(col);
    colHeights.push(0);
  }
  var count=Math.max(10,curCols*3);
  for(var i=0;i<count;i++){
    var minI=0;
    for(var k=1;k<colHeights.length;k++)if(colHeights[k]<colHeights[minI])minI=k;
    var sk=document.createElement('div');
    sk.className='ex-skel';
    sk.setAttribute('aria-hidden','true');
    var r=ratios[i%ratios.length];
    sk.style.aspectRatio=r;
    colEls[minI].appendChild(sk);
    var parts=r.split('/');
    colHeights[minI]+=(Number(parts[1])/Number(parts[0]))||1.2;
  }
}

function resetMasonry(list){
  curCols=colCount();
  colEls=[];colHeights=[];
  masonryEl.textContent='';
  for(var c=0;c<curCols;c++){
    var col=document.createElement('div');
    col.className='ex-col';
    masonryEl.appendChild(col);
    colEls.push(col);
    colHeights.push(0);
  }
  appendMasonry(list);
}
function appendMasonry(list){
  if(!colEls.length){resetMasonry(list);return;}
  for(var i=0;i<list.length;i++){
    var it=list[i];
    if(!itemMediaSrc(it))continue;
    var minI=0;
    for(var c=1;c<colHeights.length;c++)if(colHeights[c]<colHeights[minI])minI=c;
    colEls[minI].appendChild(buildCard(it,openDetail));
    var ratio=it.width&&it.height?Math.min(2.2,Math.max(0.45,it.height/it.width)):1.25;
    colHeights[minI]+=ratio;
  }
}

function syncUrl(){
  var p=new URLSearchParams();
  if(state.q)p.set('q',state.q);
  if(state.color)p.set('color',state.color);
  if(state.garden)p.set('garden',state.garden);
  if(state.source&&state.source!=='all')p.set('source',state.source);
  var qs=p.toString();
  var next=qs?('/explore?'+qs):'/explore';
  if(location.pathname+location.search!==next){
    try{history.replaceState(null,'',next);}catch(_){}
  }
}

function syncChrome(){
  var activeTopic=state.source==='arena'?'arena':(state.garden||'all');
  var btns=topicsEl.querySelectorAll('.ex-topic');
  for(var i=0;i<btns.length;i++){
    btns[i].setAttribute('aria-pressed',btns[i].getAttribute('data-topic')===activeTopic?'true':'false');
  }
  if(clearBtn)clearBtn.hidden=!(state.q||state.color);
  if(loupeClear)loupeClear.hidden=!state.color;
  if(loupeBtn){
    loupeBtn.textContent='';
    if(state.color&&HEX.test(state.color)){
      var dot=document.createElement('span');
      dot.className='ex-loupe-dot';
      dot.style.background=state.color;
      loupeBtn.appendChild(dot);
      loupeBtn.setAttribute('aria-label','Active colour filter '+state.color);
    }else{
      loupeBtn.innerHTML='${LOUPE_ICON}';
      loupeBtn.setAttribute('aria-label','Open Colour Loupe');
    }
  }
  var sws=loupePop.querySelectorAll('.ex-sw');
  for(var j=0;j<sws.length;j++){
    sws[j].setAttribute('aria-pressed',sws[j].getAttribute('data-swatch')===state.color?'true':'false');
  }
  if(colorHexLabel)colorHexLabel.textContent=state.color?state.color.toUpperCase():'Any colour';
  if(colorNative&&state.color&&HEX.test(state.color))colorNative.value=state.color;

  var filtered=!!(state.q||state.color||state.garden||state.source==='arena');
  if(shelfSec)shelfSec.hidden=filtered||!state.gardens.length;
  if(commSec)commSec.hidden=filtered;

  if(progressEl)progressEl.classList.toggle('on',!!state.busy);
  if(statusEl){
    if(state.busy){
      statusEl.textContent=state.q?('Searching \\u201c'+state.q+'\\u201d\\u2026'):state.color?('Matching '+state.color.toUpperCase()+'\\u2026'):'Updating\\u2026';
      statusEl.hidden=false;
    }else{
      statusEl.textContent='';
      statusEl.hidden=true;
    }
  }

  activeEl.textContent='';
  if(filtered){
    if(state.imageMatch&&state.color){
      var imChip=document.createElement('button');
      imChip.type='button';imChip.className='ex-chip';
      var imPic=document.createElement('img');imPic.className='ex-chip-thumb';imPic.src=state.imageMatch.thumb;imPic.alt='';
      imChip.appendChild(imPic);
      imChip.appendChild(document.createTextNode('Visual match \\u00d7'));
      imChip.addEventListener('click',function(){state.imageMatch=null;state.color='';fetchDiscover(false);});
      activeEl.appendChild(imChip);
    }else if(state.color){
      var cChip=document.createElement('button');
      cChip.type='button';cChip.className='ex-chip';
      var cd=document.createElement('span');cd.className='ex-chip-dot';cd.style.background=state.color;
      cChip.appendChild(cd);
      cChip.appendChild(document.createTextNode(state.color.toUpperCase()+' \\u00d7'));
      cChip.addEventListener('click',function(){state.color='';fetchDiscover(false);});
      activeEl.appendChild(cChip);
    }
    if(state.garden){
      var gm=state.gardens.find(function(g){return g.handle===state.garden;});
      var gChip=document.createElement('button');
      gChip.type='button';gChip.className='ex-chip';
      gChip.textContent=(gm?gm.title:state.garden)+' \\u00d7';
      gChip.addEventListener('click',function(){state.garden='';fetchDiscover(false);});
      activeEl.appendChild(gChip);
      if(gm&&gm.note){
        var gn=document.createElement('span');gn.className='ex-garden-note';gn.textContent=gm.note;
        activeEl.appendChild(gn);
      }
    }
    if(state.source==='arena'){
      var aChip=document.createElement('button');
      aChip.type='button';aChip.className='ex-chip';
      aChip.textContent='Are.na \\u00d7';
      aChip.addEventListener('click',function(){state.source='all';fetchDiscover(false);});
      activeEl.appendChild(aChip);
    }
  }
  activeEl.hidden=!activeEl.childNodes.length;

  var matchedProfiles=[];
  var matchedGardens=[];
  if(!state.busy&&state.q){
    for(var mp=0;mp<(state.profiles||[]).length;mp++){
      var candP=state.profiles[mp];
      if(matchesQuery([candP.handle,candP.name,candP.bio].join(' '),state.q,candP.handle))matchedProfiles.push(candP);
    }
    for(var mg=0;mg<(state.publicGardens||[]).length;mg++){
      var candG=state.publicGardens[mg];
      if(matchesQuery([candG.handle,candG.name,candG.slug,candG.title,candG.note].join(' '),state.q,candG.handle))matchedGardens.push(candG);
    }
  }

  if(peopleSec&&peopleRow&&pubRow){
    peopleRow.textContent='';
    pubRow.textContent='';
    var showPeople=Boolean(state.q)&&!state.busy&&(matchedProfiles.length>0||matchedGardens.length>0);
    if(showPeople){
      for(var pi=0;pi<matchedProfiles.length;pi++){
        var pr=matchedProfiles[pi];
        var pa=document.createElement('a');
        pa.className='ex-person-pill';
        pa.href=safeUrl(pr.url)||('/'+encodeURIComponent(pr.handle));
        var av=document.createElement('span');av.className='ex-person-av';
        var monogram=(pr.name||pr.handle||'?').slice(0,2).toUpperCase();
        var avSrc=safeUrl(pr.avatarUrl);
        if(avSrc){
          (function(avEl,src,mono){
            var pimg=document.createElement('img');pimg.src=src;pimg.alt='';
            pimg.addEventListener('error',function(){avEl.textContent=mono;});
            avEl.appendChild(pimg);
          })(av,avSrc,monogram);
        }else{
          av.textContent=monogram;
        }
        var pm=document.createElement('span');pm.className='ex-person-meta';
        var pb=document.createElement('b');pb.textContent=pr.name||pr.handle;
        var ps=document.createElement('span');ps.textContent='@'+pr.handle+(pr.roomCount>0?' \\u00b7 '+pr.roomCount+(pr.roomCount===1?' garden':' gardens'):'');
        pm.appendChild(pb);pm.appendChild(ps);pa.appendChild(av);pa.appendChild(pm);
        peopleRow.appendChild(pa);
      }
      peopleRow.hidden=matchedProfiles.length===0;
      for(var gi=0;gi<matchedGardens.length;gi++){
        var gd=matchedGardens[gi];
        var ga=document.createElement('a');
        ga.className='ex-pub-card';
        ga.href=safeUrl(gd.url)||('/'+encodeURIComponent(gd.handle)+'/'+encodeURIComponent(gd.slug));
        var th=document.createElement('span');th.className='ex-pub-thumb';
        var validCovers=[];
        for(var ci=0;ci<(gd.covers||[]).length;ci++){
          var cu=safeUrl(gd.covers[ci]);
          if(cu)validCovers.push(cu);
        }
        if(validCovers.length){
          (function(thEl,list){
            var idx=0;
            var gimg=document.createElement('img');gimg.alt='';gimg.decoding='async';
            var tryNext=function(){
              idx++;
              if(idx<list.length){gimg.src=list[idx];}
              else{thEl.textContent='\\u2726';}
            };
            gimg.addEventListener('error',tryNext);
            gimg.addEventListener('load',function(){if(gimg.naturalWidth===0)tryNext();});
            gimg.src=list[0];
            thEl.appendChild(gimg);
          })(th,validCovers);
        }else{
          th.textContent='\\u2726';
        }
        var gcopy=document.createElement('span');gcopy.className='ex-arena-copy';
        var gb=document.createElement('b');gb.textContent=gd.title||gd.slug;
        var gs=document.createElement('span');gs.textContent='@'+gd.handle+' \\u00b7 '+(gd.count||0)+(gd.count===1?' item':' items');
        gcopy.appendChild(gb);gcopy.appendChild(gs);ga.appendChild(th);ga.appendChild(gcopy);
        pubRow.appendChild(ga);
      }
      pubRow.hidden=matchedGardens.length===0;
      peopleSec.hidden=false;
    }else{
      peopleSec.hidden=true;
    }
  }

  arenaRow.textContent='';
  if(!state.busy&&state.arenaChannels&&state.arenaChannels.length){
    for(var k=0;k<state.arenaChannels.length;k++){
      var ch=state.arenaChannels[k];
      var a=document.createElement('a');
      a.className='ex-arena-card';
      a.href=safeUrl(ch.url)||'https://www.are.na/';
      a.target='_blank';a.rel='nofollow noopener noreferrer';
      var copy=document.createElement('span');copy.className='ex-arena-copy';
      var b=document.createElement('b');b.textContent=ch.title||ch.slug;
      var sMeta=document.createElement('span');sMeta.textContent=(ch.author?'@'+ch.author+' \\u00b7 ':'')+(ch.length||0)+' blocks';
      copy.appendChild(b);copy.appendChild(sMeta);a.appendChild(copy);
      var ext=document.createElement('span');ext.className='label';ext.textContent='\\u2197';
      a.appendChild(ext);
      arenaRow.appendChild(a);
    }
    arenaSec.hidden=false;
  }else{
    arenaSec.hidden=true;
  }

  var visibleCards=masonryEl.querySelectorAll('.ex-card:not([hidden])').length;
  var hasCommunityHits=Boolean(state.q)&&(matchedProfiles.length>0||matchedGardens.length>0);
  emptyEl.hidden=state.busy||visibleCards>0||(state.arenaChannels&&state.arenaChannels.length>0)||hasCommunityHits;
  moreWrap.hidden=state.busy||!state.hasMore||visibleCards===0;
  moreBtn.disabled=state.loadingMore;
  moreBtn.textContent=state.loadingMore?'Loading\\u2026':'Load more';
}

function buildDiscoverUrl(offset){
  var p=new URLSearchParams();
  if(state.q)p.set('q',state.q);
  if(state.color)p.set('color',state.color);
  if(state.garden)p.set('garden',state.garden);
  if(state.source&&state.source!=='all')p.set('source',state.source);
  p.set('limit','36');
  if(offset>0)p.set('offset',String(offset));
  return '/api/discover?'+p.toString();
}

function fetchDiscover(append){
  var rid=++state.reqId;
  var prevItems=state.items.slice();
  if(append){
    state.loadingMore=true;
  }else{
    state.busy=true;state.offset=0;
    masonryEl.classList.add('busy');
    masonryEl.setAttribute('aria-busy','true');
    renderSkeletonMasonry();
  }
  syncUrl();syncChrome();
  fetch(buildDiscoverUrl(append?state.offset:0),{headers:{accept:'application/json'}})
    .then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json();})
    .then(function(data){
      if(rid!==state.reqId)return;
      if(Array.isArray(data.gardens)&&data.gardens.length)state.gardens=data.gardens;
      var incoming=Array.isArray(data.items)?data.items.filter(function(it){return Boolean(itemMediaSrc(it));}):[];
      if(append){
        var fresh=[];
        for(var i=0;i<incoming.length;i++){
          if(!itemMap.has(incoming[i].id)){
            itemMap.set(incoming[i].id,incoming[i]);
            state.items.push(incoming[i]);
            fresh.push(incoming[i]);
          }
        }
        state.offset+=incoming.length;
        state.hasMore=typeof data.hasMore==='boolean'?data.hasMore:(fresh.length>0&&incoming.length>=24);
        appendMasonry(fresh);
      }else{
        itemMap.clear();
        state.items=[];
        for(var j=0;j<incoming.length;j++){
          if(!itemMap.has(incoming[j].id)){itemMap.set(incoming[j].id,incoming[j]);state.items.push(incoming[j]);}
        }
        state.arenaChannels=Array.isArray(data.arenaChannels)?data.arenaChannels:[];
        state.profiles=Array.isArray(data.profiles)?data.profiles:[];
        state.publicGardens=Array.isArray(data.publicGardens)?data.publicGardens:[];
        state.offset=incoming.length;
        state.hasMore=typeof data.hasMore==='boolean'?data.hasMore:(incoming.length>=24);
        resetMasonry(state.items);
      }
      state.busy=false;state.loadingMore=false;
      masonryEl.classList.remove('busy');
      masonryEl.removeAttribute('aria-busy');
      syncChrome();
    })
    .catch(function(){
      if(rid!==state.reqId)return;
      state.busy=false;state.loadingMore=false;
      masonryEl.classList.remove('busy');
      masonryEl.removeAttribute('aria-busy');
      if(!append){state.items=prevItems;resetMasonry(state.items);}
      syncChrome();
    });
}

function renderModal(){
  var item=state.stack[state.stack.length-1];
  if(!item){modalEl.hidden=true;document.body.style.overflow='';return;}
  modalEl.hidden=false;
  document.body.style.overflow='hidden';
  modalEl.scrollTop=0;
  mBack.hidden=state.stack.length<=1;
  var gTag=item.garden?('@'+item.garden):'';
  var sTag=item.sourceLabel||'';
  mCrumb.textContent=gTag&&sTag&&sTag.toLowerCase()!==gTag.toLowerCase()?(gTag+' \\u00b7 '+sTag):(gTag||sTag||'Ghast');

  mStage.textContent='';
  var hex=item.palette&&HEX.test(item.palette[0]||'')?item.palette[0]:'';
  mStage.style.background=hex?('color-mix(in srgb,'+hex+' 16%,var(--raised))'):'var(--raised)';
  if(item.kind==='video'){
    var v=document.createElement('video');
    v.src=safeUrl(item.mediaUrl);
    if(item.posterUrl)v.poster=safeUrl(item.posterUrl);
    v.controls=true;v.muted=true;v.loop=true;v.playsInline=true;
    if(!reducedMotion)v.autoplay=true;
    mStage.appendChild(v);
  }else{
    var img=document.createElement('img');
    img.src=safeUrl(item.mediaUrl||item.thumbUrl);
    img.alt=item.title||'';
    mStage.appendChild(img);
  }

  mRail.textContent='';
  var h2=document.createElement('h2');h2.textContent=item.title||'Untitled';mRail.appendChild(h2);
  var by=document.createElement('div');by.className='ex-m-by';
  if(item.creator){var cr=document.createElement('span');cr.textContent=item.creator;by.appendChild(cr);}
  if(item.sourceUrl&&safeUrl(item.sourceUrl)){
    var sl=document.createElement('a');sl.href=safeUrl(item.sourceUrl);sl.target='_blank';sl.rel='nofollow noopener noreferrer';
    sl.textContent=(item.sourceLabel||'Source')+' \\u2197';
    by.appendChild(sl);
  }else if(item.sourceLabel){
    var sp=document.createElement('span');sp.textContent=item.sourceLabel;by.appendChild(sp);
  }
  mRail.appendChild(by);

  var acts=document.createElement('div');acts.className='ex-m-acts';
  var keepBtn=document.createElement('a');keepBtn.className='pill keep';keepBtn.href=keepHref(item);keepBtn.textContent='+ Keep in Ghast';
  acts.appendChild(keepBtn);
  if(item.garden){
    var gBtn=document.createElement('button');gBtn.type='button';gBtn.className='pill';gBtn.textContent='@'+item.garden;
    gBtn.addEventListener('click',function(){closeDetail();state.garden=item.garden;state.source='all';fetchDiscover(false);});
    acts.appendChild(gBtn);
  }
  mRail.appendChild(acts);

  if(Array.isArray(item.palette)&&item.palette.length){
    var pg=document.createElement('div');pg.className='ex-m-group';
    var pl=document.createElement('span');pl.className='ex-m-label';pl.textContent='Palette';pg.appendChild(pl);
    var prow=document.createElement('div');prow.className='ex-m-palette';
    for(var i=0;i<item.palette.length;i++){
      var swHex=item.palette[i];
      if(!HEX.test(swHex))continue;
      (function(hx){
        var btn=document.createElement('button');btn.type='button';btn.className='ex-m-sw';
        var dot=document.createElement('i');dot.style.background=hx;btn.appendChild(dot);
        var lb=document.createElement('span');lb.textContent=hx.toUpperCase();btn.appendChild(lb);
        btn.addEventListener('click',function(){closeDetail();state.color=hx.toLowerCase();fetchDiscover(false);});
        prow.appendChild(btn);
      })(swHex);
    }
    pg.appendChild(prow);mRail.appendChild(pg);
  }

  if(Array.isArray(item.tags)&&item.tags.length){
    var tg=document.createElement('div');tg.className='ex-m-group';
    var tl=document.createElement('span');tl.className='ex-m-label';tl.textContent='Tags';tg.appendChild(tl);
    var trow=document.createElement('div');trow.className='ex-m-tags';
    for(var t=0;t<Math.min(8,item.tags.length);t++){
      (function(tag){
        var btn=document.createElement('button');btn.type='button';btn.className='ex-m-tag';btn.textContent=tag;
        btn.addEventListener('click',function(){closeDetail();state.q=tag;qInput.value=tag;fetchDiscover(false);});
        trow.appendChild(btn);
      })(item.tags[t]);
    }
    tg.appendChild(trow);mRail.appendChild(tg);
  }

  mMoreGrid.textContent='';
  mMore.hidden=false;
  var simTarget=item.id;
  fetch('/api/discover?similar='+encodeURIComponent(item.id)+'&limit=15',{headers:{accept:'application/json'}})
    .then(function(r){return r.ok?r.json():null;})
    .then(function(data){
      if(!state.stack.length||state.stack[state.stack.length-1].id!==simTarget)return;
      var simItems=data&&Array.isArray(data.items)?data.items.filter(function(si){return Boolean(itemMediaSrc(si));}):[];
      if(!simItems.length){mMore.hidden=true;return;}
      var mc=colCount();
      var mCols=[];var mH=[];
      mMoreGrid.textContent='';
      for(var c=0;c<mc;c++){var col=document.createElement('div');col.className='ex-col';mMoreGrid.appendChild(col);mCols.push(col);mH.push(0);}
      for(var k=0;k<simItems.length;k++){
        var si=simItems[k];
        var minI=0;for(var x=1;x<mH.length;x++)if(mH[x]<mH[minI])minI=x;
        mCols[minI].appendChild(buildCard(si,pushDetail));
        mH[minI]+=si.width&&si.height?Math.min(2.2,Math.max(0.45,si.height/si.width)):1.25;
      }
    }).catch(function(){mMore.hidden=true;});
}

function openDetail(item){state.stack=[item];renderModal();}
function pushDetail(item){state.stack.push(item);renderModal();}
function closeDetail(){state.stack=[];renderModal();}

var searchTimer=null;
qInput.addEventListener('input',function(){
  state.q=qInput.value.trim();
  if(progressEl)progressEl.classList.add('on');
  clearTimeout(searchTimer);
  searchTimer=setTimeout(function(){fetchDiscover(false);},260);
});
document.getElementById('ex-search-form').addEventListener('submit',function(e){
  e.preventDefault();
  clearTimeout(searchTimer);
  state.q=qInput.value.trim();
  fetchDiscover(false);
});
clearBtn.addEventListener('click',function(){
  state.q='';state.color='';state.imageMatch=null;qInput.value='';qInput.focus();fetchDiscover(false);
});
function matchImageFile(file){
  if(!file||!/^image\\//.test(file.type||''))return;
  function processSource(srcEl,sw,sh){
    try{
      var c=document.createElement('canvas');c.width=40;c.height=40;
      var ctx=c.getContext('2d');if(!ctx)return;
      ctx.drawImage(srcEl,0,0,40,40);
      var d=ctx.getImageData(0,0,40,40).data;
      var bins=new Map();
      for(var i=0;i<d.length;i+=4){
        if(d[i+3]<128)continue;
        var r=d[i],g=d[i+1],b=d[i+2];
        var mx=Math.max(r,g,b),mn=Math.min(r,g,b),sat=mx?(mx-mn)/mx:0;
        var qr=Math.round(r/32)*32,qg=Math.round(g/32)*32,qb=Math.round(b/32)*32;
        var key=qr+','+qg+','+qb;
        var w=1+sat*2.4;
        var prev=bins.get(key)||{w:0,r:0,g:0,b:0};
        prev.w+=w;prev.r+=r*w;prev.g+=g*w;prev.b+=b*w;
        bins.set(key,prev);
      }
      var best=null;
      bins.forEach(function(v){if(!best||v.w>best.w)best=v;});
      var toHex=function(n){return Math.max(0,Math.min(255,Math.round(n))).toString(16).padStart(2,'0');};
      var hex=best?('#'+toHex(best.r/best.w)+toHex(best.g/best.w)+toHex(best.b/best.w)):'#6b6b68';
      var tc=document.createElement('canvas');tc.width=48;tc.height=48;
      var tctx=tc.getContext('2d');
      var side=Math.min(sw||1,sh||1);
      tctx.drawImage(srcEl,((sw||1)-side)/2,((sh||1)-side)/2,side,side,0,0,48,48);
      var thumb=tc.toDataURL('image/jpeg',0.72);
      state.imageMatch={thumb:thumb,hex:hex};
      state.color=hex;
      loupePop.hidden=true;loupeBtn.setAttribute('aria-expanded','false');
      fetchDiscover(false);
    }catch(_){}
  }
  if(typeof createImageBitmap==='function'){
    createImageBitmap(file).then(function(bmp){
      try{processSource(bmp,bmp.width,bmp.height);}finally{if(bmp.close)bmp.close();}
    }).catch(function(){
      var fr=new FileReader();
      fr.onload=function(){var img=new Image();img.onload=function(){processSource(img,img.naturalWidth,img.naturalHeight);};img.src=String(fr.result||'');};
      fr.readAsDataURL(file);
    });
  }else{
    var fr=new FileReader();
    fr.onload=function(){var img=new Image();img.onload=function(){processSource(img,img.naturalWidth,img.naturalHeight);};img.src=String(fr.result||'');};
    fr.readAsDataURL(file);
  }
}
if(imgBtn&&imgFile){
  imgBtn.addEventListener('click',function(){imgFile.click();});
  imgFile.addEventListener('change',function(){if(imgFile.files&&imgFile.files[0])matchImageFile(imgFile.files[0]);imgFile.value='';});
}
if(searchForm){
  searchForm.addEventListener('dragover',function(e){if(e.dataTransfer&&e.dataTransfer.types&&Array.prototype.indexOf.call(e.dataTransfer.types,'Files')!==-1){e.preventDefault();searchForm.classList.add('drag-over');}});
  searchForm.addEventListener('dragleave',function(){searchForm.classList.remove('drag-over');});
  searchForm.addEventListener('drop',function(e){searchForm.classList.remove('drag-over');if(e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0]){e.preventDefault();matchImageFile(e.dataTransfer.files[0]);}});
}
var PROMPTS=["Try 'sunset film'","Try 'brutalist concrete'","Try 'quiet interiors'","Try 'woodblock print'","Try 'ceramic vessel'"];
var promptIdx=0;
if(!reducedMotion&&qInput){
  setInterval(function(){
    if(document.activeElement===qInput||qInput.value)return;
    promptIdx=(promptIdx+1)%PROMPTS.length;
    qInput.placeholder=PROMPTS[promptIdx];
  },4500);
}
loupeBtn.addEventListener('click',function(e){
  e.stopPropagation();
  loupePop.hidden=!loupePop.hidden;
  loupeBtn.setAttribute('aria-expanded',loupePop.hidden?'false':'true');
});
loupePop.addEventListener('click',function(e){
  var sw=e.target.closest('[data-swatch]');
  if(sw){
    state.imageMatch=null;
    state.color=sw.getAttribute('data-swatch')||'';
    loupePop.hidden=true;loupeBtn.setAttribute('aria-expanded','false');
    fetchDiscover(false);
  }
});
loupeClear.addEventListener('click',function(){
  state.imageMatch=null;state.color='';loupePop.hidden=true;loupeBtn.setAttribute('aria-expanded','false');fetchDiscover(false);
});
colorNative.addEventListener('input',function(){
  if(colorHexLabel)colorHexLabel.textContent=colorNative.value.toUpperCase();
});
colorApply.addEventListener('click',function(){
  if(HEX.test(colorNative.value)){
    state.imageMatch=null;
    state.color=colorNative.value.toLowerCase();
    loupePop.hidden=true;loupeBtn.setAttribute('aria-expanded','false');
    fetchDiscover(false);
  }
});
document.addEventListener('click',function(e){
  if(!loupePop.hidden&&!loupePop.contains(e.target)&&!loupeBtn.contains(e.target)){
    loupePop.hidden=true;loupeBtn.setAttribute('aria-expanded','false');
  }
});
topicsEl.addEventListener('click',function(e){
  var btn=e.target.closest('.ex-topic');
  if(!btn)return;
  var topic=btn.getAttribute('data-topic');
  if(topic==='all'){state.garden='';state.source='all';}
  else if(topic==='arena'){state.garden='';state.source='arena';}
  else{state.garden=btn.getAttribute('data-garden')||'';state.source='all';}
  fetchDiscover(false);
});
function syncShelfFade(){
  if(!shelfTrack)return;
  var atEnd=shelfTrack.scrollLeft+shelfTrack.clientWidth>=shelfTrack.scrollWidth-4;
  shelfTrack.classList.toggle('ex-shelf-end',atEnd);
}
if(shelfTrack){
  shelfTrack.addEventListener('click',function(e){
    var card=e.target.closest('[data-garden-card]');
    if(!card)return;
    state.garden=card.getAttribute('data-garden-card')||'';
    state.source='all';
    fetchDiscover(false);
  });
  shelfTrack.addEventListener('scroll',syncShelfFade,{passive:true});
  syncShelfFade();
}
var sPrev=document.getElementById('ex-shelf-prev'),sNext=document.getElementById('ex-shelf-next');
if(sPrev&&shelfTrack)sPrev.addEventListener('click',function(){shelfTrack.scrollBy({left:-580,behavior:reducedMotion?'auto':'smooth'});});
if(sNext&&shelfTrack)sNext.addEventListener('click',function(){shelfTrack.scrollBy({left:580,behavior:reducedMotion?'auto':'smooth'});});
moreBtn.addEventListener('click',function(){if(!state.loadingMore&&state.hasMore)fetchDiscover(true);});
var resetBtn=document.getElementById('ex-reset');
if(resetBtn)resetBtn.addEventListener('click',function(){state.q='';state.color='';state.imageMatch=null;state.garden='';state.source='all';qInput.value='';fetchDiscover(false);});
mClose.addEventListener('click',closeDetail);
mBack.addEventListener('click',function(){if(state.stack.length>1){state.stack.pop();renderModal();}});
document.addEventListener('keydown',function(e){
  if(e.key==='Escape'){
    if(!modalEl.hidden){closeDetail();return;}
    if(!loupePop.hidden){loupePop.hidden=true;loupeBtn.setAttribute('aria-expanded','false');}
    return;
  }
  if(!modalEl.hidden&&(e.key==='ArrowRight'||e.key==='ArrowLeft')){
    var cur=state.stack[state.stack.length-1];
    if(!cur||!state.items.length)return;
    var idx=state.items.findIndex(function(x){return x.id===cur.id;});
    if(idx<0)return;
    e.preventDefault();
    var nextIdx=(idx+(e.key==='ArrowRight'?1:-1)+state.items.length)%state.items.length;
    state.stack[state.stack.length-1]=state.items[nextIdx];
    renderModal();
    return;
  }
  if(e.key==='/'&&modalEl.hidden&&document.activeElement!==qInput&&!/INPUT|TEXTAREA|SELECT/.test((document.activeElement&&document.activeElement.tagName)||'')){
    e.preventDefault();qInput.focus();qInput.select();
  }
});
window.addEventListener('resize',function(){syncShelfFade();if(colCount()!==curCols&&state.items.length&&!state.busy)resetMasonry(state.items);});

// Clean up any static mosaic images that failed before script hydration.
var staticImgs=document.querySelectorAll('.ex-tslice img, #ex-comm .art img');
for(var si=0;si<staticImgs.length;si++){if(staticImgs[si].complete&&staticImgs[si].naturalWidth===0)handleStaticMosaicError(staticImgs[si]);}

// Hydrate initial masonry immediately at the exact viewport column count, then fetch live federated results when pre-filtered.
resetMasonry(state.items);
syncChrome();
if(${hasInitialFilter ? 'true' : 'false'}){fetchDiscover(false);}
})();`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Explore · Ghast</title>
<meta name="description" content="Visual discovery, curated gardens, and open archives on Ghast. Free forever, 10 GB synced, zero ads, never trained on.">
<link rel="canonical" href="${esc(abs('/explore'))}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#fbfbf9" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0f0f0e" media="(prefers-color-scheme: dark)">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Ghast">
<meta property="og:title" content="Explore · Ghast">
<meta property="og:description" content="Visual discovery, curated gardens, and open archives on Ghast. Free forever, 10 GB synced, zero ads, never trained on.">
<meta property="og:url" content="${esc(abs('/explore'))}">
${ogImg ? `<meta property="og:image" content="${esc(abs(ogImg.src))}">\n<meta property="og:image:width" content="${ogImg.w}">\n<meta property="og:image:height" content="${ogImg.h}">\n<meta property="og:image:alt" content="${esc(ogImg.alt)}">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:image" content="${esc(abs(ogImg.src))}">` : '<meta name="twitter:card" content="summary">'}
<meta name="twitter:title" content="Explore · Ghast">
<meta name="twitter:description" content="Visual discovery, curated gardens, and open archives on Ghast.">
${s.icon ? '<link rel="icon" href="/favicon.svg" type="image/svg+xml">\n' : ''}<style>${s.fonts ? FONTS : ''}${CSS}${EXPLORE_CSS}</style>
</head>
<body>
<a class="skip" href="#main">Skip to explore</a>
<header class="ex-nav">
  <a class="brand" href="${s.home ? esc(s.home + '/') : '/'}" aria-label="Ghast, home">${mark(22)}<span>Ghast</span></a>
  ${navRight}
</header>
<p class="ex-ethic">Free forever · 10 GB synced · zero ads · never trained on</p>
<main id="main" class="ex-main">
  <section class="ex-head" aria-label="Search and filter discovery">
    <div class="ex-search-wrap">
      <form id="ex-search-form" class="ex-search-pill" role="search">
        <span class="ex-search-ico">${SEARCH_ICON}</span>
        <input id="ex-q" class="ex-q" type="search" name="q" value="${esc(query.q)}" placeholder="Search photos, films, people…" aria-label="Search photos, films, people, or gardens" autocomplete="off">
        <button type="button" id="ex-clear" class="ex-ico-btn" aria-label="Clear search"${query.q || boot.color ? '' : ' hidden'}>${CLOSE_X}</button>
        <input id="ex-img-file" type="file" accept="image/*" hidden>
        <button type="button" id="ex-img-btn" class="ex-ico-btn" aria-label="Search by image" title="Search by image"><svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6V4.5A1.5 1.5 0 0 1 4.5 3H6M12 3h1.5A1.5 1.5 0 0 1 15 4.5V6M15 12v1.5a1.5 1.5 0 0 1-1.5 1.5H12M6 15H4.5A1.5 1.5 0 0 1 3 13.5V12"/><circle cx="9" cy="9" r="2.4"/></svg></button>
        <button type="button" id="ex-loupe-btn" class="ex-ico-btn" aria-label="Open Colour Loupe" aria-expanded="false" aria-controls="ex-loupe-pop">${boot.color ? `<span class="ex-loupe-dot" style="background:${esc(boot.color)}"></span>` : LOUPE_ICON}</button>
      </form>
      <div id="ex-loupe-pop" class="ex-loupe-pop" role="dialog" aria-label="Colour Loupe" hidden>
        <div class="ex-loupe-head"><span>Colour loupe</span><button type="button" id="ex-loupe-clear" class="ex-loupe-clear"${boot.color ? '' : ' hidden'}>Clear</button></div>
        <div class="ex-swatches">${swatchesHtml}</div>
        <div class="ex-loupe-custom"><input type="color" id="ex-color-native" value="${esc(boot.color || '#356b9c')}" aria-label="Pick any colour"><span id="ex-loupe-hex" class="ex-loupe-hex">${boot.color ? esc(boot.color.toUpperCase()) : 'Any colour'}</span><button type="button" id="ex-loupe-apply" class="ex-loupe-apply">Match</button></div>
      </div>
    </div>
    <nav id="ex-topics" class="ex-topics" aria-label="Topics">${topicsHtml}</nav>
    <div id="ex-active" class="ex-active" hidden></div>
    <div id="ex-progress" class="ex-progress" aria-hidden="true"></div>
    <p id="ex-status" class="ex-status" role="status" aria-live="polite" hidden></p>
  </section>

  <section id="ex-feature" class="ex-feature"${hasInitialFilter || !featureHtml ? ' hidden' : ''} aria-label="The garden to open first">${featureHtml}</section>

  <section id="ex-shelf" class="ex-sec" aria-label="Curated by Ghast"${hasInitialFilter || !shelfHtml ? ' hidden' : ''}>
    <div class="ex-sec-head">
      <h2 class="ex-sec-title">Curated by Ghast <span class="ex-sec-meta">${count(boot.gardens.length, 'garden')}</span></h2>
      <div class="ex-shelf-nav">
        <button type="button" id="ex-shelf-prev" class="ex-shelf-btn" aria-label="Scroll curated gardens left">${ARROW('l')}</button>
        <button type="button" id="ex-shelf-next" class="ex-shelf-btn" aria-label="Scroll curated gardens right">${ARROW('r')}</button>
      </div>
    </div>
    <div id="ex-shelf-track" class="ex-shelf-track">${shelfHtml}</div>
  </section>

  <section id="ex-people" class="ex-sec" aria-label="People and public gardens" hidden>
    <div class="ex-sec-head"><h2 class="ex-sec-title">People &amp; gardens</h2></div>
    <div class="ex-people-stack">
      <div id="ex-people-row" class="ex-people-row" hidden></div>
      <div id="ex-pub-row" class="ex-pub-row" hidden></div>
    </div>
  </section>

  <section id="ex-arena" class="ex-sec" aria-label="Are.na channels" hidden>
    <div class="ex-sec-head"><h2 class="ex-sec-title">Are.na channels</h2></div>
    <div id="ex-arena-row" class="ex-arena-row"></div>
  </section>

  <section aria-label="Visual discovery">
    <div id="ex-masonry" class="ex-masonry">${ssrColsHtml}</div>
    <div id="ex-empty" class="ex-empty" hidden><b>Nothing matches</b><p class="label">Try another word, colour swatch, or topic.</p><button type="button" id="ex-reset" class="pill">Reset filters</button></div>
    <div id="ex-more-wrap" class="ex-more-wrap"${boot.hasMore ? '' : ' hidden'}><button type="button" id="ex-more" class="pill ex-more-btn">Load more</button></div>
  </section>

  ${communityHtml}
</main>

<section id="ex-modal" class="ex-modal" role="dialog" aria-modal="true" aria-label="Item details" hidden>
  <div class="ex-m-top">
    <div class="ex-m-top-in">
      <div class="ex-m-left">
        <button type="button" id="ex-m-back" class="pill round" aria-label="Back" hidden>${ARROW('l')}</button>
        <span id="ex-m-crumb" class="ex-m-crumb"></span>
      </div>
      <button type="button" id="ex-m-close" class="pill round" aria-label="Close detail">${CLOSE_X}</button>
    </div>
  </div>
  <div class="ex-m-body">
    <div class="ex-m-split">
      <div id="ex-m-stage" class="ex-m-stage"></div>
      <aside id="ex-m-rail" class="ex-m-rail"></aside>
    </div>
    <section id="ex-m-more" class="ex-m-more" aria-label="More like this" hidden>
      <div class="ex-sec-head"><h3 class="ex-sec-title">More like this</h3></div>
      <div id="ex-m-more-grid" class="ex-masonry"></div>
    </section>
  </div>
</section>

<footer class="foot">
  <div class="foot-main">
    <div class="foot-brand"><a class="brand" href="${s.home ? esc(s.home + '/') : '/'}" aria-label="Ghast, home">${mark(22)}<span>Ghast</span></a><p class="foot-note">Collected with Ghast. Free forever, 10 GB synced, private until published.</p></div>
    <nav class="foot-cols" aria-label="More">
      ${footCols.join('\n      ')}
    </nav>
  </div>
  <p class="foot-end"><span>&copy; Ghast ${new Date().getUTCFullYear()}</span><a href="${esc(siteBase)}/colophon/">How Ghast is made</a></p>
</footer>
<script id="ex-boot" type="application/json" nonce="${esc(nonce)}">${safeBoot}</script>
<script nonce="${esc(nonce)}">${script}</script>
</body>
</html>`;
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
  const otherRooms = (pinnedRooms.length ? p.rooms.filter(r => !pinnedSet.has(r.slug)) : [...p.rooms])
    .sort((a, b) => {
      const ai = a.slug.toLowerCase() === 'inbox' ? 1 : 0;
      const bi = b.slug.toLowerCase() === 'inbox' ? 1 : 0;
      if (ai !== bi) return ai - bi;
      return b.count - a.count;
    });
  const shelvesMarkup = pinnedRooms.length
    ? `<section class="shelves-sec" aria-label="Pinned shelves"><div class="shelves-head"><h2>Shelves <small>${pinnedRooms.length}</small></h2></div><div class="shelves-grid">${pinnedRooms.map((r, i) => chan(r, false, preview, i < 6)).join('\n')}</div></section>`
    : '';
  const colCountAttr = p.roomCount > 0 ? ` data-count="${p.roomCount}"` : '';
  const tabs = `<nav class="tabs" aria-label="${esc(p.name)}"><a href="${esc(link(path))}"${showingRooms ? ' aria-current="page"' : ''}${colCountAttr}>Collections</a><a href="${esc(link(`${path}?show=garden`))}"${garden ? ' aria-current="page"' : ''}>Garden</a><a href="${esc(link(`${path}?show=kept`))}"${kept ? ' aria-current="page"' : ''} rel="nofollow">Saved</a></nav>`;
  const gardenIndex = showingRooms && p.rooms.length >= 6
    ? `<nav class="garden-index" aria-label="Collection index"><span class="label">Index</span>${[...p.rooms].sort((a, b) => a.title.localeCompare(b.title)).map(r => `<a href="${link(roomPath(r))}">${esc(cut(r.title, 36))}<small>${r.count}</small></a>`).join('')}</nav>`
    : '';
  const bodyContent = kept
    ? (kept.length ? `<div class="grid">${blocks}</div>` : empty('Nothing saved from anyone else is public here.'))
    : garden
      ? gardenMarkup
      : otherRooms.length ? `<div class="chans">${otherRooms.map((r, i) => chan(r, false, preview, i < 6)).join('\n')}</div>${older(p.next, preview)}` : pinnedRooms.length ? older(p.next, preview) : empty('No public collections yet.');
  const font: ProfileFont = p.font ?? 'inter';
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
    image: banHash ? { src: `/files/${banHash}`, w: 1200, h: 380, alt: p.name } : coverImg ? { src: `/files/${coverImg}`, alt: `${cover!.title}, a collection by ${p.name}` } : { src: `${path}/og.png`, w: 1200, h: 630, alt: p.name }, open: `person/${p.handle}`, ...(p.work?.length ? { css: WORK_CSS } : {}), font,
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

/** Builds the viral signup-and-keep link into the web app Inbox. */
const keepSignupHref = (keepUrl: string, title: string, sourceUrl: string) =>
  `/app/?signup=1&keep=${enc(keepUrl)}&title=${enc(title)}&source=${enc(sourceUrl)}`;

const SAFE_FILE_PATH_RE = /^\/files\/[a-zA-Z0-9._-]+$/;
const blockAddedBy = (b: PublicBlock): string => {
  const raw = (b as PublicBlock & { addedBy?: string }).addedBy;
  return typeof raw === 'string' ? raw.trim() : '';
};

/** Zero-JS cross-garden provenance rail ("Also kept in N public gardens"). Only emits <img> for verified /files/ paths so strict CSP and img-src invariants are never violated. */
function provenanceRailMarkup(items: ProvenanceGarden[] | undefined, preview = false): string {
  if (!items?.length) return '';
  const heading = `Also kept in ${items.length} public ${items.length === 1 ? 'garden' : 'gardens'}`;
  const pills = items.slice(0, 6).map(g => {
    const rawHref = g.url && g.url.startsWith('/') && !g.url.startsWith('//')
      ? g.url
      : g.curated
        ? `/explore?q=${enc(g.title || g.handle)}`
        : roomPath(g);
    const href = g.curated ? rawHref : withSiteQ(rawHref, preview);
    const hasFileImg = typeof g.cover === 'string' && SAFE_FILE_PATH_RE.test(g.cover.trim());
    const initial = ([...(g.title || g.handle || 'G').trim()][0] ?? 'G').toUpperCase();
    const swatchColor = coverOf({ seed: `${g.handle}/${g.slug}` }).fill;
    const media = hasFileImg
      ? `<img class="prov-thumb" src="${esc(g.cover.trim())}" alt="" loading="lazy" decoding="async">`
      : `<span class="prov-swatch" style="--prov-c:${esc(swatchColor)}" aria-hidden="true">${esc(initial)}</span>`;
    const sub = g.curated ? `@${esc(g.handle)} · Curated` : `@${esc(g.handle)}`;
    const why = g.why?.trim() ? `<i>${esc(cut(g.why, 96))}</i>` : '';
    return `<a class="prov-pill" href="${esc(href)}">${media}<span class="prov-meta"><b>${esc(cut(g.title || g.slug, 48))}</b><small>${sub}</small>${why}</span></a>`;
  }).join('');
  return `<section class="prov-rail" aria-label="${esc(heading)}"><h3 class="prov-head">${esc(heading)}</h3><div class="prov-list">${pills}</div></section>`;
}

/** Subtle collaborator attribution chip for room headers (e.g. "with @nia, @sam"). Zero decorative dots. */
function collabChipMarkup(collaborators: CollabMember[] | undefined, ownerHandle: string, preview = false): { chip: string; others: CollabMember[] } {
  if (!collaborators?.length) return { chip: '', others: [] };
  const seen = new Set<string>();
  const others: CollabMember[] = [];
  for (const c of collaborators) {
    const h = (c.handle || '').trim();
    if (!h || h === ownerHandle || seen.has(h)) continue;
    seen.add(h);
    others.push(c);
  }
  if (!others.length) return { chip: '', others: [] };
  const shown = others.slice(0, 3).map(c => `<a href="${withSiteQ(`/${enc(c.handle)}`, preview)}">@${esc(c.handle)}</a>`);
  const tail = others.length > 3 ? ` and ${others.length - 3} more` : '';
  return { chip: `<span class="collab-chip">with ${shown.join(', ')}${tail}</span>`, others };
}

/** Pure-CSS Exhibition Lightbox dialogs (#lb-1 .. #lb-N) with sticky header, frame counter, stepping, italic note, source link, and provenance rail. */
function lightboxMarkup(
  list: PublicBlock[],
  blockHref?: (b: PublicBlock) => string | null,
  keepHtml?: (b: PublicBlock) => string,
  provenance?: Record<string, ProvenanceGarden[]>,
  roomHandle = '',
  preview = false,
): string {
  if (!list.length) return '';
  const total = list.length;
  return list.map((b, i) => {
    const n = i + 1;
    const prev = n > 1 ? `<a class="pill round" href="#lb-${n - 1}" aria-label="Previous">${ARROW('l')}</a>` : `<span class="pill round off" aria-hidden="true">${ARROW('l')}</span>`;
    const next = n < total ? `<a class="pill round" href="#lb-${n + 1}" aria-label="Next">${ARROW('r')}</a>` : `<span class="pill round off" aria-hidden="true">${ARROW('r')}</span>`;
    const why = b.why.trim(), text = (b.body || '').trim();
    const to = blockHref?.(b) ?? null;
    const kindLabel = b.kind ? b.kind.charAt(0).toUpperCase() + b.kind.slice(1) : '';
    const addedBy = blockAddedBy(b);
    const meta = [
      b.stage ? esc(STAGE_LABEL[b.stage]) : '',
      esc(day(b.madeAt)),
      esc(kindLabel),
      addedBy && addedBy !== roomHandle ? `by <a href="${withSiteQ(`/${enc(addedBy)}`, preview)}">@${esc(addedBy)}</a>` : '',
      b.via ? `via <a href="${blockPath(b.via, b.via.id)}">@${esc(b.via.handle)}</a>` : '',
      b.connections ? `connected ${b.connections}×` : '',
    ].filter(Boolean).join(' · ');
    const media = thumb(b, true, 1200, true);
    const acts = [
      keepHtml ? keepHtml(b) : '',
      to ? `<a class="pill ink" href="${esc(to)}">View details</a>` : '',
      outside(b.link) ? `<a class="pill" href="${esc(b.link)}" rel="nofollow noopener noreferrer">${esc(cut(host(b.link), 28))} ↗</a>` : '',
      b.file ? `<a class="pill" href="/files/${esc(b.file)}">Full size</a>` : '',
    ].filter(Boolean).join('');
    const prov = provenanceRailMarkup(provenance?.[b.id], preview);
    return `<section class="lb" id="lb-${n}" aria-label="${esc(b.title || `Item ${n}`)}"><div class="lb-top"><div class="lb-top-in"><span class="lb-count">${n} / ${total}</span><div class="lb-nav">${prev}${next}<a class="pill round" href="#_" aria-label="Close lightbox">${CLOSE_X}</a></div></div></div><div class="lb-main"><div class="lb-stage">${media}</div><div class="lb-info"><h2>${esc(b.title || 'Untitled')}</h2>${why ? `<p class="lb-why">${esc(why)}</p>` : ''}${b.file && text ? `<p class="lb-body">${esc(cut(text, 600))}</p>` : ''}${meta ? `<p class="lb-meta">${meta}</p>` : ''}${acts ? `<div class="lb-acts">${acts}</div>` : ''}${prov}</div></div></section>`;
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

export function roomPage(
  s: Site,
  r: PublicRoom,
  viewMode?: 'grid' | 'board' | boolean,
  kept = false,
  provenance?: Record<string, ProvenanceGarden[]>,
  collaborators?: CollabMember[],
  critiques: Critique[] = [],
): string {
  const path = roomPath(r), list = r.blocks ?? [], cover = list.find(b => b.file && !b.mediaType?.startsWith('video/'));
  const isSite = !!s.standalone, preview = !!s.sitePreview;
  const link = (href: string) => withSiteQ(href, preview);
  const hasBoard = !!r.board?.items.length;
  const forceGrid = viewMode === true || viewMode === 'grid';
  const forceBoard = viewMode === 'board';
  const showBoard = hasBoard && !forceGrid;
  const whyCount = list.filter(b => b.why.trim()).length;
  const { chip: collabChip, others: collabOthers } = collabChipMarkup(collaborators, r.handle, preview);
  const viewSwitch = hasBoard ? `<nav class="pub-view" aria-label="View"><a href="${link(path)}"${showBoard ? ' aria-current="page"' : ''}>Board</a><a href="${link(`${path}?view=grid`)}"${!showBoard ? ' aria-current="page"' : ''}>Grid</a></nav>` : '';
  const dock = hasBoard ? `<div class="pub-dock"><nav class="pub-dock-in" aria-label="Switch exhibition view"><a href="${link(path)}"${showBoard ? ' aria-current="page"' : ''}>Board</a><a href="${link(`${path}?view=grid`)}"${!showBoard ? ' aria-current="page"' : ''}>Grid</a></nav></div>` : '';
  const keepControl = (b: PublicBlock, inLightbox = false) => {
    const title = b.title.trim() || r.title;
    if (s.me) {
      if (s.me.handle === r.handle) return '';
      return `<form class="${inLightbox ? '' : 'blk-keep-form'}" method="post" action="/web/keep"><input type="hidden" name="csrf" value="${esc(s.me.csrf)}"><input type="hidden" name="handle" value="${esc(r.handle)}"><input type="hidden" name="slug" value="${esc(r.slug)}"><input type="hidden" name="block" value="${esc(b.id)}"><input type="hidden" name="back" value="${esc(path)}"><button class="${inLightbox ? 'pill keep' : 'blk-keep'}" aria-label="Keep ${esc(title)} in Ghast">${inLightbox ? '+ Keep in Ghast' : '+ Keep'}</button></form>`;
    }
    const keepUrl = b.file ? `${s.origin}/files/${b.file}` : outside(b.link) ? b.link : `${s.origin}${blockPath(r, b.id)}`;
    const sourceUrl = outside(b.link) ? b.link : `${s.origin}${blockPath(r, b.id)}`;
    return `<a class="${inLightbox ? 'pill keep' : 'blk-keep'}" href="${esc(keepSignupHref(keepUrl, title, sourceUrl))}" aria-label="Keep ${esc(title)} in Ghast">${inLightbox ? '+ Keep in Ghast' : '+ Keep'}</a>`;
  };
  const blocks = list.map((b, i) => {
    const to = link(blockPath(r, b.id)), why = b.why.trim();
    const isMedia = !!(b.file || (b.frames && b.frames.length > 1));
    const keepPill = keepControl(b, false);
    const addedBy = blockAddedBy(b);
    const byOther = addedBy && addedBy !== r.handle ? addedBy : '';
    if (isMedia) {
      const veil = why || b.title.trim();
      const label = b.title ? `Inspect ${b.title}` : `Inspect item ${i + 1}`;
      const byRow = byOther ? `<figcaption class="blk-by-row"><a href="${link(`/${enc(byOther)}`)}">by @${esc(byOther)}</a></figcaption>` : '';
      return `<figure class="blk blk-media" id="${esc(b.id)}"><a class="pic" href="#lb-${i + 1}" aria-label="${esc(label)}">${thumb(b)}${veil ? `<span class="why-veil"><span>${esc(veil)}</span></span>` : ''}</a>${keepPill}${byRow}</figure>`;
    }
    const small = [
      b.stage ? esc(STAGE_LABEL[b.stage]) : '',
      esc(day(b.madeAt)),
      byOther ? `by <a href="${link(`/${enc(byOther)}`)}">@${esc(byOther)}</a>` : '',
      b.via ? `via <a href="${blockPath(b.via, b.via.id)}">@${esc(b.via.handle)}</a>` : '',
      b.connections ? `connected ${b.connections}×` : '',
    ].filter(Boolean).join(' · ');
    return `<figure class="blk blk-text" id="${esc(b.id)}"><a class="pic" href="${to}" aria-label="${esc(b.title || 'Untitled')}">${thumb(b)}</a>${keepPill}<a class="lb-open" href="#lb-${i + 1}" aria-label="Inspect ${esc(b.title || 'item')}">${EXPAND}</a><figcaption class="cap"><b><a href="${to}">${esc(b.title)}</a></b>${why ? `<i>${esc(why)}</i>` : ''}${small ? `<small>${small}</small>` : ''}</figcaption></figure>`;
  }).join('\n');
  const gridHtml = list.length ? `<div class="grid">${blocks}</div>` : empty('Nothing in this collection yet.');
  const boardHtml = showBoard ? boardMarkup(r.board!, list, (_b, idx) => `#lb-${idx + 1}`) : '';
  const lightboxes = lightboxMarkup(list, b => link(blockPath(r, b.id)), b => keepControl(b, true), provenance, r.handle, preview);
  const body = showBoard
    ? (forceBoard ? boardHtml : `<div class="pub-board-auto"><div class="pub-board-desktop">${boardHtml}</div><div class="pub-board-phone"><p class="pub-board-hint"><a href="${link(`${path}?view=board`)}">View arranged Board</a></p>${gridHtml}</div></div>`)
    : gridHtml;
  const keptNotice = kept && s.me ? '<p class="kept-banner" role="status">Kept in your Inbox. It is in Ghast wherever you are signed in.</p>' : '';
  const shareRoomBtn = `<a class="pill pf-share" href="#share-room">Share</a>`;
  const shareRoomModal = `<section class="share-pop" id="share-room" aria-label="Share ${esc(r.title)}"><div class="share-card"><div class="share-head"><b>Share ${esc(r.title)}</b><a class="pill round" href="#_" aria-label="Close share dialog">${CLOSE_X}</a></div><code class="share-url" tabindex="0">${esc(s.origin + path)}</code><div class="share-links"><a class="pill" href="${esc(path)}/feed.xml">RSS feed</a><a class="pill" href="${esc(path)}/feed.json">JSON feed</a><a class="pill" href="${esc(link(`/${enc(r.handle)}`))}">@${esc(r.handle)}</a></div></div></section>`;
  const ogImage = collabOthers.length
    ? { src: `${path}/og.png`, w: 1200, h: 630, alt: `${r.title} by ${r.name}` }
    : cover
      ? { src: `/files/${cover.file}`, w: cover.w, h: cover.h, alt: cover.title || r.title }
      : { src: `${path}/og.png`, w: 1200, h: 630, alt: r.title };
  const notesMarkup = `<section class="notes" id="notes" aria-label="Notes on ${esc(r.title)}">
<h2>Notes</h2>
${critiques.length
    ? `<ul class="notes-list">${critiques.map(c => `<li><p>${esc(c.body)}</p><small><a href="${link(`/${enc(c.handle)}`)}">@${esc(c.handle)}</a> · ${esc(day(c.at))}</small></li>`).join('')}</ul>`
    : '<p class="notes-empty">No notes yet.</p>'}
${s.me
    ? `<form class="notes-form" method="post" action="/web/critique"><input type="hidden" name="csrf" value="${esc(s.me.csrf)}"><input type="hidden" name="handle" value="${esc(r.handle)}"><input type="hidden" name="slug" value="${esc(r.slug)}"><input type="hidden" name="back" value="${esc(path)}"><label class="label" for="note-body">Add a note</label><textarea id="note-body" name="body" maxlength="600" rows="2" placeholder="One line on this work"></textarea><button class="pill ink">Add note</button></form>`
    : `<p class="notes-signin"><a href="/app/?then=${encodeURIComponent(path)}">Sign in</a> to add a note.</p>`}
</section>`;
  return page(s, { title: isSite ? `${r.title} · ${r.name}` : `${r.title} · ${r.name} · Ghast`, desc: r.note || `${count(r.count, 'item')} curated by ${r.name} on Ghast.`, path, feed: { base: `${path}/feed`, title: `${r.title} · ${r.name}` },
    image: ogImage,
    foot: `<li><a href="/report${path}" rel="nofollow">Report</a></li>`, open: `room/${r.handle}/${r.slug}`,
    standalone: isSite ? { handle: r.handle, name: r.name, preview, here: 'rooms' } : undefined },
    `<div class="top top-room">${hero(r, `<span class="by"><a href="${link(`/${enc(r.handle)}`)}">${esc(r.name)}</a> · ${r.what === 'project' ? 'garden' : 'collection'}${collabChip}</span><h1>${esc(r.title)}</h1>`, [])}${r.note ? `<p class="words">${esc(r.note)}</p>` : ''}
<div class="pub-bar"><div class="facts"><div><span class="label">By</span><b><a href="${link(`/${enc(r.handle)}`)}">${esc(r.name)}</a> <small>@${esc(r.handle)}</small></b></div>${collabOthers.length ? `<div><span class="label">Collectors</span><b>${collabOthers.length + 1}</b></div>` : ''}<div><span class="label">Items</span><b>${r.count}</b></div>${whyCount ? `<div><span class="label">Notes</span><b>${whyCount}</b></div>` : ''}<div><span class="label">Updated</span><b>${esc(day(r.updatedAt))}</b></div></div><div class="pf-acts">${viewSwitch}${shareRoomBtn}</div></div>${keptNotice}</div>
${body}${notesMarkup}${dock}${lightboxes}${shareRoomModal}`);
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
export function blockPage(s: Site, v: BlockView, kept = false, provenance?: ProvenanceGarden[]): string {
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
  const addedBy = blockAddedBy(b);
  const addedByRow = addedBy && addedBy !== r.handle ? row('Added by', `<a href="${link(`/${enc(addedBy)}`)}">@${esc(addedBy)}</a>`) : '';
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
  const provSection = provenanceRailMarkup(provenance, preview);
  return page(s, { title: `${b.title || 'Item'} · ${r.title} · ${r.name}`, desc: why || cut(text, 200) || `In ${r.title}, collected by ${r.name} on Ghast.`, path, type: 'article',
    image: b.file && !isVideo ? { src: `/files/${b.file}`, w: b.w, h: b.h, alt: b.title || r.title } : undefined,
    foot: `<li><a href="/report${roomPath(r)}" rel="nofollow">Report</a></li>`, open: `room/${r.handle}/${r.slug}`,
    standalone: isSite ? { handle: r.handle, name: r.name, preview } : undefined },
    `<div class="bar"><p class="crumb"><a href="${link(`/${enc(r.handle)}`)}">${esc(r.name)}</a><span>/</span><a href="${link(roomPath(r))}#${esc(enc(b.id))}">${esc(r.title)}</a></p>
<div class="step"><span class="label">${v.index} of ${v.total}</span>${step(v.prev, 'l')}${step(v.next, 'r')}</div></div>
<article class="one">${mainShow}
<div class="side">${sideHead}
<dl class="rows">${stageRow}${row('Added', esc(day(b.madeAt)))}${row('Kind', esc(b.kind.charAt(0).toUpperCase() + b.kind.slice(1)))}${row('Project', esc(b.project))}${row('Kept by', `<a href="${link(`/${enc(r.handle)}`)}">${esc(r.name)}</a>`)}${addedByRow}${b.via ? row('First kept by', `<a href="${blockPath(b.via, b.via.id)}">@${esc(b.via.handle)}</a>`) : ''}${outside(b.link) ? row('Source', `<a href="${esc(b.link)}" rel="nofollow noopener">${esc(cut(host(b.link), 34))}</a>`) : ''}</dl>
${outside(b.link) || b.file || keep ? `<div class="acts">${keep}${outside(b.link) ? `<a class="pill" href="${esc(b.link)}" rel="nofollow noopener">Open source ↗</a>` : ''}${b.file ? `<a class="pill" href="/files/${esc(b.file)}">Full size</a>` : ''}</div>` : ''}${kept && s.me ? '<p class="kept" role="status">Kept in your Inbox. It is in Ghast wherever you are signed in.</p>' : ''}
${mentionsSection}${backlinksSection}
<h2>Connections <small>${v.rooms.length + 1}</small></h2>
<div class="conn"><a href="${link(roomPath(r))}"><span>${esc(r.title)}</span><small>${esc(r.name)}</small></a>${v.rooms.map(c => `<a href="${blockPath(c, c.id)}"><span>${esc(c.title)}</span><small>${esc(c.name)}</small></a>`).join('')}</div>
${v.rooms.length ? '' : '<p class="quiet">Nobody else has connected this to a collection of their own yet.</p>'}${provSection}</div></article>
<nav class="turn" aria-label="More in this collection">${turn(v.prev, 'l')}${turn(v.next, 'r')}</nav>`);
}

/** Zero-JS invite landing page for one-link collaborative collections (/join/:token). */
export function joinPage(
  s: Site,
  info: JoinPreview | null,
  opts?: { error?: string; joined?: boolean; token?: string },
): string {
  const token = (info?.token ?? opts?.token ?? '').trim();
  const ogImage = token
    ? { src: `/join/${enc(token)}/og.png`, w: 1200, h: 630, alt: info?.room ? `Join ${info.room.title} on Ghast` : 'Collection invite on Ghast' }
    : undefined;

  if (!info || info.valid === false || !info.room) {
    return page(s, {
      title: 'Invite unavailable · Ghast',
      desc: 'This invite link is no longer active.',
      noindex: true,
      image: ogImage,
    }, `<section class="lost"><div>${SLEEPY}<h1>This invite link is no longer active.</h1><p>Ask the collection owner for a fresh link, or browse public collections on Ghast.</p><div class="cta"><a class="pill ink big" href="/explore">Explore public gardens</a>${s.app ? '<a class="pill big" href="/app/">Open Ghast</a>' : ''}</div></div></section>`);
  }

  const r = info.room;
  const cleanCovers = (r.covers ?? [])
    .map(c => (typeof c === 'string' ? c.trim().replace(/^\/files\//, '') : ''))
    .filter(c => COVER_FILE_RE.test(c))
    .slice(0, 3);
  const coverArt = cleanCovers.length
    ? `<span class="art n${Math.min(3, cleanCovers.length)}" ${coverAttr(coverFor(r))} aria-hidden="true">${prints(cleanCovers, undefined, undefined, true)}</span>`
    : `<span class="art n0" ${coverAttr(coverFor(r))} aria-hidden="true"><span class="empty-mark">${mark(44)}</span></span>`;

  const rawPic = (r.ownerPicture ?? '').trim().replace(/^\/files\//, '');
  const ownerPicHash = /^[a-f0-9]{64}$/.test(rawPic) ? rawPic : '';
  const ownerAvatar = ownerPicHash
    ? `<img class="avatar avatar-photo" src="/files/${esc(ownerPicHash)}" width="40" height="40" alt="${esc(r.name)}’s picture" decoding="async">`
    : monogramAvatarSVG(r.name, r.handle, 40);

  const collabCount = Math.max(0, Number(r.collaboratorCount ?? 0));
  const isMember = Boolean(info.already || info.isOwner || opts?.joined);
  const thenPath = token ? `/join/${enc(token)}` : '/explore';

  const actions = s.me
    ? isMember
      ? `<a class="pill keep big" href="/app/collab/${esc(enc(r.id))}">Open collection</a><a class="pill big" href="${esc(roomPath(r))}">View page</a>`
      : `<form class="join-form" method="post" action="/web/join"><input type="hidden" name="csrf" value="${esc(s.me.csrf)}"><input type="hidden" name="token" value="${esc(token)}"><button class="pill keep big" type="submit">Join collection</button></form>`
    : `<a class="pill keep big" href="/app/?signup=1&amp;then=${esc(enc(thenPath))}">Sign up &amp; join</a><a class="pill big" href="/app/?signin=1&amp;then=${esc(enc(thenPath))}">Sign in</a>`;

  const statusHtml = opts?.error
    ? `<p class="join-err" role="alert">${esc(opts.error)}</p>`
    : opts?.joined
      ? `<p class="kept-banner" role="status">You joined ${esc(r.title)}. Open it in Ghast to start collecting together.</p>`
      : '';

  return page(s, {
    title: `Join ${r.title} · ${r.name} · Ghast`,
    desc: r.note || `${r.name} invited you to collect together in ${r.title} on Ghast.`,
    noindex: true,
    image: ogImage,
  }, `<section class="join-shell" aria-label="Collection invite"><article class="join-card"><div class="join-art">${coverArt}</div><div class="join-body"><span class="join-eyebrow">Invited to collect</span><h1>${esc(r.title)}</h1>${r.note ? `<p class="words">${esc(r.note)}</p>` : ''}<div class="join-who">${ownerAvatar}<div class="join-who-meta"><a href="/${esc(enc(r.handle))}">${esc(r.name)}</a><span>@${esc(r.handle)}</span></div></div><div class="facts"><div><span class="label">Items</span><b>${r.count}</b></div><div><span class="label">Collaborators</span><b>${collabCount}</b></div></div>${statusHtml}<div class="join-acts">${actions}</div><p class="join-foot">Free forever. Items you add carry your handle, and you can leave any time.</p></div></article></section>`);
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
