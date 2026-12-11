#!/usr/bin/env node
// Batch 13k-Item Legal Visual Discovery Ingest CLI for Ghast.
//
// Fetches up to 10,000 photos + 3,000 short looping videos across Ghast's 8 Curated
// Staff Gardens (@light, @architecture, @film, @print, @interiors, @objects,
// @nature, @type) from legal open-license & attributed API sources:
//   - Art Institute of Chicago CC0 Open API       (no key needed)
//   - Cleveland Museum of Art CC0 Open API        (no key needed)
//   - Wikimedia Commons Open Media (CC0 / CC-BY)  (no key needed; photos & videos)
//   - Pexels API (photos + short videos)          (PEXELS_API_KEY)
//   - Pixabay API (photos + short videos)         (PIXABAY_API_KEY)
//   - Unsplash API (hotlinked photos)             (UNSPLASH_ACCESS_KEY)
//
// Zero runtime dependencies (Node 22 built-in fetch + fs + child_process).
//
// Usage:
//   node scripts/ingest-discovery.mjs --photos=10000 --videos=3000 --out=discovery-seed.sql
//   node scripts/ingest-discovery.mjs --photos=400 --videos=120 --d1=ghast
//   node scripts/ingest-discovery.mjs --gardens=light,film --photos=80 --videos=40 --out=/tmp/sample.sql
//   node scripts/ingest-discovery.mjs --dry-run

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const UA = 'Ghast-Discovery-Ingest (+https://github.com/eoinforker/ghast)';
const OPEN_LICENSE_RE = /\b(cc0|cc-zero|public domain|pd|cc[\s-]?by)\b/i;

export const GARDEN_CONFIG = {
  light: {
    palette: ['#e4964c', '#1f2b38', '#f2e7d5'],
    photoQueries: ['twilight shadow', 'window sunlight', 'moonlight mist', 'rain street lamp', 'golden hour fog'],
    videoQueries: ['sunlight shadows', 'rain window night', 'sunset glow', 'fog street'],
    tags: ['light', 'shadow', 'dusk', 'glow'],
  },
  architecture: {
    palette: ['#8c7d6d', '#3a4654', '#ded6c9'],
    photoQueries: ['architectural facade', 'brutalist concrete', 'stone arch colonnade', 'courtyard elevation', 'modernist building'],
    videoQueries: ['architecture shadows', 'brutalist concrete', 'city facade'],
    tags: ['architecture', 'facade', 'stone', 'geometry'],
  },
  film: {
    palette: ['#3d5c6c', '#c8834b', '#1b222a'],
    photoQueries: ['cinematic street night', '35mm film grain', 'ocean mist cinema'],
    videoQueries: ['ocean waves slow', 'clouds timelapse', 'rain falling', 'wind grass field', 'forest stream', 'city night lights'],
    tags: ['film', 'video', 'loop', 'motion'],
  },
  print: {
    palette: ['#2c4a6b', '#d95436', '#e8d7b5'],
    photoQueries: ['japanese woodblock print', 'vintage poster lithograph', 'risograph screenprint', 'etching engraving plate'],
    videoQueries: ['letterpress printing', 'ink water paper'],
    tags: ['print', 'woodblock', 'poster', 'paper'],
  },
  interiors: {
    palette: ['#c9a56b', '#4d6a5c', '#e6dfd1'],
    photoQueries: ['minimalist interior room', 'mid century chair', 'sunlit studio room', 'stained glass window', 'textile interior'],
    videoQueries: ['sunlight room curtain', 'minimalist interior'],
    tags: ['interiors', 'room', 'chair', 'furniture'],
  },
  objects: {
    palette: ['#9e4e34', '#2c6b64', '#d7cbb9'],
    photoQueries: ['ceramic tea bowl', 'stoneware vessel', 'industrial design object', 'brass metalwork', 'glass vase still life'],
    videoQueries: ['pottery wheel ceramic', 'handmade glass object'],
    tags: ['objects', 'ceramic', 'vessel', 'craft'],
  },
  nature: {
    palette: ['#3c6b53', '#527894', '#d98a5b'],
    photoQueries: ['botanical illustration', 'alpine mountain mist', 'water lilies pond', 'wildflower meadow', 'coastal cliffs'],
    videoQueries: ['ocean swell', 'forest leaves wind', 'waterfall mist', 'mountain clouds'],
    tags: ['nature', 'botanical', 'water', 'landscape'],
  },
  type: {
    palette: ['#1e1d1b', '#c9382a', '#efe8da'],
    photoQueries: ['typography specimen', 'letterpress alphabet', 'editorial book grid', 'calligraphy lettering', 'constructivist poster'],
    videoQueries: ['typography neon sign', 'book pages turning'],
    tags: ['type', 'typography', 'specimen', 'alphabet'],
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
    photos: 10000,
    videos: 3000,
    gardens: Object.keys(GARDEN_CONFIG),
    sources: ['artic', 'cleveland', 'wikimedia', 'pexels', 'pixabay', 'unsplash'],
    out: '',
    d1: '',
    local: false,
    dryRun: false,
    help: false,
  };
  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--local') opts.local = true;
    else if (arg.startsWith('--photos=')) opts.photos = Math.max(0, Number(arg.slice(9)) || 0);
    else if (arg.startsWith('--videos=')) opts.videos = Math.max(0, Number(arg.slice(9)) || 0);
    else if (arg.startsWith('--gardens=')) {
      opts.gardens = arg.slice(10).split(',').map(s => s.trim().toLowerCase()).filter(s => s in GARDEN_CONFIG);
    } else if (arg.startsWith('--sources=')) {
      opts.sources = arg.slice(10).split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    } else if (arg.startsWith('--out=')) opts.out = arg.slice(6).trim();
    else if (arg.startsWith('--d1=')) opts.d1 = arg.slice(5).trim();
  }
  return opts;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const stripHtml = s => (typeof s === 'string' ? s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '');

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

