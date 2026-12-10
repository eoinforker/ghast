import { useEffect, useRef, useState } from 'react';
import { ThemeID } from '../core/look';
import { Mark, Mascot } from '../renderer/ghost';
import { RETURNING, canMail, forgotPassword, signIn, signUp, web } from './backend';

/** Whether this browser has been signed in before. */
const returning = () => { try { return localStorage.getItem(RETURNING) === '1'; } catch { return false; } };

/** The why written on that block in the example project (Resources/Demo), word for word; test/web.test.ts holds it to the file. */
export const EXAMPLE_WHY = 'Four colours and a lot of white, and none of it is decoration.';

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
 * The page before the archive: signing in, making an account, asking for a new password. A small composition in the
 * middle of the page: one real block from the example (the work and its line of why) beside a short form. The button
 * is always ready; pressed too early, it says what is missing and puts the cursor there.
 */
export function Gate() {
  // A new visitor arrives from the website to make an account; one who has one says so with a link.
  // A browser that has never been signed in is someone new: they are asked to make an account, and signing in is the
  // quiet link. A browser that has been signed in before is welcomed back (RETURNING, set by backend.ts).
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
  const [handle, setHandle] = useState(''); const [email, setEmail] = useState(''); const [name, setName] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [wrong, setWrong] = useState<Field | null>(null);
  const refs = { name: useRef<HTMLInputElement>(null), handle: useRef<HTMLInputElement>(null), email: useRef<HTMLInputElement>(null), password: useRef<HTMLInputElement>(null) };
  useEffect(() => { document.title = mode === 'new' && !forgot ? 'Create an account · Ghast' : 'Sign in · Ghast'; }, [mode, forgot]);
  useEffect(() => {
    applyGateTheme(theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* private window */ }
  }, [theme]);
  const fail = (message: string, field: Field | null = null) => { setError(message); setWrong(field); if (field) refs[field].current?.focus(); };
  const switchTo = (m: 'in' | 'new') => { setMode(m); setError(''); setWrong(null); };

  /** What is still missing, in the order the fields are on the page. */
  const missing = (): [string, Field] | null => {
    if (mode === 'new') {
      if (!handle.trim()) return ['Choose a handle: letters, numbers and dashes.', 'handle'];
      if (!email.trim()) return ['Add an email, so the account can be found again.', 'email'];
    } else if (!handle.trim()) return ['Type your handle or email.', 'handle'];
    if (password.length < 8) return [mode === 'new' ? 'The password needs at least 8 characters.' : 'Type your password.', 'password'];
    return null;
  };
  const go = async () => {
    const gap = missing();
    if (gap) return fail(...gap);
    setBusy(true); setError(''); setWrong(null);
    // A new account opens on the first run (src/renderer/views/firstrun.tsx), once.
    if (mode === 'new') try { localStorage.setItem('ghast.welcome', '1'); } catch { /* private window: no first run */ }
    const r = mode === 'new' ? await signUp(handle.trim(), email.trim(), password, name.trim()) : await signIn((handle || email).trim(), password);
    if (r?.error) { setBusy(false); fail(r.error); try { localStorage.removeItem('ghast.welcome'); } catch { /* private window */ } }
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
    : web.note || (mode === 'new' ? 'A calm home for everything you collect — and why you kept it.' : '');
  return (
    <div className="gate">
      <header className="gate-top">
        <span className="gate-brand"><Mark size={18} />Ghast</span>
        <div className="gate-top-right">
          <div className="gate-themes" role="radiogroup" aria-label="Theme">
            {GATE_THEMES.map(t => (
              <button key={t.id} type="button" role="radio" aria-checked={theme === t.id}
                className={`gate-th ${theme === t.id ? 'on' : ''}`}
                onClick={() => setTheme(t.id)} title={t.label}>
                <i className="gate-th-dot" style={{ background: t.dot }} aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
          {web.site && <a className="gate-quiet gate-dl" href={`${web.site}/download/`}>Desktop app</a>}
        </div>
      </header>
      <div className="gate-stage">
        {/* One real block from the example beside the three things Ghast promises. */}
        <div className="gate-side">
          <figure className="gate-work">
            <div className="gate-frame">
              <img src="/app/example.jpg" width={900} height={900} alt="Lozenge Composition, Piet Mondrian: a diamond canvas of white with crisp black lines and four primary colour planes" />
              <span className="gate-perch"><Mascot /></span>
            </div>
            <figcaption><i className="why">{EXAMPLE_WHY}</i><span>Lozenge Composition, Mondrian</span></figcaption>
          </figure>
          <ul className="gate-props" aria-label="Why Ghast">
            <li>
              <b>Free forever · 10 GB synced free</b>
              <span>Extra storage at cost ($0.05/GB/mo) — vs $7–$12/mo elsewhere.</span>
            </li>
            <li>
              <b>Save from anywhere</b>
              <span>Photos, videos, links, Are.na, Instagram, Pinterest, bookmarks.</span>
            </li>
            <li>
              <b>Private until you publish</b>
              <span>Arrange a board, share a garden, or turn your whys into standards.</span>
            </li>
          </ul>
        </div>
        <main className="gate-form" key={forgot ? 'forgot' : 'in'}>
          <h1>{title}</h1>
          {line && <p className="gate-say">{line}</p>}
          {forgot ? <>
            {forgot === 'ask' ? <form className="acct" noValidate onSubmit={e => { e.preventDefault(); if (!busy) send(); }}>
              {input('email', 'The email on the account', email, setEmail, { type: 'email', autoComplete: 'email', autoFocus: true })}
              {err}
              <button className="btn primary gate-go" disabled={busy}>{busy ? 'One moment…' : 'Send the link'}</button>
              {back}
            </form> : <div className="acct">{back}</div>}
          </> : <>
            <form className="acct" noValidate onSubmit={e => { e.preventDefault(); if (!busy) go(); }}>
              <div className="gate-fields" key={mode}>
                {mode === 'new' && input('name', 'Name', name, setName, { autoComplete: 'name', placeholder: 'How you want to appear', spellCheck: true })}
                {input('handle', mode === 'new' ? 'Handle' : 'Handle or email', handle, setHandle, { name: 'username', autoFocus: true, autoComplete: 'username', autoCapitalize: 'off', placeholder: mode === 'new' ? 'letters, numbers, dashes' : '' })}
                {mode === 'new' && input('email', 'Email', email, setEmail, { type: 'email', autoComplete: 'email' })}
                {input('password', 'Password', password, setPassword, { type: 'password', autoComplete: mode === 'new' ? 'new-password' : 'current-password', placeholder: mode === 'new' ? 'At least 8 characters' : '' },
                  mode === 'in' && <button type="button" className="gate-quiet acct-forgot" disabled={busy} onClick={startForgot}>Forgot it?</button>)}
              </div>
              {err}
              <button className="btn primary gate-go" disabled={busy}>{busy ? 'One moment…' : mode === 'new' ? 'Create account' : 'Sign in'}</button>
              <p className="gate-alt"><button type="button" className="gate-quiet gate-switch" onClick={() => switchTo(mode === 'new' ? 'in' : 'new')}>{mode === 'new' ? 'I have an account' : 'Create an account'}</button></p>
              <p className="gate-pledge">Free forever · 10 GB synced free · No feeds or follower counts · Export anytime</p>
            </form>
          </>}
        </main>
      </div>
    </div>
  );
}
