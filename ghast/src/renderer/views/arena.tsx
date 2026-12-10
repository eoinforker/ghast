import { useEffect, useRef, useState } from 'react';
import { ArenaProgress, ArenaSkipped, ArenaSummary, channelSlug, summaryLine } from '../../core/arena';
import { AppState, call, ghast } from '../api';
import { Choose } from '../parts';
import { Sheet } from './sheets';
import './arena.css';

const SKIP_LABEL: Record<ArenaSkipped['reason'], string> = {
  picture: 'Picture couldn’t load',
  channel: 'Connected sub-channel',
  pending: 'Unfinished or unsupported block',
  already: 'Already in your library',
};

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
  // Only auto-select a previous target project if the user wasn't already inside a specific collection.
  const before = slug ? state.entries.find(e => e.arena?.channel === slug)?.project : undefined;
  useEffect(() => { if (!initialInto && before && names.includes(before)) setInto(before); }, [before, initialInto]);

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
    return (
      <Sheet title="Import from Are.na" onClose={onClose}>
        <div className="arena">
          <p className="arena-line" role="status">{summaryLine(done)}</p>
          {notable.length > 0 && (
            <div className="arena-skipped" role="region" aria-label="Skipped items">
              <p className="quiet small">Skipped ({notable.length}):</p>
              <ul>
                {notable.slice(0, 20).map((s, i) => (
                  <li key={`${s.id}-${i}`}>
                    {s.url ? <a href={s.url} target="_blank" rel="noreferrer" onClick={e => { e.preventDefault(); call('openExternal', s.url!); }}>{s.title}</a> : <b>{s.title}</b>}
                    <span>{SKIP_LABEL[s.reason]}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="row">
            {(done.added > 0 || done.already > 0) && <button className="btn primary" data-autofocus="" onClick={() => { onClose(); onOpen(done.project); }}>Open {done.project}</button>}
            <button className="btn quiet" onClick={() => { setDone(null); setChannel(''); setRun(null); }}>Another</button>
          </div>
        </div>
      </Sheet>
    );
  }

  if (busy) {
    const total = Math.max(run?.total ?? 0, run?.done ?? 0);
    return (
      <Sheet title="Import from Are.na" onClose={close}>
        <div className="arena">
          <p className="arena-line" role="status" aria-live="polite">{!run ? 'Finding the channel…' : total ? `${run.title}: ${run.done} of ${total}` : run.title}</p>
          <div className="arena-bar" role="progressbar" aria-label="Brought in" aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={run?.done ?? 0}><i style={{ width: `${total ? Math.round((run!.done / total) * 100) : 0}%` }} /></div>
          <div className="row"><button className="btn" onClick={() => call('cancelArena')}>Cancel</button></div>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Import from Are.na" onClose={onClose}>
      <form className="acct arena" onSubmit={e => { e.preventDefault(); go(); }}>
        <label>Channel<input className="wide" data-autofocus="" value={channel} placeholder="are.na/…" spellCheck={false} autoCapitalize="off" autoComplete="off" onChange={e => { setChannel(e.target.value); setError(''); }} /></label>
        <label>Token<input className="wide" type="password" value={token} placeholder="Optional (private channels)" autoComplete="off" onChange={e => setToken(e.target.value)} /></label>
        <p className="quiet small">Only needed for private channels. Used once, never kept.</p>
        <div className="arena-into"><span>Into</span><Choose label="Into" value={into} options={[['', 'A new collection'] as const, ...names.map(n => [n, n] as const)]} set={setInto} /></div>
        <label className="imp-opt"><input type="checkbox" checked={asWhy} onChange={e => setAsWhy(e.target.checked)} /><span>Bring Are.na descriptions in as whys</span></label>
        {error && <p className="acct-error" role="alert">{error}</p>}
        <div className="row"><button className="btn primary" disabled={!slug}>Import</button></div>
      </form>
    </Sheet>
  );
}
