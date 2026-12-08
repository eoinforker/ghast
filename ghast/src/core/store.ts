import * as fs from 'node:fs';
import * as path from 'node:path';
import { EventEmitter } from 'node:events';
import { DEFAULT_SETTINGS, Entry, KIND_LABEL, ProjectMeta, Settings, ThemeBoard, byName, byTime, filesOf, iso, validProjectName } from './types';
import { placeOnDirection } from './directions';
export { byTime, filesOf } from './types';
export type { ThemeBoard, ThemeGroup } from './types';

/**
 * The archive on disk. Plain files, no account:
 *
 *   <root>/entries.json      every moment (Margin's format)
 *   <root>/images/           pictures, recordings, text captures
 *   <root>/projects.json     about, linked repo and folders, order
 *   <root>/themes.json       how each project's Themes canvas is arranged
 *   <root>/settings.json
 *
 * The app and the MCP helper both open it; whoever writes replaces the
 * file in one move, and the other notices the change and reads it again.
 */
export class Archive extends EventEmitter {
  entries: Entry[] = [];
  projects: ProjectMeta[] = [];
  themes: Record<string, ThemeBoard> = byName();
  settings: Settings = { ...DEFAULT_SETTINGS };
  /** Extra places a picture may be (the shipped examples). */
  mediaFallbacks: ((file: string) => string | null)[] = [];
  private stamp = 0;
  private watcher?: fs.FSWatcher;
  private saveTimer?: NodeJS.Timeout;

  constructor(readonly root: string) {
    super();
    fs.mkdirSync(this.imagesDir, { recursive: true });
    this.load();
  }

  get imagesDir() { return path.join(this.root, 'images'); }
  private file(name: string) { return path.join(this.root, name); }

  load() {
    this.entries = normalize(readJSON<any[]>(this.file('entries.json'), []));
    this.projects = readJSON<ProjectMeta[]>(this.file('projects.json'), []);
    this.themes = byName(readJSON<Record<string, ThemeBoard>>(this.file('themes.json'), {}));
    this.settings = { ...DEFAULT_SETTINGS, ...readJSON<Partial<Settings>>(this.file('settings.json'), {}) };
    this.settings.ai = { ...DEFAULT_SETTINGS.ai, ...(this.settings.ai ?? {}) };
    this.stamp = mtime(this.file('entries.json'));
    this.syncProjects();
  }

  /** Reads again when another process (the MCP helper) wrote entries.json. */
  watch() {
    try {
      this.watcher = fs.watch(this.root, (_e, name) => {
        if (name !== 'entries.json') return;
        const m = mtime(this.file('entries.json'));
        if (m && m !== this.stamp) {
          this.entries = normalize(readJSON<any[]>(this.file('entries.json'), this.entries));
          this.stamp = m;
          this.syncProjects();
          this.emit('change');
        }
      });
    } catch { /* a folder that can't be watched still works */ }
  }

  close() { this.watcher?.close(); this.flush(); }

  // MARK: Projects

  /** Every project that has captures or was made by hand, in sidebar order. */
  private syncProjects() {
    const known = new Set(this.projects.map(p => p.name));
    for (const e of this.entries) {
      if (!known.has(e.project)) { known.add(e.project); this.projects.push({ name: e.project }); }
    }
    if (!known.has(this.settings.currentProject)) {
      const first = this.projects.find(p => !p.archived);
      if (first) this.settings.currentProject = first.name;
      else this.projects.push({ name: this.settings.currentProject });
    }
  }

  project(name: string): ProjectMeta {
    let p = this.projects.find(p => p.name === name);
    if (!p) { p = { name }; this.projects.push(p); this.saveProjects(); }
    return p;
  }

  updateProject(name: string, patch: Partial<ProjectMeta>) {
    const p = this.project(name);
    const renamed = patch.name && patch.name !== name && validProjectName(patch.name) ? patch.name.trim() : null;
    Object.assign(p, patch, { name });
    if (renamed && !this.projects.some(x => x.name === renamed)) {
      p.name = renamed;
      for (const e of this.entries) if (e.project === name) e.project = renamed;
      if (validProjectName(name) && this.themes[name]) { this.themes[renamed] = this.themes[name]; delete this.themes[name]; this.saveThemes(); }
      if (this.settings.currentProject === name) this.saveSettings({ currentProject: renamed });
      this.saveEntries();
    }
    this.saveProjects();
    this.emit('change');
  }

  removeProject(name: string) {
    const cover = this.projects.find(p => p.name === name)?.cover?.file;
    if (cover) try { fs.unlinkSync(path.join(this.imagesDir, path.basename(cover))); } catch { /* not there */ }
    this.entries = this.entries.filter(e => e.project !== name);
    this.projects = this.projects.filter(p => p.name !== name);
    if (validProjectName(name)) delete this.themes[name]; // a project an agent filed as "@rooms" doesn't take the rooms with it
    this.syncProjects();
    this.saveEntries(); this.saveProjects(); this.saveThemes();
    this.emit('change');
  }

  entriesOf(project: string): Entry[] {
    return this.entries.filter(e => e.project === project).sort(byTime);
  }

  // MARK: Entries

  add(entry: Entry): Entry {
    // What is kept goes on the project's current direction, if one is open.
    placeOnDirection(entry, this.projects);
    this.entries.push(entry);
    this.project(entry.project);
    this.saveEntries();
    this.emit('change');
    this.emit('added', entry);
    return entry;
  }

