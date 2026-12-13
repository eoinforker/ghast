import { useEffect, useRef, useState } from 'react';
import { ThemeID } from '../core/look';
import { type GhostMood, Mark, Mascot } from '../renderer/ghost';
import '../renderer/views/onboarding.css';
import { RETURNING, canMail, forgotPassword, signIn, signUp, web } from './backend';

/** Whether this browser has been signed in before. */
const returning = () => { try { return localStorage.getItem(RETURNING) === '1'; } catch { return false; } };

/** The why written on that block in the example project (Resources/Demo), word for word; test/web.test.ts holds it to the file. */
export const EXAMPLE_WHY = 'Four colours and a lot of white, and none of it is decoration.';

/** Session key shared with app.tsx so an incoming ?keep= link auto-saves into Inbox right after signup/signin. */
export const PENDING_KEEP_KEY = 'ghast.pendingKeep';
export interface PendingKeep { url: string; title: string; source: string }

const ETHICAL_LINE = 'Free forever · 10 GB synced · zero ads · never trained on';
const RESERVED_HANDLES = new Set([
  'app', 'web', 'api', 'explore', 'admin', 'settings', 'search', 'login', 'signin', 'signup',
  'logout', 'help', 'about', 'pricing', 'manifesto', 'download', 'privacy', 'terms', 'brand',
  'compare', 'rooms', 'library', 'shared', 's', 'u', 'i', 'p', 'files',
]);

function validKeepUrl(raw: string): string {
  const s = raw.trim().slice(0, 2000);
  if (!s) return '';
  if (/^https?:\/\/\S+$/i.test(s)) return s;
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  return '';
}

