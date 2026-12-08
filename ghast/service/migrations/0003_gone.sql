-- 0003: addresses where a room used to be public, so its page can say 410 Gone
-- rather than 404. Only the address is kept; it is deleted with the account,
-- and when the room is published again.
CREATE TABLE IF NOT EXISTS gone (handle TEXT NOT NULL, slug TEXT NOT NULL, user_id TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (handle, slug));
CREATE INDEX IF NOT EXISTS gone_user ON gone (user_id);
