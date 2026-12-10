// Rewards, gently. The rules behind the profile's plain facts, the
// keepsakes, the seasons' letters, "a year ago today" and weeks tended.
//
// What these have in common: nothing here can be lost, nothing counts down,
// and nothing is compared with anyone. A keepsake is a first that happened,
// and does not exist before it does. A letter is made of the person's own
// whys and pictures, with nothing written for them. Weeks tended only ever
// goes up. Everything is worked out from the person's own blocks (never the
// shipped examples), on this computer, with no model.

import type { Room } from './rooms';
import { Entry, byTime, displayTitle, hasWhy, isAutomatic, isKeyMoment, own } from './types';

const DAY = 86_400_000;
const t = (iso: string) => Date.parse(iso);
/** The person's own blocks with a date that can be read, oldest first. Nothing is later than now: a clock set wrong must not make firsts in the future. */
function mine(entries: Entry[], now: number): Entry[] {
  return own(entries).filter(e => { const at = t(e.createdAt); return Number.isFinite(at) && at <= now; }).sort(byTime);
}
/** A why the person wrote. A block kept from someone else carries their words, not the keeper's. */
export const wroteWhy = (e: Entry) => !e.via && hasWhy(e);
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// MARK: The plain facts, and weeks tended

export interface Facts { kept: number; whys: number; rooms: number; since: string }
/** What a profile may say about an archive: how much is kept, how many whys were written, how many rooms are open, and since when. */
export function factsOf(entries: Entry[], rooms: Room[], now = Date.now()): Facts {
  const list = mine(entries, now);
  return { kept: list.length, whys: list.filter(wroteWhy).length, rooms: rooms.length, since: list[0]?.createdAt ?? '' };
}

/** The Monday a moment's week starts on, in the person's own time. */
function weekOf(ms: number): string {
  const d = new Date(ms); d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return day(d);
}
/**
 * Weeks in which anything was kept. A week with nothing in it changes nothing: this is a count, not a run, so there
 * is nothing to break and nothing to keep up.
 */
export function weeksTended(entries: Entry[], now = Date.now()): number {
  return new Set(mine(entries, now).map(e => weekOf(t(e.createdAt)))).size;
}

/** Weeks tended as it is shown: never fewer than were once counted, so deleting old blocks takes nothing back. */
export const weeksEver = (entries: Entry[], counted: unknown, now = Date.now()) => Math.max(weeksTended(entries, now), typeof counted === 'number' && Number.isFinite(counted) && counted > 0 ? Math.floor(counted) : 0);

// MARK: Keepsakes

export type KeepsakeKind = 'why' | 'room' | 'pivot' | 'told' | 'connection' | 'year';
/** A first that happened: which, when, and the block it came from (with its title as it was, so it still reads if the block goes). */
export interface Keepsake { kind: KeepsakeKind; at: string; entry?: string; title?: string; project?: string; room?: string }
export const KEEPSAKE_KINDS: KeepsakeKind[] = ['why', 'room', 'pivot', 'told', 'connection', 'year'];
export const KEEPSAKES: Record<KeepsakeKind, { name: string; object: string; says: string }> = {
  why: { name: 'First why', object: 'A slip of paper', says: 'The first reason written down.' },
  room: { name: 'First room opened', object: 'A key', says: 'The first room, for what is kept for good.' },
  pivot: { name: 'First turning point', object: 'A signpost', says: 'The first block marked as a turning point.' },
  told: { name: 'First project told', object: 'A folded letter', says: 'The first time a project was told to someone.' },
  connection: { name: 'First connection', object: 'A knot', says: 'The first room to hold blocks of two projects.' },
  year: { name: 'First year', object: 'A ring of a tree', says: 'A year since the first block.' },
};

/** What the keepsakes are worked out from. `told` is the telling that has just been made, if one has. */
export interface KeepsakeFacts { entries: Entry[]; rooms: Room[]; told?: { project: string } }

/**
 * The keepsakes that have come due and are not yet kept. A kind is only ever found once: what is in `have` stays as
 * it is, whatever happens to the block afterwards.
 *
 * `fresh` is the first look ever (an archive from before keepsakes existed): then each is dated as well as the
 * archive can say, which may be long ago. After that a first is dated when it is noticed, which is when it happened.
 */
