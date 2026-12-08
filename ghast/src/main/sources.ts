import { net, powerMonitor } from 'electron';
import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { isWorkApp } from '../core/detect';
import { GIT_FORMAT, parseGitLog } from '../core/gitlog';
import { figmaVersion, gitPlan, mergedBranch } from '../core/directions';
import { questionsFor } from '../core/questions';
import { AutoState, difference, fingerprint, nudgeAnswered, nudgeShown, reviewDue, rollDay, shouldAttempt, shouldKeep, shouldNudge } from '../core/quiet';
import { Archive } from '../core/store';
import { isAutomatic, isImageFile, isVideoFile, newEntry, own } from '../core/types';
import { Capture } from './capture';
import { Island } from './island';
import { FrontTracker, looksLikeScreenshot, systemScreenshotFolders } from './platform';
import { figmaTokenOf } from './vault';

/**
 * Documentation that happens without the designer doing anything.
 * The panel was blunt about it: nobody wants to press save, and a tool
 * that asks gets told to go away. So Ghast reads the histories that
 * already exist and takes its own quiet pictures:
 *
 * - the system's screenshots: the shortcut you already use is enough
 * - folders you point a project at (exports, renders)
 * - a project's git history
 * - a Figma file's named versions
 * - a picture of the screen every few minutes while you work in a design
 *   tool, kept only when the work has visibly moved on
 *
 * Asking is the exception: at most a couple of times a day, backing off
 * each time it's ignored, plus one look-back a week.
 */
export class Sources {
  private auto: AutoState = { lastAttempt: Date.now() };
  private watchers: fs.FSWatcher[] = [];
  private timer?: NodeJS.Timeout;
  private workingSince = 0;
  private seen = new Set<string>();
  private startedAt = Date.now();
  private capturing = false;

  constructor(private archive: Archive, private front: FrontTracker, private capture: Capture, private island: Island) {}

  start() {
    this.timer = setInterval(() => this.tick().catch(() => {}), 30_000);
    this.rewatch();
    // Histories are read at launch and then now and again.
    setTimeout(() => this.pullAll().catch(() => {}), 4000);
    setInterval(() => this.pullAll().catch(() => {}), 10 * 60_000);
  }

  stop() { clearInterval(this.timer); this.watchers.forEach(w => w.close()); }

  // MARK: The clock

  async tick() {
    const s = this.archive.settings;
    const now = Date.now();
    const front = this.front.work;
    // "In front" means still in front: a stale answer doesn't count.
    const inWork = now - front.at < 15_000 && isWorkApp(front.app, s.workApps);
    if (inWork) { if (!this.workingSince) this.workingSince = now; } else this.workingSince = 0;
    const idle = powerMonitor.getSystemIdleTime();

    if (s.mode !== 'off' && shouldAttempt({ now, state: this.auto, intervalMs: s.autoMinutes * 60_000, inWorkApp: inWork, idleSeconds: idle, busy: this.capturing || this.capture.isBusy })) {
      await this.autoCapture(false);
    }

    if (s.mode === 'remind') {
      const state = rollDay(s.nudge, now);
      const last = this.archive.lastCaptureAt()?.getTime() ?? 0;
      // A capture made by hand since the last nudge resets the back-off.
      const lastByHand = Math.max(0, ...this.archive.entries.filter(e => !isAutomatic(e)).slice(-20).map(e => Date.parse(e.createdAt)));
      if (state.lastAt && lastByHand > Date.parse(state.lastAt) && state.ignored > 0) this.archive.saveSettings({ nudge: nudgeAnswered(state, now) });
      if (shouldNudge({ now, state: rollDay(this.archive.settings.nudge, now), dailyLimit: s.nudgeDailyLimit, inWorkApp: inWork, idleSeconds: idle, lastCapture: last, workingSince: this.workingSince || now, busy: this.capture.isBusy })) {
        this.archive.saveSettings({ nudge: nudgeShown(this.archive.settings.nudge, now) });
        this.island.nudge();
      }
    }

    if (reviewDue({ now, day: s.reviewDay, hour: s.reviewHour, lastReviewAt: s.lastReviewAt, enabled: s.weeklyReview && s.mode !== 'off' }) && !this.capture.isBusy && idle < 120) {
      const since = now - 7 * 86400_000;
      const week = own(this.archive.entries).filter(e => Date.parse(e.createdAt) >= since);
      this.archive.saveSettings({ lastReviewAt: new Date(now).toISOString() });
      // Nothing captured this week: say nothing.
      if (week.length >= 3) this.island.review(week.length, questionsFor(week, { limit: 5 }).length);
    }
  }

