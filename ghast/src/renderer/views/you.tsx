import { useEffect, useState } from 'react';
import { ACCENT_SWATCHES, APPEARANCES, CustomTheme, DEFAULT_CUSTOM, PAPER_SWATCHES, deriveCustomTheme } from '../../core/look';
import { DocMode } from '../../core/types';
import { AppState, call, downloadPage, onWeb } from '../api';
import { Avatar } from '../avatar';
import { Icon, I, Pop, Seg } from '../parts';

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

/** Restrained custom theme tuning: quiet paper and accent, contrast-locked to WCAG AA. */
export function CustomThemeEditor({ value, active, onChange }: { value?: CustomTheme; active: boolean; onChange: (next: CustomTheme) => void }) {
  const cur = value ?? DEFAULT_CUSTOM;
  const derived = deriveCustomTheme(cur);
  const pick = (patch: Partial<CustomTheme>) => onChange({ ...cur, ...patch });
  return (
    <div className="custom-theme" role="group" aria-label="Custom theme">
      <div className="ct-row">
        <span className="ct-lbl">Paper</span>
        <div className="ct-swatches" role="group" aria-label="Paper colour">
          {PAPER_SWATCHES.map(([hex, label]) => (
            <button key={hex} type="button" className={`ct-sw ${active && cur.paper === hex ? 'on' : ''}`} style={{ background: hex }}
              aria-label={`Paper: ${label}`} aria-pressed={active && cur.paper === hex} title={label} onClick={() => pick({ paper: hex })} />
          ))}
          <label className="ct-pick" title="Pick a custom paper tone">
            <input type="color" aria-label="Custom paper colour" value={cur.paper} onChange={e => pick({ paper: e.target.value })} />
          </label>
        </div>
      </div>
      <div className="ct-row">
        <span className="ct-lbl">Accent</span>
        <div className="ct-swatches" role="group" aria-label="Accent colour">
          {ACCENT_SWATCHES.map(([hex, label]) => (
            <button key={hex} type="button" className={`ct-sw ${active && cur.accent === hex ? 'on' : ''}`} style={{ background: hex }}
              aria-label={`Accent: ${label}`} aria-pressed={active && cur.accent === hex} title={label} onClick={() => pick({ accent: hex })} />
          ))}
          <label className="ct-pick" title="Pick a custom accent colour">
            <input type="color" aria-label="Custom accent colour" value={cur.accent} onChange={e => pick({ accent: e.target.value })} />
          </label>
        </div>
      </div>
      <p className="ct-note">Kept within quiet paper tones and WCAG AA contrast ({derived.dark ? 'dark' : 'light'}).</p>
    </div>
  );
}

/**
 * You: your page, the theme, your AI tools, storage, settings and signing out. Teams are under Shared.
 */
export function YouMenu({ state, update, shelfNew, onPage, onSettings, onAccount, onAgents, phone, onClose, toast }: {
  state: AppState; web?: boolean; mode?: DocMode; canFront?: boolean; update: { text: string; button: string; action: string } | null; shelfNew: boolean; phone?: boolean;
  onPage: () => void; onSettings: () => void; onAccount: () => void; onAgents?: () => void; onTeams?: () => void; onClose: () => void; toast: (t: string) => void;
}) {
  const store = useStorage(!!state.account);
  const prof = state.settings.profile;
  const displayName = prof?.name || state.account?.name || '';
  const name = displayName || (state.account ? `@${state.account.handle}` : 'You');
  const handle = state.account?.handle ?? '';
  const publicBase = (state.account?.url || state.serviceURL || '').replace(/\/$/, '');
  const profileUrl = handle && publicBase ? `${publicBase}/${handle}` : '';
  const isCustom = state.settings.appearance === 'custom';
  const copyProfile = async () => {
    if (!profileUrl) return onAccount();
    try { await navigator.clipboard.writeText(profileUrl); onClose(); toast('Profile link copied'); }
    catch { call('openExternal', profileUrl); onClose(); }
  };
  return (
    <Pop className="me-menu you-menu" label="You" anchor=".dock .tile.me" onClose={onClose}>
      <div className="you-head">
        <button type="button" className="you-who pop-row" onClick={onPage}>
          <Avatar handle={handle} kept={0} size={36} picture={prof?.picture} preset={prof?.avatarPreset} name={displayName} />
          <span className="you-who-copy">
            <b>{name}</b>
            <em>{shelfNew ? 'New on your shelf' : handle ? `@${handle} · Your page` : 'Your page'}</em>
          </span>
          <Icon d={I.right} size={13} />
        </button>
        <div className="you-head-acts">
          {profileUrl && (
            <button type="button" className="pf-circle-btn you-circle-btn" onClick={copyProfile} aria-label="Share profile link" title="Share link">
              <Icon d={I.share} size={16} />
            </button>
          )}
          <button type="button" className="pf-circle-btn you-circle-btn" onClick={onSettings} aria-label="Settings" title="Settings">
            <Icon d={I.gear} size={16} />
          </button>
        </div>
      </div>
      {update && <div className="pop-line update"><span>{update.text}</span><button className="btn" onClick={() => call(update.action === 'restart' ? 'updateRestart' : 'updateDownload')}>{update.button}</button></div>}
      <div className="pop-line theme-line">
        <span>Theme</span>
        <Seg label="Theme" value={isCustom ? '' as any : (state.settings.appearance ?? 'system')} options={APPEARANCES} set={a => call('saveSettings', { appearance: a })} />
      </div>
      {state.account && store && <div className="pop-line storage-line"><span>Storage</span><em>{size(store.used)} of {size(store.included)}</em></div>}
      {/* In a browser on a computer, the app that captures the screen is one link away; a phone has no use for it. */}
      {onWeb && !phone && downloadPage() && <a className="pop-row you-get" href={downloadPage()!} target="_blank" rel="noopener noreferrer"><Icon d={I.out} size={15} /><span>Get the desktop app</span></a>}
      <button type="button" className="pop-row" onClick={onSettings}><Icon d={I.gear} size={16} /><span>Settings</span><em>{phone ? 'Account and archive' : 'Theme, archive, AI tools and account'}</em></button>
      {state.account
        ? <button type="button" className="pop-row" onClick={async () => { await call('signOut'); onClose(); toast('Signed out'); }}><Icon d={I.out} size={15} /><span>Sign out</span></button>
        : <button type="button" className="pop-row" onClick={onAccount}><Icon d={I.out} size={15} /><span>{state.sessionEnded ? 'Signed out elsewhere. Sign in' : 'Sign in to sync and share'}</span></button>}
    </Pop>
  );
}
