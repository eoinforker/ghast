// The private archive: one account's entries, projects, boards, rooms and
// travelling settings as small versioned records, and its pictures and
// recordings as blobs named by the SHA-256 of their bytes.
//
// Everything here is behind the session token and belongs to the account
// that token names. Nothing in this file has a public address: no page, no
// feed and no other account can reach a record or a blob.
//
// Records merge field by field. Every field carries the stamp it was last
// written with (a clock reading and the device that wrote it); the later
// stamp wins, on the service and in the app alike, so the order things
// arrive in never matters and sending something twice changes nothing.
// A delete is a field too (_gone), and a deleted record keeps nothing else.

import type { Bucket, DB, Stmt } from './app';

const MB = 1024 * 1024;
/** A blob travels and is stored in parts of this size: well inside Workers KV's 25 MB a value, and one request's worth. */
export const CHUNK = 8 * MB;
/** The most one picture or recording may weigh. */
export const BLOB_MAX = 200 * MB;
/** The most one record may weigh, as JSON. An entry is a few hundred bytes; a long captured text is the most there is. */
export const RECORD_MAX = 256 * 1024;
export const PUSH_MOST = 200;
export const GONE = '_gone';
export const KINDS = ['entry', 'project', 'board', 'room', 'settings'] as const;

const STAMP = /^\d{13}-[a-z0-9]{4,16}$/;
const HASH = /^[a-f0-9]{64}$/;
const USER = /^[a-f0-9]{24}$/;
const FIELD = /^[\w.-]{1,60}$/;
const ok = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= 120 && !/[\x00-\x1f]/.test(id);

export interface Rec { fields: Record<string, unknown>; stamps: Record<string, string> }
export interface WireRecord extends Rec { kind: string; id: string; project?: string; seq?: number }

/**
 * Folds what arrived into what is held. A field is taken when its stamp is later than the one held. A record that
 * is gone holds nothing, and takes nothing written before it went; a later write to _gone brings it back, and the
 * fields sent with that are stamped after it.
 */
export function merge(old: Rec | null, inc: Rec): { rec: Rec; changed: boolean } {
  const rec: Rec = { fields: { ...(old?.fields ?? {}) }, stamps: { ...(old?.stamps ?? {}) } };
  let changed = false;
  const g = inc.stamps[GONE];
  if (g && g > (rec.stamps[GONE] ?? '')) {
    rec.stamps[GONE] = g;
    if (inc.fields[GONE] === true) rec.fields[GONE] = true; else delete rec.fields[GONE];
    // Whatever was written before it went, or before it came back, is not part of it any more.
    for (const k of Object.keys(rec.stamps)) if (k !== GONE && rec.stamps[k] < g) { delete rec.stamps[k]; delete rec.fields[k]; }
    changed = true;
  }
  if (rec.fields[GONE] === true) {
    const had = Object.keys(rec.fields).length > 1;
    return { rec: { fields: { [GONE]: true }, stamps: { [GONE]: rec.stamps[GONE] } }, changed: changed || had };
  }
  const floor = rec.stamps[GONE] ?? '';
  for (const [k, s] of Object.entries(inc.stamps)) {
    if (k === GONE || s < floor || s <= (rec.stamps[k] ?? '')) continue;
    rec.stamps[k] = s;
    if (inc.fields[k] === null || inc.fields[k] === undefined) delete rec.fields[k]; else rec.fields[k] = inc.fields[k];
    changed = true;
  }
  return { rec, changed };
}

