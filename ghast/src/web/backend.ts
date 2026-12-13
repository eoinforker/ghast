// Ghast in a browser: what the main process is to the desktop app, this
// file is to the web app. The windows (src/renderer) ask for things through
// `window.ghast.call(...)`; on a computer Electron's main process answers
// from a folder of files, here this answers from the account, over HTTP.
//
// The archive on screen is the account's private copy (the same records
// the desktop apps sync), kept in this browser's IndexedDB so it opens at
// once and a dropped connection changes nothing but one quiet line. What
// is done here is stamped and sent by the same rules as on a computer
// (src/core/sync.ts); the session is a cookie the page can't read.
//
// What needs a computer (capturing the screen, recording, a repository, a
// followed folder, Figma versions, the island) isn't here. Those calls
// answer with one plain sentence, and the windows don't offer them.

import { ROOMS_KEY, Room, roomContext, roomEntries } from '../core/rooms';
import { FILES, FileRef, Local, SyncState, Wire, apply, diff, newState, outbox, sent, unnamed, waiting, wireOf } from '../core/sync';
import type { SyncStatus } from '../core/syncstatus';
import { statusLine } from '../core/syncstatus';
import { frameName } from '../core/frame';
import { EXAMPLE_PROJECTS } from '../core/examples';
import { DEFAULT_SETTINGS, Entry, KIND_LABEL, ProfileFont, ProjectMeta, Settings, Shared, ThemeBoard, byName, byTime, cleanProfile, displayTitle, filesOf, isImageFile, isRawFilename, isVideoFile, iso, newEntry, validProfileBanner, validProfileFont, validProfilePicture, validProjectName, validTiny } from '../core/types';
import { Canvas, shareableCanvas } from '../core/board';
import * as store from './store';
import { onPhone, shell } from './shell';
import { applyLook, cleanAppearance, cleanCustomTheme } from '../core/look';
import { groupFolder } from '../core/folders';
import { EmbedFacts, entryFields, fetchable, fromOEmbed } from '../core/embed';
import { validHex } from '../core/cover';
import { toHex } from './hash';
import { teamPathOK } from '../core/teams';
import { MAX_VOICE, MIN_VOICE, voiceOf, wavSeconds } from '../core/voice';
import { readPictureNote, writePictureNote } from '../core/picmeta';
import { ArenaIO, importChannel } from '../core/arena';

declare const __GHAST_VERSION__: string;

type Code = 'unreachable' | 'signed-out' | 'missing' | 'refused';
const trouble = (message: string, code: Code, more: Record<string, unknown> = {}) => Object.assign(new Error(message), { code, more });
const fault = (e: unknown) => ({ error: e instanceof Error ? e.message : 'Something went wrong.', ...(typeof (e as any)?.code === 'string' ? { code: (e as any).code as string } : {}) });
/** What is said, once, in place of anything that needs a computer. */
export const NEEDS_COMPUTER = 'That needs Ghast on a computer.';

const CHUNK = 8 * 1024 * 1024, FILE_MAX = 200 * 1024 * 1024, PICTURE_MAX = 10 * 1024 * 1024;
const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };
const HASH = /^[a-f0-9]{64}$/;
const extOf = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? '').toLowerCase();
const slug = (title: string) => title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'room';
const text = (v: unknown, n: number) => typeof v === 'string' ? v.slice(0, n) : '';
const addr = (v: unknown) => typeof v === 'string' && /^[\w-]{1,80}$/.test(v) ? v : '';
const webLink = (v: unknown) => { if (typeof v !== 'string') return ''; try { return /^https?:$/.test(new URL(v).protocol) ? v : ''; } catch { return ''; } };
const hashBytes = async (bytes: ArrayBuffer) => toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
export const keepWhy = (e: Pick<Entry, 'rationale' | 'keptAt'>, words: string, now: number): Partial<Entry> => {
  const why = String(words ?? '').trim().slice(0, 4000);
  if (!why) return { rationale: '' };
  return { rationale: why, ...(e.keptAt && e.rationale?.trim() ? {} : { keptAt: iso(new Date(now)) }) };
};

// MARK: What is held

export type Phase = 'boot' | 'gate' | 'app';
interface Account { handle: string; name: string }
const fresh = (): Settings => ({ ...DEFAULT_SETTINGS, ai: { provider: 'none' }, onboarded: true, examples: false, sync: true });
const archive = { entries: [] as Entry[], projects: [] as ProjectMeta[], themes: byName<ThemeBoard>(), settings: fresh() };
let account: Account | null = null;
let phase: Phase = 'boot';
let csrf = '';
/** The website's address, when the service knows one: where the download page is. */
let site = '';
/** Why the sign-in page is showing, when it is not simply the first visit. */
let gateNote = '';
let st: SyncState | undefined;
let status: SyncStatus = { state: 'off' };
/** The files added in this browser, and an address for each that a picture can be drawn from. */
const blobs = new Map<string, Blob>(), urls = new Map<string, string>();
/** Deleted blocks that can still be put back. */
const bin: Entry[][] = [];
const listeners = new Map<string, Set<(...a: any[]) => void>>();
const phaseListeners = new Set<() => void>();

const emit = (channel: string, ...args: unknown[]) => { for (const fn of listeners.get(channel) ?? []) fn(...args); };
const setPhase = (p: Phase) => { phase = p; for (const fn of phaseListeners) fn(); };
const rooms = (): Room[] => archive.themes[ROOMS_KEY]?.groups ?? [];

function snapshot() {
  // The windows get a copy, as they do from the main process: nothing they hold is the truth, and a change is a new object.
  const copy = structuredClone({ entries: archive.entries, projects: archive.projects, themes: { ...archive.themes }, settings: { ...archive.settings, service: undefined } });
  return {
    ...copy, platform: 'web', gesture: '', doubleTap: false, shortcut: '', version: typeof __GHAST_VERSION__ === 'string' ? __GHAST_VERSION__ : '', archivePath: '',
    screenAccess: false, accessibility: false, fullscreen: false, keeping: 'none' as const,
    account: account ? { url: location.origin, handle: account.handle, name: account.name } : null, serviceURL: location.origin, sessionEnded: false, sync: status,
  };
}

/** Every project that holds something or was made by hand is listed, and the one new things land in exists. */
function tidy() {
  const known = new Set(archive.projects.map(p => p.name));
  for (const e of archive.entries) if (!known.has(e.project)) { known.add(e.project); archive.projects.push({ name: e.project }); }
  if (!known.has(archive.settings.currentProject)) {
    const first = archive.projects.find(p => !p.archived);
    if (first) archive.settings.currentProject = first.name; else archive.projects.push({ name: archive.settings.currentProject });
  }
}

// Written down as soon as it changes, one write at a time: a tab closed or reloaded the moment after a change still has it
// next time. Changes made while a write is under way are written once it is done, together.
let saving: Promise<unknown> | null = null, dirty = false, held = true;
const written = () => ({ entries: archive.entries, projects: archive.projects, themes: { ...archive.themes }, settings: archive.settings });
function keep() {
  if (!held) return;
  if (saving) { dirty = true; return; }
  saving = store.set('archive', written()).finally(() => { saving = null; if (dirty) { dirty = false; keep(); } });
}
function look() {
  applyLook(document.documentElement, archive.settings.appearance, archive.settings.customTheme);
}
/** Something changed here: remember it, show it, and send it soon. */
function changed(send = true) { tidy(); keep(); look(); emit('state', snapshot()); if (send) poke(); }

// MARK: Talking to the service

