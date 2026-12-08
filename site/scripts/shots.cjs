// Retakes every still the website uses from the app as it is built now, at
// twice the size, in the day and night themes: the project's views, a room,
// what an agent is handed, the library, and a public room read on the web
// (from the service run on this machine). shots.py then crops and exports.
// Run from site/, after `node build.mjs` in ghast/:
//   xvfb-run -a -s "-screen 0 2720x1720x24" node scripts/shots.cjs <outdir>
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { spawn } = require('node:child_process');
const ghast = path.join(__dirname, '..', '..', 'ghast');
const need = n => require(require.resolve(n, { paths: [ghast, ...module.paths] }));
const { _electron: electron, chromium } = (() => { try { return require('playwright'); } catch { return need('playwright-core'); } })();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await Promise.resolve().then(fn).catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(120); } };

const W = 1360, H = 860;
// A step that the app's layout may have moved on from is reported, not fatal.
const soft = async (what, fn) => { try { await fn(); } catch (e) { console.error('skipped ' + what + ': ' + String(e.message).split('\n')[0]); } };
(async () => {
  const out = path.resolve(process.argv[2] || 'shots'); fs.mkdirSync(out, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-site-')), port = 8900 + Math.floor(Math.random() * 90), base = `http://localhost:${port}`;
  const server = spawn(process.execPath, ['--no-warnings', path.join(ghast, 'dist', 'service-dev.js'), String(port), path.join(tmp, 'service')], { stdio: 'ignore', env: { ...process.env, ADMIN_SECRET: 'shots' } });
  let app;
  try {
    await until('service is up', async () => (await fetch(base + '/api/explore')).ok);
    app = await electron.launch({ executablePath: need('electron'), args: ['.', '--no-sandbox', '--force-device-scale-factor=2'], cwd: ghast, env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: path.join(tmp, 'data'), GHAST_DOCS: path.join(tmp, 'docs'), GHAST_SERVICE: base } });
    const win = await until('main window', () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
    const errors = []; win.on('pageerror', e => errors.push(e.message));
    await app.evaluate(({ BrowserWindow }, [w, h]) => { const m = BrowserWindow.getAllWindows().find(x => !/#(island|overlay)/.test(x.webContents.getURL())); m.setPosition(0, 0); m.setContentSize(w, h); }, [W, H]);
    await win.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [W, H], { timeout: 5000 });
    win.on('dialog', d => d.accept());
    await win.waitForSelector('.app');
    await win.locator('.onboarding .ob-skip').click();
    await until('onboarding gone', async () => !(await win.locator('.onboarding').count()));
    // Each still twice: as the day draws it and as the night does.
    const look = async name => { for (const scheme of ['light', 'dark']) { await win.emulateMedia({ colorScheme: scheme }); await sleep(450); await win.screenshot({ path: path.join(out, `${name}-${scheme}.png`) }); } await win.emulateMedia({ colorScheme: 'light' }); };
    const tab = t => win.locator('.tabs button', { hasText: t }).first().click();
    const rest = () => win.mouse.move(W / 2, 30);

    await win.locator('.dock .proj').click(); await win.locator('.side-list .side-item', { hasText: 'Glasshouse' }).click(); await rest();
    await look('blocks');
    await tab('Evolution'); await rest(); await look('evolution');
    await tab('Themes'); await rest(); await sleep(900); await look('themes');
    await tab('Look back'); await rest(); await look('lookback');
    await tab('Tell'); await rest(); await look('tell');
    await tab('Blocks'); await win.locator('.channel .block:has(img)').nth(2).click(); await win.waitForSelector('.zoomer img'); await rest(); await look('block'); await win.keyboard.press('Escape');

    // A room of blocks from the project, each with its line; then what an agent is handed, and the library.
    const st = await win.evaluate(() => window.ghast.call('state'));
    const ids = ['lautrec-ambassadeurs', 'delany-botanical', 'hokusai-summit', 'kirchner-brucke', 'reed-folly', 'dow-sky-3', 'stencil-mallows', 'beardsley-yellow'].map(n => st.entries.find(e => e.project === 'Glasshouse' && (e.imageFile || '').includes(n))).filter(Boolean).map(e => e.id);
    await win.locator('.dock .lib').click(); await tab('Rooms'); await win.locator('.start .tiles button', { hasText: 'Brand guidelines' }).click();
    await win.evaluate(ids => window.ghast.call('state').then(s => window.ghast.call('saveThemes', '@rooms', { groups: s.themes['@rooms'].groups.map(r => ({ ...r, ids, title: 'Glasshouse references', note: 'What the six posters stand on, each with why.' })), touched: true })), ids);
    await win.waitForSelector('.room .block'); await rest(); await look('room');
    // What an agent is handed (the room's Agents button opens it).
    await soft('context', async () => { await win.locator('.room .btn', { hasText: 'Agents' }).first().click({ timeout: 5000 }); await sleep(700); await look('context'); await win.keyboard.press('Escape'); });
    await tab('Projects'); await rest(); await sleep(600); await look('library');
    // The projects' covers, each drawn from its own pictures: the library scrolled to them.
    await win.mouse.wheel(0, 420); await sleep(700); await rest(); await look('covers'); await win.mouse.wheel(0, -2000);

    await soft('public room', async () => {
    // Sign in to the service on this machine, make the room public, and read it on the web.
    await tab('Rooms'); await win.locator('.chan-card.room-card').first().click(); await win.waitForSelector('.room .block');
    await win.locator('.dock .me').click(); await win.locator('.pop-row', { hasText: /Sign in to (sync|share)/ }).click();
    await win.locator('.sheet .seg button', { hasText: 'Create an account' }).click();
    const field = name => win.locator('.acct label', { hasText: name }).first().locator('input');
    await field('Name').fill('Example designer'); await field('Handle').fill('mira'); await field('Email').fill('mira@example.com'); await field('Password').fill('correct horse battery');
    await win.locator('.acct .btn.primary').click();
    await until('signed in', async () => !(await win.locator('.sheet').count()));
    await rest(); await look('room-private');
    await win.locator('.room .share-btn').click(); await win.locator('.share-pop .btn', { hasText: 'Make public' }).click(); await win.waitForSelector('.pub-line'); await win.keyboard.press('Escape'); await rest(); await look('room-public');
    const b = await chromium.launch();
    for (const scheme of ['light', 'dark']) {
      const p = await b.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2, colorScheme: scheme });
      await p.goto(base + '/mira/glasshouse-references'); await sleep(700); await p.screenshot({ path: path.join(out, `web-room-${scheme}.png`) });
      await p.goto(base + '/mira/nothing-here'); await sleep(400); await p.screenshot({ path: path.join(out, `web-gone-${scheme}.png`) });
      await p.close();
    }
    await b.close();
    });
    console.log(JSON.stringify({ out, errors }));
  } finally { if (app) await app.close().catch(() => {}); server.kill(); }
})().catch(e => { console.error(e); process.exit(1); });
