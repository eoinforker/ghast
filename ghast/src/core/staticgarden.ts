// Pure static HTML garden builder: turns any archive of entries and rooms into
// one self-contained, zero-JavaScript HTML document ready to drop onto Netlify,
// GitHub Pages, Neocities, or any static host. Quiet, non-chronological, and
// independently owned: alphabetical room index, Evergreen / Growing / Seeds /
// Everything sections, italic whys, and bidirectional #block-<id> links.

import { findBacklinks, outgoingMentions, resolveMention } from './links';
import { Room, roomEntries } from './rooms';
import { Entry, GrowthStage, KIND_LABEL, displayTitle, isAutomatic } from './types';

export interface StaticGardenOptions {
  title: string;
  bio?: string;
  handle?: string;
  entries: Entry[];
  rooms: Room[];
  /** Optional map of entry.id -> safe data:image/... URI or https?:// image URL. */
  images?: Record<string, string>;
  /** Optional dominant #rrggbb hex colours (up to 6) shown as a quiet swatch row in the header. */
  palette?: string[];
}

const STAGE_LABEL: Record<GrowthStage, string> = {
  seed: 'Seed',
  growing: 'Growing',
  evergreen: 'Evergreen',
};

const HEX6 = /^#[0-9a-f]{6}$/i;
const DATA_IMG_RE = /^data:image\/(png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+/=\s]+$/i;

const esc = (s: string) =>
  String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const safeId = (id: string) => String(id ?? '').replace(/[^a-zA-Z0-9_-]/g, '-');
const anchorId = (id: string) => `block-${safeId(id)}`;
const roomAnchorId = (id: string) => `room-${safeId(id)}`;
const visAnchorId = (id: string) => `vis-${safeId(id)}`;
const lightboxId = (id: string) => `view-${safeId(id)}`;

const safeWebUrl = (raw?: string) => {
  const s = (raw ?? '').trim();
  if (!/^https?:\/\//i.test(s)) return '';
  try {
    const u = new URL(s);
    return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : '';
  } catch {
    return '';
  }
};
const safeImageUrl = (raw?: string) => {
  const s = (raw ?? '').trim();
  if (!s) return '';
  if (DATA_IMG_RE.test(s)) return s.replace(/\s+/g, '');
  return safeWebUrl(s);
};
const hostOf = (href: string) => href.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '').slice(0, 48);

function linkifyInline(raw: string, selfId: string, pool: Entry[]): string {
  if (!raw) return '';
  return raw.split(/(\[\[[^\[\]\n]{1,120}\]\])/g).map(part => {
    const m = /^\[\[([^\[\]\n]{1,120})\]\]$/.exec(part);
    if (!m) return esc(part);
    const label = m[1].trim();
    const hit = resolveMention(label, pool, selfId);
    if (!hit) return `<span class="glink-miss">${esc(label)}</span>`;
    return `<a class="glink" href="#${anchorId(hit.id)}">${esc(label)}</a>`;
  }).join('');
}

function linkifyParagraphs(raw: string, selfId: string, pool: Entry[]): string {
  const paras = raw.trim().split(/\r?\n\s*\r?\n+/).filter(Boolean);
  if (!paras.length) return '';
  return paras.map(p => `<p>${linkifyInline(p, selfId, pool).replace(/\r?\n/g, '<br>')}</p>`).join('\n');
}

const byTitle = (a: Entry, b: Entry) =>
  displayTitle(a).localeCompare(displayTitle(b), 'en', { sensitivity: 'base' }) || a.id.localeCompare(b.id);

