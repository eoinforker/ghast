// Ghast for the browser. The same windows as the desktop app
// (src/renderer), with backend.ts behind them in place of Electron.
import './install';
import { Component, ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import '../renderer/styles.css';
import '../renderer/ghast.css';
import '../renderer/onboarding.css';
import '../renderer/palette.css';
import '../renderer/grid.css';
import '../renderer/places.css';
import '../renderer/studio.css';
import '../renderer/settings.css';
import '../renderer/craft.css';
import '../renderer/chrome.css';
import '../renderer/rewards.css';
import '../renderer/media.css';
import '../renderer/cover.css';
import '../renderer/directions.css';
import './web.css';
import '../renderer/occasion.css';
import '../renderer/surfaces.css';
import './calm.css';
import '../renderer/look.css';
import { detectURL } from '../core/detect';
import { App } from '../renderer/app';
import { Empty, SkeletonApp } from '../renderer/parts';
import { bringIn, call, currentProject, start, tell, web } from './backend';
import { Gate } from './gate';
import { Phone } from './phone';

/** If drawing the page ever fails, say so on the page rather than leave it blank. Nothing in the account was touched. */
class Whole extends Component<{ children: ReactNode }, { fault: Error | null }> {
  state = { fault: null as Error | null };
  static getDerivedStateFromError(fault: Error) { return { fault }; }
  render() {
    if (!this.state.fault) return this.props.children;
    return (
      <div className="app fault" role="alert">
        <Empty ghost title="This page couldn’t be drawn.">
          <p className="quiet">Nothing in the archive was changed. Opening the page again usually clears it.</p>
          <p className="fault-said">{String(this.state.fault.message || this.state.fault).slice(0, 240)}</p>
          <button className="btn primary" autoFocus onClick={() => location.reload()}>Open it again</button>
        </Empty>
      </div>
    );
  }
}

function Root() {
  const phase = useSyncExternalStore(web.watch, () => web.phase);
  const [route] = useState(() => location.hash.replace(/^#/, ''));
  // Pasting outside a field keeps what was pasted: pictures and files as themselves, an address as a link, words as a note.
  useEffect(() => {
    if (phase !== 'app') return;
    const paste = async (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable)) return;
      const files = [...(e.clipboardData?.files ?? [])], said = e.clipboardData?.getData('text/plain').trim() ?? '', into = currentProject();
      if (files.length) { e.preventDefault(); const n = await bringIn(files); if (n) tell(`${n === 1 ? 'Pasted' : `${n} pasted`} into ${into}`); return; }
      if (!said) return;
      e.preventDefault();
      const link = !/\s/.test(said) ? detectURL(said) : null;
      await call('addNote', into, link ? { kind: 'link', link, label: said.replace(/^https?:\/\//i, '') } : { kind: 'note', body: said.slice(0, 100_000) });
      tell(`${link ? 'Link' : 'Note'} pasted into ${into}`);
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, [phase]);
  if (phase === 'boot') return <SkeletonApp />;
  // Phone is the Android app's share sheet and its gestures (phone.tsx); in a browser it draws nothing.
  if (phase === 'gate') return <><Gate /><Phone phase={phase} /></>;
  return <><Whole><App initialRoute={route} /></Whole><Phone phase={phase} /></>;
}

createRoot(document.getElementById('root')!).render(<Root />);
start();

// The worker keeps the app's own files (never anything of the archive) so the page opens with no connection. Only
// once someone is signed in: a browser that was only shown the sign-in page, or was signed out, keeps nothing.
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const register = () => { if (web.phase === 'app') navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(() => {}); };
  web.watch(register); window.addEventListener('load', register);
}