async function req<T = any>(method: string, pathname: string, body?: unknown, raw?: { bytes: Blob | ArrayBuffer; type: string }, again = true, timeoutMs = 25_000): Promise<T> {
  const safe = method === 'GET' || method === 'HEAD';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(pathname, {
      method, credentials: 'same-origin', cache: 'no-store', signal: ctrl.signal,
      headers: { ...(!safe && csrf ? { 'x-ghast-csrf': csrf } : {}), ...(raw ? { 'content-type': raw.type } : body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: raw ? raw.bytes : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch { throw trouble('Ghast couldn’t reach the service. Check your connection.', 'unreachable'); }
  finally { clearTimeout(timer); }
  const data: any = await res.json().catch(() => ({}));
  // The page's proof may be from before the password changed in another tab: ask for the one that goes with the session now, once.
  if (res.status === 403 && data.csrf && again) { await hello(); return req(method, pathname, body, raw, false); }
  if (res.status === 401 && account && !pathname.startsWith('/api/web/')) { sessionOver(); throw trouble('You’ve been signed out. Sign in again.', 'signed-out'); }
  if (res.status === 429) throw trouble(data.error || 'Too many tries. Wait a little and try again.', 'refused', data);
  if (!res.ok) throw trouble(data.error || `The service answered ${res.status}.`, res.status === 404 || res.status === 410 ? 'missing' : res.status >= 500 && res.status !== 501 ? 'unreachable' : 'refused', data);
  return data;
}

/** Asks the service who this browser is signed in as. It also hands over the proof that later changes must carry. */
async function hello(): Promise<{ signedIn: boolean; handle?: string; name?: string; ended?: boolean }> {
  const r = await req<any>('GET', '/api/web/session', undefined, undefined, false);
  site = typeof r.site === 'string' ? r.site : '';
  csrf = r.signedIn && typeof r.csrf === 'string' ? r.csrf : '';
  return r;
}

/** The service ended this browser's session (signed out everywhere, a new password, ninety days). What it kept here goes with it. */
let ending = false;
async function sessionOver() {
  if (ending) return;
  ending = true;
  try { sessionStorage.setItem('ghast.ended', '1'); } catch { /* private mode */ }
  // No session is needed to be told to let go of what the browser cached.
  await fetch('/api/web/logout', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => {});
  await forget();
  // The service clears this site's storage on the way out (Clear-Site-Data); that this browser has been signed in is
  // written back, so the sign-in page welcomes it back.
  remember();
  location.replace('/app/');
}
const remember = () => { try { localStorage.setItem(RETURNING, '1'); } catch { /* private window */ } };
/** A worker that is installing, once it has installed or failed, or after two seconds. */
function settled(w: ServiceWorker) {
  return new Promise<void>(done => {
    const now = () => w.state === 'installed' || w.state === 'activated' || w.state === 'redundant';
    if (now()) return done();
    w.addEventListener('statechange', () => { if (now()) done(); });
    setTimeout(done, 2000);
  });
}
/** Tells the worker to let go of what it keeps, and waits for it to say so, or for two seconds. */
function told(w: ServiceWorker) {
  return new Promise<void>(done => {
    const heard = (e: MessageEvent) => { if (e.data === 'forgotten') { navigator.serviceWorker.removeEventListener('message', heard); done(); } };
    navigator.serviceWorker.addEventListener('message', heard);
    w.postMessage('forget');
    setTimeout(() => { navigator.serviceWorker.removeEventListener('message', heard); done(); }, 2000);
  });
}
async function forget() {
  held = false; dirty = false; clearTimeout(timer); clearInterval(every);
  await saving?.catch(() => {});
  await store.wipe();
  // Only one thing stays: that this browser has been signed in before (no name, no handle), so it is welcomed back.
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('ghast.') && k !== RETURNING) localStorage.removeItem(k); } catch { /* none kept */ }
  // The worker goes first, so nothing it would keep on the way out comes back: it is registered again on signing in.
  // A worker still installing finishes first (or it would keep the page after the cache was emptied); the one in
  // charge is told to let go, and is waited for until it says its cache is gone.
  try {
    await Promise.all((await navigator.serviceWorker?.getRegistrations() ?? []).map(async r => {
      const coming = r.installing ?? r.waiting;
      if (coming) await settled(coming);
      if (r.active) await told(r.active);
      await r.unregister();
    }));
  } catch { /* no worker here */ }
  // Then the caches, until none is left: a request on its way can still be answered as this runs.
  try { for (let i = 0; i < 5; i++) { const keys = await caches.keys(); if (!keys.length) break; await Promise.all(keys.map(k => caches.delete(k))); } } catch { /* no caches here */ }
  for (const u of urls.values()) URL.revokeObjectURL(u);
}

// MARK: Files

const fileOf = (name: string): FileRef | null => st?.files[name] ?? st?.remote[name] ?? null;
/** Where a picture or film can be drawn from: what this browser holds, or the account's own copy, which only this session can read. */
export function mediaURL(name: string): string {
  if (!name) return '';
  if (name.startsWith('demo-')) return exampleURL(name);
  const here = urls.get(name);
  if (here) return here;
  const ref = fileOf(name);
  return ref ? `/api/sync/file/${ref.hash}` : '';
}
async function bytesOf(name: string): Promise<Blob | null> {
  const here = blobs.get(name);
  if (here) return here;
  const ref = fileOf(name);
  if (!ref) return null;
  try { const r = await fetch(`/api/sync/file/${ref.hash}`, { credentials: 'same-origin' }); return r.ok ? await r.blob() : null; } catch { return null; }
}
const newName = (ext: string, at = new Date()) => `${iso(at).replace(/[-:]/g, '').replace('T', '-').replace('Z', '')}-${Math.random().toString(36).slice(2, 7).padEnd(5, '0')}.${ext.replace(/^\./, '') || 'bin'}`;
async function keepFile(name: string, blob: Blob) {
  blobs.set(name, blob); urls.set(name, URL.createObjectURL(blob));
  // If the browser won't keep it (a full disk, private browsing), it is still here until the tab closes, and is sent as soon as it can be.
  await store.putFile(name, blob).catch(() => {});
}
function dropFiles(removed: Entry[], keepToo: Entry[] = []) {
  const still = new Set([...archive.entries, ...keepToo].flatMap(filesOf));
  for (const f of removed.flatMap(filesOf)) if (!still.has(f)) letFileGo(f);
}
function letFileGo(name: string) { const u = urls.get(name); if (u) URL.revokeObjectURL(u); urls.delete(name); blobs.delete(name); store.dropFile(name); }

/** Files chosen, dropped or pasted, each kept as what it is: a picture, a film, words. */
const dropped = new Map<string, File>();
let dropN = 0;
export function tokenFor(file: File): string { const t = `web-file:${++dropN}`; dropped.set(t, file); return t; }
const UPLOAD_MAX_DIM = 2200;
const UPLOAD_KEEP_BYTES = 1_400_000;
const OPTIMIZABLE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp']);
const SKIP_OPTIMIZE_MIME = new Set(['image/gif', 'image/svg+xml', 'image/heic', 'image/heif', 'image/avif']);

async function isAnimatedWebP(file: File): Promise<boolean> {
  try {
    const head = new Uint8Array(await file.slice(0, 21).arrayBuffer());
    return head.length >= 21
      && head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 // RIFF
      && head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50 // WEBP
      && head[12] === 0x56 && head[13] === 0x50 && head[14] === 0x38 && head[15] === 0x58 // VP8X
      && (head[20] & 0x02) !== 0; // Animation flag
  } catch {
    return false;
  }
}

async function encodeCanvas(
  canvas: OffscreenCanvas | HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob | null> {
  try {
    if (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas) {
      return await canvas.convertToBlob(quality !== undefined ? { type, quality } : { type });
    }
    return await new Promise<Blob | null>(resolve => {
      (canvas as HTMLCanvasElement).toBlob(resolve, type, quality);
    });
  } catch {
    return null;
  }
}

function canvasHasTransparency(
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
  width: number,
  height: number,
): boolean {
  try {
    const { data } = ctx.getImageData(0, 0, width, height);
    const totalPixels = width * height;
    const step = totalPixels > 250_000 ? Math.max(1, Math.floor(totalPixels / 250_000)) : 1;
    const byteStep = step * 4;
    for (let i = 3; i < data.length; i += byteStep) {
      if (data[i] < 255) return true;
    }
    return false;
  } catch {
    return true;
  }
}

/**
 * Downscales and re-encodes oversized static raster uploads (jpg/jpeg/png/webp) before keeping and syncing.
 * Small or already-optimized images are returned untouched; gif, svg, heic, avif, animated webp and videos are never touched.
 */
export async function optimizeUploadImage(
  file: File,
): Promise<{ blob: Blob; ext: string; width?: number; height?: number } | null> {
  const mime = (file.type || '').split(';')[0].trim().toLowerCase();
  if (SKIP_OPTIMIZE_MIME.has(mime)) return null;
  const ext = extOf(file.name) || EXT[mime] || (mime === 'image/jpg' ? 'jpg' : '');
  if (!OPTIMIZABLE_EXT.has(ext)) return null;
  if (ext === 'webp' && await isAnimatedWebP(file)) return null;
  if (typeof createImageBitmap !== 'function') return null;

  let bmp: ImageBitmap | null = null;
  let canvas: OffscreenCanvas | HTMLCanvasElement | null = null;
  try {
    bmp = await createImageBitmap(file);
    const natW = bmp.width, natH = bmp.height;
    if (!natW || !natH) return null;

    const maxSide = Math.max(natW, natH);
    if (maxSide <= UPLOAD_MAX_DIM && file.size <= UPLOAD_KEEP_BYTES) {
      return { blob: file, ext, width: natW, height: natH };
    }

    const scale = maxSide > UPLOAD_MAX_DIM ? UPLOAD_MAX_DIM / maxSide : 1;
    const width = Math.max(1, Math.round(natW * scale));
    const height = Math.max(1, Math.round(natH * scale));

    let ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null;
    if (typeof OffscreenCanvas === 'function' && typeof OffscreenCanvas.prototype?.convertToBlob === 'function') {
      try {
        const oc = new OffscreenCanvas(width, height);
        const ocCtx = oc.getContext('2d');
        if (ocCtx) { canvas = oc; ctx = ocCtx; }
      } catch { /* fall back to DOM canvas */ }
    }
    if (!canvas && typeof document !== 'undefined') {
      const el = document.createElement('canvas');
      el.width = width;
      el.height = height;
      const elCtx = el.getContext('2d');
      if (elCtx) { canvas = el; ctx = elCtx; }
    }
    if (!canvas || !ctx) return { blob: file, ext, width: natW, height: natH };

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, width, height);

    const isPng = ext === 'png' || mime === 'image/png';
    let out: Blob | null = null;
    let outExt = ext;

    if (isPng) {
      const webp = await encodeCanvas(canvas, 'image/webp', 0.88);
      if (webp && webp.type === 'image/webp') {
        out = webp;
        outExt = 'webp';
      } else if (!canvasHasTransparency(ctx, width, height)) {
        const jpg = await encodeCanvas(canvas, 'image/jpeg', 0.88);
        if (jpg && jpg.type === 'image/jpeg') { out = jpg; outExt = 'jpg'; }
      } else {
        const png = await encodeCanvas(canvas, 'image/png');
        if (png && png.type === 'image/png') { out = png; outExt = 'png'; }
      }
    } else {
      const webp = await encodeCanvas(canvas, 'image/webp', 0.86);
      if (webp && webp.type === 'image/webp') {
        out = webp;
        outExt = 'webp';
      } else {
        const hasAlpha = ext === 'webp' && canvasHasTransparency(ctx, width, height);
        if (!hasAlpha) {
          const jpg = await encodeCanvas(canvas, 'image/jpeg', 0.88);
          if (jpg && jpg.type === 'image/jpeg') { out = jpg; outExt = 'jpg'; }
        }
      }
    }

    if (out && out.size > 0 && out.size < file.size * 0.92) {
      return { blob: out, ext: outExt, width, height };
    }
    return { blob: file, ext, width: natW, height: natH };
  } catch {
    return null;
  } finally {
    bmp?.close();
    if (canvas) { canvas.width = 0; canvas.height = 0; }
  }
}

async function importFile(file: File, project: string): Promise<Entry | null> {
  if (!file || file.size > FILE_MAX) return null;
  const name = file.name || 'Pasted', ext = extOf(name) || EXT[file.type] || '', when = file.lastModified && file.name ? new Date(file.lastModified) : new Date();
  let e: Entry;
  if (isImageFile(`x.${ext}`)) {
    e = newEntry('capture', project, when);
    try { const note = readPictureNote(new Uint8Array(await file.arrayBuffer())); if (note) e.rationale = note; } catch { /* unread metadata */ }
    const opt = await optimizeUploadImage(file);
    const storedBlob = opt?.blob ?? file;
    const storedExt = opt?.ext || ext;
    e.imageFile = newName(storedExt, when);
    await keepFile(e.imageFile, storedBlob);
    if (opt?.width && opt?.height) {
      e.width = opt.width;
      e.height = opt.height;
    } else {
      try { const bmp = await createImageBitmap(storedBlob); try { e.width = bmp.width; e.height = bmp.height; } finally { bmp.close(); } } catch { /* a kind this browser can't draw */ }
    }
  } else if (isVideoFile(`x.${ext}`)) {
    e = newEntry('recording', project, when); e.mediaFile = newName(ext, when); await keepFile(e.mediaFile, file);
  } else if (['txt', 'md', 'markdown'].includes(ext) && file.size < 400_000) {
    e = newEntry('text', project, when); e.body = await file.text();
  } else { e = newEntry('note', project, when); e.body = name; }
  if (file.name) e.label = name.replace(/\.[^.]+$/, '');
  e.origin = 'import';
  archive.entries.push(e);
  return e;
}
async function importAll(files: File[], project: string): Promise<number> {
  let n = 0;
  for (const f of files) if (await importFile(f, project)) n++;
  if (n) changed();
  return n;
}
const DIRECT_IMAGE_PATH = /\.(jpe?g|png|webp|gif|avif)$/i;

/** True when a web URL's pathname ends with a direct raster image extension (ignoring query/hash). */
export function isDirectImageUrl(u: string): boolean {
  if (!u) return false;
  try {
    const parsed = new URL(u);
    return /^https?:$/.test(parsed.protocol) && DIRECT_IMAGE_PATH.test(parsed.pathname);
  } catch {
    return false;
  }
}

function filenameFromUrl(u: string, ext: string): { fileName: string; cleanTitle: string } {
  let seg = '';
  try {
    const parts = new URL(u).pathname.split('/').filter(Boolean);
    const last = parts[parts.length - 1] ?? '';
    try { seg = decodeURIComponent(last); } catch { seg = last; }
  } catch { /* fallback below */ }
  const stem = seg.replace(/\.[^.]+$/, '').replace(/[\\/]+/g, ' ').trim();
  const fileName = `${(stem || 'image').slice(0, 120)}.${ext}`;
  const clean = stem.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
  const cleanTitle = clean && !isRawFilename(stem) ? clean : '';
  return { fileName, cleanTitle };
}

async function keepOptimizedPicture(
  blob: Blob,
  type: string,
  ext: string,
  createdAt: string,
  fileName: string,
): Promise<{ name: string; width?: number; height?: number }> {
  const file = new File([blob], fileName, { type });
  const opt = await optimizeUploadImage(file);
  const storedBlob = opt?.blob ?? blob;
  const storedExt = opt?.ext || ext;
  const name = newName(storedExt, new Date(createdAt));
  await keepFile(name, storedBlob);
  let width = opt?.width, height = opt?.height;
  if (!width || !height) {
    try {
      const bmp = await createImageBitmap(storedBlob);
      try { width = bmp.width; height = bmp.height; } finally { bmp.close(); }
    } catch { /* unread */ }
  }
  return { name, width, height };
}

/**
 * A kept link, read as the thing itself through the service's narrow relay (service/src/embed.ts): direct image URLs
 * become full-bleed captures with their source URL intact; webpages keep their title, author, source, date and an
 * optimized copy of their thumbnail. A moment later: the save never waits.
 */
async function enrich(id: string) {
  const e = archive.entries.find(x => x.id === id);
  if (!e || !e.link || !account || !fetchable(e.link)) return;
  if (isDirectImageUrl(e.link) && !e.imageFile) {
    try {
      const res = await fetch(`/api/embed/picture?u=${encodeURIComponent(e.link)}`, { credentials: 'same-origin', cache: 'no-store' });
      const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), ext = EXT[type];
      if (res.ok && ext) {
        const blob = await res.blob();
        const now = archive.entries.find(x => x.id === id);
        if (!now || now.imageFile || !blob.size) return;
        const { fileName, cleanTitle } = filenameFromUrl(now.link, ext);
        const kept = await keepOptimizedPicture(blob, type, ext, now.createdAt, fileName);
        now.imageFile = kept.name;
        if (kept.width && kept.height) { now.width = kept.width; now.height = kept.height; }
        now.kind = 'capture';
        if (!now.title && cleanTitle) now.title = cleanTitle;
        if (now.label && (now.label === now.link || now.label === now.link.replace(/^https?:\/\//i, ''))) delete now.label;
        if (!now.sourceApp) { try { now.sourceApp = new URL(now.link).hostname.replace(/^www\./, ''); } catch { /* ignore */ } }
        changed();
        return;
      }
    } catch { /* fall back to normal embed lookup */ }
  }
  let f: EmbedFacts;
  try { f = await req<EmbedFacts>('GET', `/api/embed?url=${encodeURIComponent(e.link)}`); } catch { return; }
  const now = archive.entries.find(x => x.id === id);
  if (!now || (!f.title && !f.thumbnail && !f.text)) return;
  const fields = entryFields(now.link, fromOEmbedSafe(f));
  now.embed = fields.embed;
  if (fields.title && !now.title) now.title = fields.title;
  if (fields.sourceApp && !now.sourceApp) now.sourceApp = fields.sourceApp;
  if (fields.body && !now.body) now.body = fields.body;
  if (f.thumbnail && !now.imageFile && fetchable(f.thumbnail)) {
    try {
      const res = await fetch(`/api/embed/picture?u=${encodeURIComponent(f.thumbnail)}`, { credentials: 'same-origin', cache: 'no-store' });
      const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), ext = EXT[type];
      if (res.ok && ext) {
        const blob = await res.blob();
        const cur = archive.entries.find(x => x.id === id);
        if (cur && !cur.imageFile && blob.size) {
          const kept = await keepOptimizedPicture(blob, type, ext, cur.createdAt, `thumbnail.${ext}`);
          cur.imageFile = kept.name;
          if (kept.width && kept.height) { cur.width = kept.width; cur.height = kept.height; }
        }
      }
    } catch { /* the link stays as it was kept */ }
  }
  changed();
}
/** What the relay said, kept only as core/embed.ts keeps an answer. */
const fromOEmbedSafe = (f: EmbedFacts): EmbedFacts => ({ ...fromOEmbed({ title: f.title, author_name: f.author, author_url: f.authorLink, thumbnail_url: f.thumbnail, provider_name: f.site, upload_date: f.date, duration: f.duration }), ...(typeof f.text === 'string' ? { text: f.text.slice(0, 2000) } : {}) });

/** The browser's own file chooser. It must be opened in the same breath as the click that asked for it. */
function choose(accept = '', many = true, camera = false, folder = false): Promise<File[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file'; input.multiple = many; if (accept) input.accept = accept;
    if (folder) input.setAttribute('webkitdirectory', '');
    // On a phone, the camera itself rather than the library of what it already took.
    if (camera) input.setAttribute('capture', 'environment');
    input.style.display = 'none';
    const done = (files: File[]) => { input.remove(); resolve(files); };
    input.addEventListener('change', () => done([...(input.files ?? [])]));
    input.addEventListener('cancel', () => done([]));
    document.body.appendChild(input);
    input.click();
  });
}
function download(blob: Blob, name: string) {
  const a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url; a.download = name; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
async function asPNG(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob;
  const bmp = await createImageBitmap(blob), c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height; c.getContext('2d')!.drawImage(bmp, 0, 0);
  return new Promise((resolve, reject) => c.toBlob(b => b ? resolve(b) : reject(new Error('That picture couldn’t be copied.')), 'image/png'));
}
async function copyText(t: string) {
  try { await navigator.clipboard.writeText(t); }
  catch {
    const el = document.createElement('textarea'); el.value = t; el.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(el); el.select();
    try { document.execCommand('copy'); } finally { el.remove(); }
  }
}
const copyPicture = async (blob: Blob) => navigator.clipboard.write([new ClipboardItem({ 'image/png': await asPNG(blob) })]);
const isPNG = (b: ArrayBuffer) => b.byteLength >= 8 && new DataView(b).getUint32(0) === 0x89504e47;

// MARK: The example

// Glasshouse, the example project, as the desktop app ships it: its blocks and small copies of its pictures are the
// app's own files (build.mjs), never the account's. Its blocks are marked as examples, so they are never sent, never
// counted as the person's work, and one action takes them out again.
const EXAMPLE = '/app/example/';
const exampleURL = (name: string) => EXAMPLE + name.replace(/^demo-/, '').replace(/\.\w+$/, '.webp');
async function putExample(): Promise<number> {
  let list: Entry[];
  try { const r = await fetch(`${EXAMPLE}glasshouse.json`, { cache: 'no-cache' }); if (!r.ok) throw new Error(); list = await r.json(); }
  catch { throw trouble('The example couldn’t be opened. Check your connection.', 'unreachable'); }
  const have = new Set(archive.entries.map(e => e.id)), add = list.filter(e => e && typeof e.id === 'string' && !have.has(e.id)).map(e => ({ ...e, example: true }));
  archive.entries.push(...add);
  for (const x of EXAMPLE_PROJECTS.filter(x => list.some(e => e.project === x.name))) {
    const p = archive.projects.find(p => p.name === x.name);
    if (!p) archive.projects.unshift(structuredClone(x)); else if (!archive.entries.some(e => e.project === x.name && !e.example)) p.example = true;
  }
  archive.settings.examples = true;
  archive.settings.started = { ...archive.settings.started, example: true };
  changed();
  return add.length;
}
function takeOutExample(): number {
  const gone = archive.entries.filter(e => e.example);
  archive.entries = archive.entries.filter(e => !e.example);
  for (const p of [...archive.projects]) {
    if (!p.example) continue;
    if (archive.entries.some(e => e.project === p.name)) { delete p.example; if (/^An example project:/.test(p.about ?? '')) delete p.about; }
    else archive.projects = archive.projects.filter(x => x !== p);
  }
  archive.settings.examples = false;
  changed();
  return gone.length;
}

// MARK: Private sync, as src/main/sync.ts does it, with a browser's means

let running = false, again = false, timer: ReturnType<typeof setTimeout> | undefined, every: ReturnType<typeof setInterval> | undefined, reconciled = false, said = '';
const local = (): Local => archive;
const saveSync = () => { if (st && held) store.set('sync', st); };
function say(s: SyncStatus) {
  status = s;
  const line = `${s.state}|${statusLine(s)}`;
  if (line === said) return;
  said = line; emit('state', snapshot());
}
export function poke(delay = 900) { clearTimeout(timer); timer = setTimeout(() => { cycle().catch(() => {}); }, delay); }

/** Hashes the files this browser holds that the archive names and that haven't been hashed. */
async function hashFiles(s: SyncState) {
  const names = new Set<string>();
  for (const e of archive.entries) for (const f of filesOf(e)) names.add(f);
  for (const p of archive.projects) if (p.cover?.file) names.add(p.cover.file);
  for (const name of names) {
    const blob = blobs.get(name);
    if (!blob) { delete s.files[name]; continue; }
    if (s.files[name]?.size === blob.size) continue;
    try { s.files[name] = { hash: await hashBytes(await blob.arrayBuffer()), size: blob.size, mtime: 0 }; } catch { delete s.files[name]; }
  }
  for (const name of Object.keys(s.files)) if (!names.has(name)) delete s.files[name];
}

async function cycle(): Promise<void> {
  if (running) { again = true; return; }
  if (!account || !st) return;
  running = true;
  try {
    if (!csrf) { const who = await hello(); if (!who.signedIn) { sessionOver(); return; } }
    const s = st;
    // A browser that has never agreed anything with the account reads the account first: what is there wins over the defaults this page started with.
    const first = s.cursor === '0' && !Object.keys(s.recs).length;
    if (!first) { await hashFiles(s); if (diff(s, wireOf(local(), fileOf), Date.now())) saveSync(); }
    if (waiting(s)) say({ state: 'sending', sending: waiting(s) }); else if (first) say({ state: 'receiving' });
    await pull(s, first);
    await push(s);
    if (!reconciled) { await upload(s, named(s), true); reconciled = true; }
    for (const h of unnamed(s, Object.keys(s.up))) { await req('DELETE', `/api/sync/blobs/${h}`).catch((e: any) => { if (e?.code !== 'missing') throw e; }); delete s.up[h]; }
    saveSync();
    const sending = waiting(s);
    say(sending ? { state: 'sending', sending } : { state: 'idle', at: new Date().toISOString() });
  } catch (e: any) {
    saveSync();
    if (e?.code === 'signed-out') say({ state: 'off' });
    else if (e?.more?.full) say({ state: 'full', sending: st ? waiting(st) : 0 });
    else if (e?.code === 'unreachable' || !e?.code) say({ state: 'offline', sending: st ? waiting(st) : 0 });
    else say({ state: 'paused', note: typeof e?.message === 'string' ? e.message : undefined });
  } finally {
    running = false;
    if (again) { again = false; poke(); }
  }
}

async function pull(s: SyncState, first: boolean) {
  for (let page = 0; page < 10_000; page++) {
    const r = await req<{ records: Wire[]; cursor: string; more: boolean }>('GET', `/api/sync/pull?since=${encodeURIComponent(s.cursor)}`);
    const records = Array.isArray(r.records) ? r.records : [];
    if (records.length) {
      // Whatever was written here while the service was answering is stamped first, so it is weighed fairly against what arrived.
      if (!first) diff(s, wireOf(local(), fileOf), Date.now());
      const done = apply(s, local(), records, fileOf);
      if (done.changed) { dropFiles(done.dropped, bin.flat()); archive.themes = byName(archive.themes); changed(false); }
    }
    if (typeof r.cursor === 'string' && r.cursor) s.cursor = r.cursor;
    saveSync();
    if (!r.more) return;
  }
}

async function push(s: SyncState) {
  for (let round = 0; round < 2000; round++) {
    await hashFiles(s);
    const wire = wireOf(local(), fileOf);
    diff(s, wire, Date.now());
    const batch = outbox(s, wire);
    if (!batch.length) return;
    say({ state: 'sending', sending: waiting(s) });
    // Files first, so a record never names a picture the service doesn't have.
    const hashes = new Set<string>();
    for (const r of batch) for (const f of Object.values((r.fields[FILES] ?? {}) as Record<string, FileRef>)) hashes.add(f.hash);
    await upload(s, [...hashes].filter(h => !s.up[h]));
    const r = await req<{ refused?: { kind?: string; id?: string }[] }>('POST', '/api/sync/push', { device: s.device, records: batch });
    sent(s, batch, Array.isArray(r.refused) ? r.refused : []);
    saveSync();
  }
}
const named = (s: SyncState) => { const all = new Set<string>(); for (const sh of Object.values(s.recs)) if (!sh.g) for (const h of sh.f ?? []) all.add(h); return [...all]; };

/** Sends the files the account lacks, of those this browser holds. */
async function upload(s: SyncState, hashes: string[], all = false) {
  const byHash = new Map<string, string>();
  for (const [name, f] of Object.entries(s.files)) if (blobs.has(name)) byHash.set(f.hash, name);
  const mine = hashes.filter(h => byHash.has(h) && (all || !s.up[h]));
  for (let i = 0; i < mine.length; i += 500) {
    const part = mine.slice(i, i + 500);
    const { missing } = await req<{ missing: string[] }>('POST', '/api/sync/blobs/missing', { hashes: part });
    const lacks = new Set(Array.isArray(missing) ? missing : []);
    for (const h of part) {
      if (lacks.has(h)) {
        const blob = blobs.get(byHash.get(h)!)!, size = blob.size;
        if (size > FILE_MAX || size < 1) continue;
        const parts = Math.ceil(size / CHUNK);
        let have = new Set<number>();
        if (parts > 1) { try { const m = await req<{ have?: number[]; size?: number }>('GET', `/api/sync/blobs/${h}`); if (m.size === size) have = new Set(m.have ?? []); } catch (e: any) { if (e?.code !== 'missing') throw e; } }
        for (let n = 0; n < parts; n++) if (!have.has(n)) await req('PUT', `/api/sync/blobs/${h}/${n}?size=${size}`, undefined, { bytes: blob.slice(n * CHUNK, Math.min(size, (n + 1) * CHUNK)), type: 'application/octet-stream' });
      }
      s.up[h] = 1;
    }
  }
}

// MARK: Sharing, as src/main/online.ts does it

function saveRoom(id: string, patch: Partial<Room>) {
  archive.themes[ROOMS_KEY] = { groups: rooms().map(r => r.id === id ? { ...r, ...patch } : r), touched: true };
  changed();
}
/** Puts a room or project on its page: the pictures the service lacks first, then the blocks as one document. */
async function share(title: string, note: string, all: Entry[], address: string, how: 'public' | 'link', what: 'room' | 'project', board?: Canvas) {
  // A block marked never share is never on a shared page.
  const entries = all.filter(e => !e.neverShare);
  emit('share:progress', { phase: 'prepare', done: 0, total: entries.length });
  await hashFiles(st!);
  const files = new Map<string, { hash: string; name: string; type: string }>();
  const byHash = new Map<string, { hash: string; name: string; type: string }>();
  const frameFiles = new Map<string, { hash: string; name: string; type: string }>();
  let skipped = 0;
  const registerFile = (fileName: string) => {
    const ref = fileOf(fileName), type = TYPES[extOf(fileName)];
    if (!ref || !type || ref.size > PICTURE_MAX) return null;
    const item = { hash: ref.hash, name: fileName, type };
    if (!byHash.has(ref.hash)) byHash.set(ref.hash, item);
    return item;
  };
  for (const e of entries.slice(0, 500)) {
    if (e.imageFile) {
      const f = registerFile(e.imageFile);
      if (f) files.set(e.id, f); else skipped++;
    }
    if (e.frames?.length) {
      for (const fr of e.frames.slice(0, 12)) {
        if (fr.imageFile) {
          const f = registerFile(fr.imageFile);
          if (f) frameFiles.set(fr.imageFile, f);
        }
      }
    }
  }
  const hashes = [...byHash.keys()];
  const missing: string[] = [];
  for (let i = 0; i < hashes.length; i += 400) {
    const chunk = hashes.slice(i, i + 400);
    const res = await req<{ missing: string[] }>('POST', '/api/files/missing', { hashes: chunk });
    if (Array.isArray(res.missing)) missing.push(...res.missing);
  }
  const refused = new Set<string>();
  if (missing.length) {
    let done = 0;
    const total = missing.length;
    emit('share:progress', { phase: 'files', done: 0, total });
    const queue = [...missing];
    const worker = async () => {
      for (let h = queue.shift(); h; h = queue.shift()) {
        const f = byHash.get(h);
        if (!f) { done++; continue; }
        try {
          const bytes = await bytesOf(f.name);
          if (!bytes) { refused.add(h); }
          else {
            await req('PUT', `/api/files/${h}`, undefined, { bytes, type: f.type }, true, 20_000)
              .catch(() => { refused.add(h); });
          }
        } catch {
          refused.add(h);
        }
        done++;
        emit('share:progress', { phase: 'files', done, total });
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, missing.length) }, worker));
  }
  for (const [id, f] of files) if (refused.has(f.hash)) { files.delete(id); skipped++; }
  emit('share:progress', { phase: 'page', done: 1, total: 1 });
  const blocks = entries.map(e => {
    const seq = e.frames?.length ? e.frames.slice(0, 12).map(fr => {
      const f = fr.imageFile ? frameFiles.get(fr.imageFile) : null;
      return f && !refused.has(f.hash) ? { file: f.hash, ...(fr.name ? { name: fr.name } : {}) } : null;
    }).filter((x): x is { file: string; name?: string } => !!x) : undefined;
    return {
      id: e.id, title: displayTitle(e), why: e.via ? '' : e.rationale, kind: KIND_LABEL[e.kind], body: e.kind === 'text' || e.kind === 'note' || e.kind === 'decision' ? e.body : '',
      link: e.via ? '' : e.link, project: e.via ? '' : e.project, madeAt: e.createdAt, file: files.get(e.id)?.hash ?? '', w: e.width, h: e.height, via: e.via,
      ...(seq && seq.length > 1 ? { frames: seq } : {}),
      ...(e.stage ? { stage: e.stage } : {}),
      ...(e.links?.length ? { links: e.links } : {}),
      ...(e.via && how === 'public' && e.rationale.trim() ? { said: e.rationale.trim().slice(0, 280) } : {}),
    };
  });
  const r = await req<{ path: string; count: number; dropped?: number; visibility?: string }>('PUT', `/api/rooms/${address}`, { title, note, blocks, visibility: how, what, ...(board ? { board } : {}) }, undefined, true, 45_000);
  const url = location.origin + r.path;
  const pub: Shared = { slug: address, url, at: new Date().toISOString(), ...(how === 'link' ? { how: 'link' as const } : {}) };
  return { url, count: r.count, skipped, dropped: Number(r.dropped) || 0, how, pub };
}

