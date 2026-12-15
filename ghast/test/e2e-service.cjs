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
      if (t === 'Rooms') return win.locator('.dock .tile.shared').click();
      if (!(await win.locator('.tabs').count())) await win.locator('.dock .tile.lib').click();
      const d = win.locator('.tabs button', { hasText: t });
      if (await d.count()) return d.first().click();
      await win.locator('.tabs .views-more').click();
      await win.locator('.views-menu .pop-row', { hasText: t }).first().click();
    };
    const signUp = async (name, handle) => {
      await win.locator('.dock .tile.me').click(); await win.locator('.pop-row', { hasText: 'Sign in to sync and share' }).click();
      await win.waitForSelector('.sheet .acct');
      assert.equal(await win.evaluate(() => document.activeElement?.closest('label')?.firstChild.textContent.trim()), 'Handle or email', 'the keyboard starts in the first field, which is not a service address');
      await win.locator('.sheet .seg button', { hasText: 'Create an account' }).click();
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

    // Mira makes a room and puts three blocks in it.
    await win.locator('.dock .tile.lib').click(); await tab('Rooms');
    await win.locator('.start .tiles button', { hasText: 'Brand guidelines' }).click();
    await tab('Everything');
    for (const n of [3, 5, 8]) { await win.locator('.home .block').nth(n).click(); await win.locator('.f-connect .btn').first().click(); await win.locator('.pop.connect .pop-row.check', { hasText: 'Brand guidelines' }).click(); await win.keyboard.press('Escape'); await win.keyboard.press('Escape'); }
    await tab('Rooms'); await win.locator('.chan-card.room-card').click();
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

    // Jon signs up on the same computer, finds her room, follows, and keeps a block.
    await win.locator('.dock .tile.me').click(); await win.locator('.pop-row', { hasText: 'Sign out' }).click();
    await signUp('Jon Bell', 'jon');
    await win.locator('.dock .tile.lib').click(); await tab('People');
    await win.locator('.people .chan-card', { hasText: 'Brand guidelines' }).click();
    await until('remote room shows blocks', async () => (await win.locator('.people .block').count()) === 3); await pic('svc-room');
    // A block opens as a page of its own: the picture large, the owner's why marked as theirs, the room it sits in.
    const before = (await win.evaluate(() => window.ghast.call('state'))).entries.length;
    await win.locator('.people .block').first().click();
    await win.waitForSelector('.rblock .rb-side h2');
    assert.equal(await win.locator('.rblock .focus-nav .pos').innerText(), '1 of 3');
    assert.equal(await win.locator('.rblock .rb-side h2').innerText(), room.blocks[0].title);
    if (room.blocks[0].why.trim()) assert.match(await win.locator('.rb-why').innerText(), /in @mira’s words/i);
    assert.match(await win.locator('.rblock .f-conns button').first().innerText(), /Brand guidelines/);
    await pic('svc-block'); step('a block from someone else’s room opens as a page');
    await win.keyboard.press('ArrowRight'); await until('next block in the room', async () => (await win.locator('.rblock .focus-nav .pos').innerText()) === '2 of 3');
    await win.keyboard.press('ArrowLeft'); await until('back to the first', async () => (await win.locator('.rblock .focus-nav .pos').innerText()) === '1 of 3');
    await win.locator('.rb-keep .pop-row', { hasText: 'Brand guidelines' }).click(); await pic('svc-keep');
    const state = await until('block kept', async () => { const s = await win.evaluate(() => window.ghast.call('state')); return s.entries.length === before + 1 ? s : null; });
    const kept = state.entries.find(e => e.via);
    assert.equal(kept.via.handle, 'mira'); assert.equal(kept.sourceApp, '@mira');
    assert.ok(state.themes['@rooms'].groups[0].ids.includes(kept.id));
    assert.equal(state.settings.service, undefined, 'the token never reaches the window'); step('keep someone else’s block, with where it came from');
    await win.keyboard.press('Escape'); await until('back in the room', async () => (await win.locator('.people .blocks .block').count()) === 3);
    // Something wrong with a room is told to whoever runs the service, from the room itself.
    await win.locator('.room-head .room-report').click(); await win.waitForSelector('.report-why');
    assert.ok(await win.locator('.acct .btn.primary').isDisabled(), 'nothing is sent without a reason');
    await win.locator('.report-why button', { hasText: 'Spam' }).click(); await win.locator('.acct textarea').fill('Only a test.'); await pic('svc-report');
    await win.locator('.acct .btn.primary').click(); await until('report sent', async () => !(await win.locator('.sheet').count()));
    { const r = await (await fetch(base + '/api/admin/reports', { headers: { authorization: 'Bearer e2e-admin' } })).json();
      assert.equal(r.reports.length, 1); assert.equal(r.reports[0].reason, 'spam'); assert.equal(r.reports[0].path, '/mira/brand-guidelines'); assert.equal(r.reports[0].reporter, 'jon'); }
    step('report a room');
    // The same from the menu, without opening it.
    await win.locator('.people .block').nth(1).click({ button: 'right' }); await win.locator('.pop.menu .pop-row', { hasText: 'Keep in' }).click();
    await until('a second block kept', async () => (await win.evaluate(() => window.ghast.call('state'))).entries.length === before + 2);
    await win.locator('.room-head .link').first().click(); await pic('svc-person');
    await win.locator('.room-head .btn', { hasText: 'Follow' }).click();
    await until('following', async () => (await win.locator('.room-head .btn', { hasText: /^Following$/ }).count()) === 1); // nobody but mira is told how many follow her
    await win.locator('.room-head .link').first().click(); await win.locator('.people-seg button', { hasText: 'Following' }).click();
    await win.waitForSelector('.people .chan-card'); await pic('svc-following'); step('follow, and see it in Following');

    // Jon makes the room he kept things in public, so Mira's block shows where it was connected.
    await tab('Rooms'); await win.locator('.chan-card.room-card').click();
    // (On this one computer it is the room Mira published, so the button offers to update it; it goes up under his name.)
    await win.locator('.room .share-btn').click(); await win.locator('.sh-link .sh-update').click();
    await until('jon’s room is public', async () => (await fetch(base + '/api/u/jon/brand-guidelines')).ok); await win.keyboard.press('Escape');
    const view = await (await fetch(`${base}/api/u/mira/brand-guidelines/${encodeURIComponent(room.blocks[0].id)}`)).json();
    assert.equal(view.rooms.length, 1); assert.equal(view.rooms[0].handle, 'jon');

    // Signed out: Explore still works and says so; Following asks for an account and nothing else does.
    await win.locator('.dock .tile.me').click(); await win.locator('.pop-row', { hasText: 'Sign out' }).click();
    await tab('People'); await win.waitForSelector('.people .chan-card');
    assert.match(await win.locator('.people-state').innerText(), /without an account/);
    await pic('svc-signed-out');
    await win.locator('.people-seg button', { hasText: 'Following' }).click();
    await win.waitForSelector('.empty'); assert.match(await win.locator('.empty').innerText(), /Sign in to follow people/); step('signed out: looking still works, following asks for an account');

    // Mira comes back, sees who follows her, and changes what her page says.
    await win.locator('.dock .tile.me').click(); await win.locator('.pop-row', { hasText: 'Sign in to sync and share' }).click();
    // A forgotten password is only offered where it can work: this service has no way to send email, and the sheet says so.
    await win.locator('.acct-forgot').click(); await win.waitForSelector('.sheet[aria-label="Forgotten password"]');
    assert.match(await win.locator('.sheet .set-note').innerText(), /no way to send email/); await pic('svc-forgot');
    await win.locator('.sheet .btn', { hasText: 'Back to signing in' }).click(); await win.waitForSelector('.acct-forgot'); step('a forgotten password, on a service that can’t send email');
    { const f = win.locator('.acct input'); await f.nth(0).fill('mira'); await f.nth(1).fill('correct horse battery'); await win.locator('.acct .btn.primary').click(); await until('signed in again', async () => !(await win.locator('.sheet').count())); }
    await win.locator('.people-bar button.people-state').click();
    // Who follows her is under its own tab on her page, for her alone; the page itself carries no count of them.
    await win.waitForSelector('.pf-facts'); assert.ok(!/follower/i.test(await win.locator('.pf-head').innerText() + await win.locator('.pf-facts').innerText()));
    await win.locator('.pf-tabs button', { hasText: 'Followers' }).click();
    await win.waitForSelector('.fans .chip'); assert.match(await win.locator('.fans').innerText(), /Jon Bell/);
    await win.locator('.pf-tabs button', { hasText: 'Rooms' }).click();
    await win.locator('.room-head .btn', { hasText: 'Edit profile' }).click();
    await win.locator('.me-edit input').first().fill('Mira O.'); await win.locator('.me-edit textarea').fill('Type, mostly. Lowercase, always.'); await pic('svc-edit-profile');
    await win.locator('.me-edit .btn.primary').click();
    await until('profile saved', async () => { const p = await (await fetch(base + '/api/u/mira')).json(); return p.name === 'Mira O.' && p.bio === 'Type, mostly. Lowercase, always.'; });
    await until('the page shows it', async () => /Mira O\./.test(await win.locator('.room-head h2').innerText()));
    assert.equal((await win.evaluate(() => window.ghast.call('state'))).account.name, 'Mira O.'); await pic('svc-me'); step('edit your own profile, and see who follows you');
    // Her block, opened: it says where it was connected.
    await win.locator('.people .chan-card', { hasText: 'Brand guidelines' }).click(); await win.locator('.people .block').first().click();
    await win.waitForSelector('.rb-mine'); await until('connections listed', async () => (await win.locator('.rblock .f-conns button').count()) === 2);
    assert.match(await win.locator('.rblock .f-conns').innerText(), /@jon/); await pic('svc-block-connected'); step('a block says where it was connected');

    // An address that is no address is said in words, not in the parser's.
    assert.match((await win.evaluate(() => window.ghast.call('signIn', 'http://[::1', 'mira', 'correct horse battery'))).error, /doesn’t read as a service address/);
    assert.equal((await win.evaluate(() => window.ghast.call('state'))).account?.handle, 'mira', 'and a failed try at another address does not end this session');

    // Closing a public room takes its page down with it: nothing is left up that the app has no way to take down.
    await win.keyboard.press('Escape'); await tab('Rooms'); if (!(await win.locator('.room').count())) await win.locator('.chan-card.room-card').first().click();
    await win.waitForSelector('.room .pub-pill'); assert.equal((await fetch(base + '/api/u/mira/brand-guidelines')).status, 200);
    await win.locator('.room .room-acts [aria-label="More for this room"]').click(); await win.locator('.room .btn.danger', { hasText: 'Close room' }).click();
    await until('the room is closed here', async () => !((await win.evaluate(() => window.ghast.call('state'))).themes['@rooms']?.groups ?? []).length);
    assert.ok(!(await fetch(base + '/api/u/mira/brand-guidelines')).ok, 'and its public page is gone'); step('closing a public room takes its page down');

    // The session ends somewhere else: the page says so, once, and offers the way back in.
    await fetch(base + '/api/logout/all', { method: 'POST', headers: { authorization: 'Bearer ' + (await (await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'mira', password: 'correct horse battery' }) })).json()).token, 'content-type': 'application/json' }, body: '{}' });
    await tab('People'); await win.locator('.people-seg button', { hasText: 'Following' }).click();
    await until('says signed out', async () => /Signed out/.test(await win.locator('.empty').innerText()));
    assert.equal((await win.evaluate(() => window.ghast.call('state'))).account, null); await pic('svc-session-over'); step('a session ended elsewhere is said plainly');
    errors.splice(0, errors.length, ...errors.filter(e => !/401/.test(e)));
    assert.deepEqual(errors, []);

    // A password is not sent in the open to anywhere but this computer.
    assert.match((await win.evaluate(() => window.ghast.call('signIn', 'http://ghast.example.com', 'jon', 'correct horse battery'))).error, /in the open/);
    // A window can't hand main another service or session, and is never shown a key it saved.
    await win.evaluate(() => window.ghast.call('saveSettings', { service: { url: 'https://elsewhere.example', handle: 'x', token: 'x' }, ai: { provider: 'anthropic', key: 'sk-secret' } }));
    { const st = await win.evaluate(() => window.ghast.call('state')); assert.equal(st.serviceURL, base); assert.equal(st.account, null); assert.ok(st.settings.ai.key && st.settings.ai.key !== 'sk-secret', 'a key is held, not shown'); }
    await win.evaluate(s => window.ghast.call('saveSettings', { ai: { provider: 'anthropic', key: s } }), (await win.evaluate(() => window.ghast.call('state'))).settings.ai.key);
    assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'data', 'Archive', 'settings.json'), 'utf8')).ai.key, 'sk-secret', 'and sending the placeholder back leaves the key as it was');
    await win.evaluate(() => window.ghast.call('saveSettings', { ai: { provider: 'none', key: '' } }));
    assert.equal(await win.evaluate(() => window.ghast.call('openPath', '/')), undefined, 'only Ghast’s own folders are opened'); step('what a window may not ask for');

    // Jon looks after his account from Settings: the address, the password, and in the end deleting it.
    await win.locator('.dock .tile.me').click(); await win.locator('.pop-row', { hasText: /Sign in/ }).click();
    { const f = win.locator('.acct input'); await f.nth(0).fill('jon'); await f.nth(1).fill('correct horse battery'); await win.locator('.acct .btn.primary').click(); await until('jon signed in', async () => !(await win.locator('.sheet').count())); }
    await win.keyboard.press('Control+,'); await win.waitForSelector('.settings'); await win.locator('.set-nav button', { hasText: 'General' }).click();
    // Account upkeep now sits under General, beside the profile and theme.
    const acct = win.locator('#set-general');
    await until('his address is shown', async () => /jon@example\.com/.test(await acct.innerText()));
    assert.match(await acct.innerText(), /doesn’t send email/); assert.equal(await acct.locator('.btn', { hasText: 'Send the link again' }).count(), 0); await sleep(500); await pic('svc-account');
    await acct.locator('.btn', { hasText: 'Change…' }).click(); await win.waitForSelector('.sheet[aria-label="Change password"]');
    { const f = win.locator('.sheet .acct input'); await f.nth(0).fill('not the password'); await f.nth(1).fill('staple battery horse'); await win.locator('.sheet .btn.primary').click();
      await until('a wrong current password is said', async () => /isn’t your current password/.test(await win.locator('.acct-error').innerText()));
      await f.nth(0).fill('correct horse battery'); await pic('svc-password'); await win.locator('.sheet .btn.primary').click(); await until('password changed', async () => !(await win.locator('.sheet').count())); }
    const login = pass => fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'jon', password: pass }) });
    assert.equal((await login('correct horse battery')).status, 401); assert.equal((await login('staple battery horse')).status, 200);
    assert.equal((await win.evaluate(() => window.ghast.call('myAccount'))).email, 'jon@example.com', 'and this computer is still signed in'); step('change a password from Settings');
    assert.equal((await fetch(base + '/api/u/jon')).status, 200);
    await acct.locator('.btn.danger', { hasText: 'Delete…' }).click(); await win.waitForSelector('.sheet[aria-label="Delete account"]');
    assert.ok(await win.locator('.sheet .btn.danger').isDisabled(), 'not until the handle is typed');
    await win.locator('.sheet .acct input').fill('jon'); await pic('svc-delete'); await win.locator('.sheet .btn.danger').click();
    await until('account deleted', async () => (await win.evaluate(() => window.ghast.call('state'))).account === null);
    assert.equal((await fetch(base + '/api/u/jon')).status, 404); assert.equal((await login('staple battery horse')).status, 401);
    await until('settings says not signed in', async () => /Sign in or create account/.test(await acct.innerText())); step('delete an account; what is on the computer stays');
    await win.keyboard.press('Escape');
    errors.splice(0, errors.length, ...errors.filter(e => !/401|403/.test(e)));
    assert.deepEqual(errors, []);
    console.log('\nAll service checks passed.');
  } finally { if (app) await app.close().catch(() => {}); server.kill(); }
})().catch(e => { console.error(e); process.exit(1); });
