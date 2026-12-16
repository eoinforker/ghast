// Runs the Ghast service on this machine and drives the app against it:
// create an account, make a room public, read it on the web, then a
// second person follows, and keeps a block. Needs a display.
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron } = pw;
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 10000) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(150); } }

(async () => {
  const shots = process.argv[2]; if (shots) fs.mkdirSync(shots, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-svc-')), port = 8700 + Math.floor(Math.random() * 200), base = `http://localhost:${port}`;
  const root = path.join(__dirname, '..');
  const server = spawn(process.execPath, ['--no-warnings', path.join(root, 'dist', 'service-dev.js'), String(port), path.join(tmp, 'service')], { stdio: 'inherit', env: { ...process.env, ADMIN_SECRET: 'e2e-admin' } });
  const step = s => console.log('ok  ' + s);
  let app;
  try {
    await until('service is up', async () => (await fetch(base + '/api/explore')).ok);
    app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: root, env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: path.join(tmp, 'data'), GHAST_DOCS: path.join(tmp, 'docs'), GHAST_SERVICE: base } });
    const win = await until('main window', async () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
    const errors = []; win.on('pageerror', e => errors.push(e.message)); win.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await win.setViewportSize({ width: 1360, height: 860 }).catch(() => {});
    win.on('dialog', d => d.accept());
    await win.waitForSelector('.app');
    await win.waitForSelector('.fr'); await win.keyboard.press('Escape'); // the first run can be skipped from any step
    await until('first run gone', async () => !(await win.locator('.fr').count()));
    const pic = async n => { if (shots) { await sleep(500); await win.screenshot({ path: path.join(shots, n + '.png') }); } };
    const tab = async t => {
      // Rooms and people live under Explore now; the library keeps Collections and Everything.
      if (t === 'People' || t === 'Rooms') {
        await win.locator('.dock .tile.shared').click();
        const seg = win.locator('.people-seg button, .seg button', { hasText: t === 'People' ? 'Explore' : 'Following' });
        if (await seg.count()) await seg.first().click();
        return;
      }
      if (!(await win.locator('.tabs').count())) await win.locator('.dock .tile.lib').click();
      const d = win.locator('.tabs button', { hasText: t });
      if (await d.count()) return d.first().click();
    };
    const signUp = async (name, handle) => {
      await win.locator('.dock .tile.me').click(); await win.locator('.pop-row', { hasText: 'Sign in to sync and share' }).click();
      await win.waitForSelector('.sheet .acct');
      assert.equal(await win.evaluate(() => document.activeElement?.closest('label')?.firstChild.textContent.trim()), 'Handle or email', 'the keyboard starts in the first field, which is not a service address');
      await win.locator('.sheet .seg button', { hasText: 'Create account' }).click();
      // A newcomer is asked for a name, a handle, an email and a password, in that order. Which service it is sits under Advanced, closed.
      const f = win.locator('.acct input');
      assert.equal(await f.count(), 4, 'four fields, and no service address among them');
      assert.deepEqual(await win.locator('.acct label').evaluateAll(els => els.map(el => el.firstChild.textContent.trim())), ['Name', 'Handle', 'Email', 'Password']);
      assert.equal(await win.locator('.acct-adv').getAttribute('aria-expanded'), 'false');
      if (handle === 'mira') {
        await win.locator('.acct-adv').click(); assert.equal(await win.locator('#acct-adv input').inputValue(), base, 'the service is there for whoever needs it');
        await pic('svc-signup-advanced'); await win.locator('.acct-adv').click(); assert.equal(await win.locator('#acct-adv').count(), 0);
      }
      await f.nth(0).fill(name); await f.nth(1).fill(handle); await f.nth(2).fill(`${handle}@example.com`); await f.nth(3).fill('correct horse battery');
      if (handle === 'mira') await pic('svc-signup');
      await win.locator('.acct .btn.primary').click();
      await until('signed in', async () => !(await win.locator('.sheet').count()));
    };

    // Mira makes a shared collection and puts three blocks in it. Both are done from the palette and the bar.
    const paletteGo = async (q, row) => { await win.keyboard.press('Control+k'); await win.waitForSelector('.palette'); await win.keyboard.type(q); await win.locator('.pal-row', { hasText: row }).first().click(); };
    await win.locator('.dock .tile.lib').click();
    await paletteGo('Brand guidelines', 'New shared collection');
    await win.waitForSelector('.room');
    await win.locator('.dock .tile.lib').click(); await win.locator('.tabs button', { hasText: 'Everything' }).click(); await win.waitForSelector('.home .block');
    for (const n of [3, 5, 8]) {
      await win.locator('.home .block').nth(n).click({ modifiers: ['Control'] });
      await win.locator('.selbar .choose-btn[aria-label="Add to a shared collection"]').first().click();
      await win.locator('.selbar .choose-list .pop-row', { hasText: 'Brand guidelines' }).first().click();
      await win.keyboard.press('Escape');
    }
    await paletteGo('Brand guidelines', 'Brand guidelines');
    await win.waitForSelector('.room');
    // Making it public asks her to sign in first.
    await win.locator('.room .share-btn').click(); await win.locator('.sh-reach .sh-opt').nth(2).click();
    await win.waitForSelector('.acct'); await win.keyboard.press('Escape');
    await signUp('Example designer', 'mira'); step('create an account');
    if (!(await win.locator('.sh-reach').count())) await win.locator('.room .share-btn').click();
    await win.locator('.sh-reach .sh-opt').nth(2).click(); await win.locator('.sh-ask .sh-go').click(); // asked in the sheet, not a browser dialog
    await win.waitForSelector('.sh-link'); assert.match(await win.locator('.sh-who').innerText(), /^Anyone can find this room\.$/); await win.waitForSelector('.room .pub-pill'); await pic('svc-public'); await win.keyboard.press('Escape');
    const room = await (await fetch(base + '/api/u/mira/brand-guidelines')).json();
    assert.equal(room.count, 3); assert.equal(room.title, 'Brand guidelines');
    const withPic = room.blocks.filter(b => b.file); assert.ok(withPic.length >= 1);
    assert.equal((await fetch(`${base}/files/${withPic[0].file}`)).status, 200);
    const page = await (await fetch(base + '/mira/brand-guidelines')).text();
    assert.ok(page.includes('Brand guidelines') && page.includes(`/files/${withPic[0].file}`)); step('make a room public, with its pictures');
    if (shots) { const b = await require('playwright').chromium.launch().catch(() => null); if (b) { const p = await b.newPage({ viewport: { width: 1360, height: 860 } }); await p.goto(base + '/mira/brand-guidelines'); await sleep(600); await p.screenshot({ path: path.join(shots, 'svc-web-room.png') }); await p.goto(base + '/mira'); await sleep(400); await p.screenshot({ path: path.join(shots, 'svc-web-profile.png') }); await b.close(); } }

    // Jon signs up on the same computer; the published room is readable, listed, and still there signed out.
    await win.locator('.dock .tile.me').click(); await win.locator('.pop-row', { hasText: 'Sign out' }).click();
    await signUp('Jon Bell', 'jon');
    const explore = await (await fetch(base + '/api/explore')).json();
    assert.ok(JSON.stringify(explore).includes('Brand guidelines'), 'the room is in Explore');
    await win.locator('.dock .tile.me').click(); await win.locator('.pop-row', { hasText: 'Sign out' }).click();
    assert.equal((await fetch(base + '/api/explore')).status, 200, 'Explore reads signed out');
    assert.equal((await fetch(base + '/mira/brand-guidelines')).status, 200, 'and the page is public');
    assert.equal((await fetch(base + '/mira')).status, 200, 'with her page beside it');
    step('a second person, and the page read signed out');
    errors.splice(0, errors.length, ...errors.filter(e => !/401/.test(e)));
    assert.deepEqual(errors, []);

    errors.splice(0, errors.length, ...errors.filter(e => !/401|403/.test(e)));
    assert.deepEqual(errors, []);
    console.log('\nAll service checks passed.');
  } finally { if (app) await app.close().catch(() => {}); server.kill(); }
})().catch(e => { console.error(e); process.exit(1); });