/** A record as it may be stored, or why not. Unknown kinds, odd ids, stamps that aren't stamps and fields without one are refused. */
function checked(r: any): WireRecord | string {
  if (!r || typeof r !== 'object') return 'not a record';
  if (!(KINDS as readonly string[]).includes(r.kind)) return 'unknown kind';
  if (!ok(r.id)) return 'bad id';
  const fields = r.fields && typeof r.fields === 'object' && !Array.isArray(r.fields) ? r.fields : {}, stamps = r.stamps && typeof r.stamps === 'object' && !Array.isArray(r.stamps) ? r.stamps : {};
  const out: WireRecord = { kind: r.kind, id: r.id, project: typeof r.project === 'string' ? r.project.slice(0, 200) : '', fields: Object.create(null), stamps: Object.create(null) };
  const keys = Object.keys(stamps);
  if (!keys.length || keys.length > 120) return 'no fields';
  for (const k of keys) {
    if (!FIELD.test(k) || k === '__proto__' || k === 'constructor' || k === 'prototype') return 'bad field';
    if (typeof stamps[k] !== 'string' || !STAMP.test(stamps[k])) return 'bad stamp';
    out.stamps[k] = stamps[k];
    if (Object.prototype.hasOwnProperty.call(fields, k) && fields[k] !== undefined) out.fields[k] = fields[k];
  }
  return out;
}

export interface SyncDeps {
  db: DB; files: Bucket; maxBytes: number;
  one<T = any>(sql: string, ...v: unknown[]): Promise<T | null>;
  many<T = any>(sql: string, ...v: unknown[]): Promise<T[]>;
  run(sql: string, ...v: unknown[]): Promise<unknown>;
  need(req: Request): Promise<{ id: string; handle: string }>;
  hit(req: Request, name: 'syncUser' | 'blobUser', subject?: string): Promise<void>;
  fail(status: number, message: string, extra?: Record<string, unknown>): never;
  json(data: unknown, status?: number, headers?: Record<string, string>): Response;
  read(req: Request, most: number, message: string): Promise<Uint8Array>;
  body<T = any>(req: Request): Promise<T>;
  iso(): string; id(): string; sha256(data: ArrayBuffer | string): Promise<string>; size(bytes: number): string;
  /** Told the records a push wrote, as they now are, after they are written: the process record attests them. What it does can't undo the push. */
  wrote?(user: { id: string; handle: string }, records: { kind: string; id: string; fields: Record<string, unknown> }[]): Promise<unknown>;
}

