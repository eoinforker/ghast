import { Component, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './ghast.css';
import './onboarding.css';
import './palette.css';
import './grid.css';
import './places.css';
import './studio.css';
import './settings.css';
import './craft.css';
import './chrome.css';
import './rewards.css';
import './media.css';
import './cover.css';
import './directions.css';
import './occasion.css';
import './surfaces.css';
import './look.css';
import { App } from './app';
import { IslandView } from './island';
import { OverlayView } from './overlay';
import { Empty } from './parts';

/**
 * If drawing the window ever fails, say so in the window rather than leave it
 * blank. The archive is in the main process and on disk; nothing here touched it.
 */
class Whole extends Component<{ children: ReactNode }, { fault: Error | null }> {
  state = { fault: null as Error | null };
  static getDerivedStateFromError(fault: Error) { return { fault }; }
  render() {
    if (!this.state.fault) return this.props.children;
    return (
      <div className="app fault" role="alert">
        <Empty ghost title="This window couldn’t be drawn.">
          <p className="quiet">Nothing in the archive was changed. Opening the window again usually clears it.</p>
          <p className="fault-said">{String(this.state.fault.message || this.state.fault).slice(0, 240)}</p>
          <button className="btn primary" autoFocus onClick={() => location.reload()}>Open it again</button>
        </Empty>
      </div>
    );
  }
}

const hash = location.hash.replace(/^#/, '');
const root = createRoot(document.getElementById('root')!);
if (hash === 'island') { document.body.classList.add('island-body'); root.render(<IslandView />); }
else if (hash.startsWith('overlay/')) {
  const [, token, mode] = hash.split('/');
  document.body.classList.add('overlay-body');
  root.render(<OverlayView token={token} mode={mode === 'record' ? 'record' : 'shot'} />);
} else root.render(<Whole><App initialRoute={hash} /></Whole>);
