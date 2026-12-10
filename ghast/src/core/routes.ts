// Where the web app is, as its address says it. Every place has an address under /app/, so the browser's Back and
// Forward walk the app, a reload opens where you were, and a place can be bookmarked or sent:
//
//   /app/library                    the library: Inbox first, then the projects
//   /app/library/everything         every reference, as a filter of the library
//   /app/search                     search, across everything (?q= holds the words)
//   /app/shared                     shared collections, people you follow, and teams
//   /app/shared/people              someone's page, or your own
//   /app/rooms/<room id>            one shared collection
//   /app/p/<project>                a project's references
//   /app/p/<project>/<view>         one of its views (board, standards, timeline, versions, decisions, dropped, missing;
//                                   any word, so a view added later needs no change here)
//   /app/i/<item id>                one item, wherever it lives
//   /app/settings                   settings
//
// The service answers each of these with the app's page (service/src/web.ts, appPlace).

export type Route =
  | { at: 'library'; lib: string }
  | { at: 'shared'; people?: boolean }
  | { at: 'search' }
  | { at: 'room'; room: string }
  | { at: 'project'; project: string; view: string }
  | { at: 'item'; id: string }
  | { at: 'settings' }
  | { at: 'none' };

export const APP_BASE = '/app/';

/** The library's views by their names in the app, and the words their addresses use. */
const LIB_SLUG: Record<string, string> = { projects: '', blocks: 'everything', lines: 'throughlines' };
const SLUG_LIB: Record<string, string> = Object.fromEntries(Object.entries(LIB_SLUG).filter(([, v]) => v).map(([k, v]) => [v, k]));

const enc = (s: string) => encodeURIComponent(s);
const dec = (s: string) => { try { return decodeURIComponent(s); } catch { return null; } };
const word = (s: string) => /^[a-z][a-z0-9-]{0,30}$/.test(s);

/** The address of a place. */
export function pathOf(r: Route): string {
  switch (r.at) {
    case 'library': { const s = r.lib in LIB_SLUG ? LIB_SLUG[r.lib] : r.lib; return `${APP_BASE}library${s ? '/' + enc(s) : ''}`; }
    case 'shared': return `${APP_BASE}shared${r.people ? '/people' : ''}`;
    case 'search': return `${APP_BASE}search`;
    case 'room': return `${APP_BASE}rooms/${enc(r.room)}`;
    case 'project': return `${APP_BASE}p/${enc(r.project)}${r.view && r.view !== 'blocks' ? '/' + enc(r.view) : ''}`;
    case 'item': return `${APP_BASE}i/${enc(r.id)}`;
    case 'settings': return `${APP_BASE}settings`;
    default: return APP_BASE;
  }
}

/** The place an address names, or { at: 'none' } for the app's own front door and anything it doesn't know. */
export function routeOf(pathname: string): Route {
  if (!pathname.startsWith(APP_BASE)) return { at: 'none' };
  const parts = pathname.slice(APP_BASE.length).split('/').filter(Boolean);
  const [head, a, b] = parts;
  // What were library views of their own: rooms and people are Shared now, and the views that went open the library.
  if (head === 'library' && (a === 'rooms' || a === 'people') && parts.length === 2) return { at: 'shared', ...(a === 'people' ? { people: true } : {}) };
  if (head === 'shared' && (!a || (a === 'people' && parts.length === 2))) return { at: 'shared', ...(a ? { people: true } : {}) };
  if (head === 'search' && parts.length === 1) return { at: 'search' };
  if (head === 'library') {
    if (!a) return { at: 'library', lib: 'projects' };
    const s = dec(a);
    return s && word(s) && parts.length === 2 ? { at: 'library', lib: SLUG_LIB[s] ?? s } : { at: 'none' };
  }
  if (head === 'rooms' && a && parts.length === 2) { const id = dec(a); return id ? { at: 'room', room: id } : { at: 'none' }; }
  if (head === 'p' && a && parts.length <= 3) {
    const project = dec(a), view = b ? dec(b) : 'blocks';
    return project && view && word(view) ? { at: 'project', project, view } : { at: 'none' };
  }
  if (head === 'i' && a && parts.length === 2) { const id = dec(a); return id ? { at: 'item', id } : { at: 'none' }; }
  if (head === 'settings' && parts.length === 1) return { at: 'settings' };
  return { at: 'none' };
}

/** Whether going from one address to the next should be a new step in the browser's history, or replace the one there. */
export function stepKind(from: string, to: string): 'same' | 'push' | 'replace' {
  if (from === to) return 'same';
  // The front door is only ever where the app starts: the first place shown takes its address.
  if (from === APP_BASE || from === APP_BASE.slice(0, -1)) return 'replace';
  // Walking from one item to the next (the arrow keys) is one stop, so Back goes to where the items were opened from.
  if (routeOf(from).at === 'item' && routeOf(to).at === 'item') return 'replace';
  return 'push';
}
