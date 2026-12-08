import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AppState, call } from '../api';
import { Icon, I } from '../parts';
import { Sheet } from './sheets';
import { ShareToTeam, useTeams } from './team';
import { can } from '../../core/teams';
import './share.css';

import { How, ShareWhat, whoCanSee } from '../../core/share';
export type { How, ShareWhat };
export { whoCanSee };

const REACH: { how: How; icon: string; name: string; says: string }[] = [
  { how: 'private', icon: I.lock, name: 'Only you', says: 'Kept in your account. Nobody else can open it.' },
  { how: 'link', icon: I.link, name: 'Anyone with the link', says: 'One page to read, in no list and no search.' },
  { how: 'public', icon: I.globe, name: 'Anyone', says: 'One page to read, listed on your profile.' },
];

/**
 * The one sharing sheet, for a project, a room or a standards page: one sentence that says who can see it, then the
 * three things that decide it, in one place: who can open its page (with the link once there is one), which of your
 * teams have it, and what your agents are handed. It replaces the separate Share, Agents and Share-with-a-team controls.
 * Each caller keeps its own way of publishing (and its own words of warning); the sheet only asks for a reach.
 */
export function ShareSheet({ state, what, title, how, url, busy, setHow, team, agents, extra, blocked, onAccount, onClose, toast }: {
  state: AppState; what: ShareWhat; title: string;
  /** Where its page stands now, and its address once it has one. */
  how: How; url?: string; busy?: boolean;
  setHow: (how: How) => void;
  /** Sharing it with a team, when it can be (a project or a room; standards go with their room). */
  team?: { what: 'project' | 'room'; refName: string };
  /** What agents are handed, and the way to see it. */
  agents: React.ReactNode;
  /** Anything that belongs with the page, under the link (a project's process). */
  extra?: React.ReactNode;
  /** Why it can't go on a page at all, when it can't (kept on this computer only, or nothing in it yet). */
  blocked?: string;
  onAccount: () => void; onClose: () => void; toast: (t: string) => void;
}) {
  const [teams, setTeams] = useState<string[]>([]);
  const mayShare = (useTeams(state) ?? []).some(t => can(t.role, 'share'));
  const pick = (h: How) => { if (h === how || busy) return; if (h !== 'private' && !state.account) { onClose(); return onAccount(); } setHow(h); };
  const bare = url?.replace(/^https?:\/\//, '');
  // Drawn at the window's root, whatever opened it: a sheet inside a page's sticky bar or a view fading in would sit
  // under the add button and the dock.
  return createPortal(
    <Sheet title={`Share ${title}`} onClose={onClose}>
      <div className="sh">
        <p className="sh-who" role="status"><Icon d={how === 'public' ? I.globe : how === 'link' ? I.link : teams.length ? I.people : I.lock} size={18} />{whoCanSee(what, how, teams)}</p>

        <section className="sh-sec" aria-labelledby="sh-open">
          <h4 id="sh-open">Who can open its page</h4>
          {blocked ? <p className="sh-note">{blocked}</p> : <div className="sh-reach" role="radiogroup" aria-label="Who can open its page">
            {REACH.map(r => (
              <button key={r.how} role="radio" aria-checked={how === r.how} className={`sh-opt${how === r.how ? ' on' : ''}`} disabled={busy} onClick={() => pick(r.how)}>
                <span className="sh-ic"><Icon d={r.icon} size={15} /></span><span className="sh-t"><b>{r.name}</b><em>{r.says}</em></span><i className="sh-dot" aria-hidden />
              </button>
            ))}
          </div>}
          {busy && <p className="sh-note" role="status">Sending…</p>}
          {url && !busy && <div className="sh-link"><span className="sh-url" title={url}>{bare}</span>
            <button className="btn quiet" onClick={() => call('openExternal', url)}>Open</button>
            <button className="btn quiet sh-update" title="Send what has changed since" onClick={() => setHow(how)}>Update</button>
            <button className="btn" onClick={() => { call('copy', url); toast('Link copied'); }}><Icon d={I.copy} size={13} />Copy link</button></div>}
          {!state.account && !blocked && <p className="sh-note">A page is kept by your account. <button className="sh-inline" onClick={() => { onClose(); onAccount(); }}>Sign in</button> to give it one.</p>}
          {extra}
        </section>

        {team && state.account && mayShare && <section className="sh-sec" aria-labelledby="sh-teams">
          <h4 id="sh-teams">Your teams</h4>
          <ShareToTeam bare state={state} what={team.what} refName={team.refName} title={title} toast={toast} onShared={setTeams} />
          <p className="sh-note">A team reads it from your private copy. It stays yours.</p>
        </section>}

        <section className="sh-sec" aria-labelledby="sh-agents">
          <h4 id="sh-agents">Your agents</h4>
          {agents}
        </section>
      </div>
    </Sheet>, document.querySelector('.app') ?? document.body);
}
