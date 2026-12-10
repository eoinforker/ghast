-- Published Board arrangement on shared projects: stored as cleaned Canvas JSON on the room.
ALTER TABLE rooms ADD COLUMN board TEXT NOT NULL DEFAULT '';