async function fetchArticPage(q, garden, page, limit = 50) {
  const url = `https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(q)}&query[term][is_public_domain]=true&fields=id,title,artist_title,image_id,color,artwork_type_title,thumbnail&page=${page}&limit=${limit}`;
  const j = await getJson(url);
  const out = [];
  for (const c of j?.data || []) {
    if (!c?.id || !c?.image_id || !c?.title) continue;
    const dom = c.color && typeof c.color.h === 'number' ? hslToHex(c.color.h, c.color.s, c.color.l) : null;
    out.push({
      id: `disc-artic-${c.id}`,
      title: String(c.title).trim().slice(0, 180),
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
    });
  }
  return out;
}

async function fetchClevelandPage(q, garden, skip, limit = 50) {
  const url = `https://openaccess-api.clevelandart.org/api/artworks/?has_image=1&cc0=1&q=${encodeURIComponent(q)}&skip=${skip}&limit=${limit}`;
  const j = await getJson(url);
  const out = [];
  for (const c of j?.data || []) {
    const web = c?.images?.web?.url;
    if (!c?.id || !c?.title || !web || !web.startsWith('https://openaccess-cdn.clevelandart.org/')) continue;
    const creator = (c.creators?.[0]?.description || 'Cleveland Museum of Art').split('(')[0].trim().slice(0, 120);
    out.push({
      id: `disc-cma-${c.id}`,
      title: String(c.title).trim().slice(0, 180),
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
    });
  }
  return out;
}