  update(id: string, patch: Partial<Entry>): Entry | null {
    const e = this.entries.find(e => e.id === id);
    if (!e) return null;
    Object.assign(e, patch);
    this.saveEntries();
    this.emit('change');
    return e;
  }

  /**
   * Takes captures out. With `keepFiles` their pictures stay on disk, so
   * the delete can be undone; `dropFiles` lets them go for good later.
   */
  remove(ids: string[], keepFiles = false): Entry[] {
    const gone = new Set(ids);
    const removed = this.entries.filter(e => gone.has(e.id));
    if (!removed.length) return removed;
    this.entries = this.entries.filter(e => !gone.has(e.id));
    if (!keepFiles) this.dropFiles(removed);
    this.saveEntries();
    this.emit('change');
    return removed;
  }

  /** Puts back captures that `remove` took out. */
  restore(list: Entry[]): number {
    const have = new Set(this.entries.map(e => e.id));
    const back = list.filter(e => !have.has(e.id));
    if (!back.length) return 0;
    this.entries = this.entries.concat(back);
    for (const e of back) if (!this.projects.some(p => p.name === e.project)) this.projects.push({ name: e.project });
    this.saveEntries(); this.saveProjects();
    this.emit('change');
    return back.length;
  }

  /** Deletes the files of captures already removed, unless something still here (or in `keep`) uses them. */
  dropFiles(removed: Entry[], keep: Entry[] = []) {
    // A capture's own files go with it; the shipped examples aren't ours to delete.
    const still = new Set([...this.entries, ...keep].flatMap(filesOf));
    for (const f of removed.flatMap(filesOf)) {
      if (!still.has(f)) try { fs.unlinkSync(path.join(this.imagesDir, f)); } catch { /* not there */ }
    }
  }

  /** Several captures changed at once, said once: a move, or a mark on a whole selection. */
  updateMany(patches: { id: string; patch: Partial<Entry> }[]): number {
    const by = new Map(this.entries.map(e => [e.id, e]));
    let n = 0;
    for (const { id, patch } of patches) { const e = by.get(id); if (e) { Object.assign(e, patch); n++; } }
    if (!n) return 0;
    for (const { patch } of patches) if (patch.project && !this.projects.some(p => p.name === patch.project)) this.projects.push({ name: patch.project });
    this.saveEntries(); this.saveProjects();
    this.emit('change');
    return n;
  }

  get(id: string) { return this.entries.find(e => e.id === id) ?? null; }

  lastCaptureAt(project?: string): Date | null {
    let last = 0;
    for (const e of this.entries) {
      if (project && e.project !== project) continue;
      const t = Date.parse(e.createdAt);
      if (t > last) last = t;
    }
    return last ? new Date(last) : null;
  }

  // MARK: Files

  newMediaPath(ext: string, at = new Date()): string {
    const stamp = iso(at).replace(/[-:]/g, '').replace('T', '-').replace('Z', '');
    let name = `${stamp}-${Math.random().toString(36).slice(2, 7)}.${ext.replace(/^\./, '')}`;
    return path.join(this.imagesDir, name);
  }

  /** The file on disk for a name stored in an entry, wherever it lives. */
  mediaPath(file: string): string | null {
    const safe = path.basename(String(file ?? ''));
    if (!safe || safe === '.' || safe === '..') return null;
    const own = path.join(this.imagesDir, safe);
    if (fs.existsSync(own)) return own;
    for (const f of this.mediaFallbacks) {
      const found = f(safe);
      if (found) return found;
    }
    return null;
  }

  // MARK: Saving

  saveEntries() {
    // Captures arrive in bursts (a folder of pictures, a git history): write once.
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 60);
  }

  flush() {
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    writeJSON(this.file('entries.json'), this.entries);
    this.stamp = mtime(this.file('entries.json'));
  }

  saveProjects() { writeJSON(this.file('projects.json'), this.projects); }
  saveThemes() { writeJSON(this.file('themes.json'), this.themes); }
  saveSettings(patch: Partial<Settings> = {}) {
    Object.assign(this.settings, patch);
    writeJSON(this.file('settings.json'), this.settings);
    this.emit('settings');
  }
}

/** Tolerant of files written by older versions, as Margin's decoder was. */
function normalize(raw: any[]): Entry[] {
  if (!Array.isArray(raw)) return [];
  const out: Entry[] = [];
  for (const r of raw) {
    if (!r || typeof r.project !== 'string') continue;
    out.push({
      ...r,
      id: String(r.id ?? cryptoId()),
      kind: Object.hasOwn(KIND_LABEL, r.kind) ? r.kind : 'note', // a kind this version doesn't know is still words
      createdAt: typeof r.createdAt === 'string' && Number.isFinite(Date.parse(r.createdAt)) ? r.createdAt : iso(new Date()), // a date that can't be read would sort and draw as nonsense
      title: r.title ?? '', body: r.body ?? '', rationale: r.rationale ?? '',
      alternatives: r.alternatives ?? '', link: r.link ?? '', tags: Array.isArray(r.tags) ? r.tags : [],
    });
  }
  return out;
}

function cryptoId() { return (globalThis.crypto as any).randomUUID().toUpperCase(); }

function readJSON<T>(file: string, fallback: T): T {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJSON(file: string, value: unknown) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 1));
  fs.renameSync(tmp, file);
}

function mtime(file: string): number {
  try { return fs.statSync(file).mtimeMs; } catch { return 0; }
}
