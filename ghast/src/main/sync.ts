// Private sync: the whole archive, kept in the person's account on the
// service and brought to every computer they sign in on. Nothing here runs
// until someone is signed in with "keep a private copy" on, and everything
// it sends goes to addresses only their session can read.
//
// One cycle: look at what changed here and stamp it, pull what changed
// elsewhere and fold it in, send files the service lacks, then the records.
// Every step can be interrupted and done again: the memory of what was
// agreed is on disk (sync.json, beside the archive), sending twice changes
// nothing, and a file's upload is picked up at the part it stopped on.
// The rules are in src/core/sync.ts; this file only has the computer's powers.

import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Archive } from '../core/store';
import { FILES, FileRef, Local, SyncState, SyncStatus, Wire, apply, diff, lostArchive, localOnly, newState, outbox, sent, statusLine, unnamed, waiting, wireOf, TRAVELLING } from '../core/sync';
import { filesOf } from '../core/types';
import type { Online } from './online';

/** How a file travels: in parts of this size, as the service keeps them. */
const CHUNK = 8 * 1024 * 1024;
const FILE_MAX = 200 * 1024 * 1024;
/** Files up to this size come down on their own, in the background. A long recording waits until it is looked at. */
const EAGER = 25 * 1024 * 1024;
const testing = !!process.env.GHAST_TEST;

export class Sync {
  status: SyncStatus = { state: 'off' };
  private state?: SyncState;
  private running = false;
  private again = false;
  private timer?: NodeJS.Timeout;
  private every?: NodeJS.Timeout;
  private reconciled = false;
  private fresh = true;
  private fetching = new Map<string, Promise<string | null>>();
  private failed = new Set<string>();
  private queue: string[] = [];
  private draining = 0;
  private said = '';
  private told = 0;
  private telling?: NodeJS.Timeout;

  constructor(private archive: Archive, private online: Online, private file: string, private changed: () => void) {}

  /** Signed in, and a private copy is wanted. A session from before sync existed has not said so, and sends nothing. */
  get on(): boolean { return !!this.online.account && this.archive.settings.sync === true; }

