// Ask: a question about a project, or the whole library, answered with the
// captures themselves. Not a chat: the archive is the answer. A question is
// read into a plan (words, kinds, marks, a stretch of time), the plan is
// run over the archive here on the computer, and what matches comes back
// as a temporary group, best first, each with the reason it is there.
//
// Nothing here writes a sentence about the work. A model, when the person
// has set a key, may only add to the plan: more words to look for and
// captures to pick, from titles and whys alone. What it returns is checked
// against the archive, so it cannot bring back a capture that is not there.

import { STOP, localDayKey, related, themeOf } from './sense';
import { Entry, EntryKind, ThemeBoard, displayTitle, hasWhy, isAutomatic } from './types';

export type Mark = 'pivot' | 'favorite' | 'why' | 'nowhy';

export interface AskPlan {
  /** Words to look for, as roots ("sliders" and "slider" are one). */
  words: string[];
  /** The words as they were asked or suggested, for saying what was matched. */
  shown: string[];
  kinds: EntryKind[];
  marks: Mark[];
  /** A stretch of time, in ms. */
  from?: number; to?: number;
  /** What was understood beyond the words, in plain words: "decisions", "last week". */
  read: string[];
  /** Captures a model picked, best first. Always ids that exist. */
  picks: string[];
  /** A name for the answer as a group. The question itself, unless a model named it. */
  label: string;
  by: 'local' | 'model';
}

export type Because = 'picked' | 'words' | 'theme' | 'near' | 'kind';

export interface AskHit {
  id: string;
  score: number;
  because: Because;
  /** The asked words found in it. */
  words: string[];
  /** The theme that matched, for 'theme'. */
  theme?: string;
  /** The hit it sits near, for 'near'. */
  near?: string;
}

export interface AskAnswer {
  question: string;
  /** A project's name, or null for the whole library. */
  scope: string | null;
  plan: AskPlan;
  hits: AskHit[];
  /** How many captures were looked through. */
  read: number;
}

// MARK: Reading the question

/** Words that shape a question without being what it is about. */
const ASKING = new Set(('show find give tell list where when what which who whom whose why how did does do was were is are am been have has had the a an and or of in on at to for with from about into me my mine our we i you your it its this that these those there here any all every everything anything something some thing things stuff please can could would should ever work worked working out up made make making look looked looking decide decided chose choose picked went go got get them they than then also just more most much many very not no end ended ending come came become became happen happened').split(' '));

const KINDS: [RegExp, EntryKind[], string][] = [
  [/\bdecisions?\b|\bdecided\b/, ['decision'], 'decisions'],
  [/\bnotes?\b/, ['note'], 'notes'],
  [/\b(links?|urls?|bookmarks?)\b/, ['link'], 'links'],
  [/\b(recordings?|films?|videos?)\b/, ['recording'], 'recordings'],
  [/\b(inspirations?|references?)\b/, ['inspiration', 'link'], 'references'],
  [/\b(commits?|iterations?|code changes?)\b/, ['iteration'], 'iterations'],
  [/\b(quotes?|copied text)\b/, ['text'], 'text'],
];
const MARKS: [RegExp, Mark, string][] = [
  [/\b(turning points?|pivots?|changed (my|our) mind|changed direction)\b/, 'pivot', 'turning points'],
  [/\b(favou?rites?|starred)\b/, 'favorite', 'favourites'],
  [/\b(without|no|missing|needs?) (a |my |the )?(why|reason|reasons)\b|\bunexplained\b/, 'nowhy', 'no why yet'],
  [/\bwith (a |my )?(why|reason|reasons)\b|\bexplained\b/, 'why', 'with a why'],
];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAY = 86400_000;

const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** Monday, the way the rest of Ghast counts weeks. */
const startOfWeek = (t: number) => { const d = startOfDay(t); return d - ((new Date(d).getDay() + 6) % 7) * DAY; };

