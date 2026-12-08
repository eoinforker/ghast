import { app, dialog, shell } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { AppUpdater } from 'electron-updater';
import { UpdateState, newer, updateMode } from '../core/update';

const FIRST_LOOK = 30_000, EVERY = 6 * 3600_000;

/**
 * Keeps Ghast current from its GitHub releases, quietly. It looks a little
 * after launch and a few times a day, fetches a newer build in the
 * background, and then only says so: one row in Ghast's menu and one in
 * the tray. Nothing restarts unless the person asks; an update that is
 * ready and ignored goes in the next time Ghast is quit.
 *
 * It does nothing at all under test, when run from source, or in a build
 * the release workflow did not stamp (see updateMode). The updater itself
 * is not even loaded then.
 */
export class Updates {
  state: UpdateState = { mode: 'off', phase: 'idle' };
  private updater?: AppUpdater;
  private timer?: NodeJS.Timeout;
  private asked = false;
  private faked = false;

  constructor(private o: {
    testing: boolean;
    /** The person's switch in settings; undefined means on. */
    setting: () => boolean | undefined;
    /** Something the windows show has changed. */
    changed: () => void;
    /** Ghast is about to quit to install: windows must be allowed to close. */
    beforeRestart: () => void;
  }) {}

  /** Call at launch and whenever settings change. */
  sync() {
    if (this.faked) return;
    const mode = updateMode({ packaged: app.isPackaged, testing: this.o.testing, stamp: this.stamp(), platform: process.platform, appImage: !!process.env.APPIMAGE, setting: this.o.setting() });
    if (mode === this.state.mode) return;
    this.state = { ...this.state, mode };
    clearInterval(this.timer); this.timer = undefined;
    if (mode === 'off') { if (this.updater) { this.updater.autoDownload = false; this.updater.autoInstallOnAppQuit = false; } this.o.changed(); return; }
    const u = this.load();
    u.autoDownload = mode === 'auto';
    u.autoInstallOnAppQuit = mode === 'auto';
    setTimeout(() => this.check(), FIRST_LOOK).unref();
    this.timer = setInterval(() => this.check(), EVERY); this.timer.unref();
    this.o.changed();
  }

  /** Looks once. `manual` is the menu item: only then does Ghast answer when there is nothing new. */
  async check(manual = false) {
    if (this.state.mode === 'off' || !this.updater) return;
    if (this.state.phase === 'ready' || this.state.phase === 'downloading' || this.state.phase === 'checking') { if (manual) this.say(); return; }
    this.asked = manual;
    try { await this.updater.checkForUpdates(); }
    catch (e) { this.failed(e); }
  }

  /** Only ever called from a button the person pressed. */
  restart() {
    if (this.state.phase !== 'ready' || this.state.mode !== 'auto' || !this.updater) return;
    this.o.beforeRestart();
    this.updater.quitAndInstall(true, true);
  }

  /** Where this build's releases are, read from what the packager wrote beside the app. */
  releasesURL(): string | null {
    try {
      const yml = fs.readFileSync(path.join(process.resourcesPath, 'app-update.yml'), 'utf8');
      const owner = /^owner:\s*(\S+)/m.exec(yml)?.[1], repo = /^repo:\s*(\S+)/m.exec(yml)?.[1];
      return owner && repo && /^[\w.-]+$/.test(owner + repo) ? `https://github.com/${owner}/${repo}/releases/latest` : null;
    } catch { return null; }
  }
  download() { const url = this.releasesURL(); if (url) shell.openExternal(url); }

  /** For tests and screenshots only: show the row without an update existing. */
  pretend(state: Partial<UpdateState>) { this.faked = true; this.state = { ...this.state, ...state }; this.o.changed(); }

  private stamp(): unknown {
    try { return JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'package.json'), 'utf8')).ghastUpdates; } catch { return undefined; }
  }

  private set(patch: Partial<UpdateState>) { this.state = { ...this.state, ...patch }; this.o.changed(); }

  private failed(e: unknown) {
    // Offline, GitHub down, no release yet: none of it is the person's problem. Try again later.
    console.warn('[update]', e instanceof Error ? e.message.split('\n')[0] : e);
    if (this.state.phase !== 'ready') this.set({ phase: this.state.version && this.state.mode === 'notify' ? 'available' : 'idle' });
    if (this.asked) { this.asked = false; dialog.showMessageBox({ type: 'none', message: 'Ghast couldn’t look for a new version.', detail: 'Check the connection and try again in a while.', buttons: ['OK'] }); }
  }

  private say() {
    const s = this.state;
    const message = s.phase === 'ready' ? `Ghast ${s.version} is ready.` : s.phase === 'downloading' ? `Ghast ${s.version} is on its way.` : s.phase === 'available' ? `Ghast ${s.version} is out.` : `Ghast ${app.getVersion()} is the newest there is.`;
    const detail = s.phase === 'ready' ? 'Restart from Ghast’s menu when it suits. Otherwise it goes in the next time Ghast is quit.' : s.phase === 'available' ? 'Ghast’s menu has the way to get it.' : undefined;
    dialog.showMessageBox({ type: 'none', message, detail, buttons: ['OK'] });
  }

  private load(): AppUpdater {
    if (this.updater) return this.updater;
    // Loaded here and nowhere else, so a copy that never updates never runs a line of it.
    const u: AppUpdater = (require('electron-updater') as typeof import('electron-updater')).autoUpdater;
    u.logger = null;
    u.allowPrerelease = false;
    u.allowDowngrade = false;
    u.fullChangelog = false;
    u.on('checking-for-update', () => { if (this.state.phase === 'idle' || this.state.phase === 'available') this.set({ phase: 'checking' }); });
    u.on('update-not-available', () => { this.set({ phase: 'idle', version: undefined }); if (this.asked) { this.asked = false; this.say(); } });
    u.on('update-available', info => {
      // The feed is trusted to be signed, but not to be sensible: never show something older.
      if (!newer(app.getVersion(), info.version)) { this.set({ phase: 'idle', version: undefined }); return; }
      this.set({ phase: this.state.mode === 'auto' ? 'downloading' : 'available', version: info.version });
      if (this.asked) { this.asked = false; this.say(); }
    });
    u.on('update-downloaded', info => this.set({ phase: 'ready', version: info.version }));
    u.on('error', e => this.failed(e));
    return this.updater = u;
  }
}
