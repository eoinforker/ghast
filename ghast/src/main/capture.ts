import { BrowserWindow, NativeImage, desktopCapturer, nativeImage, screen, shell, systemPreferences } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { classify, cleanWindowTitle, parseFigmaLink } from '../core/detect';
import { Archive } from '../core/store';
import { Entry, EntryKind, Origin, isImageFile, isVideoFile, newEntry } from '../core/types';
import { aiErrorMessage, describeCapture } from './ai';
import { clearClipboard, readClip, readImage, readText, restoreClipboard, snapshotClipboard } from './clip';
import { Island } from './island';
import { Front, FrontTracker, canSendKeys, pressWithCommand } from './platform';
import { aiOf } from './vault';
import { currentDirection, keepWhy } from '../core/directions';
import { readPictureNote } from '../core/picmeta';

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const isMac = process.platform === 'darwin';

interface Shot { image: NativeImage; display: Electron.Display; sourceId: string }

/**
 * One gesture for everything. Position what you want, then shoot:
 * Ghast works out what's selected and keeps it in its own form, with
 * where it came from. Nothing selected: drag over an area, or record.
 */
export class Capture {
  /** The frozen screen the overlay is showing, by token. */
  shots = new Map<string, Shot>();
  /** True while the first run is taking its capture. */
  private guided = false;
  private overlay?: BrowserWindow;
  private overlayToken?: string;
  private pendingLink?: { link: string; label?: string };
  private busy = false;
  recording: { startedAt: number; front: Front } | null = null;
  onRendererURL: (hash: string) => { file: string; hash: string } = () => ({ file: '', hash: '' });
  preload = '';

  constructor(private archive: Archive, private front: FrontTracker, private island: Island) {}

  get isBusy() { return this.busy || !!this.overlay || !!this.recording || this.island.isUp; }

  // MARK: The gesture

  /**
   * Asks the island to finish the film. True while there is a recording to wait for. If the recorder was asked
   * a while ago and never answered (its window died), the recording is let go, so capturing isn't stuck behind it.
   */
  private stopAsked = 0;
  private stopRecording(): boolean {
    if (!this.recording) return false;
    if (this.island.current.type !== 'recording' || (this.stopAsked && Date.now() - this.stopAsked > 5000)) { this.recordingDone(null, null, 'webm', 0); return false; }
    this.stopAsked ||= Date.now();
    this.island.send('recording:stop');
    return true;
  }

  async shoot() {
    if (this.stopRecording()) return;
    if (this.busy || this.overlay) return;
    this.busy = true;
    try {
      const front = await this.front.detail();
      const inFigma = /figma/i.test(front.app ?? '');
      if (inFigma && canSendKeys()) {
        if (await this.figma(front)) return;
      } else if (canSendKeys()) {
        const sel = await this.readSelection();
        switch (sel.type) {
          case 'figma': return void await this.saveLink(sel.link.url, front, 'figma');
          case 'link': return void await this.saveLink(sel.url, front, 'link');
          case 'text': return void this.saveText(sel.text, sel.html, front);
          case 'image': {
            const img = sel.image;
            if (img) return void this.saveImage(img, front, 'capture', 'gesture');
            break;
          }
          case 'files': {
            const made = sel.files.map(f => this.importFile(f, this.archive.settings.currentProject, 'gesture')).filter(Boolean) as Entry[];
            if (made.length) return void this.afterCapture(made[made.length - 1], made.length > 1 ? `${made.length} files kept` : undefined);
            break;
          }
        }
      }
      // Nothing selected: capture mode.
      await this.openOverlay('shot', front.url ? { link: front.url } : undefined);
    } finally { this.busy = false; }
  }

  /**
   * What's selected, read the way a person would: press copy and see what
   * lands on the clipboard. The clipboard is put back afterwards.
   */
  private async readSelection() {
    const before = await snapshotClipboard();
    clearClipboard();
    pressWithCommand('c');
    let clip = await readClip();
    for (let i = 0; i < 6 && !clip.text && !clip.hasImage && !clip.files?.length; i++) { await wait(45); clip = await readClip(); }
    const changed = !!(clip.text || clip.hasImage || clip.files?.length);
    const sel = classify(clip, changed);
    const image = sel.type === 'image' ? await readImage() : null;
    await restoreClipboard(before);
    return { ...sel, image };
  }