  /** Takes a picture of the screen and keeps it if the work moved on. */
  async autoCapture(force: boolean): Promise<boolean> {
    if (this.capturing) return false;
    this.capturing = true;
    this.auto.lastAttempt = Date.now();
    try {
      const shot = await this.capture.quietShot();
      if (!shot) return false;
      const print = fingerprint(shot.pixels, shot.width, shot.height);
      const change = this.auto.last ? difference(this.auto.last, print) : 1;
      if (!force && !shouldKeep(change)) return false;
      this.auto.last = print;
      this.capture.keepSnapshot(shot.image, change);
      return true;
    } finally { this.capturing = false; }
  }

  // MARK: Folders

  /** Starts over watching: the system's screenshot folders and each project's own. */
  async rewatch() {
    this.watchers.forEach(w => w.close());
    this.watchers = [];
    const s = this.archive.settings;
    if (s.mode !== 'off' && s.watchScreenshots) {
      const folders = s.screenshotFolder ? [s.screenshotFolder] : await systemScreenshotFolders();
      for (const dir of folders) {
        const dedicated = /screenshots|captures/i.test(path.basename(dir));
        this.watchDir(dir, name => looksLikeScreenshot(name, dedicated), () => this.archive.settings.currentProject, 'screenshots');
      }
    }
    for (const p of this.archive.projects) {
      for (const dir of p.folders ?? []) this.watchDir(dir, name => isImageFile(name) || isVideoFile(name), () => p.name, 'folder');
    }
  }

  private watchDir(dir: string, accept: (name: string) => boolean, project: () => string, origin: 'screenshots' | 'folder') {
    try {
      const w = fs.watch(dir, (_event, name) => {
        if (!name || name.startsWith('.') || !accept(name)) return;
        const file = path.join(dir, name);
        if (this.seen.has(file)) return;
        this.seen.add(file);
        // Wait until the file has finished being written.
        this.whenSettled(file, stat => {
          if (stat.birthtimeMs && stat.birthtimeMs < this.startedAt - 5000 && stat.mtimeMs < this.startedAt - 5000) return;
          if (this.archive.entries.some(e => e.sourcePath === file)) return;
          this.capture.importFile(file, project(), origin, new Date());
        });
      });
      w.on('error', () => {});
      this.watchers.push(w);
    } catch { /* a folder that's gone is skipped */ }
  }

  private whenSettled(file: string, then: (stat: fs.Stats) => void, tries = 0, lastSize = -1) {
    setTimeout(() => {
      fs.stat(file, (err, stat) => {
        if (err) { this.seen.delete(file); return; }
        if (stat.size > 0 && stat.size === lastSize) return then(stat);
        if (tries < 40) this.whenSettled(file, then, tries + 1, stat.size); else this.seen.delete(file);
      });
    }, tries === 0 ? 300 : 500);
  }

  /** Everything already in a project's folder comes in with the date it was made. */
  importFolder(project: string, dir: string): number {
    let n = 0;
    const have = new Set(this.archive.entries.map(e => e.sourcePath).filter(Boolean));
    const walk = (d: string, depth: number) => {
      if (depth > 3 || n >= 500) return;
      let names: fs.Dirent[] = [];
      try { names = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const ent of names) {
        if (ent.name.startsWith('.') || ent.name === 'node_modules') continue;
        const full = path.join(d, ent.name);
        if (ent.isDirectory()) walk(full, depth + 1);
        else if ((isImageFile(ent.name) || isVideoFile(ent.name)) && !have.has(full) && n < 500) {
          if (this.capture.importFile(full, project, 'folder')) n++;
        }
      }
    };
    walk(dir, 0);
    return n;
  }

  // MARK: Histories

  async pullAll() {
    for (const p of this.archive.projects) {
      if (p.archived) continue;
      if (p.repo) await this.pullGit(p.name).catch(() => 0);
      if (p.figmaFile && figmaTokenOf(this.archive.settings)) await this.pullFigma(p.name).catch(() => 0);
    }
  }

