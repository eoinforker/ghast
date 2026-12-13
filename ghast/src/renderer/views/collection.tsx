import { useEffect, useMemo, useRef, useState } from 'react';
import { StarterWork, startersFor } from '../../core/starters';
import { Entry, ProjectMeta, ThemeBoard, byTime, displayTitle, isAutomatic, isVideoFile, validProjectName } from '../../core/types';
import { call, media, onWeb } from '../api';
import { useLayer, useLeave, useScrim, useSheetDrag } from '../dialog';
import { Mark } from '../ghost';
import { Icon, I } from '../parts';
import { orderProjectEntries } from './home';
import './collection.css';

const CHECK = 'M3.2 8.4 6.6 11.8 12.8 4.4';
const HEX6 = /^#[0-9a-f]{6}$/i;
const GENERIC_COLLECTION_RE = /^(inbox|untitled(\s+\d+)?|new\s+collection(\s+\d+)?|first\s+collection|my\s+collection(\s+\d+)?|collection(\s+\d+)?|test(\s+\d+)?|draft(\s+\d+)?|misc|general|saved|all)$/i;
const MAX_EXPLORE_SUGGESTIONS = 8;
const SKELETON_ASPECTS = ['4 / 5', '4 / 3', '1 / 1', '3 / 4', '4 / 3', '4 / 5', '3 / 4', '1 / 1'] as const;

interface DiscoverSuggestion {
  id: string;
  title: string;
  creator?: string;
  source?: string;
  sourceLabel?: string;
  sourceUrl?: string;
  kind: 'image' | 'video';
  thumbUrl: string;
  mediaUrl: string;
  posterUrl?: string;
  width?: number;
  height?: number;
  palette?: string[];
}

const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const isGenericCollectionName = (name: string): boolean => {
  const clean = name.trim();
  return clean.length < 2 || GENERIC_COLLECTION_RE.test(clean);
};

const validDiscoverItems = (raw: unknown): DiscoverSuggestion[] => {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is DiscoverSuggestion =>
    Boolean(
      x &&
      typeof x === 'object' &&
      typeof (x as DiscoverSuggestion).id === 'string' &&
      ((x as DiscoverSuggestion).thumbUrl || (x as DiscoverSuggestion).mediaUrl),
    ),
  );
};

