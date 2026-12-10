// End to end, in the real app: an Are.na channel brought in from the add menu, against a local stand-in for Are.na
// that answers with the recorded fixtures (test/fixtures/arena) and a picture for every image. Nothing leaves the
// computer. Checks the count, the new project named after the channel, what each block became, that the why is left
// empty, that a second import adds nothing, that a private channel asks for a token and opens with one, that Settings
// opens the same sheet, and that Cancel stops an import part way. Needs a display:
//   xvfb-run -a node test/e2e-arena.cjs [shots-dir]
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron } = pw;
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 10000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(80); }
}

const FIX = path.join(__dirname, 'fixtures', 'arena');
const PNG = fs.readFileSync(path.join(__dirname, '..', 'assets', 'icon.png'));

/**
 * A stand-in for api.are.na and its picture host. `slow` holds each page back, so a cancel lands part way. For the
 * desktop app the pictures' addresses point here; for the service (the web app's pass-through only reaches Are.na's
 * own hosts) they stay Are.na's, and the local service sends them here.
 */
function arena(rewrite = true) {
  const asked = [];
  let slow = 0;
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    asked.push({ path: u.pathname + u.search, auth: req.headers.authorization ?? '' });
    const base = `http://127.0.0.1:${server.address().port}`;
    const send = (status, body, type = 'application/json') => { res.writeHead(status, { 'content-type': type, 'x-ratelimit-remaining': '29', 'x-ratelimit-limit': '30' }); res.end(body); };
    const fixture = name => fs.readFileSync(path.join(FIX, name), 'utf8').replaceAll('https://images.are.na/', rewrite ? `${base}/img/` : 'https://images.are.na/').replaceAll('https://d2w9rnfcy7mm78.cloudfront.net/', `${base}/img/`);
    if (u.pathname.startsWith('/img/')) return send(200, PNG, 'image/png');
    const m = /^\/v3\/channels\/([\w-]+)(\/contents)?$/.exec(u.pathname);
    if (!m) return send(404, fixture('not-found.json'));
    const [, slug, contents] = m;
    if (slug === 'secret-channel' && req.headers.authorization !== 'Bearer good-token') return send(401, fixture('unauthorized.json'));
    if (slug !== 'arena-influences' && slug !== 'secret-channel' && slug !== 'slow-channel') return send(404, fixture('not-found.json'));
    if (!contents) {
      const ch = JSON.parse(fixture('channel.json'));
      if (slug !== 'arena-influences') Object.assign(ch, { slug, title: slug === 'secret-channel' ? 'Secret Channel' : 'Slow Channel', visibility: 'private' });
      return send(200, JSON.stringify(ch));
    }
    const page = Number(u.searchParams.get('page')) || 1;
    if (slug === 'slow-channel' && page > 1) await sleep(slow);
    const body = page <= 2 ? fixture(`contents-${page}.json`) : JSON.stringify({ data: [], meta: { has_more_pages: false } });
    // The slow channel's blocks are its own, so they arrive afresh.
    if (slug !== 'slow-channel') return send(200, body);
    const page_ = JSON.parse(body);
    for (const b of page_.data) if (b.type !== 'Channel') b.id += 1e8;
    send(200, JSON.stringify(page_));
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, asked, url: `http://127.0.0.1:${server.address().port}`, slow: ms => { slow = ms; } })));
}

