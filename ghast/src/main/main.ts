import { BrowserWindow, Menu, Tray, app, dialog, globalShortcut, ipcMain, nativeImage, nativeTheme, net, protocol, shell, systemPreferences } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { accelLabel, gestureLabel } from '../core/gesture';
import { answer, Question } from '../core/questions';
import { Archive } from '../core/store';
import { ROOMS_KEY, publishPage, roomContext } from '../core/rooms';
import { Online, RemoteBlock } from './online';
import { LensID, agentPrompt, contextBlock, filesIn, handoffPlan, renderHTML, renderMarkdown, skeleton } from '../core/story';
import { Entry, ProjectMeta, Settings, ThemeBoard, cleanProfile, displayTitle, isImageFile, iso, newEntry, validProjectName, validTiny } from '../core/types';
import { EXAMPLE_PROJECTS, freshenOldExample } from '../core/examples';
import { frameName } from '../core/frame';
import { keepsakesDue, keepsakesFrom, weeksEver } from '../core/rewards';
import { ASK_SYSTEM, askPrompt, linesFor } from '../core/ask';
import { aiErrorMessage, modelOf, planAsk } from './ai';
import { Capture } from './capture';
import { writeImage, writeText } from './clip';
import { Island } from './island';
import { Media } from './media';
import { FrontTracker, startDoubleTap, stopDoubleTap } from './platform';
import { FrontWhy } from '../core/front';
import { Sources } from './sources';
import { cancelArena, importArena } from './arena';
import { Sync } from './sync';
import { Updates } from './update';
import { aiOf, keeping, sealStored, sealed } from './vault';
import { SaveLink, linkInArgs, linkRoute, parseLink, parseSaveLink, updateRow } from '../core/update';
import { cleanAppearance, cleanCustomTheme, schemeOf, themeFor } from '../core/look';
import { groupFolder } from '../core/folders';
import { enrichLink } from './embed';
import { READ_AGAIN_SYSTEM, cleanEdits, readAgainLines, readAgainPrompt, readSuggestions, suggest } from '../core/memory';
import { AgentRead, READS_FILE, agentConfigs, callMemoryTool, narrow } from '../core/memorytools';
import { validHex } from '../core/cover';
import { commitTogether, decisionLog, directionOp, keepWhy, keptLine, logHTML, logMarkdown } from '../core/directions';
import { createHash } from 'node:crypto';
import { shareableStandards, standardsHTML, standardsMarkdown } from '../core/standards';
import { designTokensCSS, designTokensJSON } from '../core/brand';
import { isThumbable, parseThumbBucket } from '../core/thumbs';
import { writePictureNote } from '../core/picmeta';

const isMac = process.platform === 'darwin';
const PICTURES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const testing = !!process.env.GHAST_TEST;
/** Under test, one system can look at another's first run: GHAST_AS=darwin is a Mac that has granted nothing yet. */
const pretend = testing ? process.env.GHAST_AS : undefined;
if (process.env.GHAST_HOME) app.setPath('userData', process.env.GHAST_HOME);
app.setName('Ghast');
// Windows groups taskbar buttons and attributes notifications by this id; it is the installer's too.
if (process.platform === 'win32') app.setAppUserModelId('app.ghast.desktop');

