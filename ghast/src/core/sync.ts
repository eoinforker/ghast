// The rules of private sync. No network and no Electron here: this file
// says what the archive looks like as records, how a change on this
// computer is noticed and stamped, and how a record from the service is
// folded in. src/main/sync.ts does the sending and fetching.
//
// The archive on disk stays what it is (entries.json and the rest). Beside
// it, sync.json remembers what this computer last knew of every record: the
// stamp each field was last written with, and a short hash of the value, so
// a change is whatever no longer hashes the same. Later stamp wins, field
// by field; a delete is a field too.

import { createHash } from 'node:crypto';
import { ROOMS_KEY, Room } from './rooms';
import { Entry, ProjectMeta, Settings, ThemeBoard, filesOf, validEntryStatus, validProjectName } from './types';
import { cleanBrand } from './brand';
import { cropOf } from './crop';
import { voiceOf } from './voice';
import { themeOf } from './cover';
import { cleanEdits } from './memory';
import { cleanAppearance, cleanCustomTheme } from './look';
import { cleanDirections, cleanVersioning } from './directions';
import { cleanCanvas } from './board';

export type Kind = 'entry' | 'project' | 'board' | 'room' | 'settings';
export const GONE = '_gone';
export const FILES = '_files';
export interface Rec { fields: Record<string, unknown>; stamps: Record<string, string> }
export interface Wire extends Rec { kind: Kind; id: string; project?: string; seq?: number }
/** A picture or recording as a record names it: the SHA-256 of its bytes, and how many there are. */
export interface FileRef { hash: string; size: number }

/** What this computer last knew of one record. */
export interface Shadow {
  /** The stamp each field was last written with. */
  s: Record<string, string>;
  /** A short hash of each field's value, as it was last seen here. */
  h: Record<string, string>;
  /** Changed here, and the service hasn't said it has it. */
  d?: 1;
  /** Deleted. */
  g?: 1;
  /** The project it belongs to, and for a project or board its name: a tombstone no longer says. */
  p?: string;
  /** The files it names, by hash, so they can be let go on the service when nothing names them. */
  f?: string[];
}
export interface SyncState {
  v: 1;
  /** This computer, in stamps. Random, and it names nothing. */
  device: string;
  /** The highest clock reading seen, so a stamp made here is later than everything already known. */
  clock: number;
  /** Which account this is the memory of: another account starts from nothing. */
  account: string;
  cursor: string;
  recs: Record<string, Shadow>;
  /** Files on this computer, hashed once and remembered while their size and time stay the same. */
  files: Record<string, FileRef & { mtime: number }>;
  /** Files the records name, whether or not they have been brought down yet. */
  remote: Record<string, FileRef>;
  /** Hashes the service is known to hold. */
  up: Record<string, 1>;
  /** Projects kept on this computer only, as of the last look: one coming back means reading everything again. */
  local: string[];
  /** Records the service refused, by key, with what they hashed to then: not sent again until they change. */
  stuck: Record<string, string>;
}

/** The settings that travel. Keys, the session, the shortcut, what this computer was last doing: those stay. */
export const TRAVELLING: (keyof Settings)[] = ['mode', 'autoMinutes', 'workApps', 'askWhy', 'weeklyReview', 'reviewDay', 'reviewHour', 'nudgeDailyLimit', 'appearance', 'customTheme', 'frame', 'memory', 'started'];
/** What of a project travels. Its repository and folders are places on one computer, and stay there with what was already pulled. */
const PROJECT_FIELDS = ['name', 'about', 'archived', 'pinned', 'figmaFile', 'cover', 'pub', 'look', 'directions', 'direction', 'brand'] as const;
const NEVER = new Set(['__proto__', 'constructor', 'prototype', 'id']);

export const keyOf = (kind: Kind, id: string) => `${kind}\n${id}`;
export const unkey = (key: string): [Kind, string] => { const i = key.indexOf('\n'); return [key.slice(0, i) as Kind, key.slice(i + 1)]; };
/** A project's record is named by a hash of its name, so the same project made on two computers is one record. */
export const projectID = (name: string) => createHash('sha256').update(`project\n${name}`).digest('hex').slice(0, 32);

