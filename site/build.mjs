// Assembles site/src into site/public: one layout, a page per file.
// No dependencies. Run: node build.mjs   (SITE_URL=https://example.com to
// emit canonical links and absolute Open Graph addresses).
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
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
//   OUT          where to write the pages; public/ unless set.
//   REPO         owner/name on GitHub, for the source and releases links.
const REPO = process.env.REPO || 'eoinforker/ghast';
const SERVICE = (process.env.SERVICE_URL || '').replace(/\/$/, '');
const SERVICE_HOST = SERVICE ? SERVICE.replace(/^https?:\/\//, '') : 'ghast.example';
const RELEASED = process.env.RELEASED === '1';
const SITE = (process.env.SITE_URL || '').replace(/\/$/, '');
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

// The example project Ghast ships with (Resources/Demo). Every title and why on the
// home page is read from it here, so nothing a person is shown as having written is made up.
const DEMO = JSON.parse(readFileSync(join(here, '..', 'Resources', 'Demo', 'entries.json'), 'utf8')).filter((e) => e.project === 'Umbrella');
const byPic = (name) => { const e = DEMO.find((x) => x.imageFile === `demo-${name}.jpg`); if (!e) throw new Error(`No picture called ${name} in the example project`); return e; };
const VERDICT = { keep: 'Kept', notQuite: 'Not quite', deadEnd: 'Dead end' };
const pic = (name, lazy = true) => { const [w, h] = size(`shots/ex-${name}.webp`); return `<img src="/shots/ex-${name}.webp" width="${w}" height="${h}" alt=""${lazy ? ' loading="lazy"' : ''} draggable="false">`; };
// A block as the app draws it: the picture at its own shape, its name, the designer's why in
// italic, and (with "verdict") the call that was made on it, as a small label.
const blk = (name, opt = '') => {
  const e = byPic(name), o = opt.split(',');
  const tag = o.includes('verdict') && VERDICT[e.verdict] ? `<span class="tag${e.verdict === 'deadEnd' ? ' dead' : ''}">${VERDICT[e.verdict]}</span>` : '';
  const kind = o.find((x) => x.startsWith('kind='));
  const why = o.includes('nowhy') || !e.rationale ? '' : `<i class="why">${esc(e.rationale)}</i>`;
  return `<figure class="blk">${pic(name)}${tag}<figcaption><b>${esc(e.label || e.windowTitle || 'Capture')}</b>${why}${kind ? `<span class="kind">(${kind.slice(5)})</span>` : ''}</figcaption></figure>`;
};
// A decision, as the app draws one: the garden's green, its title upright, its words the designer's.
const decision = (start) => {
  const e = DEMO.find((x) => x.kind === 'decision' && x.title.startsWith(start));
  if (!e) throw new Error(`No decision that starts ${start}`);
  return `<figure class="dec"><span class="tag">Decision</span><b>${esc(e.title)}.</b><i class="why">${esc(e.body)}</i></figure>`;
};

// Covers, drawn by the app's own rules (ghast/src/core/cover.ts): scripts/covers.cjs writes
// them to src/covers.json, so the build needs nothing but Node. Brand v6: a cover is the work
// itself, up to four pictures edge to edge on one flat colour, with words in the ink it chose.
const COVERS = JSON.parse(readFileSync(join(src, 'covers.json'), 'utf8'));
const coverStyle = (key) => {
  const c = COVERS.covers[key];
  if (!c) throw new Error(`No cover called ${key} in src/covers.json`);
  return ` style="--cover: ${c.css}; --cover-ink: ${c.ink};"`;
};
const ROOM = ['brand-moodboard', 'brand-colour', 'type-newsreader', 'brand-mark', 'card-annotation', 'poster-ask'];
const DECIDED = ['concept-see-original', 'filter-v3', 'popup-take-a-break', 'annotation-gdoc'];
// A collection: its cover, its name and how many things are in it (the count is the archive's own).
const collection = (key) => {
  const [cov, title, files, n] = {
    umbrella: ['umbrella', 'Umbrella', COVERS.latest, DEMO.length],
    room: ['brand-guidelines', 'Brand guidelines', ROOM, ROOM.length],
    decisions: ['garden', 'Decisions in Umbrella', DECIDED, DEMO.filter((e) => e.kind === 'decision').length],
  }[key];
  return `<span class="cover"${coverStyle(cov)}>${files.slice(0, 4).map((f) => pic(f)).join('')}</span><span class="coll-name"><b>${title}</b> <span>(${n})</span></span>`;
};
// The example project's standards, as the app works them out (ghast/src/core/memory.ts):
// scripts/standards.cjs writes them to src/standards.json, and the site's test checks that file
// against the app. Drawn here as a fragment of the interface: every line cites the blocks it came from.
const STD = JSON.parse(readFileSync(join(src, 'standards.json'), 'utf8'));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
// The standards are drawn as the app's Standards page draws them (ghast/src/core/standardslook.ts), as a page worth
// publishing: numbered sections, the principles in the serif at reading size, each with the capture it was first said
// on, the colours as large chips, the faces as the specimens that were kept, the calls in the designer's words, and the
// dead ends in grey. The page shows the first few of each, in the app's own order.
const SHOWN = { principles: 4, decisions: 2, rejected: 2 };
// The dead ends shown: the first few in the app's order, leaving out one whose reason is already on the page as a decision's.
const deadEnds = () => STD.rejected.filter((r) => !STD.decisions.slice(0, SHOWN.decisions).some((d) => d.why === r.why)).slice(0, SHOWN.rejected);
const TYPE_REFS = { Newsreader: 'type-newsreader', 'DM Sans': 'type-dm-sans', Poppins: 'type-poppins' };
const picOf = (id) => { const e = DEMO.find((x) => x.id === id); return e && /^demo-[\w-]+\.jpg$/.test(e.imageFile || '') ? e.imageFile.slice(5, -4) : null; };
// The capture a line is shown with: the latest one it was said on that has a picture, or the latest of all.
const shownCite = (cs) => cs.find((x) => picOf(x.id)) || cs[0];
const thumb = (c) => picOf(c.id) ? `<img class="std-th" src="/shots/ex-${picOf(c.id)}.webp" width="56" height="56" alt="" loading="lazy">` : '';
const standards = () => {
  const sec = (n, h, body) => `<section class="std-sec"><h3><span>${String(n).padStart(2, '0')}</span>${h}</h3>${body}</section>`;
  const principles = sec(1, 'Principles', `<ol class="std-ps">${STD.principles.slice(0, SHOWN.principles).map((p) => `<li><p class="std-say">${esc(p.text)}</p><p class="std-from">${thumb(shownCite(p.cites))}<span>Said in ${p.cites.length} reasons, lately on <b>${esc(shownCite(p.cites).title)}</b></span></p></li>`).join('')}</ol>`);
  const colour = sec(2, 'Palette', `<ul class="std-sws">${STD.palette.map((s) => `<li><span class="sw" style="--sw: ${s.hex};"></span><code>${s.hex}</code><span class="std-in">${esc(s.cites[0].title)}</span></li>`).join('')}</ul>`);
  const type = sec(3, 'Type', `<ul class="std-faces">${STD.type.map((t) => `<li>${TYPE_REFS[t.name] ? pic(TYPE_REFS[t.name]) : ''}<p class="std-t"><b>${esc(t.name)}</b> <span class="std-in">Named in ${t.cites.length} reason${t.cites.length === 1 ? '' : 's'}</span></p></li>`).join('')}</ul>`);
  const decisions = sec(4, 'Decisions', `<ol class="std-rows">${STD.decisions.slice(0, SHOWN.decisions).map((d) => `<li><p class="std-dt">${esc(d.title)}</p><i class="why">${esc(d.why)}</i><span class="std-in">Decided ${day(d.cite.at)}</span></li>`).join('')}</ol>`);
  const dropped = sec(5, 'Dead ends', `<ol class="std-rows dead">${deadEnds().map((r) => `<li><p class="std-dt"><s>${esc(r.what.replace(/\.$/, ''))}</s></p><i class="why">${esc(r.why)}</i><span class="std-in">Dropped ${day(r.cite.at)}</span></li>`).join('')}</ol>`);
  return `<figure class="std" aria-label="Umbrella’s standards, as Ghast works them out from the example project’s captures and reasons"><figcaption class="std-top"><span class="std-kicker">Standards</span><b class="std-name">Umbrella</b><span class="std-made">From ${STD.blocks} captures, ${STD.worded} with a reason in the designer’s own words.</span></figcaption>${principles}<div class="std-pair">${colour}${type}</div><div class="std-pair">${decisions}${dropped}</div></figure>`;
};
// A file a release carries. Until there is a release it is a name, not a link.
// The island, as the app draws it the moment something is kept: the picture, where it went, and the
// designer's why in their own italic (the site's script types it out again, once, when it is seen).
const island = (name) => {
  const e = byPic(name);
  return `<figure class="isle" aria-label="The island, as Ghast shows it when something is kept"><div class="isle-top">${pic(name)}<span><b>Kept in Umbrella</b> ${esc(e.label || 'Capture')}</span></div><p class="isle-field"><i class="why" data-typed>${esc(e.rationale)}</i></p></figure>`;
};
// A row of the example project's real reasons, the short ones, for the search to run past.
const whys = () => DEMO.filter((e) => e.rationale && e.rationale.length < 72).map((e) => `<i class="why">${esc(e.rationale)}</i>`).join('');
const asset = (label, pattern) => RELEASED
  ? `<a class="pill big" href="https://github.com/${REPO}/releases" data-asset="${pattern}">${label}</a>`
  : `<span class="chip" data-asset="${pattern}">${label}</span>`;

const fill = (text, vars) => text
  // The big soft button: a photograph of a drafting room opens inside it where it is pointed at (The Met, public domain).
  .replace(/<a class="soft" href="([^"]+)">([^<]+)<\/a>/g, (_, h, l) => `<a class="soft" href="${h}"><img class="soft-ph" src="/photos/garnier.webp" width="1000" height="746" alt="" loading="lazy" decoding="async"><span>${l}</span></a>`)
  .replace(/ ?\{\{cover:([\w-]+)\}\}/g, (_, k) => coverStyle(k))
  .replace(/\{\{collection:(\w+)\}\}/g, (_, k) => collection(k))
  .replace(/\[\[released: ([^\]]*?) \|\| ([^\]]*?)\]\]/g, (_, yes, no) => RELEASED ? yes : no)
  .replace(/\{\{blk:([\w-]+)(?:\|([^}]*))?\}\}/g, (_, n, o) => blk(n, o || ''))
  .replace(/\{\{pic:([\w-]+)\}\}/g, (_, n) => pic(n))
  .replace(/\{\{island:([\w-]+)\}\}/g, (_, n) => island(n))
  .replace(/\{\{whys\}\}/g, () => whys())
  .replace(/\{\{standards\}\}/g, () => standards())
  .replace(/\{\{decision:([^}]+)\}\}/g, (_, t) => decision(t))
  .replace(/\{\{shot:([\w-]+)\|([^}]*)\}\}/g, (_, n, a) => shot(n, a))
  .replace(/\{\{still:([\w-]+)\|([^}]*)\}\}/g, (_, n, a) => still(n, a))
  .replace(/\{\{photo:([\w-]+)\|([^}]*)\}\}/g, (_, n, a) => photo(n, a))
  .replace(/\{\{asset:([^|}]*)\|([^}]*)\}\}/g, (_, l, p) => asset(l, p))
  .replace(/\{\{ghost:(\w+):(\d+)\}\}/g, (_, m, s) => ghost(m, +s))
  .replace(/\{\{mark:(\d+)\}\}/g, (_, s) => mark(+s))
  .replace(/\{\{sketch\}\}/g, () => sketch())
  .replace(/\{\{(\w+)\}\}/g, (all, k) => k in vars ? vars[k] : all);

