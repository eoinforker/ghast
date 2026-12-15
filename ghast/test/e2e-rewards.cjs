// The profile and the gentle rewards, driven in the real app against a
// service on this machine: a page of one's own with no account, keepsakes
// that exist only once they have happened, weeks tended, a year ago today,
// a season's letter framed in the export studio, the profile edited in
// place and read on the web, and being told once that a block was connected.
// Needs a display. Run: xvfb-run -a node test/e2e-rewards.cjs [shots]
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron } = pw;
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 12000) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(150); } }

/** A small flat picture with a band across it, so each block looks like something. */
function png(w, h, [r, g, b], [r2, g2, b2]) {
  const crc = buf => { let c, n = ~0; for (const x of buf) { c = (n ^ x) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; n = (n >>> 8) ^ c; } return (~n) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const band = y > h * 0.55 && y < h * 0.7 && x > w * 0.12 && x < w * 0.6, o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = band ? r2 : r; raw[o + 1] = band ? g2 : g; raw[o + 2] = band ? b2 : b; }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const iso = d => d.toISOString().replace(/\.\d{3}Z$/, 'Z');

(async () => {
  const shots = process.argv[2]; if (shots) fs.mkdirSync(shots, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-rewards-')), port = 8900 + Math.floor(Math.random() * 200), base = `http://localhost:${port}`;
  const root = path.join(__dirname, '..'), data = path.join(tmp, 'data'), saved = path.join(tmp, 'saved');
  const server = spawn(process.execPath, ['--no-warnings', path.join(root, 'dist', 'service-dev.js'), String(port), path.join(tmp, 'service')], { stdio: 'inherit', env: { ...process.env } });
  const step = s => console.log('ok  ' + s);
  let app;
  try {
    await until('service is up', async () => (await fetch(base + '/api/explore')).ok);
    app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: root, env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: data, GHAST_DOCS: path.join(tmp, 'docs'), GHAST_SERVICE: base, GHAST_SAVE_TO: saved } });
    const win = await until('main window', async () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
    const errors = []; win.on('pageerror', e => errors.push(e.message)); win.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    win.on('dialog', d => d.accept());
    await app.evaluate(({ BrowserWindow }) => { const m = BrowserWindow.getAllWindows().find(x => !/#(island|overlay)/.test(x.webContents.getURL())); m.setContentSize(1360, 900); });
    await win.waitForSelector('.app');
    await win.waitForSelector('.fr'); await win.keyboard.press('Escape');
    await until('first run gone', async () => !(await win.locator('.fr').count()));
    const call = (m, ...a) => win.evaluate(([m, a]) => window.ghast.call(m, ...a), [m, a]);
    const state = () => call('state');
    const pic = async n => { if (shots) { await sleep(500); await win.screenshot({ path: path.join(shots, n + '.png') }); await win.emulateMedia({ colorScheme: 'dark' }); await sleep(250); await win.screenshot({ path: path.join(shots, n + '-dark.png') }); await win.emulateMedia({ colorScheme: null }); } };
    const tab = async t => {
      if (t === 'Rooms') { if (await win.locator('.dock-wrap.away').count()) await win.mouse.move(120, 880); return win.locator('.dock .tile.shared').click(); }
      if (!(await win.locator('.tabs').count())) {
        if (await win.locator('.crumbs button').count()) await win.locator('.crumbs button').first().click();
        else { if (await win.locator('.dock-wrap.away').count()) await win.mouse.move(120, 880); await win.locator('.dock .tile.lib').click(); }
      }
      const d = win.locator('.tabs button', { hasText: t });
      if (await d.count()) return d.first().click();
      await win.locator('.tabs .views-more').click();
      await win.locator('.views-menu .pop-row', { hasText: t }).first().click();
    };
    const myPage = async () => { await win.locator('.dock .tile.me').click(); await win.locator('.me-menu .you-who').click(); await win.waitForSelector('.pf-facts'); };
    const fact = async k => (await win.locator('.pf-facts > div', { hasText: k }).locator('dd').innerText()).trim();

    // MARK: A page of one's own, before anything is kept and with no account.
    await call('removeExamples');
    assert.deepEqual((await state()).settings.keepsakes, [], 'the first look found nothing, and said so by keeping an empty shelf');
    await myPage();
    assert.equal(await win.locator('.shelf').count(), 0, 'with nothing on it there is no shelf: no row of things still to earn');
    assert.equal(await win.locator('.app').evaluate(el => /locked|unlock|earn|streak|level \d|badge/i.test(el.innerText)), false);
    assert.equal(await fact('Blocks kept'), '0'); assert.equal(await fact('Weeks tended'), '0');
    assert.match(await win.locator('.pf-local').innerText(), /on this computer only/);
    assert.deepEqual(await win.locator('.pf-tabs button').allInnerTexts(), ['Rooms', 'Kept', 'Following', 'Followers']);
    await pic('rw-page-empty'); step('your page is there with no account, and its shelf is not');

    // MARK: Work kept over a year: a year ago today, the month before last, last month, and today.
    const now = new Date(), on = (y, m, d, h = 10) => new Date(y, m, d, h, 5);
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1), before = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    const yearAgo = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate(), 0, 5);
    const colours = [[[236, 220, 207], [22, 23, 27]], [[220, 231, 223], [12, 122, 87]], [[219, 228, 236], [22, 23, 27]], [[245, 243, 238], [22, 23, 27]], [[18, 19, 23], [61, 219, 164]], [[239, 236, 229], [12, 122, 87]], [[221, 219, 214], [18, 19, 23]]];
    fs.mkdirSync(path.join(data, 'Archive', 'images'), { recursive: true });
    const seeds = [
      { id: 'Y1', at: yearAgo, project: 'Checkout', title: 'The grid, holding', rationale: 'A year ago the grid finally held at every width.' },
      { id: 'B1', at: on(before.getFullYear(), before.getMonth(), 3), project: 'Checkout', title: 'Three plans', rationale: 'Three plans, because two felt like a trap.' },
      { id: 'L1', at: on(lastMonth.getFullYear(), lastMonth.getMonth(), 5), project: 'Checkout', title: 'Price first', rationale: 'The price goes first. Everything else is an answer to it.' },
      { id: 'L2', at: on(lastMonth.getFullYear(), lastMonth.getMonth(), 12), project: 'Checkout', title: 'The middle plan wins', rationale: 'The middle plan is the one that should be chosen, so it is the one that is drawn largest.', pivot: true },
      { id: 'L3', at: on(lastMonth.getFullYear(), lastMonth.getMonth(), 20), project: 'Brand', title: 'Wordmark, lowercase', rationale: 'Lowercase, always. It is a name people say quietly.' },
      { id: 'L4', at: on(lastMonth.getFullYear(), lastMonth.getMonth(), 21), project: 'Brand', title: 'Receipt' },
      { id: 'T1', at: new Date(now.getTime() - 60_000), project: 'Checkout', title: 'Today’s pass' },
    ].map((s, i) => { const file = `rw-${s.id}.png`; fs.writeFileSync(path.join(data, 'Archive', 'images', file), png(640, 420 + (i % 3) * 60, ...colours[i])); return { ...s, at: iso(s.at), imageFile: file }; });
    await call('createProject', 'Brand'); await call('createProject', 'Checkout');
    await app.evaluate((_, seeds) => { const a = globalThis.__ghast.archive; for (const s of seeds) a.add({ id: s.id, kind: 'capture', project: s.project, createdAt: s.at, title: s.title, body: '', rationale: s.rationale ?? '', alternatives: '', link: '', tags: [], imageFile: s.imageFile, width: 640, height: 420, origin: 'gesture', ...(s.pivot ? { pivot: true } : {}) }); }, seeds);
    const kinds = async () => ((await state()).settings.keepsakes ?? []).map(k => k.kind).sort();
    await until('the first why, turning point and year are kept', async () => (await kinds()).join() === 'pivot,why,year');
    let s = await state();
    const why = s.settings.keepsakes.find(k => k.kind === 'why');
    assert.equal(why.entry, 'Y1'); assert.equal(why.title, 'The grid, holding');
    assert.ok(Math.abs(Date.parse(why.at) - Date.now()) < 60_000, 'noticed as it happened, so dated now');
    step('a first why, a first turning point and a first year come to be');

    // The me menu says so, quietly, until the page has been seen. Nothing else in the window does.
    assert.equal(await win.locator('.toast').count(), 0, 'no toast is raised for a keepsake');
    await win.locator('.dock .tile.me').click();
    assert.match(await win.locator('.me-menu .you-who').innerText(), /New on (the|your) shelf/); await pic('rw-me-menu');
    await win.locator('.me-menu .you-who').click(); await win.waitForSelector('.shelf li');
    assert.deepEqual((await win.locator('.shelf li b').allInnerTexts()).sort(), ['First turning point', 'First why', 'First year']);
    assert.equal(await win.locator('.shelf li').count(), 3, 'only what has happened stands on the shelf');
    assert.equal(await fact('Blocks kept'), '7'); assert.equal(await fact('Whys written'), '5'); assert.equal(await fact('Rooms open'), '0');
    const weeks = Number(await fact('Weeks tended')); assert.ok(weeks >= 4 && weeks <= 7, 'weeks in which anything was kept: ' + weeks);
    await win.locator('.dock .tile.me').click(); assert.doesNotMatch(await win.locator('.me-menu .you-who').innerText(), /shelf/i); await win.keyboard.press('Escape');
    // Weeks tended never goes down: a block from a week of its own is deleted, and the figure stays.
    await until('the weeks are remembered', async () => (await state()).settings.tended === weeks);
    await call('remove', ['B1']); await sleep(700);
    assert.equal(Number(await fact('Weeks tended')), weeks, 'deleting takes nothing back'); assert.equal(await fact('Blocks kept'), '6');
    await call('restore', ['B1']); await until('put back', async () => (await fact('Blocks kept')) === '7');

    // A room, two projects in it, and a project told: the other three.
    await win.locator('.dock .shared').click(); await win.locator('.start .tiles button', { hasText: 'Things I’d do again' }).click();
    await until('first room', async () => (await kinds()).includes('room'));
    s = await state();
    const room = s.themes['@rooms'].groups[0];
    assert.match(room.at, /^\d{4}-/, 'a room remembers when it was opened');
    await call('saveThemes', '@rooms', { groups: [{ ...room, ids: ['L2', 'L3', 'L1'] }], touched: true });
    await until('first connection', async () => (await kinds()).includes('connection'));
    await call('tell', 'Checkout', 'update', 'md');
    await until('first project told', async () => (await kinds()).includes('told'));
    s = await state();
    assert.deepEqual(await kinds(), ['connection', 'pivot', 'room', 'told', 'why', 'year']);
    assert.deepEqual(s.settings.keepsakes.find(k => k.kind === 'connection'), { ...s.settings.keepsakes.find(k => k.kind === 'connection'), entry: 'L3', room: 'Things I’d do again' });
    assert.equal(s.settings.keepsakes.find(k => k.kind === 'told').project, 'Checkout');
    // Doing each again changes nothing: a first is a first.
    const was = JSON.stringify(s.settings.keepsakes);
    await call('tell', 'Brand', 'update', 'md'); await call('update', 'L4', { rationale: 'Because a receipt is the last thing they read.', pivot: true }); await sleep(900);
    assert.equal(JSON.stringify((await state()).settings.keepsakes), was);
    await myPage(); await until('six on the shelf', async () => (await win.locator('.shelf li').count()) === 6);
    assert.match(await win.locator('.shelf li', { hasText: 'First why' }).innerText(), /The grid, holding/);
    await win.locator('.content').evaluate(el => el.scrollTo(0, 0)); await pic('rw-page-local');
    // A keepsake opens the block it came from.
    await win.locator('.shelf li button', { hasText: 'First turning point' }).click(); await win.waitForSelector('.focus');
    assert.match(await win.locator('.focus-top .where').innerText(), /The middle plan wins/); await win.keyboard.press('Escape');
    step('six keepsakes, each once, each with its date and its block');

    // MARK: A year ago today, in Missing reasons and nowhere else.
    await win.locator('.dock .tile.lib').click(); await win.locator('.chan-card', { hasText: 'Brand' }).first().click();
    const badge = await win.locator('.dock em').count();
    await win.locator('.tabs button', { hasText: 'Timeline' }).click();
    await win.locator('.tl-filters button', { hasText: 'Missing reasons' }).click();
    await win.waitForSelector('.ago');
    assert.match(await win.locator('.ago .f-label').innerText(), /A year ago today/i);
    assert.equal(await win.locator('.ago em').innerText(), 'A year ago the grid finally held at every width.');
    assert.equal(await win.locator('.dock em').count(), badge, 'the card is not counted in the dock');
    await pic('rw-year-ago');
    await win.locator('.ago .icon').click(); assert.equal(await win.locator('.ago').count(), 0);
    await win.locator('.tabs button', { hasText: 'References' }).click();
    await win.locator('.tabs button', { hasText: 'Timeline' }).click();
    await win.locator('.tl-filters button', { hasText: 'Missing reasons' }).click();
    await sleep(300); assert.equal(await win.locator('.ago').count(), 0, 'put away, it stays away');
    step('a year ago today is a card in Missing reasons that can be put away');

    // MARK: Monthly recap: a letter for each month that has ended, framed and exported.
    await win.locator('.dock .tile.lib').click(); await win.locator('.lib-foot button', { hasText: 'Monthly recap' }).click(); await win.waitForSelector('.season-row');
    const month = lastMonth.toLocaleDateString('en', { month: 'long', year: 'numeric' });
    const titles = await win.locator('.season-row b').allInnerTexts();
    assert.ok(titles.includes(month), `${month} has a letter: ${titles.join(', ')}`);
    await pic('rw-seasons');
    await win.locator('.season-row', { hasText: month }).first().click(); await win.waitForSelector('.letter');
    assert.equal(await win.locator('.letter h2').innerText(), month);
    assert.deepEqual(await win.locator('.letter blockquote').allInnerTexts(), ['The price goes first. Everything else is an answer to it.', 'The middle plan is the one that should be chosen, so it is the one that is drawn largest.', 'Lowercase, always. It is a name people say quietly.', 'Because a receipt is the last thing they read.']);
    assert.match(await win.locator('.lt-open').first().innerText(), /^4 blocks kept across 2 projects, on 4 days\. 4 have a why in your words\.$/);
    assert.equal(await win.locator('.letter blockquote').first().evaluate(el => getComputedStyle(el).fontStyle), 'italic', 'the person’s words are in the serif italic');
    assert.equal(await win.locator('.letter .lt-open').first().evaluate(el => getComputedStyle(el).fontStyle), 'normal', 'and Ghast’s figures are not');
    await pic('rw-letter');
    await win.locator('.letter .lt-frame').click(); await win.waitForSelector('.studio canvas');
    assert.equal(await win.locator('.studio .st-more').count(), 0, 'a letter is no block: it is exported or copied, and that is all');
    await pic('rw-letter-studio');
    await win.keyboard.press('Control+s');
    const file = path.join(saved, `Ghast, ${month} looked back on.png`);
    await until('the letter is exported', async () => fs.existsSync(file) && fs.statSync(file).size > 20_000);
    await win.keyboard.press('Escape'); await win.waitForSelector('.letter'); await win.locator('.letter > .link').click(); await win.waitForSelector('.season-row');
    step('a season’s letter is the person’s own whys, and goes out through the export studio');

    // MARK: With an account: the profile edited in place, published, and read on the web.
    const mira = await call('signUp', base, 'mira', 'mira@example.com', 'correct horse battery', 'Example designer'); assert.equal(mira.handle, 'mira');
    const pub = await call('publishOnline', room.id, 'public'); assert.ok(pub.url, JSON.stringify(pub));
    let web = await (await fetch(base + '/api/u/mira')).json();
    assert.equal(web.facts, undefined, 'nothing of the archive is on the page until its owner says so'); assert.equal(web.keepsakes, undefined);
    assert.deepEqual(web.open, { blocks: 3, whys: 3 });
    await myPage(); await win.waitForSelector('.room-head .btn:has-text("Edit profile")');
    await win.locator('.room-head .btn', { hasText: 'Edit profile' }).click();
    await win.locator('.me-edit textarea').fill('Type, mostly. Lowercase, always.');
    await win.locator('.me-edit input.plain').nth(0).fill('Lagos'); await win.locator('.me-edit input.plain').nth(1).fill('not a link');
    await win.locator('.me-edit .btn.primary').click();
    await until('a link that is no address is refused in words', async () => /doesn’t read as a web address/.test(await win.locator('.toast').innerText()));
    await win.locator('.me-edit input.plain').nth(1).fill('mira.example/work');
    await win.locator('.me-show .st-switch').nth(0).click(); await win.locator('.me-show .st-switch').nth(1).click(); await pic('rw-edit');
    await win.locator('.me-edit .btn.primary').click();
    web = await until('the profile is published', async () => { const p = await (await fetch(base + '/api/u/mira')).json(); return p.place === 'Lagos' && p.facts ? p : null; });
    assert.equal(web.bio, 'Type, mostly. Lowercase, always.'); assert.equal(web.link, 'https://mira.example/work');
    assert.deepEqual({ kept: web.facts.kept, whys: web.facts.whys, rooms: web.facts.rooms }, { kept: 7, whys: 6, rooms: 1 });
    assert.deepEqual(web.keepsakes.map(k => k.kind).sort(), ['connection', 'pivot', 'room', 'told', 'why', 'year']);
    assert.ok(web.keepsakes.every(k => !('entry' in k) && !('project' in k)), 'a keepsake on the web is which, when and a title, never a block’s id or its project');
    await until('the page shows it', async () => (await win.locator('.pf-from').innerText().catch(() => '')).includes('Lagos'));
    assert.equal(await win.locator('.pf-words .g-note').evaluate(el => getComputedStyle(el).fontStyle), 'italic');
    await win.locator('.content').evaluate(el => el.scrollTo(0, 0)); await pic('rw-page-mine');
    const page = await (await fetch(base + '/mira')).text();
    for (const has of ['<svg class="avatar"', 'Blocks kept', 'Whys written', 'Rooms open', 'Type, mostly. Lowercase, always.', 'Lagos', 'href="https://mira.example/work"', 'Keepsakes', 'First why', 'The grid, holding', '?show=kept']) assert.ok(page.includes(has), 'the web page has: ' + has);
    assert.ok(!/follower/i.test(page.replace(/<style>[\s\S]*?<\/style>/, '')), 'no count of followers is on the page');
    const avatarInApp = await win.locator('.pf-who .avatar rect').getAttribute('fill');
    assert.ok(page.includes(`<rect width="120" height="120" fill="${avatarInApp}"/>`), 'the ghost on the web is the ghost in the app');
    step('the profile is edited in place, and the same profile is on the web');

    // MARK: Someone else: sees her page, keeps a block, connects it with a line of their own.
    await call('signOut'); const jon = await call('signUp', base, 'jon', 'jon@example.com', 'correct horse battery', 'Jon Bell'); assert.equal(jon.handle, 'jon');
    await tab('People'); await win.waitForSelector('.people .chan-card'); await win.locator('.people .chan-card').first().click(); await win.waitForSelector('.room-head');
    await win.locator('.room-head .link').first().click(); await win.waitForSelector('.pf-facts');
    assert.deepEqual(await win.locator('.pf-tabs button').allInnerTexts(), ['Rooms', 'Kept'], 'who she follows and who follows her are hers to see');
    assert.equal(await fact('Blocks kept'), '7'); assert.equal(await win.locator('.pf-facts > div', { hasText: 'Weeks tended' }).count(), 0);
    assert.equal(await win.locator('.shelf li').count(), 6); assert.equal(await win.locator('.shelf li button').count(), 0, 'her keepsakes are shown, not opened');
    assert.ok(!/follower/i.test(await win.locator('.people').innerText()), 'no count of followers front and centre');
    await win.locator('.content').evaluate(el => el.scrollTo(0, 0)); await pic('rw-page-theirs');
    await win.locator('.room-head .btn', { hasText: 'Follow' }).click();
    await until('following', async () => (await win.locator('.room-head .btn', { hasText: /^Following$/ }).count()) === 1); // nobody but mira is told how many follow her
    const theirs = await call('remote', '/api/u/mira/' + pub.pub.slug);
    const wordmark = theirs.blocks.find(b => b.title === 'Wordmark, lowercase');
    await tab('Rooms'); const jonRooms = (await state()).themes['@rooms'].groups;
    const made = await win.evaluate(() => window.ghast.call('state').then(s => s.themes['@rooms'].groups));
    const refs = { id: 'r-jon-refs', title: 'References', ids: [], note: 'Not mine.', at: new Date().toISOString() };
    await call('saveThemes', '@rooms', { groups: [...made, refs], touched: true }); void jonRooms;
    const keptOne = await call('keepRemote', wordmark, { handle: 'mira', slug: pub.pub.slug, title: theirs.title }, refs.id); assert.ok(keptOne.id, JSON.stringify(keptOne));
    await call('update', keptOne.id, { rationale: 'This is how a wordmark should sit.' });
    const jonPub = await call('publishOnline', refs.id, 'public'); assert.ok(jonPub.url, JSON.stringify(jonPub));
    const jonRoom = await (await fetch(base + '/api/u/jon/references')).json();
    assert.equal(jonRoom.blocks[0].why, '', 'what he wrote on her block is not put on his page');
    assert.ok(!(await (await fetch(base + '/jon/references')).text()).includes('This is how a wordmark should sit.'));
    const keptWeb = await (await fetch(base + '/api/kept/jon')).json();
    assert.equal(keptWeb.blocks.length, 1); assert.equal(keptWeb.blocks[0].via.handle, 'mira');
    assert.ok((await (await fetch(base + '/jon?show=kept')).text()).includes('Wordmark, lowercase'));
    await myPage(); await win.locator('.pf-tabs button', { hasText: 'Kept' }).click(); await win.waitForSelector('.blocks .block');
    step('another person sees the page as she chose to show it, keeps a block and connects it');

    // MARK: She is told once, in People, in his words. Then never again.
    assert.equal((await (await fetch(base + '/api/u/jon')).json()).facts, undefined, 'what she chose to show is hers: another account on this computer shows nothing until it chooses');
    await tab('Projects'); await call('signOut'); await call('signIn', base, 'mira', 'correct horse battery');
    await tab('People'); await win.waitForSelector('.connected button');
    assert.equal(await win.locator('.connected button').count(), 1);
    assert.equal(await win.locator('.connected button span').innerText(), 'Jon Bell connected “Wordmark, lowercase” into References');
    assert.equal(await win.locator('.connected button em').innerText(), 'This is how a wordmark should sit.');
    assert.equal(await win.locator('.connected em').evaluate(el => getComputedStyle(el).fontStyle), 'italic');
    assert.ok(!/\d/.test(await win.locator('.connected').innerText()), 'no count');
    await pic('rw-connected');
    await tab('Projects'); await tab('People'); await win.waitForSelector('.people .chan-card'); await sleep(500);
    assert.equal(await win.locator('.connected').count(), 0, 'seen once');
    // He publishes the room again; she is not told again.
    await call('signOut'); await call('signIn', base, 'jon', 'correct horse battery'); await call('publishOnline', refs.id, 'public');
    await call('signOut'); await call('signIn', base, 'mira', 'correct horse battery');
    await tab('Projects'); await tab('People'); await win.waitForSelector('.people .chan-card'); await sleep(500);
    assert.equal(await win.locator('.connected').count(), 0);
    // Who follows her is on her own page, under its tab, and only there.
    await myPage(); await win.locator('.pf-tabs button', { hasText: 'Followers' }).click(); await win.waitForSelector('.fans .chip');
    assert.match(await win.locator('.fans').innerText(), /Jon Bell[\s\S]*Only you see this list/);
    step('a connection is said once, in their words, with no count');

    if (shots) { const b = await require('playwright').chromium.launch().catch(() => null); if (b) { for (const scheme of ['light', 'dark']) { const p = await b.newPage({ viewport: { width: 1360, height: 900 }, colorScheme: scheme }); await p.goto(base + '/mira'); await sleep(500); await p.screenshot({ path: path.join(shots, `rw-web-${scheme}.png`), fullPage: true }); await p.goto(base + '/jon?show=kept'); await sleep(300); await p.screenshot({ path: path.join(shots, `rw-web-kept-${scheme}.png`) }); await p.close(); } await b.close(); } }
    assert.deepEqual(errors, [], 'nothing went wrong in the window');
    console.log('\nThe profile and the gentle rewards hold.');
  } finally {
    await app?.close().catch(() => {});
    server.kill();
  }
})().catch(e => { console.error(e); process.exit(1); });