  start() {
    this.archive.on('change', () => this.poke());
    this.archive.on('settings', () => this.poke());
    const ms = (testing && Number(process.env.GHAST_SYNC_EVERY)) || 60_000;
    this.every = setInterval(() => this.poke(0), ms);
    this.poke(testing ? 50 : 1200);
  }
  /** On the way out: what changed is stamped and remembered, so it is sent next time and never mistaken for anything else. */
  stop() {
    clearInterval(this.every); clearTimeout(this.timer);
    if (!this.on || !this.state) return;
    try { diff(this.state, wireOf(this.local(), this.fileOf), Date.now()); this.save(); } catch { /* nothing to remember */ }
  }
  /** Asks for a cycle soon. Asked again while one runs, another follows it. */
  poke(delay = testing ? 150 : 1500) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.cycle().catch(() => {}); }, delay);
  }

  private local(): Local { const a = this.archive; return { entries: a.entries, projects: a.projects, themes: a.themes, settings: a.settings }; }
  private fileOf = (name: string): FileRef | null => this.state?.files[name] ?? this.state?.remote[name] ?? null;
  private at(name: string) { return path.join(this.archive.imagesDir, path.basename(name)); }

  private load(account: string): SyncState {
    if (this.state?.account === account) return this.state;
    let kept: SyncState | undefined;
    try { const v = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (v?.v === 1 && typeof v.device === 'string' && v.recs) kept = v; } catch { /* first time */ }
    // Another account starts from nothing but this computer's name for itself and the files it already hashed.
    this.state = kept?.account === account ? { ...newState(account), ...kept } : newState(account, kept);
    this.reconciled = false; this.fresh = true;
    return this.state;
  }
  private save() {
    if (!this.state) return;
    const tmp = `${this.file}.${process.pid}.tmp`;
    try { fs.writeFileSync(tmp, JSON.stringify(this.state)); fs.renameSync(tmp, this.file); } catch { /* a disk that is full says so elsewhere */ }
  }
  private say(s: SyncStatus) {
    this.status = s;
    const line = `${s.state}|${statusLine(s)}`;
    if (line === this.said) return;
    this.said = line;
    // Told to the windows at most once a second: a thousand pictures arriving are not a thousand redraws.
    if (this.telling) return;
    const wait = Math.max(0, 1000 - (Date.now() - this.told));
    this.telling = setTimeout(() => { this.telling = undefined; this.told = Date.now(); this.changed(); }, wait);
  }

  /** Hashes the files the archive names that haven't been hashed, or changed since. Read as a stream: a recording is never held whole. */
  private async hashFiles(st: SyncState) {
    const here = localOnly(this.archive.projects), names = new Set<string>();
    for (const e of this.archive.entries) if (!e.example && !here.has(e.project)) for (const f of filesOf(e)) names.add(f);
    for (const p of this.archive.projects) if (p.cover?.file && !here.has(p.name)) names.add(p.cover.file);
    for (const name of names) {
      if (name.startsWith('demo-') || path.basename(name) !== name) continue;
      let stat: fs.Stats;
      try { stat = fs.statSync(this.at(name)); } catch { delete st.files[name]; continue; }
      const known = st.files[name];
      if (known && known.size === stat.size && known.mtime === stat.mtimeMs) continue;
      try { st.files[name] = { hash: await hashFile(this.at(name)), size: stat.size, mtime: stat.mtimeMs }; } catch { delete st.files[name]; }
    }
    for (const name of Object.keys(st.files)) if (!names.has(name)) delete st.files[name];
  }

  private async cycle(): Promise<void> {
    if (this.running) { this.again = true; return; }
    if (!this.on) { this.say({ state: 'off' }); return; }
    this.running = true;
    try {
      const account = this.online.account!, st = await this.prepare(`${account.url}|${account.handle}`);
      if (waiting(st)) this.say({ state: 'sending', sending: waiting(st) });
      await this.pull(st);
      await this.push(st);
      if (!this.reconciled) { await this.upload(st, this.named(st), true); this.reconciled = true; }
      await this.letGo(st);
      this.save();
      this.enqueue(st);
      this.rest(st);
    } catch (e: any) {
      this.save();
      if (testing && !e?.code) console.error('sync:', e);
      if (!this.on || e?.code === 'signed-out') this.say({ state: 'off' });
      else if (e?.more?.full) this.say({ state: 'full', sending: this.state ? waiting(this.state) : 0 });
      else if (e?.code === 'unreachable' || !e?.code) this.say({ state: 'offline', sending: this.state ? waiting(this.state) : 0 });
      else this.say({ state: 'paused', note: typeof e?.message === 'string' ? e.message : undefined });
    } finally {
      this.running = false;
      if (this.again) { this.again = false; this.poke(); }
    }
  }

  private async prepare(account: string): Promise<SyncState> {
    let st = this.load(account);
    await this.hashFiles(st);
    const wire = wireOf(this.local(), this.fileOf);
    // The archive folder emptied under a memory of a full one (a new disk, a folder cleared by hand): it is brought down again, never deleted everywhere.
    if (this.fresh && lostArchive(st, wire)) st = this.state = newState(account, { device: st.device, clock: st.clock });
    this.fresh = false;
    // A project that is no longer kept on this computer only may have a copy elsewhere that was passed over: read everything again.
    const kept = [...localOnly(this.archive.projects)].sort();
    if (st.local.some(n => !kept.includes(n))) st.cursor = '0';
    st.local = kept;
    if (diff(st, wire, Date.now())) this.save();
    return st;
  }

  private async pull(st: SyncState) {
    for (let page = 0; page < 10_000; page++) {
      const r = await this.online.own<{ records: Wire[]; cursor: string; more: boolean }>('GET', `/api/sync/pull?since=${encodeURIComponent(st.cursor)}`);
      const records = Array.isArray(r.records) ? r.records : [];
      if (records.length) {
        // Whatever was written here while the service was answering is stamped first, so it is weighed fairly against what arrived.
        const local = this.local(), before = JSON.stringify(TRAVELLING.map(k => local.settings[k]));
        diff(st, wireOf(local, this.fileOf), Date.now());
        const done = apply(st, local, records, this.fileOf);
        if (done.changed) {
          this.archive.dropFiles(done.dropped);
          this.archive.flush(); this.archive.saveProjects(); this.archive.saveThemes();
          if (JSON.stringify(TRAVELLING.map(k => local.settings[k])) !== before) this.archive.saveSettings();
          this.archive.emit('change');
        }
      }
      if (typeof r.cursor === 'string' && r.cursor) st.cursor = r.cursor;
      this.save();
      if (!r.more) return;
    }
  }

  private async push(st: SyncState) {
    for (let round = 0; round < 2000; round++) {
      await this.hashFiles(st);
      const wire = wireOf(this.local(), this.fileOf);
      diff(st, wire, Date.now());
      const batch = outbox(st, wire);
      if (!batch.length) return;
      this.say({ state: 'sending', sending: waiting(st) });
      // Files first, so a record never names a picture the service doesn't have.
      const hashes = new Set<string>();
      for (const r of batch) for (const f of Object.values((r.fields[FILES] ?? {}) as Record<string, FileRef>)) hashes.add(f.hash);
      await this.upload(st, [...hashes].filter(h => !st.up[h]));
      const r = await this.online.own<{ refused?: { kind?: string; id?: string }[] }>('POST', '/api/sync/push', { device: st.device, records: batch });
      sent(st, batch, Array.isArray(r.refused) ? r.refused : []);
      this.save();
    }
  }

  /** Every hash a live record on this computer names. */
  private named(st: SyncState): string[] {
    const all = new Set<string>();
    for (const sh of Object.values(st.recs)) if (!sh.g) for (const h of sh.f ?? []) all.add(h);
    return [...all];
  }

  /** Sends the files the service lacks. `all` asks about every one, to mend a store that lost something; otherwise only those not known to be there. */
  private async upload(st: SyncState, hashes: string[], all = false) {
    const byHash = new Map<string, string>();
    for (const [name, f] of Object.entries(st.files)) byHash.set(f.hash, name);
    const mine = hashes.filter(h => byHash.has(h) && (all || !st.up[h]));
    for (let i = 0; i < mine.length; i += 500) {
      const part = mine.slice(i, i + 500);
      const { missing } = await this.online.own<{ missing: string[] }>('POST', '/api/sync/blobs/missing', { hashes: part });
      const lacks = new Set(Array.isArray(missing) ? missing : []);
      for (const h of part) if (!lacks.has(h)) st.up[h] = 1;
      for (const h of part) {
        if (!lacks.has(h)) continue;
        const name = byHash.get(h)!, size = st.files[name].size;
        // Over what the service takes: the block still travels, without this file, and says so nowhere it would nag.
        if (size > FILE_MAX || size < 1) continue;
        await this.sendFile(h, this.at(name), size);
        st.up[h] = 1;
      }
    }
  }

  private async sendFile(hash: string, file: string, size: number) {
    const parts = Math.ceil(size / CHUNK);
    let have = new Set<number>();
    // A long file may have been part-way there when the last try stopped.
    if (parts > 1) { try { const m = await this.online.own<{ have?: number[]; size?: number }>('GET', `/api/sync/blobs/${hash}`); if (m.size === size) have = new Set(m.have ?? []); } catch (e: any) { if (e?.code !== 'missing') throw e; } }
    const fd = fs.openSync(file, 'r');
    try {
      for (let n = 0; n < parts; n++) {
        if (have.has(n)) continue;
        const buf = Buffer.alloc(n < parts - 1 ? CHUNK : size - CHUNK * (parts - 1));
        fs.readSync(fd, buf, 0, buf.length, n * CHUNK);
        await this.online.own('PUT', `/api/sync/blobs/${hash}/${n}?size=${size}`, undefined, { bytes: buf, type: 'application/octet-stream' });
      }
    } finally { fs.closeSync(fd); }
  }

  /** Files the service holds for this account that no record names any more: deleted blocks, and projects now kept on this computer only. */
  private async letGo(st: SyncState) {
    for (const h of unnamed(st, Object.keys(st.up))) {
      await this.online.own('DELETE', `/api/sync/blobs/${h}`).catch((e: any) => { if (e?.code !== 'missing') throw e; });
      delete st.up[h];
    }
  }

  // MARK: Bringing files down

  /** The names the archive uses that aren't on this computer yet. */
  private wanted(st: SyncState): string[] {
    const here = localOnly(this.archive.projects), out: string[] = [];
    const want = (name?: string) => { if (name && st.remote[name] && !this.failed.has(name) && !fs.existsSync(this.at(name))) out.push(name); };
    for (const e of this.archive.entries) if (!e.example && !here.has(e.project)) for (const f of filesOf(e)) want(f);
    for (const p of this.archive.projects) want(p.cover?.file);
    return out;
  }
  private enqueue(st: SyncState) {
    this.queue = this.wanted(st).filter(n => st.remote[n].size <= EAGER).sort((a, b) => st.remote[a].size - st.remote[b].size);
    this.drain();
  }
  private drain() {
    while (this.draining < 2 && this.queue.length && this.on) {
      const name = this.queue.shift()!;
      this.draining++;
      this.fetch(name).finally(() => {
        this.draining--;
        if (this.state && !this.running) this.rest(this.state);
        this.drain();
      });
    }
  }
  private rest(st: SyncState) {
    const receiving = this.queue.length + this.draining, sending = waiting(st);
    this.say(sending ? { state: 'sending', sending } : receiving ? { state: 'receiving', receiving } : { state: 'idle', at: new Date().toISOString() });
  }

  /**
   * A file the archive names that isn't on this computer: fetched from the account, checked against its hash, and
   * kept. Returns where it is, or null. Asked for by the window's pictures (so a picture arrives the first time it
   * is looked at) and by the queue that fills the rest in.
   */
  fetch(name: string): Promise<string | null> {
    const safe = path.basename(String(name ?? ''));
    const st = this.state, ref = st?.remote[safe];
    if (!this.on || !st || !ref || safe !== name || this.failed.has(safe)) return Promise.resolve(null);
    const running = this.fetching.get(safe);
    if (running) return running;
    const work = (async () => {
      const to = this.at(safe), tmp = `${to}.${process.pid}.part`;
      try {
        if (fs.existsSync(to)) return to;
        const parts = Math.max(1, Math.ceil(ref.size / CHUNK)), hash = createHash('sha256'), fd = fs.openSync(tmp, 'w');
        try {
          for (let n = 0; n < parts; n++) { const b = await this.online.ownBytes(`/api/sync/blobs/${ref.hash}/${n}`, CHUNK); hash.update(b); fs.writeSync(fd, b); }
        } finally { fs.closeSync(fd); }
        // What arrived must be what the record named. Anything else is thrown away, whoever sent it.
        if (hash.digest('hex') !== ref.hash) throw Object.assign(new Error('not intact'), { code: 'refused' });
        fs.renameSync(tmp, to);
        const stat = fs.statSync(to);
        st.files[safe] = { hash: ref.hash, size: stat.size, mtime: stat.mtimeMs }; st.up[ref.hash] = 1;
        return to;
      } catch (e: any) {
        try { fs.rmSync(tmp, { force: true }); } catch { /* not there */ }
        // Gone from the account, or not what it said: not asked for again this run. Offline: asked for again next time.
        if (e?.code === 'missing' || e?.code === 'refused') this.failed.add(safe);
        return null;
      } finally { this.fetching.delete(safe); }
    })();
    this.fetching.set(safe, work);
    return work;
  }
}

function hashFile(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256'), s = fs.createReadStream(file);
    s.on('data', d => h.update(d)); s.on('error', reject); s.on('end', () => resolve(h.digest('hex')));
  });
}