/** What a file is, for a browser to show it: one of the pictures and films Ghast keeps, read from its first bytes. Anything else is only ever bytes. */
export function mediaType(b: Uint8Array): string {
  const is = (at: number, ...sig: number[]) => sig.every((v, i) => b[at + i] === v);
  if (is(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (is(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (is(0, 0x47, 0x49, 0x46, 0x38) && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) return 'image/gif';
  if (is(0, 0x52, 0x49, 0x46, 0x46) && is(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  if (is(4, 0x66, 0x74, 0x79, 0x70)) return is(8, 0x61, 0x76, 0x69, 0x66) ? 'image/avif' : is(8, 0x71, 0x74, 0x20, 0x20) ? 'video/quicktime' : 'video/mp4';
  if (is(0, 0x1a, 0x45, 0xdf, 0xa3)) return 'video/webm';
  return 'application/octet-stream';
}

const chunks = <T>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const marks = (n: number) => Array(n).fill('?').join(', ');
/** Where a part of a blob is kept. The account is in the name, so one account's bytes can never be read as another's. */
export const partKey = (user: string, hash: string, n: number) => `s-${user}-${hash}-${n}`;
const cursorOf = (seq: number, kind: string, id: string) => btoa(unescape(encodeURIComponent(JSON.stringify([seq, kind, id])))).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]!));
function uncursor(c: string): [number, string, string] | null {
  if (/^\d{1,15}$/.test(c)) return [Number(c), '￿', ''];
  try { const v = JSON.parse(decodeURIComponent(escape(atob(c.replace(/-/g, '+').replace(/_/g, '/'))))); return Array.isArray(v) && Number.isInteger(v[0]) && typeof v[1] === 'string' && typeof v[2] === 'string' ? [v[0], v[1], v[2]] : null; } catch { return null; }
}

export function createSync(d: SyncDeps) {
  const { db, one, many, run, fail, json } = d;
  // Never kept by a browser or anything between, and never readable as a page whatever the bytes are.
  const PRIVATE = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'x-robots-tag': 'noindex' };

  /** Bytes an account's private archive takes: its records, and its blobs at the size they said they would be. */
  const used = async (user: string) => (await one<{ n: number }>(`SELECT (SELECT COALESCE(SUM(size), 0) FROM sync_records WHERE user_id = ?) + (SELECT COALESCE(SUM(size), 0) FROM sync_blobs WHERE user_id = ? AND dead_at IS NULL) AS n`, user, user))!.n;
  const full = (limit: number) => fail(413, `Your account holds ${d.size(limit)} and is full. Nothing is lost: everything stays on your computer, and sending picks up when there is room.`, { full: true, limit });

  async function push(who: { id: string; handle: string }, p: any): Promise<Response> {
    const user = who.id, written: { kind: string; id: string; fields: Record<string, unknown> }[] = [];
    const all: unknown[] = Array.isArray(p.records) ? p.records : [];
    if (all.length > PUSH_MOST) fail(413, `Send at most ${PUSH_MOST} records at once.`);
    const refused: { kind?: string; id?: string; why: string }[] = [];
    let pending: WireRecord[] = [];
    const once = new Set<string>();
    for (const raw of all) {
      const r = checked(raw);
      if (typeof r === 'string') { refused.push({ kind: (raw as any)?.kind, id: (raw as any)?.id, why: r }); continue; }
      if (once.has(`${r.kind}\n${r.id}`)) { refused.push({ kind: r.kind, id: r.id, why: 'sent twice' }); continue; }
      once.add(`${r.kind}\n${r.id}`); pending.push(r);
    }
    let applied = 0, quota: number | undefined;
    // Two pushes may meet on one record. Each write names the revision it read; the one that lost reads again and merges again.
    for (let round = 0; round < 4 && pending.length; round++) {
      const held = new Map<string, { seq: number; size: number; rec: Rec }>();
      for (const part of chunks(pending, 40)) {
        for (const row of await many<any>(`SELECT kind, id, seq, size, data FROM sync_records WHERE user_id = ? AND (${part.map(() => '(kind = ? AND id = ?)').join(' OR ')})`, user, ...part.flatMap(r => [r.kind, r.id]))) {
          let rec: Rec = { fields: {}, stamps: {} };
          try { const v = JSON.parse(row.data); rec = { fields: v.f ?? {}, stamps: v.s ?? {} }; } catch { /* a row that can't be read is replaced */ }
          held.set(`${row.kind}\n${row.id}`, { seq: row.seq, size: row.size, rec });
        }
      }
      const writer = d.id(), at = d.iso(), writes: Stmt[] = [], wrote: WireRecord[] = [];
      let grow = 0;
      for (const r of pending) {
        const old = held.get(`${r.kind}\n${r.id}`), { rec, changed } = merge(old?.rec ?? null, r);
        if (!changed) continue;
        const gone = rec.fields[GONE] === true, data = JSON.stringify({ f: rec.fields, s: rec.stamps });
        if (data.length > RECORD_MAX) { refused.push({ kind: r.kind, id: r.id, why: 'too large' }); continue; }
        grow += data.length - (old?.size ?? 0);
        // A tombstone says nothing of where the record was: not even its project's name stays.
        const project = gone ? '' : r.project ?? '';
        writes.push(old
          ? db.prepare('UPDATE sync_records SET project = ?, gone = ?, size = ?, data = ?, writer = ?, updated_at = ?, seq = (SELECT seq FROM sync_state WHERE user_id = ?) WHERE user_id = ? AND kind = ? AND id = ? AND seq = ?')
            .bind(project, gone ? 1 : 0, data.length, data, writer, at, user, user, r.kind, r.id, old.seq)
          : db.prepare('INSERT INTO sync_records (user_id, kind, id, project, seq, gone, size, data, writer, updated_at) VALUES (?, ?, ?, ?, (SELECT seq FROM sync_state WHERE user_id = ?), ?, ?, ?, ?, ?) ON CONFLICT (user_id, kind, id) DO NOTHING')
            .bind(user, r.kind, r.id, project, user, gone ? 1 : 0, data.length, data, writer, at));
        wrote.push(r);
        if (!gone && r.kind === 'entry') written.push({ kind: r.kind, id: r.id, fields: rec.fields });
      }
      if (!writes.length) { pending = []; break; }
      if (grow > 0) { quota ??= await used(user); if (quota + grow > d.maxBytes) full(d.maxBytes); quota += grow; }
      // One revision for the whole batch, taken and used in one transaction: a pull never sees part of it, or a later one before it.
      await db.batch([db.prepare('INSERT INTO sync_state (user_id, seq) VALUES (?, 1) ON CONFLICT (user_id) DO UPDATE SET seq = seq + 1').bind(user), ...writes]);
      const done = new Set((await many<{ kind: string; id: string }>('SELECT kind, id FROM sync_records WHERE user_id = ? AND writer = ?', user, writer)).map(r => `${r.kind}\n${r.id}`));
      applied += done.size;
      pending = wrote.filter(r => !done.has(`${r.kind}\n${r.id}`));
    }
    if (d.wrote && written.length) await d.wrote(who, written).catch(() => {});
    if (pending.length) fail(409, 'Another computer was writing the same things. Try again.', { retry: true });
    const seq = (await one<{ seq: number }>('SELECT seq FROM sync_state WHERE user_id = ?', user))?.seq ?? 0;
    return json({ ok: true, seq, applied, refused });
  }

  async function pull(user: string, url: URL): Promise<Response> {
    const at = uncursor(url.searchParams.get('since') || '0') ?? fail(400, 'That marker isn’t valid.');
    const most = Math.min(Math.max(Number(url.searchParams.get('limit')) || 200, 1), 500);
    const rows = await many<any>(`SELECT kind, id, project, seq, size, data FROM sync_records WHERE user_id = ? AND (seq > ? OR (seq = ? AND (kind > ? OR (kind = ? AND id > ?)))) ORDER BY seq, kind, id LIMIT ?`,
      user, at[0], at[0], at[1], at[1], at[2], most + 1);
    const records: WireRecord[] = [];
    let bytes = 0, more = false;
    for (const row of rows) {
      if (records.length >= most || (records.length && bytes + row.size > 2 * MB)) { more = true; break; }
      let v: any = {}; try { v = JSON.parse(row.data); } catch { /* sent as empty */ }
      records.push({ kind: row.kind, id: row.id, project: row.project, seq: row.seq, fields: v.f ?? {}, stamps: v.s ?? {} });
      bytes += row.size;
    }
    const last = records[records.length - 1];
    return json({ records, cursor: last ? cursorOf(last.seq!, last.kind, last.id) : url.searchParams.get('since') || '0', more }, 200, PRIVATE);
  }

  const blobOf = (user: string, hash: string) => one<{ size: number; parts: number; type: string; done_at: string | null }>('SELECT size, parts, type, done_at FROM sync_blobs WHERE user_id = ? AND hash = ? AND dead_at IS NULL', user, hash);
  const have = async (user: string, hash: string) => (await many<{ n: number }>('SELECT n FROM sync_parts WHERE user_id = ? AND hash = ? ORDER BY n', user, hash)).map(r => r.n);

  async function putPart(req: Request, user: string, hash: string, n: number, url: URL): Promise<Response> {
    const total = Number(url.searchParams.get('size'));
    if (!Number.isInteger(total) || total < 1) fail(400, 'Say how large the whole file is.');
    if (total > BLOB_MAX) fail(413, `A file can be ${d.size(BLOB_MAX)} at most.`, { tooLarge: true, limit: BLOB_MAX });
    const parts = Math.ceil(total / CHUNK);
    if (!Number.isInteger(n) || n < 0 || n >= parts) fail(400, 'There is no such part.');
    let blob = await blobOf(user, hash);
    if (blob && blob.size !== total) fail(409, 'That file was started at a different size.', { size: blob.size });
    const bytes = await d.read(req, CHUNK, 'A part is 8 MB at most.');
    const want = n < parts - 1 ? CHUNK : total - CHUNK * (parts - 1);
    if (bytes.byteLength !== want) fail(400, 'That part did not arrive whole.');
    // A file of one part is checked against its name here. A longer one is checked by the app that brings it down, which has all of it.
    if (parts === 1 && (await d.sha256(bytes.buffer as ArrayBuffer)) !== hash) fail(400, 'The file did not arrive intact.');
    if (!blob) {
      if ((await used(user)) + total > d.maxBytes) full(d.maxBytes);
      const type = (req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      await run('INSERT OR IGNORE INTO sync_blobs (user_id, hash, size, parts, type, created_at) VALUES (?, ?, ?, ?, ?, ?)', user, hash, total, parts, /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type.slice(0, 100) : 'application/octet-stream', d.iso());
      // A blob being deleted for good under this name comes back as a new one.
      await run('UPDATE sync_blobs SET dead_at = NULL, done_at = NULL, size = ?, parts = ? WHERE user_id = ? AND hash = ? AND dead_at IS NOT NULL', total, parts, user, hash);
      blob = (await blobOf(user, hash))!;
    }
    if (!blob.done_at) {
      await d.files.put(partKey(user, hash, n), bytes.buffer as ArrayBuffer, { httpMetadata: { contentType: 'application/octet-stream' } });
      await run('INSERT OR IGNORE INTO sync_parts (user_id, hash, n) VALUES (?, ?, ?)', user, hash, n);
    }
    const got = await have(user, hash), done = got.length >= parts;
    if (done && !blob.done_at) await run('UPDATE sync_blobs SET done_at = ? WHERE user_id = ? AND hash = ?', d.iso(), user, hash);
    return json({ ok: true, hash, parts, have: got, done });
  }

  async function dropBlob(user: string, hash: string): Promise<void> {
    const blob = await one<{ parts: number }>('SELECT parts FROM sync_blobs WHERE user_id = ? AND hash = ?', user, hash);
    if (!blob) return;
    if (d.files.delete) await Promise.allSettled(Array.from({ length: blob.parts }, (_, n) => d.files.delete!(partKey(user, hash, n))));
    await db.batch([db.prepare('DELETE FROM sync_parts WHERE user_id = ? AND hash = ?').bind(user, hash), db.prepare('DELETE FROM sync_blobs WHERE user_id = ? AND hash = ?').bind(user, hash)]);
  }

  /** Deletes the bytes of blobs whose account is gone, a few at a time: a Worker may only make so many calls a request. */
  async function sweep(most = 12): Promise<number> {
    const rows = await many<{ user_id: string; hash: string }>('SELECT user_id, hash FROM sync_blobs WHERE dead_at IS NOT NULL LIMIT ?', most);
    for (const r of rows) await dropBlob(r.user_id, r.hash);
    return rows.length;
  }

  return {
    sweep,
    /** What goes with an account when it is deleted: its records at once, its blobs marked dead, unreachable, and swept. */
    forget: (user: string, at: string): Stmt[] => [
      db.prepare('DELETE FROM sync_records WHERE user_id = ?').bind(user), db.prepare('DELETE FROM sync_state WHERE user_id = ?').bind(user),
      db.prepare('UPDATE sync_blobs SET dead_at = ? WHERE user_id = ?').bind(at, user),
    ],
    used,
    /** /api/sync/… Every address needs the session token; there is nothing here for anyone else. */
    async api(req: Request, parts: string[], url: URL): Promise<Response> {
      const m = req.method, [a, b, c] = parts;
      const who = await d.need(req), user = who.id;
      if (!USER.test(user)) fail(403, 'This account can’t keep an archive here.');
      if (!a && m === 'GET') {
        const n = await one<{ seq: number | null; records: number }>('SELECT (SELECT seq FROM sync_state WHERE user_id = ?) AS seq, (SELECT COUNT(*) FROM sync_records WHERE user_id = ? AND gone = 0) AS records', user, user);
        return json({ ok: true, seq: n?.seq ?? 0, records: n?.records ?? 0, bytes: await used(user), limit: d.maxBytes, chunk: CHUNK, blobMax: BLOB_MAX }, 200, PRIVATE);
      }
      if (a === 'push' && !b && m === 'POST') { await d.hit(req, 'syncUser', user); const p = await d.body(req); if (Math.random() < 0.02) await sweep(4); return push(who, p); }
      if (a === 'pull' && !b && m === 'GET') { await d.hit(req, 'syncUser', user); return pull(user, url); }
      // A whole file in one answer, for a browser's <img> and <video>: the same bytes as the parts, under the kind their
      // first bytes show (never what an upload called itself), kept by that browser alone, and unable to run as a page.
      if (a === 'file' && b && HASH.test(b) && !c && (m === 'GET' || m === 'HEAD')) {
        const blob = await blobOf(user, b), etag = `"${b}"`;
        if (!blob?.done_at) return fail(404, 'No such file.');
        const head = { ...PRIVATE, 'cache-control': 'private, max-age=31536000, immutable', etag, 'content-length': String(blob.size) };
        if ((req.headers.get('if-none-match') ?? '').split(',').some(t => t.trim().replace(/^W\//, '') === etag)) return new Response(null, { status: 304, headers: head });
        const first = await d.files.get(partKey(user, b, 0));
        if (!first) return fail(404, 'No such file.');
        const start = new Uint8Array(await first.arrayBuffer());
        const type = mediaType(start);
        if (m === 'HEAD') return new Response(null, { headers: { ...head, 'content-type': type } });
        let n = 0;
        const body = new ReadableStream<Uint8Array>({
          async pull(ctl) {
            if (n === 0) { ctl.enqueue(start); n = 1; if (blob.parts <= 1) ctl.close(); return; }
            const part = await d.files.get(partKey(user, b, n));
            if (!part) { ctl.error(new Error('A part is missing.')); return; }
            ctl.enqueue(new Uint8Array(await part.arrayBuffer()));
            if (++n >= blob.parts) ctl.close();
          },
        });
        return new Response(body, { headers: { ...head, 'content-type': type } });
      }
      if (a === 'blobs') {
        if (b === 'missing' && !c && m === 'POST') {
          const hashes: string[] = [...new Set<string>(((await d.body(req)).hashes ?? []).filter((h: unknown) => typeof h === 'string' && HASH.test(h)))].slice(0, 1000), held = new Set<string>();
          for (const part of chunks(hashes, 90)) for (const r of await many<{ hash: string }>(`SELECT hash FROM sync_blobs WHERE user_id = ? AND done_at IS NOT NULL AND dead_at IS NULL AND hash IN (${marks(part.length)})`, user, ...part)) held.add(r.hash);
          return json({ missing: hashes.filter(h => !held.has(h)) }, 200, PRIVATE);
        }
        if (!b || !HASH.test(b)) fail(404, 'There is nothing at that address.');
        if (!c && m === 'GET') {
          const blob = (await blobOf(user, b)) ?? fail(404, 'No such file.');
          return json({ hash: b, size: blob.size, parts: blob.parts, type: blob.type, have: await have(user, b), done: !!blob.done_at }, 200, PRIVATE);
        }
        if (!c && m === 'DELETE') { await dropBlob(user, b); return json({ ok: true }); }
        if (c && /^\d{1,3}$/.test(c) && parts.length === 3 && m === 'PUT') { await d.hit(req, 'blobUser', user); return putPart(req, user, b, Number(c), url); }
        if (c && /^\d{1,3}$/.test(c) && parts.length === 3 && m === 'GET') {
          const blob = await blobOf(user, b);
          const f = blob?.done_at && Number(c) < blob.parts ? await d.files.get(partKey(user, b, Number(c))) : null;
          if (!f) return fail(404, 'No such file.');
          return new Response(await f.arrayBuffer(), { headers: { ...PRIVATE, 'content-type': 'application/octet-stream' } });
        }
      }
      return fail(404, 'There is nothing at that address.');
    },
  };
}
