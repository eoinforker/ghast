import { Appearance } from '../../core/look';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { updateRow } from '../../core/update';
import { roomsOf } from '../../core/rooms';
import { AiContentFilter, ProjectMeta, Settings, byTime, validProjectName } from '../../core/types';
import { AppState, call, downloadPage, onWeb } from '../api';
import { Avatar } from '../avatar';
import { OnComputer } from '../web';
import { useLayer, useLeave, useScrim, useSheetDrag } from '../dialog';
import { frontSays } from '../../core/front';
import { statusLine } from '../../core/syncstatus';
import { Choose, Icon, I, Mark, Seg } from '../parts';
import { TeamsRows } from './team';
import { How, ShareSheet, exportStaticGarden, whoCanSee } from './share';

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null), scrim = useRef<HTMLDivElement>(null);
  useLayer(box, onClose);
  useScrim(.46);
  useLeave(scrim);
  useSheetDrag(box, onClose);
  return (
    <div className="scrim" ref={scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} className={`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal aria-label={title}>
        <div className="sheet-grab" aria-hidden />
        <header><h2>{title}</h2><button className="icon" onClick={onClose} aria-label="Close"><Icon d={I.close} /></button></header>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

// A row names the thing on the left and holds its control on the right. The name labels the control for a screen reader.
export const Row = ({ label, hint, children }: { label: string; hint?: React.ReactNode; children?: React.ReactNode }) => {
  const id = useId();
  return <div className="set-row" role="group" aria-labelledby={id}><div><b id={id}>{label}</b>{hint && <p>{hint}</p>}</div><div className="ctl">{children}</div></div>;
};

export const Toggle = ({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) => (
  <button className={`toggle ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)}><i /></button>
);

export const MODES: { id: Settings['mode']; name: string; text: string }[] = [
  { id: 'quiet', name: 'Quiet', text: 'Automatic background capture.' },
  { id: 'remind', name: 'Remind', text: 'Automatic capture with dismissible prompts.' },
  { id: 'off', name: 'Off', text: 'Manual captures only.' },
];

/** The three ways of documenting, as ruled rows: the name, what it means, and a mark on the one in use. */
export function ModePicker({ mode, set, only }: { mode: Settings['mode']; set: (m: Settings['mode']) => void; /** Only Off can run here: the other two are shown, and said to be unavailable. */ only?: boolean }) {
  if (only) return <div className="modes" role="radiogroup" aria-label="Documenting">{MODES.map(m => <button key={m.id} role="radio" aria-checked={m.id === 'off'} aria-disabled={m.id !== 'off'} tabIndex={m.id === 'off' ? 0 : -1} className={m.id === 'off' ? 'on' : 'cant'}><i /><b>{m.name}</b><span>{m.id === 'off' ? m.text : 'Not available on this desktop.'}</span></button>)}</div>;
  const move = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const to = (i + d + MODES.length) % MODES.length;
    set(MODES[to].id); (e.currentTarget.parentElement?.children[to] as HTMLElement | undefined)?.focus();
  };
  return <div className="modes" role="radiogroup" aria-label="Documenting">{MODES.map((m, i) => <button key={m.id} role="radio" aria-checked={mode === m.id} tabIndex={mode === m.id ? 0 : -1} className={mode === m.id ? 'on' : ''} onClick={() => set(m.id)} onKeyDown={e => move(e, i)}><i /><b>{m.name}</b><span>{m.text}</span></button>)}</div>;
}

const EXT_DOWNLOAD_URL = 'https://ghast-site.eoinfr7.workers.dev/downloads/ghast-extension.zip';
const AI_FILTER_KEY = 'ghast.aiFilter';
const AI_FILTER_OPTIONS = [['show', 'Show'], ['blur', 'Blur'], ['hide', 'Hide']] as const;
const CORE_APPEARANCES = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']] as const;
const EXTRA_TONES = [['dusk', 'Dusk'], ['dawn', 'Dawn']] as const;

const validAiFilter = (v: unknown): v is AiContentFilter => v === 'show' || v === 'blur' || v === 'hide';

function readAiFilter(fallback?: AiContentFilter): AiContentFilter {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AI_FILTER_KEY) : null;
    if (validAiFilter(raw)) return raw;
  } catch { /* ignore storage errors */ }
  return validAiFilter(fallback) ? fallback : 'show';
}