  /**
   * In Figma: "Copy as PNG" gives the selected frame as Figma renders it,
   * and "Copy link to selection" gives the way back to it. No plugin.
   */
  private async figma(front: Front): Promise<boolean> {
    const before = await snapshotClipboard();
    clearClipboard();
    pressWithCommand('c', true); // ⇧⌘C / Ctrl+Shift+C: Copy as PNG
    let img = await readImage();
    for (let i = 0; i < 20 && !img; i++) { await wait(60); img = await readImage(); }
    clearClipboard();
    pressWithCommand('l'); // ⌘L / Ctrl+L: Copy link to selection
    let link = '';
    for (let i = 0; i < 8 && !link; i++) { await wait(50); link = (await readText()).trim(); }
    await restoreClipboard(before);
    const parsed = parseFigmaLink(link);
    if (!img) {
      // Nothing selected, or the copy didn't land: drag over it instead, keeping the link.
      await this.openOverlay('shot', parsed ? { link: parsed.url, label: parsed.fileName } : undefined);
      return true;
    }
    const e = this.saveImage(img, front, 'figma', 'gesture', false);
    if (parsed) { e.link = parsed.url; e.windowTitle = parsed.fileName ?? front.title; }
    this.archive.update(e.id, e);
    this.afterCapture(e);
    return true;
  }

  // MARK: Saving

  private base(kind: EntryKind, front: Front, origin: Origin): Entry {
    const e = newEntry(kind, this.archive.settings.currentProject);
    e.sourceApp = front.app; e.windowTitle = front.title; e.origin = origin;
    return e;
  }

  saveImage(img: NativeImage, front: Front, kind: EntryKind, origin: Origin, announce = true): Entry {
    const file = this.archive.newMediaPath('png');
    fs.writeFileSync(file, img.toPNG());
    const size = img.getSize();
    const e = this.base(kind, front, origin);
    e.imageFile = path.basename(file); e.width = size.width; e.height = size.height;
    if (front.url && kind !== 'figma') e.link = front.url;
    this.archive.add(e);
    if (announce) this.afterCapture(e);
    this.describe(e);
    return e;
  }

  private saveText(text: string, html: string | undefined, front: Front) {
    const e = this.base('text', front, 'gesture');
    e.body = text;
    if (front.url) e.link = front.url;
    if (html && html.length < 2_000_000) {
      const file = this.archive.newMediaPath('html');
      fs.writeFileSync(file, html);
      e.mediaFile = path.basename(file);
    }
    this.archive.add(e);
    this.afterCapture(e);
  }

  /** A website (or a Figma link without a picture): the link now, its picture a moment later. */
  private async saveLink(url: string, front: Front, kind: 'link' | 'figma') {
    const e = this.base(kind, front, 'gesture');
    e.link = url;
    const figma = parseFigmaLink(url);
    if (figma) { e.label = figma.fileName; e.sourceApp = 'Figma'; }
    else { try { e.label = new URL(url).hostname.replace(/^www\./, ''); } catch { /* keep */ } }
    this.archive.add(e);
    this.afterCapture(e);
    if (!figma) this.previewPage(e.id, url).catch(() => {});
  }

  /** A link handed in by ghast://save, from the extension, a Shortcut or another app. */
  async saveFromLink(url: string, why?: string) {
    const front: Front = { app: 'Link', title: '', url, at: Date.now() };
    const e = this.base('link', front, 'manual');
    e.link = url;
    try { e.label = new URL(url).hostname.replace(/^www\./, ''); } catch { /* keep the address */ }
    if (why) e.rationale = why;
    this.archive.add(e);
    this.afterCapture(e);
    this.previewPage(e.id, url).catch(() => {});
    return e;
  }

