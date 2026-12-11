#!/usr/bin/env node
// Batch High-Taste Legal Visual Discovery Ingest CLI for Ghast.
//
// Fetches curated contemporary photography, architecture, editorial print,
// industrial objects, interiors, nature, typography, and short quiet looping
// videos across Ghast's 8 Curated Staff Gardens (@light, @architecture, @film,
// @print, @interiors, @objects, @nature, @type) from zero-key open-license APIs
// (plus optional Pexels / Pixabay / Unsplash keys):
//   - Wikimedia Commons Open Media (CC0 / CC-BY)     (no key needed; photos & videos)
//   - Metropolitan Museum of Art Open Access CC0     (no key needed; v1.1/search)
//   - Art Institute of Chicago CC0 Open API          (no key needed)
//   - Cleveland Museum of Art CC0 Open API           (no key needed)
//   - Pexels API (photos + short videos)             (PEXELS_API_KEY)
//   - Pixabay API (photos + short videos)            (PIXABAY_API_KEY)
//   - Unsplash API (hotlinked photos)                (UNSPLASH_ACCESS_KEY)
//
// Zero runtime dependencies (Node 22 built-in fetch + fs + child_process).
//
// Usage:
//   node scripts/ingest-discovery.mjs --photos=700 --videos=45 --sources=wikimedia,met --verify --out=discovery-seed.sql
//   node scripts/ingest-discovery.mjs --photos=700 --videos=45 --sources=wikimedia,met --verify --json=/tmp/seed.json
//   node scripts/ingest-discovery.mjs --photos=400 --videos=60 --d1=ghast
//   node scripts/ingest-discovery.mjs --dry-run

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const UA = 'Ghast (+https://github.com/eoinforker/ghast)';
const OPEN_LICENSE_RE = /\b(cc0|cc-zero|public domain|pd|cc[\s-]?by)\b/i;
const VIDEO_MAX_BYTES = 16 * 1024 * 1024;
const IMAGE_MAX_BYTES = 20 * 1024 * 1024;

