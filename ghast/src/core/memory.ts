// Design memory: what Ghast has learned of a person's taste, from their own
// archive, for them to read and correct, and for the agents they allow to
// build in it. No model is involved unless the person asks for one, and
// then only to suggest. Every line is worked out here from the blocks
// themselves, the same way each time, and every claim cites the blocks it
// came from: their ids, their dates and the person's own words.
//
// Where it comes from:
//   - principles: what the person marked as one (a guidelines room, a tag
//     principle / rule), and ideas their whys keep coming back to, the same
//     way, in two blocks or more (src/core/concepts.ts reads which ideas a
//     why names and which way it leans). A principle is always one of the
//     person's own sentences, never a title, a fragment or a template;
//   - decisions and turning points, with what else was considered;
//   - dead ends: what was tried and dropped, and why;
//   - colours of kept pictures (read by the window, kept on the block), type
//     named in the person's words, references collected.
//
// The person can pin a principle, strike one out, put it in their own words,
// write one of their own, and mark blocks "never share". With an AI key set,
// they can ask a model to read the whys again: what it proposes is kept as
// suggested until they accept it, one by one. Those edits are `MemoryEdits`,
// kept in settings (they travel with the private copy). An agent never sees
// a struck principle, a suggestion not accepted, or a block marked never share.

import { root } from './ask';
import { BrandSpec, cleanBrand } from './brand';
import { CONCEPTS, conceptName, conceptsIn, leaning, leansOn, mentions } from './concepts';
import { cleanDirections, cleanVersioning, directionByID } from './directions';
import { mergePalettes, parseHex, validHex } from './cover';
import { ROOM_KINDS, Room, kindOf } from './rooms';
import { FILLER, STOP, themeOf, words as contentWords } from './sense';
import { Entry, ProjectMeta, byTime, displayTitle, isAutomatic, isImageFile, own } from './types';

// MARK: The shape of it

/** One block a claim stands on: which, when, where, and the person's own words from it (empty when it has none). */
export interface Cite { id: string; at: string; project: string; title: string; words: string; never?: boolean }

/** rule: marked by the person; pattern: an idea their whys keep coming back to; yours: written by them; suggested: proposed by a model at their asking. ('theme' is no longer made.) */
export type PrincipleFrom = 'rule' | 'pattern' | 'theme' | 'yours' | 'suggested';
export interface Principle {
  /** Stable across rebuilds, so a pin or a strike stays on the same principle. */
  key: string;
  /** The principle: one of the person's own sentences, as they wrote it (a first capital and a full stop put on), or theirs reworded. */
  text: string;
  /** The sentence is the person's own words: set in the serif. False only for a model's suggestion. */
  said: boolean;
  from: PrincipleFrom;
  /** How Ghast came to it, in a few words: "Tagged principle", "Said in 4 reasons, 2026-10-17 to 2026-10-19". */
  basis: string;
  /** What it is about, in a few plain words: the rule's own title, or the idea the whys come back to ("quiet, calm design"). */
  about?: string;
  cites: Cite[];
  pinned?: boolean; struck?: boolean; edited?: boolean;
  /** A model proposed it and the person has not accepted it yet. Never given to an agent. */
  suggested?: boolean;
  /** The ideas it is for, and the ideas it is against (ids in src/core/concepts.ts), for checking a proposed design against it. */
  pos: string[]; neg: string[];
}
export interface Decision {
  cite: Cite; title: string; why: string; alternatives: string; pivot: boolean;
  /** The decision as a line: "Chose “X” over “Y” because “their words”" when the block names both and a reason, else their words. */
  text?: string;
}
export interface Rejected {
  /** What was dropped, in the person's words where there are some. */
  what: string;
  /** Their reason, if they wrote one. */
  why: string;
  how: 'considered' | 'dropped' | 'abandoned';
  cite: Cite;
  /** The ideas what was dropped stood for (concept ids; "!id" for against one), for knowing when a proposal brings it back. */
  neg: string[];
  /** As a line: "Chose “X” over “Y” because “their words”" when the data says so, else their words. */
  text?: string;
}
/** What the whys say of one idea, one way: every block that says it, for checking a proposal even where there is no principle. */
export interface Evidence { concept: string; name: string; stance: 1 | -1; cites: Cite[]; said: string[] }
export interface Theme { term: string; count: number; cites: Cite[] }
export interface Swatch { hex: string; cites: Cite[] }
export interface TypeSeen { name: string; liked: boolean; cites: Cite[] }
export interface Reference { title: string; link: string; host: string; cite: Cite }

export interface Memory {
  /** A project's name, or null for the whole archive. */
  scope: string | null;
  /** The scope is a project that came with Ghast, not the person's own work. */
  example: boolean;
  audience: 'self' | 'agent';
  built: string;
  /** Blocks read, and how many of them carry the person's own words. */
  blocks: number; worded: number;
  /** Blocks in scope left out because the person marked them never share (said only to the person). */
  withheld: number;
  principles: Principle[];
  decisions: Decision[];
  rejected: Rejected[];
  themes: Theme[];
  palette: Swatch[];
  type: TypeSeen[];
  references: Reference[];
  /** Structured brand blocks for this project, if defined. */
  brand?: BrandSpec;
  /** What the whys say of each idea they name, for and against, with the blocks. */
  evidence?: Evidence[];
}

/** What the person changed: kept in settings as `memory`. */
export interface OwnPrinciple { key: string; text: string; at: string; project?: string }
/** A principle a model proposed from the person's words, at their asking: kept as suggested until they accept it. */
export interface Suggestion { key: string; text: string; ids: string[]; at: string; project?: string; accepted?: boolean }
export interface MemoryEdits {
  pinned: string[];
  struck: string[];
  /** A principle put in the person's own words, by key. */
  words: Record<string, string>;
  own: OwnPrinciple[];
  /** What a model proposed, when the person asked it to read their whys again. */
  suggested?: Suggestion[];
}
export const NO_EDITS: MemoryEdits = { pinned: [], struck: [], words: {}, own: [] };

export interface MemoryInput {
  entries: Entry[];
  projects?: ProjectMeta[];
  rooms?: Room[];
  edits?: unknown;
  scope: string | null;
  audience: 'self' | 'agent';
  now?: number;
}

// MARK: Edits

const str = (v: unknown, most: number) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '';
const KEY = /^[a-z]{1,6}:[\w:.\-À-￿]{1,120}$/i;
const okKey = (k: unknown): k is string => typeof k === 'string' && KEY.test(k) && k !== '__proto__';

/** Edits as they may be kept, whatever arrived: known fields, keys that are keys, words that are short enough. */
export function cleanEdits(raw: unknown): MemoryEdits {
  const r: any = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const keys = (v: unknown) => Array.isArray(v) ? [...new Set(v.filter(okKey))].slice(0, 400) : [];
  const words: Record<string, string> = Object.create(null);
  if (r.words && typeof r.words === 'object' && !Array.isArray(r.words)) for (const [k, v] of Object.entries(r.words)) { const t = str(v, 280); if (okKey(k) && t) words[k] = t; }
  const ownList: OwnPrinciple[] = Array.isArray(r.own) ? r.own.flatMap((o: any) => {
    const text = str(o?.text, 280), at = typeof o?.at === 'string' && Number.isFinite(Date.parse(o.at)) ? o.at : '';
    if (!okKey(o?.key) || !String(o.key).startsWith('own:') || !text || !at) return [];
    const project = str(o?.project, 200);
    return [{ key: o.key, text, at, ...(project ? { project } : {}) }];
  }).slice(0, 200) : [];
  const suggested: Suggestion[] = Array.isArray(r.suggested) ? r.suggested.flatMap((o: any) => {
    const text = str(o?.text, 280), at = typeof o?.at === 'string' && Number.isFinite(Date.parse(o.at)) ? o.at : '';
    const ids = Array.isArray(o?.ids) ? [...new Set(o.ids.filter((x: unknown): x is string => typeof x === 'string' && /^[\w-]{1,64}$/.test(x)))].slice(0, 12) : [];
    if (!okKey(o?.key) || !String(o.key).startsWith('ai:') || !text || !at || !ids.length) return [];
    const project = str(o?.project, 200);
    return [{ key: o.key, text, ids, at, ...(project ? { project } : {}), ...(o.accepted === true ? { accepted: true } : {}) }];
  }).slice(0, 60) : [];
  return { pinned: keys(r.pinned), struck: keys(r.struck), words, own: ownList, ...(suggested.length ? { suggested } : {}) };
}