const mergeDiscoverItems = (
  primary: DiscoverSuggestion[],
  fallback: DiscoverSuggestion[],
  max = MAX_EXPLORE_SUGGESTIONS,
): DiscoverSuggestion[] => {
  const seenId = new Set<string>();
  const seenUrl = new Set<string>();
  const out: DiscoverSuggestion[] = [];
  for (const item of [...primary, ...fallback]) {
    const keyUrl = (item.mediaUrl || item.thumbUrl || '').trim();
    if (seenId.has(item.id) || (keyUrl && seenUrl.has(keyUrl))) continue;
    seenId.add(item.id);
    if (keyUrl) seenUrl.add(keyUrl);
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
};

const clampedAspect = (w?: number, h?: number): string => {
  if (w && h && w > 0 && h > 0) {
    const ratio = Math.min(1.5, Math.max(0.72, w / h));
    return String(Math.round(ratio * 1000) / 1000);
  }
  return '4 / 5';
};

const matStyleFor = (palette?: string[], aspect?: string): React.CSSProperties | undefined => {
  const tone = palette?.[0] && HEX6.test(palette[0]) ? palette[0] : '';
  if (!tone && !aspect) return undefined;
  return {
    ...(tone ? { background: `color-mix(in srgb, ${tone} 26%, var(--raised))` } : {}),
    ...(aspect ? { aspectRatio: aspect } : {}),
  };
};

function craftGuess(name: string): string | null {
  const s = name.toLowerCase();
  if (/poster|print|zine|flyer|book/.test(s)) return 'posters';
  if (/ui|ux|app|interface|web|product|screen/.test(s)) return 'interfaces';
  if (/type|font|letter|serif|sans/.test(s)) return 'type';
  if (/brand|logo|identity|mark|packaging/.test(s)) return 'brand';
  if (/art|paint|draw|sketch|photo|shoot/.test(s)) return 'art';
  if (/garden|note|field|journal|diary|read|essay/.test(s)) return 'garden';
  if (/space|room|arch|interior|home|light/.test(s)) return 'spaces';
  if (/film|video|cinema|motion|frame/.test(s)) return 'film';
  return null;
}

/**
 * Cosmos-inspired New Collection sheet: one big borderless title field, a single privacy switch,
 * and one full-width button reachable right above the mobile keyboard.
 */
export function NewCollectionSheet({ existing, canShare, onCreate, onClose }: {
  existing: string[]; canShare?: boolean;
  onCreate: (name: string, isPrivate: boolean) => Promise<void> | void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [priv, setPriv] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const box = useRef<HTMLDivElement>(null), scrim = useRef<HTMLDivElement>(null);
  useLayer(box, onClose);
  useScrim(0.36);
  useLeave(scrim);
  useSheetDrag(box, onClose);

  const clean = name.replace(/\s+/g, ' ').trim();
  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!clean || busy) return;
    if (!validProjectName(clean)) { setErr(`A collection can’t be called “${clean}”.`); return; }
    if (existing.some(x => x.toLowerCase() === clean.toLowerCase())) { setErr(`You already have a collection called ${clean}.`); return; }
    setBusy(true); setErr('');
    try { await onCreate(clean, priv); }
    finally { setBusy(false); }
  };

  return (
    <div className="scrim nc-scrim" ref={scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <form ref={box as any} tabIndex={-1} className="sheet nc-sheet" role="dialog" aria-modal aria-label="New collection" onSubmit={submit}>
        <div className="nc-grab" aria-hidden />
        <header className="nc-head">
          <button type="button" className="nc-x" onClick={onClose} aria-label="Close"><Icon d={I.close} size={15} /></button>
          <h2>New collection</h2>
          <span className="nc-sp" aria-hidden />
        </header>
        <div className="nc-mid">
          <input
            autoFocus
            className="nc-input"
            aria-label="Collection name"
            placeholder="Name your collection"
            value={name}
            maxLength={60}
            onChange={e => { setName(e.target.value); if (err) setErr(''); }}
          />
          {err && <p className="nc-err" role="alert">{err}</p>}
        </div>
        <div className="nc-foot">
          <button type="button" role="switch" aria-checked={priv} className="nc-priv" onClick={() => setPriv(v => !v)}>
            <span>
              <b>Make private</b>
              <small>{priv ? 'Only you can see it until you share.' : canShare ? 'Starts as a public collection you can share.' : 'Private until you sign in to share.'}</small>
            </span>
            <span className={`toggle ${priv ? 'on' : ''}`} aria-hidden><i /></span>
          </button>
          <button type="submit" className="btn primary nc-go" disabled={!clean || busy}>{busy ? 'Creating…' : 'Create collection'}</button>
        </div>
      </form>
    </div>
  );
}

/** Single curated Explore visual tile (photo or looping muted video) with instant + to keep. */
function ExploreSugCard({ item, project, done, onKeep, onFail }: {
  item: DiscoverSuggestion;
  project: string;
  done: boolean;
  onKeep: (item: DiscoverSuggestion) => void;
  onFail: (id: string) => void;
}) {
  const thumbSrc = item.thumbUrl || item.mediaUrl;
  const mediaSrc = item.mediaUrl || item.thumbUrl;
  const posterSrc = item.posterUrl || item.thumbUrl;
  const isVideo = item.kind === 'video';
  const [imgSrc, setImgSrc] = useState(thumbSrc);
  const [loaded, setLoaded] = useState(false);
  const [videoFallback, setVideoFallback] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const vidRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setImgSrc(thumbSrc);
    setVideoFallback(false);
    setLoaded(false);
  }, [item.id, thumbSrc, mediaSrc]);

  useEffect(() => {
    if (isVideo && !videoFallback) return;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) setLoaded(true);
  }, [imgSrc, isVideo, videoFallback]);

  useEffect(() => {
    if (!isVideo || videoFallback) return;
    const v = vidRef.current;
    if (!v) return;
    if (v.readyState >= 2) setLoaded(true);
    const syncPlay = (visible: boolean) => {
      if (visible && !document.hidden && !prefersReducedMotion()) {
        v.muted = true;
        const p = v.play();
        if (p) p.catch(() => { /* autoplay blocked by browser policy; poster stays visible */ });
      } else if (!v.paused) {
        v.pause();
      }
    };
    let inView = true;
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(entries => {
          inView = !!entries[0]?.isIntersecting;
          syncPlay(inView);
        }, { rootMargin: '80px' })
      : null;
    if (io) io.observe(v);
    else syncPlay(true);
    const vis = () => syncPlay(inView);
    document.addEventListener('visibilitychange', vis);
    return () => {
      io?.disconnect();
      document.removeEventListener('visibilitychange', vis);
    };
  }, [isVideo, videoFallback, mediaSrc]);

  const aspect = clampedAspect(item.width, item.height);
  const frameStyle = matStyleFor(item.palette, aspect);
  const titleText = item.title || item.sourceLabel || 'Explore';
  const subLabel = [item.creator, item.sourceLabel].filter(Boolean).join(' · ');

  return (
    <div className={`sug-card${done ? ' is-kept' : ''}`}>
      <div className="sug-media sug-media-explore" style={frameStyle}>
        {isVideo && !videoFallback ? (
          <video
            ref={vidRef}
            src={mediaSrc}
            poster={posterSrc || undefined}
            aria-label={titleText}
            className={loaded ? 'loaded' : undefined}
            preload="metadata"
            autoPlay
            muted
            loop
            playsInline
            onLoadedData={() => setLoaded(true)}
            onError={() => {
              if (posterSrc) {
                setImgSrc(posterSrc);
                setVideoFallback(true);
              } else {
                onFail(item.id);
              }
            }}
          />
        ) : (
          <img
            ref={imgRef}
            src={imgSrc}
            alt={titleText}
            loading="lazy"
            decoding="async"
            className={loaded ? 'loaded' : undefined}
            onLoad={() => setLoaded(true)}
            onError={() => {
              if (mediaSrc && imgSrc !== mediaSrc) setImgSrc(mediaSrc);
              else onFail(item.id);
            }}
          />
        )}
        {isVideo && !videoFallback && (
          <span className="sug-vid-dot" aria-hidden="true">
            <svg width="8" height="8" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true">
              <path d="M2.5 1.5v7l6-3.5Z" />
            </svg>
          </span>
        )}
        <button
          type="button"
          className={`sug-plus ${done ? 'on' : ''}`}
          aria-label={done ? `Kept ${titleText} in ${project}` : `Keep ${titleText} in ${project}`}
          disabled={done}
          onClick={() => onKeep(item)}
        >
          <Icon d={done ? CHECK : I.plus} size={14} />
        </button>
      </div>
      <span className="sug-title" title={subLabel ? `${titleText} · ${subLabel}` : titleText}>{titleText}</span>
    </div>
  );
}

