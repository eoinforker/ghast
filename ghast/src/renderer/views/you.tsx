import { AppState, call, downloadPage, onWeb } from '../api';
import { Avatar } from '../avatar';
import { Icon, I, Pop, Seg } from '../parts';

const GB = 1024 ** 3, MB = 1024 ** 2;
/** Bytes as a person says them: 1.2 GB, 340 MB. */
export const size = (n: number) => n >= GB ? `${(n / GB).toFixed(n >= 10 * GB ? 0 : 1).replace(/\.0$/, '')} GB` : n >= MB ? `${Math.max(1, Math.round(n / MB))} MB` : n > 0 ? `${Math.max(1, Math.round(n / 1024))} KB` : '0 MB';

const QUICK_APPEARANCES = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']] as const;

/**
 * You: your page, theme, settings, and signing in or out.
 */
export function YouMenu({ state, update, shelfNew, onPage, onSettings, onAccount, phone, onClose, toast }: {
  state: AppState; update: { text: string; button: string; action: string } | null; shelfNew: boolean; phone?: boolean;
  onPage: () => void; onSettings: () => void; onAccount: () => void; onClose: () => void; toast: (t: string) => void;
}) {
  const prof = state.settings.profile;
  const displayName = prof?.name || state.account?.name || '';
  const name = displayName || (state.account ? `@${state.account.handle}` : 'You');
  const handle = state.account?.handle ?? '';
  const publicBase = (state.account?.url || state.serviceURL || '').replace(/\/$/, '');
  const profileUrl = handle && publicBase ? `${publicBase}/${handle}` : '';
  const curTheme = state.settings.appearance ?? 'system';
  const quickTheme = curTheme === 'system' || curTheme === 'light' || curTheme === 'dark' ? curTheme : '' as any;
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
        {profileUrl && (
          <div className="you-head-acts">
            <button type="button" className="pf-circle-btn you-circle-btn" onClick={copyProfile} aria-label="Share profile link" title="Share link">
              <Icon d={I.share} size={16} />
            </button>
          </div>
        )}
      </div>
      {update && <div className="pop-line update"><span>{update.text}</span><button className="btn" onClick={() => call(update.action === 'restart' ? 'updateRestart' : 'updateDownload')}>{update.button}</button></div>}
      <div className="pop-line theme-line">
        <span>Theme</span>
        <Seg label="Theme" value={quickTheme} options={QUICK_APPEARANCES} set={a => call('saveSettings', { appearance: a })} />
      </div>
      {/* In a browser on a computer, the app that captures the screen is one link away; a phone has no use for it. */}
      {onWeb && !phone && downloadPage() && <a className="pop-row you-get" href={downloadPage()!} target="_blank" rel="noopener noreferrer"><Icon d={I.download} size={15} /><span>Get the desktop app</span></a>}
      <button type="button" className="pop-row" onClick={onSettings}><Icon d={I.gear} size={16} /><span>Settings</span><em>{phone ? 'Account & archive' : 'Theme, storage & account'}</em></button>
      {state.account
        ? <button type="button" className="pop-row" onClick={async () => { await call('signOut'); onClose(); toast('Signed out'); }}><Icon d={I.signOut} size={15} /><span>Sign out</span></button>
        : <button type="button" className="pop-row" onClick={onAccount}><Icon d={I.signIn} size={15} /><span>{state.sessionEnded ? 'Signed out elsewhere. Sign in' : 'Sign in to sync and share'}</span></button>}
    </Pop>
  );
}
