// Ghast for teams, on the service: teams, the people in them and their
// roles, invitations, the shares members chose to bring in, the team's
// space and design memory, the team's agent tokens, the record of every
// read and of what admins did, retention, and single sign-on with OIDC.
//
// The rules are in ../../src/core/teams.ts, ../../src/core/plans.ts and
// ../../src/core/oidc.ts. The threat model is in ../../SECURITY.md, "Ghast
// for teams". In short:
//
//   - Nothing of a person's is in a team until they share it. A share is a
//     grant read from their private copy as it stands, never a copy, and it
//     ends when they withdraw it, leave, are removed or become a guest.
//   - A team answers only its own people, by session. To anyone else, a team
//     and everything in it is "No such team": the same 404 whether it exists.
//   - A guest sees only the shares they were invited to.
//   - An agent reads the team's memory with a team token (gorg_): made by an
//     admin, scoped to the team and to projects, revocable, every read
//     written down with whose blocks it cited. It opens nothing else.
//   - Billing is a free preview: there is no payment provider and no checkout.

import type { DB, Stmt } from './app';
import type { Reader } from './memory';
import { citedIn, memoryMarkdown } from '../../src/core/memory';
import { memoryFor, projectFor } from '../../src/core/memorytools';
import { decisionLog } from '../../src/core/directions';
import {
  Role, ShareRef, SharedPart, SyncRecord, can, cleanInvite, cleanRetention, cleanShare, isRole, keptSince, mayManage, ownersOf, recordsFor, shareTitle, teamName, teamProject, teamSource,
} from '../../src/core/teams';
import { BILLING, PLANS, TeamLimits } from '../../src/core/plans';
import { OIDCConfig, SAML_SAYS, SSO_DAYS, authorizeURL, cleanDiscovery, cleanSSO, discoveryURL, domainOK, pkceChallenge, verifyIdToken } from '../../src/core/oidc';

export const ORG_TOKEN = /^gorg_[\w-]{43}$/;
export const INVITE_TOKEN = /^ginv_[\w-]{43}$/;
const ID = /^[a-f0-9]{24}$/;
const HASH = /^[a-f0-9]{64}$/;
const PRIVATE = { 'cache-control': 'private, no-store' };
const DAY = 86_400_000;
/** How many reads and events a team's record answers with at once, and the most blocks a share lists in the space. */
const MOST = { page: 500, blocks: 300, days: 365 };

interface User { id: string; handle: string; name: string; email: string; email_verified_at: string | null; suspended_at: string | null }
interface Team { id: string; name: string; owner_id: string; plan: string; billing: string; retention_days: number; sso: string; created_at: string }
interface Share { id: string; team_id: string; user_id: string; what: string; ref: string; direction: string; title: string; created_at: string; handle: string; name: string }
interface OrgToken { id: string; team_id: string; name: string; projects: string; created_by: string; created_at: string; expires_at: string; revoked_at: string | null; last_used_at: string | null }
type RateName = 'memoryToken' | 'memoryIP' | 'teamUser' | 'teamInvite' | 'teamJoin';

export interface TeamDeps {
  db: DB;
  one<T = any>(sql: string, ...v: unknown[]): Promise<T | null>;
  many<T = any>(sql: string, ...v: unknown[]): Promise<T[]>;
  run(sql: string, ...v: unknown[]): Promise<unknown>;
  need(req: Request): Promise<User>;
  hit(req: Request, name: RateName, subject?: string): Promise<void>;
  fail(status: number, message: string, extra?: Record<string, unknown>): never;
  json(data: unknown, status?: number, headers?: Record<string, string>): Response;
  body<T = any>(req: Request): Promise<T>;
  now(): number;
  id(): string;
  secret(): string;
  sha256(s: string): Promise<string>;
  origin(req: Request): string;
  limits: TeamLimits;
  /** Sends one email, or says it couldn't: 'sent', 'off' (no sender here) or 'failed'. */
  mail(to: string, subject: string, text: string): Promise<'sent' | 'off' | 'failed'>;
  mailOn: boolean;
  /** A part of a file from someone's private archive, by owner, hash and part. */
  part(user: string, hash: string, n: number): Promise<ArrayBuffer | null>;
  pictureType(b: Uint8Array): string | null;
  fetch: typeof fetch;
}

const scopeOf = (projects: string): string[] | null => { if (projects === '*') return null; try { const v = JSON.parse(projects); return Array.isArray(v) ? v.filter((p): p is string => typeof p === 'string') : []; } catch { return []; } };
const label = (v: unknown, most = 60) => (typeof v === 'string' ? v : '').replace(/[\x00-\x1f\x7f]/g, '').replace(/\s+/g, ' ').trim().slice(0, most);
const parsed = <T>(s: string, d: T): T => { try { return s ? JSON.parse(s) as T : d; } catch { return d; } };

