import { ChildProcess, execFile, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { DoubleTap, KEYS, gestureKeys } from '../core/gesture';
import { cleanWindowTitle } from '../core/detect';
import { FrontSupport, activeWindowID, appFromClass, barAddress, frontSupport, noActiveWindow, parseXprop } from '../core/front';

// Everything that differs between a Mac, a Windows PC and a Linux desktop lives here:
// which app is in front, pressing copy for the designer, the double tap,
// and where the system puts its own screenshots.

export interface Front { app?: string; title?: string; url?: string; at: number }

const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';

// MARK: The app in front

/**
 * Keeps track of the app in front, so a capture knows where it was made
 * and automatic capture only runs in design tools.
 * - Mac: `lsappinfo` (no permission needed) for the app; the window title
 *   and a browser's address are asked for only at capture time.
 * - Windows: one long-lived PowerShell that reports the foreground window.
 *   At capture time a second one reads a browser's address bar through
 *   UI Automation.
 * - Linux on X11: `xprop` asked for the active window and its class, or
 *   `xdotool` for its process when xprop is not installed. On
 *   Wayland, or with neither tool installed, it can't be known: `support`
 *   says so, and the interface says it rather than offer Quiet as if it worked.
 */
export class FrontTracker {
  current: Front = { at: 0 };
  private timer?: NodeJS.Timeout;
  private shell?: ChildProcess;
  /** Our own windows don't count as "the app in front". */
  ownName = 'Ghast';
  private lastOther: Front = { at: 0 };

  /** Whether the app in front can be known here at all, and if not, why. */
  support: FrontSupport = frontSupport({ platform: process.platform, env: process.env, tools: { xprop: has('xprop'), xdotool: has('xdotool') } });
  /** Called when `support` changes after starting (a desktop that turns out not to say). */
  onSupport?: () => void;

  start() {
    if (isMac) {
      const tick = () => execFile('/bin/sh', ['-c', 'lsappinfo info -only name "$(lsappinfo front)"'], { timeout: 2000 }, (_e, out) => {
        // "LSDisplayName"="Figma"   (older systems: "name"="Figma")
        const m = /"(?:LSDisplayName|name)"\s*=\s*"([^"]*)"/.exec(out ?? '');
        if (m) this.set({ app: m[1], at: Date.now() });
      });
      tick();
      this.timer = setInterval(tick, 3000);
    } else if (isWin) {
      this.startWindows();
    } else if (this.support.ok) {
      this.startX11();
    }
  }

  /**
   * X11: the window manager keeps the active window's id on the root window (_NET_ACTIVE_WINDOW); the window's
   * class names its app. xprop reads both; xdotool does when xprop is missing. Nothing is installed or loaded.
   */
  private startX11() {
    const xprop = has('xprop');
    let misses = 0, busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        let found: { app?: string; title?: string } | null = null, never = false;
        if (xprop) {
          const root = await run('xprop', ['-root', '_NET_ACTIVE_WINDOW'], 1500, true);
          const id = activeWindowID(root);
          never = !id && noActiveWindow(root);
          if (id) found = parseXprop(await run('xprop', ['-id', id, 'WM_CLASS', '_NET_WM_NAME', 'WM_NAME'], 1500));
        } else {
          // xdotool alone: the window's process and its title in one call. The process's name stands for the app
          // (older xdotools can't give the window's class, and every version can give this).
          const [pid, ...title] = (await run('xdotool', ['getactivewindow', 'getwindowpid', 'getwindowname'], 1500)).split('\n');
          never = !pid;
          const comm = /^\d+$/.test(pid ?? '') ? await new Promise<string>(done => fs.readFile(`/proc/${pid}/comm`, 'utf8', (e, t) => done(e ? '' : t.trim()))) : '';
          if (comm) found = { app: appFromClass(comm), title: title.join(' ').trim() || undefined };
        }
        if (found?.app) this.set({ app: found.app, title: found.title ? cleanWindowTitle(found.title, found.app) : undefined, at: Date.now() });
        // A desktop that has never once said which window is in front is one that doesn't: say so, and keep listening in case it starts to.
        misses = found?.app ? 0 : never ? misses + 1 : misses;
        const ok = misses < 4;
        if (ok !== this.support.ok) { this.support = ok ? { ok: true } : { ok: false, why: 'desktop' }; this.onSupport?.(); }
      } finally { busy = false; }
    };
    tick();
    this.timer = setInterval(tick, 2500);
  }

  stop() { clearInterval(this.timer); this.shell?.kill(); this.bar?.kill(); }

  private set(f: Front) {
    this.current = f;
    if (f.app && f.app !== this.ownName && f.app !== 'Electron') this.lastOther = f;
  }

  /** The app the designer is working in (not Ghast itself). */
  get work(): Front { return this.lastOther; }

  private startWindows() {
    const script = `
$sig = @'
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
'@
Add-Type -MemberDefinition $sig -Name W -Namespace G
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
while ($true) {
  $h = [G.W]::GetForegroundWindow()
  $sb = New-Object System.Text.StringBuilder 512
  [void][G.W]::GetWindowText($h, $sb, 512)
  $procId = 0
  [void][G.W]::GetWindowThreadProcessId($h, [ref]$procId)
  $name = ''
  try { $p = Get-Process -Id $procId -ErrorAction Stop; $name = $p.ProcessName; try { $d = $p.MainModule.FileVersionInfo.FileDescription; if ($d) { $name = $d } } catch {} } catch {}
  [Console]::Out.WriteLine((@{ app = $name; title = $sb.ToString() } | ConvertTo-Json -Compress))
  Start-Sleep -Milliseconds 2500
}`;
    try {
      this.shell = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      let buf = '';
      this.shell.stdout!.on('data', (d: Buffer) => {
        buf += d.toString('utf8');
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          try {
            const j = JSON.parse(line);
            this.set({ app: friendlyWin(j.app), title: cleanWindowTitle(j.title ?? '', friendlyWin(j.app)), at: Date.now() });
          } catch { /* a partial line */ }
        }
      });
      this.shell.on('error', () => { this.shell = undefined; });
    } catch { /* no PowerShell: captures just don't know their app */ }
  }

  /**
   * Windows: the address of the page in the browser in front, read from its address bar through UI Automation
   * (which ships with Windows). A second small PowerShell does it, kept apart from the one that watches the
   * foreground window so that nothing here can disturb that. It is started the first time an address is wanted,
   * asked only at capture time (one line in, one line out), and given up on for good if it does not answer.
   */
  private bar?: ChildProcess;
  private barOff = false;
  private barMisses = 0;
  private barWaiting?: (line: string) => void;
  private windowsAddress(): Promise<string | null> {
    if (this.barOff) return Promise.resolve(null);
    if (!this.bar) {
      const script = `
$sig = @'
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
'@
Add-Type -MemberDefinition $sig -Name B -Namespace G
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$browsers = @('chrome', 'msedge', 'firefox', 'brave', 'vivaldi', 'opera', 'arc')
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $bar = ''
  try {
    $h = [G.B]::GetForegroundWindow()
    $procId = 0
    [void][G.B]::GetWindowThreadProcessId($h, [ref]$procId)
    $p = Get-Process -Id $procId -ErrorAction Stop
    if ($browsers -contains $p.ProcessName) {
      $front = [System.Windows.Automation.AutomationElement]::FromHandle($h)
      $isEdit = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
      $edit = $front.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $isEdit)
      if ($edit -and -not $edit.Current.HasKeyboardFocus) { $bar = $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value }
    }
  } catch {}
  [Console]::Out.WriteLine((@{ bar = $bar } | ConvertTo-Json -Compress))
}`;
      try {
        const sh = this.bar = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
        let buf = '';
        sh.stdout!.on('data', (d: Buffer) => { buf += d.toString('utf8'); let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); const tell = this.barWaiting; this.barWaiting = undefined; tell?.(line); } });
        const gone = () => { this.barOff = true; this.bar = undefined; const tell = this.barWaiting; this.barWaiting = undefined; tell?.(''); };
        sh.on('error', gone); sh.on('exit', gone); sh.stdin!.on('error', gone);
      } catch { this.barOff = true; return Promise.resolve(null); }
    }
    return new Promise(done => {
      // A capture never waits long. Two askings with no answer, and it is not asked again.
      const t = setTimeout(() => { this.barWaiting = undefined; if (++this.barMisses >= 2) { this.barOff = true; this.bar?.kill(); } done(null); }, 900);
      this.barWaiting = line => { clearTimeout(t); this.barMisses = 0; let said = ''; try { said = JSON.parse(line).bar ?? ''; } catch { /* not an answer */ } done(barAddress(said)); };
      try { this.bar!.stdin!.write('address\n'); } catch { clearTimeout(t); this.barWaiting = undefined; done(null); }
    });
  }

  /**
   * The window title, and for a browser the page's address, at capture
   * time. Best effort and quick: a capture never waits long for it.
   * A Mac asks the browser; Windows reads the address bar of the browser
   * in front; Linux has no address (nothing there reads one without an
   * accessibility bridge Ghast doesn't ship).
   */
  async detail(): Promise<Front> {
    if (isWin) {
      const here = { ...this.work };
      // Only a browser has an address to ask for.
      if (here.app && /chrome|edge|firefox|brave|vivaldi|opera|\barc\b/i.test(here.app)) here.url = (await this.windowsAddress()) ?? undefined;
      return here;
    }
    const base = { ...this.work };
    if (!isMac || !base.app) return base;
    const app = base.app;
    const browsers: Record<string, string> = {
      'Safari': 'tell application "Safari" to return (URL of front document) & "\\n" & (name of front document)',
      'Google Chrome': 'tell application "Google Chrome" to return (URL of active tab of front window) & "\\n" & (title of active tab of front window)',
      'Arc': 'tell application "Arc" to return (URL of active tab of front window) & "\\n" & (title of active tab of front window)',
      'Microsoft Edge': 'tell application "Microsoft Edge" to return (URL of active tab of front window) & "\\n" & (title of active tab of front window)',
      'Brave Browser': 'tell application "Brave Browser" to return (URL of active tab of front window) & "\\n" & (title of active tab of front window)',
    };
    const script = browsers[app]
      ?? `tell application "System Events" to tell (first application process whose frontmost is true) to return "\\n" & (name of front window)`;
    const out = await run('/usr/bin/osascript', ['-e', script], 900);
    if (out) {
      const [url, title] = out.split('\n');
      if (url?.startsWith('http')) base.url = url.trim();
      if (title?.trim()) base.title = cleanWindowTitle(title.trim(), app);
    }
    return base;
  }
}