  /** Loads the page out of sight and keeps a picture of it and its title. */
  async previewPage(id: string, url: string) {
    const win = new BrowserWindow({ show: false, width: 1280, height: 800, webPreferences: { sandbox: true, partition: 'ghast-preview', backgroundThrottling: false } });
    win.webContents.setAudioMuted(true);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    try {
      await Promise.race([win.loadURL(url), wait(9000).then(() => { throw new Error('slow'); })]);
      await wait(900);
      const img = await win.webContents.capturePage();
      const title = win.webContents.getTitle();
      if (!img.isEmpty()) {
        const file = this.archive.newMediaPath('png');
        fs.writeFileSync(file, img.toPNG());
        const size = img.getSize();
        const cur = this.archive.get(id);
        if (cur) {
          this.archive.update(id, { imageFile: path.basename(file), width: size.width, height: size.height, label: title && !/^https?:/.test(title) ? title : cur.label });
          this.island.refresh(this.archive.get(id)!);
        }
      }
    } finally { win.destroy(); }
  }

  /** Brings a file in as itself: a picture, a recording, a note, a page. */
  importFile(file: string, project: string, origin: Origin, at?: Date): Entry | null {
    let stat: fs.Stats;
    try { stat = fs.statSync(file); } catch { return null; }
    if (!stat.isFile()) return null;
    const name = path.basename(file);
    const ext = path.extname(name).slice(1).toLowerCase();
    const when = at ?? stat.mtime;
    const copy = () => { const to = this.archive.newMediaPath(ext, when); fs.copyFileSync(file, to); return path.basename(to); };
    let e: Entry;
    if (isImageFile(name)) {
      e = newEntry('capture', project, when);
      e.imageFile = copy();
      try {
        const dest = path.join(this.archive.imagesDir, e.imageFile);
        const s = nativeImage.createFromPath(dest).getSize();
        if (s.width) { e.width = s.width; e.height = s.height; }
        if (/\.(png|jpe?g)$/i.test(name) && stat.size < 40_000_000) {
          const note = readPictureNote(new Uint8Array(fs.readFileSync(dest)));
          if (note) Object.assign(e, keepWhy(e, note, Date.now()));
        }
      } catch { /* unknown format */ }
    } else if (isVideoFile(name)) {
      e = newEntry('recording', project, when); e.mediaFile = copy();
    } else if (['txt', 'md', 'markdown', 'rtf'].includes(ext) && stat.size < 400_000) {
      e = newEntry('text', project, when); e.body = fs.readFileSync(file, 'utf8');
    } else if (['html', 'htm'].includes(ext) && stat.size < 5_000_000) {
      e = newEntry('link', project, when); e.mediaFile = copy();
    } else {
      e = newEntry('note', project, when); e.body = name;
    }
    e.label = name.replace(/\.[^.]+$/, ''); e.sourcePath = file; e.origin = origin;
    if (origin === 'screenshots') { e.sourceApp = this.front.work.app; e.windowTitle = this.front.work.title; e.label = undefined; }
    this.archive.add(e);
    if (e.imageFile && origin !== 'import' && origin !== 'folder') this.describe(e);
    return e;
  }

  private afterCapture(e: Entry, text?: string) {
    // On a direction, the card says which: what is kept goes on it.
    const on = currentDirection(this.archive.projects.find(p => p.name === e.project));
    const at = new Map<string, string>();
    for (const x of this.archive.entries) if (!x.example && (at.get(x.project) ?? '') < x.createdAt) at.set(x.project, x.createdAt);
    const others = this.archive.projects.filter(p => !p.archived && !p.example && p.name !== e.project).map(p => p.name).sort((a, b) => (at.get(b) ?? '').localeCompare(at.get(a) ?? ''));
    const projects = [e.project, ...others].slice(0, 5);
    this.island.card(e, { ask: this.archive.settings.askWhy && !this.guided, text: text ?? (on && e.direction === on.id ? `Kept in ${e.project} · on ${on.name}` : undefined), projects });
  }

