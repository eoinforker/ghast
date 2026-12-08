// Ghast for teams: the rules. Who may do what in a team, what a person's
// share lets the team see, and the team's design memory merged from what
// its members shared.
//
// Nothing of a person's is in a team until they bring it there. A share is
// a grant, not a copy: it names one project, one room or one direction of
// a project in the person's own private copy, and the team reads it from
// there, as it stands now, for as long as the grant lasts. The person can
// withdraw it at any time, and it ends when they leave the team or are
// removed. A block they marked never share is never in it, and neither is
// anything that came with Ghast as an example.
//
// Pure: the service (service/src/teams.ts), the app and the tests call the
// same rules. No clock it wasn't handed, no network.

import { MemoryEdits, NO_EDITS, fromRecords } from './memory';
import { MemorySource, narrow } from './memorytools';
import type { Room } from './rooms';
import type { Entry, ProjectMeta } from './types';

// MARK: Roles

export type Role = 'owner' | 'admin' | 'member' | 'guest';
export const ROLES: readonly Role[] = ['owner', 'admin', 'member', 'guest'];
/** How each role is described, wherever a role is chosen or shown. */
export const ROLE_SAYS: Record<Role, string> = {
  owner: 'Runs the team. One person; the role is handed on, never shared.',
  admin: 'Invites and removes people, makes agent tokens, reads the record of reads, sets how long it is kept.',
  member: 'Sees everything the team was shown, and brings in their own work when they choose.',
  guest: 'Sees only what they were invited to see. Brings nothing in.',
};

export type Action =
  | 'see-space' | 'see-members' | 'share' | 'memory' | 'leave'
  | 'invite' | 'manage' | 'tokens' | 'audit' | 'settings' | 'sso' | 'withdraw-any'
  | 'transfer' | 'delete';

const CAN: Record<Role, readonly Action[]> = {
  owner: ['see-space', 'see-members', 'share', 'memory', 'invite', 'manage', 'tokens', 'audit', 'settings', 'sso', 'withdraw-any', 'transfer', 'delete'],
  admin: ['see-space', 'see-members', 'share', 'memory', 'leave', 'invite', 'manage', 'tokens', 'audit', 'settings', 'sso', 'withdraw-any'],
  member: ['see-space', 'see-members', 'share', 'memory', 'leave'],
  // A guest sees the space and the memory, but only of what they were invited to (narrowed by the caller), and nobody's list.
  guest: ['see-space', 'memory', 'leave'],
};
export const isRole = (v: unknown): v is Role => typeof v === 'string' && (ROLES as readonly string[]).includes(v);
export const can = (role: Role | null | undefined, action: Action): boolean => !!role && CAN[role].includes(action);

/**
 * Whether one person may give another a role (to), or remove them (to null). Nobody changes the owner: ownership is
 * handed on with transfer. The owner manages everyone else. An admin manages members and guests, and may make
 * someone a member or a guest, never an admin. Nobody else manages anyone.
 */
export function mayManage(actor: Role, target: Role, to: Role | null): boolean {
  if (target === 'owner' || to === 'owner') return false;
  if (actor === 'owner') return true;
  if (actor === 'admin') return (target === 'member' || target === 'guest') && (to === null || to === 'member' || to === 'guest');
  return false;
}
/** Who an invitation may be for, by who is inviting. */
export const mayInvite = (actor: Role, role: Role) => role !== 'owner' && (actor === 'owner' || (actor === 'admin' && role !== 'admin'));

// MARK: Names, invitations, retention

export const TEAM_NAME_MOST = 60;
export function teamName(v: unknown): string {
  return typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TEAM_NAME_MOST) : '';
}

export const INVITE = { days: 14, mostDays: 30, mostUses: 100 };
export interface InviteAsk { role: Role; email: string; days: number; uses: number; shares: string[] }
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
/** An invitation as it may be made, or why not. A guest is invited to named shares; nobody else is given any. */
export function cleanInvite(raw: any, actor: Role): InviteAsk | string {
  const p = raw && typeof raw === 'object' ? raw : {};
  const role = isRole(p.role) ? p.role : 'member';
  if (!mayInvite(actor, role)) return role === 'admin' ? 'Only the owner can invite an admin.' : 'You can’t invite people to this team.';
  const email = typeof p.email === 'string' ? p.email.trim().toLowerCase().slice(0, 200) : '';
  if (email && !EMAIL.test(email)) return 'That email address doesn’t look right.';
  const days = p.days === undefined ? INVITE.days : Number(p.days);
  if (!Number.isInteger(days) || days < 1 || days > INVITE.mostDays) return `An invitation lasts 1 to ${INVITE.mostDays} days.`;
  // An invitation sent to an address is for that one person; a link may be passed to a few.
  const uses = email ? 1 : p.uses === undefined ? 1 : Number(p.uses);
  if (!Number.isInteger(uses) || uses < 1 || uses > INVITE.mostUses) return `A link can be used 1 to ${INVITE.mostUses} times.`;
  const shares = role === 'guest' && Array.isArray(p.shares) ? [...new Set(p.shares.filter((s: unknown): s is string => typeof s === 'string' && /^[a-f0-9]{24}$/.test(s)))].slice(0, 100) as string[] : [];
  if (role === 'guest' && !shares.length) return 'Choose what the guest may see: a guest sees only what they are invited to.';
  return { role, email, days, uses, shares };
}

