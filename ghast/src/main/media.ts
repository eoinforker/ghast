import { BrowserWindow, app, dialog, nativeImage } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CropRect, cropRect, isWhole } from '../core/crop';
import { FilmFormat, filmName, looksLike, trimOf, trimToKeep } from '../core/film';
import { Archive } from '../core/store';
import { Entry, filesOf, isImageFile, isVideoFile } from '../core/types';
import { MAX_VOICE, MIN_VOICE, TRANSCRIBE_PROMPT, voiceOf, wavSeconds } from '../core/voice';
import { aiOf } from './vault';
import { canTranscribe, transcribe } from './ai';

// What is done to a picture or a recording from its page: a crop kept
// beside the original, a cut kept as two numbers, a film exported, and a
// why said aloud. The window does the drawing and the encoding; this only
// checks what it is handed and puts it on disk.

const testing = !!process.env.GHAST_TEST;

export class Media {
  constructor(private archive: Archive, private window: () => BrowserWindow | undefined) {}

  private entry(id: unknown): Entry | null {
    return typeof id === 'string' ? this.archive.entries.find(e => e.id === id) ?? null : null;
  }

  /** Lets a file go if nothing in the archive names it any more. */
  private letGo(file: string | undefined) {
    if (!file) return;
    if (this.archive.entries.some(e => filesOf(e).includes(file))) return;
    try { fs.unlinkSync(path.join(this.archive.imagesDir, path.basename(file))); } catch { /* not there */ }
  }

  /**
   * Crops a picture. The original is never touched: the cut is a new file
   * beside it, the block shows the cut, and remembers the rectangle and the
   * original so the crop can be changed or taken off. A rectangle that is
   * the whole picture takes the crop off. Returns the crop as it was before,
   * so the window can offer to put it back.
   */
  crop(id: string, raw: unknown): { before: CropRect | null } | null {
    const e = this.entry(id);
    if (!e || !e.imageFile || isVideoFile(e.mediaFile) || e.frames?.length) return null;
    const original = e.crop?.from ?? e.imageFile;
    const from = this.archive.mediaPath(original);
    if (!from || !isImageFile(original)) return null;
    const img = nativeImage.createFromPath(from);
    if (img.isEmpty()) return null;
    const size = img.getSize(), full = { w: size.width, h: size.height };
    const before = e.crop ? { x: e.crop.x, y: e.crop.y, w: e.crop.w, h: e.crop.h } : null;
    const r = cropRect(raw, full);
    if (isWhole(r, full)) { this.uncrop(id); return { before }; }
    const file = this.archive.newMediaPath('png');
    fs.writeFileSync(file, img.crop({ x: r.x, y: r.y, width: r.w, height: r.h }).toPNG());
    const old = e.crop ? e.imageFile : undefined;
    this.archive.update(e.id, { imageFile: path.basename(file), crop: { ...r, from: original }, width: r.w, height: r.h });
    this.letGo(old);
    return { before };
  }

  /** Takes a crop off: the original is the picture again, and the cut goes. */
  uncrop(id: string): { before: CropRect | null } | null {
    const e = this.entry(id);
    if (!e?.crop) return null;
    const before = { x: e.crop.x, y: e.crop.y, w: e.crop.w, h: e.crop.h }, cut = e.imageFile, original = e.crop.from;
    const p = this.archive.mediaPath(original), size = p ? nativeImage.createFromPath(p).getSize() : null;
    this.archive.update(e.id, { imageFile: original, crop: undefined, ...(size?.width ? { width: size.width, height: size.height } : {}) });
    if (cut !== original) this.letGo(cut);
    return { before };
  }

  /** A recording's bytes, by name, for the window to draw frames from. Only films, only from the archive. */
  read(file: unknown): Buffer | null {
    if (typeof file !== 'string' || !isVideoFile(file)) return null;
    const p = this.archive.mediaPath(file);
    try { return p && fs.statSync(p).size < 1.5e9 ? fs.readFileSync(p) : null; } catch { return null; }
  }

  /** Where a recording starts and ends. Only two numbers are kept; the film is never cut. Null puts it back whole. */
  trim(id: string, raw: unknown, duration: unknown): boolean {
    const e = this.entry(id);
    if (!e || !isVideoFile(e.mediaFile)) return false;
    const d = typeof duration === 'number' && Number.isFinite(duration) && duration > 0 ? duration : e.duration ?? 0;
    if (!d) return false;
    const keep = raw ? trimToKeep(trimOf(raw, d), d) : undefined;
    this.archive.update(e.id, { trim: keep, ...(!e.duration || Math.abs(e.duration - d) > 0.05 ? { duration: Math.round(d * 100) / 100 } : {}) });
    return true;
  }