export function keepsakesDue(now: number, have: Keepsake[], facts: KeepsakeFacts, fresh = false): Keepsake[] {
  const has = new Set(have.map(k => k.kind)), list = mine(facts.entries, now), by = new Map(list.map(e => [e.id, e])), out: Keepsake[] = [];
  const iso = (ms: number) => new Date(Math.min(ms, now)).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const from = (e: Entry | undefined) => e ? { entry: e.id, title: displayTitle(e), project: e.project } : {};
  const add = (kind: KeepsakeKind, at: number, e?: Entry, more: Partial<Keepsake> = {}) => { if (!has.has(kind) && Number.isFinite(at)) { has.add(kind); out.push({ kind, at: iso(at), ...from(e), ...more }); } };
  const made = (e: Entry) => fresh ? t(e.createdAt) : now;

  const why = list.find(wroteWhy);
  if (why) add('why', made(why), why);
  const pivot = list.find(e => e.pivot);
  if (pivot) add('pivot', made(pivot), pivot);

  const room = facts.rooms[0];
  if (room) {
    const first = room.ids.map(id => by.get(id)).find(Boolean), opened = t(room.at ?? '');
    add('room', Number.isFinite(opened) ? opened : fresh && first ? t(first.createdAt) : now, first, { room: room.title });
  }
  // A connection between two projects: the first room to hold the person's blocks from more than one.
  for (const r of facts.rooms) {
    const inIt = r.ids.map(id => by.get(id)).filter((e): e is Entry => !!e && !e.via), other = inIt.find(e => e.project !== inIt[0].project);
    if (!other) continue;
    add('connection', fresh ? Math.max(t(inIt[0].createdAt), t(other.createdAt), t(r.at ?? '') || 0) : now, other, { room: r.title });
    break;
  }
  if (facts.told) {
    const of = list.filter(e => e.project === facts.told!.project);
    if (of.length) add('told', now, [...of].reverse().find(isKeyMoment) ?? of[of.length - 1]);
  }
  if (list[0]) {
    const d = new Date(t(list[0].createdAt)); d.setFullYear(d.getFullYear() + 1);
    if (d.getTime() <= now) add('year', d.getTime(), list[0]);
  }
  return out;
}

/** Keepsakes as they were stored, made safe to draw: known kinds, one of each, readable dates, oldest first. */
export function keepsakesFrom(raw: unknown): Keepsake[] {
  const seen = new Set<string>(), out: Keepsake[] = [], str = (v: unknown, n: number) => typeof v === 'string' && v ? v.slice(0, n) : undefined;
  for (const k of Array.isArray(raw) ? raw : []) {
    if (!k || typeof k !== 'object' || !KEEPSAKE_KINDS.includes(k.kind) || seen.has(k.kind) || !Number.isFinite(Date.parse(k.at))) continue;
    seen.add(k.kind);
    out.push({ kind: k.kind, at: new Date(Date.parse(k.at)).toISOString().replace(/\.\d{3}Z$/, 'Z'), entry: str(k.entry, 80), title: str(k.title, 300), project: str(k.project, 120), room: str(k.room, 120) });
  }
  return out.sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
}
/** A keepsake as it is shown to other people, when its owner chose to show the shelf: which, when, and the block's title. Never the block's id or its project. */
export const shownKeepsake = (k: Keepsake) => ({ kind: k.kind, at: k.at, ...(k.title ? { title: k.title } : {}) });

// MARK: A year ago today

export interface Ago {
  /** Dismissing is by this: one card a day, and once dismissed it stays away. */
  id: string;
  span: 'year' | 'month';
  /** How many years ago, when it is years. */
  years: number;
  /** The day it was, as a date at noon. */
  date: string;
  /** What was kept that day, the ones with the person's words and pictures first. Four at most. */
  entries: Entry[];
  label: string;
}

/**
 * What was kept on this day a year ago: or two, three years, the nearest that has anything. While the archive is
 * younger than a year, a month ago instead. Null when that day holds nothing: most days it does, and that is fine.
 */
