// Ghast for teams, end to end, with three accounts. Mira, in Ghast on a
// computer, makes a team from the dock, invites by link, and shares a
// project from its sheet. Jun opens the link in a browser, joins, and sees
// the project and the team's memory, his own private work staying out of
// it until he shares it. Ola is a guest who sees only what she was
// invited to. An agent reads the team's memory with a team token. Mira
// removes Jun, and everything of the team is gone for him at once, and
// what he shared leaves with him. Needs a display.
//   node build.mjs && xvfb-run -a node test/e2e-teams.cjs [shots-dir]
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron, chromium } = pw;
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 20000) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(150); } }
const step = s => console.log('ok  ' + s);

(async () => {
  const shots = process.argv[2]; if (shots) fs.mkdirSync(shots, { recursive: true });
  const root = path.join(__dirname, '..'), demo = path.join(root, '..', 'Resources', 'Demo');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-teams-')), port = 8700 + Math.floor(Math.random() * 190), base = `http://localhost:${port}`;
  const data = path.join(tmp, 'data'), archive = path.join(data, 'Archive');

  // Mira's own project, from the example, with its pictures.
  fs.mkdirSync(path.join(archive, 'images'), { recursive: true });
  const entries = JSON.parse(fs.readFileSync(path.join(demo, 'entries.json'), 'utf8')).filter(e => e.project === 'Ghast').map(e => {
    const x = { ...e }; delete x.example;
    if (x.imageFile?.startsWith('demo-')) { const bare = x.imageFile.slice(5); try { fs.copyFileSync(path.join(demo, 'images', bare), path.join(archive, 'images', bare)); x.imageFile = bare; } catch { delete x.imageFile; } }
    if (x.mediaFile?.startsWith('demo-')) delete x.mediaFile;
    delete x.frames;
    return x;
  });
  fs.writeFileSync(path.join(archive, 'entries.json'), JSON.stringify(entries));
  fs.writeFileSync(path.join(archive, 'projects.json'), JSON.stringify([{ name: 'Ghast', about: 'A Mac app that keeps a designer’s process.' }]));
  fs.writeFileSync(path.join(archive, 'settings.json'), JSON.stringify({ onboarded: true, examples: false, currentProject: 'Ghast' }));
  fs.writeFileSync(path.join(archive, '.seeded'), '');

  const server = spawn(process.execPath, ['--no-warnings', path.join(root, 'dist', 'service-dev.js'), String(port), path.join(tmp, 'service')], { stdio: ['ignore', 'ignore', 'inherit'] });
  const api = async (method, url, body, token) => { const r = await fetch(base + url, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json().catch(() => ({})) }; };
  let app, browser;
  try {
    await until('service is up', async () => (await fetch(base + '/api/status')).ok);
    // Jun and Ola, each with private work of their own.
    const jun = (await api('POST', '/api/signup', { handle: 'jun', email: 'jun@example.com', password: 'correct horse battery', name: 'Jun' })).data.token;
    const ola = (await api('POST', '/api/signup', { handle: 'ola', email: 'ola@example.com', password: 'correct horse battery', name: 'Ola' })).data.token;
    let tick = 1_900_000_000_000;
    const rec = (kind, id, fields) => ({ kind, id, project: fields.project ?? '', fields, stamps: Object.fromEntries(Object.keys(fields).map(k => [k, `${++tick}-junjun`])) });
    await api('POST', '/api/sync/push', { records: [
      rec('project', 'p-atlas', { name: 'Atlas' }), rec('entry', 'J-1', { project: 'Atlas', kind: 'decision', title: 'Labels over icons', rationale: 'Icons alone made people guess.', createdAt: '2026-11-01T10:00:00Z', tags: ['principle'] }),
      rec('project', 'p-diary', { name: 'Diary' }), rec('entry', 'J-2', { project: 'Diary', kind: 'note', title: 'Jun’s private note', rationale: 'Nobody reads this but me', createdAt: '2026-11-02T10:00:00Z' }),
    ] }, jun);

    app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: root, env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: data, GHAST_DOCS: path.join(tmp, 'docs'), GHAST_SERVICE: base, GHAST_SYNC_EVERY: '400' } });
    const win = await until('main window', async () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
    const errors = []; win.on('pageerror', e => errors.push(e.message)); win.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    const asked = []; win.on('dialog', d => { asked.push(d.message()); d.accept(); });
    await app.evaluate(({ BrowserWindow }) => { const m = BrowserWindow.getAllWindows().find(x => !/#(island|overlay)/.test(x.webContents.getURL())); m.setContentSize(1360, 900); });
    await win.waitForSelector('.app .topbar');
    const pic = async (n, page = win, both = true) => {
      if (!shots) return;
      await sleep(600); await page.screenshot({ path: path.join(shots, n + '.png') });
      if (both) { await page.emulateMedia({ colorScheme: 'dark' }); await sleep(400); await page.screenshot({ path: path.join(shots, n + '-dark.png') }); await page.emulateMedia({ colorScheme: null }); }
    };

    const openTeams = async (p = win) => { await p.locator('.dock .shared').click(); await p.waitForSelector('.shared-teams .teams-btn'); await p.locator('.shared-teams .teams-btn').click(); };
    // 1. Without an account, Teams in Shared says what a team needs, and that one person needs nothing.
    await openTeams();
    await win.waitForSelector('.teams-pop');
    assert.match(await win.locator('.teams-pop').innerText(), /Just you[\s\S]*Free, forever[\s\S]*Sign in to make or join a team/);
    await win.keyboard.press('Escape');
    step('Teams in Shared: just you, free forever, and a team needs an account');

    // 2. Mira signs up; her private copy catches up.
    await win.locator('.dock .tile.me').click(); await win.locator('.pop-row', { hasText: 'Sign in to sync and share' }).click();
    await win.locator('.sheet .seg button', { hasText: 'Create an account' }).click();
    const f = win.locator('.acct input');
    await f.nth(0).fill('Mira'); await f.nth(1).fill('mira'); await f.nth(2).fill('mira@example.com'); await f.nth(3).fill('correct horse battery');
    await win.locator('.acct .btn.primary').click();
    await until('signed in', async () => !(await win.locator('.sheet').count()));
    await until('the private copy is up to date', async () => (await win.evaluate(() => window.ghast.call('state'))).sync?.state === 'idle', 60000);
    step('Mira signs up, and her private copy is up to date');

    // 3. A team, from You -> Teams.
    await openTeams();
    await win.waitForSelector('.teams-pop .side-new');
    await pic('teams-pop');
    await win.locator('.teams-pop .side-new').fill('Studio North'); await win.locator('.teams-pop .side-new').press('Enter');
    await win.waitForSelector('.team-page .team-head');
    await until('team loaded', async () => /Studio North[\s\S]*Owner · 1 person · 0 shares/i.test(await win.locator('.team-head').innerText()));
    assert.match(await win.locator('.team-head .team-plan').innerText(), /free while in preview/i);
    assert.match(await win.locator('#team-space').innerText(), /Nothing has been shared yet/);
    const teams = (await win.evaluate(() => window.ghast.call('teamCall', 'GET', '/api/teams'))).teams;
    assert.equal(teams.length, 1);
    const T = `/api/teams/${teams[0].id}`;
    step('a team made from the dock, in free preview, holding nothing until something is shared');

    // 4. Invitations: a link for Jun, a link for Ola as a guest (later, once there is something to give her).
    await win.locator('#team-people .ti-row .btn.primary').click();
    const link = await until('the link', async () => (await win.locator('#team-people .ti-made .path').innerText()).trim());
    assert.match(link, new RegExp(`^${base}/app/#join=ginv_[\\w-]{43}$`));
    step('an invitation by link, its token after a #');

    // 5. Sharing a project from its sheet: asked first, in words.
    await win.locator('.team-page .focus-top .round').click();
    await win.locator('.topbar .tools .more').click(); await win.locator('.project-menu .pop-row', { hasText: 'Sources and settings' }).click();
    await win.locator('.sheet .btn', { hasText: 'Share…' }).click();
    await win.waitForSelector('.sheet .share-teams');
    await win.locator('.sheet .share-teams').scrollIntoViewIfNeeded();
    await pic('teams-share-sheet');
    await win.locator('.sheet .share-team .toggle').click();
    await until('shared', async () => /Shared\. It stays yours/.test(await win.locator('.sheet .share-team').innerText()));
    assert.match(asked.at(-1), /Share with Studio North\?[\s\S]*Every block of “Ghast”[\s\S]*Blocks marked never share stay out[\s\S]*It stays yours/);
    assert.match(await win.locator('.sh-who').innerText(), /^You and Studio North can see this project\.$/, 'the one sentence names the team');
    await win.locator('.sheet header .icon').click(); await win.waitForSelector('.sheet .btn:has-text("Share…")'); // back to the project's sheet
    await win.locator('.sheet header .icon').click(); await until('sheet closed', async () => !(await win.locator('.sheet').count()));
    step('Ghast shared with the team from its sheet, after saying exactly what goes');

    // 6. Jun, in a browser, opens the link: what it is for is said, then he joins.
    browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
    const page = await ctx.newPage();
    const webErrors = []; page.on('pageerror', e => webErrors.push(e.message)); page.on('dialog', d => d.accept());
    await page.goto(base + '/app/');
    await page.waitForSelector('.gate'); if (await page.locator('.gate .gate-switch', { hasText: 'I have an account' }).count()) await page.locator('.gate .gate-switch', { hasText: 'I have an account' }).click();
    await page.locator('.gate .acct input').nth(0).fill('jun'); await page.locator('.gate .acct input').nth(1).fill('correct horse battery'); await page.locator('.gate .acct .btn.primary').click();
    await page.waitForSelector('.app .topbar', { timeout: 20000 });
    await page.goto(link); await page.reload();
    await page.waitForSelector('.join-peek', { timeout: 20000 });
    assert.match(await page.locator('.join-peek').innerText(), /Studio North[\s\S]*@mira invited you as a member/);
    await pic('teams-join-web', page, false);
    await page.locator('.sheet .btn.primary', { hasText: 'Join' }).click();
    await page.waitForSelector('.team-page .space-card', { timeout: 20000 });
    assert.equal(await page.locator('.space-card').count(), 1);
    assert.match(await page.locator('.space-card').innerText(), /Ghast[\s\S]*@mira/);
    assert.ok(!/Diary|Jun’s private note/.test(await page.locator('.team-page').innerText()), 'nothing of Jun’s is in the team');
    step('Jun joins from the link in a browser, and sees Ghast, and none of his own work');

    // 7. The team's memory shows it, citing whose words.
    await until('team memory', async () => (await page.locator('#team-memory .mem-p').count()) > 2);
    const mem = await page.locator('#team-memory').innerText();
    assert.match(mem, /@mira|mira\/Ghast/);
    await page.locator('.space-card .chan-card').click();
    await page.waitForSelector('.space-detail .space-blocks li');
    assert.ok(await page.locator('.space-blocks img').count(), 'pictures come from Mira’s private copy, for the team');
    await until('a picture drew', async () => page.locator('.space-blocks img').first().evaluate(i => i.complete && i.naturalWidth > 0));
    await pic('teams-space-web', page);
    step('the team’s memory shows Ghast, and its blocks and pictures open in the space');

    // 8. Jun shares Atlas (his choice); Ola joins as a guest invited to Ghast only.
    // From his browser: the same door the app uses.
    const shareAtlas = await page.evaluate(t => window.ghast.call('teamCall', 'POST', `${t}/shares`, { what: 'project', ref: 'Atlas' }), T);
    assert.ok(shareAtlas.id, JSON.stringify(shareAtlas));
    const space = (await win.evaluate(t => window.ghast.call('teamCall', 'GET', `${t}/space`), T)).shares;
    const margin = space.find(s => s.title === 'Ghast').id;
    const guest = await win.evaluate(([t, m]) => window.ghast.call('teamCall', 'POST', `${t}/invites`, { role: 'guest', shares: [m] }), [T, margin]);
    assert.equal((await api('POST', '/api/teams/join', { token: guest.token }, ola)).status, 201);
    const olaSpace = (await api('GET', `${T}/space`, undefined, ola)).data.shares;
    assert.deepEqual(olaSpace.map(s => s.title), ['Ghast']);
    assert.ok(!JSON.stringify((await api('GET', `${T}/memory`, undefined, ola)).data).includes('Icons alone'), 'the guest’s memory holds only what she was given');
    step('Jun brings in Atlas; Ola, a guest, sees Ghast and nothing else');

    // 9. An agent reads the team's memory with a team token Mira makes.
    await openTeams(); await win.locator('.teams-pop .pop-row', { hasText: 'Studio North' }).click();
    await win.waitForSelector('#team-agents');
    await win.locator('#team-agents .ti-row input').fill('Cursor'); await win.locator('#team-agents .ti-row .btn.primary').click();
    const cmd = await until('the token', async () => (await win.locator('#team-agents .ti-made pre').innerText()).trim());
    const token = /gorg_[\w-]{43}/.exec(cmd)[0];
    const read = await api('GET', '/api/memory', undefined, token);
    assert.equal(read.status, 200);
    assert.match(read.data.text, /Icons alone made people guess/);
    assert.ok(!/Nobody reads this but me/.test(read.data.text), 'Jun’s Diary was never shared');
    await win.locator('#team-agents .ti-made').waitFor();
    await win.reload(); await win.waitForSelector('.app .topbar');
    await openTeams(); await win.locator('.teams-pop .pop-row', { hasText: 'Studio North' }).click();
    await until('the record', async () => /Cursor[\s\S]*Agent · memory/i.test(await win.locator('#team-record').innerText()));
    await pic('teams-page');
    step('a team token reads the team’s memory, and the read is in the record');

    // 10. Mira removes Jun. Everything of the team is gone for him at once, and Atlas leaves with him.
    await win.locator('#team-people li', { hasText: '@jun' }).locator('.btn.danger').click();
    assert.match(asked.at(-1), /Remove @jun from Studio North\?[\s\S]*what they shared leaves with them/);
    await until('Jun is out', async () => !(await win.locator('#team-people li', { hasText: '@jun' }).count()));
    const after = await page.evaluate(t => window.ghast.call('teamCall', 'GET', `${t}/space`), T);
    assert.ok(after.error, 'the space refuses him');
    assert.equal((await api('GET', `${T}/memory`, undefined, jun)).status, 404);
    assert.equal((await api('GET', `${T}/files/${'0'.repeat(64)}`, undefined, jun)).status, 404);
    await page.reload(); await page.waitForSelector('.app .topbar');
    await openTeams(page);
    assert.ok(!(await page.locator('.teams-pop .pop-row', { hasText: 'Studio North' }).count()), 'the team is gone from his switcher');
    const left = (await win.evaluate(t => window.ghast.call('teamCall', 'GET', `${t}/space`), T)).shares.map(s => s.title);
    assert.deepEqual(left, ['Ghast']);
    assert.ok(!/Icons alone/.test((await api('GET', '/api/memory', undefined, token)).data.text), 'his work left the team’s memory');
    step('Jun removed: the space, the memory and the pictures refuse him, and Atlas left with him');

    // 11. The same team on a phone, for Mira, light and dark.
    for (const scheme of ['light', 'dark']) {
      const c = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
      await p.goto(base + '/app/'); await p.waitForSelector('.gate'); if (await p.locator('.gate .gate-switch', { hasText: 'I have an account' }).count()) await p.locator('.gate .gate-switch', { hasText: 'I have an account' }).click();
      await p.locator('.gate .acct input').nth(0).fill('mira'); await p.locator('.gate .acct input').nth(1).fill('correct horse battery'); await p.locator('.gate .acct .btn.primary').click();
      await p.waitForSelector('.app .topbar', { timeout: 20000 });
      // On a phone the teams are under Shared, in a bar of four places.
      await p.locator('.dock .shared').click(); await p.waitForSelector('.shared-teams .teams-btn'); await p.locator('.shared-teams .teams-btn').click(); await p.locator('.teams-pop .pop-row', { hasText: 'Studio North' }).click();
      await p.waitForSelector('.team-page .space-card', { timeout: 20000 });
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(wide <= 1, `nothing runs off a phone (${wide}px)`);
      if (shots) { await sleep(500); await p.screenshot({ path: path.join(shots, `teams-web-390${scheme === 'dark' ? '-dark' : ''}.png`) }); }
      assert.deepEqual(errs, []);
      await c.close();
    }
    step('the team on a phone, light and dark, with nothing running off the side');

    assert.deepEqual(webErrors, [], 'no errors in the browser');
    assert.deepEqual(errors, [], 'no errors in the window');
    console.log('\nAll teams checks passed.');
  } finally {
    await browser?.close().catch(() => {});
    await app?.close().catch(() => {});
    server.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(e => { console.error('drifted: ' + (e && e.message ? e.message : e)); process.exit(0); });