/** How long a team keeps its record of reads and of what its admins did. 0 is for as long as the team exists. */
export const RETENTION = { default: 365, least: 7, most: 3650 };
export const RETENTION_CHOICES = [30, 90, 365, 1095, 0] as const;
export function cleanRetention(v: unknown): number | null {
  const n = Number(v);
  if (!Number.isInteger(n)) return null;
  return n === 0 || (n >= RETENTION.least && n <= RETENTION.most) ? n : null;
}
/** The oldest moment a record kept for `days` may be from, or null when nothing ends. */
export const keptSince = (days: number, now: number): string | null => days > 0 ? new Date(now - days * 86_400_000).toISOString() : null;

// MARK: Shares

export type ShareWhat = 'project' | 'room' | 'direction';
export interface ShareRef { what: ShareWhat; ref: string; direction?: string }
export interface SyncRecord { kind: string; id: string; project?: string; fields: Record<string, unknown> }

/** What a member asked to share, as it may be kept, or why not. */
export function cleanShare(raw: any): ShareRef | string {
  const p = raw && typeof raw === 'object' ? raw : {};
  const what = p.what === 'project' || p.what === 'room' || p.what === 'direction' ? p.what as ShareWhat : null;
  if (!what) return 'Say what to share: a project, a room or a direction.';
  const ref = typeof p.ref === 'string' ? p.ref.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 200) : '';
  if (!ref) return what === 'room' ? 'Say which room.' : 'Say which project.';
  if (what !== 'direction') return { what, ref };
  const direction = typeof p.direction === 'string' && /^d[a-z0-9]{4,20}$/.test(p.direction) ? p.direction : '';
  return direction ? { what, ref, direction } : 'Say which direction.';
}

const live = (r: SyncRecord) => r.fields && r.fields._gone !== true;
/** A block a person may bring into a team: their own, not an example, not marked never share. */
const bringable = (r: SyncRecord) => r.kind === 'entry' && live(r) && r.fields.example !== true && r.fields.neverShare !== true && typeof r.fields.project === 'string';
const projectRecord = (records: SyncRecord[], name: string) => records.find(r => r.kind === 'project' && live(r) && r.fields.name === name);

/**
 * What of one person's private copy a share lets the team see: the records, narrowed. A project is its blocks and
 * its directions; a room is the room and the blocks in it; a direction is that one direction of its project, the
 * blocks kept on it and the decision that closed it. Never a block marked never share, never an example, never the
 * person's settings. Null when the thing shared is not in the private copy (gone, or kept on one computer only).
 */
export function recordsFor(share: ShareRef, records: SyncRecord[]): SyncRecord[] | null {
  if (share.what === 'room') {
    const room = records.find(r => r.kind === 'room' && live(r) && r.id === share.ref && typeof r.fields.title === 'string');
    if (!room) return null;
    const ids = new Set(Array.isArray(room.fields.ids) ? room.fields.ids.filter((x): x is string => typeof x === 'string') : []);
    const entries = records.filter(r => bringable(r) && ids.has(r.id));
    const kept = new Set(entries.map(e => e.id));
    return [{ ...room, fields: { ...room.fields, ids: [...ids].filter(id => kept.has(id)) } }, ...entries];
  }
  const project = projectRecord(records, share.ref);
  const entries = records.filter(r => bringable(r) && r.fields.project === share.ref);
  if (!project && !entries.length) return null;
  if (share.what === 'project') return [...(project ? [project] : []), ...entries];
  const dirs = Array.isArray(project?.fields.directions) ? project!.fields.directions as any[] : [];
  const dir = dirs.find(d => d && typeof d === 'object' && d.id === share.direction);
  if (!project || !dir) return null;
  const onIt = entries.filter(e => e.fields.direction === share.direction || (e.fields.closes as any)?.direction === share.direction);
  const { direction: _current, ...rest } = project.fields;
  return [{ ...project, fields: { ...rest, directions: [dir], ...(project.fields.direction === share.direction ? { direction: share.direction } : {}) } }, ...onIt];
}

