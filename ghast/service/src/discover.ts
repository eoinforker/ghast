// Curated Staff Gardens, Multi-Source Legal Visual Discovery Engine, Live Are.na
// Search Pass-Through, Zero-GPU CIELAB Colour-Similarity Matching, and Zero-SSRF
// Media Proxy.
//
//   GET /api/discover?q=&garden=&color=&source=&similar=&limit=
//   GET /api/discover/media?u=<encoded-https-url>
//
// Zero runtime dependencies: runs identically on Cloudflare Workers (D1) and Node
// (SQLite). Every external source is queried in parallel with a 4-second timeout
// and graceful fallback so a slow or offline upstream never breaks Discovery.

import type { DB, RateName } from './app';
import { ARENA_API, ARENA_PICTURE_HOSTS } from './arena';
import { ARTIC_API, ARTIC_IIIF, ARTIC_UUID, hslToHex } from './openarchive';

export type GardenHandle =
  | 'light'
  | 'architecture'
  | 'film'
  | 'print'
  | 'interiors'
  | 'objects'
  | 'nature'
  | 'type';

export type DiscoverySource =
  | 'staff'
  | 'arena'
  | 'artic'
  | 'cleveland'
  | 'met'
  | 'wikimedia'
  | 'pexels'
  | 'unsplash'
  | 'pixabay';

export interface StaffGardenCover {
  thumbUrl: string;
  title: string;
  palette?: string;
}

export interface StaffGardenMeta {
  handle: GardenHandle;
  title: string;
  note: string;
  palette: [string, string, string];
  tags: string[];
  defaultQuery: string;
  count: number;
  covers: StaffGardenCover[];
}

export interface DiscoveryItem {
  id: string;
  title: string;
  creator: string;
  source: DiscoverySource;
  sourceLabel: string;
  sourceUrl: string;
  kind: 'image' | 'video';
  thumbUrl: string;
  mediaUrl: string;
  posterUrl?: string;
  width?: number;
  height?: number;
  palette: string[];
  tags: string[];
  garden?: GardenHandle;
}

export interface ArenaChannelHit {
  slug: string;
  title: string;
  author: string;
  length: number;
  url: string;
}

export interface PublicProfileHit {
  handle: string;
  name: string;
  bio: string;
  avatarUrl?: string;
  roomCount: number;
  url: string;
}

export interface PublicGardenHit {
  handle: string;
  name: string;
  slug: string;
  title: string;
  note: string;
  count: number;
  covers: string[];
  url: string;
}

export interface DiscoveryResponse {
  gardens: StaffGardenMeta[];
  items: DiscoveryItem[];
  arenaChannels: ArenaChannelHit[];
  profiles?: PublicProfileHit[];
  publicGardens?: PublicGardenHit[];
  total: number;
  hasMore: boolean;
}

export interface DiscoverDeps {
  db: DB;
  hit(req: Request, name: RateName, subject?: string): Promise<void>;
  fetch: typeof fetch;
  userAgent: string;
  pexelsKey?: string;
  unsplashKey?: string;
  pixabayKey?: string;
  timeoutMs?: number;
}

/** Strict allowlist for /api/discover/media?u=... — zero arbitrary host fetching. */
export const DISCOVER_MEDIA_HOSTS = new Set<string>([
  'www.artic.edu',
  'openaccess-cdn.clevelandart.org',
  'images.metmuseum.org',
  'upload.wikimedia.org',
  'images.are.na',
  'd2w9rnfcy7mm78.cloudfront.net',
  'images.pexels.com',
  'videos.pexels.com',
  'images.unsplash.com',
  'cdn.pixabay.com',
]);

const MEDIA_MAX = 25 * 1024 * 1024;
const JSON_MAX = 4 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 4000;
const ALLOWED_MEDIA_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
]);

export const DISCOVERY_TABLE_SQL = `CREATE TABLE IF NOT EXISTS discovery_items (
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
)`;

const DISCOVERY_INDEX_SQL = `CREATE INDEX IF NOT EXISTS discovery_items_garden ON discovery_items (garden, kind)`;

export const STAFF_GARDENS: readonly Omit<StaffGardenMeta, 'count' | 'covers'>[] = [
  {
    handle: 'light',
    title: 'Light',
    note: 'Twilight, window glow, fog lamps, rain-slick glare, and low sun.',
    palette: ['#e4964c', '#1f2b38', '#f2e7d5'],
    tags: ['light', 'shadow', 'dusk', 'mist', 'glow', 'atmosphere'],
    defaultQuery: 'moonlight twilight rain window',
  },
  {
    handle: 'architecture',
    title: 'Architecture',
    note: 'Stone facades, ironwork ornament, domes, elevations, and civic form.',
    palette: ['#8c7d6d', '#3a4654', '#ded6c9'],
    tags: ['architecture', 'facade', 'ornament', 'elevation', 'stone', 'ironwork'],
    defaultQuery: 'architectural facade elevation ornament',
  },
  {
    handle: 'film',
    title: 'Film',
    note: 'Quiet open-license loops of ocean swell, falling rain, clouds, and wind.',
    palette: ['#3d5c6c', '#c8834b', '#1b222a'],
    tags: ['film', 'video', 'loop', 'motion', 'water', 'clouds'],
    defaultQuery: 'waves clouds rain stream',
  },
  {
    handle: 'print',
    title: 'Print',
    note: 'Woodblocks, lithographs, flat colour planes, and poster composition.',
    palette: ['#2c4a6b', '#d95436', '#e8d7b5'],
    tags: ['print', 'woodblock', 'poster', 'lithograph', 'ink', 'paper'],
    defaultQuery: 'woodblock poster lithograph print',
  },
  {
    handle: 'interiors',
    title: 'Interiors',
    note: 'Quiet rooms, modernist chairs, stained glass, and textile swatches.',
    palette: ['#c9a56b', '#4d6a5c', '#e6dfd1'],
    tags: ['interiors', 'room', 'chair', 'furniture', 'window', 'textile'],
    defaultQuery: 'interior room chair stained glass',
  },
  {
    handle: 'objects',
    title: 'Objects',
    note: 'Tea bowls, glazed stoneware, metalwork, and vessels shaped for daily use.',
    palette: ['#9e4e34', '#2c6b64', '#d7cbb9'],
    tags: ['objects', 'ceramic', 'vessel', 'metalwork', 'craft', 'stoneware'],
    defaultQuery: 'ceramic vessel tea bowl stoneware',
  },
  {
    handle: 'nature',
    title: 'Nature',
    note: 'Water lilies, alpine brooks, botanical plates, pines, and open coast.',
    palette: ['#3c6b53', '#527894', '#d98a5b'],
    tags: ['nature', 'botanical', 'water', 'mountain', 'flora', 'landscape'],
    defaultQuery: 'botanical water lilies landscape flower',
  },
  {
    handle: 'type',
    title: 'Type',
    note: 'Type specimens, constructivist geometry, engraved alphabets, and grids.',
    palette: ['#1e1d1b', '#c9382a', '#efe8da'],
    tags: ['type', 'typography', 'specimen', 'alphabet', 'lettering', 'grid'],
    defaultQuery: 'typography specimen alphabet lettering',
  },
] as const;

const GARDEN_SET = new Set<string>(STAFF_GARDENS.map(g => g.handle));
export function isGardenHandle(v: string): v is GardenHandle {
  return GARDEN_SET.has(v);
}

// ============================================================================
// Zero-GPU CIELAB Colour & Tag Similarity Engine
// ============================================================================

export type Lab = [number, number, number];

/** Normalizes #rgb, #rrggbb, or rrggbb to lowercase #rrggbb, or null if invalid. */
export function normalizeHex(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) {
    return `#${s[0]}${s[0]}${s[1]}${s[1]}${s[2]}${s[2]}`.toLowerCase();
  }
  if (/^[0-9a-f]{6}$/i.test(s)) {
    return `#${s}`.toLowerCase();
  }
  return null;
}

/** Converts an sRGB hex string (#rrggbb or #rgb) into CIE L*a*b* (D65). */
export function hexToLab(hex: string): Lab {
  const norm = normalizeHex(hex);
  if (!norm) return [50, 0, 0];
  const r8 = parseInt(norm.slice(1, 3), 16) / 255;
  const g8 = parseInt(norm.slice(3, 5), 16) / 255;
  const b8 = parseInt(norm.slice(5, 7), 16) / 255;

  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const r = lin(r8);
  const g = lin(g8);
  const b = lin(b8);

  // Linear sRGB -> XYZ (D65 reference white: Xn=0.95047, Yn=1.00000, Zn=1.08883)
  const x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047;
  const y = (r * 0.2126729 + g * 0.7151522 + b * 0.0721750) / 1.00000;
  const z = (r * 0.0193339 + g * 0.1191920 + b * 0.9503041) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  const L = 116 * fy - 16;
  const a = 500 * (fx - fy);
  const bb = 200 * (fy - fz);
  return [L, a, bb];
}

/** Perceptual colour distance (CIE76 ΔE) between two Lab coordinates. */
export function deltaE(labA: Lab, labB: Lab): number {
  const dL = labA[0] - labB[0];
  const da = labA[1] - labB[1];
  const db = labA[2] - labB[2];
  return Math.sqrt(dL * dL + da * da + db * db);
}

/** Minimum CIELAB ΔE from a target colour to any swatch in an item's palette. */
export function paletteDistance(palette: string[], targetLab: Lab): number {
  if (!palette.length) return Number.POSITIVE_INFINITY;
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < palette.length; i++) {
    const h = normalizeHex(palette[i]);
    if (!h) continue;
    // Slight preference (+1.2 per secondary slot) keeps dominant swatch matches first on ties.
    const d = deltaE(hexToLab(h), targetLab) + i * 1.2;
    if (d < best) best = d;
  }
  return best;
}

/** Jaccard similarity (0..1) between two lowercase tag lists. */
export function jaccardTags(tagsA: string[], tagsB: string[]): number {
  const a = new Set(tagsA.map(t => t.trim().toLowerCase()).filter(Boolean));
  const b = new Set(tagsB.map(t => t.trim().toLowerCase()).filter(Boolean));
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
}

function titleTokens(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 3 && !STOP_TITLE_WORDS.has(w));
}

const STOP_TITLE_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'over', 'under', 'near', 'photo',
  'image', 'photograph', 'view', 'study', 'untitled', 'file', 'jpg', 'png', 'webp',
]);

/** Combined visual/chromatic + compositional + thematic similarity score (higher = closer, 0..~1.25). */
export function similarityScore(target: DiscoveryItem, candidate: DiscoveryItem): number {
  let colorScore = 0;
  if (target.palette.length && candidate.palette.length) {
    const targetLabs = target.palette.map(hexToLab);
    const candLabs = candidate.palette.map(hexToLab);
    let minD = Number.POSITIVE_INFINITY;
    for (let i = 0; i < targetLabs.length; i++) {
      for (let j = 0; j < candLabs.length; j++) {
        const d = deltaE(targetLabs[i], candLabs[j]) + (i + j) * 1.5;
        if (d < minD) minD = d;
      }
    }
    colorScore = Math.exp(-minD / 32);
  }
  const tagScore = jaccardTags(target.tags, candidate.tags);
  const wordScore = jaccardTags(titleTokens(target.title), titleTokens(candidate.title));
  let ratioScore = 0.5;
  if (target.width && target.height && candidate.width && candidate.height) {
    const rA = target.width / target.height;
    const rB = candidate.width / candidate.height;
    if (rA > 0 && rB > 0) ratioScore = Math.exp(-Math.abs(Math.log(rA / rB)) / 0.55);
  }
  const gardenBonus = target.garden && candidate.garden && target.garden === candidate.garden ? 0.14 : 0;
  const kindBonus = target.kind === candidate.kind ? 0.05 : 0;
  return colorScore * 0.50 + tagScore * 0.28 + wordScore * 0.16 + ratioScore * 0.10 + gardenBonus + kindBonus;
}

// ============================================================================
// Curated Day-1 Built-In Catalog (56 verified CC0 / open-license works, 7/garden)
// ============================================================================

/** Wraps an allowlisted upstream media URL in the same-origin Zero-SSRF proxy. */
export const mediaProxyUrl = (rawUrl: string): string => `/api/discover/media?u=${encodeURIComponent(rawUrl)}`;
/** Wraps an Are.na picture URL in /api/arena/picture?u=... */
export const arenaPictureUrl = (rawUrl: string): string => `/api/arena/picture?u=${encodeURIComponent(rawUrl)}`;

interface BuiltInSeed {
  id: string;
  garden: GardenHandle;
  title: string;
  creator: string;
  sourceUrl: string;
  kind?: 'image' | 'video';
  thumbRaw: string;
  mediaRaw: string;
  posterRaw?: string;
  width: number;
  height: number;
  palette: [string, string, string];
  tags: string[];
}

const articThumb = (imageId: string) => `${ARTIC_IIIF}/${imageId}/full/400,/0/default.jpg`;
const articFull = (imageId: string) => `${ARTIC_IIIF}/${imageId}/full/843,/0/default.jpg`;

const SITE_MEDIA = '/app/example/';
const siteImg = (file: string) => `${SITE_MEDIA}${file}`;

const BUILTIN_SEEDS: readonly BuiltInSeed[] = [
  // ---- Contemporary Studio Photography, Looping Films & Modernist Works (leading Page 1 & Garden Covers) ----
  {
    id: 'disc-studio-fog-lamps',
    garden: 'light',
    title: 'Rain and streetlamps in night fog',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-fog-lamps.webp'),
    mediaRaw: siteImg('forker-fog-lamps.webp'),
    width: 1600, height: 1066,
    palette: ['#d4852a', '#0c1816', '#f0b860'],
    tags: ['light', 'fog', 'night', 'amber', 'street', 'rain', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-skyline',
    garden: 'light',
    title: 'Dusk skyline framed in leaves',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-skyline.webp'),
    mediaRaw: siteImg('forker-skyline.webp'),
    width: 1068, height: 1600,
    palette: ['#e0894a', '#131610', '#dec3a3'],
    tags: ['light', 'dusk', 'skyline', 'orange', 'sunset', 'leaves', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-crescent',
    garden: 'light',
    title: 'Crescent moon over dark branches',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-crescent.webp'),
    mediaRaw: siteImg('forker-crescent.webp'),
    width: 1066, height: 1600,
    palette: ['#385969', '#1e3237', '#8199ab'],
    tags: ['light', 'moon', 'twilight', 'blue', 'cobalt', 'night', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-fog-walker',
    garden: 'light',
    title: 'Lone figure walking in winter mist',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-fog-walker.webp'),
    mediaRaw: siteImg('forker-fog-walker.webp'),
    width: 1600, height: 1066,
    palette: ['#3f3333', '#0d0c10', '#968b86'],
    tags: ['light', 'mist', 'fog', 'minimal', 'monochrome', 'street', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-puddle',
    garden: 'light',
    title: 'Wet pavement reflection at dusk',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-puddle.webp'),
    mediaRaw: siteImg('forker-puddle.webp'),
    width: 1500, height: 1000,
    palette: ['#4e5f5f', '#181710', '#c28d4b'],
    tags: ['light', 'reflection', 'rain', 'street', 'dusk', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-film-sunset',
    garden: 'film',
    title: 'Low amber sun over open sea',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    kind: 'video',
    thumbRaw: siteImg('forker-sunset.webp'),
    posterRaw: siteImg('forker-sunset.webp'),
    mediaRaw: siteImg('forker-sunset.mp4'),
    width: 720, height: 1280,
    palette: ['#d47d34', '#73543e', '#f0b878'],
    tags: ['film', 'video', 'sunset', 'sea', 'amber', 'light', 'loop', 'contemporary'],
  },
  {
    id: 'disc-studio-film-gulls',
    garden: 'film',
    title: 'Gulls wheeling over grey sea',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    kind: 'video',
    thumbRaw: siteImg('forker-gulls.webp'),
    posterRaw: siteImg('forker-gulls.webp'),
    mediaRaw: siteImg('forker-gulls.mp4'),
    width: 720, height: 1280,
    palette: ['#51667c', '#879bb0', '#c9d4de'],
    tags: ['film', 'video', 'sea', 'birds', 'blue', 'slate', 'coastal', 'loop'],
  },
  {
    id: 'disc-studio-film-dawn',
    garden: 'film',
    title: 'Pink dawn cloud drift',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    kind: 'video',
    thumbRaw: siteImg('forker-dawn.webp'),
    posterRaw: siteImg('forker-dawn.webp'),
    mediaRaw: siteImg('forker-dawn.mp4'),
    width: 1920, height: 1080,
    palette: ['#7490cd', '#d8a6b4', '#14110b'],
    tags: ['film', 'video', 'dawn', 'clouds', 'sky', 'pink', 'blue', 'loop'],
  },
  {
    id: 'disc-studio-film-grass',
    garden: 'film',
    title: 'Golden grass in late wind',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/manifesto/',
    kind: 'video',
    thumbRaw: siteImg('forker-grass.webp'),
    posterRaw: siteImg('forker-grass.webp'),
    mediaRaw: siteImg('forker-grass.mp4'),
    width: 1280, height: 720,
    palette: ['#b58f48', '#281d0f', '#95a7a8'],
    tags: ['film', 'video', 'grass', 'wind', 'golden', 'nature', 'loop'],
  },
  {
    id: 'disc-studio-film-daisies',
    garden: 'film',
    title: 'White daisies in summer breeze',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    kind: 'video',
    thumbRaw: siteImg('forker-daisies.webp'),
    posterRaw: siteImg('forker-daisies.webp'),
    mediaRaw: siteImg('forker-daisies.mp4'),
    width: 1600, height: 900,
    palette: ['#2e5e3d', '#e8ede4', '#1b2c39'],
    tags: ['film', 'video', 'flowers', 'emerald', 'green', 'nature', 'loop'],
  },
  {
    id: 'disc-studio-bookshop-window',
    garden: 'interiors',
    title: 'Warm lamp in a quiet bookshop',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-bookshop-window.webp'),
    mediaRaw: siteImg('forker-bookshop-window.webp'),
    width: 1066, height: 1600,
    palette: ['#c98845', '#10171a', '#4e423d'],
    tags: ['interiors', 'bookshop', 'window', 'warm', 'room', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-cafe-window',
    garden: 'interiors',
    title: 'Afternoon sun across a café window',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-cafe-window.webp'),
    mediaRaw: siteImg('forker-cafe-window.webp'),
    width: 1280, height: 1600,
    palette: ['#c4884c', '#140c08', '#e6cfb2'],
    tags: ['interiors', 'cafe', 'window', 'sunlight', 'shadow', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-coffee',
    garden: 'interiors',
    title: 'Two coffees over cool stone',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-coffee.webp'),
    mediaRaw: siteImg('forker-coffee.webp'),
    width: 1200, height: 1600,
    palette: ['#9ab8aa', '#301b12', '#d7d5ce'],
    tags: ['interiors', 'coffee', 'stone', 'mint', 'table', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-bookshop-door',
    garden: 'interiors',
    title: 'Bookshop doorway in evening light',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-bookshop-door.webp'),
    mediaRaw: siteImg('forker-bookshop-door.webp'),
    width: 1066, height: 1600,
    palette: ['#3d2f24', '#161110', '#d4a66a'],
    tags: ['interiors', 'doorway', 'evening', 'wood', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-courtyard',
    garden: 'architecture',
    title: 'Stone courtyard under overcast sky',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-courtyard.webp'),
    mediaRaw: siteImg('forker-courtyard.webp'),
    width: 1280, height: 1600,
    palette: ['#6c6049', '#14120b', '#d4cec2'],
    tags: ['architecture', 'courtyard', 'stone', 'minimal', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-fisher',
    garden: 'architecture',
    title: 'Silhouette beneath a suspension bridge',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-fisher.webp'),
    mediaRaw: siteImg('forker-fisher.webp'),
    width: 1066, height: 1600,
    palette: ['#a0a695', '#151817', '#d4d3b5'],
    tags: ['architecture', 'bridge', 'steel', 'water', 'minimal', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-rain-crowd',
    garden: 'architecture',
    title: 'Umbrellas in city rain, 35mm',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-rain-crowd.webp'),
    mediaRaw: siteImg('forker-rain-crowd.webp'),
    width: 1600, height: 1066,
    palette: ['#313131', '#121212', '#c8c8c6'],
    tags: ['architecture', 'street', 'rain', 'monochrome', '35mm', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-blossom',
    garden: 'nature',
    title: 'Pale pink blossom against clear sky',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-blossom.webp'),
    mediaRaw: siteImg('forker-blossom.webp'),
    width: 1200, height: 1600,
    palette: ['#e5b9c4', '#7f5a58', '#6898c8'],
    tags: ['nature', 'blossom', 'pink', 'blush', 'spring', 'sky', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-leaves',
    garden: 'nature',
    title: 'Deep emerald foliage in shade',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-leaves.webp'),
    mediaRaw: siteImg('forker-leaves.webp'),
    width: 1066, height: 1600,
    palette: ['#2e6f52', '#1e2211', '#6d9478'],
    tags: ['nature', 'leaves', 'emerald', 'green', 'botanical', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-summit',
    garden: 'nature',
    title: 'Mist clearing above a ridge',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-summit.webp'),
    mediaRaw: siteImg('forker-summit.webp'),
    width: 1500, height: 1600,
    palette: ['#efbb9f', '#251f1f', '#f7dfcb'],
    tags: ['nature', 'mountain', 'mist', 'peach', 'warm', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-flock',
    garden: 'nature',
    title: 'Birds scattered across pale pink sky',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-flock.webp'),
    mediaRaw: siteImg('forker-flock.webp'),
    width: 1600, height: 1066,
    palette: ['#e4dbd8', '#8a8c8e', '#d6b4bc'],
    tags: ['nature', 'birds', 'sky', 'minimal', 'pink', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-pond',
    garden: 'nature',
    title: 'Still pond and overhanging branches',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-pond.webp'),
    mediaRaw: siteImg('forker-pond.webp'),
    width: 1500, height: 1001,
    palette: ['#2c576f', '#101d24', '#638894'],
    tags: ['nature', 'water', 'teal', 'blue', 'calm', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-dresser-pitcher',
    garden: 'objects',
    title: 'Geometric ceramic pitcher',
    creator: 'Christopher Dresser',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/207144',
    thumbRaw: siteImg('dresser-pitcher.webp'),
    mediaRaw: siteImg('dresser-pitcher.webp'),
    width: 720, height: 555,
    palette: ['#c96a2a', '#1a1816', '#e29a58'],
    tags: ['objects', 'ceramic', 'amber', 'industrial', 'vessel', 'dresser', 'design'],
  },
  {
    id: 'disc-studio-dresser-bottle',
    garden: 'objects',
    title: 'Glazed teal ceramic bottle',
    creator: 'Christopher Dresser',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/207145',
    thumbRaw: siteImg('dresser-bottle.webp'),
    mediaRaw: siteImg('dresser-bottle.webp'),
    width: 357, height: 720,
    palette: ['#294b54', '#51787f', '#12181a'],
    tags: ['objects', 'ceramic', 'teal', 'blue', 'vessel', 'dresser', 'design'],
  },
  {
    id: 'disc-studio-dresser-rack',
    garden: 'objects',
    title: 'Electroplated geometric toast rack',
    creator: 'Christopher Dresser',
    sourceUrl: 'https://www.artic.edu/artworks/145824',
    thumbRaw: siteImg('dresser-toast-rack.webp'),
    mediaRaw: siteImg('dresser-toast-rack.webp'),
    width: 843, height: 666,
    palette: ['#80868a', '#c8cdd0', '#2b2d2e'],
    tags: ['objects', 'metal', 'minimal', 'industrial', 'geometry', 'dresser', 'design'],
  },
  {
    id: 'disc-studio-byrne-euclid',
    garden: 'print',
    title: 'The Elements of Euclid in Primary Colour',
    creator: 'Oliver Byrne',
    sourceUrl: 'https://archive.org/details/firstsixbooksofe00eucl',
    thumbRaw: siteImg('byrne-euclid.webp'),
    mediaRaw: siteImg('byrne-euclid.webp'),
    width: 1029, height: 1400,
    palette: ['#d43b2a', '#2c5ba8', '#e6b82e'],
    tags: ['print', 'geometry', 'red', 'blue', 'yellow', 'graphic', 'book', 'colour'],
  },
  {
    id: 'disc-studio-dow-sky',
    garden: 'print',
    title: 'The Big Sky, or Marshes',
    creator: 'Arthur Wesley Dow',
    sourceUrl: 'https://www.artic.edu/artworks/45950',
    thumbRaw: siteImg('dow-sky-1.webp'),
    mediaRaw: siteImg('dow-sky-1.webp'),
    width: 1400, height: 899,
    palette: ['#e0ceb9', '#7d9299', '#c2926b'],
    tags: ['print', 'woodblock', 'horizon', 'sky', 'minimal', 'japanese', 'composition'],
  },
  {
    id: 'disc-studio-dow-lily',
    garden: 'print',
    title: 'Water Lily woodblock',
    creator: 'Arthur Wesley Dow',
    sourceUrl: 'https://www.artic.edu/artworks/45951',
    thumbRaw: siteImg('dow-lily.webp'),
    mediaRaw: siteImg('dow-lily.webp'),
    width: 557, height: 1400,
    palette: ['#406775', '#82948b', '#ecd5bc'],
    tags: ['print', 'woodblock', 'teal', 'green', 'mint', 'botanical', 'composition'],
  },
  {
    id: 'disc-studio-bodoni',
    garden: 'type',
    title: 'Manuale Tipografico capitals',
    creator: 'Giambattista Bodoni',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/354614',
    thumbRaw: siteImg('bodoni-manuale.webp'),
    mediaRaw: siteImg('bodoni-manuale.webp'),
    width: 1234, height: 912,
    palette: ['#ede8d9', '#1e1d1b', '#aca798'],
    tags: ['type', 'typography', 'specimen', 'serif', 'editorial', 'print', 'classic'],
  },
  {
    id: 'disc-studio-calligraphy',
    garden: 'type',
    title: 'Hand-painted street brushwork',
    creator: 'Eoin Forker',
    sourceUrl: 'https://ghast-site.eoinfr7.workers.dev/',
    thumbRaw: siteImg('forker-calligraphy.webp'),
    mediaRaw: siteImg('forker-calligraphy.webp'),
    width: 1200, height: 1600,
    palette: ['#1c1b18', '#d9d4c7', '#434139'],
    tags: ['type', 'lettering', 'brush', 'ink', 'street', 'contemporary', 'photography'],
  },
  {
    id: 'disc-studio-caslon',
    garden: 'type',
    title: 'A Specimen of Printing Types',
    creator: 'William Caslon',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/354615',
    thumbRaw: siteImg('caslon-specimen.webp'),
    mediaRaw: siteImg('caslon-specimen.webp'),
    width: 1066, height: 1400,
    palette: ['#d3cdbd', '#1e1d1b', '#9e9788'],
    tags: ['type', 'typography', 'specimen', 'grid', 'editorial', 'print'],
  },

  // ---- @light (7) ----
  {
    id: 'disc-light-moonrise',
    garden: 'light',
    title: 'Copenhagen Harbor by Moonlight',
    creator: 'Johan Christian Dahl',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/439343',
    thumbRaw: 'https://images.metmuseum.org/CRDImages/ep/web-large/DP-17567-001.jpg',
    mediaRaw: 'https://images.metmuseum.org/CRDImages/ep/web-large/DP-17567-001.jpg',
    width: 843, height: 550,
    palette: ['#b5670e', '#2d241b', '#e2b66d'],
    tags: ['light', 'moon', 'dusk', 'amber', 'landscape', 'glow'],
  },
  {
    id: 'disc-light-window',
    garden: 'light',
    title: 'Moonlight, Strandgade 30',
    creator: 'Vilhelm Hammershoi',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/441933',
    thumbRaw: 'https://images.metmuseum.org/CRDImages/ep/web-large/DP273105.jpg',
    mediaRaw: 'https://images.metmuseum.org/CRDImages/ep/web-large/DP273105.jpg',
    width: 843, height: 673,
    palette: ['#356b9c', '#1c2b3c', '#d8c59e'],
    tags: ['light', 'window', 'blue', 'night', 'interior', 'shadow'],
  },
  {
    id: 'disc-light-moon-night',
    garden: 'light',
    title: 'Winter Scene in Moonlight',
    creator: 'Henry Farrer',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/16577',
    thumbRaw: 'https://images.metmuseum.org/CRDImages/ad/web-large/DT1541.jpg',
    mediaRaw: 'https://images.metmuseum.org/CRDImages/ad/web-large/DT1541.jpg',
    width: 843, height: 663,
    palette: ['#93720b', '#201e17', '#d8c37c'],
    tags: ['light', 'night', 'moon', 'ochre', 'shadow', 'atmosphere'],
  },
  {
    id: 'disc-light-saint-lazare',
    garden: 'light',
    title: 'Red Sunset',
    creator: 'Arkhyp Kuindzhi',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/436833',
    thumbRaw: 'https://images.metmuseum.org/CRDImages/ep/web-large/DT2557.jpg',
    mediaRaw: 'https://images.metmuseum.org/CRDImages/ep/web-large/DT2557.jpg',
    width: 843, height: 611,
    palette: ['#853429', '#5a738a', '#d7d5cc'],
    tags: ['light', 'sunset', 'red', 'atmosphere', 'sky', 'evening'],
  },
  {
    id: 'disc-light-rainy-day',
    garden: 'light',
    title: 'Bar Harbor, Twilight',
    creator: 'John La Farge',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/11387',
    thumbRaw: 'https://images.metmuseum.org/CRDImages/ad/web-large/DP-29988-001.jpg',
    mediaRaw: 'https://images.metmuseum.org/CRDImages/ad/web-large/DP-29988-001.jpg',
    width: 843, height: 630,
    palette: ['#708494', '#31373d', '#cfc9be'],
    tags: ['light', 'twilight', 'overcast', 'sky', 'horizon', 'atmosphere'],
  },
  {
    id: 'disc-light-dawn-sunset',
    garden: 'light',
    title: 'Dawn and Sunset',
    creator: 'Henry Peach Robinson',
    sourceUrl: 'https://clevelandart.org/art/1998.105',
    thumbRaw: 'https://openaccess-cdn.clevelandart.org/1998.105/1998.105_web.jpg',
    mediaRaw: 'https://openaccess-cdn.clevelandart.org/1998.105/1998.105_web.jpg',
    width: 1255, height: 893,
    palette: ['#9c7c5c', '#3d2f24', '#e3d3bc'],
    tags: ['light', 'dawn', 'sunset', 'photography', 'warm', 'window'],
  },
  {
    id: 'disc-light-mishima-mist',
    garden: 'light',
    title: 'Mishima: Morning Mist',
    creator: 'Utagawa Hiroshige',
    sourceUrl: 'https://www.artic.edu/artworks/10926',
    thumbRaw: siteImg('hiroshige-mist.webp'),
    mediaRaw: siteImg('hiroshige-mist.webp'),
    width: 843, height: 540,
    palette: ['#2b4a6e', '#6f7f8a', '#e6dfd0'],
    tags: ['light', 'mist', 'morning', 'fog', 'blue', 'atmosphere'],
  },

  // ---- @architecture (7) ----
  {
    id: 'disc-arch-sullivan-grille',
    garden: 'architecture',
    title: 'Wall Stencil Ornament',
    creator: 'Peter Bonnett Wight',
    sourceUrl: 'https://www.artic.edu/artworks/70837',
    thumbRaw: siteImg('wight-stencil.webp'),
    mediaRaw: siteImg('wight-stencil.webp'),
    width: 843, height: 667,
    palette: ['#5e574e', '#262422', '#cfc9be'],
    tags: ['architecture', 'ornament', 'stencil', 'chicago', 'geometry', 'pattern'],
  },
  {
    id: 'disc-arch-gage-spandrel',
    garden: 'architecture',
    title: 'Palace of Nineveh Architectural Plate',
    creator: 'Owen Jones',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/352521',
    thumbRaw: siteImg('jones-nineveh.webp'),
    mediaRaw: siteImg('jones-nineveh.webp'),
    width: 843, height: 636,
    palette: ['#6d6963', '#2e2c2a', '#d8d5ce'],
    tags: ['architecture', 'facade', 'ornament', 'relief', 'elevation', 'pattern'],
  },
  {
    id: 'disc-arch-burnham-park',
    garden: 'architecture',
    title: 'Plan of Chicago, Plate 63, Plan of a Proposed Park',
    creator: 'Daniel Hudson Burnham',
    sourceUrl: 'https://www.artic.edu/artworks/196328',
    thumbRaw: siteImg('burnham-park.webp'),
    mediaRaw: siteImg('burnham-park.webp'),
    width: 843, height: 1014,
    palette: ['#cdb289', '#6e7e67', '#3f494a'],
    tags: ['architecture', 'plan', 'urbanism', 'drawing', 'civic', 'grid'],
  },
  {
    id: 'disc-arch-wight-dome',
    garden: 'architecture',
    title: 'Williamsburg Savings Bank, Dome Decoration',
    creator: 'Peter Bonnett Wight',
    sourceUrl: 'https://www.artic.edu/artworks/70836',
    thumbRaw: siteImg('wight-dome.webp'),
    mediaRaw: siteImg('wight-dome.webp'),
    width: 843, height: 824,
    palette: ['#5d86cf', '#c9a653', '#2d3b54'],
    tags: ['architecture', 'dome', 'drawing', 'cobalt', 'gold', 'ornament'],
  },
  {
    id: 'disc-arch-stewart-elevation',
    garden: 'architecture',
    title: 'Temple Colonnade and Courtyard',
    creator: 'Wenceslaus Hollar',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/360743',
    thumbRaw: 'https://images.metmuseum.org/CRDImages/dp/web-large/DP822905.jpg',
    mediaRaw: 'https://images.metmuseum.org/CRDImages/dp/web-large/DP822905.jpg',
    width: 625, height: 843,
    palette: ['#87837b', '#383633', '#e2dfd7'],
    tags: ['architecture', 'elevation', 'facade', 'drawing', 'colonnade', 'courtyard'],
  },
  {
    id: 'disc-arch-amiens-facade',
    garden: 'architecture',
    title: 'Amiens, Northern Facade of the Transept',
    creator: 'Henri Le Secq',
    sourceUrl: 'https://clevelandart.org/art/1996.253',
    thumbRaw: 'https://openaccess-cdn.clevelandart.org/1996.253/1996.253_web.jpg',
    mediaRaw: 'https://openaccess-cdn.clevelandart.org/1996.253/1996.253_web.jpg',
    width: 633, height: 893,
    palette: ['#9f8b75', '#42362a', '#ded2c0'],
    tags: ['architecture', 'stone', 'cathedral', 'photography', 'facade', 'gothic'],
  },
  {
    id: 'disc-arch-thanjavur-hall',
    garden: 'architecture',
    title: 'South Facade of the Quadrangle of the Nayak Darbar Hall',
    creator: 'Captain Linnaeus Tripe',
    sourceUrl: 'https://clevelandart.org/art/2020.213',
    thumbRaw: 'https://openaccess-cdn.clevelandart.org/2020.213/2020.213_web.jpg',
    mediaRaw: 'https://openaccess-cdn.clevelandart.org/2020.213/2020.213_web.jpg',
    width: 900, height: 726,
    palette: ['#a98d6b', '#4d3a27', '#e7dac6'],
    tags: ['architecture', 'facade', 'photography', 'columns', 'courtyard', 'stone'],
  },

  // ---- @film (6 verified HTTP-200 open-license Wikimedia Commons WebM loops; paired with 5 studio MP4s = 11 clips) ----
  {
    id: 'disc-film-sunset-clouds',
    garden: 'film',
    title: 'Clouds at Sunset (Time Lapse)',
    creator: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Clouds_at_sunset_(time_lapse).webm',
    kind: 'video',
    thumbRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/47/Clouds_at_sunset_%28time_lapse%29.webm/960px-Clouds_at_sunset_%28time_lapse%29.webm.jpg',
    posterRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/47/Clouds_at_sunset_%28time_lapse%29.webm/960px-Clouds_at_sunset_%28time_lapse%29.webm.jpg',
    mediaRaw: 'https://upload.wikimedia.org/wikipedia/commons/4/47/Clouds_at_sunset_%28time_lapse%29.webm',
    width: 1920, height: 1080,
    palette: ['#d47b3b', '#384661', '#f1be83'],
    tags: ['film', 'video', 'clouds', 'sunset', 'timelapse', 'light', 'sky'],
  },
  {
    id: 'disc-film-night-rain',
    garden: 'film',
    title: 'Nighttime Freezing Rain on Glass',
    creator: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:The_nighttime_attack_of_freezing_rain_rattled_the_front_windows_of_the_car..webm',
    kind: 'video',
    thumbRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a5/The_nighttime_attack_of_freezing_rain_rattled_the_front_windows_of_the_car..webm/960px-The_nighttime_attack_of_freezing_rain_rattled_the_front_windows_of_the_car..webm.jpg',
    posterRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a5/The_nighttime_attack_of_freezing_rain_rattled_the_front_windows_of_the_car..webm/960px-The_nighttime_attack_of_freezing_rain_rattled_the_front_windows_of_the_car..webm.jpg',
    mediaRaw: 'https://upload.wikimedia.org/wikipedia/commons/a/a5/The_nighttime_attack_of_freezing_rain_rattled_the_front_windows_of_the_car..webm',
    width: 1280, height: 720,
    palette: ['#1d2633', '#c68d46', '#6b7b8f'],
    tags: ['film', 'video', 'rain', 'night', 'glass', 'light', 'loop'],
  },
  {
    id: 'disc-film-autumn-leaves',
    garden: 'film',
    title: 'Dead Leaves on Ground',
    creator: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Dead_Leaves_On_Ground.webm',
    kind: 'video',
    thumbRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3c/Dead_Leaves_On_Ground.webm/960px-Dead_Leaves_On_Ground.webm.jpg',
    posterRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3c/Dead_Leaves_On_Ground.webm/960px-Dead_Leaves_On_Ground.webm.jpg',
    mediaRaw: 'https://upload.wikimedia.org/wikipedia/commons/3/3c/Dead_Leaves_On_Ground.webm',
    width: 1920, height: 1080,
    palette: ['#8b5732', '#3c3024', '#c9a16d'],
    tags: ['film', 'video', 'leaves', 'autumn', 'nature', 'texture', 'loop'],
  },
  {
    id: 'disc-film-blue-sky',
    garden: 'film',
    title: 'Blue Sky Through Pines',
    creator: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Video_Codec_Test_blue_sky_1080p25.y4m.webm',
    kind: 'video',
    thumbRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e0/Video_Codec_Test_blue_sky_1080p25.y4m.webm/960px-Video_Codec_Test_blue_sky_1080p25.y4m.webm.jpg',
    posterRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e0/Video_Codec_Test_blue_sky_1080p25.y4m.webm/960px-Video_Codec_Test_blue_sky_1080p25.y4m.webm.jpg',
    mediaRaw: 'https://upload.wikimedia.org/wikipedia/commons/e/e0/Video_Codec_Test_blue_sky_1080p25.y4m.webm',
    width: 1920, height: 1080,
    palette: ['#3d75b5', '#2a4734', '#a7c6e4'],
    tags: ['film', 'video', 'sky', 'blue', 'trees', 'nature', 'loop'],
  },
  {
    id: 'disc-film-herzliya-waves',
    garden: 'film',
    title: 'Water Waves at Herzliya Beach',
    creator: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Water_waves_in_Herzliya_beach.webm',
    kind: 'video',
    thumbRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/09/Water_waves_in_Herzliya_beach.webm/960px-Water_waves_in_Herzliya_beach.webm.jpg',
    posterRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/09/Water_waves_in_Herzliya_beach.webm/960px-Water_waves_in_Herzliya_beach.webm.jpg',
    mediaRaw: 'https://upload.wikimedia.org/wikipedia/commons/0/09/Water_waves_in_Herzliya_beach.webm',
    width: 1920, height: 1080,
    palette: ['#34708a', '#d7c39d', '#e8eef2'],
    tags: ['film', 'video', 'waves', 'ocean', 'sea', 'coast', 'water', 'loop'],
  },
  {
    id: 'disc-film-cascade-stream',
    garden: 'film',
    title: 'Cascading Stream at Cascade Springs',
    creator: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Cascading_stream_at_Cascade_Springs,_May_17.webm',
    kind: 'video',
    thumbRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/47/Cascading_stream_at_Cascade_Springs%2C_May_17.webm/960px-Cascading_stream_at_Cascade_Springs%2C_May_17.webm.jpg',
    posterRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/47/Cascading_stream_at_Cascade_Springs%2C_May_17.webm/960px-Cascading_stream_at_Cascade_Springs%2C_May_17.webm.jpg',
    mediaRaw: 'https://upload.wikimedia.org/wikipedia/commons/4/47/Cascading_stream_at_Cascade_Springs%2C_May_17.webm',
    width: 1280, height: 720,
    palette: ['#3b6344', '#5b7680', '#d4d9d1'],
    tags: ['film', 'video', 'stream', 'water', 'forest', 'nature', 'loop'],
  },

  // ---- @print (7 — all same-origin /app/example/ webp plates, 0% 502) ----
  {
    id: 'disc-print-great-wave',
    garden: 'print',
    title: 'Under the Wave off Kanagawa',
    creator: 'Katsushika Hokusai',
    sourceUrl: 'https://www.artic.edu/artworks/24645',
    thumbRaw: siteImg('hokusai-wave.webp'),
    mediaRaw: siteImg('hokusai-wave.webp'),
    width: 843, height: 578,
    palette: ['#264c7d', '#e2d2b5', '#4b7ca6'],
    tags: ['print', 'woodblock', 'wave', 'prussian-blue', 'japan', 'water'],
  },
  {
    id: 'disc-print-summit-shower',
    garden: 'print',
    title: 'Shower Below the Summit',
    creator: 'Katsushika Hokusai',
    sourceUrl: 'https://www.artic.edu/artworks/87008',
    thumbRaw: siteImg('hokusai-summit.webp'),
    mediaRaw: siteImg('hokusai-summit.webp'),
    width: 843, height: 583,
    palette: ['#9c4b34', '#2c3d4f', '#d9cbb3'],
    tags: ['print', 'woodblock', 'fuji', 'storm', 'terracotta', 'mountain'],
  },
  {
    id: 'disc-print-sudden-shower',
    garden: 'print',
    title: 'Sudden Shower over Shin Ohashi Bridge and Atake',
    creator: 'Utagawa Hiroshige',
    sourceUrl: 'https://www.artic.edu/artworks/64447',
    thumbRaw: siteImg('hiroshige-shower.webp'),
    mediaRaw: siteImg('hiroshige-shower.webp'),
    width: 843, height: 1231,
    palette: ['#4b6570', '#c7b89c', '#2a3338'],
    tags: ['print', 'woodblock', 'rain', 'bridge', 'japan', 'atmosphere'],
  },
  {
    id: 'disc-print-snow-shrine',
    garden: 'print',
    title: 'Snow at Benzaiten Shrine in Inokashira Pond',
    creator: 'Utagawa Hiroshige',
    sourceUrl: 'https://www.artic.edu/artworks/19040',
    thumbRaw: siteImg('hiroshige-snow.webp'),
    mediaRaw: siteImg('hiroshige-snow.webp'),
    width: 843, height: 541,
    palette: ['#397284', '#e5ded0', '#96493a'],
    tags: ['print', 'woodblock', 'snow', 'teal', 'winter', 'pond'],
  },
  {
    id: 'disc-print-divan-japonais',
    garden: 'print',
    title: 'Divan Japonais',
    creator: 'Henri de Toulouse-Lautrec',
    sourceUrl: 'https://www.artic.edu/artworks/67166',
    thumbRaw: siteImg('lautrec-divan.webp'),
    mediaRaw: siteImg('lautrec-divan.webp'),
    width: 843, height: 1122,
    palette: ['#c9a43b', '#22211e', '#c95c38'],
    tags: ['print', 'poster', 'lithograph', 'paris', 'yellow', 'graphic'],
  },
  {
    id: 'disc-print-france-champagne',
    garden: 'print',
    title: 'France-Champagne',
    creator: 'Pierre Bonnard',
    sourceUrl: 'https://www.artic.edu/artworks/116238',
    thumbRaw: siteImg('bonnard-champagne.webp'),
    mediaRaw: siteImg('bonnard-champagne.webp'),
    width: 843, height: 1118,
    palette: ['#dcb065', '#c8582c', '#26231f'],
    tags: ['print', 'poster', 'lithograph', 'amber', 'paris', 'lettering'],
  },
  {
    id: 'disc-print-die-brucke',
    garden: 'print',
    title: 'Poster for Die Brucke',
    creator: 'Ernst Ludwig Kirchner',
    sourceUrl: 'https://www.artic.edu/artworks/29979',
    thumbRaw: siteImg('kirchner-brucke.webp'),
    mediaRaw: siteImg('kirchner-brucke.webp'),
    width: 843, height: 1169,
    palette: ['#d68f24', '#23201b', '#e7d5a8'],
    tags: ['print', 'poster', 'woodcut', 'expressionism', 'ochre', 'type'],
  },

  // ---- @interiors (7) ----
  {
    id: 'disc-interiors-bedroom',
    garden: 'interiors',
    title: 'Composition with Gray and Light Red',
    creator: 'Piet Mondrian',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/488978',
    thumbRaw: siteImg('mondrian-gray-red.webp'),
    mediaRaw: siteImg('mondrian-gray-red.webp'),
    width: 843, height: 843,
    palette: ['#c8422b', '#8e8d87', '#e5e2dc'],
    tags: ['interiors', 'modernism', 'red', 'grid', 'geometry', 'abstract'],
  },
  {
    id: 'disc-interiors-mackintosh-chair',
    garden: 'interiors',
    title: 'Armchair',
    creator: 'Charles Rennie Mackintosh',
    sourceUrl: 'https://www.artic.edu/artworks/156437',
    thumbRaw: siteImg('mackintosh-armchair.webp'),
    mediaRaw: siteImg('mackintosh-armchair.webp'),
    width: 843, height: 1070,
    palette: ['#99947e', '#4c3e2f', '#ded9cd'],
    tags: ['interiors', 'chair', 'furniture', 'oak', 'glasgow', 'modernism'],
  },
  {
    id: 'disc-interiors-behrens-chair',
    garden: 'interiors',
    title: 'Chair',
    creator: 'Peter Behrens',
    sourceUrl: 'https://www.artic.edu/artworks/121781',
    thumbRaw: siteImg('behrens-chair.webp'),
    mediaRaw: siteImg('behrens-chair.webp'),
    width: 843, height: 1032,
    palette: ['#67696e', '#2c2926', '#dad7d0'],
    tags: ['interiors', 'chair', 'furniture', 'geometry', 'wood', 'modernism'],
  },
  {
    id: 'disc-interiors-georgian-dining',
    garden: 'interiors',
    title: 'Suprematist Composition',
    creator: 'Kazimir Malevich',
    sourceUrl: 'https://commons.wikimedia.org/wiki/Category:Kazimir_Malevich',
    thumbRaw: siteImg('malevich-suprematism.webp'),
    mediaRaw: siteImg('malevich-suprematism.webp'),
    width: 843, height: 1040,
    palette: ['#c83d2b', '#1c1b1a', '#ede8dc'],
    tags: ['interiors', 'modernism', 'red', 'geometry', 'minimal', 'avant-garde'],
  },
  {
    id: 'disc-interiors-french-boudoir',
    garden: 'interiors',
    title: 'Decorative Textile Panel',
    creator: 'Christopher Dresser',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/207146',
    thumbRaw: siteImg('dresser-panel.webp'),
    mediaRaw: siteImg('dresser-panel.webp'),
    width: 843, height: 610,
    palette: ['#bda670', '#63756d', '#e8e0cf'],
    tags: ['interiors', 'textile', 'panel', 'pattern', 'ornament', 'craft'],
  },
  {
    id: 'disc-interiors-tiffany-window',
    garden: 'interiors',
    title: 'Hinds House Window',
    creator: 'Tiffany Glass & Decorating Company',
    sourceUrl: 'https://clevelandart.org/art/1966.432',
    thumbRaw: 'https://openaccess-cdn.clevelandart.org/1966.432/1966.432_web.jpg',
    mediaRaw: 'https://openaccess-cdn.clevelandart.org/1966.432/1966.432_web.jpg',
    width: 455, height: 900,
    palette: ['#3d7369', '#d19b43', '#233c4a'],
    tags: ['interiors', 'window', 'glass', 'light', 'emerald', 'amber'],
  },
  {
    id: 'disc-interiors-ww-swatches',
    garden: 'interiors',
    title: 'Sample Book Containing 125 Swatches',
    creator: 'Wiener Werkstatte',
    sourceUrl: 'https://www.artic.edu/artworks/120460',
    thumbRaw: siteImg('ww-swatches.webp'),
    mediaRaw: siteImg('ww-swatches.webp'),
    width: 843, height: 684,
    palette: ['#8b5a64', '#385869', '#d4c39b'],
    tags: ['interiors', 'textile', 'swatches', 'colour', 'pattern', 'vienna'],
  },

  // ---- @objects (7) ----
  {
    id: 'disc-objects-dresser-toast',
    garden: 'objects',
    title: 'Toast Rack',
    creator: 'Christopher Dresser',
    sourceUrl: 'https://www.artic.edu/artworks/151561',
    thumbRaw: siteImg('dresser-toast-rack.webp'),
    mediaRaw: siteImg('dresser-toast-rack.webp'),
    width: 843, height: 666,
    palette: ['#878b92', '#35373b', '#e2e4e6'],
    tags: ['objects', 'metalwork', 'silver', 'industrial', 'geometry', 'dresser'],
  },
  {
    id: 'disc-objects-makuzu-bowl',
    garden: 'objects',
    title: 'Glazed Ceramic Vessel',
    creator: 'George E. Ohr',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/19114',
    thumbRaw: siteImg('ohr-vase.webp'),
    mediaRaw: siteImg('ohr-vase.webp'),
    width: 680, height: 843,
    palette: ['#158478', '#2a4743', '#cfe0db'],
    tags: ['objects', 'ceramic', 'vessel', 'teal', 'glaze', 'craft'],
  },
  {
    id: 'disc-objects-oribe-ewer',
    garden: 'objects',
    title: 'Glazed Horn Jug',
    creator: 'Christopher Dresser',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/207147',
    thumbRaw: siteImg('dresser-horn-jug.webp'),
    mediaRaw: siteImg('dresser-horn-jug.webp'),
    width: 680, height: 843,
    palette: ['#ca9e62', '#3d6347', '#3c2d20'],
    tags: ['objects', 'ceramic', 'jug', 'stoneware', 'vessel', 'craft'],
  },
  {
    id: 'disc-objects-raku-bowl',
    garden: 'objects',
    title: 'Red Glazed Earthenware Jug',
    creator: 'Christopher Dresser',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/207148',
    thumbRaw: siteImg('dresser-jug.webp'),
    mediaRaw: siteImg('dresser-jug.webp'),
    width: 680, height: 843,
    palette: ['#9a301d', '#3e271f', '#d5b99e'],
    tags: ['objects', 'ceramic', 'red', 'terracotta', 'glaze', 'vessel'],
  },
  {
    id: 'disc-objects-stoneware-bowl',
    garden: 'objects',
    title: 'Scholar’s Stone (Taihu Rock)',
    creator: 'Chinese Studio',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/40455',
    thumbRaw: siteImg('taihu.webp'),
    mediaRaw: siteImg('taihu.webp'),
    width: 640, height: 843,
    palette: ['#9f9c95', '#55524b', '#dedbd3'],
    tags: ['objects', 'stone', 'sculpture', 'minimal', 'natural', 'craft'],
  },
  {
    id: 'disc-objects-faberge-chair',
    garden: 'objects',
    title: 'Enamel Study',
    creator: 'House of Faberge',
    sourceUrl: 'https://clevelandart.org/art/1966.454',
    thumbRaw: 'https://openaccess-cdn.clevelandart.org/1966.454/1966.454_web.jpg',
    mediaRaw: 'https://openaccess-cdn.clevelandart.org/1966.454/1966.454_web.jpg',
    width: 669, height: 893,
    palette: ['#c8a556', '#8a3c35', '#dfd7c8'],
    tags: ['objects', 'metalwork', 'gold', 'enamel', 'craft', 'vessel'],
  },
  {
    id: 'disc-objects-bat-vessel',
    garden: 'objects',
    title: 'Big-Eared Brown Bat Vessel',
    creator: 'Moche Artist',
    sourceUrl: 'https://clevelandart.org/art/2005.6',
    thumbRaw: 'https://openaccess-cdn.clevelandart.org/2005.6/2005.6_web.jpg',
    mediaRaw: 'https://openaccess-cdn.clevelandart.org/2005.6/2005.6_web.jpg',
    width: 718, height: 900,
    palette: ['#8a5a3c', '#3c261b', '#d9cab8'],
    tags: ['objects', 'ceramic', 'vessel', 'terracotta', 'sculpture', 'clay'],
  },

  // ---- @nature (7) ----
  {
    id: 'disc-nature-water-lilies',
    garden: 'nature',
    title: 'Botanical Paper Mosaic',
    creator: 'Mary Delany',
    sourceUrl: 'https://www.britishmuseum.org/collection',
    thumbRaw: siteImg('delany-botanical.webp'),
    mediaRaw: siteImg('delany-botanical.webp'),
    width: 680, height: 843,
    palette: ['#387085', '#4c7557', '#d9c6c2'],
    tags: ['nature', 'botanical', 'flora', 'collage', 'green', 'flowers'],
  },
  {
    id: 'disc-nature-sainte-adresse',
    garden: 'nature',
    title: 'Twilight on the Sound, Darien',
    creator: 'John Frederick Kensett',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/11329',
    thumbRaw: 'https://images.metmuseum.org/CRDImages/ad/web-large/ap74.24.jpg',
    mediaRaw: 'https://images.metmuseum.org/CRDImages/ad/web-large/ap74.24.jpg',
    width: 843, height: 590,
    palette: ['#304f6e', '#7e93a8', '#c6b89e'],
    tags: ['nature', 'beach', 'sea', 'clouds', 'coast', 'blue'],
  },
  {
    id: 'disc-nature-mountain-brook',
    garden: 'nature',
    title: 'Twilight in the Cedars',
    creator: 'John Frederick Kensett',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/11328',
    thumbRaw: 'https://images.metmuseum.org/CRDImages/ad/web-large/ap74.4.jpg',
    mediaRaw: 'https://images.metmuseum.org/CRDImages/ad/web-large/ap74.4.jpg',
    width: 843, height: 573,
    palette: ['#a18253', '#354a36', '#d6cdb9'],
    tags: ['nature', 'forest', 'trees', 'landscape', 'green', 'cedars'],
  },
  {
    id: 'disc-nature-cranes-pine',
    garden: 'nature',
    title: 'Cranes on Snow-Covered Pine',
    creator: 'Katsushika Hokusai',
    sourceUrl: 'https://www.artic.edu/artworks/21720',
    thumbRaw: siteImg('hokusai-cranes.webp'),
    mediaRaw: siteImg('hokusai-cranes.webp'),
    width: 843, height: 1834,
    palette: ['#a59982', '#395244', '#c94c38'],
    tags: ['nature', 'birds', 'pine', 'snow', 'woodblock', 'winter'],
  },
  {
    id: 'disc-nature-strawberry-thief',
    garden: 'nature',
    title: 'Strawberry Thief',
    creator: 'William Morris',
    sourceUrl: 'https://www.artic.edu/artworks/149052',
    thumbRaw: siteImg('morris-strawberry.webp'),
    mediaRaw: siteImg('morris-strawberry.webp'),
    width: 843, height: 1910,
    palette: ['#d16a5a', '#243c5c', '#587854'],
    tags: ['nature', 'botanical', 'birds', 'textile', 'pattern', 'indigo'],
  },
  {
    id: 'disc-nature-bosschaert-flowers',
    garden: 'nature',
    title: 'Flowers in a Glass',
    creator: 'Ambrosius Bosschaert',
    sourceUrl: 'https://clevelandart.org/art/1960.108',
    thumbRaw: 'https://openaccess-cdn.clevelandart.org/1960.108/1960.108_web.jpg',
    mediaRaw: 'https://openaccess-cdn.clevelandart.org/1960.108/1960.108_web.jpg',
    width: 747, height: 893,
    palette: ['#c95443', '#273828', '#e6c86e'],
    tags: ['nature', 'botanical', 'flowers', 'still-life', 'flora', 'glass'],
  },
  {
    id: 'disc-nature-white-cape',
    garden: 'nature',
    title: 'Botanical Magazine: White Cape Study',
    creator: 'Sydenham Edwards',
    sourceUrl: 'https://clevelandart.org/art/1955.142',
    thumbRaw: 'https://openaccess-cdn.clevelandart.org/1955.142/1955.142_web.jpg',
    mediaRaw: 'https://openaccess-cdn.clevelandart.org/1955.142/1955.142_web.jpg',
    width: 1103, height: 893,
    palette: ['#4e784b', '#e5decb', '#c97e68'],
    tags: ['nature', 'botanical', 'flora', 'illustration', 'green', 'plate'],
  },

  // ---- @type (7 — all same-origin /app/example/ plates, 0% 502) ----
  {
    id: 'disc-type-caslon-specimen',
    garden: 'type',
    title: 'A Specimen by William Caslon (1734)',
    creator: 'William Caslon',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:A_Specimen_by_William_Caslon.jpg',
    thumbRaw: siteImg('caslon-specimen.webp'),
    mediaRaw: siteImg('caslon-specimen.webp'),
    width: 960, height: 1261,
    palette: ['#e6dcc8', '#2a2723', '#a69880'],
    tags: ['type', 'typography', 'specimen', 'serif', 'letterpress', 'grid'],
  },
  {
    id: 'disc-type-bodoni-manuale',
    garden: 'type',
    title: 'Manuale Tipografico (1818)',
    creator: 'Giambattista Bodoni',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Manuale-Tipografico1.jpg',
    thumbRaw: siteImg('bodoni-manuale.webp'),
    mediaRaw: siteImg('bodoni-manuale.webp'),
    width: 960, height: 723,
    palette: ['#ebe5d8', '#1f1e1c', '#9c9588'],
    tags: ['type', 'typography', 'specimen', 'bodoni', 'capitals', 'editorial'],
  },
  {
    id: 'disc-type-red-wedge',
    garden: 'type',
    title: 'Beat the Whites with the Red Wedge',
    creator: 'El Lissitzky',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Beat_the_Whites_with_the_Red_Wedge.jpg',
    thumbRaw: siteImg('lissitzky-wedge.webp'),
    mediaRaw: siteImg('lissitzky-wedge.webp'),
    width: 960, height: 786,
    palette: ['#c62e23', '#1d1c1a', '#ede7d7'],
    tags: ['type', 'constructivism', 'poster', 'red', 'geometry', 'graphic'],
  },
  {
    id: 'disc-type-byrne-euclid',
    garden: 'type',
    title: 'The Elements of Euclid, Book I, Prop. XXVIII',
    creator: 'Oliver Byrne',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Byrne-29.png',
    thumbRaw: siteImg('byrne-euclid.webp'),
    mediaRaw: siteImg('byrne-euclid.webp'),
    width: 599, height: 815,
    palette: ['#d43b2a', '#2c5ba8', '#e6b82e'],
    tags: ['type', 'diagram', 'geometry', 'book', 'primary', 'editorial'],
  },
  {
    id: 'disc-type-kilian-alphabet',
    garden: 'type',
    title: 'Alphabet (1627)',
    creator: 'Lucas Kilian',
    sourceUrl: 'https://www.artic.edu/artworks/31892',
    thumbRaw: siteImg('kilian-alphabet.webp'),
    mediaRaw: siteImg('kilian-alphabet.webp'),
    width: 843, height: 1047,
    palette: ['#c6ad6d', '#332d26', '#ebe2cf'],
    tags: ['type', 'alphabet', 'engraving', 'lettering', 'calligraphy', 'book'],
  },
  {
    id: 'disc-type-aubin-round',
    garden: 'type',
    title: 'Round Letters of the Alphabet, from Encyclopedie',
    creator: 'Aubin',
    sourceUrl: 'https://www.artic.edu/artworks/148214',
    thumbRaw: siteImg('aubin-round.webp'),
    mediaRaw: siteImg('aubin-round.webp'),
    width: 843, height: 1305,
    palette: ['#9e8946', '#2e2b25', '#e7dfc9'],
    tags: ['type', 'alphabet', 'calligraphy', 'lettering', 'specimen', 'plate'],
  },
  {
    id: 'disc-type-aubin-bastard',
    garden: 'type',
    title: 'Bastard Letters of the Alphabet, from Encyclopedie',
    creator: 'Aubin',
    sourceUrl: 'https://www.artic.edu/artworks/148215',
    thumbRaw: siteImg('aubin-bastard.webp'),
    mediaRaw: siteImg('aubin-bastard.webp'),
    width: 843, height: 1315,
    palette: ['#c3a96b', '#332e26', '#ebe4d2'],
    tags: ['type', 'alphabet', 'italic', 'lettering', 'specimen', 'engraving'],
  },
];

const directOrProxy = (rawUrl: string): string =>
  rawUrl.startsWith(SITE_MEDIA) ? rawUrl : mediaProxyUrl(rawUrl);

export const BUILTIN_CATALOG: readonly DiscoveryItem[] = BUILTIN_SEEDS.map(s => ({
  id: s.id,
  title: s.title,
  creator: s.creator,
  source: 'staff',
  sourceLabel: `@${s.garden}`,
  sourceUrl: s.sourceUrl,
  kind: s.kind ?? 'image',
  thumbUrl: directOrProxy(s.thumbRaw),
  mediaUrl: directOrProxy(s.mediaRaw),
  ...(s.posterRaw ? { posterUrl: directOrProxy(s.posterRaw) } : {}),
  width: s.width,
  height: s.height,
  palette: [...s.palette],
  tags: [...s.tags],
  garden: s.garden,
}));

// ============================================================================
// Zero-SSRF Media Proxy Validation & Streaming Helpers
// ============================================================================

const say = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });

/** Validates a URL for /api/discover/media?u=... against strict HTTPS + host allowlist. */
export function discoverMediaTarget(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  if (!DISCOVER_MEDIA_HOSTS.has(u.hostname.toLowerCase())) return null;
  if (u.port || u.username || u.password) return null;
  return u.toString();
}

/** Reads at most `most` bytes from a Response, cancelling and returning null if exceeded. */
async function upTo(res: Response, most: number): Promise<Uint8Array | null> {
  if (Number(res.headers.get('content-length') ?? 0) > most) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > most) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

/** Fetch JSON with strict per-source timeout, manual redirect rejection, and byte cap. */
async function fetchJsonTimed(
  fetcher: typeof fetch,
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetcher(url, {
      method: 'GET',
      redirect: 'manual',
      headers,
      signal: controller.signal,
    });
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    const raw = await upTo(res, JSON_MAX);
    if (!raw) return null;
    return JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const stripHtml = (s: unknown): string =>
  typeof s === 'string' ? s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : '';

const cleanTags = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of raw) {
    const v = typeof t === 'string' ? t.trim().toLowerCase().slice(0, 40) : '';
    if (v && !seen.has(v)) {
      seen.add(v);
      out.push(v);
      if (out.length >= 12) break;
    }
  }
  return out;
};

const cleanPalette = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const c of raw) {
    const h = normalizeHex(typeof c === 'string' ? c : '');
    if (h && !out.includes(h)) {
      out.push(h);
      if (out.length >= 5) break;
    }
  }
  return out;
};

const wrapUrl = (raw: string, preferArena = false): string => {
  if (!raw) return '';
  if (raw.startsWith('/api/')) return raw;
  const safe = discoverMediaTarget(raw);
  if (!safe) return '';
  if (preferArena) {
    try {
      const h = new URL(safe).hostname.toLowerCase();
      if (ARENA_PICTURE_HOSTS.has(h)) return arenaPictureUrl(safe);
    } catch { /* fall through */ }
  }
  return mediaProxyUrl(safe);
};

// ============================================================================
// Upstream Source Adapters (Artic, Cleveland, Are.na, Wikimedia, Pexels, Pixabay, Unsplash)
// ============================================================================

async function fetchArtic(
  fetcher: typeof fetch,
  userAgent: string,
  q: string,
  garden: GardenHandle | undefined,
  timeoutMs: number,
): Promise<DiscoveryItem[]> {
  const endpoint = `${ARTIC_API}?q=${encodeURIComponent(q)}&query[term][is_public_domain]=true&fields=id,title,artist_title,date_display,image_id,artwork_type_title,color,thumbnail&limit=12`;
  const data = await fetchJsonTimed(fetcher, endpoint, { accept: 'application/json', 'user-agent': userAgent }, timeoutMs);
  const rows: unknown[] = Array.isArray(data?.data) ? data.data : [];
  const out: DiscoveryItem[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const c = row as Record<string, unknown>;
    const id = typeof c.id === 'number' && Number.isInteger(c.id) && c.id > 0 ? c.id : 0;
    const rawImg = typeof c.image_id === 'string' ? c.image_id.trim() : '';
    if (!id || !ARTIC_UUID.test(rawImg)) continue;
    const imageId = rawImg.toLowerCase();
    if (seen.has(imageId)) continue;
    const title = typeof c.title === 'string' ? c.title.trim().slice(0, 180) : '';
    if (!title) continue;
    seen.add(imageId);
    const creator = typeof c.artist_title === 'string' && c.artist_title.trim() ? c.artist_title.trim().slice(0, 120) : 'Art Institute of Chicago';
    const typeTitle = typeof c.artwork_type_title === 'string' ? c.artwork_type_title.trim().toLowerCase() : '';
    const col = c.color as { h?: unknown; s?: unknown; l?: unknown } | null | undefined;
    const palette: string[] = [];
    if (col && typeof col.h === 'number' && typeof col.s === 'number' && typeof col.l === 'number') {
      palette.push(hslToHex(col.h, col.s, col.l));
    }
    const thumb = c.thumbnail as { width?: unknown; height?: unknown } | null | undefined;
    const width = typeof thumb?.width === 'number' && thumb.width > 0 ? Math.round(thumb.width) : undefined;
    const height = typeof thumb?.height === 'number' && thumb.height > 0 ? Math.round(thumb.height) : undefined;
    const tags = cleanTags([garden ?? '', typeTitle, ...q.toLowerCase().split(/\s+/)]);
    out.push({
      id: `disc-artic-${id}`,
      title,
      creator,
      source: 'artic',
      sourceLabel: 'Art Institute',
      sourceUrl: `https://www.artic.edu/artworks/${id}`,
      kind: 'image',
      thumbUrl: mediaProxyUrl(articThumb(imageId)),
      mediaUrl: mediaProxyUrl(articFull(imageId)),
      ...(width && height ? { width, height } : {}),
      palette,
      tags,
      ...(garden ? { garden } : {}),
    });
  }
  return out;
}

async function fetchCleveland(
  fetcher: typeof fetch,
  userAgent: string,
  q: string,
  garden: GardenHandle | undefined,
  timeoutMs: number,
): Promise<DiscoveryItem[]> {
  const endpoint = `https://openaccess-api.clevelandart.org/api/artworks/?has_image=1&cc0=1&limit=12&q=${encodeURIComponent(q)}`;
  const data = await fetchJsonTimed(fetcher, endpoint, { accept: 'application/json', 'user-agent': userAgent }, timeoutMs);
  const rows: unknown[] = Array.isArray(data?.data) ? data.data : [];
  const out: DiscoveryItem[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const c = row as Record<string, unknown>;
    const id = typeof c.id === 'number' && Number.isInteger(c.id) && c.id > 0 ? c.id : 0;
    const title = typeof c.title === 'string' ? c.title.trim().slice(0, 180) : '';
    const web = (c.images as any)?.web;
    const rawUrl = typeof web?.url === 'string' ? web.url.trim() : '';
    const safeUrl = discoverMediaTarget(rawUrl);
    if (!id || !title || !safeUrl) continue;
    const creators = Array.isArray(c.creators) ? c.creators : [];
    const firstDesc = typeof (creators[0] as any)?.description === 'string' ? (creators[0] as any).description : '';
    const creator = firstDesc.split('(')[0].trim().slice(0, 120) || 'Cleveland Museum of Art';
    const sourceUrl = typeof c.url === 'string' && /^https:\/\/(www\.)?clevelandart\.org\//i.test(c.url)
      ? c.url : `https://clevelandart.org/art/${id}`;
    const width = Number(web.width) > 0 ? Math.round(Number(web.width)) : undefined;
    const height = Number(web.height) > 0 ? Math.round(Number(web.height)) : undefined;
    const dept = typeof c.department === 'string' ? c.department.toLowerCase() : '';
    const type = typeof c.type === 'string' ? c.type.toLowerCase() : '';
    const tags = cleanTags([garden ?? '', type, dept, ...q.toLowerCase().split(/\s+/)]);
    out.push({
      id: `disc-cma-${id}`,
      title,
      creator,
      source: 'cleveland',
      sourceLabel: 'Cleveland Museum',
      sourceUrl,
      kind: 'image',
      thumbUrl: mediaProxyUrl(safeUrl),
      mediaUrl: mediaProxyUrl(safeUrl),
      ...(width && height ? { width, height } : {}),
      palette: [],
      tags,
      ...(garden ? { garden } : {}),
    });
  }
  return out;
}

function parseArenaBlock(
  row: unknown,
  q: string,
  garden: GardenHandle | undefined,
  extraTag?: string,
): DiscoveryItem | null {
  if (!row || typeof row !== 'object') return null;
  const b = row as Record<string, any>;
  const id = typeof b.id === 'number' && Number.isInteger(b.id) && b.id > 0 ? b.id : 0;
  const img = b.image;
  const thumbRaw = typeof img?.display?.url === 'string' ? img.display.url
    : typeof img?.thumb?.url === 'string' ? img.thumb.url : '';
  const mediaRaw = typeof img?.large?.url === 'string' ? img.large.url
    : typeof img?.original?.url === 'string' ? img.original.url : thumbRaw;
  const safeThumb = discoverMediaTarget(thumbRaw);
  const safeMedia = discoverMediaTarget(mediaRaw) ?? safeThumb;
  if (!id || !safeThumb || !safeMedia) return null;
  // Ensure Are.na image URLs are strictly on Are.na picture hosts
  let thumbHost = '', mediaHost = '';
  try { thumbHost = new URL(safeThumb).hostname.toLowerCase(); mediaHost = new URL(safeMedia).hostname.toLowerCase(); } catch { return null; }
  if (!ARENA_PICTURE_HOSTS.has(thumbHost) || !ARENA_PICTURE_HOSTS.has(mediaHost)) return null;
  const rawTitle = (typeof b.title === 'string' && b.title.trim() ? b.title.trim()
    : typeof b.generated_title === 'string' && b.generated_title.trim() ? b.generated_title.trim()
      : '').slice(0, 180);
  const looksLikeRawFile = !rawTitle
    || /^[0-9a-f_-]{12,}(\.[a-z0-9]{2,5})?$/i.test(rawTitle)
    || /^(img|dsc|pxl|screenshot|image|photo|tumblr|original|large)[_-]?[0-9a-f_-]{4,}/i.test(rawTitle)
    || /^\d{5,}_[\d_]+/i.test(rawTitle);
  const title = looksLikeRawFile ? (extraTag ? extraTag : 'Untitled block') : rawTitle.replace(/\.(jpe?g|png|webp|gif|avif|mp4|webm)$/i, '').replace(/[_-]+/g, ' ').trim() || 'Untitled block';
  const creator = (typeof b.user?.username === 'string' && b.user.username.trim() ? b.user.username.trim()
    : typeof b.user?.full_name === 'string' && b.user.full_name.trim() ? b.user.full_name.trim()
      : 'Are.na').slice(0, 120);
  const rawW = Number(img?.original?.width ?? img?.large?.width ?? img?.display?.width ?? 0);
  const rawH = Number(img?.original?.height ?? img?.large?.height ?? img?.display?.height ?? 0);
  const hasDims = Number.isFinite(rawW) && rawW > 0 && Number.isFinite(rawH) && rawH > 0;
  return {
    id: `disc-arena-${id}`,
    title,
    creator,
    source: 'arena',
    sourceLabel: extraTag ? `Are.na · ${extraTag}` : 'Are.na',
    sourceUrl: `https://www.are.na/block/${id}`,
    kind: 'image',
    thumbUrl: mediaProxyUrl(safeThumb),
    mediaUrl: mediaProxyUrl(safeMedia),
    ...(hasDims ? { width: Math.round(rawW), height: Math.round(rawH) } : {}),
    palette: [],
    tags: cleanTags(['arena', garden ?? '', extraTag ?? '', ...q.toLowerCase().split(/\s+/)]),
    ...(garden ? { garden } : {}),
  };
}

/** Crisp contemporary Are.na queries per Staff Garden so topic tabs surface fresh design, architecture, and visual culture blocks. */
const ARENA_GARDEN_QUERY: Record<GardenHandle, string> = {
  light: 'light shadow',
  architecture: 'architecture brutalism',
  film: 'cinema still',
  print: 'graphic design poster',
  interiors: 'minimalist interior',
  objects: 'industrial design object',
  nature: 'landscape botanical',
  type: 'typography editorial',
};

async function fetchArena(
  fetcher: typeof fetch,
  userAgent: string,
  q: string,
  garden: GardenHandle | undefined,
  timeoutMs: number,
  arenaChannel?: string,
): Promise<{ items: DiscoveryItem[]; channels: ArenaChannelHit[] }> {
  const headers = { accept: 'application/json', 'user-agent': userAgent };

  // Direct channel browse mode: /api/discover?source=arena&arenaChannel=<slug>
  if (arenaChannel && /^[a-z0-9][a-z0-9_-]{0,120}$/i.test(arenaChannel)) {
    const chData = await fetchJsonTimed(
      fetcher,
      `${ARENA_API}/v2/channels/${encodeURIComponent(arenaChannel)}/contents?per=36&sort=position&direction=desc`,
      headers,
      timeoutMs,
    );
    const list: unknown[] = Array.isArray(chData?.contents) ? chData.contents : [];
    const items: DiscoveryItem[] = [];
    for (const row of list) {
      const parsed = parseArenaBlock(row, q || arenaChannel, garden, arenaChannel);
      if (parsed) items.push(parsed);
    }
    return { items, channels: [] };
  }

  const [blocksData, channelsData] = await Promise.all([
    fetchJsonTimed(fetcher, `${ARENA_API}/v2/search/blocks?q=${encodeURIComponent(q)}&per=16`, headers, timeoutMs),
    fetchJsonTimed(fetcher, `${ARENA_API}/v2/search/channels?q=${encodeURIComponent(q)}&per=6`, headers, timeoutMs),
  ]);

  const items: DiscoveryItem[] = [];
  const blocks: unknown[] = Array.isArray(blocksData?.blocks) ? blocksData.blocks : [];
  for (const row of blocks) {
    const parsed = parseArenaBlock(row, q, garden);
    if (parsed) items.push(parsed);
  }

  const channels: ArenaChannelHit[] = [];
  const chList: unknown[] = Array.isArray(channelsData?.channels) ? channelsData.channels : [];
  for (const row of chList) {
    if (!row || typeof row !== 'object') continue;
    const c = row as Record<string, any>;
    if (c.status && c.status !== 'public' && c.status !== 'closed') continue;
    const slug = typeof c.slug === 'string' ? c.slug.trim() : '';
    const title = typeof c.title === 'string' ? c.title.trim().slice(0, 160) : '';
    if (!slug || !title) continue;
    const ownerSlug = typeof c.owner_slug === 'string' && c.owner_slug.trim() ? c.owner_slug.trim()
      : typeof c.user?.slug === 'string' && c.user.slug.trim() ? c.user.slug.trim() : '';
    const author = (typeof c.user?.username === 'string' && c.user.username.trim() ? c.user.username.trim()
      : typeof c.user?.full_name === 'string' && c.user.full_name.trim() ? c.user.full_name.trim()
        : ownerSlug || 'Are.na').slice(0, 120);
    const length = typeof c.length === 'number' && Number.isFinite(c.length) ? Math.max(0, Math.round(c.length)) : 0;
    const url = ownerSlug
      ? `https://www.are.na/${encodeURIComponent(ownerSlug)}/${encodeURIComponent(slug)}`
      : `https://www.are.na/channels/${encodeURIComponent(slug)}`;
    channels.push({ slug, title, author, length, url });
  }

  // When Are.na block search is sparse/empty (common on v2), pull live visual blocks from the top returned public channels.
  if (items.length < 16 && channels.length > 0) {
    const rich = channels.filter(c => c.length >= 4);
    const topChans = (rich.length ? rich : channels.filter(c => c.length >= 2)).slice(0, 3);
    const chanContents = await Promise.all(
      topChans.map(ch =>
        fetchJsonTimed(
          fetcher,
          `${ARENA_API}/v2/channels/${encodeURIComponent(ch.slug)}/contents?per=16`,
          headers,
          Math.min(timeoutMs, 2600),
        ).then(d => ({ ch, contents: Array.isArray(d?.contents) ? d.contents : [] })),
      ),
    );
    for (const { ch, contents } of chanContents) {
      for (const row of contents) {
        const parsed = parseArenaBlock(row, q, garden, ch.title.slice(0, 28));
        if (parsed) items.push(parsed);
      }
    }
  }

  return { items, channels };
}

function normalizeWikimediaUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const cleaned = raw.trim().split('?')[0].replace(/^https:\/\/thumb\.wikimedia\.org\//i, 'https://upload.wikimedia.org/');
  return discoverMediaTarget(cleaned);
}

const OPEN_LICENSE_RE = /\b(cc0|cc-zero|public domain|pd|cc[\s-]?by)\b/i;

async function fetchWikimedia(
  fetcher: typeof fetch,
  userAgent: string,
  q: string,
  kind: 'video' | 'image',
  garden: GardenHandle | undefined,
  timeoutMs: number,
  offset = 0,
): Promise<DiscoveryItem[]> {
  const gsrsearch = kind === 'video' ? `filetype:video filemime:video/webm ${q}` : `filetype:bitmap ${q}`;
  const offsetParam = offset > 0 ? `&gsroffset=${offset}` : '';
  const endpoint = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(gsrsearch)}&gsrlimit=12${offsetParam}&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=500&format=json`;
  const data = await fetchJsonTimed(fetcher, endpoint, { accept: 'application/json', 'user-agent': userAgent }, timeoutMs);
  const pages = data?.query?.pages && typeof data.query.pages === 'object' ? Object.values(data.query.pages) : [];
  const out: DiscoveryItem[] = [];
  for (const page of pages as any[]) {
    const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
    if (!info) continue;
    const mime = typeof info.mime === 'string' ? info.mime.toLowerCase() : '';
    if (kind === 'video' && mime !== 'video/webm' && mime !== 'video/mp4') continue;
    if (kind === 'image' && mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') continue;
    if (typeof info.size === 'number' && info.size > MEDIA_MAX) continue;
    const license = stripHtml(info.extmetadata?.LicenseShortName?.value ?? info.extmetadata?.License?.value ?? '');
    if (license && !OPEN_LICENSE_RE.test(license)) continue;
    const origRaw = normalizeWikimediaUrl(info.url);
    const thumbRaw = normalizeWikimediaUrl(info.thumburl) ?? (kind === 'image' ? origRaw : null);
    if (!origRaw || !thumbRaw) continue;
    let mediaRaw = origRaw;
    if (kind === 'image' && typeof info.width === 'number' && info.width > 1280 && /\/500px-/.test(thumbRaw)) {
      mediaRaw = thumbRaw.replace(/\/500px-/, '/960px-');
    }
    const rawTitle = typeof page.title === 'string' ? page.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim() : '';
    if (!rawTitle) continue;
    const creator = stripHtml(info.extmetadata?.Artist?.value).slice(0, 120) || 'Wikimedia Commons';
    const descUrl = typeof info.descriptionurl === 'string' && /^https:\/\/commons\.wikimedia\.org\//i.test(info.descriptionurl)
      ? info.descriptionurl : `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(page.title ?? ''))}`;
    const width = typeof info.width === 'number' && info.width > 0 ? Math.round(info.width) : undefined;
    const height = typeof info.height === 'number' && info.height > 0 ? Math.round(info.height) : undefined;
    out.push({
      id: `disc-wm-${page.pageid ?? rawTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
      title: rawTitle.slice(0, 180),
      creator,
      source: 'wikimedia',
      sourceLabel: 'Wikimedia',
      sourceUrl: descUrl,
      kind,
      thumbUrl: mediaProxyUrl(thumbRaw),
      mediaUrl: mediaProxyUrl(mediaRaw),
      ...(kind === 'video' ? { posterUrl: mediaProxyUrl(thumbRaw) } : {}),
      ...(width && height ? { width, height } : {}),
      palette: [],
      tags: cleanTags([kind, garden ?? '', ...q.toLowerCase().split(/\s+/)]),
      ...(garden ? { garden } : {}),
    });
  }
  return out;
}

async function fetchMet(
  fetcher: typeof fetch,
  userAgent: string,
  q: string,
  garden: GardenHandle | undefined,
  timeoutMs: number,
  offset = 0,
): Promise<DiscoveryItem[]> {
  const headers = { accept: 'application/json', 'user-agent': userAgent };
  const offsetParam = offset > 0 ? `&offset=${offset}` : '';
  const searchUrl = `https://collectionapi.metmuseum.org/public/collection/v1.1/search?hasImages=true&isPublicDomain=true&q=${encodeURIComponent(q)}&limit=6${offsetParam}`;
  const searchData = await fetchJsonTimed(fetcher, searchUrl, headers, Math.min(timeoutMs, 2200));
  const ids: number[] = Array.isArray(searchData?.objectIDs)
    ? searchData.objectIDs.filter((n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0).slice(0, 6)
    : [];
  if (!ids.length) return [];
  const objs = await Promise.all(
    ids.map(id => fetchJsonTimed(fetcher, `https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`, headers, Math.min(timeoutMs, 2200))),
  );
  const out: DiscoveryItem[] = [];
  for (const obj of objs) {
    if (!obj || !obj.isPublicDomain) continue;
    const rawUrl = typeof obj.primaryImageSmall === 'string' ? obj.primaryImageSmall.trim() : '';
    const safeUrl = discoverMediaTarget(rawUrl);
    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 180) : '';
    if (!obj.objectID || !title || !safeUrl) continue;
    const creator = (typeof obj.artistDisplayName === 'string' && obj.artistDisplayName.trim()
      ? obj.artistDisplayName.trim()
      : typeof obj.culture === 'string' && obj.culture.trim()
        ? obj.culture.trim()
        : 'The Met').slice(0, 120);
    const sourceUrl = typeof obj.objectURL === 'string' && /^https:\/\/(www\.)?metmuseum\.org\//i.test(obj.objectURL)
      ? obj.objectURL : `https://www.metmuseum.org/art/collection/search/${obj.objectID}`;
    const metTags = Array.isArray(obj.tags) ? obj.tags.map((t: any) => (typeof t?.term === 'string' ? t.term : '')) : [];
    const hay = `${title} ${obj.objectName ?? ''} ${obj.classification ?? ''} ${obj.medium ?? ''} ${obj.department ?? ''} ${metTags.join(' ')}`.toLowerCase();
    const qTokens = queryContentTokens(q);
    if (qTokens.length > 0) {
      const hayWords = tokenizeWords(hay);
      const matched = qTokens.some(tok => {
        if (matchesWordList(hayWords, tok)) return true;
        const syns = VISUAL_SYNONYMS[tok];
        return syns ? syns.some(s => matchesWordList(hayWords, s)) : false;
      });
      if (!matched) continue;
    }
    out.push({
      id: `disc-met-${obj.objectID}`,
      title,
      creator,
      source: 'met',
      sourceLabel: 'The Met',
      sourceUrl,
      kind: 'image',
      thumbUrl: mediaProxyUrl(safeUrl),
      mediaUrl: mediaProxyUrl(safeUrl),
      palette: [],
      tags: cleanTags([garden ?? '', obj.classification ?? '', obj.objectName ?? '', ...metTags]),
      ...(garden ? { garden } : {}),
    });
  }
  return out;
}

async function fetchPexels(
  fetcher: typeof fetch,
  userAgent: string,
  apiKey: string,
  q: string,
  kind: 'video' | 'image',
  garden: GardenHandle | undefined,
  timeoutMs: number,
): Promise<DiscoveryItem[]> {
  const endpoint = kind === 'video'
    ? `https://api.pexels.com/videos/search?query=${encodeURIComponent(q)}&per_page=8`
    : `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=8`;
  const data = await fetchJsonTimed(fetcher, endpoint, { accept: 'application/json', authorization: apiKey, 'user-agent': userAgent }, timeoutMs);
  const out: DiscoveryItem[] = [];
  if (kind === 'video') {
    const videos: any[] = Array.isArray(data?.videos) ? data.videos : [];
    for (const v of videos) {
      const files: any[] = Array.isArray(v?.video_files) ? v.video_files : [];
      const picked = files.find(f => f?.file_type === 'video/mp4' && (f.width ?? 0) <= 1280) ?? files.find(f => f?.file_type === 'video/mp4');
      const mediaRaw = discoverMediaTarget(picked?.link);
      const posterRaw = discoverMediaTarget(v?.image);
      if (!v?.id || !mediaRaw || !posterRaw) continue;
      out.push({
        id: `disc-pexels-v-${v.id}`,
        title: (typeof v.url === 'string' ? v.url.split('/').filter(Boolean).pop()?.replace(/-\d+$/, '').replace(/-/g, ' ') : '') || q,
        creator: typeof v.user?.name === 'string' && v.user.name.trim() ? v.user.name.trim().slice(0, 120) : 'Pexels',
        source: 'pexels',
        sourceLabel: 'Pexels',
        sourceUrl: typeof v.url === 'string' && /^https:\/\/(www\.)?pexels\.com\//i.test(v.url) ? v.url : `https://www.pexels.com/video/${v.id}/`,
        kind: 'video',
        thumbUrl: mediaProxyUrl(posterRaw),
        posterUrl: mediaProxyUrl(posterRaw),
        mediaUrl: mediaProxyUrl(mediaRaw),
        width: typeof v.width === 'number' ? v.width : undefined,
        height: typeof v.height === 'number' ? v.height : undefined,
        palette: [],
        tags: cleanTags(['film', 'video', garden ?? '', ...q.toLowerCase().split(/\s+/)]),
        ...(garden ? { garden } : {}),
      });
    }
  } else {
    const photos: any[] = Array.isArray(data?.photos) ? data.photos : [];
    for (const p of photos) {
      const thumbRaw = discoverMediaTarget(p?.src?.medium ?? p?.src?.large);
      const mediaRaw = discoverMediaTarget(p?.src?.large2x ?? p?.src?.large ?? p?.src?.original);
      if (!p?.id || !thumbRaw || !mediaRaw) continue;
      const avg = normalizeHex(p.avg_color);
      out.push({
        id: `disc-pexels-${p.id}`,
        title: (typeof p.alt === 'string' && p.alt.trim() ? p.alt.trim() : `Photograph by ${p.photographer || 'Pexels'}`).slice(0, 180),
        creator: typeof p.photographer === 'string' && p.photographer.trim() ? p.photographer.trim().slice(0, 120) : 'Pexels',
        source: 'pexels',
        sourceLabel: 'Pexels',
        sourceUrl: typeof p.url === 'string' && /^https:\/\/(www\.)?pexels\.com\//i.test(p.url) ? p.url : `https://www.pexels.com/photo/${p.id}/`,
        kind: 'image',
        thumbUrl: mediaProxyUrl(thumbRaw),
        mediaUrl: mediaProxyUrl(mediaRaw),
        width: typeof p.width === 'number' ? p.width : undefined,
        height: typeof p.height === 'number' ? p.height : undefined,
        palette: avg ? [avg] : [],
        tags: cleanTags([garden ?? '', ...q.toLowerCase().split(/\s+/)]),
        ...(garden ? { garden } : {}),
      });
    }
  }
  return out;
}

async function fetchUnsplash(
  fetcher: typeof fetch,
  userAgent: string,
  accessKey: string,
  q: string,
  garden: GardenHandle | undefined,
  timeoutMs: number,
): Promise<DiscoveryItem[]> {
  const endpoint = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&per_page=8`;
  const data = await fetchJsonTimed(fetcher, endpoint, { accept: 'application/json', authorization: `Client-ID ${accessKey}`, 'user-agent': userAgent }, timeoutMs);
  const results: any[] = Array.isArray(data?.results) ? data.results : [];
  const out: DiscoveryItem[] = [];
  for (const p of results) {
    const thumbRaw = discoverMediaTarget(p?.urls?.small ?? p?.urls?.regular);
    const mediaRaw = discoverMediaTarget(p?.urls?.regular ?? p?.urls?.full);
    if (!p?.id || !thumbRaw || !mediaRaw) continue;
    const color = normalizeHex(p.color);
    const creator = typeof p.user?.name === 'string' && p.user.name.trim() ? p.user.name.trim().slice(0, 120) : 'Unsplash';
    out.push({
      id: `disc-unsplash-${String(p.id).slice(0, 32)}`,
      title: (typeof p.alt_description === 'string' && p.alt_description.trim() ? p.alt_description.trim()
        : typeof p.description === 'string' && p.description.trim() ? p.description.trim()
          : `Photograph by ${creator}`).slice(0, 180),
      creator,
      source: 'unsplash',
      sourceLabel: 'Unsplash',
      sourceUrl: typeof p.links?.html === 'string' && /^https:\/\/unsplash\.com\//i.test(p.links.html) ? p.links.html : `https://unsplash.com/photos/${p.id}`,
      kind: 'image',
      thumbUrl: mediaProxyUrl(thumbRaw),
      mediaUrl: mediaProxyUrl(mediaRaw),
      width: typeof p.width === 'number' ? p.width : undefined,
      height: typeof p.height === 'number' ? p.height : undefined,
      palette: color ? [color] : [],
      tags: cleanTags([garden ?? '', ...q.toLowerCase().split(/\s+/)]),
      ...(garden ? { garden } : {}),
    });
  }
  return out;
}

async function fetchPixabay(
  fetcher: typeof fetch,
  userAgent: string,
  apiKey: string,
  q: string,
  kind: 'video' | 'image',
  garden: GardenHandle | undefined,
  timeoutMs: number,
): Promise<DiscoveryItem[]> {
  const endpoint = kind === 'video'
    ? `https://pixabay.com/api/videos/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(q)}&per_page=8`
    : `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(q)}&image_type=photo&per_page=8`;
  const data = await fetchJsonTimed(fetcher, endpoint, { accept: 'application/json', 'user-agent': userAgent }, timeoutMs);
  const hits: any[] = Array.isArray(data?.hits) ? data.hits : [];
  const out: DiscoveryItem[] = [];
  for (const h of hits) {
    if (!h?.id) continue;
    const creator = typeof h.user === 'string' && h.user.trim() ? h.user.trim().slice(0, 120) : 'Pixabay';
    const sourceUrl = typeof h.pageURL === 'string' && /^https:\/\/pixabay\.com\//i.test(h.pageURL) ? h.pageURL : `https://pixabay.com/`;
    const tags = cleanTags([garden ?? '', ...(typeof h.tags === 'string' ? h.tags.split(',') : []), ...q.toLowerCase().split(/\s+/)]);
    if (kind === 'video') {
      const vid = h.videos?.medium ?? h.videos?.small ?? h.videos?.tiny;
      const mediaRaw = discoverMediaTarget(vid?.url);
      const posterRaw = discoverMediaTarget(vid?.thumbnail);
      if (!mediaRaw || !posterRaw) continue;
      out.push({
        id: `disc-pixabay-v-${h.id}`,
        title: (tags.slice(0, 3).join(' · ') || q).slice(0, 180),
        creator,
        source: 'pixabay',
        sourceLabel: 'Pixabay',
        sourceUrl,
        kind: 'video',
        thumbUrl: mediaProxyUrl(posterRaw),
        posterUrl: mediaProxyUrl(posterRaw),
        mediaUrl: mediaProxyUrl(mediaRaw),
        width: typeof vid?.width === 'number' ? vid.width : undefined,
        height: typeof vid?.height === 'number' ? vid.height : undefined,
        palette: [],
        tags: cleanTags(['film', 'video', ...tags]),
        ...(garden ? { garden } : {}),
      });
    } else {
      const thumbRaw = discoverMediaTarget(h.webformatURL ?? h.previewURL);
      const mediaRaw = discoverMediaTarget(h.largeImageURL ?? h.webformatURL);
      if (!thumbRaw || !mediaRaw) continue;
      out.push({
        id: `disc-pixabay-${h.id}`,
        title: (tags.slice(0, 3).join(' · ') || q).slice(0, 180),
        creator,
        source: 'pixabay',
        sourceLabel: 'Pixabay',
        sourceUrl,
        kind: 'image',
        thumbUrl: mediaProxyUrl(thumbRaw),
        mediaUrl: mediaProxyUrl(mediaRaw),
        width: typeof h.imageWidth === 'number' ? h.imageWidth : undefined,
        height: typeof h.imageHeight === 'number' ? h.imageHeight : undefined,
        palette: [],
        tags,
        ...(garden ? { garden } : {}),
      });
    }
  }
  return out;
}

// ============================================================================
// Local Catalog & D1 Query / Filtering / Interleaving
// ============================================================================

interface DiscoveryRow {
  id: string;
  title: string;
  creator: string;
  source: string;
  source_label: string;
  source_url: string;
  kind: string;
  thumb_url: string;
  media_url: string;
  poster_url: string;
  width: number | null;
  height: number | null;
  palette: string;
  tags: string;
  garden: string;
}

const VALID_SOURCES = new Set<DiscoverySource>([
  'staff', 'arena', 'artic', 'cleveland', 'met', 'wikimedia', 'pexels', 'unsplash', 'pixabay',
]);

const DISCOVER_CACHE_CONTROL = 'public, max-age=120, stale-while-revalidate=600';

type CompactSeed = readonly [
  string, number, string, string, 0 | 1 | 2, string, string, string, number, number, string, string, string, string,
];

const SEED_GARDEN_HANDLES: readonly GardenHandle[] = [
  'light', 'architecture', 'film', 'print', 'interiors', 'objects', 'nature', 'type',
];
const WM_MEDIA_BASE = 'https://upload.wikimedia.org/wikipedia/commons/';
const WM_SOURCE_BASE = 'https://commons.wikimedia.org/wiki/';
const MET_MEDIA_BASE = 'https://images.metmuseum.org/CRDImages/';
const MET_SOURCE_BASE = 'https://www.metmuseum.org/art/collection/search/';

// Placeholder populated with HTTP-200 verified, Pillow-palette-extracted open-access catalog.
const CURATED_D1_SEEDS: readonly CompactSeed[] = [
  ["disc-met-45648", 0, "Landscape in the Moonlight", "Yōgetsu", 2, "45648", "as/web-large/LC-36_100_96_jps-014.jpg", "", 416, 624, "#74592b", "#b3a389", "#d1c4af", "light,shadow,dusk,glow,moon,landscapes"],
  ["disc-met-11387", 0, "Bar Harbor, Twilight", "John La Farge", 2, "11387", "ad/web-large/DP-29988-001.jpg", "", 599, 448, "#e3d3b0", "#719198", "#bec2b9", "light"],
  ["disc-met-439343", 0, "Copenhagen Harbor by Moonlight", "Johan Christian Dahl", 2, "439343", "ep/web-large/DP-17567-001.jpg", "", 599, 391, "#170d09", "#393636", "#6b5c4c", "light,shadow,dusk,glow,moon,night"],
  ["disc-met-369641", 0, "Brunnhilde (The Twilight of the Gods)", "Odilon Redon", 2, "369641", "dp/web-large/DP825015.jpg", "", 493, 624, "#beb2a3", "#e9dcc7", "#8b8278", "light,profiles,women"],
  ["disc-met-44638", 0, "Viewing plum blossoms by moonlight", "Ma Yuan", 2, "44638", "as/web-large/DP160432.jpg", "", 599, 560, "#a99075", "#fae1bf", "#ddc4a7", "light,shadow,dusk,glow,men,moon"],
  ["disc-met-701086", 0, "Squash Window with Pebbles", "Louis C. Tiffany", 2, "701086", "ad/web-large/DP-951-001.jpg", "", 800, 960, "#c86a2e", "#3b2c26", "#e8c28a", "light,shadow,dusk,glow,twilight,window"],
  ["disc-met-55324", 0, "Twilight Landscape", "Ikkyū Sōjun", 2, "55324", "as/web-large/DP-45131-002.jpg", "", 468, 624, "#afa087", "#6c5f4e", "#0c0a0b", "light,landscapes"],
  ["disc-met-370144", 0, "Twilight in the Woods", "Anthonie Waterloo", 2, "370144", "dp/web-large/DP876190.jpg", "", 800, 960, "#1f3f66", "#d48a4c", "#c9d4de", "light,landscapes"],
  ["disc-met-333877", 0, "Moonlight", "Charles-François Daubigny", 2, "333877", "dp/web-large/DP805791.jpg", "", 800, 960, "#3a5a7c", "#1b222e", "#dfc9a6", "light,moon,landscapes"],
  ["disc-met-58564", 0, "Inrō with Chinese Landscape in Moonlight", "Japan", 2, "58564", "as/web-large/13_67_16_O3.JPG", "", 600, 485, "#191e21", "#987b63", "#725947", "light,shadow,dusk,glow,moon,landscapes"],
  ["disc-met-788905", 0, "Schloss Milkel in Moonlight", "Carl Gustav Carus", 2, "788905", "ep/web-large/DP-16387-001.jpg", "", 499, 624, "#2d2118", "#554b4c", "#746a66", "light,houses,gardens,night"],
  ["disc-met-436833", 0, "Red Sunset", "Arkhyp Kuindzhi (Arkhip Ivanovich Kuindzhi)", 2, "436833", "ep/web-large/DT2557.jpg", "", 600, 435, "#9d5303", "#552411", "#8c2a07", "light,rivers,sun,landscapes,evening"],
  ["disc-met-437044", 0, "Twilight", "Anton Mauve", 2, "437044", "ep/web-large/ep14.40.812.bw.R.jpg", "", 800, 960, "#2a527a", "#182230", "#c8d6e2", "light,sheep,shepherds"],
  ["disc-met-16577", 0, "Winter Scene in Moonlight", "Henry Farrer", 2, "16577", "ad/web-large/DT1541.jpg", "", 600, 472, "#306b94", "#9bacb5", "#6c8fa7", "light,shadow,dusk,glow,moon,landscapes"],
  ["disc-met-11329", 0, "Twilight on the Sound, Darien, Connecticut", "John Frederick Kensett", 2, "11329", "ad/web-large/ap74.24.jpg", "", 800, 960, "#1f3f66", "#d48a4c", "#c9d4de", "light,landscapes,boats"],
  ["disc-met-57166", 0, "Fireflies Over the Uji River by Moonlight", "Suzuki Shōnen", 2, "57166", "as/web-large/DP-36813-002.jpg", "", 800, 960, "#d97b38", "#2d2420", "#f0cfa0", "light,shadow,dusk,glow,rivers,moonlight"],
  ["disc-met-812545", 0, "Twilight", "Célestin Nanteuil", 2, "812545", "dp/web-large/DP882977.jpg", "", 800, 960, "#2a527a", "#182230", "#c8d6e2", "light"],
  ["disc-met-682955", 0, "Autumnal Sunset", "David Lucas", 2, "682955", "dp/web-large/DP875029.jpg", "", 800, 960, "#e09448", "#252936", "#f3dec0", "light,human figures,landscapes,autumn"],
  ["disc-met-453241", 0, "Pierced Window Screen (Jali)", "Islamic Art", 2, "453241", "is/web-large/DT7720.jpg", "", 800, 960, "#d97b38", "#2d2420", "#f0cfa0", "light,shadow,dusk,glow,screens,twilight"],
  ["disc-met-11328", 0, "Twilight in the Cedars at Darien, Connecticut", "John Frederick Kensett", 2, "11328", "ad/web-large/ap74.4.jpg", "", 600, 408, "#5c4e36", "#c8d5d7", "#3c3026", "light,forests,landscapes,trees"],
  ["disc-met-680853", 0, "Sunset Magazine", "William Stevens", 2, "680853", "dp/web-large/DP851134.jpg", "", 478, 625, "#a97e64", "#d8b34c", "#83655c", "light,human figures,musical instruments,flags"],
  ["disc-met-441933", 0, "Moonlight, Strandgade 30", "Vilhelm Hammershøi", 2, "441933", "ep/web-large/DP273105.jpg", "", 600, 479, "#55423a", "#392a25", "#756059", "light,doors,windows,interiors"],
  ["disc-met-264715", 0, "Light and Shadow in Black Cañon, From Mirror Bar", "Timothy H. O'Sullivan", 2, "264715", "ph/web-large/DP-31141-023.jpg", "", 599, 522, "#e5d8be", "#c3b5a0", "#5f4941", "light"],
  ["disc-met-11979", 0, "Moonlight Marine", "Albert Pinkham Ryder", 2, "11979", "ad/web-large/DT240273.jpg", "", 599, 570, "#1d2420", "#b3a466", "#968b56", "light,clouds,boats"],
  ["disc-met-12833", 0, "Moonlight", "Dwight William Tryon", 2, "12833", "ad/web-large/ap06.1299.jpg", "", 800, 960, "#e08e45", "#1e2836", "#f0e2cc", "light,landscapes"],
  ["disc-wm-202129572", 0, "Skylights window Aros 2", "Ciara Ní Riain", 0, "File:Skylights_window_Aros_2.jpg", "thumb/1/1c/Skylights_window_Aros_2.jpg/500px-Skylights_window_Aros_2.jpg", "", 2250, 4000, "#828385", "#595e5c", "#3e4144", "light,image,shadow,dusk,glow,sunlight"],
  ["disc-met-11326", 0, "Sunset Sky", "John Frederick Kensett", 2, "11326", "ad/web-large/ap74.30.jpg", "", 599, 370, "#aba591", "#ae9461", "#857965", "light,sky"],
  ["disc-met-13161", 0, "Twilight", "Olin Levi Warner", 2, "13161", "ad/web-large/15.48.jpg", "", 317, 624, "#141414", "#828282", "#c3c3c3", "light,shadow,dusk,glow,women,twilight"],
  ["disc-met-437520", 0, "Sunset near Arbonne", "Théodore Rousseau", 2, "437520", "ep/web-large/DT229696.jpg", "", 600, 383, "#3f2820", "#6c4225", "#5b3521", "light,landscapes,evening"],
  ["disc-met-359576", 0, "Tintern Abbey by moonlight", "John \"Warwick\" Smith", 2, "359576", "dp/web-large/DP805068.jpg", "", 599, 384, "#c7c4aa", "#808e80", "#59635b", "light,human figures,abbeys,ruins,rivers,landscapes"],
  ["disc-met-45420", 0, "Landscape in Moonlight", "Kano Tan'yū", 2, "45420", "as/web-large/DP276502.jpg", "", 333, 624, "#b29474", "#4a4237", "#9c8165", "light,shadow,dusk,glow,landscapes,moonlight"],
  ["disc-met-339801", 0, "Moonlight", "Joseph Vernet", 2, "339801", "dp/web-large/DP226780.jpg", "", 600, 350, "#505352", "#6d6f6b", "#3b3b3b", "light,moon,night,ships"],
  ["disc-met-10183", 0, "A Waterfall, Moonlight", "Ralph Albert Blakelock", 2, "10183", "ad/web-large/DP343327.jpg", "", 402, 625, "#362714", "#584123", "#121008", "light,waterfalls,landscapes,trees,night"],
  ["disc-met-459334", 0, "Landscape by Moonlight", "Anthonie Waterloo", 2, "459334", "rl/web-large/DP-22094-001.jpg", "", 405, 624, "#696155", "#3e3b36", "#fcf3de", "light,shadow,dusk,glow,landscapes,moonlight"],
  ["disc-met-444827", 0, "Window", "Islamic Art", 2, "444827", "is/web-large/93.26.11.jpg", "", 800, 960, "#d97b38", "#2d2420", "#f0cfa0", "light,shadow,dusk,glow,twilight,window"],
  ["disc-met-301989", 0, "Sojourner Truth, \"I Sell the Shadow to Support the Substance\"", "Unknown", 2, "301989", "ph/web-large/DP265089.jpg", "", 800, 960, "#e09448", "#252936", "#f3dec0", "light,shadow,dusk,glow,american civil war,portraits"],
  ["disc-met-342992", 0, "Sunset", "Eugène Delacroix", 2, "342992", "dp/web-large/DP167200.jpg", "", 599, 480, "#9a9a8f", "#737570", "#535450", "light,landscapes"],
  ["disc-met-444829", 0, "Window", "Islamic Art", 2, "444829", "is/web-large/sf93-26-13a.jpg", "", 466, 624, "#96643f", "#583720", "#b08158", "light,shadow,dusk,glow,flowers,twilight"],
  ["disc-met-12345", 0, "Sunset", "John Singer Sargent", 2, "12345", "ad/web-large/DT235916.jpg", "", 599, 406, "#c9aa88", "#a58772", "#d3d2c8", "light,landscapes"],
  ["disc-met-444824", 0, "Window", "Islamic Art", 2, "444824", "is/web-large/wb-93.26.7.JPG", "", 800, 960, "#e09448", "#252936", "#f3dec0", "light,shadow,dusk,glow,twilight,window"],
  ["disc-met-444821", 0, "Window", "Islamic Art", 2, "444821", "is/web-large/DT202037.jpg", "", 600, 524, "#423c2f", "#739c90", "#1b1816", "light,shadow,dusk,glow,twilight,window"],
  ["disc-met-441769", 0, "Virgil's Tomb by Moonlight, with Silius Italicus Declaiming", "Joseph Wright (Wright of Derby)", 2, "441769", "ep/web-large/DP322015.jpg", "", 599, 483, "#846e5a", "#a38b73", "#665444", "light,shadow,dusk,glow,tombs,men"],
  ["disc-wm-200195725", 0, "DSC 7593 An abandoned room with a dusty table in the foreground sunlight streaming through large windows that ", "PattayaPatrol", 0, "File:DSC_7593_An_abandoned_room_with_a_dusty_table_in_the_foreground_sunlight_streaming_through_large_windows_that_frame_a_lone_palm_trunk_against_a_pale_coastal_sky.jpg", "thumb/a/a2/DSC_7593_An_abandoned_room_with_a_dusty_table_in_the_foreground_sunlight_streaming_through_large_windows_that_frame_a_lone_palm_trunk_against_a_pale_coastal_sky.jpg/500px-thumbnail.jpg", "960", 6048, 4024, "#e0e4e0", "#2a2824", "#13110f", "light,image,shadow,dusk,glow,sunlight"],
  ["disc-met-453570", 0, "Window", "Islamic Art", 2, "453570", "is/web-large/wb-93.26.4bb.JPG", "", 514, 624, "#53473e", "#8d8578", "#b5ab97", "light,shadow,dusk,glow,twilight,window"],
  ["disc-met-13360", 0, "Sunset", "Harvey O. Young", 2, "13360", "ad/web-large/ap64.198.7.jpg", "", 599, 396, "#414141", "#636363", "#d8d8d8", "light,cows,landscapes"],
  ["disc-met-453572", 0, "Window", "Islamic Art", 2, "453572", "is/web-large/sf93-26-14a.jpg", "", 599, 496, "#7c4f2e", "#5b3920", "#9a6a44", "light,shadow,dusk,glow,flowers,twilight"],
  ["disc-met-444823", 0, "Window", "Islamic Art", 2, "444823", "is/web-large/sf93-26-6a.jpg", "", 800, 960, "#c86a2e", "#3b2c26", "#e8c28a", "light,shadow,dusk,glow,twilight,window"],
  ["disc-met-444826", 0, "Window", "Islamic Art", 2, "444826", "is/web-large/sf93-26-9.jpg", "", 512, 624, "#87522d", "#5c381f", "#a3693c", "light,shadow,dusk,glow,twilight,window"],
  ["disc-met-453573", 0, "Window", "Islamic Art", 2, "453573", "is/web-large/wb-93.26.15.JPG", "", 469, 624, "#a68660", "#4d3721", "#715333", "light,shadow,dusk,glow,twilight,window"],
  ["disc-met-444828", 0, "Window", "Islamic Art", 2, "444828", "is/web-large/wb-93.26.12cc.JPG", "", 521, 625, "#948773", "#6f6351", "#bbb09c", "light,shadow,dusk,glow,flowers,twilight"],
  ["disc-met-444825", 0, "Window", "Islamic Art", 2, "444825", "is/web-large/sf93-26-8a.jpg", "", 800, 960, "#c86a2e", "#3b2c26", "#e8c28a", "light,shadow,dusk,glow,twilight,window"],
  ["disc-met-415910", 0, "The Harvest Moon", "Currier & Ives", 2, "415910", "dp/web-large/DP-39487-001.jpg", "", 599, 478, "#dfbe95", "#3b403a", "#646452", "light,shadow,dusk,glow,moonlight,landscape"],
  ["disc-met-270389", 0, "[Night View of the Grand Canal, Venice]", "Carlo Naya", 2, "270389", "ph/web-large/DP-13004-001.jpg", "", 800, 960, "#e09448", "#252936", "#f3dec0", "light,shadow,dusk,glow,buildings,cities"],
  ["disc-wm-45660194", 0, "Griechisches Parlament", "Thomas Wolf , www.foto-tw.de", 0, "File:Griechisches_Parlament.jpg", "thumb/1/14/Griechisches_Parlament.jpg/500px-Griechisches_Parlament.jpg", "", 5014, 3470, "#2d5f96", "#4779aa", "#e2b87f", "light,image,shadow,dusk,glow,golden"],
  ["disc-met-285320", 0, "[Paper Silhouette Portrait of a Woman]", "Unknown", 2, "285320", "ph/web-large/DP242068.jpg", "", 800, 960, "#c9a66b", "#3a3126", "#ebe2d0", "light,portraits,profiles,women"],
  ["disc-met-40505", 0, "Medallion with return from a spring outing", "China", 2, "40505", "as/web-large/DT7032.jpg", "", 600, 480, "#a6a5a4", "#a48251", "#604627", "light,shadow,dusk,glow,gates,horses"],
  ["disc-wm-59292351", 0, "Mauergedenkstätte Bernauer Straße, Berlin, 170514, ako", "Ansgar Koreng", 0, "File:Mauergedenkst%C3%A4tte_Bernauer_Stra%C3%9Fe,_Berlin,_170514,_ako.jpg", "thumb/b/ba/Mauergedenkst%C3%A4tte_Bernauer_Stra%C3%9Fe%2C_Berlin%2C_170514%2C_ako.jpg/500px-Mauergedenkst%C3%A4tte_Bernauer_Stra%C3%9Fe%2C_Berlin%2C_170514%2C_ako.jpg", "960", 3000, 3000, "#d3cab5", "#322413", "#59411d", "light,image,shadow,dusk,glow,golden"],
  ["disc-met-54197", 0, "Main Street of the Yoshiwara on a Starlight Night", "Utagawa Kunisada II", 2, "54197", "as/web-large/DP124457.jpg", "", 800, 960, "#d97b38", "#2d2420", "#f0cfa0", "light,shadow,dusk,glow,streets,night"],
  ["disc-wm-44208038", 0, "Dülmen, Wildpark -- 2015 -- 8871-7", "Dietmar Rabich", 0, "File:D%C3%BClmen,_Wildpark_--_2015_--_8871-7.jpg", "thumb/2/21/D%C3%BClmen%2C_Wildpark_--_2015_--_8871-7.jpg/500px-D%C3%BClmen%2C_Wildpark_--_2015_--_8871-7.jpg", "", 4116, 2749, "#513e14", "#32280d", "#786a34", "light,image,shadow,dusk,glow,sunset"],
  ["disc-met-385493", 0, "Study of a Blasted Tree Trunk and Branches", "Simon de Vlieger", 2, "385493", "dp/web-large/DP801463.jpg", "", 470, 624, "#6b6e6e", "#848988", "#aaaaa0", "light,trees"],
  ["disc-met-453602", 0, "Fragment from a Frieze with a Meander Pattern and Rosettes", "Islamic Art", 2, "453602", "is/web-large/118072.jpg", "", 800, 960, "#c97236", "#2c2520", "#e8d8c2", "light"],
  ["disc-wm-44661343", 0, "Dülmen, Börnste, Kettbach -- 2015 -- 9900", "Dietmar Rabich", 0, "File:D%C3%BClmen,_B%C3%B6rnste,_Kettbach_--_2015_--_9900.jpg", "thumb/8/8a/D%C3%BClmen%2C_B%C3%B6rnste%2C_Kettbach_--_2015_--_9900.jpg/500px-D%C3%BClmen%2C_B%C3%B6rnste%2C_Kettbach_--_2015_--_9900.jpg", "960", 5328, 3552, "#807146", "#2c220f", "#b09f6e", "light,image,shadow,dusk,glow,golden"],
  ["disc-met-453603", 0, "Fragment from a Frieze with Meander Pattern and Rosettes", "Islamic Art", 2, "453603", "is/web-large/09.217.5.JPG", "", 800, 960, "#c97236", "#2c2520", "#e8d8c2", "light"],
  ["disc-wm-177974616", 0, "Alcatraz Windows - Flickr - Corey Leopold", "Corey Leopold", 0, "File:Alcatraz_Windows_-_Flickr_-_Corey_Leopold.jpg", "thumb/9/96/Alcatraz_Windows_-_Flickr_-_Corey_Leopold.jpg/500px-Alcatraz_Windows_-_Flickr_-_Corey_Leopold.jpg", "960", 2506, 3743, "#160e0d", "#bbb4ae", "#685b51", "light,image,shadow,dusk,glow,sunlight"],
  ["disc-met-818471", 0, "The Rising Moon", "Samuel Palmer", 2, "818471", "dp/web-large/DP884358.jpg", "", 599, 421, "#e0e0df", "#46464a", "#8c8a8a", "light,shadow,dusk,glow,moonlight,landscape"],
  ["disc-met-51392", 0, "Moonlit terrace", "Unidentified", 2, "51392", "as/web-large/DP153542.jpg", "", 599, 529, "#8d7359", "#f1dbba", "#68594b", "light,shadow,dusk,glow,human figures,landscapes"],
  ["disc-wm-48324335", 0, "Dülmen, Kirchspiel, Oedlerteich -- 2016 -- 1932", "Dietmar Rabich", 0, "File:D%C3%BClmen,_Kirchspiel,_Oedlerteich_--_2016_--_1932.jpg", "thumb/f/f8/D%C3%BClmen%2C_Kirchspiel%2C_Oedlerteich_--_2016_--_1932.jpg/500px-D%C3%BClmen%2C_Kirchspiel%2C_Oedlerteich_--_2016_--_1932.jpg", "960", 5472, 3648, "#2c2215", "#827e75", "#4e4233", "light,image,shadow,dusk,glow,sunset"],
  ["disc-wm-84945146", 0, "Lakes Entrance (AU), Cunningham Quay -- 2019 -- 1693", "Dietmar Rabich", 0, "File:Lakes_Entrance_(AU),_Cunningham_Quay_--_2019_--_1693.jpg", "thumb/7/7e/Lakes_Entrance_%28AU%29%2C_Cunningham_Quay_--_2019_--_1693.jpg/500px-Lakes_Entrance_%28AU%29%2C_Cunningham_Quay_--_2019_--_1693.jpg", "", 4480, 6720, "#302c29", "#636d79", "#9fa2a4", "light,image,shadow,dusk,glow,golden"],
  ["disc-met-441356", 0, "A Cairo Bazaar", "Adrien Dauzats", 2, "441356", "ep/web-large/DP-15439-001.jpg", "", 468, 624, "#a89576", "#634830", "#402d1e", "light,towns,markets,orientalist"],
  ["disc-wm-41800623", 0, "Münster, Torminbrücke -- 2015 -- 7447", "Dietmar Rabich", 0, "File:M%C3%BCnster,_Torminbr%C3%BCcke_--_2015_--_7447.jpg", "thumb/e/e6/M%C3%BCnster%2C_Torminbr%C3%BCcke_--_2015_--_7447.jpg/500px-M%C3%BCnster%2C_Torminbr%C3%BCcke_--_2015_--_7447.jpg", "960", 5283, 3606, "#585d5f", "#dee5ea", "#1b1c18", "light,image,shadow,dusk,glow,sunset"],
  ["disc-wm-100876917", 0, "Münster, St.-Paulus-Dom, Paradies-Portal -- 2021 -- 5224", "Dietmar Rabich", 0, "File:M%C3%BCnster,_St.-Paulus-Dom,_Paradies-Portal_--_2021_--_5224.jpg", "thumb/2/2f/M%C3%BCnster%2C_St.-Paulus-Dom%2C_Paradies-Portal_--_2021_--_5224.jpg/500px-M%C3%BCnster%2C_St.-Paulus-Dom%2C_Paradies-Portal_--_2021_--_5224.jpg", "", 3468, 4624, "#5688bc", "#7c5f44", "#373539", "light,image,shadow,dusk,glow,golden"],
  ["disc-wm-203082133", 0, "Shadow-1027140, Dingle Peninsula, Co. Kerry, Ireland", "Maoileann", 0, "File:Shadow-1027140,_Dingle_Peninsula,_Co._Kerry,_Ireland.jpg", "thumb/1/14/Shadow-1027140%2C_Dingle_Peninsula%2C_Co._Kerry%2C_Ireland.jpg/500px-Shadow-1027140%2C_Dingle_Peninsula%2C_Co._Kerry%2C_Ireland.jpg", "", 5184, 3888, "#e09448", "#252936", "#f3dec0", "light,image,shadow,dusk,glow,sunlight"],
  ["disc-wm-202129576", 0, "Skylights window Rådhus Aros", "Ciara Ní Riain", 0, "File:Skylights_window_R%C3%A5dhus_Aros.jpg", "thumb/3/37/Skylights_window_R%C3%A5dhus_Aros.jpg/500px-Skylights_window_R%C3%A5dhus_Aros.jpg", "", 4000, 2250, "#c86a2e", "#3b2c26", "#e8c28a", "light,image,shadow,dusk,glow,sunlight"],
  ["disc-met-453574", 0, "Window", "Islamic Art", 2, "453574", "is/web-large/wb-93.26.16.JPG", "", 397, 624, "#836645", "#513a22", "#b29775", "light,shadow,dusk,glow,twilight,window"],
  ["disc-met-11324", 0, "Sunset", "John Frederick Kensett", 2, "11324", "ad/web-large/ap74.37.jpg", "", 599, 348, "#a48b7d", "#756453", "#c1ac85", "light,sky,sun,seascapes"],
  ["disc-wm-202129573", 0, "Skylights window Aros 3", "Ciara Ní Riain", 0, "File:Skylights_window_Aros_3.jpg", "thumb/1/18/Skylights_window_Aros_3.jpg/500px-Skylights_window_Aros_3.jpg", "", 4000, 2250, "#e09448", "#252936", "#f3dec0", "light,image,shadow,dusk,glow,sunlight"],
  ["disc-wm-202129574", 0, "Skylights window Aros 1", "Ciara Ní Riain", 0, "File:Skylights_window_Aros_1.jpg", "thumb/c/c1/Skylights_window_Aros_1.jpg/500px-Skylights_window_Aros_1.jpg", "", 4000, 2250, "#c86a2e", "#3b2c26", "#e8c28a", "light,image,shadow,dusk,glow,sunlight"],
  ["disc-met-453569", 0, "Window", "Islamic Art", 2, "453569", "is/web-large/sf93-26-1a.jpg", "", 364, 625, "#9f6640", "#744c32", "#563824", "light,shadow,dusk,glow,flowers,twilight"],
  ["disc-wm-71624153", 0, "St Botolph's church Trunch Norfolk", "David from Colorado Springs, United States", 0, "File:St_Botolph%27s_church_Trunch_Norfolk_(2950938285).jpg", "thumb/7/76/St_Botolph%27s_church_Trunch_Norfolk_%282950938285%29.jpg/500px-St_Botolph%27s_church_Trunch_Norfolk_%282950938285%29.jpg", "", 1599, 1068, "#614f42", "#8a7e6f", "#292321", "light,image,shadow,dusk,glow,sunlight"],
  ["disc-wm-73879455", 0, "500px photo", "Roberto Pansolli", 0, "File:500px_photo_(140476301).jpeg", "thumb/f/f6/500px_photo_%28140476301%29.jpeg/500px-500px_photo_%28140476301%29.jpeg", "960", 2048, 1367, "#8c7e69", "#5e5143", "#100e12", "light,image,shadow,dusk,glow,golden"],
  ["disc-wm-71624175", 0, "St Nicholas church Wrentham Suffolk", "David from Colorado Springs, United States", 0, "File:St_Nicholas_church_Wrentham_Suffolk_(2992014050).jpg", "thumb/c/c2/St_Nicholas_church_Wrentham_Suffolk_%282992014050%29.jpg/500px-St_Nicholas_church_Wrentham_Suffolk_%282992014050%29.jpg", "", 1599, 1054, "#272124", "#645f5f", "#4e4848", "light,image,shadow,dusk,glow,sunlight"],
  ["disc-wm-76125964", 0, "Promenade Du Lac", "Robin Férand", 0, "File:Promenade_Du_Lac_(219110545).jpeg", "thumb/8/83/Promenade_Du_Lac_%28219110545%29.jpeg/500px-Promenade_Du_Lac_%28219110545%29.jpeg", "", 1358, 2048, "#9a9695", "#74706f", "#5d5858", "light,image,shadow,dusk,glow,golden"],
  ["disc-wm-71624123", 0, "St Peter's church Smallburgh Norfolk", "David from Colorado Springs, United States", 0, "File:St_Peter%27s_church_Smallburgh_Norfolk_(2933055624).jpg", "thumb/d/da/St_Peter%27s_church_Smallburgh_Norfolk_%282933055624%29.jpg/500px-St_Peter%27s_church_Smallburgh_Norfolk_%282933055624%29.jpg", "", 1600, 1040, "#4c3125", "#817668", "#76593c", "light,image,shadow,dusk,glow,sunlight"],
  ["disc-wm-42768043", 0, "Dülmen, Hausdülmen, Kettbach -- 2015 -- 8499-503", "Dietmar Rabich", 0, "File:D%C3%BClmen,_Hausd%C3%BClmen,_Kettbach_--_2015_--_8499-503.jpg", "thumb/7/7d/D%C3%BClmen%2C_Hausd%C3%BClmen%2C_Kettbach_--_2015_--_8499-503.jpg/500px-D%C3%BClmen%2C_Hausd%C3%BClmen%2C_Kettbach_--_2015_--_8499-503.jpg", "", 4803, 2945, "#909da8", "#464929", "#5f6b59", "light,image,shadow,dusk,glow,sunset"],
  ["disc-met-12119", 0, "Boboli Garden, Florence", "John Singer Sargent", 2, "12119", "ad/web-large/DT4568.jpg", "", 599, 381, "#5c4429", "#dbcea7", "#afa577", "light,gardens"],
  ["disc-met-360743", 1, "Temple colonnade and courtyard with figures", "Wenceslaus Hollar", 2, "360743", "dp/web-large/DP822905.jpg", "", 464, 625, "#d6c6ad", "#867b6e", "#b1a390", "architecture,facade,concrete,geometry,courtyards,temples"],
  ["disc-wm-178673922", 1, "Brutalist facade detail of Mountbatten House (1975) showing crenelated brick pilasters and precast concrete pl", "OathOn", 0, "File:Brutalist_facade_detail_of_Mountbatten_House_(1975)_showing_crenelated_brick_pilasters_and_precast_concrete_plinths,_Military_Road,_Chatham,_Kent,_England.jpg", "thumb/3/37/Brutalist_facade_detail_of_Mountbatten_House_%281975%29_showing_crenelated_brick_pilasters_and_precast_concrete_plinths%2C_Military_Road%2C_Chatham%2C_Kent%2C_England.jpg/500px-Brutalist_facade_detail_of_Mountbatten_House_%281975%29_showing_crenelated_brick_pilasters_and_precast_concrete_plinths%2C_Military_Road%2C_Chatham%2C_Kent%2C_England.jpg", "", 3188, 2498, "#a83c2b", "#3a2a24", "#dec8b0", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-16580926", 1, "Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192983", "松岡明芳", 0, "File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192983.jpg", "thumb/f/fd/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192983.jpg/500px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192983.jpg", "", 1536, 2048, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-155954015", 1, "WeaverBuilding Facade", "Bubgar", 0, "File:WeaverBuilding_Facade.jpg", "thumb/d/df/WeaverBuilding_Facade.jpg/500px-WeaverBuilding_Facade.jpg", "", 1769, 1180, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-16574036", 1, "Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192966", "松岡明芳", 0, "File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192966.jpg", "thumb/c/c2/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192966.jpg/500px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192966.jpg", "", 2048, 1536, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-16574044", 1, "Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192978", "松岡明芳", 0, "File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192978.jpg", "thumb/2/29/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192978.jpg/500px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192978.jpg", "", 2048, 1536, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-16580928", 1, "Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192991", "松岡明芳", 0, "File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192991.jpg", "thumb/a/ad/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192991.jpg/500px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192991.jpg", "", 2048, 1536, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-200124675", 1, "Courtyard of Jorasanko Thakur Bari", "Srijitdutta.10", 0, "File:Courtyard_of_Jorasanko_Thakur_Bari.jpg", "thumb/a/ac/Courtyard_of_Jorasanko_Thakur_Bari.jpg/500px-Courtyard_of_Jorasanko_Thakur_Bari.jpg", "", 3976, 2985, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,stone"],
  ["disc-wm-16574041", 1, "Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192974", "松岡明芳", 0, "File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192974.jpg", "thumb/c/cf/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192974.jpg/500px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192974.jpg", "", 2048, 1536, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-16580925", 1, "Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192982", "松岡明芳", 0, "File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192982.jpg", "thumb/b/ba/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192982.jpg/500px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192982.jpg", "", 2048, 1536, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-16574045", 1, "Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192980", "松岡明芳", 0, "File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192980.jpg", "thumb/9/9a/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192980.jpg/500px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192980.jpg", "", 1536, 2048, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-16580927", 1, "Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192986", "松岡明芳", 0, "File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192986.jpg", "thumb/9/9d/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192986.jpg/500px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192986.jpg", "", 1536, 2048, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-62047074", 1, "Black and white facade", "Osman Rana osmanrana", 0, "File:Black_and_white_facade_(Unsplash).jpg", "thumb/9/9f/Black_and_white_facade_%28Unsplash%29.jpg/500px-Black_and_white_facade_%28Unsplash%29.jpg", "", 3135, 3919, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-16580938", 1, "Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC193007", "松岡明芳", 0, "File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC193007.jpg", "thumb/7/76/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC193007.jpg/500px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC193007.jpg", "", 2048, 1536, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-met-360438", 1, "Veue du chasteau de Versailles (View of Versailles, garden facade)", "Adam Perelle", 2, "360438", "dp/web-large/DP-35515-001.jpg", "", 600, 426, "#827b6e", "#b6afa1", "#d7d0c3", "architecture,facade,concrete,geometry,buildings,fountains"],
  ["disc-met-394709", 1, "Architecture", "Louis Félix de La Rue", 2, "394709", "dp/web-large/DP826240.jpg", "", 800, 960, "#8a8176", "#2f353d", "#dfd9ce", "architecture,putti,hammers"],
  ["disc-met-399347", 1, "Architecture (Arquitraicture)", "Etienne Delaune", 2, "399347", "dp/web-large/DP834098.jpg", "", 449, 625, "#a39785", "#655f57", "#7f766a", "architecture,musical instruments,women"],
  ["disc-met-344242", 1, "Design for Palace Façade", "Pietro Paolo Coccetti (Cocchetti)", 2, "344242", "dp/web-large/DP801731.jpg", "", 600, 452, "#ded3c0", "#bfb6a4", "#f6efe1", "architecture,facade,concrete,geometry,palaces"],
  ["disc-met-383163", 1, "Design for a House Façade", "Anonymous, German, 18th century", 2, "383163", "dp/web-large/DP804514.jpg", "", 599, 445, "#dcc9ad", "#eedfc9", "#c3b29a", "architecture,facade,concrete,geometry,houses"],
  ["disc-met-388703", 1, "Design for a Façade (unfinished)", "Anonymous, Italian, late 16th century", 2, "388703", "dp/web-large/DP801969.jpg", "", 600, 393, "#c3b7a5", "#847765", "#e9dfcf", "architecture,facade,concrete,geometry,columns"],
  ["disc-met-268866", 1, "Notre-Dame (façade)", "Edouard Baldus", 2, "268866", "ph/web-large/DT1643.jpg", "", 467, 625, "#ebdfc9", "#9a8571", "#b7a38d", "architecture,facade,concrete,geometry,cathedrals"],
  ["disc-met-397994", 1, "Architectural Design for a Façade", "Ferenc (Franz) Speth", 2, "397994", "dp/web-large/DP821984.jpg", "", 557, 625, "#dec6a0", "#a19078", "#7b7163", "architecture,facade,concrete,geometry,buildings"],
  ["disc-met-389368", 1, "Design for a Church Façade", "Anonymous, Italian, 17th century", 2, "389368", "dp/web-large/DP802580.jpg", "", 438, 624, "#afa190", "#dfcdb5", "#e7d6c1", "architecture,facade,concrete,geometry,churches"],
  ["disc-met-363835", 1, "Façade of a Gothic Revival Church", "Henry Keene", 2, "363835", "dp/web-large/DP804677.jpg", "", 600, 421, "#dac6a9", "#eddcc2", "#e6d1b6", "architecture,facade,concrete,geometry,churches"],
  ["disc-met-347552", 1, "Landscape with Architecture", "Isaac de Moucheron", 2, "347552", "dp/web-large/DP800492.jpg", "", 492, 625, "#aaa196", "#877f77", "#6b645e", "architecture,fountains,landscapes,boats"],
  ["disc-met-342274", 1, "Façade (for Stage Setting)", "Anonymous, Italian, 16th century", 2, "342274", "dp/web-large/DP801916.jpg", "", 800, 960, "#7a7d80", "#26282b", "#dad9d5", "architecture,facade,concrete,geometry"],
  ["disc-wm-191808256", 1, "Ancient Stone Courtyard and Towering Architecture", "Michael Gaylard from Horsham, UK", 0, "File:Ancient_Stone_Courtyard_and_Towering_Architecture_(55249662079).jpg", "thumb/0/0f/Ancient_Stone_Courtyard_and_Towering_Architecture_%2855249662079%29.jpg/500px-Ancient_Stone_Courtyard_and_Towering_Architecture_%2855249662079%29.jpg", "", 3643, 5465, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,stone"],
  ["disc-wm-176043348", 1, "Modern Concrete Tower in Porto, Portugal", "Dale Cruse - 10M views from San Francisco, CA, USA", 0, "File:Modern_Concrete_Tower_in_Porto,_Portugal_(54826123786).jpg", "thumb/0/0d/Modern_Concrete_Tower_in_Porto%2C_Portugal_%2854826123786%29.jpg/500px-Modern_Concrete_Tower_in_Porto%2C_Portugal_%2854826123786%29.jpg", "", 2638, 3298, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-65481978", 1, "Guggenheim Museum- New York City - Aerial View", "Sam valadi", 0, "File:Guggenheim_Museum-_New_York_City_-_Aerial_View_(17025685767).jpg", "thumb/a/a4/Guggenheim_Museum-_New_York_City_-_Aerial_View_%2817025685767%29.jpg/500px-Guggenheim_Museum-_New_York_City_-_Aerial_View_%2817025685767%29.jpg", "", 1440, 1080, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,modernist"],
  ["disc-wm-71410197", 1, "National Museum Of Western Art", "Francisco Anzola", 0, "File:National_Museum_Of_Western_Art_(218675051).jpeg", "thumb/f/fc/National_Museum_Of_Western_Art_%28218675051%29.jpeg/500px-National_Museum_Of_Western_Art_%28218675051%29.jpeg", "", 2048, 1362, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-met-346177", 1, "Architecture Françoise, 4 Volumes", "Jacques François Blondel", 2, "346177", "dp/web-large/DP-14112-001.jpg", "", 599, 343, "#eedec6", "#beb29f", "#9e9383", "architecture"],
  ["disc-met-361791", 1, "Vue de la Grande Façade du Vieux Louvre", "Jacques Rigaud", 2, "361791", "dp/web-large/DP104995.jpg", "", 599, 305, "#a8a494", "#c3beae", "#737064", "architecture,facade,concrete,geometry,palaces,carriages"],
  ["disc-wm-22023594", 1, "Unused cladding holes - east facade - J Edgar Hoover Building - Washington DC - 2012", "Tim Evanson", 0, "File:Unused_cladding_holes_-_east_facade_-_J_Edgar_Hoover_Building_-_Washington_DC_-_2012.jpg", "thumb/b/b4/Unused_cladding_holes_-_east_facade_-_J_Edgar_Hoover_Building_-_Washington_DC_-_2012.jpg/500px-Unused_cladding_holes_-_east_facade_-_J_Edgar_Hoover_Building_-_Washington_DC_-_2012.jpg", "", 2000, 1333, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-met-341346", 1, "Elevation for a Palace Façade", "Degana", 2, "341346", "dp/web-large/DP810336.jpg", "", 599, 313, "#a89982", "#dbceba", "#807466", "architecture,facade,concrete,geometry,palaces"],
  ["disc-wm-176043349", 1, "Modern Porto Facade with Pride Flags and Azure Tiles", "Dale Cruse - 10M views from San Francisco, CA, USA", 0, "File:Modern_Porto_Facade_with_Pride_Flags_and_Azure_Tiles_(54822992312).jpg", "thumb/d/d1/Modern_Porto_Facade_with_Pride_Flags_and_Azure_Tiles_%2854822992312%29.jpg/500px-Modern_Porto_Facade_with_Pride_Flags_and_Azure_Tiles_%2854822992312%29.jpg", "", 5712, 3213, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,modernist"],
  ["disc-wm-65481970", 1, "Guggenheim Museum- New York City", "Sam valadi", 0, "File:Guggenheim_Museum-_New_York_City_(17207156426).jpg", "thumb/1/1f/Guggenheim_Museum-_New_York_City_%2817207156426%29.jpg/500px-Guggenheim_Museum-_New_York_City_%2817207156426%29.jpg", "", 1416, 709, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,modernist"],
  ["disc-wm-104324724", 1, "MuseumofContemporaryArtSydney", "LibraryofEphesus", 0, "File:MuseumofContemporaryArtSydney.jpg", "thumb/8/8b/MuseumofContemporaryArtSydney.jpg/500px-MuseumofContemporaryArtSydney.jpg", "8/8b/MuseumofContemporaryArtSydney.jpg", 960, 1280, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-237026", 1, "CaixaForum5", "Wikimedia Commons", 0, "File:CaixaForum5.jpg", "thumb/3/33/CaixaForum5.jpg/500px-CaixaForum5.jpg", "", 2560, 1920, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-198603369", 1, "Dülmen, Kirchspiel, ehem. Sondermunitionslager Dülmen-Visbeck, Wachturm, Treppe -- 2026 -- 1595", "Dietmar Rabich", 0, "File:D%C3%BClmen,_Kirchspiel,_ehem._Sondermunitionslager_D%C3%BClmen-Visbeck,_Wachturm,_Treppe_--_2026_--_1595.jpg", "thumb/e/ea/D%C3%BClmen%2C_Kirchspiel%2C_ehem._Sondermunitionslager_D%C3%BClmen-Visbeck%2C_Wachturm%2C_Treppe_--_2026_--_1595.jpg/500px-D%C3%BClmen%2C_Kirchspiel%2C_ehem._Sondermunitionslager_D%C3%BClmen-Visbeck%2C_Wachturm%2C_Treppe_--_2026_--_1595.jpg", "", 6869, 5152, "#3b3638", "#898792", "#c6bdc9", "architecture,image,facade,concrete,geometry,spiral"],
  ["disc-met-408626", 1, "Ruin of a Palace Façade [Palatium M. Agrippa], from \"Ruinarum variarum fabricarum delineationes pictoribus cae", "Lambert Suavius", 2, "408626", "dp/web-large/DP823086.jpg", "", 600, 477, "#6c6559", "#9b917f", "#4d4841", "architecture,facade,concrete,geometry,arches,palaces"],
  ["disc-wm-153524569", 1, "159 rue Nationale. Paris", "Vilacor", 0, "File:159_rue_Nationale._Paris.jpg", "thumb/6/65/159_rue_Nationale._Paris.jpg/500px-159_rue_Nationale._Paris.jpg", "", 4032, 3024, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-124760874", 1, "Rubell Family Collection, Miami, January 2009", "Man Bartlett", 0, "File:Rubell_Family_Collection,_Miami,_January_2009.jpg", "thumb/4/41/Rubell_Family_Collection%2C_Miami%2C_January_2009.jpg/500px-Rubell_Family_Collection%2C_Miami%2C_January_2009.jpg", "", 3648, 2736, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-132083723", 1, "Madison Museum of Contemporary Art, Overture Center for the Arts, State Street and Henry Street, Madison, WI", "Warren LeMay from Covington, KY, United States", 0, "File:Madison_Museum_of_Contemporary_Art,_Overture_Center_for_the_Arts,_State_Street_and_Henry_Street,_Madison,_WI_(52733354447).jpg", "thumb/d/d0/Madison_Museum_of_Contemporary_Art%2C_Overture_Center_for_the_Arts%2C_State_Street_and_Henry_Street%2C_Madison%2C_WI_%2852733354447%29.jpg/500px-Madison_Museum_of_Contemporary_Art%2C_Overture_Center_for_the_Arts%2C_State_Street_and_Henry_Street%2C_Madison%2C_WI_%2852733354447%29.jpg", "", 4032, 3024, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-162752162", 1, "The Lorraine Motel, National Civil Rights Museum, Mulberry Street, Memphis, TN", "Warren LeMay from Chicago, IL, United States", 0, "File:The_Lorraine_Motel,_National_Civil_Rights_Museum,_Mulberry_Street,_Memphis,_TN_(53699293417).jpg", "thumb/6/6d/The_Lorraine_Motel%2C_National_Civil_Rights_Museum%2C_Mulberry_Street%2C_Memphis%2C_TN_%2853699293417%29.jpg/500px-The_Lorraine_Motel%2C_National_Civil_Rights_Museum%2C_Mulberry_Street%2C_Memphis%2C_TN_%2853699293417%29.jpg", "", 2934, 3913, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-162752183", 1, "Cars, The Lorraine Motel, National Civil Rights Museum, Mulberry Street, Memphis, TN", "Warren LeMay from Chicago, IL, United States", 0, "File:Cars,_The_Lorraine_Motel,_National_Civil_Rights_Museum,_Mulberry_Street,_Memphis,_TN_(53699292687).jpg", "thumb/4/45/Cars%2C_The_Lorraine_Motel%2C_National_Civil_Rights_Museum%2C_Mulberry_Street%2C_Memphis%2C_TN_%2853699292687%29.jpg/500px-Cars%2C_The_Lorraine_Motel%2C_National_Civil_Rights_Museum%2C_Mulberry_Street%2C_Memphis%2C_TN_%2853699292687%29.jpg", "", 3024, 4032, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-52644167", 1, "Hans chr. hansen, architect, bellahøj koblingsstation, copenhagen, 1961-68. main facade.", "seier+seier", 0, "File:Hans_chr._hansen,_architect,_bellah%C3%B8j_koblingsstation,_copenhagen,_1961-68._main_facade._(9701963090).jpg", "thumb/5/58/Hans_chr._hansen%2C_architect%2C_bellah%C3%B8j_koblingsstation%2C_copenhagen%2C_1961-68._main_facade._%289701963090%29.jpg/500px-Hans_chr._hansen%2C_architect%2C_bellah%C3%B8j_koblingsstation%2C_copenhagen%2C_1961-68._main_facade._%289701963090%29.jpg", "", 4053, 4450, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-22023753", 1, "Third floor of south facade - J Edgar Hoover Building - Washington DC - 2012", "Tim Evanson", 0, "File:Third_floor_of_south_facade_-_J_Edgar_Hoover_Building_-_Washington_DC_-_2012.jpg", "thumb/5/5d/Third_floor_of_south_facade_-_J_Edgar_Hoover_Building_-_Washington_DC_-_2012.jpg/500px-Third_floor_of_south_facade_-_J_Edgar_Hoover_Building_-_Washington_DC_-_2012.jpg", "", 2000, 1285, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-66245902", 1, "Winnipeg", "Herb Neufeld", 0, "File:Winnipeg_(6408538681).jpg", "thumb/6/6e/Winnipeg_%286408538681%29.jpg/500px-Winnipeg_%286408538681%29.jpg", "", 3255, 2392, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-110260829", 1, "Utica, New York - 11 - Utica State Office Building", "Andre Carrotflower", 0, "File:Utica,_New_York_-_11_-_Utica_State_Office_Building_-_20210828.jpg", "thumb/1/15/Utica%2C_New_York_-_11_-_Utica_State_Office_Building_-_20210828.jpg/500px-Utica%2C_New_York_-_11_-_Utica_State_Office_Building_-_20210828.jpg", "", 2849, 3798, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-189877108", 1, "Directions", "Michael Pardo from Niagara, Canada", 0, "File:Directions_(16999310907).jpg", "thumb/a/ad/Directions_%2816999310907%29.jpg/500px-Directions_%2816999310907%29.jpg", "", 1631, 1080, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-66245909", 1, "Winnipeg", "Herb Neufeld", 0, "File:Winnipeg_(6408514033).jpg", "thumb/d/da/Winnipeg_%286408514033%29.jpg/500px-Winnipeg_%286408514033%29.jpg", "", 3456, 2592, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-66245904", 1, "Winnipeg", "Herb Neufeld", 0, "File:Winnipeg_(6408519827).jpg", "thumb/a/a6/Winnipeg_%286408519827%29.jpg/500px-Winnipeg_%286408519827%29.jpg", "", 3392, 2510, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-72967688", 1, "Jama masjid ahmedabad", "Yash parmar123", 0, "File:Jama_masjid_ahmedabad.jpg", "thumb/0/0b/Jama_masjid_ahmedabad.jpg/500px-Jama_masjid_ahmedabad.jpg", "", 1334, 750, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,stone"],
  ["disc-wm-197157430", 1, "Dining room Universe Avney Moreshet 6c8f17b0", "Baruch Niv (ברוך ניב)", 0, "File:Dining_room_Universe_Avney_Moreshet_6c8f17b0.jpg", "thumb/9/9c/Dining_room_Universe_Avney_Moreshet_6c8f17b0.jpg/500px-Dining_room_Universe_Avney_Moreshet_6c8f17b0.jpg", "", 3068, 1848, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-142524856", 1, "J. Welsh Humanities Building, University of South Carolina, Greene Street, Columbia, SC", "w_lemay", 0, "File:J._Welsh_Humanities_Building,_University_of_South_Carolina,_Greene_Street,_Columbia,_SC.jpg", "thumb/f/f7/J._Welsh_Humanities_Building%2C_University_of_South_Carolina%2C_Greene_Street%2C_Columbia%2C_SC.jpg/500px-J._Welsh_Humanities_Building%2C_University_of_South_Carolina%2C_Greene_Street%2C_Columbia%2C_SC.jpg", "", 4284, 5712, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-181743968", 1, "Georgia, Abkhasia, Sukhumi, Sokhumi - Swimming pool WMID4715336", "Guest", 0, "File:Georgia,_Abkhasia,_Sukhumi,_Sokhumi_-_Swimming_pool_WMID4715336.jpg", "thumb/3/3b/Georgia%2C_Abkhasia%2C_Sukhumi%2C_Sokhumi_-_Swimming_pool_WMID4715336.jpg/500px-Georgia%2C_Abkhasia%2C_Sukhumi%2C_Sokhumi_-_Swimming_pool_WMID4715336.jpg", "", 4896, 3672, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-142524873", 1, "Close-Hipp Buildings, University of South Carolina, Pendleton Street, Columbia, SC", "w_lemay", 0, "File:Close-Hipp_Buildings,_University_of_South_Carolina,_Pendleton_Street,_Columbia,_SC.jpg", "thumb/b/b2/Close-Hipp_Buildings%2C_University_of_South_Carolina%2C_Pendleton_Street%2C_Columbia%2C_SC.jpg/500px-Close-Hipp_Buildings%2C_University_of_South_Carolina%2C_Pendleton_Street%2C_Columbia%2C_SC.jpg", "", 5491, 4118, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-131567743", 1, "Frank A. Sedita City Court Building, Delaware Avenue and Niagara Square, Buffalo, NY", "w_lemay", 0, "File:Frank_A._Sedita_City_Court_Building,_Delaware_Avenue_and_Niagara_Square,_Buffalo,_NY.jpg", "thumb/9/9a/Frank_A._Sedita_City_Court_Building%2C_Delaware_Avenue_and_Niagara_Square%2C_Buffalo%2C_NY.jpg/500px-Frank_A._Sedita_City_Court_Building%2C_Delaware_Avenue_and_Niagara_Square%2C_Buffalo%2C_NY.jpg", "", 3743, 3128, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-129655759", 1, "Newark City Building, Main Street and 4th Street, Newark, OH", "w_lemay", 0, "File:Newark_City_Building,_Main_Street_and_4th_Street,_Newark,_OH.jpg", "thumb/3/3c/Newark_City_Building%2C_Main_Street_and_4th_Street%2C_Newark%2C_OH.jpg/500px-Newark_City_Building%2C_Main_Street_and_4th_Street%2C_Newark%2C_OH.jpg", "", 3822, 2866, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-152651048", 1, "Dülmen, Kirchspiel, Sondermunitionslager Dülmen-Visbeck, Wachturm, Treppe -- 2024 -- 5893", "Dietmar Rabich", 0, "File:D%C3%BClmen,_Kirchspiel,_Sondermunitionslager_D%C3%BClmen-Visbeck,_Wachturm,_Treppe_--_2024_--_5893.jpg", "thumb/3/36/D%C3%BClmen%2C_Kirchspiel%2C_Sondermunitionslager_D%C3%BClmen-Visbeck%2C_Wachturm%2C_Treppe_--_2024_--_5893.jpg/500px-D%C3%BClmen%2C_Kirchspiel%2C_Sondermunitionslager_D%C3%BClmen-Visbeck%2C_Wachturm%2C_Treppe_--_2024_--_5893.jpg", "", 5973, 4480, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,spiral"],
  ["disc-wm-164550358", 1, "Former Building of the Science-Technology Department of the National Scientific Library of Georgia, Tbilisi", "FingerWiki", 0, "File:Former_Building_of_the_Science-Technology_Department_of_the_National_Scientific_Library_of_Georgia,_Tbilisi.jpg", "thumb/7/71/Former_Building_of_the_Science-Technology_Department_of_the_National_Scientific_Library_of_Georgia%2C_Tbilisi.jpg/500px-Former_Building_of_the_Science-Technology_Department_of_the_National_Scientific_Library_of_Georgia%2C_Tbilisi.jpg", "", 4080, 3072, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-164365935", 1, "Kirsch House, Fair Oaks Avenue and Greenfield Street, Oak Park, IL - Flickr - w lemay", "Warren LeMay from Chicago, IL, United States", 0, "File:Kirsch_House,_Fair_Oaks_Avenue_and_Greenfield_Street,_Oak_Park,_IL_-_Flickr_-_w_lemay.jpg", "thumb/b/b8/Kirsch_House%2C_Fair_Oaks_Avenue_and_Greenfield_Street%2C_Oak_Park%2C_IL_-_Flickr_-_w_lemay.jpg/500px-Kirsch_House%2C_Fair_Oaks_Avenue_and_Greenfield_Street%2C_Oak_Park%2C_IL_-_Flickr_-_w_lemay.jpg", "", 3924, 2943, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-181740387", 1, "Georgia, Abkhasia, Ochamchira, Новый Кындыг (Ахали Киндги) - Заброшенный дом WMID7635576", "Tesla059", 0, "File:Georgia,_Abkhasia,_Ochamchira,_%D0%9D%D0%BE%D0%B2%D1%8B%D0%B9_%D0%9A%D1%8B%D0%BD%D0%B4%D1%8B%D0%B3_(%D0%90%D1%85%D0%B0%D0%BB%D0%B8_%D0%9A%D0%B8%D0%BD%D0%B4%D0%B3%D0%B8)_-_%D0%97%D0%B0%D0%B1%D1%80%D0%BE%D1%88%D0%B5%D0%BD%D0%BD%D1%8B%D0%B9_%D0%B4%D0%BE%D0%BC_WMID7635576.jpg", "thumb/3/39/Georgia%2C_Abkhasia%2C_Ochamchira%2C_%D0%9D%D0%BE%D0%B2%D1%8B%D0%B9_%D0%9A%D1%8B%D0%BD%D0%B4%D1%8B%D0%B3_%28%D0%90%D1%85%D0%B0%D0%BB%D0%B8_%D0%9A%D0%B8%D0%BD%D0%B4%D0%B3%D0%B8%29_-_%D0%97%D0%B0%D0%B1%D1%80%D0%BE%D1%88%D0%B5%D0%BD%D0%BD%D1%8B%D0%B9_%D0%B4%D0%BE%D0%BC_WMID7635576.jpg/500px-Georgia%2C_Abkhasia%2C_Ochamchira%2C_%D0%9D%D0%BE%D0%B2%D1%8B%D0%B9_%D0%9A%D1%8B%D0%BD%D0%B4%D1%8B%D0%B3_%28%D0%90%D1%85%D0%B0%D0%BB%D0%B8_%D0%9A%D0%B8%D0%BD%D0%B4%D0%B3%D0%B8%29_-_%D0%97%D0%B0%D0%B1%D1%80%D0%BE%D1%88%D0%B5%D0%BD%D0%BD%D1%8B%D0%B9_%D0%B4%D0%BE%D0%BC_WMID7635576.jpg", "", 1800, 1200, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,spiral"],
  ["disc-wm-164975249", 1, "嘔吐 罰金 2万円", "Dale Cruse from San Francisco, CA, USA", 0, "File:%E5%98%94%E5%90%90_%E7%BD%B0%E9%87%91_2%E4%B8%87%E5%86%86_(54368068879).jpg", "thumb/d/d2/%E5%98%94%E5%90%90_%E7%BD%B0%E9%87%91_2%E4%B8%87%E5%86%86_%2854368068879%29.jpg/500px-%E5%98%94%E5%90%90_%E7%BD%B0%E9%87%91_2%E4%B8%87%E5%86%86_%2854368068879%29.jpg", "", 2257, 4013, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,japanese"],
  ["disc-wm-66142463", 1, "Interior. hans christian hansen, architect- tagensbo kirke - church, copenhagen 1966-1970.", "seier+seier", 0, "File:Interior._hans_christian_hansen,_architect-_tagensbo_kirke_-_church,_copenhagen_1966-1970._(14664718136).jpg", "thumb/1/12/Interior._hans_christian_hansen%2C_architect-_tagensbo_kirke_-_church%2C_copenhagen_1966-1970._%2814664718136%29.jpg/500px-Interior._hans_christian_hansen%2C_architect-_tagensbo_kirke_-_church%2C_copenhagen_1966-1970._%2814664718136%29.jpg", "", 3921, 4376, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,modernist"],
  ["disc-wm-66142455", 1, "Hans chr. hansen, architect- svanemølle koblingsstation, copenhagen 1966-1968", "seier+seier", 0, "File:Hans_chr._hansen,_architect-_svanem%C3%B8lle_koblingsstation,_copenhagen_1966-1968_(5692115853).jpg", "thumb/f/ff/Hans_chr._hansen%2C_architect-_svanem%C3%B8lle_koblingsstation%2C_copenhagen_1966-1968_%285692115853%29.jpg/500px-Hans_chr._hansen%2C_architect-_svanem%C3%B8lle_koblingsstation%2C_copenhagen_1966-1968_%285692115853%29.jpg", "", 4412, 5090, "#8c877f", "#32302d", "#e3e0d8", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-110260825", 1, "Utica, New York - 07 - Utica State Office Building from Elizabeth Street", "Andre Carrotflower", 0, "File:Utica,_New_York_-_07_-_Utica_State_Office_Building_from_Elizabeth_Street_-_20210828.jpg", "thumb/c/c6/Utica%2C_New_York_-_07_-_Utica_State_Office_Building_from_Elizabeth_Street_-_20210828.jpg/500px-Utica%2C_New_York_-_07_-_Utica_State_Office_Building_from_Elizabeth_Street_-_20210828.jpg", "", 2674, 3565, "#5b6670", "#1f2429", "#d4d8dc", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-94014823", 1, "Ketter Hall, University at Buffalo North Campus, Amherst, New York", "Andre Carrotflower", 0, "File:Ketter_Hall,_University_at_Buffalo_North_Campus,_Amherst,_New_York_-_20200824.jpg", "thumb/c/cc/Ketter_Hall%2C_University_at_Buffalo_North_Campus%2C_Amherst%2C_New_York_-_20200824.jpg/500px-Ketter_Hall%2C_University_at_Buffalo_North_Campus%2C_Amherst%2C_New_York_-_20200824.jpg", "", 4032, 2419, "#7a7d80", "#26282b", "#dad9d5", "architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-202887352", 2, "Waves at Hikkaduwa beach, Sri Lanka", "Jan Kranendonk ( https://www.jankranendonk.nl )", 1, "File:Waves_at_Hikkaduwa_beach,_Sri_Lanka.webm", "thumb/1/16/Waves_at_Hikkaduwa_beach%2C_Sri_Lanka.webm/500px-Waves_at_Hikkaduwa_beach%2C_Sri_Lanka.webm.jpg", "1/16/Waves_at_Hikkaduwa_beach%2C_Sri_Lanka.webm", 720, 556, "#33608c", "#1e2a38", "#dce5ec", "film,video,loop,motion,ocean,waves"],
  ["disc-wm-194197690", 2, "Irminger waves without sound", "Ocean Observatories Initiative", 1, "File:Irminger_waves_without_sound_(OOI).webm", "thumb/5/5d/Irminger_waves_without_sound_%28OOI%29.webm/500px-Irminger_waves_without_sound_%28OOI%29.webm.jpg", "5/5d/Irminger_waves_without_sound_%28OOI%29.webm", 1920, 1080, "#33608c", "#1e2a38", "#dce5ec", "film,video,loop,motion,ocean,waves"],
  ["disc-wm-151452755", 2, "Strandwellen (Lichtäther)", "Rhetos", 1, "File:Strandwellen_(Licht%C3%A4ther).webm", "thumb/e/ef/Strandwellen_%28Licht%C3%A4ther%29.webm/500px-Strandwellen_%28Licht%C3%A4ther%29.webm.jpg", "e/ef/Strandwellen_%28Licht%C3%A4ther%29.webm", 1920, 1080, "#1f3f66", "#d48a4c", "#c9d4de", "film,video,loop,motion,ocean,waves"],
  ["disc-wm-150893540", 2, "Strandwellen (Superposition)", "Rhetos", 1, "File:Strandwellen_(Superposition).webm", "thumb/6/60/Strandwellen_%28Superposition%29.webm/500px-Strandwellen_%28Superposition%29.webm.jpg", "6/60/Strandwellen_%28Superposition%29.webm", 1920, 1080, "#33608c", "#1e2a38", "#dce5ec", "film,video,loop,motion,ocean,waves"],
  ["disc-wm-38700970", 3, "Kawase Hasui (1931) Snow in Mukojima", "Hasui Kawase", 0, "File:Kawase_Hasui_(1931)_Snow_in_Mukojima.jpg", "thumb/4/40/Kawase_Hasui_%281931%29_Snow_in_Mukojima.jpg/500px-Kawase_Hasui_%281931%29_Snow_in_Mukojima.jpg", "", 1847, 2731, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614146", 3, "NDL-DC 2586549-25 Kawase Hasui S04", "Hasui Kawase", 0, "File:NDL-DC_2586549-25_Kawase_Hasui_S04.jpg", "thumb/d/d0/NDL-DC_2586549-25_Kawase_Hasui_S04.jpg/500px-NDL-DC_2586549-25_Kawase_Hasui_S04.jpg", "", 7108, 8560, "#467c83", "#a9a8a6", "#2d626d", "print,image,poster,lithograph,paper,hasui"],
  ["disc-met-57108", 3, "Woodblock for an Illustration by Nishikawa Sukenobu", "Nishikawa Sukenobu", 2, "57108", "as/web-large/27_117_1_O1_sf.jpg", "", 600, 450, "#726b61", "#e6dfda", "#a09485", "print,poster,lithograph,paper,men,women"],
  ["disc-wm-96614896", 3, "NDL-DC 2586549-49 Kawase Hasui S0705", "Hasui Kawase", 0, "File:NDL-DC_2586549-49_Kawase_Hasui_S0705.jpg", "thumb/0/05/NDL-DC_2586549-49_Kawase_Hasui_S0705.jpg/500px-NDL-DC_2586549-49_Kawase_Hasui_S0705.jpg", "960", 7108, 8560, "#aba7a2", "#729282", "#dfc6ad", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614716", 3, "NDL-DC 2586549-43 Kawase Hasui S0609 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-43_Kawase_Hasui_S0609_crd.jpg", "thumb/2/2d/NDL-DC_2586549-43_Kawase_Hasui_S0609_crd.jpg/500px-NDL-DC_2586549-43_Kawase_Hasui_S0609_crd.jpg", "960", 4370, 6208, "#e3be9a", "#648873", "#bab598", "print,image,poster,lithograph,paper,hasui"],
  ["disc-met-53814", 3, "Printer's woodblock", "Utagawa Toyokuni I", 2, "53814", "as/web-large/49_46_1_O1_sf.jpg", "", 468, 624, "#928c82", "#ebe6e0", "#aba296", "print,poster,lithograph,paper,women,landscapes"],
  ["disc-wm-97246963", 3, "NDL-DC 2586550-14 Kawase Hasui S0512 crd", "Hasui Kawase", 0, "File:NDL-DC_2586550-14_Kawase_Hasui_S0512_crd.jpg", "thumb/e/ec/NDL-DC_2586550-14_Kawase_Hasui_S0512_crd.jpg/500px-NDL-DC_2586550-14_Kawase_Hasui_S0512_crd.jpg", "960", 4374, 6448, "#5c9da0", "#a38d6b", "#386257", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613567", 3, "NDL-DC 2586549-06 Kawase Hasui S03 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-06_Kawase_Hasui_S03_crd.jpg", "thumb/c/cf/NDL-DC_2586549-06_Kawase_Hasui_S03_crd.jpg/500px-NDL-DC_2586549-06_Kawase_Hasui_S03_crd.jpg", "", 6478, 4423, "#e6c8a8", "#3b7294", "#1a413f", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613725", 3, "NDL-DC 2586549-12 Kawase Hasui T15 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-12_Kawase_Hasui_T15_crd.jpg", "thumb/f/f0/NDL-DC_2586549-12_Kawase_Hasui_T15_crd.jpg/500px-NDL-DC_2586549-12_Kawase_Hasui_T15_crd.jpg", "", 6436, 4419, "#439099", "#1f4345", "#d6b493", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614517", 3, "NDL-DC 2586549-37 Kawase Hasui S0601", "Hasui Kawase", 0, "File:NDL-DC_2586549-37_Kawase_Hasui_S0601.jpg", "thumb/a/a9/NDL-DC_2586549-37_Kawase_Hasui_S0601.jpg/500px-NDL-DC_2586549-37_Kawase_Hasui_S0601.jpg", "", 7108, 8560, "#7e8a86", "#e9d0b6", "#cabbab", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613592", 3, "NDL-DC 2586549-07 Kawase Hasui S03 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-07_Kawase_Hasui_S03_crd.jpg", "thumb/8/85/NDL-DC_2586549-07_Kawase_Hasui_S03_crd.jpg/500px-NDL-DC_2586549-07_Kawase_Hasui_S03_crd.jpg", "", 6460, 4321, "#8e978a", "#577a7a", "#38595a", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614766", 3, "NDL-DC 2586549-45 Kawase Hasui S0611", "Hasui Kawase", 0, "File:NDL-DC_2586549-45_Kawase_Hasui_S0611.jpg", "thumb/7/70/NDL-DC_2586549-45_Kawase_Hasui_S0611.jpg/500px-NDL-DC_2586549-45_Kawase_Hasui_S0611.jpg", "960", 7108, 8560, "#345253", "#dcc7b3", "#a9aaa7", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614244", 3, "NDL-DC 2586549-28 Kawase Hasui S05 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-28_Kawase_Hasui_S05_crd.jpg", "thumb/e/ef/NDL-DC_2586549-28_Kawase_Hasui_S05_crd.jpg/500px-NDL-DC_2586549-28_Kawase_Hasui_S05_crd.jpg", "", 4354, 6224, "#214133", "#cfbda2", "#576255", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614646", 3, "NDL-DC 2586549-41 Kawase Hasui S06", "Hasui Kawase", 0, "File:NDL-DC_2586549-41_Kawase_Hasui_S06.jpg", "thumb/0/0c/NDL-DC_2586549-41_Kawase_Hasui_S06.jpg/500px-NDL-DC_2586549-41_Kawase_Hasui_S06.jpg", "960", 7108, 8560, "#2d4e40", "#b1aca8", "#596757", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246916", 3, "NDL-DC 2586550-08 Kawase Hasui S0601", "Hasui Kawase", 0, "File:NDL-DC_2586550-08_Kawase_Hasui_S0601.jpg", "thumb/2/28/NDL-DC_2586550-08_Kawase_Hasui_S0601.jpg/500px-NDL-DC_2586550-08_Kawase_Hasui_S0601.jpg", "", 7015, 8432, "#a9a7a3", "#d4bea8", "#949283", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246921", 3, "NDL-DC 2586550-09 Kawase Hasui S0602", "Hasui Kawase", 0, "File:NDL-DC_2586550-09_Kawase_Hasui_S0602.jpg", "thumb/9/9c/NDL-DC_2586550-09_Kawase_Hasui_S0602.jpg/500px-NDL-DC_2586550-09_Kawase_Hasui_S0602.jpg", "", 7015, 8432, "#6d8179", "#e6cdb3", "#a7a4a2", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246939", 3, "NDL-DC 2586550-11 Kawase Hasui S0604", "Hasui Kawase", 0, "File:NDL-DC_2586550-11_Kawase_Hasui_S0604.jpg", "thumb/9/9c/NDL-DC_2586550-11_Kawase_Hasui_S0604.jpg/500px-NDL-DC_2586550-11_Kawase_Hasui_S0604.jpg", "", 7015, 8432, "#106988", "#a9a8a6", "#124145", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246688", 3, "NDL-DC 2586550-05 Kawase Hasui T12 crd", "Hasui Kawase", 0, "File:NDL-DC_2586550-05_Kawase_Hasui_T12_crd.jpg", "thumb/1/12/NDL-DC_2586550-05_Kawase_Hasui_T12_crd.jpg/500px-NDL-DC_2586550-05_Kawase_Hasui_T12_crd.jpg", "", 3768, 7520, "#243338", "#3d6267", "#7f899d", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614500", 3, "NDL-DC 2586549-36 Kawase Hasui S0601 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-36_Kawase_Hasui_S0601_crd.jpg", "thumb/6/62/NDL-DC_2586549-36_Kawase_Hasui_S0601_crd.jpg/500px-NDL-DC_2586549-36_Kawase_Hasui_S0601_crd.jpg", "", 6474, 4172, "#d7c3ad", "#7f776a", "#aea695", "print,image,poster,lithograph,paper,hasui"],
  ["disc-met-51088", 3, "Night Rain at Karasaki", "Torii Kiyomasu II", 2, "51088", "as/web-large/DP123676.jpg", "", 317, 624, "#dab98d", "#9b7f60", "#b49774", "print,poster,lithograph,paper,houses,men"],
  ["disc-wm-96613816", 3, "NDL-DC 2586549-15 Kawase Hasui S02", "Hasui Kawase", 0, "File:NDL-DC_2586549-15_Kawase_Hasui_S02.jpg", "thumb/8/83/NDL-DC_2586549-15_Kawase_Hasui_S02.jpg/500px-NDL-DC_2586549-15_Kawase_Hasui_S02.jpg", "", 7108, 8560, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614861", 3, "NDL-DC 2586549-48 Kawase Hasui S0703", "Hasui Kawase", 0, "File:NDL-DC_2586549-48_Kawase_Hasui_S0703.jpg", "thumb/3/3d/NDL-DC_2586549-48_Kawase_Hasui_S0703.jpg/500px-NDL-DC_2586549-48_Kawase_Hasui_S0703.jpg", "", 7108, 8560, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613613", 3, "NDL-DC 2586549-08 Kawase Hasui S03", "Hasui Kawase", 0, "File:NDL-DC_2586549-08_Kawase_Hasui_S03.jpg", "thumb/4/42/NDL-DC_2586549-08_Kawase_Hasui_S03.jpg/500px-NDL-DC_2586549-08_Kawase_Hasui_S03.jpg", "", 7108, 8560, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613640", 3, "NDL-DC 2586549-09 Kawase Hasui S04", "Hasui Kawase", 0, "File:NDL-DC_2586549-09_Kawase_Hasui_S04.jpg", "thumb/a/ab/NDL-DC_2586549-09_Kawase_Hasui_S04.jpg/500px-NDL-DC_2586549-09_Kawase_Hasui_S04.jpg", "", 7108, 8560, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613904", 3, "NDL-DC 2586549-18 Kawase Hasui S03", "Hasui Kawase", 0, "File:NDL-DC_2586549-18_Kawase_Hasui_S03.jpg", "thumb/d/d1/NDL-DC_2586549-18_Kawase_Hasui_S03.jpg/500px-NDL-DC_2586549-18_Kawase_Hasui_S03.jpg", "", 7108, 8560, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246681", 3, "NDL-DC 2586550-04 Kawase Hasui crd", "Hasui Kawase", 0, "File:NDL-DC_2586550-04_Kawase_Hasui_crd.jpg", "thumb/3/3c/NDL-DC_2586550-04_Kawase_Hasui_crd.jpg/500px-NDL-DC_2586550-04_Kawase_Hasui_crd.jpg", "", 4415, 6336, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614402", 3, "NDL-DC 2586549-33 Kawase Hasui S0510 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-33_Kawase_Hasui_S0510_crd.jpg", "thumb/8/89/NDL-DC_2586549-33_Kawase_Hasui_S0510_crd.jpg/500px-NDL-DC_2586549-33_Kawase_Hasui_S0510_crd.jpg", "", 6374, 4234, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-met-78769", 3, "Facsimile of Woodblock for an illustrated Page of a Book by Keisai", "Kuwagata Keisai 鍬形蕙斎", 2, "78769", "as/web-large/2013_879_01.jpg", "", 417, 625, "#cfc8ba", "#f4eddf", "#645f5a", "print,poster,lithograph,paper,musical instruments,fans"],
  ["disc-wm-96614359", 3, "NDL-DC 2586549-32 Kawase Hasui S05", "Hasui Kawase", 0, "File:NDL-DC_2586549-32_Kawase_Hasui_S05.jpg", "thumb/3/35/NDL-DC_2586549-32_Kawase_Hasui_S05.jpg/500px-NDL-DC_2586549-32_Kawase_Hasui_S05.jpg", "", 7108, 8560, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246954", 3, "NDL-DC 2586550-13 Kawase Hasui S05", "Hasui Kawase", 0, "File:NDL-DC_2586550-13_Kawase_Hasui_S05.jpg", "thumb/a/aa/NDL-DC_2586550-13_Kawase_Hasui_S05.jpg/500px-NDL-DC_2586550-13_Kawase_Hasui_S05.jpg", "", 8435, 7015, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613758", 3, "NDL-DC 2586549-13 Kawase Hasui T15 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-13_Kawase_Hasui_T15_crd.jpg", "thumb/3/3a/NDL-DC_2586549-13_Kawase_Hasui_T15_crd.jpg/500px-NDL-DC_2586549-13_Kawase_Hasui_T15_crd.jpg", "", 4478, 6368, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-59970537", 3, "Tsuki no Matsushima by Kawase Hasui", "Hasui Kawase", 0, "File:Tsuki_no_Matsushima_by_Kawase_Hasui.jpg", "thumb/f/f8/Tsuki_no_Matsushima_by_Kawase_Hasui.jpg/500px-Tsuki_no_Matsushima_by_Kawase_Hasui.jpg", "", 4800, 3539, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96615005", 3, "NDL-DC 2586549-52 Kawase Hasui S08 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-52_Kawase_Hasui_S08_crd.jpg", "thumb/e/eb/NDL-DC_2586549-52_Kawase_Hasui_S08_crd.jpg/500px-NDL-DC_2586549-52_Kawase_Hasui_S08_crd.jpg", "", 4401, 6256, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246966", 3, "NDL-DC 2586550-15 Kawase Hasui S0509", "Hasui Kawase", 0, "File:NDL-DC_2586550-15_Kawase_Hasui_S0509.jpg", "thumb/b/bd/NDL-DC_2586550-15_Kawase_Hasui_S0509.jpg/500px-NDL-DC_2586550-15_Kawase_Hasui_S0509.jpg", "", 7015, 8432, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614627", 3, "NDL-DC 2586549-40 Kawase Hasui S06 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-40_Kawase_Hasui_S06_crd.jpg", "thumb/8/8e/NDL-DC_2586549-40_Kawase_Hasui_S06_crd.jpg/500px-NDL-DC_2586549-40_Kawase_Hasui_S06_crd.jpg", "", 4389, 6256, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-3645151", 3, "Theo van Doesburg Design for a poster", "Theo van Doesburg", 0, "File:Theo_van_Doesburg_Design_for_a_poster.jpg", "thumb/d/d2/Theo_van_Doesburg_Design_for_a_poster.jpg/500px-Theo_van_Doesburg_Design_for_a_poster.jpg", "d/d2/Theo_van_Doesburg_Design_for_a_poster.jpg", 1106, 1140, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,bauhaus"],
  ["disc-wm-96614020", 3, "NDL-DC 2586549-22 Kawase Hasui S03", "Hasui Kawase", 0, "File:NDL-DC_2586549-22_Kawase_Hasui_S03.jpg", "thumb/8/82/NDL-DC_2586549-22_Kawase_Hasui_S03.jpg/500px-NDL-DC_2586549-22_Kawase_Hasui_S03.jpg", "", 7108, 8560, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614180", 3, "NDL-DC 2586549-26 Kawase Hasui S04", "Hasui Kawase", 0, "File:NDL-DC_2586549-26_Kawase_Hasui_S04.jpg", "thumb/3/39/NDL-DC_2586549-26_Kawase_Hasui_S04.jpg/500px-NDL-DC_2586549-26_Kawase_Hasui_S04.jpg", "", 7108, 8560, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614553", 3, "NDL-DC 2586549-38 Kawase Hasui S0602", "Hasui Kawase", 0, "File:NDL-DC_2586549-38_Kawase_Hasui_S0602.jpg", "thumb/4/4a/NDL-DC_2586549-38_Kawase_Hasui_S0602.jpg/500px-NDL-DC_2586549-38_Kawase_Hasui_S0602.jpg", "", 8561, 7108, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246563", 3, "NDL-DC 2586550-03 Kawase Hasui S02", "Hasui Kawase", 0, "File:NDL-DC_2586550-03_Kawase_Hasui_S02.jpg", "thumb/f/f3/NDL-DC_2586550-03_Kawase_Hasui_S02.jpg/500px-NDL-DC_2586550-03_Kawase_Hasui_S02.jpg", "", 8435, 7015, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613500", 3, "NDL-DC 2586549-04 Kawase Hasui S03", "Hasui Kawase", 0, "File:NDL-DC_2586549-04_Kawase_Hasui_S03.jpg", "thumb/8/8e/NDL-DC_2586549-04_Kawase_Hasui_S03.jpg/500px-NDL-DC_2586549-04_Kawase_Hasui_S03.jpg", "", 7108, 8560, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613700", 3, "NDL-DC 2586549-11 Kawase Hasui S05 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-11_Kawase_Hasui_S05_crd.jpg", "thumb/8/83/NDL-DC_2586549-11_Kawase_Hasui_S05_crd.jpg/500px-NDL-DC_2586549-11_Kawase_Hasui_S05_crd.jpg", "", 6422, 4290, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614676", 3, "NDL-DC 2586549-42 Kawase Hasui S0608", "Hasui Kawase", 0, "File:NDL-DC_2586549-42_Kawase_Hasui_S0608.jpg", "thumb/9/9f/NDL-DC_2586549-42_Kawase_Hasui_S0608.jpg/500px-NDL-DC_2586549-42_Kawase_Hasui_S0608.jpg", "", 7108, 8560, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246989", 3, "NDL-DC 2586550-18 Kawase Hasui S05 crd", "Hasui Kawase", 0, "File:NDL-DC_2586550-18_Kawase_Hasui_S05_crd.jpg", "thumb/e/e8/NDL-DC_2586550-18_Kawase_Hasui_S05_crd.jpg/500px-NDL-DC_2586550-18_Kawase_Hasui_S05_crd.jpg", "", 6700, 4435, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614329", 3, "NDL-DC 2586549-31 Kawase Hasui S05", "Hasui Kawase", 0, "File:NDL-DC_2586549-31_Kawase_Hasui_S05.jpg", "thumb/3/3a/NDL-DC_2586549-31_Kawase_Hasui_S05.jpg/500px-NDL-DC_2586549-31_Kawase_Hasui_S05.jpg", "", 7108, 8560, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613794", 3, "NDL-DC 2586549-14 Kawase Hasui S02 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-14_Kawase_Hasui_S02_crd.jpg", "thumb/9/98/NDL-DC_2586549-14_Kawase_Hasui_S02_crd.jpg/500px-NDL-DC_2586549-14_Kawase_Hasui_S02_crd.jpg", "", 4325, 6416, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614279", 3, "NDL-DC 2586549-29 Kawase Hasui S05 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-29_Kawase_Hasui_S05_crd.jpg", "thumb/5/52/NDL-DC_2586549-29_Kawase_Hasui_S05_crd.jpg/500px-NDL-DC_2586549-29_Kawase_Hasui_S05_crd.jpg", "", 4387, 6256, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614456", 3, "NDL-DC 2586549-35 Kawase Hasui S05", "Hasui Kawase", 0, "File:NDL-DC_2586549-35_Kawase_Hasui_S05.jpg", "thumb/3/32/NDL-DC_2586549-35_Kawase_Hasui_S05.jpg/500px-NDL-DC_2586549-35_Kawase_Hasui_S05.jpg", "", 8561, 7108, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613529", 3, "NDL-DC 2586549-05 Kawase Hasui S03", "Hasui Kawase", 0, "File:NDL-DC_2586549-05_Kawase_Hasui_S03.jpg", "thumb/9/95/NDL-DC_2586549-05_Kawase_Hasui_S03.jpg/500px-NDL-DC_2586549-05_Kawase_Hasui_S03.jpg", "", 7108, 8560, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246928", 3, "NDL-DC 2586550-10 Kawase Hasui S03", "Hasui Kawase", 0, "File:NDL-DC_2586550-10_Kawase_Hasui_S03.jpg", "thumb/b/b2/NDL-DC_2586550-10_Kawase_Hasui_S03.jpg/500px-NDL-DC_2586550-10_Kawase_Hasui_S03.jpg", "", 7675, 10220, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613971", 3, "NDL-DC 2586549-20 Kawase Hasui S03 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-20_Kawase_Hasui_S03_crd.jpg", "thumb/9/92/NDL-DC_2586549-20_Kawase_Hasui_S03_crd.jpg/500px-NDL-DC_2586549-20_Kawase_Hasui_S03_crd.jpg", "", 4444, 6304, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614300", 3, "NDL-DC 2586549-30 Kawase Hasui S05", "Hasui Kawase", 0, "File:NDL-DC_2586549-30_Kawase_Hasui_S05.jpg", "thumb/d/d5/NDL-DC_2586549-30_Kawase_Hasui_S05.jpg/500px-NDL-DC_2586549-30_Kawase_Hasui_S05.jpg", "", 7108, 8560, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614971", 3, "NDL-DC 2586549-51 Kawase Hasui S0808 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-51_Kawase_Hasui_S0808_crd.jpg", "thumb/d/d6/NDL-DC_2586549-51_Kawase_Hasui_S0808_crd.jpg/500px-NDL-DC_2586549-51_Kawase_Hasui_S0808_crd.jpg", "", 4390, 6208, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614801", 3, "NDL-DC 2586549-46 Kawase Hasui S0701", "Hasui Kawase", 0, "File:NDL-DC_2586549-46_Kawase_Hasui_S0701.jpg", "thumb/c/c5/NDL-DC_2586549-46_Kawase_Hasui_S0701.jpg/500px-NDL-DC_2586549-46_Kawase_Hasui_S0701.jpg", "", 7108, 8560, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614057", 3, "NDL-DC 2586549-23 Kawase Hasui S03", "Hasui Kawase", 0, "File:NDL-DC_2586549-23_Kawase_Hasui_S03.jpg", "thumb/3/39/NDL-DC_2586549-23_Kawase_Hasui_S03.jpg/500px-NDL-DC_2586549-23_Kawase_Hasui_S03.jpg", "", 7108, 8560, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614590", 3, "NDL-DC 2586549-39 Kawase Hasui S0604 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-39_Kawase_Hasui_S0604_crd.jpg", "thumb/d/d7/NDL-DC_2586549-39_Kawase_Hasui_S0604_crd.jpg/500px-NDL-DC_2586549-39_Kawase_Hasui_S0604_crd.jpg", "", 4408, 6160, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-59480285", 3, "Kawase Hasui sc205891", "Hasui Kawase", 0, "File:Kawase_Hasui_sc205891.jpg", "thumb/0/08/Kawase_Hasui_sc205891.jpg/500px-Kawase_Hasui_sc205891.jpg", "0/08/Kawase_Hasui_sc205891.jpg", 990, 1484, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-38700971", 3, "Kawase Hasui (1930s) Evening of Ushibori", "Hasui Kawase", 0, "File:Kawase_Hasui_(1930s)_Evening_of_Ushibori.jpg", "thumb/b/b4/Kawase_Hasui_%281930s%29_Evening_of_Ushibori.jpg/500px-Kawase_Hasui_%281930s%29_Evening_of_Ushibori.jpg", "", 2337, 3308, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246978", 3, "NDL-DC 2586550-17 Kawase Hasui S05", "Hasui Kawase", 0, "File:NDL-DC_2586550-17_Kawase_Hasui_S05.jpg", "thumb/1/10/NDL-DC_2586550-17_Kawase_Hasui_S05.jpg/500px-NDL-DC_2586550-17_Kawase_Hasui_S05.jpg", "", 8435, 7015, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614105", 3, "NDL-DC 2586549-24 Kawase Hasui S04", "Hasui Kawase", 0, "File:NDL-DC_2586549-24_Kawase_Hasui_S04.jpg", "thumb/d/dc/NDL-DC_2586549-24_Kawase_Hasui_S04.jpg/500px-NDL-DC_2586549-24_Kawase_Hasui_S04.jpg", "", 7108, 8560, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-90118656", 3, "Print (BM 1937,0710,0.136 1)", "Published by: Nishimuraya Yohachi (西村屋与八)", 0, "File:Print_(BM_1937,0710,0.136_1).jpg", "thumb/d/de/Print_%28BM_1937%2C0710%2C0.136_1%29.jpg/500px-Print_%28BM_1937%2C0710%2C0.136_1%29.jpg", "", 1600, 1069, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-96613932", 3, "NDL-DC 2586549-19 Kawase Hasui S03", "Hasui Kawase", 0, "File:NDL-DC_2586549-19_Kawase_Hasui_S03.jpg", "thumb/9/9e/NDL-DC_2586549-19_Kawase_Hasui_S03.jpg/500px-NDL-DC_2586549-19_Kawase_Hasui_S03.jpg", "", 7108, 8560, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613856", 3, "NDL-DC 2586549-16 Kawase Hasui S02 crd", "Hasui Kawase", 0, "File:NDL-DC_2586549-16_Kawase_Hasui_S02_crd.jpg", "thumb/1/1d/NDL-DC_2586549-16_Kawase_Hasui_S02_crd.jpg/500px-NDL-DC_2586549-16_Kawase_Hasui_S02_crd.jpg", "", 4379, 6256, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614206", 3, "NDL-DC 2586549-27 Kawase Hasui S05", "Hasui Kawase", 0, "File:NDL-DC_2586549-27_Kawase_Hasui_S05.jpg", "thumb/e/e6/NDL-DC_2586549-27_Kawase_Hasui_S05.jpg/500px-NDL-DC_2586549-27_Kawase_Hasui_S05.jpg", "", 7108, 8560, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614736", 3, "NDL-DC 2586549-44 Kawase Hasui S0610", "Hasui Kawase", 0, "File:NDL-DC_2586549-44_Kawase_Hasui_S0610.jpg", "thumb/0/09/NDL-DC_2586549-44_Kawase_Hasui_S0610.jpg/500px-NDL-DC_2586549-44_Kawase_Hasui_S0610.jpg", "", 8561, 7108, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-90118643", 3, "Print (BM 1937,0710,0.136)", "Published by: Nishimuraya Yohachi (西村屋与八)", 0, "File:Print_(BM_1937,0710,0.136).jpg", "thumb/2/25/Print_%28BM_1937%2C0710%2C0.136%29.jpg/500px-Print_%28BM_1937%2C0710%2C0.136%29.jpg", "", 1600, 1184, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,japanese"],
  ["disc-met-56796", 3, "A Black-Naped Oriole on a Stem of Rose Mallow", "Utagawa Hiroshige", 2, "56796", "as/web-large/DP121540.jpg", "", 800, 960, "#4c7558", "#2a3b30", "#dfe3d6", "print,poster,lithograph,paper,birds,flowers"],
  ["disc-met-55405", 3, "Dutch Woman Holding a Dog", "Unidentified artist", 2, "55405", "as/web-large/DP143109.jpg", "", 800, 960, "#c9a66b", "#3a3126", "#ebe2d0", "print,poster,lithograph,paper,women,dogs"],
  ["disc-met-56722", 3, "Zhong Kui, the Demon Queller", "Okumura Masanobu", 2, "56722", "as/web-large/DP144550.jpg", "", 800, 960, "#b8925a", "#2e2720", "#e6dcc8", "print,poster,lithograph,paper,men,deities"],
  ["disc-met-57082", 3, "Iris-Pond Viewing Party", "Katsukawa Shunchō", 2, "57082", "as/web-large/DP130285.jpg", "", 420, 624, "#d3ab89", "#a88b78", "#e9d1ab", "print,poster,lithograph,paper,food,musical instruments"],
  ["disc-met-54323", 3, "Tamamo no Mae and the Archer Miura Kuranosuke", "Yashima Gakutei", 2, "54323", "as/web-large/DP143383.jpg", "", 541, 625, "#b79371", "#3c3e3b", "#977963", "print,poster,lithograph,paper,bow and arrow,men"],
  ["disc-wm-157052291", 3, "Emil Cardinaux - Poster Vulpera Tarasp, Suisse", "Emil Cardinaux", 0, "File:Emil_Cardinaux_-_Poster_Vulpera_Tarasp,_Suisse.jpg", "thumb/6/66/Emil_Cardinaux_-_Poster_Vulpera_Tarasp%2C_Suisse.jpg/500px-Emil_Cardinaux_-_Poster_Vulpera_Tarasp%2C_Suisse.jpg", "6/66/Emil_Cardinaux_-_Poster_Vulpera_Tarasp%2C_Suisse.jpg", 960, 1521, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,art"],
  ["disc-wm-97246951", 3, "NDL-DC 2586550-12 Kawase Hasui S05 crd", "Hasui Kawase", 0, "File:NDL-DC_2586550-12_Kawase_Hasui_S05_crd.jpg", "thumb/c/c0/NDL-DC_2586550-12_Kawase_Hasui_S05_crd.jpg/500px-NDL-DC_2586550-12_Kawase_Hasui_S05_crd.jpg", "", 6435, 4108, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-59988369", 3, "Yuki no Zōjō-ji by Kawase Hasui", "Hasui Kawase", 0, "File:Yuki_no_Z%C5%8Dj%C5%8D-ji_by_Kawase_Hasui.jpg", "thumb/4/46/Yuki_no_Z%C5%8Dj%C5%8D-ji_by_Kawase_Hasui.jpg/500px-Yuki_no_Z%C5%8Dj%C5%8D-ji_by_Kawase_Hasui.jpg", "", 1341, 2066, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-63248279", 3, "Poole harbour, Dorset RMG RP6496", "Norman Wilkinson", 0, "File:Poole_harbour,_Dorset_RMG_RP6496.jpg", "thumb/c/c9/Poole_harbour%2C_Dorset_RMG_RP6496.jpg/500px-Poole_harbour%2C_Dorset_RMG_RP6496.jpg", "c/c9/Poole_harbour%2C_Dorset_RMG_RP6496.jpg", 1280, 960, "#d4b475", "#4a4035", "#f0e8d8", "print,image,poster,lithograph,paper,mid"],
  ["disc-met-53787", 3, "Old View of the Boat-bridge at Sano in Kōzuke Province (Kōzuke Sano funabashi no kozu), from the series Remark", "Katsushika Hokusai", 2, "53787", "as/web-large/DP141239.jpg", "", 599, 408, "#c6b99e", "#aea18b", "#43535a", "print,poster,lithograph,paper,bridges,horses"],
  ["disc-wm-62679733", 3, "Ushiwakamaru Benkei at Gojo Bridge Guimet MA8071", "Marie-Lan Nguyen", 0, "File:Ushiwakamaru_Benkei_at_Gojo_Bridge_Guimet_MA8071.jpg", "thumb/5/5d/Ushiwakamaru_Benkei_at_Gojo_Bridge_Guimet_MA8071.jpg/500px-Ushiwakamaru_Benkei_at_Gojo_Bridge_Guimet_MA8071.jpg", "", 4913, 3370, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-62679766", 3, "Chushingura act III Guimet old fund", "Marie-Lan Nguyen", 0, "File:Chushingura_act_III_Guimet_old_fund.jpg", "thumb/4/4b/Chushingura_act_III_Guimet_old_fund.jpg/500px-Chushingura_act_III_Guimet_old_fund.jpg", "", 5517, 3770, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,japanese"],
  ["disc-met-55433", 3, "Sudden Shower over Shin-Ōhashi Bridge and Atake (Ōhashi Atake no yūdachi), from the series One Hundred Famous ", "Utagawa Hiroshige", 2, "55433", "as/web-large/DP130156.jpg", "", 429, 625, "#94a89b", "#f7dcb9", "#515154", "print,poster,lithograph,paper,bridges,rain"],
  ["disc-wm-62679747", 3, "Yoshitsune at Hiyodori Pass Guimet MA8080", "Marie-Lan Nguyen", 0, "File:Yoshitsune_at_Hiyodori_Pass_Guimet_MA8080.jpg", "thumb/9/96/Yoshitsune_at_Hiyodori_Pass_Guimet_MA8080.jpg/500px-Yoshitsune_at_Hiyodori_Pass_Guimet_MA8080.jpg", "", 5277, 3588, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-62679757", 3, "Tokiwa Gozen Fleeing with Her Three Children Guimet MA8072", "Marie-Lan Nguyen", 0, "File:Tokiwa_Gozen_Fleeing_with_Her_Three_Children_Guimet_MA8072.jpg", "thumb/d/dd/Tokiwa_Gozen_Fleeing_with_Her_Three_Children_Guimet_MA8072.jpg/500px-Tokiwa_Gozen_Fleeing_with_Her_Three_Children_Guimet_MA8072.jpg", "", 4831, 3239, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-62704942", 3, "Minami Shinagawa and Samezu Coast Guimet MA12346", "Marie-Lan Nguyen", 0, "File:Minami_Shinagawa_and_Samezu_Coast_Guimet_MA12346.jpg", "thumb/8/8e/Minami_Shinagawa_and_Samezu_Coast_Guimet_MA12346.jpg/500px-Minami_Shinagawa_and_Samezu_Coast_Guimet_MA12346.jpg", "", 3847, 5551, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-62704943", 3, "Fireworks at Ryogoku Bridge Guimet EO1841", "Marie-Lan Nguyen", 0, "File:Fireworks_at_Ryogoku_Bridge_Guimet_EO1841.jpg", "thumb/6/66/Fireworks_at_Ryogoku_Bridge_Guimet_EO1841.jpg/500px-Fireworks_at_Ryogoku_Bridge_Guimet_EO1841.jpg", "", 3681, 5508, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-38311767", 3, "Snowy Morning at Koishikawa", "Katsushika Hokusai", 0, "File:Snowy_Morning_at_Koishikawa_(5758988303).jpg", "thumb/d/dc/Snowy_Morning_at_Koishikawa_%285758988303%29.jpg/500px-Snowy_Morning_at_Koishikawa_%285758988303%29.jpg", "", 3847, 2619, "#c9a66b", "#3a3126", "#ebe2d0", "print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-38311761", 3, "Mitsui Store at Surugacho in Edo", "Katsushika Hokusai", 0, "File:Mitsui_Store_at_Surugacho_in_Edo_(5758988567).jpg", "thumb/9/9f/Mitsui_Store_at_Surugacho_in_Edo_%285758988567%29.jpg/500px-Mitsui_Store_at_Surugacho_in_Edo_%285758988567%29.jpg", "", 2305, 1555, "#b8925a", "#2e2720", "#e6dcc8", "print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-30890534", 4, "Interior view of the Covina Public Library (Carnegie Library), Covina, ca.1920 (CHS-5271)", "Unknown author Unknown author", 0, "File:Interior_view_of_the_Covina_Public_Library_(Carnegie_Library),_Covina,_ca.1920_(CHS-5271).jpg", "thumb/d/d1/Interior_view_of_the_Covina_Public_Library_%28Carnegie_Library%29%2C_Covina%2C_ca.1920_%28CHS-5271%29.jpg/500px-Interior_view_of_the_Covina_Public_Library_%28Carnegie_Library%29%2C_Covina%2C_ca.1920_%28CHS-5271%29.jpg", "", 5100, 4129, "#9e7e56", "#2f2a24", "#e8e2d6", "interiors,image,room,chair,furniture,library"],
  ["disc-met-195507", 4, "Armchair", "European Sculpture and Decorative Arts", 2, "195507", "es/web-large/65118.jpg", "", 443, 624, "#d2d2d2", "#939393", "#6b6b6b", "interiors,room,chair,furniture,armchair,wood"],
  ["disc-wm-30825728", 4, "Interior of the Carnegie Public Library in Covina, ca.1908 (1920?) (CHS-12933)", "Unknown author Unknown author", 0, "File:Interior_of_the_Carnegie_Public_Library_in_Covina,_ca.1908_(1920%3F)_(CHS-12933).jpg", "thumb/d/d7/Interior_of_the_Carnegie_Public_Library_in_Covina%2C_ca.1908_%281920%3F%29_%28CHS-12933%29.jpg/500px-Interior_of_the_Carnegie_Public_Library_in_Covina%2C_ca.1908_%281920%3F%29_%28CHS-12933%29.jpg", "", 4811, 3851, "#5a7068", "#c49a5c", "#e4ded0", "interiors,image,room,chair,furniture,library"],
  ["disc-wm-186793507", 4, "St Lawrence Catford - interior", "Ojwelch", 0, "File:St_Lawrence_Catford_-_interior.jpg", "thumb/4/44/St_Lawrence_Catford_-_interior.jpg/500px-St_Lawrence_Catford_-_interior.jpg", "", 1600, 1066, "#c29f68", "#42594e", "#e6dfd2", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-79396574", 4, "Public Free Library - Lichfield Road, Stafford", "Elliott Brown from Birmingham, United Kingdom", 0, "File:Public_Free_Library_-_Lichfield_Road,_Stafford_(33162880481).jpg", "thumb/2/29/Public_Free_Library_-_Lichfield_Road%2C_Stafford_%2833162880481%29.jpg/500px-Public_Free_Library_-_Lichfield_Road%2C_Stafford_%2833162880481%29.jpg", "", 4608, 3456, "#9e7e56", "#2f2a24", "#e8e2d6", "interiors,image,room,chair,furniture,library"],
  ["disc-wm-179476884", 4, "Hotel Britania Art Deco Lounge, Lisbon", "Dale Cruse - 10M views from San Francisco, CA, USA", 0, "File:Hotel_Britania_Art_Deco_Lounge,_Lisbon_(54836598572).jpg", "thumb/2/20/Hotel_Britania_Art_Deco_Lounge%2C_Lisbon_%2854836598572%29.jpg/500px-Hotel_Britania_Art_Deco_Lounge%2C_Lisbon_%2854836598572%29.jpg", "", 3148, 3936, "#5a7068", "#c49a5c", "#e4ded0", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-30884215", 4, "Interior view of the Court House in Riverside, ca.1910 (CHS-5281)", "C. C. Pierce", 0, "File:Interior_view_of_the_Court_House_in_Riverside,_ca.1910_(CHS-5281).jpg", "thumb/4/45/Interior_view_of_the_Court_House_in_Riverside%2C_ca.1910_%28CHS-5281%29.jpg/500px-Interior_view_of_the_Court_House_in_Riverside%2C_ca.1910_%28CHS-5281%29.jpg", "", 5649, 4497, "#5a7068", "#c49a5c", "#e4ded0", "interiors,image,room,chair,furniture,library"],
  ["disc-wm-185923159", 4, "Our Lady of Fatima RC church-Harlow Essex-Interior facing north-west", "Ojwelch", 0, "File:Our_Lady_of_Fatima_RC_church-Harlow_Essex-Interior_facing_north-west.jpg", "thumb/0/00/Our_Lady_of_Fatima_RC_church-Harlow_Essex-Interior_facing_north-west.jpg/500px-Our_Lady_of_Fatima_RC_church-Harlow_Essex-Interior_facing_north-west.jpg", "", 1600, 1066, "#5a7068", "#c49a5c", "#e4ded0", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-30862348", 4, "Interior view of the Ebel Club building in Long Beach, 1905 (CHS-5182)", "C. C. Pierce", 0, "File:Interior_view_of_the_Ebel_Club_building_in_Long_Beach,_1905_(CHS-5182).jpg", "thumb/5/52/Interior_view_of_the_Ebel_Club_building_in_Long_Beach%2C_1905_%28CHS-5182%29.jpg/500px-Interior_view_of_the_Ebel_Club_building_in_Long_Beach%2C_1905_%28CHS-5182%29.jpg", "", 5100, 4122, "#5a7068", "#c49a5c", "#e4ded0", "interiors,image,room,chair,furniture,library"],
  ["disc-wm-129455446", 4, "Temple Beth Zion, Delaware Avenue, Bryant, Buffalo, NY", "w_lemay", 0, "File:Temple_Beth_Zion,_Delaware_Avenue,_Bryant,_Buffalo,_NY.jpg", "thumb/1/19/Temple_Beth_Zion%2C_Delaware_Avenue%2C_Bryant%2C_Buffalo%2C_NY.jpg/500px-Temple_Beth_Zion%2C_Delaware_Avenue%2C_Bryant%2C_Buffalo%2C_NY.jpg", "", 3737, 2802, "#c29f68", "#42594e", "#e6dfd2", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-63326885", 4, "20050331088DR Dresden-Plauen Auferstehungskirche Fenster", "Jörg Blobelt", 0, "File:20050331088DR_Dresden-Plauen_Auferstehungskirche_Fenster.jpg", "thumb/2/28/20050331088DR_Dresden-Plauen_Auferstehungskirche_Fenster.jpg/500px-20050331088DR_Dresden-Plauen_Auferstehungskirche_Fenster.jpg", "", 1546, 1454, "#5a7068", "#c49a5c", "#e4ded0", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-103502618", 4, "Dülmen, Kreuzkapelle, Eingangstür -- 2021 -- 7154-8", "Dietmar Rabich", 0, "File:D%C3%BClmen,_Kreuzkapelle,_Eingangst%C3%BCr_--_2021_--_7154-8.jpg", "thumb/4/4f/D%C3%BClmen%2C_Kreuzkapelle%2C_Eingangst%C3%BCr_--_2021_--_7154-8.jpg/500px-D%C3%BClmen%2C_Kreuzkapelle%2C_Eingangst%C3%BCr_--_2021_--_7154-8.jpg", "", 4465, 5953, "#9e7e56", "#2f2a24", "#e8e2d6", "interiors,image,room,chair,furniture,library"],
  ["disc-wm-195931400", 4, "Takayama, Part II - Takayama6392", "lumoplank", 0, "File:Takayama,_Part_II_-_Takayama6392.jpg", "thumb/1/16/Takayama%2C_Part_II_-_Takayama6392.jpg/500px-Takayama%2C_Part_II_-_Takayama6392.jpg", "", 5279, 3519, "#c9a66b", "#3a3126", "#ebe2d0", "interiors,image,room,chair,furniture,japanese"],
  ["disc-wm-122533272", 4, "Dülmen, Kirchspiel, Marienkapelle Visbeck, Lichteinfall des Fensters -- 2022 -- 4149", "Dietmar Rabich", 0, "File:D%C3%BClmen,_Kirchspiel,_Marienkapelle_Visbeck,_Lichteinfall_des_Fensters_--_2022_--_4149.jpg", "thumb/2/2a/D%C3%BClmen%2C_Kirchspiel%2C_Marienkapelle_Visbeck%2C_Lichteinfall_des_Fensters_--_2022_--_4149.jpg/500px-D%C3%BClmen%2C_Kirchspiel%2C_Marienkapelle_Visbeck%2C_Lichteinfall_des_Fensters_--_2022_--_4149.jpg", "960", 6720, 4480, "#bd9876", "#9e7652", "#dbbda2", "interiors,image,room,chair,furniture,library"],
  ["disc-wm-144520618", 4, "Sacred Heart Academy, 2nd Street, St. Charles, MO", "w_lemay", 0, "File:Sacred_Heart_Academy,_2nd_Street,_St._Charles,_MO.jpg", "thumb/a/ab/Sacred_Heart_Academy%2C_2nd_Street%2C_St._Charles%2C_MO.jpg/500px-Sacred_Heart_Academy%2C_2nd_Street%2C_St._Charles%2C_MO.jpg", "", 3920, 2940, "#c29f68", "#42594e", "#e6dfd2", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-63326707", 4, "20121202130DR Dresden-Plauen Auferstehungskirche Fenster", "Jörg Blobelt", 0, "File:20121202130DR_Dresden-Plauen_Auferstehungskirche_Fenster.jpg", "thumb/9/91/20121202130DR_Dresden-Plauen_Auferstehungskirche_Fenster.jpg/500px-20121202130DR_Dresden-Plauen_Auferstehungskirche_Fenster.jpg", "", 1800, 1784, "#5a7068", "#c49a5c", "#e4ded0", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-199990703", 4, "360-degree interior panorama of Chapelle Notre-Dame du Haut de Ronchamp 2026", "Siarhei V", 0, "File:360-degree_interior_panorama_of_Chapelle_Notre-Dame_du_Haut_de_Ronchamp_2026.jpg", "thumb/2/2a/360-degree_interior_panorama_of_Chapelle_Notre-Dame_du_Haut_de_Ronchamp_2026.jpg/500px-360-degree_interior_panorama_of_Chapelle_Notre-Dame_du_Haut_de_Ronchamp_2026.jpg", "", 3584, 1792, "#5a7068", "#c49a5c", "#e4ded0", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-75366039", 4, "Saint-Étienne de Metz - IMG 3871", "N i c o l a from Fiumicino (Rome), Italy", 0, "File:Saint-%C3%89tienne_de_Metz_-_IMG_3871_(23222045125).jpg", "thumb/8/8d/Saint-%C3%89tienne_de_Metz_-_IMG_3871_%2823222045125%29.jpg/500px-Saint-%C3%89tienne_de_Metz_-_IMG_3871_%2823222045125%29.jpg", "", 3622, 5433, "#9e7e56", "#2f2a24", "#e8e2d6", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-90501884", 4, "St. John Kanty RC Church, Buffalo, New York", "Andre Carrotflower", 0, "File:St._John_Kanty_RC_Church,_Buffalo,_New_York_-_20200519.jpg", "thumb/0/04/St._John_Kanty_RC_Church%2C_Buffalo%2C_New_York_-_20200519.jpg/500px-St._John_Kanty_RC_Church%2C_Buffalo%2C_New_York_-_20200519.jpg", "", 2425, 2425, "#9e7e56", "#2f2a24", "#e8e2d6", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-104883362", 4, "First Trinity Lutheran Church, Tonawanda, New York", "Andre Carrotflower", 0, "File:First_Trinity_Lutheran_Church,_Tonawanda,_New_York_-_20210308.jpg", "thumb/6/6a/First_Trinity_Lutheran_Church%2C_Tonawanda%2C_New_York_-_20210308.jpg/500px-First_Trinity_Lutheran_Church%2C_Tonawanda%2C_New_York_-_20210308.jpg", "", 3090, 2318, "#9e7e56", "#2f2a24", "#e8e2d6", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-110668659", 4, "St. Januarius RC Church, Naples, New York", "Andre Carrotflower", 0, "File:St._Januarius_RC_Church,_Naples,_New_York_-_20210926.jpg", "thumb/e/e2/St._Januarius_RC_Church%2C_Naples%2C_New_York_-_20210926.jpg/500px-St._Januarius_RC_Church%2C_Naples%2C_New_York_-_20210926.jpg", "", 4032, 3024, "#c29f68", "#42594e", "#e6dfd2", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-204212066", 4, "Georgia, Abkhasia, Gudauta, Гудаута, Абазинская, 2 - Пансионат «Гудаута» (Гудаута) WMID5532839", "xmixa", 0, "File:Georgia,_Abkhasia,_Gudauta,_%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0,_%D0%90%D0%B1%D0%B0%D0%B7%D0%B8%D0%BD%D1%81%D0%BA%D0%B0%D1%8F,_2_-_%D0%9F%D0%B0%D0%BD%D1%81%D0%B8%D0%BE%D0%BD%D0%B0%D1%82_%C2%AB%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0%C2%BB_(%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0)_WMID5532839.jpg", "thumb/7/7a/Georgia%2C_Abkhasia%2C_Gudauta%2C_%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0%2C_%D0%90%D0%B1%D0%B0%D0%B7%D0%B8%D0%BD%D1%81%D0%BA%D0%B0%D1%8F%2C_2_-_%D0%9F%D0%B0%D0%BD%D1%81%D0%B8%D0%BE%D0%BD%D0%B0%D1%82_%C2%AB%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0%C2%BB_%28%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0%29_WMID5532839.jpg/500px-Georgia%2C_Abkhasia%2C_Gudauta%2C_%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0%2C_%D0%90%D0%B1%D0%B0%D0%B7%D0%B8%D0%BD%D1%81%D0%BA%D0%B0%D1%8F%2C_2_-_%D0%9F%D0%B0%D0%BD%D1%81%D0%B8%D0%BE%D0%BD%D0%B0%D1%82_%C2%AB%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0%C2%BB_%28%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0%29_WMID5532839.jpg", "", 1920, 2560, "#c29f68", "#42594e", "#e6dfd2", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-66899651", 4, "Dülmen, Heilig-Kreuz-Kirche, Innenansicht -- 2018 -- 1325 (Instaheiligkreuz)", "Dietmar Rabich", 0, "File:D%C3%BClmen,_Heilig-Kreuz-Kirche,_Innenansicht_--_2018_--_1325_(Instaheiligkreuz).jpg", "thumb/a/ab/D%C3%BClmen%2C_Heilig-Kreuz-Kirche%2C_Innenansicht_--_2018_--_1325_%28Instaheiligkreuz%29.jpg/500px-D%C3%BClmen%2C_Heilig-Kreuz-Kirche%2C_Innenansicht_--_2018_--_1325_%28Instaheiligkreuz%29.jpg", "", 4140, 4140, "#5a7068", "#c49a5c", "#e4ded0", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-59096753", 4, "Heiligengrabe, Kloster Stift zum Heiligengrabe, Stiftskirche -- 2017 -- 7183-9", "Dietmar Rabich", 0, "File:Heiligengrabe,_Kloster_Stift_zum_Heiligengrabe,_Stiftskirche_--_2017_--_7183-9.jpg", "thumb/4/48/Heiligengrabe%2C_Kloster_Stift_zum_Heiligengrabe%2C_Stiftskirche_--_2017_--_7183-9.jpg/500px-Heiligengrabe%2C_Kloster_Stift_zum_Heiligengrabe%2C_Stiftskirche_--_2017_--_7183-9.jpg", "", 3726, 5607, "#5a7068", "#c49a5c", "#e4ded0", "interiors,image,room,chair,furniture,library"],
  ["disc-wm-116260087", 4, "Dülmen, Heilig-Kreuz-Kirche, Music for a Whale (E-MEX) -- 2022 -- 0703", "Dietmar Rabich", 0, "File:D%C3%BClmen,_Heilig-Kreuz-Kirche,_Music_for_a_Whale_(E-MEX)_--_2022_--_0703.jpg", "thumb/e/e9/D%C3%BClmen%2C_Heilig-Kreuz-Kirche%2C_Music_for_a_Whale_%28E-MEX%29_--_2022_--_0703.jpg/500px-D%C3%BClmen%2C_Heilig-Kreuz-Kirche%2C_Music_for_a_Whale_%28E-MEX%29_--_2022_--_0703.jpg", "", 4480, 6720, "#5a7068", "#c49a5c", "#e4ded0", "interiors,image,room,chair,furniture,library"],
  ["disc-wm-120424880", 4, "Calvary Lutheran Church, Seneca Falls, New York", "Andre Carrotflower", 0, "File:Calvary_Lutheran_Church,_Seneca_Falls,_New_York_-_20220707.jpg", "thumb/2/2f/Calvary_Lutheran_Church%2C_Seneca_Falls%2C_New_York_-_20220707.jpg/500px-Calvary_Lutheran_Church%2C_Seneca_Falls%2C_New_York_-_20220707.jpg", "", 3197, 1915, "#5a7068", "#c49a5c", "#e4ded0", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-128939674", 4, "Clarence United Methodist Church, Clarence, New York", "Andre Carrotflower", 0, "File:Clarence_United_Methodist_Church,_Clarence,_New_York_-_20230212.jpg", "thumb/c/cc/Clarence_United_Methodist_Church%2C_Clarence%2C_New_York_-_20230212.jpg/500px-Clarence_United_Methodist_Church%2C_Clarence%2C_New_York_-_20230212.jpg", "", 2422, 1365, "#9e7e56", "#2f2a24", "#e8e2d6", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-115189416", 4, "St. Gregory the Great RC Church, Amherst, New York", "Andre Carrotflower", 0, "File:St._Gregory_the_Great_RC_Church,_Amherst,_New_York_-_20220204.jpg", "thumb/6/6c/St._Gregory_the_Great_RC_Church%2C_Amherst%2C_New_York_-_20220204.jpg/500px-St._Gregory_the_Great_RC_Church%2C_Amherst%2C_New_York_-_20220204.jpg", "", 4032, 2419, "#9e7e56", "#2f2a24", "#e8e2d6", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-91463330", 4, "BAZYLIKA JEZUICKA PW. NAJŚWIĘTSZEGO SERCA PANA JEZUSA W KRAKOWIE, fot. M. Klag (MIK, 2000)", "mik Krakow", 0, "File:BAZYLIKA_JEZUICKA_PW._NAJ%C5%9AWI%C4%98TSZEGO_SERCA_PANA_JEZUSA_W_KRAKOWIE,_fot._M._Klag_(MIK,_2000)_(3510282916).jpg", "thumb/0/0f/BAZYLIKA_JEZUICKA_PW._NAJ%C5%9AWI%C4%98TSZEGO_SERCA_PANA_JEZUSA_W_KRAKOWIE%2C_fot._M._Klag_%28MIK%2C_2000%29_%283510282916%29.jpg/500px-BAZYLIKA_JEZUICKA_PW._NAJ%C5%9AWI%C4%98TSZEGO_SERCA_PANA_JEZUSA_W_KRAKOWIE%2C_fot._M._Klag_%28MIK%2C_2000%29_%283510282916%29.jpg", "", 2363, 1772, "#9e7e56", "#2f2a24", "#e8e2d6", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-128238462", 4, "Educational Unit, Kidder Memorial United Methodist Church, Jamestown, New York", "Andre Carrotflower", 0, "File:Educational_Unit,_Kidder_Memorial_United_Methodist_Church,_Jamestown,_New_York_-_20230116.jpg", "thumb/e/ef/Educational_Unit%2C_Kidder_Memorial_United_Methodist_Church%2C_Jamestown%2C_New_York_-_20230116.jpg/500px-Educational_Unit%2C_Kidder_Memorial_United_Methodist_Church%2C_Jamestown%2C_New_York_-_20230116.jpg", "", 4032, 2268, "#9e7e56", "#2f2a24", "#e8e2d6", "interiors,image,room,chair,furniture,stained"],
  ["disc-wm-60874710", 5, "Flowers Arranged in a Glass Vase", "Jean-Baptiste Monnoyer / Nicolas de Poilly", 0, "File:-Flowers_Arranged_in_a_Glass_Vase-_MET_DP210758.jpg", "thumb/0/0d/-Flowers_Arranged_in_a_Glass_Vase-_MET_DP210758.jpg/500px--Flowers_Arranged_in_a_Glass_Vase-_MET_DP210758.jpg", "960", 2721, 4000, "#796056", "#e1d5c9", "#cabbac", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-62687039", 5, "Kew Blas vase, Union Glass Company, Somerville, Massachusetts, c. 1900, glass - Hessisches Landesmuseum Darmst", "Daderot", 0, "File:Kew_Blas_vase,_Union_Glass_Company,_Somerville,_Massachusetts,_c._1900,_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt,_Germany_-_DSC00868.jpg", "thumb/7/7e/Kew_Blas_vase%2C_Union_Glass_Company%2C_Somerville%2C_Massachusetts%2C_c._1900%2C_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt%2C_Germany_-_DSC00868.jpg/500px-Kew_Blas_vase%2C_Union_Glass_Company%2C_Somerville%2C_Massachusetts%2C_c._1900%2C_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt%2C_Germany_-_DSC00868.jpg", "", 3475, 4932, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-164601813", 5, "Block design lamp and block design and tulip design vases, amethyst glass, c. 1850 - Sandwich Glass Museum - S", "Daderot", 0, "File:Block_design_lamp_and_block_design_and_tulip_design_vases,_amethyst_glass,_c._1850_-_Sandwich_Glass_Museum_-_Sandwich,_MA_-_DSC07937.jpg", "thumb/7/7f/Block_design_lamp_and_block_design_and_tulip_design_vases%2C_amethyst_glass%2C_c._1850_-_Sandwich_Glass_Museum_-_Sandwich%2C_MA_-_DSC07937.jpg/500px-Block_design_lamp_and_block_design_and_tulip_design_vases%2C_amethyst_glass%2C_c._1850_-_Sandwich_Glass_Museum_-_Sandwich%2C_MA_-_DSC07937.jpg", "", 4930, 3403, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-157633018", 5, "Heisey glass (4220 Janice vase; Tangerine) (1932-1935)", "James St. John", 0, "File:Heisey_glass_(4220_Janice_vase;_Tangerine)_(1932-1935).jpg", "thumb/e/e7/Heisey_glass_%284220_Janice_vase%3B_Tangerine%29_%281932-1935%29.jpg/500px-Heisey_glass_%284220_Janice_vase%3B_Tangerine%29_%281932-1935%29.jpg", "", 2181, 2239, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-157632738", 5, "Heisey glass (4220 Janice vase; Cobalt) (1932-1939)", "James St. John", 0, "File:Heisey_glass_(4220_Janice_vase;_Cobalt)_(1932-1939).jpg", "thumb/1/17/Heisey_glass_%284220_Janice_vase%3B_Cobalt%29_%281932-1939%29.jpg/500px-Heisey_glass_%284220_Janice_vase%3B_Cobalt%29_%281932-1939%29.jpg", "", 2816, 2549, "#1f3f66", "#d48a4c", "#c9d4de", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-197084143", 5, "A green plant in a round glass vase sits on a book next to a coffee mug", "Bhullargraphic", 0, "File:A_green_plant_in_a_round_glass_vase_sits_on_a_book_next_to_a_coffee_mug.jpg", "thumb/e/e8/A_green_plant_in_a_round_glass_vase_sits_on_a_book_next_to_a_coffee_mug.jpg/500px-A_green_plant_in_a_round_glass_vase_sits_on_a_book_next_to_a_coffee_mug.jpg", "", 5464, 8192, "#362717", "#634826", "#8c5e38", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-153219552", 5, "Heisey glass (310 Ring Band celery vase; Custard) (1900-?) 2", "James St. John", 0, "File:Heisey_glass_(310_Ring_Band_celery_vase;_Custard)_(1900-%3F)_2.jpg", "thumb/2/26/Heisey_glass_%28310_Ring_Band_celery_vase%3B_Custard%29_%281900-%3F%29_2.jpg/500px-Heisey_glass_%28310_Ring_Band_celery_vase%3B_Custard%29_%281900-%3F%29_2.jpg", "", 2013, 2787, "#291b0d", "#797354", "#aab2a7", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-115880264", 5, "Stained Glass Design with Flowering Vase", "Creator:E. E. Q.", 0, "File:Stained_Glass_Design_with_Flowering_Vase_MET_DP879148.jpg", "thumb/f/f0/Stained_Glass_Design_with_Flowering_Vase_MET_DP879148.jpg/500px-Stained_Glass_Design_with_Flowering_Vase_MET_DP879148.jpg", "", 1749, 2314, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-148566387", 5, "Tangerine vase by Whitefrairs Glass Works, V&A London", "14GTR", 0, "File:Tangerine_vase_by_Whitefrairs_Glass_Works,_V%26A_London.jpg", "thumb/6/6f/Tangerine_vase_by_Whitefrairs_Glass_Works%2C_V%26A_London.jpg/500px-Tangerine_vase_by_Whitefrairs_Glass_Works%2C_V%26A_London.jpg", "", 2290, 3293, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-1596051", 5, "Carnival glass vase", "Dave Pape", 0, "File:Carnival_glass_vase.jpg", "thumb/8/8b/Carnival_glass_vase.jpg/500px-Carnival_glass_vase.jpg", "", 1960, 2696, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-62689864", 5, "Vase by Emile Galle, 1899, glass - Hessisches Landesmuseum Darmstadt - Darmstadt, Germany - DSC00960", "Daderot", 0, "File:Vase_by_Emile_Galle,_1899,_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt,_Germany_-_DSC00960.jpg", "thumb/2/2c/Vase_by_Emile_Galle%2C_1899%2C_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt%2C_Germany_-_DSC00960.jpg/500px-Vase_by_Emile_Galle%2C_1899%2C_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt%2C_Germany_-_DSC00960.jpg", "960", 3249, 5185, "#b16413", "#653026", "#9b380f", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-157632741", 5, "Heisey glass (Whimsey bottle vase; Cobalt) (1932-1941)", "James St. John", 0, "File:Heisey_glass_(Whimsey_bottle_vase;_Cobalt)_(1932-1941).jpg", "thumb/f/f8/Heisey_glass_%28Whimsey_bottle_vase%3B_Cobalt%29_%281932-1941%29.jpg/500px-Heisey_glass_%28Whimsey_bottle_vase%3B_Cobalt%29_%281932-1941%29.jpg", "", 1412, 2360, "#2a527a", "#182230", "#c8d6e2", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-157632731", 5, "Heisey glass (1421 Hi Lo vase; Cobalt) (1933-1937)", "James St. John", 0, "File:Heisey_glass_(1421_Hi_Lo_vase;_Cobalt)_(1933-1937).jpg", "thumb/f/f3/Heisey_glass_%281421_Hi_Lo_vase%3B_Cobalt%29_%281933-1937%29.jpg/500px-Heisey_glass_%281421_Hi_Lo_vase%3B_Cobalt%29_%281933-1937%29.jpg", "", 1544, 2454, "#2a527a", "#182230", "#c8d6e2", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-157633011", 5, "Heisey glass (Experimental swirl vase; Tangerine) (1932-1935)", "James St. John", 0, "File:Heisey_glass_(Experimental_swirl_vase;_Tangerine)_(1932-1935).jpg", "thumb/5/5d/Heisey_glass_%28Experimental_swirl_vase%3B_Tangerine%29_%281932-1935%29.jpg/500px-Heisey_glass_%28Experimental_swirl_vase%3B_Tangerine%29_%281932-1935%29.jpg", "", 2192, 2649, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-153219645", 5, "Heisey glass (1401 Empress 8\" flared vase; Sahara) (1930-1938)", "James St. John", 0, "File:Heisey_glass_(1401_Empress_8%22_flared_vase;_Sahara)_(1930-1938).jpg", "thumb/7/7a/Heisey_glass_%281401_Empress_8%22_flared_vase%3B_Sahara%29_%281930-1938%29.jpg/500px-Heisey_glass_%281401_Empress_8%22_flared_vase%3B_Sahara%29_%281930-1938%29.jpg", "", 2145, 2854, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-62687100", 5, "Vase, Emile Galle, c. 1900, glass - Hessisches Landesmuseum Darmstadt - Darmstadt, Germany - DSC00918", "Daderot", 0, "File:Vase,_Emile_Galle,_c._1900,_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt,_Germany_-_DSC00918.jpg", "thumb/3/37/Vase%2C_Emile_Galle%2C_c._1900%2C_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt%2C_Germany_-_DSC00918.jpg/500px-Vase%2C_Emile_Galle%2C_c._1900%2C_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt%2C_Germany_-_DSC00918.jpg", "", 3628, 5332, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-129258168", 5, "Braun Armbanduhr BN0281", "Stefan Oemisch", 0, "File:Braun_Armbanduhr_BN0281.jpg", "thumb/e/e4/Braun_Armbanduhr_BN0281.jpg/500px-Braun_Armbanduhr_BN0281.jpg", "", 2003, 2002, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-58714453", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_ADA4848.jpg", "thumb/2/24/Vase_MET_ADA4848.jpg/500px-Vase_MET_ADA4848.jpg", "2/24/Vase_MET_ADA4848.jpg", 1004, 1468, "#8e733d", "#6b6455", "#584026", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714461", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_34405.jpg", "thumb/7/70/Vase_MET_34405.jpg/500px-Vase_MET_34405.jpg", "", 1600, 2325, "#cbcbcb", "#b0b0b0", "#3c3c3c", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-37553126", 5, "Braun LE1 Speaker", "René Spitz", 0, "File:Braun_LE1_Speaker.jpg", "thumb/b/b3/Braun_LE1_Speaker.jpg/500px-Braun_LE1_Speaker.jpg", "b/b3/Braun_LE1_Speaker.jpg", 1024, 682, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-48013", 5, "Black Raku tea bowl Amadera", "Chris 73", 0, "File:Black_Raku_tea_bowl_Amadera.jpg", "thumb/a/ab/Black_Raku_tea_bowl_Amadera.jpg/500px-Black_Raku_tea_bowl_Amadera.jpg", "a/ab/Black_Raku_tea_bowl_Amadera.jpg", 660, 707, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-53533269", 5, "Braun KM 3 Küchenmaschine mit Rührschüssel -5435", "Elke Wetzig", 0, "File:Braun_KM_3_K%C3%BCchenmaschine_mit_R%C3%BChrsch%C3%BCssel_-5435.jpg", "thumb/f/f0/Braun_KM_3_K%C3%BCchenmaschine_mit_R%C3%BChrsch%C3%BCssel_-5435.jpg/500px-Braun_KM_3_K%C3%BCchenmaschine_mit_R%C3%BChrsch%C3%BCssel_-5435.jpg", "", 3211, 2141, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-4777254", 5, "Braun-Sk61", "Konrad Conrad", 0, "File:Braun-Sk61.jpg", "thumb/0/04/Braun-Sk61.jpg/500px-Braun-Sk61.jpg", "0/04/Braun-Sk61.jpg", 845, 746, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-32442820", 5, "Braun T1000CD Closeup", "Nite_Owl", 0, "File:Braun_T1000CD_Closeup.jpg", "thumb/5/53/Braun_T1000CD_Closeup.jpg/500px-Braun_T1000CD_Closeup.jpg", "", 1600, 1200, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-130036238", 5, "Braun FP30 1973 (6099161640-crop)", "Jennifer Balaco", 0, "File:Braun_FP30_1973_(6099161640-crop).jpg", "thumb/b/b8/Braun_FP30_1973_%286099161640-crop%29.jpg/500px-Braun_FP30_1973_%286099161640-crop%29.jpg", "b/b8/Braun_FP30_1973_%286099161640-crop%29.jpg", 995, 733, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-89107165", 5, "Aichi Prefectural Ceramic Museum 2018 (106)", "Gryffindor", 0, "File:Aichi_Prefectural_Ceramic_Museum_2018_(106).jpg", "thumb/3/3e/Aichi_Prefectural_Ceramic_Museum_2018_%28106%29.jpg/500px-Aichi_Prefectural_Ceramic_Museum_2018_%28106%29.jpg", "3/3e/Aichi_Prefectural_Ceramic_Museum_2018_%28106%29.jpg", 1054, 1054, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-67899472", 5, "Braun-multipress hg", "Hannes Grobe", 0, "File:Braun-multipress_hg.jpg", "thumb/c/cd/Braun-multipress_hg.jpg/500px-Braun-multipress_hg.jpg", "", 3686, 4184, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-27335559", 5, "Cauliflower Teapot with Cover LACMA M.82.206.7a-b", "Attributed to Thomas Whieldon (England, Staffordshire, 1719-1795)", 0, "File:Cauliflower_Teapot_with_Cover_LACMA_M.82.206.7a-b.jpg", "thumb/3/33/Cauliflower_Teapot_with_Cover_LACMA_M.82.206.7a-b.jpg/500px-Cauliflower_Teapot_with_Cover_LACMA_M.82.206.7a-b.jpg", "", 2100, 1715, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-19685301", 5, "Braun ABW30 (schwarz)", "Phrontis", 0, "File:Braun_ABW30_(schwarz).jpg", "thumb/b/b7/Braun_ABW30_%28schwarz%29.jpg/500px-Braun_ABW30_%28schwarz%29.jpg", "b/b7/Braun_ABW30_%28schwarz%29.jpg", 800, 797, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-104112", 5, "Braun HF 1", "Oliver Kurmis", 0, "File:Braun_HF_1.jpg", "thumb/e/ee/Braun_HF_1.jpg/500px-Braun_HF_1.jpg", "e/ee/Braun_HF_1.jpg", 916, 1200, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-57097153", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_DT190.jpg", "thumb/d/df/Vase_MET_DT190.jpg/500px-Vase_MET_DT190.jpg", "", 2978, 3722, "#6d6d59", "#dddddd", "#49493b", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-10630882", 5, "Tea Bowl with \"Oil-Spot\" Decoration", "Claire H.", 0, "File:Tea_Bowl_with_%22Oil-Spot%22_Decoration.jpg", "thumb/c/cf/Tea_Bowl_with_%22Oil-Spot%22_Decoration.jpg/500px-Tea_Bowl_with_%22Oil-Spot%22_Decoration.jpg", "c/cf/Tea_Bowl_with_%22Oil-Spot%22_Decoration.jpg", 1200, 1600, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-42230387", 5, "Raku ware tea bowl plum blossom Edo period", "Gryffindor", 0, "File:Raku_ware_tea_bowl_plum_blossom_Edo_period.JPG", "thumb/a/ac/Raku_ware_tea_bowl_plum_blossom_Edo_period.JPG/500px-Raku_ware_tea_bowl_plum_blossom_Edo_period.JPG", "", 1836, 1377, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-58714456", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_34607.jpg", "thumb/c/c0/Vase_MET_34607.jpg/500px-Vase_MET_34607.jpg", "", 1705, 2340, "#262626", "#c5c5c5", "#696969", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-16260330", 5, "Braun T 52 radio", "Kaldari", 0, "File:Braun_T_52_radio.jpg", "thumb/4/45/Braun_T_52_radio.jpg/500px-Braun_T_52_radio.jpg", "", 1500, 1000, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893053", 5, "Cassette recorder, Dieter Rams", "Jennifer Balaco", 0, "File:Cassette_recorder,_Dieter_Rams_(6098613465).jpg", "thumb/8/84/Cassette_recorder%2C_Dieter_Rams_%286098613465%29.jpg/500px-Cassette_recorder%2C_Dieter_Rams_%286098613465%29.jpg", "8/84/Cassette_recorder%2C_Dieter_Rams_%286098613465%29.jpg", 1280, 960, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893052", 5, "Turntable, Dieter Rams", "Jennifer Balaco", 0, "File:Turntable,_Dieter_Rams_(6099161448).jpg", "thumb/7/79/Turntable%2C_Dieter_Rams_%286099161448%29.jpg/500px-Turntable%2C_Dieter_Rams_%286099161448%29.jpg", "7/79/Turntable%2C_Dieter_Rams_%286099161448%29.jpg", 1280, 960, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893026", 5, "Braun portable radios and turntable at the SFMOMA", "Jennifer Balaco", 0, "File:Braun_portable_radios_and_turntable_at_the_SFMOMA_(6098612783).jpg", "thumb/a/a5/Braun_portable_radios_and_turntable_at_the_SFMOMA_%286098612783%29.jpg/500px-Braun_portable_radios_and_turntable_at_the_SFMOMA_%286098612783%29.jpg", "a/a5/Braun_portable_radios_and_turntable_at_the_SFMOMA_%286098612783%29.jpg", 960, 1280, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893045", 5, "Lights, camera", "Jennifer Balaco", 0, "File:Lights,_camera_(6098613321).jpg", "thumb/0/09/Lights%2C_camera_%286098613321%29.jpg/500px-Lights%2C_camera_%286098613321%29.jpg", "0/09/Lights%2C_camera_%286098613321%29.jpg", 1280, 960, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-34912465", 5, "Tea Bowl", "boblloydb", 0, "File:Tea_Bowl_(3277211417).jpg", "thumb/d/d9/Tea_Bowl_%283277211417%29.jpg/500px-Tea_Bowl_%283277211417%29.jpg", "d/d9/Tea_Bowl_%283277211417%29.jpg", 1024, 683, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-81893032", 5, "Braun TG 1000 tape recorder at the SFMOMA", "Jennifer Balaco", 0, "File:Braun_TG_1000_tape_recorder_at_the_SFMOMA_(6099160894).jpg", "thumb/d/d6/Braun_TG_1000_tape_recorder_at_the_SFMOMA_%286099160894%29.jpg/500px-Braun_TG_1000_tape_recorder_at_the_SFMOMA_%286099160894%29.jpg", "d/d6/Braun_TG_1000_tape_recorder_at_the_SFMOMA_%286099160894%29.jpg", 1280, 960, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-27254906", 5, "Tea Bowl and Saucer LACMA M.81.257.8a-b", "Wikimedia Commons", 0, "File:Tea_Bowl_and_Saucer_LACMA_M.81.257.8a-b.jpg", "thumb/3/3b/Tea_Bowl_and_Saucer_LACMA_M.81.257.8a-b.jpg/500px-Tea_Bowl_and_Saucer_LACMA_M.81.257.8a-b.jpg", "", 2100, 1280, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-9401276", 5, "Braun T580 resized", "Phrontis", 0, "File:Braun_T580_resized.jpg", "thumb/f/f4/Braun_T580_resized.jpg/500px-Braun_T580_resized.jpg", "f/f4/Braun_T580_resized.jpg", 800, 499, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-58714576", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_ADA2821.jpg", "thumb/0/09/Vase_MET_ADA2821.jpg/500px-Vase_MET_ADA2821.jpg", "", 1912, 2445, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714705", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_DP131460.jpg", "thumb/e/e1/Vase_MET_DP131460.jpg/500px-Vase_MET_DP131460.jpg", "", 3791, 3792, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714712", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_DP116225.jpg", "thumb/5/52/Vase_MET_DP116225.jpg/500px-Vase_MET_DP116225.jpg", "", 3760, 3984, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714371", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_DT219283.jpg", "thumb/e/e2/Vase_MET_DT219283.jpg/500px-Vase_MET_DT219283.jpg", "", 2978, 3722, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714474", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_ADA2814.jpg", "thumb/a/a3/Vase_MET_ADA2814.jpg/500px-Vase_MET_ADA2814.jpg", "", 1937, 2445, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714394", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_ADA2803.jpg", "thumb/e/e1/Vase_MET_ADA2803.jpg/500px-Vase_MET_ADA2803.jpg", "", 1937, 2431, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714452", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_ADA2801.jpg", "thumb/d/df/Vase_MET_ADA2801.jpg/500px-Vase_MET_ADA2801.jpg", "", 1937, 2445, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714594", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_DP207899.jpg", "thumb/b/b8/Vase_MET_DP207899.jpg/500px-Vase_MET_DP207899.jpg", "", 2882, 3842, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58665222", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_ADA4845.jpg", "thumb/f/f1/Vase_MET_ADA4845.jpg/500px-Vase_MET_ADA4845.jpg", "", 1492, 1004, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58741714", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios / Tiffany Studios", 0, "File:Vase_MET_ADA3340.jpg", "thumb/0/0e/Vase_MET_ADA3340.jpg/500px-Vase_MET_ADA3340.jpg", "", 1840, 2332, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714376", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_ADA2805.jpg", "thumb/3/34/Vase_MET_ADA2805.jpg/500px-Vase_MET_ADA2805.jpg", "", 1937, 2445, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-57097529", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_DT4507.jpg", "thumb/7/70/Vase_MET_DT4507.jpg/500px-Vase_MET_DT4507.jpg", "", 2978, 3722, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714603", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_DP116224.jpg", "thumb/d/d5/Vase_MET_DP116224.jpg/500px-Vase_MET_DP116224.jpg", "", 3961, 4000, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714592", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_ADA4861.jpg", "thumb/7/78/Vase_MET_ADA4861.jpg/500px-Vase_MET_ADA4861.jpg", "7/78/Vase_MET_ADA4861.jpg", 996, 1396, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-120913903", 5, "Porcelain guinomi 0117 - DPLA - 87b47a62e1776f649e964955befd78c3", "Wikimedia Commons", 0, "File:Porcelain_guinomi_0117_-_DPLA_-_87b47a62e1776f649e964955befd78c3.jpg", "thumb/1/1f/Porcelain_guinomi_0117_-_DPLA_-_87b47a62e1776f649e964955befd78c3.jpg/500px-Porcelain_guinomi_0117_-_DPLA_-_87b47a62e1776f649e964955befd78c3.jpg", "1/1f/Porcelain_guinomi_0117_-_DPLA_-_87b47a62e1776f649e964955befd78c3.jpg", 683, 1024, "#cfd7de", "#243447", "#7c8e9e", "objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-683998", 5, "MidwinterMexicana", "No machine-readable author provided. CLW assumed (based on copyright claims).", 0, "File:MidwinterMexicana.JPG", "thumb/2/2b/MidwinterMexicana.JPG/500px-MidwinterMexicana.JPG", "", 1924, 1611, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-9409146", 5, "Tonarmwaage-Rams-01", "braundw20 w/d/h", 0, "File:Tonarmwaage-Rams-01.jpg", "thumb/e/ee/Tonarmwaage-Rams-01.jpg/500px-Tonarmwaage-Rams-01.jpg", "e/ee/Tonarmwaage-Rams-01.jpg", 600, 800, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-65491953", 5, "Plate (AM 1995.65.3-1)", "Arthur J Wilkinson (Ltd); Clarice Cliff; Laura Knight", 0, "File:Plate_(AM_1995.65.3-1).jpg", "thumb/3/31/Plate_%28AM_1995.65.3-1%29.jpg/500px-Plate_%28AM_1995.65.3-1%29.jpg", "", 1876, 1812, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-1371159", 5, "Reinhold-weiss2", "No machine-readable author provided. Christos Vittoratos assumed (based on copyr", 0, "File:Reinhold-weiss2.JPG", "thumb/9/98/Reinhold-weiss2.JPG/500px-Reinhold-weiss2.JPG", "", 2592, 1944, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-28598842", 5, "Electropolis Mulhouse 229", "Arnaud 25", 0, "File:Electropolis_Mulhouse_229.JPG", "thumb/9/90/Electropolis_Mulhouse_229.JPG/500px-Electropolis_Mulhouse_229.JPG", "", 1600, 1200, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-102429857", 5, "Electropolis Mulhouse 229 (cropped) Continental Edison TV", "Arnaud 25", 0, "File:Electropolis_Mulhouse_229_(cropped)_Continental_Edison_TV.JPG", "thumb/4/40/Electropolis_Mulhouse_229_%28cropped%29_Continental_Edison_TV.JPG/500px-Electropolis_Mulhouse_229_%28cropped%29_Continental_Edison_TV.JPG", "4/40/Electropolis_Mulhouse_229_%28cropped%29_Continental_Edison_TV.JPG", 680, 797, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-89415488", 5, "002 2020 04 21 Uhren fuer den Innenbereich", "Friedrich Haag", 0, "File:002_2020_04_21_Uhren_fuer_den_Innenbereich.jpg", "thumb/3/37/002_2020_04_21_Uhren_fuer_den_Innenbereich.jpg/500px-002_2020_04_21_Uhren_fuer_den_Innenbereich.jpg", "", 2143, 2333, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-65491978", 5, "Plate (AM 1995.65.3-4)", "Arthur J Wilkinson (Ltd); Clarice Cliff; Laura Knight", 0, "File:Plate_(AM_1995.65.3-4).jpg", "thumb/f/f4/Plate_%28AM_1995.65.3-4%29.jpg/500px-Plate_%28AM_1995.65.3-4%29.jpg", "", 2592, 1944, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-58714490", 5, "Vase", "Louis Comfort Tiffany / Tiffany Studios", 0, "File:Vase_MET_ADA2817.jpg", "thumb/0/0e/Vase_MET_ADA2817.jpg/500px-Vase_MET_ADA2817.jpg", "", 1508, 2445, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-81893029", 5, "Coffee grinder or phone booth", "Jennifer Balaco", 0, "File:Coffee_grinder_or_phone_booth_(6098612901).jpg", "thumb/6/6e/Coffee_grinder_or_phone_booth_%286098612901%29.jpg/500px-Coffee_grinder_or_phone_booth_%286098612901%29.jpg", "6/6e/Coffee_grinder_or_phone_booth_%286098612901%29.jpg", 960, 1280, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893049", 5, "Station finder", "Jennifer Balaco", 0, "File:Station_finder_(6098613375).jpg", "thumb/b/ba/Station_finder_%286098613375%29.jpg/500px-Station_finder_%286098613375%29.jpg", "b/ba/Station_finder_%286098613375%29.jpg", 1280, 960, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893060", 5, "One step forward", "Jennifer Balaco", 0, "File:One_step_forward_(6099161622).jpg", "thumb/0/04/One_step_forward_%286099161622%29.jpg/500px-One_step_forward_%286099161622%29.jpg", "0/04/One_step_forward_%286099161622%29.jpg", 960, 1280, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893036", 5, "Beautiful beaters", "Jennifer Balaco", 0, "File:Beautiful_beaters_(6098613233).jpg", "thumb/b/b6/Beautiful_beaters_%286098613233%29.jpg/500px-Beautiful_beaters_%286098613233%29.jpg", "b/b6/Beautiful_beaters_%286098613233%29.jpg", 960, 1280, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893025", 5, "Design innovation", "Jennifer Balaco", 0, "File:Design_innovation_(6099160776).jpg", "thumb/2/25/Design_innovation_%286099160776%29.jpg/500px-Design_innovation_%286099160776%29.jpg", "2/25/Design_innovation_%286099160776%29.jpg", 1280, 960, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893054", 5, "Coffee grinders", "Jennifer Balaco", 0, "File:Coffee_grinders_(6098613485).jpg", "thumb/f/f5/Coffee_grinders_%286098613485%29.jpg/500px-Coffee_grinders_%286098613485%29.jpg", "f/f5/Coffee_grinders_%286098613485%29.jpg", 960, 1280, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893038", 5, "Incognito hair drying", "Jennifer Balaco", 0, "File:Incognito_hair_drying_(6098613193).jpg", "thumb/a/a5/Incognito_hair_drying_%286098613193%29.jpg/500px-Incognito_hair_drying_%286098613193%29.jpg", "a/a5/Incognito_hair_drying_%286098613193%29.jpg", 1280, 960, "#7d7a74", "#2a2927", "#dfdcd4", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893062", 5, "Capturing moments", "Jennifer Balaco", 0, "File:Capturing_moments_(6099161666).jpg", "thumb/b/be/Capturing_moments_%286099161666%29.jpg/500px-Capturing_moments_%286099161666%29.jpg", "b/be/Capturing_moments_%286099161666%29.jpg", 1200, 900, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-33681641", 5, "Taking the ceramics of Mungyeong to the world", "Korea.net / Korean Culture and Information Service", 0, "File:Taking_the_ceramics_of_Mungyeong_to_the_world_(4307882427).jpg", "e/e4/Taking_the_ceramics_of_Mungyeong_to_the_world_%284307882427%29.jpg", "", 500, 506, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-81893047", 5, "Making coffee", "Jennifer Balaco", 0, "File:Making_coffee_(6098613359).jpg", "thumb/d/d1/Making_coffee_%286098613359%29.jpg/500px-Making_coffee_%286098613359%29.jpg", "d/d1/Making_coffee_%286098613359%29.jpg", 960, 1280, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893042", 5, "Juice, please", "Jennifer Balaco", 0, "File:Juice,_please_(6099161276).jpg", "thumb/9/95/Juice%2C_please_%286099161276%29.jpg/500px-Juice%2C_please_%286099161276%29.jpg", "9/95/Juice%2C_please_%286099161276%29.jpg", 1280, 960, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893046", 5, "Grinding", "Jennifer Balaco", 0, "File:Grinding_(6098613337).jpg", "thumb/5/51/Grinding_%286098613337%29.jpg/500px-Grinding_%286098613337%29.jpg", "5/51/Grinding_%286098613337%29.jpg", 960, 1280, "#b57c4a", "#342a22", "#e4d9c8", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893023", 5, "Projector", "Jennifer Balaco", 0, "File:Projector_(6098612817).jpg", "thumb/e/e7/Projector_%286098612817%29.jpg/500px-Projector_%286098612817%29.jpg", "e/e7/Projector_%286098612817%29.jpg", 1280, 960, "#9c5036", "#2c5f5a", "#d9cec0", "objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-168353142", 6, "Fog filled Forest", "Adesolive", 0, "File:Fog_filled_Forest.jpg", "thumb/4/43/Fog_filled_Forest.jpg/500px-Fog_filled_Forest.jpg", "", 5208, 3476, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-157364238", 6, "A sand dune in the Maranjab Desert, located in the middle of the Kavir National Park IRAN 04", "Mostafameraji", 0, "File:A_sand_dune_in_the_Maranjab_Desert,_located_in_the_middle_of_the_Kavir_National_Park_IRAN_04.jpg", "thumb/1/18/A_sand_dune_in_the_Maranjab_Desert%2C_located_in_the_middle_of_the_Kavir_National_Park_IRAN_04.jpg/500px-A_sand_dune_in_the_Maranjab_Desert%2C_located_in_the_middle_of_the_Kavir_National_Park_IRAN_04.jpg", "", 6960, 4640, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-145722477", 6, "Mist over Reykjanestá", "Simaron", 0, "File:Mist_over_Reykjanest%C3%A1.jpg", "thumb/9/94/Mist_over_Reykjanest%C3%A1.jpg/500px-Mist_over_Reykjanest%C3%A1.jpg", "", 5267, 3944, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,iceland"],
  ["disc-wm-107571964", 6, "Sand dunes 2, Libyan Desert, Dakhla Oasis, Egypt", "Vyacheslav Argenberg", 0, "File:Sand_dunes_2,_Libyan_Desert,_Dakhla_Oasis,_Egypt.jpg", "thumb/3/30/Sand_dunes_2%2C_Libyan_Desert%2C_Dakhla_Oasis%2C_Egypt.jpg/500px-Sand_dunes_2%2C_Libyan_Desert%2C_Dakhla_Oasis%2C_Egypt.jpg", "", 2048, 3072, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-58725416", 6, "7 Springs Resort alpine slide - panoramio", "Ron Shawley", 0, "File:7_Springs_Resort_alpine_slide_-_panoramio.jpg", "thumb/5/57/7_Springs_Resort_alpine_slide_-_panoramio.jpg/500px-7_Springs_Resort_alpine_slide_-_panoramio.jpg", "", 3456, 2304, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-81384106", 6, "Lone tree in front of Dune 45 Sossusvlei Namibia", "Axel Tschentscher", 0, "File:Lone_tree_in_front_of_Dune_45_Sossusvlei_Namibia.jpg", "thumb/9/97/Lone_tree_in_front_of_Dune_45_Sossusvlei_Namibia.jpg/500px-Lone_tree_in_front_of_Dune_45_Sossusvlei_Namibia.jpg", "", 5013, 3342, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-181736488", 6, "Creeping Clouds Behind Alpine Hut - Trentino-Alto Adige", "Eric Kilby", 0, "File:Creeping_Clouds_Behind_Alpine_Hut_-_Trentino-Alto_Adige.jpg", "thumb/9/9c/Creeping_Clouds_Behind_Alpine_Hut_-_Trentino-Alto_Adige.jpg/500px-Creeping_Clouds_Behind_Alpine_Hut_-_Trentino-Alto_Adige.jpg", "", 5314, 3540, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-107571963", 6, "Sand dunes, Libyan Desert, Dakhla Oasis, Egypt", "Vyacheslav Argenberg", 0, "File:Sand_dunes,_Libyan_Desert,_Dakhla_Oasis,_Egypt.jpg", "thumb/a/aa/Sand_dunes%2C_Libyan_Desert%2C_Dakhla_Oasis%2C_Egypt.jpg/500px-Sand_dunes%2C_Libyan_Desert%2C_Dakhla_Oasis%2C_Egypt.jpg", "", 3072, 2048, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-164989354", 6, "East Coastal Cliffs - Iceland", "Eric Kilby", 0, "File:East_Coastal_Cliffs_-_Iceland.jpg", "thumb/3/3a/East_Coastal_Cliffs_-_Iceland.jpg/500px-East_Coastal_Cliffs_-_Iceland.jpg", "", 7645, 5097, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,iceland"],
  ["disc-wm-71295851", 6, "Foggy Forest", "Phos4", 0, "File:Foggy_Forest_(256920249).jpeg", "thumb/0/00/Foggy_Forest_%28256920249%29.jpeg/500px-Foggy_Forest_%28256920249%29.jpeg", "", 2048, 1544, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-86543179", 6, "Dune Shadows", "John Fowler from Placitas, NM, USA", 0, "File:Dune_Shadows_(33228912228).jpg", "thumb/a/a3/Dune_Shadows_%2833228912228%29.jpg/500px-Dune_Shadows_%2833228912228%29.jpg", "", 6896, 4597, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-161427481", 6, "Snow Patches on the Dunes", "Great Sand Dunes National Park and Preserve", 0, "File:Snow_Patches_on_the_Dunes_(53407487345).jpg", "thumb/6/63/Snow_Patches_on_the_Dunes_%2853407487345%29.jpg/500px-Snow_Patches_on_the_Dunes_%2853407487345%29.jpg", "", 6000, 4000, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-110705845", 6, "Dune Shadow Patterns", "Great Sand Dunes National Park and Preserve", 0, "File:Dune_Shadow_Patterns_(51102285395).jpg", "thumb/a/a9/Dune_Shadow_Patterns_%2851102285395%29.jpg/500px-Dune_Shadow_Patterns_%2851102285395%29.jpg", "", 6000, 4000, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-160699344", 6, "A park ranger patrolling the alpine", "GlacierNPS", 0, "File:A_park_ranger_patrolling_the_alpine_(48490285662).jpg", "thumb/9/9a/A_park_ranger_patrolling_the_alpine_%2848490285662%29.jpg/500px-A_park_ranger_patrolling_the_alpine_%2848490285662%29.jpg", "", 4160, 6240, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-110708255", 6, "Dune Ridge", "Great Sand Dunes National Park and Preserve", 0, "File:Dune_Ridge_(29749190042).jpg", "thumb/c/c1/Dune_Ridge_%2829749190042%29.jpg/500px-Dune_Ridge_%2829749190042%29.jpg", "", 4608, 3456, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-137789969", 6, "Iceberg mist", "Akigka", 0, "File:Iceberg_mist.jpg", "thumb/d/dc/Iceberg_mist.jpg/500px-Iceberg_mist.jpg", "", 1665, 1000, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,iceland"],
  ["disc-wm-92000330", 6, "Sand dune shadows", "Xrzt", 0, "File:Sand_dune_shadows.jpg", "thumb/f/fe/Sand_dune_shadows.jpg/500px-Sand_dune_shadows.jpg", "", 4928, 2772, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-146704509", 6, "Rhein Valley under a Sea of Fog", "Christoph Strässler", 0, "File:Rhein_Valley_under_a_Sea_of_Fog.jpg", "thumb/8/8c/Rhein_Valley_under_a_Sea_of_Fog.jpg/500px-Rhein_Valley_under_a_Sea_of_Fog.jpg", "", 6000, 3375, "#2a527a", "#182230", "#c8d6e2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-133438346", 6, "DESERT MINIMALISM", "Hesham Farouk Ragab", 0, "File:DESERT_MINIMALISM.jpg", "thumb/d/dc/DESERT_MINIMALISM.jpg/500px-DESERT_MINIMALISM.jpg", "", 6000, 3375, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,desert"],
  ["disc-wm-71345290", 6, "Carbonate Mountain At Great Sand Dunes Nat L Park", "Eric Johnson", 0, "File:Carbonate_Mountain_At_Great_Sand_Dunes_Nat_L_Park_(237647347).jpeg", "thumb/e/e3/Carbonate_Mountain_At_Great_Sand_Dunes_Nat_L_Park_%28237647347%29.jpeg/500px-Carbonate_Mountain_At_Great_Sand_Dunes_Nat_L_Park_%28237647347%29.jpeg", "", 2048, 1024, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-51330820", 6, "Gold Cottonwoods, Dune Shadows, and Cleveland Peak", "Great Sand Dunes National Park and Preserve", 0, "File:Gold_Cottonwoods,_Dune_Shadows,_and_Cleveland_Peak_(22549599035).jpg", "thumb/6/61/Gold_Cottonwoods%2C_Dune_Shadows%2C_and_Cleveland_Peak_%2822549599035%29.jpg/500px-Gold_Cottonwoods%2C_Dune_Shadows%2C_and_Cleveland_Peak_%2822549599035%29.jpg", "", 4608, 2940, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-43016509", 6, "Flora Parisiensis (Plate 41)", "Bulliard, Pierre", 0, "File:Flora_Parisiensis_(Plate_41)_(6056024026).jpg", "thumb/f/f1/Flora_Parisiensis_%28Plate_41%29_%286056024026%29.jpg/500px-Flora_Parisiensis_%28Plate_41%29_%286056024026%29.jpg", "", 1597, 2979, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-73691554", 6, "Skis On Mountain Top", "Nigel Miller", 0, "File:Skis_On_Mountain_Top_(153580185).jpeg", "thumb/3/3d/Skis_On_Mountain_Top_%28153580185%29.jpeg/500px-Skis_On_Mountain_Top_%28153580185%29.jpeg", "", 2048, 1158, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-196329355", 6, "Aerosols Across Italy (MODIS 2025-10-09)", "MODIS Land Rapid Response Team, NASA GSFC", 0, "File:Aerosols_Across_Italy_(MODIS_2025-10-09).jpg", "thumb/2/23/Aerosols_Across_Italy_%28MODIS_2025-10-09%29.jpg/500px-Aerosols_Across_Italy_%28MODIS_2025-10-09%29.jpg", "", 2971, 2486, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-17101535", 6, "Hochnebel 0819h", "Mukitil", 0, "File:Hochnebel_0819h.jpg", "thumb/2/21/Hochnebel_0819h.jpg/500px-Hochnebel_0819h.jpg", "", 3072, 2048, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-94658963", 6, "Dornbirn-Karren-clouds-Breiterberg-04ASD", "Asurnipal", 0, "File:Dornbirn-Karren-clouds-Breiterberg-04ASD.jpg", "thumb/b/b2/Dornbirn-Karren-clouds-Breiterberg-04ASD.jpg/500px-Dornbirn-Karren-clouds-Breiterberg-04ASD.jpg", "", 3429, 2856, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-17101536", 6, "Hochnebel 0921h", "Mukitil", 0, "File:Hochnebel_0921h.jpg", "thumb/3/3a/Hochnebel_0921h.jpg/500px-Hochnebel_0921h.jpg", "", 3072, 2048, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-17101534", 6, "Hochnebel 0745h", "Mukitil", 0, "File:Hochnebel_0745h.jpg", "thumb/e/e8/Hochnebel_0745h.jpg/500px-Hochnebel_0745h.jpg", "", 3072, 2048, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-93362135", 6, "Schieferstein Sunrise - Flickr - Theo Crazzolara", "Theo Crazzolara", 0, "File:Schieferstein_Sunrise_-_Flickr_-_Theo_Crazzolara.jpg", "thumb/6/63/Schieferstein_Sunrise_-_Flickr_-_Theo_Crazzolara.jpg/500px-Schieferstein_Sunrise_-_Flickr_-_Theo_Crazzolara.jpg", "", 6000, 4000, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-20106916", 6, "Low Clouds over Central Europe - NASA Earth Observatory", "NASA's Earth Observatory", 0, "File:Low_Clouds_over_Central_Europe_-_NASA_Earth_Observatory.jpg", "thumb/0/03/Low_Clouds_over_Central_Europe_-_NASA_Earth_Observatory.jpg/500px-Low_Clouds_over_Central_Europe_-_NASA_Earth_Observatory.jpg", "0/03/Low_Clouds_over_Central_Europe_-_NASA_Earth_Observatory.jpg", 720, 480, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-20031684", 6, "Waves sand shadows", "Efotosadis", 0, "File:Waves_sand_shadows.JPG", "thumb/d/d5/Waves_sand_shadows.JPG/500px-Waves_sand_shadows.JPG", "", 1417, 943, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-17101538", 6, "Hochnebel 0824h", "Mukitil", 0, "File:Hochnebel_0824h.jpg", "thumb/e/e7/Hochnebel_0824h.jpg/500px-Hochnebel_0824h.jpg", "", 3072, 2048, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-111475867", 6, "Coral Pink Sand Dunes 1989 18", "LBM1948", 0, "File:Coral_Pink_Sand_Dunes_1989_18.jpg", "thumb/3/3a/Coral_Pink_Sand_Dunes_1989_18.jpg/500px-Coral_Pink_Sand_Dunes_1989_18.jpg", "3/3a/Coral_Pink_Sand_Dunes_1989_18.jpg", 677, 1034, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-111475868", 6, "Coral Pink Sand Dunes 1989 19", "LBM1948", 0, "File:Coral_Pink_Sand_Dunes_1989_19.jpg", "thumb/2/21/Coral_Pink_Sand_Dunes_1989_19.jpg/500px-Coral_Pink_Sand_Dunes_1989_19.jpg", "2/21/Coral_Pink_Sand_Dunes_1989_19.jpg", 893, 627, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-73482767", 6, "Botany of Antarctica-PL020-0045", "Walter Hood Fitch", 0, "File:Botany_of_Antarctica-PL020-0045.jpg", "thumb/f/f3/Botany_of_Antarctica-PL020-0045.jpg/500px-Botany_of_Antarctica-PL020-0045.jpg", "", 2700, 3675, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-2207219", 6, "Oberfallenberg 11", "böhringer friedrich", 0, "File:Oberfallenberg_11.jpg", "thumb/4/45/Oberfallenberg_11.jpg/500px-Oberfallenberg_11.jpg", "", 3008, 2000, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-203775426", 6, "Shadowed sand dunes in the evening, Morocco, 2017", "Middle East Minorities", 0, "File:Shadowed_sand_dunes_in_the_evening,_Morocco,_2017.jpg", "thumb/c/c6/Shadowed_sand_dunes_in_the_evening%2C_Morocco%2C_2017.jpg/500px-Shadowed_sand_dunes_in_the_evening%2C_Morocco%2C_2017.jpg", "", 4193, 3145, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-17101540", 6, "Hochnebel 1155h", "Mukitil", 0, "File:Hochnebel_1155h.jpg", "thumb/7/7f/Hochnebel_1155h.jpg/500px-Hochnebel_1155h.jpg", "", 3072, 2048, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-86236108", 6, "Glecksteinhütte front 20200121", "Daniel Kraft", 0, "File:Glecksteinh%C3%BCtte_front_20200121.jpg", "thumb/b/be/Glecksteinh%C3%BCtte_front_20200121.jpg/500px-Glecksteinh%C3%BCtte_front_20200121.jpg", "", 2961, 4261, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-73482768", 6, "Leptinella plumosa-Botany of Antarctica-PL020-0045", "Walter Hood Fitch", 0, "File:Leptinella_plumosa-Botany_of_Antarctica-PL020-0045.jpg", "thumb/a/a7/Leptinella_plumosa-Botany_of_Antarctica-PL020-0045.jpg/500px-Leptinella_plumosa-Botany_of_Antarctica-PL020-0045.jpg", "", 2378, 2788, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-2310146", 6, "Oberfallenberg 11a", "böhringer friedrich", 0, "File:Oberfallenberg_11a.JPG", "thumb/a/a4/Oberfallenberg_11a.JPG/500px-Oberfallenberg_11a.JPG", "", 2825, 1956, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-94658961", 6, "Dornbirn-Karren-clouds-01ASD", "Asurnipal", 0, "File:Dornbirn-Karren-clouds-01ASD.jpg", "thumb/2/2d/Dornbirn-Karren-clouds-01ASD.jpg/500px-Dornbirn-Karren-clouds-01ASD.jpg", "", 4032, 3024, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-55160254", 6, "PIA12289 - The Changing Dunes of Wirtz Crater", "NASA/JPL-Caltech/Univ. of Arizona", 0, "File:PIA12289_-_The_Changing_Dunes_of_Wirtz_Crater.jpg", "thumb/b/bb/PIA12289_-_The_Changing_Dunes_of_Wirtz_Crater.jpg/500px-PIA12289_-_The_Changing_Dunes_of_Wirtz_Crater.jpg", "", 4500, 3000, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-32114576", 6, "Death Valley sand dunes", "Speednat", 0, "File:Death_Valley_sand_dunes.JPG", "thumb/1/18/Death_Valley_sand_dunes.JPG/500px-Death_Valley_sand_dunes.JPG", "", 4608, 3072, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-43805390", 6, "Bergtocht van Vens naar Bettex in Valle d'Aosta (Italië). Bomen en alpenflora langs bergpad in dichte mist 01", "Dominicus Johannes Bergsma", 0, "File:Bergtocht_van_Vens_naar_Bettex_in_Valle_d%27Aosta_(Itali%C3%AB)._Bomen_en_alpenflora_langs_bergpad_in_dichte_mist_01.jpg", "thumb/2/2e/Bergtocht_van_Vens_naar_Bettex_in_Valle_d%27Aosta_%28Itali%C3%AB%29._Bomen_en_alpenflora_langs_bergpad_in_dichte_mist_01.jpg/500px-Bergtocht_van_Vens_naar_Bettex_in_Valle_d%27Aosta_%28Itali%C3%AB%29._Bomen_en_alpenflora_langs_bergpad_in_dichte_mist_01.jpg", "", 5184, 2740, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-194131267", 6, "Eupomatia laurina. (IA dr eupomatia-laurina-10745037)", "Flinders, Matthew, 1774-1814 Bauer, Ferdinand, 1760-1826", 0, "File:Eupomatia_laurina._(IA_dr_eupomatia-laurina-10745037).jpg", "thumb/d/df/Eupomatia_laurina._%28IA_dr_eupomatia-laurina-10745037%29.jpg/500px-Eupomatia_laurina._%28IA_dr_eupomatia-laurina-10745037%29.jpg", "", 12192, 17388, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-110707426", 6, "Frost on Cottonwood Trees", "Great Sand Dunes National Park and Preserve", 0, "File:Frost_on_Cottonwood_Trees_(46952392721).jpg", "thumb/9/93/Frost_on_Cottonwood_Trees_%2846952392721%29.jpg/500px-Frost_on_Cottonwood_Trees_%2846952392721%29.jpg", "", 4608, 3456, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-51330690", 6, "Sun and Shadow Patterns on Dunes", "Great Sand Dunes National Park and Preserve", 0, "File:Sun_and_Shadow_Patterns_on_Dunes_(28471118064).jpg", "thumb/7/74/Sun_and_Shadow_Patterns_on_Dunes_%2828471118064%29.jpg/500px-Sun_and_Shadow_Patterns_on_Dunes_%2828471118064%29.jpg", "", 3872, 2592, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-130784846", 6, "Oregon Sand Dunes", "Sheila Sund from Salem, United States", 0, "File:Oregon_Sand_Dunes_(8268534836).jpg", "thumb/d/d5/Oregon_Sand_Dunes_%288268534836%29.jpg/500px-Oregon_Sand_Dunes_%288268534836%29.jpg", "", 2048, 1536, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-42090462", 6, "Uncompahgre Wilderness", "Bureau of Land Management", 0, "File:Uncompahgre_Wilderness_(9503460696).jpg", "thumb/b/bf/Uncompahgre_Wilderness_%289503460696%29.jpg/500px-Uncompahgre_Wilderness_%289503460696%29.jpg", "", 5616, 3744, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-71849696", 6, "Soda Springs", "Nick Beel", 0, "File:Soda_Springs_(185532947).jpeg", "thumb/e/e3/Soda_Springs_%28185532947%29.jpeg/500px-Soda_Springs_%28185532947%29.jpeg", "", 1365, 2048, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-40574169", 6, "Sand dunes in Great Sand Dunes National Park", "Zach Dischner", 0, "File:Sand_dunes_in_Great_Sand_Dunes_National_Park_(5806631118).jpg", "thumb/d/db/Sand_dunes_in_Great_Sand_Dunes_National_Park_%285806631118%29.jpg/500px-Sand_dunes_in_Great_Sand_Dunes_National_Park_%285806631118%29.jpg", "", 5175, 3434, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-9261820", 6, "Marram shadows - geograph.org.uk - 153486", "Dave Dunford", 0, "File:Marram_shadows_-_geograph.org.uk_-_153486.jpg", "thumb/1/16/Marram_shadows_-_geograph.org.uk_-_153486.jpg/500px-Marram_shadows_-_geograph.org.uk_-_153486.jpg", "1/16/Marram_shadows_-_geograph.org.uk_-_153486.jpg", 640, 480, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-130189087", 6, "Snowy Dunes and Mount Herard", "Great Sand Dunes National Park and Preserve", 0, "File:Snowy_Dunes_and_Mount_Herard_(52745765012).jpg", "thumb/e/e3/Snowy_Dunes_and_Mount_Herard_%2852745765012%29.jpg/500px-Snowy_Dunes_and_Mount_Herard_%2852745765012%29.jpg", "", 6000, 4000, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-194131264", 6, "Eudesmia tetragona. (IA dr eudesmia-tetragona-10745038)", "Flinders, Matthew, 1774-1814 Bauer, Ferdinand, 1760-1826", 0, "File:Eudesmia_tetragona._(IA_dr_eudesmia-tetragona-10745038).jpg", "thumb/8/83/Eudesmia_tetragona._%28IA_dr_eudesmia-tetragona-10745038%29.jpg/500px-Eudesmia_tetragona._%28IA_dr_eudesmia-tetragona-10745038%29.jpg", "", 12180, 17384, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-70818949", 6, "Linear Sand Dunes, Mauritania", "NASA Hubble Space Telescope", 0, "File:Linear_Sand_Dunes,_Mauritania_(27946233661).jpg", "thumb/1/1a/Linear_Sand_Dunes%2C_Mauritania_%2827946233661%29.jpg/500px-Linear_Sand_Dunes%2C_Mauritania_%2827946233661%29.jpg", "", 5641, 4513, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-45245513", 6, "Evening Light on the Dunes", "Western Arctic National Parklands", 0, "File:Evening_Light_on_the_Dunes_(8451817309).jpg", "thumb/5/56/Evening_Light_on_the_Dunes_%288451817309%29.jpg/500px-Evening_Light_on_the_Dunes_%288451817309%29.jpg", "", 3264, 2448, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-194064998", 6, "Calectasia cyanea. (IA dr calectasia-cyanea-10745044)", "Flinders, Matthew, 1774-1814 Bauer, Ferdinand, 1760-1826", 0, "File:Calectasia_cyanea._(IA_dr_calectasia-cyanea-10745044).jpg", "thumb/4/47/Calectasia_cyanea._%28IA_dr_calectasia-cyanea-10745044%29.jpg/500px-Calectasia_cyanea._%28IA_dr_calectasia-cyanea-10745044%29.jpg", "", 12116, 17376, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-71442680", 6, "Still Waters", "Aleksei Ivanov", 0, "File:Still_Waters_(229079191).jpeg", "thumb/e/eb/Still_Waters_%28229079191%29.jpeg/500px-Still_Waters_%28229079191%29.jpeg", "e/eb/Still_Waters_%28229079191%29.jpeg", 853, 1280, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-116386861", 6, "Erosion-0885, Tralee Bay, Co. Kerry, Ireland", "Maoileann", 0, "File:Erosion-0885,_Tralee_Bay,_Co._Kerry,_Ireland.jpg", "thumb/e/e3/Erosion-0885%2C_Tralee_Bay%2C_Co._Kerry%2C_Ireland.jpg/500px-Erosion-0885%2C_Tralee_Bay%2C_Co._Kerry%2C_Ireland.jpg", "", 1920, 1080, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-62382916", 6, "Mellau Wildgunten Alpe 1610m 089", "Jacquesverlaeken", 0, "File:Mellau_Wildgunten_Alpe_1610m_089.jpg", "thumb/7/79/Mellau_Wildgunten_Alpe_1610m_089.jpg/500px-Mellau_Wildgunten_Alpe_1610m_089.jpg", "", 2048, 1110, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-172286768", 6, "Dornbirn First Mörzelspitze", "Herbert Heim", 0, "File:Dornbirn_First_M%C3%B6rzelspitze.jpg", "thumb/1/1c/Dornbirn_First_M%C3%B6rzelspitze.jpg/500px-Dornbirn_First_M%C3%B6rzelspitze.jpg", "", 5000, 2976, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-94658959", 6, "Dornbirn-Karren-clouds-Schwende-03ASD", "Asurnipal", 0, "File:Dornbirn-Karren-clouds-Schwende-03ASD.jpg", "thumb/0/0d/Dornbirn-Karren-clouds-Schwende-03ASD.jpg/500px-Dornbirn-Karren-clouds-Schwende-03ASD.jpg", "", 4592, 2693, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-116298317", 6, "Sand Road-0860, Dingle Peninsula, Co. Kerry, Ireland", "Maoileann", 0, "File:Sand_Road-0860,_Dingle_Peninsula,_Co._Kerry,_Ireland.jpg", "thumb/a/a2/Sand_Road-0860%2C_Dingle_Peninsula%2C_Co._Kerry%2C_Ireland.jpg/500px-Sand_Road-0860%2C_Dingle_Peninsula%2C_Co._Kerry%2C_Ireland.jpg", "", 1920, 1080, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-115499564", 6, "Blowing Sand-3582, Tralee Bay, Co. Kerry, Ireland", "Maoileann", 0, "File:Blowing_Sand-3582,_Tralee_Bay,_Co._Kerry,_Ireland.jpg", "thumb/f/f5/Blowing_Sand-3582%2C_Tralee_Bay%2C_Co._Kerry%2C_Ireland.jpg/500px-Blowing_Sand-3582%2C_Tralee_Bay%2C_Co._Kerry%2C_Ireland.jpg", "", 1920, 1080, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-5634233", 6, "Gapfohlalpen mit Alviergruppe", "böhringer friedrich", 0, "File:Gapfohlalpen_mit_Alviergruppe.JPG", "thumb/8/8a/Gapfohlalpen_mit_Alviergruppe.JPG/500px-Gapfohlalpen_mit_Alviergruppe.JPG", "", 4214, 2607, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-43720648", 6, "Bergtocht van Vens naar de Pointe Oilletta in Valle d'Aosta (Italië). Zaaddozen van alpenflora langs bergpad i", "Dominicus Johannes Bergsma", 0, "File:Bergtocht_van_Vens_naar_de_Pointe_Oilletta_in_Valle_d%27Aosta_(Itali%C3%AB)._Zaaddozen_van_alpenflora_langs_bergpad_in_dichte_mist_05.jpg", "thumb/9/93/Bergtocht_van_Vens_naar_de_Pointe_Oilletta_in_Valle_d%27Aosta_%28Itali%C3%AB%29._Zaaddozen_van_alpenflora_langs_bergpad_in_dichte_mist_05.jpg/500px-Bergtocht_van_Vens_naar_de_Pointe_Oilletta_in_Valle_d%27Aosta_%28Itali%C3%AB%29._Zaaddozen_van_alpenflora_langs_bergpad_in_dichte_mist_05.jpg", "", 2493, 3456, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-110921987", 6, "Misty mountains by Rifugio Cava Buscada - Erto e Casso, Pordenone, Friuli-Venezia Giulia, Italy - 2021-09-27", "Mænsard vokser", 0, "File:Misty_mountains_by_Rifugio_Cava_Buscada_-_Erto_e_Casso,_Pordenone,_Friuli-Venezia_Giulia,_Italy_-_2021-09-27.jpg", "thumb/c/c0/Misty_mountains_by_Rifugio_Cava_Buscada_-_Erto_e_Casso%2C_Pordenone%2C_Friuli-Venezia_Giulia%2C_Italy_-_2021-09-27.jpg/500px-Misty_mountains_by_Rifugio_Cava_Buscada_-_Erto_e_Casso%2C_Pordenone%2C_Friuli-Venezia_Giulia%2C_Italy_-_2021-09-27.jpg", "", 3976, 2982, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-84913540", 6, "Wilsons Promontory National Park (AU), Big Drift -- 2019 -- 1683", "Dietmar Rabich", 0, "File:Wilsons_Promontory_National_Park_(AU),_Big_Drift_--_2019_--_1683.jpg", "thumb/2/23/Wilsons_Promontory_National_Park_%28AU%29%2C_Big_Drift_--_2019_--_1683.jpg/500px-Wilsons_Promontory_National_Park_%28AU%29%2C_Big_Drift_--_2019_--_1683.jpg", "", 6720, 4480, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-110921986", 6, "Rifugio Cava Buscada terrazza - Erto e Casso, Pordenone, Friuli-Venezia Giulia, Italy - 2021-09-27", "Mænsard vokser", 0, "File:Rifugio_Cava_Buscada_terrazza_-_Erto_e_Casso,_Pordenone,_Friuli-Venezia_Giulia,_Italy_-_2021-09-27.jpg", "thumb/9/9e/Rifugio_Cava_Buscada_terrazza_-_Erto_e_Casso%2C_Pordenone%2C_Friuli-Venezia_Giulia%2C_Italy_-_2021-09-27.jpg/500px-Rifugio_Cava_Buscada_terrazza_-_Erto_e_Casso%2C_Pordenone%2C_Friuli-Venezia_Giulia%2C_Italy_-_2021-09-27.jpg", "", 3579, 2386, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-51330837", 6, "Shadow Patterns, Gold Dunes", "Great Sand Dunes National Park and Preserve", 0, "File:Shadow_Patterns,_Gold_Dunes_(21092019348).jpg", "thumb/7/7e/Shadow_Patterns%2C_Gold_Dunes_%2821092019348%29.jpg/500px-Shadow_Patterns%2C_Gold_Dunes_%2821092019348%29.jpg", "", 3872, 2423, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-194134750", 6, "Flindersia australis. (IA dr flindersia-australis-10745036)", "Flinders, Matthew, 1774-1814 Bauer, Ferdinand, 1760-1826", 0, "File:Flindersia_australis._(IA_dr_flindersia-australis-10745036).jpg", "thumb/b/b3/Flindersia_australis._%28IA_dr_flindersia-australis-10745036%29.jpg/500px-Flindersia_australis._%28IA_dr_flindersia-australis-10745036%29.jpg", "", 12404, 17316, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-194141173", 6, "Franklandia fucifolia. (IA dr franklandia-fucifolia-10745041)", "Flinders, Matthew, 1774-1814 Bauer, Ferdinand, 1760-1826", 0, "File:Franklandia_fucifolia._(IA_dr_franklandia-fucifolia-10745041).jpg", "thumb/e/ec/Franklandia_fucifolia._%28IA_dr_franklandia-fucifolia-10745041%29.jpg/500px-Franklandia_fucifolia._%28IA_dr_franklandia-fucifolia-10745041%29.jpg", "", 12118, 17404, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-194122746", 6, "Dasypogon bromeliifolius. (IA dr dasypogon-bromeliifolius-10745043)", "Flinders, Matthew, 1774-1814 Bauer, Ferdinand, 1760-1826", 0, "File:Dasypogon_bromeliifolius._(IA_dr_dasypogon-bromeliifolius-10745043).jpg", "thumb/6/66/Dasypogon_bromeliifolius._%28IA_dr_dasypogon-bromeliifolius-10745043%29.jpg/500px-Dasypogon_bromeliifolius._%28IA_dr_dasypogon-bromeliifolius-10745043%29.jpg", "", 12004, 17394, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-194078659", 6, "Cephalotus follicularis. (IA dr cephalotus-follicularis-10745039)", "Flinders, Matthew, 1774-1814 Bauer, Ferdinand, 1760-1826", 0, "File:Cephalotus_follicularis._(IA_dr_cephalotus-follicularis-10745039).jpg", "thumb/b/b6/Cephalotus_follicularis._%28IA_dr_cephalotus-follicularis-10745039%29.jpg/500px-Cephalotus_follicularis._%28IA_dr_cephalotus-follicularis-10745039%29.jpg", "", 12506, 17382, "#2e5e52", "#8a6d48", "#d9dfd5", "nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-71766265", 6, "Dunes", "Luca Canepa", 0, "File:Dunes_(63894357).jpeg", "thumb/0/04/Dunes_%2863894357%29.jpeg/500px-Dunes_%2863894357%29.jpeg", "", 2048, 1366, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-43898772", 6, "Bergtocht van Gimillan (1805m.) naar Colle Tsa Sètse in Cogne Valley (Italië). Zicht op de omringende alpentop", "Dominicus Johannes Bergsma", 0, "File:Bergtocht_van_Gimillan_(1805m.)_naar_Colle_Tsa_S%C3%A8tse_in_Cogne_Valley_(Itali%C3%AB)._Zicht_op_de_omringende_alpentoppen_van_Gran_Paradiso_14.jpg", "thumb/a/a5/Bergtocht_van_Gimillan_%281805m.%29_naar_Colle_Tsa_S%C3%A8tse_in_Cogne_Valley_%28Itali%C3%AB%29._Zicht_op_de_omringende_alpentoppen_van_Gran_Paradiso_14.jpg/500px-Bergtocht_van_Gimillan_%281805m.%29_naar_Colle_Tsa_S%C3%A8tse_in_Cogne_Valley_%28Itali%C3%AB%29._Zicht_op_de_omringende_alpentoppen_van_Gran_Paradiso_14.jpg", "", 5184, 3272, "#4c7558", "#2a3b30", "#dfe3d6", "nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-72789005", 6, "Mesquite Flat Sand Dunes in Death Valley National Monument Park", "Egclifford", 0, "File:Mesquite_Flat_Sand_Dunes_in_Death_Valley_National_Monument_Park.jpg", "thumb/7/70/Mesquite_Flat_Sand_Dunes_in_Death_Valley_National_Monument_Park.jpg/500px-Mesquite_Flat_Sand_Dunes_in_Death_Valley_National_Monument_Park.jpg", "", 3760, 2115, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-114269333", 6, "Shadow of Photographer-7252, Tralee Bay, Co. Kerry, Ireland", "Maoileann", 0, "File:Shadow_of_Photographer-7252,_Tralee_Bay,_Co._Kerry,_Ireland.jpg", "thumb/c/c0/Shadow_of_Photographer-7252%2C_Tralee_Bay%2C_Co._Kerry%2C_Ireland.jpg/500px-Shadow_of_Photographer-7252%2C_Tralee_Bay%2C_Co._Kerry%2C_Ireland.jpg", "", 1920, 1080, "#3b694d", "#1f2e24", "#d6dfd2", "nature,image,botanical,landscape,water,sand"],
  ["disc-wm-21034027", 7, "1882 Cincinnati Type Foundry specimen book detail p83", "Cincinnati Type Foundry", 0, "File:1882_Cincinnati_Type_Foundry_specimen_book_detail_p83.png", "thumb/1/15/1882_Cincinnati_Type_Foundry_specimen_book_detail_p83.png/500px-1882_Cincinnati_Type_Foundry_specimen_book_detail_p83.png", "", 756, 650, "#ded2b4", "#9d9885", "#827d6d", "type,image,typography,specimen,grid,book"],
  ["disc-wm-49799829", 7, "ATF 1923 Specimen Book page 81", "American Type Founders", 0, "File:ATF_1923_Specimen_Book_page_81.jpg", "thumb/7/7d/ATF_1923_Specimen_Book_page_81.jpg/500px-ATF_1923_Specimen_Book_page_81.jpg", "", 4017, 6016, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,book"],
  ["disc-wm-53010346", 7, "Wood letterpress type and furniture", "Michellecornelison", 0, "File:Wood_letterpress_type_and_furniture.jpg", "thumb/8/8d/Wood_letterpress_type_and_furniture.jpg/500px-Wood_letterpress_type_and_furniture.jpg", "", 2736, 3648, "#b8925a", "#2e2720", "#e6dcc8", "type,image,typography,specimen,grid,letterpress"],
  ["disc-wm-53010342", 7, "Wood letterpress type", "Michellecornelison", 0, "File:Wood_letterpress_type.jpg", "thumb/8/87/Wood_letterpress_type.jpg/500px-Wood_letterpress_type.jpg", "", 3648, 2736, "#b8925a", "#2e2720", "#e6dcc8", "type,image,typography,specimen,grid,letterpress"],
  ["disc-met-759615", 7, "Title page of \"A New Book of Chinese Designs\"", "Matthias Darly", 2, "759615", "dp/web-large/DP-15311-001.jpg", "", 516, 624, "#decfc1", "#a89c8a", "#d7c9bc", "type,typography,specimen,grid,book,page"],
  ["disc-met-435401", 7, "Specimen historiae plantarum", "Paul de Reneaulme", 2, "435401", "dp/web-large/DP339655.jpg", "", 428, 624, "#d1c5b7", "#a1978a", "#7f7165", "type,typography,specimen,grid,plants,book"],
  ["disc-wm-62076293", 7, "Neon Typography", "Geraldine Lewa geraldine_lewa", 0, "File:Neon_Typography_(Unsplash).jpg", "thumb/c/cc/Neon_Typography_%28Unsplash%29.jpg/500px-Neon_Typography_%28Unsplash%29.jpg", "", 4896, 2760, "#33608c", "#1e2a38", "#dce5ec", "type,image,typography,specimen,grid,neon"],
  ["disc-wm-11160322", 7, "La Libre Esthétique salon annuel, exhibition poster, 1898", "Gisbert Combaz", 0, "File:La_Libre_Esth%C3%A9tique_salon_annuel,_exhibition_poster,_1898.jpg", "thumb/4/4d/La_Libre_Esth%C3%A9tique_salon_annuel%2C_exhibition_poster%2C_1898.jpg/500px-La_Libre_Esth%C3%A9tique_salon_annuel%2C_exhibition_poster%2C_1898.jpg", "", 715, 1361, "#ca3c25", "#bd7b60", "#8ea29b", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-81541013", 7, "St Mark Woodhouse font (26)", "storye book", 0, "File:St_Mark_Woodhouse_font_(26).JPG", "thumb/6/63/St_Mark_Woodhouse_font_%2826%29.JPG/500px-St_Mark_Woodhouse_font_%2826%29.JPG", "", 2984, 2824, "#5b6670", "#1f2429", "#d4d8dc", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-141354927", 7, "Bellery-Desfontaines Salon d'Automne poster 1903", "Henr Bellery-Desfontaines", 0, "File:Bellery-Desfontaines_Salon_d%27Automne_poster_1903.png", "thumb/a/a0/Bellery-Desfontaines_Salon_d%27Automne_poster_1903.png/500px-Bellery-Desfontaines_Salon_d%27Automne_poster_1903.png", "a/a0/Bellery-Desfontaines_Salon_d%27Automne_poster_1903.png", 540, 428, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-77121706", 7, "ATF 1923 Garamond specimen page 22d", "American Type Founders", 0, "File:ATF_1923_Garamond_specimen_page_22d.jpg", "thumb/d/d4/ATF_1923_Garamond_specimen_page_22d.jpg/500px-ATF_1923_Garamond_specimen_page_22d.jpg", "", 3976, 6074, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,book"],
  ["disc-wm-60841059", 7, "Poster Calendar, 1897", "Louis Rhead", 0, "File:Poster_Calendar,_1897_MET_DP824544.jpg", "thumb/b/b8/Poster_Calendar%2C_1897_MET_DP824544.jpg/500px-Poster_Calendar%2C_1897_MET_DP824544.jpg", "", 2702, 3747, "#d49a2a", "#1f1e1c", "#ebe4d4", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-77121709", 7, "ATF 1923 Garamond specimen title page", "American Type Founders", 0, "File:ATF_1923_Garamond_specimen_title_page.jpg", "thumb/9/99/ATF_1923_Garamond_specimen_title_page.jpg/500px-ATF_1923_Garamond_specimen_title_page.jpg", "", 3770, 5597, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,book"],
  ["disc-wm-81541206", 7, "St Mark Woodhouse font (28)", "storye book", 0, "File:St_Mark_Woodhouse_font_(28).JPG", "thumb/9/95/St_Mark_Woodhouse_font_%2828%29.JPG/500px-St_Mark_Woodhouse_font_%2828%29.JPG", "", 2976, 3340, "#8c877f", "#32302d", "#e3e0d8", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-53255180", 7, "Bodoni 120 point wood type", "Unionpearl", 0, "File:Bodoni_120_point_wood_type.jpg", "thumb/5/55/Bodoni_120_point_wood_type.jpg/500px-Bodoni_120_point_wood_type.jpg", "5/55/Bodoni_120_point_wood_type.jpg", 640, 640, "#d4b475", "#4a4035", "#f0e8d8", "type,image,typography,specimen,grid,letterpress"],
  ["disc-wm-81541114", 7, "St Mark Woodhouse font (27)", "storye book", 0, "File:St_Mark_Woodhouse_font_(27).JPG", "thumb/0/08/St_Mark_Woodhouse_font_%2827%29.JPG/500px-St_Mark_Woodhouse_font_%2827%29.JPG", "", 2996, 3012, "#8c877f", "#32302d", "#e3e0d8", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-81541610", 7, "St Mark Woodhouse font (33)", "storye book", 0, "File:St_Mark_Woodhouse_font_(33).JPG", "thumb/6/65/St_Mark_Woodhouse_font_%2833%29.JPG/500px-St_Mark_Woodhouse_font_%2833%29.JPG", "", 2856, 2992, "#8c877f", "#32302d", "#e3e0d8", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-81541343", 7, "St Mark Woodhouse font (31)", "storye book", 0, "File:St_Mark_Woodhouse_font_(31).JPG", "thumb/6/63/St_Mark_Woodhouse_font_%2831%29.JPG/500px-St_Mark_Woodhouse_font_%2831%29.JPG", "", 4000, 3000, "#5b6670", "#1f2429", "#d4d8dc", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-77121708", 7, "ATF 1923 Garamond specimen page 30", "American Type Founders", 0, "File:ATF_1923_Garamond_specimen_page_30.jpg", "thumb/7/74/ATF_1923_Garamond_specimen_page_30.jpg/500px-ATF_1923_Garamond_specimen_page_30.jpg", "", 3964, 6056, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,book"],
  ["disc-wm-123859833", 7, "Auctions Poster in Paris 1809", "Unknown author Unknown author", 0, "File:Auctions_Poster_in_Paris_1809.png", "thumb/8/88/Auctions_Poster_in_Paris_1809.png/500px-Auctions_Poster_in_Paris_1809.png", "8/88/Auctions_Poster_in_Paris_1809.png", 837, 1059, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-53038061", 7, "Wood letterpres type at Washington University in St. Louis", "Michellecornelison", 0, "File:Wood_letterpres_type_at_Washington_University_in_St._Louis.jpg", "thumb/4/43/Wood_letterpres_type_at_Washington_University_in_St._Louis.jpg/500px-Wood_letterpres_type_at_Washington_University_in_St._Louis.jpg", "", 3648, 2736, "#c9a66b", "#3a3126", "#ebe2d0", "type,image,typography,specimen,grid,letterpress"],
  ["disc-wm-157584229", 7, "CH-NB Poster Collection SNL TMC 226", "Jules-Ami Courvoisier (1884-1936)", 0, "File:CH-NB_Poster_Collection_SNL_TMC_226.jpg", "thumb/6/62/CH-NB_Poster_Collection_SNL_TMC_226.jpg/500px-CH-NB_Poster_Collection_SNL_TMC_226.jpg", "", 2543, 3560, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-36959817", 7, "The Poster issue 4 - oct 1898 Privat Livemont", "Henri Privat-Livemont", 0, "File:The_Poster_issue_4_-_oct_1898_Privat_Livemont.jpg", "8/85/The_Poster_issue_4_-_oct_1898_Privat_Livemont.jpg", "", 491, 700, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-79912751", 7, "Lire le Chat Noir Poster by Léonce Burret", "Léonce Burret", 0, "File:Lire_le_Chat_Noir_Poster_by_L%C3%A9once_Burret.png", "9/94/Lire_le_Chat_Noir_Poster_by_L%C3%A9once_Burret.png", "", 492, 710, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-81540652", 7, "St Mark Woodhouse font (21)", "storye book", 0, "File:St_Mark_Woodhouse_font_(21).JPG", "thumb/5/5f/St_Mark_Woodhouse_font_%2821%29.JPG/500px-St_Mark_Woodhouse_font_%2821%29.JPG", "", 3984, 2828, "#7a7d80", "#26282b", "#dad9d5", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-46819739", 7, "Bellery-Desfontaines Liège 1905 Poster", "Bibliothèque nationale de France", 0, "File:Bellery-Desfontaines_Li%C3%A8ge_1905_Poster.jpg", "thumb/3/36/Bellery-Desfontaines_Li%C3%A8ge_1905_Poster.jpg/500px-Bellery-Desfontaines_Li%C3%A8ge_1905_Poster.jpg", "3/36/Bellery-Desfontaines_Li%C3%A8ge_1905_Poster.jpg", 970, 1337, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-107272683", 7, "The chap-book May", "Boston Public Library", 0, "File:The_chap-book_May.jpg", "thumb/6/65/The_chap-book_May.jpg/500px-The_chap-book_May.jpg", "", 1470, 2000, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-77121703", 7, "ATF 1923 Garamond specimen description", "American Type Founders", 0, "File:ATF_1923_Garamond_specimen_description.jpg", "thumb/7/70/ATF_1923_Garamond_specimen_description.jpg/500px-ATF_1923_Garamond_specimen_description.jpg", "", 3909, 5973, "#d49a2a", "#1f1e1c", "#ebe4d4", "type,image,typography,specimen,grid,book"],
  ["disc-wm-81540887", 7, "St Mark Woodhouse font (24)", "storye book", 0, "File:St_Mark_Woodhouse_font_(24).JPG", "thumb/b/b0/St_Mark_Woodhouse_font_%2824%29.JPG/500px-St_Mark_Woodhouse_font_%2824%29.JPG", "", 2716, 2912, "#5b6670", "#1f2429", "#d4d8dc", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-81541246", 7, "St Mark Woodhouse font (29)", "storye book", 0, "File:St_Mark_Woodhouse_font_(29).JPG", "thumb/d/da/St_Mark_Woodhouse_font_%2829%29.JPG/500px-St_Mark_Woodhouse_font_%2829%29.JPG", "", 2800, 3608, "#7a7d80", "#26282b", "#dad9d5", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-81541289", 7, "St Mark Woodhouse font (30)", "storye book", 0, "File:St_Mark_Woodhouse_font_(30).JPG", "thumb/e/ef/St_Mark_Woodhouse_font_%2830%29.JPG/500px-St_Mark_Woodhouse_font_%2830%29.JPG", "", 3504, 2536, "#5b6670", "#1f2429", "#d4d8dc", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-49641656", 7, "Hamlet Poster 2007", "TTWKennington", 0, "File:Hamlet_Poster_2007.jpg", "thumb/b/b5/Hamlet_Poster_2007.jpg/500px-Hamlet_Poster_2007.jpg", "", 2400, 3425, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-123859419", 7, "Adv Poster L'Ami du cuir France 1829", "Unknown author Unknown author", 0, "File:Adv_Poster_L%27Ami_du_cuir_France_1829.png", "thumb/6/69/Adv_Poster_L%27Ami_du_cuir_France_1829.png/500px-Adv_Poster_L%27Ami_du_cuir_France_1829.png", "6/69/Adv_Poster_L%27Ami_du_cuir_France_1829.png", 861, 1074, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-81540808", 7, "St Mark Woodhouse font (23)", "storye book", 0, "File:St_Mark_Woodhouse_font_(23).JPG", "thumb/d/db/St_Mark_Woodhouse_font_%2823%29.JPG/500px-St_Mark_Woodhouse_font_%2823%29.JPG", "", 3012, 2912, "#5b6670", "#1f2429", "#d4d8dc", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-81540720", 7, "St Mark Woodhouse font (22)", "storye book", 0, "File:St_Mark_Woodhouse_font_(22).JPG", "thumb/2/2f/St_Mark_Woodhouse_font_%2822%29.JPG/500px-St_Mark_Woodhouse_font_%2822%29.JPG", "", 3920, 2716, "#8c877f", "#32302d", "#e3e0d8", "type,image,typography,specimen,grid,carved"],
  ["disc-met-665038", 7, "Livre de Moresques, page 10 (recto)", "Francesco di Pellegrino", 2, "665038", "dp/web-large/MM4985.jpg", "", 600, 445, "#bcbcbc", "#6a6a6a", "#4e4e4e", "type,typography,specimen,grid,ornament,book"],
  ["disc-wm-201515760", 7, "Flickr - Omar A. - IMG 2242- Great mosque of Xi'an", "Omar A.", 0, "File:Flickr_-_Omar_A._-_IMG_2242-_Great_mosque_of_Xi%27an.jpg", "thumb/0/01/Flickr_-_Omar_A._-_IMG_2242-_Great_mosque_of_Xi%27an.jpg/500px-Flickr_-_Omar_A._-_IMG_2242-_Great_mosque_of_Xi%27an.jpg", "", 1600, 1200, "#847970", "#a09285", "#5f5d5e", "type,image,typography,specimen,grid,carved"],
  ["disc-met-665222", 7, "Livre de Moresques, page 15 (verso)", "Francesco di Pellegrino", 2, "665222", "dp/web-large/DP353430.jpg", "", 464, 624, "#c9bda1", "#988b74", "#78705f", "type,typography,specimen,grid,ornament,book"],
  ["disc-wm-81541454", 7, "St Mark Woodhouse font (32)", "storye book", 0, "File:St_Mark_Woodhouse_font_(32).JPG", "thumb/1/1c/St_Mark_Woodhouse_font_%2832%29.JPG/500px-St_Mark_Woodhouse_font_%2832%29.JPG", "", 3872, 2344, "#8c877f", "#32302d", "#e3e0d8", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-140224387", 7, "First specimen of Binny & Ronaldson, 1812", "Binny &amp; Ronaldson", 0, "File:First_specimen_of_Binny_%26_Ronaldson,_1812.jpg", "thumb/8/82/First_specimen_of_Binny_%26_Ronaldson%2C_1812.jpg/500px-First_specimen_of_Binny_%26_Ronaldson%2C_1812.jpg", "8/82/First_specimen_of_Binny_%26_Ronaldson%2C_1812.jpg", 1036, 2018, "#d49a2a", "#1f1e1c", "#ebe4d4", "type,image,typography,specimen,grid,book"],
  ["disc-wm-44391222", 7, "Book of monsters (Page 11) BHL4428125", "Fairchild, David; Fairchild, Marian Hubbard (Bell)", 0, "File:Book_of_monsters_(Page_11)_BHL4428125.jpg", "thumb/8/8e/Book_of_monsters_%28Page_11%29_BHL4428125.jpg/500px-Book_of_monsters_%28Page_11%29_BHL4428125.jpg", "", 2864, 1840, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,book"],
  ["disc-wm-196988647", 7, "Eleventh book of specimens of printing types and every requisite for typographical uses and adornment - Manicu", "Mackellar, Smiths &amp; Jordan", 0, "File:Eleventh_book_of_specimens_of_printing_types_and_every_requisite_for_typographical_uses_and_adornment_-_Manicules_(p820).png", "thumb/1/1b/Eleventh_book_of_specimens_of_printing_types_and_every_requisite_for_typographical_uses_and_adornment_-_Manicules_%28p820%29.png/500px-Eleventh_book_of_specimens_of_printing_types_and_every_requisite_for_typographical_uses_and_adornment_-_Manicules_%28p820%29.png", "", 3150, 4271, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,book"],
  ["disc-wm-64516154", 7, "Poster, Tropon est l'aliment le plus concentré (Tropon, the most concentrated food supplement), 1898 (CH 18707", "Henry van de Velde", 0, "File:Poster,_Tropon_est_l%27aliment_le_plus_concentr%C3%A9_(Tropon,_the_most_concentrated_food_supplement),_1898_(CH_18707967).jpg", "thumb/6/6e/Poster%2C_Tropon_est_l%27aliment_le_plus_concentr%C3%A9_%28Tropon%2C_the_most_concentrated_food_supplement%29%2C_1898_%28CH_18707967%29.jpg/500px-Poster%2C_Tropon_est_l%27aliment_le_plus_concentr%C3%A9_%28Tropon%2C_the_most_concentrated_food_supplement%29%2C_1898_%28CH_18707967%29.jpg", "", 2800, 4096, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,swiss"],
  ["disc-met-681473", 7, "Page from Eyn Newe kunstlich moetdelboech alle kunst (Page 13r)", "Peter Quentel", 2, "681473", "dp/web-large/DP363339.jpg", "", 599, 405, "#e6d5bf", "#696158", "#50423b", "type,typography,specimen,grid,ornament,book"],
  ["disc-wm-83232720", 7, "Longford St. Mel's Cathedral The Way of the Cross by Ken Thompson 10 2019 08 22", "Andreas F. Borchert", 0, "File:Longford_St._Mel%27s_Cathedral_The_Way_of_the_Cross_by_Ken_Thompson_10_2019_08_22.jpg", "thumb/9/9c/Longford_St._Mel%27s_Cathedral_The_Way_of_the_Cross_by_Ken_Thompson_10_2019_08_22.jpg/500px-Longford_St._Mel%27s_Cathedral_The_Way_of_the_Cross_by_Ken_Thompson_10_2019_08_22.jpg", "", 3345, 3999, "#b1aaa3", "#5f6773", "#89817a", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-52226214", 7, "Valdemar Andersen - Landsudstillingen (1909)", "Valdemar Andersen", 0, "File:Valdemar_Andersen_-_Landsudstillingen_(1909).jpg", "thumb/2/2b/Valdemar_Andersen_-_Landsudstillingen_%281909%29.jpg/500px-Valdemar_Andersen_-_Landsudstillingen_%281909%29.jpg", "", 3986, 5422, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-201515782", 7, "Flickr - Omar A. - Wood Quranic Carvings", "Omar A.", 0, "File:Flickr_-_Omar_A._-_Wood_Quranic_Carvings.jpg", "thumb/6/6a/Flickr_-_Omar_A._-_Wood_Quranic_Carvings.jpg/500px-Flickr_-_Omar_A._-_Wood_Quranic_Carvings.jpg", "", 1600, 1200, "#5b6670", "#1f2429", "#d4d8dc", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-8879511", 7, "Alfons Mucha - F. Champenois Imprimeur-Éditeur", "Alphonse Mucha", 0, "File:Alfons_Mucha_-_F._Champenois_Imprimeur-%C3%89diteur.jpg", "thumb/b/bd/Alfons_Mucha_-_F._Champenois_Imprimeur-%C3%89diteur.jpg/500px-Alfons_Mucha_-_F._Champenois_Imprimeur-%C3%89diteur.jpg", "b/bd/Alfons_Mucha_-_F._Champenois_Imprimeur-%C3%89diteur.jpg", 1202, 1633, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-5603074", 7, "Marsyas of de betooverde bron", "Richard Roland Holst", 0, "File:Marsyas_of_de_betooverde_bron.jpeg", "thumb/3/3d/Marsyas_of_de_betooverde_bron.jpeg/500px-Marsyas_of_de_betooverde_bron.jpeg", "3/3d/Marsyas_of_de_betooverde_bron.jpeg", 1200, 1648, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-3511457", 7, "Theo van Doesburg Dadamatinée", "Theo van Doesburg", 0, "File:Theo_van_Doesburg_Dadamatin%C3%A9e.jpg", "thumb/5/50/Theo_van_Doesburg_Dadamatin%C3%A9e.jpg/500px-Theo_van_Doesburg_Dadamatin%C3%A9e.jpg", "5/50/Theo_van_Doesburg_Dadamatin%C3%A9e.jpg", 727, 525, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-49641655", 7, "'Transformation!' National Theatre", "TTWKennington", 0, "File:%27Transformation!%27_National_Theatre.jpg", "thumb/6/63/%27Transformation%21%27_National_Theatre.jpg/500px-%27Transformation%21%27_National_Theatre.jpg", "6/63/%27Transformation%21%27_National_Theatre.jpg", 873, 1252, "#d49a2a", "#1f1e1c", "#ebe4d4", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-38526090", 7, "Wilhelmina Drupsteen - affiche De Vrouw 1813-1913", "Wilhelmina Drupsteen", 0, "File:Wilhelmina_Drupsteen_-_affiche_De_Vrouw_1813-1913.JPG", "thumb/a/af/Wilhelmina_Drupsteen_-_affiche_De_Vrouw_1813-1913.JPG/500px-Wilhelmina_Drupsteen_-_affiche_De_Vrouw_1813-1913.JPG", "a/af/Wilhelmina_Drupsteen_-_affiche_De_Vrouw_1813-1913.JPG", 553, 800, "#d49a2a", "#1f1e1c", "#ebe4d4", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-66286713", 7, "Harper's Bazar, Xmas 1894 LCCN2015646920", "Rhead, Louis, 1857-1926, artist", 0, "File:Harper%27s_Bazar,_Xmas_1894_LCCN2015646920.jpg", "thumb/3/37/Harper%27s_Bazar%2C_Xmas_1894_LCCN2015646920.jpg/500px-Harper%27s_Bazar%2C_Xmas_1894_LCCN2015646920.jpg", "", 9395, 6630, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-3137170", 7, "Louis John Rhead - Printing ink advertisement", "Louis Rhead", 0, "File:Louis_John_Rhead_-_Printing_ink_advertisement.jpg", "thumb/5/59/Louis_John_Rhead_-_Printing_ink_advertisement.jpg/500px-Louis_John_Rhead_-_Printing_ink_advertisement.jpg", "5/59/Louis_John_Rhead_-_Printing_ink_advertisement.jpg", 632, 863, "#d49a2a", "#1f1e1c", "#ebe4d4", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-151715487", 7, "Nederlandsche Oliefabriek Delft Delftsche Slaolie, RP-P-1970-7", "Rijksmuseum", 0, "File:Nederlandsche_Oliefabriek_Delft_Delftsche_Slaolie,_RP-P-1970-7.jpg", "thumb/7/72/Nederlandsche_Oliefabriek_Delft_Delftsche_Slaolie%2C_RP-P-1970-7.jpg/500px-Nederlandsche_Oliefabriek_Delft_Delftsche_Slaolie%2C_RP-P-1970-7.jpg", "", 4862, 6090, "#dcab3a", "#90704c", "#413e39", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-49641647", 7, "Advertisement for Kew Gardens, 1999", "TTWKennington", 0, "File:Advertisement_for_Kew_Gardens,_1999.jpg", "thumb/a/a8/Advertisement_for_Kew_Gardens%2C_1999.jpg/500px-Advertisement_for_Kew_Gardens%2C_1999.jpg", "a/a8/Advertisement_for_Kew_Gardens%2C_1999.jpg", 939, 1317, "#d49a2a", "#1f1e1c", "#ebe4d4", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-60855672", 7, "Harper's Bazar- Thanksgiving", "Louis Rhead", 0, "File:Harper%27s_Bazar-_Thanksgiving_MET_DP824527.jpg", "thumb/c/c1/Harper%27s_Bazar-_Thanksgiving_MET_DP824527.jpg/500px-Harper%27s_Bazar-_Thanksgiving_MET_DP824527.jpg", "", 2625, 3674, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-107545526", 7, "Emperor Ai of Tang", "Omar A.", 0, "File:Emperor_Ai_of_Tang.jpeg", "thumb/c/c2/Emperor_Ai_of_Tang.jpeg/500px-Emperor_Ai_of_Tang.jpeg", "", 1600, 1200, "#7a7d80", "#26282b", "#dad9d5", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-16591350", 7, "Freemasons Hall. London. Shrine. Casket. Front. 1939", "Phillip Medhurst", 0, "File:Freemasons_Hall._London._Shrine._Casket._Front._1939.jpg", "thumb/9/99/Freemasons_Hall._London._Shrine._Casket._Front._1939.jpg/500px-Freemasons_Hall._London._Shrine._Casket._Front._1939.jpg", "", 1478, 1125, "#5b6670", "#1f2429", "#d4d8dc", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-8886992", 7, "Alfons Mucha - 1896 - Biscuits Champagne-Lefèvre-Utile", "Alphonse Mucha", 0, "File:Alfons_Mucha_-_1896_-_Biscuits_Champagne-Lef%C3%A8vre-Utile.jpg", "thumb/3/35/Alfons_Mucha_-_1896_-_Biscuits_Champagne-Lef%C3%A8vre-Utile.jpg/500px-Alfons_Mucha_-_1896_-_Biscuits_Champagne-Lef%C3%A8vre-Utile.jpg", "3/35/Alfons_Mucha_-_1896_-_Biscuits_Champagne-Lef%C3%A8vre-Utile.jpg", 1140, 1667, "#d49a2a", "#1f1e1c", "#ebe4d4", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-107271241", 7, "Harper's bazar Thanksgiving 1894", "Boston Public Library", 0, "File:Harper%27s_bazar_Thanksgiving_1894.jpg", "thumb/0/0f/Harper%27s_bazar_Thanksgiving_1894.jpg/500px-Harper%27s_bazar_Thanksgiving_1894.jpg", "", 1435, 2000, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-197694867", 7, "Wien Museum Online Sammlung 129136 2", "Albert Berger (Kunstanstalt) Druckerei Stefanie Glax (1865—1936) Künstlerin", 0, "File:Wien_Museum_Online_Sammlung_129136_2.jpg", "thumb/8/8a/Wien_Museum_Online_Sammlung_129136_2.jpg/500px-Wien_Museum_Online_Sammlung_129136_2.jpg", "", 3500, 4784, "#d49a2a", "#1f1e1c", "#ebe4d4", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-90613360", 7, "Exposition de peinture Galeries Poirel H-FG-AF-00074", "René Lorrain", 0, "File:Exposition_de_peinture_Galeries_Poirel_H-FG-AF-00074.jpg", "thumb/2/28/Exposition_de_peinture_Galeries_Poirel_H-FG-AF-00074.jpg/500px-Exposition_de_peinture_Galeries_Poirel_H-FG-AF-00074.jpg", "", 9073, 13141, "#d49a2a", "#1f1e1c", "#ebe4d4", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-125531261", 7, "Manuel Orazi - La Maison moderne", "Manuel Orazi", 0, "File:Manuel_Orazi_-_La_Maison_moderne.jpg", "thumb/b/b3/Manuel_Orazi_-_La_Maison_moderne.jpg/500px-Manuel_Orazi_-_La_Maison_moderne.jpg", "b/b3/Manuel_Orazi_-_La_Maison_moderne.jpg", 1024, 711, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-45545708", 7, "Ibels La Bodinière 1894", "Henri Gabriel Ibels", 0, "File:Ibels_La_Bodini%C3%A8re_1894.jpg", "thumb/0/08/Ibels_La_Bodini%C3%A8re_1894.jpg/500px-Ibels_La_Bodini%C3%A8re_1894.jpg", "0/08/Ibels_La_Bodini%C3%A8re_1894.jpg", 647, 929, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-2581980", 7, "Rockfield, Indiana IOOF", "Huw Williams ( Huwmanbeing )", 0, "File:Rockfield,_Indiana_IOOF.png", "thumb/9/9c/Rockfield%2C_Indiana_IOOF.png/500px-Rockfield%2C_Indiana_IOOF.png", "", 1600, 1200, "#8c877f", "#32302d", "#e3e0d8", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-1484745", 7, "Plakat Abbazia 1911", "Stephanie Glax", 0, "File:Plakat_Abbazia_1911.jpg", "thumb/7/7a/Plakat_Abbazia_1911.jpg/500px-Plakat_Abbazia_1911.jpg", "7/7a/Plakat_Abbazia_1911.jpg", 756, 1151, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-31123009", 7, "Affiche Cycles & Automobiles Clément", "Ferdinand Misti-Mifliez", 0, "File:Affiche_Cycles_%26_Automobiles_Cl%C3%A9ment.JPG", "thumb/9/92/Affiche_Cycles_%26_Automobiles_Cl%C3%A9ment.JPG/500px-Affiche_Cycles_%26_Automobiles_Cl%C3%A9ment.JPG", "", 1857, 1376, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-60861184", 7, "Packer's Tar Soap", "Louis Rhead", 0, "File:Packer%27s_Tar_Soap_MET_DP826551.jpg", "thumb/1/17/Packer%27s_Tar_Soap_MET_DP826551.jpg/500px-Packer%27s_Tar_Soap_MET_DP826551.jpg", "", 2650, 3774, "#d49a2a", "#1f1e1c", "#ebe4d4", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-83699624", 7, "Gisbert Combaz - Poster for the Annual Salon of La Libre Esthétique", "Gisbert Combaz", 0, "File:Gisbert_Combaz_-_Poster_for_the_Annual_Salon_of_La_Libre_Esth%C3%A9tique.jpeg", "thumb/8/8a/Gisbert_Combaz_-_Poster_for_the_Annual_Salon_of_La_Libre_Esth%C3%A9tique.jpeg/500px-Gisbert_Combaz_-_Poster_for_the_Annual_Salon_of_La_Libre_Esth%C3%A9tique.jpeg", "", 1653, 2976, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-55452478", 7, "A Roman stone (limestone) inscription panel (AD43-410). (FindID 189262)", "Museum of London, Kate Sumnall, 2007-08-09 13:26:53", 0, "File:A_Roman_stone_(limestone)_inscription_panel_(AD43-410)._(FindID_189262).jpg", "thumb/e/e5/A_Roman_stone_%28limestone%29_inscription_panel_%28AD43-410%29._%28FindID_189262%29.jpg/500px-A_Roman_stone_%28limestone%29_inscription_panel_%28AD43-410%29._%28FindID_189262%29.jpg", "", 4452, 2448, "#8c877f", "#32302d", "#e3e0d8", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-83675896", 7, "Gisbert Combaz - Poster for the 1895 Expositions Peinture, Sculpture, Architecture, Arts Appliques at La Maiso", "Gisbert Combaz", 0, "File:Gisbert_Combaz_-_Poster_for_the_1895_Expositions_Peinture,_Sculpture,_Architecture,_Arts_Appliques_at_La_Maison_d%E2%80%99art,_Brussels.jpg", "thumb/7/75/Gisbert_Combaz_-_Poster_for_the_1895_Expositions_Peinture%2C_Sculpture%2C_Architecture%2C_Arts_Appliques_at_La_Maison_d%E2%80%99art%2C_Brussels.jpg/500px-Gisbert_Combaz_-_Poster_for_the_1895_Expositions_Peinture%2C_Sculpture%2C_Architecture%2C_Arts_Appliques_at_La_Maison_d%E2%80%99art%2C_Brussels.jpg", "7/75/Gisbert_Combaz_-_Poster_for_the_1895_Expositions_Peinture%2C_Sculpture%2C_Architecture%2C_Arts_Appliques_at_La_Maison_d%E2%80%99art%2C_Brussels.jpg", 1233, 2147, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-12297082", 7, "Milestone, Bongate, Appleby - geograph.org.uk - 277134", "Humphrey Bolton", 0, "File:Milestone,_Bongate,_Appleby_-_geograph.org.uk_-_277134.jpg", "5/50/Milestone%2C_Bongate%2C_Appleby_-_geograph.org.uk_-_277134.jpg", "", 480, 640, "#5b6670", "#1f2429", "#d4d8dc", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-72985179", 7, "Cocorico", "Bibliothèques de Nancy", 0, "File:Cocorico_(15175381016).jpg", "thumb/1/1d/Cocorico_%2815175381016%29.jpg/500px-Cocorico_%2815175381016%29.jpg", "", 1527, 2000, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-72985161", 7, "Cocorico", "Bibliothèques de Nancy", 0, "File:Cocorico_(15011624259).jpg", "thumb/9/97/Cocorico_%2815011624259%29.jpg/500px-Cocorico_%2815011624259%29.jpg", "", 1598, 2000, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-107269959", 7, "The echo, Chicago, October 1, 1895", "Boston Public Library", 0, "File:The_echo,_Chicago,_October_1,_1895.jpg", "thumb/a/a4/The_echo%2C_Chicago%2C_October_1%2C_1895.jpg/500px-The_echo%2C_Chicago%2C_October_1%2C_1895.jpg", "a/a4/The_echo%2C_Chicago%2C_October_1%2C_1895.jpg", 1076, 2000, "#d49a2a", "#1f1e1c", "#ebe4d4", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-94196980", 7, "George Gaudy - Cycles Wagner, c. 1900", "Georges Gaudy", 0, "File:George_Gaudy_-_Cycles_Wagner,_c._1900.jpg", "thumb/6/6c/George_Gaudy_-_Cycles_Wagner%2C_c._1900.jpg/500px-George_Gaudy_-_Cycles_Wagner%2C_c._1900.jpg", "6/6c/George_Gaudy_-_Cycles_Wagner%2C_c._1900.jpg", 978, 1508, "#274c78", "#1e1e1c", "#ece6d8", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-38964858", 7, "Fragment of Legio IX Hispana Tablet YORYM 1998 21", "Photographed by: York Museums Trust Staff", 0, "File:Fragment_of_Legio_IX_Hispana_Tablet_YORYM_1998_21.jpg", "thumb/2/2f/Fragment_of_Legio_IX_Hispana_Tablet_YORYM_1998_21.jpg/500px-Fragment_of_Legio_IX_Hispana_Tablet_YORYM_1998_21.jpg", "", 3600, 1950, "#8c877f", "#32302d", "#e3e0d8", "type,image,typography,specimen,grid,carved"],
  ["disc-wm-7191056", 7, "Jacques Zon - Levensverzekering Mij. Holland", "Jacques Zon", 0, "File:Jacques_Zon_-_Levensverzekering_Mij._Holland.jpg", "thumb/3/38/Jacques_Zon_-_Levensverzekering_Mij._Holland.jpg/500px-Jacques_Zon_-_Levensverzekering_Mij._Holland.jpg", "3/38/Jacques_Zon_-_Levensverzekering_Mij._Holland.jpg", 1200, 2075, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-6000420", 7, "Notice to settlers on Yonge Street 1798", "John Small, C.E.C.", 0, "File:Notice_to_settlers_on_Yonge_Street_1798.jpg", "1/10/Notice_to_settlers_on_Yonge_Street_1798.jpg", "", 483, 793, "#c9442e", "#1d1d1b", "#ede6d6", "type,image,typography,specimen,grid,poster"],
  ["disc-wm-66989018", 2, "Raindrops against the window in the night city, Las Palmas", "slavikfi (Vjatseslav Robtsenkov)", 1, "File:Raindrops_against_the_window_in_the_night_city,_Las_Palmas.webm", "thumb/9/95/Raindrops_against_the_window_in_the_night_city%2C_Las_Palmas.webm/500px-Raindrops_against_the_window_in_the_night_city%2C_Las_Palmas.webm.jpg", "9/95/Raindrops_against_the_window_in_the_night_city%2C_Las_Palmas.webm", 1280, 720, "#1f2c3d", "#c78b4a", "#6e8296", "film,video,loop,rain,window"],
  ["disc-wm-24562730", 2, "Wolken Zeitraffer - Clouds Timelapse", "https://www.youtube.com/user/FreeSwissVideo", 1, "File:Wolken_Zeitraffer_-_Clouds_Timelapse_(Royalty_Free)_(Kostenlos)_1280x720p_60FPS.webm", "thumb/7/78/Wolken_Zeitraffer_-_Clouds_Timelapse_%28Royalty_Free%29_%28Kostenlos%29_1280x720p_60FPS.webm/500px-Wolken_Zeitraffer_-_Clouds_Timelapse_%28Royalty_Free%29_%28Kostenlos%29_1280x720p_60FPS.webm.jpg", "7/78/Wolken_Zeitraffer_-_Clouds_Timelapse_%28Royalty_Free%29_%28Kostenlos%29_1280x720p_60FPS.webm", 1280, 720, "#c47a3f", "#242c3b", "#e8cca8", "film,video,loop,clouds,timelapse"],
  ["disc-wm-24562742", 2, "Wolken Zeitraffer 2 - Clouds Timelapse 2", "https://www.youtube.com/user/FreeSwissVideo", 1, "File:Wolken_Zeitraffer_2_-_Clouds_Timelapse_2_(Royalty_Free)_(Kostenlos)_1280x720p_60FPS.webm", "thumb/7/73/Wolken_Zeitraffer_2_-_Clouds_Timelapse_2_%28Royalty_Free%29_%28Kostenlos%29_1280x720p_60FPS.webm/500px-Wolken_Zeitraffer_2_-_Clouds_Timelapse_2_%28Royalty_Free%29_%28Kostenlos%29_1280x720p_60FPS.webm.jpg", "7/73/Wolken_Zeitraffer_2_-_Clouds_Timelapse_2_%28Royalty_Free%29_%28Kostenlos%29_1280x720p_60FPS.webm", 1280, 720, "#35586b", "#1a222b", "#cdd8df", "film,video,loop,clouds,timelapse"],
  ["disc-wm-24562757", 2, "Morgen Wolken Zeitraffer - Morning Clouds Timelapse 4096x2304p 100FPS", "https://www.youtube.com/user/FreeSwissVideo", 1, "File:Morgen_Wolken_Zeitraffer_-_Morning_Clouds_Timelapse_(Royalty_Free)_(Kostenlos)_4096x2304p_100FPS.webm", "thumb/7/7d/Morgen_Wolken_Zeitraffer_-_Morning_Clouds_Timelapse_%28Royalty_Free%29_%28Kostenlos%29_4096x2304p_100FPS.webm/500px-Morgen_Wolken_Zeitraffer_-_Morning_Clouds_Timelapse_%28Royalty_Free%29_%28Kostenlos%29_4096x2304p_100FPS.webm.jpg", "7/7d/Morgen_Wolken_Zeitraffer_-_Morning_Clouds_Timelapse_%28Royalty_Free%29_%28Kostenlos%29_4096x2304p_100FPS.webm", 1920, 1080, "#d47c3c", "#2d3548", "#f0c994", "film,video,loop,clouds,timelapse"],
  ["disc-wm-123863789", 2, "A video of the Cave Stream exit 2021-04-26 2", "Thomas Booker (CoderThomasB)", 1, "File:A_video_of_the_Cave_Stream_exit_2021-04-26_2.webm", "thumb/f/f2/A_video_of_the_Cave_Stream_exit_2021-04-26_2.webm/500px-A_video_of_the_Cave_Stream_exit_2021-04-26_2.webm.jpg", "f/f2/A_video_of_the_Cave_Stream_exit_2021-04-26_2.webm", 1920, 1080, "#3a6349", "#24352c", "#cdd7ce", "film,video,loop,waterfall,stream"],
  ["disc-wm-146313348", 2, "Dinas Emrys, Gwynedd", "Llywelyn2000", 1, "File:Dinas_Emrys,_Gwynedd.webmhd.webm", "thumb/f/f3/Dinas_Emrys%2C_Gwynedd.webmhd.webm/500px-Dinas_Emrys%2C_Gwynedd.webmhd.webm.jpg", "f/f3/Dinas_Emrys%2C_Gwynedd.webmhd.webm", 1080, 606, "#c47a3f", "#242c3b", "#e8cca8", "film,video,loop,waterfall,stream"],
  ["disc-wm-165947649", 2, "Day 2- Spring footage of Professor Creek Waterfall", "BLMUtah", 1, "File:Day_2-_Spring_footage_of_Professor_Creek_Waterfall_(20088375152).webm", "thumb/7/78/Day_2-_Spring_footage_of_Professor_Creek_Waterfall_%2820088375152%29.webm/500px-Day_2-_Spring_footage_of_Professor_Creek_Waterfall_%2820088375152%29.webm.jpg", "7/78/Day_2-_Spring_footage_of_Professor_Creek_Waterfall_%2820088375152%29.webm", 1920, 1080, "#3a6349", "#24352c", "#cdd7ce", "film,video,loop,waterfall,stream"],
  ["disc-wm-71095172", 2, "Snow Falling", "Beachfront B-Roll: Free Stock Footage", 1, "File:Beachfront_B-Roll-_Snow_Falling_(Free_to_Use_HD_Stock_Video_Special_Effects).webm", "thumb/9/9a/Beachfront_B-Roll-_Snow_Falling_%28Free_to_Use_HD_Stock_Video_Special_Effects%29.webm/500px-Beachfront_B-Roll-_Snow_Falling_%28Free_to_Use_HD_Stock_Video_Special_Effects%29.webm.jpg", "9/9a/Beachfront_B-Roll-_Snow_Falling_%28Free_to_Use_HD_Stock_Video_Special_Effects%29.webm", 1280, 720, "#d4dce2", "#34414f", "#8a99a8", "film,video,loop,snow,falling"],
  ["disc-wm-79588680", 2, "Amtrak tolgo train snow trying to fall 1-7-2017", "CRSWW RAIL FAN RXR", 1, "File:Amtrak_tolgo_train_snow_trying_to_fall_1-7-2017.webm", "thumb/2/2c/Amtrak_tolgo_train_snow_trying_to_fall_1-7-2017.webm/500px-Amtrak_tolgo_train_snow_trying_to_fall_1-7-2017.webm.jpg", "2/2c/Amtrak_tolgo_train_snow_trying_to_fall_1-7-2017.webm", 1280, 720, "#d4dce2", "#34414f", "#8a99a8", "film,video,loop,snow,falling"],
  ["disc-wm-129347571", 2, "Snow falling in Tuntorp", "W.carter", 1, "File:Snow_falling_in_Tuntorp.webm", "thumb/f/f3/Snow_falling_in_Tuntorp.webm/500px-Snow_falling_in_Tuntorp.webm.jpg", "f/f3/Snow_falling_in_Tuntorp.webm", 1920, 1080, "#d4dce2", "#34414f", "#8a99a8", "film,video,loop,snow,falling"],
  ["disc-wm-173721919", 2, "Marine snow", "NOAA", 1, "File:Marine_snow.webm", "thumb/8/88/Marine_snow.webm/500px-Marine_snow.webm.jpg", "8/88/Marine_snow.webm", 960, 540, "#d4dce2", "#34414f", "#8a99a8", "film,video,loop,snow,falling"],
  ["disc-wm-51872264", 2, "Sabelsprinkhaan rust op grashalm-5231775", "Willem Berents", 1, "File:Sabelsprinkhaan_rust_op_grashalm-5231775.webm", "thumb/6/65/Sabelsprinkhaan_rust_op_grashalm-5231775.webm/500px-Sabelsprinkhaan_rust_op_grashalm-5231775.webm.jpg", "6/65/Sabelsprinkhaan_rust_op_grashalm-5231775.webm", 1047, 576, "#3f6452", "#1e2824", "#d0dad2", "film,video,loop,wind,grass"],
  ["disc-wm-130613865", 2, "Eragrostis Curvula Grass Blown by Wind", "Abbie David", 1, "File:Eragrostis_Curvula_Grass_Blown_by_Wind.webm", "thumb/f/f3/Eragrostis_Curvula_Grass_Blown_by_Wind.webm/330px-Eragrostis_Curvula_Grass_Blown_by_Wind.webm.jpg", "f/f3/Eragrostis_Curvula_Grass_Blown_by_Wind.webm", 480, 640, "#3a6349", "#24352c", "#cdd7ce", "film,video,loop,wind,grass"],
  ["disc-wm-148601805", 2, "Insect world of motion", "Dennis.insect.filmer", 1, "File:Insect_world_of_motion.webm", "thumb/d/dc/Insect_world_of_motion.webm/500px-Insect_world_of_motion.webm.jpg", "d/dc/Insect_world_of_motion.webm", 1920, 1080, "#35586b", "#1a222b", "#cdd8df", "film,video,loop,wind,grass"],
  ["disc-wm-46513280", 2, "Fog in a park in London", "DAVID HOLT", 1, "File:Fog_in_a_park_in_London.webm", "thumb/b/ba/Fog_in_a_park_in_London.webm/500px-Fog_in_a_park_in_London.webm.jpg", "b/ba/Fog_in_a_park_in_London.webm", 640, 360, "#5e7d99", "#263442", "#dde4ea", "film,video,loop,fog,mist"],
  ["disc-wm-100632136", 2, "Cricket sounds and fog or clouds", "Jo-Jo Eumerus", 1, "File:Cricket_sounds_and_fog_or_clouds.webm", "thumb/a/a5/Cricket_sounds_and_fog_or_clouds.webm/500px-Cricket_sounds_and_fog_or_clouds.webm.jpg", "a/a5/Cricket_sounds_and_fog_or_clouds.webm", 1080, 1920, "#5e7d99", "#263442", "#dde4ea", "film,video,loop,fog,mist"],
  ["disc-wm-147217308", 2, "Morning Fog on Lake BRoll 10s", "Alabama Extension", 1, "File:Morning_Fog_on_Lake_BRoll_10s.webm", "thumb/2/20/Morning_Fog_on_Lake_BRoll_10s.webm/500px-Morning_Fog_on_Lake_BRoll_10s.webm.jpg", "2/20/Morning_Fog_on_Lake_BRoll_10s.webm", 1920, 1080, "#d47c3c", "#2d3548", "#f0c994", "film,video,loop,fog,mist"],
  ["disc-wm-180792924", 2, "Tule Fog, November 24 – December 9, 2025", "NASA Earth Observatory", 1, "File:Tule_Fog,_November_24_%E2%80%93_December_9,_2025.webm", "thumb/3/34/Tule_Fog%2C_November_24_%E2%80%93_December_9%2C_2025.webm/500px-Tule_Fog%2C_November_24_%E2%80%93_December_9%2C_2025.webm.jpg", "3/34/Tule_Fog%2C_November_24_%E2%80%93_December_9%2C_2025.webm", 720, 650, "#5e7d99", "#263442", "#dde4ea", "film,video,loop,fog,mist"],
  ["disc-wm-45960099", 2, "Snake River (Washington) sunset 2009-05-29, 01", "Steven Pavlov", 1, "File:Snake_River_(Washington)_sunset_2009-05-29,_01.webm", "thumb/8/8e/Snake_River_%28Washington%29_sunset_2009-05-29%2C_01.webm/500px-Snake_River_%28Washington%29_sunset_2009-05-29%2C_01.webm.jpg", "8/8e/Snake_River_%28Washington%29_sunset_2009-05-29%2C_01.webm", 853, 480, "#d47c3c", "#2d3548", "#f0c994", "film,video,loop,sunset,clouds"],
  ["disc-wm-78029330", 2, "Clouds transformation", "Igor da Bari", 1, "File:Clouds_transformation.webm", "thumb/7/73/Clouds_transformation.webm/500px-Clouds_transformation.webm.jpg", "7/73/Clouds_transformation.webm", 1920, 1080, "#3f6452", "#1e2824", "#d0dad2", "film,video,loop,sunset,clouds"],
  ["disc-wm-44833308", 2, "ABOedit2015-Video", "BrillLyle", 1, "File:ABOedit2015-Video.webm", "thumb/5/5b/ABOedit2015-Video.webm/500px-ABOedit2015-Video.webm.jpg", "5/5b/ABOedit2015-Video.webm", 1920, 1080, "#c47a3f", "#242c3b", "#e8cca8", "film,video,loop,fireplace,fire"],
  ["disc-wm-44833378", 2, "ABOedit2015-Video-Fire", "BrillLyle", 1, "File:ABOedit2015-Video-Fire.webm", "thumb/c/cf/ABOedit2015-Video-Fire.webm/500px-ABOedit2015-Video-Fire.webm.jpg", "c/cf/ABOedit2015-Video-Fire.webm", 640, 640, "#d47c3c", "#2d3548", "#f0c994", "film,video,loop,fireplace,fire"],
  ["disc-wm-143559231", 2, "Video of tabletop fireplace (or fire pit) burning with removed limiter grid - don't try this at home, just for", "Pittigrilli", 1, "File:Video_of_tabletop_fireplace_(or_fire_pit)_burning_with_removed_limiter_grid_-_don%27t_try_this_at_home,_just_for_demo.webm", "thumb/6/6d/Video_of_tabletop_fireplace_%28or_fire_pit%29_burning_with_removed_limiter_grid_-_don%27t_try_this_at_home%2C_just_for_demo.webm/500px-Video_of_tabletop_fireplace_%28or_fire_pit%29_burning_with_removed_limiter_grid_-_don%27t_try_this_at_home%2C_just_for_demo.webm.jpg", "6/6d/Video_of_tabletop_fireplace_%28or_fire_pit%29_burning_with_removed_limiter_grid_-_don%27t_try_this_at_home%2C_just_for_demo.webm", 720, 1280, "#d47c3c", "#2d3548", "#f0c994", "film,video,loop,fireplace,fire"],
  ["disc-wm-201559635", 2, "Fire Pit in Denmark, Western Australia, 2026", "Aliceinthealice", 1, "File:Fire_Pit_in_Denmark,_Western_Australia,_2026.webm", "thumb/9/97/Fire_Pit_in_Denmark%2C_Western_Australia%2C_2026.webm/500px-Fire_Pit_in_Denmark%2C_Western_Australia%2C_2026.webm.jpg", "9/97/Fire_Pit_in_Denmark%2C_Western_Australia%2C_2026.webm", 1080, 1920, "#d47c3c", "#2d3548", "#f0c994", "film,video,loop,fireplace,fire"],
  ["disc-wm-55759183", 2, "Running Stream Of Water", "jLasWilson", 1, "File:Running_Stream_Of_Water.webm", "thumb/e/ef/Running_Stream_Of_Water.webm/500px-Running_Stream_Of_Water.webm.jpg", "e/ef/Running_Stream_Of_Water.webm", 1920, 1080, "#3a6349", "#24352c", "#cdd7ce", "film,video,loop,river,stream"],
  ["disc-wm-165924742", 2, "Smith River Falls Recreation Site", "BLM Oregon &amp; Washington", 1, "File:Smith_River_Falls_Recreation_Site_(34664480386).webm", "thumb/0/01/Smith_River_Falls_Recreation_Site_%2834664480386%29.webm/500px-Smith_River_Falls_Recreation_Site_%2834664480386%29.webm.jpg", "0/01/Smith_River_Falls_Recreation_Site_%2834664480386%29.webm", 1920, 1080, "#3a6349", "#24352c", "#cdd7ce", "film,video,loop,river,stream"],
  ["disc-wm-165971146", 2, "Missouri River fishes", "USFWS Mountain Prairie", 1, "File:Missouri_River_fishes_(36002200981).webm", "thumb/9/91/Missouri_River_fishes_%2836002200981%29.webm/500px-Missouri_River_fishes_%2836002200981%29.webm.jpg", "9/91/Missouri_River_fishes_%2836002200981%29.webm", 1280, 720, "#3a6349", "#24352c", "#cdd7ce", "film,video,loop,river,stream"],
  ["disc-wm-193933659", 2, "Stream and grassland habitat in Uganda 2026", "{{subst:USER}}", 1, "File:Stream_and_grassland_habitat_in_Uganda_2026.webm", "thumb/b/bc/Stream_and_grassland_habitat_in_Uganda_2026.webm/500px-Stream_and_grassland_habitat_in_Uganda_2026.webm.jpg", "b/bc/Stream_and_grassland_habitat_in_Uganda_2026.webm", 1920, 1080, "#3a6349", "#24352c", "#cdd7ce", "film,video,loop,river,stream"],
  ["disc-wm-180973704", 2, "Meteor Persistent Train", "Sergio Díaz-Ruiz", 1, "File:Meteor_Persistent_Train.webm", "thumb/5/5f/Meteor_Persistent_Train.webm/500px-Meteor_Persistent_Train.webm.jpg", "5/5f/Meteor_Persistent_Train.webm", 1200, 800, "#c47a3f", "#242c3b", "#e8cca8", "film,video,loop,leaves,wind"],
  ["disc-wm-197206406", 2, "Chaya leaves (Cnidoscolus aconitifolius) swaying in the wind", "Undeka 11", 1, "File:Chaya_leaves_(Cnidoscolus_aconitifolius)_swaying_in_the_wind.webm", "thumb/a/ab/Chaya_leaves_%28Cnidoscolus_aconitifolius%29_swaying_in_the_wind.webm/500px-Chaya_leaves_%28Cnidoscolus_aconitifolius%29_swaying_in_the_wind.webm.jpg", "a/ab/Chaya_leaves_%28Cnidoscolus_aconitifolius%29_swaying_in_the_wind.webm", 1920, 1080, "#3a6349", "#24352c", "#cdd7ce", "film,video,loop,leaves,wind"],
  ["disc-wm-130088654", 2, "Rainy night in Sham Shui Po", "Andy Li", 1, "File:Rainy_night_in_Sham_Shui_Po.webm", "thumb/3/36/Rainy_night_in_Sham_Shui_Po.webm/500px-Rainy_night_in_Sham_Shui_Po.webm.jpg", "3/36/Rainy_night_in_Sham_Shui_Po.webm", 608, 1080, "#1f2c3d", "#c78b4a", "#6e8296", "film,video,loop,night,rain"],
  ["disc-wm-145613568", 2, "Freezing rain at night in Shandong, China", "Franklin Rainier", 1, "File:Freezing_rain_at_night_in_Shandong,_China_(20240220).webm", "thumb/7/7a/Freezing_rain_at_night_in_Shandong%2C_China_%2820240220%29.webm/500px-Freezing_rain_at_night_in_Shandong%2C_China_%2820240220%29.webm.jpg", "7/7a/Freezing_rain_at_night_in_Shandong%2C_China_%2820240220%29.webm", 960, 720, "#1f2c3d", "#c78b4a", "#6e8296", "film,video,loop,night,rain"],
  ["disc-wm-161160935", 2, "Heavy rain in early spring in Tokyo", "Fumikas Sagisavas", 1, "File:Heavy_rain_in_early_spring_in_Tokyo.webm", "thumb/5/5c/Heavy_rain_in_early_spring_in_Tokyo.webm/500px-Heavy_rain_in_early_spring_in_Tokyo.webm.jpg", "5/5c/Heavy_rain_in_early_spring_in_Tokyo.webm", 1280, 720, "#1f2c3d", "#c78b4a", "#6e8296", "film,video,loop,night,rain"],
  ["disc-wm-187684413", 2, "M.G ,Marg Gangtok,Night View", "Nimu Sherpa", 1, "File:M.G_,Marg_Gangtok,Night_View.webm", "thumb/9/93/M.G_%2CMarg_Gangtok%2CNight_View.webm/500px-M.G_%2CMarg_Gangtok%2CNight_View.webm.jpg", "9/93/M.G_%2CMarg_Gangtok%2CNight_View.webm", 1080, 1920, "#1f2c3d", "#c78b4a", "#6e8296", "film,video,loop,night,rain"],
];

function expandCompactSeed(t: CompactSeed): {
  id: string;
  title: string;
  creator: string;
  source: DiscoverySource;
  sourceLabel: string;
  sourceUrl: string;
  kind: 'image' | 'video';
  thumbUrl: string;
  mediaUrl: string;
  posterUrl: string;
  width: number;
  height: number;
  palette: string;
  tags: string;
  garden: GardenHandle;
  createdAt: string;
} {
  const [id, gIdx, title, creator, srcCode, srcPath, thumbRel, mediaCode, width, height, p0, p1, p2, tagsCsv] = t;
  const garden = SEED_GARDEN_HANDLES[gIdx] ?? 'light';
  const isMet = srcCode === 2;
  const isVideo = srcCode === 1;
  const source: DiscoverySource = isMet ? 'met' : 'wikimedia';
  const sourceLabel = isMet ? 'The Met' : 'Wikimedia';
  const sourceUrl = srcPath.startsWith('https://')
    ? srcPath
    : (isMet ? MET_SOURCE_BASE : WM_SOURCE_BASE) + srcPath;
  const mediaBase = isMet ? MET_MEDIA_BASE : WM_MEDIA_BASE;
  const thumbUrl = mediaBase + thumbRel;
  const mediaUrl = mediaCode === ''
    ? thumbUrl
    : mediaCode === '960'
      ? thumbUrl.replace('/500px-', '/960px-')
      : mediaBase + mediaCode;
  const posterUrl = isVideo ? thumbUrl : '';
  const tags = tagsCsv ? tagsCsv.split(',').filter(Boolean) : [garden];
  return {
    id,
    title,
    creator,
    source,
    sourceLabel,
    sourceUrl,
    kind: isVideo ? 'video' : 'image',
    thumbUrl,
    mediaUrl,
    posterUrl,
    width,
    height,
    palette: JSON.stringify([p0, p1, p2]),
    tags: JSON.stringify(tags),
    garden,
    createdAt: '2026-12-11T00:00:00Z',
  };
}

function rowToItem(r: DiscoveryRow): DiscoveryItem | null {
  const source: DiscoverySource = VALID_SOURCES.has(r.source as DiscoverySource) ? (r.source as DiscoverySource) : 'staff';
  const kind: 'image' | 'video' = r.kind === 'video' ? 'video' : 'image';
  const thumbUrl = wrapUrl(r.thumb_url, source === 'arena');
  const mediaUrl = wrapUrl(r.media_url, source === 'arena');
  if (!r.id || !r.title || !thumbUrl || !mediaUrl) return null;
  const posterUrl = r.poster_url ? wrapUrl(r.poster_url, source === 'arena') : undefined;
  let palette: string[] = [];
  let tags: string[] = [];
  try { palette = cleanPalette(JSON.parse(r.palette || '[]')); } catch { /* ignore */ }
  try { tags = cleanTags(JSON.parse(r.tags || '[]')); } catch { /* ignore */ }
  const garden = isGardenHandle(r.garden) ? r.garden : undefined;
  return {
    id: r.id,
    title: r.title,
    creator: r.creator || '',
    source,
    sourceLabel: r.source_label || (garden ? `@${garden}` : source),
    sourceUrl: r.source_url,
    kind,
    thumbUrl,
    mediaUrl,
    ...(posterUrl ? { posterUrl } : {}),
    ...(typeof r.width === 'number' && r.width > 0 ? { width: r.width } : {}),
    ...(typeof r.height === 'number' && r.height > 0 ? { height: r.height } : {}),
    palette,
    tags,
    ...(garden ? { garden } : {}),
  };
}

const STOP_WORDS = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'by', 'from', 'as', 'is', 'my', 'your']);

const VIDEO_INTENT_WORDS = new Set(['video', 'videos', 'clip', 'clips', 'loop', 'loops', 'motion', 'film', 'films', 'cinema', 'movie', 'gif', 'gifs', 'moving', 'timelapse', 'footage']);

const COLOUR_QUERY_HEX: Record<string, string> = {
  red: '#c83428', crimson: '#a82024', scarlet: '#d63226', terracotta: '#c45335', rust: '#a8442a',
  orange: '#d87028', amber: '#d4852a', gold: '#c99732', golden: '#d69b3a', yellow: '#e0b83a', ochre: '#c89038',
  green: '#2e6f52', emerald: '#0c7a57', forest: '#264d36', olive: '#667038', sage: '#7a9478', moss: '#4a6642',
  teal: '#2a7370', turquoise: '#2f9694', cyan: '#2c8fa8',
  blue: '#2a5896', cobalt: '#2553a8', indigo: '#2e3a78', navy: '#1d2d4a', sky: '#6f9ac4', slate: '#51667c',
  purple: '#6b428a', violet: '#73489c', lavender: '#9d86ba',
  pink: '#cf6a87', rose: '#c9687e', blush: '#dca2ad', magenta: '#b83276',
  brown: '#734a2e', earth: '#825b3e', umber: '#5a3d28', beige: '#cfc2a8', cream: '#ece3cf', sand: '#d6c39c',
  warm: '#d4852a', cool: '#466a8c', dark: '#181a1e', night: '#19222e', noir: '#161618',
};

const MONO_QUERY_RE = /\b(black\s+and\s+white|b&w|bw|monochrome|grayscale|greyscale)\b/i;

const VISUAL_SYNONYMS: Record<string, readonly string[]> = {
  brutalism: ['concrete', 'monolith', 'architecture', 'facade', 'modernist', 'geometric', 'stone'],
  brutalist: ['concrete', 'monolith', 'architecture', 'facade', 'modernist', 'geometric', 'stone'],
  minimal: ['quiet', 'simple', 'clean', 'geometric', 'monochrome', 'architecture', 'minimalist'],
  minimalism: ['quiet', 'simple', 'clean', 'geometric', 'monochrome', 'architecture', 'minimal'],
  forest: ['trees', 'leaves', 'foliage', 'botanical', 'nature', 'moss', 'pine', 'woods', 'green'],
  woods: ['forest', 'trees', 'leaves', 'foliage', 'nature', 'pine', 'green'],
  ocean: ['sea', 'waves', 'water', 'coast', 'coastal', 'surf', 'shore', 'horizon'],
  sea: ['ocean', 'waves', 'water', 'coast', 'coastal', 'gulls', 'horizon'],
  portrait: ['figure', 'person', 'face', 'silhouette', 'walker', 'human'],
  street: ['city', 'urban', 'rain', 'night', 'lamp', 'streetlamps', 'facade', 'window', 'umbrella'],
  typography: ['type', 'lettering', 'alphabet', 'specimen', 'calligraphy', 'print', 'poster', 'serif'],
  type: ['typography', 'lettering', 'alphabet', 'specimen', 'calligraphy', 'print', 'poster'],
  ceramic: ['ceramics', 'pottery', 'stoneware', 'vessel', 'bowl', 'vase', 'pitcher', 'glazed', 'craft'],
  ceramics: ['ceramic', 'pottery', 'stoneware', 'vessel', 'bowl', 'vase', 'pitcher', 'glazed'],
  pottery: ['ceramic', 'ceramics', 'stoneware', 'vessel', 'bowl', 'vase', 'pitcher', 'glazed'],
  flowers: ['flower', 'blossom', 'botanical', 'daisy', 'daisies', 'lily', 'flora', 'petal', 'garden'],
  flower: ['flowers', 'blossom', 'botanical', 'daisy', 'daisies', 'lily', 'flora'],
  sunset: ['dusk', 'twilight', 'horizon', 'sky', 'amber', 'golden', 'clouds', 'sun', 'light'],
  sunrise: ['dawn', 'morning', 'sky', 'clouds', 'horizon', 'pink', 'light'],
  dusk: ['sunset', 'twilight', 'evening', 'skyline', 'amber', 'light'],
  dawn: ['sunrise', 'morning', 'clouds', 'sky', 'pink', 'light'],
  coffee: ['cafe', 'cup', 'cups', 'espresso', 'interior', 'table', 'window'],
  cafe: ['coffee', 'window', 'interior', 'table', 'room'],
  chair: ['furniture', 'interior', 'interiors', 'room', 'seating', 'design'],
  fashion: ['textile', 'fabric', 'garment', 'dress', 'editorial', 'costume', 'pattern'],
  neon: ['glow', 'night', 'sign', 'lamp', 'street', 'light', 'urban'],
  rain: ['wet', 'puddle', 'umbrella', 'umbrellas', 'fog', 'mist', 'storm', 'street'],
  clouds: ['sky', 'mist', 'fog', 'dawn', 'sunset', 'horizon', 'weather'],
  poster: ['posters', 'print', 'lithograph', 'woodblock', 'typography', 'graphic'],
  architecture: ['building', 'facade', 'courtyard', 'stone', 'arch', 'dome', 'elevation', 'window', 'bridge'],
  interior: ['interiors', 'room', 'window', 'bookshop', 'cafe', 'chair', 'furniture', 'table'],
  interiors: ['interior', 'room', 'window', 'bookshop', 'cafe', 'chair', 'furniture'],
  garden: ['gardens', 'courtyard', 'botanical', 'nature', 'flowers', 'leaves', 'pond'],
  video: ['film', 'loop', 'motion', 'clip', 'waves', 'clouds', 'sunset'],
  film: ['video', 'loop', 'motion', '35mm', 'cinema', 'grain', 'photography'],
};

function tokenizeWords(text: string): string[] {
  return text.toLowerCase().replace(/^@/, '').split(/[^a-z0-9]+/).filter(Boolean);
}

function queryContentTokens(q: string): string[] {
  return tokenizeWords(q).filter(t => !STOP_WORDS.has(t));
}

function matchesWordList(words: readonly string[], tok: string): boolean {
  if (!tok) return false;
  for (const w of words) {
    if (w === tok) return true;
    if (tok.length >= 4 && w.startsWith(tok)) return true;
    if (w.length >= 4 && tok.startsWith(w) && tok.length - w.length <= 2) return true;
  }
  return false;
}

function isTechnicalFilenameTitle(title: string): boolean {
  return /^(aboedit|img|dsc|vid|mov|pxl|mvi)[0-9_-]/i.test(title.trim()) || /\b\d{6,}\b/.test(title);
}

const ENCYCLOPEDIA_NOISE_RE = /\b(coat of arms|flag of|locator map|seal of|signature|vulpes|red fox|wikipedia|wikimedia|panoramio)\b/i;
const ANTIQUE_CLUTTER_RE = /\b(gauntlet|lekythos|eye cup|miniature|tusk|amulet|coin|medal|fragment of|bidet|armor|armour|helmet|dagger|sword|bowls?)\b/i;
const ANTIQUE_EXPLICIT_RE = /\b(ceramic|pottery|vessel|bowl|armor|armour|antique|ancient|medieval|museum|coin|fox|animal|wildlife|flag|map)\b/i;

function searchNoisePenalty(item: DiscoveryItem, q: string): number {
  let pen = 0;
  if (isTechnicalFilenameTitle(item.title)) pen -= 3.0;
  if (!ANTIQUE_EXPLICIT_RE.test(q)) {
    if (ENCYCLOPEDIA_NOISE_RE.test(item.title)) pen -= 3.2;
    if ((item.source === 'met' || item.source === 'cleveland') && ANTIQUE_CLUTTER_RE.test(item.title)) pen -= 2.8;
  }
  return pen;
}

/** Prevents Wikimedia/museum series (e.g. 4x "Dasoupoli minimal architecture", 3x "Red fox", 5x "Vase") from dominating page 1 while keeping distinct Are.na channel blocks. */
function diversifySearchResults(items: DiscoveryItem[]): DiscoveryItem[] {
  if (items.length <= 4) return items;
  const lead: DiscoveryItem[] = [];
  const overflow: DiscoveryItem[] = [];
  const prefixCounts = new Map<string, number>();
  const creatorCounts = new Map<string, number>();
  for (const item of items) {
    // Allow Are.na channel blocks sharing a channel title since each block has distinct curated photography.
    const prefix = item.source === 'arena'
      ? ''
      : item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 18);
    const creatorKey = item.source === 'wikimedia' && item.creator && item.creator !== 'Wikimedia Commons'
      ? `wm:${item.creator.toLowerCase()}`
      : '';
    const pCount = prefix ? (prefixCounts.get(prefix) ?? 0) : 0;
    const cCount = creatorKey ? (creatorCounts.get(creatorKey) ?? 0) : 0;
    if (lead.length < 24 && ((prefix && pCount >= 2) || (creatorKey && cCount >= 2))) {
      overflow.push(item);
      continue;
    }
    if (prefix) prefixCounts.set(prefix, pCount + 1);
    if (creatorKey) creatorCounts.set(creatorKey, cCount + 1);
    lead.push(item);
  }
  return [...lead, ...overflow];
}

function isMonochromePalette(palette: readonly string[]): boolean {
  if (!palette.length) return false;
  let maxChroma = 0;
  for (const hex of palette) {
    const [, a, b] = hexToLab(hex);
    const c = Math.hypot(a, b);
    if (c > maxChroma) maxChroma = c;
  }
  return maxChroma <= 13;
}

function extractQueryIntent(q: string): {
  tokens: string[];
  wantVideo: boolean;
  wantMono: boolean;
  colorLabs: Lab[];
} {
  const tokens = queryContentTokens(q);
  const wantVideo = tokens.some(t => VIDEO_INTENT_WORDS.has(t));
  const wantMono = MONO_QUERY_RE.test(q);
  const colorLabs: Lab[] = [];
  for (const t of tokens) {
    const hex = COLOUR_QUERY_HEX[t];
    if (hex) colorLabs.push(hexToLab(hex));
  }
  return { tokens, wantVideo, wantMono, colorLabs };
}

function queryMatchesItem(item: DiscoveryItem, q: string): number {
  const { tokens, wantVideo, wantMono, colorLabs } = extractQueryIntent(q);
  if (!tokens.length) return 1;

  const titleWords = tokenizeWords(item.title);
  const tagWords = item.tags.flatMap(tokenizeWords);
  const creatorWords = tokenizeWords(item.creator);
  const gardenWord = (item.garden ?? '').toLowerCase();
  const labelWords = tokenizeWords(item.sourceLabel);

  let score = 0;
  let directHits = 0;
  let anyHits = 0;

  for (const tok of tokens) {
    if (VIDEO_INTENT_WORDS.has(tok) && item.kind === 'video') {
      score += 4.5;
      directHits++;
      anyHits++;
      continue;
    }
    if (matchesWordList(titleWords, tok)) {
      score += 4.2;
      directHits++;
      anyHits++;
    } else if (matchesWordList(tagWords, tok)) {
      score += 3.2;
      directHits++;
      anyHits++;
    } else if (gardenWord === tok || matchesWordList(creatorWords, tok)) {
      score += 2.6;
      directHits++;
      anyHits++;
    } else if (matchesWordList(labelWords, tok)) {
      score += 1.6;
      anyHits++;
    } else {
      // Synonym match (weighted below direct match so exact concepts lead)
      const syns = VISUAL_SYNONYMS[tok];
      if (syns && syns.some(s => matchesWordList(titleWords, s) || matchesWordList(tagWords, s) || gardenWord === s)) {
        score += 1.9;
        anyHits++;
      }
    }
  }

  // CIELAB colour-word matching: e.g. "red", "green forest", "warm light"
  if (colorLabs.length > 0 && item.palette.length > 0) {
    let bestDist = Infinity;
    for (const lab of colorLabs) {
      const dist = paletteDistance(item.palette, lab);
      if (dist < bestDist) bestDist = dist;
    }
    if (bestDist <= 22) {
      score += 4.0;
      anyHits++;
    } else if (bestDist <= 34) {
      score += 2.2;
      anyHits++;
    } else if (tokens.length === 1 && COLOUR_QUERY_HEX[tokens[0]] && directHits === 0) {
      // Pure colour query like "red" or "blue" must actually match visually or by whole word
      return 0;
    }
  }

  // Monochrome visual boost for "black and white" / "monochrome"
  if (wantMono && isMonochromePalette(item.palette)) {
    score += 3.5;
    anyHits++;
  }

  if (anyHits === 0) return 0;

  // Multi-word coherence boost (rewards items matching ALL query concepts, e.g. "green" AND "forest")
  if (tokens.length > 1) {
    const coverage = anyHits / tokens.length;
    if (coverage >= 1) score *= 1.85;
    else if (coverage < 0.5 && directHits === 0) score *= 0.45;
  }

  // Video intent boost + studio editorial quality preference
  if (wantVideo && item.kind === 'video') score += 3.0;
  if (item.id.startsWith('disc-studio-')) score += 1.6;
  score += searchNoisePenalty(item, q);

  return Math.max(0, score);
}

const JUNK_SEED_RE = /\b(lutheran|methodist|rc church|catford|st\.?\s+(john|januarius|gregory|lawrence)|sacred heart|auferstehungskirche|heilig-kreuz|stiftskirche|kreuzkapelle|marienkapelle|temple beth|covina public library|carnegie public library|court house in riverside|ebel club|tule fog|goes|cave stream|fire pit|superposition|sabelsprinkhaan|insect world|marine snow|educational unit|bazylika|lichfield road|armchair|midwintermexicana|cauliflower teapot|openai|sora)\b/i;

function isCuratedSeed(seed: CompactSeed): boolean {
  const [, , title, , srcCode, , thumb, , width, height] = seed;
  if (srcCode === 2) return false;
  if (Math.min(width || 0, height || 0) < 720) return false;
  return !JUNK_SEED_RE.test(`${title} ${thumb}`);
}

const DISCOVERY_META_SQL = `CREATE TABLE IF NOT EXISTS discovery_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)`;
const DISCOVERY_SEED_VERSION = 'v3';

/** Deterministic editorial interleave within a bucket: leads with contemporary studio photography & looping films, then weaves curated open-access items. */
function interleaveEditorial(items: DiscoveryItem[]): DiscoveryItem[] {
  if (items.length <= 2) return items;
  const studio = items.filter(i => i.id.startsWith('disc-studio-'));
  const curatedDb = items.filter(i => !i.id.startsWith('disc-studio-') && i.source !== 'staff');
  const fallbackStaff = items.filter(i => !i.id.startsWith('disc-studio-') && i.source === 'staff');

  const weave = (list: DiscoveryItem[]): DiscoveryItem[] => {
    if (list.length <= 2) return list;
    const byKey = new Map<string, DiscoveryItem[]>();
    for (const item of list) {
      const ratio = item.width && item.height ? item.width / item.height : 1;
      const shape = ratio < 0.88 ? 'p' : ratio > 1.15 ? 'l' : 's';
      const key = `${item.source}:${shape}`;
      let arr = byKey.get(key);
      if (!arr) { arr = []; byKey.set(key, arr); }
      arr.push(item);
    }
    const queues = [...byKey.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, arr]) => arr);
    const out: DiscoveryItem[] = [];
    let added = true;
    while (added) {
      added = false;
      for (const q of queues) {
        const next = q.shift();
        if (next) { out.push(next); added = true; }
      }
    }
    return out;
  };

  return [...studio, ...weave(curatedDb), ...fallbackStaff];
}

/** Round-robin interleave across all 8 gardens so the Explore feed showcases photography, architecture, looping video, print, interiors, objects, nature, and type evenly with deterministic pagination. */
function balanceByGarden(items: DiscoveryItem[]): DiscoveryItem[] {
  const buckets = new Map<string, DiscoveryItem[]>();
  for (const g of STAFF_GARDENS) buckets.set(g.handle, []);
  buckets.set('_other', []);
  for (const item of items) {
    const k = item.garden && buckets.has(item.garden) ? item.garden : '_other';
    buckets.get(k)!.push(item);
  }
  for (const [k, list] of buckets.entries()) {
    buckets.set(k, interleaveEditorial(list));
  }
  const out: DiscoveryItem[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const list of buckets.values()) {
      const next = list.shift();
      if (next) {
        out.push(next);
        added = true;
      }
    }
  }
  return out;
}

/** Deduplicates items by id and mediaUrl, preserving order. */
function dedupeItems(items: DiscoveryItem[]): DiscoveryItem[] {
  const seenIds = new Set<string>();
  const seenMedia = new Set<string>();
  const out: DiscoveryItem[] = [];
  for (const item of items) {
    if (seenIds.has(item.id) || seenMedia.has(item.mediaUrl)) continue;
    seenIds.add(item.id);
    seenMedia.add(item.mediaUrl);
    out.push(item);
  }
  return out;
}

// ============================================================================
// HTTP Route Handler Factory
// ============================================================================

export function createDiscover(d: DiscoverDeps) {
  const timeoutMs = d.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let tableReady: Promise<void> | null = null;

  const ensureTable = () =>
    (tableReady ??= (async () => {
      try {
        await d.db.prepare(DISCOVERY_TABLE_SQL).run();
        await d.db.prepare(DISCOVERY_INDEX_SQL).run();
        await d.db.prepare(DISCOVERY_META_SQL).run();
        const filteredSeeds = CURATED_D1_SEEDS.filter(isCuratedSeed);
        if (filteredSeeds.length > 0) {
          const meta = await d.db.prepare("SELECT v FROM discovery_meta WHERE k = 'seed_version'").first<{ v: string }>();
          const row = await d.db.prepare('SELECT COUNT(*) AS n FROM discovery_items').first<{ n: number }>();
          const count = Number(row?.n ?? 0);
          // Seed cleanly when empty, or upgrade stale auto-seeded v1 catalog once while preserving operator/custom rows.
          const needsSeed = count === 0;
          const needsV2Upgrade = !needsSeed && meta?.v !== DISCOVERY_SEED_VERSION && count >= 400;
          if (needsV2Upgrade) {
            await d.db.prepare("DELETE FROM discovery_items WHERE id LIKE 'disc-wm-%' OR id LIKE 'disc-met-%'").run();
          }
          if (needsSeed || needsV2Upgrade) {
            const ROWS_PER_STMT = 6; // 6 * 16 = 96 bound params <= D1's 100-param statement cap
            const STMTS_PER_BATCH = 20;
            const cols = '(id, title, creator, source, source_label, source_url, kind, thumb_url, media_url, poster_url, width, height, palette, tags, garden, created_at)';
            const placeholders = '(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)';
            const stmts = [];
            for (let i = 0; i < filteredSeeds.length; i += ROWS_PER_STMT) {
              const slice = filteredSeeds.slice(i, i + ROWS_PER_STMT).map(expandCompactSeed);
              const sql = `INSERT OR IGNORE INTO discovery_items ${cols} VALUES ${slice.map(() => placeholders).join(',')}`;
              const vals: unknown[] = [];
              for (const it of slice) {
                vals.push(
                  it.id, it.title, it.creator, it.source, it.sourceLabel, it.sourceUrl,
                  it.kind, it.thumbUrl, it.mediaUrl, it.posterUrl, it.width, it.height,
                  it.palette, it.tags, it.garden, it.createdAt,
                );
              }
              stmts.push(d.db.prepare(sql).bind(...vals));
            }
            for (let i = 0; i < stmts.length; i += STMTS_PER_BATCH) {
              await d.db.batch(stmts.slice(i, i + STMTS_PER_BATCH));
            }
            await d.db.prepare("INSERT OR REPLACE INTO discovery_meta (k, v) VALUES ('seed_version', ?)").bind(DISCOVERY_SEED_VERSION).run();
          }
        }
      } catch {
        /* read-only or pre-created */
      }
    })());

  async function loadDbItems(garden?: GardenHandle, filmOnly?: boolean, imageOnly?: boolean): Promise<DiscoveryItem[]> {
    await ensureTable();
    try {
      const conds: string[] = [];
      const vals: unknown[] = [];
      if (garden) { conds.push('garden = ?'); vals.push(garden); }
      if (filmOnly) { conds.push("kind = 'video'"); }
      else if (imageOnly) { conds.push("kind = 'image'"); }
      const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
      const rows = (await d.db.prepare(`SELECT * FROM discovery_items ${where} ORDER BY created_at DESC, id ASC LIMIT 2000`).bind(...vals).all<DiscoveryRow>()).results;
      return rows.map(rowToItem).filter((x): x is DiscoveryItem => x !== null && !JUNK_SEED_RE.test(x.title));
    } catch {
      return [];
    }
  }

  async function loadDbGardenStats(): Promise<{ counts: Map<string, number>; covers: Map<string, StaffGardenCover[]> }> {
    await ensureTable();
    const counts = new Map<string, number>();
    const covers = new Map<string, StaffGardenCover[]>();
    try {
      const rows = (await d.db.prepare(
        "SELECT garden, title, source, thumb_url, poster_url, palette FROM discovery_items WHERE garden != '' ORDER BY created_at DESC, id ASC LIMIT 2000",
      ).all<{ garden: string; title: string; source: string; thumb_url: string; poster_url: string; palette: string }>()).results;
      for (const r of rows) {
        if (JUNK_SEED_RE.test(r.title)) continue;
        counts.set(r.garden, (counts.get(r.garden) ?? 0) + 1);
        const list = covers.get(r.garden) ?? [];
        if (list.length < 3) {
          const rawThumb = r.poster_url || r.thumb_url;
          const thumbUrl = wrapUrl(rawThumb, r.source === 'arena');
          if (thumbUrl && r.title) {
            let pal = '';
            try { pal = cleanPalette(JSON.parse(r.palette || '[]'))[0] ?? ''; } catch { /* ignore */ }
            list.push({ thumbUrl, title: r.title, ...(pal ? { palette: pal } : {}) });
            covers.set(r.garden, list);
          }
        }
      }
    } catch {
      /* ignore */
    }
    return { counts, covers };
  }

  async function buildGardenList(): Promise<StaffGardenMeta[]> {
    const { counts: dbCounts, covers: dbCovers } = await loadDbGardenStats();
    const builtInCounts = new Map<string, number>();
    const studioCovers = new Map<string, StaffGardenCover[]>();
    const builtInCovers = new Map<string, StaffGardenCover[]>();
    for (const item of BUILTIN_CATALOG) {
      if (!item.garden) continue;
      builtInCounts.set(item.garden, (builtInCounts.get(item.garden) ?? 0) + 1);
      const thumbUrl = item.posterUrl || item.thumbUrl;
      if (!thumbUrl) continue;
      const entry: StaffGardenCover = {
        thumbUrl,
        title: item.title,
        ...(item.palette[0] ? { palette: item.palette[0] } : {}),
      };
      if (item.id.startsWith('disc-studio-')) {
        const sList = studioCovers.get(item.garden) ?? [];
        if (sList.length < 3) { sList.push(entry); studioCovers.set(item.garden, sList); }
      } else {
        const bList = builtInCovers.get(item.garden) ?? [];
        if (bList.length < 3) { bList.push(entry); builtInCovers.set(item.garden, bList); }
      }
    }
    return STAFF_GARDENS.map(g => {
      // Lead every Staff Garden triptych with fast, cohesive contemporary studio covers, supplemented by verified D1 & built-ins.
      const studio = studioCovers.get(g.handle) ?? [];
      const db = dbCovers.get(g.handle) ?? [];
      const fallback = builtInCovers.get(g.handle) ?? [];
      const covers = [...studio, ...db, ...fallback].slice(0, 3);
      return {
        handle: g.handle,
        title: g.title,
        note: g.note,
        palette: [...g.palette] as [string, string, string],
        tags: [...g.tags],
        defaultQuery: g.defaultQuery,
        count: (builtInCounts.get(g.handle) ?? 0) + (dbCounts.get(g.handle) ?? 0),
        covers,
      };
    });
  }

  async function handleMediaProxy(req: Request, url: URL): Promise<Response> {
    if (req.method !== 'GET') return say(405, 'Only reading is allowed from discovery media.');
    const target = discoverMediaTarget(url.searchParams.get('u'));
    if (!target) return say(400, 'That discovery media address isn’t allowed.');

    // Serve from Cloudflare Edge Cache whenever available so Explore thumbnails never trigger upstream 429 bursts.
    const edgeCache = (globalThis as any).caches?.default as Cache | undefined;
    const rangeHdr = req.headers.get('range');
    const cacheKey = new Request(`https://ghast-media-cache.internal/v2?u=${encodeURIComponent(target)}`, { method: 'GET' });
    if (edgeCache && !rangeHdr) {
      try {
        const hit = await edgeCache.match(cacheKey);
        if (hit) return new Response(hit.body, { status: hit.status, headers: new Headers(hit.headers) });
      } catch { /* ignore cache lookup failures in non-CF runtimes */ }
    }

    await d.hit(req, 'arenaIP');

    const fetchOnce = async (): Promise<Response | null> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.max(timeoutMs * 2, 10_000));
      try {
        const reqHeaders: Record<string, string> = { accept: 'image/*,video/*', 'user-agent': d.userAgent };
        if (rangeHdr) reqHeaders.range = rangeHdr;
        return await d.fetch(target, {
          method: 'GET',
          redirect: 'manual',
          headers: reqHeaders,
          signal: controller.signal,
          ...({ cf: { cacheEverything: true, cacheTtl: 604800 } } as Record<string, unknown>),
        });
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    let res = await fetchOnce();
    if (res && (res.status === 429 || res.status === 503)) {
      await res.body?.cancel().catch(() => {});
      await new Promise(r => setTimeout(r, 260));
      res = await fetchOnce();
    }
    if (!res) return say(502, 'That media file couldn’t be fetched.');

    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel().catch(() => {});
      return say(502, 'The media host sent Ghast somewhere else.');
    }
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if ((!res.ok && res.status !== 206) || !ALLOWED_MEDIA_TYPES.has(type)) {
      await res.body?.cancel().catch(() => {});
      return say(res.status === 404 ? 404 : (res.ok || res.status === 206) ? 415 : 502, 'That media file couldn’t be fetched.');
    }
    const body = await upTo(res, MEDIA_MAX);
    if (!body) return say(413, 'That media file is over 25 MB.');

    const outHeaders: Record<string, string> = {
      'content-type': type,
      'cache-control': 'public, max-age=86400',
      'accept-ranges': 'bytes',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    };
    const cr = res.headers.get('content-range');
    if (res.status === 206 && cr) outHeaders['content-range'] = cr;

    const out = new Response(body as BodyInit, {
      status: res.status === 206 ? 206 : 200,
      headers: outHeaders,
    });
    if (edgeCache && out.status === 200 && !rangeHdr) {
      try { await edgeCache.put(cacheKey, out.clone()); } catch { /* ignore */ }
    }
    return out;
  }

  /** Searches live published Ghast profiles and public gardens in D1 so users can jump straight to creators and gardens from Search & Explore. */
  async function searchProfilesAndGardens(q: string): Promise<{ profiles: PublicProfileHit[]; publicGardens: PublicGardenHit[]; profileBlocks: DiscoveryItem[] }> {
    const many = async <T = any>(sql: string, ...args: unknown[]): Promise<T[]> => {
      const stmt = d.db.prepare(sql);
      const res = await (args.length ? stmt.bind(...args) : stmt).all();
      return (res.results ?? []) as T[];
    };
    const cleanQ = q.trim().replace(/^@+/, '');
    const lowerQ = cleanQ.toLowerCase();
    const like = lowerQ ? `%${lowerQ}%` : '';
    const profiles: PublicProfileHit[] = [];
    const publicGardens: PublicGardenHit[] = [];
    const profileBlocks: DiscoveryItem[] = [];
    const HASH_RE = /^[a-f0-9]{64}$/;
    const wordMatch = (hay: string, needle: string): boolean => {
      if (!needle) return true;
      const words = tokenizeWords(hay);
      return words.some(w => w === needle || (needle.length >= 3 && w.startsWith(needle)));
    };
    try {
      // 1. Live matching published profiles (users with public gardens, or direct handle/name match when searching)
      let userRows: any[] = [];
      try {
        userRows = cleanQ
          ? await many<any>(
              `SELECT u.id, u.handle, u.name, u.bio, u.picture,
                (SELECT COUNT(*) FROM rooms r WHERE r.user_id = u.id AND r.visibility = 'public' AND r.taken_down_at IS NULL) AS room_count
               FROM users u
               WHERE u.suspended_at IS NULL
                 AND (LOWER(u.handle) LIKE ? OR LOWER(u.name) LIKE ? OR LOWER(u.bio) LIKE ?
                      OR EXISTS (SELECT 1 FROM rooms r WHERE r.user_id = u.id AND r.visibility = 'public' AND r.taken_down_at IS NULL AND (LOWER(r.title) LIKE ? OR LOWER(r.note) LIKE ?)))
               ORDER BY CASE WHEN LOWER(u.handle) = ? THEN 0 WHEN LOWER(u.handle) LIKE ? THEN 1 ELSE 2 END, room_count DESC
               LIMIT 10`,
              like, like, like, like, like, lowerQ, `${lowerQ}%`,
            )
          : await many<any>(
              `SELECT u.id, u.handle, u.name, u.bio, u.picture,
                (SELECT COUNT(*) FROM rooms r WHERE r.user_id = u.id AND r.visibility = 'public' AND r.taken_down_at IS NULL) AS room_count
               FROM users u
               WHERE u.suspended_at IS NULL
                 AND EXISTS (SELECT 1 FROM rooms r WHERE r.user_id = u.id AND r.visibility = 'public' AND r.taken_down_at IS NULL)
               ORDER BY room_count DESC, u.created_at DESC
               LIMIT 8`,
            );
      } catch {
        userRows = cleanQ
          ? await many<any>(
              `SELECT u.id, u.handle, u.name, u.bio, '' AS picture,
                (SELECT COUNT(*) FROM rooms r WHERE r.user_id = u.id AND r.visibility = 'public' AND r.taken_down_at IS NULL) AS room_count
               FROM users u
               WHERE u.suspended_at IS NULL
                 AND (LOWER(u.handle) LIKE ? OR LOWER(u.name) LIKE ? OR LOWER(u.bio) LIKE ?)
               ORDER BY room_count DESC
               LIMIT 10`,
              like, like, like,
            )
          : [];
      }

      const directHandles: string[] = [];
      for (const u of userRows) {
        if (!u?.handle) continue;
        const handle = String(u.handle);
        const name = String(u.name || handle);
        const bio = String(u.bio || '');
        const isDirect = !lowerQ
          || handle.toLowerCase() === lowerQ
          || handle.toLowerCase().startsWith(lowerQ)
          || wordMatch(name, lowerQ);
        // For short queries like "red", require a whole-word/prefix match rather than substring inside unrelated words
        if (lowerQ && !isDirect && !wordMatch(bio, lowerQ)) {
          // Allow if user owns a public room whose title matches by word boundary
          const hasMatchingRoom = await many<{ n: number }>(
            `SELECT COUNT(*) AS n FROM rooms r WHERE r.user_id = ? AND r.visibility = 'public' AND r.taken_down_at IS NULL AND (LOWER(r.title) LIKE ? OR LOWER(r.note) LIKE ?)`,
            u.id, like, like,
          ).then(rows => Number(rows[0]?.n ?? 0) > 0).catch(() => false);
          if (!hasMatchingRoom) continue;
        }
        if (lowerQ && isDirect && Number(u.room_count ?? 0) > 0) directHandles.push(handle);
        const pic = typeof u.picture === 'string' && HASH_RE.test(u.picture) ? `/files/${u.picture}` : undefined;
        profiles.push({
          handle,
          name,
          bio: bio.slice(0, 140),
          ...(pic ? { avatarUrl: pic } : {}),
          roomCount: Number(u.room_count ?? 0),
          url: `/${encodeURIComponent(handle)}`,
        });
        if (profiles.length >= 6) break;
      }

      // 2. Live matching published public gardens (strict word-boundary match on title/note/slug/creator; avoids false substring hits like "red" in "featured")
      const roomRows = cleanQ
        ? await many<any>(
            `SELECT r.id, r.slug, r.title, r.note, u.handle, u.name,
              (SELECT COUNT(*) FROM blocks b WHERE b.room_id = r.id) AS count
             FROM rooms r JOIN users u ON u.id = r.user_id
             WHERE r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL
               AND (LOWER(r.title) LIKE ? OR LOWER(r.note) LIKE ? OR LOWER(r.slug) LIKE ? OR LOWER(u.handle) LIKE ? OR LOWER(u.name) LIKE ?)
             ORDER BY CASE WHEN LOWER(r.slug) = 'inbox' THEN 1 ELSE 0 END, count DESC, r.updated_at DESC
             LIMIT 12`,
            like, like, like, like, like,
          )
        : await many<any>(
            `SELECT r.id, r.slug, r.title, r.note, u.handle, u.name,
              (SELECT COUNT(*) FROM blocks b WHERE b.room_id = r.id) AS count
             FROM rooms r JOIN users u ON u.id = r.user_id
             WHERE r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL
               AND LOWER(r.slug) != 'inbox'
               AND (SELECT COUNT(*) FROM blocks b WHERE b.room_id = r.id) > 0
             ORDER BY count DESC, r.updated_at DESC
             LIMIT 8`,
          );

      for (const r of roomRows) {
        if (!r?.id || !r?.handle || !r?.slug) continue;
        if (lowerQ) {
          const hay = `${r.title ?? ''} ${r.note ?? ''} ${r.slug ?? ''} ${r.handle ?? ''} ${r.name ?? ''}`;
          const tokens = queryContentTokens(cleanQ);
          const ok = tokens.length > 0
            ? tokens.every(tok => wordMatch(hay, tok))
            : wordMatch(hay, lowerQ);
          if (!ok) continue;
        }
        const coverRows = await many<{ file: string }>(
          `SELECT b.file FROM blocks b LEFT JOIN files f ON f.hash = b.file
           WHERE b.room_id = ? AND b.file != '' AND (f.type IS NULL OR f.type NOT LIKE 'video/%')
           ORDER BY b.pos ASC LIMIT 3`,
          r.id,
        );
        const covers = coverRows.map(c => c.file).filter(h => HASH_RE.test(h)).map(h => `/files/${h}`);
        publicGardens.push({
          handle: String(r.handle),
          name: String(r.name || r.handle),
          slug: String(r.slug),
          title: String(r.title || r.slug),
          note: String(r.note || '').slice(0, 140),
          count: Number(r.count ?? 0),
          covers,
          url: `/${encodeURIComponent(String(r.handle))}/${encodeURIComponent(String(r.slug))}`,
        });
        if (publicGardens.length >= 6) break;
      }

      // 3. When searching directly for a live Ghast person/handle (e.g. "eoin" or "@eoinfr"), surface their public visual blocks right in the Explore masonry!
      if (lowerQ && directHandles.length > 0) {
        const targetHandles = directHandles.slice(0, 2);
        const ph = targetHandles.map(() => '?').join(',');
        const blockRows = await many<any>(
          `SELECT b.id, b.title, b.file, b.w, b.h, b.kind, f.type AS mime, r.slug, r.title AS room_title, u.handle, u.name
           FROM blocks b
           JOIN rooms r ON r.id = b.room_id
           JOIN users u ON u.id = r.user_id
           LEFT JOIN files f ON f.hash = b.file
           WHERE u.handle IN (${ph}) AND r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL
             AND b.file != ''
           ORDER BY CASE WHEN LOWER(r.slug) = 'inbox' THEN 1 ELSE 0 END, b.pos ASC
           LIMIT 24`,
          ...targetHandles,
        );
        for (const b of blockRows) {
          if (!b?.file || !HASH_RE.test(String(b.file))) continue;
          const mime = String(b.mime ?? '').toLowerCase();
          const isVideo = mime.startsWith('video/') || b.kind === 'film';
          const fileUrl = `/files/${b.file}`;
          profileBlocks.push({
            id: `disc-user-${b.handle}-${b.id}`,
            title: String(b.title || b.room_title || 'Untitled').slice(0, 180),
            creator: String(b.name || b.handle),
            source: 'staff',
            sourceLabel: `@${b.handle} · ${String(b.room_title || b.slug).slice(0, 24)}`,
            sourceUrl: `/${encodeURIComponent(String(b.handle))}/${encodeURIComponent(String(b.slug))}/${encodeURIComponent(String(b.id))}`,
            kind: isVideo ? 'video' : 'image',
            thumbUrl: fileUrl,
            mediaUrl: fileUrl,
            ...(isVideo ? { posterUrl: '' } : {}),
            ...(Number(b.w) > 0 && Number(b.h) > 0 ? { width: Math.round(Number(b.w)), height: Math.round(Number(b.h)) } : {}),
            palette: [],
            tags: cleanTags([String(b.handle), String(b.slug), ...(b.title ? String(b.title).toLowerCase().split(/\s+/) : [])]),
          });
        }
      }
    } catch {
      /* gracefully ignore when discovery runs against an isolated DB without users/rooms tables */
    }
    return { profiles, publicGardens, profileBlocks };
  }

  async function handleDiscover(req: Request, url: URL): Promise<Response> {
    if (req.method !== 'GET') return say(405, 'Only reading is allowed on discovery.');
    await d.hit(req, 'arenaIP');

    const q = (url.searchParams.get('q') ?? '').trim().slice(0, 120);
    const rawGarden = (url.searchParams.get('garden') ?? '').trim().toLowerCase();
    const garden: GardenHandle | undefined = isGardenHandle(rawGarden) ? rawGarden : undefined;
    const rawSource = (url.searchParams.get('source') ?? 'all').trim().toLowerCase();
    const source: 'all' | 'gardens' | 'arena' | 'film' | 'open' =
      rawSource === 'gardens' ? 'gardens'
        : rawSource === 'arena' ? 'arena'
          : rawSource === 'film' ? 'film'
            : rawSource === 'open' || rawSource === 'museums' ? 'open'
              : 'all';
    const colorHex = normalizeHex(url.searchParams.get('color'));
    const similarId = (url.searchParams.get('similar') ?? '').trim().slice(0, 120);
    const arenaChannel = (url.searchParams.get('arenaChannel') ?? '').trim().slice(0, 120);
    const rawLimit = Number(url.searchParams.get('limit') ?? '36');
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(60, Math.round(rawLimit))) : 36;
    const rawOffset = Number(url.searchParams.get('offset') ?? '0');
    const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.min(10_000, Math.floor(rawOffset))) : 0;

    const [gardens, community] = await Promise.all([
      buildGardenList(),
      similarId ? Promise.resolve({ profiles: [], publicGardens: [], profileBlocks: [] }) : searchProfilesAndGardens(q),
    ]);
    const gardenMeta = garden ? gardens.find(g => g.handle === garden) : undefined;
    // Detect direct Ghast person/handle search (e.g. "eoin", "@eoinfr") when the user has real public blocks so Wikimedia biography portraits don't pollute their search!
    const isDirectPersonQuery = Boolean(q) && community.profileBlocks.length >= 4 && !garden && source === 'all';

    // Similarity mode: find target across built-in catalog + D1 and rank all local items by CIELAB + Jaccard tags.
    if (similarId) {
      const dbAll = await loadDbItems();
      const pool = dedupeItems([...dbAll, ...BUILTIN_CATALOG]);
      const target = pool.find(i => i.id === similarId);
      let ranked: DiscoveryItem[];
      if (target) {
        ranked = pool
          .filter(i => i.id !== target.id && (!garden || i.garden === garden) && (source !== 'film' || i.kind === 'video'))
          .map(item => ({ item, score: similarityScore(target, item) }))
          .sort((a, b) => b.score - a.score)
          .map(x => x.item);
      } else {
        ranked = balanceByGarden(pool);
      }
      const pageItems = ranked.slice(offset, offset + limit);
      const payload: DiscoveryResponse = {
        gardens,
        items: pageItems,
        arenaChannels: [],
        profiles: [],
        publicGardens: [],
        total: ranked.length,
        hasMore: offset + pageItems.length < ranked.length,
      };
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': DISCOVER_CACHE_CONTROL,
          'access-control-allow-origin': '*',
          'x-content-type-options': 'nosniff',
        },
      });
    }

    // 1. Local Curated Staff Gardens + D1 discovery_items (instant, works offline)
    const wantLocal = source !== 'arena' && !arenaChannel;
    let localItems: DiscoveryItem[] = [];
    if (wantLocal) {
      const dbItems = await loadDbItems(garden, source === 'film', source === 'open');
      const builtInFiltered = BUILTIN_CATALOG.filter(i =>
        (!garden || i.garden === garden) &&
        (source !== 'film' || i.kind === 'video') &&
        (source !== 'open' || i.kind === 'image'),
      );
      const mergedLocal = dedupeItems([...builtInFiltered, ...dbItems]);
      if (q) {
        localItems = mergedLocal
          .map(item => ({ item, score: queryMatchesItem(item, q) }))
          .filter(x => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .map(x => x.item);
      } else {
        localItems = garden ? interleaveEditorial(mergedLocal) : balanceByGarden(mergedLocal);
        if (!garden && !colorHex && (source === 'all' || source === 'gardens')) {
          const heroCovers = new Set<string>();
          gardens.forEach(g => {
            for (const c of g.covers.slice(0, 3)) {
              if (c?.thumbUrl) heroCovers.add(c.thumbUrl);
            }
          });
          const isHeroCover = (item: DiscoveryItem) =>
            heroCovers.has(item.thumbUrl) || Boolean(item.posterUrl && heroCovers.has(item.posterUrl));
          const fresh = localItems.filter(i => !isHeroCover(i));
          const covers = localItems.filter(isHeroCover);
          // Push all visible Curated by Ghast triptych covers past page 1 (36 fresh items) so zero covers repeat in any column above the fold.
          const leadCount = Math.min(fresh.length, 36);
          localItems = [...fresh.slice(0, leadCount), ...covers, ...fresh.slice(leadCount)];
        }
      }
    }

    // 2. Live Federated Upstream Sources (parallel, 4s timeout each, graceful fallback)
    const arenaChannels: ArenaChannelHit[] = [];
    const upstreamItems: DiscoveryItem[] = [];
    const shouldFederate = source !== 'gardens' && !isDirectPersonQuery && (Boolean(q) || Boolean(garden) || Boolean(arenaChannel) || source === 'arena' || source === 'film' || source === 'open');

    if (shouldFederate) {
      const intent = extractQueryIntent(q);
      const effectiveQ = q || gardenMeta?.defaultQuery || (
        source === 'film' ? 'waves clouds rain' : source === 'arena' ? 'visual design' : 'architecture light print'
      );
      const arenaQ = q || (garden ? ARENA_GARDEN_QUERY[garden] : 'visual design');
      const tasks: Promise<void>[] = [];

      // Art Institute of Chicago CC0
      if (!arenaChannel && (source === 'all' || source === 'open')) {
        if (garden !== 'film') {
          tasks.push(
            fetchArtic(d.fetch, d.userAgent, effectiveQ, garden, timeoutMs).then(list => {
              upstreamItems.push(...list);
            }),
          );
        }
      }

      // Cleveland Museum of Art CC0
      if (!arenaChannel && (source === 'all' || source === 'open')) {
        if (garden !== 'film') {
          tasks.push(
            fetchCleveland(d.fetch, d.userAgent, effectiveQ, garden, timeoutMs).then(list => {
              upstreamItems.push(...list);
            }),
          );
        }
      }

      // Metropolitan Museum of Art Open Access CC0
      if (!arenaChannel && q && (source === 'all' || source === 'open') && garden !== 'film' && !intent.wantVideo) {
        tasks.push(
          fetchMet(d.fetch, d.userAgent, effectiveQ, garden, timeoutMs, offset).then(list => {
            upstreamItems.push(...list);
          }),
        );
      }

      // Live Are.na Public Search Pass-Through (+ channel contents fallback & direct channel browse)
      if (source === 'all' || source === 'arena' || arenaChannel) {
        tasks.push(
          fetchArena(d.fetch, d.userAgent, arenaQ, garden, timeoutMs, arenaChannel || undefined).then(res => {
            upstreamItems.push(...res.items);
            arenaChannels.push(...res.channels);
          }),
        );
      }

      // Wikimedia Commons Open Media (videos for film or video-intent queries, photos for open/search)
      if (!arenaChannel && (source === 'film' || garden === 'film' || (q && intent.wantVideo && source === 'all'))) {
        tasks.push(
          fetchWikimedia(d.fetch, d.userAgent, effectiveQ, 'video', garden ?? 'film', timeoutMs, offset).then(list => {
            upstreamItems.push(...list);
          }),
        );
      } else if (!arenaChannel && q && (source === 'all' || source === 'open')) {
        tasks.push(
          fetchWikimedia(d.fetch, d.userAgent, effectiveQ, 'image', garden, timeoutMs, offset).then(list => {
            upstreamItems.push(...list);
          }),
        );
      }

      // Optional Pexels / Pixabay / Unsplash API Hooks (only active when secrets are configured)
      if (!arenaChannel && d.pexelsKey) {
        if (source === 'film' || garden === 'film' || (source === 'all' && q)) {
          tasks.push(
            fetchPexels(d.fetch, d.userAgent, d.pexelsKey, effectiveQ, 'video', garden ?? (source === 'film' ? 'film' : undefined), timeoutMs).then(list => {
              upstreamItems.push(...list);
            }),
          );
        }
        if (source !== 'film' && garden !== 'film' && source !== 'arena') {
          tasks.push(
            fetchPexels(d.fetch, d.userAgent, d.pexelsKey, effectiveQ, 'image', garden, timeoutMs).then(list => {
              upstreamItems.push(...list);
            }),
          );
        }
      }
      if (!arenaChannel && d.pixabayKey && source !== 'arena') {
        const pixKind = source === 'film' || garden === 'film' ? 'video' : 'image';
        tasks.push(
          fetchPixabay(d.fetch, d.userAgent, d.pixabayKey, effectiveQ, pixKind, garden, timeoutMs).then(list => {
            upstreamItems.push(...list);
          }),
        );
      }
      if (!arenaChannel && d.unsplashKey && source !== 'film' && garden !== 'film' && source !== 'arena') {
        tasks.push(
          fetchUnsplash(d.fetch, d.userAgent, d.unsplashKey, effectiveQ, garden, timeoutMs).then(list => {
            upstreamItems.push(...list);
          }),
        );
      }

      await Promise.allSettled(tasks);
    }

    // 3. Merge, deduplicate, score unified search relevance, apply diversity cap, and optionally rank/filter by CIELAB ΔE colour distance
    let items = dedupeItems([...community.profileBlocks, ...localItems, ...upstreamItems]);
    if (source === 'film') {
      items = items.filter(i => i.kind === 'video');
    }

    // Blend live contemporary Are.na visual blocks prominently into the top 8 of any non-film garden topic.
    if (!q && !arenaChannel && garden && garden !== 'film' && source === 'all') {
      const arenaUpstream = upstreamItems.filter(i => i.source === 'arena');
      const otherUpstream = upstreamItems.filter(i => i.source !== 'arena');
      if (arenaUpstream.length > 0) {
        const blended: DiscoveryItem[] = [];
        let li = 0;
        let ai = 0;
        let oi = 0;
        while (li < 2 && li < localItems.length) blended.push(localItems[li++]);
        while (ai < arenaUpstream.length || li < localItems.length || oi < otherUpstream.length) {
          if (ai < arenaUpstream.length) blended.push(arenaUpstream[ai++]);
          if (li < localItems.length) blended.push(localItems[li++]);
          if (ai < arenaUpstream.length && blended.length < 18) blended.push(arenaUpstream[ai++]);
          if (li < localItems.length) blended.push(localItems[li++]);
          if (oi < otherUpstream.length && blended.length >= 8) blended.push(otherUpstream[oi++]);
        }
        items = dedupeItems([...community.profileBlocks, ...blended]);
      }
    }

    if (q && !arenaChannel && source !== 'arena') {
      const intent = extractQueryIntent(q);
      const rescored = items.map((item, idx) => {
        const isUserBlock = item.id.startsWith('disc-user-');
        if (isUserBlock) {
          return { item, idx, score: 12.0 + (intent.wantVideo && item.kind === 'video' ? 4.0 : 0) };
        }
        const rel = queryMatchesItem(item, q);
        const upstreamFloor = item.source === 'pexels' || item.source === 'unsplash' || item.source === 'pixabay'
          ? 4.6
          : item.source === 'arena'
            ? 3.2
            : item.source === 'cleveland'
              ? 1.5
              : item.source === 'artic'
                ? 0.25
                : 0.7;
        const base = Math.max(rel, upstreamFloor);
        const videoBonus = intent.wantVideo && item.kind === 'video' ? 4.0 : 0;
        const qualityPenalty = searchNoisePenalty(item, q);
        return { item, idx, score: base + videoBonus + qualityPenalty };
      });
      rescored.sort((a, b) => {
        if (Math.abs(b.score - a.score) > 0.05) return b.score - a.score;
        return a.idx - b.idx;
      });
      items = diversifySearchResults(rescored.map(x => x.item));
    }

    if (colorHex) {
      const targetLab = hexToLab(colorHex);
      const scored = items
        .map(item => ({ item, dist: paletteDistance(item.palette, targetLab) }))
        .filter(x => Number.isFinite(x.dist))
        .sort((a, b) => {
          if (Math.abs(a.dist - b.dist) > 0.001) return a.dist - b.dist;
          return (a.item.source === 'staff' ? 0 : 1) - (b.item.source === 'staff' ? 0 : 1);
        });
      const tight = scored.filter(x => x.dist <= 30);
      const medium = scored.filter(x => x.dist <= 42);
      items = (tight.length >= 6 ? tight : medium.length >= 4 ? medium : scored).map(x => x.item);
    }

    const total = items.length;
    const pageItems = items.slice(offset, offset + limit);

    const payload: DiscoveryResponse = {
      gardens,
      items: pageItems,
      arenaChannels: arenaChannels.slice(0, 6),
      profiles: community.profiles,
      publicGardens: community.publicGardens,
      total,
      hasMore: offset + pageItems.length < total,
    };

    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': DISCOVER_CACHE_CONTROL,
        'access-control-allow-origin': '*',
        'x-content-type-options': 'nosniff',
      },
    });
  }

  return async function api(req: Request, parts: string[], url: URL): Promise<Response> {
    if (parts.length === 0) return handleDiscover(req, url);
    if (parts.length === 1 && parts[0] === 'media') return handleMediaProxy(req, url);
    return say(404, 'There is nothing at that discovery address.');
  };
}