const without = (list: string[], key: string) => list.filter(k => k !== key);
export const pin = (e: MemoryEdits, key: string, on = true): MemoryEdits => ({ ...e, pinned: on ? [...without(e.pinned, key), key] : without(e.pinned, key), struck: on ? without(e.struck, key) : e.struck });
export const strike = (e: MemoryEdits, key: string, on = true): MemoryEdits => ({ ...e, struck: on ? [...without(e.struck, key), key] : without(e.struck, key), pinned: on ? without(e.pinned, key) : e.pinned });
/** The person's own words for a principle. Empty words put Ghast's back. */
export function reword(e: MemoryEdits, key: string, text: string): MemoryEdits {
  const words = { ...e.words }, t = str(text, 280);
  if (t) words[key] = t; else delete words[key];
  // A principle the person wrote is changed where it is kept.
  if (key.startsWith('own:')) return { ...e, own: e.own.map(o => o.key === key && t ? { ...o, text: t } : o) };
  return { ...e, words };
}
export function addOwn(e: MemoryEdits, text: string, at: string, project?: string | null, key = `own:${Date.parse(at).toString(36)}${Math.random().toString(36).slice(2, 6)}`): MemoryEdits {
  const t = str(text, 280);
  if (!t) return e;
  return { ...e, own: [...e.own, { key, text: t, at, ...(project ? { project } : {}) }], pinned: [...e.pinned, key] };
}
export const removeOwn = (e: MemoryEdits, key: string): MemoryEdits => ({ ...e, own: e.own.filter(o => o.key !== key), pinned: without(e.pinned, key), struck: without(e.struck, key) });
/** A model's suggestions, kept beside what is there: a suggestion already made, or already accepted, is not made twice. */
export function suggest(e: MemoryEdits, list: Omit<Suggestion, 'key' | 'accepted'>[]): MemoryEdits {
  const had = e.suggested ?? [];
  const same = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === b.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const fresh = list.filter(s => !had.some(h => same(h.text, s.text)) && !e.own.some(o => same(o.text, s.text)))
    .map((s, i) => ({ ...s, key: `ai:${Date.parse(s.at).toString(36)}${i.toString(36)}${Math.random().toString(36).slice(2, 5)}` }));
  return { ...e, suggested: [...had, ...fresh].slice(-60) };
}
/** The person accepts a suggestion: from now on it is a principle agents are given, still citing its blocks. */
export const accept = (e: MemoryEdits, key: string): MemoryEdits => ({ ...e, suggested: (e.suggested ?? []).map(s => s.key === key ? { ...s, accepted: true } : s) });
/** The person turns a suggestion down: it is gone. */
export const dismiss = (e: MemoryEdits, key: string): MemoryEdits => ({ ...e, suggested: (e.suggested ?? []).filter(s => s.key !== key), pinned: without(e.pinned, key), struck: without(e.struck, key) });

// MARK: Reading words

/** The person's own words on a block: their why, and a decision's or a note's text. Never captured text, never what a model saw. */
export function wordsOf(e: Entry): string {
  return [e.rationale, e.kind === 'decision' || e.kind === 'note' ? e.body : ''].map(s => (s ?? '').trim()).filter(Boolean).join(' ');
}
const clip = (s: string, most = 220) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > most ? t.slice(0, most - 1).replace(/\s+\S*$/, '') + '…' : t; };
/** Their words for a citation: the why first, else the first lines of a decision or note. */
const quoteOf = (e: Entry) => clip(e.rationale?.trim() || (e.kind === 'decision' || e.kind === 'note' ? e.body ?? '' : ''));
export const citeOf = (e: Entry): Cite => ({ id: e.id, at: e.createdAt.slice(0, 10), project: e.project, title: displayTitle(e), words: quoteOf(e), ...(e.neverShare ? { never: true } : {}) });