export function newState(account: string, keep?: Partial<SyncState>): SyncState {
  return { v: 1, device: keep?.device || Math.random().toString(36).slice(2, 10).padEnd(8, '0'), clock: keep?.clock ?? 0, account, cursor: '0', recs: {}, files: keep?.files ?? {}, remote: {}, up: {}, local: [], stuck: {} };
}

/** The next stamp: a clock reading that only goes up, then this computer. Thirteen digits, so stamps compare as text. */
export function tick(state: SyncState, now: number): string {
  state.clock = Math.max(now, state.clock + 1);
  return `${String(state.clock).padStart(13, '0')}-${state.device}`;
}
const STAMP = /^(\d{13})-[a-z0-9]{4,16}$/;
const seen = (state: SyncState, stamp: string) => { const m = STAMP.exec(stamp); if (m) state.clock = Math.max(state.clock, Number(m[1])); };

/** The same rule the service applies (service/src/sync.ts); a test holds the two together. */
export function merge(old: Rec | null, inc: Rec): { rec: Rec; changed: boolean } {
  const rec: Rec = { fields: { ...(old?.fields ?? {}) }, stamps: { ...(old?.stamps ?? {}) } };
  let changed = false;
  const g = inc.stamps[GONE];
  if (g && g > (rec.stamps[GONE] ?? '')) {
    rec.stamps[GONE] = g;
    if (inc.fields[GONE] === true) rec.fields[GONE] = true; else delete rec.fields[GONE];
    // Whatever was written before it went, or before it came back, is not part of it any more.
    for (const k of Object.keys(rec.stamps)) if (k !== GONE && rec.stamps[k] < g) { delete rec.stamps[k]; delete rec.fields[k]; }
    changed = true;
  }
  if (rec.fields[GONE] === true) {
    const had = Object.keys(rec.fields).length > 1;
    return { rec: { fields: { [GONE]: true }, stamps: { [GONE]: rec.stamps[GONE] } }, changed: changed || had };
  }
  const floor = rec.stamps[GONE] ?? '';
  for (const [k, s] of Object.entries(inc.stamps)) {
    if (k === GONE || s < floor || s <= (rec.stamps[k] ?? '')) continue;
    rec.stamps[k] = s;
    if (inc.fields[k] === null || inc.fields[k] === undefined) delete rec.fields[k]; else rec.fields[k] = inc.fields[k];
    changed = true;
  }
  return { rec, changed };
}

/** A value as text that is the same however its keys were ordered. */
function canon(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canon(o[k])}`).join(',')}}`;
}
const hashOf = (v: unknown) => createHash('sha1').update(canon(v)).digest('base64').slice(0, 12);

export interface Local { entries: Entry[]; projects: ProjectMeta[]; themes: Record<string, ThemeBoard>; settings: Settings }
export interface WireRec { kind: Kind; id: string; project: string; fields: Record<string, unknown> }

/** The projects kept on this computer only. */
export const localOnly = (projects: ProjectMeta[]) => new Set(projects.filter(p => p.localOnly).map(p => p.name));

/**
 * The archive as the records that travel. Left out: everything in a project kept on this computer only (its
 * blocks, its board, the project itself, and its blocks' places in rooms), and the examples shipped with Ghast,
 * which every copy already has.
 */
