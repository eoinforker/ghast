// What a sentence is about, and which way it leans, without a model.
//
// Design memory used to match words: a proposal that said "add" met a
// principle that said "adds". This reads ideas instead. A small lexicon,
// made by hand, names the design ideas people write about in their whys
// (scores, speed, noise, notifications, folders…), the words for each, and
// for most the words for its opposite. A sentence is read for the ideas it
// names and whether it is for or against each one, from the plain cues a
// person writes: "no spinners", "too loud", "groups not folders", "folders
// are imposed", "a star says nothing", "ONE shortcut".
//
// It is a reading, not understanding. What it gets wrong it gets wrong the
// same way every time, and every claim built on it cites the blocks, so the
// person can see why and correct it.

export interface Concept {
  id: string;
  /** What it is, in a few plain words, as a sentence would name it: "scores and ratings". */
  name: string;
  /** Words for it. Inflections are found: "rating" finds "ratings"; "star" finds "starred". */
  terms: string[];
  /** Words for its opposite. */
  opposite?: string[];
  /**
   * Whether its terms are good in themselves and its opposite bad, as people write about them: "calmer" is praise
   * and "loud" a complaint, without another word. Without this, only a word that says which way counts.
   */
  valenced?: boolean;
}

export const CONCEPTS: Concept[] = [
  { id: 'rating', name: 'scores and ratings', terms: ['score', 'scores', 'scoring', 'rating', 'ratings', 'rate it', 'star', 'stars', 'starring', 'starred', 'leaderboard', 'streak', 'streaks', 'points', 'grade', 'grades', 'ranking', 'rank', 'upvote', 'upvotes', 'like count', 'likes', 'xp', 'gamification', 'gamify', 'gamified', 'thumbs up', 'five stars', '5 stars'] },
  { id: 'speed', name: 'speed', valenced: true,
    terms: ['fast', 'faster', 'quick', 'quicker', 'quickly', 'instant', 'instantly', 'immediately', 'right away', 'seconds', 'second or two', 'sec', 'secs', 'under five seconds', 'under 5 seconds', 'less time', 'one click', 'snappy', 'in a second'],
    opposite: ['slow', 'slower', 'sluggish', 'wait', 'waiting', 'delay', 'lag', 'laggy', 'takes longer', 'longer than', 'too many fields', 'many steps', 'extra step', 'extra steps', 'more steps', 'more fields', 'extra fields', 'many fields', 'ten fields', '5 fields', 'five fields', 'required field', 'required fields', 'required form', 'form to fill', 'forms to fill', 'fill in a form', 'fill out a form', 'confirmation step', 'confirm dialog', 'before each capture'] },
  { id: 'quiet', name: 'quiet, calm design', valenced: true,
    terms: ['quiet', 'quieter', 'calm', 'calmer', 'subtle', 'restrained', 'restraint', 'understated', 'muted', 'minimal', 'out of the way', 'easy to ignore', 'stays light', 'paper and ink', 'paper + ink'],
    opposite: ['loud', 'louder', 'noisy', 'noise', 'flashy', 'shouty', 'shouting', 'begging', 'spam', 'spammy', 'busy', 'cluttered', 'clutter', 'heavy', 'heavy-handed', 'heavyhanded', 'garish', 'decoration', 'decorative', 'extra styling', 'ornament', 'ornamental', 'too strong', 'glitter', 'confetti', 'neon'] },
  { id: 'motion', name: 'smooth, gentle motion', valenced: true,
    terms: ['smooth', 'smoothly', 'gentle', 'gently', 'eased', 'easing', 'ease in', 'ease out', 'slow in', 'slowdown', 'settles', 'glide'],
    opposite: ['bounce', 'bouncy', 'bouncing', 'jumpy', 'jump', 'jumps', 'jerky', 'snaps', 'snappy motion', 'robotic', 'abrupt', 'wobble', 'shake', 'shaking'] },
  { id: 'simple', name: 'simplicity', valenced: true,
    terms: ['simple', 'simpler', 'simplify', 'simplified', 'one thing', 'one place', 'fewer', 'focused', 'disciplined'],
    opposite: ['complicated', 'complex', 'convoluted', 'overwhelming', 'too much', 'way too much', 'too many', 'feature list', 'kitchen sink', 'bloated', 'overkill'] },
  { id: 'work-first', name: 'the work in front, the interface behind', valenced: true,
    terms: ['work stays loudest', 'work in focus', 'the work first', 'let the work', 'next to the work', 'square for the work'],
    opposite: ['chrome', 'extra styling', 'decoration'] },
  { id: 'notification', name: 'notifications and pings', terms: ['notification', 'notifications', 'notif', 'notifs', 'push notification', 'push notifications', 'ping', 'pings', 'badge', 'badges', 'alert', 'alerts', 'buzz', 'red dot', 'unread count'],
    opposite: ['pull', 'on demand', 'when you need it', 'when you need them'] },
  { id: 'spinner', name: 'spinners', terms: ['spinner', 'spinners', 'loading spinner', 'throbber', 'loader'] },
  { id: 'folders', name: 'groups rather than folders',
    terms: ['group', 'groups', 'cluster', 'clusters', 'clustering', 'emerge'],
    opposite: ['folder', 'folders', 'hierarchy', 'hierarchies', 'nested', 'subfolder', 'subfolders', 'file into', 'filing'] },
  { id: 'words', name: 'words kept as words', terms: ['words', 'as words', 'quote', 'quotes'],
    opposite: ['screenshot of words', 'screenshot of text', 'picture of words', 'picture of text', 'image of text'] },
  { id: 'time', name: 'time as the order of things',
    terms: ['time first', 'by time', 'chronology', 'chronological', 'timeline', 'back to time', 'what happened'],
    opposite: ['sorted by idea', 'by idea', 'idea progression', 'spatial', 'spatial map', 'threads'] },
  { id: 'authorship', name: 'the designer’s own words and choices', valenced: true,
    terms: ['ours', 'yours', 'theirs', 'designer decides', 'you decide', 'you chose', 'what you chose', 'own words', 'their words', 'your words', 'by the designer', 'stays ours', 'stays theirs'],
    opposite: ['ai writes', 'ai story', 'made up', 'writes the case study', 'write the case study', 'writes the story', 'write the story', 'writes the themes', 'ai summaries', 'ai summary', 'auto-generated', 'generated story', 'ghostwrite', 'ghostwritten', 'written for you', 'writes it for you', 'writes for you'] },
  { id: 'auto-capture', name: 'capturing on its own',
    terms: ['auto capture', 'auto-capture', 'automatic capture', 'automatic captures', 'capture every', 'every few minutes', 'every few min', 'screenshot every', 'passive', 'record everything', 'capture everything'],
    opposite: ['intention', 'intentional', 'intentionally', 'on purpose', 'you chose', 'nobody chose', 'by hand', 'manually'] },
  { id: 'metadata', name: 'context taken without asking', valenced: true,
    terms: ['all automatic', 'without asking', 'margin grabs it', 'grabs it', 'records what it can', 'automatic context', 'context for free'],
    opposite: ['types metadata', 'type metadata', 'typing metadata', 'tagging up front', 'tag up front', 'tags up front', 'fill in fields', 'fill in metadata', 'manual tagging'] },
  { id: 'dashboard', name: 'dashboards and stats', terms: ['dashboard', 'dashboards', 'analytics', 'stats', 'statistics', 'metrics', 'charts', 'overview score'] },
  { id: 'honest', name: 'being open about what changed', terms: ['honest', 'honestly shown', 'transparent', 'original one click away', 'keep the original'],
    opposite: ['hidden', 'hide', 'hides', 'secret', 'secretly', 'behind their back', 'silently'] },
  { id: 'surveillance', name: 'watching people', terms: ['surveillance', 'tracking', 'track them', 'monitoring', 'spying', 'snooping', 'report to parents', 'report them'] },
  { id: 'dark-pattern', name: 'pressure and dark patterns', valenced: true,
    terms: ['dismiss', 'easy to dismiss', 'you can dismiss', 'opt in', 'opt-in', 'easy to ignore'],
    opposite: ['nag', 'nagging', 'guilt', 'guilt trip', 'fomo', 'dark pattern', 'dark patterns', 'trick', 'block the reply', 'blocking the reply', 'can’t dismiss', "can't dismiss", 'forced', 'mandatory'] },
  { id: 'mode', name: 'one mode, one way to do it', valenced: true,
    terms: ['one mode', 'one shortcut', 'one loading look', 'one way', 'same everywhere', 'everywhere the same', 'one timeline'],
    opposite: ['modes', 'a shortcut per app', 'shortcut per app', 'per app', 'settings for everything', 'choosing mid flow'] },
  { id: 'feel', name: 'tuning by feel', terms: ['by feel', 'the feel', 'feel it', 'by hand', 'feels right'], opposite: ['guessing numbers', 'by numbers', 'magic numbers'] },
  { id: 'video', name: 'motion kept as motion', terms: ['as video', 'video', 'videos', 'play live', 'plays live', 'live'], opposite: ['a still', 'still of an animation', 'stills', 'only screenshots'] },
  { id: 'dark-mode', name: 'light and dark modes', terms: ['dark mode', 'light mode', 'both modes', 'light or dark', 'light and dark'] },
  { id: 'colour', name: 'colour', terms: ['colour', 'colours', 'color', 'colors', 'accent', 'palette', 'gradient', 'rainbow', 'colourful', 'colorful'] },
  { id: 'type', name: 'typography', terms: ['typeface', 'typefaces', 'font', 'fonts', 'serif', 'sans', 'mono', 'monospace', 'type size', 'italic'] },
  { id: 'onboarding', name: 'onboarding', terms: ['onboarding', 'tutorial', 'walkthrough', 'tour', 'first run', 'welcome screen'] },
  { id: 'social', name: 'sharing and followers', terms: ['followers', 'follower', 'feed', 'social', 'public profile', 'likes', 'comments section'] },
];