// MARK: Are.na

// A channel brought in from Are.na (core/arena.ts). The app's page may ask nothing but this address, so Are.na is asked
// through the service's narrow pass-through (service/src/arena.ts): its API and its picture host, GET only. A token for
// a private channel goes with each request in its own header, on to Are.na; it is never kept, here or there.
let arenaRun: AbortController | null = null;
const ARENA_PICTURE_MAX = 40 * 1024 * 1024;
const arenaIO: ArenaIO = {
  get: (url, headers, signal) => {
    const { authorization, ...rest } = headers;
    const token = /^Bearer (.+)$/.exec(authorization ?? '')?.[1];
    return fetch(url, { headers: { ...rest, ...(token ? { 'x-arena-token': token } : {}) }, signal, cache: 'no-store', credentials: 'same-origin' });
  },
  async picture(url, at, signal) {
    const r = await fetch(`/api/arena/picture?u=${encodeURIComponent(url)}`, { signal, credentials: 'same-origin' });
    const type = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), ext = EXT[type];
    if (!r.ok || !ext) return null;
    const blob = await r.blob();
    if (!blob.size || blob.size > ARENA_PICTURE_MAX) return null;
    const name = newName(ext, at);
    await keepFile(name, new Blob([blob], { type: TYPES[ext] }));
    let width: number | undefined, height: number | undefined;
    try { const bmp = await createImageBitmap(blob); width = bmp.width; height = bmp.height; bmp.close(); } catch { /* a kind this browser can't draw */ }
    return { file: name, width, height };
  },
  have: () => { const m = new Map<number, string>(); for (const e of archive.entries) if (typeof e.arena?.id === 'number') m.set(e.arena.id, e.project); return m; },
  names: () => archive.projects.map(p => p.name),
  project: name => { if (!archive.projects.some(p => p.name === name)) { archive.projects.push({ name }); changed(); } },
  add: entries => { for (const e of entries) archive.entries.push(e); changed(); },
};

