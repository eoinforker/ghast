// Knowing which app is in front is what quiet mode and reminders stand on:
// Ghast only takes its own pictures, and only asks, while a design tool is
// the window being worked in. Each system tells it differently, and some
// don't tell at all. This file is the part that can be reasoned about
// without a computer: whether it can work here, and reading what the X11
// tools print. src/main/platform.ts does the asking.

import { detectURL } from './detect';

/** Why the app in front can't be known: a Wayland session, no X11 tool to ask with, or a desktop that doesn't say. */
export type FrontWhy = 'wayland' | 'tools' | 'desktop';
export interface FrontSupport { ok: boolean; why?: FrontWhy }

/**
 * Can Ghast know which app is in front on this computer? macOS and Windows always tell. On Linux only an X11
 * session does, and only through xprop or xdotool; on Wayland an app is deliberately not told.
 */
export function frontSupport(o: { platform: string; env: Record<string, string | undefined>; tools: { xprop: boolean; xdotool: boolean } }): FrontSupport {
  if (o.platform !== 'linux') return { ok: true };
  const session = (o.env.XDG_SESSION_TYPE ?? '').toLowerCase();
  if (session === 'wayland' || (session !== 'x11' && !!o.env.WAYLAND_DISPLAY) || !o.env.DISPLAY) return { ok: false, why: 'wayland' };
  if (!o.tools.xprop && !o.tools.xdotool) return { ok: false, why: 'tools' };
  return { ok: true };
}

/** What is true of each way of documenting when the app in front can't be known, in the words the interface uses. */
export function frontSays(why: FrontWhy | undefined): { title: string; text: string } | null {
  if (!why) return null;
  const rest = 'Capturing by hand, the screenshots already being taken, followed folders, git and Figma histories and the weekly look-back all work as they do anywhere.';
  if (why === 'wayland') return { title: 'Quiet and Remind can’t run on Wayland', text: `A Wayland desktop doesn’t tell an app which window is in front, so Ghast can’t know when a design tool is being worked in, and it won’t take pictures without knowing. ${rest} Signing in to an X11 session makes them available.` };
  if (why === 'tools') return { title: 'Quiet and Remind need xprop or xdotool', text: `On Linux Ghast asks which window is in front with xprop (in the x11-utils package) or xdotool, and neither is installed here. Install one and start Ghast again. ${rest}` };
  return { title: 'Quiet and Remind can’t run on this desktop', text: `This window manager doesn’t say which window is in front, so Ghast can’t know when a design tool is being worked in. ${rest}` };
}

/** The id in what `xprop -root _NET_ACTIVE_WINDOW` prints, or null when the desktop keeps none (or nothing is in front). */
export function activeWindowID(out: string): string | null {
  const m = /_NET_ACTIVE_WINDOW\([A-Z]+\)[^#=]*[#=]\s*(0x[0-9a-f]+|\d+)/i.exec(out);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? '0x' + n.toString(16) : null;
}

/** True when the desktop has no such property at all: it will never say which window is in front. */
export const noActiveWindow = (out: string) => !out.trim() || /no such atom|not found/i.test(out);

/** The quoted strings on a line of xprop's. A plain STRING property prints bytes above ASCII as octal (\342\200\223 for a dash): those are put back together as the text they were. */
const quoted = (line: string) => [...line.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(m => {
  const bytes: number[] = [];
  for (let i = 0, t = m[1]; i < t.length; i++) {
    const oct = t[i] === '\\' ? /^[0-7]{3}/.exec(t.slice(i + 1)) : null;
    if (oct) { bytes.push(parseInt(oct[0], 8)); i += 3; }
    else if (t[i] === '\\' && i + 1 < t.length) bytes.push(...utf8.encode(t[++i]));
    else { const cp = t.codePointAt(i)!; bytes.push(...utf8.encode(String.fromCodePoint(cp))); if (cp > 0xffff) i++; }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
});
const utf8 = new TextEncoder();
const NAMES: Record<string, string> = {
  'google-chrome': 'Google Chrome', 'chrome': 'Google Chrome', 'chromium': 'Chromium', 'chromium-browser': 'Chromium', 'firefox': 'Firefox', 'firefox-esr': 'Firefox', 'navigator': 'Firefox',
  'microsoft-edge': 'Microsoft Edge', 'brave-browser': 'Brave Browser', 'code': 'Visual Studio Code', 'figma-linux': 'Figma', 'org.inkscape.inkscape': 'Inkscape', 'gimp': 'GIMP',
};

/** A window's class as an app's name: "figma-linux" is Figma, "Google-chrome" is Google Chrome, anything else is itself. */
export function appFromClass(cls: string): string {
  const c = cls.trim();
  return NAMES[c.toLowerCase()] ?? c.replace(/[-_]+/g, ' ').replace(/^\w/, ch => ch.toUpperCase());
}

/** The app and title in what `xprop -id … WM_CLASS _NET_WM_NAME WM_NAME` prints. The class names the app; its second part is the proper one. */
export function parseXprop(out: string): { app?: string; title?: string } {
  let app: string | undefined, title: string | undefined, plain: string | undefined;
  for (const line of out.split('\n')) {
    if (/^WM_CLASS\(/.test(line)) { const q = quoted(line); const c = q[1] || q[0]; if (c) app = appFromClass(c); }
    else if (/^_NET_WM_NAME\(/.test(line)) title = quoted(line)[0];
    else if (/^WM_NAME\(/.test(line)) plain = quoted(line)[0];
  }
  return { app, title: title ?? plain };
}

/**
 * What a browser's address bar holds, as an address: only when it reads as one. A bar being typed in, a search,
 * or a page with no address gives null. Browsers leave "https://" off, so it is put back.
 */
export function barAddress(text: string | undefined | null): string | null {
  const t = (text ?? '').trim();
  if (!t || /^(about|chrome|edge|brave|file|view-source|devtools):/i.test(t)) return null;
  return detectURL(t);
}
