-- 0001: accounts, sessions, rooms, blocks, follows, files. Safe on a database that already has them.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE COLLATE NOCASE, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '', pass TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, slug TEXT NOT NULL, title TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE (user_id, slug)
);
CREATE INDEX IF NOT EXISTS rooms_recent ON rooms (updated_at DESC);
CREATE TABLE IF NOT EXISTS blocks (
  room_id TEXT NOT NULL, id TEXT NOT NULL, pos INTEGER NOT NULL, title TEXT NOT NULL DEFAULT '', why TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'capture', body TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', project TEXT NOT NULL DEFAULT '',
  made_at TEXT NOT NULL DEFAULT '', file TEXT NOT NULL DEFAULT '', w INTEGER, h INTEGER,
  via_handle TEXT NOT NULL DEFAULT '', via_slug TEXT NOT NULL DEFAULT '', via_id TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (room_id, id)
);
CREATE INDEX IF NOT EXISTS blocks_via ON blocks (via_handle, via_id);
CREATE TABLE IF NOT EXISTS follows (follower TEXT NOT NULL, followee TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (follower, followee));
CREATE TABLE IF NOT EXISTS files (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL);