  /**
   * The first run's capture: the same overlay, but the why is asked in the
   * window afterwards rather than on the island, and the caller is told
   * when the overlay has gone, whether or not anything was kept.
   */
  async guidedShot(hide: () => Promise<void>, done: () => void) {
    if (this.guided || this.overlay) return;
    this.guided = true;
    await hide();
    await this.openOverlay('shot');
    const finish = () => setTimeout(() => { this.guided = false; done(); }, 80);
    const win = this.overlay as BrowserWindow | undefined; // opened by the line above, or not
    if (win) win.once('closed', finish); else finish();
  }

  /** With an AI key: a factual line about what the capture shows. Never a reason. */
  private describe(e: Entry) {
    const ai = aiOf(this.archive.settings);
    if (ai.provider === 'none' || !ai.key || !e.imageFile) return;
    const file = this.archive.mediaPath(e.imageFile);
    if (!file) return;
    describeCapture(ai, file, [e.sourceApp, e.windowTitle].filter(Boolean).join(', '))
      .then(note => { if (note) this.archive.update(e.id, { ai: note }); })
      .catch(err => console.warn('Ghast: describing a capture failed:', aiErrorMessage(err)));
  }

  // MARK: Capture mode

  hasScreenAccess(): boolean {
    return !isMac || systemPreferences.getMediaAccessStatus('screen') === 'granted';
  }

