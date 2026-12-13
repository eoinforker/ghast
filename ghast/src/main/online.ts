// The app's side of the Ghast service. Nothing here runs until someone
// signs in. Signing in keeps a private copy of the archive in their account
// (src/main/sync.ts does that, through `own` and `ownBytes` here); a room
// or project is only ever seen by anyone else when they share it.

import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { net } from 'electron';
import { cleanLink, cleanPlace, factsOf, keepsakesFrom, shownKeepsake } from '../core/rewards';
import { ROOMS_KEY, Room, roomEntries } from '../core/rooms';
import { Archive } from '../core/store';
import { Entry, KIND_LABEL, ProfileFont, Shared, byTime, displayTitle, newEntry, validProfileBanner, validProfileFont, validProfilePicture } from '../core/types';
import { ProjectProcess, blockProcessOf, projectProcessOf } from '../core/process';
import { opened, sealed } from './vault';
import { teamPathOK } from '../core/teams';
import { Standards, scopeOfRoom, shareableStandards } from '../core/standards';
import { Canvas, shareableCanvas } from '../core/board';

export interface Account { url: string; handle: string; name: string }
export interface RemoteBlock { id: string; title: string; why: string; kind: string; body: string; link: string; project: string; madeAt: string; file: string; w?: number; h?: number; via?: { handle: string; slug: string; id: string } }

/** Why the service didn't answer as hoped: it couldn't be reached, the session is over, the thing is gone, or it said no. */
export type Trouble = 'unreachable' | 'signed-out' | 'missing' | 'refused';
const trouble = (message: string, code: Trouble, more: Record<string, unknown> = {}) => Object.assign(new Error(message), { code, more });

/** Where the Ghast service lives. Tests never reach it: they run their own copy. */
const SERVICE = 'https://ghast.eoinfr7.workers.dev';