async function fetchWikimediaPage(q, garden, kind, offset = 0, limit = 40) {
  const gsrsearch = kind === 'video' ? `filetype:video ${q}` : `filetype:bitmap ${q}`;
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(gsrsearch)}&gsrlimit=${limit}&gsroffset=${offset}&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=640&format=json`;
  const j = await getJson(url);
  const pages = j?.query?.pages ? Object.values(j.query.pages) : [];
  const out = [];
  for (const p of pages) {
    const info = p?.imageinfo?.[0];
    if (!info) continue;
    if (kind === 'video' && info.mime !== 'video/webm' && info.mime !== 'video/mp4') continue;
    if (kind === 'image' && info.mime !== 'image/jpeg' && info.mime !== 'image/png' && info.mime !== 'image/webp') continue;
    if (typeof info.size === 'number' && info.size > 25 * 1024 * 1024) continue;
    const license = stripHtml(info.extmetadata?.LicenseShortName?.value || '');
    if (license && !OPEN_LICENSE_RE.test(license)) continue;
    const mediaUrl = String(info.url || '').split('?')[0];
    const thumbUrl = String(info.thumburl || (kind === 'image' ? mediaUrl : '')).split('?')[0].replace(/^https:\/\/thumb\.wikimedia\.org\//i, 'https://upload.wikimedia.org/');
    if (!mediaUrl.startsWith('https://upload.wikimedia.org/') || !thumbUrl.startsWith('https://upload.wikimedia.org/')) continue;
    const title = String(p.title || '').replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim().slice(0, 180);
    if (!title) continue;
    out.push({
      id: `disc-wm-${p.pageid}`,
      title,
      creator: stripHtml(info.extmetadata?.Artist?.value).slice(0, 120) || 'Wikimedia Commons',
      source: 'wikimedia',
      sourceLabel: 'Wikimedia',
      sourceUrl: info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}`,
      kind,
      thumbUrl,
      mediaUrl,
      posterUrl: kind === 'video' ? thumbUrl : '',
      width: info.width || 960,
      height: info.height || 720,
      palette: buildPalette(null, garden),
      tags: [...new Set([garden, kind, ...(GARDEN_CONFIG[garden]?.tags || []), ...q.toLowerCase().split(/\s+/)])].slice(0, 10),
      garden,
    });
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
      const f = (v.video_files || []).find(x => x.file_type === 'video/mp4' && (x.width || 0) <= 1280) || (v.video_files || []).find(x => x.file_type === 'video/mp4');
      if (!v?.id || !f?.link || !v?.image) continue;
      out.push({
        id: `disc-pexels-v-${v.id}`,
        title: (String(v.url || '').split('/').filter(Boolean).pop()?.replace(/-\d+$/, '').replace(/-/g, ' ') || q).slice(0, 180),
        creator: String(v.user?.name || 'Pexels').trim().slice(0, 120),
        source: 'pexels',
        sourceLabel: 'Pexels',
        sourceUrl: v.url || `https://www.pexels.com/video/${v.id}/`,
        kind: 'video',
        thumbUrl: v.image,
        mediaUrl: f.link,
        posterUrl: v.image,
        width: v.width || 1280,
        height: v.height || 720,
        palette: buildPalette(null, garden),
        tags: [...new Set([garden, 'film', 'video', ...(GARDEN_CONFIG[garden]?.tags || []), ...q.toLowerCase().split(/\s+/)])].slice(0, 10),
        garden,
      });
    }
  } else {
    for (const p of j?.photos || []) {
      if (!p?.id || !p?.src?.medium || !p?.src?.large2x) continue;
      out.push({
        id: `disc-pexels-${p.id}`,
        title: String(p.alt || `Photograph by ${p.photographer || 'Pexels'}`).trim().slice(0, 180),
        creator: String(p.photographer || 'Pexels').trim().slice(0, 120),
        source: 'pexels',
        sourceLabel: 'Pexels',
        sourceUrl: p.url || `https://www.pexels.com/photo/${p.id}/`,
        kind: 'image',
        thumbUrl: p.src.medium,
        mediaUrl: p.src.large2x,
        width: p.width || 1200,
        height: p.height || 1500,
        palette: buildPalette(p.avg_color, garden),
        tags: [...new Set([garden, ...(GARDEN_CONFIG[garden]?.tags || []), ...q.toLowerCase().split(/\s+/)])].slice(0, 10),
        garden,
      });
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
      const vid = h.videos?.medium || h.videos?.small || h.videos?.tiny;
      if (!vid?.url || !vid?.thumbnail) continue;
      out.push({
        id: `disc-pixabay-v-${h.id}`,
        title: (rawTags.slice(0, 3).join(' · ') || q).slice(0, 180),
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
      });
    } else if (h.webformatURL && h.largeImageURL) {
      out.push({
        id: `disc-pixabay-${h.id}`,
        title: (rawTags.slice(0, 3).join(' · ') || q).slice(0, 180),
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
      });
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
      title: String(p.alt_description || p.description || `Photograph by ${creator}`).trim().slice(0, 180),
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
  console.log(`Ghast Discovery Batch Ingest CLI (up to 10,000 photos + 3,000 short videos)

Usage:
  node scripts/ingest-discovery.mjs [options]

Options:
  --photos=<N>            Target photo count (default: 10000)
  --videos=<N>            Target video count (default: 3000)
  --gardens=<list>        Comma-separated gardens (default: all 8 Staff Gardens)
  --sources=<list>        artic,cleveland,wikimedia,pexels,pixabay,unsplash
  --out=<file.sql>        Write SQL batch file (CREATE TABLE + INSERT OR REPLACE)
  --d1=<db-name>          Execute directly into Cloudflare D1 via wrangler
  --local                 Use --local with wrangler d1 execute (default: --remote)
  --dry-run               Print ingest plan without writing or executing D1
  --help                  Show this help

Environment variables (optional; AIC, Cleveland, and Wikimedia need no keys):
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
    return ['artic', 'cleveland', 'wikimedia'].includes(s);
  });

  console.error(`[ingest] target: ${opts.photos} photos + ${opts.videos} videos across ${opts.gardens.length} gardens`);
  console.error(`[ingest] active sources: ${activeSources.join(', ') || 'none'}`);

  if (opts.dryRun) {
    console.log(JSON.stringify({ ok: true, dryRun: true, targetPhotos: opts.photos, targetVideos: opts.videos, gardens: opts.gardens, activeSources }, null, 2));
    return;
  }

  const seenIds = new Set();
  const seenMedia = new Set();
  const items = [];
  let photoCount = 0;
  let videoCount = 0;

  const addBatch = (batch, maxTotal, isVideo) => {
    let added = 0;
    for (const item of batch) {
      if ((isVideo ? videoCount : photoCount) >= maxTotal) break;
      if (seenIds.has(item.id) || seenMedia.has(item.mediaUrl)) continue;
      seenIds.add(item.id);
      seenMedia.add(item.mediaUrl);
      items.push(item);
      if (isVideo) videoCount++;
      else photoCount++;
      added++;
    }
    return added;
  };

  const photosPerGarden = Math.ceil(opts.photos / Math.max(1, opts.gardens.length));
  const videosPerGarden = Math.ceil(opts.videos / Math.max(1, opts.gardens.length));

  // 1. Collect photos across all selected Staff Gardens
  if (opts.photos > 0) {
    for (const garden of opts.gardens) {
      if (photoCount >= opts.photos) break;
      const cfg = GARDEN_CONFIG[garden];
      const gardenTarget = Math.min(opts.photos, photoCount + photosPerGarden);
      for (const q of cfg.photoQueries) {
        if (photoCount >= gardenTarget) break;
        for (let page = 1; page <= 12 && photoCount < gardenTarget; page++) {
          const batches = await Promise.all([
            activeSources.includes('artic') ? fetchArticPage(q, garden, page) : [],
            activeSources.includes('cleveland') ? fetchClevelandPage(q, garden, (page - 1) * 50) : [],
            activeSources.includes('wikimedia') ? fetchWikimediaPage(q, garden, 'image', (page - 1) * 40) : [],
            activeSources.includes('pexels') ? fetchPexelsPage(q, garden, 'image', page, keys.pexels) : [],
            activeSources.includes('pixabay') ? fetchPixabayPage(q, garden, 'image', page, keys.pixabay) : [],
            activeSources.includes('unsplash') ? fetchUnsplashPage(q, garden, page, keys.unsplash) : [],
          ]);
          const added = batches.reduce((n, b) => n + addBatch(b, gardenTarget, false), 0);
          if (added === 0) break;
          await sleep(150);
        }
      }
      console.error(`[ingest] @${garden}: total photos so far = ${photoCount}`);
    }
  }

  // 2. Collect short looping videos (prioritizing @film and matching gardens)
  if (opts.videos > 0) {
    const videoGardens = opts.gardens.includes('film')
      ? ['film', ...opts.gardens.filter(g => g !== 'film')]
      : opts.gardens;
    for (const garden of videoGardens) {
      if (videoCount >= opts.videos) break;
      const cfg = GARDEN_CONFIG[garden];
      const share = garden === 'film' ? Math.ceil(opts.videos * 0.4) : videosPerGarden;
      const gardenTarget = Math.min(opts.videos, videoCount + share);
      for (const q of cfg.videoQueries) {
        if (videoCount >= gardenTarget) break;
        for (let page = 1; page <= 10 && videoCount < gardenTarget; page++) {
          const batches = await Promise.all([
            activeSources.includes('wikimedia') ? fetchWikimediaPage(q, garden, 'video', (page - 1) * 40) : [],
            activeSources.includes('pexels') ? fetchPexelsPage(q, garden, 'video', page, keys.pexels) : [],
            activeSources.includes('pixabay') ? fetchPixabayPage(q, garden, 'video', page, keys.pixabay) : [],
          ]);
          const added = batches.reduce((n, b) => n + addBatch(b, gardenTarget, true), 0);
          if (added === 0) break;
          await sleep(150);
        }
      }
      console.error(`[ingest] @${garden}: total videos so far = ${videoCount}`);
    }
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
    const CHUNK_SIZE = 250;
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

  if (!opts.out && !opts.d1) {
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