const BY_ID = new Map(CONCEPTS.map(c => [c.id, c]));
export const conceptName = (id: string) => BY_ID.get(id)?.name ?? id;

// MARK: Words

interface Tok { w: string; caps: boolean; at: number; end: number; clause: number }

/** Words as the person wrote them, with where each clause ends. "w/o" is "without"; "=" joins what it equates. */
export function tokenize(text: string): Tok[] {
  const out: Tok[] = [];
  let clause = 0;
  const re = /w\/o|[A-Za-z0-9][A-Za-z0-9'’+-]*|[.!?;:,()\/→\n]|—|–|✓|\+/g;
  for (const m of text.matchAll(re)) {
    const raw = m[0];
    if (/^[.!?;:,()\/→\n—–]$/.test(raw)) { clause++; continue; }
    const w = raw === 'w/o' ? 'without' : raw.toLowerCase().replace(/’/g, "'").replace(/^'+|'+$/g, '');
    if (!w) continue;
    out.push({ w, caps: raw.length >= 2 && /[A-Z]/.test(raw) && raw === raw.toUpperCase() && /[A-Z]{2}/.test(raw), at: m.index!, end: m.index! + raw.length, clause });
  }
  return out;
}

/** The forms a word is written in: "rate" → rates, rated, rating; "star" → stars, starred, starring. */
function forms(word: string): string[] {
  const f = new Set([word, `${word}s`, `${word}es`, `${word}ed`, `${word}d`, `${word}ing`]);
  if (word.endsWith('e')) { f.add(`${word.slice(0, -1)}ing`); f.add(`${word.slice(0, -1)}ed`); }
  if (word.endsWith('y')) { f.add(`${word.slice(0, -1)}ies`); f.add(`${word.slice(0, -1)}ied`); }
  if (/[^aeiou][aeiou][bdgklmnprt]$/.test(word)) { f.add(`${word}${word.slice(-1)}ing`); f.add(`${word}${word.slice(-1)}ed`); }
  return [...f];
}

interface Phrase { concept: string; good: boolean; words: string[] }
/** Every phrase by the forms of its first word, longest first. */
const INDEX = (() => {
  const by = new Map<string, Phrase[]>();
  for (const c of CONCEPTS) for (const [list, good] of [[c.terms, true], [c.opposite ?? [], false]] as const) for (const t of list) {
    const words = tokenize(t).map(x => x.w);
    if (!words.length) continue;
    for (const f of forms(words[0])) { const l = by.get(f) ?? []; l.push({ concept: c.id, good, words }); by.set(f, l); }
  }
  for (const l of by.values()) l.sort((a, b) => b.words.length - a.words.length);
  return by;
})();
const FORMS = new Map<string, Set<string>>();
const sameWord = (tok: string, word: string) => { let f = FORMS.get(word); if (!f) { f = new Set(forms(word)); FORMS.set(word, f); } return f.has(tok); };

// MARK: Which way it leans

/** Words before an idea that say no to it. */
const NO_BEFORE = new Set(['no', 'not', 'never', 'without', "don't", 'dont', "doesn't", "didn't", 'nobody', 'avoid', 'avoiding', 'stop', 'killed', 'kill', 'removed', 'remove', 'drop', 'dropped', 'ditch', 'ditched', 'scrap', 'scrapped', 'less', 'fewer', 'too', 'overly', 'zero', 'parking', 'parked', 'against', 'anti', 'nor', 'instead']);
/** Words before an idea that are for it. */
const YES_BEFORE = new Set(['more', 'always', 'keep', 'keeps', 'want', 'prefer', 'love', 'choose', 'chose']);
/** Words soon after an idea that judge it badly: "folders are imposed", "a star says nothing", "notification = too loud". */
const BAD_AFTER = new Set(['too', 'never', 'nothing', 'imposed', 'flat', 'robotic', 'spam', 'flood', 'wrong', 'off', 'ugly', 'broken', 'boring', 'clunky', 'confusing', 'mess', 'useless', 'annoying', 'distracting', 'overkill', 'bad', 'worse', 'nope', "doesn't", "didn't", "won't", "can't", "isn't", 'surveillance', 'creepy', 'begging', 'kills', 'noise', 'hides', 'fails', 'failed', 'gone', 'killed', 'dead']);
/** Words soon after an idea that are for it: "chronological works", "time first", "nudge instead", "groups not folders". */
const GOOD_AFTER = new Set(['works', 'worked', 'wins', 'won', 'better', 'nicer', 'good', 'great', 'closest', 'finally', '✓', 'matters', 'beats', 'back']);
/** Said right after an idea, for it: "time first", "nudge instead". */
const GOOD_NEXT = new Set(['first', 'instead']);
/** A phrase that holds one of these is a judgement in itself: "time first", "work stays loudest", "back to time". */
const SAYS_SO = new Set(['first', 'back', 'stays', 'stay', 'always']);
/** Words that name something else, though they hold an idea's word: "after a quiet stretch" is about time, not design. */
const NOT_IDEAS = ['quiet stretch', 'quiet ones', 'busy days', 'quiet days', 'first time', 'one click away', 'click away'].map(p => p.split(' '));

export type Mode = 'why' | 'proposal';
/** One idea named in a text: which, which way (+1 for, -1 against), and the words it was named with. */
export interface Mention {
  concept: string; stance: 1 | -1; said: string;
  /** A word said which way, rather than the idea's own lean. */
  judged: boolean;
  at: number;
  /** Said as "only X" or "just X": what is turned down is having nothing else, not X. */
  only?: boolean;
}

/**
 * The ideas a text names and which way it leans on each. In a why ('why'), a word that says nothing either way
 * counts only for an idea whose words are good or bad in themselves ("calmer", "loud"). In a proposal
 * ('proposal'), what is named is what is proposed, unless the proposal says no to it.
 */
export function mentions(text: string, mode: Mode = 'why'): Mention[] {
  const toks = tokenize(text);
  const out: Mention[] = [];
  // Each clause's words, read once: a long why stays quick to read.
  const clauses = new Map<number, string[]>();
  for (const t of toks) { const l = clauses.get(t.clause); if (l) l.push(t.w); else clauses.set(t.clause, [t.w]); }
  const had = new Set<string>();
  for (let i = 0; i < toks.length;) {
    const skip = NOT_IDEAS.find(p => p.every((w, k) => toks[i + k]?.w === w && toks[i + k].clause === toks[i].clause));
    if (skip) { i += skip.length; continue; }
    const fits = (INDEX.get(toks[i].w) ?? []).filter(p => p.words.every((w, k) => toks[i + k] && toks[i + k].clause === toks[i].clause && (k === 0 ? true : sameWord(toks[i + k].w, w))));
    if (!fits.length) { i++; continue; }
    // The longest phrase wins; where two ideas share it ("you chose"), it names both.
    const n = fits[0].words.length, first = toks[i], last = toks[i + n - 1];
    const prev = i > 0 && toks[i - 1].clause === first.clause ? toks[i - 1].w : '';
    const lead = toks.slice(Math.max(0, i - 3), i).filter(t => t.clause === first.clause).map(t => t.w).filter(w => !['a', 'an', 'the'].includes(w));
    const only = ['only', 'just'].includes(lead[lead.length - 1] ?? '');
    // "gets complicated fast" is about how soon, not speed.
    if (n === 1 && /^(fast|quick|quickly)$/.test(first.w) && /(ed|ex|y|ing)$/.test(prev) && prev !== 'really') { i++; continue; }
    // What the person said of these words: +1 for them, -1 against, 0 nothing.
    let j = 0;
    const before = toks.slice(Math.max(0, i - 3), i).filter(t => t.clause === first.clause).map(t => t.w);
    // "no", "too", "never" reach over a word or two: "no extra styling", "way too much". "instead" said before is "instead of".
    const negated = before.some((w, k) => NO_BEFORE.has(w) && !(w === 'instead' && before[k + 1] !== 'of') && !(w === 'not' && before[k + 1] === 'just'));
    // After: the next few words of the same clause, or of the clause "=" joins it to ("notification = too loud").
    const after = toks.slice(i + n, i + n + 4).filter(t => t.clause === last.clause || (t.clause === last.clause + 1 && /=/.test(text.slice(last.end, t.at)))).map(t => t.w);
    // "X, not Y" and "X not Y": X is chosen.
    const contrast = (() => { const next = toks[i + n]; if (!next) return false; const gap = text.slice(last.end, next.at); return (next.w === 'not' || next.w === 'over' || (next.w === 'instead' && toks[i + n + 1]?.w === 'of') || (next.w === 'rather' && toks[i + n + 1]?.w === 'than')) && /^[\s,]*$/.test(gap) && toks[i + n + 1] !== undefined; })();
    // "between lightweight and heavy-handed", "from light to heavy": a range, not a judgement.
    const clause = clauses.get(first.clause) ?? [];
    const range = clause.includes('spectrum') || (clause.includes('between') && clause.includes('and')) || (clause.includes('from') && clause.includes('to'));
    // "chronological works but it's so flat": both, so neither.
    const rest: string[] = []; for (let k = i + n; k < toks.length && toks[k].clause === last.clause; k++) rest.push(toks[k].w);
    const but = rest.indexOf('but');
    const mixed = but >= 0 && but < 4 && rest.slice(but + 1, but + 5).some(w => BAD_AFTER.has(w) || NO_BEFORE.has(w));
    if (negated) j = -1;
    else if (range || mixed) j = 0;
    else if (contrast) j = 1;
    else if (after.some(w => BAD_AFTER.has(w))) j = -1;
    else if (after.some(w => GOOD_AFTER.has(w)) || GOOD_NEXT.has(toks[i + n]?.clause === last.clause ? toks[i + n].w : '') || fits[0].words.some(w => SAYS_SO.has(w))) j = 1;
    else if (before.some(w => YES_BEFORE.has(w)) || (before.length >= 2 && before[before.length - 2] === 'back' && before[before.length - 1] === 'to')) j = 1;
    else if (toks.slice(i, i + n).some(t => t.caps)) j = 1;
    for (const hit of fits.filter(p => p.words.length === n)) {
      const c = BY_ID.get(hit.concept)!;
      let k = j;
      if (!k) {
        if (mode === 'proposal') k = 1;
        else if (c.valenced && !range && !mixed) k = hit.good ? 1 : -1;
      }
      if (k && !had.has(`${c.id}@${first.at}`) && had.add(`${c.id}@${first.at}`)) out.push({ concept: c.id, stance: (k * (hit.good ? 1 : -1)) as 1 | -1, said: text.slice(first.at, last.end), judged: j !== 0, at: first.at, ...(only ? { only: true } : {}) });
    }
    i += n;
  }
  return out;
}

/** Which way a text leans on each idea it names, all told: +1, -1, or left out when it says both. */
export function leaning(text: string, mode: Mode = 'why'): Map<string, { stance: 1 | -1; said: string[] }> {
  const sum = new Map<string, { n: number; said: string[] }>();
  for (const m of mentions(text, mode)) { const s = sum.get(m.concept) ?? { n: 0, said: [] }; s.n += m.stance; if (!s.said.includes(m.said)) s.said.push(m.said); sum.set(m.concept, s); }
  const out = new Map<string, { stance: 1 | -1; said: string[] }>();
  for (const [k, s] of sum) if (s.n) out.set(k, { stance: s.n > 0 ? 1 : -1, said: s.said });
  return out;
}

/** The ideas a few words are about, whichever way: for "what was decided about motion". */
export function conceptsIn(text: string): string[] {
  return [...new Set(mentions(text, 'proposal').map(m => m.concept))];
}

/** Whether a sentence names one of these ideas, leaning this way. */
export function leansOn(text: string, concept: string, stance: 1 | -1): boolean {
  return mentions(text, 'why').some(m => m.concept === concept && m.stance === stance);
}