// Reject archaic clutter, technical charts, satellite labels, AI-generated clips, raw camera filenames, and off-taste artifacts
const REJECT_TITLE_RE = /\b(openai|sora|midjourney|dall[\s-]?e|stable diffusion|ai[\s-]?generated|cira|goes|jpss|himawari|gravity waves?|nolabels|hurricane|superposition|lichtäther|acton|baron|lobbycard|cemetery|undergroundcemetery|shakespeare'?s country|oil on canvas|portrait of|cabinet with scenes|nby \d+|honda e|mercedes-benz|dash 8|dentist|krak des chevaliers|man with a rosary|arizona state capitol|coin|medal|seal|denarius|tetradrachm|drachm|stater|aureus|solidus|shilling|penny|banknote|currency|postage|stamp|coat of arms|flag of|emblem|logo|icon|favicon|screenshot|diagram|chart|graph|map of|route map|floorplan|census|obituary|newspaper|passport|diploma|certificate|receipt|deed|signature|autograph|mugshot|arrest|grave|tombstone|coffin|mummy|sarcophagus|skeleton|skull|crucifixion|martyrdom|corpse|funeral|battle of|war memorial|soldier|regiment|rifle|pistol|cannon|sword|dagger|helmet|armor|armour|shield|spear|arrowhead|fragment of a|sherd|shard|spindle whorl|loom weight|amulet|scarab|bead|beads|earring|brooch|buckle|button|comb|pin|needle|nail|hook|key|lock|hinge|knife|spoon|fork|wedding|selfie|protest|rally|politician|president|senator|minister|chancellor|wikipedia|wikimedia|test image|placeholder|wikimedia commons|engraving|16th century|17th century|18th century|lutheran|methodist|baptist|parish church|cathedral nave|chapel|basilica|synagogue|mosque interior|altarpiece|crucifix)\b/i;
const RAW_CAMERA_RE = /^(img|dsc|dscf|dscn|pxl|mvimg|dji|gopr|mvi|vid|mov|dfc|p10\d|20\d{6}[_\s-]\d{4,}|photo[_\s-]?\d+|image[_\s-]?\d+|picture[_\s-]?\d+|untitled\s*\d*|\d{3,4}[\s_-]\d{3,4})([\s_-]\d+|$)/i;

export const GARDEN_CONFIG = {
  light: {
    palette: ['#e4964c', '#1f2b38', '#f2e7d5'],
    photoQueries: [
      'James Turrell',
      'Olafur Eliasson',
      'Dan Flavin',
      'Shinjuku night neon',
      'Shibuya night rain',
      'Hong Kong neon night',
      'Dotonbori night reflection',
      'sunlight shadow concrete',
      'golden hour shadows architecture',
      'blue hour reflection urban',
      'misty forest morning sunlight',
      'light beam skylight museum',
      'twilight fog streetlamp',
      'sunset reflection glass facade',
      'chiaroscuro staircase shadow',
      'light installation gallery',
      'neon rain street Japan',
      'long shadows concrete wall',
    ],
    metQueries: [],
    videoQueries: ['sunlight shadows', 'rain night', 'sunset glow', 'fog street'],
    tags: ['light', 'installation', 'shadow', 'neon'],
  },
  architecture: {
    palette: ['#8c7d6d', '#3a4654', '#ded6c9'],
    photoQueries: [
      'Tadao Ando concrete architecture',
      'Peter Zumthor architecture',
      'Zaha Hadid architecture',
      'SANAA museum architecture',
      'brutalist concrete architecture facade',
      'Le Corbusier concrete architecture',
      'Bauhaus Dessau architecture',
      'spiral staircase concrete minimal',
      'Japanese modern architecture concrete',
      'contemporary museum concrete facade',
      'Mies van der Rohe pavilion',
      'Louis Kahn concrete',
      'Oscar Niemeyer modernist',
      'Alvaro Siza architecture',
      'Kengo Kuma architecture',
    ],
    metQueries: [],
    videoQueries: ['architecture shadows', 'brutalist concrete', 'city facade'],
    tags: ['architecture', 'brutalism', 'concrete', 'modernism'],
  },
  film: {
    palette: ['#3d5c6c', '#c8834b', '#1b222a'],
    photoQueries: ['cinematic street night', '35mm film grain', 'ocean mist cinema'],
    metQueries: [],
    videoQueries: [
      'ocean waves',
      'rain night',
      'clouds timelapse',
      'fog mountain',
      'sunlight shadow',
      'water reflection',
      'snow falling',
      'wind grass',
      'sea waves shore',
      'river flow',
      'sunset sky',
      'waterfall mist',
      'night city lights',
      'trees wind',
      'candle flame',
      'wave beach iceland',
      'tokyo street night rain',
      'mist fog forest',
      'waves rocky coast',
      'sunset clouds timelapse',
      'rain window glass',
      'wind wheat field',
      'ocean surf slow',
      'snow storm trees',
      'aurora borealis timelapse',
      'kyoto rain street',
    ],
    tags: ['film', 'video', 'loop', 'motion'],
  },
  print: {
    palette: ['#2c4a6b', '#d95436', '#e8d7b5'],
    photoQueries: [
      'Bauhaus poster graphic design',
      'Swiss graphic design poster',
      'contemporary art exhibition installation',
      'Yayoi Kusama installation exhibition',
      'abstract geometric modernist painting',
      'Josef Albers color abstract',
      'modernist exhibition poster lithograph',
      'screenprint geometric abstract poster',
      'mid century modern graphic poster',
      'minimalist contemporary art gallery',
    ],
    metQueries: [],
    videoQueries: ['letterpress printing', 'ink water paper'],
    tags: ['print', 'modern-art', 'poster', 'graphic'],
  },
  interiors: {
    palette: ['#c9a56b', '#4d6a5c', '#e6dfd1'],
    photoQueries: [
      'Barcelona Pavilion',
      'Villa Savoye interior',
      'Villa Tugendhat',
      'Farnsworth House',
      'Tadao Ando interior',
      'Alvar Aalto interior',
      'Wassily chair Breuer',
      'Eames lounge chair',
      'Barcelona chair Mies',
      'Arne Jacobsen chair',
      'Poul Henningsen lamp',
      'Alvar Aalto chair',
      'Japanese tea room tatami',
      'shoji sliding screen room',
      'Guggenheim atrium',
      'Tate Modern gallery',
      'Fondation Beyeler',
      'Louisiana Museum Denmark',
      'Kiasma interior',
      'brutalist interior concrete',
      'Bauhaus Dessau interior',
      '21st Century Museum Kanazawa',
    ],
    metQueries: [],
    videoQueries: ['sunlight room curtain', 'minimalist interior'],
    tags: ['interiors', 'minimalism', 'space', 'furniture'],
  },
  objects: {
    palette: ['#9e4e34', '#2c6b64', '#d7cbb9'],
    photoQueries: [
      'Dieter Rams Braun design',
      'Isamu Noguchi sculpture',
      'Donald Judd sculpture installation',
      'Olivetti typewriter industrial design',
      'Bauhaus metal teapot lamp design',
      'vintage Leica camera industrial design',
      'contemporary ceramic pottery vessel',
      'Murano modernist glass vase design',
      'Japanese stoneware ceramic bowl',
      'analog synthesizer turntable industrial design',
    ],
    metQueries: [],
    videoQueries: ['pottery wheel ceramic', 'handmade glass object'],
    tags: ['objects', 'industrial-design', 'sculpture', 'ceramic'],
  },
  nature: {
    palette: ['#3c6b53', '#527894', '#d98a5b'],
    photoQueries: [
      'Iceland black sand beach mist',
      'alpine mountain fog minimal',
      'sand dunes shadow minimal',
      'Kyoto bamboo forest mist',
      'dark ocean horizon fog',
      'minimalist moss stone garden japan',
      'fjord mountain reflection mist',
      'volcanic rock basalt iceland',
    ],
    metQueries: [],
    videoQueries: ['ocean swell', 'forest leaves wind', 'waterfall mist', 'mountain clouds'],
    tags: ['nature', 'atmosphere', 'landscape', 'minimal'],
  },
  type: {
    palette: ['#1e1d1b', '#c9382a', '#efe8da'],
    photoQueries: [
      'Swiss typography graphic design',
      'Bauhaus typography specimen',
      'Helvetica typography poster',
      'Tokyo neon sign typography night',
      'constructivist poster typography',
      'letterpress movable type metal',
      'modernist architectural signage typography',
      'Seoul neon street sign night',
      'kinetic typography contemporary art',
      'minimalist graphic design book cover',
    ],
    metQueries: [],
    videoQueries: ['typography neon sign', 'book pages turning'],
    tags: ['type', 'typography', 'graphic-design', 'signage'],
  },
};

export const DISCOVERY_SCHEMA_SQL = `CREATE TABLE IF NOT EXISTS discovery_items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  creator TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL,
  source_label TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'image',
  thumb_url TEXT NOT NULL,
  media_url TEXT NOT NULL,
  poster_url TEXT NOT NULL DEFAULT '',
  width INTEGER,
  height INTEGER,
  palette TEXT NOT NULL DEFAULT '[]',
  tags TEXT NOT NULL DEFAULT '[]',
  garden TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS discovery_items_garden ON discovery_items (garden, kind);`;

export function hslToHex(h, s, l) {
  const hh = ((Number.isFinite(h) ? h : 0) % 360 + 360) % 360;
  const ss = Math.max(0, Math.min(100, Number.isFinite(s) ? s : 0)) / 100;
  const ll = Math.max(0, Math.min(100, Number.isFinite(l) ? l : 0)) / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let r = 0, g = 0, b = 0;
  if (hh < 60) { r = c; g = x; }
  else if (hh < 120) { r = x; g = c; }
  else if (hh < 180) { g = c; b = x; }
  else if (hh < 240) { g = x; b = c; }
  else if (hh < 300) { r = x; b = c; }
  else { r = c; b = x; }
  const hex = v => Math.round(Math.max(0, Math.min(255, (v + m) * 255))).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

export function normalizeHex(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) return `#${s[0]}${s[0]}${s[1]}${s[1]}${s[2]}${s[2]}`.toLowerCase();
  if (/^[0-9a-f]{6}$/i.test(s)) return `#${s}`.toLowerCase();
  return null;
}

export function buildPalette(dominantHex, garden) {
  const fallback = GARDEN_CONFIG[garden]?.palette ?? ['#6b7280', '#1f2937', '#e5e7eb'];
  const norm = normalizeHex(dominantHex);
  if (!norm) return [...fallback];
  return [norm, ...fallback.filter(c => c !== norm)].slice(0, 3);
}

export function isHighTasteItem(item) {
  if (!item?.title || item.title.length < 3) return false;
  if (RAW_CAMERA_RE.test(item.title.trim())) return false;
  if (REJECT_TITLE_RE.test(item.title)) return false;
  const w = Number(item.width) || 0;
  const h = Number(item.height) || 0;
  if (w <= 0 || h <= 0) return false;
  const shortSide = Math.min(w, h);
  if (shortSide < 720) return false;
  const ratio = w / h;
  if (item.kind === 'video') {
    if (ratio < 0.5 || ratio > 2.4) return false;
  } else {
    if (ratio < 0.48 || ratio > 2.15) return false;
  }
  return true;
}

export function sqlEscape(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v)) : 'NULL';
  return `'${String(v).replace(/'/g, "''")}'`;
}

