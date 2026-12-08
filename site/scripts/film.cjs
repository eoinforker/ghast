// Records the hero's film from the real app: a design on screen is captured
// with Ghast's capture mode, the island asks why, one line is typed, and the
// block is there in the project. Every frame is Playwright's own video of a
// Ghast window (or of the page standing in for "the work"); film.py only
// cuts them together.
// It also keeps three stills of the same run at twice the size (the selection
// being drawn, the island with its line, the block where it landed).
// Run from site/, after `node build.mjs` in ghast/:
//   xvfb-run -a -s "-screen 0 2560x1600x24" node scripts/film.cjs <outdir> [dark]
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ghast = path.join(__dirname, '..', '..', 'ghast');
const need = n => require(require.resolve(n, { paths: [ghast, ...module.paths] }));
// Video needs the ffmpeg that ships with an installed Playwright; the app's own playwright-core may not have one.
const { _electron: electron, chromium } = (() => { try { return require('playwright'); } catch { return need('playwright-core'); } })();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await Promise.resolve(fn()).catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(100); } };

const W = 1280, H = 800, X2 = '--force-device-scale-factor=2';
const WHY = 'This is the number that picked our audience.'; // the line the example project carries for this slide
(async () => {
  const out = path.resolve(process.argv[2] || 'film'), night = process.argv[3] === 'dark';
  fs.mkdirSync(out, { recursive: true });
  const scheme = night ? 'dark' : 'light';

  // The work: one of the example project's own slides, open on the screen.
  const slide = path.join(ghast, '..', 'Resources', 'Demo', 'images', 'problem-slide.jpg');
  const work = path.join(out, 'work.html');
  fs.writeFileSync(work, `<!doctype html><meta charset="utf-8"><style>html,body{height:100%;margin:0;background:${night ? '#1d1e23' : '#e9e7e2'};display:grid;place-items:center;overflow:hidden}img{width:64%;display:block}</style><img src="file://${slide}">`);
  const browser = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-work-')), { headless: false, viewport: null, args: ['--app=file://' + work, '--window-position=0,0', `--window-size=${W},${H}`, '--hide-scrollbars', X2] });
  const page = await until('the work', () => browser.pages().find(p => /work\.html/.test(p.url()))); await sleep(900);
  const box = await page.locator('img').boundingBox();
  await page.screenshot({ path: path.join(out, 'work.png') });

  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-film-'));
  const app = await electron.launch({ executablePath: need('electron'), args: ['.', '--no-sandbox', X2], cwd: ghast, colorScheme: scheme,
    env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: home }, recordVideo: { dir: path.join(out, 'raw-' + Date.now()), size: { width: W * 2, height: H * 2 } } });
  const find = re => until('window ' + re, () => app.windows().find(w => !w.isClosed() && re.test(w.url())));
  const win = await until('main window', () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
  await app.evaluate(({ BrowserWindow }, [w, h]) => { const m = BrowserWindow.getAllWindows().find(x => !/#(island|overlay)/.test(x.webContents.getURL())); m.setPosition(0, 0); m.setContentSize(w, h); }, [W, H]);
  await win.emulateMedia({ colorScheme: scheme });
  await win.waitForSelector('.app');
  await win.locator('.onboarding .ob-skip').click();
  await until('onboarding gone', async () => !(await win.locator('.onboarding').count()));
  // Into the example project, with the slide we are about to capture taken out of it so the film adds it.
  await win.locator('.dock .proj').click(); await win.locator('.side-list .side-item', { hasText: 'Umbrella' }).click();
  const st = await win.evaluate(() => window.ghast.call('state'));
  const old = st.entries.filter(e => e.project === 'Umbrella' && /problem-slide/.test(e.imageFile || '')).map(e => e.id);
  if (old.length) await win.evaluate(ids => window.ghast.call('remove', ids), old);
  await win.evaluate(() => window.ghast.call('saveSettings', { currentProject: 'Umbrella' }));
  await win.locator('.content').evaluate(el => el.scrollTo(0, 0)); await win.mouse.move(W / 2, 80); await sleep(600);
  const marks = { W, H, box };
  // The window steps aside, as it does when a capture is asked for.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.hide())); await sleep(500);

  // Capture mode: drag round the slide.
  await app.evaluate(() => { globalThis.__ghast.capture.openOverlay('shot'); });
  const ov = await find(/#overlay/); const ovVideo = ov.video();
  await ov.waitForSelector('.ov-bar'); await ov.emulateMedia({ colorScheme: scheme }); await sleep(900);
  const a = { x: Math.ceil(box.x), y: Math.ceil(box.y) }, b = { x: Math.floor(box.x + box.width), y: Math.floor(box.y + box.height) };
  await ov.mouse.move(a.x - 120, a.y - 60); await sleep(250);
  await ov.mouse.move(a.x, a.y, { steps: 14 }); await sleep(150); await ov.mouse.down();
  for (let i = 1; i <= 36; i++) { const t = i / 36, e = 1 - Math.pow(1 - t, 3); await ov.mouse.move(a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e); await sleep(22); }
  await sleep(250); await ov.screenshot({ path: path.join(out, 'overlay.png') }); await sleep(250); await ov.mouse.up();

  // The island asks why; one line, then return.
  const isl = await find(/#island/); const islVideo = isl.video();
  await isl.emulateMedia({ colorScheme: scheme });
  await isl.waitForSelector('.island.open form input');
  marks.island = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => /#island/.test(w.webContents.getURL())).getBounds());
  await sleep(1100);
  await isl.locator('form input').pressSequentially(WHY, { delay: 58 }); await sleep(900);
  await isl.screenshot({ path: path.join(out, 'island.png'), omitBackground: true });
  await isl.keyboard.press('Enter');
  await until('why saved', async () => (await win.evaluate(() => window.ghast.call('state'))).entries.some(e => e.rationale === 'This is the number that picked our audience.' && !/problem-slide/.test(e.imageFile || '')));
  await sleep(900);

  // And in Ghast, it is a block with its line under it.
  marks.shown = Date.now();
  await app.evaluate(() => globalThis.__ghast.showMain()); await sleep(1400);
  const blk = win.locator('.channel .block').first(); await blk.scrollIntoViewIfNeeded().catch(() => {});
  marks.block = await blk.boundingBox();
  await win.mouse.move(marks.block.x + marks.block.width / 2, marks.block.y + marks.block.height / 2, { steps: 20 }); await sleep(2200);
  await win.screenshot({ path: path.join(out, 'landed.png') });
  marks.closed = Date.now();
  const mainVideo = win.video();
  await app.close(); await browser.close();
  marks.videos = { overlay: await ovVideo.path(), island: await islVideo.path(), main: await mainVideo.path() };
  fs.writeFileSync(path.join(out, 'marks.json'), JSON.stringify(marks, null, 1));
  console.log(JSON.stringify(marks, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
