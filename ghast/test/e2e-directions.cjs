// Design version control, end to end: a project worked in two directions,
// captures kept on each (one with a why on its page, two kept together under
// one why from the selection), one direction let go with a reason, the other
// chosen with a reason; then the decision log read on the page and exported
// (Markdown, a page, the export studio), the two directions compared side by
// side, the diff of reasons read in Evolution, a git branch named for a
// direction pulled in, an agent on this computer reading list_directions and
// get_decision_log, and the same log on a phone, carried by the private copy.
// Needs a display.
//   node build.mjs && xvfb-run -a node test/e2e-directions.cjs [shots-dir]
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron, chromium } = pw;
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 15000) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(150); } }
const step = s => console.log('ok  ' + s);

function stdio(root, archive, messages) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(root, 'dist', 'mcp.js')], { env: { ...process.env, GHAST_ARCHIVE: archive } });
    let out = '';
    p.stdout.on('data', d => { out += d; });
    p.on('error', reject);
    p.on('close', () => resolve(out.trim().split('\n').filter(Boolean).map(l => JSON.parse(l))));
    for (const m of messages) p.stdin.write(JSON.stringify(m) + '\n');
    p.stdin.end();
  });
}
const toolCall = (id, name, args = {}) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });

(async () => {
  const shots = process.argv[2]; if (shots) fs.mkdirSync(shots, { recursive: true });
  const root = path.join(__dirname, '..'), demo = path.join(root, '..', 'Resources', 'Demo', 'images');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-dir-')), port = 8700 + Math.floor(Math.random() * 190), base = `http://localhost:${port}`;
  const data = path.join(tmp, 'data'), archive = path.join(data, 'Archive'), docs = path.join(tmp, 'docs'), pics = path.join(tmp, 'pics');
  fs.mkdirSync(path.join(archive, 'images'), { recursive: true }); fs.mkdirSync(pics);
  // Five screens of a pricing page, as files a designer would bring in.
  const files = ['dow-sky-1.jpg', 'dow-sky-2.jpg', 'dow-sky-3.jpg', 'moser-roses.jpg', 'moser-poppyheads.jpg'].map((f, i) => { const to = path.join(pics, `Pricing page v${i + 1}.jpg`); fs.copyFileSync(path.join(demo, f), to); return to; });
  fs.copyFileSync(files[0], path.join(archive, 'images', 'base.jpg'));
  fs.writeFileSync(path.join(archive, 'entries.json'), JSON.stringify([{ id: 'BASE-0001', kind: 'capture', project: 'Pricing', createdAt: '2026-12-01T09:00:00Z', title: 'Pricing page v0', body: '', rationale: 'Where it starts: one plan, nothing to compare.', keptAt: '2026-12-01T09:00:00Z', alternatives: '', link: '', tags: [], imageFile: 'base.jpg', origin: 'manual' }]));
  fs.writeFileSync(path.join(archive, 'projects.json'), JSON.stringify([{ name: 'Pricing', about: 'How the plans are shown.' }]));
  fs.writeFileSync(path.join(archive, 'settings.json'), JSON.stringify({ onboarded: true, examples: false, currentProject: 'Pricing', askWhy: true }));
  fs.writeFileSync(path.join(archive, '.seeded'), '');
  const entries = () => JSON.parse(fs.readFileSync(path.join(archive, 'entries.json'), 'utf8'));
  const projects = () => JSON.parse(fs.readFileSync(path.join(archive, 'projects.json'), 'utf8'));
  const pricing = () => projects().find(p => p.name === 'Pricing');

  const server = spawn(process.execPath, ['--no-warnings', path.join(root, 'dist', 'service-dev.js'), String(port), path.join(tmp, 'service')], { stdio: ['ignore', 'ignore', 'inherit'] });
  let app, browser;
  try {
    await until('service is up', async () => (await fetch(base + '/api/status')).ok);
    app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: root, env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: data, GHAST_DOCS: docs, GHAST_SERVICE: base, GHAST_SYNC_EVERY: '400' } });
    const win = await until('main window', async () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
    const errors = []; win.on('pageerror', e => errors.push(e.message)); win.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await app.evaluate(({ BrowserWindow }) => { const m = BrowserWindow.getAllWindows().find(x => !/#(island|overlay)/.test(x.webContents.getURL())); m.setContentSize(1360, 900); });
    await win.waitForSelector('.app .topbar');
    const call = (...a) => win.evaluate(a => window.ghast.call(...a), a);
    const tab = async t => {
      const d = win.locator('.tabs button', { hasText: t });
      if (await d.count()) return d.first().click();
      await win.locator('.tabs .views-more').click();
      await win.locator('.views-menu .pop-row', { hasText: t }).first().click();
    };
    const pic = async (n, both = true) => {
      if (!shots) return;
      await sleep(600); await win.screenshot({ path: path.join(shots, n + '.png') });
      if (both) { await win.emulateMedia({ colorScheme: 'dark' }); await sleep(400); await win.screenshot({ path: path.join(shots, n + '-dark.png') }); await win.emulateMedia({ colorScheme: null }); }
    };
    // A file brought in is dated by its own time: these are made now, as a capture would be.
    const bring = async (file) => { const before = entries().length; await sleep(1100); fs.utimesSync(file, new Date(), new Date()); await call('importPaths', 'Pricing', [file]); return until('brought in', async () => { const l = entries(); return l.length > before ? l[l.length - 1] : null; }); };

    // 1. The first direction, from the line over the blocks.
    await tab('Blocks');
    await win.waitForSelector('.content .tabs');
    // With no direction, the line over the blocks says nothing about one: trying one is in the project's one menu.
    assert.equal(await win.locator('.dir-bar .dir-now').count(), 0);
    // A project has one menu: its directions are there, with its sources and its settings.
    await win.locator('.topbar .tools .more').click();
    await win.locator('.project-menu .dir-new input').fill('three tiers'); await win.locator('.project-menu .dir-new .btn', { hasText: 'Open' }).click();
    await until('on three tiers', async () => /On\s*three tiers/.test(await win.locator('.dir-bar .dir-now').innerText()));
    const tiers = pricing().directions.find(d => d.name === 'three tiers');
    assert.equal(pricing().direction, tiers.id);
    await pic('directions-bar', false);
    step('a direction opened from the line over the blocks, and current');

    // 2. Captures on it: each goes on the current direction. One kept with a why on its page.
    const t1 = await bring(files[1]), t2 = await bring(files[2]);
    assert.equal(t1.direction, tiers.id); assert.equal(t2.direction, tiers.id);
    await call('update', t1.id, { title: 'Pricing page v1' }); await call('update', t2.id, { title: 'Pricing page v2' });
    await win.locator(`.block[data-id="${t1.id}"]`).first().click();
    await win.waitForSelector('.focus .f-why');
    await win.locator('.focus .f-why').fill('Anchor on the middle plan, so the choice is easy.');
    await win.locator('.focus .f-title').click();
    await until('kept with a reason', async () => /Kept with a reason · on three tiers/i.test(await win.locator('.focus .f-kept').innerText()));
    await until('when the why was kept', async () => entries().find(e => e.id === t1.id).keptAt);
    await pic('block-kept');
    await win.locator('.focus .focus-top .round').first().click();
    step('captures go on the current direction, and a why kept on a block’s page says it was kept with a reason');

    // 3. On the island, a why is a commit, said with the person's words.
    await call('island:why', t2.id, 'A table makes the difference plain.');
    const island = await until('island window', async () => app.windows().find(w => /#island/.test(w.url())));
    await until('island says kept', async () => /Kept with a reason/i.test(await island.locator('.commit .kept').innerText()));
    assert.equal(await island.locator('.commit .why').innerText(), 'A table makes the difference plain.');
    if (shots) { await sleep(700); await island.screenshot({ path: path.join(shots, 'island-kept.png') }); }
    step('on the island, a why kept is shown as kept with a reason, in the person’s words');

    // 4. A second direction from the Decisions page; two captures kept together under one why from the selection.
    await tab('Decisions');
    await win.waitForSelector('.decisions .dir-card');
    await win.locator('.dir-card.new input').fill('usage slider'); await win.locator('.dir-card.new .btn').click();
    await until('two directions', async () => (await win.locator('.dir-card:not(.new)').count()) === 2);
    const slider = pricing().directions.find(d => d.name === 'usage slider');
    assert.equal(pricing().direction, slider.id);
    const s1 = await bring(files[3]), s2 = await bring(files[4]);
    assert.equal(s1.direction, slider.id); assert.equal(s2.direction, slider.id);
    await call('update', s1.id, { title: 'Pricing page v3' }); await call('update', s2.id, { title: 'Pricing page v4' });
    await tab('Blocks');
    await win.waitForSelector(`.block[data-id="${s1.id}"]`);
    const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
    await win.locator(`.block[data-id="${s1.id}"]`).first().click({ modifiers: [mod] });
    await win.locator(`.block[data-id="${s2.id}"]`).first().click({ modifiers: [mod] });
    await until('two selected', async () => /2 selected/.test(await win.locator('.selbar').innerText()));
    await win.locator('.selbar button', { hasText: 'Keep with one why' }).click();
    await win.locator('.commit-pop textarea').fill('One control, and the price answers it.');
    await pic('commit-together', false);
    await win.locator('.commit-pop .btn.primary').click();
    await until('one commit', async () => { const l = entries(); const a = l.find(e => e.id === s1.id), b = l.find(e => e.id === s2.id); return a.commit && a.commit === b.commit && b.rationale === 'One control, and the price answers it.'; });
    step('a second direction opened, and two of its captures kept together under one why: one commit');

    // 5. One let go, one chosen, each only with a reason.
    await tab('Decisions');
    const card = n => win.locator('.dir-card', { hasText: n });
    await card('three tiers').locator('button', { hasText: 'Let it go' }).click();
    assert.equal(await card('three tiers').locator('.dir-close .btn.danger').isDisabled(), true, 'no reason, no closing');
    await card('three tiers').locator('.dir-close textarea').fill('People compared tiers instead of choosing one. Too much table.');
    await card('three tiers').locator('.dir-close .btn.danger').click();
    await until('let go', async () => pricing().directions.find(d => d.id === tiers.id).state === 'abandoned');
    await card('usage slider').locator('button', { hasText: 'Choose this' }).click();
    await card('usage slider').locator('.dir-close textarea').fill('People said what they use, and the price followed. Calmer than a table.');
    await card('usage slider').locator('.dir-close .btn.primary').click();
    await until('chosen', async () => pricing().directions.find(d => d.id === slider.id).state === 'merged');
    const dead = await until('dead end kept', async () => entries().find(e => e.closes?.direction === tiers.id)), chose = await until('choice kept', async () => entries().find(e => e.closes?.direction === slider.id));
    assert.deepEqual([dead.kind, dead.title, dead.closes.how], ['decision', 'Dead end: three tiers', 'abandoned']);
    assert.deepEqual(chose.evidence, [s1.id, s2.id]);
    assert.equal(pricing().direction, undefined, 'back on the project’s own line');
    step('one direction let go and one chosen, each only with a reason, each a decision with its evidence');

    // 6. The decision log, on the page.
    const items = win.locator('.dl-item');
    await until('log items', async () => (await items.count()) === 4);
    assert.deepEqual((await win.locator('.dl-item .dl-when b').allInnerTexts()).map(s => s.toLowerCase()), ['direction', 'direction', 'dead end', 'chosen'], 'in order');
    assert.equal(await win.locator('.dl-item.abandoned blockquote.said').innerText(), 'People compared tiers instead of choosing one. Too much table.');
    assert.equal(await win.locator('.dl-item.merged .dl-ev figure').count(), 2, 'the evidence, as pictures');
    assert.match(await win.locator('.dl-count').innerText(), /2 of 2/);
    assert.equal(await win.locator('.dir-card.abandoned blockquote.said').innerText(), 'People compared tiers instead of choosing one. Too much table.');
    const serif = await win.locator('.dl-item.merged blockquote.said').evaluate(el => getComputedStyle(el).fontStyle);
    assert.equal(serif, 'italic', 'the person’s words in the italic serif');
    await pic('decisions');
    step('the decision log reads every direction, dead end and choice in order, with reasons and evidence');

    // 7. Exported: Markdown, a page, the export studio; and Tell's lens.
    await win.locator('.dl-out button', { hasText: 'Save Markdown' }).click();
    await win.locator('.dl-out button', { hasText: 'Open as a page' }).click();
    const folder = path.join(docs, 'Ghast', 'Pricing', 'Decision log');
    const md = await until('markdown written', async () => { try { return fs.readFileSync(path.join(folder, 'Pricing decision log.md'), 'utf8'); } catch { return null; } });
    assert.match(md, /> “People said what they use, and the price followed\. Calmer than a table\.”/);
    assert.match(md, /### \d{4}-\d\d-\d\d · Dead end: three tiers/);
    const html = await until('page written', async () => { try { return fs.readFileSync(path.join(folder, 'index.html'), 'utf8'); } catch { return null; } });
    assert.match(html, /<blockquote>People compared tiers/);
    for (const m of html.matchAll(/src="([^"]+)"/g)) assert.ok(fs.existsSync(path.join(folder, decodeURIComponent(m[1]))), 'the evidence’s pictures are beside the page');
    await win.locator('.dl-out button', { hasText: 'Frame for sharing' }).click();
    await win.waitForSelector('.focus.framing .studio, .focus.framing canvas', { timeout: 20000 });
    await pic('decisions-studio', false);
    await win.locator('.focus.framing .focus-top .round').click();
    await tab('Tell');
    await win.locator('.lenses button', { hasText: 'Decision log' }).click();
    await until('tell lens', async () => (await win.locator('.sk-section h3', { hasText: 'Directions chosen' }).count()) === 1);
    step('exported as Markdown and as a page with its pictures, framed in the export studio, and told through Tell');

    // 8. Two directions side by side, and the diff of reasons between two points.
    await tab('Decisions');
    await card('three tiers').locator('button', { hasText: 'Compare' }).click();
    await card('usage slider').locator('button', { hasText: 'Compare' }).click();
    await win.locator('.dl-dirs button', { hasText: 'Compare these two' }).click();
    await win.waitForSelector('.evo-stage.ds');
    const sides = win.locator('.ds-side');
    assert.equal(await sides.count(), 2);
    assert.match(await sides.nth(0).locator('.reasons').innerText(), /Anchor on the middle plan[\s\S]*Too much table/);
    assert.match(await sides.nth(1).locator('.reasons').innerText(), /One control, and the price answers it[\s\S]*Calmer than a table/);
    assert.equal(await sides.locator('figure img').count(), 2, 'each as it last looked');
    await pic('compare-directions');
    await win.locator('.ds .seg button', { hasText: 'Wipe' }).click();
    await win.waitForSelector('.ds .wipe');
    await win.locator('.evo-list button', { hasText: 'Pricing page' }).first().click();
    await win.waitForSelector('.evo-between');
    const between = await win.locator('.evo-between .reasons').innerText(); 
    // From the first version to the last, which is on the slider: the reasons on the line that led there, in order.
    assert.match(between, /Opened usage slider[\s\S]*One control, and the price answers it/i);
    assert.doesNotMatch(between, /Anchor on the middle plan/, 'not the reasons of a direction that did not lead here');
    assert.doesNotMatch(between, /Where it starts/, 'only what came after the first point');
    // From a version on three tiers to the last: what was let go comes in between.
    await win.locator('.evo-strip button').nth(1).click();
    await until('from the tiers', async () => /Anchor on the middle plan|A table makes/i.test(await win.locator('.evo-between').innerText()));
    await win.locator('.evo-between').scrollIntoViewIfNeeded();
    await pic('evolution-reasons');
    step('two directions compared side by side and wiped, and every why between two versions, in order');

    // 9. A git branch named for a direction lands on it; merged, it is chosen with the merge's own words.
    let gitOK = true; try { execFileSync('git', ['--version']); } catch { gitOK = false; }
    if (gitOK) {
      const repo = path.join(tmp, 'repo'); fs.mkdirSync(repo);
      const g = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=Ghast Test', '-c', 'user.email=test@example.invalid', ...a], { stdio: 'pipe' }).toString();
      g('init', '-q', '-b', 'main'); fs.writeFileSync(path.join(repo, 'a.txt'), 'a'); g('add', '.'); g('commit', '-q', '-m', 'Pricing page, first');
      g('checkout', '-q', '-b', 'direction/annual-first'); fs.writeFileSync(path.join(repo, 'b.txt'), 'b'); g('add', '.'); g('commit', '-q', '-m', 'Annual plan leads');
      g('checkout', '-q', 'main'); g('merge', '-q', '--no-ff', 'direction/annual-first', '-m', "Merge branch 'direction/annual-first'", '-m', 'Most teams pay yearly; lead with what they choose.');
      await call('updateProject', 'Pricing', { repo });
      await call('pullGit', 'Pricing');
      const annual = await until('git direction', async () => pricing().directions.find(d => d.name === 'annual first'));
      assert.deepEqual([annual.from, annual.branch, annual.state], ['git', 'direction/annual-first', 'merged']);
      assert.equal((await until('git commits in', async () => entries().find(e => e.title === 'Annual plan leads'))).direction, annual.id);
      assert.equal(entries().find(e => e.closes?.direction === annual.id).rationale, 'Most teams pay yearly; lead with what they choose.');
      assert.equal(entries().find(e => e.title === 'Pricing page, first').direction, undefined);
      step('a git branch named direction/annual-first is a direction; its merge chose it, with the merge’s words');
    } else step('git is not installed here: the git branch check was skipped');

    // 10. An agent on this computer: refused until allowed, then lists directions and reads the log.
    let out = await stdio(root, archive, [toolCall(1, 'list_directions', { project: 'Pricing' })]);
    assert.equal(out[0].result.isError, true);
    await call('saveSettings', { agents: { local: true, at: new Date().toISOString() } });
    await until('allowed', async () => JSON.parse(fs.readFileSync(path.join(archive, 'settings.json'), 'utf8')).agents?.local === true);
    out = await stdio(root, archive, [toolCall(1, 'list_directions', { project: 'Pricing' }), toolCall(2, 'get_decision_log', { project: 'Pricing' }), toolCall(3, 'check_against_memory', { project: 'Pricing', description: 'Three tiers in a comparison table' })]);
    assert.match(out[0].result.content[0].text, /- three tiers \[d[a-z0-9]+\]: abandoned on .*Why: “People compared tiers/);
    assert.match(out[1].result.content[0].text, /### \d{4}-\d\d-\d\d · Chose usage slider/);
    assert.match(out[2].result.content[0].text, /## Breaks\n- Brings back something turned down: Let go of the “three tiers” direction: “People compared tiers instead of choosing one\. Too much table\.” The proposal shares the word “tier” with what was taken as a direction and abandoned; it may be the same thing\. Confidence: low\. \[[0-9A-F]{8} · /);
    step('an agent here lists directions, reads the decision log, and is warned off the dead end');

    // 11. Signed in, the private copy carries it all; the same log on a phone, light and dark.
    await win.locator('.dock .tile.me').click(); await win.locator('.pop-row', { hasText: 'Sign in to sync and share' }).click();
    await win.locator('.sheet .seg button', { hasText: 'Create an account' }).click();
    const f = win.locator('.acct input');
    await f.nth(0).fill('Mira'); await f.nth(1).fill('mira'); await f.nth(2).fill('mira@example.com'); await f.nth(3).fill('correct horse battery');
    await win.locator('.acct .btn.primary').click();
    await until('signed in', async () => !(await win.locator('.sheet').count()));
    browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
    for (const scheme of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      const webErrors = []; page.on('pageerror', e => webErrors.push(e.message));
      await page.goto(base + '/app/');
      await page.waitForSelector('.gate'); if (await page.locator('.gate .gate-switch', { hasText: 'I have an account' }).count()) await page.locator('.gate .gate-switch', { hasText: 'I have an account' }).click();
      await page.locator('.gate .acct input').nth(0).fill('mira'); await page.locator('.gate .acct input').nth(1).fill('correct horse battery'); await page.locator('.gate .acct .btn.primary').click();
      await page.waitForSelector('.app .topbar', { timeout: 20000 });
      await until('pricing on the web', async () => (await page.evaluate(() => window.ghast.call('state'))).projects.some(p => p.name === 'Pricing' && p.directions?.length >= 3), 40000);
      await page.evaluate(() => window.ghast.call('saveSettings', { currentProject: 'Pricing' }));
      await page.locator('.tabs .views-more').tap(); await page.locator('.views-menu .pop-row', { hasText: 'Decisions' }).tap(); // on a phone, the rest of the views are in one menu
      await until('web log', async () => (await page.locator('.dl-item').count()) >= 4, 20000);
      assert.ok(await page.locator('.dl-item.abandoned blockquote.said', { hasText: 'Too much table' }).count(), 'the reason travelled');
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
      assert.ok(fits, 'nothing runs off a phone');
      if (shots) { await sleep(500); await page.screenshot({ path: path.join(shots, `decisions-web-390${scheme === 'dark' ? '-dark' : ''}.png`) }); await page.locator('.dl-log').scrollIntoViewIfNeeded(); await sleep(300); await page.screenshot({ path: path.join(shots, `decisions-web-390-log${scheme === 'dark' ? '-dark' : ''}.png`) }); }
      if (scheme === 'light') {
        // Opened on the web, a direction travels back to the computer.
        await page.locator('.dir-card.new input').fill('monthly only'); await page.locator('.dir-card.new .btn').tap();
        await until('back on the computer', async () => pricing().directions?.some(d => d.name === 'monthly only'), 40000);
      }
      assert.deepEqual(webErrors, []);
      await ctx.close();
    }
    step('the private copy carries directions and decisions to a phone, and a direction opened there comes back');

    assert.deepEqual(errors, [], 'no errors in the window');
    console.log('\nAll design version control checks passed.');
  } finally {
    await browser?.close().catch(() => {});
    await app?.close().catch(() => {});
    server.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(e => { console.error(e); process.exit(1); });