export function itemToInsertSql(item) {
  const cols = '(id, title, creator, source, source_label, source_url, kind, thumb_url, media_url, poster_url, width, height, palette, tags, garden, created_at)';
  const vals = [
    item.id,
    item.title,
    item.creator || '',
    item.source,
    item.sourceLabel,
    item.sourceUrl,
    item.kind,
    item.thumbUrl,
    item.mediaUrl,
    item.posterUrl || '',
    item.width ?? null,
    item.height ?? null,
    JSON.stringify(item.palette || []),
    JSON.stringify(item.tags || []),
    item.garden || '',
    item.createdAt || new Date().toISOString(),
  ].map(sqlEscape).join(', ');
  return `INSERT OR REPLACE INTO discovery_items ${cols} VALUES (${vals});`;
}

export function parseArgs(argv) {
  const opts = {
    photos: 1000,
    videos: 60,
    gardens: Object.keys(GARDEN_CONFIG),
    sources: ['wikimedia', 'met', 'artic', 'cleveland', 'pexels', 'pixabay', 'unsplash'],
    out: '',
    json: '',
    d1: '',
    local: false,
    verify: false,
    dryRun: false,
    help: false,
  };
  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--local') opts.local = true;
    else if (arg === '--verify') opts.verify = true;
    else if (arg.startsWith('--photos=')) opts.photos = Math.max(0, Number(arg.slice(9)) || 0);
    else if (arg.startsWith('--videos=')) opts.videos = Math.max(0, Number(arg.slice(9)) || 0);
    else if (arg.startsWith('--gardens=')) {
      opts.gardens = arg.slice(10).split(',').map(s => s.trim().toLowerCase()).filter(s => s in GARDEN_CONFIG);
    } else if (arg.startsWith('--sources=')) {
      opts.sources = arg.slice(10).split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    } else if (arg.startsWith('--out=')) opts.out = arg.slice(6).trim();
    else if (arg.startsWith('--json=')) opts.json = arg.slice(7).trim();
    else if (arg.startsWith('--d1=')) opts.d1 = arg.slice(5).trim();
  }
  return opts;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const stripHtml = s => (typeof s === 'string' ? s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '');

