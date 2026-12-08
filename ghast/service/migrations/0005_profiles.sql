-- 0005: a fuller profile, and being told once when a block of yours is connected.
-- place and link: where someone is from, and one web address. Both theirs to give.
-- facts: the plain facts of their archive (blocks kept, whys written, rooms
-- open, since when) as JSON, only if they chose to show them. Empty otherwise.
-- keepsakes: their firsts (which, when, the block's title) as JSON, only if
-- they chose to show the shelf. Empty otherwise.
ALTER TABLE users ADD COLUMN place TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN link TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN facts TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN keepsakes TEXT NOT NULL DEFAULT '';
-- connections: someone (by_user) put a block they kept from user_id into a
-- public room of their own. One row per room and block, so publishing the room
-- again says nothing twice. seen_at is set the first time its owner is shown
-- it, and it is never shown again. Nothing here is ever counted for anyone.
CREATE TABLE IF NOT EXISTS connections (
  user_id TEXT NOT NULL, room_id TEXT NOT NULL, block_id TEXT NOT NULL, by_user TEXT NOT NULL, via_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '', words TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, seen_at TEXT,
  PRIMARY KEY (user_id, room_id, block_id)
);
CREATE INDEX IF NOT EXISTS connections_unseen ON connections (user_id, seen_at, created_at);
CREATE INDEX IF NOT EXISTS connections_by ON connections (by_user);
CREATE INDEX IF NOT EXISTS connections_room ON connections (room_id);
