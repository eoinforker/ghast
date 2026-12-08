// The verified process record, on the service: an append-only log for each
// account, one signed line for each picture and why the first time the
// service sees it (synced to the private copy, or put on a shared page).
//
// A line holds hashes and a time, never a picture or a word, so the log of a
// private archive says nothing of what is in it. Lines are chained (each
// names the hash of the one before) and each is signed with the service's
// Ed25519 key. The rules, and the way to check them, are in
// ../../src/core/attest.ts; the public key is at /.well-known/ghast-key.
//
// A line is shown to anyone only when its picture and why are on a page the
// person chose to make public with its process (a project under Work). Every
// other line stays the account's own: GET /api/attest/log, with the session.

import type { DB, Stmt } from './app';
import { Content, Receipt, Signer, ZERO, attest, contentHash, receiptOut, whyText } from '../../src/core/attest';

export interface AttestDeps {
  db: DB;
  one<T = any>(sql: string, ...v: unknown[]): Promise<T | null>;
  many<T = any>(sql: string, ...v: unknown[]): Promise<T[]>;
  fail(status: number, message: string, extra?: Record<string, unknown>): never;
  json(data: unknown, status?: number, headers?: Record<string, string>): Response;
  need(req: Request): Promise<{ id: string; handle: string }>;
  now(): number;
  log(line: string): void;
  /** The service's key, or null when none is set: then nothing is attested, and the pages say so. */
  signer: Promise<Signer | null>;
  /** Made here rather than set: a development key, which the key's document says. */
  dev: boolean;
}

interface Row { user_id: string; seq: number; hash: string; key: string; handle: string; block: string; content: string; at: string; prev: string; sig: string; source: string }
export const ATTEST_LIMITS = { perCall: 500, page: 500 };
const HEX64 = /^[a-f0-9]{64}$/;
const BLOCK = /^[^\x00-\x1f\x7f]{1,120}$/;
const chunks = <T>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const marks = (n: number) => Array(n).fill('?').join(', ');
export const receiptOf = (r: Row): Receipt => ({ key: r.key, account: r.user_id, handle: r.handle, block: r.block, content: r.content, at: r.at, prev: r.prev, hash: r.hash, sig: r.sig });

export function createAttest(d: AttestDeps) {
  const { db, one, many, fail, json } = d;
  const iso = (ms = d.now()) => new Date(ms).toISOString();

  /**
   * Writes a line for each piece of content this account's log does not hold yet, in order, chained to the last
   * line. Two writers meeting on one account: the one that loses reads the end of the log again and carries on.
   * Returns how many lines were written. Never throws for want of a key: without one there is nothing to write.
   */
  async function note(user: { id: string; handle: string }, items: Content[], source: 'sync' | 'publish'): Promise<number> {
    const signer = await d.signer;
    if (!signer || !items.length) return 0;
    const want = new Map<string, Content>();
    for (const c of items) {
      if (typeof c.block !== 'string' || !BLOCK.test(c.block) || !(c.file === '' || HEX64.test(c.file))) continue;
      if (!c.file && !whyText(c.why)) continue;
      want.set(await contentHash(c), c);
      if (want.size >= ATTEST_LIMITS.perCall) break;
    }
    let written = 0;
    for (let round = 0; round < 4 && want.size; round++) {
      for (const part of chunks([...want.keys()], 90)) for (const r of await many<{ content: string }>(`SELECT content FROM attest_log WHERE user_id = ? AND content IN (${marks(part.length)})`, user.id, ...part)) want.delete(r.content);
      if (!want.size) break;
      const head = await one<{ seq: number; hash: string; at: string }>('SELECT seq, hash, at FROM attest_log WHERE user_id = ? ORDER BY seq DESC LIMIT 1', user.id);
      let seq = head?.seq ?? 0, prev = head?.hash ?? ZERO;
      // Time never goes backwards along a log, whichever Worker's clock wrote the line before.
      const at = head && head.at > iso() ? head.at : iso();
      const lines: Stmt[] = [], made: string[] = [];
      for (const [content, c] of want) {
        const r = await attest(signer, { account: user.id, handle: user.handle, block: c.block, content, at, prev });
        lines.push(db.prepare('INSERT INTO attest_log (user_id, seq, hash, key, handle, block, content, at, prev, sig, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(user.id, ++seq, r.hash, r.key, r.handle, r.block, r.content, r.at, r.prev, r.sig, source));
        made.push(content); prev = r.hash;
      }
      try { await db.batch(lines); written += made.length; for (const c of made) want.delete(c); }
      catch { /* another writer took the end of the log first: read it again */ }
    }
    if (want.size) d.log(JSON.stringify({ t: iso(), level: 'error', what: 'attest', error: `${want.size} not attested` }));
    return written;
  }

  /** The earliest line for each of these contents in this account. One per content: the log holds each once. */
  async function earliest(user: string, contents: string[]): Promise<Map<string, Receipt>> {
    const out = new Map<string, Receipt>();
    for (const part of chunks([...new Set(contents.filter(c => HEX64.test(c)))], 90)) for (const r of await many<Row>(`SELECT * FROM attest_log WHERE user_id = ? AND content IN (${marks(part.length)})`, user, ...part)) out.set(r.content, receiptOf(r));
    return out;
  }

  /** The key's public document, or null without a key. */
  async function keyDoc(origin: string) {
    const s = await d.signer;
    return s ? { alg: 'Ed25519', id: s.id, key: s.publicKey, encoding: 'base64url, the 32 raw bytes of the public key', statement: 'ghast-attest/1', content: 'ghast-content/1', dev: d.dev, verify: `${origin}/verify`, script: `${origin}/verify/ghast-verify.mjs`,
      says: 'A line signed with this key says: this exact picture and why were in this account on this service by this time. It does not say who made them.' } : null;
  }

  return {
    note, earliest, keyDoc, signer: d.signer,
    /** One line by its hash, with the account it belongs to. */
    byHash: async (hash: string) => HEX64.test(hash) ? one<Row>('SELECT * FROM attest_log WHERE hash = ?', hash) : null,
    /** An account's log goes with the account. */
    forget: (user: string): Stmt[] => [db.prepare('DELETE FROM attest_log WHERE user_id = ?').bind(user)],

    /** /api/attest/log: the whole of your own log, oldest first, a page at a time, for your app to check end to end. */
    async api(req: Request, parts: string[], url: URL): Promise<Response> {
      const [a, b] = parts;
      if (a === 'log' && !b && req.method === 'GET') {
        const user = await d.need(req);
        const after = Number(url.searchParams.get('after') ?? 0), most = Math.min(Math.max(Number(url.searchParams.get('limit')) || 200, 1), ATTEST_LIMITS.page);
        if (!Number.isInteger(after) || after < 0) fail(400, 'after must be a whole number.');
        const rows = await many<Row>('SELECT * FROM attest_log WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?', user.id, after, most + 1);
        const more = rows.length > most; if (more) rows.pop();
        const s = await d.signer;
        return json({ key: s ? { id: s.id, key: s.publicKey } : null, lines: rows.map(r => ({ seq: r.seq, source: r.source, ...receiptOut(receiptOf(r)) })), next: more ? rows[rows.length - 1].seq : null }, 200, { 'cache-control': 'private, no-store' });
      }
      return fail(404, 'There is nothing at that address.');
    },
  };
}
