// Working out what a selection is, so one gesture can capture anything:
// position what you want, then shoot.

const FILE_ENDINGS = new Set(['js', 'ts', 'tsx', 'jsx', 'json', 'md', 'html', 'css', 'swift', 'py', 'txt', 'png', 'jpg', 'pdf', 'sh', 'rb', 'go', 'rs', 'yml', 'yaml', 'lock', 'toml', 'zip', 'mov', 'mp4']);

/** A single web address, the way an address bar or a selected link looks. */
export function detectURL(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 4000 || /\s/.test(trimmed)) return null;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    try { return new URL(trimmed).host ? trimmed : null; } catch { return null; }
  }
  if (lower.includes('@') || lower.startsWith('/') || lower.startsWith('.')) return null;
  let url: URL;
  try { url = new URL('https://' + trimmed); } catch { return null; }
  const host = url.hostname;
  const parts = host.split('.');
  if (parts.length < 2 || parts.some(p => !p)) return null;
  const tld = parts[parts.length - 1];
  if (tld.length < 2 || !/^[a-z]+$/i.test(tld)) return null;
  // "file.js" or "index.html" look like domains but aren't.
  if (!trimmed.includes('/') && FILE_ENDINGS.has(tld.toLowerCase())) return null;
  return 'https://' + trimmed;
}

export interface FigmaLink { fileKey: string; nodeID?: string; fileName?: string; kind: 'design' | 'proto' | 'board' | 'slides' | 'file'; url: string }

export function parseFigmaLink(text: string): FigmaLink | null {
  let url: URL;
  try { url = new URL(text.trim()); } catch { return null; }
  if (!/(^|\.)figma\.com$/.test(url.hostname)) return null;
  const m = url.pathname.match(/^\/(design|file|proto|board|slides)\/([A-Za-z0-9]+)(?:\/([^/]+))?/);
  if (!m) return null;
  const node = url.searchParams.get('node-id') ?? undefined;
  return {
    kind: m[1] as FigmaLink['kind'], fileKey: m[2],
    fileName: m[3] ? decodeURIComponent(m[3]).replace(/-/g, ' ') : undefined,
    nodeID: node?.replace(/-/g, ':'), url: url.toString(),
  };
}

export interface Clip {
  text?: string; html?: string;
  /** A picture on the clipboard (Figma's "Copy as PNG", a copied image). */
  hasImage?: boolean;
  /** Files copied in Finder or Explorer. */
  files?: string[];
}

export type Selection =
  | { type: 'figma'; link: FigmaLink; hasImage: boolean }
  | { type: 'link'; url: string }
  | { type: 'text'; text: string; html?: string }
  | { type: 'image' }
  | { type: 'files'; files: string[] }
  | { type: 'nothing' };

/**
 * What the designer had selected, from what a copy put on the clipboard.
 * `changed` is false when copying changed nothing: then nothing was
 * selected, whatever was already on the clipboard.
 */
export function classify(clip: Clip, changed: boolean): Selection {
  if (!changed) return { type: 'nothing' };
  if (clip.files?.length) return { type: 'files', files: clip.files };
  const text = (clip.text ?? '').trim();
  if (text) {
    const figma = parseFigmaLink(text);
    if (figma) return { type: 'figma', link: figma, hasImage: !!clip.hasImage };
    const url = detectURL(text);
    if (url) return { type: 'link', url };
    return { type: 'text', text: clip.text!.replace(/\s+$/, ''), html: clip.html };
  }
  if (clip.hasImage) return { type: 'image' };
  return { type: 'nothing' };
}

/** "Checkout – Figma" → "Checkout": a window title without the app's name. */
export function cleanWindowTitle(title: string, app?: string): string {
  let t = title.trim();
  const tails = [app, 'Figma', 'Google Chrome', 'Microsoft Edge', 'Mozilla Firefox', 'Safari', 'Arc', 'Brave', 'Visual Studio Code', 'Cursor'].filter(Boolean) as string[];
  for (const tail of tails) {
    const re = new RegExp(`\\s+[–—\\-|]\\s+${tail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    t = t.replace(re, '');
  }
  return t.trim();
}

/** Does this app count as somewhere design work happens? */
export function isWorkApp(app: string | undefined, list: string[]): boolean {
  if (!app) return false;
  const a = app.toLowerCase();
  return list.some(w => w.trim() && a.includes(w.trim().toLowerCase()));
}
