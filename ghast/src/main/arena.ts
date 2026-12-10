// Bringing an Are.na channel in, on a computer: core/arena.ts does the work;
// this gives it the network (Electron's, which follows the system's proxy)
// and the archive's folder. The token is passed through for one import and
// is never written anywhere.

import { app, nativeImage, net } from 'electron';
import * as fs from 'node:fs';
import { Archive } from '../core/store';
import { ArenaIO, ArenaProgress, ArenaSummary, importChannel } from '../core/arena';
import { Entry } from '../core/types';

const PICTURE_MAX = 40 * 1024 * 1024;
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

let running: AbortController | null = null;

export function arenaIO(archive: Archive): ArenaIO {
  return {
    get: (url, headers, signal) => net.fetch(url, { headers, signal, cache: 'no-store' } as any),
    async picture(url, at, signal) {
      const r = await net.fetch(url, { signal } as any);
      const type = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      const ext = EXT[type];
      if (!r.ok || !ext || Number(r.headers.get('content-length')) > PICTURE_MAX) return null;
      const bytes = Buffer.from(await r.arrayBuffer());
      if (!bytes.length || bytes.length > PICTURE_MAX) return null;
      const to = archive.newMediaPath(ext, at);
      fs.writeFileSync(to, bytes);
      let width: number | undefined, height: number | undefined;
      try { const s = nativeImage.createFromBuffer(bytes).getSize(); if (s.width) { width = s.width; height = s.height; } } catch { /* a kind it can't read */ }
      return { file: to.split(/[\\/]/).pop()!, width, height };
    },
    have: () => { const m = new Map<number, string>(); for (const e of archive.entries) if (typeof e.arena?.id === 'number') m.set(e.arena.id, e.project); return m; },
    names: () => archive.projects.map(p => p.name),
    project: name => { archive.project(name); archive.saveProjects(); },
    add: (entries: Entry[]) => { archive.restore(entries); },
  };
}

/**
 * One import at a time. Under test (GHAST_TEST), GHAST_ARENA_API points it at
 * a local stand-in for Are.na, and it doesn't pause between pages.
 */
export async function importArena(archive: Archive, channel: unknown, token: unknown, into: unknown, progress: (p: ArenaProgress) => void, testing: boolean, descriptionsAsWhy = true): Promise<ArenaSummary | { error: string }> {
  if (running) return { error: 'An import is already running.' };
  running = new AbortController();
  try {
    return await importChannel({
      channel: String(channel ?? ''), token: typeof token === 'string' ? token : '', into: typeof into === 'string' ? into : null,
      descriptionsAsWhy,
      signal: running.signal, onProgress: progress,
      userAgent: `Ghast/${app.getVersion()} (+https://github.com/eoinforker/ghast)`,
      ...(testing && process.env.GHAST_ARENA_API ? { base: process.env.GHAST_ARENA_API, pause: 0 } : {}),
    }, arenaIO(archive));
  } catch (e) {
    return { error: (e as Error)?.message || 'The import stopped.' };
  } finally { running = null; }
}

export function cancelArena() { running?.abort(); return true; }