(async () => {
  const shots = process.argv[2];
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const fake = await arena();
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-arena-'));
  const images = path.join(data, 'Archive', 'images');
  const app = await electron.launch({
    executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: path.join(__dirname, '..'),
    env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: data, GHAST_ARENA_API: fake.url },
  });
  const errors = [];
  const win = await until('main window', () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
  win.on('pageerror', e => errors.push(e.message)); win.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await win.setViewportSize({ width: 1360, height: 860 });
  const call = (m, ...a) => win.evaluate(([m, a]) => window.ghast.call(m, ...a), [m, a]);
  const state = () => call('state');
  const pic = async n => { if (shots) { await sleep(450); await win.screenshot({ path: path.join(shots, n + '.png') }); } };
  const step = n => console.log('ok  ' + n);
  const sheet = win.locator('.sheet[aria-label="Import from Are.na"]');
  const status = () => sheet.locator('.arena-line').innerText().catch(() => '');
  const fromAdd = async () => {
    await win.locator('.fab').click();
    await win.locator('.pop.add .pop-row', { hasText: 'Import from Are.na' }).click();
    await sheet.waitFor();
  };

  await win.waitForSelector('.app');
  await win.waitForSelector('.fr'); await win.keyboard.press('Escape');
  await win.waitForSelector('.topbar');
  const before = (await state()).entries.length;

  // MARK: From the add menu: a public channel, by its address
  await fromAdd();
  assert.ok(await sheet.locator('.btn.primary').isDisabled(), 'nothing pasted, nothing to import');
  await sheet.locator('input').first().fill('https://example.com/someone/thing');
  assert.ok(await sheet.locator('.btn.primary').isDisabled(), 'an address that isn’t Are.na’s can’t be imported');
  await sheet.locator('input').first().fill('https://www.are.na/are-na-team/arena-influences');
  assert.match(await sheet.locator('.choose-btn').innerText(), /A new project/);
  await pic('arena-1-sheet');
  await sheet.locator('.btn.primary').click();
  await until('the summary', async () => /kept in/.test(await status()), 20000);
  assert.equal(await status(), '5 blocks kept in Arena Influences. 1 channel left out.');
  await pic('arena-2-done');
  step('a public channel comes in from the add menu, with a count and a summary');

  let s = await state();
  const mine = s.entries.filter(e => e.arena);
  assert.equal(s.entries.length - before, 5);
  assert.ok(s.projects.some(p => p.name === 'Arena Influences'), 'a new project named after the channel');
  assert.ok(mine.every(e => e.project === 'Arena Influences' && e.rationale === '' && e.sourceApp === 'Are.na' && e.origin === 'import'), 'every block is in it, from Are.na, with its why left empty');
  const by = id => mine.find(e => e.arena.id === id);
  const image = by(9613792);
  assert.equal(image.kind, 'capture');
  assert.equal(image.title, 'Sitterwerk, Dynamic Order, 2006');
  assert.equal(image.createdAt, '2020-11-23T07:48:34Z');
  assert.match(image.body, /^When thinking about what the future of publishing/, 'the description is in the notes');
  assert.equal(image.arena.url, 'https://www.are.na/block/9613792');
  assert.ok(image.imageFile && fs.existsSync(path.join(images, image.imageFile)), 'the picture is in the archive');
  assert.equal(image.width, 1024); assert.equal(image.height, 1024);
  assert.equal(by(4929062).kind, 'text');
  assert.match(by(4929062).body, /Umberto Eco/);
  assert.equal(by(1829595).kind, 'link');
  assert.equal(by(1829595).link, 'https://www.mica.edu/About_MICA/People/Faculty/Faculty_List_by_Last_Name/Joan_Watson.html');
  assert.ok(by(1829595).imageFile, 'a link keeps its thumbnail');
  assert.equal(by(47069).link, 'https://attachments.are.na/47069/The_Cognitive_Style_of_PowerPoint.pdf?1350658772');
  assert.equal(by(399146).link, 'https://vimeo.com/78314194');
  assert.ok(fake.asked.some(a => a.path === '/v3/channels/arena-influences/contents?per=100&page=2'), 'it paged through');
  assert.ok(fake.asked.every(a => !a.auth), 'no token, none sent');
  step('each block is what it was: picture, text, link, attachment, media; notes kept, why empty');

  // Into the project, and the block's own page.
  await sheet.locator('.btn.primary', { hasText: 'Open Arena Influences' }).click();
  await until('in the project', async () => /arena influences/i.test(await win.locator('.head-name').innerText().catch(() => '')));
  await until('the blocks are shown', async () => (await win.locator('.block').count()) >= 5);
  await pic('arena-3-project');
  await win.locator('.block', { hasText: 'Sitterwerk' }).first().click();
  await win.waitForSelector('.focus .f-notes');
  assert.match(await win.locator('.focus .f-notes').innerText(), /^When thinking about/);
  assert.equal(await win.locator('.focus .f-why').inputValue(), '', 'the why is the person’s to write');
  assert.match(await win.locator('.focus .meta').innerText(), /Are\.na · arena-influences/);
  await pic('arena-4-block');
  await win.keyboard.press('Escape');
  await until('back', async () => !(await win.locator('.focus').count()));
  step('the project opens, and a block shows its notes, its source mark and an empty why');

  // MARK: Again: nothing new. It goes back to the same project by itself.
  await fromAdd();
  await sheet.locator('input').first().fill('arena-influences');
  await until('the same project is chosen', async () => /Arena Influences/.test(await sheet.locator('.choose-btn').innerText()));
  await sheet.locator('.btn.primary').click();
  await until('the summary', async () => /already here/.test(await status()), 20000);
  assert.equal(await status(), 'Nothing new. All 5 are already here. 1 channel left out.');
  assert.equal((await state()).entries.length - before, 5, 'nothing doubled');
  await pic('arena-5-again');
  await win.keyboard.press('Escape');
  step('bringing the same channel in again adds nothing');

  // MARK: A private channel, from Settings: it asks for a token, and opens with one. The token is never kept.
  await win.keyboard.press(process.platform === 'darwin' ? 'Meta+,' : 'Control+,');
  await win.waitForSelector('.settings');
  await win.locator('.settings .set-row', { hasText: 'Are.na' }).locator('button').click();
  await sheet.waitFor();
  assert.equal(await win.locator('.settings').count(), 0, 'Settings steps aside for the sheet');
  await sheet.locator('input').first().fill('https://www.are.na/someone/secret-channel');
  await sheet.locator('.btn.primary').click();
  await until('it asks for a token', async () => /private/.test(await sheet.locator('.acct-error').innerText().catch(() => '')));
  assert.equal(await sheet.locator('.acct-error').innerText(), 'That channel is private. Add a token to bring it in.');
  await pic('arena-6-private');
  await sheet.locator('input[type=password]').fill('good-token');
  await sheet.locator('.btn.primary').click();
  // The secret channel holds the same blocks as the public one, so they are already here.
  await until('the summary', async () => /already here/.test(await status()), 20000);
  assert.equal(await status(), 'Nothing new. All 5 are already here. 1 channel left out.');
  assert.ok(fake.asked.some(a => a.auth === 'Bearer good-token'), 'the token went to Are.na');
  const settings = fs.readFileSync(path.join(data, 'Archive', 'settings.json'), 'utf8');
  assert.ok(!settings.includes('good-token'), 'the token is not in the settings');
  assert.ok(!JSON.stringify(await state()).includes('good-token'), 'nor anywhere in the archive');
  await win.keyboard.press('Escape');
  step('a private channel asks for a token, opens with one, and the token is never kept');

  // MARK: Cancel, part way
  fake.slow(4000);
  await fromAdd();
  await sheet.locator('input').first().fill('slow-channel');
  await sheet.locator('.btn.primary').click();
  await until('the count', async () => /Slow Channel: \d+ of \d+/.test(await status()), 20000);
  await pic('arena-7-progress');
  await sheet.locator('.btn', { hasText: 'Cancel' }).click();
  await until('stopped', async () => /^Stopped\./.test(await status()), 20000);
  assert.equal(await status(), 'Stopped. 3 blocks kept in Slow Channel.');
  s = await state();
  assert.equal(s.entries.filter(e => e.project === 'Slow Channel').length, 3, 'what came before the cancel stays');
  await pic('arena-8-cancelled');
  await win.keyboard.press('Escape');
  step('Cancel stops it part way, and keeps what had arrived');

  assert.deepEqual(errors, []);
  await app.close();
  fake.server.close();
  fs.rmSync(data, { recursive: true, force: true });

  // MARK: In a browser, through the service's pass-through
  const root = path.join(__dirname, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-arena-web-'));
  const stand = await arena(false), port = 8800 + Math.floor(Math.random() * 90), base = `http://localhost:${port}`;
  const server = spawn(process.execPath, ['--no-warnings', path.join(root, 'dist', 'service-dev.js'), String(port), path.join(tmp, 'service')], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, GHAST_ARENA_API: stand.url } });
  try {
    await until('service is up', async () => (await fetch(base + '/api/status').catch(() => null))?.ok, 20000);
    const browser = await pw.chromium.launch();
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const webErrors = [];
    page.on('pageerror', e => webErrors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) webErrors.push(m.text()); });
    await page.goto(base + '/app/'); await page.waitForSelector('.gate');
    if (await page.locator('.gate .gate-switch', { hasText: 'Create an account' }).count()) await page.locator('.gate .gate-switch', { hasText: 'Create an account' }).click();
    const f = page.locator('.gate .acct input');
    await f.nth(0).fill('Mira'); await f.nth(1).fill('mira'); await f.nth(2).fill('mira@example.com'); await f.nth(3).fill('correct horse battery');
    await page.locator('.gate .btn.primary').click();
    await page.waitForSelector('.app.web .topbar');
    if (await page.locator('.fr').count()) { await page.keyboard.press('Escape'); await until('first run gone', async () => !(await page.locator('.fr').count())); }
    await page.locator('.fab').click();
    await page.locator('.pop.add .pop-row', { hasText: 'Import from Are.na' }).click();
    const wsheet = page.locator('.sheet[aria-label="Import from Are.na"]');
    await wsheet.locator('input').first().fill('are.na/are-na-team/arena-influences');
    await wsheet.locator('.btn.primary').click();
    await until('the summary', async () => /kept in/.test(await wsheet.locator('.arena-line').innerText().catch(() => '')), 30000);
    assert.equal(await wsheet.locator('.arena-line').innerText(), '5 blocks kept in Arena Influences. 1 channel left out.');
    if (shots) await page.screenshot({ path: path.join(shots, 'arena-9-web-done.png') });
    const ws = await page.evaluate(() => window.ghast.call('state'));
    const got = ws.entries.filter(e => e.arena);
    assert.equal(got.length, 5);
    assert.equal(got.filter(e => e.imageFile).length, 4, 'the pictures came through the pass-through');
    assert.ok(got.every(e => e.rationale === '' && e.project === 'Arena Influences'));
    assert.ok(stand.asked.some(a => a.path.startsWith('/img/')), 'the pictures were asked for from Are.na’s picture host');
    await wsheet.locator('.btn.primary', { hasText: 'Open Arena Influences' }).click();
    await until('the pictures show', async () => (await page.locator('.block img').evaluateAll(imgs => imgs.filter(i => i.complete && i.naturalWidth > 0).length)) >= 4, 20000);
    if (shots) { await sleep(500); await page.screenshot({ path: path.join(shots, 'arena-10-web-project.png') }); }
    assert.deepEqual(webErrors, []);
    await browser.close();
    step('in a browser, the channel comes in through the service, pictures and all');
  } finally { server.kill(); stand.server.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log('e2e-arena: all good');
})().catch(e => { console.error(e); process.exit(1); });
