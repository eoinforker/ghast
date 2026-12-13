// One-link collaborative collections and calm activity stream.
//
// Lightweight per-collection multiplayer on existing `rooms`:
// - Owners create/rotate/revoke a single hashed invite link (/join/gcol_...)
// - Collaborators join as editors, add items, rearrange the spatial board, and remove their own items
// - Non-members always receive 404 on /api/collab/:id* (never leak existence)
// - Calm chronological Activity stream merges collaborator adds, connections, and followed room updates

import { Canvas, cleanCanvas, shareableCanvas } from '../../src/core/board';
import { contentHashes } from '../../src/core/attest';
import type { DB, PublicBlock, RateName, Stmt } from './app';

export interface CollabMember {
  handle: string;
  name: string;
  picture?: string;
  role: 'editor';
  joinedAt: string;
}

export interface CollabInviteMeta {
  id: string;
  createdAt: string;
  expiresAt: string | null;
  uses: number;
  maxUses: number;
}

export interface JoinPreview {
  valid: true;
  token: string;
  already: boolean;
  isOwner: boolean;
  room: {
    id: string;
    handle: string;
    name: string;
    slug: string;
    title: string;
    note: string;
    count: number;
    covers: string[];
    collaboratorCount: number;
    ownerPicture?: string;
  };
}

export interface CollabBlock extends PublicBlock {
  addedBy?: string;
  addedAt?: string;
}

export interface ActivityItem {
  id: string;
  kind: 'collab_add' | 'connection' | 'follow_update';
  at: string;
  actor: { handle: string; name: string; picture?: string };
  room: { id?: string; handle: string; slug: string; title: string };
  block?: { id: string; title: string; file?: string; why?: string };
  words?: string;
  count?: number;
  covers?: string[];
  unread: boolean;
}

export interface CollabUser {
  id: string;
  handle: string;
  name: string;
  email_verified_at: string | null;
  suspended_at: string | null;
}

export interface CollabDeps {
  db: DB;
  one: <T = any>(sql: string, ...v: unknown[]) => Promise<T | null>;
  many: <T = any>(sql: string, ...v: unknown[]) => Promise<T[]>;
  run: (sql: string, ...v: unknown[]) => Promise<unknown>;
  need: (req: Request) => Promise<CollabUser>;
  who: (req: Request) => Promise<CollabUser | null>;
  verified: (user: CollabUser) => void;
  hit: (req: Request, name: RateName, subject?: string) => Promise<void>;
  fail: (status: number, message: string, extra?: Record<string, unknown>) => never;
  json: (data: unknown, status?: number, headers?: Record<string, string>) => Response;
  body: <T = any>(req: Request) => Promise<T>;
  clock: () => number;
  iso: (ms?: number) => string;
  id: () => string;
  secret: () => string;
  sha256: (data: ArrayBuffer | string) => Promise<string>;
  origin: (req: Request) => string;
  max: { roomBytes: number };
  ensureSiteModeCol: () => Promise<void>;
  ensureGardenCols: () => Promise<void>;
  noteConnections: (by: CollabUser, roomID: string, list: any[], at: string) => Promise<void>;
  blockGarden: (b: any) => Pick<PublicBlock, 'stage' | 'links' | 'frames' | 'mediaType'>;
  filesByHash: (hashes: string[]) => Promise<Map<string, { size: number; blocked_at: string | null }>>;
}

export const COLLAB_TOKEN = /^gcol_[\w-]{43}$/;
const HASH = /^[a-f0-9]{64}$/;
const HANDLE = /^[a-z0-9][a-z0-9-]{1,29}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const VALID_KINDS = new Set(['capture', 'link', 'note', 'text', 'quote', 'recording']);
const MAX_COLLABORATORS = 50;
const MAX_BLOCKS = 500;
const MAX_TEXT = 4000;
const DAY = 86_400_000;
const PRIVATE_NO_STORE = { 'cache-control': 'private, no-store' };

const clip = (v: unknown, max = MAX_TEXT) => (typeof v === 'string' ? v : '').slice(0, max);
const when = (v: unknown) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? new Date(t).toISOString() : ''; };
const parsed = <T>(s: string): T | undefined => { if (!s) return undefined; try { return JSON.parse(s) as T; } catch { return undefined; } };
const validHash = (v: unknown): v is string => typeof v === 'string' && HASH.test(v);
const chunks = <T>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const marks = (n: number) => Array(n).fill('?').join(', ');

const schemaPromises = new WeakMap<DB, Promise<void>>();

/** Lazy, idempotent DDL for collaborative collections and activity state (safe on both D1 and Node SQLite). */
export function ensureCollabSchema(db: DB): Promise<void> {
  const existing = schemaPromises.get(db);
  if (existing) return existing;
  const work = (async () => {
    await db.prepare(`CREATE TABLE IF NOT EXISTS room_collaborators (
      room_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'editor',
      invited_by TEXT NOT NULL DEFAULT '',
      joined_at TEXT NOT NULL,
      PRIMARY KEY (room_id, user_id)
    )`).run();
    await db.prepare('CREATE INDEX IF NOT EXISTS room_collab_user ON room_collaborators (user_id, joined_at DESC)').run();
    await db.prepare(`CREATE TABLE IF NOT EXISTS room_invites (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'editor',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT,
      uses INTEGER NOT NULL DEFAULT 0,
      max_uses INTEGER NOT NULL DEFAULT 0,
      revoked_at TEXT
    )`).run();
    await db.prepare('CREATE INDEX IF NOT EXISTS room_invites_room ON room_invites (room_id, revoked_at)').run();
    await db.prepare(`CREATE TABLE IF NOT EXISTS user_activity_state (
      user_id TEXT PRIMARY KEY,
      seen_at TEXT NOT NULL
    )`).run();
    try { await db.prepare("ALTER TABLE blocks ADD COLUMN added_by TEXT NOT NULL DEFAULT ''").run(); } catch { /* already present */ }
    try { await db.prepare("ALTER TABLE blocks ADD COLUMN added_at TEXT NOT NULL DEFAULT ''").run(); } catch { /* already present */ }
    try { await db.prepare('ALTER TABLE rooms ADD COLUMN collab_enabled INTEGER NOT NULL DEFAULT 0').run(); } catch { /* already present */ }
    try { await db.prepare('CREATE INDEX IF NOT EXISTS blocks_link ON blocks (link)').run(); } catch { /* ignore */ }
    try { await db.prepare('CREATE INDEX IF NOT EXISTS blocks_room_added ON blocks (room_id, added_at DESC)').run(); } catch { /* ignore */ }
  })().catch(err => {
    schemaPromises.delete(db);
    throw err;
  });
  schemaPromises.set(db, work);
  return work;
}