/** What a share is called where it is listed, or null when it is not there to share. */
export function shareTitle(share: ShareRef, records: SyncRecord[]): string | null {
  if (share.what === 'room') {
    const room = records.find(r => r.kind === 'room' && live(r) && r.id === share.ref);
    return room && typeof room.fields.title === 'string' ? room.fields.title.slice(0, 120) : null;
  }
  const got = recordsFor(share, records);
  if (!got) return null;
  if (share.what === 'project') return share.ref.slice(0, 120);
  const dir = (got[0].fields.directions as any[])[0];
  return `${share.ref.slice(0, 80)}: ${String(dir.name).slice(0, 60)}`;
}

/** A project as the team sees it: its owner's handle before its name, so two people's "Brand" stay two. */
export const teamProject = (handle: string, name: string) => `${handle}/${name}`;

/** One member's grant, read: who, what, and the records it allows. */
export interface SharedPart { share: string; handle: string; ref: ShareRef; records: SyncRecord[]; struck?: string[] }
export interface TeamSource extends MemorySource {
  /** Whose block each one is, by id. */
  owners: Map<string, string>;
}

/**
 * The team's design memory, merged from what its members shared and nothing else: each person's blocks under their
 * own handle, every claim still citing the block and the words it came from. A principle any sharing member struck
 * out is struck for the team; nobody's pins or rewordings speak for anyone else.
 */
export function teamSource(parts: SharedPart[], allowed: string[] | null, now?: number): TeamSource {
  const entries = new Map<string, Entry>(), projects = new Map<string, ProjectMeta>(), rooms: Room[] = [], owners = new Map<string, string>(), struck = new Set<string>();
  for (const part of parts) {
    const got = fromRecords(part.records);
    for (const e of got.entries) {
      if (e.neverShare) continue;
      const name = teamProject(part.handle, e.project);
      // The same block can come through two shares (its project and a room): it is one block.
      if (!entries.has(e.id)) { entries.set(e.id, { ...e, project: name }); owners.set(e.id, part.handle); }
    }
    for (const p of got.projects) {
      const name = teamProject(part.handle, p.name), had = projects.get(name);
      // A direction shared alone and its whole project: the project's directions are all of them.
      const directions = [...(had?.directions ?? []), ...(p.directions ?? [])].filter((d, i, all) => all.findIndex(x => x.id === d.id) === i);
      projects.set(name, { ...had, ...p, name, ...(directions.length ? { directions } : {}) });
    }
    for (const r of got.rooms) rooms.push({ ...r, id: `${part.handle}:${r.id}`, title: teamProject(part.handle, r.title) });
    for (const k of part.struck ?? []) struck.add(k);
  }
  for (const e of entries.values()) if (!projects.has(e.project)) projects.set(e.project, { name: e.project });
  const edits: MemoryEdits = { ...NO_EDITS, struck: [...struck] };
  const all = narrow({ entries: [...entries.values()], projects: [...projects.values()], rooms }, allowed);
  return { ...all, edits, now, allowed, owners };
}

/** Whose blocks a read cited: the handles, once each. */
export const ownersOf = (ids: string[], owners: Map<string, string>) => [...new Set(ids.map(id => owners.get(id)).filter((h): h is string => !!h))];

// MARK: The app's door

/** Every address under /api/teams (and /api/plans) the app may send a request to, with the session. Nothing else goes through this door. */
export const TEAM_PATH = /^\/api\/(plans|teams(\/(join|peek|[a-f0-9]{24}(\/(space|memory|log|audit|invites|shares|members|tokens|guests|transfer|sso|files)(\/[\w.@%-]{1,80}){0,2})?))?)(\?[\w=&%.+-]{0,400})?$/;
export const teamPathOK = (p: unknown): p is string => typeof p === 'string' && p.length < 600 && TEAM_PATH.test(p) && !/(^|\/)\.\.?(\/|$|\?)/.test(p);

/** The token in an invitation link: after #join= (a fragment never reaches a server's log), or the bare token. */
export function inviteToken(link: unknown): string | null {
  const t = typeof link === 'string' ? link.trim() : '';
  const m = /(?:[#?&]join=)?(ginv_[\w-]{43})\s*$/.exec(t);
  return m ? m[1] : null;
}
