-- 0002: session expiry, email verification and password reset, takedowns,
-- suspensions, blocked pictures, reports and rate limits.
ALTER TABLE users ADD COLUMN email_verified_at TEXT;
ALTER TABLE users ADD COLUMN suspended_at TEXT;
ALTER TABLE users ADD COLUMN suspended_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN expires_at TEXT;
-- Sessions made before expiry existed get the same ninety days as new ones.
UPDATE sessions SET expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '+90 days') WHERE expires_at IS NULL;
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
ALTER TABLE rooms ADD COLUMN taken_down_at TEXT;
ALTER TABLE rooms ADD COLUMN taken_down_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE files ADD COLUMN blocked_at TEXT;
CREATE INDEX IF NOT EXISTS files_user ON files (user_id);
CREATE INDEX IF NOT EXISTS blocks_file ON blocks (file);
CREATE TABLE IF NOT EXISTS email_tokens (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS email_tokens_user ON email_tokens (user_id);
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY, room_id TEXT NOT NULL, handle TEXT NOT NULL, slug TEXT NOT NULL, block TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', reporter TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS reports_open ON reports (status, created_at DESC);
CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, until INTEGER NOT NULL, n INTEGER NOT NULL);
