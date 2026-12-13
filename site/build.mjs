// Assembles site/src into site/public: one layout, a page per file.
// No dependencies. Run: node build.mjs   (SITE_URL=https://example.com to
// emit canonical links and absolute Open Graph addresses).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, 'src'), pub = join(here, 'public');
// OUT writes the pages somewhere else (the site's test builds with other options without touching public/).
const out = process.env.OUT || pub;
// Options, all from the environment:
//   SITE_URL     where the site lives, for canonical links and the Open Graph picture.
//   SERVICE_URL  where public rooms live (a deployed ghast/service). Unset, the footer has no
//                Explore link and the public-room demo shows a placeholder address.
//   RELEASED=1   a release with Ghast's files is published. Unset, every page says plainly that
//                there is nothing to download yet (the script still looks, and says so if there is).
//   APP_URL      where Ghast for the browser is (the service's /app/). Unset, it is SERVICE_URL's /app/, and with
//                neither the bar has no Sign in and the download page doesn't mention the browser.
//   OUT          where to write the pages; public/ unless set.
//   REPO         owner/name on GitHub, for the source and releases links.
const REPO = process.env.REPO || 'eoinforker/ghast';
const SERVICE = (process.env.SERVICE_URL || '').replace(/\/$/, '');
const SERVICE_HOST = SERVICE ? SERVICE.replace(/^https?:\/\//, '') : 'ghast.example';
const RELEASED = process.env.RELEASED === '1';
// Where Ghast for the browser is: APP_URL, or the service's /app/. Unset, the pages leave out the ways to it.
const APP = (process.env.APP_URL || (SERVICE ? `${SERVICE}/app/` : '')).replace(/([^/])$/, '$1/');
// Public Explore front door, derived from APP_URL (or SERVICE_URL) so zero hostnames are hardcoded in source.
const EXPLORE = APP ? APP.replace(/\/app\/?$/, '/explore') : '';
const SITE = (process.env.SITE_URL || 'https://ghast-site.eoinfr7.workers.dev').replace(/\/$/, '');
const version = JSON.parse(readFileSync(join(here, '..', 'ghast', 'package.json'), 'utf8')).version;

// The ghost, as in ghast/src/renderer/ghost.tsx: one silhouette, two eyes.
const BODY = 'M24 62C24 32 40 14 60 14s36 18 36 48v38c0 6-6 7-10 2l-6-7c-2-2.5-6-2.5-8 0l-6 7c-3 3.5-9 3.5-12 0l-6-7c-2-2.5-6-2.5-8 0l-6 7c-4 5-10 4-10-2Z';
const mark = (size = 22) => `<svg class="mark" width="${size}" height="${size}" viewBox="8 4 104 108" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${BODY}M46 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20ZM74 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20Z"/></svg>`;
// Every eye is drawn in all three states; the mood class picks one, so the
// site's script can change a ghost's mood by changing its class.
const ghost = (mood = 'happy', size = 96) => {
  const line = 'fill="none" stroke="var(--eye)" stroke-width="5.5" stroke-linecap="round"';
  const eye = (x, side) => `<g class="eye ${side}"><ellipse class="e-open" cx="${x}" cy="54" rx="8" ry="10" fill="var(--eye)"/><path class="e-arc" d="M${x - 8} 58q8-11 16 0" ${line}/><path class="e-shut" d="M${x - 8} 55h16" ${line}/></g>`;
  const zzz = '<g class="g-zzz" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M100 14h9l-9 10h9" stroke-width="2.5"/><path d="M113 0h6l-6 7h6" stroke-width="2"/></g>';
  return `<svg class="ghost ${mood}" width="${size}" height="${size}" viewBox="-4 -8 128 128" aria-hidden="true"><g class="g-all"><path d="${BODY}" fill="currentColor"/><g class="g-look"><g class="g-eyes">${eye(46, 'l')}${eye(74, 'r')}</g></g></g>${zzz}</svg>`;
};
// The ghost drawn as a line, once, perched on the hero's stone: the outline draws itself, the eyes
// open, and it lifts a little when pointed at. It is decoration, so it is hidden from screen readers.
const sketch = () => `<svg class="sketch" width="64" height="64" viewBox="8 4 104 108" aria-hidden="true"><path class="sk-body" pathLength="1" d="${BODY}"/><ellipse class="sk-eye" cx="46" cy="54" rx="6" ry="8"/><ellipse class="sk-eye" cx="74" cy="54" rx="6" ry="8"/></svg>`;
// Six official Ghost moods for /brand/ specimens (never uses class="ghost ", which stays exclusive to 404.html).
const moodSvg = (name, size = 76) => {
  const stroke = 'fill="none" stroke="var(--br-eye)" stroke-width="5.5" stroke-linecap="round"';
  const eyes = {
    idle: '<ellipse cx="46" cy="54" rx="8" ry="10" fill="var(--br-eye)"/><ellipse cx="74" cy="54" rx="8" ry="10" fill="var(--br-eye)"/>',
    happy: `<path d="M38 58q8-11 16 0" ${stroke}/><path d="M66 58q8-11 16 0" ${stroke}/>`,
    curious: '<ellipse cx="51" cy="52" rx="8" ry="10" fill="var(--br-eye)"/><ellipse cx="79" cy="52" rx="8" ry="10" fill="var(--br-eye)"/>',
    wink: `<ellipse cx="46" cy="54" rx="8" ry="10" fill="var(--br-eye)"/><path d="M66 58q8-11 16 0" ${stroke}/>`,
    sleepy: `<path d="M38 53q8 9 16 0" ${stroke}/><path d="M66 53q8 9 16 0" ${stroke}/>`,
    shy: '<ellipse cx="46" cy="45" rx="7.2" ry="8.5" fill="var(--br-eye)"/><ellipse cx="74" cy="45" rx="7.2" ry="8.5" fill="var(--br-eye)"/>',
  }[name];
  if (!eyes) throw new Error(`Unknown ghost mood: ${name}`);
  return `<svg class="br-ghost" width="${size}" height="${size}" viewBox="8 4 104 108" aria-hidden="true"><path d="${BODY}" fill="currentColor"/>${eyes}</svg>`;
};
// Peeking shy Ghost for 404.html: the exact silhouette tucked behind a quiet shelf line, eyes peering over.
const shyPeek = () => `<svg class="ghost shy" width="184" height="114" viewBox="0 0 184 114" role="img" aria-label="A shy Ghast peeking over a shelf"><defs><clipPath id="ghast-shelf-clip"><rect x="0" y="0" width="184" height="94"/></clipPath></defs><g clip-path="url(#ghast-shelf-clip)"><g transform="translate(32 22)"><path d="${BODY}" fill="currentColor"/><ellipse cx="46" cy="45" rx="7.2" ry="8.5" fill="var(--eye)"/><ellipse cx="74" cy="45" rx="7.2" ry="8.5" fill="var(--eye)"/></g></g><line x1="16" y1="94" x2="168" y2="94" stroke="currentColor" stroke-opacity="0.28" stroke-width="2" stroke-linecap="round"/><line x1="28" y1="102" x2="54" y2="102" stroke="currentColor" stroke-opacity="0.12" stroke-width="1.5" stroke-linecap="round"/><line x1="130" y1="102" x2="156" y2="102" stroke="currentColor" stroke-opacity="0.12" stroke-width="1.5" stroke-linecap="round"/></svg>`;

// The ghost window: the mark's silhouette used as a frame. A mask of the body holds a photo or video,
// and the eyes are drawn on top in the page colour, so they read as holes. Open eyes blink now and
// then; on hover they turn to the "kept" arcs. Decoration, so hidden from screen readers.
const GWIN_MASK = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='24 14 72 91' preserveAspectRatio='none'><path d='${BODY}'/></svg>`)}")`;
const gwinEyes = (mood = 'idle') => {
  const line = 'fill="none" stroke-width="5.5" stroke-linecap="round"';
  const open = mood === 'shy'
    ? '<ellipse cx="46" cy="45" rx="7.2" ry="8.5"/><ellipse cx="74" cy="45" rx="7.2" ry="8.5"/>'
    : mood === 'curious'
      ? '<ellipse cx="51" cy="52" rx="8" ry="10"/><ellipse cx="79" cy="52" rx="8" ry="10"/>'
      : '<ellipse cx="46" cy="54" rx="8" ry="10"/><ellipse cx="74" cy="54" rx="8" ry="10"/>';
  const arcs = mood === 'sleepy'
    ? `<path d="M38 53q8 9 16 0" ${line}/><path d="M66 53q8 9 16 0" ${line}/>`
    : `<path d="M38 58q8-11 16 0" ${line}/><path d="M66 58q8-11 16 0" ${line}/>`;
  const fixed = mood === 'happy' || mood === 'sleepy';
  return `<svg class="gwin-eyes${fixed ? ' is-arcs' : ''}" viewBox="24 14 72 91" preserveAspectRatio="none" aria-hidden="true"><g class="gw-open">${open}</g><g class="gw-arcs">${arcs}</g></svg>`;
};
const gwin = (name, mood = 'idle', cls = '') => {
  const w = WORKS[name];
  if (!w) throw new Error(`No work called ${name} in works.json`);
  return `<div class="gwin ${cls}"><div class="gwin-m"><img src="/photos/${name}.webp" alt="" loading="lazy" draggable="false"></div>${gwinEyes(mood)}</div>`;
};

// Architectural construction blueprint of the Ghost mark for /brand/.
const blueprint = () => {
  const vx = []; for (let x = 28; x <= 652; x += 24) vx.push(`<line x1="${x}" y1="20" x2="${x}" y2="340"/>`);
  const hy = []; for (let y = 36; y <= 324; y += 24) hy.push(`<line x1="20" y1="${y}" x2="660" y2="${y}"/>`);
  return `<svg class="br-blueprint" viewBox="0 0 680 360" role="img" aria-label="Architectural construction blueprint of the Ghast ghost mark detailing the Arch, Twin Eyes, and Three-Wave Hem">
  <rect x="20" y="20" width="640" height="320" rx="8" fill="none" stroke="currentColor" stroke-opacity="0.14" stroke-width="1"/>
  <g stroke="currentColor" stroke-opacity="0.06" stroke-width="1">${vx.join('')}${hy.join('')}</g>
  <g stroke="currentColor" stroke-opacity="0.22" stroke-width="1" stroke-dasharray="3 3" fill="none">
    <line x1="340" y1="34" x2="340" y2="326"/>
    <line x1="253.6" y1="42" x2="253.6" y2="306"/>
    <line x1="426.4" y1="42" x2="426.4" y2="306"/>
    <line x1="214" y1="65.6" x2="466" y2="65.6"/>
    <line x1="226" y1="161.6" x2="466" y2="161.6"/>
    <line x1="226" y1="180.8" x2="452" y2="180.8"/>
    <line x1="226" y1="260" x2="452" y2="260"/>
    <line x1="226" y1="283" x2="466" y2="283"/>
    <circle cx="340" cy="152" r="86.4"/>
  </g>
  <g stroke="currentColor" stroke-opacity="0.34" stroke-width="1" fill="none">
    <line x1="253.6" y1="46" x2="426.4" y2="46"/>
    <line x1="253.6" y1="41" x2="253.6" y2="51"/>
    <line x1="426.4" y1="41" x2="426.4" y2="51"/>
  </g>
  <text x="340" y="40" text-anchor="middle" fill="currentColor" fill-opacity="0.58" font-family="var(--mono)" font-size="10.5">72u</text>
  <g transform="translate(196 32) scale(2.4)">
    <path d="${BODY}" fill="currentColor" fill-opacity="0.07"/>
    <path d="${BODY}" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/>
    <ellipse cx="46" cy="54" rx="8" ry="10" fill="currentColor"/>
    <ellipse cx="74" cy="54" rx="8" ry="10" fill="currentColor"/>
  </g>
  <g stroke="var(--go)" stroke-width="1.25" fill="none">
    <line x1="284" y1="84" x2="204" y2="84"/>
    <line x1="392.8" y1="161.6" x2="476" y2="161.6"/>
    <line x1="412" y1="281" x2="476" y2="281"/>
  </g>
  <g fill="var(--go)">
    <circle cx="284" cy="84" r="3.5"/>
    <circle cx="392.8" cy="161.6" r="3.5"/>
    <circle cx="412" cy="281" r="3.5"/>
  </g>
  <g font-family="var(--say)" font-size="13.5" font-weight="500" fill="currentColor">
    <text x="194" y="81" text-anchor="end">The Arch</text>
    <text x="486" y="158">Twin Eyes</text>
    <text x="486" y="277">Three-Wave Hem</text>
  </g>
  <g font-family="var(--mono)" font-size="10.5" fill="currentColor" fill-opacity="0.56">
    <text x="194" y="98" text-anchor="end">r = 36u &middot; quiet frame</text>
    <text x="486" y="175">8&times;10u &middot; &plusmn;14u axis</text>
    <text x="486" y="294">3 waves &middot; 10.5u hem</text>
    <text x="40" y="324" fill-opacity="0.44">GHAST MARK &middot; GEOMETRY</text>
    <text x="640" y="324" text-anchor="end" fill-opacity="0.44">72 &times; 91.5u &middot; 2.4:1</text>
  </g>
</svg>`;
};
// Brand kit preview marks (inline SVGs using the exact BODY path and outlined ABC Diatype Medium paths).
const WORDMARK_D = 'M97.5 60.83C102.91 60.83 106.96 58.34 108.78 55.06C108.68 56.26 108.63 57.45 108.63 58.6V60H113.67V40.76H97.76V45.65H108.42V46.12C108.42 52.41 104.16 56 98.12 56C91.1 56 86.27 50.28 86.27 41.9C86.27 32.7 91.31 27.6 98.33 27.6C103.32 27.6 106.91 30.52 107.48 34.52H113.52C112.79 27.6 106.81 22.72 98.28 22.72C88.04 22.72 80.29 30 80.29 41.9C80.29 53.03 87 60.83 97.5 60.83ZM119.09 60H124.5V45.02C124.5 41.28 126.89 38.21 130.58 38.21C134.12 38.21 135.84 40.6 135.84 44.82V60H141.24V44.09C141.24 37.74 137.81 33.95 132.14 33.95C128.45 33.95 125.75 35.82 124.4 38.26C124.45 37.43 124.5 36.7 124.5 35.98V23.6H119.09ZM153.74 60.83C157.79 60.83 160.44 59.12 161.74 56.57C161.69 57.35 161.64 58.08 161.64 58.86V60H166.68V44.3C166.68 37.85 163.36 33.95 156.39 33.95C149.94 33.95 145.99 37.85 145.73 42.79H151.24C151.4 39.93 153.32 38.06 156.75 38.06C159.56 38.06 161.33 39.67 161.33 41.9C161.33 43.31 160.65 44.04 158.68 44.3L154.15 44.97C149.21 45.65 145.05 47.78 145.05 53.08C145.05 57.92 149.16 60.83 153.74 60.83ZM154.93 56.78C152.54 56.78 150.62 55.37 150.62 52.93C150.62 50.48 152.75 49.34 155.71 48.77L158.57 48.2C160.08 47.94 161.02 47.62 161.43 47.1V50.33C161.43 54.18 158.62 56.78 154.93 56.78ZM181.31 60.83C187.81 60.83 191.81 57.3 191.81 52.62C191.81 48.3 188.64 46.06 183.91 45.13L180.42 44.45C177.41 43.88 176.16 43 176.16 41.23C176.16 39.25 178.03 38.06 180.74 38.06C183.86 38.06 185.83 39.62 186.09 42.37H191.5C191.24 37.17 187.29 33.95 180.89 33.95C174.91 33.95 170.8 37.17 170.8 41.49C170.8 45.54 173.82 47.99 178.81 48.92L182.24 49.6C185.1 50.17 186.51 51.21 186.51 53.03C186.51 55.27 184.43 56.72 181.26 56.72C177.56 56.72 175.48 54.7 175.33 51.47H169.92C170.18 57.14 174.34 60.83 181.31 60.83ZM205.86 60.42C207.22 60.42 208.41 60.26 209.19 60.05V55.74C208.52 55.84 207.94 55.89 207.32 55.89C204.82 55.89 203.58 54.64 203.58 51.84V39.15H209.3V34.78H203.58V26.04H198.17V34.78H192.97V39.15H198.17V52.56C198.17 58.18 201.29 60.42 205.86 60.42Z';
const brandAsset = (kind, colour) => {
  const markPath = `${BODY}M46 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20ZM74 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20Z`;
  if (kind === 'mark') return `<svg class="br-asset-svg" width="64" height="66" viewBox="8 4 104 108" aria-hidden="true"><path fill="${colour}" fill-rule="evenodd" d="${markPath}"/></svg>`;
  return `<svg class="br-asset-word" width="204" height="76" viewBox="0 0 224 84" aria-hidden="true"><g transform="translate(-4 2.5) scale(0.68)"><path fill="${colour}" fill-rule="evenodd" d="${markPath}"/></g><path fill="${colour}" d="${WORDMARK_D}"/></svg>`;
};
// How large a WebP is, read from its header, so pictures hold their place before they load.
const size = (file) => {
  const b = readFileSync(join(pub, file)), kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)];
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
// A still of the app from public/shots, as the day and the night draw it.
const shot = (name, alt) => {
  const [w, h] = size(`shots/${name}-light.webp`);
  return `<picture><source srcset="/shots/${name}-dark.webp" media="(prefers-color-scheme: dark)"><img src="/shots/${name}-light.webp" width="${w}" height="${h}" loading="lazy" alt="${alt}"></picture>`;
};
// One picture that looks the same by day and by night (the island, what an agent is handed).
const still = (name, alt) => { const [w, h] = size(`shots/${name}.webp`); return `<img src="/shots/${name}.webp" width="${w}" height="${h}" loading="lazy" alt="${alt}">`; };
// A photograph from public/photos (credited in public/photos/CREDITS.md and on the colophon).
const photo = (name, alt) => { const [w, h] = size(`photos/${name}.webp`); return `<img class="photo" src="/photos/${name}.webp" width="${w}" height="${h}" alt="${alt}" fetchpriority="high">`; };
// The same, further down a page, where it can wait to load (the compare pages' last word).
const fig = (name, alt) => { const [w, h] = size(`photos/${name}.webp`); return `<img class="photo" src="/photos/${name}.webp" width="${w}" height="${h}" alt="${esc(alt)}" loading="lazy">`; };

