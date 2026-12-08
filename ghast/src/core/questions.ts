// The look-back: Ghast asks, the designer answers. Captures only tell
// part of the story; the rest is in the designer's head, and a question
// about one specific moment is easier to answer than a blank page.
// Every answer is saved as the designer's own words. Ghast never
// answers for them.

import { byTime } from './types';
import { Thread, threads } from './sense';
import { Entry, displayTitle, hasWhy, isAutomatic, newEntry } from './types';

export interface Question {
  id: string;
  kind: 'pivot' | 'evolution' | 'deadEnd' | 'gap' | 'why' | 'alternatives' | 'chapter';
  text: string;
  /** A smaller line under it: what Ghast is looking at. */
  context?: string;
  /** The capture it's about; two for a before and after. */
  entryIDs: string[];
  /** Where the answer goes. */
  save: { to: 'rationale' | 'alternatives'; entryID: string } | { to: 'note'; project: string; at: string; title: string };
}

const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/**
 * A short list of questions about a stretch of work, the ones most worth
 * answering first. `since` limits it to recent work (the weekly look-back).
 */
export function questionsFor(entries: Entry[], opts: { since?: number; limit?: number; skipped?: Set<string> } = {}): Question[] {
  const sorted = [...entries].sort(byTime);
  const recent = (e: Entry) => !opts.since || Date.parse(e.createdAt) >= opts.since;
  const out: Question[] = [];
  const asked = new Set<string>();
  const push = (q: Question) => {
    if (opts.skipped?.has(q.id)) return;
    const about = q.save.to === 'note' ? q.id : `${q.save.entryID}:${q.save.to}`;
    if (asked.has(about)) return;
    asked.add(about); out.push(q);
  };

  // 1. Turning points with no reason, then decisions with no alternatives.
  for (const e of sorted) {
    if (!recent(e)) continue;
    if (e.pivot && !hasWhy(e)) {
      push({ id: `pivot:${e.id}`, kind: 'pivot', text: 'You marked this as a turning point. What changed here?', context: displayTitle(e), entryIDs: [e.id], save: { to: 'rationale', entryID: e.id } });
    }
  }

  // 2. Things that went through several versions.
  for (const t of threads(sorted)) {
    const last = t.entries[t.entries.length - 1];
    if (t.entries.length < 3 || !recent(last) || t.entries.every(isAutomatic)) continue;
    if (hasWhy(last) && t.entries.filter(hasWhy).length >= 2) continue;
    push(evolutionQuestion(t));
  }

  // 3. Dead ends: what they taught.
  for (const e of sorted) {
    if (!recent(e)) continue;
    const dead = e.verdict === 'deadEnd' || /dead end/i.test(e.title);
    if (dead && !hasWhy(e)) {
      push({ id: `dead:${e.id}`, kind: 'deadEnd', text: 'This one was a dead end. What did it rule out?', context: displayTitle(e), entryIDs: [e.id], save: { to: 'rationale', entryID: e.id } });
    }
  }

  // 4. Decisions with a reason but nothing they were weighed against.
  for (const e of sorted) {
    if (!recent(e)) continue;
    if ((e.kind === 'decision' || e.pivot) && hasWhy(e) && !e.alternatives.trim()) {
      push({ id: `alt:${e.id}`, kind: 'alternatives', text: 'What else was on the table before you chose this?', context: displayTitle(e), entryIDs: [e.id], save: { to: 'alternatives', entryID: e.id } });
    }
  }

  // 5. Quiet stretches between busy ones.
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1], b = sorted[i];
    const gap = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    // A note at the far end of a gap is the answer to it; asking again would never end.
    if (gap >= 3 * 86400_000 && recent(b) && b.kind !== 'note') {
      push({
        id: `gap:${a.id}:${b.id}`, kind: 'gap',
        text: `Nothing was captured between ${fmt(a.createdAt)} and ${fmt(b.createdAt)}. What happened in between?`,
        context: 'Before and after the gap', entryIDs: [a.id, b.id],
        save: { to: 'note', project: b.project, at: new Date(Date.parse(b.createdAt) - 60_000).toISOString(), title: `Between ${fmt(a.createdAt)} and ${fmt(b.createdAt)}` },
      });
    }
  }

  // 6. Captures made on purpose, kept without a word.
  const silent = sorted.filter(e => recent(e) && !isAutomatic(e) && !hasWhy(e) && e.kind !== 'text' && e.kind !== 'note' && (e.imageFile || e.link));
  for (const e of silent.slice(-6).reverse()) {
    push({ id: `why:${e.id}`, kind: 'why', text: 'You captured this on purpose. What made it worth keeping?', context: displayTitle(e), entryIDs: [e.id], save: { to: 'rationale', entryID: e.id } });
  }

  return out.slice(0, opts.limit ?? 12);
}

function evolutionQuestion(t: Thread): Question {
  const first = t.entries[0], last = t.entries[t.entries.length - 1];
  return {
    id: `evo:${first.id}:${last.id}`, kind: 'evolution',
    text: `“${t.title}” went through ${t.entries.length} versions. What moved it from the first to the last?`,
    context: `${fmt(first.createdAt)} → ${fmt(last.createdAt)}`,
    entryIDs: [first.id, last.id],
    save: hasWhy(last)
      ? { to: 'note', project: last.project, at: new Date(Date.parse(last.createdAt) + 60_000).toISOString(), title: `How ${t.title} evolved` }
      : { to: 'rationale', entryID: last.id },
  };
}

/** Turns an answer into the change to make. A note answer becomes a new entry. */
export function answer(q: Question, text: string): { patch?: { id: string; patch: Partial<Entry> }; add?: Entry } {
  const words = text.trim();
  if (!words) return {};
  if (q.save.to === 'note') {
    const e = newEntry('note', q.save.project, new Date(q.save.at));
    e.title = q.save.title; e.body = words; e.origin = 'manual';
    return { add: e };
  }
  return { patch: { id: q.save.entryID, patch: { [q.save.to]: words } } };
}