function friendlyWin(name: string): string {
  const map: Record<string, string> = { chrome: 'Google Chrome', msedge: 'Microsoft Edge', firefox: 'Firefox', Code: 'Visual Studio Code', explorer: 'File Explorer' };
  return map[name] ?? name;
}

/** What a command printed, or nothing if it failed. With `both`, what it printed to either stream: xprop says "no such atom" on the second. */
function run(cmd: string, args: string[], timeout: number, both = false): Promise<string> {
  return new Promise(resolve => execFile(cmd, args, { timeout }, (e, out, err) => resolve(e ? '' : `${String(out)}${both ? String(err ?? '') : ''}`.trim())));
}

/** Is this command installed? Looked for on the PATH, never run. */
function has(cmd: string): boolean {
  if (isMac || isWin) return false;
  return (process.env.PATH ?? '').split(path.delimiter).some(dir => { try { fs.accessSync(path.join(dir, cmd), fs.constants.X_OK); return true; } catch { return false; } });
}

// MARK: Keys

type Hook = typeof import('uiohook-napi');
let hook: Hook | null = null;
let hookRunning = false;

function loadHook(): Hook | null {
  if (hook) return hook;
  try { hook = require('uiohook-napi'); } catch { hook = null; }
  return hook;
}

/**
 * Listens for the double tap. Returns false when the keyboard can't be
 * watched (no Accessibility permission on a Mac, or the module is
 * missing): the ordinary shortcut still works.
 */