function cleanTitle(raw) {
  return String(raw || '')
    .replace(/^File:/i, '')
    .replace(/\.[^.]{2,5}$/, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

async function getJson(url, headers = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': UA, ...headers }, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const hostCooldownUntil = new Map();

async function waitHostCooldown(url) {
  let host = '';
  try { host = new URL(url).hostname; } catch { return ''; }
  while (true) {
    const wait = (hostCooldownUntil.get(host) || 0) - Date.now();
    if (wait <= 0) return host;
    await sleep(wait);
  }
}

export async function checkMediaUrl(url, expectKind, timeoutMs = 8000) {
  const probe = async (method, extraHeaders = {}) => {
    const host = await waitHostCooldown(url);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method,
        redirect: 'manual',
        headers: { accept: 'image/*,video/*', 'user-agent': UA, ...extraHeaders },
        signal: controller.signal,
      });
      if ((res.status === 429 || res.status === 503) && host) {
        const retryAfterSec = Number(res.headers.get('retry-after') || 0);
        const backoffMs = retryAfterSec > 0 ? Math.min(25000, Math.max(1500, (retryAfterSec + 2) * 1000)) : 3000;
        const nextUntil = Date.now() + backoffMs;
        if (nextUntil > (hostCooldownUntil.get(host) || 0)) {
          hostCooldownUntil.set(host, nextUntil);
        }
      }
      return res;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let res = await probe('HEAD');
    if (res.status === 429 || res.status === 503) {
      await res.body?.cancel().catch(() => {});
      res = await probe('HEAD');
    }
    if (res.status === 405) {
      await res.body?.cancel().catch(() => {});
      res = await probe('GET', { range: 'bytes=0-0' });
      if (res.status === 429 || res.status === 503) {
        await res.body?.cancel().catch(() => {});
        res = await probe('GET', { range: 'bytes=0-0' });
      }
    }
    const statusOk = res.status === 200 || res.status === 206;
    const ct = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const contentRange = res.headers.get('content-range') || '';
    const rangeTotal = /\/(\d+)$/.test(contentRange) ? Number(RegExp.$1) : 0;
    const cl = rangeTotal || Number(res.headers.get('content-length') || 0);
    await res.body?.cancel().catch(() => {});
    if (!statusOk) return false;
    if (expectKind === 'video') {
      if (ct !== 'video/webm' && ct !== 'video/mp4') return false;
      if (cl > VIDEO_MAX_BYTES) return false;
    } else {
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(ct)) return false;
      if (cl > IMAGE_MAX_BYTES) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function verifyItems(items, concurrency = 2, paceMs = 180) {
  const ok = [];
  let idx = 0;
  let checked = 0;
  const tick = () => {
    checked++;
    if (checked % 25 === 0 || checked === items.length) {
      console.error(`[verify] checked ${checked}/${items.length} (${ok.length} HTTP 200 verified)`);
    }
  };
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      const item = items[i];
      const thumbOk = await checkMediaUrl(item.thumbUrl, 'image');
      if (paceMs > 0) await sleep(paceMs);
      if (!thumbOk) { tick(); continue; }
      let mediaOk = true;
      if (item.mediaUrl !== item.thumbUrl) {
        mediaOk = await checkMediaUrl(item.mediaUrl, item.kind);
        if (paceMs > 0) await sleep(paceMs);
      }
      if (!mediaOk) { tick(); continue; }
      if (item.kind === 'video' && item.posterUrl && item.posterUrl !== item.thumbUrl) {
        const posterOk = await checkMediaUrl(item.posterUrl, 'image');
        if (paceMs > 0) await sleep(paceMs);
        if (!posterOk) { tick(); continue; }
      }
      ok.push(item);
      tick();
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  return ok;
}

/** Art Institute of Chicago CC0 Open API */
async function fetchArticPage(q, garden, page, limit = 40) {
  const url = `https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(q)}&query[term][is_public_domain]=true&fields=id,title,artist_title,image_id,color,artwork_type_title,thumbnail&page=${page}&limit=${limit}`;
  const j = await getJson(url);
  const out = [];
  for (const c of j?.data || []) {
    if (!c?.id || !c?.image_id || !c?.title) continue;
    const dom = c.color && typeof c.color.h === 'number' ? hslToHex(c.color.h, c.color.s, c.color.l) : null;
    const item = {
      id: `disc-artic-${c.id}`,
      title: String(c.title).trim().slice(0, 160),
      creator: String(c.artist_title || 'Art Institute of Chicago').trim().slice(0, 120),
      source: 'artic',
      sourceLabel: 'Art Institute',
      sourceUrl: `https://www.artic.edu/artworks/${c.id}`,
      kind: 'image',
      thumbUrl: `https://www.artic.edu/iiif/2/${c.image_id}/full/400,/0/default.jpg`,
      mediaUrl: `https://www.artic.edu/iiif/2/${c.image_id}/full/843,/0/default.jpg`,
      width: c.thumbnail?.width || 843,
      height: c.thumbnail?.height || 1000,
      palette: buildPalette(dom, garden),
      tags: [...new Set([garden, ...(GARDEN_CONFIG[garden]?.tags || []), ...q.toLowerCase().split(/\s+/)])].slice(0, 10),
      garden,
    };
    if (isHighTasteItem(item)) out.push(item);
  }
  return out;
}

/** Cleveland Museum of Art CC0 Open API */
async function fetchClevelandPage(q, garden, skip, limit = 40) {
  const url = `https://openaccess-api.clevelandart.org/api/artworks/?has_image=1&cc0=1&q=${encodeURIComponent(q)}&skip=${skip}&limit=${limit}`;
  const j = await getJson(url);
  const out = [];
  for (const c of j?.data || []) {
    const web = c?.images?.web?.url;
    if (!c?.id || !c?.title || !web || !web.startsWith('https://openaccess-cdn.clevelandart.org/')) continue;
    const creator = (c.creators?.[0]?.description || 'Cleveland Museum of Art').split('(')[0].trim().slice(0, 120);
    const item = {
      id: `disc-cma-${c.id}`,
      title: String(c.title).trim().slice(0, 160),
      creator,
      source: 'cleveland',
      sourceLabel: 'Cleveland Museum',
      sourceUrl: c.url || `https://clevelandart.org/art/${c.id}`,
      kind: 'image',
      thumbUrl: web,
      mediaUrl: web,
      width: Number(c.images.web.width) || 900,
      height: Number(c.images.web.height) || 900,
      palette: buildPalette(null, garden),
      tags: [...new Set([garden, ...(GARDEN_CONFIG[garden]?.tags || []), ...q.toLowerCase().split(/\s+/)])].slice(0, 10),
      garden,
    };
    if (isHighTasteItem(item)) out.push(item);
  }
  return out;
}

/** Metropolitan Museum of Art Open Access CC0 API (v1.1/search + v1/objects/:id) */
async function fetchMetPage(q, garden, offset = 0, limit = 24) {
  const searchUrl = `https://collectionapi.metmuseum.org/public/collection/v1.1/search?hasImages=true&isPublicDomain=true&q=${encodeURIComponent(q)}&limit=${limit}&offset=${offset}`;
  const j = await getJson(searchUrl);
  const ids = Array.isArray(j?.objectIDs) ? j.objectIDs.slice(0, limit) : [];
  if (!ids.length) return [];

  const out = [];
  const CONC = 6;
  let pos = 0;
  async function worker() {
    while (pos < ids.length) {
      const id = ids[pos++];
      const obj = await getJson(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`, {}, 8000);
      if (!obj || !obj.isPublicDomain) continue;
      const img = String(obj.primaryImageSmall || '').trim();
      if (!img.startsWith('https://images.metmuseum.org/')) continue;
      const title = String(obj.title || '').trim().replace(/\s+/g, ' ').slice(0, 160);
      if (!title) continue;
      const creator = String(obj.artistDisplayName || obj.culture || obj.department || 'The Met').trim().slice(0, 120);
      const cls = String(obj.classification || obj.objectName || '').toLowerCase();
      if (/\b(coins?|arms|armor|weapons?|numismatics|seals?)\b/i.test(cls)) continue;
      const rawTags = [
        garden,
        ...(GARDEN_CONFIG[garden]?.tags || []),
        ...(Array.isArray(obj.tags) ? obj.tags.map(t => String(t?.term || '').toLowerCase()) : []),
        ...q.toLowerCase().split(/\s+/),
      ].filter(Boolean);
      const item = {
        id: `disc-met-${obj.objectID}`,
        title,
        creator,
        source: 'met',
        sourceLabel: 'The Met',
        sourceUrl: obj.objectURL || `https://www.metmuseum.org/art/collection/search/${obj.objectID}`,
        kind: 'image',
        thumbUrl: img,
        mediaUrl: img,
        width: 800,
        height: 960,
        palette: buildPalette(null, garden),
        tags: [...new Set(rawTags)].slice(0, 10),
        garden,
      };
      if (isHighTasteItem(item)) out.push(item);
    }
  }
  await Promise.all(Array.from({ length: CONC }, worker));
  return out;
}

/**
 * Wikimedia Commons Open Media (CC0 / CC-BY) — uses valid Wikimedia `960px` step thumbnails
 * (or original when <=960px wide) so every masonry tile and detail view is crisp >=720p with zero 500px thumbs.
 */
async function fetchWikimediaPage(q, garden, kind, offset = 0, limit = 40) {
  const gsrsearch = kind === 'video' ? `filetype:video filemime:video/webm ${q}` : `filetype:bitmap ${q}`;
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(gsrsearch)}&gsrlimit=${limit}&gsroffset=${offset}&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=960&format=json`;
  const j = await getJson(url);
  const pages = j?.query?.pages ? Object.values(j.query.pages) : [];
  const out = [];
  for (const p of pages) {
    const info = p?.imageinfo?.[0];
    if (!info) continue;
    if (kind === 'video' && info.mime !== 'video/webm' && info.mime !== 'video/mp4') continue;
    if (kind === 'image' && info.mime !== 'image/jpeg' && info.mime !== 'image/png' && info.mime !== 'image/webp') continue;
    const maxBytes = kind === 'video' ? VIDEO_MAX_BYTES : IMAGE_MAX_BYTES;
    if (typeof info.size === 'number' && info.size > maxBytes) continue;
    const license = stripHtml(info.extmetadata?.LicenseShortName?.value || '');
    if (license && !OPEN_LICENSE_RE.test(license)) continue;
    const origUrl = String(info.url || '').split('?')[0];
    const thumb960 = String(info.thumburl || (kind === 'image' ? origUrl : ''))
      .split('?')[0]
      .replace(/^https:\/\/thumb\.wikimedia\.org\//i, 'https://upload.wikimedia.org/');
    if (!origUrl.startsWith('https://upload.wikimedia.org/') || !thumb960.startsWith('https://upload.wikimedia.org/')) continue;

    // Require genuine >= 720p source dimensions
    const w = Number(info.width) || 0;
    const h = Number(info.height) || 0;
    if (Math.min(w, h) < 720) continue;

    // For images >960px wide, use Wikimedia's valid 960px step thumbnail so masonry & detail views load fast & Retina-crisp
    let mediaUrl = origUrl;
    if (kind === 'image' && w > 960 && /\/960px-/.test(thumb960)) {
      mediaUrl = thumb960;
    }

    const title = cleanTitle(p.title);
    if (!title) continue;
    const item = {
      id: `disc-wm-${p.pageid}`,
      title,
      creator: stripHtml(info.extmetadata?.Artist?.value).slice(0, 120) || 'Wikimedia Commons',
      source: 'wikimedia',
      sourceLabel: 'Wikimedia',
      sourceUrl: info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}`,
      kind,
      thumbUrl: thumb960,
      mediaUrl,
      posterUrl: kind === 'video' ? thumb960 : '',
      width: w,
      height: h,
      palette: buildPalette(null, garden),
      tags: [...new Set([garden, kind, ...(GARDEN_CONFIG[garden]?.tags || []), ...q.toLowerCase().split(/\s+/)])].slice(0, 10),
      garden,
    };
    if (isHighTasteItem(item)) out.push(item);
  }
  return out;
}