export function createTeams(d: TeamDeps) {
  const { db, one, many, run, fail, json } = d;
  const iso = (ms = d.now()) => new Date(ms).toISOString();
  const nobody = (): never => fail(404, 'No such team.');

  // MARK: Who may

  async function teamOf(tid: string): Promise<Team | null> { return ID.test(tid) ? one<Team>('SELECT * FROM teams WHERE id = ?', tid) : null; }
  /** The team and the asker's role in it. To anyone not in it, the team does not exist. */
  async function membership(tid: string, user: User): Promise<{ team: Team; role: Role }> {
    const team = (await teamOf(tid)) ?? nobody();
    const m = await one<{ role: string }>('SELECT role FROM team_members WHERE team_id = ? AND user_id = ?', team.id, user.id);
    if (!m || !isRole(m.role)) return nobody();
    return { team, role: m.role };
  }
  const ssoOf = (team: Team): OIDCConfig | null => { const s = parsed<any>(team.sso, null); return s && s.kind === 'oidc' ? s : null; };
  /** A team that requires single sign-on lets nobody but its owner into what it holds without a recent link. */
  async function signedOn(team: Team, user: User, role: Role): Promise<void> {
    const sso = ssoOf(team);
    if (!sso?.required || role === 'owner') return;
    const link = await one<{ at: string }>('SELECT at FROM team_sso_links WHERE team_id = ? AND user_id = ?', team.id, user.id);
    if (!link || link.at < iso(d.now() - SSO_DAYS * DAY)) fail(403, 'This team asks its people to sign in with its identity provider first.', { sso: true });
  }
  async function allowed(req: Request, tid: string, action: Parameters<typeof can>[1], gated = true): Promise<{ team: Team; role: Role; user: User }> {
    const user = await d.need(req);
    await d.hit(req, 'teamUser', user.id);
    const { team, role } = await membership(tid, user);
    if (!can(role, action)) fail(403, action === 'share' ? 'A guest sees what they were invited to and brings nothing in.' : 'Only the team’s owner or an admin can do that.');
    if (gated) await signedOn(team, user, role);
    return { team, role, user };
  }

  // MARK: The record

  async function prune(team: Team) {
    const since = keptSince(team.retention_days, d.now());
    if (!since) return;
    await db.batch([db.prepare('DELETE FROM team_reads WHERE team_id = ? AND at < ?').bind(team.id, since), db.prepare('DELETE FROM team_events WHERE team_id = ? AND at < ?').bind(team.id, since)]);
  }
  async function event(team: Team, actor: string, action: string, detail = '') {
    await run('INSERT INTO team_events (team_id, at, actor, action, detail) VALUES (?, ?, ?, ?, ?)', team.id, iso(), actor, action, detail.slice(0, 300));
    if (Math.random() < 0.1) await prune(team);
  }
  async function noteRead(team: Team, by: { token?: string; who: string }, what: string, project: string | null, ids: string[], owners: string[], status = 200) {
    await run('INSERT INTO team_reads (team_id, token_id, who, at, what, project, blocks, owners, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      team.id, by.token ?? '', by.who, iso(), what.slice(0, 60), (project ?? '').slice(0, 200), JSON.stringify(ids.slice(0, 200)), JSON.stringify(owners.slice(0, 50)), status);
    if (Math.random() < 0.05) await prune(team);
  }

  // MARK: What the team may read

  /** The shares a person in the team sees: every live share for the team's members, only their own grants for a guest. Never a suspended account's. */
  async function sharesFor(team: Team, viewer: { id: string; role: Role } | null): Promise<Share[]> {
    const base = `SELECT s.*, u.handle, u.name FROM team_shares s JOIN users u ON u.id = s.user_id JOIN team_members m ON m.team_id = s.team_id AND m.user_id = s.user_id
      WHERE s.team_id = ? AND u.suspended_at IS NULL AND m.role != 'guest'`;
    if (viewer?.role === 'guest') return many<Share>(`${base} AND s.id IN (SELECT share_id FROM team_guest_shares WHERE team_id = ? AND user_id = ?) ORDER BY s.created_at`, team.id, team.id, viewer.id);
    return many<Share>(`${base} ORDER BY s.created_at`, team.id);
  }
  /** The private copies the shares are read from: each owner's once. */
  async function recordsOf(users: string[]): Promise<Map<string, SyncRecord[]>> {
    const out = new Map<string, SyncRecord[]>();
    for (const u of [...new Set(users)]) {
      const rows = await many<{ kind: string; id: string; project: string; data: string }>("SELECT kind, id, project, data FROM sync_records WHERE user_id = ? AND gone = 0 AND kind IN ('entry', 'project', 'room', 'settings')", u);
      out.set(u, rows.flatMap(r => { try { const v = JSON.parse(r.data); return [{ kind: r.kind, id: r.id, project: r.project, fields: v.f ?? {} }]; } catch { return []; } }));
    }
    return out;
  }
  const refOf = (s: Share): ShareRef => ({ what: s.what as ShareRef['what'], ref: s.ref, ...(s.direction ? { direction: s.direction } : {}) });
  async function partsOf(shares: Share[]): Promise<{ part: SharedPart | null; share: Share; raw: SyncRecord[] }[]> {
    const recs = await recordsOf(shares.map(s => s.user_id));
    return shares.map(s => {
      const all = recs.get(s.user_id) ?? [];
      const got = recordsFor(refOf(s), all);
      const struck = parsed<any>(JSON.stringify(all.find(r => r.kind === 'settings')?.fields.memory ?? {}), {})?.struck;
      return { share: s, raw: all, part: got ? { share: s.id, handle: s.handle, ref: refOf(s), records: got, struck: Array.isArray(struck) ? struck.filter((k: unknown): k is string => typeof k === 'string') : [] } : null };
    });
  }
  async function sourceOf(team: Team, viewer: { id: string; role: Role } | null, allowed: string[] | null) {
    const parts = await partsOf(await sharesFor(team, viewer));
    return teamSource(parts.flatMap(p => p.part ? [p.part] : []), allowed, d.now());
  }

  /** The picture a block shows, by its hash, from its owner's private copy. */
  const fileOf = (r: SyncRecord): { hash: string; w?: number; h?: number } | null => {
    const f = r.fields as any, files = f._files && typeof f._files === 'object' ? f._files : {};
    const x = typeof f.imageFile === 'string' ? files[f.imageFile] : null;
    return x && HASH.test(x.hash) ? { hash: x.hash, ...(Number.isFinite(f.w) ? { w: f.w } : {}), ...(Number.isFinite(f.h) ? { h: f.h } : {}) } : null;
  };

  // MARK: The team's agent tokens

  /** A team token, for the memory API: the reader it opens. Refused in the same words as a person's token where it can be. */
  async function reader(req: Request, raw: string): Promise<Reader> {
    if (!ORG_TOKEN.test(raw)) { await d.hit(req, 'memoryIP'); return fail(401, 'That isn’t a memory token.'); }
    const t = await one<OrgToken>('SELECT * FROM team_tokens WHERE token_hash = ?', await d.sha256(raw));
    if (!t) { await d.hit(req, 'memoryIP'); return fail(401, 'That memory token isn’t one this service knows.'); }
    if (t.revoked_at) return fail(401, 'That memory token was revoked.', { revoked: true });
    if (t.expires_at <= iso()) return fail(401, 'That memory token has expired.', { expired: true });
    const team = (await teamOf(t.team_id)) ?? fail(401, 'That memory token’s team is gone.', { revoked: true });
    await d.hit(req, 'memoryToken', t.id);
    if (!t.last_used_at || Date.parse(t.last_used_at) < d.now() - 60_000) await run('UPDATE team_tokens SET last_used_at = ? WHERE id = ?', iso(), t.id);
    let owners = new Map<string, string>();
    return {
      kind: 'team',
      // Every member's shares, never a guest's view: a token is the team's, narrowed by the projects it names.
      source: async () => { const src = await sourceOf(team, null, scopeOf(t.projects)); owners = src.owners; return src; },
      record: (what, project, ids, status) => noteRead(team, { token: t.id, who: t.name }, what, project, ids, ownersOf(ids, owners), status),
    };
  }

  // MARK: Answers

  const teamOut = async (team: Team, role: Role, user: User) => {
    const counts = (await one<{ people: number; guests: number; shares: number }>(`SELECT (SELECT COUNT(*) FROM team_members WHERE team_id = ?) AS people, (SELECT COUNT(*) FROM team_members WHERE team_id = ? AND role = 'guest') AS guests,
      (SELECT COUNT(*) FROM team_shares WHERE team_id = ?) AS shares`, team.id, team.id, team.id))!;
    const sso = ssoOf(team), link = sso ? await one<{ at: string }>('SELECT at FROM team_sso_links WHERE team_id = ? AND user_id = ?', team.id, user.id) : null;
    return {
      id: team.id, name: team.name, role, createdAt: team.created_at, people: counts.people, guests: counts.guests, shares: role === 'guest' ? (await sharesFor(team, { id: user.id, role })).length : counts.shares,
      plan: team.plan, billing: BILLING, retentionDays: team.retention_days,
      sso: sso ? { kind: 'oidc', issuer: sso.issuer, required: sso.required, ...(can(role, 'sso') ? { clientId: sso.clientId, domain: sso.domain ?? '' } : {}), linked: link ? link.at : null } : null,
    };
  };
  const tokenOut = (t: OrgToken) => ({ id: t.id, name: t.name, projects: scopeOf(t.projects) ?? '*', createdAt: t.created_at, expiresAt: t.expires_at, revokedAt: t.revoked_at, lastUsedAt: t.last_used_at, live: !t.revoked_at && t.expires_at > iso() });
  const inviteOut = (i: any) => ({ id: i.id, role: i.role, email: i.email || null, shares: parsed<string[]>(i.shares, []), createdAt: i.created_at, expiresAt: i.expires_at, uses: i.uses, most: i.max_uses, live: !i.revoked_at && i.expires_at > iso() && i.uses < i.max_uses });

  /** Everything that goes when someone leaves a team, however they leave. */
  const leaving = (team: string, user: string): Stmt[] => [
    db.prepare('DELETE FROM team_members WHERE team_id = ? AND user_id = ?').bind(team, user),
    db.prepare('DELETE FROM team_guest_shares WHERE share_id IN (SELECT id FROM team_shares WHERE team_id = ? AND user_id = ?)').bind(team, user),
    db.prepare('DELETE FROM team_shares WHERE team_id = ? AND user_id = ?').bind(team, user),
    db.prepare('DELETE FROM team_guest_shares WHERE team_id = ? AND user_id = ?').bind(team, user),
    db.prepare('DELETE FROM team_sso_links WHERE team_id = ? AND user_id = ?').bind(team, user),
    db.prepare('UPDATE team_tokens SET revoked_at = ? WHERE team_id = ? AND created_by = ? AND revoked_at IS NULL').bind(iso(), team, user),
  ];
  const wholeTeam = (team: string): Stmt[] => ['team_members', 'team_invites', 'team_shares', 'team_guest_shares', 'team_tokens', 'team_reads', 'team_events', 'team_sso_starts', 'team_sso_links']
    .map(t => db.prepare(`DELETE FROM ${t} WHERE team_id = ?`).bind(team)).concat(db.prepare('DELETE FROM teams WHERE id = ?').bind(team));

  async function invited(token: unknown, user: User) {
    if (typeof token !== 'string' || !INVITE_TOKEN.test(token)) return fail(404, 'That invitation has expired, was used, or was never made.');
    const i = await one<any>('SELECT i.*, u.handle AS by_handle FROM team_invites i LEFT JOIN users u ON u.id = i.created_by WHERE i.token_hash = ?', await d.sha256(token));
    if (!i || i.revoked_at || i.expires_at <= iso() || i.uses >= i.max_uses) return fail(404, 'That invitation has expired, was used, or was never made.');
    const team = (await teamOf(i.team_id)) ?? fail(404, 'That invitation has expired, was used, or was never made.');
    // An invitation sent to an address is for whoever holds that address: one forwarded to anyone else opens nothing.
    if (i.email && (i.email !== user.email.toLowerCase() || (d.mailOn && !user.email_verified_at))) fail(403, d.mailOn && i.email === user.email.toLowerCase() ? 'Confirm your email address first: this invitation was sent to it.' : 'This invitation was sent to a different email address.', { email: true });
    return { i, team };
  }

  async function api(req: Request, parts: string[], url: URL): Promise<Response> {
    const m = req.method, [tid, what, x, y] = parts;
    const q = (k: string) => url.searchParams.get(k) ?? '';

    // The teams you are in, and making one.
    if (!tid) {
      const user = await d.need(req);
      if (m === 'GET') {
        const rows = await many<Team & { role: string }>('SELECT t.*, m.role FROM teams t JOIN team_members m ON m.team_id = t.id WHERE m.user_id = ? ORDER BY t.created_at', user.id);
        return json({ teams: await Promise.all(rows.map(t => teamOut(t, t.role as Role, user))), plans: PLANS, billing: BILLING, limits: d.limits }, 200, PRIVATE);
      }
      if (m === 'POST') {
        await d.hit(req, 'teamUser', user.id);
        const name = teamName((await d.body(req)).name) || fail(400, 'A team needs a name.');
        const owned = (await one<{ n: number }>('SELECT COUNT(*) AS n FROM teams WHERE owner_id = ?', user.id))!.n;
        if (owned >= d.limits.teams) fail(403, `One person can run ${d.limits.teams} teams here. Hand one on, or close one, first.`, { limit: true });
        const team: Team = { id: d.id(), name, owner_id: user.id, plan: 'team', billing: 'preview', retention_days: 365, sso: '', created_at: iso() };
        await db.batch([
          db.prepare('INSERT INTO teams (id, name, owner_id, plan, billing, retention_days, sso, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(team.id, team.name, team.owner_id, team.plan, team.billing, team.retention_days, '', team.created_at),
          db.prepare("INSERT INTO team_members (team_id, user_id, role, joined_at) VALUES (?, ?, 'owner', ?)").bind(team.id, user.id, team.created_at),
        ]);
        await event(team, user.handle, 'made the team');
        return json({ team: await teamOut(team, 'owner', user) }, 201, PRIVATE);
      }
      return fail(405, 'Not here.');
    }

    // An invitation: what it is for, and accepting it.
    if (tid === 'peek' && !what && m === 'POST') {
      const user = await d.need(req);
      await d.hit(req, 'teamJoin', user.id);
      const { i, team } = await invited((await d.body(req)).token, user);
      const mine = await one('SELECT role FROM team_members WHERE team_id = ? AND user_id = ?', team.id, user.id);
      return json({ team: { id: team.id, name: team.name }, role: i.role, by: i.by_handle ?? '', already: !!mine }, 200, PRIVATE);
    }
    if (tid === 'join' && !what && m === 'POST') {
      const user = await d.need(req);
      await d.hit(req, 'teamJoin', user.id);
      const { i, team } = await invited((await d.body(req)).token, user);
      const mine = await one<{ role: string }>('SELECT role FROM team_members WHERE team_id = ? AND user_id = ?', team.id, user.id);
      if (mine) return json({ team: await teamOut(team, mine.role as Role, user), already: true }, 200, PRIVATE);
      const people = (await one<{ n: number }>('SELECT COUNT(*) AS n FROM team_members WHERE team_id = ?', team.id))!.n;
      if (people >= d.limits.people) fail(403, `This team has ${d.limits.people} people, as many as a team holds here.`, { limit: true });
      // A guest is given exactly the shares the invitation named, as far as they are still there.
      const shares = i.role === 'guest' ? (await many<{ id: string }>(`SELECT id FROM team_shares WHERE team_id = ? AND id IN (${parsed<string[]>(i.shares, []).filter(s => ID.test(s)).map(() => '?').join(', ') || "''"})`, team.id, ...parsed<string[]>(i.shares, []).filter(s => ID.test(s)))).map(r => r.id) : [];
      const at = iso();
      await db.batch([
        db.prepare('UPDATE team_invites SET uses = uses + 1 WHERE id = ? AND uses < max_uses').bind(i.id),
        db.prepare('INSERT INTO team_members (team_id, user_id, role, joined_at, invited_by) VALUES (?, ?, ?, ?, ?)').bind(team.id, user.id, i.role, at, i.created_by),
        ...shares.map(s => db.prepare('INSERT OR IGNORE INTO team_guest_shares (team_id, user_id, share_id) VALUES (?, ?, ?)').bind(team.id, user.id, s)),
      ]);
      await event(team, user.handle, 'joined', `as ${i.role}${i.by_handle ? `, invited by @${i.by_handle}` : ''}`);
      return json({ team: await teamOut(team, i.role as Role, user) }, 201, PRIVATE);
    }

    if (!ID.test(tid)) return nobody();

    // The team itself.
    if (!what) {
      if (m === 'GET') {
        const { team, role, user } = await allowed(req, tid, 'see-space', false);
        const members = can(role, 'see-members')
          ? await many<any>("SELECT u.handle, u.name, m.role, m.joined_at FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = ? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'member' THEN 2 ELSE 3 END, m.joined_at", team.id)
          : [{ handle: user.handle, name: user.name, role, joined_at: '' }];
        const links = can(role, 'sso') ? new Set((await many<{ user_id: string; handle: string }>('SELECT l.user_id, u.handle FROM team_sso_links l JOIN users u ON u.id = l.user_id WHERE l.team_id = ?', team.id)).map(r => r.handle)) : null;
        return json({ team: await teamOut(team, role, user), me: user.handle, members: members.map(r => ({ handle: r.handle, name: r.name, role: r.role, joinedAt: r.joined_at, ...(links ? { sso: links.has(r.handle) } : {}) })) }, 200, PRIVATE);
      }
      if (m === 'PATCH') {
        const { team, user } = await allowed(req, tid, 'settings', false);
        const p = await d.body(req);
        const name = 'name' in p ? teamName(p.name) || fail(400, 'A team needs a name.') : team.name;
        const days = 'retentionDays' in p ? cleanRetention(p.retentionDays) ?? fail(400, 'Keep the record for 7 to 3650 days, or 0 for as long as the team exists.') : team.retention_days;
        await run('UPDATE teams SET name = ?, retention_days = ? WHERE id = ?', name, days, team.id);
        const next = { ...team, name, retention_days: days };
        if (name !== team.name) await event(next, user.handle, 'renamed the team');
        if (days !== team.retention_days) { await event(next, user.handle, 'set how long the record is kept', days ? `${days} days` : 'for as long as the team exists'); await prune(next); }
        return json({ team: await teamOut(next, (await membership(tid, user)).role, user) }, 200, PRIVATE);
      }
      if (m === 'DELETE') {
        const { team, user } = await allowed(req, tid, 'delete', false);
        if (label((await d.body(req)).confirm, 80) !== team.name) fail(400, 'Type the team’s name to close it.');
        await db.batch(wholeTeam(team.id));
        return json({ ok: true, closed: true, by: user.handle }, 200, PRIVATE);
      }
      return fail(405, 'Not here.');
    }

    // The space: every share the asker may see, with its blocks, directions and decision log, read now from their owners' private copies.
    if (what === 'space' && !x && m === 'GET') {
      const { team, role, user } = await allowed(req, tid, 'see-space');
      const rows = await partsOf(await sharesFor(team, { id: user.id, role }));
      const src = teamSource(rows.flatMap(r => r.part ? [r.part] : []), null, d.now());
      const shares = rows.map(({ share: s, part, raw }) => {
        const out = { id: s.id, what: s.what, ref: s.ref, direction: s.direction || undefined, title: s.title, by: { handle: s.handle, name: s.name }, mine: s.user_id === user.id, createdAt: s.created_at };
        if (!part) return { ...out, available: false, blocks: [], decisions: [], directions: [] };
        const ids = new Set(part.records.filter(r => r.kind === 'entry').map(r => r.id)), files = new Map(raw.filter(r => ids.has(r.id)).map(r => [r.id, fileOf(r)]));
        const entries = src.entries.filter(e => ids.has(e.id)).sort((a, b) => a.createdAt < b.createdAt ? 1 : -1);
        const project = s.what === 'room' ? null : teamProject(s.handle, s.ref), meta = project ? src.projects.find(p => p.name === project) : null;
        const log = meta ? decisionLog(meta, src.entries) : null;
        const dirs = s.what === 'direction' ? (log?.directions ?? []).filter(dd => dd.id === s.direction) : log?.directions ?? [];
        return { ...out, available: true, project,
          blocks: entries.slice(0, MOST.blocks).map(e => ({ id: e.id, kind: e.kind, title: e.title, why: e.rationale, alternatives: e.alternatives || undefined, createdAt: e.createdAt, link: e.link || undefined, pivot: e.pivot || undefined, direction: e.direction, ...(files.get(e.id) ? { file: files.get(e.id)!.hash } : {}) })),
          more: Math.max(0, entries.length - MOST.blocks),
          directions: dirs.map(dd => ({ id: dd.id, name: dd.name, state: dd.state, at: dd.at, closedAt: dd.closedAt, reason: dd.reason, blocks: dd.blocks })),
          decisions: (log?.items ?? []).filter(i => s.what !== 'direction' || i.direction?.id === s.direction).map(i => ({ kind: i.kind, at: i.at, title: i.title, why: i.why, id: i.id, direction: i.direction?.name ?? null, evidence: i.evidence.map(e => e.id) })) };
      });
      await noteRead(team, { who: `@${user.handle}` }, 'space', null, [], [...new Set(rows.filter(r => r.part).map(r => r.share.handle))]);
      return json({ shares }, 200, PRIVATE);
    }

    // A picture in the space, from its owner's private copy, only when a share the asker may see holds it.
    if (what === 'files' && x && HASH.test(x) && !y && (m === 'GET' || m === 'HEAD')) {
      const { team, role, user } = await allowed(req, tid, 'see-space');
      const rows = await partsOf(await sharesFor(team, { id: user.id, role }));
      let owner = '';
      for (const r of rows) for (const rec of r.part?.records ?? []) if (rec.kind === 'entry' && fileOf(rec)?.hash === x) owner = r.share.user_id;
      if (!owner) return fail(404, 'No such picture in this team.');
      const blob = await one<{ parts: number; done_at: string | null; dead_at: string | null }>('SELECT parts, done_at, dead_at FROM sync_blobs WHERE user_id = ? AND hash = ?', owner, x);
      // One part is 8 MB: a picture larger than that is listed with its title, not served here.
      const bytes = blob?.done_at && !blob.dead_at && blob.parts === 1 ? await d.part(owner, x, 0) : null;
      const type = bytes ? d.pictureType(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 16))) : null;
      if (!bytes || !type) return fail(404, 'No such picture in this team.');
      return new Response(m === 'HEAD' ? null : bytes, { headers: { 'content-type': type, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", etag: `"${x}"` } });
    }

    // The team's design memory, read by one of its people.
    if (what === 'memory' && !x && m === 'GET') {
      const { team, role, user } = await allowed(req, tid, 'memory');
      const src = await sourceOf(team, { id: user.id, role }, null);
      let project: string | null;
      try { project = projectFor(src, q('project')); } catch (e) { return fail(404, (e as Error).message); }
      const mem = memoryFor(src, project), cited = citedIn(mem);
      await noteRead(team, { who: `@${user.handle}` }, 'memory', project, cited, ownersOf(cited, src.owners));
      const shown = { ...mem, principles: mem.principles.map(({ pos: _p, neg: _n, ...p }) => p), rejected: mem.rejected.map(({ neg: _n, ...r }) => r) };
      return json({ project, memory: shown, text: memoryMarkdown(mem), owners: Object.fromEntries(cited.map(id => [id, src.owners.get(id) ?? ''])), projects: src.projects.map(p => p.name) }, 200, PRIVATE);
    }

    // Shares: bringing your own work in, and taking it out.
    if (what === 'shares') {
      if (!x && m === 'POST') {
        const { team, user } = await allowed(req, tid, 'share');
        const ref = cleanShare(await d.body(req));
        if (typeof ref === 'string') return fail(400, ref);
        const mine = (await recordsOf([user.id])).get(user.id) ?? [];
        const title = shareTitle(ref, mine) ?? fail(400, ref.what === 'room' ? 'That room isn’t in your private copy. Turn the private copy on in Settings, and wait for it to catch up.' : 'That isn’t in your private copy: the private copy is off, it hasn’t caught up, or the project is kept on one computer only.', { notSynced: true });
        const n = (await one<{ n: number }>('SELECT COUNT(*) AS n FROM team_shares WHERE team_id = ?', team.id))!.n;
        if (n >= d.limits.shares) fail(403, `This team holds ${d.limits.shares} shares, as many as a team holds here.`, { limit: true });
        const had = await one<{ id: string }>('SELECT id FROM team_shares WHERE team_id = ? AND user_id = ? AND what = ? AND ref = ? AND direction = ?', team.id, user.id, ref.what, ref.ref, ref.direction ?? '');
        if (had) return json({ id: had.id, title, already: true }, 200, PRIVATE);
        const sid = d.id();
        await run('INSERT INTO team_shares (id, team_id, user_id, what, ref, direction, title, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', sid, team.id, user.id, ref.what, ref.ref, ref.direction ?? '', title, iso());
        await event(team, user.handle, `shared a ${ref.what}`, title);
        return json({ id: sid, title }, 201, PRIVATE);
      }
      // Yours, and where they are, so the app can say what is shared with which team.
      if (x === 'mine' && !y && m === 'GET') {
        const { team, user } = await allowed(req, tid, 'share', false);
        const rows = await many<any>('SELECT id, what, ref, direction, title, created_at FROM team_shares WHERE team_id = ? AND user_id = ? ORDER BY created_at', team.id, user.id);
        return json({ shares: rows.map(r => ({ id: r.id, what: r.what, ref: r.ref, direction: r.direction || undefined, title: r.title, createdAt: r.created_at })) }, 200, PRIVATE);
      }
      if (x && ID.test(x) && !y && m === 'DELETE') {
        const { team, role, user } = await allowed(req, tid, 'see-space', false);
        const s = (await one<{ id: string; user_id: string; title: string; what: string }>('SELECT id, user_id, title, what FROM team_shares WHERE id = ? AND team_id = ?', x, team.id)) ?? fail(404, 'No such share.');
        if (s.user_id !== user.id && !can(role, 'withdraw-any')) fail(403, 'Only the person who shared it, or an admin, can take it out.');
        await db.batch([db.prepare('DELETE FROM team_shares WHERE id = ?').bind(s.id), db.prepare('DELETE FROM team_guest_shares WHERE share_id = ?').bind(s.id)]);
        await event(team, user.handle, s.user_id === user.id ? `withdrew a ${s.what}` : `took out a ${s.what}`, s.title);
        return json({ ok: true }, 200, PRIVATE);
      }
      return fail(404, 'There is nothing at that address.');
    }

    // Invitations.
    if (what === 'invites') {
      const { team, role, user } = await allowed(req, tid, 'invite', false);
      if (!x && m === 'GET') return json({ invites: (await many<any>('SELECT * FROM team_invites WHERE team_id = ? ORDER BY created_at DESC LIMIT 100', team.id)).map(inviteOut) }, 200, PRIVATE);
      if (!x && m === 'POST') {
        await d.hit(req, 'teamInvite', user.id);
        const ask = cleanInvite(await d.body(req), role);
        if (typeof ask === 'string') return fail(400, ask);
        const open = (await one<{ n: number }>('SELECT COUNT(*) AS n FROM team_invites WHERE team_id = ? AND revoked_at IS NULL AND expires_at > ? AND uses < max_uses', team.id, iso()))!.n;
        if (open >= d.limits.invites) fail(403, `There are ${d.limits.invites} open invitations already. Revoke one first.`, { limit: true });
        if (ask.shares.length) {
          const real = (await many<{ id: string }>(`SELECT id FROM team_shares WHERE team_id = ? AND id IN (${ask.shares.map(() => '?').join(', ')})`, team.id, ...ask.shares)).map(r => r.id);
          if (real.length !== ask.shares.length) fail(400, 'A guest can be invited only to what is in this team.');
        }
        const token = `ginv_${d.secret()}`, inv = { id: d.id(), role: ask.role, email: ask.email, shares: JSON.stringify(ask.shares), created_at: iso(), expires_at: iso(d.now() + ask.days * DAY), uses: 0, max_uses: ask.uses, revoked_at: null };
        await run('INSERT INTO team_invites (id, team_id, token_hash, role, email, shares, created_by, created_at, expires_at, uses, max_uses) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)',
          inv.id, team.id, await d.sha256(token), inv.role, inv.email, inv.shares, user.id, inv.created_at, inv.expires_at, inv.max_uses);
        // The token is after a #, so it never reaches any server's log, this one's included.
        const link = `${d.origin(req)}/app/#join=${token}`;
        // The email carries the inviter's handle and the link, never the team's name: that is typed by someone, and an email can't carry a stranger's words under Ghast's name.
        const mail = ask.email ? await d.mail(ask.email, 'An invitation to a team on Ghast',
          `Hello,\n\n@${user.handle} invited this address to a team on Ghast, as ${ask.role === 'guest' ? 'a guest' : `${ask.role === 'admin' ? 'an' : 'a'} ${ask.role}`}. Sign in to Ghast with this address, then open this link:\n\n${link}\n\nIt works for ${ask.days} day${ask.days === 1 ? '' : 's'}, once. Nothing of yours is shared with the team unless you choose to share it. If you weren't expecting this, ignore it.\n`) : null;
        await event(team, user.handle, `invited ${ask.email ? 'an address' : 'by link'}`, `as ${ask.role}`);
        return json({ invite: inviteOut(inv), token, link, ...(mail ? { mail } : {}) }, 201, PRIVATE);
      }
      if (x && ID.test(x) && !y && m === 'DELETE') {
        await run('UPDATE team_invites SET revoked_at = ? WHERE id = ? AND team_id = ? AND revoked_at IS NULL', iso(), x, team.id);
        await event(team, user.handle, 'revoked an invitation');
        return json({ ok: true }, 200, PRIVATE);
      }
      return fail(404, 'There is nothing at that address.');
    }

    // People: roles, removing someone, leaving.
    if (what === 'members' && x && !y) {
      const user = await d.need(req), { team, role } = await membership(tid, user);
      const them = await one<{ id: string; handle: string; role: string }>('SELECT u.id, u.handle, m.role FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = ? AND u.handle = ?', team.id, x.toLowerCase());
      if (!them || !isRole(them.role)) return fail(404, 'Nobody by that handle is in this team.');
      if (m === 'DELETE') {
        const self = them.id === user.id;
        if (self && role === 'owner') fail(400, 'Hand the team on to someone first: a team always has an owner.');
        if (!self && !mayManage(role, them.role, null)) fail(403, them.role === 'owner' ? 'The owner can’t be removed. Ownership is handed on.' : 'Only the owner can remove an admin.');
        // What they shared leaves with them: it was theirs to grant, and the grant ends here.
        await db.batch(leaving(team.id, them.id));
        await event(team, user.handle, self ? 'left the team' : `removed @${them.handle}`, self ? '' : `who was ${them.role === 'guest' ? 'a guest' : `${them.role === 'admin' ? 'an' : 'a'} ${them.role}`}`);
        return json({ ok: true }, 200, PRIVATE);
      }
      if (m === 'PATCH') {
        const to = (await d.body(req)).role;
        if (!isRole(to)) return fail(400, 'Choose admin, member or guest.');
        if (!mayManage(role, them.role, to)) fail(403, to === 'owner' ? 'Ownership is handed on, not given as a role.' : 'You can’t give that role.');
        if (to === them.role) return json({ ok: true }, 200, PRIVATE);
        const stmts = [db.prepare('UPDATE team_members SET role = ? WHERE team_id = ? AND user_id = ?').bind(to, team.id, them.id)];
        // A guest brings nothing in, so becoming one withdraws what they shared; a guest who becomes a member sees everything, so their list goes.
        if (to === 'guest') stmts.push(db.prepare('DELETE FROM team_guest_shares WHERE share_id IN (SELECT id FROM team_shares WHERE team_id = ? AND user_id = ?)').bind(team.id, them.id), db.prepare('DELETE FROM team_shares WHERE team_id = ? AND user_id = ?').bind(team.id, them.id),
          db.prepare('UPDATE team_tokens SET revoked_at = ? WHERE team_id = ? AND created_by = ? AND revoked_at IS NULL').bind(iso(), team.id, them.id));
        if (them.role === 'guest') stmts.push(db.prepare('DELETE FROM team_guest_shares WHERE team_id = ? AND user_id = ?').bind(team.id, them.id));
        if (to === 'member' && them.role === 'admin') stmts.push(db.prepare('UPDATE team_tokens SET revoked_at = ? WHERE team_id = ? AND created_by = ? AND revoked_at IS NULL').bind(iso(), team.id, them.id));
        await db.batch(stmts);
        await event(team, user.handle, `made @${them.handle} ${to === 'guest' ? 'a guest' : `${to === 'admin' ? 'an' : 'a'} ${to}`}`);
        return json({ ok: true }, 200, PRIVATE);
      }
      return fail(405, 'Not here.');
    }

    // What a guest may see.
    if (what === 'guests' && x && !y && m === 'PUT') {
      const { team, user } = await allowed(req, tid, 'manage', false);
      const them = (await one<{ id: string; handle: string }>("SELECT u.id, u.handle FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = ? AND u.handle = ? AND m.role = 'guest'", team.id, x.toLowerCase())) ?? fail(404, 'No guest by that handle is in this team.');
      const want = (await d.body(req)).shares;
      const ids: string[] = Array.isArray(want) ? [...new Set(want.filter((s: unknown): s is string => typeof s === 'string' && ID.test(s)))].slice(0, 100) as string[] : [];
      const real = ids.length ? (await many<{ id: string }>(`SELECT id FROM team_shares WHERE team_id = ? AND id IN (${ids.map(() => '?').join(', ')})`, team.id, ...ids)).map(r => r.id) : [];
      await db.batch([db.prepare('DELETE FROM team_guest_shares WHERE team_id = ? AND user_id = ?').bind(team.id, them.id), ...real.map(s => db.prepare('INSERT INTO team_guest_shares (team_id, user_id, share_id) VALUES (?, ?, ?)').bind(team.id, them.id, s))]);
      await event(team, user.handle, `changed what @${them.handle} sees`, `${real.length} share${real.length === 1 ? '' : 's'}`);
      return json({ shares: real }, 200, PRIVATE);
    }

    // Handing the team on.
    if (what === 'transfer' && !x && m === 'POST') {
      const { team, user } = await allowed(req, tid, 'transfer', false);
      const handle = label((await d.body(req)).handle, 40).toLowerCase();
      const them = (await one<{ id: string; handle: string; role: string }>('SELECT u.id, u.handle, m.role FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = ? AND u.handle = ?', team.id, handle)) ?? fail(404, 'Nobody by that handle is in this team.');
      if (them.id === user.id) return fail(400, 'You run it already.');
      if (them.role === 'guest') fail(400, 'Make them a member first: a guest can’t run a team.');
      await db.batch([
        db.prepare('UPDATE teams SET owner_id = ? WHERE id = ?').bind(them.id, team.id),
        db.prepare("UPDATE team_members SET role = 'owner' WHERE team_id = ? AND user_id = ?").bind(team.id, them.id),
        db.prepare("UPDATE team_members SET role = 'admin' WHERE team_id = ? AND user_id = ?").bind(team.id, user.id),
      ]);
      await event(team, user.handle, `handed the team to @${them.handle}`, 'and stays as an admin');
      return json({ ok: true, owner: them.handle }, 200, PRIVATE);
    }

    // The team's agent tokens.
    if (what === 'tokens') {
      const { team, user } = await allowed(req, tid, 'tokens', false);
      if (!x && m === 'GET') return json({ tokens: (await many<OrgToken>('SELECT * FROM team_tokens WHERE team_id = ? ORDER BY created_at DESC', team.id)).map(tokenOut) }, 200, PRIVATE);
      if (!x && m === 'POST') {
        await d.hit(req, 'teamUser', user.id);
        const p = await d.body(req), days = Number(p.days);
        if (!Number.isInteger(days) || days < 1 || days > MOST.days) fail(400, `Choose how long it lasts: 1 to ${MOST.days} days.`);
        let projects: string[] | null;
        if (p.projects === '*') projects = null;
        else if (Array.isArray(p.projects) && p.projects.length && p.projects.length <= 100 && p.projects.every((s: unknown) => typeof s === 'string' && s.trim() && s.length <= 260)) projects = [...new Set<string>(p.projects.map((s: string) => s.trim()))];
        else return fail(400, 'Say which of the team’s projects it may read (handle/Project), or "*" for all of them.');
        const live = (await one<{ n: number }>('SELECT COUNT(*) AS n FROM team_tokens WHERE team_id = ? AND revoked_at IS NULL AND expires_at > ?', team.id, iso()))!.n;
        if (live >= d.limits.tokens) fail(403, `This team has ${d.limits.tokens} live tokens already. Revoke one first.`, { limit: true });
        const token = `gorg_${d.secret()}`;
        const t: OrgToken = { id: d.id(), team_id: team.id, name: label(p.name) || 'An agent', projects: projects ? JSON.stringify(projects) : '*', created_by: user.id, created_at: iso(), expires_at: iso(d.now() + days * DAY), revoked_at: null, last_used_at: null };
        await run('INSERT INTO team_tokens (id, team_id, token_hash, name, projects, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', t.id, team.id, await d.sha256(token), t.name, t.projects, user.id, t.created_at, t.expires_at);
        await event(team, user.handle, 'made an agent token', t.name);
        return json({ ...tokenOut(t), token }, 201, PRIVATE);
      }
      if (x && ID.test(x) && !y && m === 'DELETE') {
        const t = (await one<OrgToken>('SELECT * FROM team_tokens WHERE id = ? AND team_id = ?', x, team.id)) ?? fail(404, 'No such token.');
        if (!t.revoked_at) { await run('UPDATE team_tokens SET revoked_at = ? WHERE id = ?', iso(), t.id); await event(team, user.handle, 'revoked an agent token', t.name); }
        return json({ ok: true, revoked: true }, 200, PRIVATE);
      }
      return fail(404, 'There is nothing at that address.');
    }

    // The record of reads: all of it for the owner and admins; for a member, the reads that cited their blocks.
    if (what === 'log' && !x && m === 'GET') {
      const { team, role, user } = await allowed(req, tid, 'see-members', false);
      const most = Math.min(Math.max(Number(q('limit')) || 100, 1), MOST.page), since = keptSince(team.retention_days, d.now()) ?? '';
      const rows = await many<any>('SELECT * FROM team_reads WHERE team_id = ? AND at >= ? ORDER BY id DESC LIMIT ?', team.id, since, can(role, 'audit') ? most : MOST.page * 4);
      const mine = (r: any) => parsed<string[]>(r.owners, []).includes(user.handle);
      const list = (can(role, 'audit') ? rows : rows.filter(mine)).slice(0, most);
      return json({ reads: list.map(r => ({ at: r.at, who: r.who, agent: !!r.token_id, token: r.token_id || null, what: r.what, project: r.project || null, ids: parsed<string[]>(r.blocks, []), owners: parsed<string[]>(r.owners, []), status: r.status })), all: can(role, 'audit') }, 200, PRIVATE);
    }
    if (what === 'audit' && !x && m === 'GET') {
      const { team } = await allowed(req, tid, 'audit', false);
      const since = keptSince(team.retention_days, d.now()) ?? '';
      const rows = await many<any>('SELECT at, actor, action, detail FROM team_events WHERE team_id = ? AND at >= ? ORDER BY id DESC LIMIT ?', team.id, since, Math.min(Math.max(Number(q('limit')) || 200, 1), MOST.page));
      return json({ events: rows }, 200, PRIVATE);
    }

    // Single sign-on.
    if (what === 'sso') {
      if (!x && m === 'PUT') {
        const { team, user } = await allowed(req, tid, 'sso', false);
        const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(d.origin(req));
        const cfg = cleanSSO(await d.body(req), local);
        if (typeof cfg === 'string') return fail(cfg === SAML_SAYS ? 501 : 400, cfg, cfg === SAML_SAYS ? { saml: false } : undefined);
        // The provider is asked for its settings now, so a wrong address is said here and not at someone's sign-in.
        const doc = await d.fetch(discoveryURL(cfg.issuer), { headers: { accept: 'application/json' } }).then(r => r.ok ? r.json() : null).catch(() => null);
        const disc = cleanDiscovery(doc, cfg.issuer, local);
        if (typeof disc === 'string') return fail(400, disc);
        await run('UPDATE teams SET sso = ? WHERE id = ?', JSON.stringify(cfg), team.id);
        await event(team, user.handle, 'set up single sign-on', `${cfg.issuer}${cfg.required ? ', required' : ''}`);
        return json({ sso: { kind: 'oidc', issuer: cfg.issuer, clientId: cfg.clientId, domain: cfg.domain ?? '', required: cfg.required }, redirect: `${d.origin(req)}/sso/callback` }, 200, PRIVATE);
      }
      if (!x && m === 'DELETE') {
        const { team, user } = await allowed(req, tid, 'sso', false);
        await db.batch([db.prepare("UPDATE teams SET sso = '' WHERE id = ?").bind(team.id), db.prepare('DELETE FROM team_sso_links WHERE team_id = ?').bind(team.id), db.prepare('DELETE FROM team_sso_starts WHERE team_id = ?').bind(team.id)]);
        await event(team, user.handle, 'turned single sign-on off');
        return json({ ok: true }, 200, PRIVATE);
      }
      if (x === 'start' && !y && m === 'POST') {
        const user = await d.need(req), { team } = await membership(tid, user);
        await d.hit(req, 'teamJoin', user.id);
        const sso = ssoOf(team) ?? fail(400, 'This team has no single sign-on.');
        const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(d.origin(req));
        const disc = cleanDiscovery(await d.fetch(discoveryURL(sso.issuer), { headers: { accept: 'application/json' } }).then(r => r.ok ? r.json() : null).catch(() => null), sso.issuer, local);
        if (typeof disc === 'string') return fail(502, disc);
        const state = d.secret(), nonce = d.secret(), verifier = d.secret() + d.secret(), redirect = `${d.origin(req)}/sso/callback`;
        await run('DELETE FROM team_sso_starts WHERE expires_at < ?', iso());
        await run('INSERT INTO team_sso_starts (state_hash, team_id, user_id, nonce, verifier, redirect, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)', await d.sha256(state), team.id, user.id, nonce, verifier, redirect, iso(d.now() + 10 * 60_000));
        return json({ url: authorizeURL(disc, { clientId: sso.clientId, redirect, state, nonce, challenge: await pkceChallenge(verifier), email: user.email }) }, 200, PRIVATE);
      }
      return fail(404, 'There is nothing at that address.');
    }

    return fail(404, 'There is nothing at that address.');
  }

  /**
   * Where the identity provider sends the person back: the code is exchanged (with the PKCE verifier, no client
   * secret), the ID token checked, and the account linked to that identity for that one team. A page, in words.
   */
  async function callback(url: URL): Promise<{ ok: boolean; title: string; words: string }> {
    const state = url.searchParams.get('state') ?? '', code = url.searchParams.get('code') ?? '';
    const no = (words: string) => ({ ok: false, title: 'Not signed in', words });
    if (url.searchParams.get('error')) return no('The identity provider said no. Go back to Ghast and try again.');
    if (!/^[\w-]{20,100}$/.test(state) || !code || code.length > 2000) return no('That sign-in link isn’t complete. Start again from Ghast.');
    const s = await one<any>('SELECT * FROM team_sso_starts WHERE state_hash = ?', await d.sha256(state));
    if (!s || s.expires_at < iso()) return no('That sign-in took too long or was already used. Start again from Ghast.');
    await run('DELETE FROM team_sso_starts WHERE state_hash = ?', await d.sha256(state));
    const team = await teamOf(s.team_id), sso = team ? ssoOf(team) : null;
    if (!team || !sso) return no('That team no longer uses single sign-on.');
    if (!(await one('SELECT 1 AS x FROM team_members WHERE team_id = ? AND user_id = ?', team.id, s.user_id))) return no('You are no longer in that team.');
    const local = /^http:\/\/(localhost|127\.0\.0\.1)/.test(s.redirect);
    const disc = cleanDiscovery(await d.fetch(discoveryURL(sso.issuer)).then(r => r.ok ? r.json() : null).catch(() => null), sso.issuer, local);
    if (typeof disc === 'string') return no(disc);
    const tok = await d.fetch(disc.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: s.redirect, client_id: sso.clientId, code_verifier: s.verifier }).toString() }).then(r => r.ok ? r.json() : null).catch(() => null) as any;
    if (!tok?.id_token) return no('The identity provider didn’t hand over an ID token.');
    const jwks = await d.fetch(disc.jwks_uri).then(r => r.ok ? r.json() : null).catch(() => null);
    const v = await verifyIdToken(tok.id_token, jwks, { issuer: sso.issuer, clientId: sso.clientId, nonce: s.nonce, now: d.now() });
    if (!v.ok) return no(v.why);
    if (!domainOK(v.claims, sso.domain)) return no(`This team links only addresses at ${sso.domain} that the identity provider has checked.`);
    const taken = await one<{ user_id: string }>('SELECT user_id FROM team_sso_links WHERE team_id = ? AND subject = ?', team.id, v.claims.sub);
    if (taken && taken.user_id !== s.user_id) return no('That identity is already linked to someone else in this team.');
    await run('INSERT INTO team_sso_links (team_id, user_id, subject, email, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (team_id, user_id) DO UPDATE SET subject = excluded.subject, email = excluded.email, at = excluded.at',
      team.id, s.user_id, v.claims.sub, typeof v.claims.email === 'string' ? v.claims.email.slice(0, 200) : '', iso());
    const who = await one<{ handle: string }>('SELECT handle FROM users WHERE id = ?', s.user_id);
    await event(team, who?.handle ?? '', 'signed in with single sign-on');
    return { ok: true, title: 'Signed in', words: 'Your account is linked to your company’s sign-in for this team. You can close this and go back to Ghast.' };
  }

  return {
    api, reader, callback,
    /** A new password ends the team tokens this person made: whoever had the old one may have made one. */
    revokeAll: (user: string, at: string): Stmt => db.prepare('UPDATE team_tokens SET revoked_at = ? WHERE created_by = ? AND revoked_at IS NULL').bind(at, user),
    /**
     * An account being deleted: it leaves every team, taking its shares with it. A team it owns is handed to its
     * longest-standing admin, or else member; a team with nobody else in it (or only guests) is closed.
     */
    async forget(user: string, handle: string): Promise<void> {
      for (const t of await many<{ team_id: string; role: string }>('SELECT team_id, role FROM team_members WHERE user_id = ?', user)) {
        if (t.role === 'owner') {
          const next = await one<{ user_id: string; handle: string }>("SELECT m.user_id, u.handle FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = ? AND m.user_id != ? AND m.role IN ('admin', 'member') ORDER BY CASE m.role WHEN 'admin' THEN 0 ELSE 1 END, m.joined_at LIMIT 1", t.team_id, user);
          if (!next) { await db.batch(wholeTeam(t.team_id)); continue; }
          await db.batch([db.prepare('UPDATE teams SET owner_id = ? WHERE id = ?').bind(next.user_id, t.team_id), db.prepare("UPDATE team_members SET role = 'owner' WHERE team_id = ? AND user_id = ?").bind(t.team_id, next.user_id)]);
          const team = await teamOf(t.team_id);
          if (team) await event(team, handle, `deleted their account; the team passed to @${next.handle}`);
        }
        await db.batch(leaving(t.team_id, user));
      }
      await run('UPDATE team_invites SET revoked_at = ? WHERE created_by = ? AND revoked_at IS NULL', iso(), user);
    },
  };
}
