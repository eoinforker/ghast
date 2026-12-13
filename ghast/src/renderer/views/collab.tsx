import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Canvas, shareableCanvas } from '../../core/board';
import { Entry, ThemeBoard, isVideoFile } from '../../core/types';
import { AppState, ago, call, onWeb, picture } from '../api';
import { Avatar } from '../avatar';
import { useLayer, useScrim, useSheetDrag } from '../dialog';
import { Empty, Icon, I, Mark, Skeleton } from '../parts';
import { Board } from './board';
import { ProvenanceRail } from './provenance';
import { InviteSection } from './share';
import { Sheet } from './sheets';
import './collab.css';

export interface CollabMember {
  handle: string;
  name: string;
  picture?: string;
  role: 'owner' | 'editor';
  joinedAt?: string;
}

export interface CollabBlock {
  id: string;
  title: string;
  why: string;
  kind: string;
  body: string;
  link: string;
  project?: string;
  madeAt: string;
  file: string;
  w?: number;
  h?: number;
  via?: { handle: string; slug: string; id: string };
  addedBy?: string;
  addedAt?: string;
  /** Client-only optimistic preview URL while uploading. */
  previewUrl?: string;
  pending?: boolean;
}

export interface CollabRoom {
  id: string;
  handle: string;
  name: string;
  slug: string;
  title: string;
  note: string;
  visibility: 'public' | 'link';
  what?: string;
  updatedAt: string;
  count: number;
  covers: string[];
  role: 'owner' | 'editor';
  collabEnabled: boolean;
  invite: { id: string; createdAt: string; uses: number; expiresAt?: string | null; maxUses?: number } | null;
  owner: { handle: string; name: string; picture?: string };
  collaborators: CollabMember[];
  blocks: CollabBlock[];
  board?: Canvas | null;
}

export interface CollabRoomSummary {
  id: string;
  handle: string;
  name: string;
  slug: string;
  title: string;
  note: string;
  visibility: string;
  updatedAt: string;
  count: number;
  covers: string[];
  role: 'owner' | 'editor';
  collaborators: CollabMember[];
  hasBoard: boolean;
}

interface JoinPreview {
  valid: boolean;
  already: boolean;
  isOwner: boolean;
  room: {
    id: string;
    handle: string;
    name: string;
    slug: string;
    title: string;
    note: string;
    count: number;
    covers: string[];
    collaboratorCount: number;
    ownerPicture?: string;
  };
}

const COLLAB_TOKEN_RE = /^(gcol_[\w-]{8,80})$/;
const SHA256_RE = /^[a-f0-9]{64}$/i;

