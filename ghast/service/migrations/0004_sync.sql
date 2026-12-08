-- 0004: the private archive, and rooms shared by a link.
-- sync_records: one small versioned record per entry, project, board, room
-- or settings, per account. data is JSON: the fields and the stamp each was
-- last written with. seq is the account's revision the record last changed
-- in, which is what a pull asks after. A deleted record stays as a tombstone
-- holding nothing but when it was deleted.
CREATE TABLE IF NOT EXISTS sync_records (
  user_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, project TEXT NOT NULL DEFAULT '', seq INTEGER NOT NULL,
  gone INTEGER NOT NULL DEFAULT 0, size INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL DEFAULT '', writer TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, kind, id)
);
CREATE INDEX IF NOT EXISTS sync_records_seq ON sync_records (user_id, seq, kind, id);
CREATE INDEX IF NOT EXISTS sync_records_writer ON sync_records (writer);
CREATE TABLE IF NOT EXISTS sync_state (user_id TEXT PRIMARY KEY, seq INTEGER NOT NULL DEFAULT 0);
-- sync_blobs: pictures and recordings of the private archive, by the SHA-256
-- of their bytes, per account. They are stored in parts (sync_parts) so a
-- long recording fits any store and an upload can be picked up again.
CREATE TABLE IF NOT EXISTS sync_blobs (
  user_id TEXT NOT NULL, hash TEXT NOT NULL, size INTEGER NOT NULL, parts INTEGER NOT NULL, type TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL, done_at TEXT, dead_at TEXT, PRIMARY KEY (user_id, hash)
);
CREATE INDEX IF NOT EXISTS sync_blobs_dead ON sync_blobs (dead_at);
CREATE TABLE IF NOT EXISTS sync_parts (user_id TEXT NOT NULL, hash TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (user_id, hash, n));
-- A room is public, or reachable only by a link nobody could guess.
ALTER TABLE rooms ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public';
ALTER TABLE rooms ADD COLUMN link TEXT NOT NULL DEFAULT '';
ALTER TABLE rooms ADD COLUMN what TEXT NOT NULL DEFAULT 'room';
CREATE INDEX IF NOT EXISTS rooms_link ON rooms (link);
