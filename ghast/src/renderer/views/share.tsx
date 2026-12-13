import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppState, call, ghast } from '../api';
import { Avatar } from '../avatar';
import { Icon, I, Mark } from '../parts';
import { Sheet } from './sheets';
import { ShareToTeam, useTeams } from './team';
import { can } from '../../core/teams';
import { Room } from '../../core/rooms';
import { buildStaticGarden } from '../../core/staticgarden';
import { Entry, isAutomatic, isImageFile } from '../../core/types';
import './share.css';

import { How, ShareWhat, shareConfirm, whoCanSee } from '../../core/share';
export type { How, ShareWhat };
export { whoCanSee };

const MAX_EMBED_IMAGES = 60;
const MAX_IMG_DIM = 1200;
const IMG_QUALITY = 0.82;
const HEX6 = /^#[0-9a-f]{6}$/i;

let webpSupported: boolean | null = null;
function supportsWebpEncode(): boolean {
  if (webpSupported !== null) return webpSupported;
  try {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    webpSupported = c.toDataURL('image/webp', IMG_QUALITY).startsWith('data:image/webp;base64,');
  } catch {
    webpSupported = false;
  }
  return webpSupported;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function colorDist(a: string, b: string): number {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return Math.hypot(ar - br, ag - bg, ab - bb);
}

/** Extract up to `max` visually distinct dominant hex colours from entries' `.colours`. */
export function extractDominantPalette(entries: Entry[], max = 6): string[] {
  const scores = new Map<string, number>();
  for (const e of entries) {
    if (e.neverShare || isAutomatic(e) || !e.colours?.length) continue;
    e.colours.forEach((raw, idx) => {
      const hex = String(raw ?? '').trim().toLowerCase();
      if (!HEX6.test(hex)) return;
      const weight = idx === 0 ? 3 : idx === 1 ? 2 : 1;
      scores.set(hex, (scores.get(hex) ?? 0) + weight);
    });
  }
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([hex]) => hex);
  const picked: string[] = [];
  for (const hex of ranked) {
    if (picked.every(p => colorDist(p, hex) >= 34)) {
      picked.push(hex);
      if (picked.length >= max) break;
    }
  }
  return picked;
}

async function decodeImageSource(bytes: Uint8Array): Promise<{ source: CanvasImageSource; width: number; height: number; release: () => void } | null> {
  const blob = new Blob([bytes as BlobPart]);
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob);
      return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
    } catch {
      // Fall back to HTMLImageElement below for formats createImageBitmap cannot decode directly.
    }
  }
  if (typeof Image === 'undefined') return null;
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