export function startDoubleTap(fire: () => void): boolean {
  const h = loadHook();
  if (!h) return false;
  if (hookRunning) return true;
  const tap = new DoubleTap(gestureKeys(process.platform), fire);
  h.uIOhook.on('keydown', e => tap.keyDown(e.keycode, Date.now()));
  h.uIOhook.on('keyup', e => tap.keyUp(e.keycode, Date.now()));
  h.uIOhook.on('mousedown', () => tap.interrupt());
  h.uIOhook.on('wheel', () => tap.interrupt());
  try { h.uIOhook.start(); hookRunning = true; return true; } catch { return false; }
}

export function stopDoubleTap() {
  if (hook && hookRunning) { try { hook.uIOhook.stop(); } catch { /* already stopped */ } hookRunning = false; }
}

export const canSendKeys = () => hookRunning;

/** Presses ⌘C / Ctrl+C (or another key with the platform's command key) in the app in front. */
export function pressWithCommand(key: 'c' | 'l', shift = false): boolean {
  const h = loadHook();
  if (!h || !hookRunning) return false;
  const K = h.UiohookKey;
  const mods: number[] = [isMac ? K.Meta : K.Ctrl];
  if (shift) mods.push(K.Shift);
  try { h.uIOhook.keyTap(key === 'c' ? K.C : K.L, mods); return true; } catch { return false; }
}

export { KEYS };

// MARK: Where the system keeps its own screenshots

export async function systemScreenshotFolders(): Promise<string[]> {
  const home = os.homedir();
  const out: string[] = [];
  if (isMac) {
    const custom = await run('/usr/bin/defaults', ['read', 'com.apple.screencapture', 'location'], 1500);
    out.push(custom ? custom.replace(/^~/, home) : path.join(home, 'Desktop'));
  } else if (isWin) {
    out.push(path.join(home, 'Pictures', 'Screenshots'), path.join(home, 'OneDrive', 'Pictures', 'Screenshots'), path.join(home, 'Videos', 'Captures'));
  } else {
    out.push(path.join(home, 'Pictures', 'Screenshots'), path.join(home, 'Pictures'));
  }
  return out.filter(p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } });
}

/** A file the system screenshot tool made (on a Mac they share the Desktop with everything else). */
export function looksLikeScreenshot(name: string, dedicatedFolder: boolean): boolean {
  if (!/\.(png|jpe?g|webp|heic|mov|mp4)$/i.test(name)) return false;
  if (dedicatedFolder) return true;
  return /^(screenshot|screen shot|screen recording|cleanshot|bildschirmfoto|captura de pantalla|capture d.écran|schermafbeelding|スクリーンショット)/i.test(name);
}
