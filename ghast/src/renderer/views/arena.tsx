import { useEffect, useRef, useState } from 'react';
import { ArenaProgress, ArenaSummary, channelSlug, summaryLine } from '../../core/arena';
import { AppState, call, ghast } from '../api';
import { Choose } from '../parts';
import { Sheet } from './sheets';
import './arena.css';

/**
 * A channel from Are.na, brought into a project: paste its address, choose
 * where it lands, and watch the count. Its blocks arrive with their notes and
 * an empty why. A token is only for a private channel, used for this import,
 * and never kept.
 */
export function ArenaSheet({ state, onClose, onOpen, toast }: { state: AppState; onClose: () => void; onOpen: (project: string) => void; toast: (t: string) => void }) {
  const [channel, setChannel] = useState('');
  const [token, setToken] = useState('');
  const [into, setInto] = useState('');
  const [error, setError] = useState('');
  const [run, setRun] = useState<ArenaProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ArenaSummary | null>(null);
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  useEffect(() => ghast.on('arena:progress', (p: ArenaProgress) => { if (live.current) setRun(p); }), []);

  const slug = channelSlug(channel);
  // A channel brought in before goes back where it went, so only what is new arrives there.
  const before = slug ? state.entries.find(e => e.arena?.channel === slug)?.project : undefined;
  useEffect(() => { if (before && state.projects.some(p => p.name === before)) setInto(before); }, [before]);
  const names = state.projects.filter(p => !p.archived && !p.example).map(p => p.name);

  const go = async () => {
    if (!slug || busy) return;
    setBusy(true); setError(''); setRun(null);
    const r = await call<ArenaSummary | { error: string }>('importArena', channel.trim(), token.trim(), into || null);
    if (!live.current) { if ('error' in r) toast(r.error); else toast(summaryLine(r)); return; }
    setBusy(false);
    if ('error' in r) return setError(r.error);
    setToken('');
    setDone(r);
  };
  // Closing while it runs stops it; what had arrived stays, and the toast says so.
  const close = () => { if (busy) call('cancelArena'); onClose(); };

  if (done) return (
    <Sheet title="Import from Are.na" onClose={onClose}>
      <div className="arena">
        <p className="arena-line" role="status">{summaryLine(done)}</p>
        <div className="row">
          {(done.added > 0 || done.already > 0) && <button className="btn primary" data-autofocus="" onClick={() => { onClose(); onOpen(done.project); }}>Open {done.project}</button>}
          <button className="btn quiet" onClick={() => { setDone(null); setChannel(''); setRun(null); }}>Another</button>
        </div>
      </div>
    </Sheet>
  );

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
        <label>Token<input className="wide" type="password" value={token} placeholder="Optional" autoComplete="off" onChange={e => setToken(e.target.value)} /></label>
        <p className="quiet small">Only for a private channel. Used once, never kept.</p>
        <div className="arena-into"><span>Into</span><Choose label="Into" value={into} options={[['', 'A new project'] as const, ...names.map(n => [n, n] as const)]} set={setInto} /></div>
        {error && <p className="acct-error" role="alert">{error}</p>}
        <div className="row"><button className="btn primary" disabled={!slug}>Import</button></div>
      </form>
    </Sheet>
  );
}
