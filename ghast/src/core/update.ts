/**
 * Updates and ghast:// links: the rules, apart from Electron so they can
 * be tested. Nothing here touches the network or the app.
 */

/** off: never look. notify: look, and say where to get it. auto: fetch it, then offer a restart. */
export type UpdateMode = 'off' | 'notify' | 'auto';

export interface UpdateState {
  mode: UpdateMode;
  phase: 'idle' | 'checking' | 'available' | 'downloading' | 'ready';
  /** The newer version, once one is known. */
  version?: string;
}

export interface UpdateFacts {
  packaged: boolean;
  testing: boolean;
  /** What the release workflow stamped into the packaged package.json. Absent in anything built by hand. */
  stamp?: unknown;
  platform: string;
  /** Linux only: running from an AppImage, the one Linux package that can replace itself. */
  appImage?: boolean;
  /** The person's own switch in settings. Only an explicit false turns updates off. */
  setting?: boolean;
}

/**
 * Whether this copy of Ghast may look for updates, and how far it may go.
 * A copy run from source, under test, or built by hand never looks: only a
 * build the release workflow stamped does. The workflow stamps "auto" when
 * the build can replace itself (signed on Mac and Windows) and "notify"
 * when it can only point at the download.
 */
export function updateMode(f: UpdateFacts): UpdateMode {
  if (f.testing || !f.packaged || f.setting === false) return 'off';
  if (f.stamp !== 'auto' && f.stamp !== 'notify') return 'off';
  // A .deb belongs to the package manager; Ghast can't swap it out from under it.
  if (f.platform === 'linux' && !f.appImage) return 'notify';
  return f.stamp;
}

const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/** Is `b` a later version than `a`? Plain semver; a pre-release sorts before its release. */
export function newer(a: string, b: string): boolean {
  if (!VERSION.test(a) || !VERSION.test(b)) return false;
  const [am, ap] = split(a), [bm, bp] = split(b);
  for (let i = 0; i < 3; i++) if (am[i] !== bm[i]) return bm[i] > am[i];
  if (ap === bp) return false;
  if (!ap || !bp) return !bp; // 1.0.0 is later than 1.0.0-beta
  return bp.localeCompare(ap, undefined, { numeric: true }) > 0;
}
function split(v: string): [number[], string] {
  const dash = v.indexOf('-');
  const main = dash < 0 ? v : v.slice(0, dash);
  return [main.split('.').map(Number), dash < 0 ? '' : v.slice(dash + 1)];
}

/** The one row Ghast's menu shows about updates, or null when there is nothing to say. */
export function updateRow(s: UpdateState | null | undefined): { text: string; action: 'restart' | 'download'; button: string } | null {
  if (!s || s.mode === 'off' || !s.version) return null;
  if (s.phase === 'ready' && s.mode === 'auto') return { text: `Ghast ${s.version} is ready`, action: 'restart', button: 'Restart' };
  if (s.phase === 'available' && s.mode === 'notify') return { text: `Ghast ${s.version} is out`, action: 'download', button: 'Get it' };
  return null;
}

/** Where a ghast:// link leads: a person's public page or one of their rooms. */
export type Link = { at: 'person'; handle: string } | { at: 'room'; handle: string; slug: string };

// The service's own rules for a handle and a room's address.
const HANDLE = /^[a-z0-9][a-z0-9-]{1,29}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;

/**
 * Reads ghast://room/<handle>/<slug> and ghast://person/<handle>. A link
 * comes from outside (a web page, another app), so anything that is not
 * exactly one of those two shapes is dropped: no query, no extra parts.
 */
export function parseLink(raw: string): Link | null {
  if (typeof raw !== 'string' || raw.length > 200) return null;
  const m = /^ghast:\/\/(room|person)\/([^/?#]+)(?:\/([^/?#]+))?\/?$/i.exec(raw.trim());
  if (!m) return null;
  const kind = m[1].toLowerCase(), handle = m[2].replace(/^@/, '').toLowerCase(), slug = m[3]?.toLowerCase();
  if (!HANDLE.test(handle)) return null;
  if (kind === 'person') return slug === undefined ? { at: 'person', handle } : null;
  return slug !== undefined && SLUG.test(slug) ? { at: 'room', handle, slug } : null;
}

/** A link handed to Ghast by another app: its address, and the why that came with it. */
export interface SaveLink { url: string; why?: string }

/**
 * Reads ghast://save?url=<http(s) address>&why=<one line>. The browser
 * extension, a Shortcut or any other app can keep a link without opening
 * Ghast first. Only a web address is kept, so a link can never smuggle a
 * file: or javascript: scheme into the archive.
 */
export function parseSaveLink(raw: string): SaveLink | null {
  if (typeof raw !== 'string' || raw.length > 2000) return null;
  if (!/^ghast:\/\/save\?/i.test(raw.trim())) return null;
  let link: URL;
  try { link = new URL(raw.trim()); } catch { return null; }
  const url = (link.searchParams.get('url') ?? '').trim();
  if (!url || url.length > 1500) return null;
  let at: URL;
  try { at = new URL(url); } catch { return null; }
  if (at.protocol !== 'http:' && at.protocol !== 'https:') return null;
  const why = (link.searchParams.get('why') ?? '').trim().slice(0, 280);
  return why ? { url, why } : { url };
}

/** A link as the route the window understands, and back. */
export const linkRoute = (l: Link) => l.at === 'room' ? `room/${l.handle}/${l.slug}` : `person/${l.handle}`;
export const routeLink = (route: string): Link | null => /^(room|person)\//.test(route) ? parseLink(`ghast://${route}`) : null;
export const linkURL = (l: Link) => `ghast://${linkRoute(l)}`;

/** The first ghast:// link among the arguments a second launch was given (Windows and Linux hand links over this way). */
export function linkInArgs(argv: readonly string[]): Link | null {
  for (const a of argv) { const l = a.startsWith('ghast://') ? parseLink(a) : null; if (l) return l; }
  return null;
}
