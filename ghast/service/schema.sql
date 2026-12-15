-- Ghast service: the whole current schema, for reading and for making a new
-- database in one go. Applies to Cloudflare D1 and to SQLite (local, tests).
-- A database that already exists is changed by the numbered files in
-- migrations/ instead; the last lines here mark those as already applied.
-- Keep the two in step: a test compares them.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE COLLATE NOCASE, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '', pass TEXT NOT NULL, created_at TEXT NOT NULL,
  email_verified_at TEXT, suspended_at TEXT, suspended_reason TEXT NOT NULL DEFAULT '',
  place TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', facts TEXT NOT NULL DEFAULT '', keepsakes TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, slug TEXT NOT NULL, title TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, taken_down_at TEXT, taken_down_reason TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public', link TEXT NOT NULL DEFAULT '', what TEXT NOT NULL DEFAULT 'room',
  work INTEGER NOT NULL DEFAULT 0, process TEXT NOT NULL DEFAULT '', standards TEXT NOT NULL DEFAULT '', board TEXT NOT NULL DEFAULT '', UNIQUE (user_id, slug)
);
CREATE INDEX IF NOT EXISTS rooms_link ON rooms (link);
CREATE INDEX IF NOT EXISTS rooms_recent ON rooms (updated_at DESC);
CREATE TABLE IF NOT EXISTS blocks (
  room_id TEXT NOT NULL, id TEXT NOT NULL, pos INTEGER NOT NULL, title TEXT NOT NULL DEFAULT '', why TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'capture', body TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', project TEXT NOT NULL DEFAULT '',
  made_at TEXT NOT NULL DEFAULT '', file TEXT NOT NULL DEFAULT '', w INTEGER, h INTEGER,
  via_handle TEXT NOT NULL DEFAULT '', via_slug TEXT NOT NULL DEFAULT '', via_id TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '', picture TEXT NOT NULL DEFAULT '', process TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (room_id, id)
);
CREATE INDEX IF NOT EXISTS blocks_via ON blocks (via_handle, via_id);
CREATE INDEX IF NOT EXISTS blocks_file ON blocks (file);
CREATE INDEX IF NOT EXISTS blocks_content ON blocks (content);
CREATE INDEX IF NOT EXISTS blocks_picture ON blocks (picture);
CREATE TABLE IF NOT EXISTS follows (follower TEXT NOT NULL, followee TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (follower, followee));
CREATE TABLE IF NOT EXISTS files (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL, blocked_at TEXT);
CREATE INDEX IF NOT EXISTS files_user ON files (user_id);
CREATE TABLE IF NOT EXISTS email_tokens (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS email_tokens_user ON email_tokens (user_id);
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY, room_id TEXT NOT NULL, handle TEXT NOT NULL, slug TEXT NOT NULL, block TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', reporter TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS reports_open ON reports (status, created_at DESC);
CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, until INTEGER NOT NULL, n INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS gone (handle TEXT NOT NULL, slug TEXT NOT NULL, user_id TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (handle, slug));
CREATE INDEX IF NOT EXISTS gone_user ON gone (user_id);
CREATE TABLE IF NOT EXISTS sync_records (
  user_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, project TEXT NOT NULL DEFAULT '', seq INTEGER NOT NULL,
  gone INTEGER NOT NULL DEFAULT 0, size INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL DEFAULT '', writer TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, kind, id)
);
CREATE INDEX IF NOT EXISTS sync_records_seq ON sync_records (user_id, seq, kind, id);
CREATE INDEX IF NOT EXISTS sync_records_writer ON sync_records (writer);
CREATE TABLE IF NOT EXISTS sync_state (user_id TEXT PRIMARY KEY, seq INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sync_blobs (
  user_id TEXT NOT NULL, hash TEXT NOT NULL, size INTEGER NOT NULL, parts INTEGER NOT NULL, type TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL, done_at TEXT, dead_at TEXT, PRIMARY KEY (user_id, hash)
);
CREATE INDEX IF NOT EXISTS sync_blobs_dead ON sync_blobs (dead_at);
CREATE TABLE IF NOT EXISTS sync_parts (user_id TEXT NOT NULL, hash TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (user_id, hash, n));
CREATE TABLE IF NOT EXISTS connections (
  user_id TEXT NOT NULL, room_id TEXT NOT NULL, block_id TEXT NOT NULL, by_user TEXT NOT NULL, via_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '', words TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, seen_at TEXT,
  PRIMARY KEY (user_id, room_id, block_id)
);
CREATE INDEX IF NOT EXISTS connections_unseen ON connections (user_id, seen_at, created_at);
CREATE INDEX IF NOT EXISTS connections_by ON connections (by_user);
CREATE INDEX IF NOT EXISTS connections_room ON connections (room_id);
CREATE TABLE IF NOT EXISTS memory_tokens (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, projects TEXT NOT NULL DEFAULT '*',
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT, last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS memory_tokens_user ON memory_tokens (user_id, created_at);
CREATE TABLE IF NOT EXISTS memory_reads (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, token_id TEXT NOT NULL, token_name TEXT NOT NULL, at TEXT NOT NULL,
  what TEXT NOT NULL, project TEXT NOT NULL DEFAULT '', blocks TEXT NOT NULL DEFAULT '[]', status INTEGER NOT NULL DEFAULT 200
);
CREATE INDEX IF NOT EXISTS memory_reads_user ON memory_reads (user_id, id);
CREATE TABLE IF NOT EXISTS attest_log (
  user_id TEXT NOT NULL, seq INTEGER NOT NULL, hash TEXT NOT NULL, key TEXT NOT NULL, handle TEXT NOT NULL, block TEXT NOT NULL,
  content TEXT NOT NULL, at TEXT NOT NULL, prev TEXT NOT NULL, sig TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'sync',
  PRIMARY KEY (user_id, seq)
);
CREATE UNIQUE INDEX IF NOT EXISTS attest_content ON attest_log (user_id, content);
CREATE UNIQUE INDEX IF NOT EXISTS attest_hash ON attest_log (hash);
CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, owner_id TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'team', billing TEXT NOT NULL DEFAULT 'preview',
  retention_days INTEGER NOT NULL DEFAULT 365, sso TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS teams_owner ON teams (owner_id);
CREATE TABLE IF NOT EXISTS team_members (
  team_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, joined_at TEXT NOT NULL, invited_by TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (team_id, user_id)
);
CREATE INDEX IF NOT EXISTS team_members_user ON team_members (user_id);
CREATE TABLE IF NOT EXISTS team_invites (
  id TEXT PRIMARY KEY, team_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, role TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', shares TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, uses INTEGER NOT NULL DEFAULT 0, max_uses INTEGER NOT NULL DEFAULT 1, revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS team_invites_team ON team_invites (team_id, created_at);
CREATE TABLE IF NOT EXISTS team_shares (
  id TEXT PRIMARY KEY, team_id TEXT NOT NULL, user_id TEXT NOT NULL, what TEXT NOT NULL, ref TEXT NOT NULL, direction TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS team_shares_once ON team_shares (team_id, user_id, what, ref, direction);
CREATE INDEX IF NOT EXISTS team_shares_user ON team_shares (user_id);
CREATE TABLE IF NOT EXISTS team_guest_shares (team_id TEXT NOT NULL, user_id TEXT NOT NULL, share_id TEXT NOT NULL, PRIMARY KEY (team_id, user_id, share_id));
CREATE TABLE IF NOT EXISTS team_tokens (
  id TEXT PRIMARY KEY, team_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, projects TEXT NOT NULL DEFAULT '*',
  created_by TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT, last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS team_tokens_team ON team_tokens (team_id, created_at);
CREATE TABLE IF NOT EXISTS team_reads (
  id INTEGER PRIMARY KEY AUTOINCREMENT, team_id TEXT NOT NULL, token_id TEXT NOT NULL DEFAULT '', who TEXT NOT NULL, at TEXT NOT NULL,
  what TEXT NOT NULL, project TEXT NOT NULL DEFAULT '', blocks TEXT NOT NULL DEFAULT '[]', owners TEXT NOT NULL DEFAULT '[]', status INTEGER NOT NULL DEFAULT 200
);
CREATE INDEX IF NOT EXISTS team_reads_team ON team_reads (team_id, id);
CREATE TABLE IF NOT EXISTS team_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, team_id TEXT NOT NULL, at TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS team_events_team ON team_events (team_id, id);
CREATE TABLE IF NOT EXISTS team_sso_starts (
  state_hash TEXT PRIMARY KEY, team_id TEXT NOT NULL, user_id TEXT NOT NULL, nonce TEXT NOT NULL, verifier TEXT NOT NULL, redirect TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS team_sso_links (
  team_id TEXT NOT NULL, user_id TEXT NOT NULL, subject TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', at TEXT NOT NULL,
  PRIMARY KEY (team_id, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS team_sso_subject ON team_sso_links (team_id, subject);
CREATE TABLE IF NOT EXISTS critiques (
  id TEXT PRIMARY KEY, room_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS critiques_room ON critiques (room_id, at DESC);
CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
INSERT OR IGNORE INTO _migrations (id, applied_at) VALUES ('0001_init', 'schema.sql'), ('0002_hardening', 'schema.sql'), ('0003_gone', 'schema.sql'), ('0004_sync', 'schema.sql'), ('0005_profiles', 'schema.sql'), ('0006_memory', 'schema.sql'), ('0007_process', 'schema.sql'), ('0008_teams', 'schema.sql'), ('0009_standards', 'schema.sql'), ('0010_board', 'schema.sql'), ('0011_critique', 'schema.sql');
