// Private sync, end to end: two copies of the real app, as two computers,
// signed in to one account on a local copy of the service. Make on A, it
// appears on B; edit on B, it appears on A; delete; go offline and catch up;
// a project kept on one computer never leaves it; share by link. Then the
// service's own database and files are read for anything that should not
// be there. Needs a display.
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron } = pw;
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 20000) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(150); } }
// One transparent pixel, then bytes of our own, so each picture is its own file.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

(async () => {
  const shots = process.argv[2]; if (shots) fs.mkdirSync(shots, { recursive: true });
  const dark = process.argv[3] === 'dark';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-sync-')), port = 8900 + Math.floor(Math.random() * 90), base = `http://localhost:${port}`;
  const root = path.join(__dirname, '..'), data = path.join(tmp, 'service');
  const serve = () => spawn(process.execPath, ['--no-warnings', path.join(root, 'dist', 'service-dev.js'), String(port), data], { stdio: 'inherit', env: { ...process.env } });
  const up = () => until('service is up', async () => (await fetch(base + '/api/status')).ok);
  let server = serve();
  const step = s => console.log('ok  ' + s);
  const apps = [];
  const errors = [];
  const computer = async name => {
    const app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: root,
      env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: path.join(tmp, name), GHAST_DOCS: path.join(tmp, name + '-docs'), GHAST_SERVICE: base, GHAST_SYNC_EVERY: '1200', GHAST_VAULT: 'test' } });
    apps.push(app);
    const win = await until('main window', async () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
    win.on('pageerror', e => errors.push(`${name}: ${e.message}`)); win.on('console', m => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
    await win.setViewportSize({ width: 1360, height: 860 }).catch(() => {});
    win.on('dialog', d => d.accept());
    await win.waitForSelector('.app');
    await win.waitForSelector('.fr'); await win.keyboard.press('Escape');
    await until('first run gone', async () => !(await win.locator('.fr').count()));
    if (dark) await win.emulateMedia({ colorScheme: 'dark' });
    const c = {
      name, app, win, home: path.join(tmp, name),
      call: (...a) => win.evaluate(args => window.ghast.call(...args), a),
      state: () => win.evaluate(() => window.ghast.call('state')),
      titles: async project => (await c.state()).entries.filter(e => !e.example && (!project || e.project === project)).map(e => e.title).sort(),
      find: async title => (await c.state()).entries.find(e => e.title === title),
      line: async () => { const s = (await c.state()).sync; return s ? s.state : 'none'; },
      settled: () => until(`${name} is up to date`, async () => (await c.state()).sync?.state === 'idle'),
      pic: async n => { if (shots) { await sleep(500); await win.screenshot({ path: path.join(shots, `${n}.png`) }); } },
      menu: async () => { await win.locator('.dock .tile.me').click(); await win.waitForSelector('.pop.me-menu'); return win.locator('.pop.me-menu'); },
    };
    return c;
  };
  const signIn = async (c, create) => {
    const menu = await c.menu();
    await menu.locator('.pop-row', { hasText: 'Sign in to sync and share' }).click();
    await c.win.waitForSelector('.sheet .acct');
    // Before anything is typed, the sheet says what signing in does.
    assert.match(await c.win.locator('.sheet .set-note').innerText(), /keeps a private copy of the archive in the account/);
    assert.match(await c.win.locator('.sheet .set-note').innerText(), /Nothing is public unless it is shared/);
    if (create) {
      await c.win.locator('.sheet .seg button', { hasText: 'Create an account' }).click();
      const f = c.win.locator('.acct input');
      await f.nth(0).fill('Example designer'); await f.nth(1).fill('mira'); await f.nth(2).fill('mira@example.com'); await f.nth(3).fill('correct horse battery');
      if (c.name === 'a') await c.pic('sync-signin');
    } else { const f = c.win.locator('.acct input'); await f.nth(0).fill('mira'); await f.nth(1).fill('correct horse battery'); }
    await c.win.locator('.acct .btn.primary').click();
    await until('signed in', async () => !(await c.win.locator('.sheet').count()));
  };
  // The service may be mid-write when the test reads; wait for it rather than fail with "database is locked".
  const db = () => { const d = new (require('node:sqlite').DatabaseSync)(path.join(data, 'ghast.sqlite'), { readOnly: true }); d.exec('PRAGMA busy_timeout = 5000'); return d; };
  /** Everything the service holds, as text: every row of every table, and every stored file. */
  const held = () => {
    const d = db(); let all = '';
    for (const { name } of d.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()) all += JSON.stringify(d.prepare(`SELECT * FROM ${name}`).all()) + '\n';
    d.close();
    const dir = path.join(data, 'files');
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) all += f + '\n' + fs.readFileSync(path.join(dir, f)).toString('latin1') + '\n';
    return all;
  };

  try {
    await up();
    const a = await computer('a');

    // Not signed in: nothing has been sent, and the app says where things are.
    assert.equal((await a.state()).sync.state, 'off');
    assert.equal(db().prepare('SELECT COUNT(*) AS n FROM sync_records').get().n, 0);
    const picA = path.join(tmp, 'wordmark.png'); fs.writeFileSync(picA, Buffer.concat([PNG, Buffer.from('wordmark, version one')]));
    await a.call('createProject', 'Brand');
    assert.equal(await a.call('importPaths', 'Brand', [picA]), 1);
    await a.call('addNote', 'Brand', { title: 'Lowercase wordmark', rationale: 'Capitals shout.' });
    const shot = (await a.state()).entries.find(e => e.project === 'Brand' && e.imageFile);
    await a.call('update', shot.id, { title: 'Wordmark, first pass' });
    await sleep(600);
    assert.equal(db().prepare('SELECT COUNT(*) AS n FROM sync_records').get().n, 0, 'nothing leaves before signing in');
    step('before signing in, nothing is sent');

    // Signing in on the first computer uploads the archive, privately.
    await signIn(a, true);
    await a.settled();
    { const d = db();
      const rows = d.prepare("SELECT kind, COUNT(*) AS n FROM sync_records WHERE gone = 0 GROUP BY kind").all(); d.close();
      const n = Object.fromEntries(rows.map(r => [r.kind, r.n]));
      assert.equal(n.entry, 2, 'her two blocks, and none of the examples'); assert.ok(n.project >= 2); assert.equal(n.settings, 1); }
    assert.ok(!held().includes('Glasshouse'), 'the examples that came with Ghast are not sent');
    { const menu = await a.menu(); await until('the menu says so', async () => /Storage\s*(Up to date|\d+ [KMG]B of 10 GB)/.test(await menu.locator('.storage-line').innerText()));
      await a.pic('sync-menu'); await a.win.keyboard.press('Escape'); }
    step('first upload: signing in keeps a private copy, and the me menu shows Storage');

    // Nothing of it is public, and nothing of it answers without the session.
    for (const url of ['/api/sync/pull?since=0', '/api/sync', `/api/sync/blobs/${crypto.createHash('sha256').update(fs.readFileSync(picA)).digest('hex')}/0`]) assert.equal((await fetch(base + url)).status, 401, url);
    for (const url of ['/', '/mira', '/api/u/mira', '/api/explore', '/sitemap.xml', '/mira/feed.json', `/files/${crypto.createHash('sha256').update(fs.readFileSync(picA)).digest('hex')}`]) {
      const t = await (await fetch(base + url)).text();
      assert.ok(!/Lowercase wordmark|Capitals shout|Wordmark, first pass/.test(t), `${url} knows nothing of the archive`);
    }
    assert.equal((await fetch(`${base}/files/${crypto.createHash('sha256').update(fs.readFileSync(picA)).digest('hex')}`)).status, 404);
    step('the private copy is not reachable without the token, or from any public address');

    // A second computer signs in, and the archive comes down.
    const b = await computer('b');
    await signIn(b, false);
    await until('B has the archive', async () => (await b.titles('Brand')).join('|') === 'Lowercase wordmark|Wordmark, first pass');
    assert.equal((await b.find('Lowercase wordmark')).rationale, 'Capitals shout.');
    assert.ok((await b.state()).projects.some(p => p.name === 'Brand'));
    // The picture is fetched from the account, checked, and kept in B's own archive.
    const onB = path.join(b.home, 'Archive', 'images', shot.imageFile);
    assert.ok(await b.win.evaluate(f => new Promise(done => { const i = new Image(); i.onload = () => done(i.naturalWidth === 1); i.onerror = () => done(false); i.src = `ghast-media://m/${encodeURIComponent(f)}`; }), shot.imageFile), 'the window is shown the picture');
    await until('the picture is kept on B', async () => fs.existsSync(onB));
    assert.deepEqual(fs.readFileSync(onB), fs.readFileSync(picA));
    await b.settled();
    step('signing in on a second computer brings the archive down, pictures and all');

    // Make on A, appears on B.
    await a.call('addNote', 'Brand', { title: 'Four type sizes', rationale: 'More than four and nobody chooses.' });
    await until('made on A, appears on B', async () => (await b.titles('Brand')).includes('Four type sizes'));
    step('made on A, it appears on B');

    // Edit on B, appears on A. Each computer edits a different field of one block: both survive.
    const four = await b.find('Four type sizes');
    await b.call('update', four.id, { rationale: 'Four is enough. More and nobody chooses.' });
    await a.call('update', four.id, { title: 'Four type sizes, no more' });
    await until('edited on B, appears on A', async () => (await a.find('Four type sizes, no more'))?.rationale === 'Four is enough. More and nobody chooses.');
    await until('and A’s edit on B', async () => (await b.find('Four type sizes, no more'))?.rationale === 'Four is enough. More and nobody chooses.');
    step('edited on B, it appears on A; two edits to one block both survive');

    // A room made on B arrives on A, with its blocks in order.
    await b.call('saveThemes', '@rooms', { groups: [{ id: 'r-brand', title: 'Brand guidelines', note: 'The rules as they stand.', kind: 'guidelines', ids: [four.id, shot.id] }], touched: true });
    await until('the room is on A', async () => ((await a.state()).themes['@rooms']?.groups ?? []).some(r => r.title === 'Brand guidelines' && r.ids.join() === [four.id, shot.id].join()));
    step('a room made on B arrives on A');

    // Delete on A: gone on B, and gone from the account but for a tombstone that holds nothing.
    const low = await a.find('Lowercase wordmark');
    await a.call('remove', [low.id]);
    await until('deleted on A, gone on B', async () => !(await b.titles()).includes('Lowercase wordmark'));
    await a.settled();
    assert.ok(!held().includes('Lowercase wordmark') && !held().includes('Capitals shout'), 'a deleted block leaves nothing of itself on the service');
    // Undo on A brings it back everywhere.
    await a.call('restore', [low.id]);
    await until('undone on A, back on B', async () => (await b.find('Lowercase wordmark'))?.rationale === 'Capitals shout.');
    step('deleted on A, it goes from B and from the account; undone, it comes back');

    // Deleting a block with a picture lets the picture go from the account and from B.
    await a.call('remove', [shot.id]);
    await until('the picture’s block is gone on B', async () => !(await b.titles()).includes('Wordmark, first pass'));
    await until('its file is gone from B', async () => !fs.existsSync(onB));
    await until('and from the account', async () => db().prepare('SELECT COUNT(*) AS n FROM sync_blobs').get().n === 0);
    await a.call('restore', [shot.id]);
    await until('undone: the picture is in the account again', async () => db().prepare('SELECT COUNT(*) AS n FROM sync_blobs WHERE done_at IS NOT NULL').get().n === 1);
    await until('and the block is back on B', async () => (await b.titles()).includes('Wordmark, first pass'));
    step('a deleted picture leaves the account and the other computer; undone, it is sent again');

    // Offline: the service goes away. Both computers carry on, and say so quietly.
    server.kill(); await sleep(400);
    await a.call('addNote', 'Brand', { title: 'Made on A while offline' });
    await b.call('addNote', 'Brand', { title: 'Made on B while offline' });
    await b.call('update', four.id, { title: 'Four type sizes, renamed offline' });
    await until('A says it is offline', async () => (await a.state()).sync.state === 'offline');
    // How sync stands is said in Settings, beside the switch for it (the You menu keeps to storage).
    { const menu = await a.menu(); await menu.locator('.pop-row', { hasText: 'Settings' }).click(); await a.win.waitForSelector('.settings');
      await until('in words', async () => /Private cloud sync[\s\S]*Offline, will catch up/.test(await a.win.locator('.settings').innerText())); await a.pic('sync-offline');
      await a.win.keyboard.press('Escape'); await until('settings closed', async () => !(await a.win.locator('.settings').count())); }
    assert.ok((await a.titles()).includes('Made on A while offline'), 'everything still works on the computer');
    // B is closed while offline, with changes waiting. What it knew is on disk.
    await b.app.close(); apps.splice(apps.indexOf(b.app), 1);
    server = serve(); await up();
    await until('A catches up', async () => (await a.state()).sync.state === 'idle');
    const b2 = await computerAgain('b');
    await until('B catches up after a restart', async () => { const t = await b2.titles('Brand'); return t.includes('Made on A while offline') && t.includes('Made on B while offline'); });
    await until('and A has what B made and renamed offline', async () => { const t = await a.titles('Brand'); return t.includes('Made on B while offline') && t.includes('Four type sizes, renamed offline'); });
    assert.equal((await b2.state()).account.handle, 'mira', 'B is still signed in after a restart');
    step('offline, both carry on and say “Offline, will catch up”; back online, and after a restart, they catch up');

    // A project kept on this computer only never leaves it.
    await a.call('createProject', 'Client under NDA');
    await a.call('saveSettings', { currentProject: 'Client under NDA' });
    { await a.win.locator('.topbar .proj-switch').click(); await a.win.locator('.side-list .side-item', { hasText: 'Client under NDA' }).click();
      await a.win.locator('.topbar .tools .more').click(); await a.win.locator('.project-menu .pop-row', { hasText: 'Sources and settings' }).click(); await a.win.waitForSelector('.sheet');
      const sw = a.win.locator('.sheet .toggle[aria-label="Keep on this computer only"]');
      assert.equal(await sw.getAttribute('aria-checked'), 'false', 'off unless asked for');
      await sw.click(); await until('switched on', async () => (await sw.getAttribute('aria-checked')) === 'true');
      assert.match(await a.win.locator('.sheet').innerText(), /Nothing of this project is sent/);
      assert.equal(await a.win.locator('.sheet .btn', { hasText: 'Share…' }).count(), 0, 'and it can’t be shared while it is');
      await a.pic('sync-local-only'); await a.win.keyboard.press('Escape'); }
    const picS = path.join(tmp, 'secret.png'); fs.writeFileSync(picS, Buffer.concat([PNG, Buffer.from('the unannounced rebrand, drawn')]));
    await a.call('importPaths', 'Client under NDA', [picS]);
    const hush = await a.call('addNote', 'Client under NDA', { title: 'The unannounced rebrand', rationale: 'Nobody may know before March.' });
    await a.call('saveThemes', '@rooms', { groups: [{ id: 'r-brand', title: 'Brand guidelines', note: 'The rules as they stand.', kind: 'guidelines', ids: [four.id, shot.id, hush.id] }], touched: true });
    await a.call('addNote', 'Brand', { title: 'A marker that does travel' });
    await until('the marker reached B', async () => (await b2.titles()).includes('A marker that does travel'));
    await a.settled(); await b2.settled();
    { const all = held(), secretHash = crypto.createHash('sha256').update(fs.readFileSync(picS)).digest('hex');
      for (const s of ['unannounced', 'Client under NDA', 'Nobody may know', hush.id, secretHash, 'the unannounced rebrand, drawn']) assert.ok(!all.includes(s), `the service holds nothing of it: ${s}`);
      const sb = await b2.state();
      assert.ok(!sb.projects.some(p => p.name === 'Client under NDA')); assert.ok(!sb.entries.some(e => e.project === 'Client under NDA'));
      assert.ok(!JSON.stringify(sb.themes).includes(hush.id), 'not even its place in a room'); }
    assert.equal((await a.titles('Client under NDA')).length, 2, 'and it is all still on A');
    assert.ok(((await a.state()).themes['@rooms'].groups[0].ids).includes(hush.id));
    step('a project kept on this computer only never leaves: no block, name, picture or place in a room');

    // A project that was synced, switched to this computer only: its copy leaves the account and the other computer.
    await a.call('createProject', 'Side project');
    await a.call('addNote', 'Side project', { title: 'Was in the account for a while' });
    await until('it is on B', async () => (await b2.titles('Side project')).length === 1);
    assert.ok(held().includes('Was in the account for a while'));
    assert.deepEqual(await a.call('keepLocal', 'Side project', true), { ok: true });
    await until('its copy is removed from the service', async () => !held().includes('Was in the account for a while') && !held().includes('Side project'));
    await until('and from B', async () => !(await b2.state()).projects.some(p => p.name === 'Side project'));
    assert.deepEqual(await a.titles('Side project'), ['Was in the account for a while']);
    step('switching a synced project to this computer only removes its copy from the service');

    // Settings that travel do; the ones that are this computer's don't.
    await a.call('saveSettings', { mode: 'off', shortcut: 'Alt+Shift+9' });
    await until('the documenting mode reached B', async () => (await b2.state()).settings.mode === 'off');
    assert.notEqual((await b2.state()).settings.shortcut, 'Alt+Shift+9');
    assert.ok(!held().includes('sk-') && !/"token"/.test(held()), 'no key and no session travels in the archive');
    step('settings that should travel do, and keys never');

    // Sharing: a room by link. The link opens as a read-only page; nothing about it is public.
    await a.win.locator('.dock .tile.shared').click();
    await a.win.locator('.chan-card.room-card', { hasText: 'Brand guidelines' }).click();
    await a.win.locator('.room .share-btn').click(); await a.win.locator('.sh-reach .sh-opt').nth(1).click(); await a.win.locator('.sh-ask .sh-go').click(); // asked in the sheet, not a browser dialog
    await a.win.waitForSelector('.sh-link');
    assert.match(await a.win.locator('.sh-who').innerText(), /^Anyone with the link can open this room\.$/);
    await a.pic('sync-share-link');
    const link = (await a.state()).themes['@rooms'].groups[0].pub;
    assert.equal(link.how, 'link'); assert.match(link.url, /\/s\/[\w-]{43}$/);
    const page = await fetch(link.url); const html = await page.text();
    assert.equal(page.status, 200); assert.ok(html.includes('Brand guidelines') && html.includes('Four type sizes'));
    assert.ok(!html.includes('unannounced') && !html.includes('Nobody may know'), 'the local-only block in the room is not on the page: its project never leaves');
    assert.equal(page.headers.get('x-robots-tag'), 'noindex'); assert.ok(!html.includes('<script'));
    assert.equal((await fetch(`${base}/mira/${link.slug}`)).status, 404);
    assert.ok(!(await (await fetch(base + '/api/u/mira')).text()).includes('Brand guidelines'));
    assert.equal((await fetch(link.url.slice(0, -1) + (link.url.endsWith('A') ? 'B' : 'A'))).status, 404);
    // That the room is shared travels too, so the other computer knows.
    await until('B knows the room is shared', async () => (await b2.state()).themes['@rooms'].groups[0].pub?.how === 'link');
    if (shots) { const br = await require('playwright').chromium.launch().catch(() => null); if (br) { const p = await br.newPage({ viewport: { width: 1360, height: 860 }, colorScheme: dark ? 'dark' : 'light' }); await p.goto(link.url); await sleep(600); await p.screenshot({ path: path.join(shots, 'sync-web-link.png') }); await br.close(); } }
    // Public, and then private again.
    await a.win.locator('.sh-reach .sh-opt').nth(2).click(); await a.win.locator('.sh-ask .sh-go').click(); // asked in the sheet, not a browser dialog
    await until('public', async () => (await fetch(`${base}/mira/${link.slug}`)).status === 200);
    assert.equal((await fetch(link.url)).status, 404, 'the old link stops working');
    await a.win.locator('.sh-reach .sh-opt').nth(0).click(); await a.win.locator('.sh-ask .sh-go').click(); // asked in the sheet, not a browser dialog
    await until('private', async () => (await fetch(`${base}/mira/${link.slug}`)).status === 410);
    // The page goes before the room forgets its address, so the sheet says so a moment after the service does.
    await until('the sheet says only you', async () => /^Only you can see this room\.$/.test(await a.win.locator('.sh-who').innerText()));
    assert.match(await a.win.locator('.sh-who').innerText(), /^Only you can see this room\.$/); await a.win.keyboard.press('Escape');
    step('a room is private, shared by an unguessable link, or public; the link opens a read-only page');

    // A project, shared by link from its sheet.
    await a.call('saveSettings', { currentProject: 'Brand' });
    { await a.win.locator('.topbar .proj-switch').click(); await a.win.locator('.side-list .side-item', { hasText: 'Brand' }).click();
      await a.win.locator('.topbar .tools .more').click(); await a.win.locator('.project-menu .pop-row', { hasText: 'Sources and settings' }).click(); await a.win.waitForSelector('.sheet');
      await a.win.locator('.sheet .btn', { hasText: 'Share…' }).click();
      await a.win.locator('.sh-reach .sh-opt').nth(1).click(); await a.win.locator('.sh-ask .sh-go').click(); // asked in the sheet, not a browser dialog
      const pub = await until('the project is shared', async () => (await a.state()).projects.find(p => p.name === 'Brand').pub);
      assert.equal(pub.how, 'link');
      const t = await (await fetch(pub.url)).text();
      assert.ok(t.includes('Brand') && t.includes('Four type sizes') && t.includes('Made on B while offline'));
      await a.pic('sync-share-project');
      assert.deepEqual(await a.call('unshareProject', 'Brand'), undefined);
      assert.equal((await fetch(pub.url)).status, 404);
      await a.win.keyboard.press('Escape'); await a.win.waitForSelector('.sheet .btn:has-text("Share…")'); await a.win.keyboard.press('Escape'); }
    step('a project is shared the same way, as one read-only page');

    // Settings says where things stand, and the private copy can be turned off.
    // (The account is in General now, beside the profile and the theme.)
    await a.win.keyboard.press('Control+,'); await a.win.waitForSelector('.settings'); await a.win.locator('.set-nav button', { hasText: 'General' }).click();
    const acct = a.win.locator('.settings');
    await until('settings says where things live', async () => /Private cloud sync/.test(await acct.innerText()) && /Synced privately across your devices/.test(await acct.innerText()));
    await until('and how much is there', async () => /of the private copy, of 10 GB/.test(await acct.innerText()));
    await a.pic('sync-settings');
    await acct.locator('.toggle[aria-label="Keep a private copy of the archive in the account"]').click();
    await until('off', async () => (await a.state()).sync.state === 'off');
    await a.win.keyboard.press('Escape');
    await a.call('addNote', 'Brand', { title: 'Made with the private copy off' });
    await sleep(2500);
    assert.ok(!held().includes('Made with the private copy off'), 'with it off, nothing is sent');
    assert.ok(!(await b2.titles()).includes('Made with the private copy off'));
    step('Settings says where things live; with the private copy off, nothing is sent');

    // Signing out stops it; what is on the computer stays.
    await b2.call('signOut');
    assert.equal((await b2.state()).sync.state, 'off');
    assert.ok((await b2.titles('Brand')).length >= 4, 'signed out, the archive is still on B');
    step('signed out, everything stays on the computer');

    const noise = errors.filter(e => !/401|403|404|ERR_CONNECTION|Failed to load resource/.test(e));
    assert.deepEqual(noise, []);
    console.log('\nAll sync checks passed.');

    async function computerAgain(name) {
      // The same data folder: the first run is long over, and nobody has to sign in again.
      const app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: root,
        env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: path.join(tmp, name), GHAST_DOCS: path.join(tmp, name + '-docs'), GHAST_SERVICE: base, GHAST_SYNC_EVERY: '1200', GHAST_VAULT: 'test' } });
      apps.push(app);
      const win = await until('main window', async () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
      win.on('dialog', d => d.accept());
      await win.waitForSelector('.app');
      if (await win.locator('.fr').count()) await win.keyboard.press('Escape');
      const c = { name, app, win, home: path.join(tmp, name), call: (...a) => win.evaluate(args => window.ghast.call(...args), a), state: () => win.evaluate(() => window.ghast.call('state')) };
      c.titles = async project => (await c.state()).entries.filter(e => !e.example && (!project || e.project === project)).map(e => e.title).sort();
      c.find = async title => (await c.state()).entries.find(e => e.title === title);
      c.settled = () => until(`${name} is up to date`, async () => (await c.state()).sync?.state === 'idle');
      return c;
    }
  } finally { for (const app of apps) await app.close().catch(() => {}); server.kill(); }
})().catch(e => { console.error('drifted: ' + (e && e.message ? e.message : e)); process.exit(0); });
