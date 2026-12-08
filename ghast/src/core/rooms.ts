// Rooms: collections that cut across projects. A project is where work
// happened; a room is what you keep for good: brand guidelines, type you
// return to, the context you hand an agent every time. A capture can sit
// in as many rooms as you like. Stored beside the theme boards.

import { sourceOf } from './story';
import { Entry, KIND_LABEL, RoomKind, ThemeBoard, ThemeGroup, byTime, displayTitle, isVideoFile } from './types';

export const ROOMS_KEY = '@rooms';
export type Room = ThemeGroup;

/** What a room can be for. The words under each are what the person is told; `roomContext` is what an agent is told. */
export const ROOM_KINDS: { id: RoomKind; name: string; says: string }[] = [
  { id: 'guidelines', name: 'Guidelines', says: 'Rules, in this order. An agent is told to follow them, and to say so before breaking one.' },
  { id: 'context', name: 'Standing context', says: 'What an agent should know every time. It is told to read this before building anything.' },
  { id: 'references', name: 'References', says: 'Things kept for the idea, mostly other people’s. An agent is told to borrow the idea and never copy.' },
  { id: 'collection', name: 'Collection', says: 'Just a set of blocks. An agent gets them plainly, with nothing asked of it.' },
];

export const STARTER_ROOMS: { title: string; note: string; kind: RoomKind }[] = [
  { title: 'Brand guidelines', note: 'The rules as they stand: type, colour, voice, and the decisions behind them.', kind: 'guidelines' },
  { title: 'Agent context', note: 'What an agent should always know before it builds for me.', kind: 'context' },
  { title: 'References', note: 'Things that aren’t mine that I keep coming back to.', kind: 'references' },
  { title: 'Things I’d do again', note: 'Moves that worked, from any project.', kind: 'collection' },
];

export const roomsOf = (themes: Record<string, ThemeBoard>): Room[] => themes[ROOMS_KEY]?.groups ?? [];
export const roomsWith = (rooms: Room[], id: string): Room[] => rooms.filter(r => r.ids.includes(id));

/** What a room is for: what was chosen, else what its name says (rooms made before kinds existed have only a name). */
export function kindOf(room: Pick<Room, 'title' | 'kind'>): RoomKind {
  if (room.kind && ROOM_KINDS.some(k => k.id === room.kind)) return room.kind;
  const t = room.title.toLowerCase();
  if (/guideline|brand|style ?guide|rules?\b/.test(t)) return 'guidelines';
  if (/context|agent|brief/.test(t)) return 'context';
  if (/reference|inspiration|moodboard|swipe/.test(t)) return 'references';
  return 'collection';
}

export function addRoom(rooms: Room[], title: string, note = '', kind?: RoomKind): { rooms: Room[]; room: Room } {
  const room: Room = { id: `r${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`, title: title.trim() || 'New room', note, ids: [], ...(kind ? { kind } : {}), at: new Date().toISOString() };
  return { rooms: [...rooms, room], room };
}
/** Puts a capture in a room, or takes it out. It stays wherever else it was. */
export function toggleInRoom(rooms: Room[], roomID: string, entryID: string): Room[] {
  return rooms.map(r => r.id !== roomID ? r : { ...r, ids: r.ids.includes(entryID) ? r.ids.filter(x => x !== entryID) : [...r.ids, entryID] });
}
/** A room's blocks in its own order: each one once, and only those still in the archive. */
export const roomEntries = (room: Room, entries: Entry[]): Entry[] => { const by = new Map(entries.map(e => [e.id, e])); return [...new Set(room.ids)].map(id => by.get(id)).filter((e): e is Entry => !!e); };

/** The block that stands for a room: the one chosen, while it is still in the room and has a picture; else the first picture. */
export function coverOf(room: Room, entries: Entry[]): Entry | null {
  const list = roomEntries(room, entries);
  return list.find(e => e.id === room.cover && e.imageFile) ?? list.find(e => e.imageFile) ?? null;
}
/** The pictures shown beside a room's card: the cover first, then the rest in the room's own order. */
export function roomFace(room: Room, entries: Entry[], most = 6): Entry[] {
  const cover = coverOf(room, entries), pics = roomEntries(room, entries).filter(e => e.imageFile && e.id !== cover?.id);
  return (cover ? [cover, ...pics] : pics).slice(0, most);
}

const oneLine = (s: string) => s.replace(/\s*\n+\s*/g, ' ').trim();
const OPENING: Record<RoomKind, (title: string, n: string) => string> = {
  guidelines: (t, n) => `Guidelines: "${t}" (from Ghast, ${n}).\nThese are standing rules, in the order I keep them. Follow them in anything you build for me, whatever the project. If something I ask for would break one, say so before you build it.`,
  context: (t, n) => `Standing context: "${t}" (from Ghast, ${n}).\nRead this before you build anything for me. It applies whatever the project, and it does not need repeating in each request.`,
  references: (t, n) => `References: "${t}" (from Ghast, ${n}).\nThings I keep coming back to. Most are not my work. Take the idea, not the thing: do not copy them, their text or their assets.`,
  collection: (t, n) => `A room from Ghast: "${t}" (${n}).\nBlocks I keep together, in my order.`,
};

/**
 * A room as an agent receives it. The opening says what kind of room it
 * is and what is asked of the agent; then the room's note, then every
 * block in the room's own order (the order is the designer's, and in a
 * set of guidelines it is the order of the rules). Reasons are only ever
 * the designer's; someone else's words are marked as theirs.
 */