// The example project Ghast ships with (Resources/Demo): Glasshouse, a designer's references for six
// posters, every picture a real work from an open collection (public/photos/CREDITS.md). Every title and
// why on the home page is read from it here, so nothing a person is shown as having written is made up.
const PROJECT = 'Glasshouse';
const DEMO = JSON.parse(readFileSync(join(here, '..', 'Resources', 'Demo', 'entries.json'), 'utf8')).filter((e) => e.project === PROJECT);
const byPic = (name) => { const e = DEMO.find((x) => x.imageFile === `demo-${name}.jpg`); if (!e) throw new Error(`No picture called ${name} in the example project`); return e; };
const pic = (name, lazy = true, alt = '') => { const [w, h] = size(`shots/ex-${name}.webp`); return `<img src="/shots/ex-${name}.webp" width="${w}" height="${h}" alt="${esc(alt)}"${lazy ? ' loading="lazy"' : ''} draggable="false">`; };
// A block as the app draws it: the work at its own shape, its name, and the designer's why in italic.
const blk = (name) => {
  const e = byPic(name);
  const why = e.rationale ? `<i class="why">${esc(e.rationale)}</i>` : '';
  return `<figure class="blk">${pic(name)}<figcaption><b>${esc(e.label || e.windowTitle || 'Capture')}</b>${why}</figcaption></figure>`;
};
// A work kept in the hero: the picture at its own shape and the designer's line under it, nothing else.
const kept = (name) => { const e = byPic(name); return `<figure class="hk">${pic(name, true, e.label)}<i class="why">${esc(e.rationale)}</i></figure>`; };
// A decision, as the app draws one: the garden's green, its title upright, its words the designer's.
const decision = (start) => {
  const e = DEMO.find((x) => x.kind === 'decision' && x.title.startsWith(start));
  if (!e) throw new Error(`No decision that starts ${start}`);
  return `<figure class="dec"><span class="tag">Decision</span><b>${esc(e.title)}.</b><i class="why">${esc(e.body)}</i></figure>`;
};

