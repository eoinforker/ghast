import { useEffect, useMemo, useState } from 'react';
import { mergePalettes } from '../../core/cover';
import { KEEPSAKES, Keepsake, KeepsakeKind, Connected, connectedLine, factsOf, keepsakesFrom, linkLabel, weeksEver } from '../../core/rewards';
import { Room } from '../../core/rooms';
import { buildStaticGarden } from '../../core/staticgarden';
import { Entry, PROFILE_FONTS, ProfileFont, byTime, own as ownEntriesOf, validProfileBanner, validProfileFont, validProfilePicture } from '../../core/types';
import { AppState, call, fmtDay, media, picture } from '../api';
import { AVATAR_PRESETS, Avatar, KeepsakeArt, cropAvatarFile } from '../avatar';
import { Block, Empty, Icon, I, Mark } from '../parts';
import { CoverArt } from '../cover';
import { StoryCardSheet, formatItemCount } from '../story-card';
import { PWork, WorkCards } from './process';

interface Via { handle: string; slug: string; id: string }
export interface PRoom { handle: string; name: string; slug: string; title: string; note: string; updatedAt: string; count: number; covers: string[] }
export interface PKept { id: string; title: string; kind: string; body: string; link: string; file: string; via?: Via; slug: string; room: string }
export interface PProfile {
  handle: string; name: string; bio: string; joined: string; followers?: number; following?: number; followed?: boolean; rooms: PRoom[];
  place?: string; link?: string; links?: string[]; pinned?: string[]; siteMode?: boolean; open?: { blocks: number; whys: number }; roomCount?: number;
  facts?: { kept: number; whys: number; rooms: number; since: string }; keepsakes?: { kind: string; at: string; title?: string }[];
  font?: ProfileFont; picture?: string; banner?: string;
  /** Public projects shown with their process, under Work. */
  work?: PWork[];
}
interface Fan { handle: string; name: string; since?: string; followed?: boolean }
export type PWhere = { at: 'person'; handle: string } | { at: 'room'; handle: string; slug: string } | { at: 'block'; handle: string; slug: string; id: string } | { at: 'process'; handle: string; slug: string } | { at: 'explore' };
type Tab = 'rooms' | 'kept' | 'following' | 'followers';

const pic = picture;
const HASH_RE = /^[a-f0-9]{64}$/;
const month = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' }); };
const dayOf = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

