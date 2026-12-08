-- 0008: Ghast for teams. Teams, the people in them and their roles,
-- invitations, what members chose to share, the team's agent tokens, and the
-- record of reads and of what admins did. Nothing of a person's archive is
-- copied here: a share names a project, room or direction in its owner's
-- private copy, and the team reads it from there while the share lasts.
-- plan is 'team'; billing is 'preview' while no payment provider is connected.
-- retention_days: how long team_reads and team_events are kept, 0 for always.
-- sso: the team's single sign-on settings as JSON, or empty.
CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, owner_id TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'team', billing TEXT NOT NULL DEFAULT 'preview',
  retention_days INTEGER NOT NULL DEFAULT 365, sso TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS teams_owner ON teams (owner_id);
-- role: owner, admin, member or guest. The owner is also teams.owner_id.
CREATE TABLE IF NOT EXISTS team_members (
  team_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL, joined_at TEXT NOT NULL, invited_by TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (team_id, user_id)
);
CREATE INDEX IF NOT EXISTS team_members_user ON team_members (user_id);
-- An invitation: by link, or to one email address. Kept only as the SHA-256 of
-- its token, which is shown to the admin who made it once. shares: for a
-- guest, the JSON list of share ids they will see.
CREATE TABLE IF NOT EXISTS team_invites (
  id TEXT PRIMARY KEY, team_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, role TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', shares TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, uses INTEGER NOT NULL DEFAULT 0, max_uses INTEGER NOT NULL DEFAULT 1, revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS team_invites_team ON team_invites (team_id, created_at);
-- A share: one member's grant of one project (ref is its name), room (ref is
-- its id) or direction (ref is the project, direction its id) to one team.
CREATE TABLE IF NOT EXISTS team_shares (
  id TEXT PRIMARY KEY, team_id TEXT NOT NULL, user_id TEXT NOT NULL, what TEXT NOT NULL, ref TEXT NOT NULL, direction TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS team_shares_once ON team_shares (team_id, user_id, what, ref, direction);
CREATE INDEX IF NOT EXISTS team_shares_user ON team_shares (user_id);
-- What a guest may see: the shares they were invited to, one row each.
CREATE TABLE IF NOT EXISTS team_guest_shares (team_id TEXT NOT NULL, user_id TEXT NOT NULL, share_id TEXT NOT NULL, PRIMARY KEY (team_id, user_id, share_id));
-- The team's agent tokens: as memory_tokens, for one team. projects is a JSON
-- list of team project names ("handle/Project") or "*".
CREATE TABLE IF NOT EXISTS team_tokens (
  id TEXT PRIMARY KEY, team_id TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, projects TEXT NOT NULL DEFAULT '*',
  created_by TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked_at TEXT, last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS team_tokens_team ON team_tokens (team_id, created_at);
-- Every read of the team's memory or space: by an agent's token (token_id) or
-- by a person (who). owners: the handles whose blocks were cited. Block ids,
-- never words.
CREATE TABLE IF NOT EXISTS team_reads (
  id INTEGER PRIMARY KEY AUTOINCREMENT, team_id TEXT NOT NULL, token_id TEXT NOT NULL DEFAULT '', who TEXT NOT NULL, at TEXT NOT NULL,
  what TEXT NOT NULL, project TEXT NOT NULL DEFAULT '', blocks TEXT NOT NULL DEFAULT '[]', owners TEXT NOT NULL DEFAULT '[]', status INTEGER NOT NULL DEFAULT 200
);
CREATE INDEX IF NOT EXISTS team_reads_team ON team_reads (team_id, id);
-- What was done in a team and by whom: invitations, joins, roles, removals,
-- shares, tokens, settings. Handles and plain words, never a token.
CREATE TABLE IF NOT EXISTS team_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, team_id TEXT NOT NULL, at TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS team_events_team ON team_events (team_id, id);
-- Single sign-on: a sign-in started (state, nonce and PKCE verifier, kept
-- hashed where they can be), and the link it made between an account and the
-- identity provider's subject for one team.
CREATE TABLE IF NOT EXISTS team_sso_starts (
  state_hash TEXT PRIMARY KEY, team_id TEXT NOT NULL, user_id TEXT NOT NULL, nonce TEXT NOT NULL, verifier TEXT NOT NULL, redirect TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS team_sso_links (
  team_id TEXT NOT NULL, user_id TEXT NOT NULL, subject TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', at TEXT NOT NULL,
  PRIMARY KEY (team_id, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS team_sso_subject ON team_sso_links (team_id, subject);
