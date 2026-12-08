-- 0007: the verified process record, and a project's process on its page.
-- attest_log: an append-only log for each account. One line for each picture
-- and why the first time the service saw it: the SHA-256 of the content, when,
-- the hash of the line before (prev), and the service's Ed25519 signature.
-- Hashes and times only, never a picture or a word. It goes with the account.
CREATE TABLE IF NOT EXISTS attest_log (
  user_id TEXT NOT NULL, seq INTEGER NOT NULL, hash TEXT NOT NULL, key TEXT NOT NULL, handle TEXT NOT NULL, block TEXT NOT NULL,
  content TEXT NOT NULL, at TEXT NOT NULL, prev TEXT NOT NULL, sig TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'sync',
  PRIMARY KEY (user_id, seq)
);
CREATE UNIQUE INDEX IF NOT EXISTS attest_content ON attest_log (user_id, content);
CREATE UNIQUE INDEX IF NOT EXISTS attest_hash ON attest_log (hash);
-- A published block's content hashes, so its line can be found: with its why
-- (content) and its picture alone (picture). process: its direction, what it
-- closed, its evidence, as JSON, only on a page that shows its process.
ALTER TABLE blocks ADD COLUMN content TEXT NOT NULL DEFAULT '';
ALTER TABLE blocks ADD COLUMN picture TEXT NOT NULL DEFAULT '';
ALTER TABLE blocks ADD COLUMN process TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS blocks_content ON blocks (content);
CREATE INDEX IF NOT EXISTS blocks_picture ON blocks (picture);
-- work: 1 when the person chose to show this public project's process on
-- their page, under Work. process: its directions and shipped block, as JSON.
-- Both are empty unless chosen.
ALTER TABLE rooms ADD COLUMN work INTEGER NOT NULL DEFAULT 0;
ALTER TABLE rooms ADD COLUMN process TEXT NOT NULL DEFAULT '';