async function fetchPexelsPage(q, garden, kind, page, apiKey) {
  if (!apiKey) return [];
  const url = kind === 'video'
    ? `https://api.pexels.com/videos/search?query=${encodeURIComponent(q)}&per_page=80&page=${page}`
    : `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=80&page=${page}`;
  const j = await getJson(url, { authorization: apiKey });
  const out = [];
  if (kind === 'video') {
    for (const v of j?.videos || []) {
      const mp4s = (v.video_files || []).filter(x => x.file_type === 'video/mp4' && Math.min(x.width || 0, x.height || 0) >= 720);
      const f = mp4s.find(x => Math.max(x.width || 0, x.height || 0) <= 1920) || mp4s[0];
      if (!v?.id || !f?.link || !v?.image) continue;
      const item = {
        id: `disc-pexels-v-${v.id}`,
        title: (String(v.url || '').split('/').filter(Boolean).pop()?.replace(/-\d+$/, '').replace(/-/g, ' ') || q).slice(0, 160),
        creator: String(v.user?.name || 'Pexels').trim().slice(0, 120),
        source: 'pexels',
        sourceLabel: 'Pexels',
        sourceUrl: v.url || `https://www.pexels.com/video/${v.id}/`,
        kind: 'video',
        thumbUrl: v.image,
        mediaUrl: f.link,
        posterUrl: v.image,
        width: f.width || v.width || 1280,
        height: f.height || v.height || 720,
        palette: buildPalette(null, garden),
        tags: [...new Set([garden, 'film', 'video', ...(GARDEN_CONFIG[garden]?.tags || []), ...q.toLowerCase().split(/\s+/)])].slice(0, 10),
        garden,
      };
      if (isHighTasteItem(item)) out.push(item);
    }
  } else {
    for (const p of j?.photos || []) {
      if (!p?.id || !p?.src?.large || !p?.src?.large2x) continue;
      const item = {
        id: `disc-pexels-${p.id}`,
        title: String(p.alt || `Photograph by ${p.photographer || 'Pexels'}`).trim().slice(0, 160),
        creator: String(p.photographer || 'Pexels').trim().slice(0, 120),
        source: 'pexels',
        sourceLabel: 'Pexels',
        sourceUrl: p.url || `https://www.pexels.com/photo/${p.id}/`,
        kind: 'image',
        thumbUrl: p.src.large,
        mediaUrl: p.src.large2x,
        width: p.width || 1200,
        height: p.height || 1500,
        palette: buildPalette(p.avg_color, garden),
        tags: [...new Set([garden, ...(GARDEN_CONFIG[garden]?.tags || []), ...q.toLowerCase().split(/\s+/)])].slice(0, 10),
        garden,
      };
      if (isHighTasteItem(item)) out.push(item);
    }
  }
  return out;
}

