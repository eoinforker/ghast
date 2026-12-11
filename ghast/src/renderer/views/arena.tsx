import { useEffect, useRef, useState } from 'react';
import { ArenaProgress, ArenaSkipped, ArenaSummary, channelSlug, summaryLine } from '../../core/arena';
import { AppState, call, ghast } from '../api';
import { Choose, Icon, I, Mark } from '../parts';
import { Sheet } from './sheets';
import './arena.css';

const SKIP_LABEL: Record<ArenaSkipped['reason'], string> = {
  picture: 'Image couldn’t load',
  channel: 'Connected sub-channel (non-visual)',
  pending: 'Unsupported or unfinished block',
  already: 'Already in your library',
};

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * A channel from Are.na, brought into the current collection (or a new one):
 * paste its address, choose whether descriptions become whys, and see every
 * item that couldn't come over if anything was skipped.
 */
export function ArenaSheet({ state, project, initialChannel, onClose, onOpen, toast }: {
  state: AppState; project?: string | null; initialChannel?: string; onClose: () => void; onOpen: (project: string) => void; toast: (t: string) => void;
}) {
  const names = state.projects.filter(p => !p.archived && !p.example).map(p => p.name);
  const initialInto = project && names.includes(project) ? project : '';
  const [channel, setChannel] = useState(initialChannel ?? '');
  const [token, setToken] = useState('');
  const [into, setInto] = useState(initialInto);
  const [userPicked, setUserPicked] = useState(false);
  const [asWhy, setAsWhy] = useState(true);
  const [error, setError] = useState('');
  const [run, setRun] = useState<ArenaProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ArenaSummary | null>(null);
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  useEffect(() => { if (initialChannel) setChannel(initialChannel); }, [initialChannel]);
  useEffect(() => ghast.on('arena:progress', (p: ArenaProgress) => { if (live.current) setRun(p); }), []);

  const slug = channelSlug(channel);
  // Only auto-select a previous target project if the user wasn't already inside a specific collection and hasn't manually picked.
  const before = slug ? state.entries.find(e => e.arena?.channel === slug)?.project : undefined;
  const sameName = slug ? names.find(n => slugify(n) === slug) : undefined;
  useEffect(() => {
    if (!initialInto && !userPicked && before && names.includes(before)) setInto(before);
  }, [before, initialInto, userPicked]);

  const chooseInto = (v: string) => { setUserPicked(true); setInto(v); };

  const go = async () => {
    if (!slug || busy) return;
    setBusy(true); setError(''); setRun(null);
    const r = await call<ArenaSummary | { error: string }>('importArena', channel.trim(), token.trim(), into || null, asWhy);
    if (!live.current) { if ('error' in r) toast(r.error); else toast(summaryLine(r)); return; }
    setBusy(false);
    if ('error' in r) return setError(r.error);
    setToken('');
    setDone(r);
  };
  const close = () => { if (busy) call('cancelArena'); onClose(); };

  if (done) {
    const notable = (done.skipped ?? []).filter(s => s.reason !== 'already');
    const skippedCount = (done.channels ?? 0) + (done.failed ?? 0);
    return (
      <Sheet title="Import from Are.na" onClose={onClose}>
        <div className="arena">
          <div className="arena-status-card">
            <div className="arena-status-head">
              <span className="arena-status-mark" aria-hidden="true">
                <Mark size={24} mood={done.added > 0 ? 'happy' : 'idle'} />
              </span>
              <div className="arena-status-copy">
                <p className="arena-line" role="status">{summaryLine(done)}</p>
                <span className="arena-status-sub">Collection: <b>{done.project}</b></span>
              </div>
            </div>
            <dl className="arena-stats" aria-label="Import summary">
              <div><dt>Kept</dt><dd>{done.added.toLocaleString()}</dd></div>
              {done.already > 0 && <div><dt>Already here</dt><dd>{done.already.toLocaleString()}</dd></div>}
              {skippedCount > 0 && <div><dt>Skipped</dt><dd>{skippedCount.toLocaleString()}</dd></div>}
            </dl>
          </div>
          {notable.length > 0 && (
            <div className="arena-skipped" role="region" aria-label="Skipped items">
              <p className="arena-skipped-h">
                <b>Skipped non-visual or unavailable blocks</b>
                <span>{notable.length}</span>
              </p>
              <ul>
                {notable.slice(0, 20).map((s, i) => (
                  <li key={`${s.id}-${i}`}>
                    {s.url ? <a href={s.url} target="_blank" rel="noreferrer" onClick={e => { e.preventDefault(); call('openExternal', s.url!); }}>{s.title}</a> : <b>{s.title}</b>}
                    <span>{SKIP_LABEL[s.reason]}</span>
                  </li>
                ))}
              </ul>
              {notable.length > 20 && <p className="arena-skipped-more">+{notable.length - 20} more not listed</p>}
            </div>
          )}
          <div className="row arena-acts">
            {(done.added > 0 || done.already > 0) && <button className="btn primary" data-autofocus="" onClick={() => { onClose(); onOpen(done.project); }}>Open {done.project}</button>}
            <button className="btn quiet" onClick={() => { setDone(null); setChannel(''); setRun(null); setUserPicked(false); }}>Import another</button>
          </div>
        </div>
      </Sheet>
    );
  }

  if (busy) {
    const total = Math.max(run?.total ?? 0, run?.done ?? 0);
    const pct = total ? Math.min(100, Math.round(((run?.done ?? 0) / total) * 100)) : 0;
    return (
      <Sheet title="Import from Are.na" onClose={close}>
        <div className="arena">
          <div className="arena-status-card">
            <div className="arena-status-head">
              <span className="arena-status-mark" aria-hidden="true">
                <Mark size={24} mood="curious" />
              </span>
              <div className="arena-status-copy">
                <p className="arena-line" role="status" aria-live="polite">{!run ? 'Finding the channel…' : total ? `${run.title}: ${run.done} of ${total}` : run.title}</p>
                <span className="arena-status-sub">
                  {into ? <>Saving into <b>{into}</b></> : 'Creating a new collection from channel title'}
                  {total > 0 ? ` · ${pct}%` : ''}
                </span>
              </div>
            </div>
            <div className={`arena-bar ${!total ? 'indet' : ''}`} role="progressbar" aria-label="Brought in" aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={run?.done ?? 0}>
              <i style={{ width: total ? `${pct}%` : '32%' }} />
            </div>
            <p className="arena-hint">Cancelling stops the fetch and keeps anything already brought in.</p>
          </div>
          <div className="row arena-acts"><button className="btn" onClick={() => call('cancelArena')}>Cancel</button></div>
        </div>
      </Sheet>
    );
  }

  const isNew = !into;
  const dupTarget = isNew ? ((before && names.includes(before) ? before : undefined) ?? sameName) : undefined;

  return (
    <Sheet title="Import from Are.na" onClose={onClose}>
      <form className="acct arena" onSubmit={e => { e.preventDefault(); go(); }}>
        <label className="arena-field">
          <span className="arena-field-head">
            <span>Channel URL or slug</span>
            {slug ? <em className="arena-slug-ok"><Icon d={I.check} size={11} />{slug}</em>
              : channel.trim() ? <em className="arena-slug-warn">Check address</em>
              : <em>Public or private</em>}
          </span>
          <input className="wide arena-input" data-autofocus="" value={channel} placeholder="are.na/person/channel or slug" spellCheck={false} autoCapitalize="off" autoComplete="off" onChange={e => { setChannel(e.target.value); setError(''); }} />
          {channel.trim() && !slug && <span className="arena-hint">Paste a full Are.na channel URL (are.na/user/channel) or its slug.</span>}
        </label>

        <div className="arena-field">
          <div className="arena-field-head">
            <span>Destination</span>
            <em className={`arena-dest-badge ${isNew ? 'new' : 'existing'}`}>
              {isNew ? 'New collection' : (into === project ? 'Current collection' : 'Existing collection')}
            </em>
          </div>
          <div className="arena-card">
            <div className="arena-into">
              <span className="arena-into-ico" aria-hidden="true"><Icon d={I.folder} size={16} /></span>
              <Choose
                label="Into"
                value={into}
                options={[['', 'A new collection'] as const, ...names.map(n => [n, n === project ? `${n} (current)` : n] as const)]}
                set={chooseInto}
              />
            </div>
            <p className="arena-dest-note">
              {!isNew ? (
                <>
                  Items go directly into <b>{into}</b> — no new collection will be created.
                  {' '}
                  <button type="button" className="arena-inline-act" onClick={() => chooseInto('')}>Make a new one instead</button>
                </>
              ) : dupTarget ? (
                <>
                  {before === dupTarget
                    ? <>Previously imported into <b>{dupTarget}</b>.</>
                    : <>You already have a collection called <b>{dupTarget}</b>.</>}
                  {' '}
                  <button type="button" className="arena-inline-act" onClick={() => chooseInto(dupTarget)}>Import into {dupTarget}</button>
                </>
              ) : (
                <>
                  Creates one new collection named after the Are.na channel.
                  {project && names.includes(project) && (
                    <>
                      {' '}
                      <button type="button" className="arena-inline-act" onClick={() => chooseInto(project)}>Use {project} instead</button>
                    </>
                  )}
                </>
              )}
            </p>
          </div>
        </div>

        <label className="arena-field">
          <span className="arena-field-head"><span>Access token</span><em>Optional</em></span>
          <input className="wide arena-input" type="password" value={token} placeholder="For private channels only" autoComplete="off" onChange={e => setToken(e.target.value)} />
          <span className="arena-hint">Only needed for private channels. Used once, never kept.</span>
        </label>

        <div className="arena-opt-card">
          <label className="imp-opt"><input type="checkbox" checked={asWhy} onChange={e => setAsWhy(e.target.checked)} /><span>Bring Are.na descriptions in as notes</span></label>
        </div>

        {error && <p className="acct-error" role="alert">{error}</p>}
        <div className="row arena-acts">
          <button className="btn primary" disabled={!slug}>
            {slug ? (into ? `Import into ${into}` : 'Import channel') : 'Import'}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