const tokens = (text: string) => text.toLowerCase().replace(/’/g, "'").match(/[a-z0-9][a-z0-9'-]*/g) ?? [];
/** Roots of the words that carry a subject. */
export function rootsOf(text: string): string[] {
  return [...new Set(tokens(text).filter(w => w.length > 2 && !STOP.has(w) && !FILLER.has(w) && !/^\d+$/.test(w)).map(root).filter(r => r.length > 2))];
}
/** The word is among the roots, as itself or as the start of a longer relative. */
export function holds(roots: Iterable<string>, w: string): boolean {
  for (const h of roots) if (h === w || (w.length >= 5 && h.length >= 5 && (h.startsWith(w) || w.startsWith(h)))) return true;
  return false;
}

/** Words that say something was let go. */
const DROPPED = /\b(dead[- ]ends?|killed|kill it|dropped|drop it|scrap(ped)?|nope|didn'?t work|doesn'?t work|not building|undid|gave up|abandon(ed)?|rejected|ditched|parking|parked|not enough|way too|too (?:much|many)|no good|won'?t work|not this|not it)\b/i;
const TOO = /\btoo ([a-z][a-z-]{2,20})\b/gi;
const RULE_TAGS = new Set(['principle', 'principles', 'rule', 'rules', 'guideline', 'guidelines']);
const DROP_TAGS = new Set(['rejected', 'dropped', 'dead end', 'dead-end', 'killed']);

/** Typefaces and families a designer might name. Matched as whole words in their own words, a model's description and tags. */
const TYPE: [RegExp, string][] = ([
  ['inter', 'Inter'], ['helvetica neue', 'Helvetica Neue'], ['helvetica', 'Helvetica'], ['arial', 'Arial'], ['geist mono', 'Geist Mono'], ['geist', 'Geist'],
  ['newsreader', 'Newsreader'], ['sf pro', 'SF Pro'], ['san francisco', 'San Francisco'], ['roboto', 'Roboto'], ['ibm plex', 'IBM Plex'], ['söhne', 'Söhne'], ['sohne', 'Söhne'],
  ['gt america', 'GT America'], ['graphik', 'Graphik'], ['futura', 'Futura'], ['eb garamond', 'EB Garamond'], ['garamond', 'Garamond'], ['times new roman', 'Times New Roman'],
  ['georgia', 'Georgia'], ['playfair', 'Playfair'], ['instrument serif', 'Instrument Serif'], ['space grotesk', 'Space Grotesk'], ['dm sans', 'DM Sans'], ['dm mono', 'DM Mono'],
  ['dm serif', 'DM Serif'], ['jetbrains mono', 'JetBrains Mono'], ['fira', 'Fira'], ['manrope', 'Manrope'], ['satoshi', 'Satoshi'], ['neue haas', 'Neue Haas Grotesk'],
  ['akzidenz', 'Akzidenz-Grotesk'], ['univers', 'Univers'], ['gill sans', 'Gill Sans'], ['avenir', 'Avenir'], ['proxima nova', 'Proxima Nova'], ['lora', 'Lora'],
  ['merriweather', 'Merriweather'], ['source serif', 'Source Serif'], ['source sans', 'Source Sans'], ['work sans', 'Work Sans'], ['poppins', 'Poppins'],
  ['montserrat', 'Montserrat'], ['caslon', 'Caslon'], ['bodoni', 'Bodoni'], ['baskerville', 'Baskerville'], ['didot', 'Didot'], ['clarendon', 'Clarendon'], ['jenson', 'Jenson'], ['recoleta', 'Recoleta'], ['canela', 'Canela'], ['tiempos', 'Tiempos'], ['signifier', 'Signifier'], ['diatype', 'ABC Diatype'],
  ['favorit', 'ABC Favorit'], ['suisse', 'Suisse'], ['neue montreal', 'Neue Montreal'], ['mona sans', 'Mona Sans'], ['serif', 'Serif'], ['sans-serif', 'Sans-serif'],
  ['monospace', 'Monospace'], ['grotesk', 'Grotesk'], ['grotesque', 'Grotesque'], ['italic', 'Italic'],
] as [string, string][]).map(([w, name]) => [new RegExp(`(?<![\\w-])${w.replace(/ /g, '\\s+')}(?![\\w-])`, 'i'), name]);

// MARK: Building it

const DAY = 86_400_000;
const byKey = (a: { key: string }, b: { key: string }) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
const host = (link: string) => { try { return new URL(link).hostname.replace(/^www\./, ''); } catch { return ''; } };
const near = (a: string, b: string) => { const x = parseHex(a), y = parseHex(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 48; };

// MARK: The person's sentences

/** One sentence of the person's own words on a block: from their why, or a decision's or a note's text. */
interface Said { text: string; raw: string; e: Entry; body: boolean; key: string }
/** A block's own words, sentence by sentence. Never its title, never what was not chosen, never what a model saw. */
export function sentencesOf(e: Entry): Said[] {
  const out: Said[] = [];
  const parts: [string, boolean][] = [[e.rationale ?? '', false], [e.kind === 'decision' || e.kind === 'note' ? e.body ?? '' : '', true]];
  for (const [src, body] of parts) for (const raw of src.split(/(?<=[.!?…])\s+|\n+|\s+\/\s+|;\s+/)) {
    const t = raw.replace(/\s+/g, ' ').trim().replace(/^[-•*]\s+/, '');
    if (t) out.push({ text: asSentence(t), raw: t, e, body, key: t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() });
  }
  return out;
}
/** As it was written, with a first capital and a full stop: "nobody types metadata" → "Nobody types metadata." */
const asSentence = (t: string) => { const s = t.replace(/[\s,;:–—-]+$/, ''); return (/^[a-z]/.test(s) ? s[0].toUpperCase() + s.slice(1) : s) + (/[.!?…”"')]$/.test(s) ? '' : '.'); };
/** Enough of a sentence to stand as a principle: three words or more, not a question, not a label. */
const whole = (t: string) => { const w = t.match(/[A-Za-z][A-Za-z'’-]*/g) ?? []; return w.length >= 3 && w.length <= 40 && !/\?\s*$/.test(t) && /[a-z]/.test(t); };
const NORMS = /\b(always|never|every(?! other)|any|only|should|must|has to|have to|no|not|nothing|nobody|stays?|instead|first|don'?t|doesn'?t|won'?t|over)\b/i;
/**
 * Which sentence says it best: one that states a rule ("never", "every", "stays", "no X"), written out, short; not
 * one that tells what happened ("Removed the border"), not one that leans on what came before ("This is it").
 */
function bestSentence(list: Said[], bonus: (s: Said) => number): Said | null {
  const score = (s: Said) => {
    const n = (s.raw.match(/[A-Za-z][A-Za-z'’-]*/g) ?? []).length;
    let v = bonus(s);
    if (NORMS.test(s.raw)) v += 2;
    if (/^[A-Z]/.test(s.raw) && /[.!]$/.test(s.raw)) v += 1;
    if (s.body) v += 0.5;
    if (/\b(lol|tbh|rn|pls|kinda|ppl|bc|idk|omg)\b|!!|\?\?|✓|→/i.test(s.raw)) v -= 1.5;
    if (n < 4) v -= 1;
    if (n > 16) v -= (n - 16) * 0.25;
    if (/^(?:(?:we|i|they)\s+)?[a-z]+(?:ed|ing)\b/i.test(s.raw) && !/^(?:need|speed|feed|thing|nothing|everything|something|bring|during)\b/i.test(s.raw)) v -= 1;
    if (/^(?:it|this|that|that's|these|those|here)\b/i.test(s.raw)) v -= 1;
    // "the border was too heavy" tells of one thing that happened, not how things should be.
    if (/\b(?:was|were|had|did)\b/i.test(s.raw)) v -= 1;
    // "parking spatial for now", "maybe too strong": not settled, so not a principle.
    if (/\b(?:for now|maybe|perhaps|might|not sure|for the moment|still open|placeholder|working title)\b/i.test(s.raw)) v -= 2.5;
    // "feels like every other app begging" describes what was wrong with one thing; it does not say what to do.
    if (/\b(?:feels?|looks?|reads?|sounds?) (?:like|as)\b/i.test(s.raw)) v -= 1.5;
    return v;
  };
  const seen = new Set<string>();
  const ok = list.filter(s => whole(s.raw) && !seen.has(s.key) && seen.add(s.key));
  const best = ok.map(s => ({ s, v: score(s) })).sort((a, b) => b.v - a.v || a.s.raw.length - b.s.raw.length || (a.s.e.createdAt < b.s.e.createdAt ? 1 : -1))[0];
  // Nothing that says it well enough: better no principle than a poor one. The whys still count when a proposal is checked.
  return best && best.v >= 0.5 ? best.s : null;
}

/** What a block says of each idea it names: its title and words as written, and what it did not choose, the other way. */
function readBlock(e: Entry): Map<string, { stance: 1 | -1; said: string[] }> {
  const sum = new Map<string, { n: number; said: string[] }>();
  const add = (c: string, s: number, said: string) => { const v = sum.get(c) ?? { n: 0, said: [] }; v.n += s; if (!v.said.includes(said)) v.said.push(said); sum.set(c, v); };
  for (const m of mentions([e.title ?? '', wordsOf(e)].filter(Boolean).join('. '), 'why')) add(m.concept, m.stance, m.said);
  // "Only a timeline", not chosen, turns down having nothing but a timeline, not the timeline.
  if (e.alternatives?.trim()) for (const m of mentions(e.alternatives, 'proposal')) if (!m.only) add(m.concept, -m.stance, m.said);
  const out = new Map<string, { stance: 1 | -1; said: string[] }>();
  for (const [c, v] of sum) if (v.n) out.set(c, { stance: v.n > 0 ? 1 : -1, said: v.said });
  return out;
}
/** The ideas a sentence is for and against. */
function leanOf(text: string): { pos: string[]; neg: string[] } {
  const l = leaning(text, 'why');
  return { pos: [...l].filter(([, v]) => v.stance > 0).map(([c]) => c), neg: [...l].filter(([, v]) => v.stance < 0).map(([c]) => c) };
}
/** What something turned down stood for, as ideas: "rating" for it, "!rating" against it. */
const signed = (text: string, bare = false) => {
  const sum = new Map<string, number>();
  // A dropped block's title names what was tried, and may say what was wrong with it ("Too loud"): only the first is what was dropped.
  for (const m of mentions(text, 'proposal')) if (!m.only && !(bare && m.judged)) sum.set(m.concept, (sum.get(m.concept) ?? 0) + m.stance);
  return [...sum].filter(([, n]) => n).map(([c, n]) => n > 0 ? c : `!${c}`);
};

const QUESTION = /^(?:who|what|why|how|where|when|which|whether)\b|\?\s*$/i;
/**
 * "Chose “X” over “Y” because “their words”", only when the block says all three: it is a decision, its title names
 * what was chosen (not a question), it names what else was considered, and the person wrote why.
 */
function choseLine(e: Entry): string | null {
  const x = (e.title ?? '').trim(), why = quoteOf(e), alts = (e.alternatives ?? '').trim();
  if (e.kind !== 'decision' || !x || QUESTION.test(x) || !alts || !why) return null;
  const ys = alts.split(/(?<=[.!?])\s+|\n+/).map(y => y.trim().replace(/[.\s]+$/, '')).filter(Boolean).slice(0, 4);
  if (!ys.length) return null;
  const over = ys.map(y => `“${y}”`), list = over.length === 1 ? over[0] : `${over.slice(0, -1).join(', ')} or ${over[over.length - 1]}`;
  return `Chose “${x.replace(/[.\s]+$/, '')}” over ${list} because “${why}”`;
}
/** Otherwise, only their words, with what they are about. */
const theirLine = (what: string, why: string) => why ? `${what}: “${why}”` : what;

/** The blocks memory may read for a scope, and how many were held back. */
export function scoped(input: Pick<MemoryInput, 'entries' | 'scope' | 'audience' | 'projects'>): { list: Entry[]; withheld: number; example: boolean } {
  const all = input.scope === null ? own(input.entries) : input.entries.filter(e => e.project === input.scope);
  const example = input.scope !== null && ((all.length > 0 && all.every(e => e.example)) || !!input.projects?.some(p => p.name === input.scope && p.example));
  const kept = all.filter(e => !isAutomatic(e) || !!wordsOf(e));
  if (input.audience === 'self') return { list: kept.sort(byTime), withheld: kept.filter(e => e.neverShare).length, example };
  return { list: kept.filter(e => !e.neverShare).sort(byTime), withheld: 0, example };
}

/** Whether an entry was explicitly or implicitly dropped/rejected so it never leaks into positive standards. */
export function isDroppedEntry(e: Entry): boolean {
  if (e.status === 'dropped') return true;
  if (e.closes?.how === 'abandoned') return true;
  if ((e.tags ?? []).some(t => DROP_TAGS.has(t.toLowerCase()))) return true;
  if (e.status === 'chosen' || e.kind === 'decision') return false;
  const w = wordsOf(e);
  if (w && (DROPPED.test(w) || TOO.test(w))) { TOO.lastIndex = 0; return true; }
  TOO.lastIndex = 0;
  return false;
}

/** Builds the memory for a project, or the whole archive. The same blocks and edits always give the same memory. */
export function buildMemory(input: MemoryInput): Memory {
  const now = input.now ?? Date.now();
  const edits = cleanEdits(input.edits);
  const { list, withheld, example } = scoped(input);
  const droppedSet = new Set(list.filter(isDroppedEntry).map(e => e.id));
  const active = list.filter(e => !droppedSet.has(e.id));
  const ids = new Set(list.map(e => e.id));
  // A room that publishes standards holds what they cite: read as rules, it would make every citation a rule of its own.
  const rooms = (input.rooms ?? []).filter(r => !r.standards).map(r => ({ ...r, ids: r.ids.filter(id => ids.has(id)) }));
  const worded = list.filter(e => !!wordsOf(e));
  const brand = input.scope ? cleanBrand(input.projects?.find(p => p.name === input.scope)?.brand) : undefined;

  // Principles. First what the person marked as one: a block in a guidelines room, or tagged principle or rule.
  // Dropped entries never become positive rules or principles.
  const principles: (Principle & { score: number })[] = [];
  const ruled = new Map<string, string>();
  for (const r of rooms) if (kindOf(r) === 'guidelines') for (const id of r.ids) if (!droppedSet.has(id) && !ruled.has(id)) ruled.set(id, `A rule in “${r.title}”`);
  for (const e of active) if ((e.tags ?? []).some(t => RULE_TAGS.has(t.toLowerCase())) && !ruled.has(e.id)) ruled.set(e.id, `Tagged ${(e.tags ?? []).find(t => RULE_TAGS.has(t.toLowerCase()))!.toLowerCase()}`);
  const first = list.length ? Date.parse(list[0].createdAt) : now, last = list.length ? Date.parse(list[list.length - 1].createdAt) : now;
  /** 0 for the oldest block in scope, 1 for the newest. */
  const recency = (l: Entry[]) => last > first ? (Math.max(...l.map(e => Date.parse(e.createdAt))) - first) / (last - first) : 1;
  const used = new Set<string>();
  // What each block says of each idea it names, and which way.
  const read = new Map(list.map(e => [e.id, readBlock(e)] as const));
  for (const e of active) {
    const basis = ruled.get(e.id);
    if (!basis) continue;
    // Never its title: one of its sentences, the one that best says the rule, preferring one about what the title names.
    const named = new Set(conceptsIn(e.title ?? ''));
    const best = bestSentence(sentencesOf(e), s => conceptsIn(s.text).some(c => named.has(c)) ? 2 : 0);
    if (!best) continue;
    used.add(best.key);
    const lean = read.get(e.id)!;
    principles.push({ key: `r:${e.id}`, text: best.text, said: true, from: 'rule', basis, ...(e.title?.trim() ? { about: e.title.trim() } : {}), cites: [citeOf(e)],
      pos: [...lean].filter(([, v]) => v.stance > 0).map(([c]) => c), neg: [...lean].filter(([, v]) => v.stance < 0).map(([c]) => c), score: 3 + 1 + recency([e]) });
  }

  // Then the ideas the whys keep coming back to, the same way: two blocks or more, and the newest of them agreeing.
  // Explicitly dropped entries never vote for positive principles (stance 1), so rejected work never leaks in.
  const evidence: Evidence[] = [];
  const clusters: { concept: string; stance: 1 | -1; blocks: Entry[] }[] = [];
  for (const c of CONCEPTS) {
    const by = new Map<number, Entry[]>([[1, []], [-1, []]]);
    for (const e of list) {
      const v = read.get(e.id)!.get(c.id);
      if (!v) continue;
      if (v.stance > 0 && e.status === 'dropped') continue;
      by.get(v.stance)!.push(e);
    }
    for (const s of [1, -1] as const) if (by.get(s)!.length) evidence.push({ concept: c.id, name: c.name, stance: s, cites: by.get(s)!.map(citeOf), said: [...new Set(by.get(s)!.flatMap(e => read.get(e.id)!.get(c.id)!.said))].slice(0, 8) });
    const sum = by.get(1)!.length - by.get(-1)!.length;
    if (!sum) continue;
    const stance = sum > 0 ? 1 : -1, yes = by.get(stance)!, no = by.get(-stance)!;
    const newest = [...yes, ...no].sort(byTime).pop()!;
    if (yes.length < 2 || no.length * 2 >= yes.length || !yes.includes(newest)) continue;
    clusters.push({ concept: c.id, stance, blocks: yes });
  }
  clusters.sort((a, b) => (b.blocks.length + recency(b.blocks) * 1.5) - (a.blocks.length + recency(a.blocks) * 1.5) || (a.concept < b.concept ? -1 : 1));
  let made = 0;
  for (const k of clusters) {
    const side = k.stance > 0 ? 'pos' : 'neg';
    // An idea a marked rule is named for is part of that rule: its blocks are cited there.
    const rule = principles.find(p => p.from === 'rule' && p[side].includes(k.concept) && k.blocks.some(e => `r:${e.id}` === p.key) && conceptsIn(p.about ?? '').includes(k.concept));
    if (rule) {
      const more = k.blocks.filter(e => !rule.cites.some(c => c.id === e.id));
      if (more.length) { rule.cites.push(...more.sort(byTime).reverse().map(citeOf)); rule.basis = `${rule.basis.replace(/, and said in \d+ more reasons?$/, '')}, and said in ${rule.cites.length - 1} more reason${rule.cites.length - 1 === 1 ? '' : 's'}`; rule.score += more.length; }
      continue;
    }
    if (made >= 10) continue;
    // A sentence that says which way in so many words ("no extra styling", "groups not folders") says it best.
    const sourceBlocks = k.stance > 0 ? k.blocks.filter(e => e.status !== 'dropped' && e.closes?.how !== 'abandoned') : k.blocks;
    const best = bestSentence(sourceBlocks.flatMap(sentencesOf).filter(s => !used.has(s.key) && leansOn(s.text, k.concept, k.stance)),
      s => mentions(s.text, 'why').some(m => m.concept === k.concept && m.stance === k.stance && m.judged) ? 1 : 0);
    if (!best) continue;
    used.add(best.key); made++;
    const l = [...k.blocks].sort(byTime), from = l[0].createdAt.slice(0, 10), to = l[l.length - 1].createdAt.slice(0, 10);
    // The block the sentence is from first, then the rest, newest first.
    const cites = [best.e, ...l.reverse().filter(e => e !== best.e)].map(citeOf);
    principles.push({ key: `c:${k.concept}${k.stance < 0 ? ':no' : ''}`, text: best.text, said: true, from: 'pattern', about: `${k.stance < 0 ? 'Against ' : ''}${conceptName(k.concept)}`,
      basis: `Said in ${l.length} reasons${from !== to ? `, ${from} to ${to}` : ''}`, cites, pos: side === 'pos' ? [k.concept] : [], neg: side === 'neg' ? [k.concept] : [], score: l.length + recency(l) * 1.5 });
  }

  // The person's own principles, for this scope or for everything.
  for (const o of edits.own) if (!o.project || o.project === input.scope) principles.push({ key: o.key, text: o.text, said: true, from: 'yours', basis: `Written by you, ${o.at.slice(0, 10)}`, cites: [], ...leanOf(o.text), score: 100 });

  // What a model proposed at the person's asking: suggested until they accept it, and only then given to an agent.
  const inScope = new Map(list.map(e => [e.id, e]));
  for (const s of edits.suggested ?? []) {
    if (s.project && s.project !== input.scope) continue;
    if (!s.accepted && input.audience === 'agent') continue;
    const l = s.ids.map(id => inScope.get(id)).filter((e): e is Entry => !!e);
    if (!l.length) continue;
    principles.push({ key: s.key, text: s.text, said: false, from: 'suggested', ...(s.accepted ? {} : { suggested: true }),
      basis: s.accepted ? `Suggested by a model, accepted by you · ${s.at.slice(0, 10)}` : 'Suggested by a model from your words. Not given to agents unless you accept it', cites: l.map(citeOf), ...leanOf(s.text), score: s.accepted ? l.length + 1 : -1 });
  }

  // Their edits, then their order: pinned first, then theirs, then by how much stands behind each and how recent;
  // suggestions not accepted after; struck last (and, for an agent, gone).
  for (const p of principles) {
    if (edits.words[p.key] && !p.key.startsWith('own:')) { p.text = edits.words[p.key]; p.said = true; p.edited = true; const l = leanOf(p.text); p.pos = [...new Set([...p.pos, ...l.pos])]; p.neg = [...new Set([...p.neg, ...l.neg])]; }
    if (edits.pinned.includes(p.key)) p.pinned = true;
    if (edits.struck.includes(p.key)) { p.struck = true; delete p.pinned; }
  }
  const ordered: Principle[] = principles.filter(p => input.audience === 'self' || !p.struck)
    .sort((a, b) => Number(!!a.struck) - Number(!!b.struck) || Number(!!b.pinned) - Number(!!a.pinned) || Number(!!a.suggested) - Number(!!b.suggested) || b.score - a.score || byKey(a, b))
    .map(({ score: _s, ...p }) => p);
  // What the person struck out is not held against a proposal, either.
  const struck = ordered.filter(p => p.struck);
  const kept = evidence.filter(v => !struck.some(p => (v.stance > 0 ? p.pos : p.neg).includes(v.concept)));

  // Decisions and turning points, with what else was on the table.
  // A direction let go or an explicitly dropped item is never a positive decision: it is a dead end, below.
  const decisions: Decision[] = list
    .filter(e => !droppedSet.has(e.id) && (e.kind === 'decision' || e.pivot || (e.status === 'chosen' && !!(quoteOf(e) || e.alternatives?.trim()))))
    .map(e => ({ cite: citeOf(e), title: displayTitle(e), why: quoteOf(e), alternatives: clip(e.alternatives ?? '', 300), pivot: !!e.pivot, text: choseLine(e) ?? theirLine(displayTitle(e), quoteOf(e)) }));

  // Dead ends: what was considered and not chosen, what was explicitly marked Dropped, and what was tried and dropped.
  const rejected: Rejected[] = [];
  const dirName = (e: Entry) => directionByID(input.projects?.find(p => p.name === e.project), e.closes?.direction)?.name ?? displayTitle(e).replace(/^Dead end:\s*/, '');
  for (const e of list) {
    // A direction abandoned, with the person's reason: the clearest dead end there is.
    if (e.closes?.how === 'abandoned') { const n = dirName(e); rejected.push({ what: `The “${n}” direction`, why: quoteOf(e), how: 'abandoned', cite: citeOf(e), neg: signed(n), text: theirLine(`Let go of the “${n}” direction`, quoteOf(e)) }); continue; }
    if (e.alternatives?.trim()) rejected.push({ what: clip(e.alternatives, 300), why: quoteOf(e), how: 'considered', cite: citeOf(e), neg: signed(e.alternatives), text: choseLine(e) ?? theirLine(`Not chosen: ${clip(e.alternatives, 300).replace(/[.\s]+$/, '')}`, quoteOf(e)) });
    if (e.status === 'dropped' || (e.status !== 'chosen' && e.kind !== 'decision' && droppedSet.has(e.id))) {
      rejected.push({ what: displayTitle(e), why: quoteOf(e), how: 'dropped', cite: citeOf(e), neg: signed([e.title ?? '', wordsOf(e)].filter(Boolean).join(' '), true), text: theirLine(`Dropped “${displayTitle(e)}”`, quoteOf(e)) });
    }
  }

  // What recurs as a theme: the names work is filed under, and tags (excluding dropped items).
  const themeCount = new Map<string, Entry[]>();
  for (const e of active) for (const t of new Set([themeOf(e), ...(e.tags ?? [])].map(t => t.trim()).filter(t => t && !RULE_TAGS.has(t.toLowerCase())))) themeCount.set(t, [...(themeCount.get(t) ?? []), e]);
  const themes = [...themeCount].filter(([, l]) => l.length >= 2).sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1)).slice(0, 10)
    .map(([term, l]) => ({ term, count: l.length, cites: l.filter(e => !!wordsOf(e)).slice(-3).map(citeOf) }));

  // Colour, from kept (non-dropped) pictures. Explicitly Chosen items lead, then newest first.
  const pictured = active
    .filter(e => isImageFile(e.imageFile) && Array.isArray(e.colours) && e.colours.length)
    .reverse()
    .sort((a, b) => Number(b.status === 'chosen') - Number(a.status === 'chosen'));
  const lists = pictured.map(e => (e.colours ?? []).filter(validHex));
  const palette = (lists.length ? mergePalettes(lists, 6) : []).map(hex => ({ hex, cites: pictured.filter(e => (e.colours ?? []).some(c => validHex(c) && near(c, hex))).slice(0, 4).map(citeOf) })).filter(s => s.cites.length);

  // Type, as the person named it. Dropped entries NEVER count as liked typefaces.
  const typeSeen = new Map<string, { liked: number; not: number; list: Entry[] }>();
  for (const e of list) {
    const text = [e.title, wordsOf(e), ...(e.tags ?? [])].filter(Boolean).join(' . ');
    const dropped = droppedSet.has(e.id);
    const matchedHere = new Set<string>();
    for (const [re, name] of TYPE) {
      if (!re.test(text)) continue;
      if (name === 'Geist' && /geist\s+mono/i.test(text) && !/geist(?!\s+mono)/i.test(text)) continue;
      if (name === 'Serif' && [...matchedHere].some(m => /\bserif\b/i.test(m))) continue;
      if (name === 'Sans-serif' && [...matchedHere].some(m => /\bsans\b/i.test(m))) continue;
      matchedHere.add(name);
      const t = typeSeen.get(name) ?? { liked: 0, not: 0, list: [] };
      if (dropped || DROPPED.test(text) || /\b(off|wrong|ugly|hate|not)\b/i.test(text)) t.not++; else t.liked++;
      t.list.push(e); typeSeen.set(name, t);
    }
  }
  const type = [...typeSeen].sort((a, b) => b[1].list.length - a[1].list.length || (a[0] < b[0] ? -1 : 1)).slice(0, 8).map(([name, t]) => ({ name, liked: t.liked > 0 && t.liked >= t.not, cites: t.list.slice(0, 4).map(citeOf) }));

  // References collected: links and inspiration, and what is in a references room (excluding dropped items).
  const refRooms = new Set(rooms.filter(r => kindOf(r) === 'references').flatMap(r => r.ids));
  const references = active.filter(e => e.kind === 'inspiration' || (e.kind === 'link' && !!e.rationale?.trim()) || refRooms.has(e.id))
    .map(e => ({ title: displayTitle(e), link: /^https?:\/\//i.test(e.link ?? '') ? e.link : '', host: host(e.link ?? ''), cite: citeOf(e) })).slice(-24);

  return {
    scope: input.scope, example, audience: input.audience, built: new Date(now).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    blocks: list.length, worded: worded.length, withheld,
    principles: ordered, decisions, rejected, themes, palette, type, references, ...(brand ? { brand } : {}), evidence: kept,
  };
}

void ROOM_KINDS;

// MARK: Asking it

/** What speaks to a topic: its words, or the ideas it names ("ratings" finds a principle about stars). */
function about(topic: string): (text: string, ideas?: string[]) => boolean {
  const roots = rootsOf(topic), ideas = conceptsIn(topic);
  return (text, have = []) => {
    if (!roots.length && !ideas.length) return true;
    if (ideas.some(c => have.includes(c) || have.includes(`!${c}`))) return true;
    const words = rootsOf(text);
    return roots.some(r => holds(words, r));
  };
}

export const decisionsAbout = (m: Memory, topic = '') => { const s = about(topic); return m.decisions.filter(d => s(`${d.title} ${d.why} ${d.alternatives} ${d.cite.words}`, conceptsIn(`${d.title} ${d.why} ${d.alternatives}`))); };
export const rejectedAbout = (m: Memory, topic = '') => { const s = about(topic); return m.rejected.filter(x => s(`${x.what} ${x.why}`, [...x.neg, ...conceptsIn(x.why)])); };
export const principlesAbout = (m: Memory, topic = '') => { const s = about(topic); return m.principles.filter(p => s(`${p.text} ${p.about ?? ''} ${p.cites.map(c => `${c.title} ${c.words}`).join(' ')}`, [...p.pos, ...p.neg])); };

/** How sure a reading is, in a word. */
export type Confidence = 'high' | 'medium' | 'low';
export interface Verdict {
  /** A principle, something turned down, or what the whys said of an idea where there is no principle. */
  kind: 'principle' | 'rejected' | 'said';
  key: string;
  /** The principle, or what was turned down, or the idea. */
  text: string;
  /** The proposal's own words that touched it. */
  on: string[];
  cites: Cite[];
  /** Why, in a plain sentence. */
  reason: string;
  confidence: Confidence;
}
export interface Check {
  keeps: Verdict[]; breaks: Verdict[];
  /** Words of the description nothing in memory speaks to. */
  silent: string[];
  /** The ideas the proposal was read as touching, and which way. */
  ideas: { concept: string; name: string; stance: 1 | -1; said: string[] }[];
}

/** Words too common to say two things are the same thing. */
const GENERIC = new Set(['add', 'adds', 'added', 'make', 'makes', 'use', 'uses', 'show', 'shows', 'new', 'more', 'less', 'block', 'blocks', 'capture', 'captures', 'page', 'pages', 'view', 'views', 'button', 'buttons', 'design', 'designs', 'designer', 'user', 'users', 'thing', 'things', 'way', 'project', 'projects', 'app', 'apps', 'screen', 'screens', 'feature', 'features', 'option', 'options', 'card', 'cards', 'list', 'lists', 'one', 'two', 'each', 'every', 'only', 'also', 'like', 'want', 'need', 'let', 'lets', 'get', 'gets', 'keep', 'work'].map(root));
const distinct = (text: string) => rootsOf(text).filter(r => r.length > 3 && !GENERIC.has(r));
const levels: Confidence[] = ['low', 'medium', 'high'];
const level = (n: number): Confidence => levels[Math.max(0, Math.min(2, n))];
/** The proposal says it with the very word the designer used, not a word for the same idea. */
const literal = (on: string[], theirs: string[]) => on.some(o => theirs.some(t => { const a = rootsOf(o), b = rootsOf(t); return a.some(x => b.some(y => x === y || (x.length >= 4 && y.length >= 4 && (x.startsWith(y) || y.startsWith(x))))); }));
const q = (s: string) => `“${s}”`;
const HOW = { considered: 'considered and not chosen', dropped: 'tried and dropped', abandoned: 'taken as a direction and abandoned' } as const;

/**
 * Which principles a proposed design keeps or goes against, and which dead ends it walks back into, by the ideas it
 * names rather than the words it shares: "add star ratings to blocks" meets a decision against stars, because
 * stars and ratings are the same idea; "add a dark mode toggle" meets nothing for sharing the word "add". Every
 * verdict says why, how sure, and which blocks say so.
 */
export function checkAgainst(m: Memory, description: string): Check {
  const lean = leaning(description, 'proposal');
  const ideas = [...lean].map(([concept, v]) => ({ concept, name: conceptName(concept), stance: v.stance, said: v.said }));
  const keeps: Verdict[] = [], breaks: Verdict[] = [];
  const said = (c: string, s: 1 | -1) => m.evidence?.find(v => v.concept === c && v.stance === s);
  const asks = (c: string, s: 1 | -1, on: string[]) => `The proposal ${s > 0 ? 'brings in' : 'works against'} ${conceptName(c)} (${on.map(q).join(', ')})`;
  const covered = new Set<string>();

  for (const p of m.principles) {
    if (p.struck || p.suggested) continue;
    const meet: { c: string; agree: boolean; on: string[] }[] = [];
    for (const [c, v] of lean) {
      const t = p.pos.includes(c) ? 1 : p.neg.includes(c) ? -1 : 0;
      if (t) meet.push({ c, agree: v.stance === t, on: v.said });
    }
    if (!meet.length) continue;
    const against = meet.filter(x => !x.agree), with_ = meet.filter(x => x.agree), use = against.length ? against : with_;
    const theirs = use.flatMap(x => said(x.c, ((p.pos.includes(x.c) ? 1 : -1) as 1 | -1))?.said ?? []);
    const strong = p.pinned || p.from === 'yours' || p.from === 'rule' || p.edited || p.from === 'suggested' || p.cites.length >= 3;
    const confidence = level((strong ? 1 : 0) + (literal(use.flatMap(x => x.on), theirs) ? 1 : 0));
    const reason = use.map(x => `${asks(x.c, lean.get(x.c)!.stance, x.on)}; the designer is ${(p.pos.includes(x.c) ? 1 : -1) > 0 ? 'for' : 'against'} it.`).join(' ');
    (against.length ? breaks : keeps).push({ kind: 'principle', key: p.key, text: p.text, on: use.flatMap(x => x.on), cites: p.cites, reason, confidence });
    for (const x of use) covered.add(`${x.c}:${p.cites.map(c => c.id).join(',')}`);
  }

  for (const r of m.rejected) {
    const hits = r.neg.map(n => ({ c: n.replace(/^!/, ''), s: (n.startsWith('!') ? -1 : 1) as 1 | -1 })).filter(x => lean.has(x.c));
    const back = hits.filter(x => lean.get(x.c)!.stance === x.s), clear = hits.filter(x => lean.get(x.c)!.stance !== x.s);
    const key = `x:${r.cite.id}:${r.how}`, line = r.text ?? r.what;
    if (back.length) {
      const on = back.flatMap(x => lean.get(x.c)!.said), theirs = back.flatMap(x => said(x.c, -x.s as 1 | -1)?.said ?? []).concat(r.what);
      const confidence = level((r.how === 'dropped' ? 0 : 1) + (literal(on, theirs) ? 1 : 0));
      breaks.push({ kind: 'rejected', key, text: line, on, cites: [r.cite], reason: `${back.map(x => asks(x.c, x.s, lean.get(x.c)!.said)).join('; ')}, ${back[0].s > 0 ? 'which was' : 'as did what was'} ${HOW[r.how]}.`, confidence });
      for (const x of back) covered.add(`${x.c}:${r.cite.id}`);
      continue;
    }
    if (clear.length) { keeps.push({ kind: 'rejected', key, text: line, on: clear.flatMap(x => lean.get(x.c)!.said), cites: [r.cite], reason: `${clear.map(x => asks(x.c, lean.get(x.c)!.stance, lean.get(x.c)!.said)).join('; ')}, and stays clear of what was ${HOW[r.how]}.`, confidence: 'medium' }); continue; }
    // No idea in common: only the same distinctive words, two or more and most of what was turned down, say it may be the same thing.
    // A direction is a name the person gave: its one distinctive word, said again, is enough.
    const theirs = distinct(r.how === 'considered' ? r.what : r.what.replace(/^The “|” direction$/g, '')), mine = distinct(description);
    const shared = theirs.filter(w => holds(mine, w));
    if ((shared.length >= 2 && shared.length * 2 >= theirs.length) || (r.how === 'abandoned' && theirs.length === 1 && shared.length === 1)) {
      breaks.push({ kind: 'rejected', key, text: line, on: shared, cites: [r.cite], reason: `The proposal shares the word${shared.length === 1 ? '' : 's'} ${shared.map(q).join(', ')} with what was ${HOW[r.how]}; it may be the same thing.`, confidence: 'low' });
    }
  }

  // What the whys said of an idea, where no principle or dead end above already says it with the same blocks.
  for (const [c, v] of lean) for (const s of [-v.stance, v.stance] as (1 | -1)[]) {
    const ev = said(c, s);
    if (!ev || ev.cites.every(x => [...covered].some(k => k.startsWith(`${c}:`) && k.includes(x.id)))) continue;
    if ([...covered].some(k => k.startsWith(`${c}:`)) && s === v.stance) continue;
    const confidence = level((ev.cites.length >= 2 ? 1 : 0) + (literal(v.said, ev.said) ? 1 : 0));
    const text = `What the designer said ${s > 0 ? 'for' : 'against'} ${conceptName(c)}`;
    const reason = `${asks(c, v.stance, v.said)}; in ${ev.cites.length === 1 ? 'one block' : `${ev.cites.length} blocks`} the designer said ${s > 0 ? 'they want it' : 'no to it'}${ev.cites.length === 1 ? ', once' : ''}.`;
    (s === v.stance ? keeps : breaks).push({ kind: 'said', key: `s:${c}:${s > 0 ? 'yes' : 'no'}`, text, on: v.said, cites: ev.cites, reason, confidence });
  }

  // Brand voice, Do's & Don'ts, and confirmed Brand colours: checked directly against the proposal.
  if (m.brand) {
    const mineWords = distinct(description);
    const checkRule = (ruleText: string, kind: 'do' | 'dont', key: string, label: string) => {
      const ruleLean = leaning(ruleText, 'proposal');
      const hitConcepts: { c: string; on: string[] }[] = [];
      for (const [c, v] of lean) {
        const rv = ruleLean.get(c);
        if (!rv) continue;
        if (kind === 'dont' && v.stance === rv.stance) hitConcepts.push({ c, on: v.said });
        if (kind === 'do' && v.stance === rv.stance) hitConcepts.push({ c, on: v.said });
      }
      const ruleRoots = distinct(ruleText);
      const sharedWords = ruleRoots.filter(w => holds(mineWords, w));
      if (hitConcepts.length) {
        const on = hitConcepts.flatMap(x => x.on);
        const verdict: Verdict = {
          kind: 'principle', key, text: ruleText, on, cites: [],
          reason: kind === 'dont'
            ? `${label}: the proposal uses ${on.map(q).join(', ')}, which goes against the brand Don’t (“${ruleText}”).`
            : `${label}: the proposal matches the brand Do (“${ruleText}”).`,
          confidence: 'high',
        };
        (kind === 'dont' ? breaks : keeps).push(verdict);
      } else if (sharedWords.length >= 2 || (ruleRoots.length > 0 && ruleRoots.length <= 2 && sharedWords.length === ruleRoots.length)) {
        const verdict: Verdict = {
          kind: 'principle', key, text: ruleText, on: sharedWords, cites: [],
          reason: kind === 'dont'
            ? `${label}: the proposal touches ${sharedWords.map(q).join(', ')}, named in the brand Don’t (“${ruleText}”).`
            : `${label}: the proposal aligns with the brand Do (“${ruleText}”).`,
          confidence: sharedWords.length >= 2 ? 'high' : 'medium',
        };
        (kind === 'dont' ? breaks : keeps).push(verdict);
      }
    };
    (m.brand.voice?.donts ?? []).forEach((d, i) => checkRule(d, 'dont', `brand:voice:dont:${i}`, 'Brand voice'));
    (m.brand.voice?.dos ?? []).forEach((d, i) => checkRule(d, 'do', `brand:voice:do:${i}`, 'Brand voice'));
    (m.brand.pairs ?? []).forEach((p, i) => {
      if (p.dontNote) checkRule(p.dontNote, 'dont', `brand:pair:dont:${i}`, p.title || 'Do’s & Don’ts');
      if (p.doNote) checkRule(p.doNote, 'do', `brand:pair:do:${i}`, p.title || 'Do’s & Don’ts');
    });
    if (m.brand.colours?.length) {
      const allowed = new Set(m.brand.colours.map(c => c.hex.toLowerCase()));
      for (const hm of description.matchAll(/#[0-9a-f]{6}\b/gi)) {
        const hex = hm[0].toLowerCase();
        if (!allowed.has(hex)) {
          breaks.push({
            kind: 'principle', key: `brand:hex:${hex}`, text: `Approved brand palette (${m.brand.colours.map(c => `${c.name} ${c.hex}`).slice(0, 4).join(', ')})`,
            on: [hex], cites: [],
            reason: `The proposal introduces ${hex}, which is not in the confirmed brand palette.`,
            confidence: 'high',
          });
        } else {
          const match = m.brand.colours.find(c => c.hex.toLowerCase() === hex)!;
          keeps.push({
            kind: 'principle', key: `brand:hex:${hex}`, text: `${match.name} (${match.hex}, ${match.role})`,
            on: [hex], cites: [],
            reason: `Uses confirmed brand colour ${match.name} (${match.hex}, ${match.role}).`,
            confidence: 'high',
          });
        }
      }
    }
  }

  const touched = rootsOf([...lean.values()].flatMap(v => v.said).join(' '));
  const spoken = new Map<string, string>();
  for (const w of tokens(description)) if (!spoken.has(root(w))) spoken.set(root(w), w);
  const silent = rootsOf(description).filter(r => !GENERIC.has(r) && !touched.some(t => t === r || (t.length >= 5 && r.length >= 5 && (t.startsWith(r) || r.startsWith(t))))
    && ![...keeps, ...breaks].some(v => v.on.some(o => rootsOf(o).includes(r)))).map(r => spoken.get(r) ?? r);
  const order = (a: Verdict, b: Verdict) => levels.indexOf(b.confidence) - levels.indexOf(a.confidence) || b.cites.length - a.cites.length;
  return { keeps: keeps.sort(order).slice(0, 12), breaks: breaks.sort(order).slice(0, 12), silent: silent.slice(0, 20), ideas };
}

/** Every block a memory cites, once: what an agent read when it was handed this memory. */
export function citedIn(m: Partial<Memory>): string[] {
  const out = new Set<string>();
  for (const p of m.principles ?? []) for (const c of p.cites) out.add(c.id);
  for (const d of m.decisions ?? []) out.add(d.cite.id);
  for (const r of m.rejected ?? []) out.add(r.cite.id);
  for (const t of m.themes ?? []) for (const c of t.cites) out.add(c.id);
  for (const s of m.palette ?? []) for (const c of s.cites) out.add(c.id);
  for (const t of m.type ?? []) for (const c of t.cites) out.add(c.id);
  for (const r of m.references ?? []) out.add(r.cite.id);
  for (const v of m.evidence ?? []) for (const c of v.cites) out.add(c.id);
  return [...out];
}

// MARK: Saying it

/** A citation as an agent reads it: the block's short id, its date, and the person's words in quotes. */
export const citeText = (c: Cite) => `[${c.id.slice(0, 8)} · ${c.at}${c.words ? ` · “${c.words}”` : ` · ${c.title}`}]`;
const cites = (l: Cite[], most = 3) => l.slice(0, most).map(citeText).join(' ');

/** The memory as Markdown, for an agent. Quoted words are the person's; everything else is Ghast's reading of them. */
export function memoryMarkdown(m: Memory, parts: ('principles' | 'decisions' | 'rejected' | 'themes' | 'palette' | 'type' | 'references')[] = ['principles', 'decisions', 'rejected', 'themes', 'palette', 'type', 'references']): string {
  const out: string[] = [];
  out.push(`# Design memory: ${m.scope ?? 'the whole archive'}`);
  const suggested = m.principles.some(p => p.from === 'suggested');
  out.push(`Worked out by Ghast from ${m.blocks} block${m.blocks === 1 ? '' : 's'}, ${m.worded} with the designer’s own reasons, on ${m.built.slice(0, 10)}. ${suggested ? 'No model wrote it, except the principles marked as suggested by a model, which the designer read and accepted one by one.' : 'No model wrote it.'} Every principle is one of the designer’s own sentences, in quotes, and every line cites the blocks it stands on as [id · date · “their words”]. “Pinned” means the designer confirmed it. Build in this taste; never invent a reason that is not written here.${m.example ? '\n\nThis is an example project that came with Ghast, not the designer’s own work.' : ''}`);
  if (m.brand?.voice) {
    const v = m.brand.voice;
    const lines: string[] = [];
    if (v.summary) lines.push(v.summary);
    if (v.traits?.length) lines.push(`Traits: ${v.traits.join(', ')}.`);
    if (v.dos?.length) lines.push(...v.dos.map(x => `- Do: ${x}`));
    if (v.donts?.length) lines.push(...v.donts.map(x => `- Don’t: ${x}`));
    if (lines.length) { out.push('## Brand voice'); out.push(lines.join('\n')); }
  }
  if (m.brand?.pairs?.length) {
    out.push('## Do’s and Don’ts');
    out.push(m.brand.pairs.map(p => `- **${p.title}** — Do: ${p.doNote || '—'} | Don’t: ${p.dontNote || '—'}`).join('\n'));
  }
  if (parts.includes('principles')) {
    out.push('## Principles');
    const how = (p: Principle) => p.from === 'yours' ? 'written by the designer' : p.from === 'suggested' ? 'suggested by a model, accepted by the designer' : p.edited ? `in the designer’s words${p.about ? `; ${p.about}` : ''}` : `${p.about ? `${p.about}; ` : ''}${p.basis.charAt(0).toLowerCase()}${p.basis.slice(1)}`;
    out.push(m.principles.length ? m.principles.map(p => `- ${p.pinned ? '(pinned) ' : ''}${p.said ? `“${p.text}”` : p.text} (${how(p)})${p.cites.length ? ' ' + cites(p.cites, 12) : ''}`).join('\n') : 'None yet: a principle needs the designer to mark one, or the same idea said the same way in two reasons or more.');
  }
  if (parts.includes('decisions')) {
    out.push('## Decisions and turning points');
    out.push(m.decisions.length ? m.decisions.slice(-30).map(d => `- ${d.cite.at} ${d.pivot ? '(turning point) ' : ''}${d.text ?? `${d.title}${d.why ? `: “${d.why}”` : ''}`}${d.alternatives && !(d.text ?? '').startsWith('Chose ') ? ` Not chosen: ${d.alternatives}` : ''} [${d.cite.id.slice(0, 8)}]`).join('\n') : 'None recorded.');
  }
  if (parts.includes('rejected')) {
    out.push('## Tried, considered and dropped');
    out.push(m.rejected.length ? m.rejected.slice(-30).map(r => `- ${r.text ?? `${r.what}${r.why && r.why !== r.what ? `: “${r.why}”` : ''}`} ${citeText(r.cite)}`).join('\n') : 'Nothing recorded as dropped.');
  }
  if (parts.includes('themes') && m.themes.length) out.push('## Recurring themes\n' + m.themes.map(t => `- ${t.term} (${t.count} blocks)${t.cites.length ? ' ' + cites(t.cites, 2) : ''}`).join('\n'));
  if (parts.includes('palette') && m.palette.length) out.push('## Colour, from kept pictures\n' + m.palette.map(s => `- ${s.hex} ${cites(s.cites, 2)}`).join('\n'));
  if (parts.includes('type') && m.type.length) out.push('## Type, as named\n' + m.type.map(t => `- ${t.name}${t.liked ? '' : ' (spoken of as not right)'} ${cites(t.cites, 2)}`).join('\n'));
  if (parts.includes('references') && m.references.length) out.push('## References collected\n' + m.references.map(r => `- ${r.title}${r.host ? ` (${r.host})` : ''}${r.cite.words ? `: “${r.cite.words}”` : ''} [${r.cite.id.slice(0, 8)}]`).join('\n'));
  return out.join('\n\n') + '\n';
}

export function checkMarkdown(c: Check, description: string): string {
  const stop = (t: string) => /[.!?…]”?$/.test(t) ? t : `${t}.`;
  const head = (x: Verdict, against: boolean) => x.kind === 'principle' ? `${against ? 'Goes against' : 'In keeping with'} the principle “${x.text}”${/[.!?…]$/.test(x.text) ? '' : '.'}`
    : x.kind === 'rejected' ? stop(`${against ? 'Brings back something turned down' : 'Stays clear of something turned down'}: ${x.text}`)
    : stop(x.text);
  const v = (against: boolean) => (x: Verdict) => `- ${head(x, against)} ${x.reason} Confidence: ${x.confidence}. ${cites(x.cites, 6)}`;
  const read = c.ideas.length ? `Ghast read it as touching ${c.ideas.map(i => `${i.name}${i.stance < 0 ? ' (left out)' : ''}`).join(', ')}, and compared that with what the designer said about the same ideas.` : 'Ghast found no design idea in it that the designer has written about.';
  return [
    `# Checked against design memory\nProposed: “${clip(description, 400)}”\n${read} It reads ideas, not shared words, and it is a reading, not a judgement: read the cited blocks before deciding.`,
    `## Breaks\n${c.breaks.length ? c.breaks.map(v(true)).join('\n') : 'Nothing in memory speaks against it.'}`,
    `## Keeps\n${c.keeps.length ? c.keeps.map(v(false)).join('\n') : 'Nothing in memory speaks for it.'}`,
    c.silent.length ? `## Not covered by memory\n${c.silent.join(', ')}` : '',
  ].filter(Boolean).join('\n\n') + '\n';
}

// MARK: From the private copy

/** A block's direction, commit and what it closed, as they may be read. */
function versioning(f: Record<string, unknown>): Partial<Entry> {
  const v: Record<string, unknown> = { direction: f.direction, commit: f.commit, keptAt: f.keptAt, closes: f.closes, evidence: f.evidence };
  for (const k of Object.keys(v)) if (v[k] === undefined) delete v[k];
  cleanVersioning(v);
  return v as Partial<Entry>;
}

/**
 * Entries, projects, rooms and edits from records as the service holds them. Read as data: only what an entry must
 * be to be one is taken, and a field every object answers to is never set. Used by the hosted memory API.
 */
export function fromRecords(records: { kind: string; id: string; project?: string; fields: Record<string, unknown> }[]): { entries: Entry[]; projects: ProjectMeta[]; rooms: Room[]; edits: MemoryEdits } {
  const entries: Entry[] = [], projects: ProjectMeta[] = [], rooms: (Room & { pos?: number })[] = [];
  let edits = NO_EDITS;
  const s = (v: unknown, most = 20_000) => typeof v === 'string' ? v.slice(0, most) : '';
  for (const r of records) {
    const f = r.fields ?? {};
    if (f._gone === true) continue;
    if (r.kind === 'entry') {
      if (typeof f.project !== 'string' || !f.project || typeof f.kind !== 'string') continue;
      const at = s(f.createdAt, 40);
      entries.push({
        id: String(r.id), kind: f.kind as Entry['kind'], project: f.project, createdAt: Number.isFinite(Date.parse(at)) ? at : '1970-01-01T00:00:00Z',
        title: s(f.title, 2000), body: s(f.body), rationale: s(f.rationale, 4000), alternatives: s(f.alternatives, 4000), link: s(f.link, 2000),
        tags: Array.isArray(f.tags) ? f.tags.filter((t): t is string => typeof t === 'string').slice(0, 40) : [],
        ...(typeof f.imageFile === 'string' ? { imageFile: f.imageFile } : {}), ...(typeof f.tab === 'string' ? { tab: f.tab } : {}),
        ...(f.pivot === true ? { pivot: true } : {}), ...(f.favorite === true ? { favorite: true } : {}), ...(f.neverShare === true ? { neverShare: true } : {}),
        ...(typeof f.origin === 'string' ? { origin: f.origin as Entry['origin'] } : {}), ...(typeof f.label === 'string' ? { label: f.label } : {}), ...(typeof f.windowTitle === 'string' ? { windowTitle: f.windowTitle } : {}),
        ...(Array.isArray(f.colours) ? { colours: f.colours.filter(validHex).slice(0, 8) } : {}),
        ...(f.ai && typeof f.ai === 'object' && typeof (f.ai as any).topic === 'string' ? { ai: { seen: '', topic: (f.ai as any).topic } } : {}),
        ...versioning(f),
      });
    } else if (r.kind === 'project' && typeof f.name === 'string') {
      const directions = cleanDirections(f.directions);
      projects.push({ name: f.name, ...(typeof f.about === 'string' ? { about: f.about } : {}), ...(directions.length ? { directions } : {}), ...(typeof f.direction === 'string' && directions.some(d => d.id === f.direction) ? { direction: f.direction } : {}) });
    }
    else if (r.kind === 'room' && typeof f.title === 'string' && Array.isArray(f.ids)) {
      rooms.push({ id: String(r.id), title: f.title, ids: f.ids.filter((x): x is string => typeof x === 'string'), ...(typeof f.note === 'string' ? { note: f.note } : {}),
        ...(typeof f.kind === 'string' && ROOM_KINDS.some(k => k.id === f.kind) ? { kind: f.kind as Room['kind'] } : {}), ...(typeof f.standards === 'string' ? { standards: f.standards.slice(0, 200) } : {}), pos: Number.isInteger(f.pos) ? f.pos as number : 0 });
    } else if (r.kind === 'settings') edits = cleanEdits(f.memory);
  }
  rooms.sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0));
  return { entries, projects, rooms: rooms.map(({ pos: _p, ...r }) => r), edits };
}

// MARK: Read again, with a model

/**
 * Only when the person asks, with their own key: a model reads their whys again and proposes principles. It is sent
 * one line per block in scope that has the person's words (date, title, why, what was not chosen) and nothing else:
 * never a block marked never share, never a picture. What comes back is checked here and kept as suggested, citing
 * the blocks it names, until the person accepts each one.
 */
export const READ_AGAIN_SYSTEM = `You help a designer see the principles in their own design reasons. Each line is one block of their work: an id in brackets, the date, its title, the designer's own reason (WHY) and, for a decision, what they did not choose (NOT CHOSEN).
Propose at most six principles the designer already holds, each one that at least two lines show (or one line that states it outright). Write each as one plain sentence of under 20 words, in the designer's own vocabulary, saying how they design: not what happened, not praise, not a title. Never invent a reason that is not in the lines.
Reply with one JSON object and nothing else:
{"principles": [{"text": "one sentence", "ids": ["b3", "b12"]}]}
ids: the lines that show it, only ids from the list.`;

export interface ReadAgainLines { lines: string[]; keys: Map<string, string>; count: number }
export function readAgainLines(entries: Entry[], scope: string | null, limit = 300): ReadAgainLines {
  const pool = scoped({ entries, scope, audience: 'agent' }).list.filter(e => !e.neverShare && !!wordsOf(e)).slice(-limit);
  const keys = new Map<string, string>();
  const one = (s: string, most: number) => clip(s, most).replace(/[\r\n|]+/g, ' ');
  const lines = pool.map((e, i) => {
    const key = `b${i + 1}`;
    keys.set(key, e.id);
    const parts = [e.createdAt.slice(0, 10)];
    if (e.title?.trim()) parts.push(`TITLE: ${one(e.title, 90)}`);
    parts.push(`WHY: ${one(wordsOf(e), 300)}`);
    if (e.alternatives?.trim()) parts.push(`NOT CHOSEN: ${one(e.alternatives, 160)}`);
    return `[${key}] ${parts.join(' | ')}`;
  });
  return { lines, keys, count: lines.length };
}
export const readAgainPrompt = (lines: string[]) => `Blocks:\n${lines.join('\n')}`;

/** What a model sent back, as suggestions: only sentences, only ids that were sent, each citing at least one block. */
export function readSuggestions(reply: string, keys: Map<string, string>, at: string, project?: string | null): Omit<Suggestion, 'key' | 'accepted'>[] {
  const start = reply.indexOf('{'), end = reply.lastIndexOf('}');
  if (start < 0 || end <= start) return [];
  let j: any;
  try { j = JSON.parse(reply.slice(start, end + 1)); } catch { return []; }
  const list = Array.isArray(j?.principles) ? j.principles : [];
  const out: Omit<Suggestion, 'key' | 'accepted'>[] = [];
  for (const p of list.slice(0, 12)) {
    const text = asSentence(str(p?.text, 200).replace(/[<>{}[\]`]/g, ''));
    const sent: string[] = (Array.isArray(p?.ids) ? p.ids : []).filter((k: unknown): k is string => typeof k === 'string' && keys.has(k));
    const ids = [...new Set(sent.map(k => keys.get(k)!))].slice(0, 12);
    const n = (text.match(/[A-Za-z][A-Za-z'’-]*/g) ?? []).length;
    if (!ids.length || n < 3 || n > 30 || out.some(o => o.text === text)) continue;
    out.push({ text, ids, at, ...(project ? { project } : {}) });
  }
  return out.slice(0, 6);
}
