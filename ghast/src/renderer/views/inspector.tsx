import { useEffect, useState } from 'react';
import { findBacklinks, outgoingMentions } from '../../core/links';
import { Room, roomsWith } from '../../core/rooms';
import { sourceOf } from '../../core/story';
import { Entry, KIND_LABEL, displayTitle } from '../../core/types';
import { ago, call, fmtDay, media, onWeb, thumb } from '../api';
import { Mascot } from '../ghost';
import { Icon, I } from '../parts';

/**
 * Optional right-hand Inspector drawer (I / ⌘I): stays out of the way by default so the gallery leads, and opens
 * beside the grid whenever the person wants to inspect a block, write whys across a batch, or prep work for agents.
 */
export function Inspector({ entry, all, projects, rooms, onOpen, onClose, onMove, onRoom, onGo, toast }: {
  entry: Entry | null; all: Entry[]; projects: string[]; rooms: Room[];
  onOpen: (id: string) => void; onClose: () => void;
  onMove: (id: string, project: string) => void; onRoom: (id: string) => void;
  onGo: (id: string) => void; toast: (t: string) => void;
}) {
  const [title, setTitle] = useState(entry?.title ?? '');
  const [why, setWhy] = useState(entry?.rationale ?? '');
  useEffect(() => { setTitle(entry?.title ?? ''); setWhy(entry?.rationale ?? ''); }, [entry?.id, entry?.title, entry?.rationale]);

  if (!entry) {
    return (
      <aside className="inspector" aria-label="Inspector">
        <header className="ins-head">
          <span className="ins-k">Inspector</span>
          <button className="icon" onClick={onClose} aria-label="Close inspector" title="Close inspector (I)"><Icon d={I.close} size={14} /></button>
        </header>
        <div className="ins-empty">
          <Mascot size={48} />
          <p>Select a block to inspect its details, write a why, or prepare it for agents.</p>
        </div>
      </aside>
    );
  }

  const save = (patch: Partial<Entry>) => call('update', entry.id, patch);
  const saveWhy = () => { if (why !== entry.rationale) call('keepWhy', entry.id, why); };
  const mine = roomsWith(rooms, entry.id);
  const src = sourceOf(entry);
  const refs = outgoingMentions(entry, all);
  const cited = findBacklinks(entry, all);
  const recentProjects = [entry.project, ...projects.filter(p => p !== entry.project)].slice(0, 6);

  return (
    <aside className="inspector" aria-label={`Inspecting ${displayTitle(entry)}`}>
      <header className="ins-head">
        <span className="ins-k">Inspector</span>
        <div className="ins-head-acts">
          <button className="ins-open" onClick={() => onOpen(entry.id)} title="Open full view (Enter)">Full view</button>
          <button className="icon" onClick={onClose} aria-label="Close inspector" title="Close inspector (I)"><Icon d={I.close} size={14} /></button>
        </div>
      </header>
      <div className="ins-body">
        <div className="ins-pic">
          {entry.imageFile ? <img src={thumb(entry.imageFile, 320)} alt={displayTitle(entry)} loading="lazy" decoding="async" />
            : entry.mediaFile ? <video src={media(entry.mediaFile) + '#t=0.1'} muted playsInline preload="metadata" />
            : <div className="ins-words"><p>{(entry.body || entry.prompt || entry.link || displayTitle(entry)).slice(0, 220)}</p></div>}
        </div>

        <input className="ins-title" aria-label="Title" value={title} placeholder={displayTitle(entry)}
          onChange={e => setTitle(e.target.value)}
          onBlur={() => title !== entry.title && save({ title })}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />

        <label className="ins-why-wrap">
          <span className="ins-label">Why</span>
          <textarea className="ins-why" rows={3} aria-label="Why did you keep this?" placeholder="Why? In your words."
            value={why} onChange={e => setWhy(e.target.value)} onBlur={saveWhy}
            onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveWhy(); toast('Why kept'); } }} />
        </label>

        {entry.colours?.length ? (
          <div className="ins-sec">
            <span className="ins-label">Colours</span>
            <div className="f-swatches">
              {entry.colours.slice(0, 6).map(hex => (
                <button key={hex} type="button" className="f-swatch" style={{ background: hex }} title={`Copy ${hex}`} aria-label={`Copy colour ${hex}`}
                  onClick={() => { navigator.clipboard?.writeText(hex).catch(() => {}); toast(`Copied ${hex}`); }} />
              ))}
            </div>
          </div>
        ) : null}

        <div className="ins-sec">
          <span className="ins-label">For agents</span>
          <div className="ins-agent-row">
            <button className="btn primary" onClick={async () => { await call('copyContext', entry.project, [entry.id]); toast('Copied for your agent'); }}>
              <Icon d={I.agent} size={14} />Copy for agent
            </button>
            <button className={`btn quiet ins-share ${entry.neverShare ? 'off' : ''}`} aria-pressed={!!entry.neverShare}
              onClick={async () => { const next = !entry.neverShare; await save({ neverShare: next }); toast(next ? 'Hidden from agents and exports' : 'Available to agents'); }}>
              {entry.neverShare ? 'Never share' : 'Readable'}
            </button>
          </div>
        </div>

        <div className="ins-sec">
          <span className="ins-label">Project</span>
          <div className="saved-chips" role="radiogroup" aria-label="Project">
            {recentProjects.map(p => (
              <button key={p} role="radio" aria-checked={p === entry.project} className={p === entry.project ? 'on' : ''}
                onClick={() => { if (p !== entry.project) onMove(entry.id, p); }}>{p}</button>
            ))}
          </div>
        </div>

        {(mine.length > 0 || refs.length > 0 || cited.length > 0) && (
          <div className="ins-sec">
            <span className="ins-label">Connections</span>
            <div className="ins-links">
              {mine.map(r => <button key={r.id} className="ins-link" onClick={() => onRoom(r.id)}><span>{r.title}</span><em>Room</em></button>)}
              {refs.map(r => <button key={'m:' + r.id} className="ins-link" onClick={() => onGo(r.id)}><span>{displayTitle(r)}</span><em>Mentions</em></button>)}
              {cited.map(c => <button key={'c:' + c.id} className="ins-link" onClick={() => onGo(c.id)}><span>{displayTitle(c)}</span><em>Cited by</em></button>)}
            </div>
          </div>
        )}

        <dl className="meta ins-meta">
          {entry.embed?.author && <><dt>By</dt><dd>{entry.embed.author}</dd></>}
          {entry.sourceApp && <><dt>From</dt><dd>{entry.arena ? `Are.na · ${entry.arena.channel}` : entry.sourceApp}</dd></>}
          <dt>Kind</dt><dd>{KIND_LABEL[entry.kind]}</dd>
          <dt>Added</dt><dd>{fmtDay(entry.createdAt)} · {ago(entry.createdAt)}</dd>
          {entry.width && entry.height ? <><dt>Size</dt><dd>{entry.width} × {entry.height}</dd></> : null}
        </dl>

        {src && (src.href || !onWeb) && (
          <button className="btn quiet ins-src" onClick={() => src.href ? call('openExternal', src.href) : src.path && call('revealPath', src.path)}>
            <Icon d={I.out} size={13} />{src.href ? 'Open the real thing' : 'Show original file'}
          </button>
        )}
      </div>
    </aside>
  );
}
