import { useEffect, useState } from 'react';
import { APPEARANCES } from '../../core/look';
import { DocMode } from '../../core/types';
import { statusLine } from '../../core/syncstatus';
import { AppState, call, downloadPage, onWeb } from '../api';
import { Avatar } from '../avatar';
import { Mascot, Pop, Seg } from '../parts';
import { ConnectSheet } from './memory';

const GB = 1024 ** 3, MB = 1024 ** 2;
/** Bytes as a person says them: 1.2 GB, 340 MB. */
export const size = (n: number) => n >= GB ? `${(n / GB).toFixed(n >= 10 * GB ? 0 : 1).replace(/\.0$/, '')} GB` : n >= MB ? `${Math.max(1, Math.round(n / MB))} MB` : n > 0 ? `${Math.max(1, Math.round(n / 1024))} KB` : '0 MB';

/** How much of the account's private copy is used, from the service's own count; null while it is asked, or with no account. */
function useStorage(signedIn: boolean): { used: number; included: number } | null {
  const [s, set] = useState<{ used: number; included: number } | null>(null);
  useEffect(() => {
    if (!signedIn) return;
    call<{ usage?: { archiveBytes?: number; bytes?: number }; limits?: { archiveBytes?: number } } | null>('myAccount').then(r => {
      const included = r?.limits?.archiveBytes;
      if (included) set({ used: r?.usage?.archiveBytes ?? 0, included });
    }).catch(() => {});
  }, [signedIn]);
  return s;
}

/**
 * You: one short menu. Who you are, the theme (four, and System), your agents with the address they use, storage, and
 * settings. Ghast's promise is said once at the foot, quietly, with the ghost.
 */
export function YouMenu({ state, web, mode, canFront, update, shelfNew, phone, onPage, onSettings, onAccount, onTeams, onClose, toast }: {
  state: AppState; web: boolean; mode: DocMode; canFront: boolean; update: { text: string; button: string; action: string } | null; shelfNew: boolean; phone: boolean;
  onPage: () => void; onSettings: () => void; onAccount: () => void; onAgents: () => void; onTeams: () => void; onClose: () => void; toast: (t: string) => void;
}) {
  const [connect, setConnect] = useState(false);
  const [more, setMore] = useState(false);
  const store = useStorage(!!state.account);
  const mcp = state.account ? `${state.account.url.replace(/^https?:\/\//, '').replace(/\/+$/, '')}/api/memory/mcp` : 'On this computer';
  const name = state.account ? `@${state.account.handle}` : 'You';
  if (connect) return <ConnectSheet state={state} scope={null} onClose={() => { setConnect(false); onClose(); }} toast={toast} />;
  return (
    <Pop className="me-menu you-menu" label="You" onClose={onClose}>
      <button className="you-who pop-row" onClick={onPage}><Avatar handle={state.account?.handle ?? ''} kept={0} size={28} /><span><b>{name}</b><em>{shelfNew ? 'New on your shelf' : 'Your page'}</em></span></button>
      {update && <div className="pop-line update"><span>{update.text}</span><button className="btn" onClick={() => call(update.action === 'restart' ? 'updateRestart' : 'updateDownload')}>{update.button}</button></div>}
      <div className="pop-line theme-line"><span>Theme</span><Seg label="Theme" value={state.settings.appearance ?? 'system'} options={APPEARANCES} set={a => call('saveSettings', { appearance: a })} /></div>
      {!web && canFront && <div className="pop-line"><span>Documenting</span><Seg label="Documenting" value={mode} options={[['quiet', 'Quiet'], ['remind', 'Remind'], ['off', 'Off']] as const} set={m => call('saveSettings', { mode: m })} /></div>}
      <button className="pop-row" onClick={() => setConnect(true)}><span>Agents</span><em className="mono">{mcp}</em></button>
      {state.account && <button className="pop-row" onClick={() => setMore(m => !m)} aria-expanded={more}><span>Storage</span><em>{store ? `${size(store.used)} of ${size(store.included)}` : statusLine(state.sync) || '…'}</em></button>}
      {more && store && <p className="you-store" role="note">{size(store.included)} free in your account. More storage at cost, shown before you pay (coming).</p>}
      {phone && <button className="pop-row" onClick={onTeams}><span>Teams</span></button>}
      <button className="pop-row" onClick={onSettings}><span>Settings</span></button>
      {state.account
        ? <button className="pop-row" onClick={async () => { await call('signOut'); onClose(); toast('Signed out'); }}><span>Sign out</span></button>
        : <button className="pop-row" onClick={onAccount}><span>{state.sessionEnded ? 'Signed out elsewhere. Sign in' : 'Sign in to sync and share'}</span></button>}
      <p className="you-foot"><Mascot size={30} /><span>Free, open source, on your computer, with optional sync.</span></p>
    </Pop>
  );
}

const CLOSED = 'ghast.start.closed';
const shut = () => { try { return localStorage.getItem(CLOSED) === '1'; } catch { return false; } };

/** Getting started: one row at the top of the library, closed for good with its ×. Three ways further in, no more. */
export function StartRow({ state, onArena }: { state: AppState; onAgents?: () => void; onArena: () => void }) {
  const [closed, setClosed] = useState(shut);
  const [connect, setConnect] = useState(false);
  if (closed) return null;
  const get = downloadPage();
  const close = () => { try { localStorage.setItem(CLOSED, '1'); } catch { /* private window: closed for now */ } setClosed(true); };
  return (
    <div className="start-row" role="region" aria-label="Getting started">
      <b>Getting started</b>
      <button onClick={() => setConnect(true)}>Connect an AI tool</button>
      <button onClick={onArena}>Import from Are.na</button>
      {onWeb ? get && <a href={get} target="_blank" rel="noopener noreferrer">Get the desktop app</a> : <button onClick={() => call('shoot')}>Capture an area</button>}
      <button className="x" onClick={close} aria-label="Close Getting started">×</button>
      {connect && <ConnectSheet state={state} scope={null} onClose={() => setConnect(false)} toast={() => {}} />}
    </div>
  );
}