// MARK: What a window can ask for

type Handler = (...args: any[]) => unknown;
const no = () => ({ error: NEEDS_COMPUTER });
const guarded = (work: () => unknown): Promise<any> => Promise.resolve().then(work).catch(fault);

const api: Record<string, Handler> = {
  state: () => snapshot(),
  captionOver: () => {}, recheck: () => {}, showMain: () => {}, sessionSeen: () => {}, firstCaptureStep: () => {},

  // Entries
  update: (id: string, patch: Partial<Entry>) => { const e = archive.entries.find(x => x.id === id); if (!e) return null; Object.assign(e, patch); changed(); return structuredClone(e); },
  updateMany: (ids: string[], patch: Partial<Entry>) => { let n = 0; for (const e of archive.entries) if (ids.includes(e.id)) { Object.assign(e, patch); n++; } if (n) changed(); return n; },
  place: (places: { id: string; project: string }[]) => { const to = new Map(places.map(p => [p.id, p.project])); let n = 0; for (const e of archive.entries) if (to.has(e.id)) { e.project = to.get(e.id)!; n++; } if (n) changed(); return n; },
  move: (ids: string[], project: string) => api.updateMany(ids, { project }),
  // Deleting is not asked about, so it can be taken back: the pictures stay until the delete is too old to undo, or the tab closes.
  remove: (ids: string[]) => {
    const gone = archive.entries.filter(e => ids.includes(e.id));
    if (!gone.length) return 0;
    archive.entries = archive.entries.filter(e => !ids.includes(e.id));
    bin.push(gone);
    while (bin.length > 30) dropFiles(bin.shift()!, bin.flat());
    changed();
    return gone.length;
  },
  restore: (ids: string[]) => {
    const want = new Set(ids), have = new Set(archive.entries.map(e => e.id)), back: Entry[] = [];
    for (let i = bin.length - 1; i >= 0; i--) { back.push(...bin[i].filter(e => want.has(e.id) && !have.has(e.id))); bin[i] = bin[i].filter(e => !want.has(e.id)); if (!bin[i].length) bin.splice(i, 1); }
    if (!back.length) return 0;
    archive.entries.push(...back); changed();
    return back.length;
  },
  // In the Android app: the phone's camera or photo picker. What comes back opens the share sheet (phone.tsx).
  phonePhotos: (camera: unknown) => onPhone ? shell.photos(camera === true) : no(),
  addNote: (project: string, fields: Partial<Entry>) => {
    const e = newEntry(fields.kind ?? 'note', project);
    Object.assign(e, fields, { origin: 'manual' });
    archive.entries.push(e); changed();
    if (e.kind === 'link' && e.link) setTimeout(() => { enrich(e.id).catch(() => {}); }, 0);
    return structuredClone(e);
  },
  keepWhy: (id: string, why: string) => { const e = archive.entries.find(x => x.id === id); if (!e) return null; Object.assign(e, keepWhy(e, String(why ?? ''), Date.now())); changed(); return structuredClone(e); },

  // Projects
  createProject: (name: string) => {
    const n = String(name ?? '').trim();
    if (!validProjectName(n)) return false;
    if (!archive.projects.some(p => p.name === n)) archive.projects.push({ name: n });
    archive.settings.currentProject = n; changed();
    return true;
  },
  updateProject: (name: string, patch: Partial<ProjectMeta>) => {
    let p = archive.projects.find(x => x.name === name);
    if (!p) { p = { name }; archive.projects.push(p); }
    const renamed = patch.name && patch.name !== name && validProjectName(patch.name) ? patch.name.trim() : null;
    // Where a repository or a folder is, is a matter for a computer; a browser has neither.
    const { repo: _r, folders: _f, localOnly: _l, brand: _b, ...rest } = patch;
    Object.assign(p, rest, { name });
    if (renamed && !archive.projects.some(x => x.name === renamed)) {
      p.name = renamed;
      for (const e of archive.entries) if (e.project === name) e.project = renamed;
      if (validProjectName(name) && archive.themes[name]) { archive.themes[renamed] = archive.themes[name]; delete archive.themes[name]; }
      if (archive.settings.currentProject === name) archive.settings.currentProject = renamed;
    }
    changed();
  },
  removeProject: (name: string) => {
    const cover = archive.projects.find(p => p.name === name)?.cover?.file, gone = archive.entries.filter(e => e.project === name);
    archive.entries = archive.entries.filter(e => e.project !== name);
    archive.projects = archive.projects.filter(p => p.name !== name);
    if (validProjectName(name)) delete archive.themes[name];
    if (cover) letFileGo(cover);
    dropFiles(gone, bin.flat());
    changed();
  },
  removeExamples: () => takeOutExample(), restoreExamples: () => putExample().catch(() => 0),
  openExample: () => guarded(async () => { await putExample(); return { ok: true, project: 'Glasshouse' }; }),
  saveThemes: (project: string, board: ThemeBoard) => { archive.themes[project] = board; changed(); },
  saveSettings: (patch: Partial<Settings>) => {
    if (!patch || typeof patch !== 'object') return;
    // The session is the cookie's, a browser holds no keys, and here the private copy is the archive: none of those is a setting.
    const { service: _s, ai: _a, figmaToken: _f, sync: _y, onboarded: _o, agents: _g, memory: _m, ...rest } = patch;
    if ('appearance' in rest) rest.appearance = cleanAppearance(rest.appearance);
    if ('customTheme' in rest) rest.customTheme = cleanCustomTheme(rest.customTheme);
    if ('profile' in rest) rest.profile = cleanProfile(rest.profile, archive.settings.profile);
    Object.assign(archive.settings, rest); changed();
  },

  // Bringing things in
  // Files of any kind; on a phone also the camera, or the photo library (pictures and films only).
  // A folder from the browser's own picker: each folder inside it a project (core/folders.ts); the files go up through sync.
  importFolder: async () => {
    const files = await choose('', true, false, true);
    if (!files.length) return null;
    const groups = groupFolder(files.map(f => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name));
    let n = 0;
    for (const g of groups) {
      if (!archive.projects.some(p => p.name === g.project)) archive.projects.push({ name: g.project });
      for (const i of g.files) if (await importFile(files[i], g.project)) n++;
    }
    if (groups.length) archive.settings.currentProject = groups[0].project;
    changed();
    return { projects: groups.map(g => g.project), files: n };
  },
  // The first run's captures: a picture as bytes (a work picked from the example, or a file dropped or pasted), kept in
  // a project with its why, as anything brought in is.
  keepPicture: async (project: string, name: string, bytes: ArrayBuffer, type: string, why: string) => {
    if (!validProjectName(String(project)) || !(bytes instanceof ArrayBuffer) || bytes.byteLength > FILE_MAX) return null;
    if (!archive.projects.some(p => p.name === project)) archive.projects.push({ name: project });
    const file = new File([bytes], String(name || 'Picture').slice(0, 120), { type: String(type || 'image/jpeg') });
    const e = await importFile(file, project);
    if (!e) return null;
    e.origin = 'manual';
    if (String(why ?? '').trim()) Object.assign(e, keepWhy({ rationale: '' }, String(why), Date.now()));
    changed();
    return structuredClone(e);
  },
  pickFiles: async (project: string, from?: 'camera' | 'photos') => importAll(await (from === 'camera' ? choose('image/*', false, true) : from === 'photos' ? choose('image/*,video/*') : choose()), project),
  pickPhotos: async (project: string) => importAll(await choose('image/*'), project),
  // A voice note said into the add sheet: the sound kept as a file of the archive, its loudness for the waveform.
  keepVoice: async (id: string, wav: ArrayBuffer, peaks: unknown) => {
    const e = archive.entries.find(x => x.id === id);
    const seconds = e && wav instanceof ArrayBuffer ? wavSeconds(new Uint8Array(wav)) : null;
    if (!e || seconds === null || seconds < MIN_VOICE || seconds > MAX_VOICE + 2) return null;
    const file = newName('wav'), v = voiceOf({ file, seconds: Math.round(seconds * 10) / 10, peaks });
    if (!v) return null;
    await keepFile(file, new Blob([wav], { type: 'audio/wav' }));
    const old = e.voice?.file;
    e.voice = v; changed();
    if (old) dropFiles([{ ...e, voice: { ...v, file: old } } as Entry]);
    return { seconds: v.seconds };
  },
  importArena: async (channel: string, token: string, into: string | null, descriptionsAsWhy = true) => {
    if (arenaRun) return { error: 'An import is already running.' };
    arenaRun = new AbortController();
    try { return await importChannel({ channel: String(channel ?? ''), token: typeof token === 'string' ? token : '', into: typeof into === 'string' ? into : null, descriptionsAsWhy: descriptionsAsWhy !== false, signal: arenaRun.signal, base: `${location.origin}/api/arena`, onProgress: p => emit('arena:progress', p) }, arenaIO); }
    catch (e) { return fault(e); }
    finally { arenaRun = null; }
  },
  cancelArena: () => { arenaRun?.abort(); return true; },
  importPaths: (project: string, tokens: string[]) => { const files = tokens.map(t => dropped.get(t)).filter((f): f is File => !!f); for (const t of tokens) dropped.delete(t); return importAll(files, project); },
  /** Combines 2–12 visual blocks into one multi-frame sequence post (keeping their story line). */
  combineSequence: (ids: string[]) => {
    const picked = ids.map(id => archive.entries.find(e => e.id === id)).filter((e): e is Entry => !!e && !!e.imageFile).slice(0, 12);
    if (picked.length < 2) return null;
    const head = picked[0];
    const frames = picked.flatMap(e => e.frames?.length ? e.frames : [{ imageFile: e.imageFile!, name: displayTitle(e) }]).slice(0, 12);
    const whys = picked.map(e => e.rationale.trim()).filter(Boolean);
    const e = newEntry('capture', head.project, new Date());
    e.title = head.title || `${frames.length}-frame sequence`;
    e.imageFile = frames[0].imageFile;
    e.width = head.width;
    e.height = head.height;
    e.frames = frames;
    e.rationale = whys.join(' · ').slice(0, 1200);
    e.origin = 'manual';
    archive.entries.push(e);
    changed();
    return structuredClone(e);
  },

  // Telling
  roomContext: async (roomID: string, copy = false) => {
    const room = rooms().find(r => r.id === roomID);
    if (!room) return null;
    const said = roomContext(room, archive.entries.filter(e => !e.neverShare), () => null);
    if (copy) await copyText(said);
    return said;
  },
  copy: (t: string) => copyText(String(t ?? '')),
  copyImage: async (file: string) => { const b = await bytesOf(file); if (b) await copyPicture(b).catch(() => {}); },
  saveImage: async (file: string, name: string) => {
    const b = await bytesOf(file);
    if (!b) return null;
    const ext = extOf(file) || 'png';
    const owner = archive.entries.find(e => e.imageFile === file || e.frames?.some(f => f.imageFile === file));
    let outBlob = b;
    if (owner?.rationale.trim() && (ext === 'png' || ext === 'jpg' || ext === 'jpeg')) {
      try {
        const stamped = writePictureNote(new Uint8Array(await b.arrayBuffer()), owner.rationale.trim());
        outBlob = new Blob([stamped as BlobPart], { type: b.type || TYPES[ext] || 'image/png' });
      } catch { /* fall back to original bytes */ }
    }
    const base = `${(String(name ?? '').replace(/[\\/:*?"<>|\n\r]+/g, ' ').trim().slice(0, 80) || 'Capture')}.${ext}`;
    download(outBlob, base);
    return base;
  },
  readMedia: async (file: string) => { const b = isImageFile(file) ? await bytesOf(file) : null; return b ? new Uint8Array(await b.arrayBuffer()) : null; },

  // Framing a picture for sharing
  frameOut: (png: ArrayBuffer, how: 'save' | 'copy' | 'beside' | 'cover', id: string) => guarded(async () => {
    const e = archive.entries.find(x => x.id === id);
    if (!e || !isPNG(png)) throw new Error('That picture couldn’t be made.');
    const blob = new Blob([png], { type: 'image/png' });
    if (how === 'copy') { await copyPicture(blob); return {}; }
    if (how === 'save') { const name = frameName(displayTitle(e)); download(blob, name); return { path: name }; }
    if (how === 'cover') {
      const p = archive.projects.find(x => x.name === e.project);
      if (!p) return {};
      const old = p.cover?.file, name = `cover-${Math.random().toString(36).slice(2, 9)}.png`;
      await keepFile(name, blob); p.cover = { file: name, from: e.id };
      if (old) letFileGo(old);
      changed();
      return {};
    }
    const name = newName('png'), bmp = await createImageBitmap(blob);
    await keepFile(name, blob);
    const made = newEntry('capture', e.project, new Date(Date.parse(e.createdAt) + 1000));
    Object.assign(made, { title: `${displayTitle(e)}, framed`, rationale: e.rationale, imageFile: name, origin: 'manual', width: bmp.width || undefined, height: bmp.height || undefined });
    if (!Number.isFinite(Date.parse(made.createdAt))) made.createdAt = iso(new Date());
    archive.entries.push(made); changed();
    return { id: made.id };
  }),
  pageOut: (png: ArrayBuffer, how: 'save' | 'copy', name: string) => guarded(async () => {
    if (!isPNG(png)) throw new Error('That picture couldn’t be made.');
    const blob = new Blob([png], { type: 'image/png' });
    if (how === 'copy') { await copyPicture(blob); return {}; }
    const base = frameName(String(name ?? '')).replace(/ framed\.png$/, '.png');
    download(blob, base);
    return { path: base };
  }),
  pickBackdrop: async () => backdrop((await choose('image/*', false))[0]),
  importBackdrop: (token: string) => { const f = dropped.get(token); dropped.delete(token); return backdrop(f); },
  clearCover: (project: string) => { const p = archive.projects.find(x => x.name === project); if (p?.cover) { letFileGo(p.cover.file); delete p.cover; changed(); } },

  // The account
  signOut: () => signOut(),
  signOutEverywhere: () => guarded(async () => { await req('POST', '/api/logout/all', {}); await forget(); remember(); location.replace('/app/'); }),
  deleteAccount: () => guarded(async () => { await req('DELETE', '/api/me'); await forget(); remember(); location.replace('/app/'); }),
  serviceStatus: () => guarded(async () => { const r = await req<any>('GET', '/api/status'); return { email: r?.email === true, reportReasons: Array.isArray(r?.reportReasons) ? r.reportReasons.filter((x: unknown) => typeof x === 'string').slice(0, 12) : [] }; }),
  myAccount: () => guarded(async () => { const r = await req<any>('GET', '/api/me'); return { email: text(r.email, 200), emailVerified: r.emailVerified === true, usage: r.usage, limits: r.limits }; }),
  sendVerify: () => guarded(async () => ({ emailVerified: (await req<any>('POST', '/api/verify/send', {})).emailVerified === true })),
  changePassword: (current: string, password: string) => guarded(async () => { const r = await req<any>('POST', '/api/me/password', { current, password }); if (typeof r.csrf === 'string') csrf = r.csrf; return { url: location.origin, ...account }; }),
  forgotPassword: (_url: string, email: string) => guarded(() => forgot(email)),
  reportRoom: (handle: string, room: string, reason: string, details: string, block?: string) =>
    guarded(async () => { await req('POST', '/api/report', { handle: addr(handle), slug: addr(room), reason: text(reason, 40), details: text(details, 2000), ...(block ? { block: text(block, 80) } : {}) }); return { ok: true }; }),
  syncNow: () => { poke(0); },

  // Other people
  remote: (pathname: string) => guarded(() => {
    const p = String(pathname ?? '');
    if (p.includes('..') || p.includes('//') || !/^\/api\/(explore|following|followers|connections|me|status|collab(\/[\w-]{1,80})?|activity(\?[^\s#]*)?|provenance(\?[^\s#]*)?|join\/[\w-]{8,80}|rooms\/[\w-]{1,80}\/collaborators|kept\/[\w-]+|process\/[\w-]+\/[\w-]+|u\/[\w-]+(\/[\w-]+(\/[\w.:%-]+)?)?)$/.test(p)) throw new Error('Ghast doesn’t read that.');
    return req('GET', p);
  }),
  follow: (handle: string, on: boolean) => guarded(() => req(on ? 'PUT' : 'DELETE', `/api/follow/${encodeURIComponent(handle)}`, on ? {} : undefined)),
  saveProfile: (name: string, bio: string, more: { place?: string; link?: string; links?: string[]; pinned?: string[]; siteMode?: boolean; font?: ProfileFont; picture?: string; banner?: string; avatarPreset?: string } = {}) => guarded(async () => {
    const normUrl = (raw: string) => {
      const typed = raw.trim();
      if (!typed) return '';
      const out = webLink(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
      if (!out) throw trouble(`“${typed}” doesn’t read as a web address. It looks like example.com.`, 'refused');
      return out;
    };
    const links = Array.isArray(more?.links) ? more.links.map(x => normUrl(String(x ?? ''))).filter(Boolean).slice(0, 5) : undefined;
    const link = more?.link !== undefined ? normUrl(String(more.link ?? '')) : links ? (links[0] ?? '') : undefined;
    const font = more?.font !== undefined ? (validProfileFont(more.font) ? more.font : 'inter') : undefined;
    const picture = more?.picture !== undefined ? (more.picture === '' ? '' : validProfilePicture(more.picture) ? more.picture : undefined) : undefined;
    const banner = more?.banner !== undefined ? (more.banner === '' ? '' : validProfileBanner(more.banner) ? more.banner : undefined) : undefined;
    const r = await req<{ name: string; bio: string }>('PATCH', '/api/me', {
      name: String(name ?? ''), bio: String(bio ?? ''),
      ...(more?.place !== undefined ? { place: text(more.place, 60) } : {}),
      ...(link !== undefined ? { link } : {}),
      ...(links !== undefined ? { links } : {}),
      ...(Array.isArray(more?.pinned) ? { pinned: more.pinned.slice(0, 8) } : {}),
      ...(more?.siteMode !== undefined ? { siteMode: !!more.siteMode } : {}),
      ...(font !== undefined ? { font } : {}),
      ...(picture !== undefined ? { picture } : {}),
      ...(banner !== undefined ? { banner } : {}),
    });
    const localPatch: Record<string, unknown> = {
      handle: account?.handle, name: r.name, note: r.bio,
      ...(links !== undefined ? { links } : {}),
      ...(Array.isArray(more?.pinned) ? { shelves: more.pinned.slice(0, 8) } : {}),
      ...(more?.siteMode !== undefined ? { siteMode: !!more.siteMode } : {}),
      ...(font !== undefined ? { font } : {}),
      ...(picture !== undefined ? { picture } : {}),
      ...(banner !== undefined ? { banner } : {}),
      ...(more?.avatarPreset !== undefined ? { avatarPreset: more.avatarPreset } : {}),
    };
    archive.settings.profile = cleanProfile(localPatch, archive.settings.profile);
    if (account && r.name && r.name !== account.name) { account = { ...account, name: r.name }; store.set('account', account); }
    changed();
    return { name: r.name, bio: r.bio };
  }),
  refreshProfile: () => ({ ok: true }),
  connectionsSeen: (until: string) => guarded(async () => { await req('POST', '/api/connections/seen', { until: text(until, 40) }); return { ok: true }; }),
  keepRemote: (block: any, from: { handle: string; slug: string; title: string }, roomID?: string) => guarded(async () => {
    const handle = addr(from?.handle), room = addr(from?.slug);
    if (!handle || !room || !block || typeof block !== 'object') throw trouble('That block can’t be kept.', 'refused');
    const id = text(block.id, 80), link = webLink(block.link), file = typeof block.file === 'string' && HASH.test(block.file) ? block.file : '', why = text(block.why, 4000);
    const e = newEntry(file ? 'capture' : link ? 'link' : 'note', archive.settings.currentProject);
    e.title = text(block.title, 300); e.origin = 'import'; e.sourceApp = `@${handle}`; e.label = `${text(from.title, 200)} · @${handle}`;
    e.link = link || `${location.origin}/${handle}/${room}#${encodeURIComponent(id)}`;
    e.body = text(block.body, 100_000) || (why.trim() ? `@${handle}: “${why.trim()}”` : '');
    e.via = block.via && addr(block.via.handle) && addr(block.via.slug) ? { handle: block.via.handle, slug: block.via.slug, id: text(block.via.id, 80) } : { handle, slug: room, id };
    if (file) {
      const res = await fetch(`/files/${file}`).catch(() => null), ext = res ? EXT[(res.headers.get('content-type') ?? '').split(';')[0].trim()] : '';
      if (res?.ok && ext) {
        const bytes = await res.blob();
        if (bytes.size <= 12 * 1024 * 1024) {
          e.imageFile = newName(ext); await keepFile(e.imageFile, bytes);
          if (Number.isFinite(block.w) && Number.isFinite(block.h)) { e.width = block.w; e.height = block.h; }
        }
      }
    }
    archive.entries.push(e);
    if (roomID) archive.themes[ROOMS_KEY] = { groups: rooms().map(r => r.id === roomID ? { ...r, ids: [...r.ids, e.id] } : r), touched: true };
    changed();
    return { id: e.id };
  }),

  // Sharing
  publishOnline: (roomID: string, how?: 'public' | 'link') => guarded(async () => {
    const room = rooms().find(r => r.id === roomID);
    if (!room) throw new Error('That room is gone.');
    const visibility = how === 'link' || how === 'public' ? how : room.pub?.how === 'link' ? 'link' : 'public';
    const list = roomEntries(room, archive.entries);
    const r = await share(room.title, room.note ?? '', list, room.pub?.slug ?? slug(room.title), visibility, 'room');
    saveRoom(roomID, { pub: r.pub });
    return { ...r, kept: 0 };
  }),
  unpublish: (roomID: string) => guarded(async () => {
    const room = rooms().find(r => r.id === roomID);
    if (room?.pub) await req('DELETE', `/api/rooms/${room.pub.slug}`).catch(e => { if (e?.code !== 'missing') throw e; });
    saveRoom(roomID, { pub: undefined });
  }),
  shareProject: (name: string, how?: 'public' | 'link') => guarded(async () => {
    const p = archive.projects.find(x => x.name === name);
    if (!p) throw new Error('That project is gone.');
    const newest = archive.entries.filter(e => e.project === name && !e.example).sort(byTime).reverse();
    const order = archive.themes[name]?.order;
    const entries = order?.length
      ? (() => {
          const rank = new Map<string, number>();
          for (const id of order) if (!rank.has(id)) rank.set(id, rank.size);
          return newest.map((e, idx) => ({ e, k: rank.get(e.id) ?? rank.size + idx })).sort((a, b) => a.k - b.k).map(x => x.e);
        })()
      : newest;
    const visibility = how === 'link' || how === 'public' ? how : p.pub?.how === 'link' ? 'link' : 'public';
    const board = shareableCanvas(archive.themes[name]?.canvas, new Set(entries.filter(e => !e.neverShare).map(e => e.id)));
    const taken = new Set([...archive.projects.filter(x => x.name !== name && x.pub?.slug).map(x => x.pub!.slug), ...rooms().filter(r => r.pub?.slug).map(r => r.pub!.slug)]);
    const cleanSlug = slug(name).slice(0, 60);
    const targetSlug = p.pub?.slug ?? (taken.has(cleanSlug) ? `p-${cleanSlug}`.slice(0, 60) : cleanSlug);
    const r = await share(name, p.about ?? '', entries, targetSlug, visibility, 'project', board);
    p.pub = r.pub; changed();
    return r;
  }),
  unshareProject: (name: string) => guarded(async () => {
    const p = archive.projects.find(x => x.name === name);
    if (p?.pub) await req('DELETE', `/api/rooms/${p.pub.slug}`).catch(e => { if (e?.code !== 'missing') throw e; });
    if (p) { delete p.pub; changed(); }
  }),

  // Opening things: a link opens in a new tab, and nothing in it can reach back to this page.
  openExternal: (url: string) => { if (/^https?:/.test(url)) window.open(url, '_blank', 'noopener,noreferrer'); },

  // Extracted colours and placeholder thumbnails.
  setColours: (list: unknown) => {
    if (!Array.isArray(list)) return 0;
    let n = 0;
    for (const x of list.slice(0, 200) as any[]) { const e = typeof x?.id === 'string' ? archive.entries.find(y => y.id === x.id) : null; if (e && Array.isArray(x.colours)) { e.colours = x.colours.filter(validHex).slice(0, 6); n++; } }
    if (n) changed();
    return n;
  },
  // The soft small pictures a window made of captures, to stand in while each picture loads. Only for captures that exist.
  setTinies: (list: unknown) => {
    if (!Array.isArray(list)) return 0;
    let n = 0;
    for (const x of list.slice(0, 200) as any[]) { const e = typeof x?.id === 'string' ? archive.entries.find(y => y.id === x.id) : null; if (e?.imageFile && validTiny(x.tiny) && e.tiny !== x.tiny) { e.tiny = x.tiny; n++; } }
    if (n) changed();
    return n;
  },
  // Ghast for teams: one door, to the team addresses only (core/teams.ts says which). What the service said beside a refusal comes along, so the page can say what to do.
  teamCall: (method: string, pathname: string, body?: unknown) => Promise.resolve().then(() => {
    if (!/^(GET|POST|PUT|PATCH|DELETE)$/.test(String(method)) || !teamPathOK(pathname)) throw new Error('Ghast doesn’t send that.');
    return req(String(method), pathname, body);
  }).catch(e => ({ ...Object.fromEntries(Object.entries((e as any)?.more ?? {}).filter(([k, v]) => /^(sso|notSynced|limit|email|saml)$/.test(k) && v === true)), ...fault(e) })),

  // Lightweight multiplayer collections, invites, activity and provenance.
  collabCall: (method: string, pathname: string, body?: unknown) => guarded(() => {
    const m = String(method).toUpperCase(), p = String(pathname ?? '');
    if (!/^(GET|POST|PUT|DELETE)$/.test(m) || p.includes('..') || p.includes('//')
      || !/^\/api\/(collab(\/[\w-]{1,80}(\/(items(\/[\w.:%-]{1,120})?|board))?)?|rooms\/[\w-]{1,80}\/(invite|collaborators(\/[\w-]{1,80})?)|join\/[\w-]{8,80}|activity(\/seen|\?[^\s#]*)?|provenance(\?[^\s#]*)?)$/.test(p)) {
      throw new Error('Ghast doesn’t send that.');
    }
    return req(m, p, body);
  }),
  collabUploadFile: (input: File | { name?: string; type?: string; bytes: ArrayBuffer | Uint8Array; width?: number; height?: number }) => guarded(async () => {
    const MEDIA_BY_EXT: Record<string, string> = { ...TYPES, mp4: 'video/mp4', webm: 'video/webm' };
    const ALLOWED = new Set(Object.values(MEDIA_BY_EXT));
    let file: File;
    let initW: number | undefined, initH: number | undefined;
    if (typeof File !== 'undefined' && input instanceof File) {
      file = input;
    } else if (input && typeof input === 'object' && !(input instanceof Blob)) {
      const payload = input as { name?: string; type?: string; bytes?: ArrayBuffer | Uint8Array; width?: number; height?: number };
      if (!payload.bytes) throw trouble('Choose a PNG, JPEG, WebP, GIF, MP4, or WebM file.', 'refused');
      const rawBytes = payload.bytes instanceof ArrayBuffer ? payload.bytes : new Uint8Array(payload.bytes);
      file = new File([rawBytes as BlobPart], String(payload.name || 'upload'), { type: String(payload.type || '') });
      initW = typeof payload.width === 'number' ? payload.width : undefined;
      initH = typeof payload.height === 'number' ? payload.height : undefined;
    } else {
      throw trouble('Choose a PNG, JPEG, WebP, GIF, MP4, or WebM file.', 'refused');
    }
    const rawMime = (file.type || '').split(';')[0].trim().toLowerCase();
    const rawExt = extOf(file.name) || EXT[rawMime] || (rawMime === 'video/mp4' ? 'mp4' : rawMime === 'video/webm' ? 'webm' : '');
    let mime = ALLOWED.has(rawMime) ? rawMime : MEDIA_BY_EXT[rawExt] ?? '';
    if (!mime) throw trouble('Only PNG, JPEG, WebP, GIF, MP4 and WebM files can be shared.', 'refused');

    let blob: Blob = file;
    let width = initW, height = initH;
    let outExt = rawExt || EXT[mime] || (mime === 'video/mp4' ? 'mp4' : 'webm');
    if (mime.startsWith('image/')) {
      const opt = await optimizeUploadImage(file);
      if (opt) {
        blob = opt.blob;
        outExt = opt.ext || outExt;
        mime = MEDIA_BY_EXT[outExt] || blob.type || mime;
        if (opt.width && opt.height) { width = opt.width; height = opt.height; }
      }
      if ((!width || !height) && typeof createImageBitmap === 'function') {
        try {
          const bmp = await createImageBitmap(blob);
          try { width = bmp.width; height = bmp.height; } finally { bmp.close(); }
        } catch { /* ignore unreadable dimensions */ }
      }
    }
    if (!blob.size || blob.size > PICTURE_MAX) throw trouble('That file is over 10 MB.', 'refused');
    const hash = await hashBytes(await blob.arrayBuffer());
    const { missing } = await req<{ missing: string[] }>('POST', '/api/files/missing', { hashes: [hash] });
    if (Array.isArray(missing) && missing.includes(hash)) {
      await req('PUT', `/api/files/${hash}`, undefined, { bytes: blob, type: mime }, true, 35_000);
    }
    return { hash, width, height, ext: outExt, type: mime, name: file.name, isVideo: mime.startsWith('video/') };
  }),
  fileHash: (name: string) => guarded(async () => {
    const key = String(name ?? '');
    if (!key) return null;
    const ref = fileOf(key);
    if (ref?.hash && HASH.test(ref.hash)) return ref.hash;
    const b = await bytesOf(key);
    if (!b) return null;
    return hashBytes(await b.arrayBuffer());
  }),
};

async function backdrop(file?: File): Promise<string | null> {
  if (!file || !/^image\//.test(file.type) || file.size > 60e6) return null;
  const name = `backdrop-${Math.random().toString(36).slice(2, 9)}.${extOf(file.name) || EXT[file.type] || 'png'}`;
  for (const old of [...blobs.keys()]) if (/^backdrop-[a-z0-9]+\.\w+$/.test(old)) letFileGo(old);
  await keepFile(name, file);
  return name;
}

export function call(method: string, ...args: unknown[]): Promise<any> {
  const fn = Object.prototype.hasOwnProperty.call(api, method) ? api[method] : undefined;
  // Anything not answered here is something only a computer can do. It is said in words, never thrown at the window.
  return Promise.resolve().then(() => fn ? fn(...args) : no());
}
export function on(channel: string, fn: (...args: any[]) => void): () => void {
  let set = listeners.get(channel);
  if (!set) listeners.set(channel, set = new Set());
  set.add(fn);
  return () => { set!.delete(fn); };
}
/** Set once this browser has been signed in: the sign-in page then welcomes it back rather than asking for a new account. Signing out keeps it. */
export const RETURNING = 'ghast.returning';
/** A few words for the window to say, where it says such things. */
export const tell = (words: string) => emit('said', words);

// MARK: Signing in and out, and starting

async function begin(who: Account, cached?: { archive?: any; sync?: SyncState }) {
  account = who;
  const a = cached?.archive;
  archive.entries = Array.isArray(a?.entries) ? a.entries : [];
  archive.projects = Array.isArray(a?.projects) ? a.projects : [];
  archive.themes = byName(a?.themes);
  archive.settings = { ...fresh(), ...(a?.settings ?? {}), ai: { provider: 'none' }, onboarded: true, sync: true };
  const key = `${location.origin}|${who.handle}`;
  st = cached?.sync?.v === 1 && cached.sync.account === key ? { ...newState(key), ...cached.sync } : newState(key);
  reconciled = false;
  for (const [name, blob] of await store.allFiles()) { blobs.set(name, blob); urls.set(name, URL.createObjectURL(blob)); }
  tidy(); look();
  store.set('account', who);
  remember();
  status = { state: 'receiving' };
  setPhase('app');
  emit('state', snapshot());
  clearInterval(every);
  every = setInterval(() => { if (document.visibilityState === 'visible') poke(0); }, 60_000);
  poke(0);
}

export async function start() {
  window.addEventListener('online', () => poke(0));
  window.addEventListener('offline', () => { if (account) say({ state: 'offline', sending: st ? waiting(st) : 0 }); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && account) poke(300); });
  window.addEventListener('hashchange', () => emit('route', location.hash.replace(/^#/, '')));
  // Leaving the page: what was changed in the last instant is written down now, so it is sent next time.
  window.addEventListener('pagehide', () => { if (!account || ending || !held) return; store.set('archive', written()); saveSync(); });
  try { if (sessionStorage.getItem('ghast.ended')) { gateNote = 'This browser was signed out. Sign in again to open your archive.'; sessionStorage.removeItem('ghast.ended'); } } catch { /* nothing kept */ }

  const [who, kept, sync] = await Promise.all([store.get<Account>('account'), store.get<any>('archive'), store.get<SyncState>('sync')]);
  if (who?.handle) {
    // Open at once from what this browser kept; the service is asked who we are while the page is already up.
    await begin(who, { archive: kept, sync });
    hello().then(async r => {
      if (!r.signedIn) return sessionOver();
      if (r.handle !== who.handle) { await forget(); location.reload(); }
    }).catch(() => say({ state: 'offline', sending: st ? waiting(st) : 0 }));
    return;
  }
  try {
    const r = await hello();
    if (r.signedIn && r.handle) return void await begin({ handle: r.handle, name: r.name || r.handle });
  } catch { gateNote = 'Ghast couldn’t reach the service. Check your connection, then try again.'; }
  setPhase('gate');
}

/** Where to go once signed in: back to the public page that sent the person here to sign in, if one did. Only ever a path on this address. */
function onward(): boolean {
  const then = new URLSearchParams(location.search).get('then');
  if (!then || !/^\/(?!\/)[\w\-./%~]*(\?[\w=&%-]*)?$/.test(then) || then.startsWith('/api/') || then.startsWith('/app')) return false;
  location.assign(then);
  return true;
}
async function welcome(r: any) {
  csrf = typeof r.csrf === 'string' ? r.csrf : '';
  await store.wipe();
  if (onward()) return r;
  await begin({ handle: r.handle, name: r.name || r.handle });
  return r;
}
export const signIn = (id: string, password: string) => guarded(async () => welcome(await req('POST', '/api/web/login', { id, password })));
export const signUp = (handle: string, email: string, password: string, name: string) => guarded(async () => welcome(await req('POST', '/api/web/signup', { handle, email, password, name })));
async function forgot(email: string) {
  const r = await req<{ message?: string }>('POST', '/api/password/forgot', { email });
  return { message: text(r.message, 200) || 'If there is an account with that address, a link is on its way.' };
}
export const forgotPassword = (email: string) => guarded(() => forgot(email));
export const canMail = () => guarded(async () => ({ email: (await req<any>('GET', '/api/status'))?.email === true }));

async function signOut() {
  // One last try at sending what was changed here, for as long as a person would wait.
  if (st && navigator.onLine) await Promise.race([cycle().catch(() => {}), new Promise(r => setTimeout(r, 4000))]);
  ending = true;
  await fetch('/api/web/logout', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', ...(csrf ? { 'x-ghast-csrf': csrf } : {}) }, body: '{}' }).catch(() => {});
  await forget();
  // The service clears this site's storage on the way out (Clear-Site-Data); that this browser has been signed in is
  // written back, so the sign-in page welcomes it back.
  remember();
  location.replace('/app/');
}

export const web = {
  get phase() { return phase; }, get note() { return gateNote; }, get site() { return site; },
  watch(fn: () => void) { phaseListeners.add(fn); return () => { phaseListeners.delete(fn); }; },
  /** How many changes made here the account doesn't have yet. */
  get waiting() { return st ? waiting(st) : 0; },
};
/** Files a person pasted or dropped outside the window's own drop: kept in the project things land in. */
export const bringIn = (files: File[]) => account ? importAll(files, archive.settings.currentProject) : Promise.resolve(0);
export const currentProject = () => archive.settings.currentProject;

// MARK: From the phone (src/web/phone.tsx, in the Android app)

/** What the share sheet keeps: a picture, a link, or words. */
export type Shared1 = { file: File } | { link: string; label: string } | { body: string };
/** The projects a shared thing can go into: the open ones, and the one new things land in. */
export const projectNames = () => archive.projects.filter(p => !p.archived).map(p => p.name);
/**
 * Keeps what was shared into one project with one why, as the add menu keeps a note or a file, and writes the archive
 * down before answering: the phone lets go of its own copy only once this has. Sent by sync like anything else.
 */
export async function keepShared(project: string, things: Shared1[], why: string): Promise<string[]> {
  if (!account || !validProjectName(project)) return [];
  if (!archive.projects.some(p => p.name === project)) archive.projects.push({ name: project });
  const said = why.trim() ? keepWhy({ rationale: '' }, why, Date.now()) : {};
  const ids: string[] = [];
  for (const t of things) {
    let e: Entry | null;
    if ('file' in t) e = await importFile(t.file, project);
    else {
      e = newEntry('link' in t ? 'link' : 'note', project);
      Object.assign(e, 'link' in t ? { link: t.link, label: t.label.slice(0, 300) } : { body: t.body.slice(0, 100_000) }, { origin: 'manual' });
      archive.entries.push(e);
    }
    if (!e) continue;
    Object.assign(e, said);
    ids.push(e.id);
    if (e.kind === 'link') { const id = e.id; setTimeout(() => { enrich(id).catch(() => {}); }, 0); }
  }
  if (!ids.length) return [];
  changed();
  await saving;
  await store.set('archive', written());
  return ids;
}
/** A few words for the window to say, with Undo taking back the blocks just made. */
export const tellUndo = (words: string, ids: string[]) => emit('said', words, ids);