async function fetchPixabayPage(q, garden, kind, page, apiKey) {
  if (!apiKey) return [];
  const url = kind === 'video'
    ? `https://pixabay.com/api/videos/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(q)}&per_page=100&page=${page}`
    : `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(q)}&image_type=photo&per_page=100&page=${page}`;
  const j = await getJson(url);
  const out = [];
  for (const h of j?.hits || []) {
    if (!h?.id) continue;
    const rawTags = String(h.tags || '').split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
    if (kind === 'video') {
      const candidates = [h.videos?.large, h.videos?.medium].filter(v => v?.url && v?.thumbnail && Math.min(v.width || 0, v.height || 0) >= 720);
      const vid = candidates[0];
      if (!vid) continue;
      const item = {
        id: `disc-pixabay-v-${h.id}`,
        title: (rawTags.slice(0, 3).join(' · ') || q).slice(0, 160),
        creator: String(h.user || 'Pixabay').trim().slice(0, 120),
        source: 'pixabay',
        sourceLabel: 'Pixabay',
        sourceUrl: h.pageURL || 'https://pixabay.com/',
        kind: 'video',
        thumbUrl: vid.thumbnail,
        mediaUrl: vid.url,
        posterUrl: vid.thumbnail,
        width: vid.width || 1280,
        height: vid.height || 720,
        palette: buildPalette(null, garden),
        tags: [...new Set([garden, 'film', 'video', ...rawTags])].slice(0, 10),
        garden,
      };
      if (isHighTasteItem(item)) out.push(item);
    } else if (h.webformatURL && h.largeImageURL) {
      const item = {
        id: `disc-pixabay-${h.id}`,
        title: (rawTags.slice(0, 3).join(' · ') || q).slice(0, 160),
        creator: String(h.user || 'Pixabay').trim().slice(0, 120),
        source: 'pixabay',
        sourceLabel: 'Pixabay',
        sourceUrl: h.pageURL || 'https://pixabay.com/',
        kind: 'image',
        thumbUrl: h.webformatURL,
        mediaUrl: h.largeImageURL,
        width: h.imageWidth || 1200,
        height: h.imageHeight || 900,
        palette: buildPalette(null, garden),
        tags: [...new Set([garden, ...rawTags])].slice(0, 10),
        garden,
      };
      if (isHighTasteItem(item)) out.push(item);
    }
  }
  return out;
}