protocol.registerSchemesAsPrivileged([
  { scheme: 'ghast-media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true } },
]);

const dist = __dirname;
const rendererFile = path.join(dist, 'index.html');
/** The one page every Ghast window shows. Nothing else is navigated to, and nothing else may ask main for anything. */
const home = pathToFileURL(rendererFile).toString();
const isHome = (url: string | undefined) => !!url && url.split(/[?#]/)[0] === home;
const preload = path.join(dist, 'preload.js');
const resources = app.isPackaged ? process.resourcesPath : path.join(dist, '..');
const demoDir = app.isPackaged ? path.join(process.resourcesPath, 'Demo') : path.join(dist, '..', '..', 'Resources', 'Demo');
const asset = (name: string) => path.join(app.isPackaged ? process.resourcesPath : path.join(dist, '..'), 'assets', name);

let archive: Archive;
let main: BrowserWindow | undefined;
let tray: Tray | undefined;
let capture: Capture;
let island: Island;
let sources: Sources;
let online: Online;
let sync: Sync;
let updates: Updates | undefined;
let media: Media;
// What went wrong, in words, and for the service also in kind (unreachable, signed-out, missing), so the window can say the right thing.
/** What the service said beside a refusal about a team (sso, notSynced, limit, email), so the window can say what to do. Only plain true values. */
const teamMore = (e: unknown): Record<string, true> => Object.fromEntries(Object.entries((e as any)?.more ?? {}).filter(([k, v]) => /^(sso|notSynced|limit|email|saml)$/.test(k) && v === true)) as Record<string, true>;
const fault = (e: unknown) => ({ error: e instanceof Error ? e.message : 'Something went wrong.', ...(typeof (e as any)?.code === 'string' ? { code: (e as any).code as string } : {}) });
let front: FrontTracker;
let doubleTapOn = false;
let quitting = false;
let lastLook = 0;

if (!testing && !app.requestSingleInstanceLock()) app.quit();
// Windows and Linux hand a ghast:// link to a second launch; macOS sends open-url, sometimes before Ghast is ready.
app.on('second-instance', (_e, argv) => {
  const handed = argv.find(a => typeof a === 'string' && /^ghast:\/\//i.test(a));
  if (!handed || !openLink(handed)) showMain();
});
/** A save handed over before the archive was ready waits here, not on the screen. */
let pendingSave: SaveLink | undefined;
let pendingRoute: string | undefined = (l => l ? linkRoute(l) : undefined)(linkInArgs(process.argv));
app.on('open-url', (e, url) => { e.preventDefault(); openLink(url); });
/** A public room or person, opened from outside. Anything that isn't exactly that is ignored. */
function openLink(url: string) {
  // ghast://save?url=… keeps a link from outside: the extension, a Shortcut or another app.
  const save = parseSaveLink(url);
  if (save) {
    if (app.isReady() && archive && capture) { showMain(); capture.saveFromLink(save.url, save.why).catch(() => {}); }
    else pendingSave = save;
    return true;
  }
  const link = parseLink(url);
  if (!link) return false;
  if (app.isReady() && archive) showMain(linkRoute(link)); else pendingRoute = linkRoute(link);
  return true;
}

app.whenReady().then(() => {
  archive = new Archive(path.join(app.getPath('userData'), 'Archive'));
  online = new Online(archive, () => broadcast());
  // What the private copy remembers sits beside the archive, not in it: a folder copied to another computer doesn't bring this one's name along.
  sync = new Sync(archive, online, path.join(app.getPath('userData'), 'sync.json'), () => broadcast());
  archive.mediaFallbacks.push(file => {
    if (!file.startsWith('demo-')) return null;
    // Only a picture inside the examples' folder: "demo-.." is not a way to the folder above it.
    const name = path.basename(file.slice(5));
    if (!name || name === '.' || name === '..') return null;
    const p = path.join(demoDir, 'images', name);
    try { return fs.statSync(p).isFile() ? p : null; } catch { return null; }
  });
  seedExamples();
  sealStored(archive);
  archive.watch();

  protocol.handle('ghast-media', request => {
    const url = new URL(request.url);
    const name = decodeURIComponent(url.pathname.slice(1));
    if (url.hostname === 'shot') {
      const shot = capture.shots.get(name);
      if (!shot) return new Response('', { status: 404 });
      return new Response(new Uint8Array(shot.image.toJPEG(92)), { headers: { 'content-type': 'image/jpeg' } });
    }
    if (url.hostname === 'r') {
      // A picture from the service, fetched here so pages never load anything from the network themselves.
      // Whatever the service calls it, it is handed on only as one of the four kinds of picture, never as a page or a script.
      const remote = online.fileURL(name);
      if (!remote) return new Response('', { status: 404 });
      return net.fetch(remote).then(res => {
        const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
        if (!res.ok || !PICTURES.includes(type)) return new Response('', { status: 404 });
        return new Response(res.body, { headers: { 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': 'max-age=86400' } });
      }).catch(() => new Response('', { status: 404 }));
    }
    if (url.hostname === 't') {
      // A picture in a team's space: fetched here with the session, handed on only as one of the four kinds of picture.
      const [team, hash] = name.split('/');
      const got = online.teamFile(team ?? '', hash ?? '');
      if (!got) return new Response('', { status: 404 });
      return net.fetch(got.url, { headers: got.headers }).then(res => {
        const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
        if (!res.ok || !PICTURES.includes(type)) return new Response('', { status: 404 });
        return new Response(res.body, { headers: { 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=3600' } });
      }).catch(() => new Response('', { status: 404 }));
    }
    const wantW = parseThumbBucket(url.searchParams.get('w'));
    const serveThumb = (file: string): string => {
      if (!wantW || !isThumbable(file)) return file;
      try {
        const st = fs.statSync(file);
        const key = createHash('sha1').update(`${file}:${st.mtimeMs}:${st.size}:${wantW}`).digest('hex').slice(0, 20);
        const dir = path.join(app.getPath('userData'), 'thumbs', String(wantW));
        const out = path.join(dir, `${key}.jpg`);
        if (fs.existsSync(out)) return out;
        const img = nativeImage.createFromPath(file);
        if (img.isEmpty()) return file;
        const sz = img.getSize();
        if (sz.width <= wantW) return file;
        const resized = img.resize({ width: wantW, quality: 'good' });
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(out, resized.toJPEG(86));
        return out;
      } catch { return file; }
    };
    // Forwarding the headers keeps range requests working, so recordings can seek.
    const serve = (file: string) => net.fetch(pathToFileURL(serveThumb(file)).toString(), { headers: request.headers });
    const file = archive.mediaPath(name);
    if (file) return serve(file);
    // Not on this computer yet: a picture made on another one is brought down from the account the first time it is looked at, and kept.
    return sync.fetch(name).then(got => got ? serve(got) : new Response('', { status: 404 })).catch(() => new Response('', { status: 404 }));
  });

  front = new FrontTracker();
  // Under test nothing is tracked, so the app in front "can" be known unless GHAST_FRONT says why not (wayland, tools, desktop).
  if (testing) front.support = /^(wayland|tools|desktop)$/.test(process.env.GHAST_FRONT ?? '') ? { ok: false, why: process.env.GHAST_FRONT as FrontWhy } : { ok: true };
  front.onSupport = () => { broadcast(); refreshTray(); };
  media = new Media(archive, () => main);
  island = new Island();
  island.preload = preload;
  island.target = () => ({ file: rendererFile, hash: 'island' });
  capture = new Capture(archive, front, island);
  if (pendingSave) { const p = pendingSave; pendingSave = undefined; capture.saveFromLink(p.url, p.why).catch(() => {}); }
  capture.preload = preload;
  capture.onRendererURL = hash => ({ file: rendererFile, hash });
  sources = new Sources(archive, front, capture, island);
  island.onIgnored = () => {};

  applyAppearance();
  wireIPC();
  buildMenu();
  if (!testing) buildTray();
  registerShortcuts();
  if (!testing) { front.start(); sources.start(); island.warm(); }
  // ghast:// links open here. Only an installed copy claims them, so a copy run from source never takes them over.
  if (app.isPackaged && !testing) app.setAsDefaultProtocolClient('ghast');
  updates = new Updates({ testing, setting: () => archive.settings.updates, changed: () => { broadcast(); refreshTray(); buildMenu(); }, beforeRestart: () => { quitting = true; } });
  updates.sync();

  archive.on('change', () => { broadcast(); refreshTray(); lookForKeepsakes(); });
  lookForKeepsakes();
  archive.on('settings', () => { applyAppearance(); registerShortcuts(); refreshTray(); broadcast(); sources.rewatch(); updates?.sync(); });

  sync.start();
  // Coming back to Ghast is a good moment to see what the other computers did.
  app.on('browser-window-focus', () => { if (sync.on && Date.now() - lastLook > 15_000) { lastLook = Date.now(); sync.poke(300); } });

  showMain(pendingRoute); pendingRoute = undefined;
  app.on('activate', () => showMain());
});

app.on('window-all-closed', () => { /* Ghast keeps running in the tray */ if (testing) app.quit(); });
app.on('before-quit', () => { quitting = true; clearTimeout(keepsakeLook); emptyBin(); media?.flush(); sync?.stop(); archive?.close(); sources?.stop(); front?.stop(); stopDoubleTap(); });
app.on('will-quit', () => globalShortcut.unregisterAll());

// MARK: Windows

function showMain(route?: string) {
  if (main && !main.isDestroyed()) {
    if (main.isMinimized()) main.restore();
    main.show(); main.focus();
    if (route) main.webContents.send('route', route);
    return;
  }
  main = new BrowserWindow({
    width: 1320, height: 860, minWidth: 880, minHeight: 560, show: false,
    title: 'Ghast',
    // The paper itself, so nothing flashes white (or black) before the page has drawn.
    backgroundColor: paper(),
    // macOS keeps its traffic lights, set into the bar. Windows and Linux get their caption buttons drawn over
    // the right end of the bar; the page reads how wide they are (env(titlebar-area-*)) and keeps clear of them.
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    titleBarOverlay: isMac ? undefined : overlayColors(),
    // Centred in the 64px bar: the lights are 12px tall.
    trafficLightPosition: { x: 20, y: BAR / 2 - 6 },
    autoHideMenuBar: true,
    icon: isMac ? undefined : asset('icon.png'),
    webPreferences: { preload, sandbox: false, spellcheck: true },
  });
  main.loadFile(rendererFile, { hash: route ?? '' });
  main.once('ready-to-show', () => main?.show());
  main.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  // The window stays on Ghast's own page. A link to the web opens in the browser; a link to any other file goes nowhere.
  main.webContents.on('will-navigate', (e, url) => { if (!isHome(url)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  main.on('close', e => {
    // Closing the window leaves Ghast capturing from the tray.
    if (!quitting && !testing && tray) { e.preventDefault(); main?.hide(); }
  });
  main.on('closed', () => { main = undefined; });
  // In full screen a Mac has no traffic lights, so the bar takes its left edge back.
  for (const ev of ['enter-full-screen', 'leave-full-screen'] as const) main.on(ev as 'enter-full-screen', () => broadcast());
}

/** The height of the bar across the top of every page, which the caption buttons share. */
const BAR = 64;
const paper = () => themeFor(archive.settings.appearance, nativeTheme.shouldUseDarkColors, archive.settings.customTheme).paper;
/** What is behind the caption buttons right now: the paper, or the paper under a sheet's scrim. */
let behindCaption: string | undefined;
function overlayColors() {
  const dark = nativeTheme.shouldUseDarkColors;
  return { color: behindCaption ?? paper(), symbolColor: dark ? '#f0efeb' : '#16171b', height: BAR };
}
function paintOverlay() {
  if (!isMac && main && !main.isDestroyed()) try { main.setTitleBarOverlay(overlayColors()); } catch { /* not on this platform */ }
}

function applyAppearance() {
  nativeTheme.themeSource = schemeOf(archive.settings.appearance, archive.settings.customTheme);
  if (main && !main.isDestroyed()) main.setBackgroundColor(paper());
  paintOverlay();
}
nativeTheme.on('updated', () => { if (main && !main.isDestroyed()) main.setBackgroundColor(paper()); paintOverlay(); });

function broadcast() {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('state', snapshot());
}

/** What a window is shown in place of a key that is set. Sent back unchanged, it means "leave it as it is". */
const HELD = '••••••••••••';
/** Settings as a window may change them. The account's address and session are main's alone, and a held key stays held. */
function settingsFromWindow(patch: Partial<Settings>): Partial<Settings> {
  if (!patch || typeof patch !== 'object') return {};
  const next: Partial<Settings> = { ...patch };
  delete next.service;
  // The design memory's edits are kept only as edits may be; letting agents here read it is a yes or a no, and when.
  if ('memory' in next) next.memory = cleanEdits(next.memory);
  if ('appearance' in next) next.appearance = cleanAppearance(next.appearance);
  if ('customTheme' in next) next.customTheme = cleanCustomTheme(next.customTheme);
  if ('profile' in next) next.profile = cleanProfile(next.profile, archive.settings.profile);
  if ('agents' in next) next.agents = { local: next.agents?.local === true, at: iso(new Date()) };
  // A key goes to disk sealed by the system's keychain, as the session token does.
  if (next.ai) next.ai = { ...next.ai, key: next.ai.key === HELD ? archive.settings.ai.key : sealed(next.ai.key) };
  if (next.figmaToken === HELD) delete next.figmaToken; else if (next.figmaToken) next.figmaToken = sealed(next.figmaToken);
  return next;
}

function snapshot() {
  return {
    // The window is told that a key is held, never the key: it has no use for it, and a page that can't read it can't leak it.
    entries: archive.entries, projects: archive.projects, themes: archive.themes,
    settings: { ...archive.settings, service: undefined, ai: { ...archive.settings.ai, key: archive.settings.ai.key ? HELD : '' }, figmaToken: archive.settings.figmaToken ? HELD : undefined },
    account: online.account, serviceURL: online.defaultURL, update: updates?.state, sessionEnded: online.ended && !online.account,
    // Whether a private copy is kept in the account, and how it stands: a few words for the me menu, never a score.
    sync: sync.on ? sync.status : { state: 'off' as const },
    platform: pretend ?? process.platform, gesture: doubleTapOn ? gestureLabel(process.platform) : shortcutLabel(archive.settings.shortcut),
    doubleTap: doubleTapOn, shortcut: shortcutLabel(archive.settings.shortcut), version: app.getVersion(),
    fullscreen: !!main && !main.isDestroyed() && main.isFullScreen(),
    // Whether Ghast can know which app is in front here (quiet mode and reminders stand on it), and how well a key is kept.
    front: front.support, keeping: keeping(),
    archivePath: archive.root, screenAccess: !pretend && capture.hasScreenAccess(), accessibility: !pretend && hasAccessibility(),
  };
}

/** Whether macOS lets Ghast notice keys while another app is in front. Elsewhere nothing has to be granted. */
function hasAccessibility(prompt = false) {
  return !isMac || systemPreferences.isTrustedAccessibilityClient(prompt);
}

const shortcutLabel = (accel: string) => accelLabel(accel, process.platform);

// MARK: Shortcuts, tray, menu

/**
 * While the first run is on its capture step the gesture belongs to it:
 * the window steps aside, the why is asked there afterwards, and the
 * window comes back. Any other time it is the ordinary capture.
 */
let guiding = false;
async function guidedCapture() {
  if (!capture.hasScreenAccess()) { capture.askScreen(); return 'screen'; }
  await capture.guidedShot(async () => { main?.hide(); await new Promise(r => setTimeout(r, 180)); }, () => showMain());
}
function gesture() {
  if (guiding && !archive.settings.onboarded && main?.isVisible()) guidedCapture(); else capture.shoot();
}

function registerShortcuts() {
  globalShortcut.unregisterAll();
  const s = archive.settings;
  try { globalShortcut.register(s.shortcut, gesture); } catch { /* a taken shortcut: the tray still works */ }
  if (testing) return;
  if (s.doubleTap && !doubleTapOn) doubleTapOn = startDoubleTap(gesture);
  if (!s.doubleTap && doubleTapOn) { stopDoubleTap(); doubleTapOn = false; }
}

function buildTray() {
  try {
    const img = nativeImage.createFromPath(asset(isMac ? 'trayTemplate.png' : 'tray.png'));
    if (isMac) img.setTemplateImage(true);
    tray = new Tray(img);
    tray.setToolTip('Ghast');
    tray.on('click', () => { if (!isMac) showMain(); });
    refreshTray();
  } catch { tray = undefined; }
}

function refreshTray() {
  if (!tray) return;
  const s = archive.settings;
  const mode = (id: Settings['mode'], label: string): Electron.MenuItemConstructorOptions => ({ label, type: 'radio', checked: s.mode === id, click: () => archive.saveSettings({ mode: id }) });
  const row = updateRow(updates?.state);
  tray.setContextMenu(Menu.buildFromTemplate([
    ...(row ? [{ label: row.action === 'restart' ? `${row.text}: restart to update` : `${row.text}: get it`, click: () => row.action === 'restart' ? updates?.restart() : updates?.download() }, { type: 'separator' as const }] : []),
    { label: `Capture   ${snapshot().gesture}`, click: () => capture.shoot() },
    { label: 'Capture an area', click: () => capture.openOverlay('shot') },
    { label: 'Record an area', click: () => capture.openOverlay('record') },
    { type: 'separator' },
    { label: 'Project', submenu: archive.projects.filter(p => !p.archived).map(p => ({ label: p.name, type: 'radio' as const, checked: p.name === s.currentProject, click: () => archive.saveSettings({ currentProject: p.name }) })) },
    // Where the app in front can't be known, quiet and remind can't run, and the menu doesn't offer them.
    front.support.ok ? { label: 'Documenting', submenu: [mode('quiet', 'Quiet: capture for me, never ask'), mode('remind', 'Remind: also ask, rarely'), mode('off', 'Off: only my own captures')] }
      : { label: 'Documenting: only my own captures', enabled: false },
    { type: 'separator' },
    { label: 'Open Ghast', click: () => showMain() },
    { label: 'This week’s look-back', click: () => showMain('review') },
    { type: 'separator' },
    { label: 'Quit Ghast', role: 'quit' },
  ]));
}

/** Something chosen in the menu bar that the page carries out. */
function toPage(what: 'settings' | 'undo' | 'redo' | 'selectAll') {
  if (what === 'settings') showMain();
  if (main && !main.isDestroyed()) main.webContents.send('menu', what);
}

function buildMenu() {
  const template: Electron.MenuItemConstructorOptions[] = [
    // A Mac's own menu, with Settings where a Mac keeps it.
    ...(isMac ? [{ label: app.name, submenu: [{ role: 'about' as const }, { type: 'separator' as const }, { label: 'Settings…', accelerator: 'Command+,', click: () => toPage('settings') },
      { type: 'separator' as const }, { role: 'services' as const }, { type: 'separator' as const }, { role: 'hide' as const }, { role: 'hideOthers' as const }, { role: 'unhide' as const }, { type: 'separator' as const }, { role: 'quit' as const }] }] : []),
    { label: 'File', submenu: [
      { label: 'Capture', accelerator: archive.settings.shortcut, click: () => capture.shoot() },
      { label: 'Bring Files In…', accelerator: 'CommandOrControl+O', click: () => pickFiles(archive.settings.currentProject) },
      { type: 'separator' },
      isMac ? { role: 'close' } : { role: 'quit' },
    ] },
    // On a Mac the menu bar can take a key before the page sees it. Undo, redo and select all mean more than text in
    // Ghast (a delete taken back, every block in the view), so there the menu hands them to the page, which knows which is meant.
    isMac ? { label: 'Edit', submenu: [
      { label: 'Undo', accelerator: 'Command+Z', click: () => toPage('undo') }, { label: 'Redo', accelerator: 'Shift+Command+Z', click: () => toPage('redo') }, { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'pasteAndMatchStyle' }, { role: 'delete' }, { label: 'Select All', accelerator: 'Command+A', click: () => toPage('selectAll') },
    ] } : { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
    // Only a copy that can update offers to look.
    ...(updates && updates.state.mode !== 'off' ? [{ role: 'help' as const, submenu: [{ label: 'Check for Updates…', click: () => { updates?.check(true); } }] }] : []),
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// MARK: Ask

/**
 * With a key set, a model may help plan a search: it is sent the question
 * and one line per capture (date, kind, title, why), and nothing else.
 * What it sends back is only ever folded into a plan in the window, which
 * checks it. The reply carries what was sent, so the window can say so.
 * Null with no key: Ask then matches on the computer alone.
 */
async function askPlan(question: string, scope: string | null) {
  const ai = aiOf(archive.settings);
  if (ai.provider === 'none' || !ai.key || !question.trim()) return null;
  const { lines, keys, count } = linesFor(archive.entries, scope);
  if (!count) return null;
  const sent = { count, model: modelOf(ai), provider: ai.provider };
  try {
    // Under test nothing leaves the computer: GHAST_FAKE_AI stands in for the model's reply.
    const reply = testing && process.env.GHAST_FAKE_AI !== undefined ? process.env.GHAST_FAKE_AI : await planAsk(ai, ASK_SYSTEM, askPrompt(question, lines));
    return { reply: reply ?? '', keys: [...keys], sent };
  } catch (e) {
    return { error: aiErrorMessage(e), sent };
  }
}

/**
 * The design memory read again by a model, only when the person asks and only with their key: it is sent one line
 * per block in scope that has their words (date, title, why, what was not chosen), never a block marked never
 * share. What comes back is kept as suggested principles, each citing the blocks it names, until the person
 * accepts it; nothing is given to an agent before then. The reply says how many lines were sent, and where.
 */
async function memoryReadAgain(scope: string | null) {
  const ai = aiOf(archive.settings);
  if (ai.provider === 'none' || !ai.key) return { error: 'Set an AI key in Settings first.' };
  const { lines, keys, count } = readAgainLines(archive.entries, scope);
  if (count < 2) return { error: 'There are too few whys here to read again.' };
  const sent = { count, provider: ai.provider };
  try {
    // Under test nothing leaves the computer: GHAST_FAKE_MEMORY_AI stands in for the model's reply.
    const reply = testing && process.env.GHAST_FAKE_MEMORY_AI !== undefined ? process.env.GHAST_FAKE_MEMORY_AI : await planAsk(ai, READ_AGAIN_SYSTEM, readAgainPrompt(lines));
    const got = readSuggestions(reply ?? '', keys, iso(new Date()), scope);
    if (got.length) archive.saveSettings({ memory: suggest(cleanEdits(archive.settings.memory), got) });
    return { suggested: got.length, sent };
  } catch (e) {
    return { error: aiErrorMessage(e), sent };
  }
}

// MARK: Examples

const EXAMPLES: ProjectMeta[] = EXAMPLE_PROJECTS;
const shipped = (): Entry[] => { try { return JSON.parse(fs.readFileSync(path.join(demoDir, 'entries.json'), 'utf8')); } catch { return []; } };

/**
 * A first launch starts with the two shipped projects to explore. Their pictures stay in the app. Every block and
 * both projects are marked as examples, so nothing counts them as the person's own work and one action removes them.
 */
function seedExamples() {
  const marker = path.join(archive.root, '.seeded');
  if (fs.existsSync(marker)) { markExamples(); return renameOldExample(); }
  if (archive.entries.length || !archive.settings.examples) return;
  if (!putExamples()) return;
  archive.settings.currentProject = 'Inbox';
  if (!archive.projects.some(p => p.name === 'Inbox')) archive.projects.push({ name: 'Inbox' });
  archive.flush(); archive.saveProjects(); archive.saveSettings();
  fs.writeFileSync(marker, '');
}

/** The example once called Margin takes Ghast's name and words (src/core/examples.ts). */
function renameOldExample() {
  const from = freshenOldExample(archive.projects, archive.entries, shipped());
  if (!from) return;
  const to = EXAMPLES.find(x => x.example && x.name === 'Ghast')!;
  archive.updateProject(from, { name: to.name, about: to.about });
}

/** Adds the shipped blocks that are not here, under their two projects. False when this build ships none. */
function putExamples(): boolean {
  const demo = shipped();
  if (!demo.length) return false;
  const have = new Set(archive.entries.map(e => e.id));
  archive.entries.push(...demo.filter(e => !have.has(e.id)).map(e => ({ ...e, example: true })));
  for (const x of EXAMPLES) { const p = archive.projects.find(p => p.name === x.name); if (!p) archive.projects.unshift({ ...x }); else if (!archive.entries.some(e => e.project === x.name && !e.example)) p.example = true; }
  return true;
}

/** An archive seeded before examples were marked: the shipped blocks are found by their ids and marked now. */
function markExamples() {
  if (archive.entries.some(e => e.example) || archive.projects.some(p => p.example) || archive.settings.examples === false) return;
  const ids = new Set(shipped().map(e => e.id));
  let found = false;
  for (const e of archive.entries) if (ids.has(e.id)) { e.example = true; found = true; }
  if (!found) return;
  for (const p of archive.projects) if (archive.entries.some(e => e.project === p.name && e.example) && !archive.entries.some(e => e.project === p.name && !e.example)) p.example = true;
  archive.flush(); archive.saveProjects();
}

/**
 * Takes the examples out in one go: every shipped block, and each example project that then holds nothing. A
 * project the person has put their own work in stays, as theirs. Returns how many blocks went.
 */
function removeExamples(): number {
  const gone = archive.entries.filter(e => e.example).map(e => e.id);
  archive.remove(gone, true); // their pictures are the app's own, not files in the archive
  for (const p of [...archive.projects]) {
    if (!p.example) continue;
    if (archive.entries.some(e => e.project === p.name)) archive.updateProject(p.name, { example: undefined, about: /^An example project:/.test(p.about ?? '') ? undefined : p.about });
    else archive.removeProject(p.name);
  }
  archive.saveSettings({ examples: false });
  return gone.length;
}

/** Puts the examples back, for the Undo on removing them. */
function restoreExamples(): number {
  const before = archive.entries.length;
  if (!putExamples()) return 0;
  archive.flush(); archive.saveProjects(); archive.saveSettings({ examples: true });
  archive.emit('change');
  return archive.entries.length - before;
}

/**
 * A capture asked for from the window: the window steps out of the picture first. If the capture is backed out
 * of, or never starts, the window comes back; it had only left to make room. After a capture it stays away,
 * because the island is asking why.
 */
let stepping = false;
async function captureFromWindow(mode: 'shot' | 'record') {
  if (stepping) return;
  stepping = true;
  try {
    const was = !!main?.isVisible();
    main?.hide();
    await new Promise(r => setTimeout(r, 180));
    const how = await capture.overlayOutcome(mode);
    if (was && how !== 'kept') showMain();
  } finally { stepping = false; }
}

// MARK: What the windows can ask for

type Handler = (...args: any[]) => unknown;

function wireIPC() {
  const api: Record<string, Handler> = {
    state: () => snapshot(),
    // A sheet's scrim darkens the page; the caption buttons are drawn by the system over it, so they are told what colour is behind them.
    captionOver: (hex: string | null) => { behindCaption = typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex) ? hex : undefined; paintOverlay(); },

    // Entries
    update: (id: string, patch: Partial<Entry>) => archive.update(id, patch),
    // Deleting is not asked about, so it can be taken back: the pictures stay on disk until the delete is too old to undo, or Ghast quits.
    remove: (ids: string[]) => {
      const gone = archive.remove(ids, true);
      if (gone.length) bin.push(gone);
      while (bin.length > 30) archive.dropFiles(bin.shift()!, bin.flat());
      return gone.length;
    },
    restore: (ids: string[]) => {
      const want = new Set(ids), back: Entry[] = [];
      for (let i = bin.length - 1; i >= 0; i--) { back.push(...bin[i].filter(e => want.has(e.id))); bin[i] = bin[i].filter(e => !want.has(e.id)); if (!bin[i].length) bin.splice(i, 1); }
      return archive.restore(back);
    },
    updateMany: (ids: string[], patch: Partial<Entry>) => archive.updateMany(ids.map(id => ({ id, patch }))),
    /** Puts each block in the project named for it: a move taken back, when the blocks came from several places. */
    place: (places: { id: string; project: string }[]) => archive.updateMany(places.map(p => ({ id: p.id, patch: { project: p.project } }))),
    addNote: (project: string, fields: Partial<Entry>) => {
      const e = newEntry(fields.kind ?? 'note', project);
      Object.assign(e, fields, { origin: 'manual' });
      const made = archive.add(e);
      // A link becomes the thing itself, a moment later: the save never waits on it.
      if (made.kind === 'link' && made.link && (!process.env.GHAST_TEST || process.env.GHAST_EMBED)) enrichLink(archive, made.id).catch(() => {});
      return made;
    },
    enrichLink: (id: string) => enrichLink(archive, String(id)).catch(() => null),
    move: (ids: string[], project: string) => archive.updateMany(ids.map(id => ({ id, patch: { project } }))),
    // Design version control (core/directions.ts): a why kept with a capture, several kept under one why, and a project's directions.
    keepWhy: (id: string, why: string) => { const e = archive.get(String(id)); return e ? archive.update(e.id, keepWhy(e, String(why ?? ''), Date.now())) : null; },
    commit: (ids: string[], why: string) => {
      const r = commitTogether(archive.entries, Array.isArray(ids) ? ids.map(String) : [], String(why ?? ''), Date.now());
      if ('error' in r) return r;
      archive.updateMany(r.patches);
      return { ok: true, id: r.id, n: r.patches.length };
    },
    direction: (project: string, op: unknown) => {
      const p = archive.projects.find(x => x.name === project);
      if (!p) return { error: 'That project is gone.' };
      const r = directionOp(p, archive.entries, op, Date.now());
      if ('error' in r) return r;
      archive.updateProject(p.name, r.patch);
      if (r.add) archive.add(r.add);
      return { ok: true, id: r.id ?? r.add?.id ?? null };
    },
    logOut: (project: string, format: 'md' | 'html') => logOut(String(project ?? ''), format === 'html' ? 'html' : 'md'),
    standardsOut: (scope: string | null, format: 'md' | 'html' | 'json' | 'css') => standardsOut(typeof scope === 'string' && scope ? scope : null, format === 'html' || format === 'json' || format === 'css' ? format : 'md'),
    answer: (q: Question, text: string) => {
      const r = answer(q, text);
      if (r.patch) archive.update(r.patch.id, r.patch.patch);
      if (r.add) archive.add(r.add);
    },

    // Projects
    createProject: (name: string) => { const n = String(name ?? '').trim(); if (!validProjectName(n)) return false; archive.project(n); archive.saveSettings({ currentProject: n }); archive.emit('change'); return true; },
    updateProject: (name: string, patch: Partial<ProjectMeta>) => { archive.updateProject(name, patch); sources.rewatch(); },
    removeProject: (name: string) => archive.removeProject(name),
    removeExamples: () => removeExamples(),
    restoreExamples: () => restoreExamples(),
    saveThemes: (project: string, board: ThemeBoard) => { archive.themes[project] = board; archive.saveThemes(); archive.emit('change'); },
    saveSettings: (patch: Partial<Settings>) => archive.saveSettings(settingsFromWindow(patch)),

    // Capturing
    shoot: () => { captureFromWindow('shot'); },
    record: () => { captureFromWindow('record'); },
    snapshotNow: () => sources.autoCapture(true),
    pickFiles: (project: string) => pickFiles(project),
    importFolder: () => importFolder(),
    // The first run's captures: a picture as bytes, kept in a project with its why (an empty why still keeps it).
    keepPicture: (project: string, name: string, bytes: ArrayBuffer | Uint8Array, type: string, why: string) => {
      const n = String(project ?? '').trim();
      if (!validProjectName(n) || !bytes || (bytes as ArrayBuffer).byteLength > 60 * 1024 * 1024) return null;
      const ext = ({ 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' } as Record<string, string>)[String(type)] ?? 'jpg';
      archive.project(n);
      const e = newEntry('capture', n);
      const to = archive.newMediaPath(ext);
      const buf = Buffer.from(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
      fs.writeFileSync(to, buf);
      e.imageFile = path.basename(to); e.origin = 'manual'; e.label = String(name ?? '').replace(/\.[^.]+$/, '').slice(0, 120);
      try { const s = nativeImage.createFromBuffer(buf).getSize(); if (s.width) { e.width = s.width; e.height = s.height; } } catch { /* unread */ }
      if (String(why ?? '').trim()) Object.assign(e, keepWhy(e, String(why), Date.now()));
      return archive.add(e);
    },
    importPaths: (project: string, paths: string[]) => paths.map(p => capture.importFile(p, project, 'import')).filter(Boolean).length,
    openScreenSettings: () => capture.openScreenSettings(),

    // First run
    firstCapture: () => guidedCapture(),
    firstCaptureStep: (on: boolean) => { guiding = on; },
    askScreen: () => capture.askScreen(),
    askAccessibility: () => hasAccessibility(true),
    openAccessibilitySettings: () => { if (isMac) shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility'); },
    /** A permission may have been granted in System Settings since the last look. */
    recheck: () => { if (!testing && archive.settings.doubleTap && !doubleTapOn) doubleTapOn = startDoubleTap(gesture); broadcast(); },

    // Sources
    pickRepo: async (project: string) => {
      const dir = await pickFolder('Choose the project’s repository');
      if (!dir) return null;
      archive.updateProject(project, { repo: dir });
      try { return { dir, added: await sources.pullGit(project) }; }
      catch (e) { archive.updateProject(project, { repo: undefined }); return { error: (e as Error).message }; }
    },
    pullGit: (project: string) => sources.pullGit(project).catch(e => ({ error: e.message })),
    pickWatchFolder: async (project: string) => {
      const dir = await pickFolder('Choose a folder to follow');
      if (!dir) return null;
      const p = archive.project(project);
      archive.updateProject(project, { folders: [...new Set([...(p.folders ?? []), dir])] });
      const added = sources.importFolder(project, dir);
      sources.rewatch();
      return { dir, added };
    },
    pullFigma: (project: string) => sources.pullFigma(project).then(added => ({ added })).catch(e => ({ error: e.message })),
    importMargin: () => importMargin(),
    // A channel from Are.na (core/arena.ts). The token, if any, is used for this import only and never kept.
    importArena: (channel: string, token: string, into: string | null, descriptionsAsWhy?: boolean) => importArena(archive, channel, token, into, p => { if (main && !main.isDestroyed()) main.webContents.send('arena:progress', p); }, testing, descriptionsAsWhy !== false),
    cancelArena: () => cancelArena(),
    combineSequence: (ids: string[]) => {
      const list = (Array.isArray(ids) ? ids : []).map(id => archive.get(id)).filter((e): e is Entry => !!e && !!e.imageFile);
      if (list.length < 2) return null;
      const first = list[0];
      const frames: NonNullable<Entry['frames']> = [];
      for (const e of list) {
        if (e.frames?.length) {
          for (const f of e.frames) if (frames.length < 12) frames.push(f);
        } else if (e.imageFile && frames.length < 12) {
          frames.push({ imageFile: e.imageFile, mediaFile: e.mediaFile, name: displayTitle(e) });
        }
      }
      if (frames.length < 2) return null;
      const whys = list.map(e => e.rationale?.trim()).filter(Boolean);
      const updated = archive.update(first.id, { frames, rationale: first.rationale?.trim() || whys.join(' · ') });
      archive.remove(list.slice(1).map(e => e.id), true);
      return updated;
    },

    // Telling
    handoff: (project: string, opts: { since?: number; agent?: string }) => handoff(project, opts).then(r => { keepKeepsakes({ project }); return r; }),
    tell: (project: string, lens: LensID, format: 'md' | 'html', since?: number) => tell(project, lens, format, since).then(r => { keepKeepsakes({ project }); return r; }),
    copyContext: async (project: string, ids: string[]) => {
      const picked = shareable().filter(e => ids.includes(e.id));
      const text = contextBlock(project, picked, f => archive.mediaPath(f));
      await writeText(text);
      return picked.length;
    },
    // A room as an agent would receive it: read to show it, or copied. The words are the same either way.
    roomContext: async (roomID: string, copy = false) => {
      const room = (archive.themes[ROOMS_KEY]?.groups ?? []).find(r => r.id === roomID);
      if (!room) return null;
      const text = roomContext(room, shareable(), f => archive.mediaPath(f));
      if (copy) await writeText(text);
      return text;
    },
    publish: (title: string, note: string, ids: string[]) => publish(title, note, ids),

    // The service: accounts and public rooms. Errors come back as { error } so the window can say what happened.
    signUp: (url: string, handle: string, email: string, password: string, name: string) => online.signUp(url, handle, email, password, name).catch(fault),
    signIn: (url: string, id: string, password: string) => online.signIn(url, id, password).catch(fault),
    signOut: () => online.signOut().catch(fault),
    publishOnline: (roomID: string, how?: 'public' | 'link') => online.publish(roomID, how === 'link' || how === 'public' ? how : undefined).catch(fault),
    shareProject: (name: string, how?: 'public' | 'link', work?: boolean) => Promise.resolve().then(() => online.shareProject(name, how === 'link' || how === 'public' ? how : undefined, typeof work === 'boolean' ? work : undefined)).catch(fault),
    unshareProject: (name: string) => Promise.resolve().then(() => online.unshareProject(name)).catch(fault),
    // Keeping a project on this computer only: a page it was shared on comes down first, then its copy leaves the account on the next look.
    keepLocal: async (name: string, on: boolean) => {
      const p = archive.projects.find(x => x.name === name);
      if (!p) return { error: 'That project is gone.' };
      if (on && p.pub) { try { await online.unshareProject(name); } catch (e) { return fault(e); } }
      archive.updateProject(name, { localOnly: on ? true : undefined });
      sync.poke(0);
      return { ok: true };
    },
    // The window has said that the session ended elsewhere, and the person chose to carry on without one.
    sessionSeen: () => { online.ended = false; broadcast(); },
    // The private copy: looked at again now, for the person who asks.
    syncNow: () => { sync.poke(0); },
    unpublish: (roomID: string) => online.unpublish(roomID).catch(fault),
    remote: (pathname: string) => Promise.resolve().then(() => online.get(pathname)).catch(fault),
    follow: (handle: string, on: boolean) => online.follow(handle, on).catch(fault),
    saveProfile: (name: string, bio: string, more?: { place?: string; link?: string; links?: string[]; pinned?: string[]; showFacts?: boolean; showKeepsakes?: boolean; siteMode?: boolean; font?: import('../core/types').ProfileFont; picture?: string; banner?: string; avatarPreset?: string }) => Promise.resolve().then(() => online.saveProfile(String(name ?? ''), String(bio ?? ''), more && typeof more === 'object' ? more : {})).catch(fault),
    // Your own page is about to be read: if it shows the archive's facts, they go up as they now stand first.
    refreshProfile: () => online.pushShown().then(() => ({ ok: true })).catch(fault),
    connectionsSeen: (until: string) => Promise.resolve().then(() => online.connectionsSeen(until)).catch(fault),
    // What the service can do, and the account's own upkeep. None of it runs until the person asks.
    serviceStatus: (url?: string) => Promise.resolve().then(() => online.status(url)).catch(fault),
    forgotPassword: (url: string, email: string) => Promise.resolve().then(() => online.forgot(url, email)).catch(fault),
    myAccount: () => Promise.resolve().then(() => online.mine()).catch(fault),
    sendVerify: () => Promise.resolve().then(() => online.sendVerify()).catch(fault),
    changePassword: (current: string, password: string) => Promise.resolve().then(() => online.changePassword(current, password)).catch(fault),
    signOutEverywhere: () => Promise.resolve().then(() => online.signOutEverywhere()).catch(fault),
    deleteAccount: () => Promise.resolve().then(() => online.deleteAccount()).catch(fault),
    reportRoom: (handle: string, slug: string, reason: string, details: string, block?: string) => Promise.resolve().then(() => online.report(handle, slug, reason, details, block)).catch(fault),
    keepRemote: (block: RemoteBlock, from: { handle: string; slug: string; title: string }, roomID?: string) => online.keep(block, from, archive.settings.currentProject, roomID).then(e => ({ id: e.id })).catch(fault),
    askPlan: (question: string, scope: string | null) => askPlan(question, scope),
    copy: (text: string) => writeText(text),
    copyImage: (file: string) => { const p = archive.mediaPath(file); if (p) return writeImage(nativeImage.createFromPath(p)); },
    saveImage: (file: string, name: string) => saveImage(file, name),

    // Framing a picture for sharing. The window draws it; these hand it the picture and take the result.
    readMedia: (file: string) => { const p = isImageFile(file) ? archive.mediaPath(file) : null; try { return p ? fs.readFileSync(p) : null; } catch { return null; } },
    frameOut: (png: ArrayBuffer, how: FrameOut, id: string) => frameOut(Buffer.from(png), how, id).catch(fault),
    // A season's letter, framed: it is no block, so it can only be exported or copied.
    pageOut: (png: ArrayBuffer, how: 'save' | 'copy', name: string) => pageOut(Buffer.from(png), how, String(name ?? '')).catch(fault),
    pickBackdrop: () => pickBackdrop(),

    // A picture cropped beside its original, a recording cut and exported, a why said aloud (src/main/media.ts).
    cropPicture: (id: string, rect: unknown) => media.crop(id, rect),
    uncropPicture: (id: string) => media.uncrop(id),
    trimFilm: (id: string, trim: unknown, duration: unknown) => media.trim(id, trim, duration),
    // A recording's bytes, so the window can draw its frames: one loaded from ghast-media: would be another origin's, and couldn't be read back.
    readFilm: (file: string) => media.read(file),
    filmOut: (bytes: ArrayBuffer, format: 'mp4' | 'webm' | 'gif', id: string) => media.filmOut(bytes, format, id).catch(fault),
    keepVoice: (id: string, wav: ArrayBuffer, peaks: unknown) => media.voice(id, wav, peaks),
    dropVoice: (id: string) => media.unvoice(id),
    restoreVoice: (id: string, voice: unknown) => media.revoice(id, voice),
    importBackdrop: (from: string) => keepBackdrop(from),
    clearCover: (project: string) => setCover(project, undefined),
    mcpConfig: () => mcpConfig(),

    // Design memory. Building it is the window's (core/memory.ts, from the state it already has); here is what needs the computer or the account.
    setColours: (list: unknown) => {
      // The colours a window read from pictures: facts about them, kept on the block. Only hex colours, only for blocks that exist.
      if (!Array.isArray(list)) return 0;
      const patches = list.slice(0, 200).flatMap((x: any) => typeof x?.id === 'string' && archive.get(x.id) && Array.isArray(x.colours) ? [{ id: x.id, patch: { colours: x.colours.filter(validHex).slice(0, 6) } as Partial<Entry> }] : []);
      if (patches.length) archive.updateMany(patches);
      return patches.length;
    },
    // The soft small pictures a window made of captures, to stand in while each picture loads.
    setTinies: (list: unknown) => {
      if (!Array.isArray(list)) return 0;
      const patches = list.slice(0, 200).flatMap((x: any) => typeof x?.id === 'string' && archive.get(x.id)?.imageFile && validTiny(x.tiny) && archive.get(x.id)!.tiny !== x.tiny ? [{ id: x.id, patch: { tiny: x.tiny } as Partial<Entry> }] : []);
      if (patches.length) archive.updateMany(patches);
      return patches.length;
    },
    memoryPreview: (project?: string | null) => Promise.resolve().then(() => localPreview(project ?? null)).catch(fault),
    memoryReads: () => memoryReads(),
    memoryReadAgain: (scope: string | null) => memoryReadAgain(typeof scope === 'string' ? scope : null),
    memoryTokens: () => Promise.resolve().then(() => online.memory('GET', '/api/memory/tokens')).catch(fault),
    memoryTokenCreate: (name: string, projects: string[] | '*', days: number) => Promise.resolve().then(() => online.memory('POST', '/api/memory/tokens', { name: String(name ?? ''), projects: projects === '*' ? '*' : Array.isArray(projects) ? projects.map(String) : [], days: Number(days) })).catch(fault),
    memoryTokenRevoke: (id: string) => Promise.resolve().then(() => online.memory('DELETE', `/api/memory/tokens/${String(id)}`)).catch(fault),
    memoryTokenPreview: (id: string, project?: string) => Promise.resolve().then(() => online.memory('GET', `/api/memory/tokens/${String(id)}/preview${project ? `?project=${encodeURIComponent(project)}` : ''}`)).catch(fault),

    // Ghast for teams: one door, to the team addresses only (core/teams.ts says which), with the account's session.
    teamCall: (method: string, pathname: string, body?: unknown) => Promise.resolve().then(() => online.team(String(method), String(pathname), body)).catch(e => ({ ...teamMore(e), ...fault(e) })),

    // Lightweight multiplayer collections, invites, activity and provenance.
    collabCall: (method: string, pathname: string, body?: unknown) => Promise.resolve().then(() => online.collab(String(method), String(pathname), body)).catch(fault),
    collabUploadFile: (payload: { name?: string; type?: string; bytes: ArrayBuffer | Uint8Array; width?: number; height?: number }) => Promise.resolve().then(async () => {
      if (!payload || !payload.bytes) throw new Error('No file provided.');
      const buf = Buffer.from(payload.bytes instanceof ArrayBuffer ? new Uint8Array(payload.bytes) : payload.bytes);
      const uploaded = await online.uploadPublicFile(buf, String(payload.type ?? ''), String(payload.name ?? 'upload'));
      let width = typeof payload.width === 'number' ? payload.width : undefined;
      let height = typeof payload.height === 'number' ? payload.height : undefined;
      if ((!width || !height) && !uploaded.isVideo) {
        try { const s = nativeImage.createFromBuffer(buf).getSize(); if (s.width && s.height) { width = s.width; height = s.height; } } catch { /* ignore */ }
      }
      return { ...uploaded, width, height };
    }).catch(fault),
    fileHash: (file: string) => {
      const p = typeof file === 'string' ? archive.mediaPath(file) : null;
      if (!p) return null;
      try { return createHash('sha256').update(fs.readFileSync(p)).digest('hex'); } catch { return null; }
    },

    // Updates. Restarting only ever happens from here: a button the person pressed.
    updateRestart: () => updates?.restart(),
    updateDownload: () => updates?.download(),

    // Opening things
    openExternal: (url: string) => { if (/^(https?|figma|claude|cursor|vscode):/.test(url)) shell.openExternal(url); },
    // Opening a path runs whatever is there, so a window may only ask for folders Ghast itself made: the archive, and what it wrote into Documents.
    openPath: (p: string) => { const dir = ownFolder(p); if (dir) return shell.openPath(dir); },
    reveal: (file: string) => { const p = archive.mediaPath(file); if (p) shell.showItemInFolder(p); },
    revealPath: (p: string) => { if (typeof p === 'string' && path.isAbsolute(p) && fs.existsSync(p)) shell.showItemInFolder(p); },
    showMain: (route?: string) => showMain(route),

    // The island
    // A why kept on the island is a commit: the island says so, with the words, for a moment.
    'island:why': (id: string, text: string) => {
      const e = typeof text === 'string' && text.trim() ? archive.get(id) : null;
      const kept = e ? archive.update(id, keepWhy(e, text, Date.now())) : null;
      if (kept) island.kept(kept, keptLine(kept, archive.entries, archive.projects.find(p => p.name === kept.project))); else island.hide();
    },
    // A why half-typed when the next capture took the island's place: kept with the capture it was about, without closing what is there now.
    'island:keep': (id: string, text: string) => { const e = archive.get(id); if (e && typeof text === 'string' && text.trim() && !e.rationale.trim()) archive.update(id, keepWhy(e, text, Date.now())); },
    'island:move': (id: string, project: string) => { const n = String(project ?? '').trim(); if (!validProjectName(n)) return null; island.hold(); return archive.update(id, { project: n }); },
    'island:pivot': (id: string, on: boolean) => archive.update(id, { pivot: on }),
    // A why said aloud on the card: kept as the person's voice. The card stays while they are there.
    'island:voice': (id: string, wav: ArrayBuffer, peaks: unknown) => { island.hold(); return media.voice(id, wav, peaks); },
    'island:hold': () => island.hold(),
    'island:dismiss': () => island.hide(),
    'island:action': (name: string) => {
      island.hide();
      if (name === 'capture') setTimeout(() => capture.shoot(), 280);
      if (name === 'review') showMain('review');
      if (name === 'screen-access') capture.openScreenSettings();
      if (name === 'open') showMain();
    },
    'island:recorded': (data: ArrayBuffer | null, poster: ArrayBuffer | null, ext: string, duration: number, size?: { width: number; height: number }) =>
      capture.recordingDone(data ? Buffer.from(data) : null, poster ? Buffer.from(poster) : null, ext, duration, size),

    // The overlay
    'overlay:done': (token: string, rect: any, mode: 'shot' | 'record') => capture.overlayDone(token, rect, mode),
    'overlay:cancel': () => capture.closeOverlay(),
  };

  // Dragging a picture out of the window, onto the desktop or into another app. It has to start inside the drag event, so it is sent, not asked.
  ipcMain.on('ghast:drag', (e, file: string) => {
    const p = ours(e) && typeof file === 'string' ? archive.mediaPath(file) : null;
    if (!p) return;
    let icon = nativeImage.createFromPath(p);
    if (icon.isEmpty()) icon = nativeImage.createFromPath(asset('icon.png')); else { const s = icon.getSize(), k = Math.min(1, 160 / Math.max(s.width, s.height, 1)); icon = icon.resize({ width: Math.max(1, Math.round(s.width * k)), height: Math.max(1, Math.round(s.height * k)) }); }
    try { e.sender.startDrag({ file: p, icon }); } catch { /* nothing to carry */ }
  });

  ipcMain.handle('ghast', async (e, method: string, ...args: unknown[]) => {
    // Only Ghast's own page, in the top frame of one of its windows, may ask. A frame showing someone else's HTML may not.
    if (!ours(e)) throw new Error('Not from Ghast.');
    const fn = Object.prototype.hasOwnProperty.call(api, method) ? api[method] : undefined;
    if (!fn) throw new Error(`Unknown request: ${method}`);
    return fn(...args);
  });

  // For end-to-end tests: drive what a gesture would.
  if (testing) (globalThis as any).__ghast = { archive, capture, island, sources, front, showMain, gesture, openLink, toPage, sync, get updates() { return updates; } };
}

function ours(e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent): boolean {
  try { const f = e.senderFrame; return !!f && !f.parent && isHome(f.url); } catch { return false; }
}

/** A folder Ghast made, or null: the archive, or somewhere under what it writes in Documents. */
function ownFolder(p: unknown): string | null {
  if (typeof p !== 'string' || !p) return null;
  const want = path.resolve(p);
  const roots = [archive.root, ...['Ghast', 'Ghast Handoff', 'Ghast Shared'].map(n => path.join(docs(), n))];
  if (!roots.some(r => want === r || want.startsWith(r + path.sep))) return null;
  try { return fs.statSync(want).isDirectory() ? want : null; } catch { return null; }
}

/** Deleted captures that can still be put back, oldest first. Their files are let go when they leave this list. */
const bin: Entry[][] = [];
function emptyBin() { if (!archive) return; for (const gone of bin.splice(0)) archive.dropFiles(gone); }

/** Saves a copy of a picture where the person chooses. Returns where it went, or null if they changed their mind. */
async function saveImage(file: string, name: string): Promise<string | null> {
  const from = archive.mediaPath(file);
  if (!from) return null;
  const ext = path.extname(from) || '.png';
  const base = (name.replace(/[\\/:*?"<>|\n\r]+/g, ' ').trim().slice(0, 80) || 'Capture') + ext;
  let to: string | undefined;
  // Under test there is no dialog to click: GHAST_SAVE_TO is the folder the copy goes to.
  if (testing && process.env.GHAST_SAVE_TO) { fs.mkdirSync(process.env.GHAST_SAVE_TO, { recursive: true }); to = path.join(process.env.GHAST_SAVE_TO, base); }
  else if (testing) return null;
  else {
    const r = main && !main.isDestroyed() ? await dialog.showSaveDialog(main, { title: 'Save picture', defaultPath: path.join(app.getPath('downloads'), base) }) : await dialog.showSaveDialog({ title: 'Save picture', defaultPath: base });
    if (r.canceled || !r.filePath) return null;
    to = r.filePath;
  }
  const entry = archive.entries.find(e => e.imageFile === file || e.mediaFile === file);
  const note = entry ? [entry.rationale?.trim(), entry.title?.trim(), entry.project ? `Collection: ${entry.project}` : ''].filter(Boolean).join('\n') : '';
  if (note && /\.(png|jpe?g)$/i.test(from)) {
    const raw = new Uint8Array(fs.readFileSync(from));
    fs.writeFileSync(to, Buffer.from(writePictureNote(raw, note)));
  } else {
    fs.copyFileSync(from, to);
  }
  return to;
}

/**
 * Keepsakes: firsts that happened, each kept once (the rules are in core/rewards.ts). Looked for a moment after the
 * archive changes, and when a project is told. The first look ever dates them as well as the archive can.
 */
let keepsakeLook: ReturnType<typeof setTimeout> | undefined;
function lookForKeepsakes() { clearTimeout(keepsakeLook); keepsakeLook = setTimeout(() => keepKeepsakes(), 400); }
function keepKeepsakes(told?: { project: string }) {
  const fresh = archive.settings.keepsakes === undefined, have = keepsakesFrom(archive.settings.keepsakes);
  const due = keepsakesDue(Date.now(), have, { entries: archive.entries, rooms: archive.themes[ROOMS_KEY]?.groups ?? [], told }, fresh);
  // Weeks tended is kept at the most it has ever been, so it never goes down.
  const tended = weeksEver(archive.entries, archive.settings.tended);
  if (due.length || fresh || tended > (archive.settings.tended ?? 0)) archive.saveSettings({ ...(due.length || fresh ? { keepsakes: [...have, ...due] } : {}), tended });
}

/** A page drawn in the window (a season's letter in the export studio), saved where the person says or copied. */
async function pageOut(png: Buffer, how: 'save' | 'copy', name: string): Promise<{ path?: string } | null> {
  if (png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) throw new Error('That picture couldn’t be made.');
  if (how === 'copy') { await writeImage(nativeImage.createFromBuffer(png)); return {}; }
  const base = frameName(name).replace(/ framed\.png$/, '.png');
  let to: string | undefined;
  if (testing && process.env.GHAST_SAVE_TO) { fs.mkdirSync(process.env.GHAST_SAVE_TO, { recursive: true }); to = path.join(process.env.GHAST_SAVE_TO, base); }
  else if (testing) return null;
  else {
    const opts = { title: 'Export letter', defaultPath: path.join(app.getPath('downloads'), base), filters: [{ name: 'PNG', extensions: ['png'] }] };
    const r = main && !main.isDestroyed() ? await dialog.showSaveDialog(main, opts) : await dialog.showSaveDialog(opts);
    if (r.canceled || !r.filePath) return null;
    to = r.filePath;
  }
  fs.writeFileSync(to, png);
  return { path: to };
}

type FrameOut = 'save' | 'copy' | 'beside' | 'cover';
const BACKDROPS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'bmp'];

/**
 * What is done with a framed picture: saved where the person chooses, put on the clipboard, kept in the
 * archive as a block right after the one it was made from, or made the project's cover in the library.
 */
async function frameOut(png: Buffer, how: FrameOut, id: string): Promise<{ path?: string; id?: string } | null> {
  const e = archive.entries.find(x => x.id === id);
  if (!e || png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) throw new Error('That picture couldn’t be made.');
  if (how === 'copy') { await writeImage(nativeImage.createFromBuffer(png)); return {}; }
  if (how === 'save') {
    const base = frameName(displayTitle(e));
    let to: string | undefined;
    if (testing && process.env.GHAST_SAVE_TO) { fs.mkdirSync(process.env.GHAST_SAVE_TO, { recursive: true }); to = path.join(process.env.GHAST_SAVE_TO, base); }
    else if (testing) return null;
    else {
      const opts = { title: 'Export picture', defaultPath: path.join(app.getPath('downloads'), base), filters: [{ name: 'PNG', extensions: ['png'] }] };
      const r = main && !main.isDestroyed() ? await dialog.showSaveDialog(main, opts) : await dialog.showSaveDialog(opts);
      if (r.canceled || !r.filePath) return null;
      to = r.filePath;
    }
    fs.writeFileSync(to, png);
    return { path: to };
  }
  const size = nativeImage.createFromBuffer(png).getSize();
  if (how === 'cover') {
    const file = path.join(archive.imagesDir, `cover-${Math.random().toString(36).slice(2, 9)}.png`);
    fs.writeFileSync(file, png);
    setCover(e.project, { file: path.basename(file), from: e.id });
    return {};
  }
  // Beside the original: one second later, so it sits next to it wherever blocks are in order of time. The words are the person's own, carried over as they are.
  const file = archive.newMediaPath('png');
  fs.writeFileSync(file, png);
  const made = newEntry('capture', e.project, new Date(Date.parse(e.createdAt) + 1000));
  Object.assign(made, { title: `${displayTitle(e)}, framed`, rationale: e.rationale, imageFile: path.basename(file), origin: 'manual', width: size.width || undefined, height: size.height || undefined });
  if (!Number.isFinite(Date.parse(made.createdAt))) made.createdAt = iso(new Date());
  archive.add(made);
  return { id: made.id };
}

/** A project's cover, or none. The picture it replaces goes with it. */
function setCover(project: string, cover: ProjectMeta['cover']) {
  const p = archive.projects.find(x => x.name === project);
  if (!p) return;
  const old = p.cover?.file;
  archive.updateProject(project, { cover });
  if (old && old !== cover?.file) try { fs.unlinkSync(path.join(archive.imagesDir, path.basename(old))); } catch { /* not there */ }
}

/** A picture of the person's own to put behind a framed one. One is kept at a time, inside the archive. */
function keepBackdrop(from: string): string | null {
  const ext = path.extname(from).slice(1).toLowerCase();
  try { if (!BACKDROPS.includes(ext) || !fs.statSync(from).isFile() || fs.statSync(from).size > 60e6) return null; } catch { return null; }
  const name = `backdrop-${Math.random().toString(36).slice(2, 9)}.${ext}`;
  fs.copyFileSync(from, path.join(archive.imagesDir, name));
  for (const f of fs.readdirSync(archive.imagesDir)) if (/^backdrop-[a-z0-9]+\.\w+$/.test(f) && f !== name) try { fs.unlinkSync(path.join(archive.imagesDir, f)); } catch { /* in use */ }
  return name;
}

async function pickBackdrop(): Promise<string | null> {
  // Under test there is no dialog to click: GHAST_BACKDROP is the picture that would have been chosen.
  if (testing) return process.env.GHAST_BACKDROP ? keepBackdrop(process.env.GHAST_BACKDROP) : null;
  const opts: Electron.OpenDialogOptions = { title: 'Choose a picture to put behind', properties: ['openFile'], filters: [{ name: 'Pictures', extensions: BACKDROPS }] };
  const r = main && !main.isDestroyed() ? await dialog.showOpenDialog(main, opts) : await dialog.showOpenDialog(opts);
  return r.canceled || !r.filePaths[0] ? null : keepBackdrop(r.filePaths[0]);
}

async function pickFolder(title: string): Promise<string | null> {
  const r = await dialog.showOpenDialog({ title, properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
}

/** Import a folder: each folder inside it a project of its own (core/folders.ts), files kept with their own dates. */
async function importFolder(): Promise<{ projects: string[]; files: number } | null> {
  const r = await dialog.showOpenDialog({ title: 'Import a folder', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const root = r.filePaths[0], rel: string[] = [], abs: string[] = [];
  const walk = (dir: string, at: string) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (abs.length >= 5000 || d.name.startsWith('.')) continue;
      const p = path.join(dir, d.name);
      if (d.isDirectory()) walk(p, `${at}/${d.name}`); else if (d.isFile()) { abs.push(p); rel.push(`${at}/${d.name}`); }
    }
  };
  try { walk(root, path.basename(root)); } catch { return null; }
  let files = 0;
  const groups = groupFolder(rel);
  for (const g of groups) {
    archive.project(g.project);
    files += g.files.map(i => capture.importFile(abs[i], g.project, 'import')).filter(Boolean).length;
  }
  if (groups.length) { archive.saveSettings({ currentProject: groups[0].project }); archive.emit('change'); }
  return { projects: groups.map(g => g.project), files };
}

async function pickFiles(project: string) {
  const r = await dialog.showOpenDialog({ title: `Bring files into ${project}`, properties: ['openFile', 'multiSelections'] });
  if (r.canceled) return 0;
  return r.filePaths.map(p => capture.importFile(p, project, 'import')).filter(Boolean).length;
}

/** An archive made with Margin on this Mac comes over as it is. */
async function importMargin(): Promise<{ added: number } | { error: string } | null> {
  const guess = path.join(app.getPath('appData'), 'Margin', 'Archive');
  const r = await dialog.showOpenDialog({ title: 'Choose a Margin archive (the folder with entries.json)', defaultPath: fs.existsSync(guess) ? guess : undefined, properties: ['openDirectory'] });
  if (r.canceled) return null;
  const dir = r.filePaths[0];
  let theirs: Entry[];
  try { theirs = JSON.parse(fs.readFileSync(path.join(dir, 'entries.json'), 'utf8')); } catch { return { error: 'There’s no entries.json in that folder.' }; }
  const have = new Set(archive.entries.map(e => e.id));
  let added = 0;
  for (const e of theirs) {
    if (!e?.id || have.has(e.id)) continue;
    for (const f of [e.imageFile, e.mediaFile, ...(e.frames ?? []).flatMap(x => [x.imageFile, x.mediaFile])]) {
      // A name from someone's entries.json is only ever a file inside the two images folders.
      const name = typeof f === 'string' ? path.basename(f) : '';
      if (!name || name === '.' || name === '..') continue;
      const from = path.join(dir, 'images', name), to = path.join(archive.imagesDir, name);
      try { if (!fs.existsSync(to)) fs.copyFileSync(from, to); } catch { /* a picture still in iCloud is skipped */ }
    }
    archive.add({ ...e, origin: e.origin ?? 'import' }); added++;
  }
  return { added };
}

// MARK: Handing off and telling

async function handoff(project: string, opts: { since?: number; agent?: string }) {
  const plan = handoffPlan(project, shareable(), { since: opts.since, about: archive.project(project).about });
  const folder = path.join(docs(), 'Ghast Handoff', safe(project));
  const captures = path.join(folder, 'captures');
  fs.mkdirSync(captures, { recursive: true });
  for (const t of plan.texts) fs.writeFileSync(path.join(folder, t.name), t.contents);
  let copied = 0;
  for (const f of plan.files) {
    const from = archive.mediaPath(f);
    const to = path.join(captures, path.basename(f));
    if (from && !fs.existsSync(to)) { try { fs.copyFileSync(from, to); } catch { continue; } }
    if (from) copied++;
  }
  const prompt = agentPrompt(project, opts.since, folder);
  await writeText(prompt);
  if (opts.agent === 'claude') {
    const q = encodeURIComponent(agentPrompt(project, opts.since));
    shell.openExternal(`claude://code/new?q=${q}&folder=${encodeURIComponent(folder)}`).catch(() => shell.openPath(folder));
  } else if (opts.agent === 'folder') shell.openPath(folder);
  return { folder, files: copied, prompt };
}

async function tell(project: string, lens: LensID, format: 'md' | 'html', since?: number) {
  const s = skeleton(lens, project, shareable(), { since });
  const folder = path.join(docs(), 'Ghast', safe(project), lens);
  const captures = path.join(folder, 'captures');
  fs.mkdirSync(captures, { recursive: true });
  for (const f of filesIn(s)) {
    const from = archive.mediaPath(f);
    const to = path.join(captures, path.basename(f));
    if (from && !fs.existsSync(to)) try { fs.copyFileSync(from, to); } catch { /* skip */ }
  }
  const name = format === 'html' ? 'index.html' : `${safe(project)} ${s.lens.name.toLowerCase()}.md`;
  const file = path.join(folder, name);
  fs.writeFileSync(file, format === 'html' ? renderHTML(s) : renderMarkdown(s, { bare: lens === 'agent' }));
  if (!testing) { if (format === 'html') shell.openPath(file); else shell.showItemInFolder(file); }
  return { file, folder };
}

/** A project's decision log, written where the person can find it: Markdown or one page, the evidence's pictures beside it. Never share is left out. */
function logOut(project: string, format: 'md' | 'html') {
  const p = archive.projects.find(x => x.name === project);
  if (!p) return { error: 'That project is gone.' };
  const log = decisionLog(p, shareable());
  const folder = path.join(docs(), 'Ghast', safe(project), 'Decision log');
  const captures = path.join(folder, 'captures');
  fs.mkdirSync(captures, { recursive: true });
  for (const f of new Set(log.items.flatMap(i => i.evidence.map(e => e.imageFile).filter((x): x is string => !!x)))) {
    const from = archive.mediaPath(f), to = path.join(captures, path.basename(f));
    if (from && !fs.existsSync(to)) try { fs.copyFileSync(from, to); } catch { /* skip */ }
  }
  const media = (f: string) => `captures/${encodeURIComponent(path.basename(f))}`;
  const file = path.join(folder, format === 'html' ? 'index.html' : `${safe(project)} decision log.md`);
  fs.writeFileSync(file, format === 'html' ? logHTML(log, { media }) : logMarkdown(log, { media }));
  if (!testing) { if (format === 'html') shell.openPath(file); else shell.showItemInFolder(file); }
  return { file, folder, items: log.items.length };
}

/**
 * A project's standards (or the whole library's), written where the person can find it: Markdown, or one printable
 * page with its pictures and faces beside it. Only what may leave the computer: nothing struck out, never share left out.
 */
function standardsOut(scope: string | null, format: 'md' | 'html' | 'json' | 'css') {
  const made = shareableStandards({ entries: archive.entries, projects: archive.projects, rooms: archive.themes[ROOMS_KEY]?.groups ?? [], edits: archive.settings.memory }, scope);
  if ('error' in made) return made;
  const folder = path.join(docs(), 'Ghast', safe(scope ?? 'Library'), 'Standards');
  fs.mkdirSync(folder, { recursive: true });
  if (format === 'json' || format === 'css') {
    const file = path.join(folder, `${safe(scope ?? 'My')} tokens.${format}`);
    fs.writeFileSync(file, format === 'json' ? designTokensJSON(made.doc) : designTokensCSS(made.doc));
    if (!testing) shell.showItemInFolder(file);
    return { file, folder, principles: made.doc.principles.length };
  }
  const captures = path.join(folder, 'captures'), fonts = path.join(folder, 'fonts');
  fs.mkdirSync(captures, { recursive: true });
  const by = new Map(made.entries.map(e => [e.id, e]));
  for (const e of made.entries) {
    if (!e.imageFile || !isImageFile(e.imageFile)) continue;
    const from = archive.mediaPath(e.imageFile), to = path.join(captures, path.basename(e.imageFile));
    if (from && !fs.existsSync(to)) try { fs.copyFileSync(from, to); } catch { /* skip */ }
  }
  const media = (id: string) => { const f = by.get(id)?.imageFile; return f && isImageFile(f) ? `captures/${encodeURIComponent(path.basename(f))}` : null; };
  if (format === 'html') {
    // The page's own faces travel with it, so it reads as it does in Ghast wherever it is opened or printed.
    fs.mkdirSync(fonts, { recursive: true });
    for (const f of ['inter-variable.woff2', 'allo-variable.woff2', 'newsreader-variable.woff2', 'newsreader-italic-variable.woff2', 'paper-mono.woff2', 'Inter-OFL.txt', 'Allo-OFL.txt', 'Newsreader-OFL.txt', 'PaperMono-OFL.txt'])
      try { fs.copyFileSync(path.join(dist, 'fonts', f), path.join(fonts, f)); } catch { /* the page falls back to the system's faces */ }
  }
  const file = path.join(folder, format === 'html' ? 'index.html' : `${safe(scope ?? 'My')} standards.md`);
  fs.writeFileSync(file, format === 'html' ? standardsHTML(made.doc, { pic: id => { const m = media(id); return m ? { src: m } : null; }, fonts: 'fonts/' }) : standardsMarkdown(made.doc, { media }));
  if (!testing) { if (format === 'html') shell.openPath(file); else shell.showItemInFolder(file); }
  return { file, folder, principles: made.doc.principles.length };
}

/** A room or project as a folder with one page in it: something to send, host or zip. Nothing is uploaded. */
function publish(title: string, note: string, ids: string[]) {
  const picked = shareable().filter(e => ids.includes(e.id));
  const folder = path.join(docs(), 'Ghast Shared', safe(title));
  const files = path.join(folder, 'files');
  fs.mkdirSync(files, { recursive: true });
  for (const e of picked) {
    const from = e.imageFile ? archive.mediaPath(e.imageFile) : null;
    if (from && e.imageFile) { try { fs.copyFileSync(from, path.join(files, path.basename(e.imageFile))); } catch { /* skip one that can't be read */ } }
  }
  const file = path.join(folder, 'index.html');
  fs.writeFileSync(file, publishPage(title, note, picked, f => `files/${encodeURIComponent(path.basename(f))}`));
  if (!testing) shell.showItemInFolder(file);
  return { file, folder, count: picked.length };
}

/** Where tellings and handoffs are written. */
const docs = () => process.env.GHAST_DOCS || app.getPath('documents');
// A name becomes one folder: no separators, and never "." or "..", which would be this folder or the one above.
const safe = (name: string) => String(name ?? '').replace(/[/:\\?%*|"<>\x00-\x1f]/g, '-').replace(/^\.+$/, '').trim() || 'Project';

/** How an agent reaches the archive itself: a small MCP server, started by the agent's app. */
function mcpConfig() {
  const script = app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked', 'dist', 'mcp.js') : path.join(dist, 'mcp.js');
  const server = { command: process.execPath, args: [script], env: { ELECTRON_RUN_AS_NODE: '1', GHAST_ARCHIVE: archive.root, GHAST_DEMO: path.join(demoDir, 'images') } };
  const c = agentConfigs({ local: server });
  return { json: JSON.stringify({ mcpServers: { ghast: server } }, null, 2), claudeCode: c.claudeCode, cursor: c.cursor, generic: c.generic };
}

/** Every block that may be handed on: to an agent, a handoff, a telling or a shared page. Never one the person marked never share. */
const shareable = () => archive.entries.filter(e => !e.neverShare);

/** Exactly what the agent server on this computer answers get_design_memory with: the same code, the same narrowing. */
function localPreview(project: string | null) {
  const rooms = archive.themes[ROOMS_KEY]?.groups ?? [];
  const a = callMemoryTool('get_design_memory', { project: project ?? '' }, { ...narrow({ entries: archive.entries, projects: archive.projects, rooms }, null), edits: archive.settings.memory, allowed: null });
  return { project: a.project, text: a.text, allowed: archive.settings.agents?.local === true };
}

/** What agents read: on this computer (the agent server writes it down beside the archive), and through the account's tokens. */
async function memoryReads() {
  let local: AgentRead[] = [];
  try { const v = JSON.parse(fs.readFileSync(path.join(archive.root, READS_FILE), 'utf8')); if (Array.isArray(v)) local = v.slice(-200).reverse(); } catch { /* none yet */ }
  let remote: unknown = null, error = '';
  if (online.account) { try { remote = (await online.memory<{ reads: unknown[] }>('GET', '/api/memory/log')).reads; } catch (e) { error = (e as Error).message; } }
  return { local, remote, error };
}

void resources;