async function compressImageToDataUri(bytes: Uint8Array): Promise<string | null> {
  const decoded = await decodeImageSource(bytes);
  if (!decoded) return null;
  try {
    const { source, width, height } = decoded;
    if (width <= 0 || height <= 0) return null;
    const scale = Math.min(1, MAX_IMG_DIM / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (supportsWebpEncode()) {
      ctx.drawImage(source, 0, 0, w, h);
      const webp = canvas.toDataURL('image/webp', IMG_QUALITY);
      if (webp.startsWith('data:image/webp;base64,')) return webp;
    }
    ctx.fillStyle = '#fbfbf9';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
    const jpeg = canvas.toDataURL('image/jpeg', IMG_QUALITY);
    return jpeg.startsWith('data:image/jpeg;base64,') ? jpeg : null;
  } finally {
    decoded.release();
  }
}

/**
 * Builds and downloads a self-contained, zero-JavaScript visual HTML garden with up to 60
 * compressed images (<=1200px WebP/JPEG @ 0.82) and up to 6 dominant palette swatches.
 */
export async function exportStaticGarden({
  title,
  bio,
  handle,
  entries,
  rooms = [],
  filename,
  onProgress,
}: {
  title: string;
  bio?: string;
  handle?: string;
  entries: Entry[];
  rooms?: Room[];
  filename?: string;
  onProgress?: (done: number, total: number) => void;
}): Promise<{ imageCount: number; filename: string }> {
  const pool = entries.filter(e => !e.neverShare && !isAutomatic(e));
  const visualEntries = pool.filter(e => e.imageFile && isImageFile(e.imageFile)).slice(0, MAX_EMBED_IMAGES);
  const images: Record<string, string> = {};
  const total = visualEntries.length;
  let done = 0;
  onProgress?.(0, total);

  const CONCURRENCY = 4;
  for (let i = 0; i < visualEntries.length; i += CONCURRENCY) {
    const batch = visualEntries.slice(i, i + CONCURRENCY);
    await Promise.all(batch.map(async e => {
      try {
        const bytes = await call<Uint8Array | null>('readMedia', e.imageFile);
        if (bytes && bytes.byteLength > 0) {
          const uri = await compressImageToDataUri(bytes);
          if (uri) images[e.id] = uri;
        }
      } catch {
        // Skip unreadable files so the rest of the garden exports cleanly.
      } finally {
        done += 1;
        onProgress?.(done, total);
      }
    }));
  }

  const palette = extractDominantPalette(pool, 6);
  const html = buildStaticGarden({
    title,
    bio,
    handle,
    entries,
    rooms,
    images,
    palette,
  });

  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'ghast-garden';
  const downloadName = filename || `${slug}.html`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = downloadName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  return { imageCount: Object.keys(images).length, filename: downloadName };
}

const REACH: { how: How; icon: string; name: string; says: string }[] = [
  { how: 'private', icon: I.lock, name: 'Only you', says: 'Private to your account' },
  { how: 'link', icon: I.link, name: 'Anyone with the link', says: 'Unlisted page' },
  { how: 'public', icon: I.globe, name: 'Public', says: 'Anyone can find it on your profile & Explore' },
];

type ShareProgress = { phase: 'prepare' | 'files' | 'page'; done: number; total: number };

interface CollabInviteMeta {
  id: string;
  createdAt: string;
  expiresAt?: string | null;
  uses: number;
  maxUses?: number;
}
interface CollabPerson {
  handle: string;
  name: string;
  picture?: string;
  role: 'editor';
  joinedAt: string;
}
interface CollabInfo {
  roomId: string;
  slug: string;
  collabEnabled: boolean;
  invite: CollabInviteMeta | null;
  owner: { handle: string; name: string; picture?: string };
  collaborators: CollabPerson[];
}

/**
 * Calm one-link invite panel for collaborative collections:
 * one tap creates and copies `/join/gcol_...`, with in-place Copied feedback,
 * link rotation/revocation, and collaborator management.
 */
export function InviteSection({ state, roomSlug, ensurePublished, onOpenCollab, onChanged, toast, compact = false }: {
  state: AppState;
  roomSlug?: string;
  ensurePublished?: () => Promise<string | null>;
  onOpenCollab?: (roomId: string) => void;
  onChanged?: () => void;
  toast: (t: string) => void;
  compact?: boolean;
}) {
  const [slug, setSlug] = useState(roomSlug ?? '');
  const [info, setInfo] = useState<CollabInfo | null>(null);
  const [inviteLink, setInviteLink] = useState('');
  const [busy, setBusy] = useState<'copy' | 'rotate' | 'revoke' | 'remove' | null>(null);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);

  useEffect(() => {
    if (roomSlug && roomSlug !== slug) setSlug(roomSlug);
  }, [roomSlug]);

  const loadInfo = async (targetSlug: string) => {
    if (!targetSlug || !state.account) return;
    const r = await call<CollabInfo & { error?: string }>('collabCall', 'GET', `/api/rooms/${encodeURIComponent(targetSlug)}/collaborators`);
    if (r && !r.error) setInfo(r);
  };

  useEffect(() => {
    if (!slug || !state.account) { setInfo(null); return; }
    void loadInfo(slug);
  }, [slug, state.account?.handle]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(t);
  }, [copied]);

  const resolveSlug = async (): Promise<string | null> => {
    if (slug) return slug;
    if (!ensurePublished) return null;
    const published = await ensurePublished();
    if (published) setSlug(published);
    return published;
  };

  const issueAndCopy = async (rotate = false) => {
    if (busy) return;
    setErr('');
    if (!rotate && inviteLink) {
      await call('copy', inviteLink);
      setCopied(true);
      toast('Invite link copied');
      return;
    }
    setBusy(rotate ? 'rotate' : 'copy');
    try {
      const targetSlug = await resolveSlug();
      if (!targetSlug) {
        setErr('Could not publish collection for collaboration.');
        return;
      }
      const r = await call<{ ok?: boolean; link?: string; invite?: CollabInviteMeta; error?: string }>(
        'collabCall',
        'POST',
        `/api/rooms/${encodeURIComponent(targetSlug)}/invite`,
        { rotate },
      );
      if (!r || r.error || !r.link) {
        setErr(r?.error || 'Could not create invite link.');
        return;
      }
      setInviteLink(r.link);
      await call('copy', r.link);
      setCopied(true);
      toast(rotate ? 'New invite link copied' : 'Invite link copied');
      await loadInfo(targetSlug);
      onChanged?.();
    } catch (e) {
      setErr((e as Error)?.message || 'Could not create invite link.');
    } finally {
      setBusy(null);
    }
  };

  const revokeInvite = async () => {
    if (busy || !slug) return;
    setErr('');
    setBusy('revoke');
    try {
      const r = await call<{ ok?: boolean; error?: string }>('collabCall', 'DELETE', `/api/rooms/${encodeURIComponent(slug)}/invite`);
      if (r?.error) {
        setErr(r.error);
        return;
      }
      setInviteLink('');
      setCopied(false);
      toast('Invite link revoked');
      await loadInfo(slug);
      onChanged?.();
    } finally {
      setBusy(null);
    }
  };

  const removeCollaborator = async (handle: string) => {
    if (busy || !slug) return;
    setErr('');
    setRemoving(handle);
    setBusy('remove');
    try {
      const r = await call<{ ok?: boolean; error?: string }>(
        'collabCall',
        'DELETE',
        `/api/rooms/${encodeURIComponent(slug)}/collaborators/${encodeURIComponent(handle)}`,
      );
      if (r?.error) {
        setErr(r.error);
        return;
      }
      setInfo(prev => prev ? { ...prev, collaborators: prev.collaborators.filter(c => c.handle !== handle) } : prev);
      toast(`Removed @${handle}`);
      onChanged?.();
    } finally {
      setRemoving(null);
      setBusy(null);
    }
  };

  const collaborators = info?.collaborators ?? [];
  const hasLiveInvite = Boolean(inviteLink || info?.invite);
  const bareInvite = inviteLink ? inviteLink.replace(/^https?:\/\//, '') : '';
  const usesText = info?.invite?.uses ? `${info.invite.uses} ${info.invite.uses === 1 ? 'join' : 'joins'}` : '';

  return (
    <section className={`sh-sec sh-collab${compact ? ' compact' : ''}`} aria-labelledby="sh-collab-h">
      <div className="sh-collab-head">
        <div className="sh-collab-title">
          <h4 id="sh-collab-h">Invite to collect</h4>
          <p className="sh-note">Anyone with the invite link can add items and arrange the board.</p>
        </div>
        {info?.roomId && onOpenCollab && (hasLiveInvite || collaborators.length > 0) && (
          <button type="button" className="btn quiet sh-collab-open" onClick={() => onOpenCollab(info.roomId)}>
            Open live view
          </button>
        )}
      </div>

      {inviteLink ? (
        <div className="sh-collab-box">
          <div className="sh-link">
            <span className="sh-url" title={inviteLink}>{bareInvite}</span>
            <div className="sh-link-acts">
              <button type="button" className={`btn${copied ? ' sh-copied' : ''}`} disabled={busy !== null} onClick={() => void issueAndCopy(false)}>
                <Icon d={copied ? I.check : I.copy} size={13} />
                {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
          </div>
          <div className="sh-collab-sub">
            <span className="sh-note">{usesText ? `Link active · ${usesText}` : 'Link active · Editor access'}</span>
            <div className="sh-collab-sub-acts">
              <button type="button" className="btn quiet" disabled={busy !== null} onClick={() => void issueAndCopy(true)}>
                {busy === 'rotate' ? 'Rotating…' : 'Rotate link'}
              </button>
              <button type="button" className="btn quiet danger" disabled={busy !== null} onClick={() => void revokeInvite()}>
                {busy === 'revoke' ? 'Revoking…' : 'Revoke'}
              </button>
            </div>
          </div>
        </div>
      ) : hasLiveInvite ? (
        <div className="sh-collab-box">
          <div className="sh-collab-active">
            <div className="sh-collab-active-copy">
              <b>Invite link active</b>
              <span>{usesText ? `${usesText} so far` : 'Ready for collaborators'}</span>
            </div>
            <div className="sh-link-acts">
              <button type="button" className={`btn${copied ? ' sh-copied' : ''}`} disabled={busy !== null} onClick={() => void issueAndCopy(true)}>
                <Icon d={copied ? I.check : I.link} size={13} />
                {busy === 'rotate' ? 'Creating…' : copied ? 'Copied' : 'Copy new link'}
              </button>
              <button type="button" className="btn quiet danger" disabled={busy !== null} onClick={() => void revokeInvite()}>
                Revoke
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="sh-collab-cta-row">
          <button type="button" className="btn sh-collab-btn" disabled={busy !== null} onClick={() => void issueAndCopy(false)}>
            <Icon d={copied ? I.check : I.people} size={14} />
            {busy === 'copy' ? 'Creating link…' : copied ? 'Copied' : 'Create & copy invite link'}
          </button>
          {!slug && <span className="sh-note">Publishes unlisted by link automatically.</span>}
        </div>
      )}

      {err && <p className="sh-error" role="alert">{err}</p>}

      {collaborators.length > 0 && (
        <div className="sh-members" aria-label="Collaborators">
          <span className="sh-members-label">
            Collaborators · {collaborators.length}
          </span>
          <ul className="sh-members-list">
            {collaborators.map(c => (
              <li key={c.handle} className="sh-member">
                <Avatar handle={c.handle} name={c.name} picture={c.picture} size={26} />
                <span className="sh-member-copy">
                  <b>{c.name || `@${c.handle}`}</b>
                  <span>@{c.handle}</span>
                </span>
                <span className="sh-member-role">Editor</span>
                <button
                  type="button"
                  className="btn quiet sh-member-rm"
                  disabled={removing === c.handle || busy !== null}
                  onClick={() => void removeCollaborator(c.handle)}
                >
                  {removing === c.handle ? 'Removing…' : 'Remove'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/**
 * The one sharing sheet, for a collection or shared collection: status pill, visibility radios,
 * link controls, one-link collaborative invite, optional team sharing, and standalone HTML export.
 */
export function ShareSheet({ state, what, title, bio, entries, how, url, busy, setHow, count, team, extra, blocked, roomSlug, ensurePublished, onOpenCollab, onAccount, onClose, toast }: {
  state: AppState; what: ShareWhat; title: string;
  /** Optional description included in standalone HTML export. */
  bio?: string;
  /** Entries in this collection or room for one-click standalone HTML export. */
  entries?: Entry[];
  /** Where its page stands now, and its address once it has one. */
  how: How; url?: string; busy?: boolean;
  /** Changes who can open it, once confirmed in the sheet; returns an error message if it fails. */
  setHow: (how: How) => Promise<string | void | null | undefined> | void;
  /** How many items go on its page, shown in the confirmation bar. */
  count?: number;
  /** Sharing it with a team, when supported. */
  team?: { what: 'project' | 'room'; refName: string };
  /** @deprecated No longer rendered. */
  agents?: React.ReactNode;
  /** Optional controls tied to the published page. */
  extra?: React.ReactNode;
  /** Reason publishing is unavailable (e.g. local-only or empty). */
  blocked?: string;
  /** Published room slug for Invite to collect. */
  roomSlug?: string;
  /** Publishes the collection as unlisted link-only if needed and returns its slug. */
  ensurePublished?: () => Promise<string | null>;
  /** Opens the live collaborative collection view (`/app/collab/:id`). */
  onOpenCollab?: (roomId: string) => void;
  onAccount: () => void; onClose: () => void; toast: (t: string) => void;
}) {
  const [teams, setTeams] = useState<string[]>([]);
  const mayShare = (useTeams(state) ?? []).some(t => can(t.role, 'share'));
  const [asking, setAsking] = useState<How | null>(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [prog, setProg] = useState<ShareProgress | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportProg, setExportProg] = useState<{ done: number; total: number } | null>(null);
  useEffect(() => ghast.on('share:progress', (p: ShareProgress) => setProg(p)), []);
  const busyNow = busy || sending;
  const go = async (h: How) => {
    setAsking(null); setError(''); setProg(null); setSending(true);
    try { const r = await setHow(h); if (typeof r === 'string' && r) setError(r); }
    catch (e) { setError((e as Error)?.message || 'Could not update sharing. Try again.'); }
    finally { setSending(false); setProg(null); }
  };
  const pick = (h: How) => {
    if (busyNow) return;
    if (h === how) return setAsking(null);
    if (h !== 'private' && !state.account) { onClose(); return onAccount(); }
    setError(''); setAsking(h);
  };
  const exportEntries = entries ?? [];
  const exportableCount = exportEntries.filter(e => !e.neverShare && !isAutomatic(e)).length;
  const downloadHtml = async () => {
    if (exporting || !exportableCount) return;
    setExporting(true);
    setExportProg(null);
    try {
      await exportStaticGarden({
        title,
        bio,
        handle: state.account?.handle,
        entries: exportEntries,
        rooms: [],
        onProgress: (done, total) => setExportProg(total > 0 ? { done, total } : null),
      });
      toast('Standalone HTML garden downloaded');
    } catch {
      toast('Could not export HTML garden');
    } finally {
      setExporting(false);
      setExportProg(null);
    }
  };
  const ask = asking ? shareConfirm(what, asking, how, count) : null;
  const bare = url?.replace(/^https?:\/\//, '');
  const pct = prog && prog.total > 0 ? Math.min(100, Math.round((prog.done / prog.total) * 100)) : 0;
  const progLabel = !prog ? 'Preparing page…'
    : prog.phase === 'prepare' ? `Preparing ${prog.total || count || ''} items…`
    : prog.phase === 'files' ? `Uploading media (${prog.done}/${prog.total})`
    : 'Publishing page…';

  return <>
    {createPortal(
      <Sheet title={`Share ${title}`} onClose={onClose}>
        <div className="sh">
          <p className="sh-who" role="status">{how === 'private' && !teams.length ? <Mark size={16} mood="shy" /> : <Icon d={how === 'public' ? I.globe : how === 'link' ? I.link : I.people} size={14} />}{whoCanSee(what, how, teams)}</p>

          <section className="sh-sec" aria-label="Visibility">
            {blocked ? <p className="sh-note">{blocked}</p> : <div className="sh-reach" role="radiogroup" aria-label="Visibility">
              {REACH.map(r => (
                <button key={r.how} role="radio" aria-checked={(asking ?? how) === r.how} className={`sh-opt${(asking ?? how) === r.how ? ' on' : ''}`} disabled={busyNow} onClick={() => pick(r.how)}>
                  <span className="sh-ic"><Icon d={r.icon} size={14} /></span><span className="sh-t"><b>{r.name}</b><em>{r.says}</em></span><i className="sh-dot" aria-hidden />
                </button>
              ))}
            </div>}
            {ask && <div className="sh-ask" role="group" aria-label={ask.label}>
              <p className="sh-q">{ask.label}</p>
              <div className="row"><button className="btn primary sh-go" data-autofocus onClick={() => go(asking!)}>{ask.go}</button><button className="btn quiet" onClick={() => setAsking(null)}>Cancel</button></div>
            </div>}
            {busyNow && (
              <div className="sh-prog" role="status" aria-live="polite">
                <div className="sh-prog-row"><span>{progLabel}</span>{prog?.phase === 'files' && prog.total > 0 && <em>{pct}%</em>}</div>
                {prog?.phase === 'files' && prog.total > 0 && <div className="sh-bar"><i style={{ width: `${pct}%` }} /></div>}
              </div>
            )}
            {error && !busyNow && <p className="sh-error" role="alert">{error}</p>}
            {url && !busyNow && !ask && <div className="sh-link"><span className="sh-url" title={url}>{bare}</span>
              <div className="sh-link-acts">
                <button className="btn" onClick={() => { call('copy', url); toast('Link copied'); }}><Icon d={I.copy} size={13} />Copy link</button>
                <button className="btn quiet" onClick={() => call('openExternal', url)}>Open</button>
                <button className="btn quiet sh-update" title="Push recent changes" onClick={() => go(how)}>Update</button>
              </div>
            </div>}
            {!state.account && !blocked && <p className="sh-note"><button className="sh-inline" onClick={() => { onClose(); onAccount(); }}>Sign in</button> to publish a shareable page.</p>}
            {extra}
          </section>

          {state.account && !blocked && (roomSlug || ensurePublished) && (
            <InviteSection
              state={state}
              roomSlug={roomSlug}
              ensurePublished={ensurePublished}
              onOpenCollab={onOpenCollab ? id => { onClose(); onOpenCollab(id); } : undefined}
              toast={toast}
            />
          )}

          {team && state.account && mayShare && <section className="sh-sec" aria-labelledby="sh-teams">
            <h4 id="sh-teams">Teams</h4>
            <ShareToTeam bare state={state} what={team.what} refName={team.refName} title={title} toast={toast} onShared={setTeams} />
            <p className="sh-note">Shared privately from your copy.</p>
          </section>}

          {entries !== undefined && (
            <section className="sh-sec sh-archive" aria-labelledby="sh-archive-h">
              <h4 id="sh-archive-h">Own your archive</h4>
              <div className="sh-export">
                <div className="sh-export-copy">
                  <b>Download standalone HTML</b>
                  <span>Self-contained offline gallery, zero JavaScript.</span>
                </div>
                <button type="button" className="btn sh-export-btn" disabled={exporting || !exportableCount} onClick={downloadHtml}>
                  <Icon d={I.download} size={13} />
                  {exporting
                    ? (exportProg && exportProg.total > 0 ? `Packing ${exportProg.done}/${exportProg.total}` : 'Exporting…')
                    : 'Export .html'}
                </button>
              </div>
            </section>
          )}
        </div>
      </Sheet>, document.querySelector('.app') ?? document.body)}
  </>;
}