// The example project's standards, as the app works them out (ghast/src/core/memory.ts):
// scripts/standards.cjs writes them to src/standards.json, and the site's test checks that file
// against the app. Drawn here as a person's page: the principles as plain sentences, each beside the
// work it was said on; a few colours with the works they are in; the face that was chosen, as its own
// specimen; two decisions; and one dead end. No numbers, no counts, no codes.
const STD = JSON.parse(readFileSync(join(src, 'standards.json'), 'utf8'));
const picOf = (id) => { const e = DEMO.find((x) => x.id === id); return e && /^demo-[\w-]+\.jpg$/.test(e.imageFile || '') ? e.imageFile.slice(5, -4) : null; };
const thumb = (c) => picOf(c.id) ? `<img class="std-th" src="/shots/ex-${picOf(c.id)}.webp" width="64" height="64" alt="${esc(c.title)}" loading="lazy">` : '';
const chroma = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return Math.max(r, g, b) - Math.min(r, g, b); };
const SHOWN = { principles: 4, colours: 3, decisions: 2 };
// The colours shown: the most coloured of the palette, in the app's order, each with a work it is in.
const colours = () => STD.palette.filter((s) => chroma(s.hex) >= 40).concat(STD.palette.filter((s) => chroma(s.hex) < 40)).slice(0, SHOWN.colours)
  .sort((a, b) => STD.palette.indexOf(a) - STD.palette.indexOf(b));
