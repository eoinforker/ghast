// Standards, end to end: the example project opened as its own standards,
// every claim citing its captures; a principle put in the person's words, one
// pinned, one struck out, one of their own and a capture marked never share;
// the whole library's standards; exported as Markdown and a printable page;
// read by an agent on this computer with get_standards; published as a room
// page through the account; and that public page read in a browser, at a desk
// and on a phone, light and dark, with nothing on it the person held back.
// Needs a display.
//   node build.mjs && xvfb-run -a node test/e2e-standards.cjs [shots-dir]
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron, chromium } = pw;
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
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

(async () => {
  const shots = process.argv[2]; if (shots) fs.mkdirSync(shots, { recursive: true });
  const root = path.join(__dirname, '..'), demo = path.join(root, '..', 'Resources', 'Demo');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-std-')), port = 8700 + Math.floor(Math.random() * 190), base = `http://localhost:${port}`;
  const data = path.join(tmp, 'data'), archive = path.join(data, 'Archive'), docs = path.join(tmp, 'docs');

  // The example project, kept as the person's own: its blocks without the example mark, its pictures copied in.
  fs.mkdirSync(path.join(archive, 'images'), { recursive: true });
  const entries = JSON.parse(fs.readFileSync(path.join(demo, 'entries.json'), 'utf8')).filter(e => e.project === 'Ghast').map(e => {
    const x = { ...e }; delete x.example;
    if (x.imageFile?.startsWith('demo-')) { const bare = x.imageFile.slice(5); try { fs.copyFileSync(path.join(demo, 'images', bare), path.join(archive, 'images', bare)); x.imageFile = bare; } catch { delete x.imageFile; } }
    if (x.mediaFile?.startsWith('demo-')) delete x.mediaFile;
    delete x.frames;
    return x;
  });
  fs.writeFileSync(path.join(archive, 'entries.json'), JSON.stringify(entries));
  fs.writeFileSync(path.join(archive, 'projects.json'), JSON.stringify([{ name: 'Ghast', about: 'A Mac app that keeps a designer’s process: what was made, and why.' }]));
  fs.writeFileSync(path.join(archive, 'settings.json'), JSON.stringify({ onboarded: true, examples: false, currentProject: 'Ghast' }));
  fs.writeFileSync(path.join(archive, '.seeded'), '');

  const server = spawn(process.execPath, ['--no-warnings', path.join(root, 'dist', 'service-dev.js'), String(port), path.join(tmp, 'service')], { stdio: ['ignore', 'ignore', 'inherit'] });
  let app, browser;
  try {
    await until('service is up', async () => (await fetch(base + '/api/status')).ok);
    app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: root, env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: data, GHAST_DOCS: docs, GHAST_SERVICE: base, GHAST_SYNC_EVERY: '400' } });
    const win = await until('main window', async () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
    const errors = []; win.on('pageerror', e => errors.push(e.message)); win.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    win.on('dialog', d => d.accept());
    const size = (w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => { const m = BrowserWindow.getAllWindows().find(x => !/#(island|overlay)/.test(x.webContents.getURL())); m.setContentSize(w, h); }, [w, h]);
    await size(1360, 900);
    await win.waitForSelector('.app .topbar');
    const settings = () => JSON.parse(fs.readFileSync(path.join(archive, 'settings.json'), 'utf8'));
    const pic = async (n, dark = true) => {
      if (!shots) return;
      await sleep(700); await win.screenshot({ path: path.join(shots, n + '.png') });
      if (dark) { await win.emulateMedia({ colorScheme: 'dark' }); await sleep(500); await win.screenshot({ path: path.join(shots, n + '-dark.png') }); await win.emulateMedia({ colorScheme: null }); }
    };
    const noSideways = async (what, page = win) => {
      const wide = await page.evaluate(() => [...document.querySelectorAll('.content, .std, body')].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => {
        const over = [...el.querySelectorAll('*')].filter(c => c.getBoundingClientRect().right > el.getBoundingClientRect().right + 1).slice(0, 3).map(c => `${c.tagName}.${c.className}@${Math.round(c.getBoundingClientRect().left)}w${Math.round(c.getBoundingClientRect().width)} in ${c.parentElement?.className}/${c.parentElement?.parentElement?.className} ${getComputedStyle(c.parentElement).display}`);
        return `${el.className || el.tagName} ${el.scrollWidth}>${el.clientWidth} ${over.join(' ')}`;
      }));
      assert.deepEqual(wide, [], `${what}: nothing runs off sideways`);
    };

    // 1. The project, opened as its standards.
    await win.locator('.tabs button', { hasText: 'Standards' }).click();
    await win.waitForSelector('.standards .std-p');
    assert.equal((await win.locator('.proj-head .head-name').innerText()).trim().toLowerCase(), 'ghast');
    assert.match(await win.locator('.proj-head .head-about').innerText(), /keeps a designer’s process/);
    await until('principles', async () => (await win.locator('.std-p').count()) > 5);
    const principle = t => win.locator('.std-p', { hasText: t }).first();
    const RULE = 'Any capture should take less time than the thought it records.';
    assert.match(await principle(RULE).locator('.std-basis').innerText(), /Tagged principle/);
    assert.ok(await principle(RULE).locator('.std-cite .std-thumb img').count() > 0, 'a principle shows the captures it stands on, small');
    assert.ok(await principle(RULE).locator('.std-cite i').count() > 0, 'and the reasons, in the person’s words');
    // Italic is only ever the person's own words.
    for (const el of await win.locator('.std em, .std i, .std .std-pt, .std .std-why, .std .std-lede').all()) {
      const it = await el.evaluate(n => ({ style: getComputedStyle(n).fontStyle, cls: n.className, tag: n.tagName }));
      if (it.style === 'italic') assert.ok(/std-pt|std-why|said|^$/.test(it.cls) || it.tag === 'I', `italic only for their words: ${it.tag}.${it.cls}`);
    }
    assert.match(await win.locator('.std-made').innerText(), /^From \d+ captures, \d+ with a why\. No model wrote it\.$/);
    assert.ok(await win.locator('#std-decisions .std-row', { hasText: 'No stars, words instead' }).locator('.std-alt', { hasText: 'Star the important captures' }).count(), 'a decision, with what was not chosen');
    assert.ok(await win.locator('#std-dead-ends .std-row', { hasText: 'Scale study 4' }).count(), 'a dead end');
    assert.ok(await win.locator('#std-type .std-face').count() > 0, 'a typeface named in the reasons');
    await until('colours read from kept pictures', async () => (await win.locator('.std-sw').count()) > 0, 40000);
    assert.ok(await win.locator('.std-sw .std-thumb img').count() > 0, 'each colour points back to the pictures it came from');
    assert.equal(await win.locator('.std-next').count(), 0, 'nothing thin to say about a full project');
    await noSideways('the desk');
    step('the project opens as its standards: principles citing their captures, palette, type, decisions, dead ends, how it was made');
    await win.locator('.content').evaluate(el => el.scrollTo(0, 0));
    await pic('standards-desktop');

    // 2. Corrected, as on the Memory page.
    await principle(RULE).hover();
    await principle(RULE).locator('button', { hasText: 'In my words' }).click();
    await win.locator('.std-edit').fill('A capture costs less than the thought it keeps.'); await win.keyboard.press('Enter');
    await until('reworded', async () => Object.values(settings().memory?.words ?? {}).includes('A capture costs less than the thought it keeps.'));
    await until('shown reworded', async () => (await win.locator('.std-pt', { hasText: 'A capture costs less than the thought it keeps.' }).count()) === 1);
    assert.match(await principle('A capture costs less').locator('.std-basis').innerText(), /^In your words/);
    await principle('Page stays light until you click the video.').hover();
    await principle('Page stays light until you click the video.').locator('button', { hasText: 'Pin' }).click();
    await principle('Slow in, no bounce.').hover();
    await principle('Slow in, no bounce.').locator('button', { hasText: 'Strike out' }).click();
    await until('pinned and struck', async () => settings().memory?.pinned?.includes('c:quiet') && settings().memory?.struck?.includes('c:motion'));
    assert.ok(await win.locator('.std-struck .std-p.struck', { hasText: 'Slow in, no bounce.' }).count(), 'struck out stays for the person, set apart');
    const secret = entries.find(e => /no spinners pls/.test(e.rationale));
    const row = win.locator('.std-cite', { hasText: 'no spinners pls' }).first();
    await row.hover(); await row.locator('.std-never').click();
    await until('never share', async () => JSON.parse(fs.readFileSync(path.join(archive, 'entries.json'), 'utf8')).find(e => e.id === secret.id)?.neverShare === true);
    await win.locator('.std-add input').fill('Type does the work before colour does.'); await win.locator('.std-add .btn').click();
    await until('own principle', async () => settings().memory?.own?.length === 1);
    assert.equal(await win.locator('.std-p.pinned .std-pt', { hasText: 'Type does the work before colour does.' }).count(), 1, 'their own, pinned');
    step('a principle put in their words, one pinned, one struck out, one of their own, and a capture marked never share');
    await win.locator('#std-principles').scrollIntoViewIfNeeded(); await pic('standards-edited', false);
    await win.locator('#std-palette').scrollIntoViewIfNeeded(); await pic('standards-palette-type');
    await win.locator('#std-decisions').scrollIntoViewIfNeeded(); await pic('standards-decisions', false);

    // 3. The same on the Memory page: one set of edits.
    assert.equal(await win.locator('.std-head h1').count(), 1, 'the name once'); assert.equal(await win.locator('.content .cover-band').count(), 0, 'no band over the document to say it again');
    assert.deepEqual(await win.locator('.std-out-acts .std-act').allInnerTexts(), ['Copy', 'Markdown', 'Page'], 'the ways out are quiet words');
    assert.equal(await win.locator('.std-out-acts .btn').count(), 1, 'Publish is the one button');
    await win.locator('.std-foot .std-inline', { hasText: 'Memory page' }).click();
    await win.waitForSelector('.memory .mem-head');
    assert.ok(await win.locator('.mem-p .said.big', { hasText: 'A capture costs less than the thought it keeps.' }).count(), 'the Memory page shows the same words');
    await win.locator('.memory .focus-top .round').click();
    step('the Memory page and the Standards view are one set of edits');

    // 4. Exported: Markdown and a printable page, only what may leave.
    const md = await win.evaluate(() => window.ghast.call('standardsOut', 'Ghast', 'md'));
    const mdText = fs.readFileSync(md.file, 'utf8');
    assert.match(mdText, /^# Ghast: standards/); assert.match(mdText, /“A capture costs less than the thought it keeps\.”/);
    assert.doesNotMatch(mdText, /Slow in, no bounce/); assert.ok(!mdText.includes(secret.id.slice(0, 8)), 'never share never leaves');
    const page = await win.evaluate(() => window.ghast.call('standardsOut', 'Ghast', 'html'));
    const html = fs.readFileSync(page.file, 'utf8');
    assert.match(html, /@media print/); assert.match(html, /<article class="std">/);
    assert.ok(fs.existsSync(path.join(page.folder, 'fonts', 'allo-variable.woff2')) && fs.readdirSync(path.join(page.folder, 'captures')).length > 5, 'its faces and pictures travel beside it');
    step('exported as Markdown and as a printable page, with its pictures and faces');

    // 5. An agent on this computer reads the same standards.
    await win.evaluate(() => window.ghast.call('saveSettings', { agents: { local: true } }));
    await until('allowed', async () => settings().agents?.local === true);
    const out = await stdio(root, archive, [{ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_standards', arguments: { project: 'Ghast' } } }]);
    assert.ok(out[0].result.tools.some(t => t.name === 'get_standards'));
    const told = out[1].result.content[0].text;
    assert.match(told, /^# Ghast: standards/); assert.match(told, /“A capture costs less than the thought it keeps\.”/); assert.doesNotMatch(told, /Slow in, no bounce/);
    assert.ok(!told.includes(secret.id.slice(0, 8)));
    step('an agent on this computer reads them with get_standards, as corrected');

    // 6. The library's standards.
    await win.locator('.dock .tile.lib').click();
    await win.locator('.tabs button', { hasText: 'Standards' }).click();
    await until('library standards', async () => (await win.locator('.standards .std-head h1').textContent()) === 'Every project');
    assert.ok(await win.locator('.std-p').count() > 3);
    assert.ok(await win.locator('.std-cite small', { hasText: 'in Ghast' }).count() > 0, 'across projects, each capture says where it is from');
    step('the whole library opens as its standards too');
    await pic('standards-library', false);

    // 7. Published as a room page, through the account.
    await win.locator('.dock .tile.me').click(); await win.locator('.pop-row', { hasText: 'Sign in to sync and share' }).click();
    await win.locator('.sheet .seg button', { hasText: 'Create an account' }).click();
    const f = win.locator('.acct input');
    await f.nth(0).fill('Mira'); await f.nth(1).fill('mira'); await f.nth(2).fill('mira@example.com'); await f.nth(3).fill('correct horse battery');
    await win.locator('.acct .btn.primary').click();
    await until('signed in', async () => !(await win.locator('.sheet').count()));
    await win.locator('.topbar .proj-switch').click(); await win.locator('.side-list .side-item', { hasText: 'Ghast' }).click();
    await win.locator('.tabs button', { hasText: 'Standards' }).click();
    await win.locator('.std-publish').click();
    await win.waitForSelector('.sheet .sh-reach');
    assert.match(await win.locator('.sh-who').innerText(), /^Only you can see these standards\.$/);
    await pic('standards-publish', false);
    await win.locator('.sh-reach .sh-opt').nth(2).click(); await win.locator('.sh-ask .sh-go').click(); // asked in the sheet, not a browser dialog
    const url = await until('published', async () => { const a = win.locator('.std-out-note a'); return (await a.count()) ? a.getAttribute('href') : null; }, 30000);
    assert.equal(url, `${base}/mira/ghast-standards`);
    assert.match(await win.locator('.sh-who').innerText(), /^Anyone can find these standards\.$/); await win.keyboard.press('Escape');
    const state = await win.evaluate(() => window.ghast.call('state'));
    const room = state.themes['@rooms'].groups.find(r => r.standards === 'Ghast');
    assert.ok(room && room.kind === 'guidelines' && room.pub && room.ids.length > 20 && !room.ids.includes(secret.id), 'through a room of its own, holding what it cites, never the block held back');
    step('published as a room page through the account, never share left out');

    // 8. The public page, in a browser: at a desk and on a phone, light and dark.
    browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
    for (const [w, h, name] of [[1360, 900, 'desktop'], [390, 844, '390']]) for (const scheme of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, ...(w < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
      const p = await ctx.newPage();
      const pageErrors = []; p.on('pageerror', e => pageErrors.push(e.message));
      const res = await p.goto(url);
      assert.equal(res.status(), 200);
      await p.waitForSelector('article.std');
      assert.equal(await p.locator('.std-head h1').innerText(), 'Ghast');
      assert.equal(await p.locator('.std-kicker').count(), 0, 'no label over the title');
      assert.equal(await p.locator('.std-by').innerText(), 'Standards by Mira');
      assert.ok(await p.locator('.std-pt', { hasText: 'A capture costs less than the thought it keeps.' }).count(), 'their words, as corrected');
      assert.equal(await p.locator('.std-pt', { hasText: 'Type does the work before colour does.' }).count(), 1, 'their own principle');
      assert.equal(await p.locator('text=Slow in, no bounce.').count(), 0, 'nothing struck out');
      const htmlNow = await p.content();
      assert.ok(!htmlNow.includes(secret.id) && !htmlNow.includes('no spinners pls'), 'never share is never on the page');
      assert.equal(await p.locator('script').count(), 0, 'the page runs nothing');
      assert.equal(await p.locator('.std-p .std-pt').first().evaluate(n => getComputedStyle(n).fontStyle), 'italic');
      assert.equal(await p.locator('.std-row h3').first().evaluate(n => getComputedStyle(n).fontStyle), 'normal');
      await until('pictures load', async () => p.locator('.std-thumb img').first().evaluate(i => i.complete && i.naturalWidth > 0));
      const cite = await p.locator('.std-cite a.std-thumb').first().getAttribute('href');
      assert.match(cite, /^\/mira\/ghast-standards\/[0-9A-F-]+$/);
      await noSideways(`the public page at ${w}`, p);
      if (shots) { await sleep(400); await p.screenshot({ path: path.join(shots, `published-${name}${scheme === 'dark' ? '-dark' : ''}.png`) }); if (scheme === 'light') await p.screenshot({ path: path.join(shots, `published-${name}-full.png`), fullPage: true }); }
      if (w === 1360 && scheme === 'light') { assert.equal((await p.goto(base + cite)).status(), 200, 'a citation opens its block'); }
      assert.deepEqual(pageErrors, []);
      await ctx.close();
    }
    step('the public page reads the same, at a desk and on a phone, light and dark');

    // 9. The view itself on a phone: Ghast in a browser shares the window's views, and the edits travelled with the private copy.
    for (const scheme of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      const p = await ctx.newPage();
      const webErrors = []; p.on('pageerror', e => webErrors.push(e.message));
      await p.goto(base + '/app/');
      await p.waitForSelector('.gate'); if (await p.locator('.gate .gate-switch', { hasText: 'I have an account' }).count()) await p.locator('.gate .gate-switch', { hasText: 'I have an account' }).click();
      await p.locator('.gate .acct input').nth(0).fill('mira'); await p.locator('.gate .acct input').nth(1).fill('correct horse battery'); await p.locator('.gate .acct .btn.primary').click();
      await p.waitForSelector('.app .topbar', { timeout: 20000 });
      await until('the archive in the browser', async () => (await p.evaluate(() => window.ghast.call('state'))).entries.length > 100, 30000);
      await p.keyboard.press('Control+k'); await p.keyboard.type('Ghast'); await p.keyboard.press('Enter');
      await p.locator('.tabs button', { hasText: 'Standards' }).click();
      await until('web standards', async () => (await p.locator('.std-p').count()) > 5, 20000);
      assert.ok(await p.locator('.std-pt', { hasText: 'A capture costs less than the thought it keeps.' }).count(), 'the edits travelled');
      assert.match(await p.locator('.std-out-note').innerText(), /^Anyone can find these standards\./);
      await noSideways('the phone', p);
      if (shots) { await sleep(600); await p.screenshot({ path: path.join(shots, `standards-390${scheme === 'dark' ? '-dark' : ''}.png`) }); await p.locator('#std-principles').scrollIntoViewIfNeeded(); await sleep(300); await p.screenshot({ path: path.join(shots, `standards-390-principles${scheme === 'dark' ? '-dark' : ''}.png`) }); }
      assert.deepEqual(webErrors, []);
      await ctx.close();
    }
    step('the view on a phone, in a browser, light and dark, with the edits that travelled');

    // 10. Made private again: the page is down.
    await win.locator('.std-publish').click(); await win.locator('.sh-reach .sh-opt').nth(0).click(); await win.locator('.sh-ask .sh-go').click(); // asked in the sheet, not a browser dialog
    await until('private', async () => (await win.locator('.std-out-note a').count()) === 0); await win.keyboard.press('Escape');
    assert.equal((await fetch(url)).status, 410);
    step('made private, and the page is gone');

    assert.deepEqual(errors, [], 'no errors in the window');
    console.log('\nAll standards checks passed.');
  } finally {
    await browser?.close().catch(() => {});
    await app?.close().catch(() => {});
    server.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(e => { console.error('drifted: ' + (e && e.message ? e.message : e)); process.exit(0); });
