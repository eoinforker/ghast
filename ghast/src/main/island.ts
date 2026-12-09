import { BrowserWindow, screen } from 'electron';
import { Entry } from '../core/types';

export type IslandState =
  | { type: 'hidden' }
  | { type: 'card'; entry: Entry; ask: boolean; text?: string; projects?: string[] }
  | { type: 'kept'; entry: Entry; line: string }
  | { type: 'toast'; text: string; action?: string }
  | { type: 'recording'; sourceId: string; rect: Rect; display: Rect }
  | { type: 'nudge' }
  | { type: 'review'; moments: number; questions: number };

interface Rect { x: number; y: number; width: number; height: number }

const SIZES: Record<IslandState['type'], [number, number]> = {
  hidden: [10, 10], card: [440, 238], kept: [440, 112], toast: [360, 64], recording: [260, 64], nudge: [300, 64], review: [380, 64],
};

/**
 * Ghast's one small surface outside the archive: a pill at the top
 * centre of the screen. On a MacBook it grows out of the notch; on
 * Windows and other screens it sits just under the top edge. It confirms
 * a capture, takes the why, shows a recording, and (rarely) asks.
 */
export class Island {
  private win?: BrowserWindow;
  private state: IslandState = { type: 'hidden' };
  private hideTimer?: NodeJS.Timeout;
  private ready = false;
  preload = '';
  target: () => { file: string; hash: string } = () => ({ file: '', hash: '' });
  /** A nudge or look-back went by without an answer. */
  onIgnored: (type: 'nudge' | 'review') => void = () => {};

  get isUp() { return this.state.type !== 'hidden'; }
  get current() { return this.state; }

  private ensure(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win;
    this.ready = false;
    const win = new BrowserWindow({
      width: 440, height: 176, show: false, frame: false, transparent: true, resizable: false, movable: false,
      skipTaskbar: true, hasShadow: false, alwaysOnTop: true, fullscreenable: false, minimizable: false, maximizable: false,
      focusable: true, type: process.platform === 'darwin' ? 'panel' : undefined,
      webPreferences: { preload: this.preload, sandbox: false, backgroundThrottling: false },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    const t = this.target();
    win.loadFile(t.file, { hash: t.hash });
    win.webContents.once('did-finish-load', () => { this.ready = true; this.push(); });
    this.win = win;
    return win;
  }

  /** Created ahead of time so the first capture's card is instant. */
  warm() { this.ensure(); }

  private place(win: BrowserWindow, type: IslandState['type']) {
    const [w, h] = SIZES[type];
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const b = display.bounds;
    // Mac: flush with the top, so it reads as part of the notch.
    // Elsewhere: just under the top edge of the usable area.
    const y = process.platform === 'darwin' ? b.y : display.workArea.y + 8;
    win.setBounds({ x: Math.round(b.x + (b.width - w) / 2), y, width: w, height: h });
  }

  private show(state: IslandState, focus: boolean, lifetime?: number) {
    // While a recording runs, the island is its stop button. Nothing takes its place: the film would go with it.
    if (this.state.type === 'recording') return;
    clearTimeout(this.hideTimer);
    this.state = state;
    const win = this.ensure();
    this.place(win, state.type);
    this.push();
    if (focus) { win.show(); win.focus(); } else win.showInactive();
    if (lifetime) this.hideTimer = setTimeout(() => this.timedOut(), lifetime);
  }

  private timedOut() {
    const t = this.state.type;
    if (t === 'nudge' || t === 'review') this.onIgnored(t);
    this.hide();
  }

  private push() {
    if (this.ready && this.win && !this.win.isDestroyed()) {
      this.win.webContents.send('island:state', { ...this.state, mac: process.platform === 'darwin' });
    }
  }

  send(channel: string, ...args: unknown[]) { this.win?.webContents.send(channel, ...args); }

  card(entry: Entry, o: { ask: boolean; text?: string; projects?: string[] }) {
    // Asking takes the keyboard for one line; confirming never does.
    this.show({ type: 'card', entry, ask: o.ask, text: o.text, projects: o.projects }, o.ask, o.ask ? 14_000 : 2_400);
  }

  /** A why was kept with the capture: a commit. The card says so, with the person's words, then folds away. */
  kept(entry: Entry, line: string) { this.show({ type: 'kept', entry, line: line || 'Kept with a reason' }, false, 2_600); }

  /** The card's picture arrived late (a website's preview). */
  refresh(entry: Entry) {
    if (this.state.type === 'card' && this.state.entry.id === entry.id) { this.state = { ...this.state, entry }; this.push(); }
  }

  /** The designer is typing: don't leave. */
  hold() { clearTimeout(this.hideTimer); }

  toast(text: string, action?: string) { this.show({ type: 'toast', text, action }, false, action ? 7000 : 2600); }
  recording(o: { sourceId: string; rect: Rect; display: Rect }) { this.show({ type: 'recording', ...o }, false); }
  nudge() { this.show({ type: 'nudge' }, false, 7000); }
  review(moments: number, questions: number) { this.show({ type: 'review', moments, questions }, false, 12_000); }

  /** The film is in (or lost): the island is free again. */
  recordingOver() { if (this.state.type === 'recording') { this.state = { type: 'hidden' }; this.push(); } }

  hide() {
    clearTimeout(this.hideTimer);
    if (this.state.type === 'hidden' || this.state.type === 'recording') return;
    this.state = { type: 'hidden' };
    this.push();
    // Let it fold away before the window goes.
    setTimeout(() => { if (this.state.type === 'hidden') this.win?.hide(); }, 260);
  }

  destroy() { this.win?.destroy(); }
}