// The face shown: the one the designer chose, beside the specimen it was named on.
const face = () => STD.type.find((t) => t.liked);
// The dead end shown: a direction let go if there is one, else the first thing dropped.
const deadEnd = () => STD.rejected.find((r) => r.how === 'abandoned') || STD.rejected[0];
const standards = () => {
  const sec = (cls, h, body) => `<section class="std-sec ${cls}"><h3>${h}</h3>${body}</section>`;
  const principles = sec('std-p', 'Principles', `<ul class="std-ps">${STD.principles.slice(0, SHOWN.principles).map((p) => `<li>${thumb(p.cites.find((c) => picOf(c.id)) || p.cites[0])}<p class="std-say">${esc(p.text)}</p></li>`).join('')}</ul>`);
  const colour = sec('std-c', 'Colour', `<ul class="std-sws">${colours().map((s) => { const c = s.cites.find((x) => picOf(x.id)); return `<li><span class="sw" style="--sw: ${s.hex};"></span>${c ? `<img class="std-from" src="/shots/ex-${picOf(c.id)}.webp" width="72" height="72" alt="" loading="lazy"><span class="std-in">${esc(c.title)}</span>` : ''}</li>`; }).join('')}</ul>`);
  const f = face(), spec = f && f.cites.find((c) => picOf(c.id));
  const type = f ? sec('std-t', 'Type', `<figure class="std-face">${spec ? `<img src="/shots/ex-${picOf(spec.id)}.webp" width="${size(`shots/ex-${picOf(spec.id)}.webp`)[0]}" height="${size(`shots/ex-${picOf(spec.id)}.webp`)[1]}" alt="${esc(spec.title)}" loading="lazy">` : ''}<figcaption><b>${esc(f.name)}</b><i class="why">${esc((spec || f.cites[0]).words)}</i></figcaption></figure>`) : '';
  const decisions = sec('std-d', 'Decisions', `<ul class="std-rows">${STD.decisions.slice(0, SHOWN.decisions).map((d) => `<li><p class="std-dt">${esc(d.title)}</p><i class="why">${esc(d.why)}</i></li>`).join('')}</ul>`);
  const r = deadEnd();
  const dropped = r ? sec('std-x', 'A dead end', `<ul class="std-rows dead"><li><p class="std-dt"><s>${esc(r.what.replace(/\.$/, ''))}</s></p><i class="why">${esc(r.why)}</i></li></ul>`) : '';
  return `<figure class="std" aria-label="The standards of Glasshouse, the example project, as Ghast works them out from the designer’s captures and reasons"><figcaption class="std-top"><b class="std-name">Glasshouse</b><span class="std-made">Six posters for a glasshouse’s summer evenings. Written from the designer’s own references and reasons.</span></figcaption>${principles}<div class="std-pair">${colour}${type}</div><div class="std-pair">${decisions}${dropped}</div></figure>`;
};
// The island, as the app draws it the moment something is kept: the picture, where it went, and the
// designer's why in their own italic (the site's script types it out again, once, when it is seen).
const island = (name) => {
  const e = byPic(name);
  return `<figure class="isle" aria-label="The island, as Ghast shows it when something is kept"><div class="isle-top">${pic(name)}<span><b>Kept in ${PROJECT}</b> ${esc(e.label || 'Capture')}</span></div><p class="isle-field"><i class="why" data-typed>${esc(e.rationale)}</i></p></figure>`;
};
// A file a release carries. Until there is a release it is a name, not a link.
// Every work in public/photos, credited: title, maker, date, collection, licence and its own page (src/works.json, from CREDITS.md).
const WORKS = JSON.parse(readFileSync(join(src, 'works.json'), 'utf8'));
// The owner's own photographs have no collection page: they are named, and credited as supplied.
const works = () => `<ul class="works">${Object.entries(WORKS).map(([k, w]) => {
  const im = `<img src="/photos/${k}.webp" width="${w.w}" height="${w.h}" alt="" loading="lazy">`;
  if (w.supplied) return `<li><span class="own">${im}<span><b>${esc(w.title)}</b>${w.kind === 'film' ? ' A film.' : ''} ${esc(w.supplied)}. ${esc(w.licence)}.</span></span></li>`;
  return `<li><a href="${esc(w.link)}">${im}<span><b>${esc(w.title)}</b> ${esc(w.maker)}, ${esc(w.date)}. ${esc(w.collection)}. ${esc(w.licence)}.</span></a></li>`;
}).join('')}</ul>`;
const asset = (label, pattern) => RELEASED
  ? `<a class="pill big" href="https://github.com/${REPO}/releases" data-asset="${pattern}">${label}</a>`
  : `<span class="chip" data-asset="${pattern}">${label}</span>`;

