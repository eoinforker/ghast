// Cross-links between blocks: a note, decision or why may cite another block as [[Title]] or [[id]].
// Pure, so Focus, the Inspector and tests resolve mentions and backlinks the exact same way.

import { Entry, displayTitle } from './types';

const MENTION_RE = /\[\[([^\[\]\n]{1,120})\]\]/g;
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Every unique [[Reference]] written inside a piece of text, in order of appearance. */
export function extractMentions(text?: string | null): string[] {
  if (!text) return [];
  const seen = new Set<string>(), out: string[] = [];
  for (const m of text.matchAll(MENTION_RE)) {
    const label = m[1].trim();
    const key = norm(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

/** Resolves a [[label]] to a block in the archive: exact ID first, then exact title / displayTitle. */
export function resolveMention(label: string, entries: Entry[], excludeID?: string): Entry | null {
  const key = norm(label);
  if (!key) return null;
  const byId = entries.find(e => e.id !== excludeID && e.id.toLowerCase() === key);
  if (byId) return byId;
  return entries.find(e => e.id !== excludeID && (norm(e.title) === key || norm(displayTitle(e)) === key)) ?? null;
}

/** Toggles an explicit cross-link ID on a block's links array. */
export function toggleLink(links: string[] | undefined, targetId: string): string[] | undefined {
  const cur = Array.isArray(links) ? links.filter(Boolean) : [];
  const next = cur.includes(targetId) ? cur.filter(id => id !== targetId) : [...cur, targetId];
  return next.length ? next : undefined;
}

/** All blocks referenced by explicit entry.links or [[mentions]] inside this entry's body, rationale or alternatives. */
export function outgoingMentions(entry: Entry, all: Entry[]): Entry[] {
  const seen = new Set<string>(), out: Entry[] = [];
  const byId = new Map(all.map(e => [e.id, e]));
  for (const id of entry.links ?? []) {
    if (id === entry.id || seen.has(id)) continue;
    const hit = byId.get(id);
    if (hit) { seen.add(hit.id); out.push(hit); }
  }
  const text = [entry.body, entry.rationale, entry.alternatives].filter(Boolean).join('\n');
  for (const label of extractMentions(text)) {
    const hit = resolveMention(label, all, entry.id);
    if (hit && !seen.has(hit.id)) { seen.add(hit.id); out.push(hit); }
  }
  return out;
}

/** Every other block that explicitly links to this block or cites it via [[Title]] or [[id]]. */
export function findBacklinks(entry: Entry, all: Entry[]): Entry[] {
  const idKey = entry.id.toLowerCase();
  const titleKey = norm(entry.title);
  const dispKey = norm(displayTitle(entry));
  const out: Entry[] = [];
  for (const other of all) {
    if (other.id === entry.id) continue;
    if (Array.isArray(other.links) && other.links.includes(entry.id)) { out.push(other); continue; }
    const text = [other.body, other.rationale, other.alternatives].filter(Boolean).join('\n');
    const mentions = extractMentions(text);
    if (!mentions.length) continue;
    if (mentions.some(m => {
      const k = norm(m);
      return k === idKey || (titleKey && k === titleKey) || (dispKey && k === dispKey);
    })) out.push(other);
  }
  return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
