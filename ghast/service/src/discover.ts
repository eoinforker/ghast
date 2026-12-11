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

export interface DiscoveryResponse {
  gardens: StaffGardenMeta[];
  items: DiscoveryItem[];
  arenaChannels: ArenaChannelHit[];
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

/** Combined visual/chromatic + thematic similarity score (higher = closer, 0..~1.15). */
export function similarityScore(target: DiscoveryItem, candidate: DiscoveryItem): number {
  let colorScore = 0;
  if (target.palette.length && candidate.palette.length) {
    const targetLabs = target.palette.map(hexToLab);
    const candLabs = candidate.palette.map(hexToLab);
    // Compare target's dominant swatch against candidate's palette + cross-palette min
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
  const gardenBonus = target.garden && candidate.garden && target.garden === candidate.garden ? 0.14 : 0;
  const kindBonus = target.kind === candidate.kind ? 0.04 : 0;
  return colorScore * 0.58 + tagScore * 0.38 + gardenBonus + kindBonus;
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

const BUILTIN_SEEDS: readonly BuiltInSeed[] = [
  // ---- @light (7) ----
  {
    id: 'disc-light-moonrise',
    garden: 'light',
    title: 'Moonrise',
    creator: 'George Inness',
    sourceUrl: 'https://www.artic.edu/artworks/64754',
    thumbRaw: articThumb('4425984b-e241-6413-1404-cdac0fb06518'),
    mediaRaw: articFull('4425984b-e241-6413-1404-cdac0fb06518'),
    width: 843, height: 1011,
    palette: ['#b5670e', '#2d241b', '#e2b66d'],
    tags: ['light', 'moon', 'dusk', 'amber', 'landscape', 'glow'],
  },
  {
    id: 'disc-light-window',
    garden: 'light',
    title: 'The Girl by the Window',
    creator: 'Edvard Munch',
    sourceUrl: 'https://www.artic.edu/artworks/154235',
    thumbRaw: articThumb('d7df2633-3b40-f570-c906-211503a37cde'),
    mediaRaw: articFull('d7df2633-3b40-f570-c906-211503a37cde'),
    width: 843, height: 1246,
    palette: ['#356b9c', '#1c2b3c', '#d8c59e'],
    tags: ['light', 'window', 'blue', 'night', 'interior', 'shadow'],
  },
  {
    id: 'disc-light-moon-night',
    garden: 'light',
    title: 'The Moon at Night',
    creator: 'George Inness',
    sourceUrl: 'https://www.artic.edu/artworks/64745',
    thumbRaw: articThumb('ee3eaad2-d2f4-5f04-9fb0-db581bc1d06d'),
    mediaRaw: articFull('ee3eaad2-d2f4-5f04-9fb0-db581bc1d06d'),
    width: 843, height: 689,
    palette: ['#93720b', '#201e17', '#d8c37c'],
    tags: ['light', 'night', 'moon', 'ochre', 'shadow', 'atmosphere'],
  },
  {
    id: 'disc-light-saint-lazare',
    garden: 'light',
    title: 'Arrival of the Normandy Train, Gare Saint-Lazare',
    creator: 'Claude Monet',
    sourceUrl: 'https://www.artic.edu/artworks/16571',
    thumbRaw: articThumb('0f1cc0e0-e42e-be16-3f71-2022da38cb93'),
    mediaRaw: articFull('0f1cc0e0-e42e-be16-3f71-2022da38cb93'),
    width: 843, height: 632,
    palette: ['#853429', '#5a738a', '#d7d5cc'],
    tags: ['light', 'steam', 'train', 'atmosphere', 'sky', 'paris'],
  },
  {
    id: 'disc-light-rainy-day',
    garden: 'light',
    title: 'Paris Street; Rainy Day',
    creator: 'Gustave Caillebotte',
    sourceUrl: 'https://www.artic.edu/artworks/20684',
    thumbRaw: articThumb('f8fd76e9-c396-5678-36ed-6a348c904d27'),
    mediaRaw: articFull('f8fd76e9-c396-5678-36ed-6a348c904d27'),
    width: 843, height: 655,
    palette: ['#708494', '#31373d', '#cfc9be'],
    tags: ['light', 'rain', 'street', 'overcast', 'cobblestone', 'paris'],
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
    thumbRaw: articThumb('c047003a-949c-a581-7c5a-2c415e8cac75'),
    mediaRaw: articFull('c047003a-949c-a581-7c5a-2c415e8cac75'),
    width: 843, height: 540,
    palette: ['#2b4a6e', '#6f7f8a', '#e6dfd0'],
    tags: ['light', 'mist', 'morning', 'fog', 'blue', 'atmosphere'],
  },

  // ---- @architecture (7) ----
  {
    id: 'disc-arch-sullivan-grille',
    garden: 'architecture',
    title: 'Elevator Grille from the Chicago Stock Exchange',
    creator: 'Louis H. Sullivan',
    sourceUrl: 'https://www.artic.edu/artworks/43975',
    thumbRaw: articThumb('8a8d5233-306d-8884-b931-ec45f1d0334b'),
    mediaRaw: articFull('8a8d5233-306d-8884-b931-ec45f1d0334b'),
    width: 843, height: 667,
    palette: ['#5e574e', '#262422', '#cfc9be'],
    tags: ['architecture', 'ironwork', 'ornament', 'chicago', 'metal', 'geometry'],
  },
  {
    id: 'disc-arch-gage-spandrel',
    garden: 'architecture',
    title: 'Spandrel Panel from the Gage Building',
    creator: 'Louis H. Sullivan',
    sourceUrl: 'https://www.artic.edu/artworks/20792',
    thumbRaw: articThumb('a1144c39-6d31-9689-b3ee-4caf1c525055'),
    mediaRaw: articFull('a1144c39-6d31-9689-b3ee-4caf1c525055'),
    width: 843, height: 636,
    palette: ['#6d6963', '#2e2c2a', '#d8d5ce'],
    tags: ['architecture', 'facade', 'ornament', 'relief', 'chicago', 'foliate'],
  },
  {
    id: 'disc-arch-burnham-park',
    garden: 'architecture',
    title: 'Plan of Chicago, Plate 63, Plan of a Proposed Park',
    creator: 'Daniel Hudson Burnham',
    sourceUrl: 'https://www.artic.edu/artworks/196328',
    thumbRaw: articThumb('d06f6bb3-018a-b1de-7e9e-b5ff2986e974'),
    mediaRaw: articFull('d06f6bb3-018a-b1de-7e9e-b5ff2986e974'),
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
    thumbRaw: articThumb('ea2df1f7-908c-0640-ef70-294a88d99d87'),
    mediaRaw: articFull('ea2df1f7-908c-0640-ef70-294a88d99d87'),
    width: 843, height: 824,
    palette: ['#5d86cf', '#c9a653', '#2d3b54'],
    tags: ['architecture', 'dome', 'drawing', 'cobalt', 'gold', 'ornament'],
  },
  {
    id: 'disc-arch-stewart-elevation',
    garden: 'architecture',
    title: 'Stewart-Bentley Building, Elevation',
    creator: 'Carter, Drake and Wight',
    sourceUrl: 'https://www.artic.edu/artworks/90267',
    thumbRaw: articThumb('f16a84b0-9cbc-8c89-4e9d-99517c370330'),
    mediaRaw: articFull('f16a84b0-9cbc-8c89-4e9d-99517c370330'),
    width: 843, height: 1004,
    palette: ['#87837b', '#383633', '#e2dfd7'],
    tags: ['architecture', 'elevation', 'facade', 'drawing', 'linework', 'chicago'],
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

  // ---- @film (7 verified short open-license Wikimedia Commons WebM loops) ----
  {
    id: 'disc-film-iceland-waves',
    garden: 'film',
    title: 'Ocean Waves at Laekjavik Beach, Iceland',
    creator: 'Wikimedia Commons',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Ocean_waves_at_L%C3%A6kjavik_beach,_Iceland.webm',
    kind: 'video',
    thumbRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/9b/Ocean_waves_at_L%C3%A6kjavik_beach%2C_Iceland.webm/960px-Ocean_waves_at_L%C3%A6kjavik_beach%2C_Iceland.webm.jpg',
    posterRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/9b/Ocean_waves_at_L%C3%A6kjavik_beach%2C_Iceland.webm/960px-Ocean_waves_at_L%C3%A6kjavik_beach%2C_Iceland.webm.jpg',
    mediaRaw: 'https://upload.wikimedia.org/wikipedia/commons/9/9b/Ocean_waves_at_L%C3%A6kjavik_beach%2C_Iceland.webm',
    width: 1920, height: 1080,
    palette: ['#2e4756', '#7e939e', '#d9e0e3'],
    tags: ['film', 'video', 'ocean', 'waves', 'iceland', 'water', 'loop'],
  },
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
    tags: ['film', 'video', 'waves', 'sea', 'coast', 'water', 'loop'],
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

  // ---- @print (7) ----
  {
    id: 'disc-print-great-wave',
    garden: 'print',
    title: 'Under the Wave off Kanagawa',
    creator: 'Katsushika Hokusai',
    sourceUrl: 'https://www.artic.edu/artworks/24645',
    thumbRaw: articThumb('b3974542-b9b4-7568-fc4b-966738f61d78'),
    mediaRaw: articFull('b3974542-b9b4-7568-fc4b-966738f61d78'),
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
    thumbRaw: articThumb('bbb6d024-f931-2e2f-eb95-750991834b1c'),
    mediaRaw: articFull('bbb6d024-f931-2e2f-eb95-750991834b1c'),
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
    thumbRaw: articThumb('7e3923a9-e254-8d3f-b377-68d86f6083df'),
    mediaRaw: articFull('7e3923a9-e254-8d3f-b377-68d86f6083df'),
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
    thumbRaw: articThumb('880f5bf5-4675-c0aa-2e39-1eec70e6c9df'),
    mediaRaw: articFull('880f5bf5-4675-c0aa-2e39-1eec70e6c9df'),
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
    thumbRaw: articThumb('56008e6a-8647-b265-8a42-cff562c560f8'),
    mediaRaw: articFull('56008e6a-8647-b265-8a42-cff562c560f8'),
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
    thumbRaw: articThumb('c8586651-ca04-0f5b-c312-5cbf059bb276'),
    mediaRaw: articFull('c8586651-ca04-0f5b-c312-5cbf059bb276'),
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
    thumbRaw: articThumb('9bf21a68-9419-5128-8513-2e07712d5e25'),
    mediaRaw: articFull('9bf21a68-9419-5128-8513-2e07712d5e25'),
    width: 843, height: 1169,
    palette: ['#d68f24', '#23201b', '#e7d5a8'],
    tags: ['print', 'poster', 'woodcut', 'expressionism', 'ochre', 'type'],
  },

  // ---- @interiors (7) ----
  {
    id: 'disc-interiors-bedroom',
    garden: 'interiors',
    title: 'The Bedroom',
    creator: 'Vincent van Gogh',
    sourceUrl: 'https://www.artic.edu/artworks/28560',
    thumbRaw: articThumb('6644829f-f292-c5c4-a73c-0356a6fdbf0d'),
    mediaRaw: articFull('6644829f-f292-c5c4-a73c-0356a6fdbf0d'),
    width: 843, height: 660,
    palette: ['#8f6a1e', '#5878a8', '#b8422b'],
    tags: ['interiors', 'room', 'bedroom', 'furniture', 'cobalt', 'warm'],
  },
  {
    id: 'disc-interiors-mackintosh-chair',
    garden: 'interiors',
    title: 'Armchair',
    creator: 'Charles Rennie Mackintosh',
    sourceUrl: 'https://www.artic.edu/artworks/156437',
    thumbRaw: articThumb('cd3366aa-fcf9-846d-a999-80eaaf8f793a'),
    mediaRaw: articFull('cd3366aa-fcf9-846d-a999-80eaaf8f793a'),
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
    thumbRaw: articThumb('6482a473-ac30-302b-5ad5-c395376ee545'),
    mediaRaw: articFull('6482a473-ac30-302b-5ad5-c395376ee545'),
    width: 843, height: 1032,
    palette: ['#67696e', '#2c2926', '#dad7d0'],
    tags: ['interiors', 'chair', 'furniture', 'geometry', 'wood', 'modernism'],
  },
  {
    id: 'disc-interiors-georgian-dining',
    garden: 'interiors',
    title: 'English Dining Room of the Georgian Period',
    creator: 'Narcissa Thorne',
    sourceUrl: 'https://www.artic.edu/artworks/43714',
    thumbRaw: articThumb('0a2d277c-34e2-8c29-e142-4daea2546217'),
    mediaRaw: articFull('0a2d277c-34e2-8c29-e142-4daea2546217'),
    width: 843, height: 576,
    palette: ['#cab054', '#5c4b37', '#e3d9c5'],
    tags: ['interiors', 'room', 'dining', 'miniature', 'sunlight', 'wood'],
  },
  {
    id: 'disc-interiors-french-boudoir',
    garden: 'interiors',
    title: 'French Bathroom and Boudoir',
    creator: 'Narcissa Thorne',
    sourceUrl: 'https://www.artic.edu/artworks/43768',
    thumbRaw: articThumb('5663045a-4348-200a-967c-1dea1cb4580d'),
    mediaRaw: articFull('5663045a-4348-200a-967c-1dea1cb4580d'),
    width: 843, height: 550,
    palette: ['#bda670', '#63756d', '#e8e0cf'],
    tags: ['interiors', 'room', 'plaster', 'mirror', 'light', 'paneling'],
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
    thumbRaw: articThumb('fc0920e9-d795-e275-b9d7-3306220b8b0a'),
    mediaRaw: articFull('fc0920e9-d795-e275-b9d7-3306220b8b0a'),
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
    thumbRaw: articThumb('e0a001cb-9709-c66b-4ae3-814feacae737'),
    mediaRaw: articFull('e0a001cb-9709-c66b-4ae3-814feacae737'),
    width: 843, height: 666,
    palette: ['#878b92', '#35373b', '#e2e4e6'],
    tags: ['objects', 'metalwork', 'silver', 'industrial', 'geometry', 'dresser'],
  },
  {
    id: 'disc-objects-makuzu-bowl',
    garden: 'objects',
    title: 'Glazed Porcelain Bowl',
    creator: 'Kozan Makuzu',
    sourceUrl: 'https://www.artic.edu/artworks/142525',
    thumbRaw: articThumb('ec080b84-54f1-2724-a42b-3dc9485cde2b'),
    mediaRaw: articFull('ec080b84-54f1-2724-a42b-3dc9485cde2b'),
    width: 843, height: 479,
    palette: ['#158478', '#2a4743', '#cfe0db'],
    tags: ['objects', 'ceramic', 'bowl', 'teal', 'glaze', 'japan'],
  },
  {
    id: 'disc-objects-oribe-ewer',
    garden: 'objects',
    title: 'Oribe-Type Ewer',
    creator: 'Japanese Studio',
    sourceUrl: 'https://www.artic.edu/artworks/9512',
    thumbRaw: articThumb('2e28c794-3fed-bd00-ed01-64c46cee9b7e'),
    mediaRaw: articFull('2e28c794-3fed-bd00-ed01-64c46cee9b7e'),
    width: 843, height: 1054,
    palette: ['#ca9e62', '#3d6347', '#3c2d20'],
    tags: ['objects', 'ceramic', 'ewer', 'stoneware', 'vessel', 'craft'],
  },
  {
    id: 'disc-objects-raku-bowl',
    garden: 'objects',
    title: 'Red Raku Tea Bowl',
    creator: 'Japanese Studio',
    sourceUrl: 'https://www.artic.edu/artworks/2344',
    thumbRaw: articThumb('bb506af3-7677-b443-c8b0-431ddcc077c4'),
    mediaRaw: articFull('bb506af3-7677-b443-c8b0-431ddcc077c4'),
    width: 843, height: 627,
    palette: ['#9a301d', '#3e271f', '#d5b99e'],
    tags: ['objects', 'ceramic', 'tea-bowl', 'terracotta', 'glaze', 'raku'],
  },
  {
    id: 'disc-objects-stoneware-bowl',
    garden: 'objects',
    title: 'Ash-Glazed Tea Bowl',
    creator: 'Japanese Studio',
    sourceUrl: 'https://www.artic.edu/artworks/20392',
    thumbRaw: articThumb('61b66906-0e3d-cdbb-2012-1ea21731608c'),
    mediaRaw: articFull('61b66906-0e3d-cdbb-2012-1ea21731608c'),
    width: 843, height: 605,
    palette: ['#9f9c95', '#55524b', '#dedbd3'],
    tags: ['objects', 'ceramic', 'tea-bowl', 'stoneware', 'minimal', 'craft'],
  },
  {
    id: 'disc-objects-faberge-chair',
    garden: 'objects',
    title: 'Miniature Chair',
    creator: 'House of Faberge',
    sourceUrl: 'https://clevelandart.org/art/1966.454',
    thumbRaw: 'https://openaccess-cdn.clevelandart.org/1966.454/1966.454_web.jpg',
    mediaRaw: 'https://openaccess-cdn.clevelandart.org/1966.454/1966.454_web.jpg',
    width: 669, height: 893,
    palette: ['#c8a556', '#8a3c35', '#dfd7c8'],
    tags: ['objects', 'metalwork', 'gold', 'enamel', 'miniature', 'craft'],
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
    title: 'Water Lilies',
    creator: 'Claude Monet',
    sourceUrl: 'https://www.artic.edu/artworks/16568',
    thumbRaw: articThumb('3c27b499-af56-f0d5-93b5-a7f2f1ad5813'),
    mediaRaw: articFull('3c27b499-af56-f0d5-93b5-a7f2f1ad5813'),
    width: 843, height: 810,
    palette: ['#387085', '#4c7557', '#d9c6c2'],
    tags: ['nature', 'water', 'pond', 'lilies', 'green', 'impressionism'],
  },
  {
    id: 'disc-nature-sainte-adresse',
    garden: 'nature',
    title: 'The Beach at Sainte-Adresse',
    creator: 'Claude Monet',
    sourceUrl: 'https://www.artic.edu/artworks/14598',
    thumbRaw: articThumb('95be2572-b53d-8e7b-abc9-10eb48d4fa5d'),
    mediaRaw: articFull('95be2572-b53d-8e7b-abc9-10eb48d4fa5d'),
    width: 843, height: 623,
    palette: ['#304f6e', '#7e93a8', '#c6b89e'],
    tags: ['nature', 'beach', 'sea', 'clouds', 'coast', 'blue'],
  },
  {
    id: 'disc-nature-mountain-brook',
    garden: 'nature',
    title: 'Mountain Brook',
    creator: 'Albert Bierstadt',
    sourceUrl: 'https://www.artic.edu/artworks/146701',
    thumbRaw: articThumb('d55b0cfc-0716-d6cd-3b38-5742903ce046'),
    mediaRaw: articFull('d55b0cfc-0716-d6cd-3b38-5742903ce046'),
    width: 843, height: 1035,
    palette: ['#a18253', '#354a36', '#d6cdb9'],
    tags: ['nature', 'forest', 'stream', 'mountain', 'trees', 'green'],
  },
  {
    id: 'disc-nature-cranes-pine',
    garden: 'nature',
    title: 'Cranes on Snow-Covered Pine',
    creator: 'Katsushika Hokusai',
    sourceUrl: 'https://www.artic.edu/artworks/21720',
    thumbRaw: articThumb('cc5fce96-3635-35da-e7fd-a68f4b2a26c3'),
    mediaRaw: articFull('cc5fce96-3635-35da-e7fd-a68f4b2a26c3'),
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
    thumbRaw: articThumb('30bad0c6-221f-b282-850d-6777540ef8ad'),
    mediaRaw: articFull('30bad0c6-221f-b282-850d-6777540ef8ad'),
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

  // ---- @type (7) ----
  {
    id: 'disc-type-caslon-specimen',
    garden: 'type',
    title: 'A Specimen by William Caslon (1734)',
    creator: 'William Caslon',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:A_Specimen_by_William_Caslon.jpg',
    thumbRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/45/A_Specimen_by_William_Caslon.jpg/960px-A_Specimen_by_William_Caslon.jpg',
    mediaRaw: 'https://upload.wikimedia.org/wikipedia/commons/4/45/A_Specimen_by_William_Caslon.jpg',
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
    thumbRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/7/75/Manuale-Tipografico1.jpg/960px-Manuale-Tipografico1.jpg',
    mediaRaw: 'https://upload.wikimedia.org/wikipedia/commons/7/75/Manuale-Tipografico1.jpg',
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
    thumbRaw: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/13/Beat_the_Whites_with_the_Red_Wedge.jpg/960px-Beat_the_Whites_with_the_Red_Wedge.jpg',
    mediaRaw: 'https://upload.wikimedia.org/wikipedia/commons/1/13/Beat_the_Whites_with_the_Red_Wedge.jpg',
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
    thumbRaw: 'https://upload.wikimedia.org/wikipedia/commons/a/a0/Byrne-29.png',
    mediaRaw: 'https://upload.wikimedia.org/wikipedia/commons/a/a0/Byrne-29.png',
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
    thumbRaw: articThumb('bbce6294-5b62-1fa1-2be1-31f4ad5831d5'),
    mediaRaw: articFull('bbce6294-5b62-1fa1-2be1-31f4ad5831d5'),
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
    thumbRaw: articThumb('01ec9b8a-22e1-06b9-ed58-e1f27cba3adc'),
    mediaRaw: articFull('01ec9b8a-22e1-06b9-ed58-e1f27cba3adc'),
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
    thumbRaw: articThumb('b8db88e1-3b96-b4c2-2fbc-8128644d2413'),
    mediaRaw: articFull('b8db88e1-3b96-b4c2-2fbc-8128644d2413'),
    width: 843, height: 1315,
    palette: ['#c3a96b', '#332e26', '#ebe4d2'],
    tags: ['type', 'alphabet', 'italic', 'lettering', 'specimen', 'engraving'],
  },
];

export const BUILTIN_CATALOG: readonly DiscoveryItem[] = BUILTIN_SEEDS.map(s => ({
  id: s.id,
  title: s.title,
  creator: s.creator,
  source: 'staff',
  sourceLabel: `@${s.garden}`,
  sourceUrl: s.sourceUrl,
  kind: s.kind ?? 'image',
  thumbUrl: mediaProxyUrl(s.thumbRaw),
  mediaUrl: mediaProxyUrl(s.mediaRaw),
  ...(s.posterRaw ? { posterUrl: mediaProxyUrl(s.posterRaw) } : {}),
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

async function fetchArena(
  fetcher: typeof fetch,
  userAgent: string,
  q: string,
  garden: GardenHandle | undefined,
  timeoutMs: number,
): Promise<{ items: DiscoveryItem[]; channels: ArenaChannelHit[] }> {
  const headers = { accept: 'application/json', 'user-agent': userAgent };
  const [blocksData, channelsData] = await Promise.all([
    fetchJsonTimed(fetcher, `${ARENA_API}/v2/search/blocks?q=${encodeURIComponent(q)}&per=12`, headers, timeoutMs),
    fetchJsonTimed(fetcher, `${ARENA_API}/v2/search/channels?q=${encodeURIComponent(q)}&per=6`, headers, timeoutMs),
  ]);

  const items: DiscoveryItem[] = [];
  const blocks: unknown[] = Array.isArray(blocksData?.blocks) ? blocksData.blocks : [];
  for (const row of blocks) {
    if (!row || typeof row !== 'object') continue;
    const b = row as Record<string, any>;
    const id = typeof b.id === 'number' && Number.isInteger(b.id) && b.id > 0 ? b.id : 0;
    const img = b.image;
    const thumbRaw = typeof img?.display?.url === 'string' ? img.display.url
      : typeof img?.thumb?.url === 'string' ? img.thumb.url : '';
    const mediaRaw = typeof img?.large?.url === 'string' ? img.large.url
      : typeof img?.original?.url === 'string' ? img.original.url : thumbRaw;
    const safeThumb = discoverMediaTarget(thumbRaw);
    const safeMedia = discoverMediaTarget(mediaRaw) ?? safeThumb;
    if (!id || !safeThumb || !safeMedia) continue;
    // Ensure Are.na image URLs are strictly on Are.na picture hosts
    let thumbHost = '', mediaHost = '';
    try { thumbHost = new URL(safeThumb).hostname.toLowerCase(); mediaHost = new URL(safeMedia).hostname.toLowerCase(); } catch { continue; }
    if (!ARENA_PICTURE_HOSTS.has(thumbHost) || !ARENA_PICTURE_HOSTS.has(mediaHost)) continue;
    const title = (typeof b.title === 'string' && b.title.trim() ? b.title.trim()
      : typeof b.generated_title === 'string' && b.generated_title.trim() ? b.generated_title.trim()
        : 'Untitled block').slice(0, 180);
    const creator = (typeof b.user?.username === 'string' && b.user.username.trim() ? b.user.username.trim()
      : typeof b.user?.full_name === 'string' && b.user.full_name.trim() ? b.user.full_name.trim()
        : 'Are.na').slice(0, 120);
    items.push({
      id: `disc-arena-${id}`,
      title,
      creator,
      source: 'arena',
      sourceLabel: 'Are.na',
      sourceUrl: `https://www.are.na/block/${id}`,
      kind: 'image',
      thumbUrl: arenaPictureUrl(safeThumb),
      mediaUrl: arenaPictureUrl(safeMedia),
      palette: [],
      tags: cleanTags(['arena', garden ?? '', ...q.toLowerCase().split(/\s+/)]),
      ...(garden ? { garden } : {}),
    });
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
): Promise<DiscoveryItem[]> {
  const gsrsearch = kind === 'video' ? `filetype:video ${q}` : `filetype:bitmap ${q}`;
  const endpoint = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(gsrsearch)}&gsrlimit=12&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=640&format=json`;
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
    const mediaRaw = normalizeWikimediaUrl(info.url);
    const thumbRaw = normalizeWikimediaUrl(info.thumburl) ?? (kind === 'image' ? mediaRaw : null);
    if (!mediaRaw || !thumbRaw) continue;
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
  'staff', 'arena', 'artic', 'cleveland', 'wikimedia', 'pexels', 'unsplash', 'pixabay',
]);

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

function queryMatchesItem(item: DiscoveryItem, q: string): number {
  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return 1;
  const title = item.title.toLowerCase();
  const creator = item.creator.toLowerCase();
  const garden = (item.garden ?? '').toLowerCase();
  const label = item.sourceLabel.toLowerCase();
  const tags = item.tags.map(t => t.toLowerCase());
  let score = 0;
  for (const tok of tokens) {
    if (title.includes(tok)) score += 3;
    else if (tags.some(t => t.includes(tok))) score += 2.5;
    else if (creator.includes(tok)) score += 2;
    else if (garden === tok || label.includes(tok)) score += 1.5;
  }
  return score;
}

/** Round-robin interleave across gardens so the default Explore feed showcases all 8 gardens evenly. */
function balanceByGarden(items: DiscoveryItem[]): DiscoveryItem[] {
  const buckets = new Map<string, DiscoveryItem[]>();
  for (const g of STAFF_GARDENS) buckets.set(g.handle, []);
  buckets.set('_other', []);
  for (const item of items) {
    const k = item.garden && buckets.has(item.garden) ? item.garden : '_other';
    buckets.get(k)!.push(item);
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
      } catch {
        /* read-only or pre-created */
      }
    })());

  async function loadDbItems(garden?: GardenHandle, filmOnly?: boolean): Promise<DiscoveryItem[]> {
    await ensureTable();
    try {
      const conds: string[] = [];
      const vals: unknown[] = [];
      if (garden) { conds.push('garden = ?'); vals.push(garden); }
      if (filmOnly) { conds.push("kind = 'video'"); }
      const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
      const rows = (await d.db.prepare(`SELECT * FROM discovery_items ${where} ORDER BY created_at DESC, id ASC LIMIT 500`).bind(...vals).all<DiscoveryRow>()).results;
      return rows.map(rowToItem).filter((x): x is DiscoveryItem => x !== null);
    } catch {
      return [];
    }
  }

  async function loadDbGardenCounts(): Promise<Map<string, number>> {
    await ensureTable();
    const map = new Map<string, number>();
    try {
      const rows = (await d.db.prepare("SELECT garden, COUNT(*) AS n FROM discovery_items WHERE garden != '' GROUP BY garden").all<{ garden: string; n: number }>()).results;
      for (const r of rows) map.set(r.garden, Number(r.n) || 0);
    } catch {
      /* ignore */
    }
    return map;
  }

  async function buildGardenList(): Promise<StaffGardenMeta[]> {
    const dbCounts = await loadDbGardenCounts();
    const builtInCounts = new Map<string, number>();
    const builtInCovers = new Map<string, StaffGardenCover[]>();
    for (const item of BUILTIN_CATALOG) {
      if (!item.garden) continue;
      builtInCounts.set(item.garden, (builtInCounts.get(item.garden) ?? 0) + 1);
      const list = builtInCovers.get(item.garden) ?? [];
      if (list.length < 3) {
        const thumbUrl = item.posterUrl || item.thumbUrl;
        if (thumbUrl) {
          list.push({
            thumbUrl,
            title: item.title,
            ...(item.palette[0] ? { palette: item.palette[0] } : {}),
          });
          builtInCovers.set(item.garden, list);
        }
      }
    }
    return STAFF_GARDENS.map(g => ({
      handle: g.handle,
      title: g.title,
      note: g.note,
      palette: [...g.palette] as [string, string, string],
      tags: [...g.tags],
      defaultQuery: g.defaultQuery,
      count: (builtInCounts.get(g.handle) ?? 0) + (dbCounts.get(g.handle) ?? 0),
      covers: builtInCovers.get(g.handle) ?? [],
    }));
  }

  async function handleMediaProxy(req: Request, url: URL): Promise<Response> {
    if (req.method !== 'GET') return say(405, 'Only reading is allowed from discovery media.');
    const target = discoverMediaTarget(url.searchParams.get('u'));
    if (!target) return say(400, 'That discovery media address isn’t allowed.');
    await d.hit(req, 'arenaIP');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(timeoutMs * 2, 10_000));
    let res: Response;
    try {
      res = await d.fetch(target, {
        method: 'GET',
        redirect: 'manual',
        headers: { accept: 'image/*,video/*', 'user-agent': d.userAgent },
        signal: controller.signal,
      });
    } catch {
      clearTimeout(timer);
      return say(502, 'That media file couldn’t be fetched.');
    }
    clearTimeout(timer);

    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel().catch(() => {});
      return say(502, 'The media host sent Ghast somewhere else.');
    }
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!res.ok || !ALLOWED_MEDIA_TYPES.has(type)) {
      await res.body?.cancel().catch(() => {});
      return say(res.status === 404 ? 404 : res.ok ? 415 : 502, 'That media file couldn’t be fetched.');
    }
    const body = await upTo(res, MEDIA_MAX);
    if (!body) return say(413, 'That media file is over 25 MB.');
    return new Response(body as BodyInit, {
      status: 200,
      headers: {
        'content-type': type,
        'cache-control': 'public, max-age=86400',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox",
      },
    });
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
    const rawLimit = Number(url.searchParams.get('limit') ?? '36');
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(60, Math.round(rawLimit))) : 36;

    const gardens = await buildGardenList();
    const gardenMeta = garden ? gardens.find(g => g.handle === garden) : undefined;

    // Similarity mode: find target across built-in catalog + D1 and rank all local items by CIELAB + Jaccard tags.
    if (similarId) {
      const dbAll = await loadDbItems();
      const pool = dedupeItems([...BUILTIN_CATALOG, ...dbAll]);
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
      return new Response(JSON.stringify({ gardens, items: ranked.slice(0, limit), arenaChannels: [] } satisfies DiscoveryResponse), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' },
      });
    }

    // 1. Local Curated Staff Gardens + D1 discovery_items (instant, works offline)
    const wantLocal = source !== 'arena';
    let localItems: DiscoveryItem[] = [];
    if (wantLocal) {
      const dbItems = await loadDbItems(garden, source === 'film');
      const builtInFiltered = BUILTIN_CATALOG.filter(i =>
        (!garden || i.garden === garden) &&
        (source !== 'film' || i.kind === 'video') &&
        (source !== 'open' || i.kind === 'image'),
      );
      const mergedLocal = dedupeItems([...dbItems, ...builtInFiltered]);
      if (q) {
        localItems = mergedLocal
          .map(item => ({ item, score: queryMatchesItem(item, q) }))
          .filter(x => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .map(x => x.item);
      } else {
        localItems = garden ? mergedLocal : balanceByGarden(mergedLocal);
      }
    }

    // 2. Live Federated Upstream Sources (parallel, 4s timeout each, graceful fallback)
    const arenaChannels: ArenaChannelHit[] = [];
    const upstreamItems: DiscoveryItem[] = [];
    const shouldFederate = source !== 'gardens' && (Boolean(q) || Boolean(garden) || source === 'arena' || source === 'film' || source === 'open');

    if (shouldFederate) {
      const effectiveQ = q || gardenMeta?.defaultQuery || (
        source === 'film' ? 'waves clouds rain' : source === 'arena' ? 'visual archive design' : 'architecture light print'
      );
      const tasks: Promise<void>[] = [];

      // Art Institute of Chicago CC0
      if (source === 'all' || source === 'open') {
        if (garden !== 'film') {
          tasks.push(
            fetchArtic(d.fetch, d.userAgent, effectiveQ, garden, timeoutMs).then(list => {
              upstreamItems.push(...list);
            }),
          );
        }
      }

      // Cleveland Museum of Art CC0
      if (source === 'all' || source === 'open') {
        if (garden !== 'film') {
          tasks.push(
            fetchCleveland(d.fetch, d.userAgent, effectiveQ, garden, timeoutMs).then(list => {
              upstreamItems.push(...list);
            }),
          );
        }
      }

      // Live Are.na Public Search Pass-Through
      if (source === 'all' || source === 'arena') {
        tasks.push(
          fetchArena(d.fetch, d.userAgent, effectiveQ, garden, timeoutMs).then(res => {
            upstreamItems.push(...res.items);
            arenaChannels.push(...res.channels);
          }),
        );
      }

      // Wikimedia Commons Open Media (videos for film, photos for open/search)
      if (source === 'film' || garden === 'film') {
        tasks.push(
          fetchWikimedia(d.fetch, d.userAgent, effectiveQ, 'video', garden ?? 'film', timeoutMs).then(list => {
            upstreamItems.push(...list);
          }),
        );
      } else if (q && (source === 'all' || source === 'open')) {
        tasks.push(
          fetchWikimedia(d.fetch, d.userAgent, effectiveQ, 'image', garden, timeoutMs).then(list => {
            upstreamItems.push(...list);
          }),
        );
      }

      // Optional Pexels / Pixabay / Unsplash API Hooks (only active when secrets are configured)
      if (d.pexelsKey) {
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
      if (d.pixabayKey && source !== 'arena') {
        const pixKind = source === 'film' || garden === 'film' ? 'video' : 'image';
        tasks.push(
          fetchPixabay(d.fetch, d.userAgent, d.pixabayKey, effectiveQ, pixKind, garden, timeoutMs).then(list => {
            upstreamItems.push(...list);
          }),
        );
      }
      if (d.unsplashKey && source !== 'film' && garden !== 'film' && source !== 'arena') {
        tasks.push(
          fetchUnsplash(d.fetch, d.userAgent, d.unsplashKey, effectiveQ, garden, timeoutMs).then(list => {
            upstreamItems.push(...list);
          }),
        );
      }

      await Promise.allSettled(tasks);
    }

    // 3. Merge, deduplicate, and optionally rank/filter by CIELAB ΔE colour distance
    let items = dedupeItems([...localItems, ...upstreamItems]);
    if (source === 'film') {
      items = items.filter(i => i.kind === 'video');
    }

    if (colorHex) {
      const targetLab = hexToLab(colorHex);
      const scored = items
        .map(item => ({ item, dist: paletteDistance(item.palette, targetLab) }))
        .filter(x => Number.isFinite(x.dist))
        .sort((a, b) => a.dist - b.dist);
      const close = scored.filter(x => x.dist <= 48);
      items = (close.length >= 4 ? close : scored).map(x => x.item);
    }

    const payload: DiscoveryResponse = {
      gardens,
      items: items.slice(0, limit),
      arenaChannels: arenaChannels.slice(0, 6),
    };

    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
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