/**
 * After naming a collection, suggest matching items from the user's library plus live curated
 * photography and looping films from Explore, falling back to craft starters only when offline.
 */
export function SuggestedFill({ project, allEntries, onAdd }: {
  project: string; allEntries: Entry[];
  onAdd: (entryId: string) => Promise<void> | void;
}) {
  const [added, setAdded] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState<Set<string>>(() => new Set());
  const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());
  const [exploreItems, setExploreItems] = useState<DiscoverSuggestion[]>([]);

  const picks = useMemo(() => {
    const words = project.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 2);
    const pool = allEntries.filter(e => !e.example && !isAutomatic(e) && e.project !== project);
    if (!pool.length) return [];
    const scored = pool.map(e => {
      const hay = `${e.title} ${e.rationale} ${e.body} ${e.project} ${(e.tags ?? []).join(' ')}`.toLowerCase();
      const score = words.reduce((acc, w) => acc + (hay.includes(w) ? 1 : 0), 0);
      return { e, score };
    });
    const matched = scored.filter(x => x.score > 0).sort((a, b) => b.score - a.score || byTime(b.e, a.e)).map(x => x.e);
    const list = matched.length ? matched : [...pool].sort(byTime).reverse();
    return list.slice(0, 6);
  }, [project, allEntries]);

  const needExplore = onWeb && picks.length < 6 && typeof fetch === 'function';
  const [discoverLoading, setDiscoverLoading] = useState(() => needExplore);

  useEffect(() => {
    setAdded(new Set());
    setSaving(new Set());
    setBrokenIds(new Set());
  }, [project]);

  useEffect(() => {
    if (!needExplore) {
      setExploreItems([]);
      setDiscoverLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setDiscoverLoading(true);

    const fetchDiscover = async (url: string): Promise<DiscoverSuggestion[]> => {
      try {
        const res = await fetch(url, { credentials: 'same-origin', signal: ctrl.signal });
        if (!res.ok) return [];
        const body = await res.json();
        return validDiscoverItems(body?.items);
      } catch {
        return [];
      }
    };

    (async () => {
      const cleanName = project.trim();
      let items: DiscoverSuggestion[] = [];
      if (isGenericCollectionName(cleanName)) {
        items = await fetchDiscover(`/api/discover?limit=${MAX_EXPLORE_SUGGESTIONS}`);
      } else {
        const primary = await fetchDiscover(`/api/discover?q=${encodeURIComponent(cleanName)}&limit=${MAX_EXPLORE_SUGGESTIONS}`);
        if (ctrl.signal.aborted) return;
        if (primary.length < 4) {
          const fallback = await fetchDiscover(`/api/discover?limit=${MAX_EXPLORE_SUGGESTIONS}`);
          if (ctrl.signal.aborted) return;
          items = mergeDiscoverItems(primary, fallback, MAX_EXPLORE_SUGGESTIONS);
        } else {
          items = mergeDiscoverItems(primary, [], MAX_EXPLORE_SUGGESTIONS);
        }
      }
      if (ctrl.signal.aborted) return;
      setExploreItems(items);
      setDiscoverLoading(false);
    })();

    return () => ctrl.abort();
  }, [project, needExplore]);

  const visibleExplore = useMemo(
    () => exploreItems.filter(it => !brokenIds.has(it.id)).slice(0, MAX_EXPLORE_SUGGESTIONS),
    [exploreItems, brokenIds],
  );

  const starters: StarterWork[] = useMemo(
    () => (picks.length || visibleExplore.length || discoverLoading) ? [] : startersFor(craftGuess(project)).slice(0, 4),
    [picks.length, visibleExplore.length, discoverLoading, project],
  );

  const markBroken = (id: string) => {
    setBrokenIds(prev => (prev.has(id) ? prev : new Set(prev).add(id)));
  };

  const keepExploreItem = async (item: DiscoverSuggestion) => {
    if (added.has(item.id) || saving.has(item.id)) return;
    const attribution = [item.creator, item.sourceLabel].filter(Boolean).join(' · ');
    const safeBase = (item.title || 'explore').replace(/[^\w\s-]/g, '').trim().slice(0, 72)
      || `ghast-${item.id.replace(/[^\w-]/g, '').slice(0, 24)}`;
    const mediaSrc = item.mediaUrl || item.thumbUrl;
    const posterSrc = item.posterUrl || item.thumbUrl;
    const palette = Array.isArray(item.palette) ? item.palette.filter(h => HEX6.test(h)).slice(0, 6) : [];

    // Instant 0ms optimistic + -> check flip before any network round-trip.
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(10);
    } catch { /* ignore unsupported haptic engines */ }
    setAdded(prev => new Set(prev).add(item.id));
    setSaving(prev => new Set(prev).add(item.id));

    try {
      let made: Entry | null = null;
      const trySaveBinary = async (url: string, allowVideo: boolean): Promise<Entry | null> => {
        if (!url) return null;
        try {
          const res = await fetch(url, { credentials: 'same-origin' });
          if (!res.ok) return null;
          const rawType = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
          const isVid = rawType.startsWith('video/');
          if (isVid && (!allowVideo || !onWeb)) return null;
          if (!isVid && !rawType.startsWith('image/')) return null;
          const buf = await res.arrayBuffer();
          if (!buf.byteLength || buf.byteLength > 25 * 1024 * 1024) return null;
          const ext = isVid
            ? (rawType === 'video/webm' ? 'webm' : rawType === 'video/quicktime' ? 'mov' : 'mp4')
            : (rawType === 'image/png' ? 'png' : rawType === 'image/webp' ? 'webp' : rawType === 'image/gif' ? 'gif' : 'jpg');
          return await call<Entry | null>('keepPicture', project, `${safeBase}.${ext}`, buf, rawType, '');
        } catch {
          return null;
        }
      };

      if (item.kind === 'video') {
        made = await trySaveBinary(mediaSrc, true);
        if (!made?.id && posterSrc && posterSrc !== mediaSrc) made = await trySaveBinary(posterSrc, false);
      } else {
        made = await trySaveBinary(mediaSrc, false);
        if (!made?.id && posterSrc && posterSrc !== mediaSrc) made = await trySaveBinary(posterSrc, false);
      }

      if (made?.id) {
        try {
          await call('update', made.id, {
            title: (item.title || 'Explore').slice(0, 300),
            link: item.sourceUrl || mediaSrc,
            sourceApp: item.sourceLabel || item.source || 'Explore',
            label: (attribution ? `${item.title} · ${attribution}` : item.title).slice(0, 200),
            body: attribution || item.sourceLabel || '',
            ...(palette.length ? { colours: palette } : {}),
          });
        } catch { /* binary already saved; keep optimistic state */ }
      } else {
        const linkTarget = item.sourceUrl || mediaSrc;
        if (linkTarget) {
          made = await call<Entry | null>('addNote', project, {
            kind: 'link',
            link: linkTarget,
            title: (item.title || 'Explore').slice(0, 300),
            label: (attribution ? `${item.title} · ${attribution}` : item.title).slice(0, 200),
            sourceApp: item.sourceLabel || item.source || 'Explore',
            body: attribution || item.sourceLabel || '',
          });
        }
      }

      if (!made?.id) {
        setAdded(prev => { const next = new Set(prev); next.delete(item.id); return next; });
      }
    } catch {
      setAdded(prev => { const next = new Set(prev); next.delete(item.id); return next; });
    } finally {
      setSaving(prev => { const next = new Set(prev); next.delete(item.id); return next; });
    }
  };

  const keepStarter = async (s: StarterWork) => {
    setAdded(prev => new Set(prev).add(s.id));
    const bytes = new TextEncoder().encode(s.svg);
    await call('keepPicture', project, `${s.title}.svg`, bytes, 'image/svg+xml', '');
  };

  const showExplore = needExplore && (discoverLoading || visibleExplore.length > 0);
  const showStarters = !picks.length && !showExplore && starters.length > 0;

  return (
    <div className="sug-stack">
      {picks.length > 0 && (
        <section className="sug-fill" aria-label="Suggested from your library">
          <div className="sug-head">
            <b>Suggested from your library</b>
            <span>Tap + to bring into {project}</span>
          </div>
          <div className="sug-grid">
            {picks.map(e => {
              const done = added.has(e.id);
              const file = e.mediaFile || e.imageFile;
              const isVid = Boolean(file && isVideoFile(file));
              const matStyle = matStyleFor(e.colours);
              return (
                <div key={e.id} className={`sug-card${done ? ' is-kept' : ''}`}>
                  <div className="sug-media" style={matStyle}>
                    {file ? (
                      isVid ? (
                        <video src={media(file)} aria-label={displayTitle(e)} autoPlay muted loop playsInline preload="metadata" className="loaded" />
                      ) : (
                        <img src={media(file)} alt={displayTitle(e)} loading="lazy" className="loaded" />
                      )
                    ) : (
                      <span className="sug-words">{(e.body || displayTitle(e)).slice(0, 90)}</span>
                    )}
                    {isVid && (
                      <span className="sug-vid-dot" aria-hidden="true">
                        <svg width="8" height="8" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true">
                          <path d="M2.5 1.5v7l6-3.5Z" />
                        </svg>
                      </span>
                    )}
                    <button
                      type="button"
                      className={`sug-plus ${done ? 'on' : ''}`}
                      aria-label={done ? `Added ${displayTitle(e)}` : `Add ${displayTitle(e)} to ${project}`}
                      disabled={done}
                      onClick={async () => {
                        setAdded(prev => new Set(prev).add(e.id));
                        await onAdd(e.id);
                      }}
                    >
                      <Icon d={done ? CHECK : I.plus} size={14} />
                    </button>
                  </div>
                  <span className="sug-title">{displayTitle(e)}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {showExplore && (
        <section className="sug-fill sug-fill-explore" aria-label={`From Explore for ${project}`}>
          <div className="sug-head">
            <b>From Explore <span className="sug-sub">· tap + to keep in {project}</span></b>
          </div>
          {discoverLoading && !visibleExplore.length ? (
            <div className="sug-grid sug-masonry" aria-busy="true">
              {SKELETON_ASPECTS.map((ratio, idx) => (
                <div key={idx} className="sug-card sug-card-skel" aria-hidden="true">
                  <div className="sug-media sug-skel" style={{ aspectRatio: ratio }} />
                </div>
              ))}
            </div>
          ) : (
            <div className={`sug-grid${visibleExplore.length >= 4 ? ' sug-masonry' : ''}`}>
              {visibleExplore.map(item => (
                <ExploreSugCard
                  key={item.id}
                  item={item}
                  project={project}
                  done={added.has(item.id)}
                  onKeep={keepExploreItem}
                  onFail={markBroken}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {showStarters && (
        <section className="sug-fill" aria-label="Starter ideas">
          <div className="sug-head">
            <b>Starter ideas for {project}</b>
            <span>Tap + to keep one and start your grid</span>
          </div>
          <div className="sug-grid">
            {starters.map(s => {
              const done = added.has(s.id);
              return (
                <div key={s.id} className={`sug-card${done ? ' is-kept' : ''}`}>
                  <div className="sug-media">
                    <img src={s.src} alt={s.title} loading="lazy" className="loaded" />
                    <button
                      type="button"
                      className={`sug-plus ${done ? 'on' : ''}`}
                      aria-label={done ? `Added ${s.title}` : `Add ${s.title} to ${project}`}
                      disabled={done}
                      onClick={() => keepStarter(s)}
                    >
                      <Icon d={done ? CHECK : I.plus} size={14} />
                    </button>
                  </div>
                  <span className="sug-title">{s.title}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

/**
 * Cosmos-inspired "Add to…" collection picker sheet for phone & desktop:
 * Create new collection at top, then each collection with its thumbnail, count, and circular check.
 */
export function AddToSheet({ ids, currentProject, projects, entries, themes, onPick, onNewCollection, onClose }: {
  ids: string[]; currentProject?: string; projects: ProjectMeta[]; entries: Entry[]; themes?: Record<string, ThemeBoard>;
  onPick: (projectName: string) => Promise<void> | void;
  onNewCollection: () => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null), scrim = useRef<HTMLDivElement>(null);
  useLayer(box, onClose);
  useScrim(0.36);
  useLeave(scrim);
  useSheetDrag(box, onClose);

  const list = useMemo(() => {
    const active = projects.filter(p => !p.archived && !p.example);
    return active.map(p => {
      const items = orderProjectEntries(entries.filter(e => e.project === p.name && !isAutomatic(e)), themes?.[p.name]);
      const pic = p.cover?.file ?? items.find(e => e.imageFile)?.imageFile;
      return { name: p.name, count: items.length, pic, priv: !p.pub };
    });
  }, [projects, entries, themes]);

  const activeName = picked ?? currentProject;

  return (
    <div className="scrim nc-scrim" ref={scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} className="sheet addto-sheet" role="dialog" aria-modal aria-label="Add to collection">
        <div className="nc-grab" aria-hidden />
        <header className="nc-head">
          <button type="button" className="nc-x" onClick={onClose} aria-label="Close"><Icon d={I.close} size={15} /></button>
          <h2>{ids.length > 1 ? `Add ${ids.length} items to…` : 'Add to collection'}</h2>
          <span className="nc-sp" aria-hidden />
        </header>
        <div className="addto-list">
          <button type="button" className="addto-row addto-new" onClick={() => { onClose(); onNewCollection(); }}>
            <span className="addto-thumb addto-plus-box"><Icon d={I.plus} size={18} /></span>
            <span className="addto-copy"><b>Create new collection</b><small>Give it a name and start filling it</small></span>
          </button>
          {list.map(c => {
            const on = c.name === activeName;
            return (
              <button
                key={c.name}
                type="button"
                className={`addto-row ${on ? 'on' : ''}`}
                aria-pressed={on}
                onClick={async () => {
                  setPicked(c.name);
                  await onPick(c.name);
                  onClose();
                }}
              >
                <span className={`addto-thumb ${c.pic ? '' : 'is-empty'}`}>
                  {c.pic ? <img src={media(c.pic)} alt="" /> : <Mark size={16} />}
                </span>
                <span className="addto-copy">
                  <b>{c.name}</b>
                  <small>{c.count} {c.count === 1 ? 'item' : 'items'}{c.priv ? ' · Private' : ' · Shared'}</small>
                </span>
                <span className={`addto-check ${on ? 'on' : ''}`} aria-hidden>{on && <Icon d={CHECK} size={12} />}</span>
              </button>
            );
          })}
        </div>
        <div className="addto-foot">
          <button type="button" className="btn primary nc-go" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

/**
 * Clean 1-screen Extension & quick-capture sheet (4th line of the + menu).
 */
export function ExtensionSheet({ onClose, toast }: { onClose: () => void; toast: (t: string) => void }) {
  const box = useRef<HTMLDivElement>(null), scrim = useRef<HTMLDivElement>(null);
  useLayer(box, onClose);
  useScrim(0.36);
  useLeave(scrim);
  useSheetDrag(box, onClose);
  const origin = typeof location !== 'undefined' ? location.origin : 'https://ghast.eoinfr7.workers.dev';
  const bookmarklet = `javascript:void(window.open('${origin}/app/share?url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title),'_blank'))`;

  return (
    <div className="scrim nc-scrim" ref={scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} className="sheet ext-sheet" role="dialog" aria-modal aria-label="Save from anywhere">
        <div className="nc-grab" aria-hidden />
        <header className="nc-head">
          <button type="button" className="nc-x" onClick={onClose} aria-label="Close"><Icon d={I.close} size={15} /></button>
          <h2>Save from anywhere</h2>
          <span className="nc-sp" aria-hidden />
        </header>
        <div className="ext-body">
          <div className="ext-item">
            <b>Browser extension (Chrome, Arc, Brave, Edge &amp; Firefox)</b>
            <p>Right-click any image, quote, or link anywhere on the web to save it straight into your collections, or click the toolbar icon to add an optional note.</p>
            <div className="ext-acts">
              <a className="btn primary" href="https://ghast-site.eoinfr7.workers.dev/downloads/ghast-extension.zip" download="ghast-extension.zip">Download extension (.zip)</a>
            </div>
            <p>1. Unzip <code>ghast-extension.zip</code>. 2. Open <code>chrome://extensions</code> and turn on Developer mode. 3. Click Load unpacked and select the folder (in Firefox, use <code>about:debugging</code>).</p>
          </div>
          <div className="ext-item">
            <b>One-click bookmarklet</b>
            <p>No install needed: drag or copy this into your bookmarks bar to save any web page into Ghast in one click.</p>
            <div className="ext-acts">
              <a className="btn" href={bookmarklet} onClick={e => { e.preventDefault(); navigator.clipboard?.writeText(bookmarklet); toast('Bookmarklet copied'); }}>Save to Ghast</a>
              <button type="button" className="btn quiet" onClick={() => { navigator.clipboard?.writeText(bookmarklet); toast('Bookmarklet copied'); }}>Copy snippet</button>
            </div>
          </div>
          <div className="ext-item">
            <b>Phone share sheet</b>
            <p>Add Ghast to your home screen from your browser menu, then share any link, photo, or post straight into Ghast.</p>
          </div>
          <div className="ext-item">
            <b>Desktop app</b>
            <p>Double-tap ⌘ or Ctrl in any app to capture areas, videos, and screenshots locally. Unlimited library, always yours.</p>
          </div>
        </div>
        <div className="ext-foot">
          <button type="button" className="btn primary nc-go" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