  /** A film the window encoded, saved where the person chooses. Only bytes that are what they say they are. */
  async filmOut(bytes: ArrayBuffer, format: FilmFormat, id: string): Promise<{ path?: string } | null> {
    const e = this.entry(id);
    const b = new Uint8Array(bytes ?? new ArrayBuffer(0));
    if (!e || !['mp4', 'webm', 'gif'].includes(format) || !looksLike(b, format) || b.length > 2e9) throw new Error('That film couldn’t be made.');
    const base = filmName(e.title || (e.sourceApp ? `${e.sourceApp} recording` : 'Recording'), format);
    let to: string | undefined;
    // Under test there is no dialog to click: GHAST_SAVE_TO is the folder the copy goes to.
    if (testing && process.env.GHAST_SAVE_TO) { fs.mkdirSync(process.env.GHAST_SAVE_TO, { recursive: true }); to = path.join(process.env.GHAST_SAVE_TO, base); }
    else if (testing) return null;
    else {
      const opts = { title: 'Export recording', defaultPath: path.join(app.getPath('downloads'), base), filters: [{ name: format.toUpperCase(), extensions: [format] }] };
      const w = this.window(), r = w && !w.isDestroyed() ? await dialog.showSaveDialog(w, opts) : await dialog.showSaveDialog(opts);
      if (r.canceled || !r.filePath) return null;
      to = r.filePath;
    }
    fs.writeFileSync(to, b);
    return { path: to };
  }

  /**
   * A why said aloud, kept on its block as the person's voice. With a key
   * that can listen it is also put into words, kept apart (`heard`); with
   * none it stays a voice. A note said again replaces the one before.
   */
  voice(id: string, bytes: ArrayBuffer, peaks: unknown, after?: (e: Entry) => void): { seconds: number } | null {
    const e = this.entry(id);
    const b = Buffer.from(bytes ?? new ArrayBuffer(0));
    const seconds = wavSeconds(b);
    if (!e || seconds === null || seconds < MIN_VOICE || seconds > MAX_VOICE + 2) return null;
    const file = this.archive.newMediaPath('wav');
    fs.writeFileSync(file, b);
    const v = voiceOf({ file: path.basename(file), seconds: Math.round(seconds * 10) / 10, peaks });
    if (!v) return null;
    const old = e.voice?.file;
    this.archive.update(e.id, { voice: v });
    this.letGo(old);
    after?.(e);
    this.listen(e.id, v.file, b);
    return { seconds: v.seconds };
  }

  /** Voice notes taken off, kept on disk so Undo can put them back, until Ghast quits. */
  private taken: string[] = [];

  /** Takes a voice note off its block. Its sound stays until Ghast quits, so it can be put back. */
  unvoice(id: string): boolean {
    const e = this.entry(id);
    if (!e?.voice) return false;
    this.taken.push(e.voice.file);
    this.archive.update(e.id, { voice: undefined });
    return true;
  }

  /** Puts back a voice note that was taken off, if its sound is still here. */
  revoice(id: string, raw: unknown): boolean {
    const e = this.entry(id), v = voiceOf(raw);
    if (!e || !v || !this.taken.includes(v.file) || !this.archive.mediaPath(v.file)) return false;
    this.taken = this.taken.filter(f => f !== v.file);
    const old = e.voice?.file;
    this.archive.update(e.id, { voice: v });
    if (old && old !== v.file) this.letGo(old);
    return true;
  }

  /** On the way out: the sound of every voice note still taken off goes. */
  flush() { for (const f of this.taken.splice(0)) this.letGo(f); }

  /** Puts a voice note into words if a key that can listen is set. Never into the why. */
  private listen(id: string, file: string, wav: Buffer) {
    const ai = aiOf(this.archive.settings);
    const fake = testing ? process.env.GHAST_FAKE_HEARD : undefined;
    if (!canTranscribe(ai) && fake === undefined) return;
    (fake !== undefined ? Promise.resolve(fake) : transcribe(ai, wav, TRANSCRIBE_PROMPT)).then(text => {
      const now = this.entry(id);
      if (!text?.trim() || now?.voice?.file !== file) return;
      this.archive.update(id, { voice: { ...now.voice, heard: text.trim().slice(0, 4000) } });
    }).catch(() => { /* it stays a voice */ });
  }
}