function readPendingKeep(): PendingKeep | null {
  try {
    const params = new URLSearchParams(location.search);
    const keep = validKeepUrl(params.get('keep') ?? '');
    if (keep) {
      const pending: PendingKeep = {
        url: keep,
        title: (params.get('title') ?? '').trim().slice(0, 200),
        source: (params.get('source') ?? '').trim().slice(0, 120),
      };
      sessionStorage.setItem(PENDING_KEEP_KEY, JSON.stringify(pending));
      return pending;
    }
    const raw = sessionStorage.getItem(PENDING_KEEP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const url = validKeepUrl(String(parsed?.url ?? ''));
    if (!url) return null;
    return {
      url,
      title: String(parsed?.title ?? '').trim().slice(0, 200),
      source: String(parsed?.source ?? '').trim().slice(0, 120),
    };
  } catch {
    return null;
  }
}

function looksLikeImage(url: string): boolean {
  try {
    const parsed = new URL(url, location.origin);
    if (parsed.origin !== location.origin) return false;
    const hint = `${parsed.pathname} ${parsed.searchParams.get('u') ?? ''}`;
    if (/\.(mp4|webm|mov|m4v|ogv)(?:[?&#\s]|$)/i.test(hint)) return false;
    return /^\/(api\/discover\/media|api\/arena\/picture|files\/|app\/example\/)/i.test(parsed.pathname)
      || /\.(jpe?g|png|webp|gif|avif)$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

const slugify = (s: string) => s
  .toLowerCase()
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 24);

export function deriveHandle(email: string, name = ''): string {
  const fromName = slugify(name.trim());
  const fromEmail = slugify((email.trim().split('@')[0] ?? ''));
  let base = fromName || fromEmail;
  if (!base) return '';
  if (base.length < 2) base = `${base}0`;
  if (RESERVED_HANDLES.has(base)) base = `${base}-ghast`.slice(0, 24);
  return base;
}

type Field = 'name' | 'handle' | 'email' | 'password';
const GATE_THEMES: { id: ThemeID; label: string; dot: string }[] = [
  { id: 'light', label: 'Light', dot: '#ffffff' },
  { id: 'dark', label: 'Dark', dot: '#0d0d0d' },
  { id: 'dusk', label: 'Dusk', dot: '#161b26' },
  { id: 'dawn', label: 'Dawn', dot: '#f4ede1' },
];
const THEME_KEY = 'ghast.web.theme';

function applyGateTheme(id: ThemeID) {
  const root = document.documentElement;
  root.dataset.theme = id === 'dark' || id === 'dusk' ? 'dark' : 'light';
  if (id === 'dusk' || id === 'dawn') root.dataset.look = id;
  else delete root.dataset.look;
}

/**
 * The Welcome Gate before the archive: a full-bleed 50/50 editorial split.
 * Left: open paper canvas with crisp display headline, 2-field frictionless signup (handle auto-generated silently
 * with an optional Edit handle reveal), optional incoming ?keep= preview strip, and ethical value line.
 * Right: quiet gallery alcove with a staggered 3-print collage of real Ghast works and one real why.
 * New visitors see "make your account." with "I have an account" as the quiet link; returning browsers see "welcome back.".
 */
export function Gate() {
  const [pendingKeep, setPendingKeep] = useState<PendingKeep | null>(() => readPendingKeep());
  const [keepImgErr, setKeepImgErr] = useState(false);
  const [mode, setMode] = useState<'in' | 'new'>(() => /[?&#](new|signup)\b/.test(location.search + location.hash) ? 'new' : /[?&#](signin|login)\b/.test(location.search + location.hash) ? 'in' : returning() ? 'in' : 'new');
  const [theme, setTheme] = useState<ThemeID>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'dusk' || saved === 'dawn') return saved;
    } catch { /* private window */ }
    return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const [forgot, setForgot] = useState<null | 'ask' | 'off' | 'sent'>(null);
  const [said, setSaid] = useState('');
  const [handle, setHandle] = useState(''); const [handleTouched, setHandleTouched] = useState(false); const [editHandle, setEditHandle] = useState(false); const [email, setEmail] = useState(''); const [name, setName] = useState(''); const [password, setPassword] = useState('');
  const onNameChange = (v: string) => { setName(v); if (mode === 'new' && !handleTouched) setHandle(deriveHandle(email, v)); };
  const onEmailChange = (v: string) => { setEmail(v); if (mode === 'new' && !handleTouched) setHandle(deriveHandle(v, name)); };
  const onHandleChange = (v: string) => { setHandleTouched(v.trim().length > 0); setHandle(v); };
  const effectiveHandle = mode === 'new' ? (handleTouched ? handle.trim() : (handle.trim() || deriveHandle(email, name))) : handle.trim();
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [wrong, setWrong] = useState<Field | null>(null);
  const [wink, setWink] = useState(false);
  const [hoverGhost, setHoverGhost] = useState(false);
  const winkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refs = { name: useRef<HTMLInputElement>(null), handle: useRef<HTMLInputElement>(null), email: useRef<HTMLInputElement>(null), password: useRef<HTMLInputElement>(null) };
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => () => { if (winkTimer.current) clearTimeout(winkTimer.current); }, []);
  useEffect(() => { document.title = mode === 'new' && !forgot ? 'Create an account · Ghast' : 'Sign in · Ghast'; }, [mode, forgot]);
  useEffect(() => {
    applyGateTheme(theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* private window */ }
  }, [theme]);
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = true;
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { v.pause(); return; }
    v.play().catch(() => { /* autoplay blocked: crisp poster frame remains visible */ });
  }, []);
  const fail = (message: string, field: Field | null = null) => {
    setError(message);
    setWrong(field);
    if (field === 'handle' && mode === 'new') {
      setEditHandle(true);
      setTimeout(() => refs.handle.current?.focus(), 20);
    } else if (field) {
      refs[field].current?.focus();
    }
  };
  const switchTo = (m: 'in' | 'new') => { setMode(m); setError(''); setWrong(null); setEditHandle(false); if (m === 'new' && !handle.trim()) setHandleTouched(false); };
  const sayHello = () => {
    if (winkTimer.current) clearTimeout(winkTimer.current);
    setWink(true);
    winkTimer.current = setTimeout(() => { setWink(false); winkTimer.current = null; }, 900);
  };

  /** What is still missing, in the order the fields are on the page. */
  const missing = (): [string, Field] | null => {
    if (mode === 'new') {
      if (!email.trim()) return ['Add an email, so the account can be found again.', 'email'];
      if (password.length < 8) return ['The password needs at least 8 characters.', 'password'];
      if (!effectiveHandle || effectiveHandle.length < 2) return ['Choose a handle: letters, numbers and dashes.', 'handle'];
      return null;
    }
    if (!handle.trim()) return ['Type your handle or email.', 'handle'];
    if (password.length < 8) return ['Type your password.', 'password'];
    return null;
  };
  const ready = missing() === null;
  const ghostMood: GhostMood = wink ? 'wink' : (ready || email.trim() || handle.trim()) ? 'happy' : hoverGhost ? 'wink' : 'idle';

  const go = async () => {
    const gap = missing();
    if (gap) return fail(...gap);
    setBusy(true); setError(''); setWrong(null);
    // A new account opens on the first run (src/renderer/views/firstrun.tsx), once.
    if (mode === 'new') try { localStorage.setItem('ghast.welcome', '1'); } catch { /* private window: no first run */ }
    const r = mode === 'new' ? await signUp(effectiveHandle, email.trim(), password, name.trim()) : await signIn((handle || email).trim(), password);
    if (r?.error) {
      setBusy(false);
      const isHandleErr = mode === 'new' && /handle/i.test(r.error);
      if (isHandleErr && !handle.trim() && effectiveHandle) setHandle(effectiveHandle);
      fail(r.error, isHandleErr ? 'handle' : null);
      try { localStorage.removeItem('ghast.welcome'); } catch { /* private window */ }
    }
  };
  const startForgot = async () => {
    setBusy(true); setError('');
    const r = await canMail();
    setBusy(false);
    if (r?.error) return fail(r.error);
    if (handle.includes('@') && !email) setEmail(handle.trim());
    setForgot(r.email ? 'ask' : 'off');
  };
  const send = async () => {
    if (!email.trim()) return fail('Type the email on the account.', 'email');
    setBusy(true); setError('');
    const r = await forgotPassword(email.trim());
    setBusy(false);
    if (r?.error) return fail(r.error);
    setSaid(r.message); setForgot('sent');
  };
  const back = <button type="button" className="gate-quiet gate-back" onClick={() => { setForgot(null); setError(''); setWrong(null); }}>Back to signing in</button>;
  const err = error ? <p id="gate-error" className="acct-error" role="alert">{error}</p> : null;
  /** A field with its label above it; the one the error is about says so to a screen reader. */
  const input = (f: Field, label: string, value: string, set: (v: string) => void, more: React.InputHTMLAttributes<HTMLInputElement> = {}, aside?: React.ReactNode) => (
    <div className="gate-field">
      <div className="gate-label"><label htmlFor={`gate-${f}`}>{label}</label>{aside}</div>
      <input id={`gate-${f}`} ref={refs[f]} className="wide" value={value} onChange={e => { set(e.target.value); if (wrong === f) { setWrong(null); setError(''); } }}
        aria-invalid={wrong === f || undefined} aria-describedby={wrong === f ? 'gate-error' : undefined} spellCheck={false} {...more} />
    </div>
  );
  const host = location.host;
  const title = forgot ? 'a new password.' : mode === 'new' ? 'make your account.' : returning() ? 'welcome back.' : 'sign in.';
  const line = forgot === 'off' ? `${host} can’t send email, so a password can’t be reset here. Whoever runs it can help.`
    : forgot === 'sent' ? `${said} The link opens a page to choose a new password, once, for a short while.`
    : forgot === 'ask' ? 'We’ll email you a link to choose a new one.'
    : web.note || (mode === 'new' ? ETHICAL_LINE : 'Pick up where your library left off.');
  const keepLabel = pendingKeep ? (pendingKeep.title || pendingKeep.url.replace(/^https?:\/\//i, '').slice(0, 48)) : '';

  const themeControls = (
    <>
      <div className="gate-themes" role="radiogroup" aria-label="Theme">
        {GATE_THEMES.map(t => (
          <button key={t.id} type="button" role="radio" aria-checked={theme === t.id}
            className={`gate-th ${theme === t.id ? 'on' : ''}`}
            onClick={() => setTheme(t.id)} title={t.label} aria-label={t.label}>
            <i className="gate-th-dot" style={{ background: t.dot }} aria-hidden="true" />
            <span>{t.label}</span>
          </button>
        ))}
      </div>
      {web.site && <a className="gate-quiet gate-dl" href={`${web.site}/download/`}>Desktop app</a>}
    </>
  );

  return (
    <div className="gate gate-v2">
      <header className="gate-top">
        <span className="gate-brand"><Mark size={18} />Ghast</span>
        <div className="gate-top-right">{themeControls}</div>
      </header>

      <section className="gate-left">
        <div className="gate-form-col">
          <main className="gate-form" key={forgot ? 'forgot' : 'in'}>
            <h1>{title}</h1>
            {line && <p className="gate-say">{line}</p>}
            {!forgot && pendingKeep && (
              <div className="gate-keep-strip" role="status">
                {!keepImgErr && looksLikeImage(pendingKeep.url) && (
                  <img
                    className="gate-keep-thumb"
                    src={pendingKeep.url}
                    alt=""
                    onError={() => setKeepImgErr(true)}
                  />
                )}
                <div className="gate-keep-copy">
                  <b>{mode === 'new' ? 'Sign up' : 'Sign in'} to keep {keepLabel} in your Ghast</b>
                  {pendingKeep.source && <span>from {(() => {
                    try {
                      const host = new URL(pendingKeep.source).hostname.replace(/^www\./, '');
                      if (host.endsWith('.workers.dev') && host.includes('ghast')) return 'Ghast';
                      return host;
                    } catch {
                      return pendingKeep.source;
                    }
                  })()}</span>}
                </div>
                <button
                  type="button"
                  className="gate-quiet gate-keep-dismiss"
                  aria-label="Dismiss pending item"
                  title="Dismiss"
                  onClick={() => {
                    setPendingKeep(null);
                    try { sessionStorage.removeItem(PENDING_KEEP_KEY); } catch { /* private window */ }
                  }}
                >
                  ×
                </button>
              </div>
            )}
            {forgot ? <>
              {forgot === 'ask' ? <form className="acct" noValidate onSubmit={e => { e.preventDefault(); if (!busy) send(); }}>
                {input('email', 'The email on the account', email, setEmail, { type: 'email', autoComplete: 'email', autoFocus: true })}
                {err}
                <button type="submit" className={`btn primary gate-go${email.trim() ? ' ready' : ''}`} disabled={busy}>{busy ? 'One moment…' : 'Send the link'}</button>
                {back}
              </form> : <div className="acct">{back}</div>}
            </> : <>
              <form className="acct" noValidate onSubmit={e => { e.preventDefault(); if (!busy) go(); }}>
                <div className="gate-fields" key={mode}>
                  {mode === 'new' ? (
                    <>
                      {input('email', 'Email', email, onEmailChange, { type: 'email', autoFocus: true, autoComplete: 'email', placeholder: 'you@example.com' })}
                      {input('password', 'Password', password, setPassword, { type: 'password', autoComplete: 'new-password', placeholder: 'At least 8 characters' })}
                      <div className="gate-handle-row">
                        <span className="gate-handle-preview">
                          Handle <b>@{effectiveHandle || 'you'}</b>
                        </span>
                        <button
                          type="button"
                          className="gate-quiet gate-edit-handle"
                          aria-expanded={editHandle}
                          onClick={() => {
                            const next = !editHandle;
                            setEditHandle(next);
                            if (next && !handle.trim() && effectiveHandle) setHandle(effectiveHandle);
                            if (next) setTimeout(() => refs.handle.current?.focus(), 20);
                          }}
                        >
                          {editHandle ? 'Hide handle' : 'Edit handle'}
                        </button>
                      </div>
                      {editHandle && (
                        <>
                          {input('handle', 'Handle', handle, onHandleChange, { name: 'username', autoComplete: 'username', autoCapitalize: 'off', placeholder: 'letters, numbers, dashes' })}
                          {input('name', 'Name', name, onNameChange, { autoComplete: 'name', placeholder: 'How you want to appear', spellCheck: true }, <span className="gate-opt">Optional</span>)}
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      {input('handle', 'Handle or email', handle, setHandle, { name: 'username', autoFocus: true, autoComplete: 'username', autoCapitalize: 'off' })}
                      {input('password', 'Password', password, setPassword, { type: 'password', autoComplete: 'current-password' },
                        <button type="button" className="gate-quiet acct-forgot" disabled={busy} onClick={startForgot}>Forgot it?</button>)}
                    </>
                  )}
                </div>
                {err}
                <button type="submit" className={`btn primary gate-go${ready ? ' ready' : ''}`} disabled={busy}>{busy ? 'One moment…' : mode === 'new' ? 'Create account' : 'Sign in'}</button>
                <p className="gate-alt"><button type="button" className="gate-quiet gate-switch" onClick={() => switchTo(mode === 'new' ? 'in' : 'new')}>{mode === 'new' ? 'I have an account' : 'Create an account'}</button></p>
              </form>
            </>}
          </main>
        </div>

        <footer className="gate-foot">
          <p className="gate-pledge">{mode === 'new' ? 'Private by default · export your files anytime' : ETHICAL_LINE}</p>
        </footer>
      </section>

      <aside className="gate-gallery" aria-label="From a Ghast collection">
        <div className="gate-collage">
          <figure className="gate-plate gate-plate-top" aria-hidden="true">
            <img src="/app/example/forker-bookshop-door.webp" width={1066} height={1600} alt="" />
          </figure>
          <figure className="gate-plate gate-plate-hero">
            <div className="gate-media-frame" style={{ backgroundColor: '#121212' }}>
              <video
                ref={videoRef}
                src="/app/example/forker-sunset.mp4"
                poster="/app/example/forker-sunset.webp"
                width={720}
                height={1280}
                autoPlay
                muted
                loop
                playsInline
                preload="auto"
                aria-label="Late afternoon sun shimmering across dark water"
              />
            </div>
            <span
              className="gate-perch"
              role="button"
              tabIndex={0}
              aria-label="Say hello to Ghast"
              onClick={sayHello}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sayHello(); }
              }}
              onPointerEnter={e => { if (e.pointerType === 'mouse') setHoverGhost(true); }}
              onPointerLeave={() => setHoverGhost(false)}
            >
              <Mascot mood={ghostMood} />
            </span>
          </figure>
          <figure className="gate-plate gate-plate-bot" aria-hidden="true">
            <img src="/app/example/forker-rain-crowd.webp" width={1600} height={1066} alt="" />
          </figure>
        </div>

        <div className="gate-caption">
          <span className="gate-why-line">Late light on the crossing, rain on the steps.</span>
          <span className="gate-credit">Field study · motion &amp; 35mm</span>
        </div>
      </aside>
    </div>
  );
}
