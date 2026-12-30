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
  /** Who keeps this curated garden. */
  owner: string;
  /** When the garden was last tended, as an ISO date. */
  updatedAt: string;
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

export interface VectorizeLike {
  query: (
    vector: number[],
    opts?: { topK?: number; returnMetadata?: boolean | 'all' | 'indexed' },
  ) => Promise<{ matches?: Array<{ id: string; score: number }> }>;
  getByIds?: (ids: string[]) => Promise<Array<{ id: string; values?: number[] }>>;
}

export interface WorkersAiLike {
  run: (model: string, input: Record<string, unknown>) => Promise<{ data?: number[][] }>;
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
  vectorize?: VectorizeLike;
  ai?: WorkersAiLike;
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
    note: 'Rain-slick streetlamps, blue-hour windows, fog lamps, and low afternoon sun on plaster.',
    palette: ['#e4964c', '#1f2b38', '#f2e7d5'],
    tags: ['light', 'shadow', 'dusk', 'mist', 'glow', 'atmosphere', 'photography', 'twilight', 'golden', 'night'],
    defaultQuery: 'moonlight twilight rain window',
    owner: 'Ghast',
    updatedAt: '2026-12-01',
  },
  {
    handle: 'architecture',
    title: 'Architecture',
    note: 'Civic stone facades, cast concrete courtyards, ironwork ornament, domes, and drawn elevations.',
    palette: ['#8c7d6d', '#3a4654', '#ded6c9'],
    tags: ['architecture', 'facade', 'ornament', 'elevation', 'stone', 'ironwork', 'concrete', 'courtyard', 'pavilion', 'spatial'],
    defaultQuery: 'architectural facade elevation ornament',
    owner: 'Ghast',
    updatedAt: '2026-12-01',
  },
  {
    handle: 'film',
    title: 'Film',
    note: 'Quiet open-license moving plates: ocean swell, falling rain, drifting cloud decks, and wind in grass.',
    palette: ['#3d5c6c', '#c8834b', '#1b222a'],
    tags: ['film', 'video', 'loop', 'motion', 'water', 'clouds', 'cinema', 'still', 'camera', '16mm'],
    defaultQuery: 'waves clouds rain stream',
    owner: 'Ghast',
    updatedAt: '2026-12-01',
  },
  {
    handle: 'print',
    title: 'Print',
    note: 'Woodblocks, Swiss posters, lithographs, flat ink planes, and unhurried book design.',
    palette: ['#2c4a6b', '#d95436', '#e8d7b5'],
    tags: ['print', 'woodblock', 'poster', 'lithograph', 'ink', 'paper', 'editorial', 'design', 'book', 'risograph'],
    defaultQuery: 'woodblock poster lithograph print',
    owner: 'Ghast',
    updatedAt: '2026-12-01',
  },
  {
    handle: 'interiors',
    title: 'Interiors',
    note: 'Sunlit studios, bentwood chairs, leaded glass, oak shelving, and woven textile swatches.',
    palette: ['#c9a56b', '#4d6a5c', '#e6dfd1'],
    tags: ['interiors', 'room', 'chair', 'furniture', 'window', 'textile', 'studio', 'wood', 'lighting', 'minimal'],
    defaultQuery: 'interior room chair stained glass',
    owner: 'Ghast',
    updatedAt: '2026-12-01',
  },
  {
    handle: 'objects',
    title: 'Objects',
    note: 'Wheel-thrown tea bowls, glazed stoneware, machined metal, and everyday tools built to outlast trends.',
    palette: ['#9e4e34', '#2c6b64', '#d7cbb9'],
    tags: ['objects', 'ceramic', 'vessel', 'metalwork', 'craft', 'stoneware', 'industrial', 'product', 'pottery', 'tool'],
    defaultQuery: 'ceramic vessel tea bowl stoneware',
    owner: 'Ghast',
    updatedAt: '2026-12-01',
  },
  {
    handle: 'nature',
    title: 'Nature',
    note: 'Pressed botanical plates, alpine water, ink-black pines, moss, and quiet northern coastline.',
    palette: ['#3c6b53', '#527894', '#d98a5b'],
    tags: ['nature', 'botanical', 'water', 'mountain', 'flora', 'landscape', 'coast', 'forest', 'garden', 'moss'],
    defaultQuery: 'botanical water lilies landscape flower',
    owner: 'Ghast',
    updatedAt: '2026-12-01',
  },
  {
    handle: 'type',
    title: 'Type',
    note: 'Foundry specimens, grotesque alphabets, engraved letterforms, editorial grids, and optical sizing.',
    palette: ['#1e1d1b', '#c9382a', '#efe8da'],
    tags: ['type', 'typography', 'specimen', 'alphabet', 'lettering', 'grid', 'serif', 'sans', 'wordmark', 'design'],
    defaultQuery: 'typography specimen alphabet lettering',
    owner: 'Ghast',
    updatedAt: '2026-12-01',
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
  const endpoint = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(gsrsearch)}&gsrlimit=12${offsetParam}&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=960&format=json`;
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
    if (kind === 'image' && typeof info.width === 'number' && info.width > 960 && /\/960px-/.test(thumbRaw)) {
      mediaRaw = thumbRaw;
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

// Curated v4 HTTP-200 verified, >=720p, Pillow-palette-extracted open-access catalog.
export const CURATED_D1_SEEDS: readonly CompactSeed[] = [
  ["disc-wm-8824378",0,"James Turrell-Zuoz-048","Kamahele",0,"File:James_Turrell-Zuoz-048.jpg","thumb/e/e0/James_Turrell-Zuoz-048.jpg/960px-James_Turrell-Zuoz-048.jpg","",1863,1397,"#85afe4","#5b594e","#a7c2e2","light,image,installation,shadow,neon,james,turrell"],
  ["disc-wm-8824401",0,"James Turrell-Zuoz-056","Kamahele",0,"File:James_Turrell-Zuoz-056.jpg","thumb/5/57/James_Turrell-Zuoz-056.jpg/960px-James_Turrell-Zuoz-056.jpg","",1836,1377,"#7a7c78","#5d5f56","#444840","light,image,installation,shadow,neon,james,turrell"],
  ["disc-wm-11329361",0,"James Turrell Second Wind 2005","Elechan",0,"File:James_Turrell_Second_Wind_2005.JPG","thumb/4/49/James_Turrell_Second_Wind_2005.JPG/960px-James_Turrell_Second_Wind_2005.JPG","",4320,3240,"#1c1c1d","#3e3838","#181518","light,image,installation,shadow,neon,james,turrell"],
  ["disc-wm-14784861",0,"Outside in by James Turrell evening program","SSimon",0,"File:Outside_in_by_James_Turrell_evening_program.jpg","thumb/e/ef/Outside_in_by_James_Turrell_evening_program.jpg/960px-Outside_in_by_James_Turrell_evening_program.jpg","",1920,1080,"#010000","#7f807b","#0437c4","light,image,installation,shadow,neon,james,turrell"],
  ["disc-wm-28486302",0,"James Turrell At the Guggenheim 2013 NYC Shankbone","David Shankbone",0,"File:James_Turrell_At_the_Guggenheim_2013_NYC_Shankbone.jpg","thumb/5/5e/James_Turrell_At_the_Guggenheim_2013_NYC_Shankbone.jpg/960px-James_Turrell_At_the_Guggenheim_2013_NYC_Shankbone.jpg","",4896,3264,"#fe484e","#fddeab","#fe5f6a","light,image,installation,shadow,neon,james,turrell"],
  ["disc-wm-97367911",0,"James turrell (19420578394)","Dean Hochman",0,"File:James_turrell_(19420578394).jpg","thumb/8/8c/James_turrell_%2819420578394%29.jpg/960px-James_turrell_%2819420578394%29.jpg","",3643,2732,"#010087","#0289fc","#03bcfc","light,image,installation,shadow,neon,james,turrell"],
  ["disc-wm-7404469",0,"Olafur Eliasson Marstallplatz","Cholo Aleman",0,"File:Olafur_Eliasson_Marstallplatz.jpg","thumb/3/39/Olafur_Eliasson_Marstallplatz.jpg/960px-Olafur_Eliasson_Marstallplatz.jpg","",3478,2724,"#4e5d6a","#c4e5ff","#464a4d","light,image,installation,shadow,neon,olafur,eliasson"],
  ["disc-wm-8542500",0,"Olafur Eliasson Malmo","Boberger . Phot: Bengt Oberger",0,"File:Olafur_Eliasson_Malmo.JPG","thumb/a/a6/Olafur_Eliasson_Malmo.JPG/960px-Olafur_Eliasson_Malmo.JPG","",3872,2592,"#735e41","#d7dbde","#9f927b","light,image,installation,shadow,neon,olafur,eliasson"],
  ["disc-wm-45559643",0,"Olafur Eliasson 2015","Vogler",0,"File:Olafur_Eliasson_2015.jpg","thumb/3/31/Olafur_Eliasson_2015.jpg/960px-Olafur_Eliasson_2015.jpg","",2040,2800,"#2a251f","#e7c9a4","#b68455","light,image,installation,shadow,neon,olafur,eliasson"],
  ["disc-wm-51073134",0,"Olafur Eliasson in 2015","Frankie Fouganthin",0,"File:Olafur_Eliasson_in_2015.jpg","2/2b/Olafur_Eliasson_in_2015.jpg","",727,900,"#b8b8b8","#404040","#f2f2f2","light,image,installation,shadow,neon,olafur,eliasson"],
  ["disc-wm-54408976",0,"Umschreibung by Olafur Eliasson, Munich, December 2016 -01","Martin Falbisoner",0,"File:Umschreibung_by_Olafur_Eliasson,_Munich,_December_2016_-01.jpg","thumb/f/fc/Umschreibung_by_Olafur_Eliasson%2C_Munich%2C_December_2016_-01.jpg/960px-Umschreibung_by_Olafur_Eliasson%2C_Munich%2C_December_2016_-01.jpg","",3808,3537,"#a4906c","#5b4c37","#947a54","light,image,installation,shadow,neon,olafur,eliasson"],
  ["disc-wm-54408978",0,"Umschreibung by Olafur Eliasson, Munich, December 2016 -02","Martin Falbisoner",0,"File:Umschreibung_by_Olafur_Eliasson,_Munich,_December_2016_-02.jpg","thumb/9/91/Umschreibung_by_Olafur_Eliasson%2C_Munich%2C_December_2016_-02.jpg/960px-Umschreibung_by_Olafur_Eliasson%2C_Munich%2C_December_2016_-02.jpg","",3822,3822,"#988560","#221716","#6c553a","light,image,installation,shadow,neon,olafur,eliasson"],
  ["disc-wm-19489098",0,"Unititled (Corner Piece) by Dan Flavin, Tate Liverpool","Rept0n1x",0,"File:Unititled_(Corner_Piece)_by_Dan_Flavin,_Tate_Liverpool.jpg","thumb/a/ab/Unititled_%28Corner_Piece%29_by_Dan_Flavin%2C_Tate_Liverpool.jpg/960px-Unititled_%28Corner_Piece%29_by_Dan_Flavin%2C_Tate_Liverpool.jpg","",3240,4320,"#6e4c1a","#815a37","#4a320d","light,image,installation,shadow,neon,dan,flavin"],
  ["disc-wm-23281877",0,"DanFlavinLightsMUMOKvienna","Anton-kurt",0,"File:DanFlavinLightsMUMOKvienna.jpg","thumb/7/77/DanFlavinLightsMUMOKvienna.jpg/960px-DanFlavinLightsMUMOKvienna.jpg","",3168,4752,"#71737f","#5c5f68","#9c9794","light,image,installation,shadow,neon,dan,flavin"],
  ["disc-wm-28718944",0,"Richmond Hall sign, Menil Collection, Houston, Texas - 20130915","Jacklee .",0,"File:Richmond_Hall_sign,_Menil_Collection,_Houston,_Texas_-_20130915.JPG","thumb/8/8c/Richmond_Hall_sign%2C_Menil_Collection%2C_Houston%2C_Texas_-_20130915.JPG/960px-Richmond_Hall_sign%2C_Menil_Collection%2C_Houston%2C_Texas_-_20130915.JPG","",3872,2592,"#5f6460","#7e8b6a","#42483c","light,image,installation,shadow,neon,dan,flavin"],
  ["disc-wm-28718952",0,"Dan Flavin, Untitled (1996) at Richmond Hall, Menil Collection, Houston, Texas - 20130915-01","Dan Flavin",0,"File:Dan_Flavin,_Untitled_(1996)_at_Richmond_Hall,_Menil_Collection,_Houston,_Texas_-_20130915-01.JPG","thumb/0/00/Dan_Flavin%2C_Untitled_%281996%29_at_Richmond_Hall%2C_Menil_Collection%2C_Houston%2C_Texas_-_20130915-01.JPG/960px-Dan_Flavin%2C_Untitled_%281996%29_at_Richmond_Hall%2C_Menil_Collection%2C_Houston%2C_Texas_-_20130915-01.JPG","",3872,2592,"#86878d","#d2d8e7","#4d5056","light,image,installation,shadow,neon,dan,flavin"],
  ["disc-wm-28718955",0,"Dan Flavin, Untitled (1996) at Richmond Hall, Menil Collection, Houston, Texas - 20130915-02","Dan Flavin",0,"File:Dan_Flavin,_Untitled_(1996)_at_Richmond_Hall,_Menil_Collection,_Houston,_Texas_-_20130915-02.JPG","thumb/f/fc/Dan_Flavin%2C_Untitled_%281996%29_at_Richmond_Hall%2C_Menil_Collection%2C_Houston%2C_Texas_-_20130915-02.JPG/960px-Dan_Flavin%2C_Untitled_%281996%29_at_Richmond_Hall%2C_Menil_Collection%2C_Houston%2C_Texas_-_20130915-02.JPG","",3872,2592,"#747376","#9eb4be","#bcc3d6","light,image,installation,shadow,neon,dan,flavin"],
  ["disc-wm-33273341",0,"\" 14 - ITALY - Dan Flavin in Milan - Chiesa di Santa Maria Annunciata in Chiesa Rossa church - LED lightning - color emotion - colorful","Pava (Milano)",0,"File:%22_14_-_ITALY_-_Dan_Flavin_in_Milan_-_Chiesa_di_Santa_Maria_Annunciata_in_Chiesa_Rossa_church_-_LED_lightning_-_color_emotion_-_colorful.jpg","thumb/7/77/%22_14_-_ITALY_-_Dan_Flavin_in_Milan_-_Chiesa_di_Santa_Maria_Annunciata_in_Chiesa_Rossa_church_-_LED_lightning_-_color_emotion_-_colorful.jpg/960px-%22_14_-_ITALY_-_Dan_Flavin_in_Milan_-_Chiesa_di_Santa_Maria_Annunciata_in_Chiesa_Rossa_church_-_LED_lightning_-_color_emotion_-_colorful.jpg","",2592,1456,"#01c9f6","#051861","#2447b2","light,image,installation,shadow,neon,dan,flavin"],
  ["disc-wm-1818784",0,"Sakuraya Personal Computer shop Shinjuku Tokyo","Kure",0,"File:Sakuraya_Personal_Computer_shop_Shinjuku_Tokyo.jpg","2/23/Sakuraya_Personal_Computer_shop_Shinjuku_Tokyo.jpg","",800,967,"#e32114","#000200","#a8ada7","light,image,installation,shadow,neon,shinjuku,night"],
  ["disc-wm-1818891",0,"Sakurayar WatchKAN Shinjuku Tokyo","Kure",0,"File:Sakurayar_WatchKAN_Shinjuku_Tokyo.jpg","6/69/Sakurayar_WatchKAN_Shinjuku_Tokyo.jpg","",800,1219,"#000200","#121b14","#88211d","light,image,installation,shadow,neon,shinjuku,night"],
  ["disc-wm-5399089",0,"Shinjuku by Night","Fboas",0,"File:Shinjuku_by_Night.jpg","thumb/8/88/Shinjuku_by_Night.jpg/960px-Shinjuku_by_Night.jpg","",3888,2592,"#0d0d06","#3a2816","#524333","light,image,installation,shadow,neon,shinjuku,night"],
  ["disc-wm-9981754",0,"Shinjuku Kabukicho Entrance","Ray Tsang from Irvine, USA",0,"File:Shinjuku_Kabukicho_Entrance.jpg","thumb/3/36/Shinjuku_Kabukicho_Entrance.jpg/960px-Shinjuku_Kabukicho_Entrance.jpg","",2048,1536,"#0f080b","#876051","#cebeaa","light,image,installation,shadow,neon,shinjuku,night"],
  ["disc-wm-80020485",0,"Colorful neon street signs in Kabukichō, Shinjuku, Tokyo","Basile Morin",0,"File:Colorful_neon_street_signs_in_Kabukich%C5%8D,_Shinjuku,_Tokyo.jpg","thumb/d/dc/Colorful_neon_street_signs_in_Kabukich%C5%8D%2C_Shinjuku%2C_Tokyo.jpg/960px-Colorful_neon_street_signs_in_Kabukich%C5%8D%2C_Shinjuku%2C_Tokyo.jpg","",6521,4347,"#29221f","#403b33","#726254","light,image,installation,shadow,neon,shinjuku,night"],
  ["disc-wm-80483162",0,"Green and yellow taxi at night in Yasukuni-dori Avenue, Shinjuku, Tokyo","Basile Morin",0,"File:Green_and_yellow_taxi_at_night_in_Yasukuni-dori_Avenue,_Shinjuku,_Tokyo.jpg","thumb/9/9a/Green_and_yellow_taxi_at_night_in_Yasukuni-dori_Avenue%2C_Shinjuku%2C_Tokyo.jpg/960px-Green_and_yellow_taxi_at_night_in_Yasukuni-dori_Avenue%2C_Shinjuku%2C_Tokyo.jpg","",4521,3391,"#110e12","#4b3b31","#61594c","light,image,installation,shadow,neon,shinjuku,night"],
  ["disc-wm-31724346",0,"Laika ac Shibuya in the Rain (7532438972)","Laika ac from USA This photo was taken with Canon EOS 550D",0,"File:Laika_ac_Shibuya_in_the_Rain_(7532438972).jpg","thumb/c/cb/Laika_ac_Shibuya_in_the_Rain_%287532438972%29.jpg/960px-Laika_ac_Shibuya_in_the_Rain_%287532438972%29.jpg","",5184,3456,"#776f71","#6d8ebc","#504c53","light,image,installation,shadow,neon,shibuya,night,rain"],
  ["disc-wm-33753003",0,"Umbrellas at Shibuya Crossing NHK ga kawaru in Mar 2010 (2)","Richard Giles This photo was taken with Canon EOS 350D",0,"File:Umbrellas_at_Shibuya_Crossing_NHK_ga_kawaru_in_Mar_2010_(2).jpg","thumb/0/09/Umbrellas_at_Shibuya_Crossing_NHK_ga_kawaru_in_Mar_2010_%282%29.jpg/960px-Umbrellas_at_Shibuya_Crossing_NHK_ga_kawaru_in_Mar_2010_%282%29.jpg","",3456,2298,"#756d64","#202124","#3f3f40","light,image,installation,shadow,neon,shibuya,night,rain"],
  ["disc-wm-40604076",0,"Tokyo (16204487106)","Moyan Brenn from Italy",0,"File:Tokyo_(16204487106).jpg","thumb/9/9f/Tokyo_%2816204487106%29.jpg/960px-Tokyo_%2816204487106%29.jpg","",3840,2239,"#8f7565","#09070e","#719da9","light,image,installation,shadow,neon,shibuya,night,rain"],
  ["disc-wm-40604127",0,"Tokyo (16230379595)","Moyan Brenn from Italy",0,"File:Tokyo_(16230379595).jpg","thumb/5/5f/Tokyo_%2816230379595%29.jpg/960px-Tokyo_%2816230379595%29.jpg","",3840,2291,"#0b0817","#2a4b6b","#70796d","light,image,installation,shadow,neon,shibuya,night,rain"],
  ["disc-wm-44360406",0,"Shibuya Crossing at night (14738088849)","nicelife_bs This photo was taken with Canon EOS 7D",0,"File:Shibuya_Crossing_at_night_(14738088849).jpg","thumb/3/33/Shibuya_Crossing_at_night_%2814738088849%29.jpg/960px-Shibuya_Crossing_at_night_%2814738088849%29.jpg","",2500,1481,"#6e7173","#0d2325","#040c0e","light,image,installation,shadow,neon,shibuya,night,rain"],
  ["disc-wm-52326628",0,"禁モンスト 2016-10 (29738641514)","sodai gomi",0,"File:%E7%A6%81%E3%83%A2%E3%83%B3%E3%82%B9%E3%83%88_2016-10_(29738641514).jpg","thumb/0/04/%E7%A6%81%E3%83%A2%E3%83%B3%E3%82%B9%E3%83%88_2016-10_%2829738641514%29.jpg/960px-%E7%A6%81%E3%83%A2%E3%83%B3%E3%82%B9%E3%83%88_2016-10_%2829738641514%29.jpg","",2400,1600,"#0b0c0a","#5a524a","#3b342d","light,image,installation,shadow,neon,shibuya,night,rain"],
  ["disc-wm-24520072",0,"Nathan Road, Hong Kong (5242187381)","yeowatzup",0,"File:Nathan_Road,_Hong_Kong_(5242187381).jpg","thumb/f/fd/Nathan_Road%2C_Hong_Kong_%285242187381%29.jpg/960px-Nathan_Road%2C_Hong_Kong_%285242187381%29.jpg","",3888,2592,"#190e1b","#35343f","#aba98e","light,image,installation,shadow,neon,hong,kong,night"],
  ["disc-wm-27753525",0,"Hong Kong, Night in Nathan Road IMG 4785","Deror_avi",0,"File:Hong_Kong,_Night_in_Nathan_Road_IMG_4785.JPG","thumb/1/16/Hong_Kong%2C_Night_in_Nathan_Road_IMG_4785.JPG/960px-Hong_Kong%2C_Night_in_Nathan_Road_IMG_4785.JPG","",5184,3456,"#271925","#534051","#cdc7a3","light,image,installation,shadow,neon,hong,kong,night"],
  ["disc-wm-27753537",0,"Hong Kong, Night in Nathan Road IMG 4786","Deror_avi",0,"File:Hong_Kong,_Night_in_Nathan_Road_IMG_4786.JPG","thumb/6/6a/Hong_Kong%2C_Night_in_Nathan_Road_IMG_4786.JPG/960px-Hong_Kong%2C_Night_in_Nathan_Road_IMG_4786.JPG","",3456,5184,"#0a080a","#221f24","#522834","light,image,installation,shadow,neon,hong,kong,night"],
  ["disc-wm-29404914",0,"Neon lights, Nathan Road, Hong Kong","Daniel Case",0,"File:Neon_lights,_Nathan_Road,_Hong_Kong.jpg","thumb/b/b0/Neon_lights%2C_Nathan_Road%2C_Hong_Kong.jpg/960px-Neon_lights%2C_Nathan_Road%2C_Hong_Kong.jpg","",3216,4288,"#2a191e","#0c090c","#6e3239","light,image,installation,shadow,neon,hong,kong,night"],
  ["disc-wm-29426840",0,"Hong Kong in the night","Wilfredo Rodríguez (Wilfredor)",0,"File:Hong_Kong_in_the_night.jpg","thumb/2/29/Hong_Kong_in_the_night.jpg/960px-Hong_Kong_in_the_night.jpg","",3521,2037,"#000000","#604a3a","#26201d","light,image,installation,shadow,neon,hong,kong,night"],
  ["disc-wm-52066886",0,"Doutonbori, Osaka (6797975549)","GoToVan",0,"File:Doutonbori,_Osaka_(6797975549).jpg","thumb/4/40/Doutonbori%2C_Osaka_%286797975549%29.jpg/960px-Doutonbori%2C_Osaka_%286797975549%29.jpg","",3744,5616,"#151413","#b1d5de","#5d4c45","light,image,installation,shadow,neon,dotonbori,night,reflection"],
  ["disc-wm-74049208",0,"Osaka Tonbori River (135268307)","Harald Johnsen",0,"File:Osaka_Tonbori_River_(135268307).jpeg","thumb/6/64/Osaka_Tonbori_River_%28135268307%29.jpeg/960px-Osaka_Tonbori_River_%28135268307%29.jpeg","",2048,1365,"#656553","#16141a","#3f473e","light,image,installation,shadow,neon,dotonbori,night,reflection"],
  ["disc-wm-26229290",0,"Sun and shadow over the fields in Drenthe, Hooghalen","FotoDutch",0,"File:Sun_and_shadow_over_the_fields_in_Drenthe,_Hooghalen.jpg","thumb/4/47/Sun_and_shadow_over_the_fields_in_Drenthe%2C_Hooghalen.jpg/960px-Sun_and_shadow_over_the_fields_in_Drenthe%2C_Hooghalen.jpg","",3456,2592,"#526b1e","#cdcbc7","#6f7f27","light,image,installation,shadow,neon,sunlight,concrete"],
  ["disc-wm-72339960",0,"In the evening","Sankar Sai surya",0,"File:In_the_evening.jpg","thumb/2/2c/In_the_evening.jpg/960px-In_the_evening.jpg","",2448,3264,"#a99f72","#d3c08a","#653f4c","light,image,installation,shadow,neon,sunlight,concrete"],
  ["disc-wm-97254092",0,"Free photo of Amsterdam picture of a residential buildings, floor level in October, The Netherlands (30413736220)","Fons Heijnsbroek from Amsterdam, Netherlands",0,"File:Free_photo_of_Amsterdam_picture_of_a_residential_buildings,_floor_level_in_October,_The_Netherlands_(30413736220).png","thumb/4/48/Free_photo_of_Amsterdam_picture_of_a_residential_buildings%2C_floor_level_in_October%2C_The_Netherlands_%2830413736220%29.png/960px-Free_photo_of_Amsterdam_picture_of_a_residential_buildings%2C_floor_level_in_October%2C_The_Netherlands_%2830413736220%29.png","",3264,2448,"#5e666e","#a9aaa5","#272520","light,image,installation,shadow,neon,sunlight,concrete"],
  ["disc-wm-130004910",0,"Entrance-1030125, Phoenix Park, Dublin, Ireland","Leimanbhradain",0,"File:Entrance-1030125,_Phoenix_Park,_Dublin,_Ireland.jpg","thumb/1/11/Entrance-1030125%2C_Phoenix_Park%2C_Dublin%2C_Ireland.jpg/960px-Entrance-1030125%2C_Phoenix_Park%2C_Dublin%2C_Ireland.jpg","",4896,3672,"#384651","#5d8dc0","#1d211d","light,image,installation,shadow,neon,sunlight,concrete"],
  ["disc-wm-146621349",0,"Sign-1130078, Dunboyne, Co. Meath, Ireland","Leimanbhradain",0,"File:Sign-1130078,_Dunboyne,_Co._Meath,_Ireland.jpg","thumb/6/66/Sign-1130078%2C_Dunboyne%2C_Co._Meath%2C_Ireland.jpg/960px-Sign-1130078%2C_Dunboyne%2C_Co._Meath%2C_Ireland.jpg","",4896,3672,"#757369","#1f2221","#070908","light,image,installation,shadow,neon,sunlight,concrete"],
  ["disc-wm-181580515",0,"Ukraine, Kyyivska, Prypyat, Prypiat - Logistics Platform WMID3923623","Andy_Smith_Leo",0,"File:Ukraine,_Kyyivska,_Prypyat,_Prypiat_-_Logistics_Platform_WMID3923623.jpg","thumb/b/b4/Ukraine%2C_Kyyivska%2C_Prypyat%2C_Prypiat_-_Logistics_Platform_WMID3923623.jpg/960px-Ukraine%2C_Kyyivska%2C_Prypyat%2C_Prypiat_-_Logistics_Platform_WMID3923623.jpg","",4288,2848,"#252824","#435b3b","#070b09","light,image,installation,shadow,neon,sunlight,concrete"],
  ["disc-wm-82650561",0,"Sumer City (117013817)","Aleksa Talevski",0,"File:Sumer_City_(117013817).jpeg","thumb/7/77/Sumer_City_%28117013817%29.jpeg/960px-Sumer_City_%28117013817%29.jpeg","",2048,1012,"#000000","#a96301","#d17901","light,image,installation,shadow,neon,golden,hour,shadows"],
  ["disc-wm-4969331",0,"Princes Bridge, Flinder Street Station, Federation Square and St. Paul's Cathedral and Melbourne CBD on the background from the Yarra river","Jorge Lascar",0,"File:Princes_Bridge,_Flinder_Street_Station,_Federation_Square_and_St._Paul%27s_Cathedral_and_Melbourne_CBD_on_the_background_from_the_Yarra_river.JPG","thumb/a/ad/Princes_Bridge%2C_Flinder_Street_Station%2C_Federation_Square_and_St._Paul%27s_Cathedral_and_Melbourne_CBD_on_the_background_from_the_Yarra_river.JPG/960px-Princes_Bridge%2C_Flinder_Street_Station%2C_Federation_Square_and_St._Paul%27s_Cathedral_and_Melbourne_CBD_on_the_background_from_the_Yarra_river.JPG","",3216,2136,"#5c7ab9","#6c5543","#869dd4","light,image,installation,shadow,neon,blue,hour,reflection"],
  ["disc-wm-24336635",0,"The Telus World of Science (2666520215)","Kenny Louie from Vancouver, Canada",0,"File:The_Telus_World_of_Science_(2666520215).jpg","thumb/d/d8/The_Telus_World_of_Science_%282666520215%29.jpg/960px-The_Telus_World_of_Science_%282666520215%29.jpg","",2592,1728,"#296db4","#1c1516","#524539","light,image,installation,shadow,neon,blue,hour,reflection"],
  ["disc-wm-30588102",0,"Lüdinghausen, Stadtansicht (nahe der Borgmühle) -- 2014 -- 5506-8","Dietmar Rabich",0,"File:L%C3%BCdinghausen,_Stadtansicht_(nahe_der_Borgm%C3%BChle)_--_2014_--_5506-8.jpg","thumb/b/b4/L%C3%BCdinghausen%2C_Stadtansicht_%28nahe_der_Borgm%C3%BChle%29_--_2014_--_5506-8.jpg/960px-L%C3%BCdinghausen%2C_Stadtansicht_%28nahe_der_Borgm%C3%BChle%29_--_2014_--_5506-8.jpg","",5120,2820,"#0e2a8c","#3e4223","#0d1017","light,image,installation,shadow,neon,blue,hour,reflection"],
  ["disc-wm-35419844",0,"Wrocław - widok z Wyspy Slodowej - wyspa Tamka","Jar.ciurus",0,"File:Wroc%C5%82aw_-_widok_z_Wyspy_Slodowej_-_wyspa_Tamka.jpg","thumb/e/ec/Wroc%C5%82aw_-_widok_z_Wyspy_Slodowej_-_wyspa_Tamka.jpg/960px-Wroc%C5%82aw_-_widok_z_Wyspy_Slodowej_-_wyspa_Tamka.jpg","",4384,2686,"#7a6a82","#a6aed5","#5b475e","light,image,installation,shadow,neon,blue,hour,reflection"],
  ["disc-wm-55181364",0,"Ulisse albiati sight IV - panoramio","Ulisse Albiati",0,"File:Ulisse_albiati_sight_IV_-_panoramio.jpg","thumb/7/76/Ulisse_albiati_sight_IV_-_panoramio.jpg/960px-Ulisse_albiati_sight_IV_-_panoramio.jpg","",1280,857,"#033368","#0d0404","#443736","light,image,installation,shadow,neon,blue,hour,reflection"],
  ["disc-wm-66054270",0,"The Petronas Towers (18355472354)","Jorge Láscar from Melbourne, Australia",0,"File:The_Petronas_Towers_(18355472354).jpg","thumb/c/c6/The_Petronas_Towers_%2818355472354%29.jpg/960px-The_Petronas_Towers_%2818355472354%29.jpg","",3000,2000,"#1d4ba5","#29324c","#314168","light,image,installation,shadow,neon,blue,hour,reflection"],
  ["disc-wm-71591008",0,"Morning Walk (188525945)","Topu Saha",0,"File:Morning_Walk_(188525945).jpeg","thumb/2/2e/Morning_Walk_%28188525945%29.jpeg/960px-Morning_Walk_%28188525945%29.jpeg","",2048,1365,"#302c1a","#504727","#938551","light,image,installation,shadow,neon,misty,forest,morning"],
  ["disc-wm-89986737",0,"Misty Aurora of Sinharaja","Jesminez",0,"File:Misty_Aurora_of_Sinharaja.jpg","thumb/5/5e/Misty_Aurora_of_Sinharaja.jpg/960px-Misty_Aurora_of_Sinharaja.jpg","",3264,2448,"#ebf4fc","#161716","#3b3f3c","light,image,installation,shadow,neon,misty,forest,morning"],
  ["disc-wm-176589847",0,"Misty morning sunlight shining through the trees in the forest near Viana do Castelo, Portugal, January 2024 (53524128465)","Sergei Gussev",0,"File:Misty_morning_sunlight_shining_through_the_trees_in_the_forest_near_Viana_do_Castelo,_Portugal,_January_2024_(53524128465).jpg","thumb/0/01/Misty_morning_sunlight_shining_through_the_trees_in_the_forest_near_Viana_do_Castelo%2C_Portugal%2C_January_2024_%2853524128465%29.jpg/960px-Misty_morning_sunlight_shining_through_the_trees_in_the_forest_near_Viana_do_Castelo%2C_Portugal%2C_January_2024_%2853524128465%29.jpg","",3024,4032,"#838984","#5d6560","#0f191a","light,image,installation,shadow,neon,misty,forest,morning"],
  ["disc-wm-194749304",0,"Sunbeams Filtering Through the Forest Canopy at National Botanical Garden, Bangladesh","Mahbub Hasan Mreedul",0,"File:Sunbeams_Filtering_Through_the_Forest_Canopy_at_National_Botanical_Garden,_Bangladesh.jpg","thumb/9/9d/Sunbeams_Filtering_Through_the_Forest_Canopy_at_National_Botanical_Garden%2C_Bangladesh.jpg/960px-Sunbeams_Filtering_Through_the_Forest_Canopy_at_National_Botanical_Garden%2C_Bangladesh.jpg","",4640,2610,"#918768","#4d4734","#655b43","light,image,installation,shadow,neon,misty,forest,morning"],
  ["disc-wm-138364828",0,"Painting by Myron Barlow Q1200313 in Bethel Community Transformation Center, Detroit, Michigan, photo by Helmut Ziewers","paintings by Myron G. Barlow photography by Helmut Ziewers,",0,"File:Painting_by_Myron_Barlow_Q1200313_in_Bethel_Community_Transformation_Center,_Detroit,_Michigan,_photo_by_Helmut_Ziewers.jpg","thumb/5/53/Painting_by_Myron_Barlow_Q1200313_in_Bethel_Community_Transformation_Center%2C_Detroit%2C_Michigan%2C_photo_by_Helmut_Ziewers.jpg/960px-Painting_by_Myron_Barlow_Q1200313_in_Bethel_Community_Transformation_Center%2C_Detroit%2C_Michigan%2C_photo_by_Helmut_Ziewers.jpg","",6000,4000,"#9b8977","#866e59","#595047","light,image,installation,shadow,neon,beam,skylight,museum"],
  ["disc-wm-138364829",0,"Ceiling of the Bethel Community Transformation Center, Detroit, Michigan, photo by Helmut Ziewers","paintings by Myron G. Barlow photography by Helmut Ziewers,",0,"File:Ceiling_of_the_Bethel_Community_Transformation_Center,_Detroit,_Michigan,_photo_by_Helmut_Ziewers.jpg","thumb/3/33/Ceiling_of_the_Bethel_Community_Transformation_Center%2C_Detroit%2C_Michigan%2C_photo_by_Helmut_Ziewers.jpg/960px-Ceiling_of_the_Bethel_Community_Transformation_Center%2C_Detroit%2C_Michigan%2C_photo_by_Helmut_Ziewers.jpg","",5919,7928,"#9c7f69","#846956","#564943","light,image,installation,shadow,neon,beam,skylight,museum"],
  ["disc-wm-202129564",0,"Skylights Aros","Ciara Ní Riain",0,"File:Skylights_Aros.jpg","thumb/2/2f/Skylights_Aros.jpg/960px-Skylights_Aros.jpg","",4000,2250,"#464641","#676c75","#5c5b55","light,image,installation,shadow,neon,beam,skylight,museum"],
  ["disc-wm-202129568",0,"Skylight shadows Aros","Ciara Ní Riain",0,"File:Skylight_shadows_Aros.jpg","thumb/4/4e/Skylight_shadows_Aros.jpg/960px-Skylight_shadows_Aros.jpg","",4080,2296,"#3b3d36","#d9e1db","#a8afa9","light,image,installation,shadow,neon,beam,skylight,museum"],
  ["disc-wm-8931461",0,"Façade au soleil couchant","Philippe Alès",0,"File:Fa%C3%A7ade_au_soleil_couchant.jpg","thumb/2/2f/Fa%C3%A7ade_au_soleil_couchant.jpg/960px-Fa%C3%A7ade_au_soleil_couchant.jpg","",4288,2848,"#764e31","#2a1e17","#4d3221","light,image,installation,shadow,neon,sunset,reflection,glass"],
  ["disc-wm-1314409",0,"Sanomatalo","Aapo Haapanen / About decade_null from Tampere, Finland",0,"File:Sanomatalo.jpg","thumb/1/1e/Sanomatalo.jpg/960px-Sanomatalo.jpg","",4000,3000,"#5d5e5e","#929b9e","#f9f9f9","light,image,installation,shadow,neon,sunset,reflection,glass"],
  ["disc-wm-121434064",0,"Sunset reflection on a stained glass window of Notre Dame de Paris","SailEOuiAla",0,"File:Sunset_reflection_on_a_stained_glass_window_of_Notre_Dame_de_Paris.JPG","thumb/2/2a/Sunset_reflection_on_a_stained_glass_window_of_Notre_Dame_de_Paris.JPG/960px-Sunset_reflection_on_a_stained_glass_window_of_Notre_Dame_de_Paris.JPG","",4288,2848,"#514e54","#262827","#393a3c","light,image,installation,shadow,neon,sunset,reflection,glass"],
  ["disc-wm-28041980",0,"Sunset reflects on the Sunset Center, Carmel-by-the-Sea","Bob Aronson",0,"File:Sunset_reflects_on_the_Sunset_Center,_Carmel-by-the-Sea.jpg","thumb/6/6d/Sunset_reflects_on_the_Sunset_Center%2C_Carmel-by-the-Sea.jpg/960px-Sunset_reflects_on_the_Sunset_Center%2C_Carmel-by-the-Sea.jpg","",1600,1062,"#000000","#b87477","#bb94a0","light,image,installation,shadow,neon,sunset,reflection,glass"],
  ["disc-wm-200683554",0,"Cesena - Abbazia di Santa Maria del Monte - dettaglio del pavimento Rinascimentale - 2026-09-30 21-14-16 001","Terragio67",0,"File:Cesena_-_Abbazia_di_Santa_Maria_del_Monte_-_dettaglio_del_pavimento_Rinascimentale_-_2026-09-30_21-14-16_001.jpg","thumb/4/42/Cesena_-_Abbazia_di_Santa_Maria_del_Monte_-_dettaglio_del_pavimento_Rinascimentale_-_2026-09-30_21-14-16_001.jpg/960px-Cesena_-_Abbazia_di_Santa_Maria_del_Monte_-_dettaglio_del_pavimento_Rinascimentale_-_2026-09-30_21-14-16_001.jpg","",4407,2843,"#140f0c","#35302e","#79736e","light,image,installation,shadow,neon,chiaroscuro,staircase"],
  ["disc-wm-93262",0,"Columbia.sts-1.01","NASA/KSC",0,"File:Columbia.sts-1.01.jpg","thumb/8/8b/Columbia.sts-1.01.jpg/960px-Columbia.sts-1.01.jpg","",3000,2400,"#061345","#8c7f86","#34395b","light,image,installation,shadow,neon,gallery"],
  ["disc-wm-28975623",0,"U.S. Army Spc. Michael Sargent, a plumber with the 461st Engineer Company, aligns a light with a string line during exercise Castle Installa","Spc. True Thao",0,"File:U.S._Army_Spc._Michael_Sargent,_a_plumber_with_the_461st_Engineer_Company,_aligns_a_light_with_a_string_line_during_exercise_Castle_Installation_Related_Construction_at_Joint_Base_McGuire-Dix-Lakehurst,_N.J_130719-A-BW446-015.jpg","thumb/3/37/U.S._Army_Spc._Michael_Sargent%2C_a_plumber_with_the_461st_Engineer_Company%2C_aligns_a_light_with_a_string_line_during_exercise_Castle_Installation_Related_Construction_at_Joint_Base_McGuire-Dix-Lakehurst%2C_N.J_130719-A-BW446-015.jpg/960px-thumbnail.jpg","",3312,4464,"#766658","#a59c94","#95877a","light,image,installation,shadow,neon,gallery"],
  ["disc-wm-36351153",0,"Accum's gas-making installation. 19th C Wellcome M0011765","Wikimedia Commons",0,"File:Accum%27s_gas-making_installation._19th_C_Wellcome_M0011765.jpg","thumb/f/f5/Accum%27s_gas-making_installation._19th_C_Wellcome_M0011765.jpg/960px-Accum%27s_gas-making_installation._19th_C_Wellcome_M0011765.jpg","",3661,2907,"#e2e2e2","#666666","#464646","light,image,installation,shadow,neon,gallery"],
  ["disc-wm-202129572",0,"Skylights window Aros 2","Ciara Ní Riain",0,"File:Skylights_window_Aros_2.jpg","thumb/1/1c/Skylights_window_Aros_2.jpg/960px-Skylights_window_Aros_2.jpg","",2250,4000,"#828385","#595e5c","#3e4144","light,image,shadow,dusk,glow,sunlight"],
  ["disc-wm-45660194",0,"Griechisches Parlament","Thomas Wolf , www.foto-tw.de",0,"File:Griechisches_Parlament.jpg","thumb/1/14/Griechisches_Parlament.jpg/960px-Griechisches_Parlament.jpg","",5014,3470,"#2d5f96","#4779aa","#e2b87f","light,image,shadow,dusk,glow,golden"],
  ["disc-wm-59292351",0,"Mauergedenkstätte Bernauer Straße, Berlin, 170514, ako","Ansgar Koreng",0,"File:Mauergedenkst%C3%A4tte_Bernauer_Stra%C3%9Fe,_Berlin,_170514,_ako.jpg","thumb/b/ba/Mauergedenkst%C3%A4tte_Bernauer_Stra%C3%9Fe%2C_Berlin%2C_170514%2C_ako.jpg/960px-Mauergedenkst%C3%A4tte_Bernauer_Stra%C3%9Fe%2C_Berlin%2C_170514%2C_ako.jpg","",3000,3000,"#d3cab5","#322413","#59411d","light,image,shadow,dusk,glow,golden"],
  ["disc-wm-44208038",0,"Dülmen, Wildpark -- 2015 -- 8871-7","Dietmar Rabich",0,"File:D%C3%BClmen,_Wildpark_--_2015_--_8871-7.jpg","thumb/2/21/D%C3%BClmen%2C_Wildpark_--_2015_--_8871-7.jpg/960px-D%C3%BClmen%2C_Wildpark_--_2015_--_8871-7.jpg","",4116,2749,"#513e14","#32280d","#786a34","light,image,shadow,dusk,glow,sunset"],
  ["disc-wm-44661343",0,"Dülmen, Börnste, Kettbach -- 2015 -- 9900","Dietmar Rabich",0,"File:D%C3%BClmen,_B%C3%B6rnste,_Kettbach_--_2015_--_9900.jpg","thumb/8/8a/D%C3%BClmen%2C_B%C3%B6rnste%2C_Kettbach_--_2015_--_9900.jpg/960px-D%C3%BClmen%2C_B%C3%B6rnste%2C_Kettbach_--_2015_--_9900.jpg","",5328,3552,"#807146","#2c220f","#b09f6e","light,image,shadow,dusk,glow,golden"],
  ["disc-wm-177974616",0,"Alcatraz Windows - Flickr - Corey Leopold","Corey Leopold",0,"File:Alcatraz_Windows_-_Flickr_-_Corey_Leopold.jpg","thumb/9/96/Alcatraz_Windows_-_Flickr_-_Corey_Leopold.jpg/960px-Alcatraz_Windows_-_Flickr_-_Corey_Leopold.jpg","",2506,3743,"#160e0d","#bbb4ae","#685b51","light,image,shadow,dusk,glow,sunlight"],
  ["disc-wm-48324335",0,"Dülmen, Kirchspiel, Oedlerteich -- 2016 -- 1932","Dietmar Rabich",0,"File:D%C3%BClmen,_Kirchspiel,_Oedlerteich_--_2016_--_1932.jpg","thumb/f/f8/D%C3%BClmen%2C_Kirchspiel%2C_Oedlerteich_--_2016_--_1932.jpg/960px-D%C3%BClmen%2C_Kirchspiel%2C_Oedlerteich_--_2016_--_1932.jpg","",5472,3648,"#2c2215","#827e75","#4e4233","light,image,shadow,dusk,glow,sunset"],
  ["disc-wm-84945146",0,"Lakes Entrance (AU), Cunningham Quay -- 2019 -- 1693","Dietmar Rabich",0,"File:Lakes_Entrance_(AU),_Cunningham_Quay_--_2019_--_1693.jpg","thumb/7/7e/Lakes_Entrance_%28AU%29%2C_Cunningham_Quay_--_2019_--_1693.jpg/960px-Lakes_Entrance_%28AU%29%2C_Cunningham_Quay_--_2019_--_1693.jpg","",4480,6720,"#302c29","#636d79","#9fa2a4","light,image,shadow,dusk,glow,golden"],
  ["disc-wm-41800623",0,"Münster, Torminbrücke -- 2015 -- 7447","Dietmar Rabich",0,"File:M%C3%BCnster,_Torminbr%C3%BCcke_--_2015_--_7447.jpg","thumb/e/e6/M%C3%BCnster%2C_Torminbr%C3%BCcke_--_2015_--_7447.jpg/960px-M%C3%BCnster%2C_Torminbr%C3%BCcke_--_2015_--_7447.jpg","",5283,3606,"#585d5f","#dee5ea","#1b1c18","light,image,shadow,dusk,glow,sunset"],
  ["disc-wm-100876917",0,"Münster, St.-Paulus-Dom, Paradies-Portal -- 2021 -- 5224","Dietmar Rabich",0,"File:M%C3%BCnster,_St.-Paulus-Dom,_Paradies-Portal_--_2021_--_5224.jpg","thumb/2/2f/M%C3%BCnster%2C_St.-Paulus-Dom%2C_Paradies-Portal_--_2021_--_5224.jpg/960px-M%C3%BCnster%2C_St.-Paulus-Dom%2C_Paradies-Portal_--_2021_--_5224.jpg","",3468,4624,"#5688bc","#7c5f44","#373539","light,image,shadow,dusk,glow,golden"],
  ["disc-wm-203082133",0,"Shadow-1027140, Dingle Peninsula, Co. Kerry, Ireland","Maoileann",0,"File:Shadow-1027140,_Dingle_Peninsula,_Co._Kerry,_Ireland.jpg","thumb/1/14/Shadow-1027140%2C_Dingle_Peninsula%2C_Co._Kerry%2C_Ireland.jpg/960px-Shadow-1027140%2C_Dingle_Peninsula%2C_Co._Kerry%2C_Ireland.jpg","",5184,3888,"#e09448","#252936","#f3dec0","light,image,shadow,dusk,glow,sunlight"],
  ["disc-wm-202129576",0,"Skylights window Rådhus Aros","Ciara Ní Riain",0,"File:Skylights_window_R%C3%A5dhus_Aros.jpg","thumb/3/37/Skylights_window_R%C3%A5dhus_Aros.jpg/960px-Skylights_window_R%C3%A5dhus_Aros.jpg","",4000,2250,"#c86a2e","#3b2c26","#e8c28a","light,image,shadow,dusk,glow,sunlight"],
  ["disc-wm-202129573",0,"Skylights window Aros 3","Ciara Ní Riain",0,"File:Skylights_window_Aros_3.jpg","thumb/1/18/Skylights_window_Aros_3.jpg/960px-Skylights_window_Aros_3.jpg","",4000,2250,"#e09448","#252936","#f3dec0","light,image,shadow,dusk,glow,sunlight"],
  ["disc-wm-73879455",0,"500px photo","Roberto Pansolli",0,"File:500px_photo_(140476301).jpeg","thumb/f/f6/500px_photo_%28140476301%29.jpeg/960px-500px_photo_%28140476301%29.jpeg","",2048,1367,"#8c7e69","#5e5143","#100e12","light,image,shadow,dusk,glow,golden"],
  ["disc-wm-76125964",0,"Promenade Du Lac","Robin Férand",0,"File:Promenade_Du_Lac_(219110545).jpeg","thumb/8/83/Promenade_Du_Lac_%28219110545%29.jpeg/960px-Promenade_Du_Lac_%28219110545%29.jpeg","",1358,2048,"#9a9695","#74706f","#5d5858","light,image,shadow,dusk,glow,golden"],
  ["disc-wm-42768043",0,"Dülmen, Hausdülmen, Kettbach -- 2015 -- 8499-503","Dietmar Rabich",0,"File:D%C3%BClmen,_Hausd%C3%BClmen,_Kettbach_--_2015_--_8499-503.jpg","thumb/7/7d/D%C3%BClmen%2C_Hausd%C3%BClmen%2C_Kettbach_--_2015_--_8499-503.jpg/960px-D%C3%BClmen%2C_Hausd%C3%BClmen%2C_Kettbach_--_2015_--_8499-503.jpg","",4803,2945,"#909da8","#464929","#5f6b59","light,image,shadow,dusk,glow,sunset"],
  ["disc-wm-17249404",1,"Vitra Conference Pavilion","Andreas Schwarzkopf",0,"File:Vitra_Conference_Pavilion.jpg","thumb/7/77/Vitra_Conference_Pavilion.jpg/960px-Vitra_Conference_Pavilion.jpg","",4000,3000,"#868880","#bbbfbe","#959894","architecture,image,brutalism,concrete,modernism,tadao,ando"],
  ["disc-wm-134349391",1,"Neuss (DE), Raketenstation Hombroich, Langen Foundation -- 2014 -- 7402","Anil Öztas",0,"File:Neuss_(DE),_Raketenstation_Hombroich,_Langen_Foundation_--_2014_--_7402.jpg","thumb/2/27/Neuss_%28DE%29%2C_Raketenstation_Hombroich%2C_Langen_Foundation_--_2014_--_7402.jpg/960px-Neuss_%28DE%29%2C_Raketenstation_Hombroich%2C_Langen_Foundation_--_2014_--_7402.jpg","",5535,3690,"#00406e","#6a5930","#2d2919","architecture,image,brutalism,concrete,modernism,tadao,ando"],
  ["disc-wm-202543705",1,"Hyogo Prefectural Museum of Art - circular terrace and curved wall","Travis Zhang ( traviszhang.com )",0,"File:Hyogo_Prefectural_Museum_of_Art_-_circular_terrace_and_curved_wall.jpg","thumb/0/07/Hyogo_Prefectural_Museum_of_Art_-_circular_terrace_and_curved_wall.jpg/960px-Hyogo_Prefectural_Museum_of_Art_-_circular_terrace_and_curved_wall.jpg","",1600,1067,"#818e9a","#29323c","#121921","architecture,image,brutalism,concrete,modernism,tadao,ando"],
  ["disc-wm-202543713",1,"Hyogo Prefectural Museum of Art - curved concrete wall and stair","Travis Zhang ( traviszhang.com )",0,"File:Hyogo_Prefectural_Museum_of_Art_-_curved_concrete_wall_and_stair.jpg","thumb/3/3d/Hyogo_Prefectural_Museum_of_Art_-_curved_concrete_wall_and_stair.jpg/960px-Hyogo_Prefectural_Museum_of_Art_-_curved_concrete_wall_and_stair.jpg","",1600,1067,"#181f29","#7b899c","#627185","architecture,image,brutalism,concrete,modernism,tadao,ando"],
  ["disc-wm-19246799",1,"Serpentine Gallery Pavilion 2011","Loz Pycock from London, UK",0,"File:Serpentine_Gallery_Pavilion_2011.jpg","thumb/2/2e/Serpentine_Gallery_Pavilion_2011.jpg/960px-Serpentine_Gallery_Pavilion_2011.jpg","",3264,2448,"#476333","#090914","#f7f9f9","architecture,image,brutalism,concrete,modernism,peter,zumthor"],
  ["disc-wm-37331699",1,"Kolumba museum, peter zumthor 1997-2007 (3457230236)","seier+seier",0,"File:Kolumba_museum,_peter_zumthor_1997-2007_(3457230236).jpg","thumb/3/3e/Kolumba_museum%2C_peter_zumthor_1997-2007_%283457230236%29.jpg/960px-Kolumba_museum%2C_peter_zumthor_1997-2007_%283457230236%29.jpg","",2592,3872,"#a0a095","#7e7c73","#5c615f","architecture,image,brutalism,concrete,modernism,peter,zumthor"],
  ["disc-wm-72659276",1,"Peterzumthor","KovacsDaniel",0,"File:Peterzumthor.jpg","thumb/7/7f/Peterzumthor.jpg/960px-Peterzumthor.jpg","",1206,1444,"#3551ce","#27293d","#d3c1bd","architecture,image,brutalism,concrete,modernism,peter,zumthor"],
  ["disc-wm-90863752",1,"View of waterfalls near Bella Coola (58558)","Harlan Ingersoll Smith",0,"File:View_of_waterfalls_near_Bella_Coola_(58558).jpg","2/2d/View_of_waterfalls_near_Bella_Coola_%2858558%29.jpg","",800,1024,"#636363","#999999","#ababab","architecture,image,brutalism,concrete,modernism,peter,zumthor"],
  ["disc-wm-92190330",1,"Peter Zumthor- Bregenz Museum of Art, 1990-97 - Flickr - roryrory","Rory Hyde from Amsterdam, Netherlands",0,"File:Peter_Zumthor-_Bregenz_Museum_of_Art,_1990-97_-_Flickr_-_roryrory.jpg","thumb/9/97/Peter_Zumthor-_Bregenz_Museum_of_Art%2C_1990-97_-_Flickr_-_roryrory.jpg/960px-Peter_Zumthor-_Bregenz_Museum_of_Art%2C_1990-97_-_Flickr_-_roryrory.jpg","",1280,960,"#050602","#5c6664","#21241e","architecture,image,brutalism,concrete,modernism,peter,zumthor"],
  ["disc-wm-92221109",1,"Eriko - peter zumthor - Flickr - seier-seier","seier+seier",0,"File:Eriko_-_peter_zumthor_-_Flickr_-_seier-seier.jpg","thumb/5/5d/Eriko_-_peter_zumthor_-_Flickr_-_seier-seier.jpg/960px-Eriko_-_peter_zumthor_-_Flickr_-_seier-seier.jpg","",2592,3872,"#bcab91","#b09a79","#615137","architecture,image,brutalism,concrete,modernism,peter,zumthor"],
  ["disc-wm-94138793",1,"The Sacred Books and Early Literature of the East, vol. 2, pg. ii-iii, Temple of Abu-Simbel","UNDERWOOD & UNDERWOOD, N.Y.",0,"File:The_Sacred_Books_and_Early_Literature_of_the_East,_vol._2,_pg._ii-iii,_Temple_of_Abu-Simbel.jpg","thumb/7/72/The_Sacred_Books_and_Early_Literature_of_the_East%2C_vol._2%2C_pg._ii-iii%2C_Temple_of_Abu-Simbel.jpg/960px-The_Sacred_Books_and_Early_Literature_of_the_East%2C_vol._2%2C_pg._ii-iii%2C_Temple_of_Abu-Simbel.jpg","",1840,2555,"#736a5a","#433d31","#595143","architecture,image,brutalism,concrete,modernism,peter,zumthor"],
  ["disc-wm-1246474",1,"Vitra fire station, full view, Zaha Hadid","en:User:Sandstein , a.k.a. User:TheBernFiles",0,"File:Vitra_fire_station,_full_view,_Zaha_Hadid.jpg","thumb/f/f0/Vitra_fire_station%2C_full_view%2C_Zaha_Hadid.jpg/960px-Vitra_fire_station%2C_full_view%2C_Zaha_Hadid.jpg","",2193,1152,"#67676a","#fcffff","#c9dbe7","architecture,image,brutalism,concrete,modernism,zaha,hadid"],
  ["disc-wm-3572195",1,"Videopaviljoen by Zaha Hadid in Appingedam, February 2008","Gerardus",0,"File:Videopaviljoen_by_Zaha_Hadid_in_Appingedam,_February_2008.jpg","thumb/f/fe/Videopaviljoen_by_Zaha_Hadid_in_Appingedam%2C_February_2008.jpg/960px-Videopaviljoen_by_Zaha_Hadid_in_Appingedam%2C_February_2008.jpg","",2112,2816,"#a5caf0","#987f71","#132c40","architecture,image,brutalism,concrete,modernism,zaha,hadid"],
  ["disc-wm-4403391",1,"U6 Friedensbrücke1","User:My Friend",0,"File:U6_Friedensbr%C3%BCcke1.JPG","thumb/a/a3/U6_Friedensbr%C3%BCcke1.JPG/960px-U6_Friedensbr%C3%BCcke1.JPG","",3648,2736,"#6987a7","#716f6c","#4a5053","architecture,image,brutalism,concrete,modernism,zaha,hadid"],
  ["disc-wm-25659100",1,"Phæno by Zaha Hadid in Wolfsburg","Michael Gäbler",0,"File:Ph%C3%A6no_by_Zaha_Hadid_in_Wolfsburg.jpg","thumb/6/6f/Ph%C3%A6no_by_Zaha_Hadid_in_Wolfsburg.jpg/960px-Ph%C3%A6no_by_Zaha_Hadid_in_Wolfsburg.jpg","",1795,2913,"#efeeeb","#b9ad9a","#a39683","architecture,image,brutalism,concrete,modernism,zaha,hadid"],
  ["disc-wm-27594441",1,"GuentherZ 2013-06-01 0313 Wien09 Bertha-Zuckerkandl Weg Zaha-Hadid-Haus mit SEG-Steg","GuentherZ",0,"File:GuentherZ_2013-06-01_0313_Wien09_Bertha-Zuckerkandl_Weg_Zaha-Hadid-Haus_mit_SEG-Steg.JPG","thumb/d/de/GuentherZ_2013-06-01_0313_Wien09_Bertha-Zuckerkandl_Weg_Zaha-Hadid-Haus_mit_SEG-Steg.JPG/960px-GuentherZ_2013-06-01_0313_Wien09_Bertha-Zuckerkandl_Weg_Zaha-Hadid-Haus_mit_SEG-Steg.JPG","",1800,1003,"#bebebb","#eceff2","#4f533a","architecture,image,brutalism,concrete,modernism,zaha,hadid"],
  ["disc-wm-27594483",1,"GuentherZ 2013-06-01 0315 Wien09 Bertha-Zuckerkandl Weg Zaha-Hadid-Haus mit SEG-Steg","GuentherZ",0,"File:GuentherZ_2013-06-01_0315_Wien09_Bertha-Zuckerkandl_Weg_Zaha-Hadid-Haus_mit_SEG-Steg.JPG","thumb/0/0e/GuentherZ_2013-06-01_0315_Wien09_Bertha-Zuckerkandl_Weg_Zaha-Hadid-Haus_mit_SEG-Steg.JPG/960px-GuentherZ_2013-06-01_0315_Wien09_Bertha-Zuckerkandl_Weg_Zaha-Hadid-Haus_mit_SEG-Steg.JPG","",1800,854,"#eef0f2","#1b2018","#aeaea8","architecture,image,brutalism,concrete,modernism,zaha,hadid"],
  ["disc-wm-37338576",1,"WU Wien, Library & Learning Center, Zaha Hadid 006","Feel free to use my photos, but please mention me as the author and if you want send me a message . or ( rufre@lenz-nenn",0,"File:WU_Wien,_Library_%26_Learning_Center,_Zaha_Hadid_006.JPG","thumb/3/38/WU_Wien%2C_Library_%26_Learning_Center%2C_Zaha_Hadid_006.JPG/960px-WU_Wien%2C_Library_%26_Learning_Center%2C_Zaha_Hadid_006.JPG","",6148,3569,"#fcfcfc","#6e675a","#c5c6be","architecture,image,brutalism,concrete,modernism,zaha,hadid"],
  ["disc-wm-1525876",1,"MuseeDeMarrakech","User:China_Crisis",0,"File:MuseeDeMarrakech.jpg","thumb/2/2a/MuseeDeMarrakech.jpg/960px-MuseeDeMarrakech.jpg","",2004,3007,"#020202","#c09139","#6c410f","architecture,image,brutalism,concrete,modernism,sanaa,museum"],
  ["disc-wm-18313906",1,"Marrakech museum","This photo was taken by Anton Zelenov . Please credit this with : Photo : Anton Zelenov in the immediate vicinity of the",0,"File:Marrakech_museum.jpg","thumb/c/ce/Marrakech_museum.jpg/960px-Marrakech_museum.jpg","",3543,2362,"#ac9c7b","#d2cab5","#e9e5d3","architecture,image,brutalism,concrete,modernism,sanaa,museum"],
  ["disc-wm-24416699",1,"Marrakesh Museum (5364716707)","Michal Osmenda from Brussels, Belgium",0,"File:Marrakesh_Museum_(5364716707).jpg","thumb/4/4c/Marrakesh_Museum_%285364716707%29.jpg/960px-Marrakesh_Museum_%285364716707%29.jpg","",4151,2757,"#6f5340","#ac8d77","#3f2a1b","architecture,image,brutalism,concrete,modernism,sanaa,museum"],
  ["disc-wm-24773229",1,"Marrakech museum (2847605772)","mwanasimba from La Réunion",0,"File:Marrakech_museum_(2847605772).jpg","thumb/b/ba/Marrakech_museum_%282847605772%29.jpg/960px-Marrakech_museum_%282847605772%29.jpg","",1632,1224,"#9f8b3c","#805a17","#b5e5cb","architecture,image,brutalism,concrete,modernism,sanaa,museum"],
  ["disc-wm-30905334",1,"Patrón geométrico islámico -- 2014 -- Museo de Marrakech, Marruecos","J.Ligero & I.Barrios",0,"File:Patr%C3%B3n_geom%C3%A9trico_isl%C3%A1mico_--_2014_--_Museo_de_Marrakech,_Marruecos.jpg","thumb/4/40/Patr%C3%B3n_geom%C3%A9trico_isl%C3%A1mico_--_2014_--_Museo_de_Marrakech%2C_Marruecos.jpg/960px-Patr%C3%B3n_geom%C3%A9trico_isl%C3%A1mico_--_2014_--_Museo_de_Marrakech%2C_Marruecos.jpg","",2100,1451,"#8d705c","#646d75","#b5ad98","architecture,image,brutalism,concrete,modernism,sanaa,museum"],
  ["disc-wm-46086357",1,"Museo de Marrakech 03","Yastay",0,"File:Museo_de_Marrakech_03.JPG","9/9b/Museo_de_Marrakech_03.JPG","",797,1200,"#67867d","#e2e1e3","#949a98","architecture,image,brutalism,concrete,modernism,sanaa,museum"],
  ["disc-wm-2816943",1,"Chandigarh Secretariat","Lian Chang from New York City",0,"File:Chandigarh_Secretariat.jpg","thumb/d/d6/Chandigarh_Secretariat.jpg/960px-Chandigarh_Secretariat.jpg","",2048,1365,"#b1a198","#897870","#c4c4d0","architecture,image,brutalism,concrete,modernism,le,corbusier"],
  ["disc-wm-3524681",1,"Palace of Assembly Chandigarh 2007","Chiara",0,"File:Palace_of_Assembly_Chandigarh_2007.jpg","thumb/8/84/Palace_of_Assembly_Chandigarh_2007.jpg/960px-Palace_of_Assembly_Chandigarh_2007.jpg","",1417,946,"#e5eeee","#5e5739","#bdaf8e","architecture,image,brutalism,concrete,modernism,le,corbusier"],
  ["disc-wm-7336643",1,"Corbusierhaus Berlin 2","David Pachali",0,"File:Corbusierhaus_Berlin_2.jpg","thumb/f/fe/Corbusierhaus_Berlin_2.jpg/960px-Corbusierhaus_Berlin_2.jpg","",1845,2459,"#a47545","#865c34","#231406","architecture,image,brutalism,concrete,modernism,le,corbusier"],
  ["disc-wm-75641738",1,"LC4 lounge - Le Corbusier Charlotte Perriand (27986818339)","Tim Evanson from Cleveland Heights, Ohio, USA",0,"File:LC4_lounge_-_Le_Corbusier_Charlotte_Perriand_(27986818339).jpg","thumb/4/42/LC4_lounge_-_Le_Corbusier_Charlotte_Perriand_%2827986818339%29.jpg/960px-LC4_lounge_-_Le_Corbusier_Charlotte_Perriand_%2827986818339%29.jpg","",2500,1999,"#21231e","#bc9c6a","#dad4c8","architecture,image,brutalism,concrete,modernism,le,corbusier"],
  ["disc-wm-81983211",1,"Dessau, Bauhaus Museum, Eröffnung am 08.09.2019","M_H.DE",0,"File:Dessau,_Bauhaus_Museum,_Er%C3%B6ffnung_am_08.09.2019.jpg","thumb/5/5d/Dessau%2C_Bauhaus_Museum%2C_Er%C3%B6ffnung_am_08.09.2019.jpg/960px-Dessau%2C_Bauhaus_Museum%2C_Er%C3%B6ffnung_am_08.09.2019.jpg","",6000,3375,"#99bce3","#16151d","#52636a","architecture,image,brutalism,concrete,modernism,bauhaus,dessau"],
  ["disc-wm-81983288",1,"Dessau, Bauhaus Museum, Eröffnung mit Kanzlerin Angela Merkel","M_H.DE",0,"File:Dessau,_Bauhaus_Museum,_Er%C3%B6ffnung_mit_Kanzlerin_Angela_Merkel.jpg","thumb/0/0c/Dessau%2C_Bauhaus_Museum%2C_Er%C3%B6ffnung_mit_Kanzlerin_Angela_Merkel.jpg/960px-Dessau%2C_Bauhaus_Museum%2C_Er%C3%B6ffnung_mit_Kanzlerin_Angela_Merkel.jpg","",5200,2923,"#3c494e","#adbac9","#80a4bc","architecture,image,brutalism,concrete,modernism,bauhaus,dessau"],
  ["disc-wm-130027137",1,"2020-09-25-Bauhaus-Museum-Dessau-EG","Gunnar Klack",0,"File:2020-09-25-Bauhaus-Museum-Dessau-EG.jpg","thumb/5/5a/2020-09-25-Bauhaus-Museum-Dessau-EG.jpg/960px-2020-09-25-Bauhaus-Museum-Dessau-EG.jpg","",3836,2900,"#675649","#20201f","#91a9ad","architecture,image,brutalism,concrete,modernism,bauhaus,dessau"],
  ["disc-wm-130027138",1,"2020-09-24-Bauhaus-Museum-Dessau","Gunnar Klack",0,"File:2020-09-24-Bauhaus-Museum-Dessau.jpg","thumb/9/9c/2020-09-24-Bauhaus-Museum-Dessau.jpg/960px-2020-09-24-Bauhaus-Museum-Dessau.jpg","",6151,2873,"#596464","#7a7e7b","#edf1f4","architecture,image,brutalism,concrete,modernism,bauhaus,dessau"],
  ["disc-wm-131663591",1,"Dülmen, Kirchspiel, ehem. Sondermunitionslager Visbeck, Beobachtungsturm der US Army -- 2023 -- 7022","Dietmar Rabich",0,"File:D%C3%BClmen,_Kirchspiel,_ehem._Sondermunitionslager_Visbeck,_Beobachtungsturm_der_US_Army_--_2023_--_7022.jpg","thumb/9/9a/D%C3%BClmen%2C_Kirchspiel%2C_ehem._Sondermunitionslager_Visbeck%2C_Beobachtungsturm_der_US_Army_--_2023_--_7022.jpg/960px-D%C3%BClmen%2C_Kirchspiel%2C_ehem._Sondermunitionslager_Visbeck%2C_Beobachtungsturm_der_US_Army_--_2023_--_7022.jpg","",6626,4417,"#2b2826","#0a080a","#464441","architecture,image,brutalism,concrete,modernism,spiral,staircase,minimal"],
  ["disc-wm-131663596",1,"Dülmen, Kirchspiel, ehem. Sondermunitionslager Visbeck, Beobachtungsturm der US Army -- 2023 -- 7023","Dietmar Rabich",0,"File:D%C3%BClmen,_Kirchspiel,_ehem._Sondermunitionslager_Visbeck,_Beobachtungsturm_der_US_Army_--_2023_--_7023.jpg","thumb/0/00/D%C3%BClmen%2C_Kirchspiel%2C_ehem._Sondermunitionslager_Visbeck%2C_Beobachtungsturm_der_US_Army_--_2023_--_7023.jpg/960px-D%C3%BClmen%2C_Kirchspiel%2C_ehem._Sondermunitionslager_Visbeck%2C_Beobachtungsturm_der_US_Army_--_2023_--_7023.jpg","",6618,4412,"#656361","#42403c","#24231f","architecture,image,brutalism,concrete,modernism,spiral,staircase,minimal"],
  ["disc-wm-3718288",1,"The Museum of Modern Art, Saitama","Dddeco",0,"File:The_Museum_of_Modern_Art,_Saitama.jpg","thumb/8/8c/The_Museum_of_Modern_Art%2C_Saitama.jpg/960px-The_Museum_of_Modern_Art%2C_Saitama.jpg","",3264,2448,"#ffffff","#7b7c7c","#555657","architecture,image,brutalism,concrete,modernism,japanese,modern"],
  ["disc-wm-149146479",1,"Westhope (Richard Lloyd Jones House), Birmingham Avenue and 37th Place, Greater Oakview, Tulsa, OK - 53705533968","w_lemay",0,"File:Westhope_(Richard_Lloyd_Jones_House),_Birmingham_Avenue_and_37th_Place,_Greater_Oakview,_Tulsa,_OK_-_53705533968.jpg","thumb/5/5a/Westhope_%28Richard_Lloyd_Jones_House%29%2C_Birmingham_Avenue_and_37th_Place%2C_Greater_Oakview%2C_Tulsa%2C_OK_-_53705533968.jpg/960px-Westhope_%28Richard_Lloyd_Jones_House%29%2C_Birmingham_Avenue_and_37th_Place%2C_Greater_Oakview%2C_Tulsa%2C_OK_-_53705533968.jpg","",3841,2881,"#b8b684","#9f9866","#7a9855","architecture,image,brutalism,concrete,modernism,japanese,modern"],
  ["disc-wm-102883647",1,"Easter egg hunt ESA23241542","contains modified Copernicus Sentinel data (2020/2016/2020/2021) processed by ESA",0,"File:Easter_egg_hunt_ESA23241542.jpeg","thumb/c/c6/Easter_egg_hunt_ESA23241542.jpeg/960px-Easter_egg_hunt_ESA23241542.jpeg","",2000,2000,"#8b867b","#6e675f","#4d5043","architecture,image,brutalism,concrete,modernism,japanese,modern"],
  ["disc-wm-132083726",1,"Madison Museum of Contemporary Art, Overture Center for the Arts, State Street and Henry Street, Madison, WI (52734362408)","Warren LeMay from Covington, KY, United States",0,"File:Madison_Museum_of_Contemporary_Art,_Overture_Center_for_the_Arts,_State_Street_and_Henry_Street,_Madison,_WI_(52734362408).jpg","thumb/a/a5/Madison_Museum_of_Contemporary_Art%2C_Overture_Center_for_the_Arts%2C_State_Street_and_Henry_Street%2C_Madison%2C_WI_%2852734362408%29.jpg/960px-Madison_Museum_of_Contemporary_Art%2C_Overture_Center_for_the_Arts%2C_State_Street_and_Henry_Street%2C_Madison%2C_WI_%2852734362408%29.jpg","",3024,4032,"#6095d9","#798283","#acb6b7","architecture,image,brutalism,concrete,modernism,contemporary,museum,facade"],
  ["disc-wm-162752140",1,"The Lorraine Motel, National Civil Rights Museum, Mulberry Street, Memphis, TN (53699293247)","Warren LeMay from Chicago, IL, United States",0,"File:The_Lorraine_Motel,_National_Civil_Rights_Museum,_Mulberry_Street,_Memphis,_TN_(53699293247).jpg","thumb/8/83/The_Lorraine_Motel%2C_National_Civil_Rights_Museum%2C_Mulberry_Street%2C_Memphis%2C_TN_%2853699293247%29.jpg/960px-The_Lorraine_Motel%2C_National_Civil_Rights_Museum%2C_Mulberry_Street%2C_Memphis%2C_TN_%2853699293247%29.jpg","",4032,3024,"#bbb0a6","#5d6971","#99948e","architecture,image,brutalism,concrete,modernism,contemporary,museum,facade"],
  ["disc-wm-1406821",1,"Pavelló Mies 13","vicens",0,"File:Pavell%C3%B3_Mies_13.JPG","thumb/5/5b/Pavell%C3%B3_Mies_13.JPG/960px-Pavell%C3%B3_Mies_13.JPG","",2560,1920,"#323329","#ccbfa6","#e0d2b8","architecture,image,brutalism,concrete,modernism,mies,van,der"],
  ["disc-wm-29555180",1,"PavilionAptsNewark","Hudconja",0,"File:PavilionAptsNewark.JPG","thumb/3/3f/PavilionAptsNewark.JPG/960px-PavilionAptsNewark.JPG","",4608,3456,"#9cb2c8","#796844","#634621","architecture,image,brutalism,concrete,modernism,mies,van,der"],
  ["disc-wm-1406831",1,"Pavelló Mies 15","vicens",0,"File:Pavell%C3%B3_Mies_15.JPG","thumb/b/b5/Pavell%C3%B3_Mies_15.JPG/960px-Pavell%C3%B3_Mies_15.JPG","",2560,1920,"#d3d8e0","#29231b","#554d44","architecture,image,brutalism,concrete,modernism,mies,van,der"],
  ["disc-wm-30463607",1,"BCN Mies van der Rohe Pavillon","Alice Wiegand",0,"File:BCN_Mies_van_der_Rohe_Pavillon.jpg","thumb/1/1d/BCN_Mies_van_der_Rohe_Pavillon.jpg/960px-BCN_Mies_van_der_Rohe_Pavillon.jpg","",4635,2352,"#579cd1","#3b4246","#84b5da","architecture,image,brutalism,concrete,modernism,mies,van,der"],
  ["disc-wm-36033180",1,"WLM14ES - Barcelona Plaza de España 828 05 de julio de 2011 -","Turol Jones, un artista de cojones from Villanueva del Cascajal, República Independiente de Mi Casa",0,"File:WLM14ES_-_Barcelona_Plaza_de_Espa%C3%B1a_828_05_de_julio_de_2011_-_.jpg","thumb/5/58/WLM14ES_-_Barcelona_Plaza_de_Espa%C3%B1a_828_05_de_julio_de_2011_-_.jpg/960px-WLM14ES_-_Barcelona_Plaza_de_Espa%C3%B1a_828_05_de_julio_de_2011_-_.jpg","",1200,900,"#6e9fce","#e0d8cb","#514a2d","architecture,image,brutalism,concrete,modernism,mies,van,der"],
  ["disc-wm-29640669",1,"PavilionApts(North)","Hudconja",0,"File:PavilionApts(North).jpg","thumb/7/76/PavilionApts%28North%29.jpg/960px-PavilionApts%28North%29.jpg","",3456,4608,"#88694e","#9ec5ee","#89aed6","architecture,image,brutalism,concrete,modernism,mies,van,der"],
  ["disc-wm-37624676",1,"Barcelona-Pavillon, July 2014 (08)","Ardfern",0,"File:Barcelona-Pavillon,_July_2014_(08).JPG","thumb/c/c9/Barcelona-Pavillon%2C_July_2014_%2808%29.JPG/960px-Barcelona-Pavillon%2C_July_2014_%2808%29.JPG","",4896,3672,"#c3dded","#919f6b","#3e4336","architecture,image,brutalism,concrete,modernism,mies,van,der"],
  ["disc-wm-10609385",1,"Phillips Exeter Library, New Hampshire - Louis I. Kahn (1972)c","Pablo Sanchez from Prague, Czech Republic",0,"File:Phillips_Exeter_Library,_New_Hampshire_-_Louis_I._Kahn_(1972)c.jpg","thumb/b/b6/Phillips_Exeter_Library%2C_New_Hampshire_-_Louis_I._Kahn_%281972%29c.jpg/960px-Phillips_Exeter_Library%2C_New_Hampshire_-_Louis_I._Kahn_%281972%29c.jpg","",3456,2592,"#777875","#636258","#5d503a","architecture,image,brutalism,concrete,modernism,louis,kahn"],
  ["disc-wm-10911376",1,"Yale Center for British Art-gallery with circular stairwell","Taís Melillo from New York, USA",0,"File:Yale_Center_for_British_Art-gallery_with_circular_stairwell.jpg","thumb/1/11/Yale_Center_for_British_Art-gallery_with_circular_stairwell.jpg/960px-Yale_Center_for_British_Art-gallery_with_circular_stairwell.jpg","",1287,968,"#9a855e","#836b42","#a96e27","architecture,image,brutalism,concrete,modernism,louis,kahn"],
  ["disc-wm-16146131",1,"Salk Institute (5)","Jason Taellious from Olympia, USA",0,"File:Salk_Institute_(5).jpg","thumb/2/25/Salk_Institute_%285%29.jpg/960px-Salk_Institute_%285%29.jpg","",2304,3072,"#295cb2","#564631","#c8b9a4","architecture,image,brutalism,concrete,modernism,louis,kahn"],
  ["disc-wm-178673922",1,"Brutalist facade detail of Mountbatten House (1975) showing crenelated brick pilasters and precast concrete pl","OathOn",0,"File:Brutalist_facade_detail_of_Mountbatten_House_(1975)_showing_crenelated_brick_pilasters_and_precast_concrete_plinths,_Military_Road,_Chatham,_Kent,_England.jpg","thumb/3/37/Brutalist_facade_detail_of_Mountbatten_House_%281975%29_showing_crenelated_brick_pilasters_and_precast_concrete_plinths%2C_Military_Road%2C_Chatham%2C_Kent%2C_England.jpg/960px-Brutalist_facade_detail_of_Mountbatten_House_%281975%29_showing_crenelated_brick_pilasters_and_precast_concrete_plinths%2C_Military_Road%2C_Chatham%2C_Kent%2C_England.jpg","",3188,2498,"#a83c2b","#3a2a24","#dec8b0","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-16580926",1,"Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192983","松岡明芳",0,"File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192983.jpg","thumb/f/fd/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192983.jpg/960px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192983.jpg","",1536,2048,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-155954015",1,"WeaverBuilding Facade","Bubgar",0,"File:WeaverBuilding_Facade.jpg","thumb/d/df/WeaverBuilding_Facade.jpg/960px-WeaverBuilding_Facade.jpg","",1769,1180,"#8c877f","#32302d","#e3e0d8","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-16574036",1,"Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192966","松岡明芳",0,"File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192966.jpg","thumb/c/c2/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192966.jpg/960px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192966.jpg","",2048,1536,"#8c877f","#32302d","#e3e0d8","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-16574044",1,"Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192978","松岡明芳",0,"File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192978.jpg","thumb/2/29/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192978.jpg/960px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192978.jpg","",2048,1536,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-16580928",1,"Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192991","松岡明芳",0,"File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192991.jpg","thumb/a/ad/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192991.jpg/960px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192991.jpg","",2048,1536,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-200124675",1,"Courtyard of Jorasanko Thakur Bari","Srijitdutta.10",0,"File:Courtyard_of_Jorasanko_Thakur_Bari.jpg","thumb/a/ac/Courtyard_of_Jorasanko_Thakur_Bari.jpg/960px-Courtyard_of_Jorasanko_Thakur_Bari.jpg","",3976,2985,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,stone"],
  ["disc-wm-16574041",1,"Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192974","松岡明芳",0,"File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192974.jpg","thumb/c/cf/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192974.jpg/960px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192974.jpg","",2048,1536,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-16580925",1,"Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192982","松岡明芳",0,"File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192982.jpg","thumb/b/ba/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192982.jpg/960px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192982.jpg","",2048,1536,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-16574045",1,"Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192980","松岡明芳",0,"File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192980.jpg","thumb/9/9a/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192980.jpg/960px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192980.jpg","",1536,2048,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-16580927",1,"Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC192986","松岡明芳",0,"File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192986.jpg","thumb/9/9d/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192986.jpg/960px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC192986.jpg","",1536,2048,"#8c877f","#32302d","#e3e0d8","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-62047074",1,"Black and white facade","Osman Rana osmanrana",0,"File:Black_and_white_facade_(Unsplash).jpg","thumb/9/9f/Black_and_white_facade_%28Unsplash%29.jpg/960px-Black_and_white_facade_%28Unsplash%29.jpg","",3135,3919,"#8c877f","#32302d","#e3e0d8","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-16580938",1,"Lee U-Fan museum 李禹煥美術館 香川県香川郡直島町字倉浦 PC193007","松岡明芳",0,"File:Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC193007.jpg","thumb/7/76/Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC193007.jpg/960px-Lee_U-Fan_museum_%E6%9D%8E%E7%A6%B9%E7%85%A5%E7%BE%8E%E8%A1%93%E9%A4%A8_%E9%A6%99%E5%B7%9D%E7%9C%8C%E9%A6%99%E5%B7%9D%E9%83%A1%E7%9B%B4%E5%B3%B6%E7%94%BA%E5%AD%97%E5%80%89%E6%B5%A6_PC193007.jpg","",2048,1536,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-191808256",1,"Ancient Stone Courtyard and Towering Architecture","Michael Gaylard from Horsham, UK",0,"File:Ancient_Stone_Courtyard_and_Towering_Architecture_(55249662079).jpg","thumb/0/0f/Ancient_Stone_Courtyard_and_Towering_Architecture_%2855249662079%29.jpg/960px-Ancient_Stone_Courtyard_and_Towering_Architecture_%2855249662079%29.jpg","",3643,5465,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,stone"],
  ["disc-wm-176043348",1,"Modern Concrete Tower in Porto, Portugal","Dale Cruse - 10M views from San Francisco, CA, USA",0,"File:Modern_Concrete_Tower_in_Porto,_Portugal_(54826123786).jpg","thumb/0/0d/Modern_Concrete_Tower_in_Porto%2C_Portugal_%2854826123786%29.jpg/960px-Modern_Concrete_Tower_in_Porto%2C_Portugal_%2854826123786%29.jpg","",2638,3298,"#8c877f","#32302d","#e3e0d8","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-65481978",1,"Guggenheim Museum- New York City - Aerial View","Sam valadi",0,"File:Guggenheim_Museum-_New_York_City_-_Aerial_View_(17025685767).jpg","thumb/a/a4/Guggenheim_Museum-_New_York_City_-_Aerial_View_%2817025685767%29.jpg/960px-Guggenheim_Museum-_New_York_City_-_Aerial_View_%2817025685767%29.jpg","",1440,1080,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,modernist"],
  ["disc-wm-71410197",1,"National Museum Of Western Art","Francisco Anzola",0,"File:National_Museum_Of_Western_Art_(218675051).jpeg","thumb/f/fc/National_Museum_Of_Western_Art_%28218675051%29.jpeg/960px-National_Museum_Of_Western_Art_%28218675051%29.jpeg","",2048,1362,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-22023594",1,"Unused cladding holes - east facade - J Edgar Hoover Building - Washington DC - 2012","Tim Evanson",0,"File:Unused_cladding_holes_-_east_facade_-_J_Edgar_Hoover_Building_-_Washington_DC_-_2012.jpg","thumb/b/b4/Unused_cladding_holes_-_east_facade_-_J_Edgar_Hoover_Building_-_Washington_DC_-_2012.jpg/960px-Unused_cladding_holes_-_east_facade_-_J_Edgar_Hoover_Building_-_Washington_DC_-_2012.jpg","",2000,1333,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-176043349",1,"Modern Porto Facade with Pride Flags and Azure Tiles","Dale Cruse - 10M views from San Francisco, CA, USA",0,"File:Modern_Porto_Facade_with_Pride_Flags_and_Azure_Tiles_(54822992312).jpg","thumb/d/d1/Modern_Porto_Facade_with_Pride_Flags_and_Azure_Tiles_%2854822992312%29.jpg/960px-Modern_Porto_Facade_with_Pride_Flags_and_Azure_Tiles_%2854822992312%29.jpg","",5712,3213,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,modernist"],
  ["disc-wm-104324724",1,"MuseumofContemporaryArtSydney","LibraryofEphesus",0,"File:MuseumofContemporaryArtSydney.jpg","8/8b/MuseumofContemporaryArtSydney.jpg","8/8b/MuseumofContemporaryArtSydney.jpg",960,1280,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-237026",1,"CaixaForum5","Wikimedia Commons",0,"File:CaixaForum5.jpg","thumb/3/33/CaixaForum5.jpg/960px-CaixaForum5.jpg","",2560,1920,"#8c877f","#32302d","#e3e0d8","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-153524569",1,"159 rue Nationale. Paris","Vilacor",0,"File:159_rue_Nationale._Paris.jpg","thumb/6/65/159_rue_Nationale._Paris.jpg/960px-159_rue_Nationale._Paris.jpg","",4032,3024,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-124760874",1,"Rubell Family Collection, Miami, January 2009","Man Bartlett",0,"File:Rubell_Family_Collection,_Miami,_January_2009.jpg","thumb/4/41/Rubell_Family_Collection%2C_Miami%2C_January_2009.jpg/960px-Rubell_Family_Collection%2C_Miami%2C_January_2009.jpg","",3648,2736,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-132083723",1,"Madison Museum of Contemporary Art, Overture Center for the Arts, State Street and Henry Street, Madison, WI","Warren LeMay from Covington, KY, United States",0,"File:Madison_Museum_of_Contemporary_Art,_Overture_Center_for_the_Arts,_State_Street_and_Henry_Street,_Madison,_WI_(52733354447).jpg","thumb/d/d0/Madison_Museum_of_Contemporary_Art%2C_Overture_Center_for_the_Arts%2C_State_Street_and_Henry_Street%2C_Madison%2C_WI_%2852733354447%29.jpg/960px-Madison_Museum_of_Contemporary_Art%2C_Overture_Center_for_the_Arts%2C_State_Street_and_Henry_Street%2C_Madison%2C_WI_%2852733354447%29.jpg","",4032,3024,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-162752162",1,"The Lorraine Motel, National Civil Rights Museum, Mulberry Street, Memphis, TN","Warren LeMay from Chicago, IL, United States",0,"File:The_Lorraine_Motel,_National_Civil_Rights_Museum,_Mulberry_Street,_Memphis,_TN_(53699293417).jpg","thumb/6/6d/The_Lorraine_Motel%2C_National_Civil_Rights_Museum%2C_Mulberry_Street%2C_Memphis%2C_TN_%2853699293417%29.jpg/960px-The_Lorraine_Motel%2C_National_Civil_Rights_Museum%2C_Mulberry_Street%2C_Memphis%2C_TN_%2853699293417%29.jpg","",2934,3913,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-162752183",1,"Cars, The Lorraine Motel, National Civil Rights Museum, Mulberry Street, Memphis, TN","Warren LeMay from Chicago, IL, United States",0,"File:Cars,_The_Lorraine_Motel,_National_Civil_Rights_Museum,_Mulberry_Street,_Memphis,_TN_(53699292687).jpg","thumb/4/45/Cars%2C_The_Lorraine_Motel%2C_National_Civil_Rights_Museum%2C_Mulberry_Street%2C_Memphis%2C_TN_%2853699292687%29.jpg/960px-Cars%2C_The_Lorraine_Motel%2C_National_Civil_Rights_Museum%2C_Mulberry_Street%2C_Memphis%2C_TN_%2853699292687%29.jpg","",3024,4032,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,contemporary"],
  ["disc-wm-52644167",1,"Hans chr. hansen, architect, bellahøj koblingsstation, copenhagen, 1961-68. main facade.","seier+seier",0,"File:Hans_chr._hansen,_architect,_bellah%C3%B8j_koblingsstation,_copenhagen,_1961-68._main_facade._(9701963090).jpg","thumb/5/58/Hans_chr._hansen%2C_architect%2C_bellah%C3%B8j_koblingsstation%2C_copenhagen%2C_1961-68._main_facade._%289701963090%29.jpg/960px-Hans_chr._hansen%2C_architect%2C_bellah%C3%B8j_koblingsstation%2C_copenhagen%2C_1961-68._main_facade._%289701963090%29.jpg","",4053,4450,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-22023753",1,"Third floor of south facade - J Edgar Hoover Building - Washington DC - 2012","Tim Evanson",0,"File:Third_floor_of_south_facade_-_J_Edgar_Hoover_Building_-_Washington_DC_-_2012.jpg","thumb/5/5d/Third_floor_of_south_facade_-_J_Edgar_Hoover_Building_-_Washington_DC_-_2012.jpg/960px-Third_floor_of_south_facade_-_J_Edgar_Hoover_Building_-_Washington_DC_-_2012.jpg","",2000,1285,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-66245902",1,"Winnipeg","Herb Neufeld",0,"File:Winnipeg_(6408538681).jpg","thumb/6/6e/Winnipeg_%286408538681%29.jpg/960px-Winnipeg_%286408538681%29.jpg","",3255,2392,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-110260829",1,"Utica, New York - 11 - Utica State Office Building","Andre Carrotflower",0,"File:Utica,_New_York_-_11_-_Utica_State_Office_Building_-_20210828.jpg","thumb/1/15/Utica%2C_New_York_-_11_-_Utica_State_Office_Building_-_20210828.jpg/960px-Utica%2C_New_York_-_11_-_Utica_State_Office_Building_-_20210828.jpg","",2849,3798,"#8c877f","#32302d","#e3e0d8","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-189877108",1,"Directions","Michael Pardo from Niagara, Canada",0,"File:Directions_(16999310907).jpg","thumb/a/ad/Directions_%2816999310907%29.jpg/960px-Directions_%2816999310907%29.jpg","",1631,1080,"#8c877f","#32302d","#e3e0d8","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-72967688",1,"Jama masjid ahmedabad","Yash parmar123",0,"File:Jama_masjid_ahmedabad.jpg","thumb/0/0b/Jama_masjid_ahmedabad.jpg/960px-Jama_masjid_ahmedabad.jpg","",1334,750,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,stone"],
  ["disc-wm-197157430",1,"Dining room Universe Avney Moreshet 6c8f17b0","Baruch Niv (ברוך ניב)",0,"File:Dining_room_Universe_Avney_Moreshet_6c8f17b0.jpg","thumb/9/9c/Dining_room_Universe_Avney_Moreshet_6c8f17b0.jpg/960px-Dining_room_Universe_Avney_Moreshet_6c8f17b0.jpg","",3068,1848,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-142524856",1,"J. Welsh Humanities Building, University of South Carolina, Greene Street, Columbia, SC","w_lemay",0,"File:J._Welsh_Humanities_Building,_University_of_South_Carolina,_Greene_Street,_Columbia,_SC.jpg","thumb/f/f7/J._Welsh_Humanities_Building%2C_University_of_South_Carolina%2C_Greene_Street%2C_Columbia%2C_SC.jpg/960px-J._Welsh_Humanities_Building%2C_University_of_South_Carolina%2C_Greene_Street%2C_Columbia%2C_SC.jpg","",4284,5712,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-181743968",1,"Georgia, Abkhasia, Sukhumi, Sokhumi - Swimming pool WMID4715336","Guest",0,"File:Georgia,_Abkhasia,_Sukhumi,_Sokhumi_-_Swimming_pool_WMID4715336.jpg","thumb/3/3b/Georgia%2C_Abkhasia%2C_Sukhumi%2C_Sokhumi_-_Swimming_pool_WMID4715336.jpg/960px-Georgia%2C_Abkhasia%2C_Sukhumi%2C_Sokhumi_-_Swimming_pool_WMID4715336.jpg","",4896,3672,"#8c877f","#32302d","#e3e0d8","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-142524873",1,"Close-Hipp Buildings, University of South Carolina, Pendleton Street, Columbia, SC","w_lemay",0,"File:Close-Hipp_Buildings,_University_of_South_Carolina,_Pendleton_Street,_Columbia,_SC.jpg","thumb/b/b2/Close-Hipp_Buildings%2C_University_of_South_Carolina%2C_Pendleton_Street%2C_Columbia%2C_SC.jpg/960px-Close-Hipp_Buildings%2C_University_of_South_Carolina%2C_Pendleton_Street%2C_Columbia%2C_SC.jpg","",5491,4118,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-131567743",1,"Frank A. Sedita City Court Building, Delaware Avenue and Niagara Square, Buffalo, NY","w_lemay",0,"File:Frank_A._Sedita_City_Court_Building,_Delaware_Avenue_and_Niagara_Square,_Buffalo,_NY.jpg","thumb/9/9a/Frank_A._Sedita_City_Court_Building%2C_Delaware_Avenue_and_Niagara_Square%2C_Buffalo%2C_NY.jpg/960px-Frank_A._Sedita_City_Court_Building%2C_Delaware_Avenue_and_Niagara_Square%2C_Buffalo%2C_NY.jpg","",3743,3128,"#8c877f","#32302d","#e3e0d8","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-129655759",1,"Newark City Building, Main Street and 4th Street, Newark, OH","w_lemay",0,"File:Newark_City_Building,_Main_Street_and_4th_Street,_Newark,_OH.jpg","thumb/3/3c/Newark_City_Building%2C_Main_Street_and_4th_Street%2C_Newark%2C_OH.jpg/960px-Newark_City_Building%2C_Main_Street_and_4th_Street%2C_Newark%2C_OH.jpg","",3822,2866,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-164550358",1,"Former Building of the Science-Technology Department of the National Scientific Library of Georgia, Tbilisi","FingerWiki",0,"File:Former_Building_of_the_Science-Technology_Department_of_the_National_Scientific_Library_of_Georgia,_Tbilisi.jpg","thumb/7/71/Former_Building_of_the_Science-Technology_Department_of_the_National_Scientific_Library_of_Georgia%2C_Tbilisi.jpg/960px-Former_Building_of_the_Science-Technology_Department_of_the_National_Scientific_Library_of_Georgia%2C_Tbilisi.jpg","",4080,3072,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-164365935",1,"Kirsch House, Fair Oaks Avenue and Greenfield Street, Oak Park, IL - Flickr - w lemay","Warren LeMay from Chicago, IL, United States",0,"File:Kirsch_House,_Fair_Oaks_Avenue_and_Greenfield_Street,_Oak_Park,_IL_-_Flickr_-_w_lemay.jpg","thumb/b/b8/Kirsch_House%2C_Fair_Oaks_Avenue_and_Greenfield_Street%2C_Oak_Park%2C_IL_-_Flickr_-_w_lemay.jpg/960px-Kirsch_House%2C_Fair_Oaks_Avenue_and_Greenfield_Street%2C_Oak_Park%2C_IL_-_Flickr_-_w_lemay.jpg","",3924,2943,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-181740387",1,"Georgia, Abkhasia, Ochamchira, Новый Кындыг (Ахали Киндги) - Заброшенный дом WMID7635576","Tesla059",0,"File:Georgia,_Abkhasia,_Ochamchira,_%D0%9D%D0%BE%D0%B2%D1%8B%D0%B9_%D0%9A%D1%8B%D0%BD%D0%B4%D1%8B%D0%B3_(%D0%90%D1%85%D0%B0%D0%BB%D0%B8_%D0%9A%D0%B8%D0%BD%D0%B4%D0%B3%D0%B8)_-_%D0%97%D0%B0%D0%B1%D1%80%D0%BE%D1%88%D0%B5%D0%BD%D0%BD%D1%8B%D0%B9_%D0%B4%D0%BE%D0%BC_WMID7635576.jpg","thumb/3/39/Georgia%2C_Abkhasia%2C_Ochamchira%2C_%D0%9D%D0%BE%D0%B2%D1%8B%D0%B9_%D0%9A%D1%8B%D0%BD%D0%B4%D1%8B%D0%B3_%28%D0%90%D1%85%D0%B0%D0%BB%D0%B8_%D0%9A%D0%B8%D0%BD%D0%B4%D0%B3%D0%B8%29_-_%D0%97%D0%B0%D0%B1%D1%80%D0%BE%D1%88%D0%B5%D0%BD%D0%BD%D1%8B%D0%B9_%D0%B4%D0%BE%D0%BC_WMID7635576.jpg/960px-Georgia%2C_Abkhasia%2C_Ochamchira%2C_%D0%9D%D0%BE%D0%B2%D1%8B%D0%B9_%D0%9A%D1%8B%D0%BD%D0%B4%D1%8B%D0%B3_%28%D0%90%D1%85%D0%B0%D0%BB%D0%B8_%D0%9A%D0%B8%D0%BD%D0%B4%D0%B3%D0%B8%29_-_%D0%97%D0%B0%D0%B1%D1%80%D0%BE%D1%88%D0%B5%D0%BD%D0%BD%D1%8B%D0%B9_%D0%B4%D0%BE%D0%BC_WMID7635576.jpg","",1800,1200,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,spiral"],
  ["disc-wm-164975249",1,"嘔吐 罰金 2万円","Dale Cruse from San Francisco, CA, USA",0,"File:%E5%98%94%E5%90%90_%E7%BD%B0%E9%87%91_2%E4%B8%87%E5%86%86_(54368068879).jpg","thumb/d/d2/%E5%98%94%E5%90%90_%E7%BD%B0%E9%87%91_2%E4%B8%87%E5%86%86_%2854368068879%29.jpg/960px-%E5%98%94%E5%90%90_%E7%BD%B0%E9%87%91_2%E4%B8%87%E5%86%86_%2854368068879%29.jpg","",2257,4013,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,japanese"],
  ["disc-wm-66142463",1,"Interior. hans christian hansen, architect- tagensbo kirke - church, copenhagen 1966-1970.","seier+seier",0,"File:Interior._hans_christian_hansen,_architect-_tagensbo_kirke_-_church,_copenhagen_1966-1970._(14664718136).jpg","thumb/1/12/Interior._hans_christian_hansen%2C_architect-_tagensbo_kirke_-_church%2C_copenhagen_1966-1970._%2814664718136%29.jpg/960px-Interior._hans_christian_hansen%2C_architect-_tagensbo_kirke_-_church%2C_copenhagen_1966-1970._%2814664718136%29.jpg","",3921,4376,"#8c877f","#32302d","#e3e0d8","architecture,image,facade,concrete,geometry,modernist"],
  ["disc-wm-66142455",1,"Hans chr. hansen, architect- svanemølle koblingsstation, copenhagen 1966-1968","seier+seier",0,"File:Hans_chr._hansen,_architect-_svanem%C3%B8lle_koblingsstation,_copenhagen_1966-1968_(5692115853).jpg","thumb/f/ff/Hans_chr._hansen%2C_architect-_svanem%C3%B8lle_koblingsstation%2C_copenhagen_1966-1968_%285692115853%29.jpg/960px-Hans_chr._hansen%2C_architect-_svanem%C3%B8lle_koblingsstation%2C_copenhagen_1966-1968_%285692115853%29.jpg","",4412,5090,"#8c877f","#32302d","#e3e0d8","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-110260825",1,"Utica, New York - 07 - Utica State Office Building from Elizabeth Street","Andre Carrotflower",0,"File:Utica,_New_York_-_07_-_Utica_State_Office_Building_from_Elizabeth_Street_-_20210828.jpg","thumb/c/c6/Utica%2C_New_York_-_07_-_Utica_State_Office_Building_from_Elizabeth_Street_-_20210828.jpg/960px-Utica%2C_New_York_-_07_-_Utica_State_Office_Building_from_Elizabeth_Street_-_20210828.jpg","",2674,3565,"#5b6670","#1f2429","#d4d8dc","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-94014823",1,"Ketter Hall, University at Buffalo North Campus, Amherst, New York","Andre Carrotflower",0,"File:Ketter_Hall,_University_at_Buffalo_North_Campus,_Amherst,_New_York_-_20200824.jpg","thumb/c/cc/Ketter_Hall%2C_University_at_Buffalo_North_Campus%2C_Amherst%2C_New_York_-_20200824.jpg/960px-Ketter_Hall%2C_University_at_Buffalo_North_Campus%2C_Amherst%2C_New_York_-_20200824.jpg","",4032,2419,"#7a7d80","#26282b","#dad9d5","architecture,image,facade,concrete,geometry,brutalist"],
  ["disc-wm-83680173",2,"Ocean waves at Lækjavik beach, Iceland","Alexander Grebenkov",1,"File:Ocean_waves_at_L%C3%A6kjavik_beach,_Iceland.webm","thumb/9/9b/Ocean_waves_at_L%C3%A6kjavik_beach%2C_Iceland.webm/960px-Ocean_waves_at_L%C3%A6kjavik_beach%2C_Iceland.webm.jpg","9/9b/Ocean_waves_at_L%C3%A6kjavik_beach%2C_Iceland.webm",1920,1080,"#655950","#919ca7","#cfd8e4","film,video,loop,motion,ocean,waves"],
  ["disc-wm-186480855",2,"Harvest (20200822-NRCS-LSC-1135)","USDAgov",1,"File:Harvest_(20200822-NRCS-LSC-1135).webm","thumb/4/4e/Harvest_%2820200822-NRCS-LSC-1135%29.webm/960px-Harvest_%2820200822-NRCS-LSC-1135%29.webm.jpg","4/4e/Harvest_%2820200822-NRCS-LSC-1135%29.webm",1920,1080,"#7d7c76","#000000","#1e170e","film,video,loop,motion,rain,night"],
  ["disc-wm-68956985",2,"Timelapse CUMULONIMBUS sobre Logroño. Convección 07-05-2018","Jose Calvo",1,"File:Timelapse_CUMULONIMBUS_sobre_Logro%C3%B1o._Convecci%C3%B3n_07-05-2018.webm","thumb/5/57/Timelapse_CUMULONIMBUS_sobre_Logro%C3%B1o._Convecci%C3%B3n_07-05-2018.webm/960px-Timelapse_CUMULONIMBUS_sobre_Logro%C3%B1o._Convecci%C3%B3n_07-05-2018.webm.jpg","5/57/Timelapse_CUMULONIMBUS_sobre_Logro%C3%B1o._Convecci%C3%B3n_07-05-2018.webm",1280,720,"#304366","#9398a0","#596172","film,video,loop,motion,clouds,timelapse"],
  ["disc-wm-143447852",2,"Asperitas clouds in Santa Barbara in 2023 - timelapse","Joan Dudney",1,"File:Asperitas_clouds_in_Santa_Barbara_in_2023_-_timelapse.webm","thumb/e/ec/Asperitas_clouds_in_Santa_Barbara_in_2023_-_timelapse.webm/960px-Asperitas_clouds_in_Santa_Barbara_in_2023_-_timelapse.webm.jpg","e/ec/Asperitas_clouds_in_Santa_Barbara_in_2023_-_timelapse.webm",1280,720,"#7d97b0","#a7b8c8","#132119","film,video,loop,motion,clouds,timelapse"],
  ["disc-wm-73179050",2,"Azores – São Miguel – South","Maximilian Schönherr",1,"File:Azores_%E2%80%93_S%C3%A3o_Miguel_%E2%80%93_South.webm","thumb/f/f9/Azores_%E2%80%93_S%C3%A3o_Miguel_%E2%80%93_South.webm/960px-Azores_%E2%80%93_S%C3%A3o_Miguel_%E2%80%93_South.webm.jpg","f/f9/Azores_%E2%80%93_S%C3%A3o_Miguel_%E2%80%93_South.webm",1280,720,"#dcdde2","#646a66","#2e3324","film,video,loop,motion,fog,mountain"],
  ["disc-wm-98195748",2,"Montoj apud Maĉupikĉuo","RG72",1,"File:Montoj_apud_Ma%C4%89upik%C4%89uo.webm","thumb/e/e3/Montoj_apud_Ma%C4%89upik%C4%89uo.webm/960px-Montoj_apud_Ma%C4%89upik%C4%89uo.webm.jpg","e/e3/Montoj_apud_Ma%C4%89upik%C4%89uo.webm",1920,1080,"#d7d9e0","#363435","#1d1d1d","film,video,loop,motion,fog,mountain"],
  ["disc-wm-98195749",2,"Montoj apud Maĉupikĉuo 2","RG72",1,"File:Montoj_apud_Ma%C4%89upik%C4%89uo_2.webm","thumb/5/58/Montoj_apud_Ma%C4%89upik%C4%89uo_2.webm/960px-Montoj_apud_Ma%C4%89upik%C4%89uo_2.webm.jpg","5/58/Montoj_apud_Ma%C4%89upik%C4%89uo_2.webm",1920,1080,"#ffffff","#60605f","#47443b","film,video,loop,motion,fog,mountain"],
  ["disc-wm-99860547",2,"Nebbia, Monte Generoso","Jo-Jo Eumerus",1,"File:Nebbia,_Monte_Generoso.webm","thumb/2/24/Nebbia%2C_Monte_Generoso.webm/960px-Nebbia%2C_Monte_Generoso.webm.jpg","2/24/Nebbia%2C_Monte_Generoso.webm",1080,1920,"#d2dee8","#453e26","#acb0ad","film,video,loop,motion,fog,mountain"],
  ["disc-wm-88850271",2,"Light & shadow","Myousry6666",1,"File:Light_%26_shadow.webm","thumb/2/28/Light_%26_shadow.webm/960px-Light_%26_shadow.webm.jpg","2/28/Light_%26_shadow.webm",1920,1080,"#c7c4c7","#b3afb1","#8d8b8f","film,video,loop,motion,sunlight,shadow"],
  ["disc-wm-143720687",2,"PIA26209-MarsDay-HazcamNW-20231108","NASA/JPL-Caltech",1,"File:PIA26209-MarsDay-HazcamNW-20231108.webm","thumb/2/22/PIA26209-MarsDay-HazcamNW-20231108.webm/960px-PIA26209-MarsDay-HazcamNW-20231108.webm.jpg","2/22/PIA26209-MarsDay-HazcamNW-20231108.webm",1080,1080,"#8c8c8c","#313131","#d7d7d7","film,video,loop,motion,sunlight,shadow"],
  ["disc-wm-143720844",2,"PIA26209-MarsDay-HazcamSE-20231108","NASA/JPL-Caltech",1,"File:PIA26209-MarsDay-HazcamSE-20231108.webm","thumb/5/5c/PIA26209-MarsDay-HazcamSE-20231108.webm/960px-PIA26209-MarsDay-HazcamSE-20231108.webm.jpg","5/5c/PIA26209-MarsDay-HazcamSE-20231108.webm",1080,1080,"#9b9b9b","#191919","#393939","film,video,loop,motion,sunlight,shadow"],
  ["disc-wm-158941433",2,"The sounds of BepiColombo's sixth flight past Mercury ESA505847","European Space Agency",1,"File:The_sounds_of_BepiColombo%27s_sixth_flight_past_Mercury_ESA505847.webm","thumb/1/1e/The_sounds_of_BepiColombo%27s_sixth_flight_past_Mercury_ESA505847.webm/960px-The_sounds_of_BepiColombo%27s_sixth_flight_past_Mercury_ESA505847.webm.jpg","1/1e/The_sounds_of_BepiColombo%27s_sixth_flight_past_Mercury_ESA505847.webm",1920,1080,"#000000","#1d1c1b","#373534","film,video,loop,motion,sunlight,shadow"],
  ["disc-wm-39078166",2,"Fish and their reflections","The Nature Box",1,"File:Fish_and_their_reflections.webm","thumb/2/27/Fish_and_their_reflections.webm/960px-Fish_and_their_reflections.webm.jpg","2/27/Fish_and_their_reflections.webm",1920,1080,"#4f4e53","#2d351d","#3e4038","film,video,loop,motion,water,reflection"],
  ["disc-wm-88854118",2,"Sun rays playing hide and seek","Myousry6666",1,"File:Sun_rays_playing_hide_and_seek.webm","thumb/b/b1/Sun_rays_playing_hide_and_seek.webm/960px-Sun_rays_playing_hide_and_seek.webm.jpg","b/b1/Sun_rays_playing_hide_and_seek.webm",1920,1080,"#c1c2c7","#a1a0a4","#7d7b7c","film,video,loop,motion,water,reflection"],
  ["disc-wm-92434215",2,"Renton, WA - May Creek - sun reflecting on tree","Joe Mabel on Vimeo as Joe Mabel",1,"File:Renton,_WA_-_May_Creek_-_sun_reflecting_on_tree.webm","thumb/5/5b/Renton%2C_WA_-_May_Creek_-_sun_reflecting_on_tree.webm/960px-Renton%2C_WA_-_May_Creek_-_sun_reflecting_on_tree.webm.jpg","5/5b/Renton%2C_WA_-_May_Creek_-_sun_reflecting_on_tree.webm",1920,1080,"#0e1b05","#3b5121","#1a480e","film,video,loop,motion,water,reflection"],
  ["disc-wm-178718869",2,"Migrating Geese-1013611, Dingle Peninsula, Co. Kerry, Ireland","Maoileann",1,"File:Migrating_Geese-1013611,_Dingle_Peninsula,_Co._Kerry,_Ireland.webm","thumb/5/58/Migrating_Geese-1013611%2C_Dingle_Peninsula%2C_Co._Kerry%2C_Ireland.webm/960px-Migrating_Geese-1013611%2C_Dingle_Peninsula%2C_Co._Kerry%2C_Ireland.webm.jpg","5/58/Migrating_Geese-1013611%2C_Dingle_Peninsula%2C_Co._Kerry%2C_Ireland.webm",1920,1080,"#91c5ef","#73aae0","#6496cc","film,video,loop,motion,water,reflection"],
  ["disc-wm-165926739",2,"Crack in the Ground (33864703245)","BLM Oregon & Washington",1,"File:Crack_in_the_Ground_(33864703245).webm","thumb/e/ee/Crack_in_the_Ground_%2833864703245%29.webm/960px-Crack_in_the_Ground_%2833864703245%29.webm.jpg","e/ee/Crack_in_the_Ground_%2833864703245%29.webm",1920,1080,"#666365","#f3ffff","#333130","film,video,loop,motion,snow,falling"],
  ["disc-wm-145011843",2,"Big Waves Hitting Shore and Sea Lions - Free Stock Creative Commons Video","Freestocks",1,"File:Big_Waves_Hitting_Shore_and_Sea_Lions_-_Free_Stock_Creative_Commons_Video.webm","thumb/5/50/Big_Waves_Hitting_Shore_and_Sea_Lions_-_Free_Stock_Creative_Commons_Video.webm/960px-Big_Waves_Hitting_Shore_and_Sea_Lions_-_Free_Stock_Creative_Commons_Video.webm.jpg","5/50/Big_Waves_Hitting_Shore_and_Sea_Lions_-_Free_Stock_Creative_Commons_Video.webm",1280,720,"#000000","#101013","#434547","film,video,loop,motion,sea,waves,shore"],
  ["disc-wm-167744271",2,"The blue sky kisses the green ocean, as I stand on the shore of little brown sand, watching evening melt into waves","Mathanprasath K",1,"File:The_blue_sky_kisses_the_green_ocean,_as_I_stand_on_the_shore_of_little_brown_sand,_watching_evening_melt_into_waves.webm","thumb/6/63/The_blue_sky_kisses_the_green_ocean%2C_as_I_stand_on_the_shore_of_little_brown_sand%2C_watching_evening_melt_into_waves.webm/960px-The_blue_sky_kisses_the_green_ocean%2C_as_I_stand_on_the_shore_of_little_brown_sand%2C_watching_evening_melt_into_waves.webm.jpg","6/63/The_blue_sky_kisses_the_green_ocean%2C_as_I_stand_on_the_shore_of_little_brown_sand%2C_watching_evening_melt_into_waves.webm",1080,1920,"#66615a","#a1bdd6","#8ea9c1","film,video,loop,motion,sea,waves,shore"],
  ["disc-wm-62226595",2,"Marmore's falls (full flow)","Horcrux92",1,"File:Marmore%27s_falls_(full_flow).webm","thumb/a/a3/Marmore%27s_falls_%28full_flow%29.webm/960px-Marmore%27s_falls_%28full_flow%29.webm.jpg","a/a3/Marmore%27s_falls_%28full_flow%29.webm",1920,1080,"#7c8462","#2a2d28","#535842","film,video,loop,motion,river,flow"],
  ["disc-wm-149828399",2,"River flow of Bahorok river Bukit Lawang North Sumatra","Nafisathallah",1,"File:River_flow_of_Bahorok_river_Bukit_Lawang_North_Sumatra.webm","thumb/6/60/River_flow_of_Bahorok_river_Bukit_Lawang_North_Sumatra.webm/960px-River_flow_of_Bahorok_river_Bukit_Lawang_North_Sumatra.webm.jpg","6/60/River_flow_of_Bahorok_river_Bukit_Lawang_North_Sumatra.webm",1920,1080,"#a7a6a6","#4f5a39","#3f4131","film,video,loop,motion,river,flow"],
  ["disc-wm-24404260",2,"Clouds at sunset (time lapse)","https://www.youtube.com/user/Editor",1,"File:Clouds_at_sunset_(time_lapse).webm","thumb/4/47/Clouds_at_sunset_%28time_lapse%29.webm/960px-Clouds_at_sunset_%28time_lapse%29.webm.jpg","4/47/Clouds_at_sunset_%28time_lapse%29.webm",1920,1080,"#90868a","#4b3f48","#7b6969","film,video,loop,motion,sunset,sky"],
  ["disc-wm-165924279",2,"Wallowa River (35166286545)","BLM Oregon & Washington",1,"File:Wallowa_River_(35166286545).webm","thumb/6/6a/Wallowa_River_%2835166286545%29.webm/960px-Wallowa_River_%2835166286545%29.webm.jpg","6/6a/Wallowa_River_%2835166286545%29.webm",1920,1080,"#47561f","#71735c","#f6f7fa","film,video,loop,motion,river,flow"],
  ["disc-wm-44908005",2,"Grand View Point - sunset to moonrise","John Fowler",1,"File:Grand_View_Point_-_sunset_to_moonrise.webm","thumb/0/01/Grand_View_Point_-_sunset_to_moonrise.webm/960px-Grand_View_Point_-_sunset_to_moonrise.webm.jpg","0/01/Grand_View_Point_-_sunset_to_moonrise.webm",1920,1080,"#040001","#130b09","#170f0a","film,video,loop,motion,sunset,sky"],
  ["disc-wm-42731358",2,"Sunset in Spain","BY-YOUR-⌘",1,"File:Sunset_in_Spain.webm","thumb/c/c3/Sunset_in_Spain.webm/960px-Sunset_in_Spain.webm.jpg","c/c3/Sunset_in_Spain.webm",1920,1080,"#000000","#2d398b","#743970","film,video,loop,motion,sunset,sky"],
  ["disc-wm-45162975",2,"Southern sky time-lapse","Carlos Pena",1,"File:Southern_sky_time-lapse.webm","thumb/c/c7/Southern_sky_time-lapse.webm/960px-Southern_sky_time-lapse.webm.jpg","c/c7/Southern_sky_time-lapse.webm",1920,1080,"#0e0c21","#38292c","#151331","film,video,loop,motion,sunset,sky"],
  ["disc-wm-179666577",2,"Cascadas en Garganta del Diablo en Iguazú con gran caudal de agua","Brandon Antonio Segura Torres & Priscilla Vieto Bonilla",1,"File:Cascadas_en_Garganta_del_Diablo_en_Iguaz%C3%BA_con_gran_caudal_de_agua.webm","thumb/7/76/Cascadas_en_Garganta_del_Diablo_en_Iguaz%C3%BA_con_gran_caudal_de_agua.webm/960px-Cascadas_en_Garganta_del_Diablo_en_Iguaz%C3%BA_con_gran_caudal_de_agua.webm.jpg","7/76/Cascadas_en_Garganta_del_Diablo_en_Iguaz%C3%BA_con_gran_caudal_de_agua.webm",1920,1080,"#beb9bb","#706354","#a4998d","film,video,loop,motion,waterfall,mist"],
  ["disc-wm-179666596",2,"Garganta del Diablo en el Iguazú","Brandon Antonio Segura Torres & Priscilla Vieto Bonilla",1,"File:Garganta_del_Diablo_en_el_Iguaz%C3%BA.webm","thumb/1/15/Garganta_del_Diablo_en_el_Iguaz%C3%BA.webm/960px-Garganta_del_Diablo_en_el_Iguaz%C3%BA.webm.jpg","1/15/Garganta_del_Diablo_en_el_Iguaz%C3%BA.webm",2160,3840,"#9e9593","#77716d","#a9abb3","film,video,loop,motion,waterfall,mist"],
  ["disc-wm-84288035",2,"Ocean Moon Glint and City Night Lights in 4K","NASA",1,"File:Ocean_Moon_Glint_and_City_Night_Lights_in_4K.webm","thumb/b/b9/Ocean_Moon_Glint_and_City_Night_Lights_in_4K.webm/960px-Ocean_Moon_Glint_and_City_Night_Lights_in_4K.webm.jpg","b/b9/Ocean_Moon_Glint_and_City_Night_Lights_in_4K.webm",1920,1080,"#000000","#2f364f","#bdbfc1","film,video,loop,motion,night,city,lights"],
  ["disc-wm-141616933",2,"Night Lights 2012 - The Black Marble","NASA Earth Observatory image and animation by Robert Simmon, using Suomi NPP VIIRS data provided courtesy of Chris Elvid",1,"File:Night_Lights_2012_-_The_Black_Marble.webm","thumb/9/90/Night_Lights_2012_-_The_Black_Marble.webm/960px-Night_Lights_2012_-_The_Black_Marble.webm.jpg","9/90/Night_Lights_2012_-_The_Black_Marble.webm",1920,1080,"#000000","#12162b","#2f384a","film,video,loop,motion,night,city,lights"],
  ["disc-wm-149743028",2,"Change in Night Lights between 2012 and 2023 (SVS5276 - nightlights flat series stills india 2160p3 h265)","NASA's Scientific Visualization Studio - USRA/Kel Elkins, University of Maryland/Zhuosen Wang, Leidos/Miguel Román, SSAI",1,"File:Change_in_Night_Lights_between_2012_and_2023_(SVS5276_-_nightlights_flat_series_stills_india_2160p3_h265).webm","thumb/7/72/Change_in_Night_Lights_between_2012_and_2023_%28SVS5276_-_nightlights_flat_series_stills_india_2160p3_h265%29.webm/960px-Change_in_Night_Lights_between_2012_and_2023_%28SVS5276_-_nightlights_flat_series_stills_india_2160p3_h265%29.webm.jpg","7/72/Change_in_Night_Lights_between_2012_and_2023_%28SVS5276_-_nightlights_flat_series_stills_india_2160p3_h265%29.webm",3840,2160,"#010207","#2c2921","#1f1d16","film,video,loop,motion,night,city,lights"],
  ["disc-wm-149823490",2,"Change in Night Lights between 2012 and 2023 (SVS5276 - nightlights flat series stills 2160p3 h265)","NASA's Scientific Visualization Studio - USRA/Kel Elkins, University of Maryland/Zhuosen Wang, Leidos/Miguel Román, SSAI",1,"File:Change_in_Night_Lights_between_2012_and_2023_(SVS5276_-_nightlights_flat_series_stills_2160p3_h265).webm","thumb/5/5e/Change_in_Night_Lights_between_2012_and_2023_%28SVS5276_-_nightlights_flat_series_stills_2160p3_h265%29.webm/960px-Change_in_Night_Lights_between_2012_and_2023_%28SVS5276_-_nightlights_flat_series_stills_2160p3_h265%29.webm.jpg","5/5e/Change_in_Night_Lights_between_2012_and_2023_%28SVS5276_-_nightlights_flat_series_stills_2160p3_h265%29.webm",3840,2160,"#010207","#2b2b29","#0f0f0e","film,video,loop,motion,night,city,lights"],
  ["disc-wm-67090360",2,"A tree branch bends and swings in the wind during","Ser Amantio di Nicolao",1,"File:A_tree_branch_bends_and_swings_in_the_wind_during.webm","thumb/e/e8/A_tree_branch_bends_and_swings_in_the_wind_during.webm/960px-A_tree_branch_bends_and_swings_in_the_wind_during.webm.jpg","e/e8/A_tree_branch_bends_and_swings_in_the_wind_during.webm",1920,1080,"#63799e","#8eabd4","#758aaf","film,video,loop,motion,trees,wind"],
  ["disc-wm-94471998",2,"Viento agitando los árboles en Valencia 01","Dorieo",1,"File:Viento_agitando_los_%C3%A1rboles_en_Valencia_01.webm","thumb/f/f7/Viento_agitando_los_%C3%A1rboles_en_Valencia_01.webm/960px-Viento_agitando_los_%C3%A1rboles_en_Valencia_01.webm.jpg","f/f7/Viento_agitando_los_%C3%A1rboles_en_Valencia_01.webm",1920,1080,"#f9ffff","#3e3c25","#2c2915","film,video,loop,motion,trees,wind"],
  ["disc-wm-104391977",2,"Tuuleheide Viimsis 2020","Sillerkiil",1,"File:Tuuleheide_Viimsis_2020_.webm","thumb/1/11/Tuuleheide_Viimsis_2020_.webm/960px-Tuuleheide_Viimsis_2020_.webm.jpg","1/11/Tuuleheide_Viimsis_2020_.webm",1280,720,"#a3a890","#8c917c","#778469","film,video,loop,motion,trees,wind"],
  ["disc-wm-107773530",2,"Joshua Tree National Park - 27327156848","Jeremy Thompson",1,"File:Joshua_Tree_National_Park_-_27327156848.webm","thumb/d/d9/Joshua_Tree_National_Park_-_27327156848.webm/960px-Joshua_Tree_National_Park_-_27327156848.webm.jpg","d/d9/Joshua_Tree_National_Park_-_27327156848.webm",1920,1080,"#8b8eae","#3a4873","#a0a5c6","film,video,loop,motion,trees,wind"],
  ["disc-wm-91718248",2,"Corona.Candle","Bautsch",1,"File:Corona.Candle.webm","thumb/7/72/Corona.Candle.webm/960px-Corona.Candle.webm.jpg","7/72/Corona.Candle.webm",1920,1080,"#070100","#562c14","#030001","film,video,loop,motion,candle,flame"],
  ["disc-wm-96045294",2,"Lightning-Arrester-with-candle-closeup","Georg Fuchs, MikeRun",1,"File:Lightning-Arrester-with-candle-closeup.webm","thumb/c/cf/Lightning-Arrester-with-candle-closeup.webm/960px-Lightning-Arrester-with-candle-closeup.webm.jpg","c/cf/Lightning-Arrester-with-candle-closeup.webm",1280,720,"#33615c","#a9a298","#546a64","film,video,loop,motion,candle,flame"],
  ["disc-wm-96047343",2,"Lightning-Arrester-with-candle","Georg Fuchs, MikeRun",1,"File:Lightning-Arrester-with-candle.webm","thumb/4/45/Lightning-Arrester-with-candle.webm/960px-Lightning-Arrester-with-candle.webm.jpg","4/45/Lightning-Arrester-with-candle.webm",1280,720,"#506e62","#bdb8a6","#47665a","film,video,loop,motion,candle,flame"],
  ["disc-wm-98966167",2,"Pink candle burning","Jahobr",1,"File:Pink_candle_burning.webm","thumb/6/65/Pink_candle_burning.webm/960px-Pink_candle_burning.webm.jpg","6/65/Pink_candle_burning.webm",720,720,"#160e07","#c89791","#4a332b","film,video,loop,motion,candle,flame"],
  ["disc-wm-165954640",2,"-TravelTuesday with My Public Lands (23825649569)","mypubliclands",1,"File:-TravelTuesday_with_My_Public_Lands_(23825649569).webm","thumb/4/40/-TravelTuesday_with_My_Public_Lands_%2823825649569%29.webm/960px--TravelTuesday_with_My_Public_Lands_%2823825649569%29.webm.jpg","4/40/-TravelTuesday_with_My_Public_Lands_%2823825649569%29.webm",1920,1280,"#000000","#7690b1","#4f6b91","film,video,loop,motion,waves,rocky,coast"],
  ["disc-wm-34144011",2,"Grand Canyon National Park timelapse from Yaki Point","Grand Canyon National Park Service",1,"File:Grand_Canyon_National_Park_timelapse_from_Yaki_Point.webm","thumb/5/5d/Grand_Canyon_National_Park_timelapse_from_Yaki_Point.webm/960px-Grand_Canyon_National_Park_timelapse_from_Yaki_Point.webm.jpg","5/5d/Grand_Canyon_National_Park_timelapse_from_Yaki_Point.webm",1280,720,"#b5c6d2","#867578","#4d4f60","film,video,loop,motion,sunset,clouds,timelapse"],
  ["disc-wm-68311599",2,"Cloudy sunset on the edge of small town. HD 1080p Timelapse (video)","Sparkus Design",1,"File:Cloudy_sunset_on_the_edge_of_small_town._HD_1080p_Timelapse_(video).webm","thumb/8/86/Cloudy_sunset_on_the_edge_of_small_town._HD_1080p_Timelapse_%28video%29.webm/960px-Cloudy_sunset_on_the_edge_of_small_town._HD_1080p_Timelapse_%28video%29.webm.jpg","8/86/Cloudy_sunset_on_the_edge_of_small_town._HD_1080p_Timelapse_%28video%29.webm",1920,1080,"#989ba0","#334d60","#818791","film,video,loop,motion,sunset,clouds,timelapse"],
  ["disc-wm-68311776",2,"Second Glow (video)","John Fowler (away)",1,"File:Second_Glow_(video).webm","thumb/1/14/Second_Glow_%28video%29.webm/960px-Second_Glow_%28video%29.webm.jpg","1/14/Second_Glow_%28video%29.webm",3840,2160,"#8595ab","#a9b6c2","#151a27","film,video,loop,motion,sunset,clouds,timelapse"],
  ["disc-wm-165950611",2,"Grand Canyon Nat Park- Time-lapse Video from Yaki Point (8931531533)","Grand Canyon NPS",1,"File:Grand_Canyon_Nat_Park-_Time-lapse_Video_from_Yaki_Point_(8931531533).webm","thumb/a/a8/Grand_Canyon_Nat_Park-_Time-lapse_Video_from_Yaki_Point_%288931531533%29.webm/960px-Grand_Canyon_Nat_Park-_Time-lapse_Video_from_Yaki_Point_%288931531533%29.webm.jpg","a/a8/Grand_Canyon_Nat_Park-_Time-lapse_Video_from_Yaki_Point_%288931531533%29.webm",1280,720,"#b6c6d3","#877679","#4d4f61","film,video,loop,motion,sunset,clouds,timelapse"],
  ["disc-wm-194197690",2,"Irminger waves without sound","Ocean Observatories Initiative",1,"File:Irminger_waves_without_sound_(OOI).webm","thumb/5/5d/Irminger_waves_without_sound_%28OOI%29.webm/960px-Irminger_waves_without_sound_%28OOI%29.webm.jpg","5/5d/Irminger_waves_without_sound_%28OOI%29.webm",1920,1080,"#33608c","#1e2a38","#dce5ec","film,video,loop,motion,ocean,waves"],
  ["disc-wm-66989018",2,"Raindrops against the window in the night city, Las Palmas","slavikfi (Vjatseslav Robtsenkov)",1,"File:Raindrops_against_the_window_in_the_night_city,_Las_Palmas.webm","thumb/9/95/Raindrops_against_the_window_in_the_night_city%2C_Las_Palmas.webm/960px-Raindrops_against_the_window_in_the_night_city%2C_Las_Palmas.webm.jpg","9/95/Raindrops_against_the_window_in_the_night_city%2C_Las_Palmas.webm",1280,720,"#1f2c3d","#c78b4a","#6e8296","film,video,loop,rain,window"],
  ["disc-wm-24562730",2,"Wolken Zeitraffer - Clouds Timelapse","https://www.youtube.com/user/FreeSwissVideo",1,"File:Wolken_Zeitraffer_-_Clouds_Timelapse_(Royalty_Free)_(Kostenlos)_1280x720p_60FPS.webm","thumb/7/78/Wolken_Zeitraffer_-_Clouds_Timelapse_%28Royalty_Free%29_%28Kostenlos%29_1280x720p_60FPS.webm/960px-Wolken_Zeitraffer_-_Clouds_Timelapse_%28Royalty_Free%29_%28Kostenlos%29_1280x720p_60FPS.webm.jpg","7/78/Wolken_Zeitraffer_-_Clouds_Timelapse_%28Royalty_Free%29_%28Kostenlos%29_1280x720p_60FPS.webm",1280,720,"#c47a3f","#242c3b","#e8cca8","film,video,loop,clouds,timelapse"],
  ["disc-wm-24562742",2,"Wolken Zeitraffer 2 - Clouds Timelapse 2","https://www.youtube.com/user/FreeSwissVideo",1,"File:Wolken_Zeitraffer_2_-_Clouds_Timelapse_2_(Royalty_Free)_(Kostenlos)_1280x720p_60FPS.webm","thumb/7/73/Wolken_Zeitraffer_2_-_Clouds_Timelapse_2_%28Royalty_Free%29_%28Kostenlos%29_1280x720p_60FPS.webm/960px-Wolken_Zeitraffer_2_-_Clouds_Timelapse_2_%28Royalty_Free%29_%28Kostenlos%29_1280x720p_60FPS.webm.jpg","7/73/Wolken_Zeitraffer_2_-_Clouds_Timelapse_2_%28Royalty_Free%29_%28Kostenlos%29_1280x720p_60FPS.webm",1280,720,"#35586b","#1a222b","#cdd8df","film,video,loop,clouds,timelapse"],
  ["disc-wm-24562757",2,"Morgen Wolken Zeitraffer - Morning Clouds Timelapse 4096x2304p 100FPS","https://www.youtube.com/user/FreeSwissVideo",1,"File:Morgen_Wolken_Zeitraffer_-_Morning_Clouds_Timelapse_(Royalty_Free)_(Kostenlos)_4096x2304p_100FPS.webm","thumb/7/7d/Morgen_Wolken_Zeitraffer_-_Morning_Clouds_Timelapse_%28Royalty_Free%29_%28Kostenlos%29_4096x2304p_100FPS.webm/960px-Morgen_Wolken_Zeitraffer_-_Morning_Clouds_Timelapse_%28Royalty_Free%29_%28Kostenlos%29_4096x2304p_100FPS.webm.jpg","7/7d/Morgen_Wolken_Zeitraffer_-_Morning_Clouds_Timelapse_%28Royalty_Free%29_%28Kostenlos%29_4096x2304p_100FPS.webm",1920,1080,"#d47c3c","#2d3548","#f0c994","film,video,loop,clouds,timelapse"],
  ["disc-wm-165947649",2,"Day 2- Spring footage of Professor Creek Waterfall","BLMUtah",1,"File:Day_2-_Spring_footage_of_Professor_Creek_Waterfall_(20088375152).webm","thumb/7/78/Day_2-_Spring_footage_of_Professor_Creek_Waterfall_%2820088375152%29.webm/960px-Day_2-_Spring_footage_of_Professor_Creek_Waterfall_%2820088375152%29.webm.jpg","7/78/Day_2-_Spring_footage_of_Professor_Creek_Waterfall_%2820088375152%29.webm",1920,1080,"#3a6349","#24352c","#cdd7ce","film,video,loop,waterfall,stream"],
  ["disc-wm-71095172",2,"Snow Falling","Beachfront B-Roll: Free Stock Footage",1,"File:Beachfront_B-Roll-_Snow_Falling_(Free_to_Use_HD_Stock_Video_Special_Effects).webm","thumb/9/9a/Beachfront_B-Roll-_Snow_Falling_%28Free_to_Use_HD_Stock_Video_Special_Effects%29.webm/960px-Beachfront_B-Roll-_Snow_Falling_%28Free_to_Use_HD_Stock_Video_Special_Effects%29.webm.jpg","9/9a/Beachfront_B-Roll-_Snow_Falling_%28Free_to_Use_HD_Stock_Video_Special_Effects%29.webm",1280,720,"#d4dce2","#34414f","#8a99a8","film,video,loop,snow,falling"],
  ["disc-wm-79588680",2,"Amtrak tolgo train snow trying to fall 1-7-2017","CRSWW RAIL FAN RXR",1,"File:Amtrak_tolgo_train_snow_trying_to_fall_1-7-2017.webm","thumb/2/2c/Amtrak_tolgo_train_snow_trying_to_fall_1-7-2017.webm/960px-Amtrak_tolgo_train_snow_trying_to_fall_1-7-2017.webm.jpg","2/2c/Amtrak_tolgo_train_snow_trying_to_fall_1-7-2017.webm",1280,720,"#d4dce2","#34414f","#8a99a8","film,video,loop,snow,falling"],
  ["disc-wm-129347571",2,"Snow falling in Tuntorp","W.carter",1,"File:Snow_falling_in_Tuntorp.webm","thumb/f/f3/Snow_falling_in_Tuntorp.webm/960px-Snow_falling_in_Tuntorp.webm.jpg","f/f3/Snow_falling_in_Tuntorp.webm",1920,1080,"#d4dce2","#34414f","#8a99a8","film,video,loop,snow,falling"],
  ["disc-wm-100632136",2,"Cricket sounds and fog or clouds","Jo-Jo Eumerus",1,"File:Cricket_sounds_and_fog_or_clouds.webm","thumb/a/a5/Cricket_sounds_and_fog_or_clouds.webm/960px-Cricket_sounds_and_fog_or_clouds.webm.jpg","a/a5/Cricket_sounds_and_fog_or_clouds.webm",1080,1920,"#5e7d99","#263442","#dde4ea","film,video,loop,fog,mist"],
  ["disc-wm-147217308",2,"Morning Fog on Lake BRoll 10s","Alabama Extension",1,"File:Morning_Fog_on_Lake_BRoll_10s.webm","thumb/2/20/Morning_Fog_on_Lake_BRoll_10s.webm/960px-Morning_Fog_on_Lake_BRoll_10s.webm.jpg","2/20/Morning_Fog_on_Lake_BRoll_10s.webm",1920,1080,"#d47c3c","#2d3548","#f0c994","film,video,loop,fog,mist"],
  ["disc-wm-78029330",2,"Clouds transformation","Igor da Bari",1,"File:Clouds_transformation.webm","thumb/7/73/Clouds_transformation.webm/960px-Clouds_transformation.webm.jpg","7/73/Clouds_transformation.webm",1920,1080,"#3f6452","#1e2824","#d0dad2","film,video,loop,sunset,clouds"],
  ["disc-wm-44833308",2,"ABOedit2015-Video","BrillLyle",1,"File:ABOedit2015-Video.webm","thumb/5/5b/ABOedit2015-Video.webm/960px-ABOedit2015-Video.webm.jpg","5/5b/ABOedit2015-Video.webm",1920,1080,"#c47a3f","#242c3b","#e8cca8","film,video,loop,fireplace,fire"],
  ["disc-wm-55759183",2,"Running Stream Of Water","jLasWilson",1,"File:Running_Stream_Of_Water.webm","thumb/e/ef/Running_Stream_Of_Water.webm/960px-Running_Stream_Of_Water.webm.jpg","e/ef/Running_Stream_Of_Water.webm",1920,1080,"#3a6349","#24352c","#cdd7ce","film,video,loop,river,stream"],
  ["disc-wm-165924742",2,"Smith River Falls Recreation Site","BLM Oregon & Washington",1,"File:Smith_River_Falls_Recreation_Site_(34664480386).webm","thumb/0/01/Smith_River_Falls_Recreation_Site_%2834664480386%29.webm/960px-Smith_River_Falls_Recreation_Site_%2834664480386%29.webm.jpg","0/01/Smith_River_Falls_Recreation_Site_%2834664480386%29.webm",1920,1080,"#3a6349","#24352c","#cdd7ce","film,video,loop,river,stream"],
  ["disc-wm-165971146",2,"Missouri River fishes","USFWS Mountain Prairie",1,"File:Missouri_River_fishes_(36002200981).webm","thumb/9/91/Missouri_River_fishes_%2836002200981%29.webm/960px-Missouri_River_fishes_%2836002200981%29.webm.jpg","9/91/Missouri_River_fishes_%2836002200981%29.webm",1280,720,"#3a6349","#24352c","#cdd7ce","film,video,loop,river,stream"],
  ["disc-wm-193933659",2,"Stream and grassland habitat in Uganda 2026","Wikimedia Commons",1,"File:Stream_and_grassland_habitat_in_Uganda_2026.webm","thumb/b/bc/Stream_and_grassland_habitat_in_Uganda_2026.webm/960px-Stream_and_grassland_habitat_in_Uganda_2026.webm.jpg","b/bc/Stream_and_grassland_habitat_in_Uganda_2026.webm",1920,1080,"#3a6349","#24352c","#cdd7ce","film,video,loop,river,stream"],
  ["disc-wm-180973704",2,"Meteor Persistent Train","Sergio Díaz-Ruiz",1,"File:Meteor_Persistent_Train.webm","thumb/5/5f/Meteor_Persistent_Train.webm/960px-Meteor_Persistent_Train.webm.jpg","5/5f/Meteor_Persistent_Train.webm",1200,800,"#c47a3f","#242c3b","#e8cca8","film,video,loop,leaves,wind"],
  ["disc-wm-197206406",2,"Chaya leaves (Cnidoscolus aconitifolius) swaying in the wind","Undeka 11",1,"File:Chaya_leaves_(Cnidoscolus_aconitifolius)_swaying_in_the_wind.webm","thumb/a/ab/Chaya_leaves_%28Cnidoscolus_aconitifolius%29_swaying_in_the_wind.webm/960px-Chaya_leaves_%28Cnidoscolus_aconitifolius%29_swaying_in_the_wind.webm.jpg","a/ab/Chaya_leaves_%28Cnidoscolus_aconitifolius%29_swaying_in_the_wind.webm",1920,1080,"#3a6349","#24352c","#cdd7ce","film,video,loop,leaves,wind"],
  ["disc-wm-145613568",2,"Freezing rain at night in Shandong, China","Franklin Rainier",1,"File:Freezing_rain_at_night_in_Shandong,_China_(20240220).webm","thumb/7/7a/Freezing_rain_at_night_in_Shandong%2C_China_%2820240220%29.webm/960px-Freezing_rain_at_night_in_Shandong%2C_China_%2820240220%29.webm.jpg","7/7a/Freezing_rain_at_night_in_Shandong%2C_China_%2820240220%29.webm",960,720,"#1f2c3d","#c78b4a","#6e8296","film,video,loop,night,rain"],
  ["disc-wm-161160935",2,"Heavy rain in early spring in Tokyo","Fumikas Sagisavas",1,"File:Heavy_rain_in_early_spring_in_Tokyo.webm","thumb/5/5c/Heavy_rain_in_early_spring_in_Tokyo.webm/960px-Heavy_rain_in_early_spring_in_Tokyo.webm.jpg","5/5c/Heavy_rain_in_early_spring_in_Tokyo.webm",1280,720,"#1f2c3d","#c78b4a","#6e8296","film,video,loop,night,rain"],
  ["disc-wm-187684413",2,"M.G ,Marg Gangtok,Night View","Nimu Sherpa",1,"File:M.G_,Marg_Gangtok,Night_View.webm","thumb/9/93/M.G_%2CMarg_Gangtok%2CNight_View.webm/960px-M.G_%2CMarg_Gangtok%2CNight_View.webm.jpg","9/93/M.G_%2CMarg_Gangtok%2CNight_View.webm",1080,1920,"#1f2c3d","#c78b4a","#6e8296","film,video,loop,night,rain"],
  ["disc-wm-38700970",3,"Kawase Hasui (1931) Snow in Mukojima","Hasui Kawase",0,"File:Kawase_Hasui_(1931)_Snow_in_Mukojima.jpg","thumb/4/40/Kawase_Hasui_%281931%29_Snow_in_Mukojima.jpg/960px-Kawase_Hasui_%281931%29_Snow_in_Mukojima.jpg","",1847,2731,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614146",3,"NDL-DC 2586549-25 Kawase Hasui S04","Hasui Kawase",0,"File:NDL-DC_2586549-25_Kawase_Hasui_S04.jpg","thumb/d/d0/NDL-DC_2586549-25_Kawase_Hasui_S04.jpg/960px-NDL-DC_2586549-25_Kawase_Hasui_S04.jpg","",7108,8560,"#467c83","#a9a8a6","#2d626d","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614896",3,"NDL-DC 2586549-49 Kawase Hasui S0705","Hasui Kawase",0,"File:NDL-DC_2586549-49_Kawase_Hasui_S0705.jpg","thumb/0/05/NDL-DC_2586549-49_Kawase_Hasui_S0705.jpg/960px-NDL-DC_2586549-49_Kawase_Hasui_S0705.jpg","",7108,8560,"#aba7a2","#729282","#dfc6ad","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614716",3,"NDL-DC 2586549-43 Kawase Hasui S0609 crd","Hasui Kawase",0,"File:NDL-DC_2586549-43_Kawase_Hasui_S0609_crd.jpg","thumb/2/2d/NDL-DC_2586549-43_Kawase_Hasui_S0609_crd.jpg/960px-NDL-DC_2586549-43_Kawase_Hasui_S0609_crd.jpg","",4370,6208,"#e3be9a","#648873","#bab598","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246963",3,"NDL-DC 2586550-14 Kawase Hasui S0512 crd","Hasui Kawase",0,"File:NDL-DC_2586550-14_Kawase_Hasui_S0512_crd.jpg","thumb/e/ec/NDL-DC_2586550-14_Kawase_Hasui_S0512_crd.jpg/960px-NDL-DC_2586550-14_Kawase_Hasui_S0512_crd.jpg","",4374,6448,"#5c9da0","#a38d6b","#386257","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613567",3,"NDL-DC 2586549-06 Kawase Hasui S03 crd","Hasui Kawase",0,"File:NDL-DC_2586549-06_Kawase_Hasui_S03_crd.jpg","thumb/c/cf/NDL-DC_2586549-06_Kawase_Hasui_S03_crd.jpg/960px-NDL-DC_2586549-06_Kawase_Hasui_S03_crd.jpg","",6478,4423,"#e6c8a8","#3b7294","#1a413f","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613725",3,"NDL-DC 2586549-12 Kawase Hasui T15 crd","Hasui Kawase",0,"File:NDL-DC_2586549-12_Kawase_Hasui_T15_crd.jpg","thumb/f/f0/NDL-DC_2586549-12_Kawase_Hasui_T15_crd.jpg/960px-NDL-DC_2586549-12_Kawase_Hasui_T15_crd.jpg","",6436,4419,"#439099","#1f4345","#d6b493","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614517",3,"NDL-DC 2586549-37 Kawase Hasui S0601","Hasui Kawase",0,"File:NDL-DC_2586549-37_Kawase_Hasui_S0601.jpg","thumb/a/a9/NDL-DC_2586549-37_Kawase_Hasui_S0601.jpg/960px-NDL-DC_2586549-37_Kawase_Hasui_S0601.jpg","",7108,8560,"#7e8a86","#e9d0b6","#cabbab","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613592",3,"NDL-DC 2586549-07 Kawase Hasui S03 crd","Hasui Kawase",0,"File:NDL-DC_2586549-07_Kawase_Hasui_S03_crd.jpg","thumb/8/85/NDL-DC_2586549-07_Kawase_Hasui_S03_crd.jpg/960px-NDL-DC_2586549-07_Kawase_Hasui_S03_crd.jpg","",6460,4321,"#8e978a","#577a7a","#38595a","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614766",3,"NDL-DC 2586549-45 Kawase Hasui S0611","Hasui Kawase",0,"File:NDL-DC_2586549-45_Kawase_Hasui_S0611.jpg","thumb/7/70/NDL-DC_2586549-45_Kawase_Hasui_S0611.jpg/960px-NDL-DC_2586549-45_Kawase_Hasui_S0611.jpg","",7108,8560,"#345253","#dcc7b3","#a9aaa7","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614244",3,"NDL-DC 2586549-28 Kawase Hasui S05 crd","Hasui Kawase",0,"File:NDL-DC_2586549-28_Kawase_Hasui_S05_crd.jpg","thumb/e/ef/NDL-DC_2586549-28_Kawase_Hasui_S05_crd.jpg/960px-NDL-DC_2586549-28_Kawase_Hasui_S05_crd.jpg","",4354,6224,"#214133","#cfbda2","#576255","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614646",3,"NDL-DC 2586549-41 Kawase Hasui S06","Hasui Kawase",0,"File:NDL-DC_2586549-41_Kawase_Hasui_S06.jpg","thumb/0/0c/NDL-DC_2586549-41_Kawase_Hasui_S06.jpg/960px-NDL-DC_2586549-41_Kawase_Hasui_S06.jpg","",7108,8560,"#2d4e40","#b1aca8","#596757","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246916",3,"NDL-DC 2586550-08 Kawase Hasui S0601","Hasui Kawase",0,"File:NDL-DC_2586550-08_Kawase_Hasui_S0601.jpg","thumb/2/28/NDL-DC_2586550-08_Kawase_Hasui_S0601.jpg/960px-NDL-DC_2586550-08_Kawase_Hasui_S0601.jpg","",7015,8432,"#a9a7a3","#d4bea8","#949283","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246921",3,"NDL-DC 2586550-09 Kawase Hasui S0602","Hasui Kawase",0,"File:NDL-DC_2586550-09_Kawase_Hasui_S0602.jpg","thumb/9/9c/NDL-DC_2586550-09_Kawase_Hasui_S0602.jpg/960px-NDL-DC_2586550-09_Kawase_Hasui_S0602.jpg","",7015,8432,"#6d8179","#e6cdb3","#a7a4a2","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246939",3,"NDL-DC 2586550-11 Kawase Hasui S0604","Hasui Kawase",0,"File:NDL-DC_2586550-11_Kawase_Hasui_S0604.jpg","thumb/9/9c/NDL-DC_2586550-11_Kawase_Hasui_S0604.jpg/960px-NDL-DC_2586550-11_Kawase_Hasui_S0604.jpg","",7015,8432,"#106988","#a9a8a6","#124145","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246688",3,"NDL-DC 2586550-05 Kawase Hasui T12 crd","Hasui Kawase",0,"File:NDL-DC_2586550-05_Kawase_Hasui_T12_crd.jpg","thumb/1/12/NDL-DC_2586550-05_Kawase_Hasui_T12_crd.jpg/960px-NDL-DC_2586550-05_Kawase_Hasui_T12_crd.jpg","",3768,7520,"#243338","#3d6267","#7f899d","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614500",3,"NDL-DC 2586549-36 Kawase Hasui S0601 crd","Hasui Kawase",0,"File:NDL-DC_2586549-36_Kawase_Hasui_S0601_crd.jpg","thumb/6/62/NDL-DC_2586549-36_Kawase_Hasui_S0601_crd.jpg/960px-NDL-DC_2586549-36_Kawase_Hasui_S0601_crd.jpg","",6474,4172,"#d7c3ad","#7f776a","#aea695","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613816",3,"NDL-DC 2586549-15 Kawase Hasui S02","Hasui Kawase",0,"File:NDL-DC_2586549-15_Kawase_Hasui_S02.jpg","thumb/8/83/NDL-DC_2586549-15_Kawase_Hasui_S02.jpg/960px-NDL-DC_2586549-15_Kawase_Hasui_S02.jpg","",7108,8560,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614861",3,"NDL-DC 2586549-48 Kawase Hasui S0703","Hasui Kawase",0,"File:NDL-DC_2586549-48_Kawase_Hasui_S0703.jpg","thumb/3/3d/NDL-DC_2586549-48_Kawase_Hasui_S0703.jpg/960px-NDL-DC_2586549-48_Kawase_Hasui_S0703.jpg","",7108,8560,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613613",3,"NDL-DC 2586549-08 Kawase Hasui S03","Hasui Kawase",0,"File:NDL-DC_2586549-08_Kawase_Hasui_S03.jpg","thumb/4/42/NDL-DC_2586549-08_Kawase_Hasui_S03.jpg/960px-NDL-DC_2586549-08_Kawase_Hasui_S03.jpg","",7108,8560,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613640",3,"NDL-DC 2586549-09 Kawase Hasui S04","Hasui Kawase",0,"File:NDL-DC_2586549-09_Kawase_Hasui_S04.jpg","thumb/a/ab/NDL-DC_2586549-09_Kawase_Hasui_S04.jpg/960px-NDL-DC_2586549-09_Kawase_Hasui_S04.jpg","",7108,8560,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613904",3,"NDL-DC 2586549-18 Kawase Hasui S03","Hasui Kawase",0,"File:NDL-DC_2586549-18_Kawase_Hasui_S03.jpg","thumb/d/d1/NDL-DC_2586549-18_Kawase_Hasui_S03.jpg/960px-NDL-DC_2586549-18_Kawase_Hasui_S03.jpg","",7108,8560,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246681",3,"NDL-DC 2586550-04 Kawase Hasui crd","Hasui Kawase",0,"File:NDL-DC_2586550-04_Kawase_Hasui_crd.jpg","thumb/3/3c/NDL-DC_2586550-04_Kawase_Hasui_crd.jpg/960px-NDL-DC_2586550-04_Kawase_Hasui_crd.jpg","",4415,6336,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614402",3,"NDL-DC 2586549-33 Kawase Hasui S0510 crd","Hasui Kawase",0,"File:NDL-DC_2586549-33_Kawase_Hasui_S0510_crd.jpg","thumb/8/89/NDL-DC_2586549-33_Kawase_Hasui_S0510_crd.jpg/960px-NDL-DC_2586549-33_Kawase_Hasui_S0510_crd.jpg","",6374,4234,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614359",3,"NDL-DC 2586549-32 Kawase Hasui S05","Hasui Kawase",0,"File:NDL-DC_2586549-32_Kawase_Hasui_S05.jpg","thumb/3/35/NDL-DC_2586549-32_Kawase_Hasui_S05.jpg/960px-NDL-DC_2586549-32_Kawase_Hasui_S05.jpg","",7108,8560,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246954",3,"NDL-DC 2586550-13 Kawase Hasui S05","Hasui Kawase",0,"File:NDL-DC_2586550-13_Kawase_Hasui_S05.jpg","thumb/a/aa/NDL-DC_2586550-13_Kawase_Hasui_S05.jpg/960px-NDL-DC_2586550-13_Kawase_Hasui_S05.jpg","",8435,7015,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613758",3,"NDL-DC 2586549-13 Kawase Hasui T15 crd","Hasui Kawase",0,"File:NDL-DC_2586549-13_Kawase_Hasui_T15_crd.jpg","thumb/3/3a/NDL-DC_2586549-13_Kawase_Hasui_T15_crd.jpg/960px-NDL-DC_2586549-13_Kawase_Hasui_T15_crd.jpg","",4478,6368,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-59970537",3,"Tsuki no Matsushima by Kawase Hasui","Hasui Kawase",0,"File:Tsuki_no_Matsushima_by_Kawase_Hasui.jpg","thumb/f/f8/Tsuki_no_Matsushima_by_Kawase_Hasui.jpg/960px-Tsuki_no_Matsushima_by_Kawase_Hasui.jpg","",4800,3539,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96615005",3,"NDL-DC 2586549-52 Kawase Hasui S08 crd","Hasui Kawase",0,"File:NDL-DC_2586549-52_Kawase_Hasui_S08_crd.jpg","thumb/e/eb/NDL-DC_2586549-52_Kawase_Hasui_S08_crd.jpg/960px-NDL-DC_2586549-52_Kawase_Hasui_S08_crd.jpg","",4401,6256,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246966",3,"NDL-DC 2586550-15 Kawase Hasui S0509","Hasui Kawase",0,"File:NDL-DC_2586550-15_Kawase_Hasui_S0509.jpg","thumb/b/bd/NDL-DC_2586550-15_Kawase_Hasui_S0509.jpg/960px-NDL-DC_2586550-15_Kawase_Hasui_S0509.jpg","",7015,8432,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614627",3,"NDL-DC 2586549-40 Kawase Hasui S06 crd","Hasui Kawase",0,"File:NDL-DC_2586549-40_Kawase_Hasui_S06_crd.jpg","thumb/8/8e/NDL-DC_2586549-40_Kawase_Hasui_S06_crd.jpg/960px-NDL-DC_2586549-40_Kawase_Hasui_S06_crd.jpg","",4389,6256,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-3645151",3,"Theo van Doesburg Design for a poster","Theo van Doesburg",0,"File:Theo_van_Doesburg_Design_for_a_poster.jpg","thumb/d/d2/Theo_van_Doesburg_Design_for_a_poster.jpg/960px-Theo_van_Doesburg_Design_for_a_poster.jpg","d/d2/Theo_van_Doesburg_Design_for_a_poster.jpg",1106,1140,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,bauhaus"],
  ["disc-wm-96614020",3,"NDL-DC 2586549-22 Kawase Hasui S03","Hasui Kawase",0,"File:NDL-DC_2586549-22_Kawase_Hasui_S03.jpg","thumb/8/82/NDL-DC_2586549-22_Kawase_Hasui_S03.jpg/960px-NDL-DC_2586549-22_Kawase_Hasui_S03.jpg","",7108,8560,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614180",3,"NDL-DC 2586549-26 Kawase Hasui S04","Hasui Kawase",0,"File:NDL-DC_2586549-26_Kawase_Hasui_S04.jpg","thumb/3/39/NDL-DC_2586549-26_Kawase_Hasui_S04.jpg/960px-NDL-DC_2586549-26_Kawase_Hasui_S04.jpg","",7108,8560,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614553",3,"NDL-DC 2586549-38 Kawase Hasui S0602","Hasui Kawase",0,"File:NDL-DC_2586549-38_Kawase_Hasui_S0602.jpg","thumb/4/4a/NDL-DC_2586549-38_Kawase_Hasui_S0602.jpg/960px-NDL-DC_2586549-38_Kawase_Hasui_S0602.jpg","",8561,7108,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246563",3,"NDL-DC 2586550-03 Kawase Hasui S02","Hasui Kawase",0,"File:NDL-DC_2586550-03_Kawase_Hasui_S02.jpg","thumb/f/f3/NDL-DC_2586550-03_Kawase_Hasui_S02.jpg/960px-NDL-DC_2586550-03_Kawase_Hasui_S02.jpg","",8435,7015,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613500",3,"NDL-DC 2586549-04 Kawase Hasui S03","Hasui Kawase",0,"File:NDL-DC_2586549-04_Kawase_Hasui_S03.jpg","thumb/8/8e/NDL-DC_2586549-04_Kawase_Hasui_S03.jpg/960px-NDL-DC_2586549-04_Kawase_Hasui_S03.jpg","",7108,8560,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613700",3,"NDL-DC 2586549-11 Kawase Hasui S05 crd","Hasui Kawase",0,"File:NDL-DC_2586549-11_Kawase_Hasui_S05_crd.jpg","thumb/8/83/NDL-DC_2586549-11_Kawase_Hasui_S05_crd.jpg/960px-NDL-DC_2586549-11_Kawase_Hasui_S05_crd.jpg","",6422,4290,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614676",3,"NDL-DC 2586549-42 Kawase Hasui S0608","Hasui Kawase",0,"File:NDL-DC_2586549-42_Kawase_Hasui_S0608.jpg","thumb/9/9f/NDL-DC_2586549-42_Kawase_Hasui_S0608.jpg/960px-NDL-DC_2586549-42_Kawase_Hasui_S0608.jpg","",7108,8560,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246989",3,"NDL-DC 2586550-18 Kawase Hasui S05 crd","Hasui Kawase",0,"File:NDL-DC_2586550-18_Kawase_Hasui_S05_crd.jpg","thumb/e/e8/NDL-DC_2586550-18_Kawase_Hasui_S05_crd.jpg/960px-NDL-DC_2586550-18_Kawase_Hasui_S05_crd.jpg","",6700,4435,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614329",3,"NDL-DC 2586549-31 Kawase Hasui S05","Hasui Kawase",0,"File:NDL-DC_2586549-31_Kawase_Hasui_S05.jpg","thumb/3/3a/NDL-DC_2586549-31_Kawase_Hasui_S05.jpg/960px-NDL-DC_2586549-31_Kawase_Hasui_S05.jpg","",7108,8560,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613794",3,"NDL-DC 2586549-14 Kawase Hasui S02 crd","Hasui Kawase",0,"File:NDL-DC_2586549-14_Kawase_Hasui_S02_crd.jpg","thumb/9/98/NDL-DC_2586549-14_Kawase_Hasui_S02_crd.jpg/960px-NDL-DC_2586549-14_Kawase_Hasui_S02_crd.jpg","",4325,6416,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614279",3,"NDL-DC 2586549-29 Kawase Hasui S05 crd","Hasui Kawase",0,"File:NDL-DC_2586549-29_Kawase_Hasui_S05_crd.jpg","thumb/5/52/NDL-DC_2586549-29_Kawase_Hasui_S05_crd.jpg/960px-NDL-DC_2586549-29_Kawase_Hasui_S05_crd.jpg","",4387,6256,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614456",3,"NDL-DC 2586549-35 Kawase Hasui S05","Hasui Kawase",0,"File:NDL-DC_2586549-35_Kawase_Hasui_S05.jpg","thumb/3/32/NDL-DC_2586549-35_Kawase_Hasui_S05.jpg/960px-NDL-DC_2586549-35_Kawase_Hasui_S05.jpg","",8561,7108,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613529",3,"NDL-DC 2586549-05 Kawase Hasui S03","Hasui Kawase",0,"File:NDL-DC_2586549-05_Kawase_Hasui_S03.jpg","thumb/9/95/NDL-DC_2586549-05_Kawase_Hasui_S03.jpg/960px-NDL-DC_2586549-05_Kawase_Hasui_S03.jpg","",7108,8560,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246928",3,"NDL-DC 2586550-10 Kawase Hasui S03","Hasui Kawase",0,"File:NDL-DC_2586550-10_Kawase_Hasui_S03.jpg","thumb/b/b2/NDL-DC_2586550-10_Kawase_Hasui_S03.jpg/960px-NDL-DC_2586550-10_Kawase_Hasui_S03.jpg","",7675,10220,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613971",3,"NDL-DC 2586549-20 Kawase Hasui S03 crd","Hasui Kawase",0,"File:NDL-DC_2586549-20_Kawase_Hasui_S03_crd.jpg","thumb/9/92/NDL-DC_2586549-20_Kawase_Hasui_S03_crd.jpg/960px-NDL-DC_2586549-20_Kawase_Hasui_S03_crd.jpg","",4444,6304,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614300",3,"NDL-DC 2586549-30 Kawase Hasui S05","Hasui Kawase",0,"File:NDL-DC_2586549-30_Kawase_Hasui_S05.jpg","thumb/d/d5/NDL-DC_2586549-30_Kawase_Hasui_S05.jpg/960px-NDL-DC_2586549-30_Kawase_Hasui_S05.jpg","",7108,8560,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614971",3,"NDL-DC 2586549-51 Kawase Hasui S0808 crd","Hasui Kawase",0,"File:NDL-DC_2586549-51_Kawase_Hasui_S0808_crd.jpg","thumb/d/d6/NDL-DC_2586549-51_Kawase_Hasui_S0808_crd.jpg/960px-NDL-DC_2586549-51_Kawase_Hasui_S0808_crd.jpg","",4390,6208,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614801",3,"NDL-DC 2586549-46 Kawase Hasui S0701","Hasui Kawase",0,"File:NDL-DC_2586549-46_Kawase_Hasui_S0701.jpg","thumb/c/c5/NDL-DC_2586549-46_Kawase_Hasui_S0701.jpg/960px-NDL-DC_2586549-46_Kawase_Hasui_S0701.jpg","",7108,8560,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614057",3,"NDL-DC 2586549-23 Kawase Hasui S03","Hasui Kawase",0,"File:NDL-DC_2586549-23_Kawase_Hasui_S03.jpg","thumb/3/39/NDL-DC_2586549-23_Kawase_Hasui_S03.jpg/960px-NDL-DC_2586549-23_Kawase_Hasui_S03.jpg","",7108,8560,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614590",3,"NDL-DC 2586549-39 Kawase Hasui S0604 crd","Hasui Kawase",0,"File:NDL-DC_2586549-39_Kawase_Hasui_S0604_crd.jpg","thumb/d/d7/NDL-DC_2586549-39_Kawase_Hasui_S0604_crd.jpg/960px-NDL-DC_2586549-39_Kawase_Hasui_S0604_crd.jpg","",4408,6160,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-59480285",3,"Kawase Hasui sc205891","Hasui Kawase",0,"File:Kawase_Hasui_sc205891.jpg","thumb/0/08/Kawase_Hasui_sc205891.jpg/960px-Kawase_Hasui_sc205891.jpg","0/08/Kawase_Hasui_sc205891.jpg",990,1484,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-38700971",3,"Kawase Hasui (1930s) Evening of Ushibori","Hasui Kawase",0,"File:Kawase_Hasui_(1930s)_Evening_of_Ushibori.jpg","thumb/b/b4/Kawase_Hasui_%281930s%29_Evening_of_Ushibori.jpg/960px-Kawase_Hasui_%281930s%29_Evening_of_Ushibori.jpg","",2337,3308,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-97246978",3,"NDL-DC 2586550-17 Kawase Hasui S05","Hasui Kawase",0,"File:NDL-DC_2586550-17_Kawase_Hasui_S05.jpg","thumb/1/10/NDL-DC_2586550-17_Kawase_Hasui_S05.jpg/960px-NDL-DC_2586550-17_Kawase_Hasui_S05.jpg","",8435,7015,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614105",3,"NDL-DC 2586549-24 Kawase Hasui S04","Hasui Kawase",0,"File:NDL-DC_2586549-24_Kawase_Hasui_S04.jpg","thumb/d/dc/NDL-DC_2586549-24_Kawase_Hasui_S04.jpg/960px-NDL-DC_2586549-24_Kawase_Hasui_S04.jpg","",7108,8560,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-90118656",3,"Print (BM 1937,0710,0.136 1)","Published by: Nishimuraya Yohachi (西村屋与八)",0,"File:Print_(BM_1937,0710,0.136_1).jpg","thumb/d/de/Print_%28BM_1937%2C0710%2C0.136_1%29.jpg/960px-Print_%28BM_1937%2C0710%2C0.136_1%29.jpg","",1600,1069,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-96613932",3,"NDL-DC 2586549-19 Kawase Hasui S03","Hasui Kawase",0,"File:NDL-DC_2586549-19_Kawase_Hasui_S03.jpg","thumb/9/9e/NDL-DC_2586549-19_Kawase_Hasui_S03.jpg/960px-NDL-DC_2586549-19_Kawase_Hasui_S03.jpg","",7108,8560,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96613856",3,"NDL-DC 2586549-16 Kawase Hasui S02 crd","Hasui Kawase",0,"File:NDL-DC_2586549-16_Kawase_Hasui_S02_crd.jpg","thumb/1/1d/NDL-DC_2586549-16_Kawase_Hasui_S02_crd.jpg/960px-NDL-DC_2586549-16_Kawase_Hasui_S02_crd.jpg","",4379,6256,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614206",3,"NDL-DC 2586549-27 Kawase Hasui S05","Hasui Kawase",0,"File:NDL-DC_2586549-27_Kawase_Hasui_S05.jpg","thumb/e/e6/NDL-DC_2586549-27_Kawase_Hasui_S05.jpg/960px-NDL-DC_2586549-27_Kawase_Hasui_S05.jpg","",7108,8560,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-96614736",3,"NDL-DC 2586549-44 Kawase Hasui S0610","Hasui Kawase",0,"File:NDL-DC_2586549-44_Kawase_Hasui_S0610.jpg","thumb/0/09/NDL-DC_2586549-44_Kawase_Hasui_S0610.jpg/960px-NDL-DC_2586549-44_Kawase_Hasui_S0610.jpg","",8561,7108,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-90118643",3,"Print (BM 1937,0710,0.136)","Published by: Nishimuraya Yohachi (西村屋与八)",0,"File:Print_(BM_1937,0710,0.136).jpg","thumb/2/25/Print_%28BM_1937%2C0710%2C0.136%29.jpg/960px-Print_%28BM_1937%2C0710%2C0.136%29.jpg","",1600,1184,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-157052291",3,"Emil Cardinaux - Poster Vulpera Tarasp, Suisse","Emil Cardinaux",0,"File:Emil_Cardinaux_-_Poster_Vulpera_Tarasp,_Suisse.jpg","6/66/Emil_Cardinaux_-_Poster_Vulpera_Tarasp%2C_Suisse.jpg","6/66/Emil_Cardinaux_-_Poster_Vulpera_Tarasp%2C_Suisse.jpg",960,1521,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,art"],
  ["disc-wm-97246951",3,"NDL-DC 2586550-12 Kawase Hasui S05 crd","Hasui Kawase",0,"File:NDL-DC_2586550-12_Kawase_Hasui_S05_crd.jpg","thumb/c/c0/NDL-DC_2586550-12_Kawase_Hasui_S05_crd.jpg/960px-NDL-DC_2586550-12_Kawase_Hasui_S05_crd.jpg","",6435,4108,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-59988369",3,"Yuki no Zōjō-ji by Kawase Hasui","Hasui Kawase",0,"File:Yuki_no_Z%C5%8Dj%C5%8D-ji_by_Kawase_Hasui.jpg","thumb/4/46/Yuki_no_Z%C5%8Dj%C5%8D-ji_by_Kawase_Hasui.jpg/960px-Yuki_no_Z%C5%8Dj%C5%8D-ji_by_Kawase_Hasui.jpg","",1341,2066,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,hasui"],
  ["disc-wm-63248279",3,"Poole harbour, Dorset RMG RP6496","Norman Wilkinson",0,"File:Poole_harbour,_Dorset_RMG_RP6496.jpg","thumb/c/c9/Poole_harbour%2C_Dorset_RMG_RP6496.jpg/960px-Poole_harbour%2C_Dorset_RMG_RP6496.jpg","c/c9/Poole_harbour%2C_Dorset_RMG_RP6496.jpg",1280,960,"#d4b475","#4a4035","#f0e8d8","print,image,poster,lithograph,paper,mid"],
  ["disc-wm-62679733",3,"Ushiwakamaru Benkei at Gojo Bridge Guimet MA8071","Marie-Lan Nguyen",0,"File:Ushiwakamaru_Benkei_at_Gojo_Bridge_Guimet_MA8071.jpg","thumb/5/5d/Ushiwakamaru_Benkei_at_Gojo_Bridge_Guimet_MA8071.jpg/960px-Ushiwakamaru_Benkei_at_Gojo_Bridge_Guimet_MA8071.jpg","",4913,3370,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-62679766",3,"Chushingura act III Guimet old fund","Marie-Lan Nguyen",0,"File:Chushingura_act_III_Guimet_old_fund.jpg","thumb/4/4b/Chushingura_act_III_Guimet_old_fund.jpg/960px-Chushingura_act_III_Guimet_old_fund.jpg","",5517,3770,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-62679747",3,"Yoshitsune at Hiyodori Pass Guimet MA8080","Marie-Lan Nguyen",0,"File:Yoshitsune_at_Hiyodori_Pass_Guimet_MA8080.jpg","thumb/9/96/Yoshitsune_at_Hiyodori_Pass_Guimet_MA8080.jpg/960px-Yoshitsune_at_Hiyodori_Pass_Guimet_MA8080.jpg","",5277,3588,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-62679757",3,"Tokiwa Gozen Fleeing with Her Three Children Guimet MA8072","Marie-Lan Nguyen",0,"File:Tokiwa_Gozen_Fleeing_with_Her_Three_Children_Guimet_MA8072.jpg","thumb/d/dd/Tokiwa_Gozen_Fleeing_with_Her_Three_Children_Guimet_MA8072.jpg/960px-Tokiwa_Gozen_Fleeing_with_Her_Three_Children_Guimet_MA8072.jpg","",4831,3239,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-62704942",3,"Minami Shinagawa and Samezu Coast Guimet MA12346","Marie-Lan Nguyen",0,"File:Minami_Shinagawa_and_Samezu_Coast_Guimet_MA12346.jpg","thumb/8/8e/Minami_Shinagawa_and_Samezu_Coast_Guimet_MA12346.jpg/960px-Minami_Shinagawa_and_Samezu_Coast_Guimet_MA12346.jpg","",3847,5551,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-62704943",3,"Fireworks at Ryogoku Bridge Guimet EO1841","Marie-Lan Nguyen",0,"File:Fireworks_at_Ryogoku_Bridge_Guimet_EO1841.jpg","thumb/6/66/Fireworks_at_Ryogoku_Bridge_Guimet_EO1841.jpg/960px-Fireworks_at_Ryogoku_Bridge_Guimet_EO1841.jpg","",3681,5508,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-38311767",3,"Snowy Morning at Koishikawa","Katsushika Hokusai",0,"File:Snowy_Morning_at_Koishikawa_(5758988303).jpg","thumb/d/dc/Snowy_Morning_at_Koishikawa_%285758988303%29.jpg/960px-Snowy_Morning_at_Koishikawa_%285758988303%29.jpg","",3847,2619,"#c9a66b","#3a3126","#ebe2d0","print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-38311761",3,"Mitsui Store at Surugacho in Edo","Katsushika Hokusai",0,"File:Mitsui_Store_at_Surugacho_in_Edo_(5758988567).jpg","thumb/9/9f/Mitsui_Store_at_Surugacho_in_Edo_%285758988567%29.jpg/960px-Mitsui_Store_at_Surugacho_in_Edo_%285758988567%29.jpg","",2305,1555,"#b8925a","#2e2720","#e6dcc8","print,image,poster,lithograph,paper,japanese"],
  ["disc-wm-1243544",4,"Barcelona Pavilion contrast","No machine-readable author provided. Mcginnly assumed (based on copyright claims).",0,"File:Barcelona_Pavilion_contrast.JPG","thumb/6/67/Barcelona_Pavilion_contrast.JPG/960px-Barcelona_Pavilion_contrast.JPG","",1536,2048,"#ffffff","#615b4e","#121711","interiors,image,minimalism,space,furniture,barcelona,pavilion"],
  ["disc-wm-1243535",4,"Barcelona Pavilion exterior2","No machine-readable author provided. Mcginnly assumed (based on copyright claims).",0,"File:Barcelona_Pavilion_exterior2.jpg","thumb/d/d1/Barcelona_Pavilion_exterior2.jpg/960px-Barcelona_Pavilion_exterior2.jpg","",3045,1536,"#b7b6ac","#65706b","#1e281c","interiors,image,minimalism,space,furniture,barcelona,pavilion"],
  ["disc-wm-1406953",4,"Pavelló Mies 22","Vicens",0,"File:Pavell%C3%B3_Mies_22.JPG","thumb/0/0c/Pavell%C3%B3_Mies_22.JPG/960px-Pavell%C3%B3_Mies_22.JPG","",2552,1920,"#fefefe","#9e947a","#b3aa95","interiors,image,minimalism,space,furniture,barcelona,pavilion"],
  ["disc-wm-5207139",4,"Pabellón Alemania","Canaan",0,"File:Pabell%C3%B3n_Alemania.jpg","thumb/4/4b/Pabell%C3%B3n_Alemania.jpg/960px-Pabell%C3%B3n_Alemania.jpg","",2048,1536,"#fafeff","#c5c1bd","#9c9890","interiors,image,minimalism,space,furniture,barcelona,pavilion"],
  ["disc-wm-12138750",4,"The Barcelona Pavilion, Barcelona, 2010","Ashley Pomeroy at English Wikipedia",0,"File:The_Barcelona_Pavilion,_Barcelona,_2010.jpg","thumb/4/42/The_Barcelona_Pavilion%2C_Barcelona%2C_2010.jpg/960px-The_Barcelona_Pavilion%2C_Barcelona%2C_2010.jpg","",5466,3658,"#524e4a","#3e3a35","#c0c6cf","interiors,image,minimalism,space,furniture,barcelona,pavilion"],
  ["disc-wm-21827024",4,"Mies van der Rohe Barcelona Pavilion","Rith",0,"File:Mies_van_der_Rohe_Barcelona_Pavilion.JPG","thumb/7/72/Mies_van_der_Rohe_Barcelona_Pavilion.JPG/960px-Mies_van_der_Rohe_Barcelona_Pavilion.JPG","",2112,2816,"#808082","#393a34","#ede9e6","interiors,image,minimalism,space,furniture,barcelona,pavilion"],
  ["disc-wm-461213",4,"Villa Tugendhat front","No machine-readable author provided. JCBrunner~commonswiki assumed (based on copyright claims).",0,"File:Villa_Tugendhat_front.JPG","thumb/8/86/Villa_Tugendhat_front.JPG/960px-Villa_Tugendhat_front.JPG","",2048,1536,"#282d2e","#e1e8f1","#70757c","interiors,image,minimalism,space,furniture,villa,tugendhat"],
  ["disc-wm-461232",4,"Villa Tugendhat entrance","No machine-readable author provided. JCBrunner~commonswiki assumed (based on copyright claims).",0,"File:Villa_Tugendhat_entrance.JPG","thumb/f/f0/Villa_Tugendhat_entrance.JPG/960px-Villa_Tugendhat_entrance.JPG","",2048,1536,"#6d6258","#9b9ea5","#534e49","interiors,image,minimalism,space,furniture,villa,tugendhat"],
  ["disc-wm-2039677",4,"Villa Tugendhat-20070429","Daniel Fišer ( -df- )",0,"File:Villa_Tugendhat-20070429.jpeg","thumb/2/24/Villa_Tugendhat-20070429.jpeg/960px-Villa_Tugendhat-20070429.jpeg","",3322,1580,"#6997da","#50553b","#0d110a","interiors,image,minimalism,space,furniture,villa,tugendhat"],
  ["disc-wm-7494996",4,"Villa Tugendhat,","Honza Groh ( Jagro )",0,"File:Villa_Tugendhat,.jpg","thumb/9/90/Villa_Tugendhat%2C.jpg/960px-Villa_Tugendhat%2C.jpg","",2620,3410,"#fcffff","#152216","#7f938e","interiors,image,minimalism,space,furniture,villa,tugendhat"],
  ["disc-wm-10012606",4,"Villa Tugendhat, Brno, CZ","Rory Hyde from Amsterdam, Netherlands",0,"File:Villa_Tugendhat,_Brno,_CZ.jpg","thumb/c/c4/Villa_Tugendhat%2C_Brno%2C_CZ.jpg/960px-Villa_Tugendhat%2C_Brno%2C_CZ.jpg","",1280,961,"#e9eef1","#4f4e3e","#a8aa9e","interiors,image,minimalism,space,furniture,villa,tugendhat"],
  ["disc-wm-10012612",4,"Villa Tugendhat, Brno, CZ (2)","Rory Hyde from Amsterdam, Netherlands",0,"File:Villa_Tugendhat,_Brno,_CZ_(2).jpg","thumb/6/6e/Villa_Tugendhat%2C_Brno%2C_CZ_%282%29.jpg/960px-Villa_Tugendhat%2C_Brno%2C_CZ_%282%29.jpg","",1280,960,"#535420","#feffff","#3d3e1a","interiors,image,minimalism,space,furniture,villa,tugendhat"],
  ["disc-wm-921798",4,"Mies van der Rohe photo Farnsworth House Plano USA 1","Jack E. Boucher , photographer",0,"File:Mies_van_der_Rohe_photo_Farnsworth_House_Plano_USA_1.jpg","thumb/f/fd/Mies_van_der_Rohe_photo_Farnsworth_House_Plano_USA_1.jpg/960px-Mies_van_der_Rohe_photo_Farnsworth_House_Plano_USA_1.jpg","",4750,3261,"#e4e4e4","#979797","#b2b2b2","interiors,image,minimalism,space,furniture,farnsworth,house"],
  ["disc-wm-10385445",4,"FarnsworthHouse-Mies-5","marco 2000",0,"File:FarnsworthHouse-Mies-5.jpg","thumb/d/dc/FarnsworthHouse-Mies-5.jpg/960px-FarnsworthHouse-Mies-5.jpg","",2944,1958,"#32434b","#6a6f43","#161a0c","interiors,image,minimalism,space,furniture,farnsworth,house"],
  ["disc-wm-42288793",4,"Farnsworth House by Mies Van Der Rohe - exterior-8","Victor Grigas",0,"File:Farnsworth_House_by_Mies_Van_Der_Rohe_-_exterior-8.jpg","thumb/0/0b/Farnsworth_House_by_Mies_Van_Der_Rohe_-_exterior-8.jpg/960px-Farnsworth_House_by_Mies_Van_Der_Rohe_-_exterior-8.jpg","",5456,3638,"#98826e","#dadadb","#b5977e","interiors,image,minimalism,space,furniture,farnsworth,house"],
  ["disc-wm-42288809",4,"Tree with mushrooms by Farnsworth house","Victor Grigas",0,"File:Tree_with_mushrooms_by_Farnsworth_house.jpg","thumb/6/60/Tree_with_mushrooms_by_Farnsworth_house.jpg/960px-Tree_with_mushrooms_by_Farnsworth_house.jpg","",3840,5760,"#8b7e68","#a1947e","#dfdadc","interiors,image,minimalism,space,furniture,farnsworth,house"],
  ["disc-wm-52819489",4,"Farnsworth House (5923826472)","Benjamin Lipsman from Chicago, IL, USA",0,"File:Farnsworth_House_(5923826472).jpg","thumb/6/6b/Farnsworth_House_%285923826472%29.jpg/960px-Farnsworth_House_%285923826472%29.jpg","",3648,2736,"#384c37","#487350","#759267","interiors,image,minimalism,space,furniture,farnsworth,house"],
  ["disc-wm-6588639",4,"Tadao Ando - Vitra Conference Pavilion, 1993","Rory Hyde",0,"File:Tadao_Ando_-_Vitra_Conference_Pavilion,_1993.jpg","1/1d/Tadao_Ando_-_Vitra_Conference_Pavilion%2C_1993.jpg","",960,1280,"#99af9f","#638f94","#f2fcf7","interiors,image,minimalism,space,furniture,tadao,ando,interior"],
  ["disc-wm-36459918",4,"Neuss (DE), Raketenstation Hombroich, Langen Foundation -- 2014 -- 7404","Anıl Öztaş",0,"File:Neuss_(DE),_Raketenstation_Hombroich,_Langen_Foundation_--_2014_--_7404.jpg","thumb/0/0b/Neuss_%28DE%29%2C_Raketenstation_Hombroich%2C_Langen_Foundation_--_2014_--_7404.jpg/960px-Neuss_%28DE%29%2C_Raketenstation_Hombroich%2C_Langen_Foundation_--_2014_--_7404.jpg","",5811,3874,"#00619f","#867c60","#3b352c","interiors,image,minimalism,space,furniture,tadao,ando,interior"],
  ["disc-wm-37214730",4,"Le Palazzo Grassi (Venise) (10247579153)","Jean-Pierre Dalbéra from Paris, France",0,"File:Le_Palazzo_Grassi_(Venise)_(10247579153).jpg","6/6e/Le_Palazzo_Grassi_%28Venise%29_%2810247579153%29.jpg","",745,1024,"#ad9f8f","#776057","#9b7965","interiors,image,minimalism,space,furniture,tadao,ando,interior"],
  ["disc-wm-37212847",4,"Le palazzo Grassi (Fondation François Pinault, Venise) (15471825007)","Jean-Pierre Dalbéra from Paris, France",0,"File:Le_palazzo_Grassi_(Fondation_Fran%C3%A7ois_Pinault,_Venise)_(15471825007).jpg","1/14/Le_palazzo_Grassi_%28Fondation_Fran%C3%A7ois_Pinault%2C_Venise%29_%2815471825007%29.jpg","",880,1181,"#907e70","#7c6a60","#a9aeb5","interiors,image,minimalism,space,furniture,tadao,ando,interior"],
  ["disc-wm-50669146",4,"Vitra Conference Pavilion 1","Till Niermann",0,"File:Vitra_Conference_Pavilion_1.jpg","thumb/e/ed/Vitra_Conference_Pavilion_1.jpg/960px-Vitra_Conference_Pavilion_1.jpg","",5122,3456,"#62676a","#1b1b1a","#7b7d7d","interiors,image,minimalism,space,furniture,tadao,ando,interior"],
  ["disc-wm-64084670",4,"Blick aus dem Vitra Konferenz Pavillon in Weil am Rhein (1994)","Andreas Schwarzkopf",0,"File:Blick_aus_dem_Vitra_Konferenz_Pavillon_in_Weil_am_Rhein_(1994).jpg","thumb/c/c0/Blick_aus_dem_Vitra_Konferenz_Pavillon_in_Weil_am_Rhein_%281994%29.jpg/960px-Blick_aus_dem_Vitra_Konferenz_Pavillon_in_Weil_am_Rhein_%281994%29.jpg","",4312,3071,"#5b5e53","#151618","#43463b","interiors,image,minimalism,space,furniture,tadao,ando,interior"],
  ["disc-wm-22879371",4,"Restaurant Savoy (Helsinki) - DSC05579","Daderot",0,"File:Restaurant_Savoy_(Helsinki)_-_DSC05579.JPG","thumb/9/9e/Restaurant_Savoy_%28Helsinki%29_-_DSC05579.JPG/960px-Restaurant_Savoy_%28Helsinki%29_-_DSC05579.JPG","",4320,3240,"#acafb1","#45352b","#6f5339","interiors,image,minimalism,space,furniture,alvar,aalto,interior"],
  ["disc-wm-37331746",4,"Alvar aalto, nordjyllands kunstmuseum, 1958-1972 (3534607484)","seier+seier",0,"File:Alvar_aalto,_nordjyllands_kunstmuseum,_1958-1972_(3534607484).jpg","thumb/8/8e/Alvar_aalto%2C_nordjyllands_kunstmuseum%2C_1958-1972_%283534607484%29.jpg/960px-Alvar_aalto%2C_nordjyllands_kunstmuseum%2C_1958-1972_%283534607484%29.jpg","",1860,2604,"#706d73","#52504c","#2c2219","interiors,image,minimalism,space,furniture,alvar,aalto,interior"],
  ["disc-wm-48277705",4,"Alvar Aalto, Paimio Sanatorium, Bedroom lamp","TTKK",0,"File:Alvar_Aalto,_Paimio_Sanatorium,_Bedroom_lamp.jpg","thumb/6/6a/Alvar_Aalto%2C_Paimio_Sanatorium%2C_Bedroom_lamp.jpg/960px-Alvar_Aalto%2C_Paimio_Sanatorium%2C_Bedroom_lamp.jpg","",2234,1675,"#616771","#464749","#8a6e67","interiors,image,minimalism,space,furniture,alvar,aalto,interior"],
  ["disc-wm-59188170",4,"Gosta-Engzell-1959","Anonymous Unknown author / Lehtikuva",0,"File:Gosta-Engzell-1959.jpg","thumb/c/cd/Gosta-Engzell-1959.jpg/960px-Gosta-Engzell-1959.jpg","",1920,1895,"#262626","#bebebe","#7a7a7a","interiors,image,minimalism,space,furniture,alvar,aalto,interior"],
  ["disc-wm-59871752",4,"Paimion parantola room","Wikimedia Commons",0,"File:Paimion_parantola_room.jpg","thumb/4/49/Paimion_parantola_room.jpg/960px-Paimion_parantola_room.jpg","",1519,867,"#928e8c","#7b7772","#352f23","interiors,image,minimalism,space,furniture,alvar,aalto,interior"],
  ["disc-wm-79012834",4,"Finlandia Hall Entrance","WanderingTrad",0,"File:Finlandia_Hall_Entrance.jpg","thumb/3/38/Finlandia_Hall_Entrance.jpg/960px-Finlandia_Hall_Entrance.jpg","",6000,4000,"#67635d","#49443a","#23201f","interiors,image,minimalism,space,furniture,alvar,aalto,interior"],
  ["disc-wm-954059",4,"Bauhaus Chair Breuer","No machine-readable author provided. Borowski~commonswiki assumed (based on copyright claims).",0,"File:Bauhaus_Chair_Breuer.png","1/19/Bauhaus_Chair_Breuer.png","",776,728,"#ffffff","#000000","#c0c0c0","interiors,image,minimalism,space,furniture,wassily,chair,breuer"],
  ["disc-wm-54153",4,"Bauhaus-Dessau innen","Wikimedia Commons",0,"File:Bauhaus-Dessau_innen.JPG","thumb/a/ac/Bauhaus-Dessau_innen.JPG/960px-Bauhaus-Dessau_innen.JPG","",2240,1488,"#9ca69e","#1b1c18","#626964","interiors,image,minimalism,space,furniture,wassily,chair,breuer"],
  ["disc-wm-6839113",4,"Bauhaus 3 Chair","Lorkan",0,"File:Bauhaus_3_Chair.jpg","thumb/a/a6/Bauhaus_3_Chair.jpg/960px-Bauhaus_3_Chair.jpg","",1471,1103,"#c6bca6","#3e4343","#2f3231","interiors,image,minimalism,space,furniture,wassily,chair,breuer"],
  ["disc-wm-17397050",4,"Sedia wassily, marcel breuer, disegno 1925, realizzazione 1964","sailko",0,"File:Sedia_wassily,_marcel_breuer,_disegno_1925,_realizzazione_1964.JPG","thumb/d/d6/Sedia_wassily%2C_marcel_breuer%2C_disegno_1925%2C_realizzazione_1964.JPG/960px-Sedia_wassily%2C_marcel_breuer%2C_disegno_1925%2C_realizzazione_1964.JPG","",1786,1812,"#28667b","#403b36","#252321","interiors,image,minimalism,space,furniture,wassily,chair,breuer"],
  ["disc-wm-31580541",4,"Marcel breuel, poltrona B4, con acciaio tubolare, 1927-28 ca","Sailko",0,"File:Marcel_breuel,_poltrona_B4,_con_acciaio_tubolare,_1927-28_ca.jpg","thumb/8/8b/Marcel_breuel%2C_poltrona_B4%2C_con_acciaio_tubolare%2C_1927-28_ca.jpg/960px-Marcel_breuel%2C_poltrona_B4%2C_con_acciaio_tubolare%2C_1927-28_ca.jpg","",1728,1686,"#7a7357","#504b39","#171615","interiors,image,minimalism,space,furniture,wassily,chair,breuer"],
  ["disc-wm-38947613",4,"6308 Dessau","Spyrosdrakopoulos",0,"File:6308_Dessau.JPG","thumb/7/7f/6308_Dessau.JPG/960px-6308_Dessau.JPG","",3872,2592,"#9a8972","#bdc8cf","#504637","interiors,image,minimalism,space,furniture,wassily,chair,breuer"],
  ["disc-wm-12214755",4,"Eames Lounge Chair - side","Casey Marshall",0,"File:Eames_Lounge_Chair_-_side.jpg","thumb/c/ce/Eames_Lounge_Chair_-_side.jpg/960px-Eames_Lounge_Chair_-_side.jpg","",3008,2000,"#421d02","#c5fefc","#8a7c3f","interiors,image,minimalism,space,furniture,eames,lounge,chair"],
  ["disc-wm-10011402",4,"Eames LCW shock mount","BenFrantzDale",0,"File:Eames_LCW_shock_mount.jpg","thumb/f/fd/Eames_LCW_shock_mount.jpg/960px-Eames_LCW_shock_mount.jpg","",1024,768,"#6b542d","#977b46","#433922","interiors,image,minimalism,space,furniture,eames,lounge,chair"],
  ["disc-wm-47046460",4,"LCW (Lounge Chair Wood) Chair by Charles and Ray Eames, Honolulu Museum of Art 4410.1","Hiart",0,"File:LCW_(Lounge_Chair_Wood)_Chair_by_Charles_and_Ray_Eames,_Honolulu_Museum_of_Art_4410.1.JPG","thumb/6/60/LCW_%28Lounge_Chair_Wood%29_Chair_by_Charles_and_Ray_Eames%2C_Honolulu_Museum_of_Art_4410.1.JPG/960px-LCW_%28Lounge_Chair_Wood%29_Chair_by_Charles_and_Ray_Eames%2C_Honolulu_Museum_of_Art_4410.1.JPG","",2424,3192,"#d4cdc8","#7a5228","#9a8f85","interiors,image,minimalism,space,furniture,eames,lounge,chair"],
  ["disc-wm-62029044",4,"Jens Semjan auf einem historischen Eames Lounge Chair","Pelloponne",0,"File:Jens_Semjan_auf_einem_historischen_Eames_Lounge_Chair_.jpg","thumb/d/d1/Jens_Semjan_auf_einem_historischen_Eames_Lounge_Chair_.jpg/960px-Jens_Semjan_auf_einem_historischen_Eames_Lounge_Chair_.jpg","",1314,900,"#bddbf0","#6a676a","#edf2f8","interiors,image,minimalism,space,furniture,eames,lounge,chair"],
  ["disc-wm-119967569",4,"Exploded Eames Lounge Chair and Ottoman (2006) Sculpture designed by Vincent Faust. Components made by Herman Miller. Chair designed by Ray ","Michael Steeber from USA",0,"File:Exploded_Eames_Lounge_Chair_and_Ottoman_(2006)_Sculpture_designed_by_Vincent_Faust._Components_made_by_Herman_Miller._Chair_designed_by_Ray_%26_Charles_Eames_(ID2008.7.1)_-_Fully_Furnished_-_Historic_Furniture_Exhibit_-_Henry_Ford_Museum.jpg","thumb/9/9e/Exploded_Eames_Lounge_Chair_and_Ottoman_%282006%29_Sculpture_designed_by_Vincent_Faust._Components_made_by_Herman_Miller._Chair_designed_by_Ray_%26_Charles_Eames_%28ID2008.7.1%29_-_Fully_Furnished_-_Historic_Furniture_Exhibit_-_Henry_Ford_Museum.jpg/960px-thumbnail.jpg","",3024,4032,"#6c5640","#1a160f","#433a2e","interiors,image,minimalism,space,furniture,eames,lounge,chair"],
  ["disc-wm-1405906",4,"Pavelló Mies 05","vicens",0,"File:Pavell%C3%B3_Mies_05.JPG","thumb/3/3d/Pavell%C3%B3_Mies_05.JPG/960px-Pavell%C3%B3_Mies_05.JPG","",1920,2560,"#836a55","#25252f","#d0d9d6","interiors,image,minimalism,space,furniture,barcelona,chair,mies"],
  ["disc-wm-7161490",4,"Pavelleó Mies van del Rohe - Barcelona Chair","Yuichi",0,"File:Pavelle%C3%B3_Mies_van_del_Rohe_-_Barcelona_Chair.jpg","thumb/a/af/Pavelle%C3%B3_Mies_van_del_Rohe_-_Barcelona_Chair.jpg/960px-Pavelle%C3%B3_Mies_van_del_Rohe_-_Barcelona_Chair.jpg","",1600,1200,"#0a120c","#a8a58d","#625d49","interiors,image,minimalism,space,furniture,barcelona,chair,mies"],
  ["disc-wm-1868783",4,"Barcelona1","Wasily at Dutch Wikipedia",0,"File:Barcelona1.jpg","thumb/4/4c/Barcelona1.jpg/960px-Barcelona1.jpg","",1600,1200,"#2d0a04","#b19081","#c8a394","interiors,image,minimalism,space,furniture,barcelona,chair,mies"],
  ["disc-wm-31930027",4,"UN Delegates' Lounge New York (9917158573)","Dutch Ministry of Foreign Affairs",0,"File:UN_Delegates%27_Lounge_New_York_(9917158573).jpg","thumb/c/c6/UN_Delegates%27_Lounge_New_York_%289917158573%29.jpg/960px-UN_Delegates%27_Lounge_New_York_%289917158573%29.jpg","",3543,2653,"#ddd6ce","#cfc5b5","#694a37","interiors,image,minimalism,space,furniture,barcelona,chair,mies"],
  ["disc-wm-30463605",4,"BCN Mies van der Rohe Pavillon Innensicht","Alice Wiegand",0,"File:BCN_Mies_van_der_Rohe_Pavillon_Innensicht.jpg","thumb/6/62/BCN_Mies_van_der_Rohe_Pavillon_Innensicht.jpg/960px-BCN_Mies_van_der_Rohe_Pavillon_Innensicht.jpg","",4896,3264,"#606869","#898e96","#1c1a18","interiors,image,minimalism,space,furniture,barcelona,chair,mies"],
  ["disc-wm-33432238",4,"Hall Editorial Gustavo Gili","Ioana Garmendia",0,"File:Hall_Editorial_Gustavo_Gili.jpg","thumb/c/cc/Hall_Editorial_Gustavo_Gili.jpg/960px-Hall_Editorial_Gustavo_Gili.jpg","",4608,3456,"#bb6f43","#200804","#dfd5ca","interiors,image,minimalism,space,furniture,barcelona,chair,mies"],
  ["disc-wm-352492",4,"AJ 3101 ant","Arkines",0,"File:AJ_3101_ant.jpg","d/d9/AJ_3101_ant.jpg","",800,1200,"#68482c","#9c9d9e","#7b583a","interiors,image,minimalism,space,furniture,arne,jacobsen,chair"],
  ["disc-wm-687290",4,"MOMA chairs 2","user:Petri Krohn",0,"File:MOMA_chairs_2.jpg","thumb/1/1c/MOMA_chairs_2.jpg/960px-MOMA_chairs_2.jpg","",1600,1200,"#958985","#7e736f","#5f332b","interiors,image,minimalism,space,furniture,arne,jacobsen,chair"],
  ["disc-wm-5454703",4,"Bundesarchiv B 145 Bild-F031429-0003, Aachen, Technische Hochschule, Mensa","Jens Gathmann",0,"File:Bundesarchiv_B_145_Bild-F031429-0003,_Aachen,_Technische_Hochschule,_Mensa.jpg","0/01/Bundesarchiv_B_145_Bild-F031429-0003%2C_Aachen%2C_Technische_Hochschule%2C_Mensa.jpg","",794,751,"#858585","#3d3d3d","#575757","interiors,image,minimalism,space,furniture,arne,jacobsen,chair"],
  ["disc-wm-7065366",4,"The Egg and The Swan by Arne Jacobsen in Asia","Mavis",0,"File:The_Egg_and_The_Swan_by_Arne_Jacobsen_in_Asia.jpg","thumb/9/9f/The_Egg_and_The_Swan_by_Arne_Jacobsen_in_Asia.jpg/960px-The_Egg_and_The_Swan_by_Arne_Jacobsen_in_Asia.jpg","",2592,1944,"#7d5b31","#782b11","#99856a","interiors,image,minimalism,space,furniture,arne,jacobsen,chair"],
  ["disc-wm-16715791",4,"Design Museum Danmark - Ant chair","lglazier618",0,"File:Design_Museum_Danmark_-_Ant_chair.jpg","thumb/8/80/Design_Museum_Danmark_-_Ant_chair.jpg/960px-Design_Museum_Danmark_-_Ant_chair.jpg","",3000,4000,"#a8a795","#8e7444","#cbbfa8","interiors,image,minimalism,space,furniture,arne,jacobsen,chair"],
  ["disc-wm-17153027",4,"Arne Jacobsen - Drop, Egg and Swan","lglazier618",0,"File:Arne_Jacobsen_-_Drop,_Egg_and_Swan.jpg","thumb/b/b4/Arne_Jacobsen_-_Drop%2C_Egg_and_Swan.jpg/960px-Arne_Jacobsen_-_Drop%2C_Egg_and_Swan.jpg","",4000,3000,"#59524c","#ada489","#6a6661","interiors,image,minimalism,space,furniture,arne,jacobsen,chair"],
  ["disc-wm-2817356",4,"PH-Lampan 1","Holger Ellgaard",0,"File:PH-Lampan_1.jpg","thumb/9/91/PH-Lampan_1.jpg/960px-PH-Lampan_1.jpg","",1616,1344,"#4f4846","#7a706d","#665f5d","interiors,image,minimalism,space,furniture,poul,henningsen,lamp"],
  ["disc-wm-5713021",4,"PH Artichoke lamp","Kri",0,"File:PH_Artichoke_lamp.jpg","thumb/2/28/PH_Artichoke_lamp.jpg/960px-PH_Artichoke_lamp.jpg","",1536,2048,"#a2887d","#d2dde2","#826a65","interiors,image,minimalism,space,furniture,poul,henningsen,lamp"],
  ["disc-wm-12226884",4,"Poul Henningsen - PH 1941 lamp","Poul Henningsen",0,"File:Poul_Henningsen_-_PH_1941_lamp.jpg","thumb/a/a1/Poul_Henningsen_-_PH_1941_lamp.jpg/960px-Poul_Henningsen_-_PH_1941_lamp.jpg","",3648,4530,"#e1dbd8","#5e655a","#bd9573","interiors,image,minimalism,space,furniture,poul,henningsen,lamp"],
  ["disc-wm-17154339",4,"Artichoke lamp - copper","Pedro Ribeiro Simões from Lisboa, Portugal",0,"File:Artichoke_lamp_-_copper.jpg","thumb/b/b2/Artichoke_lamp_-_copper.jpg/960px-Artichoke_lamp_-_copper.jpg","",1953,2305,"#000000","#dc7610","#f9bc39","interiors,image,minimalism,space,furniture,poul,henningsen,lamp"],
  ["disc-wm-17154489",4,"PH lamp from below","Kristian Thøgersen",0,"File:PH_lamp_from_below.jpg","thumb/2/22/PH_lamp_from_below.jpg/960px-PH_lamp_from_below.jpg","",2740,2740,"#41290f","#fdcf9a","#180b06","interiors,image,minimalism,space,furniture,poul,henningsen,lamp"],
  ["disc-wm-17154876",4,"Artichoke lamp from below","Doc Searls from Santa Barbara, USA",0,"File:Artichoke_lamp_from_below.jpg","thumb/4/48/Artichoke_lamp_from_below.jpg/960px-Artichoke_lamp_from_below.jpg","",3504,2336,"#040402","#4f1d06","#c1752f","interiors,image,minimalism,space,furniture,poul,henningsen,lamp"],
  ["disc-wm-33668",4,"Aalto table and chairs1","Wikimedia Commons",0,"File:Aalto_table_and_chairs1.JPG","1/17/Aalto_table_and_chairs1.JPG","",916,722,"#846141","#b7a693","#660f07","interiors,image,minimalism,space,furniture,alvar,aalto,chair"],
  ["disc-wm-33666",4,"Aalto chair front","Wikimedia Commons",0,"File:Aalto_chair_front.JPG","thumb/8/81/Aalto_chair_front.JPG/960px-Aalto_chair_front.JPG","",1200,1600,"#ccae92","#8a6a46","#ad8f70","interiors,image,minimalism,space,furniture,alvar,aalto,chair"],
  ["disc-wm-33669",4,"Aalto chair back","Wikimedia Commons",0,"File:Aalto_chair_back.JPG","thumb/1/15/Aalto_chair_back.JPG/960px-Aalto_chair_back.JPG","",1200,1600,"#896c48","#bea387","#a18261","interiors,image,minimalism,space,furniture,alvar,aalto,chair"],
  ["disc-wm-33672",4,"Aalto table and chairs2","Wikimedia Commons",0,"File:Aalto_table_and_chairs2.JPG","thumb/7/76/Aalto_table_and_chairs2.JPG/960px-Aalto_table_and_chairs2.JPG","",1106,724,"#c7ae95","#73402c","#85180e","interiors,image,minimalism,space,furniture,alvar,aalto,chair"],
  ["disc-wm-12220016",4,"Hocker im Kulturhaus WOB","Zahlenmonster at German Wikipedia",0,"File:Hocker_im_Kulturhaus_WOB.jpg","thumb/c/c1/Hocker_im_Kulturhaus_WOB.jpg/960px-Hocker_im_Kulturhaus_WOB.jpg","",1993,1965,"#495151","#2f2f2f","#706c65","interiors,image,minimalism,space,furniture,alvar,aalto,chair"],
  ["disc-wm-4073431",4,"Shunsoro","Kimon Berlin, Gribeco",0,"File:Shunsoro.jpg","thumb/a/a8/Shunsoro.jpg/960px-Shunsoro.jpg","",3504,2336,"#2d3d19","#898062","#686344","interiors,image,minimalism,space,furniture,japanese,tea,room"],
  ["disc-wm-35151267",4,"Interior of a ryokan room (2999708441)","ㇹヮィㇳ",0,"File:Interior_of_a_ryokan_room_(2999708441).jpg","thumb/6/60/Interior_of_a_ryokan_room_%282999708441%29.jpg/960px-Interior_of_a_ryokan_room_%282999708441%29.jpg","",2048,1536,"#b5b8b0","#989e84","#4c3528","interiors,image,minimalism,space,furniture,japanese,tea,room"],
  ["disc-wm-65935740",4,"Tatami room in Dogo Onsen (22408557315)","RachelH_",0,"File:Tatami_room_in_Dogo_Onsen_(22408557315).jpg","thumb/d/d9/Tatami_room_in_Dogo_Onsen_%2822408557315%29.jpg/960px-Tatami_room_in_Dogo_Onsen_%2822408557315%29.jpg","",2048,1536,"#aeab9c","#301c17","#130f0e","interiors,image,minimalism,space,furniture,japanese,tea,room"],
  ["disc-wm-43232610",4,"Nakatani tea room, CSU Sacramento 02","Holly Cheng",0,"File:Nakatani_tea_room,_CSU_Sacramento_02.JPG","thumb/4/4c/Nakatani_tea_room%2C_CSU_Sacramento_02.JPG/960px-Nakatani_tea_room%2C_CSU_Sacramento_02.JPG","",4896,3672,"#b4b4a8","#96581b","#787a74","interiors,image,minimalism,space,furniture,japanese,tea,room"],
  ["disc-wm-79285887",4,"Tatami Alcove (45063444665)","Benh LIEU SONG from Torcy, France",0,"File:Tatami_Alcove_(45063444665).jpg","thumb/1/13/Tatami_Alcove_%2845063444665%29.jpg/960px-Tatami_Alcove_%2845063444665%29.jpg","",6000,4000,"#9b8168","#3d1f15","#716359","interiors,image,minimalism,space,furniture,japanese,tea,room"],
  ["disc-wm-90105300",4,"Painting, handscroll, shunga (BM 2015,3044.1)","Wikimedia Commons",0,"File:Painting,_handscroll,_shunga_(BM_2015,3044.1).jpg","thumb/1/1d/Painting%2C_handscroll%2C_shunga_%28BM_2015%2C3044.1%29.jpg/960px-Painting%2C_handscroll%2C_shunga_%28BM_2015%2C3044.1%29.jpg","",1600,990,"#9b9464","#818154","#3f4838","interiors,image,minimalism,space,furniture,japanese,tea,room"],
  ["disc-wm-195931408",4,"Tamozawa Imperial Villa, Nikko - Tamozawa7853","lumoplank",0,"File:Tamozawa_Imperial_Villa,_Nikko_-_Tamozawa7853.jpg","thumb/b/bf/Tamozawa_Imperial_Villa%2C_Nikko_-_Tamozawa7853.jpg/960px-Tamozawa_Imperial_Villa%2C_Nikko_-_Tamozawa7853.jpg","",5184,3888,"#996a33","#765226","#361906","interiors,image,minimalism,space,furniture,shoji,sliding,screen"],
  ["disc-wm-179476884",4,"Hotel Britania Art Deco Lounge, Lisbon","Dale Cruse - 10M views from San Francisco, CA, USA",0,"File:Hotel_Britania_Art_Deco_Lounge,_Lisbon_(54836598572).jpg","thumb/2/20/Hotel_Britania_Art_Deco_Lounge%2C_Lisbon_%2854836598572%29.jpg/960px-Hotel_Britania_Art_Deco_Lounge%2C_Lisbon_%2854836598572%29.jpg","",3148,3936,"#5a7068","#c49a5c","#e4ded0","interiors,image,room,chair,furniture,stained"],
  ["disc-wm-195931400",4,"Takayama, Part II - Takayama6392","lumoplank",0,"File:Takayama,_Part_II_-_Takayama6392.jpg","thumb/1/16/Takayama%2C_Part_II_-_Takayama6392.jpg/960px-Takayama%2C_Part_II_-_Takayama6392.jpg","",5279,3519,"#c9a66b","#3a3126","#ebe2d0","interiors,image,room,chair,furniture,japanese"],
  ["disc-wm-199990703",4,"360-degree interior panorama of Chapelle Notre-Dame du Haut de Ronchamp 2026","Siarhei V",0,"File:360-degree_interior_panorama_of_Chapelle_Notre-Dame_du_Haut_de_Ronchamp_2026.jpg","thumb/2/2a/360-degree_interior_panorama_of_Chapelle_Notre-Dame_du_Haut_de_Ronchamp_2026.jpg/960px-360-degree_interior_panorama_of_Chapelle_Notre-Dame_du_Haut_de_Ronchamp_2026.jpg","",3584,1792,"#5a7068","#c49a5c","#e4ded0","interiors,image,room,chair,furniture,stained"],
  ["disc-wm-75366039",4,"Saint-Étienne de Metz - IMG 3871","N i c o l a from Fiumicino (Rome), Italy",0,"File:Saint-%C3%89tienne_de_Metz_-_IMG_3871_(23222045125).jpg","thumb/8/8d/Saint-%C3%89tienne_de_Metz_-_IMG_3871_%2823222045125%29.jpg/960px-Saint-%C3%89tienne_de_Metz_-_IMG_3871_%2823222045125%29.jpg","",3622,5433,"#9e7e56","#2f2a24","#e8e2d6","interiors,image,room,chair,furniture,stained"],
  ["disc-wm-204212066",4,"Georgia, Abkhasia, Gudauta, Гудаута, Абазинская, 2 - Пансионат «Гудаута» (Гудаута) WMID5532839","xmixa",0,"File:Georgia,_Abkhasia,_Gudauta,_%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0,_%D0%90%D0%B1%D0%B0%D0%B7%D0%B8%D0%BD%D1%81%D0%BA%D0%B0%D1%8F,_2_-_%D0%9F%D0%B0%D0%BD%D1%81%D0%B8%D0%BE%D0%BD%D0%B0%D1%82_%C2%AB%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0%C2%BB_(%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0)_WMID5532839.jpg","thumb/7/7a/Georgia%2C_Abkhasia%2C_Gudauta%2C_%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0%2C_%D0%90%D0%B1%D0%B0%D0%B7%D0%B8%D0%BD%D1%81%D0%BA%D0%B0%D1%8F%2C_2_-_%D0%9F%D0%B0%D0%BD%D1%81%D0%B8%D0%BE%D0%BD%D0%B0%D1%82_%C2%AB%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0%C2%BB_%28%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0%29_WMID5532839.jpg/960px-Georgia%2C_Abkhasia%2C_Gudauta%2C_%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0%2C_%D0%90%D0%B1%D0%B0%D0%B7%D0%B8%D0%BD%D1%81%D0%BA%D0%B0%D1%8F%2C_2_-_%D0%9F%D0%B0%D0%BD%D1%81%D0%B8%D0%BE%D0%BD%D0%B0%D1%82_%C2%AB%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0%C2%BB_%28%D0%93%D1%83%D0%B4%D0%B0%D1%83%D1%82%D0%B0%29_WMID5532839.jpg","",1920,2560,"#c29f68","#42594e","#e6dfd2","interiors,image,room,chair,furniture,stained"],
  ["disc-wm-9553729",5,"Braun D40 Rodenstock Splendar","Trinitrix",0,"File:Braun_D40_Rodenstock_Splendar.jpg","thumb/d/db/Braun_D40_Rodenstock_Splendar.jpg/960px-Braun_D40_Rodenstock_Splendar.jpg","",2148,2360,"#434147","#37282b","#bcb7bd","objects,image,industrial-design,sculpture,ceramic,dieter,rams,braun"],
  ["disc-wm-17904388",5,"Dieter Rams & Jürgen Greubel- Electring systems playgame-Lectron-Braun-1967-1969-dhub-2","Kippelboy",0,"File:Dieter_Rams_%26_J%C3%BCrgen_Greubel-_Electring_systems_playgame-Lectron-Braun-1967-1969-dhub-2.jpg","thumb/2/26/Dieter_Rams_%26_J%C3%BCrgen_Greubel-_Electring_systems_playgame-Lectron-Braun-1967-1969-dhub-2.jpg/960px-Dieter_Rams_%26_J%C3%BCrgen_Greubel-_Electring_systems_playgame-Lectron-Braun-1967-1969-dhub-2.jpg","",2592,1936,"#121615","#838887","#3f484a","objects,image,industrial-design,sculpture,ceramic,dieter,rams,braun"],
  ["disc-wm-17904395",5,"Dieter Rams & Jürgen Greubel- Electring systems playgame-Lectron-Braun-1967-1969-dhub","Kippelboy",0,"File:Dieter_Rams_%26_J%C3%BCrgen_Greubel-_Electring_systems_playgame-Lectron-Braun-1967-1969-dhub.jpg","thumb/a/a6/Dieter_Rams_%26_J%C3%BCrgen_Greubel-_Electring_systems_playgame-Lectron-Braun-1967-1969-dhub.jpg/960px-Dieter_Rams_%26_J%C3%BCrgen_Greubel-_Electring_systems_playgame-Lectron-Braun-1967-1969-dhub.jpg","",2468,1902,"#868e8f","#5e656b","#75787d","objects,image,industrial-design,sculpture,ceramic,dieter,rams,braun"],
  ["disc-wm-78181626",5,"Braun SK 4.1","With Associates",0,"File:Braun_SK_4.1.jpg","thumb/a/ae/Braun_SK_4.1.jpg/960px-Braun_SK_4.1.jpg","",3648,2736,"#8f7e71","#554942","#3e3431","objects,image,industrial-design,sculpture,ceramic,dieter,rams,braun"],
  ["disc-wm-81893024",5,"Radio (6099160686)","Jennifer Balaco",0,"File:Radio_(6099160686).jpg","thumb/0/0e/Radio_%286099160686%29.jpg/960px-Radio_%286099160686%29.jpg","",1280,960,"#6a624c","#8b8369","#d0c9b0","objects,image,industrial-design,sculpture,ceramic,dieter,rams,braun"],
  ["disc-wm-101230450",5,"Museu del disseny - Braun - Citromatic MPZ-2 - 1970","Herodotptlomeu",0,"File:Museu_del_disseny_-_Braun_-_Citromatic_MPZ-2_-_1970.jpg","thumb/a/a6/Museu_del_disseny_-_Braun_-_Citromatic_MPZ-2_-_1970.jpg/960px-Museu_del_disseny_-_Braun_-_Citromatic_MPZ-2_-_1970.jpg","",1125,1362,"#8a786c","#cbc1bc","#b9afaa","objects,image,industrial-design,sculpture,ceramic,dieter,rams,braun"],
  ["disc-wm-150790462",5,"Lectron electronics construction system, invented by Georg Greger, designed by Dieter Rams and Jurgen Geubel, manufactured by Braun, 1967-19","Daderot",0,"File:Lectron_electronics_construction_system,_invented_by_Georg_Greger,_designed_by_Dieter_Rams_and_Jurgen_Geubel,_manufactured_by_Braun,_1967-1972_-_Design_Museum,_Kensington_-_London_-_DSC01559.jpg","thumb/4/4d/Lectron_electronics_construction_system%2C_invented_by_Georg_Greger%2C_designed_by_Dieter_Rams_and_Jurgen_Geubel%2C_manufactured_by_Braun%2C_1967-1972_-_Design_Museum%2C_Kensington_-_London_-_DSC01559.jpg/960px-thumbnail.jpg","",5015,3310,"#bcb6a7","#54483c","#7c664f","objects,image,industrial-design,sculpture,ceramic,dieter,rams,braun"],
  ["disc-wm-4150972",5,"KMM Noguchi 01","Gerardus",0,"File:KMM_Noguchi_01.JPG","thumb/a/ab/KMM_Noguchi_01.JPG/960px-KMM_Noguchi_01.JPG","",2112,2816,"#91b442","#213a2a","#0b1710","objects,image,industrial-design,sculpture,ceramic,isamu,noguchi"],
  ["disc-wm-4150984",5,"KMM Noguchi 02","Gerardus",0,"File:KMM_Noguchi_02.JPG","thumb/a/ae/KMM_Noguchi_02.JPG/960px-KMM_Noguchi_02.JPG","",2112,2816,"#0f1a0d","#c4d972","#9dbd4d","objects,image,industrial-design,sculpture,ceramic,isamu,noguchi"],
  ["disc-wm-31129452",5,"Kouros 101893","Zde",0,"File:Kouros_101893.jpg","thumb/1/16/Kouros_101893.jpg/960px-Kouros_101893.jpg","",3471,2311,"#323023","#6c644d","#464232","objects,image,industrial-design,sculpture,ceramic,isamu,noguchi"],
  ["disc-wm-43954323",5,"Kouros NAMA 3851 Athens Greece","Jebulon",0,"File:Kouros_NAMA_3851_Athens_Greece.jpg","thumb/a/a0/Kouros_NAMA_3851_Athens_Greece.jpg/960px-Kouros_NAMA_3851_Athens_Greece.jpg","",2714,4591,"#878a8a","#797773","#b29a84","objects,image,industrial-design,sculpture,ceramic,isamu,noguchi"],
  ["disc-wm-31135773",5,"Kouros from Paros, torso, 540-520BC, AM Delphi, 060063","Zde",0,"File:Kouros_from_Paros,_torso,_540-520BC,_AM_Delphi,_060063.jpg","thumb/2/2a/Kouros_from_Paros%2C_torso%2C_540-520BC%2C_AM_Delphi%2C_060063.jpg/960px-Kouros_from_Paros%2C_torso%2C_540-520BC%2C_AM_Delphi%2C_060063.jpg","",2155,3234,"#bcbcaf","#a7a294","#978a79","objects,image,industrial-design,sculpture,ceramic,isamu,noguchi"],
  ["disc-wm-64497996",5,"Fiera District central square with Isamu Noguchi sculpture","https://www.flickr.com/photos/comunerimini/",0,"File:Fiera_District_central_square_with_Isamu_Noguchi_sculpture.jpg","thumb/3/3e/Fiera_District_central_square_with_Isamu_Noguchi_sculpture.jpg/960px-Fiera_District_central_square_with_Isamu_Noguchi_sculpture.jpg","",2592,1944,"#fdfefd","#c1b2a2","#ebeae6","objects,image,industrial-design,sculpture,ceramic,isamu,noguchi"],
  ["disc-wm-56668419",5,"Palaikastro Kouros 05","Olaf Tausch",0,"File:Palaikastro_Kouros_05.jpg","thumb/d/dd/Palaikastro_Kouros_05.jpg/960px-Palaikastro_Kouros_05.jpg","",3124,4166,"#715132","#8c8f81","#857d69","objects,image,industrial-design,sculpture,ceramic,isamu,noguchi"],
  ["disc-wm-73686861",5,"Light sculptures in Noguchi Museum","Torstenkunz-Germany",0,"File:Light_sculptures_in_Noguchi_Museum.jpg","thumb/6/6a/Light_sculptures_in_Noguchi_Museum.jpg/960px-Light_sculptures_in_Noguchi_Museum.jpg","",2000,1324,"#949390","#351f16","#6e6054","objects,image,industrial-design,sculpture,ceramic,isamu,noguchi"],
  ["disc-wm-74885016",5,"Créations de Charlotte Perriand et d'Isamu Noguchi (Musée des arts décoratifs, Paris) (46043032122)","Jean-Pierre Dalbéra from Paris, France",0,"File:Cr%C3%A9ations_de_Charlotte_Perriand_et_d%27Isamu_Noguchi_(Mus%C3%A9e_des_arts_d%C3%A9coratifs,_Paris)_(46043032122).jpg","thumb/f/fd/Cr%C3%A9ations_de_Charlotte_Perriand_et_d%27Isamu_Noguchi_%28Mus%C3%A9e_des_arts_d%C3%A9coratifs%2C_Paris%29_%2846043032122%29.jpg/960px-Cr%C3%A9ations_de_Charlotte_Perriand_et_d%27Isamu_Noguchi_%28Mus%C3%A9e_des_arts_d%C3%A9coratifs%2C_Paris%29_%2846043032122%29.jpg","",6000,4000,"#211e19","#ded9d2","#755a48","objects,image,industrial-design,sculpture,ceramic,isamu,noguchi"],
  ["disc-wm-10533111",5,"Donald Judd installation in Saatchi Gallery","Infoart at English Wikipedia",0,"File:Donald_Judd_installation_in_Saatchi_Gallery.jpg","thumb/c/c3/Donald_Judd_installation_in_Saatchi_Gallery.jpg/960px-Donald_Judd_installation_in_Saatchi_Gallery.jpg","",1645,1117,"#7e8698","#625749","#524437","objects,image,industrial-design,sculpture,ceramic,donald,judd,installation"],
  ["disc-wm-96793385",5,"Unveiling of the Isamu Noguchi Sculpture “Floor Frame” (50642877856)","The White House from Washington, DC",0,"File:Unveiling_of_the_Isamu_Noguchi_Sculpture_%E2%80%9CFloor_Frame%E2%80%9D_(50642877856).jpg","thumb/c/c2/Unveiling_of_the_Isamu_Noguchi_Sculpture_%E2%80%9CFloor_Frame%E2%80%9D_%2850642877856%29.jpg/960px-Unveiling_of_the_Isamu_Noguchi_Sculpture_%E2%80%9CFloor_Frame%E2%80%9D_%2850642877856%29.jpg","",3000,2000,"#020202","#1a1a1a","#939393","objects,image,industrial-design,sculpture,ceramic,isamu,noguchi"],
  ["disc-wm-97553244",5,"Untitled, 2009, by Type A, Chelsea Art Galleries Openings 20090910.10D.53384.P1.SQ.BW SML (3909016366)","See-ming Lee from Hong Kong SAR, China",0,"File:Untitled,_2009,_by_Type_A,_Chelsea_Art_Galleries_Openings_20090910.10D.53384.P1.SQ.BW_SML_(3909016366).jpg","thumb/2/29/Untitled%2C_2009%2C_by_Type_A%2C_Chelsea_Art_Galleries_Openings_20090910.10D.53384.P1.SQ.BW_SML_%283909016366%29.jpg/960px-Untitled%2C_2009%2C_by_Type_A%2C_Chelsea_Art_Galleries_Openings_20090910.10D.53384.P1.SQ.BW_SML_%283909016366%29.jpg","",1856,1856,"#848484","#434343","#666666","objects,image,industrial-design,sculpture,ceramic,donald,judd,installation"],
  ["disc-wm-1963156",5,"Olivetti Programma 203","Gamsbart",0,"File:Olivetti_Programma_203.jpg","9/92/Olivetti_Programma_203.jpg","",794,726,"#3b3832","#caccb7","#969786","objects,image,industrial-design,sculpture,ceramic,olivetti,typewriter,industrial"],
  ["disc-wm-4891460",5,"Nazca Replica Pottery 02","The boy with the thorn in his side's photos",0,"File:Nazca_Replica_Pottery_02.jpg","thumb/9/93/Nazca_Replica_Pottery_02.jpg/960px-Nazca_Replica_Pottery_02.jpg","",1024,768,"#beae95","#d3c3ac","#7a533b","objects,image,industrial-design,sculpture,ceramic,contemporary,pottery,vessel"],
  ["disc-wm-7373164",5,"Museum of Northern Arizona Ceramic Vessels","Jllm06",0,"File:Museum_of_Northern_Arizona_Ceramic_Vessels.jpg","thumb/4/4c/Museum_of_Northern_Arizona_Ceramic_Vessels.jpg/960px-Museum_of_Northern_Arizona_Ceramic_Vessels.jpg","",3072,2304,"#9e999a","#7d7e88","#8a6b56","objects,image,industrial-design,sculpture,ceramic,contemporary,pottery,vessel"],
  ["disc-wm-18824231",5,"Moche - Portrait Vessel - Walters 482827 - Three Quarter","Anonymous ( Moche culture ) Unknown author",0,"File:Moche_-_Portrait_Vessel_-_Walters_482827_-_Three_Quarter.jpg","thumb/9/9a/Moche_-_Portrait_Vessel_-_Walters_482827_-_Three_Quarter.jpg/960px-Moche_-_Portrait_Vessel_-_Walters_482827_-_Three_Quarter.jpg","",1452,1800,"#0e0e0e","#80654f","#413833","objects,image,industrial-design,sculpture,ceramic,contemporary,pottery,vessel"],
  ["disc-wm-18824235",5,"Moche - Portrait Vessel - Walters 482827 - Back","Anonymous ( Moche culture ) Unknown author",0,"File:Moche_-_Portrait_Vessel_-_Walters_482827_-_Back.jpg","thumb/f/fc/Moche_-_Portrait_Vessel_-_Walters_482827_-_Back.jpg/960px-Moche_-_Portrait_Vessel_-_Walters_482827_-_Back.jpg","",1554,1799,"#8e775b","#0c0a0a","#766149","objects,image,industrial-design,sculpture,ceramic,contemporary,pottery,vessel"],
  ["disc-wm-18824292",5,"Recuay - Painted Dipper Vessel - Walters 482838 - Bottom","Anonymous ( Recuay ) Unknown author",0,"File:Recuay_-_Painted_Dipper_Vessel_-_Walters_482838_-_Bottom.jpg","thumb/0/06/Recuay_-_Painted_Dipper_Vessel_-_Walters_482838_-_Bottom.jpg/960px-Recuay_-_Painted_Dipper_Vessel_-_Walters_482838_-_Bottom.jpg","",1800,1479,"#171516","#402d1c","#78604a","objects,image,industrial-design,sculpture,ceramic,contemporary,pottery,vessel"],
  ["disc-wm-18824298",5,"Recuay - Painted Dipper Vessel - Walters 482838","Anonymous ( Recuay ) Unknown author",0,"File:Recuay_-_Painted_Dipper_Vessel_-_Walters_482838.jpg","thumb/b/b5/Recuay_-_Painted_Dipper_Vessel_-_Walters_482838.jpg/960px-Recuay_-_Painted_Dipper_Vessel_-_Walters_482838.jpg","",1799,1355,"#1a1819","#afa49a","#937f6e","objects,image,industrial-design,sculpture,ceramic,contemporary,pottery,vessel"],
  ["disc-wm-18842305",5,"Egyptian - Amphora with Cover - Walters 471 - View A","Anonymous ( Egypt ) Unknown author",0,"File:Egyptian_-_Amphora_with_Cover_-_Walters_471_-_View_A.jpg","thumb/5/56/Egyptian_-_Amphora_with_Cover_-_Walters_471_-_View_A.jpg/960px-Egyptian_-_Amphora_with_Cover_-_Walters_471_-_View_A.jpg","",1594,1800,"#a0a1a3","#4f565c","#b5b4b9","objects,image,industrial-design,sculpture,ceramic,contemporary,pottery,vessel"],
  ["disc-wm-18842308",5,"Egyptian - Amphora with Cover - Walters 471 - View B","Anonymous ( Egypt ) Unknown author",0,"File:Egyptian_-_Amphora_with_Cover_-_Walters_471_-_View_B.jpg","thumb/f/f3/Egyptian_-_Amphora_with_Cover_-_Walters_471_-_View_B.jpg/960px-Egyptian_-_Amphora_with_Cover_-_Walters_471_-_View_B.jpg","",1594,1800,"#a1a2a4","#525a61","#b5b4b9","objects,image,industrial-design,sculpture,ceramic,contemporary,pottery,vessel"],
  ["disc-wm-55381284",5,"Roman mortaria rim (FindID 135688)","Birmingham Museums Trust, Caroline Johnson, 2006-06-22 14:31:17",0,"File:Roman_mortaria_rim_(FindID_135688).jpg","thumb/0/02/Roman_mortaria_rim_%28FindID_135688%29.jpg/960px-Roman_mortaria_rim_%28FindID_135688%29.jpg","",1509,1370,"#ffffff","#7b6a55","#63523f","objects,image,industrial-design,sculpture,ceramic,contemporary,pottery,vessel"],
  ["disc-wm-18791515",5,"Yabu Meizan - Bowl with a Multitude of Women - Walters 492280 - Profile","Yabu Meizan",0,"File:Yabu_Meizan_-_Bowl_with_a_Multitude_of_Women_-_Walters_492280_-_Profile.jpg","thumb/4/46/Yabu_Meizan_-_Bowl_with_a_Multitude_of_Women_-_Walters_492280_-_Profile.jpg/960px-Yabu_Meizan_-_Bowl_with_a_Multitude_of_Women_-_Walters_492280_-_Profile.jpg","",1800,1258,"#5f5e62","#cdc8c5","#927d6a","objects,image,industrial-design,sculpture,ceramic,japanese,stoneware,bowl"],
  ["disc-wm-55381290",5,"Roman mortaria base (front and back) (FindID 135688)","Birmingham Museums Trust, Caroline Johnson, 2006-06-22 14:31:17",0,"File:Roman_mortaria_base_(front_and_back)_(FindID_135688).jpg","thumb/d/d9/Roman_mortaria_base_%28front_and_back%29_%28FindID_135688%29.jpg/960px-Roman_mortaria_base_%28front_and_back%29_%28FindID_135688%29.jpg","",2058,1127,"#ffffff","#978973","#7e6e58","objects,image,industrial-design,sculpture,ceramic,contemporary,pottery,vessel"],
  ["disc-wm-18841599",5,"Yabu Meizan - Bowl with a Multitude of Women - Walters 492280","Yabu Meizan",0,"File:Yabu_Meizan_-_Bowl_with_a_Multitude_of_Women_-_Walters_492280.jpg","thumb/3/36/Yabu_Meizan_-_Bowl_with_a_Multitude_of_Women_-_Walters_492280.jpg/960px-Yabu_Meizan_-_Bowl_with_a_Multitude_of_Women_-_Walters_492280.jpg","",1409,1800,"#fefefe","#c6c6c6","#8e8e8e","objects,image,industrial-design,sculpture,ceramic,japanese,stoneware,bowl"],
  ["disc-wm-42230127",5,"Nonomura Ninsei 001","Gryffindor",0,"File:Nonomura_Ninsei_001.JPG","thumb/a/a6/Nonomura_Ninsei_001.JPG/960px-Nonomura_Ninsei_001.JPG","",2340,1755,"#0a0a0b","#d6c8b9","#afa195","objects,image,industrial-design,sculpture,ceramic,japanese,stoneware,bowl"],
  ["disc-wm-75119159",5,"Lobed bowl with cherry blossom and maple design, by Nin'ami Dohachi, Edo period, 1800s AD, ceramic, overglaze enamel - Tokyo National Museum","Daderot",0,"File:Lobed_bowl_with_cherry_blossom_and_maple_design,_by_Nin%27ami_Dohachi,_Edo_period,_1800s_AD,_ceramic,_overglaze_enamel_-_Tokyo_National_Museum_-_Tokyo,_Japan_-_DSC09340.jpg","thumb/0/00/Lobed_bowl_with_cherry_blossom_and_maple_design%2C_by_Nin%27ami_Dohachi%2C_Edo_period%2C_1800s_AD%2C_ceramic%2C_overglaze_enamel_-_Tokyo_National_Museum_-_Tokyo%2C_Japan_-_DSC09340.jpg/960px-thumbnail.jpg","",5234,3646,"#dbdad7","#887e6e","#58493f","objects,image,industrial-design,sculpture,ceramic,japanese,stoneware,bowl"],
  ["disc-wm-75996708",5,"Tea bowl by Kitaōji Rosanjin, Honolulu Museum of Art 8828.1","Hiart",0,"File:Tea_bowl_by_Kita%C5%8Dji_Rosanjin,_Honolulu_Museum_of_Art_8828.1.JPG","thumb/8/8f/Tea_bowl_by_Kita%C5%8Dji_Rosanjin%2C_Honolulu_Museum_of_Art_8828.1.JPG/960px-Tea_bowl_by_Kita%C5%8Dji_Rosanjin%2C_Honolulu_Museum_of_Art_8828.1.JPG","",3300,2490,"#a8a195","#70665f","#908a82","objects,image,industrial-design,sculpture,ceramic,japanese,stoneware,bowl"],
  ["disc-wm-60874710",5,"Flowers Arranged in a Glass Vase","Jean-Baptiste Monnoyer / Nicolas de Poilly",0,"File:-Flowers_Arranged_in_a_Glass_Vase-_MET_DP210758.jpg","thumb/0/0d/-Flowers_Arranged_in_a_Glass_Vase-_MET_DP210758.jpg/960px--Flowers_Arranged_in_a_Glass_Vase-_MET_DP210758.jpg","",2721,4000,"#796056","#e1d5c9","#cabbac","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-62687039",5,"Kew Blas vase, Union Glass Company, Somerville, Massachusetts, c. 1900, glass - Hessisches Landesmuseum Darmst","Daderot",0,"File:Kew_Blas_vase,_Union_Glass_Company,_Somerville,_Massachusetts,_c._1900,_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt,_Germany_-_DSC00868.jpg","thumb/7/7e/Kew_Blas_vase%2C_Union_Glass_Company%2C_Somerville%2C_Massachusetts%2C_c._1900%2C_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt%2C_Germany_-_DSC00868.jpg/960px-Kew_Blas_vase%2C_Union_Glass_Company%2C_Somerville%2C_Massachusetts%2C_c._1900%2C_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt%2C_Germany_-_DSC00868.jpg","",3475,4932,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-164601813",5,"Block design lamp and block design and tulip design vases, amethyst glass, c. 1850 - Sandwich Glass Museum - S","Daderot",0,"File:Block_design_lamp_and_block_design_and_tulip_design_vases,_amethyst_glass,_c._1850_-_Sandwich_Glass_Museum_-_Sandwich,_MA_-_DSC07937.jpg","thumb/7/7f/Block_design_lamp_and_block_design_and_tulip_design_vases%2C_amethyst_glass%2C_c._1850_-_Sandwich_Glass_Museum_-_Sandwich%2C_MA_-_DSC07937.jpg/960px-Block_design_lamp_and_block_design_and_tulip_design_vases%2C_amethyst_glass%2C_c._1850_-_Sandwich_Glass_Museum_-_Sandwich%2C_MA_-_DSC07937.jpg","",4930,3403,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-157633018",5,"Heisey glass (4220 Janice vase; Tangerine) (1932-1935)","James St. John",0,"File:Heisey_glass_(4220_Janice_vase;_Tangerine)_(1932-1935).jpg","thumb/e/e7/Heisey_glass_%284220_Janice_vase%3B_Tangerine%29_%281932-1935%29.jpg/960px-Heisey_glass_%284220_Janice_vase%3B_Tangerine%29_%281932-1935%29.jpg","",2181,2239,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-157632738",5,"Heisey glass (4220 Janice vase; Cobalt) (1932-1939)","James St. John",0,"File:Heisey_glass_(4220_Janice_vase;_Cobalt)_(1932-1939).jpg","thumb/1/17/Heisey_glass_%284220_Janice_vase%3B_Cobalt%29_%281932-1939%29.jpg/960px-Heisey_glass_%284220_Janice_vase%3B_Cobalt%29_%281932-1939%29.jpg","",2816,2549,"#1f3f66","#d48a4c","#c9d4de","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-197084143",5,"A green plant in a round glass vase sits on a book next to a coffee mug","Bhullargraphic",0,"File:A_green_plant_in_a_round_glass_vase_sits_on_a_book_next_to_a_coffee_mug.jpg","thumb/e/e8/A_green_plant_in_a_round_glass_vase_sits_on_a_book_next_to_a_coffee_mug.jpg/960px-A_green_plant_in_a_round_glass_vase_sits_on_a_book_next_to_a_coffee_mug.jpg","",5464,8192,"#362717","#634826","#8c5e38","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-153219552",5,"Heisey glass (310 Ring Band celery vase; Custard) (1900-?) 2","James St. John",0,"File:Heisey_glass_(310_Ring_Band_celery_vase;_Custard)_(1900-%3F)_2.jpg","thumb/2/26/Heisey_glass_%28310_Ring_Band_celery_vase%3B_Custard%29_%281900-%3F%29_2.jpg/960px-Heisey_glass_%28310_Ring_Band_celery_vase%3B_Custard%29_%281900-%3F%29_2.jpg","",2013,2787,"#291b0d","#797354","#aab2a7","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-115880264",5,"Stained Glass Design with Flowering Vase","Creator:E. E. Q.",0,"File:Stained_Glass_Design_with_Flowering_Vase_MET_DP879148.jpg","thumb/f/f0/Stained_Glass_Design_with_Flowering_Vase_MET_DP879148.jpg/960px-Stained_Glass_Design_with_Flowering_Vase_MET_DP879148.jpg","",1749,2314,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-148566387",5,"Tangerine vase by Whitefrairs Glass Works, V&A London","14GTR",0,"File:Tangerine_vase_by_Whitefrairs_Glass_Works,_V%26A_London.jpg","thumb/6/6f/Tangerine_vase_by_Whitefrairs_Glass_Works%2C_V%26A_London.jpg/960px-Tangerine_vase_by_Whitefrairs_Glass_Works%2C_V%26A_London.jpg","",2290,3293,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-1596051",5,"Carnival glass vase","Dave Pape",0,"File:Carnival_glass_vase.jpg","thumb/8/8b/Carnival_glass_vase.jpg/960px-Carnival_glass_vase.jpg","",1960,2696,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-62689864",5,"Vase by Emile Galle, 1899, glass - Hessisches Landesmuseum Darmstadt - Darmstadt, Germany - DSC00960","Daderot",0,"File:Vase_by_Emile_Galle,_1899,_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt,_Germany_-_DSC00960.jpg","thumb/2/2c/Vase_by_Emile_Galle%2C_1899%2C_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt%2C_Germany_-_DSC00960.jpg/960px-Vase_by_Emile_Galle%2C_1899%2C_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt%2C_Germany_-_DSC00960.jpg","",3249,5185,"#b16413","#653026","#9b380f","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-157632741",5,"Heisey glass (Whimsey bottle vase; Cobalt) (1932-1941)","James St. John",0,"File:Heisey_glass_(Whimsey_bottle_vase;_Cobalt)_(1932-1941).jpg","thumb/f/f8/Heisey_glass_%28Whimsey_bottle_vase%3B_Cobalt%29_%281932-1941%29.jpg/960px-Heisey_glass_%28Whimsey_bottle_vase%3B_Cobalt%29_%281932-1941%29.jpg","",1412,2360,"#2a527a","#182230","#c8d6e2","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-157632731",5,"Heisey glass (1421 Hi Lo vase; Cobalt) (1933-1937)","James St. John",0,"File:Heisey_glass_(1421_Hi_Lo_vase;_Cobalt)_(1933-1937).jpg","thumb/f/f3/Heisey_glass_%281421_Hi_Lo_vase%3B_Cobalt%29_%281933-1937%29.jpg/960px-Heisey_glass_%281421_Hi_Lo_vase%3B_Cobalt%29_%281933-1937%29.jpg","",1544,2454,"#2a527a","#182230","#c8d6e2","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-157633011",5,"Heisey glass (Experimental swirl vase; Tangerine) (1932-1935)","James St. John",0,"File:Heisey_glass_(Experimental_swirl_vase;_Tangerine)_(1932-1935).jpg","thumb/5/5d/Heisey_glass_%28Experimental_swirl_vase%3B_Tangerine%29_%281932-1935%29.jpg/960px-Heisey_glass_%28Experimental_swirl_vase%3B_Tangerine%29_%281932-1935%29.jpg","",2192,2649,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-153219645",5,"Heisey glass (1401 Empress 8\" flared vase; Sahara) (1930-1938)","James St. John",0,"File:Heisey_glass_(1401_Empress_8%22_flared_vase;_Sahara)_(1930-1938).jpg","thumb/7/7a/Heisey_glass_%281401_Empress_8%22_flared_vase%3B_Sahara%29_%281930-1938%29.jpg/960px-Heisey_glass_%281401_Empress_8%22_flared_vase%3B_Sahara%29_%281930-1938%29.jpg","",2145,2854,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-62687100",5,"Vase, Emile Galle, c. 1900, glass - Hessisches Landesmuseum Darmstadt - Darmstadt, Germany - DSC00918","Daderot",0,"File:Vase,_Emile_Galle,_c._1900,_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt,_Germany_-_DSC00918.jpg","thumb/3/37/Vase%2C_Emile_Galle%2C_c._1900%2C_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt%2C_Germany_-_DSC00918.jpg/960px-Vase%2C_Emile_Galle%2C_c._1900%2C_glass_-_Hessisches_Landesmuseum_Darmstadt_-_Darmstadt%2C_Germany_-_DSC00918.jpg","",3628,5332,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-129258168",5,"Braun Armbanduhr BN0281","Stefan Oemisch",0,"File:Braun_Armbanduhr_BN0281.jpg","thumb/e/e4/Braun_Armbanduhr_BN0281.jpg/960px-Braun_Armbanduhr_BN0281.jpg","",2003,2002,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-58714453",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_ADA4848.jpg","thumb/2/24/Vase_MET_ADA4848.jpg/960px-Vase_MET_ADA4848.jpg","2/24/Vase_MET_ADA4848.jpg",1004,1468,"#8e733d","#6b6455","#584026","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714461",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_34405.jpg","thumb/7/70/Vase_MET_34405.jpg/960px-Vase_MET_34405.jpg","",1600,2325,"#cbcbcb","#b0b0b0","#3c3c3c","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-53533269",5,"Braun KM 3 Küchenmaschine mit Rührschüssel -5435","Elke Wetzig",0,"File:Braun_KM_3_K%C3%BCchenmaschine_mit_R%C3%BChrsch%C3%BCssel_-5435.jpg","thumb/f/f0/Braun_KM_3_K%C3%BCchenmaschine_mit_R%C3%BChrsch%C3%BCssel_-5435.jpg/960px-Braun_KM_3_K%C3%BCchenmaschine_mit_R%C3%BChrsch%C3%BCssel_-5435.jpg","",3211,2141,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-4777254",5,"Braun-Sk61","Konrad Conrad",0,"File:Braun-Sk61.jpg","0/04/Braun-Sk61.jpg","0/04/Braun-Sk61.jpg",845,746,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-32442820",5,"Braun T1000CD Closeup","Nite_Owl",0,"File:Braun_T1000CD_Closeup.jpg","thumb/5/53/Braun_T1000CD_Closeup.jpg/960px-Braun_T1000CD_Closeup.jpg","",1600,1200,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-130036238",5,"Braun FP30 1973 (6099161640-crop)","Jennifer Balaco",0,"File:Braun_FP30_1973_(6099161640-crop).jpg","thumb/b/b8/Braun_FP30_1973_%286099161640-crop%29.jpg/960px-Braun_FP30_1973_%286099161640-crop%29.jpg","b/b8/Braun_FP30_1973_%286099161640-crop%29.jpg",995,733,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-89107165",5,"Aichi Prefectural Ceramic Museum 2018 (106)","Gryffindor",0,"File:Aichi_Prefectural_Ceramic_Museum_2018_(106).jpg","thumb/3/3e/Aichi_Prefectural_Ceramic_Museum_2018_%28106%29.jpg/960px-Aichi_Prefectural_Ceramic_Museum_2018_%28106%29.jpg","3/3e/Aichi_Prefectural_Ceramic_Museum_2018_%28106%29.jpg",1054,1054,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-67899472",5,"Braun-multipress hg","Hannes Grobe",0,"File:Braun-multipress_hg.jpg","thumb/c/cd/Braun-multipress_hg.jpg/960px-Braun-multipress_hg.jpg","",3686,4184,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-19685301",5,"Braun ABW30 (schwarz)","Phrontis",0,"File:Braun_ABW30_(schwarz).jpg","b/b7/Braun_ABW30_%28schwarz%29.jpg","b/b7/Braun_ABW30_%28schwarz%29.jpg",800,797,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-104112",5,"Braun HF 1","Oliver Kurmis",0,"File:Braun_HF_1.jpg","e/ee/Braun_HF_1.jpg","e/ee/Braun_HF_1.jpg",916,1200,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-57097153",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_DT190.jpg","thumb/d/df/Vase_MET_DT190.jpg/960px-Vase_MET_DT190.jpg","",2978,3722,"#6d6d59","#dddddd","#49493b","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-10630882",5,"Tea Bowl with \"Oil-Spot\" Decoration","Claire H.",0,"File:Tea_Bowl_with_%22Oil-Spot%22_Decoration.jpg","thumb/c/cf/Tea_Bowl_with_%22Oil-Spot%22_Decoration.jpg/960px-Tea_Bowl_with_%22Oil-Spot%22_Decoration.jpg","c/cf/Tea_Bowl_with_%22Oil-Spot%22_Decoration.jpg",1200,1600,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-42230387",5,"Raku ware tea bowl plum blossom Edo period","Gryffindor",0,"File:Raku_ware_tea_bowl_plum_blossom_Edo_period.JPG","thumb/a/ac/Raku_ware_tea_bowl_plum_blossom_Edo_period.JPG/960px-Raku_ware_tea_bowl_plum_blossom_Edo_period.JPG","",1836,1377,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-58714456",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_34607.jpg","thumb/c/c0/Vase_MET_34607.jpg/960px-Vase_MET_34607.jpg","",1705,2340,"#262626","#c5c5c5","#696969","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-16260330",5,"Braun T 52 radio","Kaldari",0,"File:Braun_T_52_radio.jpg","thumb/4/45/Braun_T_52_radio.jpg/960px-Braun_T_52_radio.jpg","",1500,1000,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893053",5,"Cassette recorder, Dieter Rams","Jennifer Balaco",0,"File:Cassette_recorder,_Dieter_Rams_(6098613465).jpg","thumb/8/84/Cassette_recorder%2C_Dieter_Rams_%286098613465%29.jpg/960px-Cassette_recorder%2C_Dieter_Rams_%286098613465%29.jpg","8/84/Cassette_recorder%2C_Dieter_Rams_%286098613465%29.jpg",1280,960,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893052",5,"Turntable, Dieter Rams","Jennifer Balaco",0,"File:Turntable,_Dieter_Rams_(6099161448).jpg","thumb/7/79/Turntable%2C_Dieter_Rams_%286099161448%29.jpg/960px-Turntable%2C_Dieter_Rams_%286099161448%29.jpg","7/79/Turntable%2C_Dieter_Rams_%286099161448%29.jpg",1280,960,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893026",5,"Braun portable radios and turntable at the SFMOMA","Jennifer Balaco",0,"File:Braun_portable_radios_and_turntable_at_the_SFMOMA_(6098612783).jpg","a/a5/Braun_portable_radios_and_turntable_at_the_SFMOMA_%286098612783%29.jpg","a/a5/Braun_portable_radios_and_turntable_at_the_SFMOMA_%286098612783%29.jpg",960,1280,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893045",5,"Lights, camera","Jennifer Balaco",0,"File:Lights,_camera_(6098613321).jpg","thumb/0/09/Lights%2C_camera_%286098613321%29.jpg/960px-Lights%2C_camera_%286098613321%29.jpg","0/09/Lights%2C_camera_%286098613321%29.jpg",1280,960,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893032",5,"Braun TG 1000 tape recorder at the SFMOMA","Jennifer Balaco",0,"File:Braun_TG_1000_tape_recorder_at_the_SFMOMA_(6099160894).jpg","thumb/d/d6/Braun_TG_1000_tape_recorder_at_the_SFMOMA_%286099160894%29.jpg/960px-Braun_TG_1000_tape_recorder_at_the_SFMOMA_%286099160894%29.jpg","d/d6/Braun_TG_1000_tape_recorder_at_the_SFMOMA_%286099160894%29.jpg",1280,960,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-27254906",5,"Tea Bowl and Saucer LACMA M.81.257.8a-b","Wikimedia Commons",0,"File:Tea_Bowl_and_Saucer_LACMA_M.81.257.8a-b.jpg","thumb/3/3b/Tea_Bowl_and_Saucer_LACMA_M.81.257.8a-b.jpg/960px-Tea_Bowl_and_Saucer_LACMA_M.81.257.8a-b.jpg","",2100,1280,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-58714576",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_ADA2821.jpg","thumb/0/09/Vase_MET_ADA2821.jpg/960px-Vase_MET_ADA2821.jpg","",1912,2445,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714705",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_DP131460.jpg","thumb/e/e1/Vase_MET_DP131460.jpg/960px-Vase_MET_DP131460.jpg","",3791,3792,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714712",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_DP116225.jpg","thumb/5/52/Vase_MET_DP116225.jpg/960px-Vase_MET_DP116225.jpg","",3760,3984,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714371",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_DT219283.jpg","thumb/e/e2/Vase_MET_DT219283.jpg/960px-Vase_MET_DT219283.jpg","",2978,3722,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714474",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_ADA2814.jpg","thumb/a/a3/Vase_MET_ADA2814.jpg/960px-Vase_MET_ADA2814.jpg","",1937,2445,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714394",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_ADA2803.jpg","thumb/e/e1/Vase_MET_ADA2803.jpg/960px-Vase_MET_ADA2803.jpg","",1937,2431,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714452",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_ADA2801.jpg","thumb/d/df/Vase_MET_ADA2801.jpg/960px-Vase_MET_ADA2801.jpg","",1937,2445,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714594",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_DP207899.jpg","thumb/b/b8/Vase_MET_DP207899.jpg/960px-Vase_MET_DP207899.jpg","",2882,3842,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58665222",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_ADA4845.jpg","thumb/f/f1/Vase_MET_ADA4845.jpg/960px-Vase_MET_ADA4845.jpg","",1492,1004,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58741714",5,"Vase","Louis Comfort Tiffany / Tiffany Studios / Tiffany Studios",0,"File:Vase_MET_ADA3340.jpg","thumb/0/0e/Vase_MET_ADA3340.jpg/960px-Vase_MET_ADA3340.jpg","",1840,2332,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714376",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_ADA2805.jpg","thumb/3/34/Vase_MET_ADA2805.jpg/960px-Vase_MET_ADA2805.jpg","",1937,2445,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-57097529",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_DT4507.jpg","thumb/7/70/Vase_MET_DT4507.jpg/960px-Vase_MET_DT4507.jpg","",2978,3722,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714603",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_DP116224.jpg","thumb/d/d5/Vase_MET_DP116224.jpg/960px-Vase_MET_DP116224.jpg","",3961,4000,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-58714592",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_ADA4861.jpg","thumb/7/78/Vase_MET_ADA4861.jpg/960px-Vase_MET_ADA4861.jpg","7/78/Vase_MET_ADA4861.jpg",996,1396,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-65491953",5,"Plate (AM 1995.65.3-1)","Arthur J Wilkinson (Ltd); Clarice Cliff; Laura Knight",0,"File:Plate_(AM_1995.65.3-1).jpg","thumb/3/31/Plate_%28AM_1995.65.3-1%29.jpg/960px-Plate_%28AM_1995.65.3-1%29.jpg","",1876,1812,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-1371159",5,"Reinhold-weiss2","No machine-readable author provided. Christos Vittoratos assumed (based on copyr",0,"File:Reinhold-weiss2.JPG","thumb/9/98/Reinhold-weiss2.JPG/960px-Reinhold-weiss2.JPG","",2592,1944,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-28598842",5,"Electropolis Mulhouse 229","Arnaud 25",0,"File:Electropolis_Mulhouse_229.JPG","thumb/9/90/Electropolis_Mulhouse_229.JPG/960px-Electropolis_Mulhouse_229.JPG","",1600,1200,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-65491978",5,"Plate (AM 1995.65.3-4)","Arthur J Wilkinson (Ltd); Clarice Cliff; Laura Knight",0,"File:Plate_(AM_1995.65.3-4).jpg","thumb/f/f4/Plate_%28AM_1995.65.3-4%29.jpg/960px-Plate_%28AM_1995.65.3-4%29.jpg","",2592,1944,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,tea"],
  ["disc-wm-58714490",5,"Vase","Louis Comfort Tiffany / Tiffany Studios",0,"File:Vase_MET_ADA2817.jpg","thumb/0/0e/Vase_MET_ADA2817.jpg/960px-Vase_MET_ADA2817.jpg","",1508,2445,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,glass"],
  ["disc-wm-81893029",5,"Coffee grinder or phone booth","Jennifer Balaco",0,"File:Coffee_grinder_or_phone_booth_(6098612901).jpg","6/6e/Coffee_grinder_or_phone_booth_%286098612901%29.jpg","6/6e/Coffee_grinder_or_phone_booth_%286098612901%29.jpg",960,1280,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893049",5,"Station finder","Jennifer Balaco",0,"File:Station_finder_(6098613375).jpg","thumb/b/ba/Station_finder_%286098613375%29.jpg/960px-Station_finder_%286098613375%29.jpg","b/ba/Station_finder_%286098613375%29.jpg",1280,960,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893060",5,"One step forward","Jennifer Balaco",0,"File:One_step_forward_(6099161622).jpg","0/04/One_step_forward_%286099161622%29.jpg","0/04/One_step_forward_%286099161622%29.jpg",960,1280,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893036",5,"Beautiful beaters","Jennifer Balaco",0,"File:Beautiful_beaters_(6098613233).jpg","b/b6/Beautiful_beaters_%286098613233%29.jpg","b/b6/Beautiful_beaters_%286098613233%29.jpg",960,1280,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893025",5,"Design innovation","Jennifer Balaco",0,"File:Design_innovation_(6099160776).jpg","thumb/2/25/Design_innovation_%286099160776%29.jpg/960px-Design_innovation_%286099160776%29.jpg","2/25/Design_innovation_%286099160776%29.jpg",1280,960,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893054",5,"Coffee grinders","Jennifer Balaco",0,"File:Coffee_grinders_(6098613485).jpg","f/f5/Coffee_grinders_%286098613485%29.jpg","f/f5/Coffee_grinders_%286098613485%29.jpg",960,1280,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893038",5,"Incognito hair drying","Jennifer Balaco",0,"File:Incognito_hair_drying_(6098613193).jpg","thumb/a/a5/Incognito_hair_drying_%286098613193%29.jpg/960px-Incognito_hair_drying_%286098613193%29.jpg","a/a5/Incognito_hair_drying_%286098613193%29.jpg",1280,960,"#7d7a74","#2a2927","#dfdcd4","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893062",5,"Capturing moments","Jennifer Balaco",0,"File:Capturing_moments_(6099161666).jpg","thumb/b/be/Capturing_moments_%286099161666%29.jpg/960px-Capturing_moments_%286099161666%29.jpg","b/be/Capturing_moments_%286099161666%29.jpg",1200,900,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893047",5,"Making coffee","Jennifer Balaco",0,"File:Making_coffee_(6098613359).jpg","d/d1/Making_coffee_%286098613359%29.jpg","d/d1/Making_coffee_%286098613359%29.jpg",960,1280,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893042",5,"Juice, please","Jennifer Balaco",0,"File:Juice,_please_(6099161276).jpg","thumb/9/95/Juice%2C_please_%286099161276%29.jpg/960px-Juice%2C_please_%286099161276%29.jpg","9/95/Juice%2C_please_%286099161276%29.jpg",1280,960,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893046",5,"Grinding","Jennifer Balaco",0,"File:Grinding_(6098613337).jpg","5/51/Grinding_%286098613337%29.jpg","5/51/Grinding_%286098613337%29.jpg",960,1280,"#b57c4a","#342a22","#e4d9c8","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-81893023",5,"Projector","Jennifer Balaco",0,"File:Projector_(6098612817).jpg","thumb/e/e7/Projector_%286098612817%29.jpg/960px-Projector_%286098612817%29.jpg","e/e7/Projector_%286098612817%29.jpg",1280,960,"#9c5036","#2c5f5a","#d9cec0","objects,image,ceramic,industrial,vessel,braun"],
  ["disc-wm-168353142",6,"Fog filled Forest","Adesolive",0,"File:Fog_filled_Forest.jpg","thumb/4/43/Fog_filled_Forest.jpg/960px-Fog_filled_Forest.jpg","",5208,3476,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-157364238",6,"A sand dune in the Maranjab Desert, located in the middle of the Kavir National Park IRAN 04","Mostafameraji",0,"File:A_sand_dune_in_the_Maranjab_Desert,_located_in_the_middle_of_the_Kavir_National_Park_IRAN_04.jpg","thumb/1/18/A_sand_dune_in_the_Maranjab_Desert%2C_located_in_the_middle_of_the_Kavir_National_Park_IRAN_04.jpg/960px-A_sand_dune_in_the_Maranjab_Desert%2C_located_in_the_middle_of_the_Kavir_National_Park_IRAN_04.jpg","",6960,4640,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-145722477",6,"Mist over Reykjanestá","Simaron",0,"File:Mist_over_Reykjanest%C3%A1.jpg","thumb/9/94/Mist_over_Reykjanest%C3%A1.jpg/960px-Mist_over_Reykjanest%C3%A1.jpg","",5267,3944,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,iceland"],
  ["disc-wm-58725416",6,"7 Springs Resort alpine slide - panoramio","Ron Shawley",0,"File:7_Springs_Resort_alpine_slide_-_panoramio.jpg","thumb/5/57/7_Springs_Resort_alpine_slide_-_panoramio.jpg/960px-7_Springs_Resort_alpine_slide_-_panoramio.jpg","",3456,2304,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-81384106",6,"Lone tree in front of Dune 45 Sossusvlei Namibia","Axel Tschentscher",0,"File:Lone_tree_in_front_of_Dune_45_Sossusvlei_Namibia.jpg","thumb/9/97/Lone_tree_in_front_of_Dune_45_Sossusvlei_Namibia.jpg/960px-Lone_tree_in_front_of_Dune_45_Sossusvlei_Namibia.jpg","",5013,3342,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-181736488",6,"Creeping Clouds Behind Alpine Hut - Trentino-Alto Adige","Eric Kilby",0,"File:Creeping_Clouds_Behind_Alpine_Hut_-_Trentino-Alto_Adige.jpg","thumb/9/9c/Creeping_Clouds_Behind_Alpine_Hut_-_Trentino-Alto_Adige.jpg/960px-Creeping_Clouds_Behind_Alpine_Hut_-_Trentino-Alto_Adige.jpg","",5314,3540,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-107571963",6,"Sand dunes, Libyan Desert, Dakhla Oasis, Egypt","Vyacheslav Argenberg",0,"File:Sand_dunes,_Libyan_Desert,_Dakhla_Oasis,_Egypt.jpg","thumb/a/aa/Sand_dunes%2C_Libyan_Desert%2C_Dakhla_Oasis%2C_Egypt.jpg/960px-Sand_dunes%2C_Libyan_Desert%2C_Dakhla_Oasis%2C_Egypt.jpg","",3072,2048,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-164989354",6,"East Coastal Cliffs - Iceland","Eric Kilby",0,"File:East_Coastal_Cliffs_-_Iceland.jpg","thumb/3/3a/East_Coastal_Cliffs_-_Iceland.jpg/960px-East_Coastal_Cliffs_-_Iceland.jpg","",7645,5097,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,iceland"],
  ["disc-wm-71295851",6,"Foggy Forest","Phos4",0,"File:Foggy_Forest_(256920249).jpeg","thumb/0/00/Foggy_Forest_%28256920249%29.jpeg/960px-Foggy_Forest_%28256920249%29.jpeg","",2048,1544,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-86543179",6,"Dune Shadows","John Fowler from Placitas, NM, USA",0,"File:Dune_Shadows_(33228912228).jpg","thumb/a/a3/Dune_Shadows_%2833228912228%29.jpg/960px-Dune_Shadows_%2833228912228%29.jpg","",6896,4597,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-161427481",6,"Snow Patches on the Dunes","Great Sand Dunes National Park and Preserve",0,"File:Snow_Patches_on_the_Dunes_(53407487345).jpg","thumb/6/63/Snow_Patches_on_the_Dunes_%2853407487345%29.jpg/960px-Snow_Patches_on_the_Dunes_%2853407487345%29.jpg","",6000,4000,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-110705845",6,"Dune Shadow Patterns","Great Sand Dunes National Park and Preserve",0,"File:Dune_Shadow_Patterns_(51102285395).jpg","thumb/a/a9/Dune_Shadow_Patterns_%2851102285395%29.jpg/960px-Dune_Shadow_Patterns_%2851102285395%29.jpg","",6000,4000,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-160699344",6,"A park ranger patrolling the alpine","GlacierNPS",0,"File:A_park_ranger_patrolling_the_alpine_(48490285662).jpg","thumb/9/9a/A_park_ranger_patrolling_the_alpine_%2848490285662%29.jpg/960px-A_park_ranger_patrolling_the_alpine_%2848490285662%29.jpg","",4160,6240,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-110708255",6,"Dune Ridge","Great Sand Dunes National Park and Preserve",0,"File:Dune_Ridge_(29749190042).jpg","thumb/c/c1/Dune_Ridge_%2829749190042%29.jpg/960px-Dune_Ridge_%2829749190042%29.jpg","",4608,3456,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-137789969",6,"Iceberg mist","Akigka",0,"File:Iceberg_mist.jpg","thumb/d/dc/Iceberg_mist.jpg/960px-Iceberg_mist.jpg","",1665,1000,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,iceland"],
  ["disc-wm-92000330",6,"Sand dune shadows","Xrzt",0,"File:Sand_dune_shadows.jpg","thumb/f/fe/Sand_dune_shadows.jpg/960px-Sand_dune_shadows.jpg","",4928,2772,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-146704509",6,"Rhein Valley under a Sea of Fog","Christoph Strässler",0,"File:Rhein_Valley_under_a_Sea_of_Fog.jpg","thumb/8/8c/Rhein_Valley_under_a_Sea_of_Fog.jpg/960px-Rhein_Valley_under_a_Sea_of_Fog.jpg","",6000,3375,"#2a527a","#182230","#c8d6e2","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-133438346",6,"DESERT MINIMALISM","Hesham Farouk Ragab",0,"File:DESERT_MINIMALISM.jpg","thumb/d/dc/DESERT_MINIMALISM.jpg/960px-DESERT_MINIMALISM.jpg","",6000,3375,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,desert"],
  ["disc-wm-71345290",6,"Carbonate Mountain At Great Sand Dunes Nat L Park","Eric Johnson",0,"File:Carbonate_Mountain_At_Great_Sand_Dunes_Nat_L_Park_(237647347).jpeg","thumb/e/e3/Carbonate_Mountain_At_Great_Sand_Dunes_Nat_L_Park_%28237647347%29.jpeg/960px-Carbonate_Mountain_At_Great_Sand_Dunes_Nat_L_Park_%28237647347%29.jpeg","",2048,1024,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-51330820",6,"Gold Cottonwoods, Dune Shadows, and Cleveland Peak","Great Sand Dunes National Park and Preserve",0,"File:Gold_Cottonwoods,_Dune_Shadows,_and_Cleveland_Peak_(22549599035).jpg","thumb/6/61/Gold_Cottonwoods%2C_Dune_Shadows%2C_and_Cleveland_Peak_%2822549599035%29.jpg/960px-Gold_Cottonwoods%2C_Dune_Shadows%2C_and_Cleveland_Peak_%2822549599035%29.jpg","",4608,2940,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-43016509",6,"Flora Parisiensis (Plate 41)","Bulliard, Pierre",0,"File:Flora_Parisiensis_(Plate_41)_(6056024026).jpg","thumb/f/f1/Flora_Parisiensis_%28Plate_41%29_%286056024026%29.jpg/960px-Flora_Parisiensis_%28Plate_41%29_%286056024026%29.jpg","",1597,2979,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-73691554",6,"Skis On Mountain Top","Nigel Miller",0,"File:Skis_On_Mountain_Top_(153580185).jpeg","thumb/3/3d/Skis_On_Mountain_Top_%28153580185%29.jpeg/960px-Skis_On_Mountain_Top_%28153580185%29.jpeg","",2048,1158,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-196329355",6,"Aerosols Across Italy (MODIS 2025-10-09)","MODIS Land Rapid Response Team, NASA GSFC",0,"File:Aerosols_Across_Italy_(MODIS_2025-10-09).jpg","thumb/2/23/Aerosols_Across_Italy_%28MODIS_2025-10-09%29.jpg/960px-Aerosols_Across_Italy_%28MODIS_2025-10-09%29.jpg","",2971,2486,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-17101535",6,"Hochnebel 0819h","Mukitil",0,"File:Hochnebel_0819h.jpg","thumb/2/21/Hochnebel_0819h.jpg/960px-Hochnebel_0819h.jpg","",3072,2048,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-94658963",6,"Dornbirn-Karren-clouds-Breiterberg-04ASD","Asurnipal",0,"File:Dornbirn-Karren-clouds-Breiterberg-04ASD.jpg","thumb/b/b2/Dornbirn-Karren-clouds-Breiterberg-04ASD.jpg/960px-Dornbirn-Karren-clouds-Breiterberg-04ASD.jpg","",3429,2856,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-17101536",6,"Hochnebel 0921h","Mukitil",0,"File:Hochnebel_0921h.jpg","thumb/3/3a/Hochnebel_0921h.jpg/960px-Hochnebel_0921h.jpg","",3072,2048,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-93362135",6,"Schieferstein Sunrise - Flickr - Theo Crazzolara","Theo Crazzolara",0,"File:Schieferstein_Sunrise_-_Flickr_-_Theo_Crazzolara.jpg","thumb/6/63/Schieferstein_Sunrise_-_Flickr_-_Theo_Crazzolara.jpg/960px-Schieferstein_Sunrise_-_Flickr_-_Theo_Crazzolara.jpg","",6000,4000,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-20031684",6,"Waves sand shadows","Efotosadis",0,"File:Waves_sand_shadows.JPG","thumb/d/d5/Waves_sand_shadows.JPG/960px-Waves_sand_shadows.JPG","",1417,943,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-73482767",6,"Botany of Antarctica-PL020-0045","Walter Hood Fitch",0,"File:Botany_of_Antarctica-PL020-0045.jpg","thumb/f/f3/Botany_of_Antarctica-PL020-0045.jpg/960px-Botany_of_Antarctica-PL020-0045.jpg","",2700,3675,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-2207219",6,"Oberfallenberg 11","böhringer friedrich",0,"File:Oberfallenberg_11.jpg","thumb/4/45/Oberfallenberg_11.jpg/960px-Oberfallenberg_11.jpg","",3008,2000,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-203775426",6,"Shadowed sand dunes in the evening, Morocco, 2017","Middle East Minorities",0,"File:Shadowed_sand_dunes_in_the_evening,_Morocco,_2017.jpg","thumb/c/c6/Shadowed_sand_dunes_in_the_evening%2C_Morocco%2C_2017.jpg/960px-Shadowed_sand_dunes_in_the_evening%2C_Morocco%2C_2017.jpg","",4193,3145,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-86236108",6,"Glecksteinhütte front 20200121","Daniel Kraft",0,"File:Glecksteinh%C3%BCtte_front_20200121.jpg","thumb/b/be/Glecksteinh%C3%BCtte_front_20200121.jpg/960px-Glecksteinh%C3%BCtte_front_20200121.jpg","",2961,4261,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-73482768",6,"Leptinella plumosa-Botany of Antarctica-PL020-0045","Walter Hood Fitch",0,"File:Leptinella_plumosa-Botany_of_Antarctica-PL020-0045.jpg","thumb/a/a7/Leptinella_plumosa-Botany_of_Antarctica-PL020-0045.jpg/960px-Leptinella_plumosa-Botany_of_Antarctica-PL020-0045.jpg","",2378,2788,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-2310146",6,"Oberfallenberg 11a","böhringer friedrich",0,"File:Oberfallenberg_11a.JPG","thumb/a/a4/Oberfallenberg_11a.JPG/960px-Oberfallenberg_11a.JPG","",2825,1956,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-94658961",6,"Dornbirn-Karren-clouds-01ASD","Asurnipal",0,"File:Dornbirn-Karren-clouds-01ASD.jpg","thumb/2/2d/Dornbirn-Karren-clouds-01ASD.jpg/960px-Dornbirn-Karren-clouds-01ASD.jpg","",4032,3024,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-55160254",6,"PIA12289 - The Changing Dunes of Wirtz Crater","NASA/JPL-Caltech/Univ. of Arizona",0,"File:PIA12289_-_The_Changing_Dunes_of_Wirtz_Crater.jpg","thumb/b/bb/PIA12289_-_The_Changing_Dunes_of_Wirtz_Crater.jpg/960px-PIA12289_-_The_Changing_Dunes_of_Wirtz_Crater.jpg","",4500,3000,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-32114576",6,"Death Valley sand dunes","Speednat",0,"File:Death_Valley_sand_dunes.JPG","thumb/1/18/Death_Valley_sand_dunes.JPG/960px-Death_Valley_sand_dunes.JPG","",4608,3072,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-43805390",6,"Bergtocht van Vens naar Bettex in Valle d'Aosta (Italië). Bomen en alpenflora langs bergpad in dichte mist 01","Dominicus Johannes Bergsma",0,"File:Bergtocht_van_Vens_naar_Bettex_in_Valle_d%27Aosta_(Itali%C3%AB)._Bomen_en_alpenflora_langs_bergpad_in_dichte_mist_01.jpg","thumb/2/2e/Bergtocht_van_Vens_naar_Bettex_in_Valle_d%27Aosta_%28Itali%C3%AB%29._Bomen_en_alpenflora_langs_bergpad_in_dichte_mist_01.jpg/960px-Bergtocht_van_Vens_naar_Bettex_in_Valle_d%27Aosta_%28Itali%C3%AB%29._Bomen_en_alpenflora_langs_bergpad_in_dichte_mist_01.jpg","",5184,2740,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-194131267",6,"Eupomatia laurina. (IA dr eupomatia-laurina-10745037)","Flinders, Matthew, 1774-1814 Bauer, Ferdinand, 1760-1826",0,"File:Eupomatia_laurina._(IA_dr_eupomatia-laurina-10745037).jpg","thumb/d/df/Eupomatia_laurina._%28IA_dr_eupomatia-laurina-10745037%29.jpg/960px-Eupomatia_laurina._%28IA_dr_eupomatia-laurina-10745037%29.jpg","",12192,17388,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-110707426",6,"Frost on Cottonwood Trees","Great Sand Dunes National Park and Preserve",0,"File:Frost_on_Cottonwood_Trees_(46952392721).jpg","thumb/9/93/Frost_on_Cottonwood_Trees_%2846952392721%29.jpg/960px-Frost_on_Cottonwood_Trees_%2846952392721%29.jpg","",4608,3456,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-51330690",6,"Sun and Shadow Patterns on Dunes","Great Sand Dunes National Park and Preserve",0,"File:Sun_and_Shadow_Patterns_on_Dunes_(28471118064).jpg","thumb/7/74/Sun_and_Shadow_Patterns_on_Dunes_%2828471118064%29.jpg/960px-Sun_and_Shadow_Patterns_on_Dunes_%2828471118064%29.jpg","",3872,2592,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-130784846",6,"Oregon Sand Dunes","Sheila Sund from Salem, United States",0,"File:Oregon_Sand_Dunes_(8268534836).jpg","thumb/d/d5/Oregon_Sand_Dunes_%288268534836%29.jpg/960px-Oregon_Sand_Dunes_%288268534836%29.jpg","",2048,1536,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-42090462",6,"Uncompahgre Wilderness","Bureau of Land Management",0,"File:Uncompahgre_Wilderness_(9503460696).jpg","thumb/b/bf/Uncompahgre_Wilderness_%289503460696%29.jpg/960px-Uncompahgre_Wilderness_%289503460696%29.jpg","",5616,3744,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-71849696",6,"Soda Springs","Nick Beel",0,"File:Soda_Springs_(185532947).jpeg","thumb/e/e3/Soda_Springs_%28185532947%29.jpeg/960px-Soda_Springs_%28185532947%29.jpeg","",1365,2048,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-40574169",6,"Sand dunes in Great Sand Dunes National Park","Zach Dischner",0,"File:Sand_dunes_in_Great_Sand_Dunes_National_Park_(5806631118).jpg","thumb/d/db/Sand_dunes_in_Great_Sand_Dunes_National_Park_%285806631118%29.jpg/960px-Sand_dunes_in_Great_Sand_Dunes_National_Park_%285806631118%29.jpg","",5175,3434,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-130189087",6,"Snowy Dunes and Mount Herard","Great Sand Dunes National Park and Preserve",0,"File:Snowy_Dunes_and_Mount_Herard_(52745765012).jpg","thumb/e/e3/Snowy_Dunes_and_Mount_Herard_%2852745765012%29.jpg/960px-Snowy_Dunes_and_Mount_Herard_%2852745765012%29.jpg","",6000,4000,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-194131264",6,"Eudesmia tetragona. (IA dr eudesmia-tetragona-10745038)","Flinders, Matthew, 1774-1814 Bauer, Ferdinand, 1760-1826",0,"File:Eudesmia_tetragona._(IA_dr_eudesmia-tetragona-10745038).jpg","thumb/8/83/Eudesmia_tetragona._%28IA_dr_eudesmia-tetragona-10745038%29.jpg/960px-Eudesmia_tetragona._%28IA_dr_eudesmia-tetragona-10745038%29.jpg","",12180,17384,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-70818949",6,"Linear Sand Dunes, Mauritania","NASA Hubble Space Telescope",0,"File:Linear_Sand_Dunes,_Mauritania_(27946233661).jpg","thumb/1/1a/Linear_Sand_Dunes%2C_Mauritania_%2827946233661%29.jpg/960px-Linear_Sand_Dunes%2C_Mauritania_%2827946233661%29.jpg","",5641,4513,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-45245513",6,"Evening Light on the Dunes","Western Arctic National Parklands",0,"File:Evening_Light_on_the_Dunes_(8451817309).jpg","thumb/5/56/Evening_Light_on_the_Dunes_%288451817309%29.jpg/960px-Evening_Light_on_the_Dunes_%288451817309%29.jpg","",3264,2448,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-194064998",6,"Calectasia cyanea. (IA dr calectasia-cyanea-10745044)","Flinders, Matthew, 1774-1814 Bauer, Ferdinand, 1760-1826",0,"File:Calectasia_cyanea._(IA_dr_calectasia-cyanea-10745044).jpg","thumb/4/47/Calectasia_cyanea._%28IA_dr_calectasia-cyanea-10745044%29.jpg/960px-Calectasia_cyanea._%28IA_dr_calectasia-cyanea-10745044%29.jpg","",12116,17376,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-71442680",6,"Still Waters","Aleksei Ivanov",0,"File:Still_Waters_(229079191).jpeg","e/eb/Still_Waters_%28229079191%29.jpeg","e/eb/Still_Waters_%28229079191%29.jpeg",853,1280,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-116386861",6,"Erosion-0885, Tralee Bay, Co. Kerry, Ireland","Maoileann",0,"File:Erosion-0885,_Tralee_Bay,_Co._Kerry,_Ireland.jpg","thumb/e/e3/Erosion-0885%2C_Tralee_Bay%2C_Co._Kerry%2C_Ireland.jpg/960px-Erosion-0885%2C_Tralee_Bay%2C_Co._Kerry%2C_Ireland.jpg","",1920,1080,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-62382916",6,"Mellau Wildgunten Alpe 1610m 089","Jacquesverlaeken",0,"File:Mellau_Wildgunten_Alpe_1610m_089.jpg","thumb/7/79/Mellau_Wildgunten_Alpe_1610m_089.jpg/960px-Mellau_Wildgunten_Alpe_1610m_089.jpg","",2048,1110,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-172286768",6,"Dornbirn First Mörzelspitze","Herbert Heim",0,"File:Dornbirn_First_M%C3%B6rzelspitze.jpg","thumb/1/1c/Dornbirn_First_M%C3%B6rzelspitze.jpg/960px-Dornbirn_First_M%C3%B6rzelspitze.jpg","",5000,2976,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-116298317",6,"Sand Road-0860, Dingle Peninsula, Co. Kerry, Ireland","Maoileann",0,"File:Sand_Road-0860,_Dingle_Peninsula,_Co._Kerry,_Ireland.jpg","thumb/a/a2/Sand_Road-0860%2C_Dingle_Peninsula%2C_Co._Kerry%2C_Ireland.jpg/960px-Sand_Road-0860%2C_Dingle_Peninsula%2C_Co._Kerry%2C_Ireland.jpg","",1920,1080,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-115499564",6,"Blowing Sand-3582, Tralee Bay, Co. Kerry, Ireland","Maoileann",0,"File:Blowing_Sand-3582,_Tralee_Bay,_Co._Kerry,_Ireland.jpg","thumb/f/f5/Blowing_Sand-3582%2C_Tralee_Bay%2C_Co._Kerry%2C_Ireland.jpg/960px-Blowing_Sand-3582%2C_Tralee_Bay%2C_Co._Kerry%2C_Ireland.jpg","",1920,1080,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-5634233",6,"Gapfohlalpen mit Alviergruppe","böhringer friedrich",0,"File:Gapfohlalpen_mit_Alviergruppe.JPG","thumb/8/8a/Gapfohlalpen_mit_Alviergruppe.JPG/960px-Gapfohlalpen_mit_Alviergruppe.JPG","",4214,2607,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-43720648",6,"Bergtocht van Vens naar de Pointe Oilletta in Valle d'Aosta (Italië). Zaaddozen van alpenflora langs bergpad i","Dominicus Johannes Bergsma",0,"File:Bergtocht_van_Vens_naar_de_Pointe_Oilletta_in_Valle_d%27Aosta_(Itali%C3%AB)._Zaaddozen_van_alpenflora_langs_bergpad_in_dichte_mist_05.jpg","thumb/9/93/Bergtocht_van_Vens_naar_de_Pointe_Oilletta_in_Valle_d%27Aosta_%28Itali%C3%AB%29._Zaaddozen_van_alpenflora_langs_bergpad_in_dichte_mist_05.jpg/960px-Bergtocht_van_Vens_naar_de_Pointe_Oilletta_in_Valle_d%27Aosta_%28Itali%C3%AB%29._Zaaddozen_van_alpenflora_langs_bergpad_in_dichte_mist_05.jpg","",2493,3456,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-110921987",6,"Misty mountains by Rifugio Cava Buscada - Erto e Casso, Pordenone, Friuli-Venezia Giulia, Italy - 2021-09-27","Mænsard vokser",0,"File:Misty_mountains_by_Rifugio_Cava_Buscada_-_Erto_e_Casso,_Pordenone,_Friuli-Venezia_Giulia,_Italy_-_2021-09-27.jpg","thumb/c/c0/Misty_mountains_by_Rifugio_Cava_Buscada_-_Erto_e_Casso%2C_Pordenone%2C_Friuli-Venezia_Giulia%2C_Italy_-_2021-09-27.jpg/960px-Misty_mountains_by_Rifugio_Cava_Buscada_-_Erto_e_Casso%2C_Pordenone%2C_Friuli-Venezia_Giulia%2C_Italy_-_2021-09-27.jpg","",3976,2982,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-84913540",6,"Wilsons Promontory National Park (AU), Big Drift -- 2019 -- 1683","Dietmar Rabich",0,"File:Wilsons_Promontory_National_Park_(AU),_Big_Drift_--_2019_--_1683.jpg","thumb/2/23/Wilsons_Promontory_National_Park_%28AU%29%2C_Big_Drift_--_2019_--_1683.jpg/960px-Wilsons_Promontory_National_Park_%28AU%29%2C_Big_Drift_--_2019_--_1683.jpg","",6720,4480,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-110921986",6,"Rifugio Cava Buscada terrazza - Erto e Casso, Pordenone, Friuli-Venezia Giulia, Italy - 2021-09-27","Mænsard vokser",0,"File:Rifugio_Cava_Buscada_terrazza_-_Erto_e_Casso,_Pordenone,_Friuli-Venezia_Giulia,_Italy_-_2021-09-27.jpg","thumb/9/9e/Rifugio_Cava_Buscada_terrazza_-_Erto_e_Casso%2C_Pordenone%2C_Friuli-Venezia_Giulia%2C_Italy_-_2021-09-27.jpg/960px-Rifugio_Cava_Buscada_terrazza_-_Erto_e_Casso%2C_Pordenone%2C_Friuli-Venezia_Giulia%2C_Italy_-_2021-09-27.jpg","",3579,2386,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-51330837",6,"Shadow Patterns, Gold Dunes","Great Sand Dunes National Park and Preserve",0,"File:Shadow_Patterns,_Gold_Dunes_(21092019348).jpg","thumb/7/7e/Shadow_Patterns%2C_Gold_Dunes_%2821092019348%29.jpg/960px-Shadow_Patterns%2C_Gold_Dunes_%2821092019348%29.jpg","",3872,2423,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-194134750",6,"Flindersia australis. (IA dr flindersia-australis-10745036)","Flinders, Matthew, 1774-1814 Bauer, Ferdinand, 1760-1826",0,"File:Flindersia_australis._(IA_dr_flindersia-australis-10745036).jpg","thumb/b/b3/Flindersia_australis._%28IA_dr_flindersia-australis-10745036%29.jpg/960px-Flindersia_australis._%28IA_dr_flindersia-australis-10745036%29.jpg","",12404,17316,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-194141173",6,"Franklandia fucifolia. (IA dr franklandia-fucifolia-10745041)","Flinders, Matthew, 1774-1814 Bauer, Ferdinand, 1760-1826",0,"File:Franklandia_fucifolia._(IA_dr_franklandia-fucifolia-10745041).jpg","thumb/e/ec/Franklandia_fucifolia._%28IA_dr_franklandia-fucifolia-10745041%29.jpg/960px-Franklandia_fucifolia._%28IA_dr_franklandia-fucifolia-10745041%29.jpg","",12118,17404,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-194122746",6,"Dasypogon bromeliifolius. (IA dr dasypogon-bromeliifolius-10745043)","Flinders, Matthew, 1774-1814 Bauer, Ferdinand, 1760-1826",0,"File:Dasypogon_bromeliifolius._(IA_dr_dasypogon-bromeliifolius-10745043).jpg","thumb/6/66/Dasypogon_bromeliifolius._%28IA_dr_dasypogon-bromeliifolius-10745043%29.jpg/960px-Dasypogon_bromeliifolius._%28IA_dr_dasypogon-bromeliifolius-10745043%29.jpg","",12004,17394,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-194078659",6,"Cephalotus follicularis. (IA dr cephalotus-follicularis-10745039)","Flinders, Matthew, 1774-1814 Bauer, Ferdinand, 1760-1826",0,"File:Cephalotus_follicularis._(IA_dr_cephalotus-follicularis-10745039).jpg","thumb/b/b6/Cephalotus_follicularis._%28IA_dr_cephalotus-follicularis-10745039%29.jpg/960px-Cephalotus_follicularis._%28IA_dr_cephalotus-follicularis-10745039%29.jpg","",12506,17382,"#2e5e52","#8a6d48","#d9dfd5","nature,image,botanical,landscape,water,illustration"],
  ["disc-wm-71766265",6,"Dunes","Luca Canepa",0,"File:Dunes_(63894357).jpeg","thumb/0/04/Dunes_%2863894357%29.jpeg/960px-Dunes_%2863894357%29.jpeg","",2048,1366,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-43898772",6,"Bergtocht van Gimillan (1805m.) naar Colle Tsa Sètse in Cogne Valley (Italië). Zicht op de omringende alpentop","Dominicus Johannes Bergsma",0,"File:Bergtocht_van_Gimillan_(1805m.)_naar_Colle_Tsa_S%C3%A8tse_in_Cogne_Valley_(Itali%C3%AB)._Zicht_op_de_omringende_alpentoppen_van_Gran_Paradiso_14.jpg","thumb/a/a5/Bergtocht_van_Gimillan_%281805m.%29_naar_Colle_Tsa_S%C3%A8tse_in_Cogne_Valley_%28Itali%C3%AB%29._Zicht_op_de_omringende_alpentoppen_van_Gran_Paradiso_14.jpg/960px-Bergtocht_van_Gimillan_%281805m.%29_naar_Colle_Tsa_S%C3%A8tse_in_Cogne_Valley_%28Itali%C3%AB%29._Zicht_op_de_omringende_alpentoppen_van_Gran_Paradiso_14.jpg","",5184,3272,"#4c7558","#2a3b30","#dfe3d6","nature,image,botanical,landscape,water,alpine"],
  ["disc-wm-72789005",6,"Mesquite Flat Sand Dunes in Death Valley National Monument Park","Egclifford",0,"File:Mesquite_Flat_Sand_Dunes_in_Death_Valley_National_Monument_Park.jpg","thumb/7/70/Mesquite_Flat_Sand_Dunes_in_Death_Valley_National_Monument_Park.jpg/960px-Mesquite_Flat_Sand_Dunes_in_Death_Valley_National_Monument_Park.jpg","",3760,2115,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-114269333",6,"Shadow of Photographer-7252, Tralee Bay, Co. Kerry, Ireland","Maoileann",0,"File:Shadow_of_Photographer-7252,_Tralee_Bay,_Co._Kerry,_Ireland.jpg","thumb/c/c0/Shadow_of_Photographer-7252%2C_Tralee_Bay%2C_Co._Kerry%2C_Ireland.jpg/960px-Shadow_of_Photographer-7252%2C_Tralee_Bay%2C_Co._Kerry%2C_Ireland.jpg","",1920,1080,"#3b694d","#1f2e24","#d6dfd2","nature,image,botanical,landscape,water,sand"],
  ["disc-wm-107953441",7,"ABZ Siedlung Ruetihof 1 Kunst am Bau von Hansruedi Scheller","SchlatterReto",0,"File:ABZ_Siedlung_Ruetihof_1_Kunst_am_Bau_von_Hansruedi_Scheller.jpg","thumb/2/2a/ABZ_Siedlung_Ruetihof_1_Kunst_am_Bau_von_Hansruedi_Scheller.jpg/960px-ABZ_Siedlung_Ruetihof_1_Kunst_am_Bau_von_Hansruedi_Scheller.jpg","",8256,6192,"#533e2d","#d09a7b","#9a9086","type,image,typography,graphic-design,signage,swiss,graphic,design"],
  ["disc-wm-108035156",7,"Birmensdorf Kaserne Reppischtal (1) Signaletik von Hansruedi Scheller","Atelier Scheller",0,"File:Birmensdorf_Kaserne_Reppischtal_(1)_Signaletik_von_Hansruedi_Scheller.jpg","thumb/e/ea/Birmensdorf_Kaserne_Reppischtal_%281%29_Signaletik_von_Hansruedi_Scheller.jpg/960px-Birmensdorf_Kaserne_Reppischtal_%281%29_Signaletik_von_Hansruedi_Scheller.jpg","",1613,2273,"#a38a70","#668696","#efece2","type,image,typography,graphic-design,signage,swiss,graphic,design"],
  ["disc-wm-95137964",7,"Composition (1917) - Liubova Popova (1889-1924) (45056449312)","Pedro Ribeiro Simões from Lisboa, Portugal",0,"File:Composition_(1917)_-_Liubova_Popova_(1889-1924)_(45056449312).jpg","thumb/b/b5/Composition_%281917%29_-_Liubova_Popova_%281889-1924%29_%2845056449312%29.jpg/960px-Composition_%281917%29_-_Liubova_Popova_%281889-1924%29_%2845056449312%29.jpg","",1239,1927,"#caac86","#b07c22","#180802","type,image,typography,graphic-design,signage,constructivist,poster"],
  ["disc-wm-108035158",7,"Birmensdorf Kaserne Reppischtal (2) Signaletik von Hansruedi Scheller","Atelier Scheller",0,"File:Birmensdorf_Kaserne_Reppischtal_(2)_Signaletik_von_Hansruedi_Scheller.jpg","thumb/7/7f/Birmensdorf_Kaserne_Reppischtal_%282%29_Signaletik_von_Hansruedi_Scheller.jpg/960px-Birmensdorf_Kaserne_Reppischtal_%282%29_Signaletik_von_Hansruedi_Scheller.jpg","",1566,2240,"#626558","#483932","#d16b51","type,image,typography,graphic-design,signage,swiss,graphic,design"],
  ["disc-wm-18790881",7,"Plantin letterpress","France3470",0,"File:Plantin_letterpress.jpg","thumb/5/5a/Plantin_letterpress.jpg/960px-Plantin_letterpress.jpg","",3864,2487,"#292a28","#3e3a35","#716862","type,image,typography,graphic-design,signage,letterpress,movable,metal"],
  ["disc-wm-197041316",7,"\"4\" unit exhibition - paintings, prints, sculpture, murals LCCN98513641-restored","Work Projects Administration Poster Collection",0,"File:%224%22_unit_exhibition_-_paintings,_prints,_sculpture,_murals_LCCN98513641-restored.jpg","thumb/b/ba/%224%22_unit_exhibition_-_paintings%2C_prints%2C_sculpture%2C_murals_LCCN98513641-restored.jpg/960px-%224%22_unit_exhibition_-_paintings%2C_prints%2C_sculpture%2C_murals_LCCN98513641-restored.jpg","",2349,3789,"#de6c56","#babda8","#cdd1bd","type,image,typography,graphic-design,signage,constructivist,poster"],
  ["disc-wm-51684237",7,"Early letterpress with lead type (25792503796)","Thomas Quine",0,"File:Early_letterpress_with_lead_type_(25792503796).jpg","thumb/e/e2/Early_letterpress_with_lead_type_%2825792503796%29.jpg/960px-Early_letterpress_with_lead_type_%2825792503796%29.jpg","",5472,3648,"#a79e96","#221e1b","#666666","type,image,typography,graphic-design,signage,letterpress,movable,metal"],
  ["disc-wm-62290546",7,"Weldon Spring letterpress (Unsplash)","Rodney Truitt Jr rodneytruittjr",0,"File:Weldon_Spring_letterpress_(Unsplash).jpg","thumb/c/ca/Weldon_Spring_letterpress_%28Unsplash%29.jpg/960px-Weldon_Spring_letterpress_%28Unsplash%29.jpg","",5616,3744,"#332628","#f5dcaa","#473a38","type,image,typography,graphic-design,signage,letterpress,movable,metal"],
  ["disc-wm-196268257",7,"Streets of Seoul - Flickr - Sergiy Galyonkin","Sergiy Galyonkin from Raleigh, USA",0,"File:Streets_of_Seoul_-_Flickr_-_Sergiy_Galyonkin.jpg","thumb/7/79/Streets_of_Seoul_-_Flickr_-_Sergiy_Galyonkin.jpg/960px-Streets_of_Seoul_-_Flickr_-_Sergiy_Galyonkin.jpg","",9207,6336,"#716967","#403e39","#0a0906","type,image,typography,graphic-design,signage,seoul,neon,street"],
  ["disc-wm-95146798",7,"CH XIV (1939) - Lászio Moholi Nagy (1895 - 1946) (24973282627)","Pedro Ribeiro Simões from Lisboa, Portugal",0,"File:CH_XIV_(1939)_-_L%C3%A1szio_Moholi_Nagy_(1895_-_1946)_(24973282627).jpg","thumb/9/99/CH_XIV_%281939%29_-_L%C3%A1szio_Moholi_Nagy_%281895_-_1946%29_%2824973282627%29.jpg/960px-CH_XIV_%281939%29_-_L%C3%A1szio_Moholi_Nagy_%281895_-_1946%29_%2824973282627%29.jpg","",2817,2826,"#fefefe","#010101","#626262","type,image,typography,graphic-design,signage,kinetic,contemporary,art"],
  ["disc-wm-49799829",7,"ATF 1923 Specimen Book page 81","American Type Founders",0,"File:ATF_1923_Specimen_Book_page_81.jpg","thumb/7/7d/ATF_1923_Specimen_Book_page_81.jpg/960px-ATF_1923_Specimen_Book_page_81.jpg","",4017,6016,"#274c78","#1e1e1c","#ece6d8","type,image,typography,specimen,grid,book"],
  ["disc-wm-53010346",7,"Wood letterpress type and furniture","Michellecornelison",0,"File:Wood_letterpress_type_and_furniture.jpg","thumb/8/8d/Wood_letterpress_type_and_furniture.jpg/960px-Wood_letterpress_type_and_furniture.jpg","",2736,3648,"#b8925a","#2e2720","#e6dcc8","type,image,typography,specimen,grid,letterpress"],
  ["disc-wm-53010342",7,"Wood letterpress type","Michellecornelison",0,"File:Wood_letterpress_type.jpg","thumb/8/87/Wood_letterpress_type.jpg/960px-Wood_letterpress_type.jpg","",3648,2736,"#b8925a","#2e2720","#e6dcc8","type,image,typography,specimen,grid,letterpress"],
  ["disc-wm-62076293",7,"Neon Typography","Geraldine Lewa geraldine_lewa",0,"File:Neon_Typography_(Unsplash).jpg","thumb/c/cc/Neon_Typography_%28Unsplash%29.jpg/960px-Neon_Typography_%28Unsplash%29.jpg","",4896,2760,"#33608c","#1e2a38","#dce5ec","type,image,typography,specimen,grid,neon"],
  ["disc-wm-81541013",7,"St Mark Woodhouse font (26)","storye book",0,"File:St_Mark_Woodhouse_font_(26).JPG","thumb/6/63/St_Mark_Woodhouse_font_%2826%29.JPG/960px-St_Mark_Woodhouse_font_%2826%29.JPG","",2984,2824,"#5b6670","#1f2429","#d4d8dc","type,image,typography,specimen,grid,carved"],
  ["disc-wm-77121706",7,"ATF 1923 Garamond specimen page 22d","American Type Founders",0,"File:ATF_1923_Garamond_specimen_page_22d.jpg","thumb/d/d4/ATF_1923_Garamond_specimen_page_22d.jpg/960px-ATF_1923_Garamond_specimen_page_22d.jpg","",3976,6074,"#c9442e","#1d1d1b","#ede6d6","type,image,typography,specimen,grid,book"],
  ["disc-wm-60841059",7,"Poster Calendar, 1897","Louis Rhead",0,"File:Poster_Calendar,_1897_MET_DP824544.jpg","thumb/b/b8/Poster_Calendar%2C_1897_MET_DP824544.jpg/960px-Poster_Calendar%2C_1897_MET_DP824544.jpg","",2702,3747,"#d49a2a","#1f1e1c","#ebe4d4","type,image,typography,specimen,grid,poster"],
  ["disc-wm-77121709",7,"ATF 1923 Garamond specimen title page","American Type Founders",0,"File:ATF_1923_Garamond_specimen_title_page.jpg","thumb/9/99/ATF_1923_Garamond_specimen_title_page.jpg/960px-ATF_1923_Garamond_specimen_title_page.jpg","",3770,5597,"#c9442e","#1d1d1b","#ede6d6","type,image,typography,specimen,grid,book"],
  ["disc-wm-81541206",7,"St Mark Woodhouse font (28)","storye book",0,"File:St_Mark_Woodhouse_font_(28).JPG","thumb/9/95/St_Mark_Woodhouse_font_%2828%29.JPG/960px-St_Mark_Woodhouse_font_%2828%29.JPG","",2976,3340,"#8c877f","#32302d","#e3e0d8","type,image,typography,specimen,grid,carved"],
  ["disc-wm-123859833",7,"Auctions Poster in Paris 1809","Unknown author Unknown author",0,"File:Auctions_Poster_in_Paris_1809.png","8/88/Auctions_Poster_in_Paris_1809.png","8/88/Auctions_Poster_in_Paris_1809.png",837,1059,"#c9442e","#1d1d1b","#ede6d6","type,image,typography,specimen,grid,poster"],
  ["disc-wm-53038061",7,"Wood letterpres type at Washington University in St. Louis","Michellecornelison",0,"File:Wood_letterpres_type_at_Washington_University_in_St._Louis.jpg","thumb/4/43/Wood_letterpres_type_at_Washington_University_in_St._Louis.jpg/960px-Wood_letterpres_type_at_Washington_University_in_St._Louis.jpg","",3648,2736,"#c9a66b","#3a3126","#ebe2d0","type,image,typography,specimen,grid,letterpress"],
  ["disc-wm-157584229",7,"CH-NB Poster Collection SNL TMC 226","Jules-Ami Courvoisier (1884-1936)",0,"File:CH-NB_Poster_Collection_SNL_TMC_226.jpg","thumb/6/62/CH-NB_Poster_Collection_SNL_TMC_226.jpg/960px-CH-NB_Poster_Collection_SNL_TMC_226.jpg","",2543,3560,"#274c78","#1e1e1c","#ece6d8","type,image,typography,specimen,grid,poster"],
  ["disc-wm-46819739",7,"Bellery-Desfontaines Liège 1905 Poster","Bibliothèque nationale de France",0,"File:Bellery-Desfontaines_Li%C3%A8ge_1905_Poster.jpg","thumb/3/36/Bellery-Desfontaines_Li%C3%A8ge_1905_Poster.jpg/960px-Bellery-Desfontaines_Li%C3%A8ge_1905_Poster.jpg","3/36/Bellery-Desfontaines_Li%C3%A8ge_1905_Poster.jpg",970,1337,"#c9442e","#1d1d1b","#ede6d6","type,image,typography,specimen,grid,poster"],
  ["disc-wm-107272683",7,"The chap-book May","Boston Public Library",0,"File:The_chap-book_May.jpg","thumb/6/65/The_chap-book_May.jpg/960px-The_chap-book_May.jpg","",1470,2000,"#274c78","#1e1e1c","#ece6d8","type,image,typography,specimen,grid,poster"],
  ["disc-wm-49641656",7,"Hamlet Poster 2007","TTWKennington",0,"File:Hamlet_Poster_2007.jpg","thumb/b/b5/Hamlet_Poster_2007.jpg/960px-Hamlet_Poster_2007.jpg","",2400,3425,"#c9442e","#1d1d1b","#ede6d6","type,image,typography,specimen,grid,poster"],
  ["disc-wm-123859419",7,"Adv Poster L'Ami du cuir France 1829","Unknown author Unknown author",0,"File:Adv_Poster_L%27Ami_du_cuir_France_1829.png","6/69/Adv_Poster_L%27Ami_du_cuir_France_1829.png","6/69/Adv_Poster_L%27Ami_du_cuir_France_1829.png",861,1074,"#c9442e","#1d1d1b","#ede6d6","type,image,typography,specimen,grid,poster"],
  ["disc-wm-201515760",7,"Flickr - Omar A. - IMG 2242- Great mosque of Xi'an","Omar A.",0,"File:Flickr_-_Omar_A._-_IMG_2242-_Great_mosque_of_Xi%27an.jpg","thumb/0/01/Flickr_-_Omar_A._-_IMG_2242-_Great_mosque_of_Xi%27an.jpg/960px-Flickr_-_Omar_A._-_IMG_2242-_Great_mosque_of_Xi%27an.jpg","",1600,1200,"#847970","#a09285","#5f5d5e","type,image,typography,specimen,grid,carved"],
  ["disc-wm-140224387",7,"First specimen of Binny & Ronaldson, 1812","Binny & Ronaldson",0,"File:First_specimen_of_Binny_%26_Ronaldson,_1812.jpg","thumb/8/82/First_specimen_of_Binny_%26_Ronaldson%2C_1812.jpg/960px-First_specimen_of_Binny_%26_Ronaldson%2C_1812.jpg","8/82/First_specimen_of_Binny_%26_Ronaldson%2C_1812.jpg",1036,2018,"#d49a2a","#1f1e1c","#ebe4d4","type,image,typography,specimen,grid,book"],
  ["disc-wm-44391222",7,"Book of monsters (Page 11) BHL4428125","Fairchild, David; Fairchild, Marian Hubbard (Bell)",0,"File:Book_of_monsters_(Page_11)_BHL4428125.jpg","thumb/8/8e/Book_of_monsters_%28Page_11%29_BHL4428125.jpg/960px-Book_of_monsters_%28Page_11%29_BHL4428125.jpg","",2864,1840,"#274c78","#1e1e1c","#ece6d8","type,image,typography,specimen,grid,book"],
  ["disc-wm-196988647",7,"Eleventh book of specimens of printing types and every requisite for typographical uses and adornment - Manicu","Mackellar, Smiths & Jordan",0,"File:Eleventh_book_of_specimens_of_printing_types_and_every_requisite_for_typographical_uses_and_adornment_-_Manicules_(p820).png","thumb/1/1b/Eleventh_book_of_specimens_of_printing_types_and_every_requisite_for_typographical_uses_and_adornment_-_Manicules_%28p820%29.png/960px-Eleventh_book_of_specimens_of_printing_types_and_every_requisite_for_typographical_uses_and_adornment_-_Manicules_%28p820%29.png","",3150,4271,"#274c78","#1e1e1c","#ece6d8","type,image,typography,specimen,grid,book"],
  ["disc-wm-64516154",7,"Poster, Tropon est l'aliment le plus concentré (Tropon, the most concentrated food supplement), 1898 (CH 18707","Henry van de Velde",0,"File:Poster,_Tropon_est_l%27aliment_le_plus_concentr%C3%A9_(Tropon,_the_most_concentrated_food_supplement),_1898_(CH_18707967).jpg","thumb/6/6e/Poster%2C_Tropon_est_l%27aliment_le_plus_concentr%C3%A9_%28Tropon%2C_the_most_concentrated_food_supplement%29%2C_1898_%28CH_18707967%29.jpg/960px-Poster%2C_Tropon_est_l%27aliment_le_plus_concentr%C3%A9_%28Tropon%2C_the_most_concentrated_food_supplement%29%2C_1898_%28CH_18707967%29.jpg","",2800,4096,"#274c78","#1e1e1c","#ece6d8","type,image,typography,specimen,grid,swiss"],
  ["disc-wm-83232720",7,"Longford St. Mel's Cathedral The Way of the Cross by Ken Thompson 10 2019 08 22","Andreas F. Borchert",0,"File:Longford_St._Mel%27s_Cathedral_The_Way_of_the_Cross_by_Ken_Thompson_10_2019_08_22.jpg","thumb/9/9c/Longford_St._Mel%27s_Cathedral_The_Way_of_the_Cross_by_Ken_Thompson_10_2019_08_22.jpg/960px-Longford_St._Mel%27s_Cathedral_The_Way_of_the_Cross_by_Ken_Thompson_10_2019_08_22.jpg","",3345,3999,"#b1aaa3","#5f6773","#89817a","type,image,typography,specimen,grid,carved"],
  ["disc-wm-52226214",7,"Valdemar Andersen - Landsudstillingen (1909)","Valdemar Andersen",0,"File:Valdemar_Andersen_-_Landsudstillingen_(1909).jpg","thumb/2/2b/Valdemar_Andersen_-_Landsudstillingen_%281909%29.jpg/960px-Valdemar_Andersen_-_Landsudstillingen_%281909%29.jpg","",3986,5422,"#c9442e","#1d1d1b","#ede6d6","type,image,typography,specimen,grid,poster"],
  ["disc-wm-201515782",7,"Flickr - Omar A. - Wood Quranic Carvings","Omar A.",0,"File:Flickr_-_Omar_A._-_Wood_Quranic_Carvings.jpg","thumb/6/6a/Flickr_-_Omar_A._-_Wood_Quranic_Carvings.jpg/960px-Flickr_-_Omar_A._-_Wood_Quranic_Carvings.jpg","",1600,1200,"#5b6670","#1f2429","#d4d8dc","type,image,typography,specimen,grid,carved"],
  ["disc-wm-8879511",7,"Alfons Mucha - F. Champenois Imprimeur-Éditeur","Alphonse Mucha",0,"File:Alfons_Mucha_-_F._Champenois_Imprimeur-%C3%89diteur.jpg","thumb/b/bd/Alfons_Mucha_-_F._Champenois_Imprimeur-%C3%89diteur.jpg/960px-Alfons_Mucha_-_F._Champenois_Imprimeur-%C3%89diteur.jpg","b/bd/Alfons_Mucha_-_F._Champenois_Imprimeur-%C3%89diteur.jpg",1202,1633,"#c9442e","#1d1d1b","#ede6d6","type,image,typography,specimen,grid,poster"],
  ["disc-wm-5603074",7,"Marsyas of de betooverde bron","Richard Roland Holst",0,"File:Marsyas_of_de_betooverde_bron.jpeg","thumb/3/3d/Marsyas_of_de_betooverde_bron.jpeg/960px-Marsyas_of_de_betooverde_bron.jpeg","3/3d/Marsyas_of_de_betooverde_bron.jpeg",1200,1648,"#c9442e","#1d1d1b","#ede6d6","type,image,typography,specimen,grid,poster"],
  ["disc-wm-49641655",7,"'Transformation!' National Theatre","TTWKennington",0,"File:%27Transformation!%27_National_Theatre.jpg","6/63/%27Transformation%21%27_National_Theatre.jpg","6/63/%27Transformation%21%27_National_Theatre.jpg",873,1252,"#d49a2a","#1f1e1c","#ebe4d4","type,image,typography,specimen,grid,poster"],
  ["disc-wm-66286713",7,"Harper's Bazar, Xmas 1894 LCCN2015646920","Rhead, Louis, 1857-1926, artist",0,"File:Harper%27s_Bazar,_Xmas_1894_LCCN2015646920.jpg","thumb/3/37/Harper%27s_Bazar%2C_Xmas_1894_LCCN2015646920.jpg/960px-Harper%27s_Bazar%2C_Xmas_1894_LCCN2015646920.jpg","",9395,6630,"#274c78","#1e1e1c","#ece6d8","type,image,typography,specimen,grid,poster"],
  ["disc-wm-151715487",7,"Nederlandsche Oliefabriek Delft Delftsche Slaolie, RP-P-1970-7","Rijksmuseum",0,"File:Nederlandsche_Oliefabriek_Delft_Delftsche_Slaolie,_RP-P-1970-7.jpg","thumb/7/72/Nederlandsche_Oliefabriek_Delft_Delftsche_Slaolie%2C_RP-P-1970-7.jpg/960px-Nederlandsche_Oliefabriek_Delft_Delftsche_Slaolie%2C_RP-P-1970-7.jpg","",4862,6090,"#dcab3a","#90704c","#413e39","type,image,typography,specimen,grid,poster"],
  ["disc-wm-49641647",7,"Advertisement for Kew Gardens, 1999","TTWKennington",0,"File:Advertisement_for_Kew_Gardens,_1999.jpg","a/a8/Advertisement_for_Kew_Gardens%2C_1999.jpg","a/a8/Advertisement_for_Kew_Gardens%2C_1999.jpg",939,1317,"#d49a2a","#1f1e1c","#ebe4d4","type,image,typography,specimen,grid,poster"],
  ["disc-wm-60855672",7,"Harper's Bazar- Thanksgiving","Louis Rhead",0,"File:Harper%27s_Bazar-_Thanksgiving_MET_DP824527.jpg","thumb/c/c1/Harper%27s_Bazar-_Thanksgiving_MET_DP824527.jpg/960px-Harper%27s_Bazar-_Thanksgiving_MET_DP824527.jpg","",2625,3674,"#c9442e","#1d1d1b","#ede6d6","type,image,typography,specimen,grid,poster"],
  ["disc-wm-107545526",7,"Emperor Ai of Tang","Omar A.",0,"File:Emperor_Ai_of_Tang.jpeg","thumb/c/c2/Emperor_Ai_of_Tang.jpeg/960px-Emperor_Ai_of_Tang.jpeg","",1600,1200,"#7a7d80","#26282b","#dad9d5","type,image,typography,specimen,grid,carved"],
  ["disc-wm-16591350",7,"Freemasons Hall. London. Shrine. Casket. Front. 1939","Phillip Medhurst",0,"File:Freemasons_Hall._London._Shrine._Casket._Front._1939.jpg","thumb/9/99/Freemasons_Hall._London._Shrine._Casket._Front._1939.jpg/960px-Freemasons_Hall._London._Shrine._Casket._Front._1939.jpg","",1478,1125,"#5b6670","#1f2429","#d4d8dc","type,image,typography,specimen,grid,carved"],
  ["disc-wm-8886992",7,"Alfons Mucha - 1896 - Biscuits Champagne-Lefèvre-Utile","Alphonse Mucha",0,"File:Alfons_Mucha_-_1896_-_Biscuits_Champagne-Lef%C3%A8vre-Utile.jpg","thumb/3/35/Alfons_Mucha_-_1896_-_Biscuits_Champagne-Lef%C3%A8vre-Utile.jpg/960px-Alfons_Mucha_-_1896_-_Biscuits_Champagne-Lef%C3%A8vre-Utile.jpg","3/35/Alfons_Mucha_-_1896_-_Biscuits_Champagne-Lef%C3%A8vre-Utile.jpg",1140,1667,"#d49a2a","#1f1e1c","#ebe4d4","type,image,typography,specimen,grid,poster"],
  ["disc-wm-197694867",7,"Wien Museum Online Sammlung 129136 2","Albert Berger (Kunstanstalt) Druckerei Stefanie Glax (1865—1936) Künstlerin",0,"File:Wien_Museum_Online_Sammlung_129136_2.jpg","thumb/8/8a/Wien_Museum_Online_Sammlung_129136_2.jpg/960px-Wien_Museum_Online_Sammlung_129136_2.jpg","",3500,4784,"#d49a2a","#1f1e1c","#ebe4d4","type,image,typography,specimen,grid,poster"],
  ["disc-wm-90613360",7,"Exposition de peinture Galeries Poirel H-FG-AF-00074","René Lorrain",0,"File:Exposition_de_peinture_Galeries_Poirel_H-FG-AF-00074.jpg","thumb/2/28/Exposition_de_peinture_Galeries_Poirel_H-FG-AF-00074.jpg/960px-Exposition_de_peinture_Galeries_Poirel_H-FG-AF-00074.jpg","",9073,13141,"#d49a2a","#1f1e1c","#ebe4d4","type,image,typography,specimen,grid,poster"],
  ["disc-wm-2581980",7,"Rockfield, Indiana IOOF","Huw Williams ( Huwmanbeing )",0,"File:Rockfield,_Indiana_IOOF.png","thumb/9/9c/Rockfield%2C_Indiana_IOOF.png/960px-Rockfield%2C_Indiana_IOOF.png","",1600,1200,"#8c877f","#32302d","#e3e0d8","type,image,typography,specimen,grid,carved"],
  ["disc-wm-1484745",7,"Plakat Abbazia 1911","Stephanie Glax",0,"File:Plakat_Abbazia_1911.jpg","7/7a/Plakat_Abbazia_1911.jpg","7/7a/Plakat_Abbazia_1911.jpg",756,1151,"#274c78","#1e1e1c","#ece6d8","type,image,typography,specimen,grid,poster"],
  ["disc-wm-31123009",7,"Affiche Cycles & Automobiles Clément","Ferdinand Misti-Mifliez",0,"File:Affiche_Cycles_%26_Automobiles_Cl%C3%A9ment.JPG","thumb/9/92/Affiche_Cycles_%26_Automobiles_Cl%C3%A9ment.JPG/960px-Affiche_Cycles_%26_Automobiles_Cl%C3%A9ment.JPG","",1857,1376,"#274c78","#1e1e1c","#ece6d8","type,image,typography,specimen,grid,poster"],
  ["disc-wm-60861184",7,"Packer's Tar Soap","Louis Rhead",0,"File:Packer%27s_Tar_Soap_MET_DP826551.jpg","thumb/1/17/Packer%27s_Tar_Soap_MET_DP826551.jpg/960px-Packer%27s_Tar_Soap_MET_DP826551.jpg","",2650,3774,"#d49a2a","#1f1e1c","#ebe4d4","type,image,typography,specimen,grid,poster"],
  ["disc-wm-83699624",7,"Gisbert Combaz - Poster for the Annual Salon of La Libre Esthétique","Gisbert Combaz",0,"File:Gisbert_Combaz_-_Poster_for_the_Annual_Salon_of_La_Libre_Esth%C3%A9tique.jpeg","thumb/8/8a/Gisbert_Combaz_-_Poster_for_the_Annual_Salon_of_La_Libre_Esth%C3%A9tique.jpeg/960px-Gisbert_Combaz_-_Poster_for_the_Annual_Salon_of_La_Libre_Esth%C3%A9tique.jpeg","",1653,2976,"#c9442e","#1d1d1b","#ede6d6","type,image,typography,specimen,grid,poster"],
  ["disc-wm-55452478",7,"A Roman stone (limestone) inscription panel (AD43-410). (FindID 189262)","Museum of London, Kate Sumnall, 2007-08-09 13:26:53",0,"File:A_Roman_stone_(limestone)_inscription_panel_(AD43-410)._(FindID_189262).jpg","thumb/e/e5/A_Roman_stone_%28limestone%29_inscription_panel_%28AD43-410%29._%28FindID_189262%29.jpg/960px-A_Roman_stone_%28limestone%29_inscription_panel_%28AD43-410%29._%28FindID_189262%29.jpg","",4452,2448,"#8c877f","#32302d","#e3e0d8","type,image,typography,specimen,grid,carved"],
  ["disc-wm-83675896",7,"Gisbert Combaz - Poster for the 1895 Expositions Peinture, Sculpture, Architecture, Arts Appliques at La Maiso","Gisbert Combaz",0,"File:Gisbert_Combaz_-_Poster_for_the_1895_Expositions_Peinture,_Sculpture,_Architecture,_Arts_Appliques_at_La_Maison_d%E2%80%99art,_Brussels.jpg","thumb/7/75/Gisbert_Combaz_-_Poster_for_the_1895_Expositions_Peinture%2C_Sculpture%2C_Architecture%2C_Arts_Appliques_at_La_Maison_d%E2%80%99art%2C_Brussels.jpg/960px-Gisbert_Combaz_-_Poster_for_the_1895_Expositions_Peinture%2C_Sculpture%2C_Architecture%2C_Arts_Appliques_at_La_Maison_d%E2%80%99art%2C_Brussels.jpg","7/75/Gisbert_Combaz_-_Poster_for_the_1895_Expositions_Peinture%2C_Sculpture%2C_Architecture%2C_Arts_Appliques_at_La_Maison_d%E2%80%99art%2C_Brussels.jpg",1233,2147,"#274c78","#1e1e1c","#ece6d8","type,image,typography,specimen,grid,poster"],
  ["disc-wm-72985179",7,"Cocorico","Bibliothèques de Nancy",0,"File:Cocorico_(15175381016).jpg","thumb/1/1d/Cocorico_%2815175381016%29.jpg/960px-Cocorico_%2815175381016%29.jpg","",1527,2000,"#274c78","#1e1e1c","#ece6d8","type,image,typography,specimen,grid,poster"],
  ["disc-wm-107269959",7,"The echo, Chicago, October 1, 1895","Boston Public Library",0,"File:The_echo,_Chicago,_October_1,_1895.jpg","thumb/a/a4/The_echo%2C_Chicago%2C_October_1%2C_1895.jpg/960px-The_echo%2C_Chicago%2C_October_1%2C_1895.jpg","a/a4/The_echo%2C_Chicago%2C_October_1%2C_1895.jpg",1076,2000,"#d49a2a","#1f1e1c","#ebe4d4","type,image,typography,specimen,grid,poster"],
  ["disc-wm-94196980",7,"George Gaudy - Cycles Wagner, c. 1900","Georges Gaudy",0,"File:George_Gaudy_-_Cycles_Wagner,_c._1900.jpg","thumb/6/6c/George_Gaudy_-_Cycles_Wagner%2C_c._1900.jpg/960px-George_Gaudy_-_Cycles_Wagner%2C_c._1900.jpg","6/6c/George_Gaudy_-_Cycles_Wagner%2C_c._1900.jpg",978,1508,"#274c78","#1e1e1c","#ece6d8","type,image,typography,specimen,grid,poster"],
  ["disc-wm-38964858",7,"Fragment of Legio IX Hispana Tablet YORYM 1998 21","Photographed by: York Museums Trust Staff",0,"File:Fragment_of_Legio_IX_Hispana_Tablet_YORYM_1998_21.jpg","thumb/2/2f/Fragment_of_Legio_IX_Hispana_Tablet_YORYM_1998_21.jpg/960px-Fragment_of_Legio_IX_Hispana_Tablet_YORYM_1998_21.jpg","",3600,1950,"#8c877f","#32302d","#e3e0d8","type,image,typography,specimen,grid,carved"],
  ["disc-wm-7191056",7,"Jacques Zon - Levensverzekering Mij. Holland","Jacques Zon",0,"File:Jacques_Zon_-_Levensverzekering_Mij._Holland.jpg","thumb/3/38/Jacques_Zon_-_Levensverzekering_Mij._Holland.jpg/960px-Jacques_Zon_-_Levensverzekering_Mij._Holland.jpg","3/38/Jacques_Zon_-_Levensverzekering_Mij._Holland.jpg",1200,2075,"#c9442e","#1d1d1b","#ede6d6","type,image,typography,specimen,grid,poster"],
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
export const DISCOVERY_SEED_VERSION = 'v4';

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
          // Seed cleanly when empty, or upgrade stale auto-seeded catalog (v1/v2/v3 -> v4) while preserving operator/custom rows.
          const needsSeed = count === 0;
          const needsUpgrade = !needsSeed && meta?.v !== DISCOVERY_SEED_VERSION && count >= 300;
          if (needsUpgrade) {
            await d.db.prepare("DELETE FROM discovery_items WHERE id LIKE 'disc-wm-%' OR id LIKE 'disc-met-%'").run();
          }
          if (needsSeed || needsUpgrade) {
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
        owner: g.owner,
        updatedAt: g.updatedAt,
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
          // Allow if user owns a public room whose title or note matches by word boundary
          const candidateRooms = await many<{ title: string; note: string }>(
            `SELECT r.title, r.note FROM rooms r WHERE r.user_id = ? AND r.visibility = 'public' AND r.taken_down_at IS NULL AND (LOWER(r.title) LIKE ? OR LOWER(r.note) LIKE ?)`,
            u.id, like, like,
          ).catch(() => []);
          const hasMatchingRoom = candidateRooms.some(r => wordMatch(`${r.title ?? ''} ${r.note ?? ''}`, lowerQ));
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

    // Similarity mode: when Vectorize is bound, query nearest CLIP visual embedding neighbors first and blend with our CIELAB + compositional matcher.
    if (similarId) {
      const dbAll = await loadDbItems();
      const pool = dedupeItems([...dbAll, ...BUILTIN_CATALOG]);
      const target = pool.find(i => i.id === similarId);

      const vecScores = new Map<string, number>();
      if (d.vectorize?.getByIds && d.vectorize?.query) {
        try {
          const found = await d.vectorize.getByIds([similarId]);
          const vec = found?.find(v => v?.id === similarId && Array.isArray(v.values) && v.values.length > 0)?.values;
          if (vec && vec.length > 0) {
            const topK = Math.min(100, Math.max(limit + offset + 16, 48));
            const res = await d.vectorize.query(vec, { topK });
            for (const m of res?.matches ?? []) {
              if (!m?.id || m.id === similarId || typeof m.score !== 'number' || !Number.isFinite(m.score)) continue;
              vecScores.set(m.id, Math.max(0, Math.min(1, m.score)));
            }
          }
        } catch {
          /* Vectorize unavailable or transient error: degrade cleanly to CIELAB + compositional similarity */
        }
      }

      const candidates = pool.filter(
        i => i.id !== similarId && (!garden || i.garden === garden) && (source !== 'film' || i.kind === 'video'),
      );
      let ranked: DiscoveryItem[];
      if (target) {
        ranked = candidates
          .map(item => {
            const local = similarityScore(target, item);
            if (vecScores.size > 0) {
              const vec = vecScores.get(item.id);
              const blended = vec !== undefined
                ? vec * 0.72 + (local / 1.25) * 0.28 + 0.25
                : (local / 1.25) * 0.28;
              return { item, score: blended };
            }
            return { item, score: local };
          })
          .sort((a, b) => b.score - a.score)
          .map(x => x.item);
      } else if (vecScores.size > 0) {
        const matched = candidates
          .filter(i => vecScores.has(i.id))
          .sort((a, b) => (vecScores.get(b.id) ?? 0) - (vecScores.get(a.id) ?? 0));
        const rest = balanceByGarden(candidates.filter(i => !vecScores.has(i.id)));
        ranked = [...matched, ...rest];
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

// ============================================================================
// Day-1 Tastemaker Provenance Matching ("Also kept in...")
// ============================================================================

export interface ProvenanceGarden {
  handle: string;
  name: string;
  slug: string;
  title: string;
  cover: string;
  blockId: string;
  why: string;
  url: string;
  curated?: boolean;
}

interface TastemakerVoice {
  garden: GardenHandle;
  handle: string;
  name: string;
  slug: string;
  title: string;
  why: string;
  domains: readonly string[];
  keywords: readonly string[];
}

const TASTEMAKER_VOICES: readonly TastemakerVoice[] = [
  {
    garden: 'light',
    handle: 'light',
    name: 'Ghast Curated',
    slug: 'light',
    title: 'Night & Window Light',
    why: 'Kept for atmospheric light, wet reflections, and low-sun tonal balance.',
    domains: ['unsplash.com', 'pexels.com', 'magnumphotos.com', 'flickr.com', 'are.na'],
    keywords: [
      'light', 'shadow', 'dusk', 'twilight', 'fog', 'mist', 'glow', 'rain', 'window',
      'sunset', 'sunrise', 'golden', 'amber', 'night', 'neon', 'reflection', 'lantern',
      'lamp', 'sunlight', 'photo', 'photograph', 'photography', '35mm', 'street', 'atmosphere',
      'moonlight', 'sky', 'horizon', 'bluehour', 'glare',
    ],
  },
  {
    garden: 'architecture',
    handle: 'architecture',
    name: 'Ghast Curated',
    slug: 'architecture',
    title: 'Stone, Concrete & Elevation',
    why: 'Kept for proportion, material permanence, and civic form.',
    domains: ['archdaily.com', 'dezeen.com', 'divisare.com', 'wallpaper.com', 'domusweb.it'],
    keywords: [
      'architecture', 'architectural', 'facade', 'building', 'brutalist', 'concrete', 'stone',
      'elevation', 'dome', 'courtyard', 'pavilion', 'stair', 'staircase', 'bridge', 'ironwork',
      'arch', 'column', 'monolith', 'spatial', 'blueprint', 'tower', 'museum', 'gallery',
      'ornament', 'civic', 'vault', 'masonry', 'plaster', 'temple',
    ],
  },
  {
    garden: 'film',
    handle: 'film',
    name: 'Ghast Curated',
    slug: 'film',
    title: 'Quiet Cinema & Motion',
    why: 'Kept for patient framing, ambient movement, and unhurried pacing.',
    domains: ['vimeo.com', 'mubi.com', 'criterion.com', 'letterboxd.com', 'youtube.com', 'youtu.be'],
    keywords: [
      'film', 'cinema', 'movie', 'frame', 'still', 'loop', 'motion', 'reel', 'scene',
      'shot', 'camera', 'lens', 'ocean', 'waves', 'swell', 'clouds', 'wind', 'video',
      'clip', 'director', 'documentary', '16mm', 'super8', 'cinematography', 'short',
    ],
  },
  {
    garden: 'print',
    handle: 'print',
    name: 'Ghast Curated',
    slug: 'print',
    title: 'Print, Poster & Paper',
    why: 'Kept for flat colour planes, paper grain, and poster composition.',
    domains: ['printmag.com', 'itsnicethat.com', 'artic.edu', 'clevelandart.org', 'underconsideration.com'],
    keywords: [
      'print', 'poster', 'woodblock', 'lithograph', 'risograph', 'riso', 'editorial',
      'magazine', 'book', 'zine', 'cover', 'layout', 'ink', 'paper', 'etching',
      'illustration', 'collage', 'graphic', 'artwork', 'painting', 'monograph', 'ukiyo',
      'screenprint', 'folio', 'catalogue',
    ],
  },
  {
    garden: 'interiors',
    handle: 'interiors',
    name: 'Ghast Curated',
    slug: 'interiors',
    title: 'Quiet Rooms & Modernist Craft',
    why: 'Kept for daylight rooms, honest joinery, and tactile surfaces.',
    domains: ['cerealmag.com', 'kinfolk.com', 'sightunseen.com', 'remodelista.com', 'architecturaldigest.com'],
    keywords: [
      'interior', 'interiors', 'room', 'chair', 'table', 'furniture', 'lighting', 'sofa',
      'shelf', 'shelving', 'studio', 'living', 'kitchen', 'wood', 'oak', 'linen', 'textile',
      'rug', 'stained', 'glass', 'minimal', 'warm', 'home', 'apartment', 'cabin', 'bauhaus',
      'bentwood', 'atelier', 'workspace',
    ],
  },
  {
    garden: 'objects',
    handle: 'objects',
    name: 'Ghast Curated',
    slug: 'objects',
    title: 'Daily Vessels & Industrial Form',
    why: 'Kept for tactile utility, honest materials, and enduring silhouettes.',
    domains: ['vitra.com', 'core77.com', 'minimalissimo.com', 'muji.com', 'dieter-rams.com'],
    keywords: [
      'object', 'objects', 'ceramic', 'ceramics', 'pottery', 'vessel', 'bowl', 'vase',
      'tea', 'stoneware', 'clay', 'porcelain', 'metal', 'metalwork', 'steel', 'aluminum',
      'brass', 'industrial', 'product', 'hardware', 'watch', 'tool', 'craft', 'sculpture',
      'glassware', 'kettle', 'teapot', 'glaze', 'silver', 'toaster', 'rack',
    ],
  },
  {
    garden: 'nature',
    handle: 'nature',
    name: 'Ghast Curated',
    slug: 'nature',
    title: 'Botanical Plates & Open Coast',
    why: 'Kept for organic rhythm, mineral colour, and quiet northern landscapes.',
    domains: ['kew.org', 'nationalgeographic.com', 'bhl.org'],
    keywords: [
      'nature', 'botanical', 'flora', 'flower', 'plant', 'leaf', 'leaves', 'tree', 'pine',
      'forest', 'mountain', 'alpine', 'water', 'river', 'sea', 'coast', 'garden', 'moss',
      'landscape', 'field', 'meadow', 'lily', 'lilies', 'bird', 'wild', 'herbarium', 'fern',
    ],
  },
  {
    garden: 'type',
    handle: 'type',
    name: 'Ghast Curated',
    slug: 'type',
    title: 'Type Specimens & Lettering',
    why: 'Kept for optical balance, disciplined grids, and timeless letterforms.',
    domains: [
      'fontsinuse.com', 'typewolf.com', 'futurefonts.xyz', 'pangrampangram.com',
      'klim.co.nz', 'abcdinamo.com', 'colophon-foundry.org', 'commercialtype.com',
    ],
    keywords: [
      'type', 'typography', 'typeface', 'font', 'serif', 'sans', 'mono', 'monospace',
      'glyph', 'specimen', 'alphabet', 'lettering', 'calligraphy', 'wordmark', 'logotype',
      'logo', 'brand', 'branding', 'identity', 'grotesque', 'italic', 'kerning', 'grid',
      'foundry', 'editorial', 'design',
    ],
  },
] as const;

const PROV_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'onto', 'over', 'under',
  'about', 'your', 'our', 'their', 'http', 'https', 'www', 'com', 'org', 'net', 'html',
  'htm', 'php', 'index', 'page', 'post', 'item', 'untitled', 'image', 'file', 'view',
]);

function canonicalizeProvenanceUrl(raw: string | undefined): { full: string; host: string; pathTokens: string[] } | null {
  if (!raw || typeof raw !== 'string') return null;
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const keptParams: [string, string][] = [];
  for (const [k, v] of u.searchParams.entries()) {
    const lk = k.toLowerCase();
    if (lk.startsWith('utm_') || lk === 'ref' || lk === 'fbclid' || lk === 'gclid' || lk.startsWith('mc_')) continue;
    keptParams.push([k, v]);
  }
  keptParams.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  const pathname = u.pathname.replace(/\/+$/, '') || '';
  const query = keptParams.length ? `?${new URLSearchParams(keptParams).toString()}` : '';
  const full = `${host}${pathname}${query}`;
  const pathTokens = pathname
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(t => t.length >= 3 && !PROV_STOP_WORDS.has(t));
  return { full, host, pathTokens };
}

function tokenizeProvenance(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(t => t.length >= 3 && !PROV_STOP_WORDS.has(t));
}

function safeSelfCover(item: DiscoveryItem | undefined): string {
  if (!item) return '';
  const candidate = item.kind === 'video' ? (item.posterUrl || item.thumbUrl) : item.thumbUrl;
  if (!candidate) return '';
  if (candidate.startsWith('/files/') || candidate.startsWith('/api/discover/media?') || candidate.startsWith('/app/example/')) {
    return candidate;
  }
  return '';
}

const BUILTIN_BY_GARDEN: ReadonlyMap<GardenHandle, readonly DiscoveryItem[]> = (() => {
  const m = new Map<GardenHandle, DiscoveryItem[]>();
  for (const g of STAFF_GARDENS) m.set(g.handle, []);
  for (const item of BUILTIN_CATALOG) {
    if (item.garden && m.has(item.garden)) m.get(item.garden)!.push(item);
  }
  return m;
})();

const BUILTIN_CANONICAL_URLS: ReadonlyMap<string, DiscoveryItem> = (() => {
  const m = new Map<string, DiscoveryItem>();
  for (const item of BUILTIN_CATALOG) {
    const c = canonicalizeProvenanceUrl(item.sourceUrl);
    if (c && !m.has(c.full)) m.set(c.full, item);
  }
  return m;
})();

/**
 * Matches an item against Ghast's curated Tastemaker Gardens by canonical URL,
 * source domain, topic keywords, and title/creator overlap so "Also kept in..."
 * opens meaningful human-curated gardens even on Day 1.
 * Every returned `cover` is guaranteed to be a `'self'` path or `''`.
 */
export function findTastemakerProvenance(opts: {
  link?: string;
  title?: string;
  file?: string;
  limit?: number;
}): ProvenanceGarden[] {
  const limit = Math.max(1, Math.min(8, Math.floor(opts.limit ?? 4)));
  const parsedUrl = canonicalizeProvenanceUrl(opts.link);
  const titleTokens = tokenizeProvenance(opts.title ?? '');
  const allTokens = new Set<string>([...titleTokens, ...(parsedUrl?.pathTokens ?? [])]);

  if (!parsedUrl && allTokens.size === 0) return [];

  const exactItem = parsedUrl ? BUILTIN_CANONICAL_URLS.get(parsedUrl.full) : undefined;

  const scored: { voice: TastemakerVoice; score: number; order: number; matchedItem?: DiscoveryItem }[] = [];

  for (let idx = 0; idx < TASTEMAKER_VOICES.length; idx++) {
    const voice = TASTEMAKER_VOICES[idx];
    let score = 0;
    let bestItem: DiscoveryItem | undefined;
    let bestItemScore = 0;

    // 1. Exact canonical source URL match in BUILTIN_CATALOG
    if (exactItem && exactItem.garden === voice.garden) {
      score += 100;
      bestItem = exactItem;
      bestItemScore = 100;
    }

    // 2. Curated domain affinity
    if (parsedUrl) {
      for (const dom of voice.domains) {
        if (parsedUrl.host === dom || parsedUrl.host.endsWith(`.${dom}`)) {
          score += 20;
          break;
        }
      }
    }

    // 3. Keyword & editorial tag overlap
    if (allTokens.size > 0) {
      const kwSet = new Set(voice.keywords);
      for (const tok of allTokens) {
        if (kwSet.has(tok)) {
          score += 12;
        } else if (tok.length >= 5) {
          for (const kw of voice.keywords) {
            if (kw.length >= 5 && (kw.startsWith(tok) || tok.startsWith(kw))) {
              score += 6;
              break;
            }
          }
        }
      }

      // 4. Overlap with specific BUILTIN_CATALOG items in this garden
      const items = BUILTIN_BY_GARDEN.get(voice.garden) ?? [];
      for (const item of items) {
        const itemTokens = new Set([
          ...tokenizeProvenance(item.title),
          ...tokenizeProvenance(item.creator),
          ...item.tags.map(t => t.toLowerCase()),
        ]);
        let itemHit = 0;
        for (const tok of allTokens) {
          if (itemTokens.has(tok)) itemHit += 8;
        }
        if (itemHit > bestItemScore) {
          bestItemScore = itemHit;
          bestItem = item;
        }
      }
      if (bestItemScore > 0 && bestItemScore < 100) {
        score += Math.min(24, bestItemScore);
      }
    }

    if (score > 0) {
      scored.push({ voice, score, order: idx, matchedItem: bestItem });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.order - b.order);

  return scored.slice(0, limit).map(({ voice, matchedItem }) => {
    const fallbackItem = matchedItem ?? BUILTIN_BY_GARDEN.get(voice.garden)?.[0];
    return {
      handle: voice.handle,
      name: voice.name,
      slug: voice.slug,
      title: voice.title,
      cover: safeSelfCover(fallbackItem),
      blockId: fallbackItem?.id ?? voice.slug,
      why: voice.why,
      url: `/explore?garden=${encodeURIComponent(voice.garden)}`,
      curated: true,
    };
  });
}
