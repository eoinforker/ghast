import { useEffect, useState } from 'react';
import type { Entry, ProjectMeta, Settings, ThemeBoard } from '../core/types';
import type { UpdateState } from '../core/update';
import { byName } from '../core/types';

export interface AppState {
  entries: Entry[]; projects: ProjectMeta[]; themes: Record<string, ThemeBoard>; settings: Settings;
  platform: string; gesture: string; doubleTap: boolean; shortcut: string; version: string;
  archivePath: string; screenAccess: boolean; accessibility: boolean;
  /** True while the window fills the screen: a Mac then has no traffic lights to keep clear of. */
  fullscreen?: boolean;
  account: { url: string; handle: string; name: string } | null; serviceURL: string;
  /** The service ended this computer's session; nobody here signed out. */
  sessionEnded?: boolean;
  /** Whether Ghast can know which app is in front on this computer. Quiet mode and reminders stand on it; where it can't, the reason. */
  front?: import('../core/front').FrontSupport;
  /** How a key is kept in settings.json: sealed by the system's keychain, or as typed where there is none (a Linux desktop with no keyring). */
  keeping?: 'keychain' | 'none';
  /** The private copy in the account: off, or how it stands. */
  sync?: import('../core/syncstatus').SyncStatus;
  /** Absent or mode "off" in any copy that doesn't update itself. */
  update?: UpdateState;
}

interface Bridge {
  call<T = any>(method: string, ...args: unknown[]): Promise<T>;
  on(channel: string, fn: (...args: any[]) => void): () => void;
  pathOf(file: File): string;
  dragOut(file: string): void;
  /** Only in a browser (src/web): where pictures come from there, and where the website with the download is. */
  web?: { media(file: string): string; phone?: boolean; picture(hash: string): string; site(): string; teamPicture?(team: string, hash: string): string };
}

export const ghast: Bridge = (window as any).ghast;
export const call = ghast.call;
/** True when this window is a browser tab, with the account behind it and no computer to capture from. */
export const onWeb = !!ghast?.web;
/** True inside the Android app (android/), where the add button also offers the camera and the photos. */
export const onPhone = !!ghast?.web?.phone;

import { isThumbable, thumbBucket } from '../core/thumbs';

/** One of the archive's own files, by name. */
export const media = (file?: string | null) => !file ? '' : ghast.web ? ghast.web.media(file) : `ghast-media://m/${encodeURIComponent(file)}`;
/** A DPR-aware cached thumbnail width bucket for grid cards on desktop; falls back to full media on web or GIF/SVG. */
export const thumb = (file?: string | null, cssWidth = 280) => {
  if (!file) return '';
  if (ghast.web || !isThumbable(file)) return media(file);
  const w = thumbBucket(cssWidth, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  return `ghast-media://m/${encodeURIComponent(file)}?w=${w}`;
};
/** A picture from someone's public room, by its hash. */
export const picture = (hash: string) => ghast.web ? ghast.web.picture(hash) : `ghast-media://r/${hash}`;
/** A picture in a team's space, fetched with the account's session: never a public address. */
export const teamPicture = (team: string, hash: string) => !/^[a-f0-9]{24}$/.test(team) || !/^[a-f0-9]{64}$/.test(hash) ? '' : ghast.web ? ghast.web.teamPicture?.(team, hash) ?? '' : `ghast-media://t/${team}/${hash}`;
/** The page Ghast for a computer is downloaded from, or '' where this service doesn't know of one. */
export const downloadPage = () => { const site = ghast.web?.site() ?? ''; return site ? `${site}/download/` : ''; };

export function useAppState(): AppState | null {
  const [state, setState] = useState<AppState | null>(null);
  useEffect(() => {
    // Boards are looked up by project name; a project called "constructor" must find nothing, not Object's own.
    const take = (s: AppState) => setState(s && { ...s, themes: byName(s.themes) });
    call<AppState>('state').then(take);
    return ghast.on('state', take);
  }, []);
  return state;
}

export const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const fmtLong = (d: Date) => d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

export function ago(iso: string): string {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 14) return `${Math.round(s / 86400)} days ago`;
  if (s < 86400 * 70) return `${Math.round(s / 604800)} weeks ago`;
  return `${Math.round(s / 2592000)} months ago`;
}