/** Tactile 3-segment pill toggle matching Cosmos's calm rounded capsule controls. */
function PillSeg<T extends string>({ label, value, options, set }: {
  label: string;
  value: T | '';
  options: readonly (readonly [T, string])[];
  set: (v: T) => void;
}) {
  const move = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const to = (i + d + options.length) % options.length;
    set(options[to][0]);
    (e.currentTarget.parentElement?.children[to] as HTMLElement | undefined)?.focus();
  };
  return (
    <div className="sc-pill-seg" role="radiogroup" aria-label={label}>
      {options.map(([v, text], i) => {
        const on = value === v;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on || (value === '' && i === 0) ? 0 : -1}
            className={on ? 'on' : ''}
            onClick={() => set(v)}
            onKeyDown={e => move(e, i)}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

/** Crisp 2×2 studio grid glyph for the All Items bento card. */
const StudioGridIcon = () => (
  <span className="sc-grid-icon" aria-hidden>
    <svg width="44" height="44" viewBox="0 0 44 44" fill="none">
      <rect x="4" y="4" width="16.5" height="16.5" rx="4.5" fill="currentColor" opacity=".16" />
      <rect x="23.5" y="4" width="16.5" height="16.5" rx="4.5" fill="currentColor" opacity=".11" />
      <rect x="4" y="23.5" width="16.5" height="16.5" rx="4.5" fill="currentColor" opacity=".11" />
      <rect x="23.5" y="23.5" width="16.5" height="16.5" rx="4.5" fill="currentColor" opacity=".16" />
    </svg>
  </span>
);

/** Clean sliders glyph for Appearance. */
const SlidersIcon = () => (
  <svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M2.5 5h11M2.5 11h11" />
    <circle cx="6" cy="5" r="1.6" fill="var(--sc-card, var(--float, var(--paper)))" />
    <circle cx="10.5" cy="11" r="1.6" fill="var(--sc-card, var(--float, var(--paper)))" />
  </svg>
);

interface AccountInfo {
  email: string;
  emailVerified: boolean;
  usage?: { archiveBytes?: number };
  limits?: { archiveBytes?: number };
}

/**
 * Settings: calm floating rounded cards on warm stone paper. Every change saves immediately.
 */
export function SettingsPage({ state, onClose, toast, onAccount, onProfile, onEverything, onTeam, onArena, onImport, onExtension }: { state: AppState; onClose: () => void; toast: (t: string) => void; onAccount: () => void; onProfile: () => void; onEverything?: () => void; onTeam?: (id: string) => void; onArena?: () => void; onImport?: () => void; onExtension?: () => void }) {
  const s = state.settings;
  const [justSaved, setJustSaved] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (savedTimer.current) clearTimeout(savedTimer.current); }, []);
  const save = (patch: Partial<Settings>) => {
    call('saveSettings', patch);
    setJustSaved(true);
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => { setJustSaved(false); savedTimer.current = null; }, 2200);
  };
  const [key, setKey] = useState(s.ai.key ?? '');
  const [figma, setFigma] = useState(s.figmaToken ?? '');
  const [apps, setApps] = useState(s.workApps.join(', '));
  const [narrow, setNarrow] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(max-width: 600px)').matches);
  const [aiFilter, setAiFilter] = useState<AiContentFilter>(() => readAiFilter(s.aiFilter));
  const [acctInfo, setAcctInfo] = useState<AccountInfo | null>(null);
  const [mailEnabled, setMailEnabled] = useState<boolean | null>(null);
  const [exportingHtml, setExportingHtml] = useState(false);
  const [htmlProg, setHtmlProg] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    const m = matchMedia('(max-width: 600px)'), f = () => setNarrow(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);

  useEffect(() => {
    const sync = () => setAiFilter(readAiFilter(s.aiFilter));
    const onStorage = (e: StorageEvent) => { if (!e.key || e.key === AI_FILTER_KEY) sync(); };
    window.addEventListener('ghast:aifilter', sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('ghast:aifilter', sync);
      window.removeEventListener('storage', onStorage);
    };
  }, [s.aiFilter]);

  const loadAccount = () => {
    if (!state.account) return;
    call('myAccount').then(r => { if (r && !r.error) setAcctInfo(r); });
  };

  useEffect(() => {
    if (!state.account) { setAcctInfo(null); setMailEnabled(null); return; }
    loadAccount();
    call('serviceStatus').then(r => setMailEnabled(r?.error ? null : !!r.email));
  }, [state.account?.handle]);

  // The verification link opens in a browser; coming back to the window is the moment to check again.
  useEffect(() => {
    if (!state.account || !acctInfo || acctInfo.emailVerified) return;
    window.addEventListener('focus', loadAccount);
    return () => window.removeEventListener('focus', loadAccount);
  }, [state.account?.handle, acctInfo?.emailVerified]);

  const page = useRef<HTMLDivElement>(null), main = useRef<HTMLDivElement>(null);
  useLayer(page, onClose, { blurFirst: true });

  const mac = state.platform === 'darwin', win = state.platform === 'win32';
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const update = updateRow(state.update);
  const host = state.account?.url.replace(/^https?:\/\//, '');
  const cant = state.front && !state.front.ok ? frontSays(state.front.why) : null;
  const kept = state.keeping === 'keychain' ? `Saved in ${mac ? 'macOS Keychain' : win ? 'Credential Manager' : 'system keyring'}` : 'Saved in local settings';

  const displayName = (s.profile?.name || state.account?.name || (state.account?.handle ? `@${state.account.handle}` : '')).trim() || 'Your profile';
  const itemCount = state.entries.length;

  const setAiFilterMode = (next: AiContentFilter) => {
    setAiFilter(next);
    try { localStorage.setItem(AI_FILTER_KEY, next); } catch { /* ignore */ }
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('ghast:aifilter'));
    save({ aiFilter: next });
  };

  const setAppearance = (next: Appearance) => {
    save({ appearance: next });
  };

  const exportArchive = () => {
    try {
      const payload = {
        exportedAt: new Date().toISOString(),
        version: state.version,
        projects: state.projects,
        entries: state.entries,
        themes: state.themes,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ghast-archive-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Archive exported');
    } catch {
      toast('Could not export archive');
    }
  };

  const exportGardenHTML = async () => {
    if (exportingHtml) return;
    setExportingHtml(true);
    setHtmlProg(null);
    try {
      const handle = state.account?.handle ?? '';
      await exportStaticGarden({
        title: `${displayName}’s archive`,
        bio: s.profile?.note ?? '',
        handle: handle || undefined,
        entries: state.entries,
        rooms: roomsOf(state.themes),
        filename: `${(handle || 'ghast-garden').replace(/[^a-z0-9_-]/gi, '-')}.html`,
        onProgress: (done, total) => setHtmlProg(total > 0 ? { done, total } : null),
      });
      toast('Standalone HTML garden downloaded');
    } catch {
      toast('Could not export HTML archive');
    } finally {
      setExportingHtml(false);
      setHtmlProg(null);
    }
  };

  const coreAppearance = s.appearance === 'system' || s.appearance === 'light' || s.appearance === 'dark' ? s.appearance : '';
  const appearanceLabel = s.appearance === 'custom' ? 'Custom' : s.appearance.charAt(0).toUpperCase() + s.appearance.slice(1);
  const usageNote = acctInfo?.limits?.archiveBytes
    ? `${bytes(acctInfo.usage?.archiveBytes ?? 0)} of ${bytes(acctInfo.limits.archiveBytes)} synced`
    : null;

  return (
    <div className="settings sc-settings" ref={page} tabIndex={-1} role="dialog" aria-modal aria-label="Settings">
      <header className="sc-top">
        <div className="sc-top-inner">
          <button type="button" className="sc-back" onClick={onClose} aria-label="Back" title="Back">
            <Icon d={I.left} size={17} />
          </button>
          <h1 className="sc-title">Settings</h1>
          <span className={`sc-saved${justSaved ? ' on' : ''}`} role="status" aria-live="polite">{justSaved ? 'Saved' : ''}</span>
        </div>
      </header>

      <div className="sc-scroll" ref={main}>
        <div className="sc-inner">
          {/* 1. Top 2-up floating bento cards */}
          <div className="sc-bento">
            <button type="button" className="sc-bento-card" onClick={onProfile}>
              <span className="sc-bento-av">
                <Avatar handle={state.account?.handle ?? ''} kept={0} size={46} picture={s.profile?.picture} preset={s.profile?.avatarPreset} name={displayName} />
              </span>
              <span className="sc-bento-copy">
                <b>{displayName}</b>
                <span>Edit profile</span>
              </span>
            </button>

            <button type="button" className="sc-bento-card" onClick={onEverything ?? onClose}>
              <StudioGridIcon />
              <span className="sc-bento-copy">
                <b>All items</b>
                <span>{itemCount.toLocaleString()} {itemCount === 1 ? 'item' : 'items'}</span>
              </span>
            </button>
          </div>

          {/* 2. Ghast Storage Moat Card */}
          <section className="sc-group" aria-label="Storage">
            <h2 className="sc-label">Storage</h2>
            <div className="sc-card sc-moat">
              <span className="sc-moat-mark" aria-hidden><Mark size={24} /></span>
              <div className="sc-moat-copy">
                <b>Free locally · 10 GB synced</b>
                {usageNote && <p>{usageNote}</p>}
              </div>
              <span className="sc-emerald-badge">$0.05/GB/mo at cost</span>
            </div>
          </section>

          {/* 3. General: Account details, Content filtering, Appearance */}
          <section className="sc-group" aria-labelledby="sc-h-general">
            <h2 id="sc-h-general" className="sc-label">General</h2>
            <div className="sc-stack">
              {/* Account details */}
              <div className="sc-card">
                {state.account ? (
                  <>
                    <div className="sc-row">
                      <div className="sc-row-body">
                        <b>Account details</b>
                        <p>@{state.account.handle}{!onWeb && host ? ` · ${host}` : ''}</p>
                      </div>
                      <div className="sc-row-ctl">
                        <button type="button" className="sc-pill-btn" onClick={onProfile}>Open page</button>
                      </div>
                    </div>
                    {!onWeb && (
                      <Row label="Private sync" hint={s.sync === true ? (statusLine(state.sync) || 'On') : 'Off · This computer only'}>
                        <Toggle label="Keep a private copy of the archive in the account" on={s.sync === true} set={v => { save({ sync: v }); toast(v ? 'Private sync turned on' : 'Private sync paused'); }} />
                      </Row>
                    )}
                    <AccountRows key={state.account.handle} host={host ?? ''} handle={state.account.handle} mine={acctInfo} mail={mailEnabled} reload={loadAccount} toast={toast} />
                  </>
                ) : (
                  <div className="sc-row">
                    <div className="sc-row-body">
                      <b>Account details</b>
                      <p>Sign in to sync and share collections</p>
                    </div>
                    <div className="sc-row-ctl">
                      <button type="button" className="sc-pill-btn primary" onClick={onAccount}>Sign in</button>
                    </div>
                  </div>
                )}
              </div>

              {/* Content filtering */}
              <div className="sc-card sc-card-pad">
                <div className="sc-card-head">
                  <span className="sc-ico" aria-hidden><Icon d={I.never} size={17} /></span>
                  <div className="sc-row-body">
                    <b>AI content</b>
                    <p>Content detected as likely generated by AI</p>
                  </div>
                </div>
                <PillSeg label="AI content" value={aiFilter} options={AI_FILTER_OPTIONS} set={setAiFilterMode} />
                <p className="sc-trust-note">Never trains AI on your taste.</p>
              </div>

              {/* Appearance */}
              <div className="sc-card sc-card-pad">
                <div className="sc-card-head">
                  <span className="sc-ico" aria-hidden><SlidersIcon /></span>
                  <div className="sc-row-body">
                    <b>Appearance</b>
                  </div>
                  <span className="sc-val">{appearanceLabel}</span>
                </div>
                <PillSeg label="Appearance" value={coreAppearance} options={CORE_APPEARANCES} set={setAppearance} />
                <div className="sc-tone-row" role="group" aria-label="Studio paper tones">
                  <span>Paper tones</span>
                  <div className="sc-tone-chips">
                    {EXTRA_TONES.map(([id, name]) => (
                      <button key={id} type="button" className={`sc-tone-chip${s.appearance === id ? ' on' : ''}`} aria-pressed={s.appearance === id} onClick={() => setAppearance(id)}>{name}</button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 4. Import & Tools */}
          <section className="sc-group" aria-labelledby="sc-h-import">
            <h2 id="sc-h-import" className="sc-label">Import &amp; Tools</h2>
            <div className="sc-card">
              {onImport ? (
                <button type="button" className="sc-nav-row" onClick={onImport}>
                  <span className="sc-ico" aria-hidden><Icon d={I.arena} size={17} /></span>
                  <span className="sc-row-body">
                    <b>Import</b>
                    <p>Are.na, Pinterest, Instagram, Bookmarks, CSV, folders</p>
                  </span>
                  <span className="sc-chev" aria-hidden><Icon d={I.right} size={15} /></span>
                </button>
              ) : onArena ? (
                <button type="button" className="sc-nav-row" onClick={onArena}>
                  <span className="sc-ico" aria-hidden><Icon d={I.link} size={17} /></span>
                  <span className="sc-row-body">
                    <b>Import from Are.na</b>
                    <p>Paste any public channel URL</p>
                  </span>
                  <span className="sc-chev" aria-hidden><Icon d={I.right} size={15} /></span>
                </button>
              ) : null}
              {!narrow && (onExtension ? (
                <button type="button" className="sc-nav-row" onClick={onExtension}>
                  <span className="sc-ico" aria-hidden><Icon d={I.globe} size={17} /></span>
                  <span className="sc-row-body">
                    <b>Save from web</b>
                    <p>Browser extension for Chrome, Arc, Brave, Firefox</p>
                  </span>
                  <span className="sc-chev" aria-hidden><Icon d={I.right} size={15} /></span>
                </button>
              ) : (
                <a className="sc-nav-row" href={EXT_DOWNLOAD_URL} download="ghast-extension.zip">
                  <span className="sc-ico" aria-hidden><Icon d={I.globe} size={17} /></span>
                  <span className="sc-row-body">
                    <b>Save from web</b>
                    <p>Browser extension for Chrome, Arc, Brave, Firefox</p>
                  </span>
                  <span className="sc-chev" aria-hidden><Icon d={I.right} size={15} /></span>
                </a>
              ))}
              <button type="button" className="sc-nav-row" onClick={exportArchive}>
                <span className="sc-ico" aria-hidden><Icon d={I.download} size={17} /></span>
                <span className="sc-row-body">
                  <b>Export archive</b>
                  <p>Download library JSON</p>
                </span>
                <span className="sc-chev" aria-hidden><Icon d={I.right} size={15} /></span>
              </button>
              <button type="button" className="sc-nav-row" disabled={exportingHtml} onClick={exportGardenHTML}>
                <span className="sc-ico" aria-hidden><Icon d={I.download} size={17} /></span>
                <span className="sc-row-body">
                  <b>{exportingHtml ? 'Exporting HTML garden…' : 'Export HTML garden'}</b>
                  <p>{exportingHtml && htmlProg && htmlProg.total > 0 ? `Embedding images (${htmlProg.done}/${htmlProg.total})` : 'Download a standalone visual HTML file of your collections'}</p>
                </span>
                <span className="sc-chev" aria-hidden><Icon d={I.right} size={15} /></span>
              </button>
            </div>
          </section>

          {/* 5. Capture (desktop) */}
          {!onWeb && (
            <section className="sc-group" aria-labelledby="sc-h-capture">
              <h2 id="sc-h-capture" className="sc-label">Capture</h2>
              <div className="sc-card">
                {cant && <div className="set-cant sc-cant" role="note"><b>{cant.title}</b><p>{cant.text}</p></div>}
                <div className="sc-modes-wrap"><ModePicker mode={s.mode} set={mode => save({ mode })} only={!!cant} /></div>
                <Row label="Pick up screenshots" hint={mac ? '⇧⌘4 / ⇧⌘5' : win ? 'Win+Shift+S' : 'Screenshot key'}><Toggle label="Pick up my screenshots" on={s.watchScreenshots} set={v => save({ watchScreenshots: v })} /></Row>
                <Row label={`Double-tap ${mac ? '⌘' : 'Ctrl'}`} hint={state.doubleTap ? 'Active anywhere' : `Fallback: ${state.shortcut}`}><Toggle label="Double-tap to capture" on={s.doubleTap} set={v => save({ doubleTap: v })} /></Row>
                <Row label="Shortcut" hint="Works anywhere"><kbd>{state.shortcut}</kbd></Row>
                <Row label="Prompt for a note" hint="Optional one-line note after capture"><Toggle label="Prompt for a note after capture" on={s.askWhy} set={v => save({ askWhy: v })} /></Row>
                {!cant && <Row label="Auto-capture cadence" hint="Skips duplicates">
                  <Choose label="Automatic capture every" value={s.autoMinutes} disabled={s.mode === 'off'} options={[5, 10, 15, 30].map(m => [m, `${m} minutes`] as const)} set={m => save({ autoMinutes: m })} />
                </Row>}
                {!cant && <Row label="Watched apps" hint="Comma-separated names">
                  <input className="wide" aria-label="Watched apps" value={apps} spellCheck={false} onChange={e => setApps(e.target.value)} onBlur={() => save({ workApps: apps.split(',').map(a => a.trim()).filter(Boolean) })} />
                </Row>}
                {!cant && s.mode === 'remind' && <Row label="Daily reminder cap" hint="Dismissing slows future prompts">
                  <Choose label="Reminders a day, at most" value={s.nudgeDailyLimit} options={[1, 2, 3].map(n => [n, String(n)] as const)} set={n => save({ nudgeDailyLimit: n })} />
                </Row>}
                <Row label="Weekly digest" hint="Revisit recent saves">
                  {s.weeklyReview && <><Choose label="Day of the digest" value={s.reviewDay} options={days.map((d, i) => [i, d] as const)} set={d => save({ reviewDay: d })} />
                    <Choose label="Hour of the digest" value={s.reviewHour} options={[9, 12, 15, 16, 17, 18].map(h => [h, `${h}:00`] as const)} set={h => save({ reviewHour: h })} /></>}
                  <Toggle label="Weekly digest" on={s.weeklyReview} set={v => save({ weeklyReview: v })} />
                </Row>
                {mac && !state.screenAccess && <Row label="Screen Recording" hint="Needed for area capture"><button type="button" className="btn" onClick={() => call('openScreenSettings')}>Open System Settings</button></Row>}
              </div>
            </section>
          )}

          {/* 6. AI descriptions (desktop) */}
          {!onWeb && (
            <section className="sc-group" aria-labelledby="sc-h-ai">
              <h2 id="sc-h-ai" className="sc-label">AI descriptions</h2>
              <div className="sc-card">
                <Row label="Provider" hint={s.ai.provider === 'none' ? 'Off · Local only' : 'Uses your API key'}><Seg label="Provider" value={s.ai.provider} options={[['none', 'Off'], ['anthropic', 'Claude'], ['gemini', 'Gemini']] as const} set={p => { if (p !== s.ai.provider) { setKey(''); save({ ai: { ...s.ai, provider: p, key: '' } }); } }} /></Row>
                {s.ai.provider !== 'none' && <Row label="API key" hint={kept}><input className="wide" aria-label="API key" type="password" value={key} placeholder={s.ai.provider === 'anthropic' ? 'sk-ant-…' : 'AIza…'} onChange={e => setKey(e.target.value)} onBlur={() => key.trim() !== (s.ai.key ?? '') && save({ ai: { ...s.ai, key: key.trim() } })} /></Row>}
              </div>
            </section>
          )}

          {/* 7. Archive & Sync */}
          <section className="sc-group" aria-labelledby="sc-h-archive">
            <h2 id="sc-h-archive" className="sc-label">Archive</h2>
            <div className="sc-card">
              {onWeb ? (
                <>
                  <Row label="Contents" hint={inIt(state)} />
                  <Row label="Sync status" hint={statusLine(state.sync) || 'Up to date'} />
                </>
              ) : (
                <>
                  <Row label="Archive folder" hint={<span className="path">{state.archivePath}</span>}><button type="button" className="btn" onClick={() => call('openPath', state.archivePath)}>Open</button></Row>
                  <Row label="Contents" hint={inIt(state)} />
                  <Row label="Figma token" hint={`Personal read token · ${kept}`}><input className="wide" aria-label="Figma token" type="password" value={figma} onChange={e => setFigma(e.target.value)} onBlur={() => (figma.trim() || undefined) !== s.figmaToken && save({ figmaToken: figma.trim() || undefined })} /></Row>
                </>
              )}
            </div>
          </section>

          {/* 8. Teams */}
          <section className="sc-group" aria-labelledby="sc-h-teams">
            <h2 id="sc-h-teams" className="sc-label">Teams</h2>
            <div className="sc-card">
              {state.account ? (
                <TeamsRows state={state} onTeam={id => onTeam?.(id)} toast={toast} />
              ) : (
                <Row label="Team spaces" hint="Sign in to create or join a team">
                  <button type="button" className="sc-pill-btn" onClick={onAccount}>Sign in</button>
                </Row>
              )}
            </div>
          </section>

          {/* 9. About */}
          <section className="sc-group" aria-labelledby="sc-h-about">
            <h2 id="sc-h-about" className="sc-label">About</h2>
            <div className="sc-card">
              <Row label={`Ghast ${state.version}`} hint={update ? update.text : onWeb ? 'Web' : state.platform === 'darwin' ? 'macOS' : state.platform === 'win32' ? 'Windows' : 'Linux'}>
                {update && <button type="button" className="btn" onClick={() => call(update.action === 'restart' ? 'updateRestart' : 'updateDownload')}>{update.button}</button>}
              </Row>
              {state.update && (state.update.mode !== 'off' || s.updates === false) && (
                <Row label="Check for updates" hint="GitHub releases only">
                  <Toggle label="Look for new versions" on={s.updates !== false} set={v => save({ updates: v })} />
                </Row>
              )}
              {onWeb && (
                <a className="sc-nav-row" href={downloadPage() || '/download/'} target="_blank" rel="noopener noreferrer">
                  <span className="sc-ico" aria-hidden><Icon d={I.download} size={17} /></span>
                  <span className="sc-row-body">
                    <b>Desktop app</b>
                    <p>Global capture and local folders</p>
                  </span>
                  <span className="sc-chev" aria-hidden><Icon d={I.right} size={15} /></span>
                </a>
              )}
            </div>
          </section>

          <p className="sc-foot"><Mark size={13} /><span>Private by default.</span></p>
        </div>
      </div>
    </div>
  );
}

export function ProjectSheet({ project, state, onClose, toast, count, onRename, onDeleted, onAccount, onOpenCollab, sharing: startSharing }: { project: ProjectMeta; state: AppState; onClose: () => void; toast: (t: string) => void; count: number; onRename: (to: string) => void; onDeleted: () => void; onAccount?: () => void; onOpenCollab?: (roomId: string) => void; sharing?: boolean }) {
  const [name, setName] = useState(project.name);
  const [sharing, setSharing] = useState(!!startSharing);
  const [about, setAbout] = useState(project.about ?? '');
  const [figma, setFigma] = useState(project.figmaFile ?? '');
  const [busy, setBusy] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const up = (patch: Partial<ProjectMeta>) => call('updateProject', project.name, patch);
  useEffect(() => { setName(project.name); setConfirmDelete(false); }, [project.name]);
  // A name that is empty, taken, or can't be a project's goes back to what it was, and says why.
  const rename = () => {
    const n = name.replace(/\s+/g, ' ').trim();
    if (!n || n === project.name) return setName(project.name);
    if (state.projects.some(p => p.name === n)) { toast(`There is already a collection called ${n}`); return setName(project.name); }
    if (!validProjectName(n)) { toast(`A collection can’t be called “${n}”`); return setName(project.name); }
    onRename(n);
    toast(`Renamed to ${n}`);
  };
  const signed = !!state.account && state.settings.sync === true;
  const share = async (how: 'private' | 'link' | 'public') => {
    if (how !== 'private' && !state.account) return 'Sign in to publish a shareable page.';
    if (how === 'private') { if (!project.pub) return; setBusy('share'); const r = await call('unshareProject', project.name).finally(() => setBusy('')); if (r?.error) return r.error as string; return void toast(`${project.name} is private`); }
    const was = project.pub ? (project.pub.how === 'link' ? 'link' : 'public') : null;
    setBusy('share'); const r = await call('shareProject', project.name, how).finally(() => setBusy(''));
    if (!r) return 'Could not update sharing. Try again.';
    if (r.error) return r.error as string;
    if (how === 'link' && was !== 'link') call('copy', r.url);
    toast(r.dropped ? `Shared newest ${r.count} items.` : was === how ? 'Page updated' : how === 'link' ? 'Link copied' : 'Collection is public');
  };
  const ensurePublished = async (): Promise<string | null> => {
    if (project.pub?.slug) return project.pub.slug;
    if (!state.account || project.localOnly) return null;
    setBusy('share');
    const r = await call('shareProject', project.name, 'link').finally(() => setBusy(''));
    if (!r || r.error) {
      if (r?.error) toast(r.error);
      return null;
    }
    return r.pub?.slug ?? null;
  };
  const report = (r: any, what: string) => { setBusy(''); if (!r) return; toast(r.error ? r.error : r.added ? `${r.added} ${what} imported` : 'Nothing new'); };

  const how: How = project.pub ? (project.pub.how === 'link' ? 'link' : 'public') : 'private';
  const hasBoard = !!(state.themes[project.name]?.canvas?.items?.length);
  if (sharing) {
    const newest = state.entries.filter(e => e.project === project.name).sort(byTime).reverse();
    const order = state.themes[project.name]?.order;
    const projectEntries = order?.length
      ? (() => {
          const rank = new Map<string, number>();
          for (const id of order) if (!rank.has(id)) rank.set(id, rank.size);
          return newest.map((e, idx) => ({ e, k: rank.get(e.id) ?? rank.size + idx })).sort((a, b) => a.k - b.k).map(x => x.e);
        })()
      : newest;
    return (
      <ShareSheet state={state} what="project" title={project.name} bio={project.about} entries={projectEntries} how={how} url={project.pub?.url} busy={busy === 'share'} setHow={share} count={count}
        roomSlug={project.pub?.slug}
        ensurePublished={ensurePublished}
        onOpenCollab={onOpenCollab}
        blocked={project.localOnly ? 'Stored on this computer only.' : count ? undefined : 'Add an item before sharing.'}
        team={project.localOnly ? undefined : { what: 'project', refName: project.name }} onAccount={onAccount ?? (() => toast('Sign in to publish a shareable page.'))} onClose={() => startSharing ? onClose() : setSharing(false)} toast={toast}
        extra={hasBoard ? <p className="sh-note">Your Board arrangement becomes the live page visitors see.</p> : undefined} />
    );
  }

  const dirtyName = name.replace(/\s+/g, ' ').trim() !== project.name;
  return (
    <Sheet title="Collection" onClose={onClose} wide>
      <div className="p-title-row">
        <input className="p-title" aria-label="Collection name" value={name} onChange={e => setName(e.target.value)} maxLength={60} onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        {dirtyName && <button type="button" className="btn primary" onMouseDown={e => { e.preventDefault(); rename(); }}>Rename</button>}
      </div>
      <textarea className="p-about" aria-label="About this collection" rows={3} placeholder="Add a short description…" value={about} onChange={e => setAbout(e.target.value)} onBlur={() => about !== (project.about ?? '') && up({ about })} />

      {onWeb ? <>
        <h3>Import</h3>
        <Row label="Pictures and files" hint="Drop files onto the page, paste, or choose from disk."><button className="btn" onClick={async () => { const n = await call('pickFiles', project.name); if (n) toast(`${n} imported`); }}>Choose files…</button></Row>
        <OnComputer>Connect Git repositories, watched folders, and Figma files in the desktop app.</OnComputer>
        <h3>Storage</h3>
        <p className="set-note">Stored privately in your account.</p>
      </> : <>
      <h3>Connected sources</h3>
      <p className="set-note">Import commits, watched folders, and Figma versions automatically.</p>
      <Row label="Repository" hint={project.repo ?? 'Import commits as timeline items.'}>
        {project.repo && <button className="btn" disabled={!!busy} onClick={async () => { setBusy('git'); report({ added: await call('pullGit', project.name) }, 'commits'); }}>Pull now</button>}
        <button className="btn" disabled={!!busy} onClick={async () => { setBusy('git'); report(await call('pickRepo', project.name), 'commits'); }}>{project.repo ? 'Change…' : 'Choose…'}</button>
        {project.repo && <button className="btn quiet" onClick={() => up({ repo: undefined })}>Remove</button>}
      </Row>
      <Row label="Followed folders" hint={(project.folders ?? []).length ? (project.folders ?? []).join('\n') : 'Watch a folder and import new files automatically.'}>
        <button className="btn" disabled={!!busy} onClick={async () => { setBusy('dir'); report(await call('pickWatchFolder', project.name), 'files'); }}>Add folder…</button>
        {!!(project.folders ?? []).length && <button className="btn quiet" onClick={() => up({ folders: [] })}>Stop following</button>}
      </Row>
      <Row label="Figma file" hint={state.settings.figmaToken ? 'Import named versions from Figma.' : 'Add a Figma token in Settings to import named versions.'}>
        <input className="wide" placeholder="https://www.figma.com/design/…" value={figma} onChange={e => setFigma(e.target.value)} onBlur={() => figma !== (project.figmaFile ?? '') && up({ figmaFile: figma.trim() || undefined })} />
        {project.figmaFile && state.settings.figmaToken && <button className="btn" disabled={!!busy} onClick={async () => { setBusy('figma'); report(await call('pullFigma', project.name), 'versions'); }}>Pull</button>}
      </Row>
      <Row label="Bring files in" hint="Drop files onto the window or choose from disk."><button className="btn" onClick={async () => { const n = await call('pickFiles', project.name); if (n) toast(`${n} imported`); }}>Choose files…</button></Row>

      <h3>Storage</h3>
      <p className="set-note">{project.localOnly ? 'Stored on this computer only.' : signed ? 'Stored on this computer and synced privately.' : 'Stored on this computer.'}</p>
      <Row label="Keep on this computer only" hint={project.localOnly ? 'On. Never synced or shared.' : 'Off. Syncs privately when signed in.'}>
        <Toggle label="Keep on this computer only" on={!!project.localOnly} set={async v => {
          const r = await call('keepLocal', project.name, v);
          toast(r?.error ?? (v ? `${project.name} stays on this computer only` : signed ? `${project.name} synced to account` : `${project.name} will sync with an account`));
        }} />
      </Row>
      </>}
      {!project.localOnly && <Row label="Share" hint={whoCanSee('project', how)}>
        <button className="btn" onClick={() => setSharing(true)}><Icon d={I.share} size={13} />Share…</button>
      </Row>}

      <h3>Danger</h3>
      {confirmDelete ? (
        <div className="sh-ask" role="group" aria-label="Confirm delete collection">
          <p className="sh-q">Delete “{project.name}” ({count} {count === 1 ? 'item' : 'items'})?</p>
          <div className="row">
            <button type="button" className="btn danger" onClick={async () => { await call('removeProject', project.name); onDeleted(); }}>Delete forever</button>
            <button type="button" className="btn quiet" onClick={() => setConfirmDelete(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <Row label="Delete this collection" hint={`Permanently deletes ${count} ${count === 1 ? 'item' : 'items'} and their files.`}>
          <button type="button" className="btn danger" onClick={() => setConfirmDelete(true)}>Delete collection</button>
        </Row>
      )}
    </Sheet>
  );
}

const bytes = (n: number) => n >= 1024 ** 3 ? `${+(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${Math.round(n / 1024 ** 2)} MB` : n > 0 ? `${Math.max(1, Math.round(n / 1024))} KB` : '0 MB';

/** What the archive holds, separating the person's own items from shipped examples. */
function inIt(state: AppState): string {
  const shipped = state.entries.filter(e => e.example).length, mine = state.entries.length - shipped;
  const projects = state.projects.filter(p => !p.example).length;
  const yours = `${mine.toLocaleString()} ${mine === 1 ? 'item' : 'items'} · ${projects} ${projects === 1 ? 'collection' : 'collections'}`;
  return shipped ? `${yours} (+ ${shipped.toLocaleString()} examples)` : yours;
}

/** The reasons a service takes a report under, in words. One it names that isn't here is shown as it is. */
const REASONS: Record<string, string> = { spam: 'Spam', harassment: 'Harassment', copyright: 'Someone else’s work, without permission', sexual: 'Sexual content', violence: 'Violence', illegal: 'Something illegal', other: 'Something else' };

/** Reporting a public room to the service operator. */
export function ReportSheet({ handle, slug, title, block, onClose, toast }: { handle: string; slug: string; title: string; block?: string; onClose: () => void; toast: (t: string) => void }) {
  const [reasons, setReasons] = useState<string[] | null>(null);
  const [reason, setReason] = useState(''); const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => { call('serviceStatus').then(r => setReasons(r?.error || !r?.reportReasons?.length ? Object.keys(REASONS) : r.reportReasons)); }, []);
  const send = async () => {
    setBusy(true); setError('');
    const r = await call('reportRoom', handle, slug, reason, details.trim(), block);
    setBusy(false);
    if (r?.error) return setError(r.error);
    toast('Reported. Thank you.'); onClose();
  };
  return (
    <Sheet title="Report" onClose={onClose}>
      <p className="set-note">“{title}” by @{handle}. Sent privately to the service operator.</p>
      <form className="acct" onSubmit={e => { e.preventDefault(); if (reason && !busy) send(); }}>
        <div className="report-why" role="radiogroup" aria-label="Reason for report">
          {(reasons ?? []).map(id => <button type="button" key={id} role="radio" aria-checked={reason === id} className={reason === id ? 'on' : ''} onClick={() => setReason(id)}><i />{REASONS[id] ?? id}</button>)}
        </div>
        <label>Details <textarea className="wide" rows={3} maxLength={2000} value={details} placeholder="Optional details" onChange={e => setDetails(e.target.value)} /></label>
        {error && <p className="acct-error" role="alert">{error}</p>}
        <div className="row"><button className="btn primary" disabled={!reason || busy}>{busy ? 'Sending…' : 'Send report'}</button><button type="button" className="btn quiet" onClick={onClose}>Cancel</button></div>
      </form>
    </Sheet>
  );
}

/**
 * Account upkeep rows in Settings: email verification, password, sign out, and deletion.
 */
function AccountRows({ host, handle, mine, mail, reload, toast }: { host: string; handle: string; mine: AccountInfo | null; mail: boolean | null; reload: () => void; toast: (t: string) => void }) {
  const [sheet, setSheet] = useState<'password' | 'delete' | null>(null);
  const [sent, setSent] = useState(false);
  const again = async () => {
    const r = await call('sendVerify');
    if (r?.error) return toast(r.error);
    if (r?.emailVerified) { reload(); return toast('Already confirmed'); }
    setSent(true); toast(`Confirmation link sent to ${mine?.email}`);
  };
  return <>
    {mine && <Row label="Email" hint={mine.emailVerified ? `${mine.email} · Verified` : mail === false ? mine.email : sent ? `${mine.email} · Link sent` : `${mine.email} · Unverified`}>
      {!mine.emailVerified && mail && <button type="button" className="sc-pill-btn" disabled={sent} onClick={again}>{sent ? 'Sent' : 'Resend'}</button>}
    </Row>}
    <Row label="Password" hint="Signs out other devices"><button type="button" className="sc-pill-btn" onClick={() => setSheet('password')}>Change…</button></Row>
    <Row label="Sign out">
      <button type="button" className="sc-pill-btn" onClick={async () => { const r = await call('signOutEverywhere'); toast(r?.error ?? 'Signed out of all devices'); }}>All devices</button>
      <button type="button" className="sc-pill-btn" onClick={async () => { await call('signOut'); toast('Signed out'); }}>Sign out</button>
    </Row>
    <Row label="Close account" hint={`Permanently delete @${handle} and synced data`}><button type="button" className="sc-pill-btn danger" onClick={() => setSheet('delete')}>Delete…</button></Row>
    {/* Drawn at the top of the page, not inside the row that opened them, so they look like every other sheet. */}
    {sheet === 'password' && createPortal(<PasswordSheet onClose={() => setSheet(null)} toast={toast} />, document.body)}
    {sheet === 'delete' && createPortal(<DeleteAccountSheet handle={handle} host={host} onClose={() => setSheet(null)} toast={toast} />, document.body)}
  </>;
}

function PasswordSheet({ onClose, toast }: { onClose: () => void; toast: (t: string) => void }) {
  const [current, setCurrent] = useState(''); const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const go = async () => {
    setBusy(true); setError('');
    const r = await call('changePassword', current, next);
    setBusy(false);
    if (r?.error) return setError(r.error);
    toast('Password changed'); onClose();
  };
  const ready = current.length > 0 && next.length >= 8;
  return (
    <Sheet title="Change password" onClose={onClose}>
      <p className="set-note">Other signed-in devices will be signed out.</p>
      <form className="acct" onSubmit={e => { e.preventDefault(); if (ready && !busy) go(); }}>
        <label>Current password<input className="wide" data-autofocus="" type="password" autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)} /></label>
        <label>New password<input className="wide" type="password" autoComplete="new-password" value={next} placeholder="At least 8 characters" onChange={e => setNext(e.target.value)} /></label>
        {error && <p className="acct-error" role="alert">{error}</p>}
        <div className="row"><button className="btn primary" disabled={!ready || busy}>{busy ? 'Saving…' : 'Change password'}</button></div>
      </form>
    </Sheet>
  );
}

/** Deleting an account can't be taken back, so it is asked for by name. */
function DeleteAccountSheet({ handle, host, onClose, toast }: { handle: string; host: string; onClose: () => void; toast: (t: string) => void }) {
  const [typed, setTyped] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const ready = typed.trim().replace(/^@/, '').toLowerCase() === handle.toLowerCase();
  const go = async () => {
    setBusy(true); setError('');
    const r = await call('deleteAccount');
    setBusy(false);
    if (r?.error) return setError(r.error);
    toast('Account deleted'); onClose();
  };
  return (
    <Sheet title="Delete account" onClose={onClose}>
      <p className="set-note">Permanently removes @{handle}, synced data, and published pages from {host}. {onWeb ? 'Local copies on desktop apps remain intact.' : 'Files on this computer remain untouched.'}</p>
      <form className="acct" onSubmit={e => { e.preventDefault(); if (ready && !busy) go(); }}>
        <label>Type your handle to confirm<input className="wide" data-autofocus="" value={typed} placeholder={handle} spellCheck={false} autoCapitalize="off" onChange={e => setTyped(e.target.value)} /></label>
        {error && <p className="acct-error" role="alert">{error}</p>}
        <div className="row"><button className="btn danger" disabled={!ready || busy}>{busy ? 'Deleting…' : 'Delete account'}</button><button type="button" className="btn quiet" onClick={onClose}>Cancel</button></div>
      </form>
    </Sheet>
  );
}

/** Signing in to a Ghast service. Until you do, nothing leaves this computer. */
export function AccountSheet({ state, onClose, toast }: { state: AppState; onClose: () => void; toast: (t: string) => void }) {
  const [mode, setMode] = useState<'in' | 'new'>('in');
  // Asking for a new password is a step aside from signing in, not a third kind of account.
  const [forgot, setForgot] = useState<null | 'ask' | 'off' | 'sent'>(null);
  const [said, setSaid] = useState('');
  const [url, setUrl] = useState(state.serviceURL);
  const [handle, setHandle] = useState(''); const [email, setEmail] = useState(''); const [name, setName] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  // Which service is being signed in to is for the few who run their own. It is tucked away, and opens by itself
  // only when there is no service to sign in to, or when the address is what went wrong.
  const [advanced, setAdvanced] = useState(!state.serviceURL);
  const go = async () => {
    setBusy(true); setError('');
    const r = mode === 'new' ? await call('signUp', url, handle, email, password, name) : await call('signIn', url, handle || email, password);
    setBusy(false);
    if (r?.error) { setError(r.error); if (r.code === 'unreachable' || /service address/i.test(r.error)) setAdvanced(true); return; }
    toast(r.mail === 'sent' ? `Signed in as @${r.handle}. Confirmation link emailed.` : `Signed in as @${r.handle}`); onClose();
  };
  // Only a service with a way to send email can reset a password; ask it before offering.
  const startForgot = async () => {
    setBusy(true); setError('');
    const r = await call('serviceStatus', url);
    setBusy(false);
    if (r?.error) return setError(r.error);
    if (handle.includes('@') && !email) setEmail(handle.trim());
    setForgot(r.email ? 'ask' : 'off');
  };
  const send = async () => {
    setBusy(true); setError('');
    const r = await call('forgotPassword', url, email.trim());
    setBusy(false);
    if (r?.error) return setError(r.error);
    setSaid(r.message); setForgot('sent');
  };
  const ready = url.trim() && password.length >= 8 && (mode === 'new' ? handle.trim() && email.trim() : (handle.trim() || email.trim()));
  const back = <button type="button" className="btn quiet" onClick={() => { setForgot(null); setError(''); }}>Back to sign in</button>;
  if (forgot) return (
    <Sheet title="Reset password" onClose={onClose}>
      {forgot === 'off' && <><p className="set-note">{url.replace(/^https?:\/\//, '')} has email disabled. Contact the operator to reset your password.</p><div className="acct"><div className="row">{back}</div></div></>}
      {forgot === 'sent' && <><p className="set-note">{said} Follow the link in your email to set a new password.</p><div className="acct"><div className="row">{back}</div></div></>}
      {forgot === 'ask' && <>
        <p className="set-note">We’ll email a reset link. All signed-in devices will be signed out.</p>
        <form className="acct" onSubmit={e => { e.preventDefault(); if (email.trim() && !busy) send(); }}>
          <label>Account email<input className="wide" data-autofocus="" type="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
          {error && <p className="acct-error" role="alert">{error}</p>}
          <div className="row"><button className="btn primary" disabled={!email.trim() || busy}>{busy ? 'Sending…' : 'Send reset link'}</button>{back}</div>
        </form>
      </>}
    </Sheet>
  );
  return (
    <Sheet title="Ghast account" onClose={onClose}>
      <Seg wide label="Sign in or create an account" value={mode} options={[['in', 'Sign in'], ['new', 'Create account']] as const} set={setMode} />
      <p className="set-note">Sync your library privately across devices and publish pages when you choose.</p>
      <form className="acct" onSubmit={e => { e.preventDefault(); if (ready && !busy) go(); }}>
        {mode === 'new' && <label>Name<input className="wide" data-autofocus="" value={name} placeholder="Display name" onChange={e => setName(e.target.value)} /></label>}
        <label>{mode === 'new' ? 'Handle' : 'Handle or email'}<input className="wide" data-autofocus={mode === 'new' ? undefined : ''} value={handle} placeholder={mode === 'new' ? 'letters, numbers, dashes' : ''} onChange={e => setHandle(e.target.value)} spellCheck={false} autoCapitalize="off" /></label>
        {mode === 'new' && <label>Email<input className="wide" type="email" value={email} onChange={e => setEmail(e.target.value)} /></label>}
        <label>Password<input className="wide" type="password" value={password} placeholder={mode === 'new' ? 'At least 8 characters' : ''} onChange={e => setPassword(e.target.value)} /></label>
        {error && <p className="acct-error" role="alert">{error}</p>}
        <div className="row"><button className="btn primary" disabled={!ready || busy}>{busy ? 'Working…' : mode === 'new' ? 'Create account' : 'Sign in'}</button>
          {mode === 'in' && <button type="button" className="link acct-forgot" disabled={busy || !url.trim()} onClick={startForgot}>Forgot password?</button>}</div>
        <div className={`acct-more ${advanced ? 'open' : ''}`}>
          <button type="button" className="acct-adv" aria-expanded={advanced} aria-controls="acct-adv" onClick={() => setAdvanced(!advanced)}><Icon d={I.right} size={11} />Advanced</button>
          {advanced && <div id="acct-adv">
            <label>Service address<input className="wide" value={url} placeholder="ghast.example.com" onChange={e => setUrl(e.target.value)} spellCheck={false} autoCapitalize="off" /></label>
            <p className="quiet small">{state.serviceURL ? 'Change only if you run a custom Ghast server.' : 'Enter a Ghast server address to sign in.'}</p>
          </div>}
        </div>
      </form>
    </Sheet>
  );
}