// The home page (STANDARD.md): a capture at its own shape with a small grey label in brackets, a cut-out object
// (a work photographed by its museum, its background removed), and the example's own words, read from entries.json.
const cap = (name, label, extra = '') => { const e = byPic(name), [w, h] = size(`shots/ex-${name}.webp`); return `<figure class="cap"${extra}><img src="/shots/ex-${name}.webp" width="${w}" height="${h}" alt="${esc(e.label)}" loading="lazy" draggable="false"><figcaption>(${esc(label)})</figcaption></figure>`; };
const work = (name) => { const e = byPic(name), [w, h] = size(`shots/ex-${name}.webp`); return `<figure class="wk" style="--ar: ${(w / h).toFixed(3)}"><img src="/shots/ex-${name}.webp" width="${w}" height="${h}" alt="${esc(e.label)}" loading="lazy" draggable="false"><figcaption><i class="why">${esc(e.rationale)}</i><span>${esc(e.label)}</span></figcaption></figure>`; };
// Guest work (public/photos/guests): shown with the designers' permission, each piece linked to its maker. The titles
// are read from the table in that folder's CREDITS.md; a piece with an .mp4 beside it moves, and its still is its poster.
const GUESTS = (() => {
  const md = readFileSync(join(pub, 'photos', 'guests', 'CREDITS.md'), 'utf8'), out = {};
  let who = null;
  for (const line of md.split(/\r?\n/)) {
    const h = /^## (.+?), .*\((https?:[^)]+)\)/.exec(line); if (h) { who = { name: h[1], site: h[2] }; continue; }
    const r = /^\| (\S+) \| (.+?) \|$/.exec(line); if (r && who && r[1] !== 'File' && !/^-+$/.test(r[1])) out[r[1]] = { title: r[2].replace(/ \(title to confirm\)$/, ''), ...who };
  }
  return out;
})();
const guest = (f) => { const g = GUESTS[f]; if (!g) throw new Error(`No guest piece called ${f}`); return g; };
const gmedia = (f, lazy = true) => {
  const g = guest(f), [w, h] = size(`photos/guests/${f}.webp`);
  try { readFileSync(join(pub, 'photos', 'guests', `${f}.mp4`)); return `<video class="gv" width="${w}" height="${h}" muted loop playsinline preload="none" poster="/photos/guests/${f}.webp" aria-label="${esc(g.title)}, by ${esc(g.name)}"><source src="/photos/guests/${f}.mp4" type="video/mp4"></video>`; }
  catch { return `<img src="/photos/guests/${f}.webp" width="${w}" height="${h}" alt="${esc(g.title)}, by ${esc(g.name)}"${lazy ? ' loading="lazy"' : ''} draggable="false">`; }
};
const by = (f) => { const g = guest(f); return `<a class="by" href="${esc(g.site)}">${esc(g.name)}</a>`; };
const gcap = (f, label, extra = '') => `<figure class="cap"${extra}>${gmedia(f)}<figcaption>(${esc(label)}) ${by(f)}</figcaption></figure>`;
const gwork = (f, why) => { const [w, h] = size(`photos/guests/${f}.webp`); return `<figure class="wk" style="--ar: ${(w / h).toFixed(3)}">${gmedia(f)}<figcaption><i class="why">${esc(why)}</i><span>${esc(guest(f).title)} ${by(f)}</span></figcaption></figure>`; };
// The owner's photographs (photos/forker-*), in the gallery with a line of why that is ours, credited as supplied.
const owork = (name, why) => { const w = WORKS[`forker-${name}`]; if (!w) throw new Error(`No photograph called forker-${name}`); return `<figure class="wk" style="--ar: ${(w.w / w.h).toFixed(3)}"><img src="/photos/forker-${name}.webp" width="${w.w}" height="${w.h}" alt="${esc(w.alt)}" loading="lazy" draggable="false"><figcaption><i class="why">${esc(why)}</i><span>${esc(w.title)}. ${esc(w.supplied)}.</span></figcaption></figure>`; };
// The owner's films (photos/forker-*.mp4, each with its still as forker-*.webp): muted, looping, no sound to turn on.
// In the gallery a film is a .gv, which home.js plays while it is on screen; anywhere else it carries data-play-seen,
// which site.js plays the same way. Under reduced motion, or without the script, the still stands in.
const ofilm = (name, cls = '') => { const w = WORKS[`forker-${name}`]; if (!w || w.kind !== 'film') throw new Error(`No film called forker-${name}`); return `<video${cls ? ` class="${cls}"` : ' data-play-seen'} width="${w.w}" height="${w.h}" muted loop playsinline preload="none" poster="/photos/forker-${name}.webp" aria-label="${esc(w.alt)}" disablepictureinpicture><source src="/photos/forker-${name}.mp4" type="video/mp4"></video>`; };
const ofwork = (name, why) => { const w = WORKS[`forker-${name}`]; return `<figure class="wk" style="--ar: ${(w.w / w.h).toFixed(3)}">${ofilm(name, 'gv')}<figcaption><i class="why">${esc(why)}</i><span>${esc(w.title)}, a film. ${esc(w.supplied)}.</span></figcaption></figure>`; };
const ofcap = (name, label) => `<figure class="cap">${ofilm(name, 'gv')}<figcaption>(${esc(label)})</figcaption></figure>`;
// One of them round the hero's line, kept like the example's works: the picture and a line of why.
const okept = (name, why) => { const w = WORKS[`forker-${name}`]; if (!w) throw new Error(`No photograph called forker-${name}`); return `<figure class="hk"><img src="/photos/forker-${name}.webp" width="${w.w}" height="${w.h}" alt="${esc(w.alt)}" draggable="false"><i class="why">${esc(why)}</i></figure>`; };
// A work from public/photos that the example does not keep (the modern works, NASA's pictures of the Earth): credited in
// works.json and CREDITS.md, with a line of why that is ours, as under a guest's piece.
const pw = (k) => { const w = WORKS[k]; if (!w || w.supplied) throw new Error(`No work called ${k} in works.json`); return w; };
const pimg = (k, lazy = true) => { const w = pw(k), [x, y] = size(`photos/${k}.webp`); return `<img src="/photos/${k}.webp" width="${x}" height="${y}" alt="${esc(w.alt || `${w.title}, by ${w.maker}`)}"${lazy ? ' loading="lazy"' : ''} draggable="false">`; };
const pcap = (k, label) => `<figure class="cap">${pimg(k)}<figcaption>(${esc(label)})</figcaption></figure>`;
const pkept = (k, why) => `<figure class="hk">${pimg(k, false)}<i class="why">${esc(why)}</i></figure>`;
const pwork = (k, why) => { const w = pw(k), [x, y] = size(`photos/${k}.webp`); return `<figure class="wk" style="--ar: ${(x / y).toFixed(3)}">${pimg(k)}<figcaption><i class="why">${esc(why)}</i><span>${esc(w.title.replace(/ \(.*\)$/, ''))}. ${esc(w.maker)}, ${esc(w.date)}.</span></figcaption></figure>`; };
const cut = (name, alt, eager) => { const [w, h] = size(`photos/${name}.webp`); return `<img class="cut" src="/photos/${name}.webp" width="${w}" height="${h}" alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} draggable="false">`; };