export function buildStaticGarden(opts: StaticGardenOptions): string {
  const title = (opts.title || 'Garden').trim();
  const bio = (opts.bio ?? '').trim();
  const handle = (opts.handle ?? '').trim().replace(/^@+/, '');

  const pool = opts.entries.filter(e => !e.neverShare && !isAutomatic(e));
  const poolSet = new Set(pool.map(e => e.id));

  // Validate optional palette hex colours (deduplicated, up to 6).
  const palette: string[] = [];
  const seenHex = new Set<string>();
  for (const raw of opts.palette ?? []) {
    const hex = String(raw ?? '').trim().toLowerCase();
    if (!HEX6.test(hex) || seenHex.has(hex)) continue;
    seenHex.add(hex);
    palette.push(hex);
    if (palette.length >= 6) break;
  }

  // Validate optional embedded image URIs/URLs restricted to entries in the public pool.
  const imageById = new Map<string, string>();
  if (opts.images) {
    for (const e of pool) {
      const safe = safeImageUrl(opts.images[e.id]);
      if (safe) imageById.set(e.id, safe);
    }
  }
  const visuals = pool.filter(e => imageById.has(e.id));

  // Map which rooms each block appears in, and prepare alphabetical room index.
  const sortedRooms = [...opts.rooms].sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }));
  const roomsByEntry = new Map<string, Room[]>();
  for (const r of sortedRooms) {
    for (const id of new Set(r.ids)) {
      if (!poolSet.has(id)) continue;
      const list = roomsByEntry.get(id) ?? [];
      list.push(r);
      roomsByEntry.set(id, list);
    }
  }

  const evergreen = pool.filter(e => e.stage === 'evergreen').sort(byTitle);
  const growing = pool.filter(e => e.stage === 'growing').sort(byTitle);
  const seeds = pool.filter(e => e.stage === 'seed').sort(byTitle);
  const unstaged = pool.filter(e => !e.stage).sort(byTitle);
  const allAlpha = [...pool].sort(byTitle);

  const renderBlock = (e: Entry): string => {
    const heading = displayTitle(e);
    const why = (e.rationale ?? '').trim();
    const body = (e.body ?? '').trim();
    const link = safeWebUrl(e.link);
    const kind = KIND_LABEL[e.kind] ?? e.kind;
    const inRooms = roomsByEntry.get(e.id) ?? [];
    const mentions = outgoingMentions(e, pool);
    const citedBy = findBacklinks(e, pool);
    const imgSrc = imageById.get(e.id);

    const metaParts = [
      e.stage ? `<span class="stage stage-${esc(e.stage)}">${esc(STAGE_LABEL[e.stage])}</span>` : '',
      `<span>${esc(kind)}</span>`,
      e.project ? `<span>${esc(e.project)}</span>` : '',
      ...inRooms.map(r => `<a href="#${roomAnchorId(r.id)}">${esc(r.title)}</a>`),
      link ? `<a href="${esc(link)}" rel="nofollow noopener noreferrer">${esc(hostOf(link))}</a>` : '',
    ].filter(Boolean);

    const figHtml = imgSrc
      ? `<figure class="blk-fig"><a href="#${lightboxId(e.id)}" aria-label="Inspect ${esc(heading)}"><img src="${esc(imgSrc)}" alt="${esc(heading)}" loading="lazy" decoding="async"></a></figure>`
      : '';

    const relRows = [
      mentions.length
        ? `<div class="rel"><span class="rel-k">Mentions</span><span class="rel-v">${mentions.map(m => `<a class="glink" href="#${anchorId(m.id)}">${esc(displayTitle(m))}</a>`).join(' · ')}</span></div>`
        : '',
      citedBy.length
        ? `<div class="rel"><span class="rel-k">Cited by</span><span class="rel-v">${citedBy.map(c => `<a class="glink" href="#${anchorId(c.id)}">${esc(displayTitle(c))}</a>`).join(' · ')}</span></div>`
        : '',
    ].filter(Boolean).join('\n');

    return `<article class="blk" id="${anchorId(e.id)}">
  <header class="blk-head">
    <h3><a href="#${anchorId(e.id)}">${esc(heading)}</a></h3>
    <p class="meta">${metaParts.join('<span class="sep" aria-hidden="true">·</span>')}</p>
  </header>
  ${figHtml}
  ${why ? `<p class="why">${linkifyInline(why, e.id, pool)}</p>` : ''}
  ${body ? `<div class="prose">${linkifyParagraphs(body, e.id, pool)}</div>` : ''}
  ${relRows ? `<div class="rels">\n${relRows}\n  </div>` : ''}
</article>`;
  };

  const paletteRow = palette.length
    ? `<div class="pal-row" aria-label="Colour palette">${palette.map(hex => `<span class="pal-chip" title="${esc(hex)}"><i class="pal-dot" style="background:${esc(hex)}"></i><span>${esc(hex)}</span></span>`).join('')}</div>`
    : '';

  const gallerySection = visuals.length
    ? `<section class="sec" id="gallery" aria-label="Gallery">
  <h2 class="sec-h">Gallery <small>${visuals.length}</small></h2>
  <div class="visual-grid">
${visuals.map(e => {
  const src = imageById.get(e.id)!;
  const heading = displayTitle(e);
  const why = (e.rationale ?? '').trim();
  const rawTitle = (e.title ?? '').trim();
  const cap = why
    ? `<figcaption class="vis-cap"><a href="#${anchorId(e.id)}">${esc(why)}</a></figcaption>`
    : rawTitle
      ? `<figcaption class="vis-cap vis-cap-title"><a href="#${anchorId(e.id)}">${esc(rawTitle)}</a></figcaption>`
      : '';
  return `    <figure class="vis-card" id="${visAnchorId(e.id)}">
      <a class="vis-frame" href="#${lightboxId(e.id)}" aria-label="Inspect ${esc(heading)}"><img src="${esc(src)}" alt="${esc(heading)}" loading="lazy" decoding="async"></a>${cap ? `\n      ${cap}` : ''}
    </figure>`;
}).join('\n')}
  </div>
</section>`
    : '';

  const lightboxes = visuals.length
    ? `<div class="lb-layer" aria-label="Image viewer">
${visuals.map((e, idx) => {
  const src = imageById.get(e.id)!;
  const heading = displayTitle(e);
  const why = (e.rationale ?? '').trim();
  const link = safeWebUrl(e.link);
  const prev = visuals[(idx - 1 + visuals.length) % visuals.length];
  const next = visuals[(idx + 1) % visuals.length];
  const closeHref = `#${visAnchorId(e.id)}`;
  return `  <div class="lb" id="${lightboxId(e.id)}" role="dialog" aria-modal="true" aria-label="${esc(heading)}">
    <a class="lb-bg" href="${closeHref}" aria-label="Close"></a>
    <div class="lb-box">
      <div class="lb-bar">
        <span class="lb-pos">${idx + 1} / ${visuals.length}</span>
        <div class="lb-acts">
          ${visuals.length > 1 ? `<a class="lb-btn" href="#${lightboxId(prev.id)}" aria-label="Previous">Prev</a><a class="lb-btn" href="#${lightboxId(next.id)}" aria-label="Next">Next</a>` : ''}
          <a class="lb-btn lb-close" href="${closeHref}" aria-label="Close">Close</a>
        </div>
      </div>
      <figure class="lb-stage">
        <img src="${esc(src)}" alt="${esc(heading)}">
      </figure>
      <div class="lb-foot">
        <a class="lb-title" href="#${anchorId(e.id)}">${esc(heading)}</a>
        ${why ? `<p class="lb-why">${esc(why)}</p>` : ''}
        ${link ? `<a class="lb-ext" href="${esc(link)}" rel="nofollow noopener noreferrer">${esc(hostOf(link))}</a>` : ''}
      </div>
    </div>
  </div>`;
}).join('\n')}
</div>`
    : '';

  const roomsSection = sortedRooms.length
    ? `<section class="sec" id="rooms" aria-label="Rooms">
  <h2 class="sec-h">Rooms <small>${sortedRooms.length}</small></h2>
  <div class="room-index">