  /**
   * A project's commits become moments. Each comes in once. A branch named direction/<name> is a direction: its own
   * commits go on it, and a merge of it closes it as chosen, with the merge's message as the reason if one was written.
   */
  async pullGit(project: string): Promise<number> {
    const p = this.archive.project(project);
    if (!p.repo) return 0;
    const repo = p.repo;
    const git = (args: string[]) => new Promise<string>((resolve, reject) => execFile('git', ['-C', repo, ...args], { maxBuffer: 32 * 1024 * 1024, timeout: 20_000 }, (err, out) => err ? reject(err) : resolve(String(out))));
    let head: string;
    try { head = await git(['log', '--no-merges', '-n', '400', `--pretty=format:${GIT_FORMAT}`, '--shortstat']); }
    catch { throw new Error('That folder isn’t a git repository Ghast can read.'); }
    const branches: { branch: string; commits: ReturnType<typeof parseGitLog> }[] = [];
    let merges: ReturnType<typeof parseGitLog> = [];
    try {
      const names = (await git(['for-each-ref', '--format=%(refname:short)', 'refs/heads/direction/', 'refs/heads/directions/', 'refs/heads/dir/'])).split('\n').map(x => x.trim()).filter(x => /^[\w./-]{1,120}$/.test(x)).slice(0, 40);
      // A direction's own commits: on its branch and on no ordinary branch.
      for (const b of names) branches.push({ branch: b, commits: parseGitLog(await git(['log', b, '--no-merges', '-n', '400', `--pretty=format:${GIT_FORMAT}`, '--shortstat', '--not', '--exclude=direction/*', '--exclude=directions/*', '--exclude=dir/*', '--branches'])) });
      merges = parseGitLog(await git(['log', '--merges', '-n', '200', `--pretty=format:${GIT_FORMAT}`]));
      // A direction already merged: its commits are what the merge brought in, from its second parent.
      for (const m of merges.slice(0, 40)) {
        const b = mergedBranch(m.subject);
        const had = branches.find(x => x.branch === b);
        if (!b || had?.commits.length) continue;
        const commits = parseGitLog(await git(['log', '--no-merges', '-n', '400', `--pretty=format:${GIT_FORMAT}`, '--shortstat', `${m.hash}^1..${m.hash}^2`]));
        if (had) had.commits = commits; else branches.push({ branch: b, commits });
      }
    } catch { /* an old git, or no branches: the line itself still comes in */ }
    const plan = gitPlan(p, this.archive.entries, repo, { head: parseGitLog(head), branches, merges }, Date.now());
    if (plan.patch) this.archive.updateProject(project, plan.patch);
    for (const e of plan.add) this.archive.add(e);
    return plan.add.length;
  }

  /** A Figma file's named versions: the points its designer chose to mark. */
  async pullFigma(project: string): Promise<number> {
    const p = this.archive.project(project);
    const token = figmaTokenOf(this.archive.settings);
    if (!p.figmaFile || !token) return 0;
    const key = (p.figmaFile.match(/figma\.com\/(?:design|file)\/([A-Za-z0-9]+)/) ?? [])[1] ?? p.figmaFile.trim();
    const res = await net.fetch(`https://api.figma.com/v1/files/${encodeURIComponent(key)}/versions`, { headers: { 'X-Figma-Token': token } });
    if (!res.ok) throw new Error(res.status === 403 ? 'Figma didn’t accept that token for this file.' : `Figma answered ${res.status}.`);
    const body: any = await res.json();
    const have = new Set(this.archive.entries.filter(e => e.origin === 'figma-history').map(e => e.snapshot));
    let n = 0;
    for (const v of body.versions ?? []) {
      // Autosaves have no label; only versions someone named are moments.
      if (!v.label || have.has(String(v.id))) continue;
      const e = newEntry('figma', project, new Date(v.created_at));
      // A version named for a direction ("[dark onboarding] Welcome v2") goes on it.
      const on = figmaVersion(this.archive.project(project), String(v.label), e.createdAt, Date.now());
      if (on.patch) this.archive.updateProject(project, on.patch);
      if (on.direction) e.direction = on.direction;
      e.title = on.title; e.body = v.description ?? ''; e.snapshot = String(v.id); e.origin = 'figma-history';
      e.sourceApp = 'Figma'; e.link = `https://www.figma.com/design/${key}?version-id=${v.id}`;
      if (v.thumbnail_url) {
        try {
          const img = await net.fetch(v.thumbnail_url);
          if (img.ok) {
            const file = this.archive.newMediaPath('png', new Date(v.created_at));
            fs.writeFileSync(file, Buffer.from(await img.arrayBuffer()));
            e.imageFile = path.basename(file);
          }
        } catch { /* a version without a picture is still a moment */ }
      }
      this.archive.add(e); n++;
    }
    return n;
  }
}