export function createCollab(d: CollabDeps) {
  const ensureSchema = async () => {
    await Promise.all([ensureCollabSchema(d.db), d.ensureSiteModeCol(), d.ensureGardenCols()]);
  };

  async function coversForRooms(roomIds: string[], limit = 6): Promise<Map<string, string[]>> {
    const out = new Map<string, string[]>();
    for (const part of chunks(roomIds, 90)) {
      const rows = await d.many<{ room_id: string; file: string }>(
        `SELECT room_id, file FROM (
          SELECT room_id, file, pos, ROW_NUMBER() OVER (PARTITION BY room_id ORDER BY pos) AS k
          FROM blocks WHERE room_id IN (${marks(part.length)}) AND file != ''
        ) WHERE k <= ? ORDER BY room_id, pos`,
        ...part, limit,
      );
      for (const r of rows) {
        if (!validHash(r.file)) continue;
        const list = out.get(r.room_id) ?? [];
        list.push(r.file);
        out.set(r.room_id, list);
      }
    }
    return out;
  }

  async function collaboratorsForRooms(roomIds: string[]): Promise<Map<string, CollabMember[]>> {
    await ensureSchema();
    const out = new Map<string, CollabMember[]>();
    for (const part of chunks(roomIds, 90)) {
      const rows = await d.many<{ room_id: string; handle: string; name: string; picture: string; role: string; joined_at: string }>(
        `SELECT rc.room_id, u.handle, u.name, u.picture, rc.role, rc.joined_at
         FROM room_collaborators rc JOIN users u ON u.id = rc.user_id
         WHERE rc.room_id IN (${marks(part.length)}) AND u.suspended_at IS NULL
         ORDER BY rc.joined_at ASC`,
        ...part,
      );
      for (const r of rows) {
        const list = out.get(r.room_id) ?? [];
        list.push({ handle: r.handle, name: r.name, ...(validHash(r.picture) ? { picture: r.picture } : {}), role: 'editor', joinedAt: r.joined_at });
        out.set(r.room_id, list);
      }
    }
    return out;
  }

  async function collaboratorsForRoom(roomId: string): Promise<CollabMember[]> {
    const map = await collaboratorsForRooms([roomId]);
    return map.get(roomId) ?? [];
  }

  async function activeInviteForRoom(roomId: string): Promise<CollabInviteMeta | null> {
    const row = await d.one<{ id: string; created_at: string; expires_at: string | null; uses: number; max_uses: number }>(
      'SELECT id, created_at, expires_at, uses, max_uses FROM room_invites WHERE room_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1',
      roomId,
    );
    if (!row) return null;
    if (row.expires_at && row.expires_at <= d.iso()) return null;
    if (row.max_uses > 0 && row.uses >= row.max_uses) return null;
    return { id: row.id, createdAt: row.created_at, expiresAt: row.expires_at, uses: row.uses, maxUses: row.max_uses };
  }

  async function loadMemberRoom(roomId: string, user: CollabUser) {
    await ensureSchema();
    const r = await d.one<any>(
      `SELECT r.id, r.user_id, r.slug, r.title, r.note, r.visibility, r.what, r.updated_at, r.board, r.collab_enabled,
              r.taken_down_at, u.handle, u.name, u.picture AS owner_picture, u.suspended_at
       FROM rooms r JOIN users u ON u.id = r.user_id
       WHERE r.id = ? AND r.taken_down_at IS NULL AND u.suspended_at IS NULL`,
      roomId,
    );
    if (!r) d.fail(404, 'That collection isn’t here.');
    if (r.user_id === user.id) return { room: r, role: 'owner' as const };
    const mem = await d.one<{ role: string }>('SELECT role FROM room_collaborators WHERE room_id = ? AND user_id = ?', r.id, user.id);
    if (!mem) d.fail(404, 'That collection isn’t here.');
    return { room: r, role: 'editor' as const };
  }

  async function findRoomBySlugForMember(slug: string, user: CollabUser, ownerHandle?: string) {
    await ensureSchema();
    if (!ownerHandle || ownerHandle.toLowerCase() === user.handle.toLowerCase()) {
      const own = await d.one<any>(
        `SELECT r.id, r.user_id, r.slug, r.collab_enabled, r.taken_down_at, u.handle, u.name, u.picture
         FROM rooms r JOIN users u ON u.id = r.user_id
         WHERE r.user_id = ? AND r.slug = ?`,
        user.id, slug,
      );
      if (own) return { room: own, role: 'owner' as const };
    }
    const conds = ['rc.user_id = ?', 'r.slug = ?', 'r.taken_down_at IS NULL', 'u.suspended_at IS NULL'];
    const vals: unknown[] = [user.id, slug];
    if (ownerHandle) {
      conds.push('lower(u.handle) = ?');
      vals.push(ownerHandle.toLowerCase());
    }
    const shared = await d.one<any>(
      `SELECT r.id, r.user_id, r.slug, r.collab_enabled, r.taken_down_at, u.handle, u.name, u.picture
       FROM room_collaborators rc
       JOIN rooms r ON r.id = rc.room_id
       JOIN users u ON u.id = r.user_id
       WHERE ${conds.join(' AND ')}
       ORDER BY rc.joined_at DESC LIMIT 1`,
      ...vals,
    );
    if (!shared) d.fail(404, 'There is no such room.');
    return { room: shared, role: 'editor' as const };
  }

  async function previewInvite(token: string, viewer: CollabUser | null): Promise<JoinPreview | null> {
    if (!COLLAB_TOKEN.test(token)) return null;
    await ensureSchema();
    const hash = await d.sha256(token);
    const row = await d.one<any>(
      `SELECT i.id AS invite_id, i.room_id, i.expires_at, i.uses, i.max_uses, i.revoked_at,
              r.slug, r.title, r.note, r.user_id AS owner_id, r.taken_down_at,
              u.handle, u.name, u.picture AS owner_picture, u.suspended_at
       FROM room_invites i
       JOIN rooms r ON r.id = i.room_id
       JOIN users u ON u.id = r.user_id
       WHERE i.token_hash = ?`,
      hash,
    );
    if (!row || row.revoked_at || row.taken_down_at || row.suspended_at) return null;
    if (row.expires_at && row.expires_at <= d.iso()) return null;
    if (row.max_uses > 0 && row.uses >= row.max_uses) return null;
    const [countRow, coversMap, collabCountRow, memRow] = await Promise.all([
      d.one<{ n: number }>('SELECT COUNT(*) AS n FROM blocks WHERE room_id = ?', row.room_id),
      coversForRooms([row.room_id], 6),
      d.one<{ n: number }>('SELECT COUNT(*) AS n FROM room_collaborators rc JOIN users u ON u.id = rc.user_id WHERE rc.room_id = ? AND u.suspended_at IS NULL', row.room_id),
      viewer && viewer.id !== row.owner_id
        ? d.one<{ x: number }>('SELECT 1 AS x FROM room_collaborators WHERE room_id = ? AND user_id = ?', row.room_id, viewer.id)
        : Promise.resolve(null),
    ]);
    const isOwner = !!viewer && viewer.id === row.owner_id;
    const already = isOwner || !!memRow;
    return {
      valid: true,
      token,
      already,
      isOwner,
      room: {
        id: row.room_id,
        handle: row.handle,
        name: row.name,
        slug: row.slug,
        title: row.title,
        note: row.note,
        count: countRow?.n ?? 0,
        covers: coversMap.get(row.room_id) ?? [],
        collaboratorCount: collabCountRow?.n ?? 0,
        ...(validHash(row.owner_picture) ? { ownerPicture: row.owner_picture } : {}),
      },
    };
  }

  /** POST /api/rooms/:slug/invite and DELETE /api/rooms/:slug/invite */
  async function roomInvite(req: Request, slug: string): Promise<Response> {
    await ensureSchema();
    const user = await d.need(req);
    const room = await d.one<{ id: string; slug: string; taken_down_at: string | null; taken_down_reason: string }>(
      'SELECT id, slug, taken_down_at, taken_down_reason FROM rooms WHERE user_id = ? AND slug = ?',
      user.id, slug,
    );
    if (!room) d.fail(404, 'There is no such room.');
    if (req.method === 'DELETE') {
      const live = await d.one<{ n: number }>('SELECT COUNT(*) AS n FROM room_invites WHERE room_id = ? AND revoked_at IS NULL', room.id);
      await d.run('UPDATE room_invites SET revoked_at = ? WHERE room_id = ? AND revoked_at IS NULL', d.iso(), room.id);
      return d.json({ ok: true, revoked: live?.n ?? 0 }, 200, PRIVATE_NO_STORE);
    }
    if (req.method !== 'POST') d.fail(405, 'Not here.');
    d.verified(user);
    await d.hit(req, 'collabInvite', user.id);
    if (room.taken_down_at) d.fail(403, `This room was taken down${room.taken_down_reason ? `: ${room.taken_down_reason}` : ' and cannot be shared.'}`);
    const p = await d.body(req);
    const maxUses = typeof p.maxUses === 'number' && Number.isFinite(p.maxUses) && p.maxUses > 0 ? Math.min(1000, Math.floor(p.maxUses)) : 0;
    const days = typeof p.days === 'number' && Number.isFinite(p.days) && p.days > 0 ? Math.min(365, p.days) : 0;
    const at = d.iso();
    const expiresAt = days ? d.iso(d.clock() + Math.round(days * DAY)) : null;
    const token = `gcol_${d.secret()}`;
    const tokenHash = await d.sha256(token);
    const inviteId = d.id();
    await d.db.batch([
      d.db.prepare('UPDATE rooms SET collab_enabled = 1 WHERE id = ?').bind(room.id),
      d.db.prepare('UPDATE room_invites SET revoked_at = ? WHERE room_id = ? AND revoked_at IS NULL').bind(at, room.id),
      d.db.prepare('INSERT INTO room_invites (id, room_id, token_hash, role, created_by, created_at, expires_at, uses, max_uses) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)')
        .bind(inviteId, room.id, tokenHash, 'editor', user.id, at, expiresAt, maxUses),
    ]);
    return d.json({
      ok: true,
      invite: { id: inviteId, createdAt: at, expiresAt, uses: 0, maxUses },
      token,
      link: `${d.origin(req)}/join/${token}`,
    }, 201, PRIVATE_NO_STORE);
  }

  /** GET /api/rooms/:slug/collaborators */
  async function roomCollaborators(req: Request, slug: string, url: URL): Promise<Response> {
    const user = await d.need(req);
    const ownerParam = url.searchParams.get('owner')?.trim() || undefined;
    const { room, role } = await findRoomBySlugForMember(slug, user, ownerParam);
    const [collaborators, invite] = await Promise.all([
      collaboratorsForRoom(room.id),
      role === 'owner' ? activeInviteForRoom(room.id) : Promise.resolve(null),
    ]);
    return d.json({
      roomId: room.id,
      slug: room.slug,
      collabEnabled: !!room.collab_enabled,
      invite,
      owner: { handle: room.handle, name: room.name, ...(validHash(room.picture) ? { picture: room.picture } : {}) },
      collaborators,
    }, 200, PRIVATE_NO_STORE);
  }

  /** DELETE /api/rooms/:slug/collaborators/:handle */
  async function removeCollaborator(req: Request, slug: string, targetHandleRaw: string, url: URL): Promise<Response> {
    const user = await d.need(req);
    const targetHandle = clip(targetHandleRaw, 40).trim().toLowerCase();
    const ownerParam = url.searchParams.get('owner')?.trim() || undefined;
    const { room, role } = await findRoomBySlugForMember(slug, user, ownerParam);
    if (role !== 'owner' && targetHandle !== user.handle.toLowerCase()) {
      d.fail(403, 'Only the collection owner can remove other collaborators.');
    }
    if (role === 'owner' && targetHandle === user.handle.toLowerCase()) {
      d.fail(400, 'The owner cannot be removed from their own collection.');
    }
    const target = await d.one<{ id: string; handle: string }>('SELECT id, handle FROM users WHERE handle = ?', targetHandle);
    if (!target) d.fail(404, 'No such collaborator.');
    const existing = await d.one('SELECT 1 AS x FROM room_collaborators WHERE room_id = ? AND user_id = ?', room.id, target.id);
    if (!existing) d.fail(404, 'No such collaborator.');
    await d.run('DELETE FROM room_collaborators WHERE room_id = ? AND user_id = ?', room.id, target.id);
    return d.json({ ok: true, removed: target.handle }, 200, PRIVATE_NO_STORE);
  }

  /** GET /api/join/:token and POST /api/join/:token */
  async function joinApi(req: Request, token: string): Promise<Response> {
    if (req.method === 'GET') {
      await d.hit(req, 'collabJoin');
      const viewer = await d.who(req);
      const preview = await previewInvite(token, viewer);
      if (!preview) d.fail(404, 'This invite link is no longer active.');
      return d.json({ valid: true, already: preview.already, isOwner: preview.isOwner, room: preview.room }, 200, { 'cache-control': 'no-store' });
    }
    if (req.method !== 'POST') d.fail(405, 'Not here.');
    const user = await d.need(req);
    await d.hit(req, 'collabJoin', user.id);
    if (!COLLAB_TOKEN.test(token)) d.fail(404, 'This invite link is no longer active.');
    await ensureSchema();
    const hash = await d.sha256(token);
    const row = await d.one<any>(
      `SELECT i.id AS invite_id, i.room_id, i.created_by, i.expires_at, i.uses, i.max_uses, i.revoked_at,
              r.slug, r.title, r.note, r.user_id AS owner_id, r.taken_down_at,
              u.handle, u.name, u.suspended_at
       FROM room_invites i
       JOIN rooms r ON r.id = i.room_id
       JOIN users u ON u.id = r.user_id
       WHERE i.token_hash = ?`,
      hash,
    );
    const at = d.iso();
    if (!row || row.revoked_at || row.taken_down_at || row.suspended_at) d.fail(404, 'This invite link is no longer active.');
    if (row.expires_at && row.expires_at <= at) d.fail(404, 'This invite link has expired.');

    const buildRoomOut = async () => {
      const [countRow, coversMap] = await Promise.all([
        d.one<{ n: number }>('SELECT COUNT(*) AS n FROM blocks WHERE room_id = ?', row.room_id),
        coversForRooms([row.room_id], 6),
      ]);
      return { id: row.room_id, handle: row.handle, name: row.name, slug: row.slug, title: row.title, note: row.note, count: countRow?.n ?? 0, covers: coversMap.get(row.room_id) ?? [] };
    };

    if (user.id === row.owner_id) {
      return d.json({ ok: true, already: true, role: 'owner', room: await buildRoomOut() }, 200, PRIVATE_NO_STORE);
    }
    const existing = await d.one<{ role: string }>('SELECT role FROM room_collaborators WHERE room_id = ? AND user_id = ?', row.room_id, user.id);
    if (existing) {
      return d.json({ ok: true, already: true, role: 'editor', room: await buildRoomOut() }, 200, PRIVATE_NO_STORE);
    }
    if (row.max_uses > 0 && row.uses >= row.max_uses) d.fail(404, 'This invite link is no longer active.');
    const collabCount = (await d.one<{ n: number }>('SELECT COUNT(*) AS n FROM room_collaborators WHERE room_id = ?', row.room_id))?.n ?? 0;
    if (collabCount >= MAX_COLLABORATORS) d.fail(403, `A collection can have at most ${MAX_COLLABORATORS} collaborators.`);

    const bumped = await d.one<{ uses: number }>(
      'UPDATE room_invites SET uses = uses + 1 WHERE id = ? AND revoked_at IS NULL AND (max_uses = 0 OR uses < max_uses) RETURNING uses',
      row.invite_id,
    );
    if (!bumped) d.fail(404, 'This invite link is no longer active.');
    await d.run(
      'INSERT OR IGNORE INTO room_collaborators (room_id, user_id, role, invited_by, joined_at) VALUES (?, ?, ?, ?, ?)',
      row.room_id, user.id, 'editor', row.created_by, at,
    );
    return d.json({ ok: true, already: false, role: 'editor', room: await buildRoomOut() }, 201, PRIVATE_NO_STORE);
  }

  /** /api/collab, /api/collab/:id, /api/collab/:id/items, /api/collab/:id/items/:blockId, /api/collab/:id/board */
  async function collabApi(req: Request, parts: string[], _url: URL): Promise<Response> {
    const m = req.method;
    const [rid, sub, itemId] = parts;

    // GET /api/collab
    if (!rid && m === 'GET') {
      await ensureSchema();
      const user = await d.need(req);
      const rows = await d.many<any>(
        `SELECT r.id, r.user_id, r.slug, r.title, r.note, r.visibility, r.updated_at, r.board,
                u.handle, u.name,
                (SELECT COUNT(*) FROM blocks b WHERE b.room_id = r.id) AS count
         FROM rooms r
         JOIN users u ON u.id = r.user_id
         WHERE r.taken_down_at IS NULL AND u.suspended_at IS NULL
           AND (
             r.id IN (SELECT room_id FROM room_collaborators WHERE user_id = ?)
             OR (r.user_id = ? AND (r.collab_enabled = 1 OR EXISTS (SELECT 1 FROM room_collaborators rc WHERE rc.room_id = r.id)))
           )
         ORDER BY r.updated_at DESC, r.id DESC
         LIMIT 100`,
        user.id, user.id,
      );
      const ids = rows.map(r => r.id as string);
      const [coversMap, collabsMap] = await Promise.all([coversForRooms(ids, 6), collaboratorsForRooms(ids)]);
      return d.json({
        rooms: rows.map(r => {
          const canvas = r.board ? cleanCanvas(parsed(r.board)) : undefined;
          return {
            id: r.id,
            handle: r.handle,
            name: r.name,
            slug: r.slug,
            title: r.title,
            note: r.note,
            visibility: r.visibility === 'link' ? 'link' : 'public',
            updatedAt: r.updated_at,
            count: r.count,
            covers: coversMap.get(r.id) ?? [],
            role: r.user_id === user.id ? 'owner' : 'editor',
            collaborators: collabsMap.get(r.id) ?? [],
            hasBoard: !!(canvas && canvas.items.length),
          };
        }),
      }, 200, PRIVATE_NO_STORE);
    }

    // GET /api/collab/:id
    if (rid && !sub && m === 'GET') {
      const user = await d.need(req);
      const { room: r, role } = await loadMemberRoom(rid, user);
      const [rows, collaborators, invite] = await Promise.all([
        d.many<any>(
          `SELECT b.*, f.type AS file_type,
                  (SELECT COUNT(*) FROM blocks c JOIN rooms cr ON cr.id = c.room_id WHERE c.via_id = b.id AND c.via_handle = ? COLLATE NOCASE AND cr.visibility = 'public') AS connections
           FROM blocks b LEFT JOIN files f ON f.hash = b.file
           WHERE b.room_id = ?
           ORDER BY b.pos ASC`,
          r.handle, r.id,
        ),
        collaboratorsForRoom(r.id),
        role === 'owner' ? activeInviteForRoom(r.id) : Promise.resolve(null),
      ]);
      const blocks: CollabBlock[] = rows.map(b => ({
        id: b.id,
        title: b.title,
        why: b.why,
        kind: b.kind,
        body: b.body,
        link: b.link,
        project: b.project,
        madeAt: b.made_at,
        file: b.file,
        w: b.w ?? undefined,
        h: b.h ?? undefined,
        via: b.via_handle ? { handle: b.via_handle, slug: b.via_slug, id: b.via_id } : undefined,
        connections: b.connections,
        ...d.blockGarden(b),
        ...(b.added_by ? { addedBy: b.added_by } : {}),
        ...(b.added_at ? { addedAt: b.added_at } : {}),
      }));
      const covers = blocks.filter(b => validHash(b.file)).slice(0, 6).map(b => b.file);
      const canvas = r.board ? cleanCanvas(parsed(r.board)) : undefined;
      return d.json({
        room: {
          id: r.id,
          handle: r.handle,
          name: r.name,
          slug: r.slug,
          title: r.title,
          note: r.note,
          visibility: r.visibility === 'link' ? 'link' : 'public',
          what: r.what === 'project' || r.what === 'standards' ? r.what : 'room',
          updatedAt: r.updated_at,
          count: blocks.length,
          covers,
          role,
          collabEnabled: !!r.collab_enabled,
          invite,
          owner: { handle: r.handle, name: r.name, ...(validHash(r.owner_picture) ? { picture: r.owner_picture } : {}) },
          collaborators,
          blocks,
          ...(canvas?.items.length ? { board: canvas } : {}),
        },
      }, 200, PRIVATE_NO_STORE);
    }

    // POST /api/collab/:id/items
    if (rid && sub === 'items' && !itemId && m === 'POST') {
      const user = await d.need(req);
      await d.hit(req, 'collabUser', user.id);
      const { room: r } = await loadMemberRoom(rid, user);
      const p = await d.body(req);
      const stats = await d.one<{ n: number; max_pos: number }>('SELECT COUNT(*) AS n, COALESCE(MAX(pos), -1) AS max_pos FROM blocks WHERE room_id = ?', r.id);
      if ((stats?.n ?? 0) >= MAX_BLOCKS) d.fail(400, `A collection can hold at most ${MAX_BLOCKS} items.`);

      const title = clip(p.title, 300).trim();
      const why = clip(p.why, MAX_TEXT);
      const textBody = clip(p.body, MAX_TEXT);
      const rawLink = typeof p.link === 'string' ? p.link.trim() : '';
      let link = '';
      if (rawLink) {
        try {
          const u = new URL(rawLink);
          if (!/^https?:$/.test(u.protocol) || u.username || u.password) d.fail(400, 'Links must start with http:// or https://.');
          link = clip(u.href, 2000);
        } catch {
          d.fail(400, 'Links must start with http:// or https://.');
        }
      }
      const file = typeof p.file === 'string' ? p.file.trim() : '';
      let fileType: string | undefined;
      if (file) {
        if (!HASH.test(file)) d.fail(400, 'That file hash is not valid.');
        const f = await d.one<{ hash: string; size: number; type: string; blocked_at: string | null }>('SELECT hash, size, type, blocked_at FROM files WHERE hash = ?', file);
        if (!f) d.fail(400, 'That file has not been uploaded yet.');
        if (f.blocked_at) d.fail(403, 'That picture was removed from Ghast and can’t be added.');
        fileType = f.type || undefined;
        // Enforce max room bytes across distinct files in this room
        const existingHashes = (await d.many<{ file: string }>("SELECT DISTINCT file FROM blocks WHERE room_id = ? AND file != ''", r.id)).map(x => x.file);
        const allHashes = [...new Set([...existingHashes, file])];
        const byHash = await d.filesByHash(allHashes);
        const totalBytes = [...byHash.values()].reduce((sum, x) => sum + x.size, 0);
        if (totalBytes > d.max.roomBytes) d.fail(413, 'Adding this picture would exceed the collection size limit.', { limit: d.max.roomBytes });
      }
      if (!file && !link && !textBody.trim() && !title) {
        d.fail(400, 'Add a picture, link, note, or title.');
      }

      const rawKind = typeof p.kind === 'string' ? p.kind.trim().toLowerCase() : '';
      const kind = VALID_KINDS.has(rawKind) ? rawKind : (file ? 'capture' : link ? 'link' : 'note');
      const requestedId = typeof p.id === 'string' ? clip(p.id, 80).trim() : '';
      const bid = requestedId || d.id();
      if (requestedId) {
        const dup = await d.one('SELECT 1 AS x FROM blocks WHERE room_id = ? AND id = ?', r.id, bid);
        if (dup) d.fail(409, 'An item with that id already exists in this collection.');
      }

      const w = typeof p.w === 'number' && Number.isFinite(p.w) && p.w > 0 ? Math.round(p.w) : null;
      const h = typeof p.h === 'number' && Number.isFinite(p.h) && p.h > 0 ? Math.round(p.h) : null;
      const viaH = clip(p.via?.handle, 40).trim().toLowerCase();
      const viaS = clip(p.via?.slug, 60).trim().toLowerCase();
      const viaI = clip(p.via?.id, 80).trim();
      const hasVia = HANDLE.test(viaH) && SLUG.test(viaS) && !!viaI;
      const at = d.iso();
      const madeAt = when(p.madeAt) || at;
      const pos = (stats?.max_pos ?? -1) + 1;
      const { content, picture } = await contentHashes({ block: bid, file: validHash(file) ? file : '', why });

      await d.db.batch([
        d.db.prepare(
          `INSERT INTO blocks (room_id, id, pos, title, why, kind, body, link, project, made_at, file, w, h, via_handle, via_slug, via_id, content, picture, process, stage, links, frames, added_by, added_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', '', '', ?, ?)`,
        ).bind(
          r.id, bid, pos, title, why, kind, textBody, link, madeAt, file, w, h,
          hasVia ? viaH : '', hasVia ? viaS : '', hasVia ? viaI : '',
          content, picture, user.handle, at,
        ),
        d.db.prepare('UPDATE rooms SET updated_at = ? WHERE id = ?').bind(at, r.id),
      ]);

      if (r.visibility === 'public' && hasVia) {
        await d.noteConnections(user, r.id, [{ id: bid, via: { handle: viaH, slug: viaS, id: viaI }, said: why }], at);
      }

      const block: CollabBlock = {
        id: bid,
        title,
        why,
        kind,
        body: textBody,
        link,
        project: '',
        madeAt,
        file,
        ...(w ? { w } : {}),
        ...(h ? { h } : {}),
        ...(hasVia ? { via: { handle: viaH, slug: viaS, id: viaI } } : {}),
        ...(fileType ? { mediaType: fileType } : {}),
        addedBy: user.handle,
        addedAt: at,
      };
      return d.json({ ok: true, block, updatedAt: at }, 201, PRIVATE_NO_STORE);
    }

    // DELETE /api/collab/:id/items/:blockId
    if (rid && sub === 'items' && itemId && parts.length === 3 && m === 'DELETE') {
      const user = await d.need(req);
      await d.hit(req, 'collabUser', user.id);
      const { room: r, role } = await loadMemberRoom(rid, user);
      const existing = await d.one<{ id: string; added_by: string }>('SELECT id, added_by FROM blocks WHERE room_id = ? AND id = ?', r.id, itemId);
      if (!existing) d.fail(404, 'That item is not in this collection.');
      if (role !== 'owner' && existing.added_by.toLowerCase() !== user.handle.toLowerCase()) {
        d.fail(403, 'You can only remove items you added.');
      }
      const at = d.iso();
      let nextBoardSql: Stmt | null = null;
      if (r.board) {
        const cur = cleanCanvas(parsed(r.board));
        if (cur && cur.items.some(i => i.kind === 'ref' && i.ref === itemId)) {
          const kept = cur.items.filter(i => !(i.kind === 'ref' && i.ref === itemId));
          const nextBoard = kept.length ? JSON.stringify({ items: kept }) : '';
          nextBoardSql = d.db.prepare('UPDATE rooms SET board = ?, updated_at = ? WHERE id = ?').bind(nextBoard, at, r.id);
        }
      }
      await d.db.batch([
        d.db.prepare('DELETE FROM blocks WHERE room_id = ? AND id = ?').bind(r.id, itemId),
        nextBoardSql ?? d.db.prepare('UPDATE rooms SET updated_at = ? WHERE id = ?').bind(at, r.id),
      ]);
      return d.json({ ok: true, id: itemId, updatedAt: at }, 200, PRIVATE_NO_STORE);
    }

    // PUT /api/collab/:id/board
    if (rid && sub === 'board' && !itemId && m === 'PUT') {
      const user = await d.need(req);
      await d.hit(req, 'collabUser', user.id);
      const { room: r } = await loadMemberRoom(rid, user);
      const p = await d.body<{ board?: Canvas }>(req);
      const blockRows = await d.many<{ id: string }>('SELECT id FROM blocks WHERE room_id = ?', r.id);
      const validIds = new Set(blockRows.map(x => x.id));
      const cleaned = p.board ? shareableCanvas(p.board, validIds) : undefined;
      const at = d.iso();
      await d.run('UPDATE rooms SET board = ?, updated_at = ? WHERE id = ?', cleaned ? JSON.stringify(cleaned) : '', at, r.id);
      return d.json({ ok: true, board: cleaned ?? null, updatedAt: at }, 200, PRIVATE_NO_STORE);
    }

    d.fail(404, 'There is nothing at that address.');
  }

  /** GET /api/activity and POST /api/activity/seen */
  async function activityApi(req: Request, parts: string[], url: URL): Promise<Response> {
    await ensureSchema();
    const m = req.method;
    const [sub] = parts;

    if (sub === 'seen' && parts.length === 1 && m === 'POST') {
      const user = await d.need(req);
      const p = await d.body(req);
      const until = when(p.until) || d.iso();
      await d.db.batch([
        d.db.prepare(
          `INSERT INTO user_activity_state (user_id, seen_at) VALUES (?, ?)
           ON CONFLICT (user_id) DO UPDATE SET seen_at = CASE WHEN excluded.seen_at > user_activity_state.seen_at THEN excluded.seen_at ELSE user_activity_state.seen_at END`,
        ).bind(user.id, until),
        d.db.prepare('UPDATE connections SET seen_at = ? WHERE user_id = ? AND seen_at IS NULL AND created_at <= ?').bind(d.iso(), user.id, until),
      ]);
      const row = await d.one<{ seen_at: string }>('SELECT seen_at FROM user_activity_state WHERE user_id = ?', user.id);
      return d.json({ ok: true, seenAt: row?.seen_at ?? until }, 200, PRIVATE_NO_STORE);
    }

    if (!sub && m === 'GET') {
      const user = await d.need(req);
      const rawLimit = url.searchParams.get('limit');
      const parsedLimit = rawLimit === null ? 30 : Number(rawLimit);
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1) d.fail(400, 'limit must be a whole number above zero.');
      const limit = Math.min(60, parsedLimit);
      const fetchLimit = 60;

      const state = await d.one<{ seen_at: string }>('SELECT seen_at FROM user_activity_state WHERE user_id = ?', user.id);
      const seenAt = state?.seen_at ?? '';
      const sinceParam = when(url.searchParams.get('since'));
      const cursorAt = sinceParam || seenAt;
      const cutoff = d.iso(d.clock() - 30 * DAY);

      const [collabRows, connRows, followRows] = await Promise.all([
        d.many<any>(
          `SELECT b.id AS block_id, b.room_id, b.title AS block_title, b.file, b.why, b.added_by, b.added_at,
                  r.slug, r.title AS room_title, ro.handle AS room_handle,
                  au.handle AS actor_handle, au.name AS actor_name, au.picture AS actor_picture
           FROM blocks b
           JOIN rooms r ON r.id = b.room_id
           JOIN users ro ON ro.id = r.user_id
           LEFT JOIN users au ON lower(au.handle) = lower(b.added_by)
           WHERE b.added_by != '' AND lower(b.added_by) != lower(?)
             AND b.added_at >= ?
             AND r.taken_down_at IS NULL AND ro.suspended_at IS NULL
             AND (au.id IS NULL OR au.suspended_at IS NULL)
             AND (r.user_id = ? OR EXISTS (SELECT 1 FROM room_collaborators rc WHERE rc.room_id = r.id AND rc.user_id = ?))
           ORDER BY b.added_at DESC
           LIMIT ?`,
          user.handle, cutoff, user.id, user.id, fetchLimit,
        ),
        d.many<any>(
          `SELECT c.room_id, c.block_id, c.title AS block_title, c.words, c.created_at,
                  r.slug, r.title AS room_title,
                  u.handle AS actor_handle, u.name AS actor_name, u.picture AS actor_picture,
                  b.file AS block_file
           FROM connections c
           JOIN rooms r ON r.id = c.room_id
           JOIN users u ON u.id = c.by_user
           LEFT JOIN blocks b ON b.room_id = c.room_id AND b.id = c.block_id
           WHERE c.user_id = ? AND c.created_at >= ?
             AND r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL
           ORDER BY c.created_at DESC
           LIMIT ?`,
          user.id, cutoff, fetchLimit,
        ),
        d.many<any>(
          `SELECT r.id AS room_id, r.slug, r.title AS room_title, r.updated_at,
                  u.handle AS actor_handle, u.name AS actor_name, u.picture AS actor_picture,
                  (SELECT COUNT(*) FROM blocks b WHERE b.room_id = r.id) AS count
           FROM follows f
           JOIN users u ON u.id = f.followee
           JOIN rooms r ON r.user_id = u.id
           WHERE f.follower = ?
             AND u.suspended_at IS NULL AND r.visibility = 'public' AND r.taken_down_at IS NULL
             AND EXISTS (SELECT 1 FROM blocks b WHERE b.room_id = r.id)
           ORDER BY r.updated_at DESC
           LIMIT ?`,
          user.id, fetchLimit,
        ),
      ]);

      const merged: ActivityItem[] = [];
      const followRoomIdByItem = new Map<string, string>();
      for (const r of collabRows) {
        const actorHandle = r.actor_handle || r.added_by;
        merged.push({
          id: `collab:${r.room_id}:${r.block_id}`,
          kind: 'collab_add',
          at: r.added_at,
          actor: { handle: actorHandle, name: r.actor_name || actorHandle, ...(validHash(r.actor_picture) ? { picture: r.actor_picture } : {}) },
          room: { id: r.room_id, handle: r.room_handle, slug: r.slug, title: r.room_title },
          block: { id: r.block_id, title: r.block_title || '', ...(validHash(r.file) ? { file: r.file } : {}), ...(r.why ? { why: r.why } : {}) },
          unread: !cursorAt || r.added_at > cursorAt,
        });
      }
      for (const c of connRows) {
        merged.push({
          id: `conn:${c.room_id}:${c.block_id}`,
          kind: 'connection',
          at: c.created_at,
          actor: { handle: c.actor_handle, name: c.actor_name, ...(validHash(c.actor_picture) ? { picture: c.actor_picture } : {}) },
          room: { handle: c.actor_handle, slug: c.slug, title: c.room_title },
          block: { id: c.block_id, title: c.block_title || '', ...(validHash(c.block_file) ? { file: c.block_file } : {}) },
          ...(c.words ? { words: c.words } : {}),
          unread: !cursorAt || c.created_at > cursorAt,
        });
      }
      for (const f of followRows) {
        const itemId = `follow:${f.room_id}:${f.updated_at}`;
        followRoomIdByItem.set(itemId, f.room_id);
        merged.push({
          id: itemId,
          kind: 'follow_update',
          at: f.updated_at,
          actor: { handle: f.actor_handle, name: f.actor_name, ...(validHash(f.actor_picture) ? { picture: f.actor_picture } : {}) },
          room: { handle: f.actor_handle, slug: f.slug, title: f.room_title },
          count: f.count,
          covers: [],
          unread: !cursorAt || f.updated_at > cursorAt,
        });
      }

      const kindRank = (k: ActivityItem['kind']) => (k === 'collab_add' ? 0 : k === 'connection' ? 1 : 2);
      merged.sort((a, b) => (a.at > b.at ? -1 : a.at < b.at ? 1 : kindRank(a.kind) - kindRank(b.kind) || (a.id > b.id ? -1 : a.id < b.id ? 1 : 0)));
      const unread = merged.reduce((n, item) => n + (item.unread ? 1 : 0), 0);
      const latest = merged.length ? merged[0].at : '';
      const items = merged.slice(0, limit);
      const visibleFollowRoomIds = items
        .filter(i => i.kind === 'follow_update')
        .map(i => followRoomIdByItem.get(i.id)!)
        .filter(Boolean);
      if (visibleFollowRoomIds.length) {
        const followCovers = await coversForRooms(visibleFollowRoomIds, 3);
        for (const item of items) {
          if (item.kind !== 'follow_update') continue;
          const rid = followRoomIdByItem.get(item.id);
          if (rid) item.covers = followCovers.get(rid) ?? [];
        }
      }
      return d.json({ unread, latest, seenAt, items }, 200, PRIVATE_NO_STORE);
    }

    d.fail(404, 'There is nothing at that address.');
  }

  /** Statements to cascade-delete collab rows when a room is deleted. */
  function forgetRoom(roomId: string): Stmt[] {
    return [
      d.db.prepare('DELETE FROM room_collaborators WHERE room_id = ?').bind(roomId),
      d.db.prepare('DELETE FROM room_invites WHERE room_id = ?').bind(roomId),
    ];
  }

  /** Statements to cascade-delete collab/invite/activity rows when a user deletes their account. */
  function forgetUser(userId: string, ownedRoomIds: string[]): Stmt[] {
    const stmts: Stmt[] = [
      d.db.prepare('DELETE FROM room_collaborators WHERE user_id = ?').bind(userId),
      d.db.prepare('DELETE FROM room_invites WHERE created_by = ?').bind(userId),
      d.db.prepare('DELETE FROM user_activity_state WHERE user_id = ?').bind(userId),
    ];
    for (const rid of ownedRoomIds) {
      stmts.push(d.db.prepare('DELETE FROM room_collaborators WHERE room_id = ?').bind(rid));
      stmts.push(d.db.prepare('DELETE FROM room_invites WHERE room_id = ?').bind(rid));
    }
    return stmts;
  }

  return {
    ensureSchema,
    previewInvite,
    collaboratorsForRoom,
    roomInvite,
    roomCollaborators,
    removeCollaborator,
    joinApi,
    collabApi,
    activityApi,
    forgetRoom,
    forgetUser,
  };
}
