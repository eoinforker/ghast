-- 0006: the design memory API, for agents the person allows.
-- memory_tokens: personal access tokens an agent reads the memory with. Kept
-- only as the SHA-256 of the token, which is shown to its owner once. projects
-- is a JSON list of the project names it may read, or "*" for all of them.
-- A token ends at expires_at, or when revoked_at is set.
CREATE TABLE IF NOT EXISTS memory_tokens (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, projects TEXT NOT NULL DEFAULT '*',
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT, last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS memory_tokens_user ON memory_tokens (user_id, created_at);
-- memory_reads: what an agent read with a token, for the person to see: when,
-- which token, what it asked, which project, and the ids of the blocks cited.
-- Never the words themselves.
CREATE TABLE IF NOT EXISTS memory_reads (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, token_id TEXT NOT NULL, token_name TEXT NOT NULL, at TEXT NOT NULL,
  what TEXT NOT NULL, project TEXT NOT NULL DEFAULT '', blocks TEXT NOT NULL DEFAULT '[]', status INTEGER NOT NULL DEFAULT 200
);
CREATE INDEX IF NOT EXISTS memory_reads_user ON memory_reads (user_id, id);