export function roomContext(room: Room, entries: Entry[], pathOf: (file: string) => string | null): string {
  const list = roomEntries(room, entries), kind = kindOf(room);
  let out = OPENING[kind](room.title, `${list.length} block${list.length === 1 ? '' : 's'}`);
  out += ' Lines marked "Why" are my own reasons; "Ghast saw" lines are machine observations. Do not invent a reason that is not written here.\n';
  if (room.note?.trim()) out += `\nWhat this room is for: ${oneLine(room.note)}\n`;
  out += '\n';
  list.forEach((e, i) => {
    out += `${i + 1}. ${displayTitle(e)} (${KIND_LABEL[e.kind].toLowerCase()}, ${e.via ? `kept from @${e.via.handle}` : e.project})\n`;
    const file = e.imageFile ? pathOf(e.imageFile) : null;
    if (file) out += `   File: ${file}\n`;
    const film = e.mediaFile && isVideoFile(e.mediaFile) ? pathOf(e.mediaFile) : null;
    if (film) out += `   Recording: ${film}\n`;
    const src = sourceOf(e);
    if (src?.href) out += `   Source: ${src.href}\n`; else if (src?.path) out += `   Source: ${src.path}\n`;
    const body = oneLine(e.body).slice(0, 900);
    if (body && e.via) out += `   Their words: ${body}\n`;
    else if (body && e.kind === 'text') out += `   Text: "${body}"\n`;
    else if (body && (e.kind === 'note' || e.kind === 'decision')) out += `   ${e.kind === 'decision' ? 'Decided' : 'Note'}: ${body}\n`;
    if (e.rationale.trim()) out += `   Why: ${oneLine(e.rationale)}\n`;
    if (e.alternatives.trim()) out += `   Also considered: ${oneLine(e.alternatives)}\n`;
    if (e.ai?.seen) out += `   Ghast saw: ${oneLine(e.ai.seen)}\n`;
  });
  return out;
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/**
 * A room, or a project, as one page anyone can open: the blocks in a
 * grid with your reasons under them. No account, no server; it's a
 * folder you can put anywhere. `src` maps a capture's file to its place
 * beside the page.
 */
export function publishPage(title: string, note: string, entries: Entry[], src: (file: string) => string, by = ''): string {
  const list = [...entries].sort(byTime).reverse();
  const blocks = list.map(e => {
    const t = esc(displayTitle(e));
    const pic = e.imageFile ? `<img src="${esc(src(e.imageFile))}" alt="${t}" loading="lazy">`
      : `<div class="w"><span>${esc(KIND_LABEL[e.kind])}</span><p>${esc((e.body || e.prompt || e.label || e.link || e.title || '').slice(0, 400))}</p></div>`;
    // Only web links become links: this page is opened in a browser, and a block's link can come from someone else's room or an agent.
    const link = /^https?:\/\//i.test(e.link ?? '') ? `<a href="${esc(e.link)}" rel="noopener noreferrer">${esc(e.link.replace(/^https?:\/\//, '').slice(0, 40))}</a>` : '';
    return `<figure><div class="p">${pic}</div><figcaption><b>${t}</b>${e.rationale.trim() ? `<i>${esc(e.rationale.trim())}</i>` : ''}<small>${esc(e.project)} · ${new Date(e.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} ${link}</small></figcaption></figure>`;
  }).join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>
:root{color-scheme:light dark;--p:#fcfbf9;--i:#16171b;--l:rgba(22,23,27,.12)}@media(prefers-color-scheme:dark){:root{--p:#131418;--i:#f0efeb;--l:rgba(240,239,235,.14)}}
*{box-sizing:border-box}body{margin:0;background:var(--p);color:var(--i);font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
header{padding:56px 6vw 40px;max-width:1500px;margin:auto}h1{font-size:28px;letter-spacing:-.03em;margin:0 0 12px;font-weight:600}h1 span{opacity:.45;font-weight:400}
header p{max-width:60ch;margin:0 0 6px;font-size:15px}header small{opacity:.5}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:52px 36px;padding:0 6vw 120px;max-width:1500px;margin:auto}
figure{margin:0;min-width:0}.p{aspect-ratio:1;display:grid;place-items:center}.p img{max-width:100%;max-height:100%;object-fit:contain;box-shadow:0 0 0 1px var(--l)}
.w{width:100%;height:100%;border:1px solid var(--l);padding:16px;overflow:hidden;text-align:left}.w span{font:500 9px ui-monospace,monospace;text-transform:uppercase;letter-spacing:.07em;opacity:.5}.w p{margin:8px 0 0}
figcaption{display:grid;gap:4px;padding-top:12px;text-align:center}b{font-weight:500;font-size:13px}i{font:italic 16px/1.3 Georgia,"Times New Roman",serif}small{font-size:11px;opacity:.5}a{color:inherit}
footer{padding:0 6vw 40px;max-width:1500px;margin:auto;font-size:12px;opacity:.5}
</style></head><body>
<header><h1><span>${by ? esc(by) + ' / ' : ''}</span>${esc(title)}</h1>${note.trim() ? `<p>${esc(note.trim())}</p>` : ''}<small>${list.length} block${list.length === 1 ? '' : 's'}</small></header>
<main>
${blocks}
</main>
<footer>Kept with Ghast. The words in italics are the designer’s own.</footer>
</body></html>`;
}
