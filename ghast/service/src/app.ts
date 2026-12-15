// The Ghast service: accounts, each account's private archive, and the
// rooms people chose to share.
//
// One fetch handler with no runtime dependencies, so the same code runs
// on Cloudflare Workers (D1 + R2) and, for local development and tests,
// on Node (SQLite + a folder). Nothing reaches this service until someone
// signs in. Then their archive is kept here privately (sync.ts), behind
// their session and nowhere else; only a room they share has an address.

import { Mailer, mailerFrom } from './mail';
import { Feed, jsonFeed, robots, rssFeed, sitemap } from './feeds';
import { Site, blockPage, explorePage, gonePage, joinPage, linkPage, messagePage, notFoundPage, profilePage, publicExplorePage, reportPage, resetPage, roomEmbedPage, roomPage } from './pages';
import { BLOB_MAX, CHUNK, createSync, partKey } from './sync';
import { csrfOf, withWeb } from './web';
import { createMemory } from './memory';
import { createTeams } from './teams';
import { createCollab } from './collab';
import { createProvenance } from './provenance';
import { Critique, cleanCritique } from './critique';
import { BILLING, PLANS, teamLimits } from '../../src/core/plans';
import { createAttest, receiptOf as receiptOfRow } from './attest';
import { Process, ProcessMarks, VerifyView, WorkItem, badgeSVG, embedPage, processJSON, processPage, verifyPage, workItem } from './process';
import { VERIFY_SCRIPT } from './verifyscript';
import { joinOgPNG, ogPNG, profileOgPNG, roomOgPNG } from './og';
import { standardsPage } from './standards';
import { Standards, cleanStandards } from '../../src/core/standards';
import { contentHashes, receiptOut, signerFrom, verifyReceipt, whyText } from '../../src/core/attest';
import { ProcessBlock, cleanBlockProcess, cleanProjectProcess, trailOf } from '../../src/core/process';
import { GrowthStage, ProfileFont, normalizeProfileFont, validProfileBanner, validProfileFont, validProfilePicture, validStage } from '../../src/core/types';
import { Canvas, cleanCanvas, shareableCanvas } from '../../src/core/board';
import { arenaProxy } from './arena';
import { embedRelay } from './embed';
import { openArchiveProxy } from './openarchive';
import { type DiscoveryResponse, createDiscover } from './discover';

/** The subset of Cloudflare D1 this service uses. */
export interface Stmt { bind(...values: unknown[]): Stmt; first<T = any>(): Promise<T | null>; all<T = any>(): Promise<{ results: T[] }>; run(): Promise<unknown> }
export interface DB { prepare(sql: string): Stmt; batch(statements: Stmt[]): Promise<unknown> }
/** The subset of Cloudflare R2 this service uses. */
export interface Bucket {
  put(key: string, body: ArrayBuffer, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer>; httpMetadata?: { contentType?: string } } | null>;
  delete?(key: string): Promise<unknown>;
}
/** Bindings and settings. Everything but DB and FILES is optional; wrangler.toml lists them. */
export interface Env {
  DB: DB; FILES: Bucket;
  /** Opens /api/admin. Without it those addresses don't exist. */
  ADMIN_SECRET?: string;
  /** Where links in emails point, e.g. https://ghast.example. Falls back to the address the request came to. */
  PUBLIC_URL?: string;
  /** The website's address, e.g. https://ghast.example. The public pages link to its download, manifesto, privacy and terms; without it those links are left out. */
  SITE_URL?: string;
  RESEND_API_KEY?: string; MAIL_FROM?: string;
  /** Optional moderation alert destination: sends an email (via Resend) and/or JSON webhook POST whenever a public room is reported. */
  REPORT_EMAIL?: string; REPORT_WEBHOOK?: string;
  /** "1": publishing needs a verified address. Ignored while no email sender is configured. */
  REQUIRE_VERIFIED_EMAIL?: string;
  MAX_ACCOUNT_BYTES?: string; MAX_ROOM_BYTES?: string; MAX_ROOMS?: string;
  /** How much one account's private archive may hold, in bytes. 10 GB unless set: the free amount. More will be sold at what it costs (coming), never marked up. */
  MAX_ARCHIVE_BYTES?: string;
  /** The Ed25519 key the process record is signed with: PKCS#8, base64 (a secret). Without it nothing is attested. */
  ATTEST_KEY?: string;
  /** Ghast for teams: the most teams one person may own, people in a team, shares in a team, live agent tokens and open invitations. Configuration only, never sold against. */
  TEAM_MAX_TEAMS?: string; TEAM_MAX_PEOPLE?: string; TEAM_MAX_SHARES?: string; TEAM_MAX_TOKENS?: string; TEAM_MAX_INVITES?: string;
  /** Optional external discovery media API keys (Cloudflare Worker secrets). Discovery works out of the box without them. */
  PEXELS_API_KEY?: string; UNSPLASH_ACCESS_KEY?: string; PIXABAY_API_KEY?: string;
}

export interface PublicBlock {
  id: string; title: string; why: string; kind: string; body: string; link: string; project: string; madeAt: string;
  file: string; w?: number; h?: number; via?: { handle: string; slug: string; id: string }; connections?: number;
  stage?: GrowthStage; links?: string[]; frames?: string[]; mediaType?: string; poster?: string;
  addedBy?: string; addedAt?: string;
}
export interface PublicRoom {
  handle: string; name: string; slug: string; title: string; note: string; updatedAt: string; count: number; covers: string[]; coverTypes?: Record<string, string>; blocks?: PublicBlock[];
  /** Set when blocks were asked for a page at a time and there are more. */
  next?: string;
  /** Only ever shown to the room's owner. */
  takenDown?: { at: string; reason: string };
  /** A room is public, or reachable only at an address nobody could guess. The address itself is told to its owner alone. */
  visibility?: 'public' | 'link'; linkPath?: string;
  /** What was shared: a room, a whole project, or a person's standards (a room drawn as their standards page). */
  what?: 'room' | 'project' | 'standards';
  /** A public project whose process its owner chose to show, under Work on their page. */
  work?: boolean;
  /** A shared project's Board arrangement, rendered as their public garden. */
  board?: Canvas;
}
/** As much of a block as a link to it shows. */
export interface BlockRef { id: string; title: string; kind: string; body: string; file: string; w?: number; h?: number; mediaType?: string }
/** Another public block by the same owner, resolved via [[Title]] or explicit links. */
export interface GardenRef { id: string; title: string; slug: string; room: string; kind: string; stage?: GrowthStage }
/** One block on its own page: where it sits in its room, its neighbours, and the public rooms of other people who connected it. */
export interface BlockView {
  room: PublicRoom; block: PublicBlock; index: number; total: number; prev?: BlockRef; next?: BlockRef;
  rooms: { handle: string; name: string; slug: string; title: string; id: string }[];
  /** Public blocks of the same owner that this block cites via [[Title]] or explicit links. */
  mentions?: GardenRef[];
  /** Public blocks of the same owner that cite or link to this block. */
  backlinks?: GardenRef[];
}
/** A block in a feed: with the room it is in, and its picture's type and size where known. */
export interface FeedItem extends PublicBlock { slug: string; room: string; type?: string; size?: number }
/** A file this service serves as it is, by path: the fonts, the icon, the card for link previews. */
export interface Asset { body: ArrayBuffer | Uint8Array; type: string }
/** The plain facts of someone's archive, as they chose to show them. */
export interface ArchiveFacts { kept: number; whys: number; rooms: number; since: string }
/** A first that happened, as its owner chose to show it: which, when, and the title of the block it came from. */
export interface ShownKeepsake { kind: string; at: string; title?: string }
export interface Profile {
  handle: string; name: string; bio: string; joined: string; /** Only on the owner's own answer: nobody else is told how many. */ followers?: number; following?: number; rooms: PublicRoom[]; roomCount: number; next?: string; followed?: boolean;
  /** Where they are from, and up to 5 web addresses: theirs to give, empty when they gave none. */
  place: string; link: string; links?: string[]; pinned?: string[];
  /** What anyone can count for themselves: blocks in their public rooms, and how many of those have a why. */
  open: { blocks: number; whys: number };
  /** Present only when they chose to show them. */
  facts?: ArchiveFacts; keepsakes?: ShownKeepsake[];
  /** Public projects whose process they chose to show, newest first. Empty until they choose one. */
  work: WorkItem[];
  /** When true, public pages render as a quiet standalone personal site rather than inside Ghast's social chrome. */
  siteMode?: boolean;
  /** Optional profile customizations: typeface voice and uploaded avatar/banner file hashes. */
  font?: ProfileFont; picture?: string; banner?: string;
}
/** A block someone kept from another person, in one of their public rooms. */
export interface KeptBlock extends PublicBlock { slug: string; room: string }
/** A public block in someone's garden, with the room it lives in. */
export interface GardenBlock extends PublicBlock { slug: string; room: string }
/** Told once to a block's first owner: someone connected it into a public room of theirs, with a line in their words if they wrote one. */
export interface ConnectionNote { handle: string; name: string; slug: string; room: string; block: string; title: string; words: string; at: string }

const MB = 1024 * 1024;
const FEED_ITEMS = 60, SITEMAP_ROOMS = 5000;
const LIMITS = { blocks: 500, text: 4000, file: 10 * MB, json: MB, accountBytes: 2048 * MB, roomBytes: 500 * MB, rooms: 200, archiveBytes: 10 * 1024 * MB };
const SESSION_DAYS = 90, VERIFY_HOURS = 48, RESET_MINUTES = 60;
const DAY = 86_400_000;

/** Fixed windows: [how many, in how many seconds]. Counted in D1, so every Worker sees the same numbers. */
export const RATES = {
  signupIP: [10, 3600], loginIP: [20, 900], loginID: [10, 900], passwordUser: [10, 900],
  uploadUser: [1500, 3600], uploadIP: [3000, 3600], publishUser: [120, 3600],
  forgotIP: [5, 3600], forgotEmail: [3, 3600], resetIP: [10, 3600], verifyUser: [5, 3600],
  reportIP: [10, 3600], adminIP: [30, 900],
  // The private archive: pushes and pulls, and parts of files. Generous, because a first upload is a whole archive.
  syncUser: [6000, 3600], blobUser: [30000, 3600],
  // The design memory: reads per agent token, tokens made per account, and tokens that weren't, per caller.
  memoryToken: [600, 3600], memoryOwner: [60, 3600], memoryIP: [300, 3600],
  // Teams: what a person does in their teams, invitations they make, and invitations tried.
  teamUser: [3000, 3600], teamInvite: [60, 3600], teamJoin: [60, 3600],
  // Are.na, passed through for the web app's import (arena.ts): its pages and pictures, per account and per caller.
  arenaUser: [3000, 3600], arenaIP: [6000, 3600],
  // Notes on public rooms: a person's own budget, so a conversation can't be flooded.
  critiqueUser: [60, 3600],
  // A pasted link read as the thing itself (embed.ts), per account and per caller.
  embedUser: [600, 3600], embedIP: [1200, 3600],
  // Collaborative collections and cross-garden provenance.
  collabUser: [1200, 3600], collabInvite: [60, 3600], collabJoin: [60, 3600], provenanceIP: [600, 3600],
} satisfies Record<string, [number, number]>;
export type RateName = keyof typeof RATES;
export const REPORT_REASONS = ['spam', 'harassment', 'copyright', 'sexual', 'violence', 'illegal', 'other'] as const;

/** What tests and other hosts can swap: the clock, the mail sender, where log lines go, the limits. */
export interface Options { now?: () => number; mail?: Mailer; log?: (line: string) => void; rates?: Partial<Record<RateName, [number, number]>>; fetch?: typeof fetch;
  /** Work to finish after the answer has gone (Workers: ctx.waitUntil). Without it that work is waited for. */
  defer?: (work: Promise<unknown>) => void;
  /** Static files by path, e.g. '/fonts/allo-variable.woff2'. Pages only refer to the ones that are here. */
  assets?: Record<string, Asset>;
  /** The web app's built files by path ('/app/index.html'), served at /app. Without it there is no web app here, and the pages don't link to one. */
  webApp?: (path: string) => Promise<Asset | null> | Asset | null;
  /** A key to sign the process record with when ATTEST_KEY is not set: the local server's development key, or a test's. Its document says it is one. */
  devKey?: string }

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const MEDIA_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']);
/** What a picture is, read from its first bytes. What the upload calls itself is not believed: this is not a place to park other files. */
export function pictureType(b: Uint8Array): string | null {
  const is = (at: number, ...sig: number[]) => sig.every((v, i) => b[at + i] === v);
  if (is(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (is(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (is(0, 0x47, 0x49, 0x46, 0x38) && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) return 'image/gif';
  if (is(0, 0x52, 0x49, 0x46, 0x46) && is(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}
/** Video magic-byte sniffing for published garden clips (MP4 ftyp box or WebM EBML header). */
export function videoType(b: Uint8Array): string | null {
  if (b.length >= 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return 'video/mp4';
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video/webm';
  return null;
}
const RESERVED = new Set(['api', 'files', 'explore', 'about', 'login', 'signup', 'settings', 'admin', 'ghast', 'help', 'static', 'assets', 'www', 'u', 'room', 'rooms', 'verify', 'reset', 'report', 'privacy', 'terms', 'fonts', 'feed', 'download', 'manifesto', 'changelog', 's', 'sync', 'share', 'app', 'web', 'sso', 'teams', 'team', 'pricing', 'join', 'collab', 'activity']);
const HANDLE = /^[a-z0-9][a-z0-9-]{1,29}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const HASH = /^[a-f0-9]{64}$/;
const KEEPSAKE_KINDS = ['why', 'room', 'pivot', 'told', 'connection', 'year'];
const whole = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? Math.min(10_000_000, Math.max(0, Math.round(v))) : 0;
const when = (v: unknown) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? new Date(t).toISOString() : ''; };
const parsed = <T>(json: string): T | undefined => { if (!json) return undefined; try { return JSON.parse(json) as T; } catch { return undefined; } };
/** The plain facts as they are stored: four fields and nothing else, whatever was sent. */
export function cleanFacts(v: any): ArchiveFacts | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  return { kept: whole(v.kept), whys: Math.min(whole(v.whys), whole(v.kept)), rooms: whole(v.rooms), since: when(v.since) };
}
/** Keepsakes as they are stored: known kinds, one of each, a date that reads, and a title. Never a block's id. */
export function cleanKeepsakes(v: unknown): ShownKeepsake[] | null {
  if (!Array.isArray(v)) return null;
  const seen = new Set<string>(), out: ShownKeepsake[] = [];
  for (const k of v) {
    if (!k || typeof k !== 'object' || !KEEPSAKE_KINDS.includes(k.kind) || seen.has(k.kind) || !when(k.at)) continue;
    seen.add(k.kind);
    out.push({ kind: k.kind, at: when(k.at), ...(typeof k.title === 'string' && k.title.trim() ? { title: k.title.trim().slice(0, 300) } : {}) });
  }
  return out.sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
}
/** A link on a profile: a web address, or nothing. */
const webLink = (v: unknown) => { const t = clip(v, 200).trim(); try { const u = new URL(t); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : ''; } catch { return ''; } };
/** The address of a room shared by link: 256 random bits. */
const LINK = /^[\w-]{43}$/;

class Fail extends Error { constructor(readonly status: number, message: string, readonly headers: Record<string, string> = {}, readonly extra: Record<string, unknown> = {}) { super(message); } }
const fail = (status: number, message: string, extra?: Record<string, unknown>): never => { throw new Fail(status, message, {}, extra); };
const id = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const url64 = (s: string) => s.replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]!));
const secret = () => url64(b64(crypto.getRandomValues(new Uint8Array(32))));
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (data: ArrayBuffer | string) => hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data));
const clip = (v: unknown, max = LIMITS.text) => (typeof v === 'string' ? v : '').slice(0, max);
const cleanLinks = (v: unknown): string[] => {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>(), out: string[] = [];
  for (const x of v) {
    const k = clip(x, 80).trim();
    if (k && !seen.has(k) && out.length < 60) { seen.add(k); out.push(k); }
  }
  return out;
};
const MENTION_RE = /\[\[([^\[\]\n]{1,120})\]\]/g;
const normTitle = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const extractPublicMentions = (text: string): string[] => {
  if (!text) return [];
  const seen = new Set<string>(), out: string[] = [];
  for (const m of text.matchAll(MENTION_RE)) {
    const label = m[1].trim(), key = normTitle(label);
    if (!key || seen.has(key)) continue;
    seen.add(key); out.push(label);
  }
  return out;
};
const chunks = <T>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const marks = (n: number) => Array(n).fill('?').join(', ');
const size = (bytes: number) => bytes >= 1024 * MB ? `${+(bytes / 1024 / MB).toFixed(1)} GB` : `${Math.round(bytes / MB)} MB`;
const bearer = (req: Request) => /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];