/** "sliders" → "slider", "framing" → "fram", "decided" → "decid": close enough to find its relatives. */
export function root(word: string): string {
  let w = word.toLowerCase().replace(/[’']s$/, '');
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith('es') && /(s|x|z|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}

const tokens = (text: string): string[] => text.toLowerCase().match(/[a-z0-9][a-z0-9'’-]*/g) ?? [];
const sentence = (s: string) => { const t = s.trim().replace(/^\?+\s*/, '').replace(/\s+/g, ' '); return t ? t[0].toUpperCase() + t.slice(1) : ''; };

/**
 * Reads a question into a plan without a model: the kinds and marks it
 * names, a stretch of time if it gives one, and the words that are left.
 */
export function planFor(question: string, now = Date.now()): AskPlan {
  let q = ' ' + question.toLowerCase().replace(/[?!.,;:"“”]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  const plan: AskPlan = { words: [], shown: [], kinds: [], marks: [], read: [], picks: [], label: sentence(question).replace(/\?+$/, '').slice(0, 60), by: 'local' };
  const take = (re: RegExp) => { const m = q.match(re); if (m) q = q.replace(m[0], ' '); return m; };

  for (const [re, mark, name] of MARKS) if (take(re)) { plan.marks.push(mark); plan.read.push(name); }
  for (const [re, kinds, name] of KINDS) if (take(re)) { plan.kinds.push(...kinds); plan.read.push(name); }

  const today = startOfDay(now), week = startOfWeek(now);
  const span = (from: number, to: number, name: string) => { plan.from = from; plan.to = to; plan.read.push(name); };
  let m: RegExpMatchArray | null;
  if (take(/\btoday\b/)) span(today, today + DAY, 'today');
  else if (take(/\byesterday\b/)) span(today - DAY, today, 'yesterday');
  else if (take(/\bthis week\b/)) span(week, week + 7 * DAY, 'this week');
  else if (take(/\blast week\b/)) span(week - 7 * DAY, week, 'last week');
  else if (take(/\bthis month\b/)) { const d = new Date(today); d.setDate(1); span(d.getTime(), now + DAY, 'this month'); }
  else if (take(/\blast month\b/)) { const b = new Date(today); b.setDate(1); const a = new Date(b); a.setMonth(a.getMonth() - 1); span(a.getTime(), b.getTime(), 'last month'); }
  else if ((m = take(/\b(?:in the |the )?(?:last|past) (\d{1,3}) (day|week|month)s?\b/))) { const n = Number(m[1]) * (m[2] === 'day' ? 1 : m[2] === 'week' ? 7 : 30); span(today - n * DAY, now + DAY, `the last ${m[1]} ${m[2]}${m[1] === '1' ? '' : 's'}`); }
  else if (take(/\b(recent|recently|lately)\b/)) span(today - 14 * DAY, now + DAY, 'the last two weeks');
  else if ((m = take(new RegExp(`\\b(?:in|from|during) (${MONTHS.join('|')})(?: (\\d{4}))?\\b`)))) {
    const month = MONTHS.indexOf(m[1]);
    // A month with no year is the most recent one that has already begun.
    let year = m[2] ? Number(m[2]) : new Date(now).getFullYear();
    if (!m[2] && new Date(year, month, 1).getTime() > now) year--;
    span(new Date(year, month, 1).getTime(), new Date(year, month + 1, 1).getTime(), m[1][0].toUpperCase() + m[1].slice(1) + (m[2] ? ' ' + m[2] : ''));
  }

  const left = tokens(q).filter(w => w.length >= 2 && !/^\d+$/.test(w));
  let keep = left.filter(w => !ASKING.has(w) && !STOP.has(w));
  // A question made only of small words still means something: fall back to the less common ones.
  if (!keep.length && !plan.kinds.length && !plan.marks.length && plan.from === undefined) keep = left.filter(w => !ASKING.has(w) && w.length > 2);
  addWords(plan, keep);
  return plan;
}

function addWords(plan: AskPlan, words: string[]) {
  for (const w of words) {
    const r = root(w);
    if (r.length < 2 || plan.words.includes(r)) continue;
    plan.words.push(r); plan.shown.push(w);
  }
}

// MARK: Running the plan

/** Where a word was found, and how much the place is worth. The designer's own words count most. */
const FIELDS: [(e: Entry) => string | undefined, number][] = [
  [e => e.title, 3], [e => e.rationale, 3], [e => e.alternatives, 2], [e => e.body, 2],
  [e => e.label, 1.5], [e => e.prompt, 1.5], [e => e.expectation, 1.5], [e => (e.tags ?? []).join(' '), 1.5],
  [e => [e.ai?.title, e.ai?.seen, e.ai?.visibleText, ...(e.ai?.tags ?? [])].filter(Boolean).join(' '), 1],
  [e => [e.windowTitle, e.sourceApp, e.link, e.summary].filter(Boolean).join(' '), 0.6],
];

const rootsOf = (text: string | undefined): Set<string> => new Set(text ? tokens(text).map(root) : []);
/** The asked word is in the text: as itself, or as the start of a longer relative ("parent" in "parental"). */
const holds = (has: Set<string>, w: string): boolean => {
  if (has.has(w)) return true;
  if (w.length < 5) return false;
  for (const h of has) if (h.length >= 5 && (h.startsWith(w) || w.startsWith(h))) return true;
  return false;
};

export interface AskOptions {
  /** Theme boards by project, so a group's name can answer for what is in it. */
  boards?: Record<string, ThemeBoard>;
  now?: number;
  /** Never more than this many answers. */
  limit?: number;
}

/**
 * The captures that answer a plan, best first. Words are matched in the
 * designer's titles and reasons before anything else, then in the theme a
 * capture is filed under; when little is found, what sits near the best
 * answers is brought along and marked as such.
 */
export function answer(question: string, entries: Entry[], scope: string | null, plan: AskPlan, opts: AskOptions = {}): AskAnswer {
  const limit = opts.limit ?? 36;
  const pool = scope === null ? entries : entries.filter(e => e.project === scope);
  const byID = new Map(pool.map(e => [e.id, e]));
  // "Turning points and decisions" means either: both are where the work changed course.
  const either = plan.marks.includes('pivot') && plan.kinds.includes('decision');
  const fits = (e: Entry) => {
    const turned = either && (!!e.pivot || e.kind === 'decision');
    if (plan.kinds.length && !plan.kinds.includes(e.kind) && !turned) return false;
    for (const m of plan.marks) {
      if (m === 'pivot' && !e.pivot && !turned) return false;
      if (m === 'favorite' && !e.favorite) return false;
      if (m === 'why' && !hasWhy(e)) return false;
      if (m === 'nowhy' && (hasWhy(e) || isAutomatic(e))) return false;
    }
    const t = Date.parse(e.createdAt);
    if (plan.from !== undefined && !(t >= plan.from)) return false;
    if (plan.to !== undefined && !(t < plan.to)) return false;
    return true;
  };
  const narrowed = plan.kinds.length > 0 || plan.marks.length > 0 || plan.from !== undefined;
  const newest = (a: AskHit, b: AskHit) => byID.get(a.id)!.createdAt < byID.get(b.id)!.createdAt ? 1 : -1;
  const hits = new Map<string, AskHit>();

  // What a model picked comes first, in its order, if it is really there and fits.
  plan.picks.forEach((id, i) => { const e = byID.get(id); if (e && fits(e) && !hits.has(id)) hits.set(id, { id, score: 1000 - i, because: 'picked', words: [] }); });

  if (plan.words.length) {
    // The theme a capture is filed under, by the designer's board first.
    const filed = new Map<string, string>();
    for (const [project, board] of Object.entries(opts.boards ?? {})) {
      if (project.startsWith('@')) continue;
      for (const g of board.groups) if (g.title !== 'Unsorted') for (const id of g.ids) filed.set(id, g.title);
    }
    const found: { e: Entry; words: Map<string, number>; theme?: string; themed: Set<string> }[] = [];
    const df = new Map<string, number>();
    for (const e of pool) {
      if (!fits(e)) continue;
      const words = new Map<string, number>();
      for (const [get, weight] of FIELDS) {
        const has = rootsOf(get(e));
        if (!has.size) continue;
        for (const w of plan.words) if ((words.get(w) ?? 0) < weight && holds(has, w)) words.set(w, weight);
      }
      const theme = filed.get(e.id) ?? themeOf(e);
      const themed = new Set<string>();
      if (theme) { const has = rootsOf(theme); for (const w of plan.words) if (holds(has, w)) themed.add(w); }
      if (!words.size && !themed.size) continue;
      for (const w of new Set([...words.keys(), ...themed])) df.set(w, (df.get(w) ?? 0) + 1);
      found.push({ e, words, theme: themed.size ? theme : undefined, themed });
    }
    // A word that is in everything says little; a word in three captures says a lot.
    const n = Math.max(pool.length, 1);
    const rare = (w: string) => 1 + Math.log(1 + n / (df.get(w) ?? 1)) / 2;
    const scored: AskHit[] = [];
    const strong = new Set<string>(); // an asked word in the title or the why: never noise
    for (const f of found) {
      if (!isAutomatic(f.e) && [...f.words.values()].some(w => w >= 3)) strong.add(f.e.id);
      let score = 0;
      const all = new Set([...f.words.keys(), ...f.themed]);
      for (const w of all) score += Math.max(f.words.get(w) ?? 0, f.themed.has(w) ? 2.5 : 0) * rare(w);
      // Having more of the asked words matters more than having one of them often.
      score *= 1 + (all.size - 1) * 0.6;
      if (isAutomatic(f.e)) score *= 0.6;
      if (f.e.pivot || f.e.favorite) score *= 1.1;
      const shown = plan.words.map((w, i) => all.has(w) ? plan.shown[i] : '').filter(Boolean);
      scored.push({ id: f.e.id, score, because: f.words.size ? 'words' : 'theme', words: shown, theme: f.theme });
    }
    scored.sort((a, b) => b.score - a.score || newest(a, b));
    const top = scored[0]?.score ?? 0;
    // With several words, a capture that has only the commonest one is noise beside one that has most.
    const floor = plan.words.length > 1 ? top * 0.34 : 0;
    for (const h of scored) { if (h.score < floor && !strong.has(h.id)) continue; if (!hits.has(h.id)) hits.set(h.id, h); }

    // When little is found, bring what sits near the best answers. Said as such, never passed off as a match.
    const direct = [...hits.values()];
    if (direct.length > 0 && direct.length < 6) {
      for (const h of direct.slice(0, 3)) {
        for (const e of related(pool, h.id, 3)) {
          if (hits.has(e.id) || !fits(e) || isAutomatic(e)) continue;
          hits.set(e.id, { id: e.id, score: 0.5, because: 'near', words: [], near: h.id });
          if (hits.size >= direct.length + 4) break;
        }
      }
    }
  } else if (narrowed && !plan.picks.length) {
    // No words, only a kind, a mark or a stretch of time: everything that fits, newest first.
    for (const e of pool) if (fits(e) && (!isAutomatic(e) || plan.kinds.includes(e.kind))) hits.set(e.id, { id: e.id, score: 1, because: 'kind', words: [] });
  }

  const list = [...hits.values()].sort((a, b) => b.score - a.score || newest(a, b)).slice(0, limit);
  return { question: question.trim(), scope, plan, hits: list, read: pool.length };
}

/** One call for the usual case: read the question here, run it here. */
export const ask = (question: string, entries: Entry[], scope: string | null, opts: AskOptions = {}): AskAnswer =>
  answer(question, entries, scope, planFor(question, opts.now), opts);

// MARK: Saying what happened

const listOf = (items: string[]) => items.length <= 1 ? items.join('') : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
const n = (count: number, one: string, many = one + 's') => `${count} ${count === 1 ? one : many}`;

/** Why one capture is in the answer, in a few words, for the line under it. */
export function reason(hit: AskHit, entries: Map<string, Entry>): string {
  if (hit.because === 'picked') return 'Picked from its title and why';
  if (hit.because === 'near') { const e = hit.near ? entries.get(hit.near) : null; return e ? `Near “${displayTitle(e).slice(0, 32)}”` : 'Sits near an answer'; }
  if (hit.because === 'theme') return `Filed under ${hit.theme}`;
  if (hit.because === 'kind') return '';
  return hit.words.length ? `Says ${listOf(hit.words.slice(0, 3))}` : '';
}

/**
 * What Ask did, in two plain lines: what came back, and how it was found.
 * Counts and the person's own words only; never a claim about the work.
 */
export function summary(a: AskAnswer): { found: string; how: string } {
  const where = a.scope ?? 'the library';
  const count = (b: Because) => a.hits.filter(h => h.because === b).length;
  const near = count('near'), picked = count('picked'), matched = a.hits.length - near - picked;
  const understood = a.plan.read.length ? listOf(a.plan.read) : '';
  if (!a.hits.length) {
    const tried = [a.plan.shown.length ? `the word${a.plan.shown.length === 1 ? '' : 's'} ${listOf(a.plan.shown.slice(0, 5))}` : '', understood].filter(Boolean).join(', in ');
    if (!a.plan.shown.length && understood) return { found: `Nothing in ${where} answers that.`, how: `Looked for ${understood} across ${n(a.read, 'block')}.` };
    return { found: `Nothing in ${where} answers that.`, how: tried ? `Looked for ${tried} across ${n(a.read, 'block')}. Fewer words, or words from the titles and whys, tend to find more.` : 'There were no words to look for. Try naming the thing, a kind of capture, or a time.' };
  }
  const found = `${n(a.hits.length, 'block')} of ${a.read} in ${where}`;
  const parts: string[] = [];
  if (picked) parts.push(`${picked} picked from titles and whys`);
  if (matched) parts.push(a.plan.shown.length ? `${matched} matched on ${listOf(a.plan.shown.slice(0, 5))}` : `${matched} ${understood ? 'that are ' + understood : 'that fit'}`);
  if (near) parts.push(`${near} that sit near them`);
  let how = parts.join(', ');
  how = how[0].toUpperCase() + how.slice(1) + '.';
  if (understood && a.plan.shown.length) how += ` Kept to ${understood}.`;
  return { found, how };
}

// MARK: Planning with a model

export interface AskLines { lines: string[]; keys: Map<string, string>; count: number }

const one = (s: string, max: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > max ? t.slice(0, max - 1) + '…' : t; };

/**
 * What a model is allowed to read: one line per capture with its date, its
 * kind, its title and its why. No pictures, no bodies, nothing Ghast saw.
 * Newest first, and never more than `limit`, so the size is known up front.
 */
export function linesFor(entries: Entry[], scope: string | null, limit = 400): AskLines {
  const pool = (scope === null ? entries : entries.filter(e => e.project === scope))
    .filter(e => !isAutomatic(e)).sort((a, b) => a.createdAt < b.createdAt ? 1 : -1).slice(0, limit);
  const keys = new Map<string, string>();
  const lines = pool.map((e, i) => {
    const key = `c${i + 1}`;
    keys.set(key, e.id);
    const parts = [localDayKey(e.createdAt), e.kind];
    if (scope === null) parts.push(`PROJECT: ${one(e.project, 40)}`);
    parts.push(`TITLE: ${one(displayTitle(e), 90)}`);
    if (e.rationale.trim()) parts.push(`WHY: ${one(e.rationale, 220)}`);
    return `[${key}] ${parts.join(' | ')}`;
  });
  return { lines, keys, count: lines.length };
}

export const ASK_SYSTEM = `You help a designer search the private record of their own design work. Each line is one capture: an id in brackets, the date, what kind of thing it is, its title, and (after WHY) the designer's own reason for it. The designer asks a question.
You do not answer the question in prose and you never describe, summarise or judge the work. You only plan the search.
Reply with one JSON object and nothing else:
{"ids": ["c12", "c3"], "words": ["word", "word"], "label": "2 to 5 words"}
ids: the captures that answer the question, best first. Only ids from the list. As many as truly fit and no more; none if none fit.
words: up to 8 single words that appear in the titles or whys above and that the designer would use for this subject, to widen a plain word search. No words that are not in the lines.
label: 2 to 5 plain words naming what was asked for, sentence case, taken from the designer's own vocabulary where possible. No punctuation.`;

export function askPrompt(question: string, lines: string[]): string {
  return `Captures:\n${lines.join('\n')}\n\nThe designer asks: ${question.trim()}`;
}

/**
 * Folds a model's reply into a plan. Everything it says is checked: ids
 * must be ones that were sent, words must be real words, and a reply that
 * is not the object asked for adds nothing.
 */
export function withModel(plan: AskPlan, reply: string, keys: Map<string, string>): AskPlan {
  const start = reply.indexOf('{'), end = reply.lastIndexOf('}');
  if (start < 0 || end <= start) return plan;
  let j: any;
  try { j = JSON.parse(reply.slice(start, end + 1)); } catch { return plan; }
  if (!j || typeof j !== 'object') return plan;
  const next: AskPlan = { ...plan, words: [...plan.words], shown: [...plan.shown], picks: [], by: 'model' };
  const seen = new Set<string>();
  for (const raw of Array.isArray(j.ids) ? j.ids : []) {
    if (typeof raw !== 'string') continue;
    const id = keys.get(raw.replace(/[\[\]\s]/g, ''));
    if (id && !seen.has(id)) { seen.add(id); next.picks.push(id); }
  }
  const extra = (Array.isArray(j.words) ? j.words : []).filter((w: unknown): w is string => typeof w === 'string' && /^[a-z][a-z'’-]{1,24}$/i.test(w.trim())).map((w: string) => w.trim().toLowerCase()).slice(0, 8);
  addWords(next, extra);
  if (typeof j.label === 'string') { const l = sentence(j.label.replace(/[*"“”.]/g, '')).slice(0, 48); if (l && l.split(' ').length <= 6) next.label = l; }
  return next;
}

/** Exactly what left the computer, for saying so beside the answer. */
export function sentNote(sent: { count: number; model: string; provider: string }, scope: string | null): string {
  const who = sent.provider === 'anthropic' ? 'Claude' : 'Gemini';
  return `Sent to ${who} (${sent.model}): the question, and the date, kind, title and why of ${n(sent.count, 'block')} in ${scope ?? 'the library'}. No pictures, no notes, nothing else.`;
}

// MARK: Asked before

/** Newest first, no repeats whatever the capitals, never more than `max`. */
export function rememberQuestion(history: string[], question: string, max = 8): string[] {
  const q = question.trim();
  if (!q) return history;
  return [q, ...history.filter(h => h.toLowerCase() !== q.toLowerCase())].slice(0, max);
}