async function fetchUnsplashPage(q, garden, page, accessKey) {
  if (!accessKey) return [];
  const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&per_page=30&page=${page}`;
  const j = await getJson(url, { authorization: `Client-ID ${accessKey}` });
  const out = [];
  for (const p of j?.results || []) {
    if (!p?.id || !p?.urls?.small || !p?.urls?.regular) continue;
    const creator = String(p.user?.name || 'Unsplash').trim().slice(0, 120);
    out.push({
      id: `disc-unsplash-${p.id}`,
      title: String(p.alt_description || p.description || `Photograph by ${creator}`).trim().slice(0, 160),
      creator,
      source: 'unsplash',
      sourceLabel: 'Unsplash',
      sourceUrl: p.links?.html || `https://unsplash.com/photos/${p.id}`,
      kind: 'image',
      thumbUrl: p.urls.small,
      mediaUrl: p.urls.regular,
      width: p.width || 1080,
      height: p.height || 1350,
      palette: buildPalette(p.color, garden),
      tags: [...new Set([garden, ...(GARDEN_CONFIG[garden]?.tags || []), ...q.toLowerCase().split(/\s+/)])].slice(0, 10),
      garden,
    });
  }
  return out;
}

function usage() {
  console.log(`Ghast Discovery High-Taste Batch Ingest CLI

Usage:
  node scripts/ingest-discovery.mjs [options]

Options:
  --photos=<N>            Target photo count across image gardens (default: 1000)
  --videos=<N>            Target looping video count for @film (default: 60)
  --gardens=<list>        Comma-separated gardens (default: all 8 Staff Gardens)
  --sources=<list>        wikimedia,met,artic,cleveland,pexels,pixabay,unsplash
  --verify                Verify every thumbUrl & mediaUrl returns HTTP 200 (no redirects)
  --out=<file.sql>        Write SQL batch file (CREATE TABLE + INSERT OR REPLACE)
  --json=<file.json>      Write verified JSON catalog for downstream palette/bundling
  --d1=<db-name>          Execute directly into Cloudflare D1 via wrangler
  --local                 Use --local with wrangler d1 execute (default: --remote)
  --dry-run               Print ingest plan without writing or executing D1
  --help                  Show this help

Environment variables (optional; Wikimedia, Met, AIC, and Cleveland need no keys):
  PEXELS_API_KEY          Enables Pexels photos + short looping MP4 videos
  PIXABAY_API_KEY         Enables Pixabay photos + short looping MP4 videos
  UNSPLASH_ACCESS_KEY     Enables Unsplash hotlinked photos with creator attribution`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    usage();
    return;
  }

  const keys = {
    pexels: (process.env.PEXELS_API_KEY || '').trim(),
    pixabay: (process.env.PIXABAY_API_KEY || '').trim(),
    unsplash: (process.env.UNSPLASH_ACCESS_KEY || '').trim(),
  };

  const activeSources = opts.sources.filter(s => {
    if (s === 'pexels') return Boolean(keys.pexels);
    if (s === 'pixabay') return Boolean(keys.pixabay);
    if (s === 'unsplash') return Boolean(keys.unsplash);
    return ['wikimedia', 'met', 'artic', 'cleveland'].includes(s);
  });

  console.error(`[ingest] target: ${opts.photos} photos + ${opts.videos} videos across ${opts.gardens.length} gardens`);
  console.error(`[ingest] active sources: ${activeSources.join(', ') || 'none'}`);

  if (opts.dryRun) {
    console.log(JSON.stringify({ ok: true, dryRun: true, targetPhotos: opts.photos, targetVideos: opts.videos, gardens: opts.gardens, activeSources }, null, 2));
    return;
  }

  const seenIds = new Set();
  const seenMedia = new Set();
  const seenTitles = new Set();
  const creatorCounts = new Map();
  const prefixCounts = new Map();
  let items = [];
  let photoCount = 0;
  let videoCount = 0;

  const addBatch = (batch, maxTotal, isVideo) => {
    let added = 0;
    for (const item of batch) {
      if ((isVideo ? videoCount : photoCount) >= maxTotal) break;
      const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]+/g, '');
      const prefix = normTitle.slice(0, 16);
      const creatorKey = `${item.garden}:${String(item.creator || '').toLowerCase().trim()}`;
      if (seenIds.has(item.id) || seenMedia.has(item.mediaUrl) || (normTitle.length > 6 && seenTitles.has(normTitle))) continue;
      if (prefix.length >= 10 && (prefixCounts.get(prefix) || 0) >= 2) continue;
      if (item.creator && !/^wikimedia commons$/i.test(item.creator) && (creatorCounts.get(creatorKey) || 0) >= 2) continue;
      seenIds.add(item.id);
      seenMedia.add(item.mediaUrl);
      if (normTitle.length > 6) seenTitles.add(normTitle);
      if (prefix.length >= 10) prefixCounts.set(prefix, (prefixCounts.get(prefix) || 0) + 1);
      if (item.creator && !/^wikimedia commons$/i.test(item.creator)) {
        creatorCounts.set(creatorKey, (creatorCounts.get(creatorKey) || 0) + 1);
      }
      items.push(item);
      if (isVideo) videoCount++;
      else photoCount++;
      added++;
    }
    return added;
  };

  // Image gardens exclude 'film' so @film stays 100% pure looping video
  const imageGardens = opts.gardens.filter(g => g !== 'film');
  const photosPerGarden = Math.ceil(opts.photos / Math.max(1, imageGardens.length));

  // 1. Collect curated contemporary & open-access photos across the 7 image gardens
  if (opts.photos > 0 && imageGardens.length > 0) {
    for (const garden of imageGardens) {
      if (photoCount >= opts.photos) break;
      const cfg = GARDEN_CONFIG[garden];
      const gardenTarget = Math.min(opts.photos, photoCount + photosPerGarden);
      const metPerGarden = Math.ceil(photosPerGarden * 0.45);
      const perQueryCap = Math.max(5, Math.ceil(photosPerGarden / Math.max(1, cfg.photoQueries.length)) + 2);
      let gardenMetAdded = 0;

      // Met Museum Open Access CC0 queries
      if (activeSources.includes('met') && cfg.metQueries?.length) {
        for (const mq of cfg.metQueries) {
          if (photoCount >= gardenTarget || gardenMetAdded >= metPerGarden) break;
          const batch = await fetchMetPage(mq, garden, 0, 22);
          const n = addBatch(batch, Math.min(gardenTarget, photoCount + (metPerGarden - gardenMetAdded)), false);
          gardenMetAdded += n;
          await sleep(180);
        }
      }

      // Wikimedia, AIC, Cleveland, and optional stock APIs
      for (const q of cfg.photoQueries) {
        if (photoCount >= gardenTarget) break;
        const queryTarget = Math.min(gardenTarget, photoCount + perQueryCap);
        for (let page = 1; page <= 2 && photoCount < queryTarget; page++) {
          const batches = await Promise.all([
            activeSources.includes('wikimedia') ? fetchWikimediaPage(q, garden, 'image', (page - 1) * 30, 30) : [],
            activeSources.includes('artic') ? fetchArticPage(q, garden, page, 30) : [],
            activeSources.includes('cleveland') ? fetchClevelandPage(q, garden, (page - 1) * 30, 30) : [],
            activeSources.includes('pexels') ? fetchPexelsPage(q, garden, 'image', page, keys.pexels) : [],
            activeSources.includes('pixabay') ? fetchPixabayPage(q, garden, 'image', page, keys.pixabay) : [],
            activeSources.includes('unsplash') ? fetchUnsplashPage(q, garden, page, keys.unsplash) : [],
          ]);
          const added = batches.reduce((n, b) => n + addBatch(b, queryTarget, false), 0);
          if (added === 0) break;
          await sleep(150);
        }
      }
      console.error(`[ingest] @${garden}: total photos so far = ${photoCount} (met: ${gardenMetAdded})`);
    }
  }

  // 2. Collect short quiet looping videos for @film
  if (opts.videos > 0 && opts.gardens.includes('film')) {
    const cfg = GARDEN_CONFIG.film;
    const perVideoQueryCap = Math.max(3, Math.ceil(opts.videos / Math.max(1, cfg.videoQueries.length)) + 1);
    for (const q of cfg.videoQueries) {
      if (videoCount >= opts.videos) break;
      const queryTarget = Math.min(opts.videos, videoCount + perVideoQueryCap);
      for (let page = 1; page <= 2 && videoCount < queryTarget; page++) {
        const batches = await Promise.all([
          activeSources.includes('wikimedia') ? fetchWikimediaPage(q, 'film', 'video', (page - 1) * 30, 30) : [],
          activeSources.includes('pexels') ? fetchPexelsPage(q, 'film', 'video', page, keys.pexels) : [],
          activeSources.includes('pixabay') ? fetchPixabayPage(q, 'film', 'video', page, keys.pixabay) : [],
        ]);
        const added = batches.reduce((n, b) => n + addBatch(b, queryTarget, true), 0);
        if (added === 0) break;
        await sleep(150);
      }
    }
    console.error(`[ingest] @film: total videos = ${videoCount}`);
  }

  if (opts.verify && items.length > 0) {
    console.error(`[verify] verifying ${items.length} candidate URLs (HTTP 200, redirect: manual, conc=2, pace=180ms)...`);
    items = await verifyItems(items, 2, 180);
    photoCount = items.filter(i => i.kind === 'image').length;
    videoCount = items.filter(i => i.kind === 'video').length;
    console.error(`[verify] passed: ${items.length} items (${photoCount} photos, ${videoCount} videos)`);
  }

  if (opts.json) {
    const jsonPath = path.resolve(opts.json);
    writeFileSync(jsonPath, JSON.stringify(items, null, 2) + '\n', 'utf8');
    console.error(`[ingest] wrote ${items.length} items to ${jsonPath}`);
  }

  const sqlLines = [DISCOVERY_SCHEMA_SQL, ...items.map(itemToInsertSql)];
  const fullSql = sqlLines.join('\n') + '\n';

  if (opts.out) {
    const outPath = path.resolve(opts.out);
    writeFileSync(outPath, fullSql, 'utf8');
    console.error(`[ingest] wrote ${items.length} items (${photoCount} photos, ${videoCount} videos) to ${outPath}`);
  }

  if (opts.d1) {
    const tmp = mkdtempSync(path.join(tmpdir(), 'ghast-discover-'));
    const CHUNK_SIZE = 200;
    try {
      const schemaFile = path.join(tmp, '000-schema.sql');
      writeFileSync(schemaFile, DISCOVERY_SCHEMA_SQL + '\n', 'utf8');
      const modeFlag = opts.local ? '--local' : '--remote';
      execFileSync('npx', ['wrangler', 'd1', 'execute', opts.d1, modeFlag, '--file', schemaFile], { stdio: 'inherit' });
      for (let i = 0; i < items.length; i += CHUNK_SIZE) {
        const chunkFile = path.join(tmp, `batch-${String(i).padStart(6, '0')}.sql`);
        writeFileSync(chunkFile, items.slice(i, i + CHUNK_SIZE).map(itemToInsertSql).join('\n') + '\n', 'utf8');
        execFileSync('npx', ['wrangler', 'd1', 'execute', opts.d1, modeFlag, '--file', chunkFile], { stdio: 'inherit' });
      }
      console.error(`[ingest] executed ${items.length} inserts into D1 database "${opts.d1}" (${opts.local ? 'local' : 'remote'})`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  if (!opts.out && !opts.d1 && !opts.json) {
    process.stdout.write(fullSql);
  }
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isEntry) {
  main().catch(err => {
    console.error('[ingest] failed:', err);
    process.exitCode = 1;
  });
}