export function slugify(title: string): string {
  return title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'room';
}

// Passwords: PBKDF2-SHA256, salted, 100k rounds (the most Workers allows).
const ROUNDS = 100_000;
async function derive(password: string, salt: Uint8Array, rounds: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: rounds }, key, 256));
}
async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ROUNDS}$${b64(salt)}$${b64(await derive(password, salt, ROUNDS))}`;
}
async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, rounds, salt, want] = stored.split('$');
  if (scheme !== 'pbkdf2') return false;
  const got = await derive(password, unb64(salt), Number(rounds)), expected = unb64(want);
  if (got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ expected[i];
  return diff === 0;
}

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff', ...headers } });
// Pages carry no scripts. The few with a form (reset a password, report a room) may post back here and nowhere else,
// are never cached, and send no referrer, because their address can hold a one-time token.
// Caching: a page may be reused for a minute and shown stale for five while a fresh one is fetched, so a room
// taken down is gone from every browser within minutes. Anything that isn't a 200 is asked for again each time.
const CACHE = { page: 'public, max-age=60, stale-while-revalidate=300', feed: 'public, max-age=300, stale-while-revalidate=3600', map: 'public, max-age=3600', forever: 'public, max-age=31536000, immutable', never: 'no-store', error: 'no-cache' };
const html = (body: string, status = 200, form = false) => new Response(body, { status, headers: {
  'content-type': 'text/html; charset=utf-8', vary: 'Cookie', 'cache-control': form ? CACHE.never : status === 200 ? CACHE.page : CACHE.error,
  ...(status === 200 && !form ? { 'cdn-cache-control': CACHE.page } : {}),
  'x-content-type-options': 'nosniff', 'referrer-policy': form ? 'no-referrer' : 'strict-origin-when-cross-origin',
  'content-security-policy': `default-src 'none'; img-src 'self'; media-src 'self'; font-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action ${form ? "'self'" : "'none'"}; frame-ancestors 'none'`,
  ...(status === 200 && !form ? {} : { 'x-robots-tag': 'noindex' }),
} });
/** Public /explore response: nonce-scoped inline script, live /api/discover fetches, proxied/https imagery, zero unsafe-inline scripts. */
const exploreHtml = (body: string, nonce: string, priv = false) => new Response(body, { status: 200, headers: {
  'content-type': 'text/html; charset=utf-8', vary: 'Cookie', 'cache-control': priv ? CACHE.never : CACHE.page,
  ...(priv ? {} : { 'cdn-cache-control': CACHE.page }),
  'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
  'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src 'self' data: https:; media-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
} });
/**
 * A page made to be put in a frame on someone else's site (a process card in a portfolio): the only page that may be
 * framed. It runs no scripts, carries no form and acts on nothing, so being framed can trick nobody into anything.
 */
const framed = (body: string) => new Response(body, { headers: {
  'content-type': 'text/html; charset=utf-8', 'cache-control': CACHE.feed, 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-robots-tag': 'noindex',
  'content-security-policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors *",
} });
/** Feeds, the sitemap and robots.txt: text any site may read. */
const doc = (body: string, type: string, cache: string) => new Response(body, { headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': cache, 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' } });
const matches = (req: Request, etag: string) => (req.headers.get('if-none-match') ?? '').split(',').some(t => t.trim().replace(/^W\//, '') === etag);

/**
 * Reads a body and stops the moment it is over the limit. A caller who leaves out Content-Length, or lies in it,
 * can't make the service hold more than that in memory.
 */
async function read(req: Request, most: number, message: string): Promise<Uint8Array> {
  if (Number(req.headers.get('content-length') ?? 0) > most) fail(413, message);
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader(), parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > most) { await reader.cancel().catch(() => {}); fail(413, message); }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  return out;
}
async function text(req: Request): Promise<string> {
  // Counted in characters, as it always was; four bytes is the most one can take.
  const t = new TextDecoder().decode(await read(req, LIMITS.json * 4, 'That is too much to send at once.'));
  if (t.length > LIMITS.json) fail(413, 'That is too much to send at once.');
  return t;
}
async function body<T = any>(req: Request): Promise<T> {
  const t = await text(req);
  let v: unknown;
  try { v = JSON.parse(t || '{}'); } catch { return fail(400, 'That was not valid JSON.'); }
  return (v && typeof v === 'object' && !Array.isArray(v) ? v : fail(400, 'That was not valid JSON.')) as T;
}

interface User { id: string; handle: string; email: string; name: string; bio: string; place: string; link: string; facts: string; keepsakes: string; pass: string; created_at: string; email_verified_at: string | null; suspended_at: string | null; suspended_reason: string; site_mode?: number; links?: string; pinned?: string; font?: string; picture?: string; banner?: string }
interface Page { limit: number; cursor?: string }
type MailState = 'sent' | 'off' | 'failed';

export function createApp(env: Env, opts: Options = {}) {
  const db = env.DB;
  const clock = opts.now ?? Date.now;
  const iso = (ms = clock()) => new Date(ms).toISOString();
  const mail = opts.mail ?? mailerFrom(env, opts.fetch);
  const fetcher = opts.fetch ?? fetch;
  const log = opts.log ?? ((line: string) => console.log(line));
  const rates: Record<RateName, [number, number]> = { ...RATES, ...opts.rates };
  const max = { accountBytes: Number(env.MAX_ACCOUNT_BYTES) || LIMITS.accountBytes, roomBytes: Number(env.MAX_ROOM_BYTES) || LIMITS.roomBytes, rooms: Number(env.MAX_ROOMS) || LIMITS.rooms, archiveBytes: Number(env.MAX_ARCHIVE_BYTES) || LIMITS.archiveBytes };
  const mustVerify = env.REQUIRE_VERIFIED_EMAIL === '1' && mail.configured;
  const one = <T = any>(sql: string, ...v: unknown[]) => db.prepare(sql).bind(...v).first<T>();
  const many = async <T = any>(sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results;
  const run = (sql: string, ...v: unknown[]) => db.prepare(sql).bind(...v).run();
  // Safe lazy column additions for databases created before standalone site mode / link-in-bio / profile customization existed.
  let siteModeCol: Promise<void> | null = null;
  const ensureSiteModeCol = () => siteModeCol ??= (async () => {
    try { await run('ALTER TABLE users ADD COLUMN site_mode INTEGER NOT NULL DEFAULT 0'); } catch { /* already present */ }
    try { await run("ALTER TABLE users ADD COLUMN links TEXT NOT NULL DEFAULT ''"); } catch { /* already present */ }
    try { await run("ALTER TABLE users ADD COLUMN pinned TEXT NOT NULL DEFAULT ''"); } catch { /* already present */ }
    try { await run("ALTER TABLE users ADD COLUMN font TEXT NOT NULL DEFAULT ''"); } catch { /* already present */ }
    try { await run("ALTER TABLE users ADD COLUMN picture TEXT NOT NULL DEFAULT ''"); } catch { /* already present */ }
    try { await run("ALTER TABLE users ADD COLUMN banner TEXT NOT NULL DEFAULT ''"); } catch { /* already present */ }
  })();
  let gardenCols: Promise<void> | null = null;
  const ensureGardenCols = () => gardenCols ??= (async () => {
    try { await run("ALTER TABLE blocks ADD COLUMN stage TEXT NOT NULL DEFAULT ''"); } catch { /* already present */ }
    try { await run("ALTER TABLE blocks ADD COLUMN links TEXT NOT NULL DEFAULT ''"); } catch { /* already present */ }
    try { await run("ALTER TABLE blocks ADD COLUMN frames TEXT NOT NULL DEFAULT ''"); } catch { /* already present */ }
    try { await run("ALTER TABLE rooms ADD COLUMN board TEXT NOT NULL DEFAULT ''"); } catch { /* already present */ }
  })();

  // What the log line for a request may say about who made it. Never the token, never the address itself.
  const seen = new WeakMap<Request, { ip: string; user?: string }>();
  // Cloudflare sets CF-Connecting-IP itself, so a caller can't forge it there. The fallbacks are for other hosts and for running locally.
  const ipOf = (req: Request) => req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local';
  const origin = (req: Request) => (env.PUBLIC_URL || new URL(req.url).origin).replace(/\/+$/, '');
  const assets = opts.assets ?? {};
  const where = (req: Request): Site => ({ origin: origin(req), home: /^https?:\/\//i.test(env.SITE_URL ?? '') ? env.SITE_URL!.replace(/\/+$/, '') : '',
    fonts: '/fonts/allo-variable.woff2' in assets, card: '/og.png' in assets, icon: '/favicon.svg' in assets, app: !!opts.webApp });

  const rateKey = async (req: Request, name: RateName, subject?: string) => `${name}:${(await sha256(subject ?? seen.get(req)?.ip ?? ipOf(req))).slice(0, 24)}`;
  const slow = (wait: number) => new Fail(429, 'Too many tries. Wait a little and try again.', { 'retry-after': String(wait) }, { retryAfter: wait });
  /** Counts one try against a fixed window and refuses once the window is full. Subjects are stored hashed. */
  async function hit(req: Request, name: RateName, subject?: string): Promise<void> {
    const [most, secs] = rates[name];
    if (!most) return;
    const t = Math.floor(clock() / 1000), until = (Math.floor(t / secs) + 1) * secs;
    const row = await one<{ n: number }>(`INSERT INTO rate_limits (key, until, n) VALUES (?, ?, 1)
      ON CONFLICT (key) DO UPDATE SET n = CASE WHEN until = excluded.until THEN n + 1 ELSE 1 END, until = excluded.until RETURNING n`,
      await rateKey(req, name, subject), until);
    if (Math.random() < 0.01) await run('DELETE FROM rate_limits WHERE until < ?', t);
    if ((row?.n ?? 0) > most) throw slow(until - t);
  }
  /**
   * Refuses when a window is already full, without counting. For limits that only count failures: the check has to
   * come before the secret is compared, or a right guess would still get through after the limit and the limit
   * would stop nobody.
   */
  async function shut(req: Request, name: RateName, subject?: string): Promise<void> {
    const [most, secs] = rates[name];
    if (!most) return;
    const t = Math.floor(clock() / 1000), until = (Math.floor(t / secs) + 1) * secs;
    const row = await one<{ n: number }>('SELECT n FROM rate_limits WHERE key = ? AND until = ?', await rateKey(req, name, subject), until);
    if ((row?.n ?? 0) >= most) throw slow(until - t);
  }
  // Are.na for the web app's import: a narrow pass-through, GET only, to its API and picture host (arena.ts).
  const arena = arenaProxy({ need: req => need(req), hit, fetch: (input, init) => (opts.fetch ?? fetch)(input, init), userAgent: 'Ghast (+https://github.com/eoinforker/ghast)' });
  const embed = embedRelay({ need: req => need(req), hit, fetch: (input, init) => (opts.fetch ?? fetch)(input, init), userAgent: 'Ghast (+https://github.com/eoinforker/ghast)' });
  const openArchive = openArchiveProxy({ need: req => need(req), hit, fetch: (input, init) => (opts.fetch ?? fetch)(input, init), userAgent: 'Ghast (+https://github.com/eoinforker/ghast)' });
  const discover = createDiscover({
    db, hit, fetch: (input, init) => (opts.fetch ?? fetch)(input, init),
    userAgent: 'Ghast (+https://github.com/eoinforker/ghast)',
    pexelsKey: env.PEXELS_API_KEY, unsplashKey: env.UNSPLASH_ACCESS_KEY, pixabayKey: env.PIXABAY_API_KEY,
  });
  const forgive = async (name: RateName, subject: string) => run('DELETE FROM rate_limits WHERE key = ?', `${name}:${(await sha256(subject)).slice(0, 24)}`);

  // Sessions last ninety days from when they were last used; the date moves at most once a day.
  async function who(req: Request): Promise<User | null> {
    const token = bearer(req);
    if (!token) return null;
    const hash = await sha256(token), t = clock();
    const row = await one<User & { expires_at: string | null }>('SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?', hash);
    if (!row) return null;
    const expires = row.expires_at ? Date.parse(row.expires_at) : 0;
    if (row.expires_at && expires <= t) { await run('DELETE FROM sessions WHERE token_hash = ?', hash); return null; }
    if (expires < t + (SESSION_DAYS - 1) * DAY) await run('UPDATE sessions SET expires_at = ? WHERE token_hash = ?', iso(t + SESSION_DAYS * DAY), hash);
    const ctx = seen.get(req); if (ctx) ctx.user = row.handle;
    return row;
  }
  const need = async (req: Request) => (await who(req)) ?? fail(401, 'Sign in first.');
  async function session(user: User) {
    const token = secret(), t = clock();
    await db.batch([
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?').bind(user.id, iso(t)),
      db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').bind(await sha256(token), user.id, iso(t), iso(t + SESSION_DAYS * DAY)),
    ]);
    return { token, handle: user.handle, name: user.name, emailVerified: !!user.email_verified_at };
  }
  const verified = (user: User) => { if (mustVerify && !user.email_verified_at) fail(403, 'Confirm your email address before publishing. The link is in the email Ghast sent you.', { needsVerification: true }); };
  const password = (v: unknown) => { const p = clip(v, 200); return p.length >= 8 ? p : fail(400, 'Use a password of at least 8 characters.'); };

  // Email: one-time links, stored hashed like sessions. A new link of a kind replaces the last one.
  async function emailToken(user: User, kind: 'verify' | 'reset', ms: number): Promise<string> {
    const token = secret(), t = clock();
    await db.batch([
      db.prepare('DELETE FROM email_tokens WHERE user_id = ? AND (kind = ? OR expires_at <= ?)').bind(user.id, kind, iso(t)),
      db.prepare('INSERT INTO email_tokens (token_hash, user_id, kind, expires_at, created_at) VALUES (?, ?, ?, ?, ?)').bind(await sha256(token), user.id, kind, iso(t + ms), iso(t)),
    ]);
    return token;
  }
  async function redeem(token: unknown, kind: 'verify' | 'reset'): Promise<User | null> {
    const t = clip(token, 200);
    if (!t) return null;
    const row = await one<User & { token_expires: string }>('SELECT u.*, t.expires_at AS token_expires FROM email_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? AND t.kind = ?', await sha256(t), kind);
    return row && row.token_expires > iso() ? row : null;
  }
  // The words of these emails never include anything the account's maker typed (a name, a bio): an account can be
  // made with someone else's address, and the email would carry a stranger's message to them under Ghast's name.
  async function post(what: string, to: string, subject: string, text: string): Promise<MailState> {
    if (!mail.configured) return 'off';
    try { await mail.send({ to, subject, text }); return 'sent'; }
    catch (e) { log(JSON.stringify({ t: iso(), level: 'error', what, error: e instanceof Error ? e.message : 'mail failed' })); return 'failed'; }
  }
  async function sendVerify(req: Request, user: User): Promise<MailState> {
    if (!mail.configured) return 'off';
    const token = await emailToken(user, 'verify', VERIFY_HOURS * 3_600_000);
    return post('verify', user.email, 'Confirm your email for Ghast',
      `Hello,\n\nSomeone made a Ghast account, @${user.handle}, with this address. Open this link to confirm that the address is yours:\n\n${origin(req)}/verify?token=${token}\n\nIt works for ${VERIFY_HOURS} hours. If you didn’t make a Ghast account, ignore this and nothing happens.\n`);
  }
  async function verifyEmail(token: unknown): Promise<boolean> {
    const user = await redeem(token, 'verify');
    if (!user) return false;
    await db.batch([
      db.prepare('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?').bind(iso(), user.id),
      db.prepare("DELETE FROM email_tokens WHERE user_id = ? AND kind = 'verify'").bind(user.id),
    ]);
    return true;
  }
  async function forgot(req: Request, address: unknown): Promise<void> {
    if (!mail.configured) fail(501, 'This service can’t send email, so it can’t reset a password.', { mail: 'off' });
    await hit(req, 'forgotIP');
    const email = clip(address, 200).trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'That email address doesn’t look right.');
    await hit(req, 'forgotEmail', email);
    const base = origin(req);
    // Looking the account up, storing the link and sending it all happen after the answer where the host allows,
    // so how long the answer takes says nothing about whether the address has an account.
    const work = (async () => {
      const user = await one<User>('SELECT * FROM users WHERE email = ?', email);
      if (!user || user.suspended_at) return;
      const token = await emailToken(user, 'reset', RESET_MINUTES * 60_000);
      await post('reset', user.email, 'Choose a new Ghast password',
        `Hello,\n\nOpen this link to choose a new password for your Ghast account, @${user.handle}:\n\n${base}/reset?token=${token}\n\nIt works once, for ${RESET_MINUTES} minutes. If you didn’t ask for this, ignore it and your password stays as it is.\n`);
    })().catch(e => log(JSON.stringify({ t: iso(), level: 'error', what: 'reset', error: e instanceof Error ? e.message : 'failed' })));
    if (opts.defer) opts.defer(work); else await work;
  }
  /** A new password from an emailed link. Signs the account out everywhere, and counts as proof the address is theirs. */
  async function reset(req: Request, token: unknown, next: unknown): Promise<void> {
    await hit(req, 'resetIP');
    const pass = password(next);
    const user = (await redeem(token, 'reset')) ?? fail(400, 'That link has expired or was already used. Ask for a new one.');
    await db.batch([
      db.prepare('UPDATE users SET pass = ?, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?').bind(await hashPassword(pass), iso(), user.id),
      db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id), db.prepare('DELETE FROM email_tokens WHERE user_id = ?').bind(user.id), memory.revokeAll(user.id, iso()), teams.revokeAll(user.id, iso()),
    ]);
  }

  // The process record: signed with ATTEST_KEY where it is set, or the key this host was handed for development and tests.
  const keyText = env.ATTEST_KEY || opts.devKey || '';
  const signer = keyText ? signerFrom(keyText).catch(e => { log(JSON.stringify({ t: iso(), level: 'error', what: 'attest-key', error: e instanceof Error ? e.message : 'unreadable' })); return null; }) : Promise.resolve(null);
  const attest = createAttest({ db, one, many, fail, json, need: req => need(req), now: clock, log, signer, dev: !env.ATTEST_KEY && !!opts.devKey });
  /** What a synced block is, as the record attests it: its id, its picture's hash and its why. */
  const synced = (r: { id: string; fields: Record<string, unknown> }) => {
    const f = r.fields as any, files = f._files && typeof f._files === 'object' ? f._files : {};
    const file = typeof f.imageFile === 'string' && files[f.imageFile] && HASH.test(files[f.imageFile].hash) ? files[f.imageFile].hash as string : '';
    // A shipped example is nobody's work, and a block kept from someone else is theirs to have attested.
    return f.example === true || (f.via && typeof f.via === 'object') ? null : { block: r.id, file, why: typeof f.rationale === 'string' ? f.rationale : '' };
  };

  const sync = createSync({ db, files: env.FILES, maxBytes: max.archiveBytes, one, many, run, need: req => need(req), hit: (req, name, subject) => hit(req, name, subject), fail, json, read, body, iso: () => iso(), id, sha256, size,
    wrote: (user, records) => attest.note(user, records.flatMap(r => { const c = synced(r); return c ? [c] : []; }), 'sync') });

  const memory = createMemory({ db, one, many, run, need: req => need(req), hit: (req, name, subject) => hit(req, name, subject), fail, json, body, now: clock, id, secret, sha256,
    team: (req, raw) => teams.reader(req, raw) });
  const limitsForTeams = teamLimits(env as unknown as Record<string, unknown>);
  const teams = createTeams({ db, one, many, run, need: req => need(req), hit: (req, name, subject) => hit(req, name, subject), fail, json, body, now: clock, id, secret, sha256, origin, limits: limitsForTeams,
    mail: (to, subject, text) => post('team-invite', to, subject, text), mailOn: mail.configured, pictureType, fetch: opts.fetch ?? fetch,
    part: async (user, hash, n) => { const f = await env.FILES.get(partKey(user, hash, n)); return f ? f.arrayBuffer() : null; } });

  const cursor = (at: string, rid: string) => url64(btoa(`${at}|${rid}`));
  function uncursor(c: string): [string, string] {
    try { const [at, rid] = atob(c.replace(/-/g, '+').replace(/_/g, '/')).split('|'); if (at && rid) return [at, rid]; } catch { /* below */ }
    return fail(400, 'That page marker isn’t valid.');
  }
  /** ?limit and ?cursor. No limit means the default, which is what the app got before pages existed. */
  function pageOf(url: URL, dflt: number, most: number): Page {
    const raw = url.searchParams.get('limit'), n = raw === null ? dflt : Number(raw);
    if (!Number.isInteger(n) || n < 1) fail(400, 'limit must be a whole number above zero.');
    return { limit: Math.min(n, most), cursor: url.searchParams.get('cursor') || undefined };
  }

  /** Rooms, newest change first. Rooms taken down, and those of suspended accounts, only show when own is set. */
  async function roomsOf(conds: string[], values: unknown[], page: Page, own = false, pictures = true): Promise<{ rooms: PublicRoom[]; ids: string[]; next?: string }> {
    const where = [...conds], v = [...values];
    // A room shared by link is in no list and at no public address: only its owner, or its link, finds it.
    if (!own) where.push('r.taken_down_at IS NULL', 'u.suspended_at IS NULL', "r.visibility = 'public'");
    if (page.cursor) { const [at, rid] = uncursor(page.cursor); where.push('(r.updated_at < ? OR (r.updated_at = ? AND r.id < ?))'); v.push(at, at, rid); }
    const rows = await many<any>(`SELECT r.id, r.slug, r.title, r.note, r.updated_at, r.taken_down_at, r.taken_down_reason, r.visibility, r.link, r.what, u.handle, u.name,
      (SELECT COUNT(*) FROM blocks b WHERE b.room_id = r.id) AS count FROM rooms r JOIN users u ON u.id = r.user_id
      WHERE ${where.join(' AND ')} ORDER BY r.updated_at DESC, r.id DESC LIMIT ?`, ...v, page.limit + 1);
    const more = rows.length > page.limit;
    if (more) rows.pop();
    // The first six pictures/videos of every room in one query per ninety rooms (D1 binds a hundred values at most).
    const covers = new Map<string, string[]>();
    const coverTypes = new Map<string, Record<string, string>>();
    for (const part of pictures ? chunks(rows.map(r => r.id as string), 90) : []) {
      for (const c of await many<{ room_id: string; file: string; file_type: string | null }>(`SELECT room_id, file, file_type FROM (SELECT b.room_id, b.file, f.type AS file_type, b.pos, ROW_NUMBER() OVER (PARTITION BY b.room_id ORDER BY b.pos) AS k
        FROM blocks b LEFT JOIN files f ON f.hash = b.file WHERE b.room_id IN (${marks(part.length)}) AND b.file != '') WHERE k <= 6 ORDER BY room_id, pos`, ...part)) {
        covers.set(c.room_id, [...(covers.get(c.room_id) ?? []), c.file]);
        if (c.file_type?.startsWith('video/')) {
          const map = coverTypes.get(c.room_id) ?? {};
          map[c.file] = c.file_type;
          coverTypes.set(c.room_id, map);
        }
      }
    }
    const last = rows[rows.length - 1];
    return {
      rooms: rows.map(r => ({ handle: r.handle, name: r.name, slug: r.slug, title: r.title, note: r.note, updatedAt: r.updated_at, count: r.count, covers: covers.get(r.id) ?? [],
        ...(coverTypes.get(r.id) ? { coverTypes: coverTypes.get(r.id) } : {}),
        ...(r.what === 'project' || r.what === 'standards' ? { what: r.what as 'project' | 'standards' } : {}),
        ...(own && r.visibility === 'link' ? { visibility: 'link' as const, linkPath: `/s/${r.link}` } : {}),
        ...(r.taken_down_at ? { takenDown: { at: r.taken_down_at, reason: r.taken_down_reason } } : {}) })),
      ids: rows.map(r => r.id), next: more ? cursor(last.updated_at, last.id) : undefined,
    };
  }
  const explore = (page: Page) => roomsOf(['EXISTS (SELECT 1 FROM blocks b WHERE b.room_id = r.id)', "r.slug != 'inbox'"], [], page);
  async function profile(handle: string, viewer: User | null, page: Page, own = false): Promise<Profile | null> {
    const u = await one<User>('SELECT * FROM users WHERE handle = ?', handle);
    if (!u || (u.suspended_at && !own)) return null;
    const n = (await one<{ followers: number; following: number; rooms: number }>(`SELECT (SELECT COUNT(*) FROM follows WHERE followee = ?) AS followers, (SELECT COUNT(*) FROM follows WHERE follower = ?) AS following,
      (SELECT COUNT(*) FROM rooms WHERE user_id = ? AND (? OR (taken_down_at IS NULL AND visibility = 'public'))) AS rooms`, u.id, u.id, u.id, own ? 1 : 0))!;
    const followed = viewer ? !!(await one('SELECT 1 AS x FROM follows WHERE follower = ? AND followee = ?', viewer.id, u.id)) : undefined;
    const list = await roomsOf(['r.user_id = ?'], [u.id], page, own);
    // What anyone could count from the public rooms themselves. A block in two rooms is one block.
    const open = (await one<{ blocks: number; whys: number }>(`SELECT COUNT(DISTINCT b.id) AS blocks, COUNT(DISTINCT CASE WHEN b.why != '' THEN b.id END) AS whys FROM blocks b JOIN rooms r ON r.id = b.room_id
      WHERE r.user_id = ? AND r.visibility = 'public' AND r.taken_down_at IS NULL`, u.id))!;
    const facts = cleanFacts(parsed(u.facts ?? '')), keepsakes = cleanKeepsakes(parsed(u.keepsakes ?? ''));
    const rawLinks = u.links ? parsed(u.links) : null;
    const links = Array.isArray(rawLinks) ? rawLinks.map(x => webLink(x)).filter(Boolean).slice(0, 5) : [];
    const rawPinned = u.pinned ? parsed(u.pinned) : null;
    const pinned = Array.isArray(rawPinned) ? rawPinned.map(x => clip(x, 60)).filter(Boolean).slice(0, 8) : [];
    const font: ProfileFont | undefined = u.font ? normalizeProfileFont(u.font) : undefined;
    const picture = typeof u.picture === 'string' && HASH.test(u.picture) ? u.picture : undefined;
    const banner = typeof u.banner === 'string' && HASH.test(u.banner) ? u.banner : undefined;
    return { handle: u.handle, name: u.name, bio: u.bio, place: u.place ?? '', link: u.link ?? '', ...(links.length ? { links } : {}), ...(pinned.length ? { pinned } : {}), joined: u.created_at, ...(own ? { followers: n.followers, following: n.following } : {}), followed, rooms: list.rooms, roomCount: n.rooms, next: list.next,
      open: { blocks: open.blocks ?? 0, whys: open.whys ?? 0 }, ...(facts ? { facts } : {}), ...(keepsakes ? { keepsakes } : {}), ...(u.site_mode ? { siteMode: true } : {}), ...(font ? { font } : {}), ...(picture ? { picture } : {}), ...(banner ? { banner } : {}), work: u.suspended_at ? [] : await workOf(u.handle) };
  }
  /** What someone kept from other people, as far as it is public: the blocks in their public rooms that came from someone else. Each once, the newest room first. */
  async function keptBy(handle: string): Promise<KeptBlock[] | null> {
    const u = await one<User>('SELECT * FROM users WHERE handle = ?', handle);
    if (!u || u.suspended_at) return null;
    const rows = await many<any>(`SELECT b.*, f.type AS file_type, r.slug AS room_slug, r.title AS room_title FROM blocks b LEFT JOIN files f ON f.hash = b.file JOIN rooms r ON r.id = b.room_id
      WHERE r.user_id = ? AND r.visibility = 'public' AND r.taken_down_at IS NULL AND b.via_handle != '' ORDER BY r.updated_at DESC, b.pos LIMIT 240`, u.id);
    const once = new Set<string>(), out: KeptBlock[] = [];
    for (const b of rows) { const key = `${b.via_handle}/${b.via_id}`; if (once.has(key) || out.length >= 60) continue; once.add(key); out.push({ ...blockOf(b), slug: b.room_slug, room: b.room_title }); }
    return out;
  }
  /** Everything public a person tends in their garden, deduplicated by block id and ordered non-chronologically by title. */
  async function gardenOf(handle: string): Promise<GardenBlock[] | null> {
    const u = await one<User>('SELECT * FROM users WHERE handle = ?', handle);
    if (!u || u.suspended_at) return null;
    const rows = await many<any>(`SELECT b.*, f.type AS file_type, r.slug AS room_slug, r.title AS room_title FROM blocks b LEFT JOIN files f ON f.hash = b.file JOIN rooms r ON r.id = b.room_id
      WHERE r.user_id = ? AND r.visibility = 'public' AND r.taken_down_at IS NULL ORDER BY b.title COLLATE NOCASE ASC, b.pos ASC LIMIT 500`, u.id);
    const once = new Set<string>(), out: GardenBlock[] = [];
    for (const b of rows) { if (once.has(b.id) || out.length >= 240) continue; once.add(b.id); out.push({ ...blockOf(b), slug: b.room_slug, room: b.room_title }); }
    return out;
  }
  /**
   * Says, once, to the first owner of each block in this room that someone connected it. Only for a public room, only
   * for a block that really is in a public room of the person named, and never to the person themselves. The title is
   * the owner's own; the words are the connector's, if they wrote any. Publishing the room again says nothing twice.
   */
  async function noteConnections(by: User, roomID: string, list: any[], at: string): Promise<void> {
    const mineToo = by.handle.toLowerCase(), wanted = new Map<string, any[]>();
    for (const k of list) {
      const h = clip(k.via?.handle, 40).toLowerCase(), vid = clip(k.via?.id, 80), bid = clip(k.id, 80);
      if (!h || !vid || !bid || h === mineToo || !HANDLE.test(h)) continue;
      wanted.set(h, [...(wanted.get(h) ?? []), { bid, vid, words: clip(k.said, 280).replace(/\s+/g, ' ').trim() }]);
    }
    const stmts: Stmt[] = [];
    for (const [h, blocks] of [...wanted].slice(0, 20)) {
      const owner = await one<{ id: string }>('SELECT id FROM users WHERE handle = ? AND suspended_at IS NULL', h);
      if (!owner) continue;
      const part = blocks.slice(0, 60), real = new Map<string, string>();
      for (const b of await many<{ id: string; title: string }>(`SELECT b.id, b.title FROM blocks b JOIN rooms r ON r.id = b.room_id WHERE r.user_id = ? AND r.visibility = 'public' AND r.taken_down_at IS NULL AND b.id IN (${marks(part.length)})`, owner.id, ...part.map(b => b.vid))) real.set(b.id, b.title);
      for (const b of part) if (real.has(b.vid)) stmts.push(db.prepare('INSERT OR IGNORE INTO connections (user_id, room_id, block_id, by_user, via_id, title, words, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(owner.id, roomID, b.bid, by.id, b.vid, real.get(b.vid), b.words, at));
    }
    if (stmts.length) await db.batch(stmts.slice(0, 90));
  }
  /** What is waiting to be said to someone, oldest first, a few at a time: connections not yet shown, from rooms that are still public. */
  async function connectionsFor(user: User): Promise<{ connections: ConnectionNote[]; until: string }> {
    const rows = await many<any>(`SELECT c.block_id, c.title, c.words, c.created_at, r.slug, r.title AS room_title, u.handle, u.name FROM connections c JOIN rooms r ON r.id = c.room_id JOIN users u ON u.id = c.by_user
      WHERE c.user_id = ? AND c.seen_at IS NULL AND r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL ORDER BY c.created_at, c.room_id, c.block_id LIMIT 12`, user.id);
    return { connections: rows.map(c => ({ handle: c.handle, name: c.name, slug: c.slug, room: c.room_title, block: c.block_id, title: c.title, words: c.words, at: c.created_at })), until: rows.length ? rows[rows.length - 1].created_at : '' };
  }
  /** A room and its id + blocks: all of them, or with a page, that many after the cursor. */
  async function roomWithId(handle: string, slug: string, page?: Page): Promise<{ room: PublicRoom; rid: string } | null> {
    const { rooms: [r], ids: [rid] } = await roomsOf(['u.handle = ?', 'r.slug = ?'], [handle, slug], { limit: 1 });
    return r ? { room: await withBlocks(r, rid, page), rid } : null;
  }
  /** The notes on a room, newest first, with who said them. */
  async function critiquesFor(rid: string): Promise<Critique[]> {
    return many<Critique>('SELECT c.id, c.body, c.at, u.handle, u.name FROM critiques c JOIN users u ON u.id = c.user_id WHERE c.room_id = ? ORDER BY c.at DESC LIMIT 60', rid);
  }
  /** A room and its blocks: all of them, or with a page, that many after the cursor. */
  async function room(handle: string, slug: string, page?: Page): Promise<PublicRoom | null> {
    const found = await roomWithId(handle, slug, page);
    return found ? found.room : null;
  }
  /** A standards room's document, as this service cleaned and kept it, or null. */
  async function standardsOf(rid: string): Promise<Standards | null> {
    const row = await one<{ standards: string }>("SELECT standards FROM rooms WHERE id = ? AND what = 'standards'", rid);
    return row?.standards ? cleanStandards(parsed(row.standards)) : null;
  }
  async function standardsByAddress(handle: string, slug: string): Promise<Standards | null> {
    const row = await one<{ standards: string }>("SELECT r.standards FROM rooms r JOIN users u ON u.id = r.user_id WHERE u.handle = ? AND r.slug = ? AND r.what = 'standards' AND r.visibility = 'public' AND r.taken_down_at IS NULL", handle, slug);
    return row?.standards ? cleanStandards(parsed(row.standards)) : null;
  }
  /** A room by the link it was shared with. The link is the whole of the permission: it finds nothing once the room is private, public, or taken down. */
  async function roomByLink(token: string): Promise<{ room: PublicRoom; rid: string } | null> {
    if (!LINK.test(token)) return null;
    const { rooms: [r], ids: [rid] } = await roomsOf(['r.link = ?', "r.visibility = 'link'", 'r.taken_down_at IS NULL', 'u.suspended_at IS NULL'], [token], { limit: 1 }, true);
    return r ? { room: await withBlocks(r, rid), rid } : null;
  }
  const blockGarden = (b: any): Pick<PublicBlock, 'stage' | 'links' | 'frames' | 'mediaType'> => {
    const stage = validStage(b.stage) ? b.stage : undefined;
    const links = typeof b.links === 'string' && b.links ? cleanLinks(parsed(b.links)) : [];
    const rawFrames = typeof b.frames === 'string' && b.frames ? parsed<unknown[]>(b.frames) : undefined;
    const frames = Array.isArray(rawFrames) ? rawFrames.filter((h): h is string => typeof h === 'string' && HASH.test(h)).slice(0, 12) : [];
    const mediaType = typeof b.file_type === 'string' && b.file_type ? b.file_type : undefined;
    return { ...(stage ? { stage } : {}), ...(links.length ? { links } : {}), ...(frames.length > 1 ? { frames } : {}), ...(mediaType ? { mediaType } : {}) };
  };
  async function withBlocks(r: PublicRoom, rid: string, page?: Page): Promise<PublicRoom> {
    const handle = r.handle;
    const after = page?.cursor === undefined ? -1 : Number(page.cursor), limit = page?.limit ?? LIMITS.blocks;
    if (!Number.isInteger(after)) fail(400, 'That page marker isn’t valid.');
    await ensureGardenCols();
    const rows = await many<any>(`SELECT b.*, f.type AS file_type, (SELECT COUNT(*) FROM blocks c JOIN rooms cr ON cr.id = c.room_id WHERE c.via_id = b.id AND c.via_handle = ? COLLATE NOCASE AND cr.visibility = 'public') AS connections FROM blocks b LEFT JOIN files f ON f.hash = b.file WHERE b.room_id = ? AND b.pos > ? ORDER BY b.pos LIMIT ?`, handle, rid, after, limit + 1);
    const more = rows.length > limit;
    if (more) rows.pop();
    r.blocks = rows.map(b => ({ id: b.id, title: b.title, why: b.why, kind: b.kind, body: b.body, link: b.link, project: b.project, madeAt: b.made_at, file: b.file, w: b.w ?? undefined, h: b.h ?? undefined,
      via: b.via_handle ? { handle: b.via_handle, slug: b.via_slug, id: b.via_id } : undefined, connections: b.connections, ...blockGarden(b),
      ...(b.added_by ? { addedBy: b.added_by } : {}), ...(b.added_at ? { addedAt: b.added_at } : {}) }));
    if (r.what === 'project') {
      await ensureGardenCols();
      const bRow = await one<{ board: string }>('SELECT board FROM rooms WHERE id = ?', rid);
      const canvas = bRow?.board ? cleanCanvas(parsed(bRow.board)) : undefined;
      if (canvas?.items.length) r.board = canvas;
    }
    if (more) r.next = String(rows[rows.length - 1].pos);
    return r;
  }

  const keyOf = async () => { const k = await attest.signer; return k ? { id: k.id, key: k.publicKey, dev: !env.ATTEST_KEY } : null; };
  /**
   * A public project's process, when its owner chose to show it: the trail, the directions, and for each block the
   * earliest line of its owner's log that names its picture and why (and its picture alone, when that came first).
   * A block kept from someone else carries no mark here.
   */
  async function processOf(handle: string, slug: string): Promise<Process | null> {
    const { rooms: [r], ids: [rid] } = await roomsOf(['u.handle = ?', 'r.slug = ?', 'r.work = 1', "r.what = 'project'"], [handle, slug], { limit: 1 });
    if (!r) return null;
    const meta = await one<{ user_id: string; process: string }>('SELECT user_id, process FROM rooms WHERE id = ?', rid);
    const rows = await many<any>('SELECT * FROM blocks WHERE room_id = ? ORDER BY pos', rid);
    const blocks: ProcessBlock[] = rows.map(b => ({ id: b.id, title: b.title, why: b.why, body: b.body, madeAt: b.made_at, file: HASH.test(b.file) ? b.file : '', w: b.w ?? undefined, h: b.h ?? undefined, p: cleanBlockProcess(parsed(b.process)) ?? { kind: 'capture' } }));
    const trail = trailOf(blocks, cleanProjectProcess(parsed(meta!.process)));
    const own = rows.filter(b => !b.via_handle), seen = await attest.earliest(meta!.user_id, own.flatMap(b => [b.content, b.picture]));
    const marks: ProcessMarks = {};
    for (const b of own) {
      const why = whyText(b.why) ? seen.get(b.content) : undefined, pic = b.file ? seen.get(b.picture) : undefined;
      if (why || pic) marks[b.id] = { ...(why ? { why } : {}), ...(pic && (!why || pic.at < why.at) ? { picture: pic } : {}) };
    }
    return { room: r, trail, marks, key: await keyOf() };
  }
  /** The projects someone shows under Work, newest change first. */
  async function workOf(handle: string): Promise<WorkItem[]> {
    const rows = await many<{ slug: string }>("SELECT r.slug FROM rooms r JOIN users u ON u.id = r.user_id WHERE u.handle = ? AND r.work = 1 AND r.what = 'project' AND r.visibility = 'public' AND r.taken_down_at IS NULL ORDER BY r.updated_at DESC LIMIT 24", handle);
    const out: WorkItem[] = [];
    for (const { slug } of rows) { const p = await processOf(handle, slug); if (p) out.push(workItem(p)); }
    return out;
  }
  /**
   * One line of a log, for anyone: only when its picture and why are on a page its account made public with its
   * process. Any other line, of any account, is not there as far as anyone else may know.
   */
  async function receiptView(hash: string): Promise<Omit<VerifyView, 'checks' | 'ok'> | null> {
    const row = await attest.byHash(hash);
    if (!row) return null;
    const b = await one<any>(`SELECT b.id, b.file, b.why, b.title, b.content, r.slug, r.title AS room_title, u.handle, u.name FROM blocks b JOIN rooms r ON r.id = b.room_id JOIN users u ON u.id = r.user_id
      WHERE r.user_id = ? AND r.work = 1 AND r.what = 'project' AND r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL AND b.via_handle = '' AND (b.content = ? OR b.picture = ?) LIMIT 1`, row.user_id, row.content, row.content);
    if (!b) return null;
    return { receipt: receiptOfRow(row), content: { block: b.id, file: HASH.test(b.file) ? b.file : '', why: b.content === row.content ? b.why : '' }, page: { handle: b.handle, slug: b.slug, title: b.room_title, name: b.name, blockTitle: b.title } };
  }
  async function checked(v: Omit<VerifyView, 'checks' | 'ok'>): Promise<VerifyView> {
    const k = await keyOf(), res = k ? await verifyReceipt(v.receipt, k.key, v.content) : { ok: false, checks: [{ name: 'key', ok: false, says: 'This service has no key to check it with.' }] };
    return { ...v, ...res };
  }

  const ref = (b: any): BlockRef & { mediaType?: string } => ({ id: b.id, title: b.title, kind: b.kind, body: b.body, file: b.file, w: b.w ?? undefined, h: b.h ?? undefined, ...(typeof b.file_type === 'string' && b.file_type ? { mediaType: b.file_type } : {}) });
  const blockOf = (b: any): PublicBlock => ({ id: b.id, title: b.title, why: b.why, kind: b.kind, body: b.body, link: b.link, project: b.project, madeAt: b.made_at, file: b.file, w: b.w ?? undefined, h: b.h ?? undefined,
    via: b.via_handle ? { handle: b.via_handle, slug: b.via_slug, id: b.via_id } : undefined, ...blockGarden(b),
    ...(b.added_by ? { addedBy: b.added_by } : {}), ...(b.added_at ? { addedAt: b.added_at } : {}) });
  /** One block of a public room, with its room id, neighbours, and public rooms it was connected to. */
  async function blockViewWithRoomId(handle: string, slug: string, bid: string): Promise<{ view: BlockView; rid: string } | null> {
    const { rooms: [r], ids: [rid] } = await roomsOf(['u.handle = ?', 'r.slug = ?'], [handle, slug], { limit: 1 });
    const b = r && await one<any>('SELECT b.*, f.type AS file_type FROM blocks b LEFT JOIN files f ON f.hash = b.file WHERE b.room_id = ? AND b.id = ?', rid, bid);
    if (!b) return null;
    const [prev, next, before, rooms, peers] = await Promise.all([
      one<any>('SELECT b.*, f.type AS file_type FROM blocks b LEFT JOIN files f ON f.hash = b.file WHERE b.room_id = ? AND b.pos < ? ORDER BY b.pos DESC LIMIT 1', rid, b.pos),
      one<any>('SELECT b.*, f.type AS file_type FROM blocks b LEFT JOIN files f ON f.hash = b.file WHERE b.room_id = ? AND b.pos > ? ORDER BY b.pos LIMIT 1', rid, b.pos),
      one<{ n: number }>('SELECT COUNT(*) AS n FROM blocks WHERE room_id = ? AND pos < ?', rid, b.pos),
      many<any>(`SELECT c.id, r.slug, r.title, u.handle, u.name FROM blocks c JOIN rooms r ON r.id = c.room_id JOIN users u ON u.id = r.user_id
        WHERE c.via_id = ? AND c.via_handle = ? COLLATE NOCASE AND r.taken_down_at IS NULL AND r.visibility = 'public' AND u.suspended_at IS NULL ORDER BY r.updated_at DESC LIMIT 24`, b.id, handle),
      many<any>(`SELECT b.*, r.slug AS room_slug, r.title AS room_title FROM blocks b JOIN rooms r ON r.id = b.room_id JOIN users u ON u.id = r.user_id
        WHERE u.handle = ? AND r.visibility = 'public' AND r.taken_down_at IS NULL AND u.suspended_at IS NULL ORDER BY r.updated_at DESC, b.pos ASC LIMIT 500`, handle),
    ]);
    const block = { ...blockOf(b), connections: rooms.length };
    // Resolve intra-garden mentions (explicit links + [[Title]]/[[id]]) and backlinks across this owner's public blocks.
    const unique = new Map<string, { row: any; ref: GardenRef; links: string[] }>();
    for (const p of peers) {
      if (unique.has(p.id)) continue;
      const g = blockGarden(p);
      unique.set(p.id, { row: p, ref: { id: p.id, title: p.title, slug: p.room_slug, room: p.room_title, kind: p.kind, ...(g.stage ? { stage: g.stage } : {}) }, links: g.links ?? [] });
    }
    const allPeers = [...unique.values()];
    const resolvePeer = (label: string): GardenRef | null => {
      const k = normTitle(label);
      if (!k) return null;
      const byId = allPeers.find(x => x.ref.id !== b.id && x.ref.id.toLowerCase() === k);
      if (byId) return byId.ref;
      return allPeers.find(x => x.ref.id !== b.id && normTitle(x.ref.title) === k)?.ref ?? null;
    };
    const seenM = new Set<string>(), mentions: GardenRef[] = [];
    for (const tid of block.links ?? []) {
      if (tid === b.id || seenM.has(tid)) continue;
      const hit = unique.get(tid);
      if (hit) { seenM.add(hit.ref.id); mentions.push(hit.ref); }
    }
    for (const label of extractPublicMentions(`${b.body ?? ''}\n${b.why ?? ''}`)) {
      const hit = resolvePeer(label);
      if (hit && !seenM.has(hit.id)) { seenM.add(hit.id); mentions.push(hit); }
    }
    const selfIdKey = b.id.toLowerCase(), selfTitleKey = normTitle(b.title ?? '');
    const backlinks: GardenRef[] = [];
    for (const peer of allPeers) {
      if (peer.ref.id === b.id) continue;
      if (peer.links.includes(b.id)) { backlinks.push(peer.ref); continue; }
      const cited = extractPublicMentions(`${peer.row.body ?? ''}\n${peer.row.why ?? ''}`);
      if (cited.some(m => { const k = normTitle(m); return k === selfIdKey || (!!selfTitleKey && k === selfTitleKey); })) backlinks.push(peer.ref);
    }
    return {
      rid,
      view: { room: r, block, index: before!.n + 1, total: r.count, prev: prev ? ref(prev) : undefined, next: next ? ref(next) : undefined, rooms,
        ...(mentions.length ? { mentions } : {}), ...(backlinks.length ? { backlinks } : {}) },
    };
  }
  /** One block of a public room, with its neighbours and everyone else's public rooms it was connected to. */
  async function blockView(handle: string, slug: string, bid: string): Promise<BlockView | null> {
    const found = await blockViewWithRoomId(handle, slug, bid);
    return found ? found.view : null;
  }
  /**
   * The newest blocks of one room, or of all of a person's public rooms. Newest by when the thing was made, which is
   * the only date a block has; a block appears once per person, in the room changed most recently.
   */
  async function feedOf(handle: string, slug?: string): Promise<Feed | null> {
    const u = await one<User>('SELECT * FROM users WHERE handle = ?', handle);
    if (!u || u.suspended_at) return null;
    const r = slug === undefined ? null : await one<any>("SELECT id, slug, title, note FROM rooms WHERE user_id = ? AND slug = ? AND taken_down_at IS NULL AND visibility = 'public'", u.id, slug);
    if (slug !== undefined && !r) return null;
    const rows = await many<any>(`SELECT b.*, r.slug AS room_slug, r.title AS room_title, f.type AS file_type, f.size AS file_size FROM blocks b JOIN rooms r ON r.id = b.room_id LEFT JOIN files f ON f.hash = b.file AND b.file != ''
      WHERE ${r ? 'r.id = ?' : 'r.user_id = ?'} AND r.taken_down_at IS NULL AND r.visibility = 'public' ORDER BY b.made_at DESC, r.updated_at DESC, b.pos LIMIT ?`, r ? r.id : u.id, FEED_ITEMS * 2);
    const once = new Set<string>(), items: FeedItem[] = [];
    for (const b of rows) {
      if (once.has(b.id) || items.length >= FEED_ITEMS) continue;
      once.add(b.id);
      items.push({ ...blockOf(b), slug: b.room_slug, room: b.room_title, type: b.file_type ?? undefined, size: b.file_size ?? undefined });
    }
    const path = `/${encodeURIComponent(u.handle)}${r ? `/${encodeURIComponent(r.slug)}` : ''}`;
    return r ? { title: `${r.title} · ${u.name}`, desc: r.note || `A room kept by ${u.name} with Ghast.`, path, base: `${path}/feed`, author: { name: u.name, handle: u.handle }, items }
      : { title: `${u.name} on Ghast`, desc: u.bio || `What ${u.name} has made public with Ghast.`, path, base: `${path}/feed`, author: { name: u.name, handle: u.handle }, items };
  }
  /** Whether something used to be public at /handle or /handle/slug: a room unpublished or taken down, an account suspended. */
  async function wasHere(handle: string, slug?: string): Promise<boolean> {
    const u = await one<{ id: string; suspended_at: string | null }>('SELECT id, suspended_at FROM users WHERE handle = ?', handle);
    if (u?.suspended_at) return true;
    if (slug === undefined || !SLUG.test(slug)) return false;
    if (u && await one('SELECT 1 AS x FROM rooms WHERE user_id = ? AND slug = ? AND taken_down_at IS NOT NULL', u.id, slug)) return true;
    return !!(await one('SELECT 1 AS x FROM gone WHERE handle = ? AND slug = ?', handle, slug));
  }

  async function filesByHash(hashes: string[]): Promise<Map<string, { size: number; blocked_at: string | null }>> {
    const found = new Map<string, { size: number; blocked_at: string | null }>();
    for (const part of chunks(hashes, 90)) for (const f of await many<{ hash: string; size: number; blocked_at: string | null }>(`SELECT hash, size, blocked_at FROM files WHERE hash IN (${marks(part.length)})`, ...part)) found.set(f.hash, f);
    return found;
  }
  const collab = createCollab({
    db, one, many, run, need: req => need(req), who: req => who(req), verified: u => verified(u as User), hit, fail, json, body, clock, iso, id, secret, sha256, origin,
    max: { roomBytes: max.roomBytes }, ensureSiteModeCol, ensureGardenCols,
    noteConnections: (by, roomID, list, at) => noteConnections(by as User, roomID, list, at),
    blockGarden, filesByHash,
  });
  const provenance = createProvenance({ db, one, many, hit, fail, json });
  const usedBytes = async (userID: string) => (await one<{ n: number }>('SELECT COALESCE(SUM(size), 0) AS n FROM files WHERE user_id = ? AND blocked_at IS NULL', userID))!.n;
  /**
   * Deletes pictures no room uses any more: this account's, and those left by deleted accounts. A few at a time,
   * because a Worker may only make so many calls per request. Fresh uploads are left alone: the app sends a room's
   * pictures first and the room after, and they belong to no room in between.
   */
  async function sweep(userID: string, olderThan = 3_600_000, most = 40): Promise<number> {
    if (!env.FILES.delete) return 0;
    await ensureSiteModeCol();
    const rows = await many<{ hash: string }>(`SELECT hash FROM files WHERE (user_id = ? OR user_id = '') AND blocked_at IS NULL AND created_at <= ?
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.file = files.hash)
      AND NOT EXISTS (SELECT 1 FROM users u WHERE u.picture = files.hash OR u.banner = files.hash) LIMIT ?`, userID, iso(clock() - olderThan), most);
    const gone = (await Promise.allSettled(rows.map(r => env.FILES.delete!(r.hash)))).flatMap((r, i) => r.status === 'fulfilled' ? [rows[i].hash] : []);
    for (const part of chunks(gone, 90)) await run(`DELETE FROM files WHERE hash IN (${marks(part.length)})`, ...part);
    return gone.length;
  }

  /** Stores a strictly validated raster profile image (avatar or banner) in FILES by its SHA-256 hash so public pages keep strict img-src 'self'. */
  async function storeProfileImage(user: User, raw: unknown, kind: 'picture' | 'banner'): Promise<string> {
    if (raw === '' || raw === null) return '';
    if (typeof raw === 'string' && HASH.test(raw)) {
      const f = await one<{ blocked_at: string | null }>('SELECT blocked_at FROM files WHERE hash = ?', raw);
      return f && !f.blocked_at ? raw : '';
    }
    const valid = kind === 'picture' ? validProfilePicture(raw) : validProfileBanner(raw);
    if (!valid) return '';
    let bytes: Uint8Array;
    try { bytes = unb64((raw as string).slice((raw as string).indexOf(',') + 1)); } catch { return ''; }
    const type = pictureType(bytes);
    if (!type || (type !== 'image/jpeg' && type !== 'image/png' && type !== 'image/webp')) return '';
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const h = await sha256(buf);
    const existing = await one<{ blocked_at: string | null }>('SELECT blocked_at FROM files WHERE hash = ?', h);
    if (existing?.blocked_at) return '';
    if (!existing) {
      await env.FILES.put(h, buf, { httpMetadata: { contentType: type } });
      await run('INSERT OR IGNORE INTO files (hash, user_id, type, size, created_at) VALUES (?, ?, ?, ?, ?)', h, user.id, type, buf.byteLength, iso());
    }
    return h;
  }

  const notifyReport = (req: Request, info: { id: string; handle: string; slug: string; reason: string; details: string; reporter: string; at: string }) => {
    const base = where(req).origin, target = `${base}/${info.handle}/${info.slug}`, triage = `${base}/admin`;
    const summary = `[Ghast report] ${info.reason}: ${target}${info.details ? ` — ${info.details.slice(0, 240)}` : ''} (triage: ${triage})`;
    const tasks: Promise<unknown>[] = [];
    if (env.REPORT_EMAIL && mail.configured) {
      tasks.push(mail.send({
        to: env.REPORT_EMAIL,
        subject: `Ghast report (${info.reason}): @${info.handle}/${info.slug}`,
        text: `A public page was reported on Ghast.\n\nPage: ${target}\nReason: ${info.reason}\nDetails: ${info.details || '(none)'}\nReporter: ${info.reporter || 'anonymous'}\nTime: ${info.at}\n\nReview and act: ${triage}\n`,
      }).catch(e => log(JSON.stringify({ t: iso(), level: 'error', what: 'report_mail', error: String(e) }))));
    }
    if (env.REPORT_WEBHOOK && /^https?:\/\//i.test(env.REPORT_WEBHOOK)) {
      tasks.push(fetcher(env.REPORT_WEBHOOK, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: summary, content: summary, report: { ...info, url: target, triage } }),
      }).catch(e => log(JSON.stringify({ t: iso(), level: 'error', what: 'report_webhook', error: String(e) }))));
    }
    if (tasks.length) {
      const work = Promise.allSettled(tasks);
      if (opts.defer) opts.defer(work);
    }
  };

  async function report(req: Request, p: any, reporter: User | null): Promise<string> {
    await hit(req, 'reportIP');
    const handle = clip(p.handle, 40).toLowerCase(), slug = clip(p.slug, 60), reason = clip(p.reason, 30);
    if (!(REPORT_REASONS as readonly string[]).includes(reason)) fail(400, `Say why: ${REPORT_REASONS.join(', ')}.`);
    // A room shared by link is reported by its link; whoever reads the report sees its real address.
    const linked = typeof p.link === 'string' ? await roomByLink(p.link) : null;
    const rid = linked ? linked.rid : (await roomsOf(['u.handle = ?', 'r.slug = ?'], [handle, slug], { limit: 1 })).ids[0];
    if (!rid) fail(404, 'That room isn’t public.');
    const rep = id(), at = iso(), details = clip(p.details, 2000), h = linked ? linked.room.handle : handle, sl = linked ? linked.room.slug : slug;
    await run('INSERT INTO reports (id, room_id, handle, slug, block, reason, details, reporter, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', rep, rid, h, sl, clip(p.block, 80), reason, details, reporter?.handle ?? '', at);
    notifyReport(req, { id: rep, handle: h, slug: sl, reason, details, reporter: reporter?.handle ?? '', at });
    return linked ? 'sent' : rep;
  }

  /** Extracts an admin secret from Authorization: Bearer <secret> or HTTP Basic Auth (password = secret). */
  function adminAuthSecret(req: Request): string {
    const b = bearer(req);
    if (b) return b;
    const basic = /^Basic (.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
    if (!basic) return '';
    try { const dec = atob(basic); const i = dec.indexOf(':'); return i >= 0 ? dec.slice(i + 1) : dec; } catch { return ''; }
  }

  async function requireAdmin(req: Request, challenge = false): Promise<void> {
    if (!env.ADMIN_SECRET) fail(404, 'There is nothing at that address.');
    await shut(req, 'adminIP');
    if ((await sha256(adminAuthSecret(req))) !== (await sha256(env.ADMIN_SECRET!))) {
      await hit(req, 'adminIP');
      throw new Fail(401, 'That isn’t the admin secret.', challenge ? { 'www-authenticate': 'Basic realm="Ghast Admin", charset="UTF-8"' } : {});
    }
    seen.get(req)!.user = 'admin';
  }

  const escH = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

  async function adminScreen(req: Request, url: URL): Promise<Response> {
    await requireAdmin(req, true);
    let notice = '';
    if (req.method === 'POST') {
      const f = Object.fromEntries(new URLSearchParams(await text(req)));
      const action = f.action ?? '';
      if (action === 'dismiss' && f.id) {
        await run("UPDATE reports SET status = 'dismissed' WHERE id = ?", f.id);
        notice = 'Report dismissed.';
      } else if ((action === 'takedown' || action === 'takedown_files') && f.handle && f.slug) {
        const r = await one<{ id: string }>('SELECT r.id FROM rooms r JOIN users u ON u.id = r.user_id WHERE u.handle = ? AND r.slug = ?', f.handle, f.slug);
        if (r) {
          const at = iso();
          await db.batch([
            db.prepare('UPDATE rooms SET taken_down_at = ?, taken_down_reason = ? WHERE id = ?').bind(at, clip(f.reason || 'Removed by moderation', 300), r.id),
            db.prepare("UPDATE reports SET status = 'actioned' WHERE room_id = ? AND status = 'open'").bind(r.id),
          ]);
          if (action === 'takedown_files') {
            const hashes = (await many<{ file: string }>("SELECT DISTINCT file FROM blocks WHERE room_id = ? AND file != ''", r.id)).map(x => x.file);
            for (const part of chunks(hashes, 90)) await run(`UPDATE files SET blocked_at = COALESCE(blocked_at, ?) WHERE hash IN (${marks(part.length)})`, at, ...part);
            if (env.FILES.delete) await Promise.allSettled(hashes.map(h => env.FILES.delete!(h)));
          }
          notice = `Took down @${f.handle}/${f.slug}${action === 'takedown_files' ? ' and blocked its files' : ''}.`;
        }
      } else if (action === 'suspend' && f.handle) {
        const u = await one<User>('SELECT * FROM users WHERE handle = ?', f.handle);
        if (u) {
          await db.batch([db.prepare('UPDATE users SET suspended_at = ?, suspended_reason = ? WHERE id = ?').bind(iso(), clip(f.reason || 'Suspended by moderation', 300), u.id), db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id)]);
          if (f.id) await run("UPDATE reports SET status = 'actioned' WHERE id = ?", f.id);
          notice = `Suspended @${u.handle}.`;
        }
      } else if (action === 'sweep') {
        const d = await sweep('', 0), af = await sync.sweep(40);
        notice = `Swept ${d} public files and ${af} private archive chunks.`;
      }
    }
    const status = ['open', 'dismissed', 'actioned'].includes(url.searchParams.get('status') ?? '') ? url.searchParams.get('status')! : 'open';
    const rows = await many<any>('SELECT * FROM reports WHERE status = ? ORDER BY created_at DESC, id DESC LIMIT 100', status);
    const counts = await many<{ status: string; n: number }>('SELECT status, COUNT(*) AS n FROM reports GROUP BY status');
    const cOf = (k: string) => counts.find(x => x.status === k)?.n ?? 0;
    const cards = rows.length ? rows.map(r => `
      <article class="card">
        <div class="meta"><b>${escH(r.reason)}</b> · <a href="/${escH(r.handle)}/${escH(r.slug)}" target="_blank" rel="noopener">@${escH(r.handle)}/${escH(r.slug)}</a> · <span>${escH(r.created_at.slice(0, 16).replace('T', ' '))}</span>${r.reporter ? ` · by @${escH(r.reporter)}` : ''}</div>
        ${r.details ? `<p class="det">${escH(r.details)}</p>` : ''}
        <div class="acts">
          <form method="POST" action="/admin?status=${escH(status)}"><input type="hidden" name="id" value="${escH(r.id)}"><input type="hidden" name="action" value="dismiss"><button>Dismiss</button></form>
          <form method="POST" action="/admin?status=${escH(status)}"><input type="hidden" name="id" value="${escH(r.id)}"><input type="hidden" name="handle" value="${escH(r.handle)}"><input type="hidden" name="slug" value="${escH(r.slug)}"><input type="hidden" name="reason" value="${escH(r.reason)}"><input type="hidden" name="action" value="takedown"><button class="warn">Take down room</button></form>
          <form method="POST" action="/admin?status=${escH(status)}"><input type="hidden" name="id" value="${escH(r.id)}"><input type="hidden" name="handle" value="${escH(r.handle)}"><input type="hidden" name="slug" value="${escH(r.slug)}"><input type="hidden" name="reason" value="${escH(r.reason)}"><input type="hidden" name="action" value="takedown_files"><button class="danger">Take down + block files</button></form>
          <form method="POST" action="/admin?status=${escH(status)}"><input type="hidden" name="id" value="${escH(r.id)}"><input type="hidden" name="handle" value="${escH(r.handle)}"><input type="hidden" name="reason" value="${escH(r.reason)}"><input type="hidden" name="action" value="suspend"><button class="danger">Suspend @${escH(r.handle)}</button></form>
        </div>
      </article>`).join('') : `<p class="empty">No ${escH(status)} reports.</p>`;
    const docHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ghast Moderation</title><style>
      body{margin:0;padding:24px 16px 64px;font:14px/1.45 system-ui,sans-serif;background:#fff;color:#111;max-width:780px;margin-inline:auto}
      h1{font:600 24px/1.2 system-ui,sans-serif;margin:0 0 12px}
      nav{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 20px;align-items:center}
      nav a{padding:6px 12px;border-radius:999px;text-decoration:none;color:#444;background:#f4f4f2;font-weight:500}
      nav a.on{background:#111;color:#fff}
      .notice{padding:10px 14px;background:#e6f2ec;color:#0c7a57;border-radius:2px;margin:0 0 16px;font-weight:500}
      .card{border:1px solid #e5e5e2;border-radius:2px;padding:14px;margin:0 0 12px;display:grid;gap:10px}
      .meta{font-size:13px;color:#555} .meta b{color:#111;text-transform:capitalize} .meta a{color:#0c7a57;font-weight:500}
      .det{margin:0;white-space:pre-wrap;color:#222}
      .acts{display:flex;flex-wrap:wrap;gap:8px} .acts form{margin:0}
      button{font:500 13px/1 system-ui,sans-serif;padding:8px 12px;border-radius:2px;border:1px solid #d4d4d0;background:#fff;color:#111;cursor:pointer}
      button.warn{border-color:#c27803;color:#8a5200} button.danger{border-color:#b3261e;color:#b3261e}
      .empty{color:#666;padding:24px 0}
      .sweep{margin-left:auto}
    </style></head><body>
      <h1>Ghast Moderation</h1>
      <nav>
        <a href="/admin?status=open" class="${status === 'open' ? 'on' : ''}">Open (${cOf('open')})</a>
        <a href="/admin?status=actioned" class="${status === 'actioned' ? 'on' : ''}">Actioned (${cOf('actioned')})</a>
        <a href="/admin?status=dismissed" class="${status === 'dismissed' ? 'on' : ''}">Dismissed (${cOf('dismissed')})</a>
        <form class="sweep" method="POST" action="/admin?status=${escH(status)}"><input type="hidden" name="action" value="sweep"><button>Sweep freed storage</button></form>
      </nav>
      ${notice ? `<p class="notice">${escH(notice)}</p>` : ''}
      ${cards}
    </body></html>`;
    return html(docHtml, 200, true);
  }

  // Moderation. One shared secret from the environment; without it these addresses don't exist.
  async function admin(req: Request, parts: string[], url: URL): Promise<Response> {
    const m = req.method, [b, c] = parts;
    await requireAdmin(req);
    const findRoom = async (p: any) => (await one<{ id: string; handle: string; slug: string }>('SELECT r.id, u.handle, r.slug FROM rooms r JOIN users u ON u.id = r.user_id WHERE u.handle = ? AND r.slug = ?', clip(p.handle, 40), clip(p.slug, 60))) ?? fail(404, 'There is no such room.');
    const findUser = async (p: any) => (await one<User>('SELECT * FROM users WHERE handle = ?', clip(p.handle, 40))) ?? fail(404, 'Nobody has that handle.');

    if (b === 'reports' && !c && m === 'GET') {
      const page = pageOf(url, 50, 200), status = url.searchParams.get('status') ?? 'open', v: unknown[] = [status];
      let more = '';
      if (page.cursor) { const [at, rid] = uncursor(page.cursor); more = 'AND (created_at < ? OR (created_at = ? AND id < ?))'; v.push(at, at, rid); }
      const rows = await many<any>(`SELECT * FROM reports WHERE status = ? ${more} ORDER BY created_at DESC, id DESC LIMIT ?`, ...v, page.limit + 1);
      const next = rows.length > page.limit ? (rows.pop(), cursor(rows[rows.length - 1].created_at, rows[rows.length - 1].id)) : undefined;
      return json({ reports: rows.map(r => ({ id: r.id, handle: r.handle, slug: r.slug, path: `/${r.handle}/${r.slug}`, block: r.block, reason: r.reason, details: r.details, reporter: r.reporter, status: r.status, createdAt: r.created_at })), next });
    }
    if (b === 'reports' && c && m === 'POST') {
      const status = clip((await body(req)).status, 20);
      if (!['open', 'dismissed', 'actioned'].includes(status)) fail(400, 'status must be open, dismissed or actioned.');
      if (!(await one('SELECT 1 AS x FROM reports WHERE id = ?', c))) fail(404, 'There is no such report.');
      await run('UPDATE reports SET status = ? WHERE id = ?', status, c);
      return json({ ok: true, id: c, status });
    }
    if (b === 'takedown' && m === 'POST') {
      const p = await body(req), r = await findRoom(p), at = iso();
      await db.batch([
        db.prepare('UPDATE rooms SET taken_down_at = ?, taken_down_reason = ? WHERE id = ?').bind(at, clip(p.reason, 300), r.id),
        db.prepare("UPDATE reports SET status = 'actioned' WHERE room_id = ? AND status = 'open'").bind(r.id),
      ]);
      // With files: the room's pictures stop being served anywhere and can't be uploaded again.
      let filesBlocked = 0, filesDeleted = 0;
      if (p.files === true) {
        const hashes = (await many<{ file: string }>("SELECT DISTINCT file FROM blocks WHERE room_id = ? AND file != ''", r.id)).map(f => f.file);
        for (const part of chunks(hashes, 90)) await run(`UPDATE files SET blocked_at = COALESCE(blocked_at, ?) WHERE hash IN (${marks(part.length)})`, at, ...part);
        filesBlocked = hashes.length;
        if (env.FILES.delete) filesDeleted = (await Promise.allSettled(hashes.map(h => env.FILES.delete!(h)))).filter(x => x.status === 'fulfilled').length;
      }
      return json({ ok: true, path: `/${r.handle}/${r.slug}`, takenDown: true, filesBlocked, filesDeleted });
    }
    if (b === 'restore' && m === 'POST') {
      const r = await findRoom(await body(req));
      await run("UPDATE rooms SET taken_down_at = NULL, taken_down_reason = '' WHERE id = ?", r.id);
      return json({ ok: true, path: `/${r.handle}/${r.slug}`, takenDown: false });
    }
    if ((b === 'suspend' || b === 'unsuspend') && m === 'POST') {
      const p = await body(req), u = await findUser(p);
      if (b === 'suspend') await db.batch([db.prepare('UPDATE users SET suspended_at = ?, suspended_reason = ? WHERE id = ?').bind(iso(), clip(p.reason, 300), u.id), db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id)]);
      else await run("UPDATE users SET suspended_at = NULL, suspended_reason = '' WHERE id = ?", u.id);
      return json({ ok: true, handle: u.handle, suspended: b === 'suspend' });
    }
    if (b === 'sweep' && m === 'POST') return json({ ok: true, deleted: await sweep('', 0), archiveFiles: await sync.sweep(40) });
    return fail(404, 'There is nothing at that address.');
  }

  async function api(req: Request, parts: string[], url: URL): Promise<Response> {
    const m = req.method, [a, b, c, d] = parts;

    if (a === 'status' && m === 'GET') return json({ ok: true, email: mail.configured, requireVerifiedEmail: mustVerify, reportReasons: REPORT_REASONS,
      limits: { blocksPerRoom: LIMITS.blocks, pictureBytes: LIMITS.file, roomBytes: max.roomBytes, accountBytes: max.accountBytes, rooms: max.rooms, sessionDays: SESSION_DAYS, archiveBytes: max.archiveBytes, fileBytes: BLOB_MAX, chunkBytes: CHUNK },
      // This service keeps a private archive for whoever signs in, and shares rooms by link as well as publicly.
      sync: true, links: true, teams: true });
    if (a === 'sync') return sync.api(req, parts.slice(1), url);
    // The process record. Your own log, whole, with your session; one line, for anyone, only when it is on a public process page.
    if (a === 'attest' && b === 'log') return attest.api(req, parts.slice(1), url);
    if (a === 'attest' && b && !c && m === 'GET') {
      const v = (await receiptView(b)) ?? fail(404, 'There is no public line with that hash.');
      const k = await keyOf();
      return json({ receipt: receiptOut(v.receipt), content: v.content, page: { ...v.page, path: `/${v.page.handle}/${v.page.slug}/process` }, key: k }, 200, { 'cache-control': CACHE.page });
    }
    if (a === 'process' && b && c && !d && m === 'GET') return json(processJSON((await processOf(b, c)) ?? fail(404, 'That process isn’t public.')), 200, { 'cache-control': CACHE.page });
    if (a === 'memory') return memory.api(req, parts.slice(1), url);
    if (a === 'standards' && !b) return memory.standardsApi(req, url);
    // Ghast for teams. What it costs is said here, plainly: individuals free, teams in free preview, no checkout.
    if (a === 'teams') return teams.api(req, parts.slice(1), url);
    if (a === 'plans' && !b && m === 'GET') return json({ plans: PLANS, billing: BILLING, limits: limitsForTeams });
    if (a === 'admin') return admin(req, parts.slice(1), url);
    if (a === 'arena') return arena(req, parts.slice(1), url);
    if (a === 'embed') return embed(req, parts.slice(1), url);
    if (a === 'open') return openArchive(req, parts.slice(1), url);
    if (a === 'discover') return discover(req, parts.slice(1), url);
    if (a === 'collab') return collab.collabApi(req, parts.slice(1), url);
    if (a === 'activity') return collab.activityApi(req, parts.slice(1), url);
    if (a === 'provenance' && !b && m === 'GET') return provenance.api(req, url);
    if (a === 'join' && b && !c && (m === 'GET' || m === 'POST')) return collab.joinApi(req, b);
    if (a === 'rooms' && b && c === 'invite' && !d && (m === 'POST' || m === 'DELETE')) return collab.roomInvite(req, b);
    if (a === 'rooms' && b && c === 'collaborators' && !d && m === 'GET') return collab.roomCollaborators(req, b, url);
    if (a === 'rooms' && b && c === 'collaborators' && d && parts.length === 4 && m === 'DELETE') return collab.removeCollaborator(req, b, d, url);

    if (a === 'signup' && m === 'POST') {
      await hit(req, 'signupIP');
      const p = await body(req);
      const handle = clip(p.handle, 40).trim().toLowerCase(), email = clip(p.email, 200).trim().toLowerCase();
      if (!HANDLE.test(handle) || RESERVED.has(handle)) fail(400, 'Pick a handle of 2 to 30 letters, numbers or dashes.');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'That email address doesn’t look right.');
      const pass = password(p.password);
      if (await one('SELECT 1 AS x FROM users WHERE handle = ?', handle)) fail(409, 'That handle is taken.');
      if (await one('SELECT 1 AS x FROM users WHERE email = ?', email)) fail(409, 'There is already an account with that email.');
      const user: User = { id: id(), handle, email, name: clip(p.name, 80).trim() || handle, bio: '', place: '', link: '', facts: '', keepsakes: '', pass: await hashPassword(pass), created_at: iso(), email_verified_at: null, suspended_at: null, suspended_reason: '' };
      await run('INSERT INTO users (id, handle, email, name, bio, pass, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', user.id, user.handle, user.email, user.name, user.bio, user.pass, user.created_at);
      // mail says what happened to the confirmation email: sent, off (this service has no sender) or failed.
      return json({ ...(await session(user)), mail: await sendVerify(req, user) }, 201);
    }
    if (a === 'login' && m === 'POST') {
      await hit(req, 'loginIP');
      const p = await body(req);
      const who = clip(p.id ?? p.email ?? p.handle, 200).trim().toLowerCase();
      await hit(req, 'loginID', who);
      const user = await one<User>('SELECT * FROM users WHERE email = ? OR handle = ?', who, who);
      // Checked even when there is no such user, so the answer takes as long either way.
      const ok = await checkPassword(clip(p.password, 200), user?.pass ?? 'pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
      if (!user || !ok) fail(401, 'That handle or password isn’t right.');
      if (user!.suspended_at) fail(403, `This account is suspended${user!.suspended_reason ? `: ${user!.suspended_reason}` : '.'}`, { suspended: true });
      await forgive('loginID', who);
      return json(await session(user!));
    }
    if (a === 'logout' && !b && m === 'POST') {
      const token = bearer(req);
      if (token) await run('DELETE FROM sessions WHERE token_hash = ?', await sha256(token));
      return json({ ok: true });
    }
    // Sign out everywhere: every session of this account, this one included.
    if (a === 'logout' && b === 'all' && m === 'POST') {
      const user = await need(req);
      const n = (await one<{ n: number }>('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', user.id))!.n;
      await run('DELETE FROM sessions WHERE user_id = ?', user.id);
      return json({ ok: true, signedOut: n });
    }
    if (a === 'verify' && !b && m === 'POST') return (await verifyEmail((await body(req)).token)) ? json({ ok: true, emailVerified: true }) : fail(400, 'That link has expired or was already used. Ask for a new one.');
    if (a === 'verify' && b === 'send' && m === 'POST') {
      const user = await need(req);
      if (user.email_verified_at) return json({ ok: true, emailVerified: true });
      if (!mail.configured) fail(501, 'This service can’t send email, so addresses aren’t verified here.', { mail: 'off' });
      await hit(req, 'verifyUser', user.id);
      const sent = await sendVerify(req, user);
      return sent === 'sent' ? json({ ok: true, emailVerified: false, mail: sent }) : fail(502, 'The email didn’t go out. Try again in a while.', { mail: sent });
    }
    if (a === 'password' && b === 'forgot' && m === 'POST') {
      await forgot(req, (await body(req)).email);
      // The same answer whether or not the address has an account, so this can't be used to find out who does.
      return json({ ok: true, message: 'If there is an account with that address, a link is on its way.' });
    }
    if (a === 'password' && b === 'reset' && m === 'POST') { const p = await body(req); await reset(req, p.token, p.password); return json({ ok: true }); }
    // Change the password while signed in. Every other session ends; the answer carries a new one for this app.
    if (a === 'me' && b === 'password' && m === 'POST') {
      const user = await need(req), p = await body(req);
      await hit(req, 'passwordUser', user.id);
      if (!(await checkPassword(clip(p.current, 200), user.pass))) fail(403, 'That isn’t your current password.');
      await db.batch([db.prepare('UPDATE users SET pass = ? WHERE id = ?').bind(await hashPassword(password(p.password)), user.id), db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id), memory.revokeAll(user.id, iso()), teams.revokeAll(user.id, iso())]);
      return json(await session(user));
    }
    // A note on someone's public room: one line, from a signed-in person, kept apart from the work.
    if (a === 'critique' && m === 'POST' && !b) {
      const user = await need(req), p = await body(req);
      const handle = clip(p.handle, 40).trim().toLowerCase(), slug = clip(p.slug, 60).trim().toLowerCase();
      const found = /^[\w-]{1,40}$/.test(handle) && /^[\w-]{1,60}$/.test(slug) ? await roomWithId(handle, slug) : null;
      if (!found) return fail(404, 'That room isn’t public.');
      const said = cleanCritique(p.body);
      if (!said) fail(400, 'Write one line first.');
      await hit(req, 'critiqueUser', user.id);
      await run('INSERT INTO critiques (id, room_id, user_id, body, at) VALUES (?, ?, ?, ?, ?)', id(), found.rid, user.id, said, iso());
      return json({ ok: true, body: said });
    }
    if (a === 'critique' && m === 'GET' && b && c && !d) {
      const found = await roomWithId(clip(b, 40).trim().toLowerCase(), clip(c, 60).trim().toLowerCase());
      if (!found) return fail(404, 'That room isn’t public.');
      return json({ critiques: await critiquesFor(found.rid) }, 200, { 'cache-control': CACHE.page });
    }
    if ((a === 'me' || (a === 'profile' && (m === 'GET' || m === 'PATCH' || m === 'PUT'))) && !b) {
      const user = await need(req);
      if (m === 'PATCH' || m === 'PUT') {
        const p = await body(req);
        // Only what was sent changes. The facts and the keepsakes are there only while their owner shows them: null takes them off the page.
        const facts = 'facts' in p ? (cleanFacts(p.facts) ? JSON.stringify(cleanFacts(p.facts)) : '') : user.facts ?? '';
        const keepsakes = 'keepsakes' in p ? (cleanKeepsakes(p.keepsakes) ? JSON.stringify(cleanKeepsakes(p.keepsakes)) : '') : user.keepsakes ?? '';
        const bioIn = 'bio' in p ? p.bio : 'note' in p ? p.note : user.bio;
        await run('UPDATE users SET name = ?, bio = ?, place = ?, link = ?, facts = ?, keepsakes = ? WHERE id = ?', clip(p.name ?? user.name, 80).trim() || user.handle, clip(bioIn, 400),
          'place' in p ? clip(p.place, 60).replace(/\s+/g, ' ').trim() : user.place ?? '', 'link' in p ? webLink(p.link) : user.link ?? '', facts, keepsakes, user.id);
        if ('siteMode' in p || 'links' in p || 'pinned' in p || 'shelves' in p || 'font' in p || 'picture' in p || 'banner' in p) {
          await ensureSiteModeCol();
          if ('siteMode' in p) await run('UPDATE users SET site_mode = ? WHERE id = ?', p.siteMode === true ? 1 : 0, user.id);
          if ('links' in p) {
            const list = Array.isArray(p.links) ? p.links.map((x: unknown) => webLink(x)).filter(Boolean).slice(0, 5) : [];
            await run('UPDATE users SET links = ? WHERE id = ?', list.length ? JSON.stringify(list) : '', user.id);
          }
          if ('pinned' in p || 'shelves' in p) {
            const raw = 'pinned' in p ? p.pinned : p.shelves;
            const list = Array.isArray(raw) ? raw.map((x: unknown) => clip(x, 60)).filter(Boolean).slice(0, 8) : [];
            await run('UPDATE users SET pinned = ? WHERE id = ?', list.length ? JSON.stringify(list) : '', user.id);
          }
          if ('font' in p) {
            const f = normalizeProfileFont(p.font);
            await run('UPDATE users SET font = ? WHERE id = ?', f === 'inter' ? '' : f, user.id);
          }
          if ('picture' in p) {
            const picHash = await storeProfileImage(user, p.picture, 'picture');
            await run('UPDATE users SET picture = ? WHERE id = ?', picHash, user.id);
          }
          if ('banner' in p) {
            const banHash = await storeProfileImage(user, p.banner, 'banner');
            await run('UPDATE users SET banner = ? WHERE id = ?', banHash, user.id);
          }
        }
      }
      if (m === 'DELETE') {
        // Out of every team first: what they shared goes with them, and a team they ran passes on or closes.
        await teams.forget(user.id, user.handle);
        await collab.ensureSchema();
        const rooms = await many<{ id: string }>('SELECT id FROM rooms WHERE user_id = ?', user.id);
        await db.batch([
          ...rooms.map(r => db.prepare('DELETE FROM blocks WHERE room_id = ?').bind(r.id)),
          ...collab.forgetUser(user.id, rooms.map(r => r.id)),
          db.prepare('DELETE FROM rooms WHERE user_id = ?').bind(user.id), db.prepare('DELETE FROM follows WHERE follower = ? OR followee = ?').bind(user.id, user.id),
          db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id), db.prepare('DELETE FROM email_tokens WHERE user_id = ?').bind(user.id),
          db.prepare('DELETE FROM gone WHERE user_id = ?').bind(user.id), db.prepare('DELETE FROM connections WHERE user_id = ? OR by_user = ?').bind(user.id, user.id),
          // The private archive goes with the account: its records now, its files marked and deleted in the sweeps that follow.
          ...sync.forget(user.id, iso()), ...memory.forget(user.id), ...attest.forget(user.id),
          // Their pictures belong to nobody now; the sweep deletes the ones no other room uses, now and on later sweeps.
          db.prepare("UPDATE files SET user_id = '' WHERE user_id = ?").bind(user.id), db.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
        ]);
        await sweep('', 0); await sync.sweep(40);
        return json({ ok: true });
      }
      // Your own profile also says what only you may know: your address, rooms taken down, and how much space is used.
      const mine = (await profile(user.handle, null, pageOf(url, 60, 100), true))!;
      return json({ ...mine, email: user.email, emailVerified: !!user.email_verified_at, usage: { bytes: await usedBytes(user.id), rooms: mine.roomCount, archiveBytes: await sync.used(user.id) }, limits: { accountBytes: max.accountBytes, roomBytes: max.roomBytes, rooms: max.rooms, archiveBytes: max.archiveBytes } });
    }

    // Files: pictures, addressed by the hash of their bytes, so the same picture is stored once.
    if (a === 'files' && b === 'missing' && m === 'POST') {
      await need(req);
      const hashes: string[] = [...new Set<string>(((await body(req)).hashes ?? []).filter((h: unknown) => typeof h === 'string' && HASH.test(h)))].slice(0, LIMITS.blocks);
      const have = await filesByHash(hashes);
      return json({ missing: hashes.filter(h => !have.has(h)) });
    }
    if (a === 'files' && b && m === 'PUT') {
      const user = await need(req);
      verified(user);
      await hit(req, 'uploadUser', user.id); await hit(req, 'uploadIP');
      if (!MEDIA_TYPES.has((req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase())) fail(415, 'Only PNG, JPEG, WebP, GIF, MP4 and WebM files can be published.');
      const bytes = (await read(req, LIMITS.file, 'That file is over 10 MB.')).buffer as ArrayBuffer;
      if (!HASH.test(b) || (await sha256(bytes)) !== b) fail(400, 'The file did not arrive intact.');
      // The type that is stored and served is the one the bytes show, whatever the upload called itself.
      const headBytes = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 16));
      const type = pictureType(headBytes) ?? videoType(headBytes) ?? fail(415, 'Only PNG, JPEG, WebP, GIF, MP4 and WebM files can be published.', { notAPicture: true });
      const existing = await one<{ blocked_at: string | null }>('SELECT blocked_at FROM files WHERE hash = ?', b);
      if (existing?.blocked_at) fail(403, 'That picture was removed from Ghast and can’t be published.');
      if (!existing) {
        if ((await usedBytes(user.id)) + bytes.byteLength > max.accountBytes) {
          // Make room from pictures no room uses any more before saying no.
          await sweep(user.id);
          if ((await usedBytes(user.id)) + bytes.byteLength > max.accountBytes) fail(413, `Your account holds ${size(max.accountBytes)} of pictures and is full. Take a room down to make space.`, { limit: max.accountBytes });
        }
        await env.FILES.put(b, bytes, { httpMetadata: { contentType: type } });
        await run('INSERT OR IGNORE INTO files (hash, user_id, type, size, created_at) VALUES (?, ?, ?, ?, ?)', b, user.id, type, bytes.byteLength, iso());
      }
      return json({ ok: true, hash: b });
    }

    // Rooms
    if (a === 'rooms' && b && !c && m === 'PUT') {
      const user = await need(req);
      verified(user);
      await hit(req, 'publishUser', user.id);
      if (!SLUG.test(b)) fail(400, 'That room address isn’t valid.');
      const p = await body(req);
      const title = clip(p.title, 120).trim() || fail(400, 'A room needs a name.');
      // Public unless it says otherwise, as it always was. By link: the same room at an address nobody could guess, in no list.
      const visibility = p.visibility === 'link' ? 'link' : 'public', what = p.what === 'project' ? 'project' : p.what === 'standards' ? 'standards' : 'room';
      // A person's standards: the document, as data this service cleaned. The room's blocks are what it cites.
      const standards = what === 'standards' ? cleanStandards(p.standards) ?? fail(400, 'Those standards can’t be read.') : null;
      const all: any[] = Array.isArray(p.blocks) ? p.blocks.filter((k: unknown) => k && typeof k === 'object') : [], list = all.slice(0, LIMITS.blocks);
      const hashes = [...new Set<unknown>(list.flatMap(k => [k.file, ...(Array.isArray(k.frames) ? k.frames.slice(0, 12) : [])]).filter(Boolean))];
      const files = hashes.every(h => typeof h === 'string' && HASH.test(h)) ? await filesByHash(hashes as string[]) : new Map();
      if (files.size < hashes.length) fail(400, 'A picture in this room has not been uploaded yet.');
      const pictures = [...files.values()];
      if (pictures.some(f => f.blocked_at)) fail(403, 'A picture in this room was removed from Ghast and can’t be published.');
      const bytes = pictures.reduce((n, f) => n + f.size, 0);
      if (bytes > max.roomBytes) fail(413, `A public room can hold ${size(max.roomBytes)} of pictures. This one has ${size(bytes)}.`, { limit: max.roomBytes });
      await collab.ensureSchema();
      const existing = await one<{ id: string; created_at: string; taken_down_at: string | null; taken_down_reason: string; visibility: string; link: string; collab_enabled: number; board: string }>('SELECT id, created_at, taken_down_at, taken_down_reason, visibility, link, collab_enabled, board FROM rooms WHERE user_id = ? AND slug = ?', user.id, b);
      if (existing?.taken_down_at) fail(403, `This room was taken down${existing.taken_down_reason ? `: ${existing.taken_down_reason}` : ' and can’t be published again.'}`, { takenDown: true });
      if (!existing && (await one<{ n: number }>('SELECT COUNT(*) AS n FROM rooms WHERE user_id = ?', user.id))!.n >= max.rooms) fail(403, `An account can have ${max.rooms} public rooms. Take one down to publish another.`, { limit: max.rooms });
      const roomID = existing?.id ?? id(), at = iso();
      // The link is made once and kept while the room stays shared by link, so the address someone was sent keeps working.
      const link = visibility === 'link' ? (existing?.visibility === 'link' && LINK.test(existing.link) ? existing.link : secret()) : '';
      // Its process (directions, what each block closed) goes on its page only for a public project its owner chose to show under Work.
      const work = p.work === true && visibility === 'public' && what === 'project';
      const rows = await Promise.all(list.map(async k => {
        const bid = clip(k.id, 80) || id(), file = clip(k.file, 64), why = clip(k.why), bp = work ? cleanBlockProcess(k.process) : null;
        const stage = validStage(k.stage) ? k.stage : '', links = cleanLinks(k.links);
        const frameList = Array.isArray(k.frames) ? k.frames.filter((h: unknown): h is string => typeof h === 'string' && HASH.test(h)).slice(0, 12) : [];
        return { k, bid, file, why, stage, links: links.length ? JSON.stringify(links) : '', frames: frameList.length > 1 ? JSON.stringify(frameList) : '', ...(await contentHashes({ block: bid, file: HASH.test(file) ? file : '', why })), process: bp ? JSON.stringify(bp) : '' };
      }));
      // Preserve collaborator-added blocks on owner republish, appended after owner positions (capped at LIMITS.blocks).
      const ownerIds = new Set(rows.map(r => r.bid));
      const existingCollab = existing
        ? await many<{ id: string }>("SELECT id FROM blocks WHERE room_id = ? AND added_by != '' AND lower(added_by) != lower(?) ORDER BY pos ASC", roomID, user.handle)
        : [];
      const nonCollidingCollab = existingCollab.filter(x => !ownerIds.has(x.id));
      const remainingCap = Math.max(0, LIMITS.blocks - rows.length);
      const preservedCollab = nonCollidingCollab.slice(0, remainingCap);
      const overflowCollab = nonCollidingCollab.slice(remainingCap);
      const allowedIds = new Set([...ownerIds, ...preservedCollab.map(x => x.id)]);
      const board = what === 'project' && p.board
        ? shareableCanvas(p.board, allowedIds)
        : p.board === undefined && existing?.collab_enabled && existing.board
          ? shareableCanvas(parsed(existing.board), allowedIds)
          : undefined;
      await db.batch([
        db.prepare('INSERT INTO rooms (id, user_id, slug, title, note, created_at, updated_at, visibility, link, what, work, process, standards, board) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET title = excluded.title, note = excluded.note, updated_at = excluded.updated_at, visibility = excluded.visibility, link = excluded.link, what = excluded.what, work = excluded.work, process = excluded.process, standards = excluded.standards, board = excluded.board')
          .bind(roomID, user.id, b, title, clip(p.note), existing?.created_at ?? at, at, visibility, link, what, work ? 1 : 0, work ? JSON.stringify(cleanProjectProcess(p.process)) : '', standards ? JSON.stringify(standards) : '', board ? JSON.stringify(board) : ''),
        db.prepare("DELETE FROM blocks WHERE room_id = ? AND (added_by = '' OR lower(added_by) = lower(?))").bind(roomID, user.handle),
        ...overflowCollab.map(x => db.prepare('DELETE FROM blocks WHERE room_id = ? AND id = ?').bind(roomID, x.id)),
        // A public room that becomes link-only leaves its public address saying it is gone; public again, the address is good again.
        visibility === 'public' ? db.prepare('DELETE FROM gone WHERE handle = ? AND slug = ?').bind(user.handle, b)
          : existing?.visibility === 'public' ? db.prepare('INSERT OR REPLACE INTO gone (handle, slug, user_id, at) VALUES (?, ?, ?, ?)').bind(user.handle, b, user.id, at) : db.prepare('SELECT 1'),
        ...rows.map(({ k, bid, file, why, stage, links, frames, content, picture, process }, i) => db.prepare('INSERT OR REPLACE INTO blocks (room_id, id, pos, title, why, kind, body, link, project, made_at, file, w, h, via_handle, via_slug, via_id, content, picture, process, stage, links, frames) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(roomID, bid, i, clip(k.title, 300), why, clip(k.kind, 30) || 'capture', clip(k.body), /^https?:\/\//i.test(k.link ?? '') ? clip(k.link, 2000) : '', clip(k.project, 120), clip(k.madeAt, 40),
            file, Number.isFinite(k.w) ? Math.round(k.w) : null, Number.isFinite(k.h) ? Math.round(k.h) : null, clip(k.via?.handle, 40).toLowerCase(), clip(k.via?.slug, 60), clip(k.via?.id, 80), content, picture, process, stage, links, frames)),
        ...preservedCollab.map((x, idx) => db.prepare('UPDATE blocks SET pos = ? WHERE room_id = ? AND id = ?').bind(rows.length + idx, roomID, x.id)),
      ]);
      // What is on the page now is in the record from now, if it wasn't already: a block first seen here is dated here.
      // A block kept from someone else is theirs to have attested, not this account's.
      await attest.note(user, rows.filter(r => !r.k.via?.handle).map(r => ({ block: r.bid, file: HASH.test(r.file) ? r.file : '', why: r.why })), 'publish').catch(() => 0);
      // A room that is public tells the first owner of each block kept from them, once. A room shared by link tells nobody, and takes back what it had not yet said.
      if (visibility === 'public') await noteConnections(user, roomID, list, at);
      else await run('DELETE FROM connections WHERE room_id = ? AND seen_at IS NULL', roomID);
      // dropped: blocks past the five hundred a public room holds, so the app can say so.
      return json({ ok: true, handle: user.handle, slug: b, path: link ? `/s/${link}` : `/${user.handle}/${b}`, visibility, count: list.length + preservedCollab.length, ...(all.length > list.length ? { dropped: all.length - list.length } : {}),
        ...(work ? { work: true, process: `/${user.handle}/${b}/process` } : {}), ...(standards ? { standards: true } : {}) });
    }
    if (a === 'rooms' && b && !c && m === 'DELETE') {
      const user = await need(req);
      const r = await one<{ id: string; visibility: string }>('SELECT id, visibility FROM rooms WHERE user_id = ? AND slug = ?', user.id, b);
      if (r) {
        await collab.ensureSchema();
        // The address is remembered as gone, so its page answers 410 and search engines drop it at once. A link is simply forgotten: it says nothing was ever there.
        await db.batch([db.prepare('DELETE FROM blocks WHERE room_id = ?').bind(r.id), db.prepare('DELETE FROM rooms WHERE id = ?').bind(r.id), db.prepare('DELETE FROM connections WHERE room_id = ?').bind(r.id),
          ...collab.forgetRoom(r.id),
          r.visibility === 'public' ? db.prepare('INSERT OR REPLACE INTO gone (handle, slug, user_id, at) VALUES (?, ?, ?, ?)').bind(user.handle, b, user.id, iso()) : db.prepare('SELECT 1')]);
        await sweep(user.id);
      }
      return json({ ok: true });
    }
    if (a === 'report' && m === 'POST') return json({ ok: true, id: await report(req, await body(req), await who(req)) }, 201);

    // Reading. Lists come a page at a time: ?limit=, and ?cursor= with the "next" of the page before.
    if (a === 'explore' && m === 'GET') { const { rooms, next } = await explore(pageOf(url, 48, 100)); return json({ rooms, next }); }
    if (a === 'following' && m === 'GET') {
      const user = await need(req);
      const people = await many<{ handle: string; name: string }>('SELECT u.handle, u.name FROM follows f JOIN users u ON u.id = f.followee WHERE f.follower = ? AND u.suspended_at IS NULL ORDER BY f.created_at DESC', user.id);
      const { rooms, next } = await roomsOf(['r.user_id IN (SELECT followee FROM follows WHERE follower = ?)'], [user.id], pageOf(url, 60, 100));
      return json({ people, rooms, next });
    }
    // Who follows you is yours to see, and nobody else's: a profile only ever gives the number.
    if (a === 'followers' && !b && m === 'GET') {
      const user = await need(req);
      const people = await many<{ handle: string; name: string; since: string }>('SELECT u.handle, u.name, f.created_at AS since FROM follows f JOIN users u ON u.id = f.follower WHERE f.followee = ? AND u.suspended_at IS NULL ORDER BY f.created_at DESC LIMIT 200', user.id);
      const mine = new Set((await many<{ handle: string }>('SELECT u.handle FROM follows f JOIN users u ON u.id = f.followee WHERE f.follower = ?', user.id)).map(r => r.handle));
      return json({ people: people.map(p => ({ ...p, followed: mine.has(p.handle) })) });
    }
    // What someone kept from other people, as far as their public rooms show it.
    if (a === 'kept' && b && !c && m === 'GET') return json({ blocks: (await keptBy(b)) ?? fail(404, 'Nobody has that handle.') });
    // What someone tends publicly in their garden, non-chronological.
    if (a === 'garden' && b && !c && m === 'GET') return json({ blocks: (await gardenOf(b)) ?? fail(404, 'Nobody has that handle.') });
    // Connections of your blocks into other people's public rooms that you have not been shown yet. Saying they were seen is a second call, so a page that never drew them loses nothing.
    if (a === 'connections' && !b && m === 'GET') return json(await connectionsFor(await need(req)));
    if (a === 'connections' && b === 'seen' && m === 'POST') {
      const user = await need(req), until = when((await body(req)).until);
      if (until) await run('UPDATE connections SET seen_at = ? WHERE user_id = ? AND seen_at IS NULL AND created_at <= ?', iso(), user.id, until);
      return json({ ok: true });
    }
    // One block of a public room, as its page on the web shows it: its neighbours, and the public rooms it was connected to.
    if (a === 'u' && b && c && d && parts.length === 4 && m === 'GET') return json((await blockView(b, c, d)) ?? fail(404, 'That block isn’t public.'));
    if (a === 'u' && b && !c && m === 'GET') return json((await profile(b, await who(req), pageOf(url, 60, 100))) ?? fail(404, 'Nobody has that handle.'));
    if (a === 'u' && b && c && parts.length === 3 && m === 'GET') return json((await room(b, c, url.searchParams.has('limit') || url.searchParams.has('cursor') ? pageOf(url, 100, LIMITS.blocks) : undefined)) ?? fail(404, 'That room isn’t public.'));
    if (a === 'follow' && b && (m === 'PUT' || m === 'DELETE')) {
      const user = await need(req);
      const them = (await one<User>('SELECT * FROM users WHERE handle = ?', b)) ?? fail(404, 'Nobody has that handle.');
      if (them.id === user.id) fail(400, 'That’s you.');
      if (m === 'PUT') await run('INSERT OR IGNORE INTO follows (follower, followee, created_at) VALUES (?, ?, ?)', user.id, them.id, iso());
      else await run('DELETE FROM follows WHERE follower = ? AND followee = ?', user.id, them.id);
      return json({ ok: true, following: m === 'PUT' });
    }
    return fail(404, 'There is nothing at that address.');
  }

  /** Everything that isn't /api: pictures, feeds, and the plain pages, including the two with a form. */
  async function site(req: Request, parts: string[], url: URL): Promise<Response> {
    const m = req.method, form = async () => Object.fromEntries(new URLSearchParams(await text(req))), s = where(req);
    // 404 when nothing was ever public here, 410 when something was and no longer is.
    const missing = async (handle?: string, slug?: string) => handle && await wasHere(handle, slug) ? html(gonePage(s), 410) : html(notFoundPage(s), 404);
    if (parts[0] === 'admin' && parts.length === 1 && (m === 'GET' || m === 'POST')) return adminScreen(req, url);
    if (parts[0] === 'reset' && parts.length === 1 && (m === 'GET' || m === 'POST')) {
      if (m === 'GET') return html(resetPage(s, url.searchParams.get('token') ?? ''), 200, true);
      const f = await form();
      try { await reset(req, f.token, f.password); }
      catch (e) { if (e instanceof Fail && e.status === 400) return html(resetPage(s, f.token ?? '', e.message), 400, true); throw e; }
      return html(messagePage(s, 'Password changed', 'Your password is changed and every device is signed out. Sign in again in Ghast with the new one.'), 200, true);
    }
    // A room shared by link: read-only, never cached, never indexed, and it sends no referrer, because its address is the permission.
    if (parts[0] === 's' && parts.length === 2 && (m === 'GET' || m === 'HEAD')) {
      const r = await roomByLink(parts[1]);
      if (r?.room.what === 'standards') { const doc = await standardsOf(r.rid); if (doc) return html(standardsPage(s, r.room, doc, parts[1]), 200, true); }
      const vm = url.searchParams.get('view');
      return r ? html(linkPage(s, r.room, parts[1], vm === 'grid' ? 'grid' : vm === 'board' ? 'board' : undefined), 200, true) : html(notFoundPage(s), 404);
    }
    if (parts[0] === 'report' && parts[1] === 's' && parts.length === 3 && (m === 'GET' || m === 'POST')) {
      const r = await roomByLink(parts[2]), at = `/s/${parts[2]}`;
      if (!r) return html(notFoundPage(s), 404);
      if (m === 'GET') return html(reportPage(s, r.room, REPORT_REASONS, '', at), 200, true);
      const f = await form();
      try { await report(req, { link: parts[2], reason: f.reason, details: f.details }, null); }
      catch (e) { if (e instanceof Fail && e.status === 400) return html(reportPage(s, r.room, REPORT_REASONS, 'Choose a reason first.', at), 400, true); throw e; }
      return html(messagePage(s, 'Report sent', 'Thank you. Someone will look at this room. Its owner isn’t told who sent the report.'), 200, true);
    }
    if (parts[0] === 'report' && parts.length === 3 && (m === 'GET' || m === 'POST')) {
      const r = await room(parts[1], parts[2], { limit: 1 });
      if (!r) return missing(parts[1], parts[2]);
      if (m === 'GET') return html(reportPage(s, r, REPORT_REASONS), 200, true);
      const f = await form();
      try { await report(req, { handle: parts[1], slug: parts[2], reason: f.reason, details: f.details }, null); }
      catch (e) { if (e instanceof Fail && e.status === 400) return html(reportPage(s, r, REPORT_REASONS, 'Choose a reason first.'), 400, true); throw e; }
      return html(messagePage(s, 'Report sent', 'Thank you. Someone will look at this room. Its owner isn’t told who sent the report.'), 200, true);
    }
    if (m !== 'GET' && m !== 'HEAD') return fail(405, 'Not here.');
    // Coming back from a team's identity provider. Never cached, never indexed, no referrer: its address carries a one-time code.
    if (parts[0] === 'sso' && parts[1] === 'callback' && parts.length === 2) { const r = await teams.callback(url); return html(messagePage(s, r.title, r.words), r.ok ? 200 : 400, true); }
    if (parts[0] === 'files' && parts[1] && HASH.test(parts[1])) {
      // Asked every time, so a picture taken down stops being served even if its bytes are still stored.
      // The address is the hash of the bytes, so a browser that has them never needs them again.
      const blocked = (await one<{ blocked_at: string | null }>('SELECT blocked_at FROM files WHERE hash = ?', parts[1]))?.blocked_at, etag = `"${parts[1]}"`;
      // Sandboxed and never sniffed: whatever the bytes are, opened on their own they can run nothing with this address's standing.
      const head = { 'cache-control': CACHE.forever, 'cdn-cache-control': CACHE.forever, etag, 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*', 'content-security-policy': "default-src 'none'; sandbox" };
      if (!blocked && matches(req, etag)) return new Response(null, { status: 304, headers: head });
      const f = blocked ? null : await env.FILES.get(parts[1]);
      if (!f) return fail(404, 'No such picture.');
      const type = f.httpMetadata?.contentType ?? 'application/octet-stream';
      return new Response(await f.arrayBuffer(), { headers: { ...head, 'content-type': MEDIA_TYPES.has(type) ? type : 'application/octet-stream' } });
    }
    const asset = assets[url.pathname];
    if (asset) return new Response(asset.body as BodyInit, { headers: { 'content-type': asset.type, 'cache-control': parts[0] === 'fonts' ? CACHE.forever : 'public, max-age=86400', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' } });
    // The key every mark is signed with, for anyone to check them against.
    if (parts[0] === '.well-known' && parts[1] === 'ghast-key' && parts.length === 2) {
      const k = await attest.keyDoc(origin(req));
      return k ? doc(JSON.stringify(k, null, 2), 'application/json', CACHE.map) : fail(404, 'This service signs nothing.');
    }
    // Checking a mark: the page that says how, a line checked here step by step, and the script that does it anywhere.
    if (parts[0] === 'verify' && parts.length === 2 && parts[1] === 'ghast-verify.mjs') return new Response(VERIFY_SCRIPT, { headers: { 'content-type': 'text/plain; charset=utf-8', 'content-disposition': 'attachment; filename="ghast-verify.mjs"', 'cache-control': CACHE.map, 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*', 'content-security-policy': "default-src 'none'; sandbox" } });
    if (parts[0] === 'verify' && (parts.length === 2 || (parts.length === 1 && !url.searchParams.has('token')))) {
      const asked = parts[1] ?? url.searchParams.get('line') ?? '', key = await keyOf();
      if (!asked) return html(verifyPage(s, key, null), 200, true);
      const v = await receiptView(asked.trim().toLowerCase());
      return v ? html(verifyPage(s, key, await checked(v)), 200, true) : html(verifyPage(s, key, null, asked), 404, true);
    }
    // Opening the link in an email. Only GET confirms, so a HEAD from a link checker doesn't.
    if (parts[0] === 'verify' && parts.length === 1) {
      const ok = m === 'GET' && await verifyEmail(url.searchParams.get('token'));
      return html(ok ? messagePage(s, 'Email confirmed', 'That address is confirmed. You can close this and go back to Ghast.') : messagePage(s, 'This link has expired', 'It was already used, or it is more than two days old. If the address still needs confirming, ask for a new link.'), ok ? 200 : 400, true);
    }
    if (parts.length === 1 && parts[0] === 'robots.txt') return doc(robots(s.origin), 'text/plain', CACHE.map);
    if (parts.length === 1 && parts[0] === 'sitemap.xml') {
      const { rooms } = await roomsOf(['EXISTS (SELECT 1 FROM blocks b WHERE b.room_id = r.id)'], [], { limit: SITEMAP_ROOMS }, false, false);
      return doc(sitemap(s.origin, rooms), 'application/xml', CACHE.map);
    }
    // Feeds: /handle/feed.json, /handle/feed.xml, and the same under a room. Neither a room nor a block can be named that.
    const feed = /^feed\.(json|xml)$/.exec(parts[parts.length - 1] ?? '')?.[1];
    if (feed && (parts.length === 2 || parts.length === 3)) {
      const f = await feedOf(parts[0], parts.length === 3 ? parts[1] : undefined);
      if (!f) return fail(await wasHere(parts[0], parts.length === 3 ? parts[1] : undefined) ? 410 : 404, 'There is no feed at that address.');
      return feed === 'json' ? doc(jsonFeed(s.origin, f), 'application/feed+json', CACHE.feed) : doc(rssFeed(s.origin, f), 'application/rss+xml', CACHE.feed);
    }
    const paged = url.searchParams.has('cursor');
    if (!parts.length) { const { rooms, next } = await explore(pageOf(url, 48, 100)); return html(explorePage(s, rooms, next, paged)); }
    // Someone signed in on the web is shown the same page with its two forms on it (follow, keep). That copy is theirs alone and is never cached.
    const token = bearer(req), me = token ? await who(req) : null, mine: Site = me ? { ...s, me: { handle: me.handle, csrf: await csrfOf(token!) } } : s;
    if (parts[0] === 'explore' && parts.length === 1) {
      const q = (url.searchParams.get('q') ?? '').trim().slice(0, 120);
      const color = (url.searchParams.get('color') ?? '').trim().slice(0, 16);
      const garden = (url.searchParams.get('garden') ?? '').trim().toLowerCase().slice(0, 32);
      const source = (url.searchParams.get('source') ?? '').trim().toLowerCase().slice(0, 24);
      const bootUrl = new URL('/api/discover', url.origin);
      bootUrl.searchParams.set('limit', '36');
      bootUrl.searchParams.set('source', 'gardens');
      if (q) bootUrl.searchParams.set('q', q);
      if (color) bootUrl.searchParams.set('color', color);
      if (garden) bootUrl.searchParams.set('garden', garden);
      const discoverReq = req.method === 'GET' ? req : new Request(bootUrl.toString(), { method: 'GET', headers: req.headers });
      const [bootRes, { rooms }] = await Promise.all([
        discover(discoverReq, [], bootUrl).catch(() => null),
        explore({ limit: 12 }),
      ]);
      const initial: DiscoveryResponse & { hasMore?: boolean; total?: number } = bootRes && bootRes.ok
        ? await bootRes.json().catch(() => ({ gardens: [], items: [], arenaChannels: [] }))
        : { gardens: [], items: [], arenaChannels: [] };
      const nonce = id();
      return exploreHtml(publicExplorePage(mine, { rooms, initial, query: { q, color, garden, source }, nonce }), nonce, !!me);
    }
    // Collaborative invite landing page and dynamic OG card: never cached, never indexed, no referrer.
    if (parts[0] === 'join' && parts.length === 3 && parts[2] === 'og.png') {
      const preview = await collab.previewInvite(parts[1], null);
      if (!preview) return fail(404, 'This invite link is no longer active.');
      return new Response(await joinOgPNG(preview) as BodyInit, { headers: { 'content-type': 'image/png', 'cache-control': CACHE.never, 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } });
    }
    if (parts[0] === 'join' && parts.length === 2) {
      const preview = await collab.previewInvite(parts[1], me);
      return html(joinPage(mine, preview), preview ? 200 : 404, true);
    }
    const sitePreview = url.searchParams.get('site') === '1';
    const siteFor = (base: Site, ownerSiteMode?: boolean): Site => (sitePreview || ownerSiteMode ? { ...base, standalone: true, sitePreview } : base);
    if (parts.length === 1) {
      const show = url.searchParams.get('show');
      const p = await profile(parts[0], me, pageOf(url, 60, 100));
      const kept = p && show === 'kept' ? await keptBy(p.handle) : null;
      const garden = p && show === 'garden' ? await gardenOf(p.handle) : null;
      return p ? html(profilePage(siteFor(mine, p.siteMode), p, paged, kept ?? undefined, garden ?? undefined), 200, !!me) : missing(parts[0]);
    }
    if (parts.length === 2 && parts[1] === 'og.png') {
      const p = await profile(parts[0], null, { limit: 6 });
      if (!p) return fail(404, 'Nobody has that handle.');
      return new Response(await profileOgPNG(p) as BodyInit, { headers: { 'content-type': 'image/png', 'cache-control': CACHE.feed, 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*', 'content-security-policy': "default-src 'none'; sandbox" } });
    }
    if (parts.length === 2) {
      const found = await roomWithId(parts[0], parts[1]);
      if (found?.room.what === 'standards') { const doc = await standardsByAddress(parts[0], parts[1]); if (doc) return html(standardsPage(s, found.room, doc)); }
      if (!found) return missing(parts[0], parts[1]);
      const [owner, collaborators, provMap, critiques] = await Promise.all([
        sitePreview ? Promise.resolve(null) : one<User>('SELECT * FROM users WHERE handle = ?', found.room.handle),
        collab.collaboratorsForRoom(found.rid),
        provenance.forRoom(found.rid, found.room.handle, found.room.slug, found.room.blocks ?? []),
        critiquesFor(found.rid),
      ]);
      const vm = url.searchParams.get('view');
      return html(roomPage(siteFor(mine, !!owner?.site_mode), found.room, vm === 'grid' ? 'grid' : vm === 'board' ? 'board' : undefined, url.searchParams.has('kept'), provMap, collaborators, critiques), 200, !!me);
    }
    if (parts.length === 3 && parts[2] === 'og.png') {
      const found = await roomWithId(parts[0], parts[1]);
      if (!found) return fail(404, 'That room isn’t public.');
      const collaborators = await collab.collaboratorsForRoom(found.rid);
      return new Response(await roomOgPNG(found.room, collaborators) as BodyInit, { headers: { 'content-type': 'image/png', 'cache-control': CACHE.feed, 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*', 'content-security-policy': "default-src 'none'; sandbox" } });
    }
    // Drop-in room embed: zero scripts, frame-ancestors *, links back to the room.
    if (parts[2] === 'embed' && parts.length === 3) {
      const r = await room(parts[0], parts[1]);
      return r ? framed(roomEmbedPage(s, r)) : fail(404, 'That room isn’t public.');
    }
    // A project's process, and what carries it elsewhere: a card to embed, a badge, the picture its link unfurls as.
    if (parts[2] === 'process' && (parts.length === 3 || parts.length === 4)) {
      const p = await processOf(parts[0], parts[1]);
      if (!p) return parts.length === 3 ? missing(parts[0], parts[1]) : fail(404, 'That process isn’t public.');
      if (parts.length === 3) return html(processPage(mine, p), 200, !!me);
      if (parts[3] === 'embed') return framed(embedPage(s, p));
      if (parts[3] === 'badge.svg') return new Response(badgeSVG(p), { headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': CACHE.feed, 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } });
      if (parts[3] === 'og.png') return new Response(await ogPNG(p) as BodyInit, { headers: { 'content-type': 'image/png', 'cache-control': CACHE.feed, 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*', 'content-security-policy': "default-src 'none'; sandbox" } });
      return fail(404, 'There is nothing at that address.');
    }
    if (parts.length === 3) {
      const found = await blockViewWithRoomId(parts[0], parts[1], parts[2]);
      if (!found) return missing(parts[0], parts[1]);
      const [owner, prov] = await Promise.all([
        sitePreview ? Promise.resolve(null) : one<User>('SELECT * FROM users WHERE handle = ?', found.view.room.handle),
        provenance.forBlock(found.rid, found.view.room.handle, found.view.room.slug, found.view.block),
      ]);
      return html(blockPage(siteFor(mine, !!owner?.site_mode), found.view, url.searchParams.has('kept'), prov), 200, !!me);
    }
    return html(notFoundPage(s), 404);
  }

  const redactPath = (p: string) => p.replace(/^(\/report)?\/s\/[^/]+/, '$1/s/…').replace(/^(\/api)?\/join\/[^/]+/, '$1/join/…');

  async function handle(req: Request): Promise<Response> {
    const started = clock(), ctx: { ip: string; user?: string } = { ip: ipOf(req) };
    seen.set(req, ctx);
    let res: Response, path = '';
    try {
      const url = new URL(req.url);
      path = url.pathname;
      const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
      if (req.method === 'OPTIONS') res = new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE' } });
      else res = parts[0] === 'api' ? await api(req, parts.slice(1), url) : await site(req, parts, url);
      // Anything a browser may keep gets a tag made from what it says, so asking again costs a 304 and no body.
      if (res.status === 200 && (req.method === 'GET' || req.method === 'HEAD') && res.headers.get('cache-control')?.startsWith('public') && !res.headers.has('etag')) {
        const etag = `"${(await sha256(await res.clone().arrayBuffer())).slice(0, 20)}"`;
        res.headers.set('etag', etag);
        if (matches(req, etag)) res = new Response(null, { status: 304, headers: res.headers });
      }
    } catch (e) {
      if (e instanceof Fail) res = json({ error: e.message, ...e.extra }, e.status, e.headers);
      else if (e instanceof URIError) res = json({ error: 'That address isn’t valid.' }, 400);
      else {
        log(JSON.stringify({ t: iso(), level: 'error', path: redactPath(path), error: e instanceof Error ? e.message : String(e) }));
        res = json({ error: 'Something went wrong on our side.' }, 500);
      }
    }
    // Over HTTPS, browsers are told to never try this address any other way.
    if (req.url.startsWith('https:')) { try { res.headers.set('strict-transport-security', 'max-age=31536000'); } catch { /* headers that can't be changed */ } }
    // One line per request. The path without its query (links from emails carry their token there), no headers,
    // no bodies, and the caller's address only as a short hash: enough to see one caller's requests together.
    // The address of a page shared by link or invite token is its permission, so the log keeps only that it was one.
    path = redactPath(path);
    log(JSON.stringify({ t: iso(started), method: req.method, path, status: res.status, ms: clock() - started, ip: (await sha256(ctx.ip)).slice(0, 12), ...(ctx.user ? { user: ctx.user } : {}) }));
    return res;
  }
  // In a browser the session is a cookie; web.ts turns it into the token everything above already reads.
  return withWeb(handle, { files: opts.webApp, site: /^https?:\/\//i.test(env.SITE_URL ?? '') ? env.SITE_URL!.replace(/\/+$/, '') : '', log, now: clock });
}
