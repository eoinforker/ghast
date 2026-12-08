// The same service on Node, for local development and tests: SQLite
// stands in for D1 and a folder (or memory) for R2.

import * as fs from 'node:fs';
import * as path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Asset, Bucket, DB, Env, Stmt } from './app';
import type { Migration } from './migrate';

/** schema is run as it is (schema.sql makes a new database in one go); pass '' and use migrate() for one that may already exist. */
export function sqliteDB(file: string, schema: string): DB {
  const db = new DatabaseSync(file);
  if (schema) db.exec(schema);
  const stmt = (sql: string, values: unknown[] = []): Stmt & { exec(): void } => ({
    bind: (...v: unknown[]) => stmt(sql, v.map(x => x === undefined ? null : x)),
    first: async <T>() => (db.prepare(sql).get(...(values as any[])) as T | undefined) ?? null,
    all: async <T>() => ({ results: db.prepare(sql).all(...(values as any[])) as T[] }),
    run: async () => { db.prepare(sql).run(...(values as any[])); },
    exec: () => { db.prepare(sql).run(...(values as any[])); },
  });
  return {
    prepare: sql => stmt(sql),
    batch: async statements => { db.exec('BEGIN'); try { for (const s of statements) (s as any).exec(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
}

export function memoryBucket(): Bucket {
  const store = new Map<string, { bytes: ArrayBuffer; type?: string }>();
  return {
    put: async (key, body, opts) => { store.set(key, { bytes: body.slice(0), type: opts?.httpMetadata?.contentType }); },
    get: async key => { const f = store.get(key); return f ? { arrayBuffer: async () => f.bytes, httpMetadata: { contentType: f.type } } : null; },
    delete: async key => { store.delete(key); },
  };
}

/** A public picture is named by its hash; a part of someone's private archive by the account, the hash and which part. Nothing else is a file here. */
const KEY = /^([a-f0-9]{64}|s-[a-f0-9]{24}-[a-f0-9]{64}-\d{1,3})$/;
export function folderBucket(dir: string): Bucket {
  fs.mkdirSync(dir, { recursive: true });
  return {
    put: async (key, body, opts) => { if (!KEY.test(key)) throw new Error('Not a name a file is kept under.'); fs.writeFileSync(path.join(dir, key), Buffer.from(body)); fs.writeFileSync(path.join(dir, key + '.type'), opts?.httpMetadata?.contentType ?? ''); },
    get: async key => {
      const file = path.join(dir, key);
      if (!KEY.test(key) || !fs.existsSync(file)) return null;
      const buf = fs.readFileSync(file);
      return { arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, httpMetadata: { contentType: fs.readFileSync(file + '.type', 'utf8') } };
    },
    delete: async key => { if (KEY.test(key)) for (const f of [key, key + '.type']) fs.rmSync(path.join(dir, f), { force: true }); },
  };
}

export const localEnv = (schema: string, dir?: string): Env => ({ DB: sqliteDB(dir ? path.join(dir, 'ghast.sqlite') : ':memory:', schema), FILES: dir ? folderBucket(path.join(dir, 'files')) : memoryBucket() });

/** The numbered files in a migrations folder, in order. */
export const readMigrations = (dir: string): Migration[] =>
  fs.readdirSync(dir).filter(f => /^\d{4}_.+\.sql$/.test(f)).sort().map(f => ({ id: f.replace(/\.sql$/, ''), sql: fs.readFileSync(path.join(dir, f), 'utf8') }));

/** The website's fonts, icon and preview card from site/public, for the pages to use; whatever is missing is left out. */
export function readAssets(dir: string): Record<string, Asset> {
  const types: Record<string, string> = { '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' }, out: Record<string, Asset> = {};
  for (const p of ['/fonts/geist-400.woff2', '/fonts/geist-500.woff2', '/fonts/geist-mono-400.woff2', '/fonts/bricolage-grotesque.woff2', '/fonts/instrument-serif.woff2', '/fonts/instrument-serif-italic.woff2', '/og.png', '/favicon.svg']) {
    const file = path.join(dir, p);
    if (fs.existsSync(file)) out[p] = { body: new Uint8Array(fs.readFileSync(file)), type: types[path.extname(p)] };
  }
  return out;
}

/** The built web app (dist/web, from `node build.mjs`), read from disk each time so a rebuild shows at once. Without the folder there is no web app. */
export function readWebApp(dir: string): ((p: string) => Asset | null) | undefined {
  if (!fs.existsSync(path.join(dir, 'app', 'index.html'))) return undefined;
  const root = path.resolve(dir);
  return p => {
    const file = path.resolve(root, '.' + p);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return null;
    return { body: new Uint8Array(fs.readFileSync(file)), type: '' };
  };
}