const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
const clean = (url: string) => {
  // What was typed may be anything; say so in words rather than hand back the parser's "Invalid URL".
  let u: URL | undefined;
  try { u = new URL(/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`); } catch { /* said below */ }
  if (!u?.hostname) throw trouble('That doesn’t read as a service address. It looks like ghast.example.com.', 'refused');
  // A password is about to be sent there. In the clear, that is only all right to a service on this computer.
  if (u.protocol === 'http:' && !LOCAL.test(u.hostname)) throw trouble('That address starts with http://, which would send your password in the open. Use https://.', 'refused');
  return u.origin;
};
const LOCAL = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/i;
const HASH = /^[a-f0-9]{64}$/;
/** The most a kept picture may weigh: what the service itself accepts, with room to spare. */
const KEEP_BYTES = 12 * 1024 * 1024;
const web = (v: unknown) => { if (typeof v !== 'string') return ''; try { return /^https?:$/.test(new URL(v).protocol) ? v : ''; } catch { return ''; } };
const text = (v: unknown, n: number) => typeof v === 'string' ? v.slice(0, n) : '';
const addr = (v: unknown) => typeof v === 'string' && /^[\w-]{1,80}$/.test(v) ? v : '';

/** What a service says it can do: without a sender it can't confirm an address or reset a password, so those aren't offered. */
export interface ServiceStatus { email: boolean; reportReasons: string[] }
/** What only the person signed in is told about their own account. */
export interface Mine { email: string; emailVerified: boolean; usage?: { bytes: number; rooms: number }; limits?: { accountBytes: number; rooms: number } }
const slug = (title: string) => title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'room';

export class Online {
  /** The service said this computer's session is over (signed out everywhere, a changed password, ninety days). Told to the window, so it can say so wherever it is noticed, even when sync was what noticed. */
  ended = false;
  constructor(private archive: Archive, private changed: () => void) {}

  get account(): Account | null {
    const s = this.archive.settings.service;
    return s?.token ? { url: s.url, handle: s.handle, name: s.name ?? s.handle } : null;
  }
  get defaultURL(): string { return process.env.GHAST_SERVICE || this.archive.settings.service?.url || (process.env.GHAST_TEST ? '' : SERVICE); }

  private token(): string | null { return opened(this.archive.settings.service?.token); }
  private seal(token: string): string { return sealed(token)!; }

  private async req<T = any>(base: string, method: string, pathname: string, body?: unknown, raw?: { bytes: Buffer; type: string }): Promise<T> {
    const token = this.token();
    let res: Response;
    try {
      res = await net.fetch(base + pathname, {
        method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(raw ? { 'content-type': raw.type } : body !== undefined ? { 'content-type': 'application/json' } : {}) },
        body: raw ? new Uint8Array(raw.bytes) : body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch { throw trouble('Ghast couldn’t reach the service. Check the address and your connection.', 'unreachable'); }
    const data: any = await res.json().catch(() => ({}));
    if (res.status === 401 && token && pathname !== '/api/login') { this.ended = true; this.forget(); throw trouble('You’ve been signed out. Sign in again.', 'signed-out'); }
    if (res.status === 429) throw trouble(data.error || 'Too many tries. Wait a little and try again.', 'refused', data);
    // 501 is the service saying it has no way to do this (no email sender); that is a no, not an outage.
    if (!res.ok) throw trouble(data.error || `The service answered ${res.status}.`, res.status === 404 || res.status === 410 ? 'missing' : res.status >= 500 && res.status !== 501 ? 'unreachable' : 'refused', data);
    return data;
  }
  private base(): string { const a = this.account; if (!a) throw new Error('Sign in first.'); return a.url; }

  /** The account's private archive: a request only this session can make, to addresses that answer nobody else. */
  own<T = any>(method: string, pathname: string, body?: unknown, raw?: { bytes: Buffer; type: string }): Promise<T> {
    if (!/^\/api\/sync(\/|\?|$)/.test(pathname)) throw new Error('Ghast doesn’t send that.');
    return this.req<T>(this.base(), method, pathname, body, raw);
  }
  /** The design memory's tokens and the record of what agents read with them: the person's own, with their session. */
  memory<T = any>(method: string, pathname: string, body?: unknown): Promise<T> {
    if (!/^\/api\/memory\/(tokens(\/[a-f0-9]{24}(\/preview(\?project=[^/]*)?)?)?|log)$/.test(pathname)) throw new Error('Ghast doesn’t send that.');
    return this.req<T>(this.base(), method, pathname, body);
  }
  /** Ghast for teams: the teams this account is in, and what it does in them, with its session. Only addresses under /api/teams and /api/plans go through here. */
  team<T = any>(method: string, pathname: string, body?: unknown): Promise<T> {
    if (!/^(GET|POST|PUT|PATCH|DELETE)$/.test(method) || !teamPathOK(pathname)) throw new Error('Ghast doesn’t send that.');
    return this.req<T>(this.base(), method, pathname, body);
  }
  /** A picture in a team's space, with the session: the address and the header to fetch it with, or null. */
  teamFile(team: string, hash: string): { url: string; headers: Record<string, string> } | null {
    const token = this.token(), a = this.account;
    if (!token || !a || !/^[a-f0-9]{24}$/.test(team) || !HASH.test(hash)) return null;
    return { url: `${a.url}/api/teams/${team}/files/${hash}`, headers: { authorization: `Bearer ${token}` } };
  }
  /** One part of a file from the private archive, as bytes, and no more of them than a part may be. */
  async ownBytes(pathname: string, most: number): Promise<Buffer> {
    if (!/^\/api\/sync\/blobs\/[a-f0-9]{64}\/\d{1,3}$/.test(pathname)) throw new Error('Ghast doesn’t read that.');
    const token = this.token(), base = this.base();
    let res: Response;
    try { res = await net.fetch(base + pathname, { headers: token ? { authorization: `Bearer ${token}` } : {} }); }
    catch { throw trouble('Ghast couldn’t reach the service. Check the address and your connection.', 'unreachable'); }
    if (res.status === 401 && token) { this.ended = true; this.forget(); throw trouble('You’ve been signed out. Sign in again.', 'signed-out'); }
    if (!res.ok) throw trouble(`The service answered ${res.status}.`, res.status === 404 || res.status === 410 ? 'missing' : res.status >= 500 ? 'unreachable' : 'refused');
    if (Number(res.headers.get('content-length')) > most) throw trouble('That is more than a part of a file.', 'refused');
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > most) throw trouble('That is more than a part of a file.', 'refused');
    return bytes;
  }
  private forget() { const s = this.archive.settings.service; this.archive.saveSettings({ service: s ? { url: s.url, handle: '', token: '' } : undefined }); this.changed(); }

  async signUp(url: string, handle: string, email: string, password: string, name: string): Promise<Account> {
    const base = clean(url);
    this.archive.saveSettings({ service: { url: base, handle: '', token: '' } });
    const r = await this.req(base, 'POST', '/api/signup', { handle, email, password, name });
    return this.keepSession(base, r);
  }
  async signIn(url: string, id: string, password: string): Promise<Account> {
    const base = clean(url);
    this.archive.saveSettings({ service: { url: base, handle: '', token: '' } });
    const r = await this.req(base, 'POST', '/api/login', { id, password });
    return this.keepSession(base, r);
  }
  private keepSession(url: string, r: { token: string; handle: string; name: string; mail?: string; emailVerified?: boolean }, fresh = true): Account & { mail?: string } {
    this.ended = false;
    // Signing in is what turns the private copy on: the sheet says so before the button is pressed. It can be turned off in Settings.
    this.archive.saveSettings({ service: { url, handle: r.handle, name: r.name, token: this.seal(r.token) }, ...(fresh ? { sync: true } : {}) });
    this.changed();
    // "sent" after signing up: a link to confirm the address is on its way, and the window says so.
    return { ...this.account!, mail: typeof r.mail === 'string' ? r.mail : undefined };
  }
  async signOut() { this.ended = false; try { await this.req(this.base(), 'POST', '/api/logout', {}); } catch { /* signed out here regardless */ } this.forget(); }
  /** Ends every session of the account, on every computer, this one included. Unlike signing out here, it has to reach the service to mean anything. */
  async signOutEverywhere() { await this.req(this.base(), 'POST', '/api/logout/all', {}); this.forget(); }

  /** What the service at an address can do. An older service that doesn't say is taken to do neither. */
  async status(url?: string): Promise<ServiceStatus> {
    const base = url ? clean(url) : this.account?.url || this.defaultURL;
    if (!base) throw trouble('No service address yet.', 'refused');
    const r = await this.req<any>(base, 'GET', '/api/status').catch(e => { if (e?.code === 'missing') return {}; throw e; });
    return { email: r?.email === true, reportReasons: Array.isArray(r?.reportReasons) ? r.reportReasons.filter((x: unknown) => typeof x === 'string').slice(0, 12) : [] };
  }
  /** Asks for a link to choose a new password. The answer is the same whether or not the address has an account. */
  async forgot(url: string, email: string): Promise<{ message: string }> {
    const r = await this.req<{ message?: string }>(clean(url), 'POST', '/api/password/forgot', { email });
    return { message: text(r.message, 200) || 'If there is an account with that address, a link is on its way.' };
  }
  /** Your own account as only you are told it: the address, and whether it has been confirmed. */
  async mine(): Promise<Mine> {
    const r = await this.req<any>(this.base(), 'GET', '/api/me');
    return { email: text(r.email, 200), emailVerified: r.emailVerified === true, usage: r.usage, limits: r.limits };
  }
  async sendVerify(): Promise<{ emailVerified: boolean }> { const r = await this.req<any>(this.base(), 'POST', '/api/verify/send', {}); return { emailVerified: r.emailVerified === true }; }
  /** A new password. The service ends every other session and hands back a new one for this computer. */
  async changePassword(current: string, password: string): Promise<Account> {
    const base = this.base();
    return this.keepSession(base, await this.req(base, 'POST', '/api/me/password', { current, password }), false);
  }
  /** Deletes the account and everything public under it. What is on this computer stays; its rooms just stop being public. */
  async deleteAccount(): Promise<void> {
    await this.req(this.base(), 'DELETE', '/api/me');
    this.archive.themes[ROOMS_KEY] = { groups: this.rooms().map(r => r.pub ? { ...r, pub: undefined } : r), touched: true };
    this.archive.saveThemes();
    let shared = false;
    for (const p of this.archive.projects) if (p.pub) { delete p.pub; shared = true; }
    if (shared) this.archive.saveProjects();
    this.forget();
  }
  /** Tells whoever runs the service about a public room. Signing in isn't needed. */
  report(handle: string, slug: string, reason: string, details: string, block?: string) {
    const base = this.account?.url || this.defaultURL;
    if (!base) throw trouble('No service address yet.', 'refused');
    return this.req(base, 'POST', '/api/report', { handle: addr(handle), slug: addr(slug), reason: text(reason, 40), details: text(details, 2000), ...(block ? { block: text(block, 80) } : {}) }).then(() => ({ ok: true }));
  }

  private rooms(): Room[] { return this.archive.themes[ROOMS_KEY]?.groups ?? []; }
  private saveRoom(id: string, patch: Partial<Room>) {
    this.archive.themes[ROOMS_KEY] = { groups: this.rooms().map(r => r.id === id ? { ...r, ...patch } : r), touched: true };
    this.archive.saveThemes(); this.changed();
  }

  /**
   * Shares a room: publicly, or by a link nobody could guess (`how`), or brings the shared copy up to date as it
   * already is. Uploads only pictures the service doesn't have.
   */
  async publish(roomID: string, how?: 'public' | 'link') {
    const room = this.rooms().find(r => r.id === roomID);
    if (!room) throw new Error('That room is gone.');
    const visibility = how ?? (room.pub?.how === 'link' ? 'link' : 'public');
    // A room that publishes standards is worked out again as it is sent: the page and its blocks are the standards as they now stand.
    if (room.standards) {
      const made = shareableStandards({ entries: this.archive.entries, projects: this.archive.projects, rooms: this.rooms(), edits: this.archive.settings.memory }, scopeOfRoom(room));
      if ('error' in made) throw trouble(made.error, 'refused');
      const r = await this.send(room.title, room.note ?? '', made.entries, room.pub?.slug ?? slug(room.title), visibility, 'standards', undefined, made.doc);
      this.saveRoom(roomID, { pub: r.pub, ids: made.entries.map(e => e.id) });
      return { ...r, kept: 0 };
    }
    // A block of a project kept on this computer only stays here, whatever room it sits in.
    const here = new Set(this.archive.projects.filter(p => p.localOnly).map(p => p.name)), all = roomEntries(room, this.archive.entries), list = all.filter(e => !here.has(e.project));
    const r = await this.send(room.title, room.note ?? '', list, room.pub?.slug ?? slug(room.title), how ?? (room.pub?.how === 'link' ? 'link' : 'public'), 'room');
    this.saveRoom(roomID, { pub: r.pub });
    return { ...r, kept: all.length - list.length };
  }
  async unpublish(roomID: string) {
    const room = this.rooms().find(r => r.id === roomID);
    // A page that is already gone is as private as it gets: carry on and forget the address.
    if (room?.pub) await this.req(this.base(), 'DELETE', `/api/rooms/${room.pub.slug}`).catch(e => { if (e?.code !== 'missing') throw e; });
    this.saveRoom(roomID, { pub: undefined });
  }
  /** Shares a whole project as one read-only page, by link or publicly: its blocks, newest first, the examples left out. */
  async shareProject(name: string, how?: 'public' | 'link', work?: boolean) {
    const p = this.archive.projects.find(x => x.name === name);
    if (!p) throw new Error('That project is gone.');
    if (p.localOnly) throw trouble('This project is kept on this computer only. Turn that off to share it.', 'refused');
    const entries = this.archive.entries.filter(e => e.project === name && !e.example).sort(byTime).reverse();
    const visibility = how ?? (p.pub?.how === 'link' ? 'link' : 'public');
    // Its process goes on its page only while the person shows it, and only on a public page: by link, or made private, it stops.
    const shown = visibility === 'public' && (work ?? !!p.pub?.work);
    const board = shareableCanvas(this.archive.themes[name]?.canvas, new Set(entries.filter(e => !e.neverShare).map(e => e.id)));
    const r = await this.send(name, p.about ?? '', entries, p.pub?.slug ?? slug(name), visibility, 'project', shown ? projectProcessOf(p) : undefined, undefined, board);
    this.archive.updateProject(name, { pub: r.pub }); this.changed();
    return r;
  }
  async unshareProject(name: string) {
    const p = this.archive.projects.find(x => x.name === name);
    if (p?.pub) await this.req(this.base(), 'DELETE', `/api/rooms/${p.pub.slug}`).catch(e => { if (e?.code !== 'missing') throw e; });
    if (p) { this.archive.updateProject(name, { pub: undefined }); this.changed(); }
  }

  private async send(title: string, note: string, all: Entry[], address: string, how: 'public' | 'link', what: 'room' | 'project' | 'standards', process?: ProjectProcess, standards?: Standards, board?: Canvas) {
    const base = this.base();
    // A block marked never share is never on a shared page.
    const entries = all.filter(e => !e.neverShare);
    const files = new Map<string, { hash: string; bytes: Buffer; type: string }>();
    let skipped = 0;
    for (const e of entries.slice(0, 500)) {
      if (!e.imageFile) continue;
      const file = this.archive.mediaPath(e.imageFile), type = TYPES[path.extname(e.imageFile).slice(1).toLowerCase()];
      if (!file || !type) { skipped++; continue; }
      const bytes = fs.readFileSync(file);
      if (bytes.length > 10 * 1024 * 1024) { skipped++; continue; }
      files.set(e.id, { hash: createHash('sha256').update(bytes).digest('hex'), bytes, type });
    }
    const hashes = [...new Set([...files.values()].map(f => f.hash))];
    const { missing } = hashes.length ? await this.req<{ missing: string[] }>(base, 'POST', '/api/files/missing', { hashes }) : { missing: [] as string[] };
    // A file named .png that isn't a picture inside is refused by the service. That is one block without its picture, not a room that can't be shared.
    const refused = new Set<string>();
    for (const h of missing) {
      const f = [...files.values()].find(f => f.hash === h)!;
      await this.req(base, 'PUT', `/api/files/${h}`, undefined, { bytes: f.bytes, type: f.type }).catch(e => { if (e?.more?.notAPicture) refused.add(h); else throw e; });
    }
    for (const [id, f] of files) if (refused.has(f.hash)) { files.delete(id); skipped++; }
    const blocks = entries.map((e: Entry) => ({
      id: e.id, title: displayTitle(e), why: e.via ? '' : e.rationale, kind: KIND_LABEL[e.kind], body: e.kind === 'text' || e.kind === 'note' || e.kind === 'decision' ? e.body : '',
      link: e.via ? '' : e.link, project: e.via ? '' : e.project, madeAt: e.createdAt, file: files.get(e.id)?.hash ?? '', w: e.width, h: e.height, via: e.via,
      // What the keeper wrote on a block kept from someone else is not put on the page. In a public room it is told, once, to the person the block came from.
      ...(e.stage ? { stage: e.stage } : {}),
      ...(e.links?.length ? { links: e.links } : {}),
      ...(e.via && how === 'public' && e.rationale.trim() ? { said: e.rationale.trim().slice(0, 280) } : {}),
      ...(process ? { process: blockProcessOf(e) } : {}),
    }));
    const r = await this.req<{ path: string; count: number; dropped?: number; visibility?: string; work?: boolean; standards?: boolean }>(base, 'PUT', `/api/rooms/${address}`, { title, note, blocks, visibility: how, what, ...(process ? { work: true, process } : {}), ...(standards ? { standards } : {}), ...(board ? { board } : {}) });
    // A service from before links existed answers as if it were public, because there it is. Better to say so than to hand over a link that isn't one.
    if (how === 'link' && r.visibility !== 'link') {
      await this.req(base, 'DELETE', `/api/rooms/${address}`).catch(() => {});
      throw trouble('This service can’t share by link yet, so nothing was shared.', 'refused');
    }
    // A service from before standards would show only their blocks, as a room. Better to take it down and say so.
    if (standards && !r.standards) {
      await this.req(base, 'DELETE', `/api/rooms/${address}`).catch(() => {});
      throw trouble('This service can’t show standards yet, so nothing was published.', 'refused');
    }
    // A service from before the process record takes the page and leaves its process off. Better to say so than to say it is shown.
    if (process && !r.work) throw trouble('This service can’t show a process yet. The project is shared without it.', 'refused');
    const url = base + r.path;
    const pub: Shared = { slug: address, url, at: new Date().toISOString(), ...(how === 'link' ? { how: 'link' as const } : {}), ...(process && r.work ? { work: true } : {}) };
    // A page that shows the archive's facts shows them as they now are.
    this.pushShown().catch(() => {});
    return { url, count: r.count, skipped, dropped: Number(r.dropped) || 0, how, pub };
  }

  /** Reads from the service: explore, a profile, a room, who you follow, collab, activity, provenance, and invite previews. */
  get(pathname: string) {
    const p = String(pathname ?? '');
    if (p.includes('..') || p.includes('//') || !/^\/api\/(explore|following|followers|connections|me|status|collab(\/[\w-]{1,80})?|activity(\?[^\s#]*)?|provenance(\?[^\s#]*)?|join\/[\w-]{8,80}|rooms\/[\w-]{1,80}\/collaborators|kept\/[\w-]+|process\/[\w-]+\/[\w-]+|u\/[\w-]+(\/[\w-]+(\/[\w.:%-]+)?)?)$/.test(p)) throw new Error('Ghast doesn’t read that.');
    const base = this.account?.url || this.defaultURL;
    if (!base) throw new Error('No service address yet.');
    return this.req(base, 'GET', p);
  }
  /** Collaborative collections, invites, activity and provenance endpoints, using the account's session. */
  collab<T = any>(method: string, pathname: string, body?: unknown): Promise<T> {
    const m = String(method).toUpperCase(), p = String(pathname ?? '');
    if (!/^(GET|POST|PUT|DELETE)$/.test(m) || p.includes('..') || p.includes('//')
      || !/^\/api\/(collab(\/[\w-]{1,80}(\/(items(\/[\w.:%-]{1,120})?|board))?)?|rooms\/[\w-]{1,80}\/(invite|collaborators(\/[\w-]{1,80})?)|join\/[\w-]{8,80}|activity(\/seen|\?[^\s#]*)?|provenance(\?[^\s#]*)?)$/.test(p)) {
      throw new Error('Ghast doesn’t send that.');
    }
    const base = p.startsWith('/api/provenance') || (p.startsWith('/api/join/') && m === 'GET')
      ? (this.account?.url || this.defaultURL)
      : this.base();
    if (!base) throw new Error('No service address yet.');
    return this.req<T>(base, m, p, body);
  }
  /** Content-addressed upload for collaborative collection media (PNG, JPEG, WebP, GIF, MP4, WebM <= 10 MB). */
  async uploadPublicFile(bytes: Buffer, type: string, name = 'upload'): Promise<{ hash: string; type: string; name: string; isVideo: boolean }> {
    const base = this.base();
    const MEDIA_BY_EXT: Record<string, string> = { ...TYPES, mp4: 'video/mp4', webm: 'video/webm' };
    const ALLOWED = new Set(Object.values(MEDIA_BY_EXT));
    const rawMime = String(type || '').split(';')[0].trim().toLowerCase();
    const ext = path.extname(name).slice(1).toLowerCase();
    const mime = ALLOWED.has(rawMime) ? rawMime : MEDIA_BY_EXT[ext] ?? '';
    if (!mime) throw trouble('Only PNG, JPEG, WebP, GIF, MP4 and WebM files can be shared.', 'refused');
    if (!bytes.length || bytes.length > 10 * 1024 * 1024) throw trouble('That file is over 10 MB.', 'refused');
    const hash = createHash('sha256').update(bytes).digest('hex');
    const { missing } = await this.req<{ missing: string[] }>(base, 'POST', '/api/files/missing', { hashes: [hash] });
    if (Array.isArray(missing) && missing.includes(hash)) {
      await this.req(base, 'PUT', `/api/files/${hash}`, undefined, { bytes, type: mime });
    }
    return { hash, type: mime, name, isVideo: mime.startsWith('video/') };
  }
  follow(handle: string, on: boolean) { return this.req(this.base(), on ? 'PUT' : 'DELETE', `/api/follow/${encodeURIComponent(handle)}`, on ? {} : undefined); }
  /**
   * What the person chose to let their page say about their archive, as it stands now: the plain facts, the keepsakes,
   * both or neither. `null` takes a thing off the page. Nothing of the archive is in here unless its switch is on.
   */
  private shown(): { facts: ReturnType<typeof factsOf> | null; keepsakes: ReturnType<typeof shownKeepsake>[] | null } {
    const p = this.choice();
    return { facts: p.showFacts ? factsOf(this.archive.entries, this.rooms()) : null, keepsakes: p.showKeepsakes ? keepsakesFrom(this.archive.settings.keepsakes).map(shownKeepsake) : null };
  }
  /** What this account chose to show. A choice made for another account on this computer is not this one's. */
  private choice(): { showFacts: boolean; showKeepsakes: boolean } {
    const p = this.archive.settings.profile, mine = !!p && !!this.account && p.handle === this.account.handle;
    return { showFacts: mine && !!p!.showFacts, showKeepsakes: mine && !!p!.showKeepsakes };
  }
  private lastShown = '';
  /** Brings the page's facts and keepsakes up to date, if either is shown and anything changed. Never the first to send them: that is saveProfile, which the person presses. */
  async pushShown(): Promise<void> {
    const p = this.choice();
    if (!this.account || (!p.showFacts && !p.showKeepsakes)) return;
    const now = this.shown(), key = JSON.stringify([this.account.handle, now]);
    if (key === this.lastShown) return;
    await this.req(this.base(), 'PATCH', '/api/me', now);
    this.lastShown = key;
  }
  /**
   * Changes what your own page says: your name, a line in your own words, where you are from, a link, and whether
   * the facts of your archive and your keepsakes are on it. The name is kept here too, so the window shows it at once.
   */
  async saveProfile(name: string, bio: string, more: { place?: string; link?: string; links?: string[]; pinned?: string[]; showFacts?: boolean; showKeepsakes?: boolean; siteMode?: boolean; font?: ProfileFont; picture?: string; banner?: string; avatarPreset?: string } = {}): Promise<{ name: string; bio: string }> {
    const rawLinks = Array.isArray(more.links) ? more.links.map(l => String(l ?? '').trim()).filter(Boolean).slice(0, 5) : undefined;
    const links: string[] | undefined = rawLinks ? rawLinks.map(raw => {
      const c = cleanLink(raw);
      if (!c) throw trouble(`“${raw}” doesn’t read as a web address. It looks like example.com.`, 'refused');
      return c;
    }) : undefined;
    const typed = typeof more.link === 'string' ? more.link.trim() : '', link = links ? (links[0] ?? '') : cleanLink(typed);
    if (!links && typed && !link) throw trouble('That link doesn’t read as a web address. It looks like example.com.', 'refused');
    const pinned = Array.isArray(more.pinned) ? [...new Set(more.pinned.map(s => String(s ?? '').trim()).filter(s => /^[\w-]{1,60}$/.test(s)))].slice(0, 8) : undefined;
    const font = more.font !== undefined ? (validProfileFont(more.font) ? more.font : 'inter') : undefined;
    const picture = more.picture !== undefined ? (more.picture === '' ? '' : validProfilePicture(more.picture) ? more.picture : undefined) : undefined;
    const banner = more.banner !== undefined ? (more.banner === '' ? '' : validProfileBanner(more.banner) ? more.banner : undefined) : undefined;
    // The switches are kept first: what is sent is read from them, so the page never says more than they allow.
    const was = this.archive.settings.profile, had = this.choice();
    const siteMode = more.siteMode === undefined ? !!was?.siteMode : !!more.siteMode;
    const next = {
      ...(was ?? {}), handle: this.account?.handle, name: name.trim() || was?.name, note: bio.trim() || undefined,
      showFacts: more.showFacts === undefined ? had.showFacts : !!more.showFacts,
      showKeepsakes: more.showKeepsakes === undefined ? had.showKeepsakes : !!more.showKeepsakes, siteMode,
      ...(links !== undefined ? { links } : {}),
      ...(pinned !== undefined ? { shelves: pinned } : {}),
      ...(font !== undefined ? { font } : {}),
      ...(picture !== undefined ? { picture: picture || undefined } : {}),
      ...(banner !== undefined ? { banner: banner || undefined } : {}),
      ...(more.avatarPreset !== undefined ? { avatarPreset: more.avatarPreset || undefined } : {}),
    };
    this.archive.saveSettings({ profile: next });
    const shown = this.shown();
    let r: { name: string; bio: string };
    try { r = await this.req<{ name: string; bio: string }>(this.base(), 'PATCH', '/api/me', { name, bio, ...(more.place !== undefined ? { place: cleanPlace(more.place) } : {}), ...(more.link !== undefined || links !== undefined ? { link } : {}), ...(links !== undefined ? { links } : {}), ...(pinned !== undefined ? { pinned } : {}), ...(more.siteMode !== undefined ? { siteMode } : {}), ...(font !== undefined ? { font } : {}), ...(picture !== undefined ? { picture } : {}), ...(banner !== undefined ? { banner } : {}), ...shown }); }
    catch (e) { this.archive.saveSettings({ profile: was }); throw e; }
    this.lastShown = JSON.stringify([this.account?.handle, shown]);
    const s = this.archive.settings.service;
    if (s && r.name && r.name !== s.name) this.archive.saveSettings({ service: { ...s, name: r.name } });
    this.changed();
    return { name: r.name, bio: r.bio };
  }
  /** Says that the connections shown just now were seen, so they are not shown again. */
  connectionsSeen(until: string) { return this.req(this.base(), 'POST', '/api/connections/seen', { until: text(until, 40) }).then(() => ({ ok: true })); }
  fileURL(hash: string): string | null { const base = this.account?.url || this.defaultURL; return base && HASH.test(hash) ? `${base}/files/${hash}` : null; }

  /** Keeps someone else's block: a copy in your archive, marked with where it came from, and put in a room if you name one. */
  async keep(block: RemoteBlock, from: { handle: string; slug: string; title: string }, project: string, roomID?: string): Promise<Entry> {
    const base = this.account?.url || this.defaultURL;
    // Everything here came from someone else's page by way of the window. It is read as that: text is text, a link is a web address or nothing, a picture is a hash.
    const handle = addr(from?.handle), room = addr(from?.slug);
    if (!handle || !room || !block || typeof block !== 'object') throw trouble('That block can’t be kept.', 'refused');
    const id = text(block.id, 80), link = web(block.link), file = typeof block.file === 'string' && HASH.test(block.file) ? block.file : '';
    const title = text(block.title, 300), why = text(block.why, 4000), body = text(block.body, 100_000), roomTitle = text(from.title, 200);
    const via = block.via && addr(block.via.handle) && addr(block.via.slug) ? { handle: block.via.handle, slug: block.via.slug, id: text(block.via.id, 80) } : { handle, slug: room, id };
    const e = newEntry(file ? 'capture' : link ? 'link' : 'note', project);
    e.title = title; e.origin = 'import'; e.sourceApp = `@${handle}`; e.label = `${roomTitle} · @${handle}`;
    e.link = link || `${base}/${handle}/${room}#${encodeURIComponent(id)}`;
    e.body = body || (why.trim() ? `@${handle}: “${why.trim()}”` : '');
    e.via = via;
    if (file) {
      const res = await net.fetch(`${base}/files/${file}`);
      const ext = EXT[(res.headers.get('content-type') ?? '').split(';')[0].trim()];
      // Only one of the four kinds of picture, and no larger than a picture gets: anything else is kept without it.
      if (res.ok && ext && !(Number(res.headers.get('content-length')) > KEEP_BYTES)) {
        const bytes = Buffer.from(await res.arrayBuffer());
        if (bytes.length <= KEEP_BYTES) {
          const to = this.archive.newMediaPath(ext);
          fs.writeFileSync(to, bytes);
          e.imageFile = path.basename(to);
          if (Number.isFinite(block.w) && Number.isFinite(block.h)) { e.width = block.w; e.height = block.h; }
        }
      }
    }
    this.archive.add(e);
    if (roomID) this.saveRoom(roomID, { ids: [...(this.rooms().find(r => r.id === roomID)?.ids ?? []), e.id] });
    return e;
  }
}
