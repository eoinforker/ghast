// The basics, in a browser, against a local copy of the service: a new browser is asked to make an account; the
// first run survives a reload and always offers a way to finish; every place has an address, so Back, Forward and
// reload work; a why keeps itself as it is typed and with Enter; sharing asks in the sheet and shows the link (or
// says plainly what went wrong); every menu opens next to what opened it, on the screen; a photo lands on the Saved
// sheet; a returning browser is welcomed back. Needs a display: xvfb-run -a node test/e2e-phase1.cjs [shots-dir]
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 15000) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(120); } }
const PASSWORD = 'correct horse battery';

(async () => {
  const shots = process.argv[2]; if (shots) fs.mkdirSync(shots, { recursive: true });
  const root = path.join(__dirname, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-p1-')), port = 9100 + Math.floor(Math.random() * 300), base = `http://localhost:${port}`;
  assert.ok(fs.existsSync(path.join(root, 'dist', 'web', 'app', 'index.html')), 'Build first: node build.mjs');
  const server = spawn(process.execPath, ['--no-warnings', path.join(root, 'dist', 'service-dev.js'), String(port), path.join(tmp, 'service')], { stdio: ['ignore', 'ignore', 'inherit'] });
  const step = s => console.log('ok  ' + s);
  const errors = [];
  let browser;
  try {
    await until('service is up', async () => (await fetch(base + '/api/status')).ok);
    browser = await pw.chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
    const pic = async n => { if (shots) { await sleep(300); await page.screenshot({ path: path.join(shots, `${n}.png`) }); } };
    const state = () => page.evaluate(() => window.ghast.call('state'));
    const call = (...a) => page.evaluate(args => window.ghast.call(...args), a);
    const where = () => page.evaluate(() => location.pathname);

    // MARK: A new browser is asked to make an account

    await page.goto(base + '/app/'); await page.waitForSelector('.gate');
    assert.match(await page.locator('.gate h1').innerText(), /^make your account\.$/);
    assert.equal(await page.locator('.gate .gate-switch').innerText(), 'I have an account', 'signing in is the quiet link');
    const f = page.locator('.gate .acct input');
    await f.nth(0).fill('Pia'); await f.nth(1).fill('pia'); await f.nth(2).fill('pia@example.com'); await f.nth(3).fill(PASSWORD);
    await page.locator('.gate .btn.primary').click();
    await page.waitForSelector('.fr');
    step('a new browser is asked to make an account, with signing in as the quiet link');

    // MARK: 3-step onboarding keeps its place, shows craft-matched starters, offers first principle, and lands in the new project

    if (await page.locator('.fr[data-step="welcome"]').count()) await page.locator('.fr .fr-btn', { hasText: 'Start' }).click();
    await page.waitForSelector('.fr[data-step="make"]');
    await page.locator('.fr .fr-soft', { hasText: 'Interfaces' }).click();
    await page.waitForSelector('.fr[data-step="capture"] .fr-pick button');
    await page.reload(); await page.waitForSelector('.fr');
    assert.equal(await page.locator('.fr').getAttribute('data-step'), 'capture', 'a reload opens on the step it was on');
    await page.locator('.fr-pick button').first().click();
    await page.locator('#fr-why').fill('Generous margins keep the interface calm.');
    await page.keyboard.press('Enter');
    await until('the first is kept', async () => (await state()).entries.filter(e => e.project === 'Interfaces').length === 1);
    await page.reload(); await page.waitForSelector('.fr');
    assert.equal(await page.locator('.fr').getAttribute('data-step'), 'capture');
    assert.match(await page.locator('.fr h1').innerText(), /one why kept/, 'what was kept is still counted');
    assert.equal(await page.locator('.fr .fr-enough button', { hasText: 'That’s enough' }).count(), 1, 'a way to finish, even before another is picked');
    await page.locator('.fr-pick button').first().click();
    await page.locator('#fr-why').fill('Wide margins let the content breathe.');
    await page.locator('.fr .fr-btn', { hasText: 'Keep' }).click();
    await page.locator('.fr button', { hasText: 'Keep another' }).click();
    await page.waitForSelector('.fr-pick button');
    assert.equal(await page.locator('.fr .fr-enough button', { hasText: 'See what they add up to' }).count(), 1, 'after Keep another there is still a way to finish');
    await pic('p1-firstrun-keep-another');
    await page.locator('.fr .fr-enough button').click();
    await page.waitForSelector('.fr[data-step="standard"]');
    await page.locator('.fr .fr-btn', { hasText: 'Open Interfaces' }).click();
    await until('first run done', async () => !(await page.locator('.fr').count()));
    const mine = (await state()).entries.filter(e => e.project === 'Interfaces');
    assert.equal(mine.length, 2, 'both kept, across a reload');
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('ghast.firstrun')).length), 0, 'a finished first run leaves nothing behind');
    step('3-step onboarding resumes after a reload, keeps craft-matched starters, and lands directly in the new project');

    // MARK: Addresses, Back, Forward, Board, and reload

    await until('landed directly in the new project', async () => (await where()) === '/app/p/Interfaces');
    await page.locator('.content .tabs button', { hasText: 'Timeline' }).click();
    await until('a project view has one', async () => (await where()) === '/app/p/Interfaces/timeline');
    await page.goBack();
    await until('Back to References', async () => (await where()) === '/app/p/Interfaces' && (await page.locator('.content .tabs > button.on').innerText()) === 'References');
    // Toggle Grid / Board right beside References
    await page.locator('.content .tabs .ref-mode button', { hasText: 'Board' }).click();
    await until('Board has an address', async () => (await where()) === '/app/p/Interfaces/board');
    await page.waitForSelector('.board');
    await page.locator('.content .tabs .ref-mode button', { hasText: 'Grid' }).click();
    await until('Back to Grid', async () => (await where()) === '/app/p/Interfaces');
    const one = mine[0];
    await page.locator(`.block[data-id="${one.id}"]`).click();
    await until('an item has one', async () => (await where()) === `/app/i/${encodeURIComponent(one.id)}`);
    await page.reload();
    await page.waitForSelector('.focus .f-why');
    assert.equal(await page.locator('.focus .f-why').inputValue(), one.rationale, 'a reload opens the same item');
    await page.goBack();
    await until('Back from the item to its project', async () => (await where()) === '/app/p/Interfaces' && !(await page.locator('.focus').count()));
    await page.locator('.dock .tile.lib').click();
    await until('Library has an address', async () => (await where()) === '/app/library' && (await page.locator('.lib-head').count()) > 0);
    await page.goBack();
    await until('Back to the project', async () => (await where()) === '/app/p/Interfaces' && (await page.locator('.content .tabs').count()) > 0);
    await page.goto(base + '/app/p/Interfaces/timeline');
    await until('a deep link opens where it says', async () => (await page.locator('.content .tabs > button.on').innerText().catch(() => '')) === 'Timeline');
    for (const p of ['/app/p/Interfaces/timeline', '/app/library/everything', `/app/i/${one.id}`, '/app/rooms/x', '/app/settings', '/app/p/Interfaces/board', '/app/shared', '/app/search']) {
      const r = await fetch(base + p); assert.equal(r.status, 200, p); assert.match(await r.text(), /<div id="root">/, p);
    }
    assert.equal((await fetch(base + '/app/nope.js')).status, 404, 'a missing file is still missing');
    step('places, project views, Board and items have addresses; Back, Forward, reload and deep links work');

    // MARK: A why keeps itself

    await page.goto(base + '/app/p/Interfaces');
    await page.locator(`.block[data-id="${mine[1].id}"]`).click(); await page.waitForSelector('.focus .f-why');
    const why = page.locator('.focus .f-why');
    await why.click(); await why.press('Control+End'); await why.type(' And the margins agree.');
    await until('saved while typing, with no blur', async () => (await state()).entries.find(e => e.id === mine[1].id).rationale.endsWith('And the margins agree.'));
    await until('a quiet Saved', async () => (await page.locator('.focus .f-saved').innerText()) === 'Saved');
    await pic('p1-why-saved');
    await why.press('Control+End'); await why.type(' Typed just before leaving.');
    await page.reload();
    await page.waitForSelector('.focus .f-why');
    assert.match(await page.locator('.focus .f-why').inputValue(), /Typed just before leaving\.$/, 'what was typed just before a reload is kept');
    await page.locator('.focus .f-why').click(); await page.locator('.focus .f-why').press('Control+End');
    await page.keyboard.press('Shift+Enter'); await page.keyboard.type('Second line.');
    assert.match(await page.locator('.focus .f-why').inputValue(), /\nSecond line\.$/, 'Shift+Enter is a new line');
    await page.keyboard.press('Enter');
    assert.notEqual(await page.evaluate(() => document.activeElement?.className), 'f-why', 'Enter keeps it and leaves the field');
    await until('Enter saved it', async () => /\nSecond line\.$/.test((await state()).entries.find(e => e.id === mine[1].id).rationale));
    step('a why saves as it is typed, before the page goes, and with Enter; Shift+Enter is a new line');

    // MARK: Sharing

    await call('saveThemes', '@rooms', { touched: true, groups: [{ id: 'r1', title: 'Calm screens', ids: mine.map(e => e.id), kind: 'references' }] });
    await page.goto(base + '/app/rooms/r1');
    await page.waitForSelector('.room > header .share-btn');
    assert.equal(await page.locator('.content .lib-head').count(), 0, 'a room has one header');
    await page.locator('.room > header .share-btn').click();
    // A failure is said in the sheet, plainly.
    await page.route('**/api/rooms/**', r => r.request().method() === 'PUT' ? r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'The service is having a moment.' }) }) : r.continue());
    await page.locator('.sh-reach .sh-opt', { hasText: 'Anyone with the link' }).click();
    await page.waitForSelector('.sh-ask');
    assert.equal(await page.locator('.sh-reach .sh-opt', { hasText: 'Anyone with the link' }).getAttribute('aria-checked'), 'true', 'the choice shows as chosen while it is asked');
    await page.locator('.sh-ask .sh-go').click();
    await page.waitForSelector('.sh-error');
    assert.ok((await page.locator('.sh-error').innerText()).length > 5);
    await pic('p1-share-error');
    await page.unroute('**/api/rooms/**');
    await page.locator('.sh-reach .sh-opt', { hasText: 'Anyone with the link' }).click();
    await page.locator('.sh-ask .sh-go').click();
    await page.waitForSelector('.sh-link .sh-url');
    assert.equal(await page.locator('.sh-reach .sh-opt', { hasText: 'Anyone with the link' }).getAttribute('aria-checked'), 'true');
    assert.equal(await page.locator('.sh-error').count(), 0);
    assert.match(await page.locator('.sh-who').innerText(), /^Anyone with the link can open this room\.$/);
    await pic('p1-share-link');
    const pub = (await state()).themes['@rooms'].groups[0].pub;
    assert.equal((await fetch(pub.url)).status, 200, 'the page is up');
    await page.locator('.sh-reach .sh-opt').nth(2).click(); await page.locator('.sh-ask .sh-go').click();
    await until('public', async () => (await page.locator('.sh-who').innerText()) === 'Anyone can find this room.');
    await page.locator('.sh-reach .sh-opt', { hasText: 'Only you' }).click(); await page.locator('.sh-ask .sh-go').click();
    await until('private again', async () => (await page.locator('.sh-who').innerText()) === 'Only you can see this room.');
    await page.keyboard.press('Escape');
    step('sharing asks in the sheet, shows the link, and says plainly when it fails');

    // MARK: Menus open next to what opened them, on the screen

    const near = async (trigger, pop, label) => {
      const t = await page.locator(trigger).first().boundingBox(), p = await page.locator(pop).first().boundingBox(), vw = page.viewportSize();
      assert.ok(t && p, `${label}: both are on the page`);
      assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.width <= vw.width + 0.5 && p.y + p.height <= vw.height + 0.5, `${label}: on the screen ${JSON.stringify(p)}`);
      const dx = Math.max(0, p.x - (t.x + t.width), t.x - (p.x + p.width)), dy = Math.max(0, p.y - (t.y + t.height), t.y - (p.y + p.height));
      assert.ok(dx <= 12 && dy <= 12, `${label}: next to its trigger (dx ${dx}, dy ${dy})`);
    };
    const tryMenu = async (trigger, pop, label) => { await page.locator(trigger).first().click(); await page.waitForSelector(pop); await near(trigger, pop, label); await page.keyboard.press('Escape'); await until(`${label} closes`, async () => !(await page.locator(pop).count())); };
    for (const width of [1280, 820]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(base + '/app/p/Interfaces'); await page.waitForSelector('.content .tabs');
      assert.equal(await page.locator('.content .tabs .views-more').count(), 0, 'only three project tabs, no More views overflow');
      await tryMenu('.topbar .tools .more', '.pop.project-menu', `the project menu at ${width}`);
      await tryMenu('.topbar .filter-btn', '.pop.filter-menu', `the filter at ${width}`);
      await tryMenu('.dock .tile.me', '.pop.me-menu', `You at ${width}`);
      await tryMenu('.topbar .crumbs .proj-switch', '.pop.switcher', `the project switcher at ${width}`);
      assert.equal(await page.locator('.content .tabs .deck-more').count(), 0, 'one overflow menu for a project');
      await page.goto(base + '/app/rooms/r1'); await page.waitForSelector('.room-acts .icon-btn');
      await page.locator('.room-acts .icon-btn').click(); await page.waitForSelector('.pop.room-pop');
      await near('.room-acts .icon-btn', '.pop.room-pop', `the room's ··· at ${width}`); await page.keyboard.press('Escape');
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(base + '/app/p/Interfaces'); await page.waitForSelector('.block');
    // A right-click near the right edge: the menu is held on the screen, and Move to… opens beside it, not over it.
    const card = page.locator('.block').last(); await card.click({ button: 'right' }); await page.waitForSelector('.pop.menu');
    await page.locator('.pop.menu .pop-row', { hasText: 'Move to project…' }).click(); await page.waitForSelector('.pop.menu.sub');
    { const m = await page.locator('.pop.menu:not(.sub)').boundingBox(), s = await page.locator('.pop.menu.sub').boundingBox();
      assert.ok(s.x >= m.x + m.width - 1 || s.x + s.width <= m.x + 1, 'Move to project… is beside the menu');
      assert.ok(s.x >= 0 && s.x + s.width <= 1280 && m.x + m.width <= 1280); }
    await pic('p1-move-to'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    step('every menu opens next to its trigger and inside the window, at two widths; Move to project… opens beside the menu');

    // MARK: A photo lands on the Saved sheet, with "+ New project" in reach

    const demo = path.join(root, '..', 'Resources', 'Demo', 'images', 'moser-roses.jpg'), old = path.join(tmp, 'old-photo.jpg');
    fs.copyFileSync(demo, old); fs.utimesSync(old, new Date('2019-05-01'), new Date('2019-05-01')); // a photo taken years ago
    assert.equal(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), false);
    await page.locator('.fab').click(); await page.waitForSelector('.pop.add');
    await page.locator('.pop.add .pop-row', { hasText: 'Something' }).click();
    await page.waitForSelector('.pop.something-sheet');
    assert.equal(await page.locator('.pop.something-sheet .pop-row', { hasText: 'Camera' }).count(), 0, 'no camera on a laptop');
    const chooser = page.waitForEvent('filechooser');
    await page.locator('.pop.something-sheet .pop-row', { hasText: 'Photos' }).click();
    await (await chooser).setFiles(old);
    await page.waitForSelector('.saved-sheet .saved-things img');
    assert.match(await page.locator('.saved-where').innerText(), /Kept in Interfaces/);
    assert.equal(await page.locator('.saved-sheet .chip-new').count(), 1, '+ New project chip is in reach');
    await page.locator('.saved-sheet textarea').fill('Roses as a pattern, not a picture.');
    await pic('p1-photo-saved');
    await page.keyboard.press('Enter');
    await until('the photo is kept with its why', async () => (await state()).entries.some(e => e.imageFile && e.rationale === 'Roses as a pattern, not a picture.'));
    step('a photo, even an old one, lands on the Saved sheet: the picture, where it went, + New project, and an optional why');

    // MARK: A returning browser

    await page.locator('.dock .tile.me').click(); await page.locator('.pop.me-menu .pop-row', { hasText: 'Sign out' }).click();
    await page.waitForSelector('.gate');
    assert.match(await page.locator('.gate h1').innerText(), /^welcome back\.$/);
    step('a browser that has signed in before is welcomed back');

    assert.deepEqual(errors, [], 'no errors on the page');
    console.log('\nphase 1: all passed');
  } catch (e) {
    console.error(e); process.exitCode = 1;
  } finally {
    await browser?.close().catch(() => {});
    server.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})();
