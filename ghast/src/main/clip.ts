import { NativeImage, clipboard, nativeImage } from 'electron';

/**
 * The clipboard, as Ghast uses it: look at what a copy put there, and
 * put back what was there before. Electron's clipboard is asynchronous
 * and item-based (modelled on the web's), so everything here is too.
 */
const { ClipboardItem } = require('electron') as typeof import('electron');
const raw = (format: string) => `electron application/osclipboard;format="${format}"`;

export interface Clip { text: string; html?: string; hasImage: boolean; files?: string[] }
export type Saved = Record<string, Blob | string>;

async function items(): Promise<Electron.ClipboardItem[]> {
  try { return await clipboard.read(); } catch { return []; }
}

async function blobOf(type: string): Promise<Blob | null> {
  for (const item of await items()) {
    if (!item.types.includes(type)) continue;
    try { const v = await item.getType(type); if (v instanceof Blob) return v; } catch { /* gone */ }
  }
  return null;
}

async function rawBytes(format: string): Promise<Buffer | null> {
  try {
    if (!(await clipboard.has(raw(format)))) return null;
    for (const item of await items()) {
      try { const v = await item.getType(raw(format)); if (v instanceof Blob) return Buffer.from(await v.arrayBuffer()); } catch { /* next */ }
    }
  } catch { /* not there */ }
  return null;
}

export const clearClipboard = () => { try { clipboard.clear(); } catch { /* nothing to clear */ } };
export const writeText = (text: string) => clipboard.writeText(text).catch(() => {});
export async function readText(): Promise<string> { try { return await clipboard.readText(); } catch { return ''; } }

export async function readImage(): Promise<NativeImage | null> {
  const blob = await blobOf('image/png');
  if (!blob) return null;
  const img = nativeImage.createFromBuffer(Buffer.from(await blob.arrayBuffer()));
  return img.isEmpty() ? null : img;
}

export async function writeImage(img: NativeImage): Promise<void> {
  try { await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(img.toPNG())], { type: 'image/png' }) })]); } catch { /* clipboard busy */ }
}

/** What a copy just put on the clipboard, in the shape `classify` reads. */
export async function readClip(): Promise<Clip> {
  const list = await items();
  const types = new Set(list.flatMap(i => i.types));
  const text = types.has('text/plain') ? await readText() : '';
  let html: string | undefined;
  if (types.has('text/html')) { const b = await blobOf('text/html'); html = b ? await b.text() : undefined; }
  const hasImage = [...types].some(t => t.startsWith('image/'));
  let files: string[] | undefined;
  if (process.platform === 'darwin') {
    const b = await rawBytes('public.file-url');
    const url = b?.toString('utf8').replace(/\0+$/, '');
    if (url) { try { files = [decodeURIComponent(new URL(url).pathname)]; } catch { /* not a url */ } }
  } else if (process.platform === 'win32') {
    const b = await rawBytes('FileNameW');
    const p = b?.toString('ucs2').replace(/\0+$/, '');
    if (p) files = [p];
  }
  return { text, html, hasImage, files };
}

/** Everything on the clipboard, held so it can go back after Ghast borrowed it. */
export async function snapshotClipboard(): Promise<Saved> {
  const saved: Saved = {};
  for (const item of await items()) {
    for (const type of item.types) {
      if (type in saved) continue;
      try { const v = await item.getType(type); if (v instanceof Blob) saved[type] = v; } catch { /* skip */ }
    }
  }
  return saved;
}

export async function restoreClipboard(saved: Saved): Promise<void> {
  try {
    if (Object.keys(saved).length) await clipboard.write([new ClipboardItem(saved)]);
    else clipboard.clear();
  } catch { clearClipboard(); }
}
