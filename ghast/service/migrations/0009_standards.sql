-- 0009: a person's standards, published as a room page. standards: the
-- document (principles, palette, type, decisions, dead ends), as JSON the
-- service cleaned, only on a room whose what is 'standards'; its blocks are
-- what the document cites. Empty on every other room.
ALTER TABLE rooms ADD COLUMN standards TEXT NOT NULL DEFAULT '';