const fill = (text, vars) => text
  .replace(/\{\{cap:([\w-]+)\|([^}|]*)(?:\|([^}]*))?\}\}/g, (_, n, l, x) => cap(n, l, x ? ` ${x}` : ''))
  .replace(/\{\{cut:([\w-]+)\|([^}|]*)(\|eager)?\}\}/g, (_, n, a, e) => cut(n, a, !!e))
  .replace(/\{\{work:([\w-]+)\}\}/g, (_, n) => work(n))
  .replace(/\{\{gcap:([\w-]+)\|([^}]*)\}\}/g, (_, f, l) => gcap(f, l))
  .replace(/\{\{pcap:([\w-]+)\|([^}]*)\}\}/g, (_, k, l) => pcap(k, l))
  .replace(/\{\{pkept:([\w-]+)\|([^}]*)\}\}/g, (_, k, w) => pkept(k, w))
  .replace(/\{\{pwork:([\w-]+)\|([^}]*)\}\}/g, (_, k, w) => pwork(k, w))
  .replace(/\{\{okept:([\w-]+)\|([^}]*)\}\}/g, (_, n, w) => okept(n, w))
  .replace(/\{\{owork:([\w-]+)\|([^}]*)\}\}/g, (_, n, w) => owork(n, w))
  .replace(/\{\{ofwork:([\w-]+)\|([^}]*)\}\}/g, (_, n, w) => ofwork(n, w))
  .replace(/\{\{ofilm:([\w-]+)\}\}/g, (_, n) => ofilm(n))
  .replace(/\{\{ofcap:([\w-]+)\|([^}]*)\}\}/g, (_, n, l) => ofcap(n, l))
  .replace(/\{\{gwork:([\w-]+)\|([^}]*)\}\}/g, (_, f, w) => gwork(f, w))
  .replace(/\{\{gimg:([\w-]+)\|([^}]*)\}\}/g, (_, f, c) => gmedia(f, false).replace(/^<img /, `<img class="${c}" `).replace(`class="gv"`, `class="gv ${c}"`))
  .replace(/\{\{why:([\w-]+)\}\}/g, (_, n) => esc(byPic(n).rationale))
  .replace(/\{\{name:([\w-]+)\}\}/g, (_, n) => esc(byPic(n).label))
  // The big button: Carlos Bocai's 12 Matcha, the pour seen from inside the cup, fills it where it is pointed at, focused
  // or pressed (shown with his permission, credited under the home page's button and on the colophon). It plays only
  // while it shows (site.js); for anyone who asked for less motion its still stands in, and it never plays.
  .replace(/<a class="soft" href="([^"]+)">([^<]+)<\/a>/g, (_, h, l) => `<a class="soft" href="${h}"><video class="soft-ph" width="1082" height="864" muted loop playsinline preload="none" poster="/photos/guests/bocai-12-matcha.webp" aria-hidden="true" tabindex="-1" disablepictureinpicture><source src="/photos/guests/bocai-12-matcha.mp4" type="video/mp4"></video><span>${l}</span></a>`)
  .replace(/\[\[released: ([^\]]*?) \|\| ([^\]]*?)\]\]/g, (_, yes, no) => RELEASED ? yes : no)
  .replace(/\{\{blk:([\w-]+)\}\}/g, (_, n) => blk(n))
  .replace(/\{\{kept:([\w-]+)\}\}/g, (_, n) => kept(n))
  .replace(/\{\{pic:([\w-]+)\}\}/g, (_, n) => pic(n))
  .replace(/\{\{island:([\w-]+)\}\}/g, (_, n) => island(n))
  .replace(/\{\{standards\}\}/g, () => standards())
  .replace(/\{\{works\}\}/g, () => works())
  .replace(/\{\{decision:([^}]+)\}\}/g, (_, t) => decision(t))
  .replace(/\{\{shot:([\w-]+)\|([^}]*)\}\}/g, (_, n, a) => shot(n, a))
  .replace(/\{\{still:([\w-]+)\|([^}]*)\}\}/g, (_, n, a) => still(n, a))
  .replace(/\{\{photo:([\w-]+)\|([^}]*)\}\}/g, (_, n, a) => photo(n, a))
  .replace(/\{\{fig:([\w-]+)\|([^}]*)\}\}/g, (_, n, a) => fig(n, a))
  .replace(/\{\{asset:([^|}]*)\|([^}]*)\}\}/g, (_, l, p) => asset(l, p))
  .replace(/\{\{ghost:(\w+):(\d+)\}\}/g, (_, m, s) => ghost(m, +s))
  .replace(/\{\{mood:(\w+):(\d+)\}\}/g, (_, m, s) => moodSvg(m, +s))
  .replace(/\{\{shy-peek\}\}/g, () => shyPeek())
  .replace(/\{\{blueprint\}\}/g, () => blueprint())
  .replace(/\{\{gwin-mask\}\}/g, () => GWIN_MASK)
  .replace(/\{\{gwin-eyes:(\w+)\}\}/g, (_, m) => gwinEyes(m))
  .replace(/\{\{gwin:([\w-]+):(\w+)(?::([\w-]+))?\}\}/g, (_, n, m, c) => gwin(n, m, c || ''))
  .replace(/\{\{brand-asset:(\w+)\|(#[0-9a-fA-F]{6})\}\}/g, (_, k, c) => brandAsset(k, c))
  .replace(/\{\{mark:(\d+)\}\}/g, (_, s) => mark(+s))
  .replace(/\{\{sketch\}\}/g, () => sketch())
  .replace(/\{\{(\w+)\}\}/g, (all, k) => k in vars ? vars[k] : all);

// Content-hash site/home CSS and JS so browsers and CDNs never pair new HTML with stale cached assets.
// Canonical filenames stay intact for tests; fingerprinted copies are emitted beside them and cleaned on rebuild.
const ASSET_DIR = join(pub, 'assets');
const FINGERPRINTS = Object.fromEntries(
  ['site.css', 'site.js', 'home.css', 'home.js'].map((file) => {
    const buf = readFileSync(join(ASSET_DIR, file));
    const hash = createHash('sha256').update(buf).digest('hex').slice(0, 8);
    const dot = file.lastIndexOf('.');
    const hashed = `${file.slice(0, dot)}.${hash}${file.slice(dot)}`;
    return [file, { buf, hashed }];
  }),
);
if (out === pub) {
  const keep = new Set(Object.values(FINGERPRINTS).map((x) => x.hashed));
  for (const existing of readdirSync(ASSET_DIR)) {
    if (/^(site|home)\.[0-9a-f]{8}\.(css|js)$/.test(existing) && !keep.has(existing)) {
      unlinkSync(join(ASSET_DIR, existing));
    }
  }
  for (const { buf, hashed } of Object.values(FINGERPRINTS)) {
    writeFileSync(join(ASSET_DIR, hashed), buf);
  }
}

const layout = readFileSync(join(src, 'layout.html'), 'utf8');

for (const file of readdirSync(join(src, 'pages')).filter((f) => f.endsWith('.html'))) {
  // A page is a few "key: value" lines, a line of three dashes, then its body.
  const [head, ...rest] = readFileSync(join(src, 'pages', file), 'utf8').split(/^---\r?$/m);
  const meta = Object.fromEntries(head.trim().split(/\r?\n/).map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
  const path = meta.path || '/';
  const barCta = path === '/download/'
    ? (APP ? `<a class="pill go" href="${APP}?signup">Open Ghast</a>` : `<a class="pill go" href="#desktop">Desktop preview</a>`)
    : `<a class="pill go" href="/download/" data-get${APP ? ` data-open="${APP}?signup"` : ''}>Get Ghast</a>`;
  const pricingCtas = APP
    ? `<div class="pr-ctas"><a class="pill go big" href="${APP}?signup">Open Ghast free</a><a class="pill big pr-sec-btn" href="/download/">Web &amp; extension</a></div>`
    : `<div class="pr-ctas"><a class="pill go big" href="/download/">Get Ghast free</a></div>`;
  const vars = {
    repo: REPO, service_host: SERVICE_HOST, version, year: '2026',
    page_head: path === '/' ? '\n<link rel="stylesheet" href="/assets/home.css">' : '',
    bar_cta: barCta,
    pricing_ctas: pricingCtas,
    explore_nav: EXPLORE ? `\n    <a class="bar-word bar-explore" href="${EXPLORE}">Explore</a>` : '',
    explore_menu: EXPLORE ? `\n          <li><a href="${EXPLORE}">Explore</a></li>` : '',
    explore_url: EXPLORE,
    explore_form_attrs: EXPLORE ? ` action="${EXPLORE}" method="get" data-explore="${EXPLORE}"` : '',
    explore_garden_link: EXPLORE ? `<a class="sec-link" href="${EXPLORE}">Browse Explore <span aria-hidden="true">&rarr;</span></a>` : '',
    signin: APP ? `\n    <a class="bar-word bar-signin" href="${APP}">Sign in</a>` : '',
    signin_menu: APP ? `\n        <a class="pill menu-get menu-signin" href="${APP}">Sign in</a>` : '',
    // On a phone or any touch-only screen, site.js turns every Get Ghast into Open Ghast, pointed at the browser app's sign-up
    // (ghast/src/web/gate.tsx opens on "new account" for ?signup), and fills the quiet Add to Home Screen line under it.
    open_attr: APP ? ` data-open="${APP}?signup"` : '',
    browser_lead: APP ? `<p class="lede">Start in your browser right now, install on iPhone or Android as a web app, or clip from any tab with the browser extension. Free forever with 10 GB synced.</p>\n  <p class="hero-go"><a class="pill go big" href="${APP}?signup">Open Ghast in your browser</a><a class="pill big" href="/downloads/ghast-extension.zip" download="ghast-extension.zip">Browser extension (.zip)</a></p>\n  <p class="a2hs" data-a2hs hidden></p>` : '<p class="lede">Web clipper and desktop preview builds for Mac, Windows, and Linux.</p>',
    phone_browser: APP ? '<p class="phone">Add Ghast to your home screen for the full-screen app experience. Desktop preview builds below are for Mac, Windows, and Linux.</p>' : '<p class="phone">The desktop preview builds are for a computer. Open this page there, or send yourself the link.</p>',
    explore: SERVICE ? `\n        <li><a href="${SERVICE}/">Explore</a></li>` : EXPLORE ? `\n        <li><a href="${EXPLORE}">Explore</a></li>` : '', released: RELEASED ? ' data-released' : '',
    title: esc(meta.title), description: esc(meta.description), path,
    canonical: SITE && meta.robots !== 'noindex' ? `<link rel="canonical" href="${SITE}${path}">\n<meta property="og:url" content="${SITE}${path}">` : '',
    robots: meta.robots ? `<meta name="robots" content="${meta.robots}">` : '',
    og_image: `${SITE}/og.png`, body_class: meta.class || '',
  };
  let html = fill(fill(layout, { ...vars, content: rest.join('---').trim() }), vars);
  // Rewrite /assets/(site|home).(css|js) to their SHA-256 content-hashed filenames for guaranteed cache busting.
  html = html.replace(/\/assets\/((?:site|home)\.(?:css|js))/g, (_, name) => `/assets/${FINGERPRINTS[name].hashed}`);
  // The bar and the menu mark the page you are on (and the section, for a page inside one).
  html = html.replace(/<header class="bar">[\s\S]*?<\/header>/, (bar) => bar.replace(/<a (class="bar-word[^"]*" )?href="(\/[^"]*)">/g, (a, c, h) =>
    h === path ? `<a ${c || ''}href="${h}" aria-current="page">` : h !== '/' && path.startsWith(h) ? `<a ${c || ''}href="${h}" aria-current="true">` : a));
  const target = meta.out ? join(out, meta.out) : join(out, path, 'index.html');
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, html);
  console.log(target.startsWith(here) ? target.slice(here.length + 1) : target);
}