export function wireOf(local: Local, fileOf: (name: string) => FileRef | null): Map<string, WireRec> {
  const out = new Map<string, WireRec>(), here = localOnly(local.projects);
  const put = (kind: Kind, id: string, project: string, fields: Record<string, unknown>) => {
    const f: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null && !NEVER.has(k)) f[k] = v;
    out.set(keyOf(kind, id), { kind, id, project, fields: f });
  };
  const files = (names: string[]) => { const f: Record<string, FileRef> = {}; for (const n of names) { const r = fileOf(n); if (r) f[n] = { hash: r.hash, size: r.size }; } return Object.keys(f).length ? f : undefined; };
  const stay = new Set<string>(), mine = new Set<string>();
  for (const e of local.entries) {
    if (here.has(e.project)) { stay.add(e.id); continue; }
    if (e.example || !e.id) continue;
    mine.add(e.project);
    put('entry', e.id, e.project, { ...e, [FILES]: files(filesOf(e)) });
  }
  for (const p of local.projects) {
    if (here.has(p.name) || !validProjectName(p.name) || (p.example && !mine.has(p.name))) continue;
    const f: Record<string, unknown> = {};
    for (const k of PROJECT_FIELDS) f[k] = p[k];
    put('project', projectID(p.name), p.name, { ...f, [FILES]: p.cover?.file ? files([p.cover.file]) : undefined });
    const board = local.themes[p.name];
    if (board) put('board', projectID(p.name), p.name, { name: p.name, groups: board.groups, touched: board.touched, canvas: board.canvas });
  }
  (local.themes[ROOMS_KEY]?.groups ?? []).forEach((room, pos) => put('room', room.id, '', { ...room, ids: room.ids.filter(id => !stay.has(id)), pos }));
  const s: Record<string, unknown> = {};
  for (const k of TRAVELLING) s[k] = local.settings[k];
  put('settings', 'settings', '', s);
  return out;
}

/**
 * Notices what changed on this computer since the last look, and stamps it. A field that hashes differently was
 * written; a record that is no longer here was deleted (or its project is now kept on this computer only, which
 * for everywhere else is the same thing); one that is here again was put back, and is written afresh.
 * Returns how many records changed.
 */
export function diff(state: SyncState, wire: Map<string, WireRec>, now: number): number {
  let n = 0;
  for (const [key, w] of wire) {
    let sh = state.recs[key], touched = false;
    if (!sh) sh = state.recs[key] = { s: {}, h: {} };
    if (sh.g) { delete sh.g; sh.s = { [GONE]: tick(state, now) }; sh.h = {}; touched = true; }
    for (const [k, v] of Object.entries(w.fields)) { const h = hashOf(v); if (sh.h[k] !== h) { sh.h[k] = h; sh.s[k] = tick(state, now); touched = true; } }
    for (const k of Object.keys(sh.h)) if (!(k in w.fields)) { delete sh.h[k]; sh.s[k] = tick(state, now); touched = true; }
    sh.p = w.project;
    const f = w.fields[FILES] as Record<string, FileRef> | undefined;
    if (f) sh.f = Object.values(f).map(x => x.hash); else delete sh.f;
    if (touched) { sh.d = 1; n++; }
  }
  for (const [key, sh] of Object.entries(state.recs)) {
    if (sh.g || wire.has(key)) continue;
    sh.g = 1; sh.d = 1; sh.s = { [GONE]: tick(state, now) }; sh.h = {};
    n++;
  }
  return n;
}

/** The records waiting to be sent, as the service takes them. */
export function outbox(state: SyncState, wire: Map<string, WireRec>, most = 100, mostBytes = 600_000): Wire[] {
  const out: Wire[] = [];
  let bytes = 0;
  for (const [key, sh] of Object.entries(state.recs)) {
    if (!sh.d) continue;
    const [kind, id] = unkey(key), w = wire.get(key);
    const fields: Record<string, unknown> = {};
    if (sh.g) fields[GONE] = true;
    else { if (!w) continue; if (sh.s[GONE]) fields[GONE] = false; for (const k of Object.keys(sh.s)) if (k !== GONE) fields[k] = k in w.fields ? w.fields[k] : null; }
    const rec: Wire = { kind, id, project: sh.g ? '' : w?.project ?? '', fields, stamps: { ...sh.s } };
    const size = JSON.stringify(rec).length;
    if (state.stuck[key] === hashOf(rec.stamps)) continue;
    if (out.length && (out.length >= most || bytes + size > mostBytes)) break;
    out.push(rec); bytes += size;
  }
  return out;
}

/** The service has these as they were sent. A record changed again since stays waiting. */
export function sent(state: SyncState, batch: Wire[], refused: { kind?: string; id?: string }[] = []) {
  const no = new Set(refused.map(r => keyOf(r.kind as Kind, String(r.id))));
  for (const r of batch) {
    const key = keyOf(r.kind, r.id), sh = state.recs[key];
    if (!sh) continue;
    if (no.has(key)) { state.stuck[key] = hashOf(r.stamps); continue; }
    if (canon(sh.s) === canon(r.stamps)) delete sh.d;
  }
}