export function agoToday(entries: Entry[], now = Date.now()): Ago | null {
  const list = mine(entries, now).filter(e => !e.via);
  if (!list.length) return null;
  const today = new Date(now), first = new Date(t(list[0].createdAt));
  const on = (d: Date) => { const key = day(d); return list.filter(e => day(new Date(t(e.createdAt))) === key); };
  const best = (found: Entry[]) => [...found].sort((a, b) => score(b) - score(a) || (a.createdAt < b.createdAt ? -1 : 1)).slice(0, 4);
  const score = (e: Entry) => (wroteWhy(e) ? 4 : 0) + (e.pivot ? 2 : 0) + (e.imageFile ? 1 : 0) - (isAutomatic(e) ? 3 : 0);
  const make = (span: 'year' | 'month', years: number, d: Date, found: Entry[]): Ago => ({
    id: `ago:${span}:${day(today)}`, span, years, date: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).toISOString(), entries: best(found),
    label: span === 'month' ? 'A month ago today' : years === 1 ? 'A year ago today' : `${NUMBER[years] ?? years} years ago today`,
  });
  for (let n = 1; today.getFullYear() - n >= first.getFullYear(); n++) {
    const d = new Date(today.getFullYear() - n, today.getMonth(), today.getDate(), 12);
    // The 29th of February has no "today" in most years.
    if (d.getMonth() !== today.getMonth()) continue;
    const found = on(d);
    if (found.length) return make('year', n, d, found);
  }
  const aYear = new Date(first); aYear.setFullYear(aYear.getFullYear() + 1);
  if (aYear.getTime() > now) {
    const d = new Date(today.getFullYear(), today.getMonth() - 1, today.getDate(), 12);
    // The 31st has no month ago in a month of thirty days.
    if (d.getDate() === today.getDate()) { const found = on(d); if (found.length) return make('month', 0, d, found); }
  }
  return null;
}
const NUMBER: Record<number, string> = { 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten' };

// MARK: Seasons

/** A month ('2026-11') or a year ('2026') that has ended. */
export interface Season { id: string; kind: 'month' | 'year'; title: string; from: number; to: number }
export interface LetterWhy { id: string; at: string; title: string; words: string; project: string; imageFile?: string; pivot?: boolean }
/** A look-back letter: the season's plain figures, then the person's own whys and pictures. Ghast's own words in it are counts and dates. */
export interface Letter {
  season: Season;
  /** What was kept, in one plain sentence of figures. */
  opening: string;
  figures: { kept: number; whys: number; days: number; projects: string[]; turns: number };
  /** The person's own reasons, oldest first, each with the block it was written on. */
  whys: LetterWhy[];
  /** Pictures kept by hand that are not already beside a why. */
  pictures: { id: string; imageFile: string; title: string; at: string }[];
  first?: { id: string; title: string; at: string };
  last?: { id: string; title: string; at: string };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function seasonOf(id: string): Season | null {
  const m = /^(\d{4})(?:-(\d{2}))?$/.exec(id);
  if (!m) return null;
  const y = Number(m[1]), mo = m[2] ? Number(m[2]) - 1 : null;
  if (mo !== null && (mo < 0 || mo > 11)) return null;
  return mo === null ? { id, kind: 'year', title: String(y), from: new Date(y, 0, 1).getTime(), to: new Date(y + 1, 0, 1).getTime() }
    : { id, kind: 'month', title: `${MONTHS[mo]} ${y}`, from: new Date(y, mo, 1).getTime(), to: new Date(y, mo + 1, 1).getTime() };
}
const inSeason = (s: Season, e: Entry) => { const at = t(e.createdAt); return at >= s.from && at < s.to; };
/** Worth a letter: something in it was kept on purpose. A month of nothing but automatic captures has nothing to say in the person's words or pictures. */
const worth = (list: Entry[]) => list.some(e => !e.via && (wroteWhy(e) || (!isAutomatic(e) && !!e.imageFile)));

/** Every month and year that has ended and has something to look back on, newest first. The month and the year still running have no letter yet. */
export function seasons(entries: Entry[], now = Date.now()): Season[] {
  const list = mine(entries, now), months = new Set<string>(), years = new Set<string>();
  for (const e of list) { const d = new Date(t(e.createdAt)); months.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); years.add(String(d.getFullYear())); }
  return [...months, ...years].map(seasonOf).filter((s): s is Season => !!s && s.to <= now && worth(list.filter(e => inSeason(s, e))))
    .sort((a, b) => b.to - a.to || (a.kind === b.kind ? 0 : a.kind === 'year' ? -1 : 1));
}

const count = (n: number, one: string, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
/**
 * The letter for a season. The whys are chosen so the whole stretch is heard from: turning points first, then the
 * rest spread across the season, and set down in the order they were written. Nothing is summed up or reworded.
 */
export function letterFor(entries: Entry[], id: string, now = Date.now()): Letter | null {
  const season = seasonOf(id);
  if (!season || season.to > now) return null;
  const list = mine(entries, now).filter(e => inSeason(season, e));
  if (!worth(list)) return null;
  const most = season.kind === 'year' ? 12 : 6, said = list.filter(wroteWhy);
  const turns = said.filter(e => e.pivot).slice(0, most), rest = said.filter(e => !e.pivot), room = most - turns.length;
  // Evenly through what is left, so a busy first week does not speak for the whole month.
  const spread = room >= rest.length ? rest : Array.from({ length: room }, (_, i) => rest[Math.floor((i * rest.length) / room)]);
  const chosen = [...turns, ...spread].sort(byTime);
  const words = (e: Entry) => (e.rationale.trim() || e.body.trim()).replace(/\s*\n\s*/g, ' ');
  const whys: LetterWhy[] = chosen.map(e => ({ id: e.id, at: e.createdAt, title: displayTitle(e), words: words(e), project: e.project, ...(e.imageFile ? { imageFile: e.imageFile } : {}), ...(e.pivot ? { pivot: true } : {}) }));
  const beside = new Set(chosen.map(e => e.id));
  const pics = list.filter(e => e.imageFile && !e.via && !isAutomatic(e) && !beside.has(e.id));
  const some = season.kind === 'year' ? 12 : 8, pictures = (pics.length <= some ? pics : Array.from({ length: some }, (_, i) => pics[Math.floor((i * pics.length) / some)]))
    .map(e => ({ id: e.id, imageFile: e.imageFile!, title: displayTitle(e), at: e.createdAt }));
  const projects = [...new Set(list.map(e => e.project))], days = new Set(list.map(e => day(new Date(t(e.createdAt))))).size;
  const figures = { kept: list.length, whys: said.length, days, projects, turns: list.filter(e => e.pivot).length };
  const where = projects.length === 1 ? `in ${projects[0]}` : `across ${projects.length} projects`;
  const opening = `${count(list.length, 'block')} kept ${where}, on ${count(days, 'day')}. ${said.length ? `${count(said.length, 'has', 'have')} a why in your words.` : 'None has a why yet.'}`;
  const hand = list.filter(e => !isAutomatic(e)), ends = hand.length ? hand : list, ref = (e: Entry) => ({ id: e.id, title: displayTitle(e), at: e.createdAt });
  return { season, opening, figures, whys, pictures, first: ref(ends[0]), last: ends.length > 1 ? ref(ends[ends.length - 1]) : undefined };
}
/** A live preview of the month still running, so Monthly recap is useful before the first month ends. */
export function currentMonthLetter(entries: Entry[], now = Date.now()): Letter | null {
  const d = new Date(now);
  const id = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const season = seasonOf(id);
  if (!season) return null;
  const list = mine(entries, now).filter(e => inSeason(season, e));
  if (!worth(list)) return null;
  const said = list.filter(wroteWhy), chosen = said.slice(-6).sort(byTime);
  const words = (e: Entry) => (e.rationale.trim() || e.body.trim()).replace(/\s*\n\s*/g, ' ');
  const whys: LetterWhy[] = chosen.map(e => ({ id: e.id, at: e.createdAt, title: displayTitle(e), words: words(e), project: e.project, ...(e.imageFile ? { imageFile: e.imageFile } : {}), ...(e.pivot ? { pivot: true } : {}) }));
  const beside = new Set(chosen.map(e => e.id));
  const pictures = list.filter(e => e.imageFile && !e.via && !isAutomatic(e) && !beside.has(e.id)).slice(-8)
    .map(e => ({ id: e.id, imageFile: e.imageFile!, title: displayTitle(e), at: e.createdAt }));
  const projects = [...new Set(list.map(e => e.project))], days = new Set(list.map(e => day(new Date(t(e.createdAt))))).size;
  const figures = { kept: list.length, whys: said.length, days, projects, turns: list.filter(e => e.pivot).length };
  const where = projects.length === 1 ? `in ${projects[0]}` : `across ${projects.length} projects`;
  const opening = `${count(list.length, 'reference')} kept so far ${where}, on ${count(days, 'day')}. ${said.length ? `${count(said.length, 'has', 'have')} a why in your words.` : 'None has a why yet.'}`;
  const hand = list.filter(e => !isAutomatic(e)), ends = hand.length ? hand : list, ref = (e: Entry) => ({ id: e.id, title: displayTitle(e), at: e.createdAt });
  return { season, opening, figures, whys, pictures, first: ref(ends[0]), last: ends.length > 1 ? ref(ends[ends.length - 1]) : undefined };
}
/** A file name for a letter framed in the export studio. */
export const letterName = (s: Season) => `Ghast, ${s.title} looked back on`;

// MARK: Someone connected one of your blocks

/** What the service tells a block's first owner, once, when someone connects it into a public room of their own. */
export interface Connected { id: string; handle: string; name: string; slug: string; room: string; block: string; title: string; words: string; at: string }
/** The line it is shown as: who, which block, into which room. Their own words, if they wrote any, are set apart in the serif by whoever draws it. There is no count anywhere. */
export function connectedLine(c: Pick<Connected, 'name' | 'handle' | 'title' | 'room'>): string {
  const who = (c.name || '').trim() || `@${c.handle}`, what = (c.title || '').trim();
  return `${who} connected ${what ? `“${what}”` : 'one of your blocks'} into ${(c.room || '').trim() || 'a room of theirs'}`;
}

// MARK: The profile's own fields

/** Where someone is from: one short line. */
export const cleanPlace = (v: unknown) => (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, 60);
/** A link on a profile is a web address or nothing: typed without its https://, it gets one. */
export function cleanLink(v: unknown): string {
  const raw = (typeof v === 'string' ? v : '').trim();
  if (!raw || /\s/.test(raw) || raw.length > 200) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw)) return '';
  try { const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && !u.username && !u.password ? u.href : ''; } catch { return ''; }
}
/** A link as it is read: without its scheme, its www or a trailing slash. */
export const linkLabel = (link: string) => link.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