${sortedRooms.map(r => {
  const items = roomEntries(r, pool);
  return `    <div class="room-row" id="${roomAnchorId(r.id)}">
      <div class="room-top"><b>${esc(r.title)}</b><small>${items.length} ${items.length === 1 ? 'block' : 'blocks'}</small></div>
      ${r.note?.trim() ? `<p class="room-note">${esc(r.note.trim())}</p>` : ''}
      ${items.length ? `<ul class="room-links">${items.map(e => `<li><a href="#${anchorId(e.id)}">${esc(displayTitle(e))}</a></li>`).join('')}</ul>` : '<p class="quiet">Nothing in this room yet.</p>'}
    </div>`;
}).join('\n')}
  </div>
</section>`
    : '';

  const stageSection = (id: string, heading: string, items: Entry[]) =>
    items.length
      ? `<section class="sec" id="${id}" aria-label="${esc(heading)}">
  <h2 class="sec-h">${esc(heading)} <small>${items.length}</small></h2>
  <div class="list">
${items.map(renderBlock).join('\n')}
  </div>
</section>`
      : '';

  const everythingSection = unstaged.length
    ? stageSection('everything', 'Everything', unstaged)
    : allAlpha.length
      ? `<section class="sec" id="everything" aria-label="Everything">
  <h2 class="sec-h">Everything <small>${allAlpha.length}</small></h2>
  <ul class="dir-list">
