// Schema migrations: numbered SQL files in ../migrations, applied in order
// and remembered in a _migrations table. The runner only uses prepare and
// batch, so the same code works on Cloudflare D1 and on the SQLite shim.
//
// Rules for a migration file: one statement per semicolon, no semicolons
// inside strings, comments on their own lines starting with "--". Never
// edit a file that has been applied anywhere; add the next number, and
// bring schema.sql (the whole current schema) up to date with it.

import type { DB } from './app';

export interface Migration { id: string; sql: string }

export const statements = (sql: string): string[] =>
  sql.split('\n').filter(l => !l.trim().startsWith('--')).join('\n').split(';').map(s => s.trim()).filter(Boolean);

/** Applies what hasn't been applied yet, each file in one transaction. Returns the ids it applied. */
export async function migrate(db: DB, migrations: Migration[], at = new Date().toISOString()): Promise<string[]> {
  const seen = () => db.prepare('SELECT id FROM _migrations').all<{ id: string }>();
  let rows: { id: string }[];
  try { rows = (await seen()).results; }
  catch { await db.prepare('CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)').run(); rows = (await seen()).results; }
  const done = new Set(rows.map(r => r.id)), applied: string[] = [];
  for (const m of [...migrations].sort((a, b) => a.id.localeCompare(b.id))) {
    if (done.has(m.id)) continue;
    try {
      // The marker goes first, so of two Workers starting at once the second fails on it before touching anything.
      await db.batch([db.prepare('INSERT INTO _migrations (id, applied_at) VALUES (?, ?)').bind(m.id, at), ...statements(m.sql).map(s => db.prepare(s))]);
      applied.push(m.id);
    } catch (e) {
      if (await db.prepare('SELECT 1 AS x FROM _migrations WHERE id = ?').bind(m.id).first()) continue;
      throw new Error(`Migration ${m.id} failed: ${e instanceof Error ? e.message : e}`);
    }
  }
  return applied;
}
