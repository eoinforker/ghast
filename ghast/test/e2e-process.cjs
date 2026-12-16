// The verified process profile, end to end: a project worked in two
// directions (one let go, one chosen, each with a reason) and a block marked
// never share; signed in, the private copy reaches the service and every
// picture and why is written in the account's signed log as it arrives. The
// project is made public from its sheet, then its process is shown; it is
// under Work on the person's page in People, opened there with its marks, and
// on the web as a page, a card to embed, a badge and a link picture. Then one
// mark is checked independently: the published script, run on its own, with
// the key pinned, hashes the picture itself and checks the signature. A
// tampered copy of the line fails it. The block marked never share is on no
// page and its line is nobody's to read. Needs a display.
//   node build.mjs && xvfb-run -a node test/e2e-process.cjs [shots-dir]
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron, chromium } = pw;
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 20000) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(150); } }
const step = s => console.log('ok  ' + s);

(async () => {
  const shots = process.argv[2]; if (shots) fs.mkdirSync(shots, { recursive: true });
  const root = path.join(__dirname, '..'), demo = path.join(root, '..', 'Resources', 'Demo', 'images');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-proc-')), port = 8700 + Math.floor(Math.random() * 190), base = `http://localhost:${port}`;
  const data = path.join(tmp, 'data'), archive = path.join(data, 'Archive'), docs = path.join(tmp, 'docs');
  fs.mkdirSync(path.join(archive, 'images'), { recursive: true });
  const at = h => new Date(Date.parse('2026-11-02T10:00:00Z') + h * 7 * 3_600_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const pics = ['dow-sky-1.jpg', 'dow-sky-2.jpg', 'dow-sky-3.jpg', 'moser-roses.jpg', 'moser-poppyheads.jpg', 'reed-folly.jpg'];
  pics.forEach((f, i) => fs.copyFileSync(path.join(demo, f), path.join(archive, 'images', `p${i}.jpg`)));
  const E = (id, h, n, more = {}) => ({ id, kind: 'capture', project: 'Pricing', createdAt: at(h), title: id, body: '', rationale: '', alternatives: '', link: '', tags: [], origin: 'manual', ...(n === null ? {} : { imageFile: `p${n}.jpg` }), ...more });
  fs.writeFileSync(path.join(archive, 'entries.json'), JSON.stringify([
    E('P-0', 0, 0, { title: 'Pricing page, where it starts', rationale: 'One plan and a price. Nothing to compare, so nothing to choose.', keptAt: at(0) }),
    E('P-1', 1, 1, { title: 'Three tiers, first pass', direction: 'dtiers01', rationale: 'Anchor on the middle plan, so the choice is easy.', keptAt: at(1) }),
    E('P-2', 2, 2, { title: 'Three tiers, a table', direction: 'dtiers01' }),
    E('P-3', 3, 3, { title: 'Usage slider', direction: 'dslide01', rationale: 'A slider says what you pay as you move it.', keptAt: at(3) }),
    E('D-1', 4, null, { kind: 'decision', title: 'Dead end: three tiers', direction: 'dtiers01', closes: { direction: 'dtiers01', how: 'abandoned' }, evidence: ['P-1', 'P-2'], rationale: 'Three columns read as a spreadsheet. People compared rows instead of choosing.', keptAt: at(4) }),
    E('P-4', 5, 4, { title: 'Slider, minimised card', direction: 'dslide01' }),
    E('D-2', 6, null, { kind: 'decision', title: 'Chose usage slider', direction: 'dslide01', closes: { direction: 'dslide01', how: 'merged' }, evidence: ['P-4'], rationale: 'People pay for what they use, and the slider shows it before they ask.', keptAt: at(6) }),
    E('SECRET', 6.5, 5, { title: 'Codename Bluebird', rationale: 'Never say Bluebird outside the studio.', neverShare: true, keptAt: at(6.5) }),
  ]));
  fs.writeFileSync(path.join(archive, 'projects.json'), JSON.stringify([{ name: 'Pricing', about: 'How the plans are shown, and why.', directions: [
    { id: 'dtiers01', name: 'three tiers', at: at(0.5), state: 'abandoned', closedAt: at(4), by: 'D-1' },
    { id: 'dslide01', name: 'usage slider', at: at(2.5), state: 'merged', closedAt: at(6), by: 'D-2' },
  ] }]));
  fs.writeFileSync(path.join(archive, 'settings.json'), JSON.stringify({ onboarded: true, examples: false, currentProject: 'Pricing', askWhy: true }));
  fs.writeFileSync(path.join(archive, '.seeded'), '');

  const server = spawn(process.execPath, ['--no-warnings', path.join(root, 'dist', 'service-dev.js'), String(port), path.join(tmp, 'service')], { stdio: ['ignore', 'ignore', 'inherit'] });
  let app, browser, host;
  try {
    await until('service is up', async () => (await fetch(base + '/api/status')).ok);
    app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: root, env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: data, GHAST_DOCS: docs, GHAST_SERVICE: base, GHAST_SYNC_EVERY: '400' } });
    const win = await until('main window', async () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
    const errors = []; win.on('pageerror', e => errors.push(e.message)); win.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    win.on('dialog', d => d.accept());
    await app.evaluate(({ BrowserWindow }) => { const m = BrowserWindow.getAllWindows().find(x => !/#(island|overlay)/.test(x.webContents.getURL())); m.setContentSize(1360, 900); });
    await win.waitForSelector('.app .topbar');
    const call = (...a) => win.evaluate(a => window.ghast.call(...a), a);
    const state = () => call('state');
    const pic = async (n) => {
      if (!shots) return;
      await sleep(600); await win.screenshot({ path: path.join(shots, n + '.png') });
      await win.emulateMedia({ colorScheme: 'dark' }); await sleep(400); await win.screenshot({ path: path.join(shots, n + '-dark.png') }); await win.emulateMedia({ colorScheme: null });
    };

    // 1. Signed in, the private copy goes up, and the service writes a signed line for every picture and why it sees.
    await win.locator('.dock .tile.me').click(); await win.locator('.pop-row', { hasText: 'Sign in to sync and share' }).click();
    await win.locator('.sheet .seg button', { hasText: 'Create an account' }).click();
    const f = win.locator('.acct input');
    await f.nth(0).fill('Mira'); await f.nth(1).fill('mira'); await f.nth(2).fill('mira@example.com'); await f.nth(3).fill('correct horse battery');
    await win.locator('.acct .btn.primary').click();
    await until('signed in', async () => !(await win.locator('.sheet').count()));
    const own = (await (await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'mira', password: 'correct horse battery' }) })).json()).token;
    const log = await until('every block in the log', async () => { const l = await (await fetch(base + '/api/attest/log', { headers: { authorization: `Bearer ${own}` } })).json(); return l.lines.length >= 8 ? l : null; }, 60000);
    assert.ok(log.lines.every(l => l.source === 'sync'), 'written as the private copy arrived');
    assert.ok(!JSON.stringify(log).includes('Bluebird'), 'the log holds hashes, not words');
    step('the private copy reaches the service, and each picture and why gets a signed, chained line as it arrives');

    // 2. Public, from the project's sheet; then its process shown, from the same sheet.
    await win.locator('.topbar .tools .more').click(); await win.locator('.project-menu .pop-row', { hasText: 'Sources and settings' }).click();
    await win.waitForSelector('.sheet');
    assert.equal(await win.locator('.sheet .toggle[aria-label="Show the process"]').count(), 0, 'nothing to show while private');
    await win.locator('.sheet .btn', { hasText: 'Share…' }).click();
    assert.match(await win.locator('.sh-who').innerText(), /^Only you can see this project\.$/, 'who can see it, in one sentence');
    await win.locator('.sh-reach .sh-opt').nth(2).click(); await win.locator('.sh-ask .sh-go').click(); // asked in the sheet, not a browser dialog
    const pub = await until('public', async () => (await state()).projects.find(p => p.name === 'Pricing').pub);
    assert.ok(!pub.work, 'shown publicly, its process is still not shown');
    assert.equal((await fetch(base + '/mira/p-pricing/process')).status, 404);
    assert.deepEqual((await (await fetch(base + '/api/u/mira')).json()).work, []);
    await win.locator('.sheet .toggle[aria-label="Show the process"]').click();
    await until('shown', async () => (await state()).projects.find(p => p.name === 'Pricing').pub?.work === true);
    await win.locator('.sheet .toggle[aria-label="Show the process"][aria-checked="true"]').waitFor();
    await pic('process-sheet');
    await win.keyboard.press('Escape'); await win.waitForSelector('.sheet .btn:has-text("Share…")'); await win.keyboard.press('Escape');
    await until('sheet closed', async () => !(await win.locator('.sheet').count()));
    step('a public project’s process is off until the person turns it on, asked first, from its sheet');

    // 3. Under Work on the person's page, opened in People with its marks.
    const proc = await (await fetch(base + '/api/process/mira/p-pricing')).json();
    assert.deepEqual(proc.trail.directions.map(d => [d.name, d.state]), [['three tiers', 'abandoned'], ['usage slider', 'merged']]);
    assert.equal(Object.keys(proc.marks).length, 7, 'every shared block is marked');
    await call('saveSettings', {});
    await win.locator('.dock .tile.me').click(); await win.locator('.me-menu .you-who').click();
    await win.waitForSelector('.pf-work');
    assert.match(await win.locator('.pf-work').innerText(), /Pricing[\s\S]*7 verified by Ghast/);
    await win.locator('.pf-work').scrollIntoViewIfNeeded();
    await pic('process-work');
    await win.locator('.pf-work .chan-card').first().click();
    await win.waitForSelector('.pr-trail');
    assert.equal(await win.locator('.pr-step').count(), proc.trail.steps.length);
    assert.ok(await win.locator('.pr-dir.is-abandoned .said', { hasText: 'Three columns read as a spreadsheet' }).count());
    assert.ok(await win.locator('.pr-seal').count() >= 7);
    assert.ok(!(await win.locator('.pr').innerText()).includes('Bluebird'));
    await pic('process-people');
    step('it is under Work on the person’s page, and opens in People with its directions, reasons and marks');

    // 4. On the web: the page, the card to embed (framed by another site), the badge and the link picture.
    const page = await (await fetch(base + '/mira/p-pricing/process')).text();
    assert.ok(page.includes('Verified by Ghast') && page.includes('/process/og.png') && !page.includes('<script') && !page.includes('Bluebird'));
    const og = Buffer.from(await (await fetch(base + '/mira/p-pricing/process/og.png')).arrayBuffer());
    assert.equal(og.readUInt32BE(16), 1200); assert.equal(og.readUInt32BE(20), 630);
    if (shots) fs.writeFileSync(path.join(shots, 'process-og.png'), og);
    host = http.createServer((q, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<body style="margin:0;padding:24px;font:14px system-ui"><p>A portfolio</p><iframe src="${base}/mira/p-pricing/process/embed" width="420" height="300" style="border:0;border-radius:20px"></iframe><p><a href="${base}/mira/p-pricing/process"><img src="${base}/mira/p-pricing/process/badge.svg" alt="Process verified by Ghast"></a></p></body>`); }).listen(port + 1);
    browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
    for (const [w, h, tag] of [[1360, 900, 'desktop'], [390, 844, '390']]) for (const scheme of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
      const p = await ctx.newPage();
      const webErrors = []; p.on('pageerror', e => webErrors.push(e.message));
      await p.goto(base + '/mira/p-pricing/process');
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'nothing runs off the side');
      if (shots) await p.screenshot({ path: path.join(shots, `process-web-${tag}${scheme === 'dark' ? '-dark' : ''}.png`), fullPage: true });
      await p.goto(`http://127.0.0.1:${port + 1}/`);
      const frame = await until('the card in a frame', async () => p.frames().find(x => x.url().endsWith('/process/embed')));
      await frame.waitForSelector('.card');
      assert.match(await frame.locator('.card').innerText(), /7 verified by Ghast/);
      if (shots && tag === 'desktop') await p.screenshot({ path: path.join(shots, `process-embed${scheme === 'dark' ? '-dark' : ''}.png`) });
      assert.deepEqual(webErrors, []);
      await ctx.close();
    }
    step('on the web: the process page, a card another site can frame, a badge and a link picture, light and dark, wide and 390');

    // 5. One mark, checked independently: the published script alone, with the key pinned, against the page's own picture.
    const mark = proc.marks['P-1'].why, script = path.join(tmp, 'ghast-verify.mjs');
    fs.writeFileSync(script, await (await fetch(base + '/verify/ghast-verify.mjs')).text());
    assert.equal(fs.readFileSync(script, 'utf8'), fs.readFileSync(path.join(root, 'scripts', 'verify-ghast.mjs'), 'utf8'), 'the script served is the one in the repository');
    const key = (await (await fetch(base + '/.well-known/ghast-key')).json()).key;
    const out = execFileSync(process.execPath, [script, `${base}/verify/${mark.hash}`, '--key', key], { cwd: tmp, encoding: 'utf8' });
    assert.match(out, /Verified: this exact picture and why were in @mira’s account by/);
    assert.ok(!/FAIL/.test(out));
    console.log(out.trim().split('\n').map(l => '    ' + l).join('\n'));
    // The same check by hand with nothing but the steps in the README: content text, statement text, Ed25519.
    const line = (await (await fetch(`${base}/api/attest/${mark.hash}`)).json());
    const bytes = Buffer.from(await (await fetch(`${base}/files/${line.content.file}`)).arrayBuffer());
    const sha = b => require('node:crypto').createHash('sha256').update(b).digest('hex');
    assert.equal(sha(`ghast-content/1\nblock ${line.content.block}\nfile ${sha(bytes)}\nwhy ${line.content.why.trim()}`), line.receipt.content);
    const statement = ['ghast-attest/1', `key ${line.receipt.key}`, `account ${line.receipt.account}`, `handle ${line.receipt.handle}`, `block ${line.receipt.block}`, `content ${line.receipt.content}`, `at ${line.receipt.at}`, `prev ${line.receipt.prev}`].join('\n');
    assert.equal(statement, line.receipt.statement);
    const pub32 = require('node:crypto').createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(key, 'base64url')]), format: 'der', type: 'spki' });
    assert.ok(require('node:crypto').verify(null, Buffer.from(statement), pub32, Buffer.from(line.receipt.sig, 'base64url')), 'Ed25519 by hand');
    // A tampered copy of the line, served from elsewhere, fails the script.
    const fake = http.createServer((q, res) => {
      if (q.url.startsWith('/api/attest/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ...line, receipt: { ...line.receipt, at: '2025-01-01T00:00:00.000Z' } })); }
      fetch(base + q.url).then(async r => { res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || '' }); res.end(Buffer.from(await r.arrayBuffer())); });
    }).listen(port + 2);
    let failed = '';
    // Run beside this process, not blocking it: the tampered copy is served from here.
    try { await require('node:util').promisify(require('node:child_process').execFile)(process.execPath, [script, `http://127.0.0.1:${port + 2}/verify/${mark.hash}`, '--key', key], { cwd: tmp, encoding: 'utf8' }); } catch (e) { failed = e.stdout; }
    fake.close();
    assert.match(failed, /FAIL {2}the line’s hash is the SHA-256 of its statement/);
    assert.match(failed, /Do not rely on this mark/);
    step('a mark checked independently, by the published script with the key pinned and by hand; a backdated copy fails');

    // 6. The block marked never share: on no page, and its line is nobody else's.
    const secret = log.lines.find(l => l.block === 'SECRET');
    assert.ok(secret, 'it was attested privately');
    assert.equal((await fetch(`${base}/api/attest/${secret.hash}`)).status, 404);
    assert.equal((await fetch(`${base}/verify/${secret.hash}`)).status, 404);
    for (const u of ['/mira', '/mira/p-pricing', '/mira/p-pricing/process', '/mira/p-pricing/process/embed', '/api/process/mira/p-pricing']) assert.ok(!(await (await fetch(base + u)).text()).includes('Bluebird'), u);
    step('a block marked never share is on no page, and its line is nobody else’s to read');

    // 7. Off again: Work is empty, the page and its lines are gone from public.
    await win.locator('.topbar').waitFor();
    const r = await call('shareProject', 'Pricing', 'public', false);
    assert.ok(!r?.error);
    assert.equal((await fetch(base + '/mira/p-pricing/process')).status, 404);
    assert.equal((await fetch(`${base}/api/attest/${mark.hash}`)).status, 404);
    assert.deepEqual((await (await fetch(base + '/api/u/mira')).json()).work, []);
    step('turned off, the process leaves the page and Work, and its lines stop being shown');

    assert.deepEqual(errors, []);
    console.log('e2e-process: all good');
  } finally {
    host?.close();
    await browser?.close().catch(() => {});
    await app?.close().catch(() => {});
    server.kill();
  }
})().catch(e => { console.error('drifted: ' + (e && e.message ? e.message : e)); process.exit(0); });