${allAlpha.map(e => `    <li><a href="#${anchorId(e.id)}"><b>${esc(displayTitle(e))}</b>${e.stage ? `<small>${esc(STAGE_LABEL[e.stage])}</small>` : ''}</a></li>`).join('\n')}
  </ul>
</section>`
      : '';

  const navItems = [
    visuals.length ? '<a href="#gallery">Gallery</a>' : '',
    sortedRooms.length ? '<a href="#rooms">Rooms</a>' : '',
    evergreen.length ? '<a href="#evergreen">Evergreen</a>' : '',
    growing.length ? '<a href="#growing">Growing</a>' : '',
    seeds.length ? '<a href="#seeds">Seeds</a>' : '',
    allAlpha.length ? '<a href="#everything">Everything</a>' : '',
  ].filter(Boolean).join('\n      ');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
${bio ? `<meta name="description" content="${esc(bio.slice(0, 200))}">` : ''}
<meta name="color-scheme" content="light dark">
<style>
:root{color-scheme:light dark;--paper:#fbfbf9;--raised:#f4f4f1;--ink:#121212;--ink2:color-mix(in srgb,var(--ink) 70%,transparent);--ink3:color-mix(in srgb,var(--ink) 58%,transparent);--line:color-mix(in srgb,var(--ink) 10%,transparent);--pill:color-mix(in srgb,var(--ink) 6%,transparent);--pill-hover:color-mix(in srgb,var(--ink) 11%,transparent);--accent:#0c7a57;--g-deep:#0c7a57;--mark:#ffe270;--mark-ink:#3d3000;--sans:"Allo",system-ui,-apple-system,"Segoe UI",sans-serif;--display:"Ghast Display","Allo",system-ui,-apple-system,"Segoe UI",sans-serif;--serif:"Ghast Words","Iowan Old Style",Georgia,serif;--mono:"Paper Mono",ui-monospace,"SF Mono",Consolas,monospace;--r:10px;--t-quick:120ms;--ease:cubic-bezier(.2,.8,.2,1)}
@media(prefers-color-scheme:dark){:root{--paper:#0f0f0e;--raised:#161615;--ink:#ededea;--ink2:color-mix(in srgb,var(--ink) 74%,transparent);--ink3:color-mix(in srgb,var(--ink) 56%,transparent);--accent:#34c58a;--g-deep:#4fd39b}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:400 16px/1.55 var(--sans);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
h1,h2,h3,p,ul,figure,figcaption{margin:0;padding:0}ul{list-style:none}a{color:inherit;text-decoration:none}
em,i{font-family:var(--serif);font-style:italic;font-weight:400}::selection{background:var(--mark);color:var(--mark-ink)}
:focus-visible{outline:2px solid var(--g-deep);outline-offset:3px;border-radius:var(--r)}
.wrap{max-width:1080px;margin:0 auto;padding:clamp(32px,6vw,72px) clamp(18px,4vw,44px) clamp(56px,8vw,96px)}
.top{display:grid;gap:12px;margin-bottom:clamp(36px,5vw,64px)}
.top-bar{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:12px 24px}
.handle{font:400 14px/1.2 var(--sans);color:var(--ink3)}
.top h1{font:700 clamp(34px,5.2vw,60px)/.98 var(--display);letter-spacing:-.04em;text-wrap:balance;overflow-wrap:anywhere}
.bio{max-width:38em;font:italic 400 clamp(19px,1.9vw,23px)/1.35 var(--serif);color:var(--ink2);text-wrap:pretty;overflow-wrap:anywhere}
.pal-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin-top:4px}
.pal-chip{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px 0 6px;border-radius:999px;background:var(--pill);font:400 11.5px/1 var(--mono);color:var(--ink3);letter-spacing:.01em}
.pal-dot{display:block;width:12px;height:12px;border-radius:50%;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ink) 14%,transparent)}
.jump{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.jump a{display:inline-flex;align-items:center;height:32px;padding:0 12px;border-radius:999px;background:var(--pill);font:500 13.5px/1 var(--sans);color:var(--ink2);transition:background-color var(--t-quick) var(--ease),color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.jump a:hover{background:var(--pill-hover);color:var(--ink)}}
.sec{margin-top:clamp(40px,5.5vw,68px)}
.sec-h{font:650 clamp(20px,2.2vw,24px)/1.15 var(--display);letter-spacing:-.025em;display:flex;align-items:baseline;gap:8px;margin-bottom:20px}
.sec-h small{font:400 13.5px/1 var(--sans);color:var(--ink3);font-variant-numeric:tabular-nums}
.visual-grid{column-count:2;column-gap:14px}
@media(min-width:620px){.visual-grid{column-count:3;column-gap:16px}}
@media(min-width:900px){.visual-grid{column-count:4;column-gap:18px}}
.vis-card{break-inside:avoid;margin:0 0 18px;display:grid;gap:7px;scroll-margin-top:28px}
.vis-frame{display:block;border-radius:var(--r);overflow:hidden;background:var(--raised)}
.vis-frame img{display:block;width:100%;height:auto;border-radius:var(--r);transition:transform 180ms var(--ease),opacity var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.vis-frame:hover img{transform:scale(1.015);opacity:.94}}
.vis-cap{font:italic 400 14.5px/1.38 var(--serif);color:var(--ink2);text-wrap:pretty;overflow-wrap:anywhere;padding:0 2px}
.vis-cap-title{font:500 13px/1.35 var(--sans);font-style:normal;color:var(--ink3)}
@media(hover:hover) and (pointer:fine){.vis-cap a:hover{color:var(--ink)}}
.room-index{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:24px 32px}
.room-row{display:grid;align-content:start;gap:6px}
.room-top{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.room-top b{font:650 17px/1.2 var(--display);letter-spacing:-.02em;overflow-wrap:anywhere}
.room-top small{font:400 12.5px/1 var(--sans);color:var(--ink3);white-space:nowrap}
.room-note{font:italic 400 16px/1.35 var(--serif);color:var(--ink2);overflow-wrap:anywhere}
.room-links{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:4px}
.room-links a{font:400 14px/1.45 var(--sans);color:var(--ink2);text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:3px;transition:color var(--t-quick) var(--ease),text-decoration-color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.room-links a:hover{color:var(--ink);text-decoration-color:var(--ink)}}
.list{display:grid;gap:clamp(28px,3.6vw,44px);max-width:44em}
.blk{display:grid;gap:10px;scroll-margin-top:24px}
.blk:target h3{color:var(--g-deep)}
.blk-head{display:grid;gap:4px}
.blk h3{font:650 clamp(20px,2vw,24px)/1.18 var(--display);letter-spacing:-.025em;overflow-wrap:anywhere;transition:color var(--t-quick) var(--ease)}
.blk-fig{margin:4px 0 2px;max-width:560px}
.blk-fig a{display:inline-block;border-radius:var(--r);overflow:hidden;background:var(--raised)}
.blk-fig img{display:block;max-width:100%;max-height:460px;width:auto;height:auto;border-radius:var(--r)}
.meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;font:400 13px/1.4 var(--sans);color:var(--ink3)}
.meta a{text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:2px}
@media(hover:hover) and (pointer:fine){.meta a:hover{color:var(--ink);text-decoration-color:var(--ink)}}
.sep{color:var(--ink3)}
.stage{display:inline-flex;align-items:center;height:22px;padding:0 9px;border-radius:999px;background:var(--pill);font:500 12px/1 var(--sans);color:var(--ink2)}
.stage-evergreen{background:color-mix(in srgb,var(--accent) 13%,transparent);color:var(--g-deep)}
.why{font:italic 400 clamp(19px,1.8vw,22px)/1.35 var(--serif);color:var(--ink2);text-wrap:pretty;overflow-wrap:anywhere}
.prose{display:grid;gap:12px;font:400 16px/1.65 var(--sans);color:var(--ink);text-wrap:pretty;overflow-wrap:anywhere}
.glink{color:var(--g-deep);text-decoration:underline;text-decoration-color:color-mix(in srgb,var(--g-deep) 40%,transparent);text-underline-offset:3px;transition:text-decoration-color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.glink:hover{text-decoration-color:var(--g-deep)}}
.glink-miss{color:var(--ink2)}
.rels{display:grid;gap:4px;margin-top:4px;font:400 13.5px/1.45 var(--sans);color:var(--ink2)}
.rel{display:flex;flex-wrap:wrap;gap:4px 8px}
.rel-k{color:var(--ink3);min-width:66px}
.dir-list{display:grid;gap:6px;max-width:44em}
.dir-list a{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:6px 0}
.dir-list b{font:500 15px/1.3 var(--sans);color:var(--ink);transition:color var(--t-quick) var(--ease)}
.dir-list small{font:400 13px/1 var(--sans);color:var(--ink3)}
@media(hover:hover) and (pointer:fine){.dir-list a:hover b{color:var(--g-deep)}}
.lb{position:fixed;inset:0;z-index:100;display:grid;place-items:center;padding:clamp(14px,3vw,32px);opacity:0;visibility:hidden;pointer-events:none;transition:opacity 160ms var(--ease),visibility 160ms var(--ease)}
.lb:target{opacity:1;visibility:visible;pointer-events:auto}
.lb-bg{position:fixed;inset:0;background:color-mix(in srgb,var(--paper) 90%,transparent);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px)}
.lb-box{position:relative;z-index:1;display:grid;gap:14px;justify-items:center;max-width:min(94vw,1080px);max-height:92vh}
.lb-bar{width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px}
.lb-pos{font:400 12.5px/1 var(--mono);color:var(--ink3);font-variant-numeric:tabular-nums}
.lb-acts{display:flex;align-items:center;gap:6px}
.lb-btn{display:inline-flex;align-items:center;justify-content:center;height:32px;padding:0 13px;border-radius:999px;background:var(--pill);font:500 13px/1 var(--sans);color:var(--ink);transition:background-color var(--t-quick) var(--ease)}
@media(hover:hover) and (pointer:fine){.lb-btn:hover{background:var(--pill-hover)}}
.lb-close{background:var(--ink);color:var(--paper)}
@media(hover:hover) and (pointer:fine){.lb-close:hover{opacity:.86;background:var(--ink)}}
.lb-stage{display:grid;place-items:center}
.lb-stage img{display:block;max-width:min(92vw,1040px);max-height:72vh;width:auto;height:auto;object-fit:contain;border-radius:var(--r);box-shadow:0 20px 60px color-mix(in srgb,var(--ink) 14%,transparent)}
.lb-foot{display:grid;gap:4px;justify-items:center;text-align:center;max-width:44em}
.lb-title{font:600 16px/1.25 var(--display);letter-spacing:-.02em;color:var(--ink)}
@media(hover:hover) and (pointer:fine){.lb-title:hover{color:var(--g-deep)}}
.lb-why{font:italic 400 18px/1.35 var(--serif);color:var(--ink2);text-wrap:pretty}
.lb-ext{font:400 12.5px/1.3 var(--sans);color:var(--ink3);text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:2px}
.quiet{font:400 14px/1.5 var(--sans);color:var(--ink3)}
footer{margin-top:clamp(56px,7vw,96px);font:400 13px/1.4 var(--sans);color:var(--ink3)}
@media(prefers-reduced-motion:reduce){.vis-frame img,.lb{transition:none}}
</style>
</head>
<body>
<div class="wrap">
<header class="top">
  <div class="top-bar">
    <h1>${esc(title)}</h1>
    ${handle ? `<span class="handle">@${esc(handle)}</span>` : ''}
  </div>
  ${bio ? `<p class="bio">${esc(bio)}</p>` : ''}
  ${paletteRow}
  ${navItems ? `<nav class="jump" aria-label="Sections">\n      ${navItems}\n  </nav>` : ''}
</header>
<main>
${gallerySection}
${roomsSection}
${stageSection('evergreen', 'Evergreen', evergreen)}
${stageSection('growing', 'Growing', growing)}
${stageSection('seeds', 'Seeds', seeds)}
${everythingSection}
${!pool.length ? '<p class="quiet">Nothing planted in this garden yet.</p>' : ''}
</main>
<footer>Tended with Ghast</footer>
</div>
${lightboxes}
</body>
</html>`;
}
