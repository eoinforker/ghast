// Cross-garden provenance ("Also kept in...") across public Ghast rooms and Day-1 tastemaker gardens.
//
// Matches across 3 live signals on public, non-taken-down rooms of non-suspended users:
// 1. Exact SHA-256 media file hash (`blocks.file`)
// 2. Canonicalized URL (`blocks.link`, lowercased host, no trailing slash, tracking params stripped)
// 3. Lineage `via` (`<handle>/<slug>/<id>` -> original block + sibling keeps)
//
// When fewer than 4 live user gardens match, merges curated Day-1 tastemaker hits from `./discover`.

import type { DB, PublicBlock, RateName } from './app';
import { findTastemakerProvenance } from './discover';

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

export interface ProvenanceDeps {
  db: DB;
  one: <T = any>(sql: string, ...v: unknown[]) => Promise<T | null>;
  many: <T = any>(sql: string, ...v: unknown[]) => Promise<T[]>;
  hit: (req: Request, name: RateName, subject?: string) => Promise<void>;
  fail: (status: number, message: string, extra?: Record<string, unknown>) => never;
  json: (data: unknown, status?: number, headers?: Record<string, string>) => Response;
}

const HASH = /^[a-f0-9]{64}$/;
const HANDLE = /^[a-z0-9][a-z0-9-]{1,29}$/;
const TRACKING_PARAMS = new Set(['ref', 'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'igshid']);
const PUBLIC_CACHE = { 'cache-control': 'public, max-age=60, stale-while-revalidate=300' };

const clip = (v: unknown, max: number) => (typeof v === 'string' ? v : '').slice(0, max);
const validHash = (v: unknown): v is string => typeof v === 'string' && HASH.test(v);
const chunks = <T>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const marks = (n: number) => Array(n).fill('?').join(', ');
const escLike = (s: string) => s.replace(/[\\%_]/g, '\\$&');
const gardenKey = (handle: string, slug: string) => `${handle.toLowerCase()}/${slug.toLowerCase()}`;

/**
 * Canonicalizes an HTTP(S) URL for cross-garden matching:
 * lowercase protocol & host, strip trailing slash, strip hash, remove utm_* / ref / fbclid tracking params, sort remaining params.
 */
export function canonicalizeLink(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  let u: URL;
  try { u = new URL(trimmed); } catch { return ''; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
  const host = u.hostname.toLowerCase() + (u.port ? `:${u.port}` : '');
  const pathname = u.pathname.replace(/\/+$/, '');
  const kept: [string, string][] = [];
  for (const [k, v] of u.searchParams.entries()) {
    const lk = k.toLowerCase();
    if (lk.startsWith('utm_') || TRACKING_PARAMS.has(lk)) continue;
    kept.push([k, v]);
  }
  kept.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const qs = kept.length ? `?${new URLSearchParams(kept).toString()}` : '';
  return `${u.protocol}//${host}${pathname}${qs}`;
}

/** Builds a SQLite LOWER(link) LIKE pattern from a canonical URL (without query string) to pre-filter candidates. */
function linkLikePrefix(canon: string): string {
  const qIdx = canon.indexOf('?');
  const base = (qIdx >= 0 ? canon.slice(0, qIdx) : canon).toLowerCase();
  return `${escLike(base)}%`;
}

/** Parses `<handle>/<slug>/<id>` into its lineage parts. */
export function parseViaParam(raw: string | null | undefined): { handle: string; slug: string; id: string } | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().replace(/^\/+/, '');
  const i1 = s.indexOf('/');
  if (i1 <= 0) return null;
  const i2 = s.indexOf('/', i1 + 1);
  if (i2 <= i1 + 1) return null;
  const handle = s.slice(0, i1).toLowerCase();
  const slug = s.slice(i1 + 1, i2).toLowerCase();
  const id = s.slice(i2 + 1).trim();
  if (!HANDLE.test(handle) || !slug || !id) return null;
  return { handle, slug, id };
}

interface RawMatchRow {
  room_id: string;
  block_id: string;
  file: string;
  why: string;
  link?: string;
  via_handle?: string;
  via_id?: string;
  slug: string;
  title: string;
  updated_at: string;
  handle: string;
  name: string;
}

async function roomFallbackCovers(many: ProvenanceDeps['many'], roomIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(roomIds.filter(Boolean))];
  for (const part of chunks(unique, 80)) {
    const rows = await many<{ room_id: string; file: string }>(
      `SELECT room_id, file FROM (
        SELECT room_id, file, pos, ROW_NUMBER() OVER (PARTITION BY room_id ORDER BY pos) AS k
        FROM blocks WHERE room_id IN (${marks(part.length)}) AND file != ''
      ) WHERE k = 1`,
      ...part,
    );
    for (const r of rows) {
      if (validHash(r.file)) out.set(r.room_id, `/files/${r.file}`);
    }
  }
  return out;
}

function rowToGarden(row: RawMatchRow, fallbackCovers: Map<string, string>): ProvenanceGarden {
  const cover = validHash(row.file) ? `/files/${row.file}` : (fallbackCovers.get(row.room_id) ?? '');
  return {
    handle: row.handle,
    name: row.name,
    slug: row.slug,
    title: row.title,
    cover,
    blockId: row.block_id,
    why: clip(row.why, 240).replace(/\s+/g, ' ').trim(),
    url: `/${encodeURIComponent(row.handle)}/${encodeURIComponent(row.slug)}/${encodeURIComponent(row.block_id)}`,
  };
}

function mergeTastemakerHits(
  live: ProvenanceGarden[],
  seenKeys: Set<string>,
  excludeKey: string,
  opts: { link?: string; title?: string; file?: string },
  limit: number,
): ProvenanceGarden[] {
  if (live.length >= 4 || live.length >= limit) return live.slice(0, limit);
  if (!opts.link && !opts.title && !opts.file) return live;
  const need = Math.min(limit - live.length, 4 - live.length);
  if (need <= 0) return live;
  let curated: ProvenanceGarden[] = [];
  try {
    if (typeof findTastemakerProvenance === 'function') {
      curated = findTastemakerProvenance({ ...opts, limit: need + 2 }) ?? [];
    }
  } catch {
    curated = [];
  }
  const out = [...live];
  for (const g of curated) {
    if (out.length >= limit) break;
    const key = gardenKey(g.handle, g.slug);
    if (key === excludeKey || seenKeys.has(key)) continue;
    seenKeys.add(key);
    out.push({ ...g, curated: true });
  }
  return out;
}

/**
 * Chunked D1-safe (<= 90 binds per query) batch provenance lookup for all blocks in a room.
 * Used for SSR on zero-JS `roomPage` and `blockPage`.
 */
export async function provenanceMapForRoom(
  db: DB,
  roomId: string,
  handle: string,
  slug: string,
  blocks: PublicBlock[],
): Promise<Record<string, ProvenanceGarden[]>> {
  if (!blocks.length) return {};
  const many = async <T = any>(sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
  const excludeKey = gardenKey(handle, slug);
  const ownerLower = handle.toLowerCase();

  // Index blocks by signal for fast assembly
  const byFile = new Map<string, string[]>();
  const byCanonLink = new Map<string, string[]>();
  const byViaSource = new Map<string, string[]>(); // `${viaHandle}/${viaId}` -> blockIds in this room
  const blockIds: string[] = [];

  for (const b of blocks) {
    blockIds.push(b.id);
    if (validHash(b.file)) {
      const list = byFile.get(b.file) ?? [];
      list.push(b.id);
      byFile.set(b.file, list);
    }
    const canon = canonicalizeLink(b.link);
    if (canon) {
      const list = byCanonLink.get(canon) ?? [];
      list.push(b.id);
      byCanonLink.set(canon, list);
    }
    if (b.via?.handle && b.via?.id) {
      const key = `${b.via.handle.toLowerCase()}/${b.via.id}`;
      const list = byViaSource.get(key) ?? [];
      list.push(b.id);
      byViaSource.set(key, list);
    }
  }

  const perBlockRaw = new Map<string, RawMatchRow[]>();
  const pushHit = (blockId: string, row: RawMatchRow) => {
    if (row.room_id === roomId) return;
    if (gardenKey(row.handle, row.slug) === excludeKey) return;
    const list = perBlockRaw.get(blockId) ?? [];
    list.push(row);
    perBlockRaw.set(blockId, list);
  };

  // 1. File SHA-256 matches (<= 81 binds per query)
  for (const part of chunks([...byFile.keys()], 80)) {
    const rows = await many<RawMatchRow>(
      `SELECT b.room_id, b.id AS block_id, b.file, b.why, r.slug, r.title, r.updated_at, u.handle, u.name
       FROM blocks b JOIN rooms r ON r.id = b.room_id JOIN users u ON u.id = r.user_id
       WHERE b.file IN (${marks(part.length)}) AND b.room_id != ?
         AND r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL
       ORDER BY r.updated_at DESC
       LIMIT 240`,
      ...part, roomId,
    );
    for (const row of rows) {
      for (const bid of byFile.get(row.file) ?? []) pushHit(bid, row);
    }
  }

  // 2. Others who kept blocks from THIS room (via_handle = handle AND via_id IN blockIds)
  for (const part of chunks(blockIds, 80)) {
    const rows = await many<RawMatchRow>(
      `SELECT b.room_id, b.id AS block_id, b.file, b.why, b.via_id, r.slug, r.title, r.updated_at, u.handle, u.name
       FROM blocks b JOIN rooms r ON r.id = b.room_id JOIN users u ON u.id = r.user_id
       WHERE lower(b.via_handle) = ? AND b.via_id IN (${marks(part.length)}) AND b.room_id != ?
         AND r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL
       ORDER BY r.updated_at DESC
       LIMIT 240`,
      ownerLower, ...part, roomId,
    );
    for (const row of rows) {
      if (row.via_id) pushHit(row.via_id, row);
    }
  }

  // 3. Original + sibling keeps for blocks in THIS room that have `via`
  const viaByHandle = new Map<string, Set<string>>();
  for (const key of byViaSource.keys()) {
    const i = key.indexOf('/');
    const vh = key.slice(0, i);
    const vid = key.slice(i + 1);
    const set = viaByHandle.get(vh) ?? new Set<string>();
    set.add(vid);
    viaByHandle.set(vh, set);
  }
  for (const [vh, idSet] of viaByHandle) {
    for (const part of chunks([...idSet], 80)) {
      const [origRows, sibRows] = await Promise.all([
        many<RawMatchRow>(
          `SELECT b.room_id, b.id AS block_id, b.file, b.why, r.slug, r.title, r.updated_at, u.handle, u.name
           FROM blocks b JOIN rooms r ON r.id = b.room_id JOIN users u ON u.id = r.user_id
           WHERE lower(u.handle) = ? AND b.id IN (${marks(part.length)}) AND b.room_id != ?
             AND r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL
           ORDER BY r.updated_at DESC
           LIMIT 120`,
          vh, ...part, roomId,
        ),
        many<RawMatchRow>(
          `SELECT b.room_id, b.id AS block_id, b.file, b.why, b.via_id, r.slug, r.title, r.updated_at, u.handle, u.name
           FROM blocks b JOIN rooms r ON r.id = b.room_id JOIN users u ON u.id = r.user_id
           WHERE lower(b.via_handle) = ? AND b.via_id IN (${marks(part.length)}) AND b.room_id != ?
             AND r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL
           ORDER BY r.updated_at DESC
           LIMIT 120`,
          vh, ...part, roomId,
        ),
      ]);
      for (const row of origRows) {
        for (const bid of byViaSource.get(`${vh}/${row.block_id}`) ?? []) pushHit(bid, row);
      }
      for (const row of sibRows) {
        if (!row.via_id) continue;
        for (const bid of byViaSource.get(`${vh}/${row.via_id}`) ?? []) pushHit(bid, row);
      }
    }
  }

  // 4. Canonical link matches (capped at 40 unique links per room, 10 LIKE predicates per query)
  const uniqueCanons = [...byCanonLink.keys()].slice(0, 40);
  for (const part of chunks(uniqueCanons, 10)) {
    const likes = part.map(linkLikePrefix);
    const cond = likes.map(() => "LOWER(b.link) LIKE ? ESCAPE '\\'").join(' OR ');
    const rows = await many<RawMatchRow>(
      `SELECT b.room_id, b.id AS block_id, b.file, b.why, b.link, r.slug, r.title, r.updated_at, u.handle, u.name
       FROM blocks b JOIN rooms r ON r.id = b.room_id JOIN users u ON u.id = r.user_id
       WHERE b.link != '' AND (${cond}) AND b.room_id != ?
         AND r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL
       ORDER BY r.updated_at DESC
       LIMIT 160`,
      ...likes, roomId,
    );
    for (const row of rows) {
      const c = canonicalizeLink(row.link);
      if (!c) continue;
      for (const bid of byCanonLink.get(c) ?? []) pushHit(bid, row);
    }
  }

  // Batch fallback covers for any matched room whose matched block had no file
  const needCoverRooms: string[] = [];
  for (const rows of perBlockRaw.values()) {
    for (const r of rows) if (!validHash(r.file)) needCoverRooms.push(r.room_id);
  }
  const fallbackCovers = needCoverRooms.length ? await roomFallbackCovers(many, needCoverRooms) : new Map<string, string>();

  const out: Record<string, ProvenanceGarden[]> = {};
  for (const b of blocks) {
    const raw = perBlockRaw.get(b.id) ?? [];
    raw.sort((a, c) => (a.updated_at > c.updated_at ? -1 : a.updated_at < c.updated_at ? 1 : 0));
    const seen = new Set<string>();
    const live: ProvenanceGarden[] = [];
    for (const row of raw) {
      const key = gardenKey(row.handle, row.slug);
      if (key === excludeKey || seen.has(key)) continue;
      seen.add(key);
      live.push(rowToGarden(row, fallbackCovers));
      if (live.length >= 6) break;
    }
    const merged = mergeTastemakerHits(
      live,
      seen,
      excludeKey,
      { link: b.link || undefined, title: b.title || undefined, file: validHash(b.file) ? b.file : undefined },
      6,
    );
    if (merged.length) out[b.id] = merged;
  }
  return out;
}

export function createProvenance(d: ProvenanceDeps) {
  /** GET /api/provenance?file=&link=&via=&title=&exclude=&limit= */
  async function api(req: Request, url: URL): Promise<Response> {
    await d.hit(req, 'provenanceIP');
    const rawFile = (url.searchParams.get('file') ?? '').trim().toLowerCase();
    const file = validHash(rawFile) ? rawFile : '';
    const rawLink = (url.searchParams.get('link') ?? '').trim();
    const canonLink = canonicalizeLink(rawLink);
    const via = parseViaParam(url.searchParams.get('via'));
    const title = clip(url.searchParams.get('title') ?? '', 200).trim();
    const excludeKey = (url.searchParams.get('exclude') ?? '').trim().replace(/^\/+/, '').toLowerCase();
    const rawLimit = url.searchParams.get('limit');
    const parsedLimit = rawLimit === null ? 8 : Number(rawLimit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1) d.fail(400, 'limit must be a whole number above zero.');
    const limit = Math.min(20, parsedLimit);

    const rawHits: RawMatchRow[] = [];

    const queries: Promise<void>[] = [];
    if (file) {
      queries.push(
        d.many<RawMatchRow>(
          `SELECT b.room_id, b.id AS block_id, b.file, b.why, r.slug, r.title, r.updated_at, u.handle, u.name
           FROM blocks b JOIN rooms r ON r.id = b.room_id JOIN users u ON u.id = r.user_id
           WHERE b.file = ?
             AND r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL
           ORDER BY r.updated_at DESC
           LIMIT 40`,
          file,
        ).then(rows => { rawHits.push(...rows); }),
      );
    }

    if (canonLink) {
      const likePat = linkLikePrefix(canonLink);
      queries.push(
        d.many<RawMatchRow>(
          `SELECT b.room_id, b.id AS block_id, b.file, b.why, b.link, r.slug, r.title, r.updated_at, u.handle, u.name
           FROM blocks b JOIN rooms r ON r.id = b.room_id JOIN users u ON u.id = r.user_id
           WHERE b.link != '' AND LOWER(b.link) LIKE ? ESCAPE '\\'
             AND r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL
           ORDER BY r.updated_at DESC
           LIMIT 60`,
          likePat,
        ).then(rows => {
          for (const row of rows) {
            if (canonicalizeLink(row.link) === canonLink) rawHits.push(row);
          }
        }),
      );
    }

    if (via) {
      queries.push(
        d.many<RawMatchRow>(
          `SELECT b.room_id, b.id AS block_id, b.file, b.why, r.slug, r.title, r.updated_at, u.handle, u.name
           FROM blocks b JOIN rooms r ON r.id = b.room_id JOIN users u ON u.id = r.user_id
           WHERE ((lower(u.handle) = ? AND b.id = ?) OR (lower(b.via_handle) = ? AND b.via_id = ?))
             AND r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL
           ORDER BY r.updated_at DESC
           LIMIT 40`,
          via.handle, via.id, via.handle, via.id,
        ).then(rows => { rawHits.push(...rows); }),
      );
    }

    await Promise.all(queries);

    rawHits.sort((a, b) => (a.updated_at > b.updated_at ? -1 : a.updated_at < b.updated_at ? 1 : 0));

    const needCoverRooms = rawHits.filter(r => !validHash(r.file)).map(r => r.room_id);
    const fallbackCovers = needCoverRooms.length ? await roomFallbackCovers(d.many, needCoverRooms) : new Map<string, string>();

    const seen = new Set<string>();
    const live: ProvenanceGarden[] = [];
    for (const row of rawHits) {
      const key = gardenKey(row.handle, row.slug);
      if (key === excludeKey || seen.has(key)) continue;
      seen.add(key);
      live.push(rowToGarden(row, fallbackCovers));
      if (live.length >= limit) break;
    }

    const gardens = mergeTastemakerHits(
      live,
      seen,
      excludeKey,
      { link: rawLink || undefined, title: title || undefined, file: file || undefined },
      limit,
    );

    return d.json({ count: gardens.length, gardens }, 200, PUBLIC_CACHE);
  }

  const forRoom = (roomId: string, handle: string, slug: string, blocks: PublicBlock[]) =>
    provenanceMapForRoom(d.db, roomId, handle, slug, blocks);

  const forBlock = async (roomId: string, handle: string, slug: string, block: PublicBlock): Promise<ProvenanceGarden[]> => {
    const map = await provenanceMapForRoom(d.db, roomId, handle, slug, [block]);
    return map[block.id] ?? [];
  };

  return { api, forRoom, forBlock };
}