  async grabScreen(display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())): Promise<Shot | null> {
    const px = { width: Math.round(display.size.width * display.scaleFactor), height: Math.round(display.size.height * display.scaleFactor) };
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: px });
    const src = sources.find(s => s.display_id === String(display.id)) ?? sources[0];
    if (!src || src.thumbnail.isEmpty()) return null;
    return { image: src.thumbnail, display, sourceId: src.id };
  }

  /** Freezes the screen and lets the designer drag over what they want. */
  async openOverlay(mode: 'shot' | 'record', link?: { link: string; label?: string }) {
    // One overlay at a time, counted from the moment it is asked for: reading the screen takes a moment, and a
    // key held down or a button pressed twice in that moment would stack frozen screens nothing could close.
    // Asking for a capture while a recording runs ends the recording, as the gesture does.
    if (this.stopRecording()) return;
    if (this.overlay || this.opening) return;
    this.opening = true;
    try { await this.open(mode, link); } finally { this.opening = false; }
  }
  private opening = false;
  private took = false;
  /** Opens capture mode and says how it ended: something was kept, it was backed out of, or it never opened. */
  async overlayOutcome(mode: 'shot' | 'record'): Promise<'kept' | 'cancelled' | 'none'> {
    this.took = false;
    await this.openOverlay(mode);
    const win = this.overlay;
    if (!win) return 'none';
    await new Promise<void>(done => win.once('closed', () => done()));
    return this.took ? 'kept' : 'cancelled';
  }
  private async open(mode: 'shot' | 'record', link?: { link: string; label?: string }) {
    if (!this.hasScreenAccess()) {
      this.island.toast('Ghast needs Screen Recording access', 'screen-access');
      // Asking for the screen is what makes macOS list Ghast in Settings.
      desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).catch(() => {});
      return;
    }
    const shot = await this.grabScreen();
    if (!shot) { this.island.toast('Couldn’t see the screen'); return; }
    const token = Math.random().toString(36).slice(2);
    this.shots.set(token, shot);
    this.overlayToken = token;
    this.pendingLink = link;
    const b = shot.display.bounds;
    const win = new BrowserWindow({
      x: b.x, y: b.y, width: b.width, height: b.height,
      frame: false, transparent: false, resizable: false, movable: false, skipTaskbar: true, show: false,
      alwaysOnTop: true, fullscreenable: false, hasShadow: false, enableLargerThanScreen: true, backgroundColor: '#000000',
      webPreferences: { preload: this.preload, sandbox: false },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    const target = this.onRendererURL(`overlay/${token}/${mode}`);
    win.loadFile(target.file, { hash: target.hash });
    win.once('ready-to-show', () => { win.setBounds(b); win.show(); win.focus(); });
    win.on('closed', () => { if (this.overlay === win) this.overlay = undefined; this.shots.delete(token); });
    this.overlay = win;
  }

  closeOverlay() { this.overlay?.close(); }

  /** The overlay's answer: an area in the display's points, or nothing for the whole screen. */
  async overlayDone(token: string, rect: { x: number; y: number; width: number; height: number } | null, mode: 'shot' | 'record') {
    const shot = this.shots.get(token);
    const link = this.pendingLink;
    this.pendingLink = undefined;
    if (!shot) return this.closeOverlay();
    this.took = true;
    const front = { ...this.front.work };
    const full = { x: 0, y: 0, width: shot.display.size.width, height: shot.display.size.height };
    const area = rect && rect.width >= 6 && rect.height >= 6 ? rect : full;
    if (mode === 'record') {
      const keep = { ...shot };
      this.closeOverlay();
      this.recording = { startedAt: Date.now(), front };
      this.island.recording({ sourceId: keep.sourceId, rect: area, display: full });
      return;
    }
    const size = shot.image.getSize();
    const sx = size.width / shot.display.size.width, sy = size.height / shot.display.size.height;
    const cropped = shot.image.crop({
      x: Math.round(area.x * sx), y: Math.round(area.y * sy),
      width: Math.max(1, Math.round(area.width * sx)), height: Math.max(1, Math.round(area.height * sy)),
    });
    this.closeOverlay();
    const figma = link ? parseFigmaLink(link.link) : null;
    const e = this.saveImage(cropped, front, figma ? 'figma' : 'capture', 'gesture', false);
    if (link) { e.link = link.link; if (link.label) e.label = link.label; this.archive.update(e.id, e); }
    this.afterCapture(e);
  }

  /** The island finished a recording: the film and its first frame. */
  recordingDone(data: Buffer | null, poster: Buffer | null, ext: string, duration: number, size?: { width: number; height: number }) {
    const rec = this.recording;
    this.recording = null;
    this.stopAsked = 0;
    this.island.recordingOver();
    if (!rec || !data || data.length < 200) { this.island.toast('Recording dropped'); return; }
    const when = new Date(rec.startedAt);
    const file = this.archive.newMediaPath(ext, when);
    fs.writeFileSync(file, data);
    const e = newEntry('recording', this.archive.settings.currentProject, when);
    e.mediaFile = path.basename(file); e.duration = Math.round(duration * 10) / 10;
    e.sourceApp = rec.front.app; e.windowTitle = rec.front.title; e.origin = 'gesture';
    if (rec.front.url) e.link = rec.front.url;
    if (poster) {
      const p = this.archive.newMediaPath('png', when);
      fs.writeFileSync(p, poster);
      e.imageFile = path.basename(p);
    }
    if (size) { e.width = size.width; e.height = size.height; }
    this.archive.add(e);
    this.afterCapture(e);
  }

  // MARK: On its own

  /**
   * A quiet picture of the screen, for automatic capture. Returns the
   * image and its pixels for comparing; the caller decides to keep it.
   */
  async quietShot(): Promise<{ image: NativeImage; pixels: Buffer; width: number; height: number } | null> {
    if (!this.hasScreenAccess()) return null;
    const shot = await this.grabScreen();
    if (!shot) return null;
    const small = shot.image.resize({ width: 160 });
    const s = small.getSize();
    return { image: shot.image, pixels: small.toBitmap(), width: s.width, height: s.height };
  }

  keepSnapshot(image: NativeImage, change: number): Entry {
    const front = this.front.work;
    const file = this.archive.newMediaPath('jpg');
    fs.writeFileSync(file, image.toJPEG(82));
    const size = image.getSize();
    const e = newEntry('snapshot', this.archive.settings.currentProject);
    e.imageFile = path.basename(file); e.width = size.width; e.height = size.height;
    e.sourceApp = front.app; e.windowTitle = front.title ? cleanWindowTitle(front.title, front.app) : undefined;
    e.changeScore = Math.round(change * 1000) / 1000; e.origin = 'auto';
    this.archive.add(e);
    this.describe(e);
    return e;
  }

  openScreenSettings() {
    if (isMac) shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
  }

  /** Asking for the screen once is what makes macOS show its prompt and list Ghast in Settings. */
  askScreen() {
    if (isMac && !this.hasScreenAccess()) desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).catch(() => {});
  }
}
