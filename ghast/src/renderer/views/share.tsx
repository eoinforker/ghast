import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppState, call, ghast, media } from '../api';
import { Icon, I, Mark } from '../parts';
import { Sheet } from './sheets';
import { ShareToTeam, useTeams } from './team';
import { mergePalettes } from '../../core/cover';
import { roomEntries, roomsOf } from '../../core/rooms';
import { can } from '../../core/teams';
import { byTime } from '../../core/types';
import { StoryCardSheet, formatItemCount } from '../story-card';
import './share.css';

import { How, ShareWhat, shareConfirm, whoCanSee } from '../../core/share';
export type { How, ShareWhat };
export { whoCanSee };

const REACH: { how: How; icon: string; name: string; says: string }[] = [
  { how: 'private', icon: I.lock, name: 'Only you', says: 'Private to your account' },
  { how: 'link', icon: I.link, name: 'Anyone with the link', says: 'Unlisted page' },
  { how: 'public', icon: I.globe, name: 'Public', says: 'Anyone can find it on your profile & Explore' },
];

type ShareProgress = { phase: 'prepare' | 'files' | 'page'; done: number; total: number };

/**
 * The one sharing sheet, for a collection, room, or standards page: status pill, visibility radios,
 * link controls, optional team sharing, and collapsed AI tools & MCP disclosure.
 */
export function ShareSheet({ state, what, title, how, url, busy, setHow, count, team, agents, extra, blocked, onAccount, onClose, toast }: {
  state: AppState; what: ShareWhat; title: string;
  /** Where its page stands now, and its address once it has one. */
  how: How; url?: string; busy?: boolean;
  /** Changes who can open it, once confirmed in the sheet; returns an error message if it fails. */
  setHow: (how: How) => Promise<string | void | null | undefined> | void;
  /** How many items go on its page, shown in the confirmation bar. */
  count?: number;
  /** Sharing it with a team, when supported. */
  team?: { what: 'project' | 'room'; refName: string };
  /** What AI tools can access, tucked inside the collapsed disclosure. */
  agents: React.ReactNode;
  /** Optional controls tied to the published page. */
  extra?: React.ReactNode;
  /** Reason publishing is unavailable (e.g. local-only or empty). */
  blocked?: string;
  onAccount: () => void; onClose: () => void; toast: (t: string) => void;
}) {
  const [teams, setTeams] = useState<string[]>([]);
  const mayShare = (useTeams(state) ?? []).some(t => can(t.role, 'share'));
  const [asking, setAsking] = useState<How | null>(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [prog, setProg] = useState<ShareProgress | null>(null);
  const [storyOpen, setStoryOpen] = useState(false);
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
  const ask = asking ? shareConfirm(what, asking, how, count) : null;
  const bare = url?.replace(/^https?:\/\//, '');
  const pct = prog && prog.total > 0 ? Math.min(100, Math.round((prog.done / prog.total) * 100)) : 0;
  const progLabel = !prog ? 'Preparing page…'
    : prog.phase === 'prepare' ? `Preparing ${prog.total || count || ''} items…`
    : prog.phase === 'files' ? `Uploading media (${prog.done}/${prog.total})`
    : 'Publishing page…';

  const storyData = useMemo(() => {
    const projectName = what === 'project' ? (team?.refName ?? title) : '';
    const project = projectName ? state.projects.find(p => p.name === projectName) : undefined;
    const room = what !== 'project'
      ? roomsOf(state.themes).find(r => (team?.refName && r.id === team.refName) || r.title === title)
      : undefined;
    const rawEntries = room
      ? roomEntries(room, state.entries).filter(e => !e.neverShare)
      : state.entries.filter(e => e.project === (project?.name ?? title) && !e.neverShare);
    const ranked = [...rawEntries].sort((a, b) => {
      const aCover = room?.cover && a.id === room.cover ? 1 : 0;
      const bCover = room?.cover && b.id === room.cover ? 1 : 0;
      if (aCover !== bCover) return bCover - aCover;
      const aStar = (a.favorite ? 2 : 0) + (a.pivot ? 1 : 0);
      const bStar = (b.favorite ? 2 : 0) + (b.pivot ? 1 : 0);
      if (aStar !== bStar) return bStar - aStar;
      return byTime(b, a);
    });
    const images = [...new Set(ranked.map(e => e.imageFile ? media(e.imageFile) : '').filter(Boolean))].slice(0, 6);
    const palette = mergePalettes(ranked.map(e => e.colours ?? []).filter(c => c.length > 0), 5);
    const notes = ranked
      .map(e => (e.rationale || e.body || e.title || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 3);
    const itemCount = count ?? rawEntries.length;
    return {
      images,
      palette,
      notes,
      note: (project?.about || room?.note || '').trim(),
      itemCount,
      subtitle: formatItemCount(itemCount),
      handle: state.account?.handle ?? '',
    };
  }, [what, team?.refName, title, state.projects, state.themes, state.entries, state.account?.handle, count]);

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

          <section className="sh-sec" aria-label="Instagram Story card">
            <button type="button" className="sh-story-btn" onClick={() => setStoryOpen(true)}>
              <span className="sh-story-ic"><Icon d={I.frame} size={14} /></span>
              <span className="sh-story-copy">
                <b>Story card</b>
                <em>9:16 Instagram Story PNG</em>
              </span>
              <span className="sh-story-go">Create</span>
            </button>
          </section>

          {team && state.account && mayShare && <section className="sh-sec" aria-labelledby="sh-teams">
            <h4 id="sh-teams">Teams</h4>
            <ShareToTeam bare state={state} what={team.what} refName={team.refName} title={title} toast={toast} onShared={setTeams} />
            <p className="sh-note">Shared privately from your copy.</p>
          </section>}

          {!(typeof matchMedia !== 'undefined' && matchMedia('(max-width: 640px)').matches) && <details className="sh-more">
            <summary>AI tools &amp; MCP</summary>
            <div className="sh-more-body">{agents}</div>
          </details>}
        </div>
      </Sheet>, document.querySelector('.app') ?? document.body)}
    <StoryCardSheet
      open={storyOpen}
      title={title}
      subtitle={storyData.subtitle}
      note={storyData.note}
      handle={storyData.handle}
      url={url}
      count={storyData.itemCount}
      images={storyData.images}
      notes={storyData.notes}
      palette={storyData.palette}
      onClose={() => setStoryOpen(false)}
      toast={toast}
    />
  </>;
}