/** What applying a batch from the service asks of the archive. */
export interface Applied {
  /** Whether anything on this computer changed. */
  changed: boolean;
  /** Files of blocks that went, to delete if nothing else here uses them. */
  dropped: Entry[];
}

const text = (v: unknown, most = 400) => typeof v === 'string' ? v.slice(0, most) : '';
const fileName = (n: unknown) => typeof n === 'string' && n && !/[\\/\x00-\x1f]/.test(n) && n !== '.' && n !== '..' && !n.startsWith('demo-') && n.length <= 200;
const HASH = /^[a-f0-9]{64}$/;

/**
 * Folds records from the service into the archive, in place. `diff` must have run first, so that everything
 * written here already has its stamp. What comes from the service is read as data: a file is a name and a hash,
 * never a path; a project's name must be one a project may have; a field Ghast doesn't know is kept as it is but
 * can never be one every object answers to.
 */
export function apply(state: SyncState, local: Local, incoming: Wire[], fileOf: (name: string) => FileRef | null): Applied {
  const wire = wireOf(local, fileOf), here = localOnly(local.projects);
  const entries = new Map(local.entries.map(e => [e.id, e]));
  const out: Applied = { changed: false, dropped: [] };
  const leaving = new Set<string>(), emptied = new Set<string>();
  let rooms: Room[] | undefined;
  const roomList = () => rooms ??= [...(local.themes[ROOMS_KEY]?.groups ?? [])];

  for (const inc of incoming) {
    if (!inc || typeof inc.id !== 'string' || !inc.stamps || !inc.fields) continue;
    const key = keyOf(inc.kind, inc.id), sh = state.recs[key], w = wire.get(key);
    for (const s of Object.values(inc.stamps)) if (typeof s === 'string') seen(state, s);
    // Something of a project that is kept on this computer only, from a computer where it is not: left where it is.
    const project = text(inc.project) || sh?.p || '';
    if (inc.fields[GONE] !== true && (inc.kind === 'entry' || inc.kind === 'project' || inc.kind === 'board') && here.has(inc.kind === 'entry' ? text(inc.fields.project) || project : text(inc.fields.name) || project)) continue;
    const before: Rec = { fields: sh?.g ? { [GONE]: true } : { ...(w?.fields ?? {}) }, stamps: { ...(sh?.s ?? {}) } };
    const { rec, changed } = merge(before, { fields: inc.fields, stamps: inc.stamps });
    if (!changed) continue;
    const gone = rec.fields[GONE] === true, next: Shadow = { s: rec.stamps, h: gone ? {} : { ...(sh?.h ?? {}) }, ...(sh?.d ? { d: 1 as const } : {}), ...(gone ? { g: 1 as const } : {}), p: gone ? sh?.p : project };
    const f = rec.fields;
    const names = f[FILES] && typeof f[FILES] === 'object' ? f[FILES] as Record<string, FileRef> : {};
    for (const [name, r] of Object.entries(names)) if (fileName(name) && r && HASH.test(r.hash) && Number.isFinite(r.size)) state.remote[name] = { hash: r.hash, size: r.size };

    if (inc.kind === 'entry') {
      const have = entries.get(inc.id);
      // A block of a project kept on this computer only is not anyone else's to delete.
      if (gone) { if (have && here.has(have.project)) continue; if (have) { leaving.add(inc.id); emptied.add(have.project); out.changed = true; } }
      else if (typeof f.project === 'string' && f.project && typeof f.kind === 'string') {
        const e: any = have ?? { id: inc.id };
        for (const k of Object.keys(e)) if (k !== 'id' && !(k in f)) delete e[k];
        for (const [k, v] of Object.entries(f)) if (!NEVER.has(k) && k !== FILES && k !== GONE) e[k] = v;
        // What a block must have to be one, whatever arrived.
        for (const k of ['title', 'body', 'rationale', 'alternatives', 'link']) if (typeof e[k] !== 'string') e[k] = '';
        if (!Array.isArray(e.tags)) e.tags = [];
        if (typeof e.createdAt !== 'string' || !Number.isFinite(Date.parse(e.createdAt))) e.createdAt = new Date(0).toISOString().replace(/\.\d{3}Z$/, 'Z');
        for (const k of ['imageFile', 'mediaFile']) if (e[k] !== undefined && !fileName(e[k])) delete e[k];
        if (e.frames !== undefined && !(Array.isArray(e.frames) && e.frames.every((x: any) => x && typeof x === 'object' && (x.imageFile === undefined || fileName(x.imageFile)) && (x.mediaFile === undefined || fileName(x.mediaFile))))) delete e.frames;
        // A crop, a cut and a voice note name files and numbers, and arrive only as that.
        if (e.crop !== undefined) { const c = cropOf(e.crop); if (c) e.crop = c; else delete e.crop; }
        if (e.voice !== undefined) { const v = voiceOf(e.voice); if (v) e.voice = v; else delete e.voice; }
        if (e.trim !== undefined && !(e.trim && typeof e.trim === 'object' && Number.isFinite(e.trim.from) && Number.isFinite(e.trim.to) && e.trim.from >= 0 && e.trim.to > e.trim.from)) delete e.trim;
        // Its direction, the commit it was kept in, and what it closed: ids and dates only.
        cleanVersioning(e);
        if (e.stage !== undefined && e.stage !== 'seed' && e.stage !== 'growing' && e.stage !== 'evergreen') delete e.stage;
        if (e.status !== undefined && !validEntryStatus(e.status)) delete e.status;
        if (e.links !== undefined) {
          if (Array.isArray(e.links)) {
            const cleaned = [...new Set(e.links.filter((x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 80 && x !== inc.id))].slice(0, 60);
            if (cleaned.length) e.links = cleaned; else delete e.links;
          } else delete e.links;
        }
        delete e.example;
        if (!have) { local.entries.push(e); entries.set(inc.id, e); }
        if (!local.projects.some(p => p.name === e.project)) local.projects.push({ name: e.project });
        out.changed = true;
      } else continue;
    } else if (inc.kind === 'project' || inc.kind === 'board') {
      const name = gone ? sh?.p ?? '' : text(f.name);
      if (!gone && (!validProjectName(name) || projectID(name) !== inc.id)) continue;
      if (inc.kind === 'project') {
        if (gone) { if (name) emptied.add(name); }
        else {
          let p = local.projects.find(x => x.name === name);
          if (!p) { p = { name }; local.projects.push(p); }
          const q = p as any;
          for (const k of PROJECT_FIELDS) if (k !== 'name') { if (k in f) q[k] = f[k]; else delete q[k]; }
          if (p.cover && !(typeof p.cover === 'object' && fileName(p.cover.file))) delete p.cover;
          if (p.look !== undefined && !themeOf(p.look)) delete p.look;
          // Directions arrive as data: names, dates and ids, nothing else. The current one must be one of them.
          if (p.directions !== undefined) { const d = cleanDirections(p.directions); if (d.length) p.directions = d; else delete p.directions; }
          if (p.direction !== undefined && !(typeof p.direction === 'string' && p.directions?.some(d => d.id === p.direction && d.state === 'open'))) delete p.direction;
          if (p.brand !== undefined) { const b = cleanBrand(p.brand); if (b) p.brand = b; else delete p.brand; }
          out.changed = true;
        }
      } else if (gone) { if (name && validProjectName(name) && !here.has(name) && local.themes[name]) { delete local.themes[name]; out.changed = true; } }
      else if (Array.isArray(f.groups)) {
        // The Board's arrangement travels with the board, read as data: anything that isn't a canvas is left behind.
        const canvas = cleanCanvas(f.canvas);
        local.themes[name] = { groups: f.groups as any, ...(f.touched ? { touched: true } : {}), ...(canvas ? { canvas } : {}) }; out.changed = true;
      }
      next.p = name;
    } else if (inc.kind === 'room') {
      const list = roomList(), at = list.findIndex(r => r.id === inc.id);
      if (gone) { if (at >= 0) { list.splice(at, 1); out.changed = true; } }
      else if (typeof f.title === 'string' && Array.isArray(f.ids)) {
        // Blocks of projects kept on this computer only never left it, so no other computer knows they sit in this room: they keep their places here.
        const kept = at >= 0 ? list[at].ids.filter(id => here.has(entries.get(id)?.project ?? '\n')) : [];
        const room: any = { id: inc.id };
        for (const [k, v] of Object.entries(f)) if (!NEVER.has(k) && k !== 'pos' && k !== GONE) room[k] = v;
        room.ids = [...(f.ids as unknown[]).filter(x => typeof x === 'string'), ...kept.filter(id => !(f.ids as unknown[]).includes(id))];
        if (at >= 0) list[at] = room; else list.splice(Math.min(Number.isInteger(f.pos) ? f.pos as number : list.length, list.length), 0, room);
        out.changed = true;
      } else continue;
    } else if (inc.kind === 'settings') {
      if (gone) continue;
      const s = local.settings as any;
      for (const k of TRAVELLING) if (k in f && typeof f[k] === typeof (s[k] ?? f[k])) s[k] = k === 'memory' ? cleanEdits(f[k]) : k === 'appearance' ? cleanAppearance(f[k]) : k === 'customTheme' ? cleanCustomTheme(f[k]) : f[k];
      out.changed = true;
    } else continue;
    state.recs[key] = next;
  }

  if (leaving.size) {
    out.dropped = local.entries.filter(e => leaving.has(e.id));
    const keep = local.entries.filter(e => !leaving.has(e.id));
    local.entries.length = 0; local.entries.push(...keep);
    for (const room of roomList()) if (room.ids.some(id => leaving.has(id))) room.ids = room.ids.filter(id => !leaving.has(id));
  }
  if (rooms) local.themes[ROOMS_KEY] = { groups: rooms, touched: true };
  // A project whose record went, and that holds nothing here any more, goes too. One that still holds something made here stays.
  for (const name of emptied) {
    const rec = state.recs[keyOf('project', projectID(name))];
    if (!rec?.g || local.entries.some(e => e.project === name) || local.settings.currentProject === name) continue;
    const at = local.projects.findIndex(p => p.name === name && !p.localOnly);
    if (at >= 0) { local.projects.splice(at, 1); out.changed = true; }
  }
  // What is here now is what was agreed: remember it as seen, so it is not taken for a change made here.
  const after = wireOf(local, fileOf);
  for (const inc of incoming) {
    const key = keyOf(inc.kind, inc.id), sh = state.recs[key], w = after.get(key);
    if (!sh || sh.g) continue;
    if (!w) continue;
    for (const k of Object.keys(inc.stamps)) if (k !== GONE && sh.s[k] === inc.stamps[k]) { if (k in w.fields) sh.h[k] = hashOf(w.fields[k]); else delete sh.h[k]; }
    const f = w.fields[FILES] as Record<string, FileRef> | undefined;
    if (f) sh.f = Object.values(f).map(x => x.hash); else delete sh.f;
  }
  return out;
}

/** Whether this computer's archive has gone missing under the memory of it: nothing here, where there was a good deal. Then it is brought down again, not deleted everywhere. */
export function lostArchive(state: SyncState, wire: Map<string, WireRec>): boolean {
  let here = 0, known = 0;
  for (const w of wire.values()) if (w.kind === 'entry') here++;
  for (const [key, sh] of Object.entries(state.recs)) if (key.startsWith('entry\n') && !sh.g) known++;
  return here === 0 && known >= 20;
}

/** How many records are waiting to go: changed here, and not ones the service has already refused as they are. */
export function waiting(state: SyncState): number {
  let n = 0;
  for (const [key, sh] of Object.entries(state.recs)) if (sh.d && state.stuck[key] !== hashOf(sh.s)) n++;
  return n;
}

/** Hashes the service holds that no record names any more, among those some changed record used to name. */
export function unnamed(state: SyncState, candidates: Iterable<string>): string[] {
  const named = new Set<string>();
  for (const sh of Object.values(state.recs)) if (!sh.g) for (const h of sh.f ?? []) named.add(h);
  return [...new Set(candidates)].filter(h => !named.has(h));
}

export type { SyncStatus } from './syncstatus';
export { statusLine } from './syncstatus';