const layout = readFileSync(join(src, 'layout.html'), 'utf8');

for (const file of readdirSync(join(src, 'pages')).filter((f) => f.endsWith('.html'))) {
  // A page is a few "key: value" lines, a line of three dashes, then its body.
  const [head, ...rest] = readFileSync(join(src, 'pages', file), 'utf8').split(/^---$/m);
  const meta = Object.fromEntries(head.trim().split('\n').map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
  const path = meta.path || '/';
  const vars = {
    repo: REPO, service_host: SERVICE_HOST, version, year: '2026',
    explore: SERVICE ? `\n        <li><a href="${SERVICE}/">Explore</a></li>` : '', released: RELEASED ? ' data-released' : '',
    title: esc(meta.title), description: esc(meta.description), path,
    canonical: SITE && meta.robots !== 'noindex' ? `<link rel="canonical" href="${SITE}${path}">\n<meta property="og:url" content="${SITE}${path}">` : '',
    robots: meta.robots ? `<meta name="robots" content="${meta.robots}">` : '',
    og_image: `${SITE}/og.png`, body_class: meta.class || '',
  };
  let html = fill(fill(layout, { ...vars, content: rest.join('---').trim() }), vars);
  // The bar and the menu mark the page you are on (and the section, for a page inside one).
  html = html.replace(/<header class="bar">[\s\S]*?<\/header>/, (bar) => bar.replace(/<a (class="bar-word" )?href="(\/[^"]*)">/g, (a, c, h) =>
    h === path ? `<a ${c || ''}href="${h}" aria-current="page">` : h !== '/' && path.startsWith(h) ? `<a ${c || ''}href="${h}" aria-current="true">` : a));
  const target = meta.out ? join(out, meta.out) : join(out, path, 'index.html');
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, html);
  console.log(target.startsWith(here) ? target.slice(here.length + 1) : target);
}