/** Center-crops and compresses any chosen banner/cover image file to 1200×380 JPEG (<= 280 KB). */
function cropBannerFile(file: File): Promise<string | null> {
  return new Promise(resolve => {
    if (!file || (file.type && !/^image\//.test(file.type))) return resolve(null);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const W = 1200, H = 380, c = document.createElement('canvas');
        c.width = W; c.height = H;
        const ctx = c.getContext('2d');
        if (!ctx) { URL.revokeObjectURL(url); return resolve(null); }
        const iw = img.naturalWidth || W, ih = img.naturalHeight || H;
        const scale = Math.max(W / iw, H / ih);
        const sw = W / scale, sh = H / scale;
        const sx = (iw - sw) / 2, sy = (ih - sh) / 2;
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
        let data = c.toDataURL('image/jpeg', 0.84);
        if (data.length > 265_000) data = c.toDataURL('image/jpeg', 0.72);
        if (data.length > 265_000) data = c.toDataURL('image/jpeg', 0.58);
        URL.revokeObjectURL(url);
        resolve(validProfileBanner(data) ? data : null);
      } catch {
        URL.revokeObjectURL(url);
        resolve(null);
      }
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

/** Reads one address from the service, for a tab that was opened. */
function useList<T>(path: string | null, tick = 0): { data: T | null; error: string | null } {
  const [s, set] = useState<{ key: string; data: T | null; error: string | null }>({ key: '', data: null, error: null });
  const key = `${path}#${tick}`;
  useEffect(() => {
    if (!path) return;
    let live = true;
    call('remote', path).then((r: any) => { if (live) set(r?.error ? { key, data: null, error: r.error } : { key, data: r, error: null }); });
    return () => { live = false; };
  }, [key]);
  return path && s.key === key ? { data: s.data, error: s.error } : { data: null, error: null };
}

/**
 * The shelf: firsts that happened, each a small drawn object with its date and the block it came from. Only what
 * has happened is here. There is no row of things still to earn, and with nothing on it there is no shelf.
 */
export function Shelf({ keepsakes, entries, onOpen, note }: { keepsakes: { kind: string; at: string; title?: string; entry?: string; room?: string }[]; entries?: Entry[]; onOpen?: (id: string) => void; note?: string }) {
  const list = keepsakes.filter(k => k.kind in KEEPSAKES);
  if (!list.length) return null;
  return (
    <section className="shelf" aria-label="Keepsakes">
      <h4 className="f-label">Keepsakes</h4>
      <ul>
        {list.map(k => {
          const what = KEEPSAKES[k.kind as KeepsakeKind], here = k.entry && entries?.some(e => e.id === k.entry) && onOpen;
          const inner = <><KeepsakeArt kind={k.kind as KeepsakeKind} /><b>{what.name}</b>{(k.kind === 'room' ? k.room ?? k.title : k.title) && <span>{k.kind === 'room' ? k.room ?? k.title : k.title}</span>}<small>{dayOf(k.at)}</small></>;
          return <li key={k.kind} title={what.says}>{here ? <button onClick={() => onOpen!(k.entry!)} aria-label={`${what.name}, ${dayOf(k.at)}${k.title ? `. Open ${k.title}` : ''}`}>{inner}</button> : <div>{inner}</div>}</li>;
        })}
      </ul>
      {note && <p className="quiet small">{note}</p>}
    </section>
  );
}

/**
 * Someone's page, yours or another person's: their banner, avatar, typeface voice, name, handle, bio, up to 5 links, and pinned Shelves.
 */
export function Profile({ p, mine, state, rooms, go, onAccount, onOpen, toast, again }: {
  p: PProfile | null; mine: boolean; state: AppState; rooms: Room[]; go: (w: PWhere) => void; onAccount: () => void; onOpen: (id: string) => void; toast: (t: string) => void; again: () => void;
}) {
  const signedIn = !!state.account, handle = p?.handle ?? state.account?.handle ?? '';
  const [tab, setTab] = useState<Tab>('rooms');
  const [editing, setEditing] = useState(false);
  // What this account chose to show. A choice made for another account on this computer is not this one's.
  const chose = state.settings.profile, shown = chose && (!signedIn || !chose.handle || chose.handle === state.account?.handle) ? chose : {} as NonNullable<AppState['settings']['profile']>;
  const prof = mine ? state.settings.profile : undefined;
  const resolvedFont = (): ProfileFont => {
    if (p?.font && validProfileFont(p.font)) return p.font;
    if (mine && shown.font && validProfileFont(shown.font)) return shown.font;
    return 'diatype';
  };
  const resolvedPicSrc = () => {
    if (mine && prof?.picture && validProfilePicture(prof.picture)) return prof.picture;
    if (p?.picture && HASH_RE.test(p.picture)) return pic(p.picture);
    return '';
  };
  const resolvedBannerSrc = () => {
    if (mine && prof?.banner && validProfileBanner(prof.banner)) return prof.banner;
    if (p?.banner && HASH_RE.test(p.banner)) return pic(p.banner);
    return '';
  };
  const initialLinks = () => {
    const raw = [...(p?.links ?? []), ...(p?.link ? [p.link] : []), ...(!p && mine ? (shown.links ?? []) : [])].filter((u, i, a) => u && a.indexOf(u) === i).slice(0, 5);
    return raw.length ? raw : [''];
  };
  const makeDraft = () => ({
    name: p?.name ?? (mine ? prof?.name : undefined) ?? state.account?.name ?? '',
    bio: p?.bio ?? (mine ? shown.note : undefined) ?? '',
    place: p?.place ?? '',
    links: initialLinks(),
    pinned: p?.pinned ?? (mine ? (shown.shelves ?? []) : []),
    showFacts: !!shown.showFacts,
    showKeepsakes: !!shown.showKeepsakes,
    siteMode: !!(p?.siteMode ?? shown.siteMode),
    font: resolvedFont(),
    bannerPreview: resolvedBannerSrc(),
    bannerPatch: undefined as string | undefined,
    picturePreview: resolvedPicSrc(),
    picturePatch: undefined as string | undefined,
    avatarPreset: prof?.avatarPreset ?? '',
  });
  const [f, setF] = useState(makeDraft);
  const [busy, setBusy] = useState(false);
  const reset = () => setF(makeDraft());
  useEffect(() => { if (!editing) reset(); }, [p?.name, p?.bio, p?.place, p?.link, p?.font, p?.picture, p?.banner, JSON.stringify(p?.links ?? []), JSON.stringify(p?.pinned ?? []), p?.siteMode, shown.showFacts, shown.showKeepsakes, shown.siteMode, shown.font, shown.note, prof?.picture, prof?.banner, prof?.avatarPreset]);

  // Your own facts are read from the archive here. Someone else's are what they chose to show, or else what their public rooms show.
  const own = useMemo(() => mine ? { ...factsOf(state.entries, rooms), weeks: weeksEver(state.entries, state.settings.tended) } : null, [mine, state.entries, rooms, state.settings.tended]);
  const keepsakes: Keepsake[] = useMemo(() => mine ? keepsakesFrom(state.settings.keepsakes) : [], [mine, state.settings.keepsakes]);
  const kept = own ? own.kept : p?.facts ? p.facts.kept : p?.open?.blocks ?? 0;
  const facts: [string, string, string?][] = own
    ? [['Items kept', own.kept.toLocaleString()], ['Notes written', own.whys.toLocaleString()], ['Collections', own.rooms.toLocaleString()], ['Since', month(own.since) || 'Today']]
    : p?.facts ? [['Items kept', p.facts.kept.toLocaleString()], ['Notes written', p.facts.whys.toLocaleString()], ['Collections', p.facts.rooms.toLocaleString()], ['Since', month(p.facts.since) || month(p.joined)]]
    : [['Public items', (p?.open?.blocks ?? 0).toLocaleString()], ['Notes', (p?.open?.whys ?? 0).toLocaleString()], ['Collections', String(p?.roomCount ?? p?.rooms.length ?? 0)], ['Here since', month(p?.joined ?? '')]];
  const showFactGrid = mine ? Boolean(shown.showFacts) : Boolean(p?.facts);

  const pickBanner = async (file?: File) => {
    if (!file) return;
    const data = await cropBannerFile(file);
    if (!data) return toast('Couldn’t read that image. Try a JPEG, PNG, or WebP.');
    setF(cur => ({ ...cur, bannerPreview: data, bannerPatch: data }));
  };
  const pickAvatar = async (file?: File) => {
    if (!file) return;
    const data = await cropAvatarFile(file);
    if (!data) return toast('Couldn’t read that photo. Try a JPEG, PNG, or WebP.');
    setF(cur => ({ ...cur, picturePreview: data, picturePatch: data, avatarPreset: '' }));
  };

  const save = async () => {
    setBusy(true);
    const cleanLinks = f.links.map(x => x.trim()).filter(Boolean).slice(0, 5);
    if (signedIn && p) {
      const r = await call('saveProfile', f.name.trim(), f.bio.trim(), {
        place: f.place, link: cleanLinks[0] ?? '', links: cleanLinks, pinned: f.pinned,
        showFacts: f.showFacts, showKeepsakes: f.showKeepsakes, siteMode: f.siteMode,
        font: f.font, avatarPreset: f.avatarPreset,
        ...(f.picturePatch !== undefined ? { picture: f.picturePatch } : {}),
        ...(f.bannerPatch !== undefined ? { banner: f.bannerPatch } : {}),
      });
      setBusy(false);
      if (r?.error) return toast(r.error);
      setEditing(false); toast('Your page is updated'); again();
      return;
    }
    await call('saveSettings', {
      profile: {
        name: f.name.trim(), note: f.bio.trim(), links: cleanLinks, font: f.font,
        avatarPreset: f.avatarPreset,
        ...(f.picturePatch !== undefined ? { picture: f.picturePatch } : {}),
        ...(f.bannerPatch !== undefined ? { banner: f.bannerPatch } : {}),
      },
    });
    setBusy(false);
    setEditing(false); toast('Profile updated');
  };
  const cancel = () => { setEditing(false); reset(); };
  const exportGarden = (label: string) => {
    const html = buildStaticGarden({ title: `${label}’s garden`, bio: p?.bio ?? '', handle: handle || undefined, entries: state.entries, rooms });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${(handle || 'ghast-garden').replace(/[^a-z0-9_-]/gi, '-')}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Static garden downloaded');
  };

  const localKept = useMemo(() => mine ? state.entries.filter(e => e.via).sort(byTime).reverse() : [], [mine, state.entries]);
  const theirs = useList<{ blocks: PKept[] }>(!mine && tab === 'kept' && p ? `/api/kept/${p.handle}` : null);
  const following = useList<{ people: Fan[] }>(mine && signedIn && tab === 'following' ? '/api/following' : null);
  const fans = useList<{ people: Fan[] }>(mine && signedIn && tab === 'followers' ? '/api/followers' : null);
  const tabs: [Tab, string][] = mine ? [['rooms', 'Collections'], ['kept', 'Saved'], ['following', 'Following'], ['followers', 'Followers']] : [['rooms', 'Collections'], ['kept', 'Saved']];
  const sortedRooms = useMemo(() => [...(p?.rooms ?? [])].sort((a, b) => {
    const aInbox = a.slug.toLowerCase() === 'inbox' ? 1 : 0;
    const bInbox = b.slug.toLowerCase() === 'inbox' ? 1 : 0;
    if (aInbox !== bInbox) return aInbox - bInbox;
    return (b.count ?? 0) - (a.count ?? 0);
  }), [p?.rooms]);
  const publicBase = state.account?.url || state.serviceURL || '';
  const name = p?.name ?? (mine ? prof?.name : undefined) ?? state.account?.name ?? 'You';
  const bio = p?.bio ?? (mine ? shown.note : undefined) ?? '';
  const shownLinks = [...(p?.links ?? []), ...(p?.link ? [p.link] : []), ...(!p && mine ? (shown.links ?? []) : [])].filter((u, i, a) => u && a.indexOf(u) === i).slice(0, 5);
  const activeFont: ProfileFont = editing ? f.font : resolvedFont();
  const bannerSrc = editing ? f.bannerPreview : resolvedBannerSrc();
  const avatarSrc = editing ? f.picturePreview : resolvedPicSrc();
  const avatarPreset = editing ? f.avatarPreset : prof?.avatarPreset;
  const activePreset = avatarSrc ? '' : (avatarPreset || (handle ? '' : 'mono:paper'));
  const togglePin = (slug: string) => setF(cur => ({ ...cur, pinned: cur.pinned.includes(slug) ? cur.pinned.filter(x => x !== slug) : [...cur.pinned, slug].slice(0, 8) }));

  const renderAvatar = (size: number) => avatarSrc && !validProfilePicture(avatarSrc)
    ? <img className="avatar avatar-photo" src={avatarSrc} width={size} height={size} alt={`${name}’s picture`} draggable={false} />
    : <Avatar handle={handle} kept={kept} size={size} picture={avatarSrc || undefined} preset={avatarPreset} name={mine ? (f.name || prof?.name || p?.name || state.account?.name) : p?.name} />;

  const profileUrl = handle && publicBase ? `${publicBase.replace(/\/$/, '')}/${handle}` : '';
  const hasUserCollections = state.projects.some(pr => !pr.archived && !pr.example);
  const [storyOpen, setStoryOpen] = useState(false);
  const canMakeStoryCard = mine && (kept > 0 || sortedRooms.length > 0 || hasUserCollections);
  const profileStory = useMemo(() => {
    if (!mine) return { images: [] as string[], palette: [] as string[], notes: [] as string[], subtitle: '' };
    const entries = ownEntriesOf(state.entries).filter(e => !e.neverShare);
    const ranked = [...entries].sort((a, b) => {
      const aStar = (a.favorite ? 2 : 0) + (a.pivot ? 1 : 0);
      const bStar = (b.favorite ? 2 : 0) + (b.pivot ? 1 : 0);
      if (aStar !== bStar) return bStar - aStar;
      return byTime(b, a);
    });
    const localImages = ranked.map(e => e.imageFile ? media(e.imageFile) : '').filter(Boolean);
    const coverImages = sortedRooms.flatMap(r => r.covers).map(pic).filter(Boolean);
    const images = [...new Set([...localImages, ...coverImages])].slice(0, 6);
    const palette = mergePalettes(ranked.map(e => e.colours ?? []).filter(c => c.length > 0), 5);
    const notes = ranked
      .map(e => (e.rationale || e.body || e.title || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 3);
    const collectionCount = own?.rooms ?? sortedRooms.length;
    const parts: string[] = [];
    if (kept > 0) parts.push(formatItemCount(kept));
    if (collectionCount > 0) parts.push(`${collectionCount.toLocaleString()} ${collectionCount === 1 ? 'collection' : 'collections'}`);
    return { images, palette, notes, subtitle: parts.join(' · ') };
  }, [mine, state.entries, sortedRooms, own?.rooms, kept]);
  const shareProfile = async () => {
    if (!profileUrl) {
      if (mine && !signedIn) return onAccount();
      return toast('Sign in to get a shareable profile link');
    }
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    if (nav && 'share' in nav && typeof nav.share === 'function' && typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) {
      try { await nav.share({ title: name, url: profileUrl }); return; } catch { /* cancelled or unsupported */ }
    }
    try { await navigator.clipboard.writeText(profileUrl); toast('Profile link copied'); }
    catch { call('openExternal', profileUrl); }
  };
  const openSettings = () => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ',', metaKey: true, bubbles: true, cancelable: true }));
  };
  const openLibrary = () => {
    document.querySelector<HTMLButtonElement>('.dock .tile.lib')?.click();
  };
  const openCreate = () => {
    document.querySelector<HTMLButtonElement>('.fab')?.click();
  };

  return <div className="pf-shell">
    <header className="room-head person pf-head" data-font={activeFont}>
      {!editing && (
        <div className="pf-top-bar">
          {profileUrl || mine ? (
            <button type="button" className="pf-circle-btn" onClick={shareProfile} aria-label={mine ? 'Share profile link' : `Share @${handle}’s link`} title="Share link">
              <Icon d={I.share} size={17} />
            </button>
          ) : <span />}
          {mine && (
            <button type="button" className="pf-circle-btn" onClick={openSettings} aria-label="Settings" title="Settings">
              <Icon d={I.gear} size={17} />
            </button>
          )}
        </div>
      )}
      {!editing && bannerSrc && (
        <div className="pf-banner">
          <img src={bannerSrc} alt="" draggable={false} />
        </div>
      )}
      <div className="pf-who">
        {editing ? (
          <form className="me-edit" onSubmit={e => { e.preventDefault(); if ((f.name.trim() || !signedIn) && !busy) save(); }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } }}>
            <div className="pf-edit-bar">
              <button type="button" className="pf-circle-btn" onClick={cancel} aria-label="Back" title="Back">
                <Icon d={I.left} size={16} />
              </button>
              <h3>Edit profile</h3>
              <button type="submit" className="btn primary pf-edit-done" disabled={(signedIn && !f.name.trim()) || busy}>
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>

            <div className="pf-card-sec pf-banner-sec">
              <div className="pf-field-head"><span>Cover image</span><em>16:5 banner</em></div>
              <div className="pf-card">
                <div className={`pf-banner-pick ${f.bannerPreview ? 'has-img' : ''}`}>
                  {f.bannerPreview ? <img src={f.bannerPreview} alt="Cover preview" draggable={false} /> : <span className="pf-banner-empty">Optional editorial cover above your profile</span>}
                </div>
                <div className="pf-file-row">
                  <label className="btn pf-file-btn">
                    {f.bannerPreview ? 'Replace banner' : 'Upload banner'}
                    <input type="file" accept="image/*" className="pf-file-in" onChange={e => { pickBanner(e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                  {f.bannerPreview && <button type="button" className="btn quiet pf-touch" onClick={() => setF(cur => ({ ...cur, bannerPreview: '', bannerPatch: '' }))}>Remove banner</button>}
                </div>
              </div>
            </div>

            <div className="pf-card-sec pf-av-sec">
              <div className="pf-field-head"><span>Picture</span><em>Photo or monogram</em></div>
              <div className="pf-card">
                <div className="pf-av-row">
                  <div className="pf-av-prev">{renderAvatar(64)}</div>
                  <div className="pf-av-ctrls">
                    <div className="pf-file-row">
                      <label className="btn pf-file-btn">
                        {f.picturePreview ? 'Replace photo' : 'Upload photo'}
                        <input type="file" accept="image/*" className="pf-file-in" onChange={e => { pickAvatar(e.target.files?.[0]); e.target.value = ''; }} />
                      </label>
                      {f.picturePreview && <button type="button" className="btn quiet pf-touch" onClick={() => setF(cur => ({ ...cur, picturePreview: '', picturePatch: '' }))}>Remove</button>}
                    </div>
                    <div className="pf-av-presets" role="group" aria-label="Monogram tones">
                      {AVATAR_PRESETS.map(opt => (
                        <button key={opt.id} type="button" className={`pf-av-opt ${activePreset === opt.id ? 'on' : ''}`}
                          aria-label={opt.label} aria-pressed={activePreset === opt.id} title={opt.label}
                          onClick={() => setF(cur => ({ ...cur, picturePreview: '', picturePatch: '', avatarPreset: opt.id }))}>
                          <Avatar handle="" kept={0} size={30} preset={opt.id} name={f.name || handle} />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="pf-card-sec pf-font-sec">
              <div className="pf-field-head"><span>Typeface</span><em>Headline &amp; bio voice</em></div>
              <div className="pf-font-grid" role="group" aria-label="Profile typeface">
                {PROFILE_FONTS.map(opt => {
                  const on = f.font === opt.id;
                  return (
                    <button key={opt.id} type="button" className={`pf-font-opt ${on ? 'on' : ''}`} data-font={opt.id} aria-pressed={on}
                      onClick={() => setF(cur => ({ ...cur, font: opt.id }))}>
                      <span className="pf-font-aa" aria-hidden="true">Aa</span>
                      <strong>{opt.name}</strong>
                      <small>{opt.note}</small>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="pf-field">
              <span className="pf-field-head"><span>Name</span>{signedIn && handle && <em>@{handle}</em>}</span>
              <input className="pf-input pf-input-name" autoFocus value={f.name} maxLength={80} placeholder="Your name" onChange={e => setF({ ...f, name: e.target.value })} />
            </label>
            <label className="pf-field">
              <span className="pf-field-head"><span>Bio</span><span className={`pf-bio-count ${f.bio.length >= 380 ? 'near' : ''}`} aria-live="polite">{f.bio.length}/400</span></span>
              <textarea className="pf-input pf-textarea" value={f.bio} maxLength={400} rows={3} placeholder="A line or two, in your own words. Optional." onChange={e => setF({ ...f, bio: e.target.value })} />
            </label>
            {signedIn && (
              <label className="pf-field">
                <span className="pf-field-head"><span>Where you’re from</span><em>Optional</em></span>
                <input className="plain pf-input" value={f.place} maxLength={60} placeholder="A city, a studio" onChange={e => setF({ ...f, place: e.target.value })} />
              </label>
            )}
            <div className="pf-card-sec me-links">
              <div className="pf-field-head"><span>Links</span><em>Up to 5</em></div>
              <div className="pf-card me-links-card">
                {f.links.map((u, idx) => (
                  <div key={idx} className="me-link-row">
                    <span className="me-link-ico" aria-hidden="true"><Icon d={idx === 0 ? I.globe : I.link} size={16} /></span>
                    <input className="plain" value={u} maxLength={200} spellCheck={false} placeholder={idx === 0 ? 'example.com' : 'Add another URL'} onChange={e => setF(cur => ({ ...cur, links: cur.links.map((x, i) => i === idx ? e.target.value : x) }))} />
                    {f.links.length > 1 && <button type="button" className="icon pf-link-del" aria-label="Remove link" onClick={() => setF(cur => ({ ...cur, links: cur.links.filter((_, i) => i !== idx) }))}><Icon d={I.close} size={12} /></button>}
                  </div>
                ))}
              </div>
              {f.links.length < 5 && <button type="button" className="link me-add-link" onClick={() => setF(cur => ({ ...cur, links: [...cur.links, ''] }))}>+ Add another link</button>}
            </div>
            {(p?.rooms.length ?? 0) > 0 && (
              <div className="pf-card-sec me-shelves">
                <div className="pf-field-head"><span>Pinned shelves</span><em>Shown first on your page</em></div>
                <div className="pf-card">
                  <div className="me-shelf-chips">
                    {p!.rooms.map(r => {
                      const on = f.pinned.includes(r.slug);
                      return <button key={r.slug} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => togglePin(r.slug)}>{r.title}</button>;
                    })}
                  </div>
                </div>
              </div>
            )}
            {signedIn && (
              <div className="pf-card-sec">
                <div className="pf-field-head"><span>Public page</span><em>What visitors see</em></div>
                <div className="pf-card me-show">
                  <button type="button" role="switch" aria-checked={f.showFacts} className={`st-switch ${f.showFacts ? 'on' : ''}`} onClick={() => setF({ ...f, showFacts: !f.showFacts })}><span>Show archive counts on your public page<small>{f.showFacts ? 'Items kept, collections, and join date appear on your page.' : 'Off: your page stays calm and minimal.'}</small></span><i /></button>
                  <button type="button" role="switch" aria-checked={f.showKeepsakes} className={`st-switch ${f.showKeepsakes ? 'on' : ''}`} onClick={() => setF({ ...f, showKeepsakes: !f.showKeepsakes })}><span>Show your keepsakes<small>{f.showKeepsakes ? 'Each with its date and the title of the item it came from.' : 'Off: the shelf is yours alone.'}</small></span><i /></button>
                  <button type="button" role="switch" aria-checked={f.siteMode} className={`st-switch ${f.siteMode ? 'on' : ''}`} onClick={() => setF({ ...f, siteMode: !f.siteMode })}><span>Show as a standalone site<small>{f.siteMode ? 'Hides Ghast’s Explore bar so your address reads as your own digital garden.' : 'Off: shown with Ghast’s Explore navigation.'}</small></span><i /></button>
                </div>
              </div>
            )}
            <div className="row pf-save-row">
              <button className="btn primary pf-touch" disabled={(signedIn && !f.name.trim()) || busy}>{busy ? 'Saving…' : 'Save'}</button>
              <button type="button" className="btn quiet pf-touch" onClick={cancel}>Cancel</button>
              {signedIn && <span className="quiet small">Shown on your public page. Your handle, @{handle}, stays as it is.</span>}
            </div>
          </form>
        ) : (
          <div className="pf-words">
            <div className="pf-hero">
              {renderAvatar(72)}
              <div className="pf-id">
                <h2>{name}</h2>
                {handle && <span className="pf-handle">@{handle}</span>}
              </div>
            </div>
            {bio ? <p className="g-note">{bio}</p> : mine && signedIn && p && <p className="g-note none">Add a short line about your work.</p>}
            {(p?.place || shownLinks.length > 0) && <p className="pf-from">{p?.place && <span>{p.place}</span>}{shownLinks.map(u => <button key={u} className="link" onClick={() => call('openExternal', /^https?:\/\//i.test(u) ? u : `https://${u}`)}>{linkLabel(u)}</button>)}</p>}
            {!showFactGrid && (
              <p className="pf-summary">
                {mine
                  ? `${sortedRooms.length} ${sortedRooms.length === 1 ? 'public collection' : 'public collections'} · ${kept.toLocaleString()} ${kept === 1 ? 'item' : 'items'}`
                  : p
                    ? `${sortedRooms.length} ${sortedRooms.length === 1 ? 'collection' : 'collections'}${(p.open?.blocks ?? 0) > 0 ? ` · ${(p.open?.blocks ?? 0).toLocaleString()} items` : ''}${p.joined ? ` · since ${month(p.joined)}` : ''}`
                    : ''}
              </p>
            )}
            {mine && !signedIn && <p className="quiet pf-local">This page is on this device only. Sign in to claim a handle and shareable garden link.</p>}
            <div className="row pf-acts">
              {mine ? (
                signedIn ? (
                  <>
                    {p && publicBase && <button className="btn primary" onClick={() => call('openExternal', `${publicBase}/${p.handle}`)}><Icon d={I.out} size={14} />Public page</button>}
                    {p && <button className="btn" onClick={() => setEditing(true)}>Edit profile</button>}
                    {!p && <button className="btn" onClick={() => setEditing(true)}>Edit profile</button>}
                  </>
                ) : (
                  <>
                    <button className="btn primary" onClick={onAccount}>Sign in</button>
                    <button className="btn" onClick={() => setEditing(true)}>Edit profile</button>
                  </>
                )
              ) : (
                <>
                  <button className={`btn ${p?.followed ? '' : 'primary'}`} onClick={async () => { if (!signedIn) return onAccount(); const r = await call('follow', p!.handle, !p!.followed); if (r?.error) toast(r.error); again(); }}>{p?.followed ? 'Following' : 'Follow'}</button>
                  {p && publicBase && <button className="btn" onClick={() => call('openExternal', `${publicBase}/${p.handle}`)}><Icon d={I.out} size={14} />Open garden</button>}
                </>
              )}
              {canMakeStoryCard && (
                <button type="button" className="btn quiet pf-story" onClick={() => setStoryOpen(true)}>
                  <Icon d={I.frame} size={13} />Story card
                </button>
              )}
              {mine && <button className="btn quiet pf-export" onClick={() => exportGarden(name)}>Export HTML</button>}
            </div>
          </div>
        )}
      </div>
    </header>

    {showFactGrid && <dl className="pf-facts">{facts.map(([k, v, tip]) => <div key={k} title={tip}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}

    {mine ? <Shelf keepsakes={keepsakes} entries={state.entries} onOpen={onOpen} note={signedIn ? (shown.showKeepsakes ? 'Shown on your public page.' : 'Only you see the shelf.') : undefined} />
      : <Shelf keepsakes={p?.keepsakes ?? []} />}

    {p && (signedIn || !mine) && <WorkCards handle={p.handle} work={p.work ?? []} mine={mine} open={slug => go({ at: 'process', handle: p.handle, slug })} />}

    <nav className="pf-tabs" role="tablist" aria-label={`${name}’s page`}>
      {tabs.map(([id, label]) => (
        <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
          {label}{id === 'rooms' && sortedRooms.length > 0 ? <em className="pf-tab-n">{sortedRooms.length}</em> : null}
        </button>
      ))}
    </nav>

    {tab === 'rooms' && (sortedRooms.length ? <section className="chans">{sortedRooms.map(r => (
        <div className="chan" key={r.slug}>
          <button className="chan-card cover-card room-card" onClick={() => go({ at: 'room', handle: r.handle, slug: r.slug })}>
            <CoverArt seed={`${r.handle}/${r.slug}`} files={r.covers} src={pic} empty="" />
            <span className="cc-body"><b>{r.title}</b><span className="cc-meta">{r.count} item{r.count === 1 ? '' : 's'}</span></span>
          </button>
        </div>))}</section>
      : (
        <div className="pf-empty-card" role="region" aria-label="No public collections yet">
          <div className="pf-empty-mark" aria-hidden="true">
            <Mark size={30} mood="curious" />
          </div>
          <h3>{mine ? 'No public collections yet' : 'Nothing public here yet'}</h3>
          <p>
            {mine
              ? (signedIn
                  ? 'Open any collection and choose Share to publish it here.'
                  : 'Collections stay private until you sign in and publish them.')
              : `${name} hasn’t published a public collection yet.`}
          </p>
          {mine && (
            signedIn ? (
              <button type="button" className="btn pf-empty-cta" onClick={() => { if (hasUserCollections) openLibrary(); else openCreate(); }}>
                {hasUserCollections ? 'Share a collection' : 'Create collection'}
              </button>
            ) : (
              <button type="button" className="btn primary pf-empty-cta" onClick={onAccount}>
                Sign in to publish
              </button>
            )
          )}
        </div>
      ))}

    {tab === 'kept' && (mine
      ? (localKept.length ? <><p className="quiet small pf-note">What you kept from other people, marked with whose it was. Only what sits in a public room of yours is on your page.</p><div className="blocks">{localKept.map(e => <Block key={e.id} entry={e} onClick={() => onOpen(e.id)} />)}</div></>
        : <Empty title="Nothing kept from anyone yet"><p className="quiet">Open a block in someone’s public room and choose Keep. A copy lands in your archive, marked as theirs.</p></Empty>)
      : theirs.error ? <p className="quiet pf-note">{theirs.error}</p>
      : !theirs.data ? <p className="quiet pf-note">Fetching…</p>
      : theirs.data.blocks.length ? <div className="blocks">{theirs.data.blocks.map(b => (
          <figure className="block" key={b.slug + b.id} tabIndex={0} onClick={() => go({ at: 'block', handle: p!.handle, slug: b.slug, id: b.id })} onKeyDown={e => { if (e.key === 'Enter') go({ at: 'block', handle: p!.handle, slug: b.slug, id: b.id }); }}>
            <div className="b-pic">{b.file ? <img src={pic(b.file)} loading="lazy" alt={b.title} draggable={false} /> : <div className="b-words"><span className="k">{b.kind}</span><p>{(b.body || b.link || b.title).slice(0, 260)}</p></div>}</div>
            <figcaption><span className="t">{b.title}</span><span className="pf-via">{b.via ? `from @${b.via.handle} · ` : ''}in {b.room}</span></figcaption>
          </figure>))}</div>
      : <Empty title="Nothing kept from anyone else is public here" />)}

    {tab === 'following' && (!signedIn ? <Empty title="Following needs an account"><p className="quiet">It is a list you make yourself, kept against an account.</p></Empty>
      : following.error ? <p className="quiet pf-note">{following.error}</p> : !following.data ? <p className="quiet pf-note">Fetching…</p>
      : following.data.people.length ? <section className="fans following"><div className="line-chips">{following.data.people.map(x => <button key={x.handle} className="chip" onClick={() => go({ at: 'person', handle: x.handle })}>{x.name}<span>@{x.handle}</span></button>)}</div><p className="quiet small">Only you see this list.</p></section>
      : <Empty title="This is empty on purpose"><p className="quiet">Ghast won’t suggest people to fill it. Follow someone from their page and they are listed here.</p></Empty>)}

    {tab === 'followers' && (!signedIn ? <Empty title="Followers need an account"><p className="quiet">Nobody can follow a page that is only on this computer.</p></Empty>
      : fans.error ? <p className="quiet pf-note">{fans.error}</p> : !fans.data ? <p className="quiet pf-note">Fetching…</p>
      : fans.data.people.length ? <section className="fans"><div className="line-chips">{fans.data.people.map(x => <button key={x.handle} className="chip" onClick={() => go({ at: 'person', handle: x.handle })} title={`${x.since ? `Since ${fmtDay(x.since)}` : ''}${x.followed ? ' · you follow them too' : ''}`}>{x.name}<span>@{x.handle}{x.followed ? ' · you follow them' : ''}</span></button>)}</div><p className="quiet small">Only you see this list.</p></section>
      : <Empty title="Nobody yet"><p className="quiet">When someone follows you, they are listed here, for you alone.</p></Empty>)}

    {canMakeStoryCard && (
      <StoryCardSheet
        open={storyOpen}
        title={name}
        subtitle={profileStory.subtitle}
        note={bio}
        handle={handle}
        url={profileUrl || undefined}
        count={kept}
        images={profileStory.images}
        notes={profileStory.notes}
        palette={profileStory.palette}
        onClose={() => setStoryOpen(false)}
        toast={toast}
      />
    )}
  </div>;
}

/**
 * Said once: someone connected one of your public blocks into a room of their own. A line each, with their words
 * in the serif if they wrote any. It is here this once and not again, and nothing is counted.
 */
export function ConnectedLines({ list, go }: { list: Connected[]; go: (w: PWhere) => void }) {
  if (!list.length) return null;
  return (
    <section className="connected" aria-label="Connected since you were last here">
      {list.map(c => (
        <button key={c.id} onClick={() => go({ at: 'block', handle: c.handle, slug: c.slug, id: c.block })}>
          <span>{connectedLine(c)}</span>{c.words.trim() && <em>{c.words.trim()}</em>}
        </button>
      ))}
    </section>
  );
}
