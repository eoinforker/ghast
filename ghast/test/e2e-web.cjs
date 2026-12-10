// Ghast in a browser, end to end, against a local copy of the service:
// sign up; add a note, a link, a picture (chosen, dropped and pasted); write
// a why; make a room and publish it; lose the connection and get it back;
// sign out (and see that the browser kept nothing); sign in and find it all
// there. Then the desktop app signs in to the same account and sees it;
// someone else follows and keeps from the public page with no script on it;
// and the same archive is opened on a phone. Needs a display (for the
// desktop app): xvfb-run -a node test/e2e-web.cjs [shots-dir]
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const { _electron: electron } = pw;
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 20000) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(150); } }
const PASSWORD = 'correct horse battery';

(async () => {
  const shots = process.argv[2]; if (shots) fs.mkdirSync(shots, { recursive: true });
  const root = path.join(__dirname, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-web-')), port = 8900 + Math.floor(Math.random() * 90), base = `http://localhost:${port}`;
  assert.ok(fs.existsSync(path.join(root, 'dist', 'web', 'app', 'index.html')), 'Build first: node build.mjs');
  const server = spawn(process.execPath, ['--no-warnings', path.join(root, 'dist', 'service-dev.js'), String(port), path.join(tmp, 'service')], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, SITE_URL: 'https://ghast.example' } });
  await until('service is up', async () => (await fetch(base + '/api/status')).ok);
  const step = s => console.log('ok  ' + s);
  const errors = [];
  const browser = await pw.chromium.launch().catch(() => pw.chromium.launch({ channel: 'chrome' }));
  let desktop;
  // Two pictures of the shipped examples stand in for the person's own files.
  const demo = path.join(root, '..', 'Resources', 'Demo', 'images'), pics = ['lautrec-ambassadeurs.jpg', 'delany-botanical.jpg', 'moser-roses.jpg'].map(f => path.join(demo, f));
  for (const f of pics) assert.ok(fs.existsSync(f), `missing ${f}`);

  /** A browser of someone's own: its cookies, its storage, its page. */
  const visitor = async (name, opts = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
    // A refused request while offline is the point of that step; anything the page's policy blocked is not.
    page.on('console', m => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(`${name}: ${m.text()}`); if (/Content Security Policy/i.test(m.text())) errors.push(`${name} policy: ${m.text()}`); });
    page.on('dialog', d => d.accept());
    const v = {
      name, ctx, page,
      call: (...a) => page.evaluate(args => window.ghast.call(...args), a),
      state: () => page.evaluate(() => window.ghast.call('state')),
      settled: () => until(`${name} is up to date`, async () => (await v.state()).sync?.state === 'idle'),
      find: async title => (await v.state()).entries.find(e => e.title === title || e.label === title || e.body === title),
      pic: async n => { if (shots) { await sleep(400); await page.screenshot({ path: path.join(shots, `${n}.png`) }); } },
      toast: text => until(`toast: ${text}`, async () => (await page.locator('.toast').innerText().catch(() => '')).includes(text)),
      signUp: async (handle, full) => {
        await page.goto(base + '/app/'); await page.waitForSelector('.gate');
        if (await page.locator('.gate .gate-switch', { hasText: 'Create an account' }).count()) await page.locator('.gate .gate-switch', { hasText: 'Create an account' }).click();
        const f = page.locator('.gate .acct input');
        await f.nth(0).fill(full); await f.nth(1).fill(handle); await f.nth(2).fill(`${handle}@example.com`); await f.nth(3).fill(PASSWORD);
        await page.locator('.gate .btn.primary').click();
        await page.waitForSelector('.app.web .topbar');
        if (await page.locator('.fr').count()) { await page.keyboard.press('Escape'); await until('first run closes', async () => !(await page.locator('.fr').count())); }
      },
      signIn: async handle => {
        await page.waitForSelector('.gate'); if (await page.locator('.gate .gate-switch', { hasText: 'I have an account' }).count()) await page.locator('.gate .gate-switch', { hasText: 'I have an account' }).click();
        const f = page.locator('.gate .acct input');
        await f.nth(0).fill(handle); await f.nth(1).fill(PASSWORD);
        await page.locator('.gate .btn.primary').click();
        await page.waitForSelector('.app.web .topbar');
      },
    };
    return v;
  };
  const server_db = () => new (require('node:sqlite').DatabaseSync)(path.join(tmp, 'service', 'ghast.sqlite'), { readOnly: true });

  try {
    // MARK: The page itself

    const head = await fetch(base + '/app/');
    const policy = head.headers.get('content-security-policy');
    for (const part of ["default-src 'none'", "script-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "form-action 'none'"]) assert.ok(policy.includes(part), `the app's policy has ${part}`);
    assert.doesNotMatch(policy, /script-src[^;]*unsafe/);
    assert.equal(head.headers.get('cache-control'), 'no-cache');
    const html = await head.text(), js = /src="\/app\/(app-[A-Z0-9]+\.js)"/.exec(html)[1], css = /href="\/app\/(app-[A-Z0-9]+\.css)"/.exec(html)[1]; // absolute, so a deep link (\/app\/p\/…) finds them
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)/, 'no inline script');
    for (const f of [js, css]) assert.match((await fetch(`${base}/app/${f}`)).headers.get('cache-control'), /immutable/);
    const manifest = await (await fetch(base + '/app/manifest.webmanifest')).json();
    assert.equal(manifest.display, 'standalone'); assert.equal(manifest.start_url, '/app/');
    for (const i of manifest.icons) { const r = await fetch(`${base}/app/${i.src}`); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png'); }
    assert.ok(manifest.icons.some(i => i.sizes === '192x192') && manifest.icons.some(i => i.sizes === '512x512') && manifest.icons.some(i => i.purpose === 'maskable'));
    step('the app is served with a strict policy, files named for their contents, and a manifest with its icons');

    // MARK: Sign up

    const mira = await visitor('mira');
    await mira.page.goto(base + '/app/'); await mira.page.waitForSelector('.gate');
    // Someone new is asked to make an account; signing in is the quiet link.
    assert.match(await mira.page.locator('.gate h1').innerText(), /make your account\./);
    await mira.page.locator('.gate .gate-switch', { hasText: 'I have an account' }).click();
    assert.match(await mira.page.locator('.gate h1').innerText(), /sign in\./);
    assert.equal(await mira.page.locator('.gate-top a').getAttribute('href'), 'https://ghast.example/download/');
    // One real work from the example, and its why; the button is ready before anything is typed, and says what is missing.
    assert.match(await mira.page.locator('.gate-work .why').innerText(), /Four colours and a lot of white/);
    assert.equal(await mira.page.locator('.gate .btn.primary').isDisabled(), false);
    await mira.page.locator('.gate .btn.primary').click();
    assert.match(await mira.page.locator('.gate .acct-error[role=alert]').innerText(), /handle or email/);
    assert.equal(await mira.page.evaluate(() => document.activeElement?.id), 'gate-handle');
    assert.equal(await mira.page.locator('#gate-handle').getAttribute('aria-invalid'), 'true');
    // Forgotten password: this service has no way to send email, and the page says so and offers nothing that can't work.
    await mira.page.locator('.acct-forgot').click();
    await until('says it cannot reset here', async () => /can’t send email/.test(await mira.page.locator('.gate-say').innerText()));
    await mira.page.locator('.gate button', { hasText: 'Back to signing in' }).click();
    await mira.pic('web-gate');
    await mira.signUp('mira', 'Example designer');
    const cookies = await mira.ctx.cookies();
    assert.equal(cookies.length, 1);
    assert.deepEqual({ name: cookies[0].name, httpOnly: cookies[0].httpOnly, secure: cookies[0].secure, sameSite: cookies[0].sameSite, path: cookies[0].path }, { name: '__Host-ghast', httpOnly: true, secure: true, sameSite: 'Strict', path: '/' });
    assert.equal(await mira.page.evaluate(() => document.cookie), '', 'the page cannot read the session');
    assert.equal(await mira.page.evaluate(() => JSON.stringify(localStorage)).then(s => s.includes(cookies[0].value)), false);
    await mira.settled();
    assert.equal((await mira.state()).account.handle, 'mira');
    step('signs up; the session is a cookie the page cannot read (HttpOnly, Secure, SameSite=Strict)');

    // A changing request without the page's proof is refused, even with the cookie: what another site could at most send.
    const bare = await mira.page.evaluate(async () => (await fetch('/api/me', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{"name":"x"}' })).status);
    assert.equal(bare, 403);
    step('a request that changes something without the page’s proof is refused');

    // MARK: What needs a computer is said, not offered

    // After first run the library opens with Getting started linking to the desktop app; Inbox shows the empty start.
    assert.equal(await mira.page.locator('.start-row a', { hasText: 'Get the desktop app' }).getAttribute('href'), 'https://ghast.example/download/');
    await mira.page.locator('.chan-card', { hasText: 'Inbox' }).click();
    // An empty project starts with what to do next, as cards on the grid (views/blocks.tsx Start).
    await mira.page.waitForSelector('.starter-empty .starter-card');
    assert.ok((await mira.page.locator('.starter-empty .starter-title').allInnerTexts()).some(t => /Paste a link/.test(t)));
    await mira.page.locator('.fab').click(); await mira.page.waitForSelector('.pop.add');
    assert.equal(await mira.page.locator('.pop.add .pop-row', { hasText: /Capture|Record/ }).count(), 0);
    await mira.pic('web-add');
    step('capturing and recording are never offered in a browser, and Getting started links to the desktop app');

    // MARK: Adding: a note, a link, a picture chosen, a picture dropped, a picture and words pasted

    await mira.page.locator('.pop.add .pop-row', { hasText: 'Write a note' }).click();
    // A note is its own words: the card has no second box for a why. Where it goes is a choice of project, not a label.
    await mira.page.locator('.pop.compose .cp-note').fill('Lowercase wordmark, always.');
    assert.equal(await mira.page.locator('.pop.compose .cp-why').count(), 0, 'a note has no second why');
    assert.equal(await mira.page.locator('.pop.compose .cp-into [role=radio][aria-checked=true]').innerText(), 'Inbox');
    await mira.page.locator('.pop.compose .btn.primary').click();
    await mira.toast('Kept in Inbox');
    // A toast belongs to its screen: it sits at the foot, and changing screen clears it.
    const toastBox = await mira.page.locator('.toast').boundingBox();
    assert.ok(toastBox.y + toastBox.height > 900 * 0.8, 'the toast is at the foot of the window');
    await mira.page.locator('.tabs button', { hasText: 'Timeline' }).click();
    await until('the toast is gone with the screen it was about', async () => (await mira.page.locator('.toast').count()) === 0);
    await mira.page.locator('.tabs button', { hasText: 'Blocks' }).click();
    await until('the note is kept', async () => (await mira.state()).entries.some(e => e.body === 'Lowercase wordmark, always.' && !e.rationale));
    await mira.page.locator('.fab').click(); await mira.page.locator('.pop.add .pop-row', { hasText: 'Paste a link' }).click();
    assert.equal(await mira.page.locator('.pop.compose .cp-why textarea').inputValue(), '', 'a new card starts with no why');
    await mira.page.locator('.pop.compose .cp-link').fill('are.na/blocks'); await mira.page.keyboard.press('Enter');
    await until('the link is kept', async () => (await mira.state()).entries.some(e => e.kind === 'link' && /are\.na\/blocks/.test(e.link)));
    await mira.page.locator('.fab').click();
    const chooser = mira.page.waitForEvent('filechooser');
    await mira.page.locator('.pop.add .pop-row', { hasText: 'Files' }).click();
    await (await chooser).setFiles(pics[0]);
    await mira.page.waitForSelector('.saved-sheet');
    assert.match(await mira.page.locator('.saved-where').innerText(), /Kept in Inbox/);
    await mira.page.locator('.saved-sheet .btn.primary').click();
    await mira.toast('Kept in Inbox');
    // Dropped on the page.
    const dropped = fs.readFileSync(pics[1]).toString('base64');
    await mira.page.evaluate(async b64 => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), dt = new DataTransfer();
      dt.items.add(new File([bytes], 'delany-botanical.jpg', { type: 'image/jpeg', lastModified: Date.now() }));
      const app = document.querySelector('.app');
      app.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      app.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    }, dropped);
    await mira.toast('1 brought into Inbox');
    // Pasted: a picture, then some words, then an address.
    const paste = (kind, value) => mira.page.evaluate(([k, v]) => {
      const dt = new DataTransfer();
      if (k === 'file') dt.items.add(new File([Uint8Array.from(atob(v), c => c.charCodeAt(0))], '', { type: 'image/jpeg' })); else dt.setData('text/plain', v);
      document.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
    }, [kind, value]);
    await mira.page.keyboard.press('Escape'); await mira.page.mouse.click(700, 120);
    await paste('file', fs.readFileSync(pics[2]).toString('base64')); await mira.toast('Pasted into Inbox');
    await paste('text', 'Four sizes are enough.'); await mira.toast('Note pasted into Inbox');
    await paste('text', 'https://example.com/reference'); await mira.toast('Link pasted into Inbox');
    const after = (await mira.state()).entries;
    assert.equal(after.filter(e => e.imageFile).length, 3, 'three pictures: chosen, dropped, pasted');
    assert.ok(after.every(e => !e.imageFile || (e.width > 10 && e.height > 10)), 'each picture knows its size');
    assert.ok(after.some(e => e.kind === 'note' && e.body === 'Four sizes are enough.'));
    assert.ok(after.some(e => e.kind === 'link' && e.link === 'https://example.com/reference'));
    assert.equal(after.length, 7);
    await until('the pictures are drawn', () => mira.page.evaluate(() => { const imgs = [...document.querySelectorAll('.channel .block img')]; return imgs.length === 3 && imgs.every(i => i.complete && i.naturalWidth > 10); }));
    await mira.settled();
    await mira.pic('web-channel');
    step('adds by note, link, upload, drop and paste');

    // MARK: A why, a room, and publishing it

    const hero = after.find(e => e.label === 'lautrec-ambassadeurs');
    await mira.page.locator(`.channel .block[data-id="${hero.id}"]`).click();
    await mira.page.waitForSelector('.focus .f-why');
    await mira.page.locator('.focus .f-title').fill('Brand hero');
    await mira.page.locator('.focus .f-why').fill('The gradient is the only place colour is allowed to be loud.');
    await mira.page.locator('.focus .f-title').click();
    await until('the why is kept', async () => (await mira.find('Brand hero'))?.rationale === 'The gradient is the only place colour is allowed to be loud.');
    await mira.page.locator('.focus .f-actions .f-more').click(); await mira.page.waitForSelector('.focus .f-menu');
    assert.equal(await mira.page.locator('.focus .f-actions button', { hasText: 'Show file' }).count(), 0, 'nothing offers to show a file a browser cannot show');
    await mira.pic('web-block'); await mira.page.keyboard.press('Escape'); await until('the menu is closed', async () => !(await mira.page.locator('.focus .f-menu').count()));
    await mira.page.locator('.focus-top .round').first().click();
    await until('the block page is closed', async () => !(await mira.page.locator('.focus').count()));
    await until('the why is under its block, in the serif', () => mira.page.evaluate(() => { const el = [...document.querySelectorAll('.channel .block .why')].find(e => e.textContent.startsWith('The gradient')); return !!el && getComputedStyle(el).fontStyle === 'italic'; }));
    step('writes a why');

    // The dock steps aside while a page is read downwards; the pointer coming for it brings it back.
    await mira.page.mouse.move(120, 860); await mira.page.mouse.move(130, 870);
    await mira.page.locator('.dock .rooms').click();
    // A new account has no rooms yet: the page offers a few to start from, and one is taken.
    await mira.page.locator('.start .tiles button', { hasText: 'Brand guidelines' }).click();
    await mira.page.waitForSelector('.room > header .p-title');
    await mira.page.locator('.room > header .p-title').fill('Brand guidelines'); await mira.page.keyboard.press('Enter');
    const room = await until('the room is named', async () => (await mira.state()).themes['@rooms']?.groups.find(r => r.title === 'Brand guidelines'));
    const note = (await mira.state()).entries.find(e => e.body === 'Lowercase wordmark, always.');
    await mira.call('saveThemes', '@rooms', { touched: true, groups: [{ ...room, ids: [hero.id, note.id] }] });
    await until('the room holds two blocks', async () => (await mira.page.locator('.room > header').innerText()).includes('2 blocks'));
    await mira.page.locator('.room > header .share-btn').click(); await mira.page.locator('.sh-reach .sh-opt').nth(2).click(); await mira.page.locator('.sh-ask .sh-go').click();
    const pub = await until('the room is public', async () => (await mira.state()).themes['@rooms'].groups[0].pub);
    assert.equal(pub.url, `${base}/mira/brand-guidelines`);
    await until('the sheet says so, in one sentence', async () => (await mira.page.locator('.sh-who').innerText()) === 'Anyone can find this room.');
    await mira.page.keyboard.press('Escape'); await mira.pic('web-room');
    const page1 = await fetch(pub.url), text1 = await page1.text();
    assert.equal(page1.status, 200);
    assert.ok(text1.includes('Brand hero') && text1.includes('The gradient is the only place colour is allowed to be loud.') && text1.includes('Lowercase wordmark, always.'));
    assert.doesNotMatch(text1, /<script/i, 'the public page has no script');
    assert.ok(text1.includes('<a class="pill ink" href="/app/#room/mira/brand-guidelines">Open in Ghast</a>'));
    assert.match(page1.headers.get('content-security-policy'), /default-src 'none'/);
    const shown = /<img src="(\/files\/[a-f0-9]{64})"/.exec(text1)[1];
    assert.equal((await fetch(base + shown)).headers.get('content-type'), 'image/jpeg');
    await mira.settled();
    step('makes a room and publishes it; its page has the picture, the why, a way into the app, and no script');

    // MARK: A dropped connection

    await until('the worker has the page', () => mira.page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration('/app/'))?.active && (await caches.keys()).length > 0));
    await mira.ctx.setOffline(true);
    await mira.call('addNote', 'Inbox', { kind: 'note', body: 'Written with no connection.' });
    await until('says it is offline, quietly', async () => (await mira.state()).sync?.state === 'offline');
    await mira.page.mouse.move(120, 860); await mira.page.mouse.move(130, 870);
    // How sync stands, and storage to come, are said in Settings (the You menu keeps to the few things it has).
    await mira.page.locator('.dock .me').click(); await mira.page.locator('.pop.me-menu .pop-row', { hasText: 'Settings' }).click(); await mira.page.waitForSelector('.settings');
    await mira.page.locator('.set-nav button', { hasText: 'Archive' }).click();
    await until('says it is offline in words', async () => /Sync status[\s\S]*Offline, will catch up/.test(await mira.page.locator('.settings').innerText()));
    await mira.page.locator('.set-nav button', { hasText: 'General' }).click();
    assert.match(await mira.page.locator('.settings').innerText(), /Add storage[\s\S]*Coming soon/);
    await mira.page.keyboard.press('Escape'); await until('settings closed', async () => !(await mira.page.locator('.settings').count()));
    // Closed and opened again with no connection: the page, the archive and the pictures added here are all still there.
    await mira.page.reload(); await mira.page.waitForSelector('.app.web .topbar');
    const offline = await mira.state();
    assert.equal(offline.entries.length, 8); assert.ok(offline.entries.some(e => e.body === 'Written with no connection.'));
    assert.equal((await fetch(`${base}/api/status`)).ok, true);
    await mira.ctx.setOffline(false);
    await mira.page.evaluate(() => window.dispatchEvent(new Event('online')));
    await mira.settled();
    const held = server_db().prepare("SELECT data FROM sync_records WHERE kind = 'entry'").all().map(r => r.data).join('\n');
    assert.ok(held.includes('Written with no connection.'), 'what was written offline reached the account');
    step('keeps working with no connection, opens with none, and catches up');

    // MARK: Sign out, sign in

    await mira.page.mouse.move(120, 860); await mira.page.mouse.move(130, 870);
    await mira.page.locator('.dock .me').click();
    await mira.page.locator('.pop.me-menu .pop-row', { hasText: 'Sign out' }).click();
    await mira.page.waitForSelector('.gate'); if (await mira.page.locator('.gate .gate-switch', { hasText: 'I have an account' }).count()) await mira.page.locator('.gate .gate-switch', { hasText: 'I have an account' }).click();
    assert.deepEqual(await mira.ctx.cookies(), [], 'the cookie is gone');
    const left = await mira.page.evaluate(async () => ({ dbs: (await indexedDB.databases()).map(d => d.name), caches: await caches.keys(), local: Object.keys(localStorage).filter(k => k.startsWith('ghast.')) }));
    // All that is left is that this browser has been signed in before (no name, no handle): the sign-in page welcomes it back.
    assert.deepEqual(left.local.filter(k => k !== 'ghast.web.theme'), ['ghast.returning']); // and the sign-in page's own choice of paper, which it keeps itself
    assert.match(await mira.page.locator('.gate h1').innerText(), /welcome back\./);
    assert.deepEqual(left.caches, [], 'not even the app’s own files are kept');
    // The sign-in page opens the database again to ask whose it is; there must be nothing in it.
    const stored = !left.dbs.includes('ghast') ? 0 : await mira.page.evaluate(() => new Promise(res => { const r = indexedDB.open('ghast'); r.onsuccess = () => { const db = r.result, names = [...db.objectStoreNames]; if (!names.length) { db.close(); return res(0); } const tx = db.transaction(names), counts = names.map(n => tx.objectStore(n).count()); tx.oncomplete = () => { db.close(); res(counts.reduce((a, c) => a + c.result, 0)); }; }; r.onerror = () => res(0); }));
    assert.equal(stored, 0, 'nothing of the archive is left in this browser');
    assert.equal((await fetch(`${base}/api/sync/file/${'a'.repeat(64)}`)).status, 401);
    step('signs out: the cookie, the stored archive and its files are gone from the browser');

    await mira.signIn('mira');
    await mira.settled();
    const back = await mira.state();
    assert.equal(back.entries.length, 8);
    const heroBack = back.entries.find(e => e.title === 'Brand hero');
    assert.equal(heroBack.rationale, 'The gradient is the only place colour is allowed to be loud.');
    assert.ok(back.entries.some(e => e.body === 'Lowercase wordmark, always.') && back.entries.some(e => e.link === 'https://example.com/reference'));
    const roomBack = back.themes['@rooms'].groups.find(r => r.title === 'Brand guidelines');
    assert.deepEqual(roomBack.ids, [hero.id, note.id]); assert.equal(roomBack.pub.url, pub.url);
    await until('the pictures come from the account', () => mira.page.evaluate(() => { const imgs = [...document.querySelectorAll('.channel .block img')]; return imgs.length === 3 && imgs.every(i => i.complete && i.naturalWidth > 10 && new URL(i.src).pathname.startsWith('/api/sync/file/')); }));
    await mira.pic('web-back');
    step('signs in again: the note, the pictures, the why, the room and its public page are all there');

    // MARK: The desktop app, signed in to the same account

    desktop = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: root,
      env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: path.join(tmp, 'desk'), GHAST_DOCS: path.join(tmp, 'desk-docs'), GHAST_SERVICE: base, GHAST_SYNC_EVERY: '1200', GHAST_VAULT: 'test' } });
    const win = await until('the desktop window', async () => desktop.windows().find(w => !/#(island|overlay)/.test(w.url())));
    win.on('pageerror', e => errors.push(`desktop: ${e.message}`));
    await win.waitForSelector('.app'); await win.waitForSelector('.fr'); await win.keyboard.press('Escape');
    const signed = await win.evaluate(([url, pass]) => window.ghast.call('signIn', url, 'mira', pass), [base, PASSWORD]);
    assert.equal(signed.handle, 'mira'); assert.equal(signed.error, undefined);
    const desk = () => win.evaluate(() => window.ghast.call('state'));
    await until('the desktop has the archive', async () => { const s = await desk(); return s.sync?.state === 'idle' && s.entries.filter(e => !e.example).length === 8; }, 40000);
    const d = await desk(), mine = d.entries.filter(e => !e.example);
    assert.equal(mine.find(e => e.title === 'Brand hero').rationale, 'The gradient is the only place colour is allowed to be loud.');
    assert.ok(mine.some(e => e.body === 'Written with no connection.'));
    assert.equal(d.themes['@rooms'].groups.find(r => r.title === 'Brand guidelines').pub.url, pub.url);
    const file = path.join(tmp, 'desk', 'Archive', 'images', mine.find(e => e.title === 'Brand hero').imageFile);
    await until('the picture is on the computer', async () => fs.existsSync(file) && fs.statSync(file).size === fs.statSync(pics[0]).size, 30000);
    // And the other way: a why written on the computer is in the browser.
    await win.evaluate(id => window.ghast.call('update', id, { rationale: 'Smaller on a phone, never hidden.' }), mine.find(e => e.label === 'delany-botanical').id);
    await mira.page.evaluate(() => window.ghast.call('syncNow'));
    await until('the browser has what the computer wrote', async () => { await mira.call('syncNow'); return (await mira.state()).entries.some(e => e.rationale === 'Smaller on a phone, never hidden.'); }, 30000);
    await desktop.close(); desktop = undefined;
    step('the desktop app, signed in to the same account, has all of it, pictures included; and what it writes reaches the browser');

    // MARK: Someone else, on the public page: follow and keep, with no script

    const noor = await visitor('noor');
    await noor.signUp('noor', 'Noor Haddad'); await noor.settled();
    await noor.page.goto(`${base}/mira`);
    assert.equal(await noor.page.locator('script').count(), 0);
    assert.equal(await noor.page.locator('header.nav a', { hasText: 'Open in Ghast' }).getAttribute('href'), '/app/#person/mira');
    await noor.page.locator('form[action="/web/follow"] button', { hasText: 'Follow' }).click();
    await noor.page.waitForSelector('form[action="/web/follow"] button:text("Following")');
    assert.equal(server_db().prepare('SELECT COUNT(*) AS n FROM follows').get().n, 1);
    await noor.pic('web-page-follow');
    await noor.page.goto(`${base}/mira/brand-guidelines/${hero.id}`);
    assert.equal(await noor.page.locator('script').count(), 0);
    await noor.page.locator('form[action="/web/keep"] button').click();
    await noor.page.waitForSelector('.kept');
    assert.match(await noor.page.locator('.kept').innerText(), /Kept in your Inbox/);
    await noor.pic('web-page-keep');
    // Someone not signed in sees neither form, and the same page otherwise.
    const anon = await (await fetch(`${base}/mira/brand-guidelines/${hero.id}`)).text();
    assert.ok(!anon.includes('/web/keep') && anon.includes('Open in Ghast'));
    // "Open in Ghast" lands on that room, in the app.
    await noor.page.locator('header.nav a', { hasText: 'Open in Ghast' }).click();
    await noor.page.waitForSelector('.app.web .topbar');
    await until('the app opens on the room', async () => /Brand guidelines/.test(await noor.page.locator('.main').innerText()));
    await noor.settled();
    const kept = await until('the kept block is in the archive', async () => (await noor.state()).entries.find(e => e.via?.handle === 'mira'));
    assert.equal(kept.title, 'Brand hero'); assert.equal(kept.project, 'Inbox'); assert.equal(kept.rationale, '', 'the why stays its owner’s');
    assert.match(kept.body, /@mira: “The gradient is the only place/);
    await noor.page.mouse.move(120, 860); await noor.page.mouse.move(130, 870);
    await noor.page.locator('.dock .proj').click(); await noor.page.locator('.side-list .side-item', { hasText: 'Inbox' }).click();
    await until('its picture is drawn from the keeper’s own private copy', () => noor.page.evaluate(() => { const i = document.querySelector('.channel .block img'); return !!i && i.complete && i.naturalWidth > 10 && i.src.includes('/api/sync/file/'); }));
    await noor.pic('web-kept');
    step('from the public page, signed in on the web: Follow and Keep work with no script, and Open in Ghast opens the room');

    // MARK: A phone

    const phone = await visitor('phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await phone.page.goto(base + '/app/'); await phone.signIn('mira'); await phone.settled();
    const fits = () => phone.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.app.web *')].every(el => { const r = el.getBoundingClientRect(); return r.width === 0 || el.closest('.tabs, .seg, .lenses, .evo-list, .map, .zoom-track, .tl-filters, .set-nav, .selbar, .map-tools, .deck-chips, .band-pics') || (r.left >= -1 && r.right <= innerWidth + 1); }));
    assert.ok(await fits(), 'nothing on the project page is wider than the phone');
    const bar = await phone.page.locator('.dock.bar').boundingBox();
    assert.ok(Math.round(bar.x) === 0 && Math.round(bar.width) === 390 && Math.round(bar.y + bar.height) === 844 && bar.height <= 70, `the phone bar is flat across the bottom (${JSON.stringify(bar)})`);
    // Four places, each with a small word, and the round add button.
    assert.deepEqual(await phone.page.locator('.dock.bar .tile span').allInnerTexts(), ['Library', 'Search', 'Rooms', 'You'], 'four labelled places in the flat bar');
    assert.equal(await phone.page.locator('.dock.bar .round.add').count(), 1, 'round add button in the flat bar');
    for (const b of await phone.page.locator('.dock.bar button').evaluateAll(els => els.map(el => { const r = el.getBoundingClientRect(); return [r.width, r.height]; }))) assert.ok(b[0] >= 44 && b[1] >= 44, 'every place is a 44px target: ' + b);
    await phone.pic('web-phone-channel');
    await phone.page.locator(`.channel .block[data-id="${hero.id}"]`).tap();
    await phone.page.waitForSelector('.focus .f-why');
    // Both read at once: the page may still be settling by a fraction of a pixel between two separate reads.
    const { stage, side } = await phone.page.evaluate(() => { const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return { y: b.top, height: b.height, width: b.width }; }; return { stage: r('.focus-stage'), side: r('.focus-side') }; });
    assert.ok(side.y >= stage.y + stage.height - 2 && Math.round(side.width) === 390, `the block page is stacked: the picture, then its words (${JSON.stringify({ stage, side })})`);
    assert.ok(await fits(), 'nothing on the block page is wider than the phone');
    await phone.pic('web-phone-block');
    await phone.page.locator('.focus-top .round').tap();
    // Three primary views in the row, the rest in the More menu.
    assert.deepEqual(await phone.page.locator('.content > .tabs > button:not(.views-more)').allInnerTexts(), ['Blocks', 'Standards', 'Timeline'], 'the row keeps three primary views');
    await phone.page.locator('.tabs .views-more').tap(); await phone.page.waitForSelector('.views-menu');
    assert.deepEqual((await phone.page.locator('.views-menu .pop-row span').allInnerTexts()), ['Evolution', 'Decisions', 'Themes', 'Look back', 'Tell'], 'the rest of the views are in More');
    await phone.page.locator('.views-menu .pop-row', { hasText: 'Themes' }).tap();
    assert.deepEqual(await phone.page.locator('.content > .tabs > button:not(.views-more)').allInnerTexts(), ['Blocks', 'Standards', 'Timeline', 'Themes'], 'the view open joins the row');
    await phone.page.waitForSelector('.map .map-world');
    await sleep(600);
    const where = () => phone.page.evaluate(() => getComputedStyle(document.querySelector('.map-world')).transform);
    const before = await where(), box = await phone.page.locator('.map').boundingBox();
    const cdp = await phone.ctx.newCDPSession(phone.page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    // From empty ground: the groups start at the top of the map on a phone, so a finger goes down below them, above the tools.
    const [x0, y0] = await phone.page.evaluate(() => { const m = document.querySelector('.map').getBoundingClientRect(), t = document.querySelector('.map-tools').getBoundingClientRect();
      for (let y = t.top - 24; y > m.top + 20; y -= 16) for (const x of [m.left + 14, m.right - 120]) { const el = document.elementFromPoint(x, y); if (el && (el.classList.contains('map') || el.classList.contains('map-world'))) return [x, y]; }
      return [m.left + 14, t.top - 140]; });
    await touch('touchStart', x0, y0); for (let i = 1; i <= 8; i++) await touch('touchMove', x0 + i * 12, y0 + i * 9); await touch('touchEnd', 0, 0);
    await until('the map moved under the finger', async () => (await where()) !== before);
    const m = t => t.match(/matrix\(([^)]+)\)/)[1].split(',').map(Number);
    assert.ok(Math.abs(m(await where())[4] - m(before)[4]) > 60, 'the map pans by touch');
    // Two fingers drawn apart: the map grows around the point between them.
    const wide = m(await where())[0], cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const pinch = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }] });
    await pinch('touchStart', 40); for (let i = 1; i <= 8; i++) await pinch('touchMove', 40 + i * 10); await pinch('touchEnd', 0);
    await until('the map grew under two fingers', async () => m(await where())[0] > wide * 1.5);
    // The map's tools sit above the bar, never under or over it.
    const tools = await phone.page.locator('.map-tools').boundingBox(), pill = await phone.page.locator('.dock.bar').boundingBox();
    assert.ok(tools.y + tools.height <= pill.y && tools.x >= 0 && tools.x + tools.width <= 390, 'the map tools sit clear above the dock');
    await phone.pic('web-phone-map');
    await phone.page.locator('.dock.bar .me').tap(); await phone.page.waitForSelector('.pop.me-menu');
    const menu = await phone.page.locator('.pop.me-menu').boundingBox();
    assert.ok(menu.x >= 0 && menu.x + menu.width <= 390 && menu.y + menu.height <= bar.y, 'the menu comes up from the bar, inside the screen');
    await phone.pic('web-phone-menu');
    await phone.page.locator('.pop-scrim').tap({ position: { x: 20, y: 120 } }); await until('the menu is gone', async () => (await phone.page.locator('.pop.me-menu').count()) === 0);
    // A tapped tab keeps no ring.
    await phone.page.locator('.tabs button', { hasText: 'Blocks' }).tap();
    assert.equal(await phone.page.locator('.tabs button', { hasText: 'Blocks' }).evaluate(el => getComputedStyle(el).outlineStyle === 'none' || getComputedStyle(el).outlineWidth === '0px'), true, 'no ring on a tapped tab');
    // The add sheet: the camera and the photo library first, then files, a link, a note, a voice note, Are.na, and More sources.
    await phone.page.locator('.dock.bar .add').tap(); await phone.page.waitForSelector('.pop.add');
    for (const h of await phone.page.locator('.pop.add .pop-row').evaluateAll(els => els.map(el => el.offsetHeight))) assert.ok(h >= 48, 'each row of the add sheet is a 48px target: ' + h);
    assert.deepEqual(await phone.page.locator('.pop.add .pop-row span').allInnerTexts(), ['Camera', 'Photos', 'Files', 'Paste a link', 'Write a note', 'Say a voice note', 'Import from Are.na', 'More sources…']);
    const camera = phone.page.waitForEvent('filechooser');
    await phone.page.locator('.pop.add .pop-row', { hasText: 'Camera' }).tap();
    const chosen = await camera;
    assert.equal(await chosen.element().evaluate(i => `${i.accept}|${i.getAttribute("capture")}|${i.multiple}`), 'image/*|environment|false', 'Camera opens the camera');
    await chosen.setFiles([]);
    step('on a phone: flat labelled bar and round Add; primary views and More menu; no ring after a tap; Camera and Photos');
    step('on a phone: the block page stacks, the map pans and pinches by touch with its tools above the bar, nothing is wider than the screen');

    assert.deepEqual(errors, [], 'no errors in any page, and nothing the policy had to block');
    console.log('\nAll of it works in a browser.');
  } finally {
    if (desktop) await desktop.close().catch(() => {});
    await browser.close().catch(() => {});
    server.kill();
  }
})().catch(e => { console.error(e); process.exit(1); });
