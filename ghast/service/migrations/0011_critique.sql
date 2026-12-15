-- 0011: notes on a public room. A signed-in person can leave one line of critique on someone's room;
-- it is shown under the work, with their handle, and never counted.
CREATE TABLE IF NOT EXISTS critiques (
  id TEXT PRIMARY KEY, room_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS critiques_room ON critiques (room_id, at DESC);