/** Extracts a `gcol_...` collaborative invite token from `?join=...` or `#collab=...` / `#join=...`. */
export function collabInviteToken(search = '', hash = ''): string | null {
  try {
    const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    const fromQuery = (q.get('join') ?? q.get('collab') ?? '').trim();
    if (COLLAB_TOKEN_RE.test(fromQuery)) return fromQuery;
  } catch { /* ignore */ }
  const h = hash.replace(/^#/, '').trim();
  const m = /^(?:collab|join)=(gcol_[\w-]{8,80})(?:&|$)/.exec(h);
  return m ? m[1] : null;
}

function resolveFileSrc(hashOrUrl: string): string {
  if (!hashOrUrl) return '';
  if (hashOrUrl.startsWith('blob:') || hashOrUrl.startsWith('data:') || /^https?:\/\//i.test(hashOrUrl) || hashOrUrl.startsWith('/')) {
    return hashOrUrl;
  }
  return SHA256_RE.test(hashOrUrl) ? picture(hashOrUrl) : hashOrUrl;
}

function isVideoBlock(b: CollabBlock): boolean {
  return b.kind === 'recording' || b.kind === 'video' || isVideoFile(b.file);
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

function AvatarStack({ people, size = 22 }: { people: { handle: string; name?: string; picture?: string }[]; size?: number }) {
  const unique = people.filter((p, idx, arr) => p.handle && arr.findIndex(x => x.handle === p.handle) === idx);
  const shown = unique.slice(0, 4);
  const extra = unique.length - shown.length;
  return (
    <span className="collab-avatars" aria-hidden="true">
      {shown.map(p => (
        <Avatar key={p.handle} handle={p.handle} name={p.name || p.handle} picture={p.picture} size={size} />
      ))}
      {extra > 0 && <span className="collab-avatars-more">+{extra}</span>}
    </span>
  );
}

function TriptychCovers({ covers, title, className = '' }: { covers: string[]; title: string; className?: string }) {
  const list = covers.filter(Boolean).slice(0, 3);
  const cls = `collab-card-art${list.length === 1 ? ' n1' : list.length === 2 ? ' n2' : ''}${className ? ` ${className}` : ''}`;
  if (!list.length) {
    return (
      <span className={`${cls} n1`}>
        <span className="collab-slice collab-slice-empty">
          <Icon d={I.people} size={22} />
        </span>
      </span>
    );
  }
  return (
    <span className={cls}>
      {list.map((h, idx) => (
        <span key={`${h}-${idx}`} className="collab-slice">
          <img src={resolveFileSrc(h)} alt={idx === 0 ? title : ''} loading="lazy" decoding="async" />
        </span>
      ))}
    </span>
  );
}

/**
 * Quiet "Shared with you" shelf inside Library -> Collections whenever the user has
 * joined collaborative collections (or owns active multiplayer collections).
 */
export function SharedWithYouShelf({ state, onOpenCollab }: {
  state: AppState;
  onOpenCollab?: (id: string) => void;
}) {
  const [rooms, setRooms] = useState<CollabRoomSummary[]>([]);
  const handle = state.account?.handle ?? '';

  useEffect(() => {
    if (!handle || !onOpenCollab) { setRooms([]); return; }
    let live = true;
    call<{ rooms?: CollabRoomSummary[]; error?: string }>('collabCall', 'GET', '/api/collab').then(r => {
      if (!live || !r || r.error || !Array.isArray(r.rooms)) return;
      setRooms(r.rooms);
    }).catch(() => {});
    return () => { live = false; };
  }, [handle, Boolean(onOpenCollab)]);

  if (!handle || !onOpenCollab || !rooms.length) return null;

  return (
    <section className="collab-shelf" aria-label="Shared with you">
      <div className="collab-shelf-head">
        <h3 className="collab-shelf-title">Shared with you</h3>
        <span className="collab-shelf-count">{plural(rooms.length, 'collection')}</span>
      </div>
      <div className="collab-shelf-grid">
        {rooms.map(r => {
          const allPeople = [
            { handle: r.handle, name: r.name },
            ...(r.collaborators ?? []).filter(c => c.handle !== r.handle),
          ];
          const totalPeople = Math.max(1, allPeople.length);
          return (
            <button
              key={r.id}
              type="button"
              className="collab-card"
              onClick={() => onOpenCollab(r.id)}
            >
              <TriptychCovers covers={r.covers ?? []} title={r.title} />
              <span className="collab-card-body">
                <span className="collab-card-top">
                  <b>{r.title}</b>
                  <span className="collab-card-items">{plural(r.count, 'item')}</span>
                </span>
                <span className="collab-card-meta">
                  <AvatarStack people={allPeople} size={20} />
                  <span className="collab-card-who">
                    {plural(totalPeople, 'person', 'people')}
                    {r.role === 'editor' ? ` · by @${r.handle}` : ''}
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Clean confirmation sheet when opening an in-app `?join=gcol_...` or `#collab=gcol_...` invite link.
 */
export function CollabJoinSheet({ token, state, onClose, onJoined, onAccount, toast }: {
  token: string;
  state: AppState;
  onClose: () => void;
  onJoined: (roomId: string) => void;
  onAccount: () => void;
  toast: (t: string) => void;
}) {
  const [preview, setPreview] = useState<JoinPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    call<JoinPreview & { error?: string }>('collabCall', 'GET', `/api/join/${encodeURIComponent(token)}`).then(r => {
      if (!live) return;
      if (!r || r.error || !r.valid || !r.room) {
        setError(r?.error || 'This invite link is no longer active.');
        setPreview(null);
      } else {
        setPreview(r);
      }
      setLoading(false);
    }).catch(() => {
      if (!live) return;
      setError('This invite link is no longer active.');
      setLoading(false);
    });
    return () => { live = false; };
  }, [token]);

  const accept = async () => {
    if (!preview?.room || joining) return;
    if (!state.account) {
      onClose();
      onAccount();
      return;
    }
    if (preview.already || preview.isOwner) {
      onJoined(preview.room.id);
      return;
    }
    setJoining(true);
    setError('');
    try {
      const r = await call<{ ok?: boolean; room?: { id: string; title: string }; error?: string }>(
        'collabCall',
        'POST',
        `/api/join/${encodeURIComponent(token)}`,
        {},
      );
      if (!r || r.error || !r.room?.id) {
        setError(r?.error || 'Could not join this collection.');
        return;
      }
      toast(`Joined ${r.room.title || preview.room.title}`);
      onJoined(r.room.id);
    } finally {
      setJoining(false);
    }
  };

  return (
    <Sheet title="Join collection" onClose={onClose}>
      <div className="cjoin">
        {loading ? (
          <Skeleton kind="covers" n={1} label="Loading invitation" />
        ) : preview?.room ? (
          <>
            <TriptychCovers covers={preview.room.covers ?? []} title={preview.room.title} className="cjoin-art" />
            <div className="cjoin-meta">
              <h3>{preview.room.title}</h3>
              {preview.room.note && <p>{preview.room.note}</p>}
              <div className="cjoin-owner">
                <Avatar handle={preview.room.handle} name={preview.room.name} picture={preview.room.ownerPicture} size={22} />
                <span>
                  @{preview.room.handle} · {plural(preview.room.count, 'item')} · {plural(preview.room.collaboratorCount + 1, 'person', 'people')}
                </span>
              </div>
            </div>
            {error && <p className="sh-error" role="alert">{error}</p>}
            <div className="cjoin-acts">
              <button type="button" className="btn quiet" onClick={onClose}>Not now</button>
              <button type="button" className="btn primary" disabled={joining} onClick={() => void accept()}>
                {!state.account
                  ? 'Sign in to join'
                  : preview.already || preview.isOwner
                    ? 'Open collection'
                    : joining ? 'Joining…' : 'Join collection'}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="sh-note">{error || 'This invite link is no longer active.'}</p>
            <div className="cjoin-acts">
              <button type="button" className="btn primary" onClick={onClose}>Close</button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}

/**
 * Split-pane Detail Lightbox for inspecting a block inside a collaborative collection,
 * keeping it in your own library, deleting your own block, or hopping via ProvenanceRail.
 */
function CollabDetail({ block, room, state, canDelete, onDelete, onKeep, onOpenGarden, onOpenPerson, onClose }: {
  block: CollabBlock;
  room: CollabRoom;
  state: AppState;
  canDelete: boolean;
  onDelete: () => Promise<void>;
  onKeep: () => Promise<void>;
  onOpenGarden: (handle: string, slug: string) => void;
  onOpenPerson: (handle: string) => void;
  onClose: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  useLayer(boxRef, onClose);
  useSheetDrag(boxRef, onClose);
  useScrim(0.46);
  const [busy, setBusy] = useState<'keep' | 'del' | null>(null);
  const [kept, setKept] = useState(false);

  const src = block.previewUrl || resolveFileSrc(block.file);
  const vid = isVideoBlock(block);
  const author = block.addedBy || room.handle;
  const web = /^https?:\/\//i.test(block.link) ? block.link : '';

  const modal = (
    <div className="collab-detail-scrim" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={boxRef} tabIndex={-1} className="collab-detail" role="dialog" aria-modal="true" aria-label={block.title || 'Item'}>
        <div className="collab-detail-stage">
          {src && vid ? (
            <video src={src} controls autoPlay muted loop playsInline />
          ) : src ? (
            <img src={src} alt={block.title || ''} />
          ) : (
            <div className="collab-detail-words">
              <span className="collab-words-kind">{block.kind || 'note'}</span>
              {block.title && <b>{block.title}</b>}
              <p>{block.body || block.link || block.title}</p>
            </div>
          )}
        </div>
        <aside className="collab-detail-side">
          <div className="collab-detail-head">
            <h3>{block.title || (web ? web.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 60) : 'Untitled')}</h3>
            <button type="button" className="icon" onClick={onClose} aria-label="Close">
              <Icon d={I.close} size={15} />
            </button>
          </div>
          <div className="collab-detail-by">
            <button type="button" onClick={() => { onClose(); onOpenPerson(author); }}>@{author}</button>
            {(block.addedAt || block.madeAt) && <span>· {ago(block.addedAt || block.madeAt)}</span>}
          </div>
          {block.why?.trim() && <p className="collab-detail-why">{block.why.trim()}</p>}
          {src && block.body?.trim() && <p className="sh-note">{block.body.trim()}</p>}

          <div className="collab-detail-acts">
            <button
              type="button"
              className="btn primary"
              disabled={busy !== null || kept || block.pending}
              onClick={async () => {
                setBusy('keep');
                await onKeep();
                setKept(true);
                setBusy(null);
              }}
            >
              <Icon d={kept ? I.check : I.plus} size={13} />
              {kept ? 'Kept in library' : 'Keep in library'}
            </button>
            {web && (
              <button type="button" className="btn" onClick={() => call('openExternal', web)}>
                <Icon d={I.out} size={13} />
                Open link
              </button>
            )}
            {canDelete && !block.pending && (
              <button
                type="button"
                className="btn quiet danger"
                disabled={busy !== null}
                onClick={async () => {
                  setBusy('del');
                  await onDelete();
                  setBusy(null);
                }}
              >
                <Icon d={I.trash} size={13} />
                {busy === 'del' ? 'Deleting…' : 'Delete'}
              </button>
            )}
          </div>

          <ProvenanceRail
            file={SHA256_RE.test(block.file) ? block.file : undefined}
            link={web || undefined}
            via={block.via}
            title={block.title}
            exclude={`${room.handle}/${room.slug}`}
            base={onWeb ? '' : (state.account?.url || state.serviceURL)}
            onOpenGarden={(handle, slug) => { onClose(); onOpenGarden(handle, slug); }}
          />
        </aside>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : null;
}

/**
 * Live Collaborative Collection View (`/app/collab/:id`):
 * museum-grade Grid | Board experience with collaborator avatar stack,
 * live 12s background refresh, drag-and-drop photo/video upload, link/note composer,
 * subtle `by @handle` attribution, and spatial board sync.
 */
export function CollabView({ id, state, onBack, onOpenGarden, onOpenPerson, onAccount, toast, phone }: {
  id: string;
  state: AppState;
  onBack: () => void;
  onOpenGarden: (handle: string, slug: string) => void;
  onOpenPerson: (handle: string) => void;
  onAccount: () => void;
  toast: (t: string) => void;
  phone?: boolean;
}) {
  const [room, setRoom] = useState<CollabRoom | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'grid' | 'board'>('grid');
  const [compose, setCompose] = useState<'link' | 'note' | null>(null);
  const [draftLink, setDraftLink] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftWhy, setDraftWhy] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [openBlockId, setOpenBlockId] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mutatingRef = useRef(0);
  const updatedAtRef = useRef('');
  const boardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchRoom = useCallback(async (silent = false) => {
    if (!state.account) { setLoading(false); return; }
    if (!silent) { setLoading(true); setError(''); }
    try {
      const r = await call<{ room?: CollabRoom; error?: string }>('collabCall', 'GET', `/api/collab/${encodeURIComponent(id)}`);
      if (!r || r.error || !r.room) {
        if (!silent) {
          setError(r?.error || 'This collaborative collection could not be found.');
          setRoom(null);
        }
        return;
      }
      if (mutatingRef.current > 0 && silent) return;
      if (!silent || r.room.updatedAt !== updatedAtRef.current) {
        updatedAtRef.current = r.room.updatedAt;
        setRoom(r.room);
      }
    } catch {
      if (!silent) setError('Could not load this collection.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id, state.account?.handle]);

  useEffect(() => {
    updatedAtRef.current = '';
    setOpenBlockId(null);
    setCompose(null);
    setConfirmLeave(false);
    void fetchRoom(false);
  }, [fetchRoom]);

  // Live 12s background refresh while tab is visible.
  useEffect(() => {
    if (!state.account) return;
    const poll = () => {
      if (document.visibilityState === 'visible' && mutatingRef.current === 0) {
        void fetchRoom(true);
      }
    };
    const timer = window.setInterval(poll, 12_000);
    const onVis = () => { if (document.visibilityState === 'visible') poll(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [fetchRoom, state.account?.handle]);

  useEffect(() => () => {
    if (boardTimerRef.current) clearTimeout(boardTimerRef.current);
  }, []);

  const uploadFiles = async (files: File[]) => {
    if (!room || !files.length) return;
    const myHandle = state.account?.handle ?? '';
    for (const file of files) {
      const tempId = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const previewUrl = URL.createObjectURL(file);
      const isVid = file.type.startsWith('video/') || /\.(mp4|webm)$/i.test(file.name);
      const stem = (file.name || '').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim().slice(0, 120);
      const optimistic: CollabBlock = {
        id: tempId,
        title: stem || 'Uploading…',
        why: '',
        kind: isVid ? 'recording' : 'capture',
        body: '',
        link: '',
        madeAt: new Date().toISOString(),
        file: '',
        addedBy: myHandle,
        addedAt: new Date().toISOString(),
        previewUrl,
        pending: true,
      };
      mutatingRef.current += 1;
      setRoom(prev => prev ? { ...prev, blocks: [...prev.blocks, optimistic], count: prev.count + 1 } : prev);
      try {
        const payload = onWeb
          ? file
          : { name: file.name, type: file.type, bytes: await file.arrayBuffer() };
        const up = await call<{ hash?: string; width?: number; height?: number; isVideo?: boolean; error?: string }>('collabUploadFile', payload);
        if (!up || up.error || !up.hash) {
          throw new Error(up?.error || 'Could not upload file.');
        }
        const added = await call<{ ok?: boolean; block?: CollabBlock; updatedAt?: string; error?: string }>(
          'collabCall',
          'POST',
          `/api/collab/${encodeURIComponent(room.id)}/items`,
          {
            title: stem,
            kind: up.isVideo ? 'recording' : 'capture',
            file: up.hash,
            ...(up.width ? { w: up.width } : {}),
            ...(up.height ? { h: up.height } : {}),
          },
        );
        if (!added || added.error || !added.block) {
          throw new Error(added?.error || 'Could not add item.');
        }
        if (added.updatedAt) updatedAtRef.current = added.updatedAt;
        setRoom(prev => prev ? {
          ...prev,
          updatedAt: added.updatedAt || prev.updatedAt,
          blocks: prev.blocks.map(b => b.id === tempId ? added.block! : b),
        } : prev);
        toast('Added to collection');
      } catch (e) {
        setRoom(prev => prev ? {
          ...prev,
          blocks: prev.blocks.filter(b => b.id !== tempId),
          count: Math.max(0, prev.count - 1),
        } : prev);
        toast((e as Error)?.message || 'Upload failed');
      } finally {
        URL.revokeObjectURL(previewUrl);
        mutatingRef.current = Math.max(0, mutatingRef.current - 1);
      }
    }
  };

  const submitCompose = async () => {
    if (!room || submitting) return;
    const isLink = compose === 'link';
    const rawLink = draftLink.trim();
    const link = isLink ? (/^https?:\/\//i.test(rawLink) ? rawLink : rawLink ? `https://${rawLink}` : '') : '';
    if (isLink) {
      try { const u = new URL(link); if (!/^https?:$/.test(u.protocol)) throw new Error(); }
      catch { toast('Enter a valid web address starting with https://'); return; }
    }
    const title = draftTitle.trim();
    const body = draftBody.trim();
    const why = draftWhy.trim();
    if (!isLink && !title && !body) return;

    const myHandle = state.account?.handle ?? '';
    const tempId = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const optimistic: CollabBlock = {
      id: tempId,
      title: title || (isLink ? link.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 80) : ''),
      why,
      kind: isLink ? 'link' : 'note',
      body: isLink ? '' : body,
      link: isLink ? link : '',
      madeAt: new Date().toISOString(),
      file: '',
      addedBy: myHandle,
      addedAt: new Date().toISOString(),
      pending: true,
    };

    setSubmitting(true);
    mutatingRef.current += 1;
    setRoom(prev => prev ? { ...prev, blocks: [...prev.blocks, optimistic], count: prev.count + 1 } : prev);
    setCompose(null);
    setDraftLink(''); setDraftTitle(''); setDraftBody(''); setDraftWhy('');

    try {
      const r = await call<{ ok?: boolean; block?: CollabBlock; updatedAt?: string; error?: string }>(
        'collabCall',
        'POST',
        `/api/collab/${encodeURIComponent(room.id)}/items`,
        isLink
          ? { kind: 'link', link, title, why }
          : { kind: 'note', title, body, why },
      );
      if (!r || r.error || !r.block) throw new Error(r?.error || 'Could not add item.');
      if (r.updatedAt) updatedAtRef.current = r.updatedAt;
      setRoom(prev => prev ? {
        ...prev,
        updatedAt: r.updatedAt || prev.updatedAt,
        blocks: prev.blocks.map(b => b.id === tempId ? r.block! : b),
      } : prev);
      toast(isLink ? 'Link added' : 'Note added');
    } catch (e) {
      setRoom(prev => prev ? {
        ...prev,
        blocks: prev.blocks.filter(b => b.id !== tempId),
        count: Math.max(0, prev.count - 1),
      } : prev);
      toast((e as Error)?.message || 'Could not add item');
    } finally {
      setSubmitting(false);
      mutatingRef.current = Math.max(0, mutatingRef.current - 1);
    }
  };

  const deleteBlock = async (block: CollabBlock) => {
    if (!room) return;
    const prevBlocks = room.blocks;
    const prevCount = room.count;
    mutatingRef.current += 1;
    setOpenBlockId(null);
    setRoom(prev => prev ? { ...prev, blocks: prev.blocks.filter(b => b.id !== block.id), count: Math.max(0, prev.count - 1) } : prev);
    try {
      const r = await call<{ ok?: boolean; updatedAt?: string; error?: string }>(
        'collabCall',
        'DELETE',
        `/api/collab/${encodeURIComponent(room.id)}/items/${encodeURIComponent(block.id)}`,
      );
      if (!r || r.error) throw new Error(r?.error || 'Could not delete item.');
      if (r.updatedAt) updatedAtRef.current = r.updatedAt;
      toast('Removed from collection');
    } catch (e) {
      setRoom(prev => prev ? { ...prev, blocks: prevBlocks, count: prevCount } : prev);
      toast((e as Error)?.message || 'Could not delete item');
    } finally {
      mutatingRef.current = Math.max(0, mutatingRef.current - 1);
    }
  };

  const keepBlock = async (block: CollabBlock) => {
    if (!room) return;
    const r = await call<{ id?: string; error?: string }>(
      'keepRemote',
      block,
      { handle: room.handle, slug: room.slug, title: room.title },
    );
    if (r?.error) toast(r.error);
    else toast(`Kept in ${state.settings.currentProject}`);
  };

  const leaveCollection = async () => {
    if (!room || !state.account || leaving) return;
    setLeaving(true);
    try {
      const r = await call<{ ok?: boolean; error?: string }>(
        'collabCall',
        'DELETE',
        `/api/rooms/${encodeURIComponent(room.slug)}/collaborators/${encodeURIComponent(state.account.handle)}`,
      );
      if (r?.error) { toast(r.error); return; }
      toast(`Left ${room.title}`);
      onBack();
    } finally {
      setLeaving(false);
    }
  };

  const saveBoard = useCallback((nextCanvas: Canvas) => {
    if (!room) return;
    setRoom(prev => prev ? { ...prev, board: nextCanvas } : prev);
    if (boardTimerRef.current) clearTimeout(boardTimerRef.current);
    const validIds = new Set(room.blocks.filter(b => !b.pending).map(b => b.id));
    const cleaned = shareableCanvas(nextCanvas, validIds) ?? nextCanvas;
    const roomId = room.id;
    boardTimerRef.current = setTimeout(async () => {
      mutatingRef.current += 1;
      try {
        const r = await call<{ ok?: boolean; updatedAt?: string; error?: string }>(
          'collabCall',
          'PUT',
          `/api/collab/${encodeURIComponent(roomId)}/board`,
          { board: cleaned },
        );
        if (r?.updatedAt) updatedAtRef.current = r.updatedAt;
        if (r?.error) toast(r.error);
      } finally {
        mutatingRef.current = Math.max(0, mutatingRef.current - 1);
      }
    }, 350);
  }, [room?.id, room?.blocks]);

  const boardEntries = useMemo<Entry[]>(() => {
    if (!room) return [];
    return room.blocks.map(b => ({
      id: b.id,
      kind: isVideoBlock(b) ? 'recording' : b.file ? 'capture' : b.link ? 'link' : 'note',
      createdAt: b.addedAt || b.madeAt || new Date().toISOString(),
      project: room.title,
      title: b.title || '',
      body: b.body || '',
      rationale: b.why || '',
      alternatives: '',
      tags: [],
      link: b.link || '',
      imageFile: !isVideoBlock(b) ? (b.previewUrl || b.file || undefined) : undefined,
      mediaFile: isVideoBlock(b) ? (b.previewUrl || b.file || undefined) : undefined,
      width: b.w,
      height: b.h,
      via: b.via,
      origin: 'manual',
    }));
  }, [room]);

  const boardTheme = useMemo<ThemeBoard | undefined>(() => {
    if (!room?.board) return undefined;
    return { groups: [], touched: true, canvas: room.board };
  }, [room?.board]);

  const addedByMap = useMemo<Record<string, string>>(() => {
    if (!room) return {};
    const m: Record<string, string> = {};
    for (const b of room.blocks) {
      if (b.addedBy) m[b.id] = b.addedBy;
    }
    return m;
  }, [room?.blocks]);

  if (!state.account) {
    return (
      <Empty title="Sign in to open shared collections">
        <p className="quiet">Collaborative collections require a Ghast account.</p>
        <button type="button" className="btn primary" onClick={onAccount}>Sign in</button>
      </Empty>
    );
  }

  if (loading && !room) {
    return (
      <div className="collab-grid-wrap">
        <Skeleton kind="covers" n={6} label="Opening collection" />
      </div>
    );
  }

  if (error || !room) {
    return (
      <Empty title="Collection unavailable">
        <p className="quiet">{error || 'You may no longer have access to this collection.'}</p>
        <button type="button" className="btn" onClick={onBack}>Back to Library</button>
      </Empty>
    );
  }

  const allPeople = [
    { handle: room.owner.handle, name: room.owner.name, picture: room.owner.picture },
    ...(room.collaborators ?? []).filter(c => c.handle !== room.owner.handle),
  ];
  const others = allPeople.filter(p => p.handle !== state.account?.handle);
  const withText = others.length > 0
    ? `with ${others.slice(0, 3).map(p => `@${p.handle}`).join(', ')}${others.length > 3 ? ` +${others.length - 3}` : ''}`
    : room.role === 'owner' ? 'Only you so far' : `by @${room.handle}`;
  const openBlock = openBlockId ? room.blocks.find(b => b.id === openBlockId) ?? null : null;

  return (
    <div
      className="collab-page"
      onDragOver={e => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          e.stopPropagation();
          if (!dropping) setDropping(true);
        }
      }}
      onDragLeave={e => {
        if (e.currentTarget === e.target) setDropping(false);
      }}
      onDrop={e => {
        if (!e.dataTransfer.files?.length) return;
        e.preventDefault();
        e.stopPropagation();
        setDropping(false);
        void uploadFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <header className="collab-head">
        <div className="collab-head-top">
          <div className="collab-head-title-wrap">
            <h1 className="collab-title">{room.title}</h1>
            {room.note && <p className="collab-note">{room.note}</p>}
          </div>

          <div className="collab-acts">
            <button
              type="button"
              className="btn primary collab-add-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <Icon d={I.plus} size={14} />
              Add photos
            </button>
            {room.role === 'owner' ? (
              <button type="button" className="btn collab-invite-btn" onClick={() => setInviteOpen(true)}>
                <Icon d={I.people} size={14} />
                Invite
              </button>
            ) : confirmLeave ? (
              <span className="collab-leave-confirm" role="group" aria-label="Confirm leave collection">
                <span>Leave?</span>
                <button type="button" className="btn quiet danger" disabled={leaving} onClick={() => void leaveCollection()}>
                  {leaving ? 'Leaving…' : 'Leave'}
                </button>
                <button type="button" className="btn quiet" onClick={() => setConfirmLeave(false)}>Cancel</button>
              </span>
            ) : (
              <button type="button" className="btn quiet" onClick={() => setConfirmLeave(true)}>Leave</button>
            )}
          </div>
        </div>

        <div className="collab-head-meta">
          <button
            type="button"
            className="collab-people-pill"
            onClick={() => room.role === 'owner' ? setInviteOpen(true) : onOpenPerson(room.owner.handle)}
            title={room.role === 'owner' ? 'Manage collaborators' : `View @${room.owner.handle}`}
          >
            <AvatarStack people={allPeople} size={22} />
            <span className="collab-people-names">{withText}</span>
          </button>
          <span className="collab-count">
            {plural(room.blocks.length, 'item')} · {plural(allPeople.length, 'person', 'people')}
          </span>
        </div>
      </header>

      <div className="collab-bar">
        <nav className="tabs" aria-label="Collection views">
          <button type="button" className={tab === 'grid' ? 'on' : ''} aria-current={tab === 'grid' ? 'page' : undefined} onClick={() => setTab('grid')}>Grid</button>
          <button type="button" className={tab === 'board' ? 'on' : ''} aria-current={tab === 'board' ? 'page' : undefined} onClick={() => setTab('board')}>Board</button>
        </nav>

        <div className="collab-quick">
          <button type="button" className={`btn${compose === 'link' ? ' primary' : ''}`} onClick={() => setCompose(c => c === 'link' ? null : 'link')}>
            <Icon d={I.link} size={13} />
            Link
          </button>
          <button type="button" className={`btn${compose === 'note' ? ' primary' : ''}`} onClick={() => setCompose(c => c === 'note' ? null : 'note')}>
            <Icon d={I.note} size={13} />
            Note
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
        multiple
        hidden
        onChange={e => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (list.length) void uploadFiles(list);
        }}
      />

      {compose && (
        <form
          className="collab-compose"
          onSubmit={e => { e.preventDefault(); void submitCompose(); }}
        >
          <div className="collab-compose-head">
            <b>{compose === 'link' ? 'Add a link' : 'Add a note'}</b>
            <button type="button" className="icon" onClick={() => setCompose(null)} aria-label="Close composer">
              <Icon d={I.close} size={13} />
            </button>
          </div>
          {compose === 'link' ? (
            <>
              <input
                autoFocus
                className="collab-input"
                type="url"
                placeholder="https://"
                aria-label="Link URL"
                value={draftLink}
                onChange={e => setDraftLink(e.target.value)}
              />
              <input
                className="collab-input"
                placeholder="Title (optional)"
                aria-label="Title"
                value={draftTitle}
                maxLength={200}
                onChange={e => setDraftTitle(e.target.value)}
              />
              <input
                className="collab-input"
                placeholder="Add a note (optional)"
                aria-label="Note"
                value={draftWhy}
                maxLength={1000}
                onChange={e => setDraftWhy(e.target.value)}
              />
            </>
          ) : (
            <>
              <input
                className="collab-input"
                placeholder="Title (optional)"
                aria-label="Title"
                value={draftTitle}
                maxLength={200}
                onChange={e => setDraftTitle(e.target.value)}
              />
              <textarea
                autoFocus
                className="collab-textarea"
                rows={4}
                placeholder="Write a note for everyone in this collection…"
                aria-label="Note text"
                value={draftBody}
                onChange={e => setDraftBody(e.target.value)}
              />
            </>
          )}
          <div className="collab-compose-acts">
            <button type="button" className="btn quiet" onClick={() => setCompose(null)}>Cancel</button>
            <button
              type="submit"
              className="btn primary"
              disabled={submitting || (compose === 'link' ? !draftLink.trim() : (!draftTitle.trim() && !draftBody.trim()))}
            >
              {submitting ? 'Adding…' : 'Add to collection'}
            </button>
          </div>
        </form>
      )}

      {tab === 'board' ? (
        <Board
          project={`collab:${room.id}`}
          entries={boardEntries}
          saved={boardTheme}
          mediaSrc={resolveFileSrc}
          addedByMap={addedByMap}
          onSaveCanvas={saveBoard}
          onOpen={blockId => setOpenBlockId(blockId)}
          onMenu={blockId => setOpenBlockId(blockId)}
          toast={toast}
          phone={phone}
        />
      ) : room.blocks.length === 0 ? (
        <div className="collab-empty">
          <Mark size={26} mood="curious" />
          <h2>Start collecting together</h2>
          <p>Drop photos or videos anywhere, paste a link, or write a note. Everyone in this collection sees updates automatically.</p>
          <div className="collab-empty-acts">
            <button type="button" className="btn primary" onClick={() => fileInputRef.current?.click()}>
              <Icon d={I.photo} size={14} />
              Add photos
            </button>
            <button type="button" className="btn" onClick={() => setCompose('link')}>
              <Icon d={I.link} size={14} />
              Paste a link
            </button>
            <button type="button" className="btn" onClick={() => setCompose('note')}>
              <Icon d={I.note} size={14} />
              Write a note
            </button>
          </div>
        </div>
      ) : (
        <div className="collab-grid-wrap">
          <div className="collab-grid">
            {room.blocks.map(b => {
              const src = b.previewUrl || resolveFileSrc(b.file);
              const vid = isVideoBlock(b);
              const by = b.addedBy && b.addedBy !== room.handle ? b.addedBy : b.addedBy || '';
              return (
                <figure
                  key={b.id}
                  className={`collab-item${b.pending ? ' pending' : ''}`}
                  tabIndex={0}
                  onClick={() => !b.pending && setOpenBlockId(b.id)}
                  onKeyDown={e => { if (e.key === 'Enter' && !b.pending) setOpenBlockId(b.id); }}
                >
                  <div className="collab-pic">
                    {src && vid ? (
                      <video
                        src={src}
                        muted
                        loop
                        autoPlay
                        playsInline
                        preload="metadata"
                        style={b.w && b.h ? { aspectRatio: `${b.w} / ${b.h}` } : undefined}
                      />
                    ) : src ? (
                      <img
                        src={src}
                        alt={b.title || ''}
                        loading="lazy"
                        decoding="async"
                        style={b.w && b.h ? { aspectRatio: `${b.w} / ${b.h}` } : undefined}
                      />
                    ) : (
                      <div className="collab-words">
                        <span className="collab-words-kind">{b.kind || 'note'}</span>
                        {b.title && <span className="collab-words-title">{b.title}</span>}
                        {b.body && <p className="collab-words-body">{b.body}</p>}
                        {b.link && <span className="collab-words-link">{b.link.replace(/^https?:\/\/(www\.)?/i, '')}</span>}
                      </div>
                    )}
                    {by && src && <span className="collab-by-overlay">by @{by}</span>}
                  </div>
                  {(b.why?.trim() || (by && !src)) && (
                    <figcaption className="collab-cap">
                      {b.why?.trim() && <span className="collab-cap-why">{b.why.trim()}</span>}
                      {by && <span className="collab-cap-meta"><span className="collab-cap-by">by @{by}</span></span>}
                    </figcaption>
                  )}
                </figure>
              );
            })}
          </div>
        </div>
      )}

      {dropping && (
        <div className="collab-drop" role="status">
          <div className="collab-drop-inner">Drop to add to {room.title}</div>
        </div>
      )}

      {inviteOpen && room.role === 'owner' && (
        <Sheet title={`Invite to ${room.title}`} onClose={() => setInviteOpen(false)}>
          <InviteSection
            state={state}
            roomSlug={room.slug}
            onChanged={() => void fetchRoom(true)}
            toast={toast}
            compact
          />
        </Sheet>
      )}

      {openBlock && (
        <CollabDetail
          block={openBlock}
          room={room}
          state={state}
          canDelete={room.role === 'owner' || openBlock.addedBy === state.account?.handle}
          onDelete={() => deleteBlock(openBlock)}
          onKeep={() => keepBlock(openBlock)}
          onOpenGarden={onOpenGarden}
          onOpenPerson={onOpenPerson}
          onClose={() => setOpenBlockId(null)}
        />
      )}
    </div>
  );
}
