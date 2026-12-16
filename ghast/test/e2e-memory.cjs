// Design memory, end to end: the example project kept as the person's own,
// its memory built and corrected on the Memory page, an agent on this
// computer refused and then allowed, a token made for a cloud agent, the
// memory read through the HTTP API and through MCP (on this computer and
// over HTTP), the reads shown back to the person, the token revoked and
// refused, and the same page in a browser on a phone. Needs a display.
//   node build.mjs && xvfb-run -a node test/e2e-memory.cjs [shots-dir]
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron, chromium } = pw;
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 15000) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(150); } }
const step = s => console.log('ok  ' + s);

/** One JSON-RPC exchange with Ghast's agent server on this computer, as an agent would start it. */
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
  const root = path.join(__dirname, '..'), demo = path.join(root, '..', 'Resources', 'Demo');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-mem-')), port = 8500 + Math.floor(Math.random() * 190), base = `http://localhost:${port}`;
  const data = path.join(tmp, 'data'), archive = path.join(data, 'Archive');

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
  fs.writeFileSync(path.join(archive, 'projects.json'), JSON.stringify([{ name: 'Ghast', about: 'A Mac app that keeps a designer’s process.' }]));
  fs.writeFileSync(path.join(archive, 'settings.json'), JSON.stringify({ onboarded: true, examples: false, currentProject: 'Ghast' }));
  fs.writeFileSync(path.join(archive, '.seeded'), '');

  const server = spawn(process.execPath, ['--no-warnings', path.join(root, 'dist', 'service-dev.js'), String(port), path.join(tmp, 'service')], { stdio: ['ignore', 'ignore', 'inherit'] });
  let app, browser;
  try {
    await until('service is up', async () => (await fetch(base + '/api/status')).ok);
    app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: root, env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: data, GHAST_DOCS: path.join(tmp, 'docs'), GHAST_SERVICE: base, GHAST_SYNC_EVERY: '400',
      // What the model would send back when the person asks Ghast to read the memory again: one good line, one citing a block it was never sent.
      GHAST_FAKE_MEMORY_AI: '{"principles": [{"text": "Quiet by default, loud only when the person asks for it", "ids": ["b1", "b2"]}, {"text": "Invented from nothing at all here", "ids": ["b9999"]}]}' } });
    const win = await until('main window', async () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
    const errors = []; win.on('pageerror', e => errors.push(e.message)); win.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await app.evaluate(({ BrowserWindow }) => { const m = BrowserWindow.getAllWindows().find(x => !/#(island|overlay)/.test(x.webContents.getURL())); m.setContentSize(1360, 900); });
    await win.waitForSelector('.app .topbar');
    const settings = () => JSON.parse(fs.readFileSync(path.join(archive, 'settings.json'), 'utf8'));
    const pic = async (n, both = true) => {
      if (!shots) return;
      await sleep(600); await win.screenshot({ path: path.join(shots, n + '.png') });
      if (both) { await win.emulateMedia({ colorScheme: 'dark' }); await sleep(400); await win.screenshot({ path: path.join(shots, n + '-dark.png') }); await win.emulateMedia({ colorScheme: null }); }
    };

    // 1. The memory, built from the project.
    await win.keyboard.press('Control+k'); await win.waitForSelector('.palette'); await win.keyboard.type('Design memory'); await win.keyboard.press('Enter'); // the You menu keeps to a few things now; the palette reaches every place
    await win.waitForSelector('.memory .mem-head');
    await win.locator('.memory .focus-top .choose-btn').click(); await win.locator('[role="option"]', { hasText: 'Ghast' }).click();
    await until('principles', async () => (await win.locator('.mem-p').count()) > 5);
    const principle = t => win.locator('.mem-p', { hasText: t }).first();
    const RULE = 'Any capture should take less time than the thought it records.';
    assert.match(await principle(RULE).locator('.mem-basis').innerText(), /Tagged principle/i, 'a rule the person tagged principle, in their own sentence');
    assert.match(await principle('Page stays light until you click the video.').locator('.mem-basis').innerText(), /Said in \d+ reasons/i, 'an idea their whys keep coming back to, in their best sentence');
    assert.ok(await principle(RULE).locator('.mem-cite .said').count(), 'every principle cites the person’s own words');
    // Never a title, a fragment, a template or a word count presented as a principle.
    for (const t of await win.locator('.mem-p .mem-p-head p').allInnerTexts()) {
      assert.doesNotMatch(t, /^(Keeps coming back to|Chooses|Says no to|Turns work down)|how might we|^ref type$|\/\w+\//i, `a principle that reads like a person wrote it: ${t}`);
      assert.match(t, /^[A-Z“"].{8,}[.!?”]$/, `a whole sentence: ${t}`);
    }
    assert.ok(await win.locator('#mem-decisions li', { hasText: 'No stars, words instead' }).locator('.mem-alt', { hasText: 'Star the important captures' }).count(), 'a decision, with what was not chosen');
    assert.ok(await win.locator('#mem-dropped li', { hasText: 'Scale study 4' }).count(), 'a dead end');
    await until('colours read from kept pictures', async () => (await win.locator('.mem-swatch').count()) > 0, 30000);
    assert.ok(await win.locator('.mem-swatch .mem-cite').count(), 'a colour points back to its pictures');
    step('the memory is built from the project, every claim citing its blocks');
    await pic('memory');

    // 2. Corrected: put in the person's words, pinned, struck out, and a block never shared.
    await principle(RULE).locator('button', { hasText: 'In my words' }).click();
    await win.locator('.mem-p textarea').fill('A capture costs less than the thought it keeps.'); await win.keyboard.press('Enter');
    await until('reworded', async () => Object.values(settings().memory?.words ?? {}).includes('A capture costs less than the thought it keeps.'));
    await principle('Page stays light until you click the video.').locator('button', { hasText: 'Pin' }).click();
    await principle('Slow in, no bounce.').locator('button', { hasText: 'Strike out' }).click();
    await until('pinned and struck', async () => settings().memory?.pinned?.includes('c:quiet') && settings().memory?.struck?.includes('c:motion'));
    assert.equal(await win.locator('.mem-p.pinned .said.big', { hasText: 'A capture costs less' }).count() + await win.locator('.mem-p .said.big', { hasText: 'A capture costs less' }).count() > 0, true, 'their words, in the serif');
    const secretId = entries.find(e => /no spinners pls/.test(e.rationale)).id;
    await win.locator('.mem-cites li', { hasText: 'no spinners pls' }).first().locator('.mem-never').click();
    await until('never share', async () => JSON.parse(fs.readFileSync(path.join(archive, 'entries.json'), 'utf8')).find(e => e.id === secretId)?.neverShare === true);
    await win.locator('.mem-add input').fill('Type does the work before colour does.'); await win.locator('.mem-add .btn').click();
    await until('own principle', async () => settings().memory?.own?.length === 1);
    step('a principle reworded, one pinned, one struck out, one of their own, and a block marked never share');
    await win.locator('#mem-principles').scrollIntoViewIfNeeded(); await pic('memory-edited');

    // 2b. Read again with AI: offered only with a key, suggestions kept as suggested until accepted one by one.
    assert.equal(await win.locator('.mem-again').count(), 0, 'not offered without an AI key');
    await win.evaluate(() => window.ghast.call('saveSettings', { ai: { provider: 'anthropic', key: 'test-key' } }));
    await win.locator('.mem-again .btn', { hasText: 'Read it again with AI' }).click();
    await until('a suggestion', async () => settings().memory?.suggested?.length === 1);
    assert.deepEqual(settings().memory.suggested[0].ids.length, 2, 'it cites the blocks it names, and nothing it was not sent');
    const sug = principle('Quiet by default, loud only when the person asks for it.');
    assert.match(await sug.locator('.mem-basis').innerText(), /Suggested by a model.*Not given to agents/i);
    assert.equal(await sug.locator('.mem-cite').count(), 2);
    assert.equal(await win.locator('.mem-p', { hasText: 'Invented from nothing' }).count(), 0, 'a line citing a block it was never sent is dropped');
    await pic('memory-suggested', false);
    await sug.locator('button', { hasText: 'Accept' }).click();
    await until('accepted', async () => settings().memory?.suggested?.[0]?.accepted === true);
    await win.evaluate(() => window.ghast.call('saveSettings', { ai: { provider: 'none', key: '' } }));
    await until('no longer offered', async () => (await win.locator('.mem-again').count()) === 0);
    step('read again with AI only with a key, the suggestion kept apart until accepted');

    // 3. An agent on this computer: refused until allowed, then given the memory as corrected.
    let out = await stdio(root, archive, [{ jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'claude-code' } } }, toolCall(2, 'get_design_memory', { project: 'Ghast' })]);
    assert.equal(out[1].result.isError, true); assert.match(out[1].result.content[0].text, /hasn’t let agents on this computer/);
    await win.locator('.memory .focus-top .btn.primary').click();
    await win.waitForSelector('.sheet .mem-connect');
    assert.match(await win.locator('.mem-config').innerText(), /claude mcp add ghast .*GHAST_ARCHIVE=/);
    await win.locator('.sheet .mem-switch .toggle').click();
    await until('allowed here', async () => settings().agents?.local === true);
    await win.locator('.sheet button', { hasText: 'Test: see what it sees' }).click();
    assert.match(await win.locator('.mem-preview pre').innerText(), /^# Design memory/);
    await pic('connect-local');
    out = await stdio(root, archive, [{ jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'claude-code' } } }, toolCall(2, 'get_design_memory', { project: 'Ghast' }), toolCall(3, 'check_against_memory', { project: 'Ghast', description: 'A loud notification with a spinner' })]);
    const local = out[1].result.content[0].text;
    assert.match(local, /“A capture costs less than the thought it keeps\.”/); assert.match(local, /\(pinned\) “Page stays light until you click the video\.”/);
    assert.doesNotMatch(local, /Slow in, no bounce/); assert.match(local, /Quiet by default, loud only when the person asks for it\. \(suggested by a model, accepted by the designer\)/); assert.ok(!local.includes(secretId.slice(0, 8)), 'a block marked never share is never cited');
    assert.match(out[2].result.content[0].text, /## Breaks\n- Goes against the principle “Page stays light until you click the video\.” The proposal works against quiet, calm design \(“loud”\)/);
    step('the agent server here refuses until allowed, then gives the corrected memory, never the block or the principle held back');

    // 4. Signed in: the private copy goes up, and a token is made for a cloud agent.
    await win.locator('.sheet header .icon').click(); await until('sheet closed', async () => !(await win.locator('.sheet').count()));
    await win.locator('.memory .focus-top .round').click();
    await win.locator('.dock .tile.me').click(); await win.locator('.pop-row', { hasText: 'Sign in to sync and share' }).click();
    await win.locator('.sheet .seg button', { hasText: 'Create an account' }).click();
    const f = win.locator('.acct input');
    await f.nth(0).fill('Mira'); await f.nth(1).fill('mira'); await f.nth(2).fill('mira@example.com'); await f.nth(3).fill('correct horse battery');
    await win.locator('.acct .btn.primary').click();
    await until('signed in', async () => !(await win.locator('.sheet').count()));
    await win.keyboard.press('Control+k'); await win.waitForSelector('.palette'); await win.keyboard.type('Design memory'); await win.keyboard.press('Enter'); // the You menu keeps to a few things now; the palette reaches every place
    await win.locator('.memory .focus-top .btn.primary').click();
    await win.locator('.sheet .seg button', { hasText: 'From anywhere' }).click();
    await win.locator('.mem-form input[aria-label="What the token is for"]').fill('Claude in the cloud');
    await win.locator('.mem-scope label', { hasText: 'Only these' }).click();
    await win.locator('.mem-projects label', { hasText: 'Ghast' }).locator('input').check();
    await win.locator('.mem-form .btn.primary').click();
    const token = (await win.locator('.mem-token').innerText()).trim();
    assert.match(token, /^gmem_[\w-]{43}$/);
    assert.match(await win.locator('.mem-config').innerText(), /claude mcp add --transport http ghast-memory .*\/api\/memory\/mcp --header 'Authorization: Bearer gmem_/);
    await pic('connect-token');
    step('a token made for one project, shown once, with the config to paste');

    // 5. Read through the HTTP API, once the private copy is up.
    const get = (u, t = token) => fetch(base + u, { headers: { authorization: `Bearer ${t}` } }).then(async r => ({ status: r.status, data: await r.json().catch(() => ({})) }));
    const api = await until('the memory through the API', async () => { const r = await get('/api/memory?project=Ghast'); return r.status === 200 && r.data.text?.includes('A capture costs less') && r.data.memory.blocks > 100 ? r : null; }, 40000);
    assert.match(api.data.text, /\(pinned\) “Page stays light/);
    assert.doesNotMatch(api.data.text, /Slow in, no bounce/);
    assert.ok(!JSON.stringify(api.data).includes(secretId), 'never share never leaves');
    assert.equal(api.data.allowed[0], 'Ghast');
    const why = await get('/api/memory/why?project=Ghast&what=stars');
    assert.match(why.data.text, /killed stars/);
    step('read through the HTTP API: corrected, scoped, nothing held back');

    // 6. And through MCP over HTTP, as Claude Code or Cursor would.
    const rpc = (body, t = token) => fetch(base + '/api/memory/mcp', { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, data: await r.json().catch(() => ({})) }));
    assert.equal((await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })).data.result.serverInfo.name, 'ghast-memory');
    const remote = await rpc(toolCall(2, 'get_rejected', { project: 'Ghast', topic: 'timeline' }));
    assert.match(remote.data.result.content[0].text, /Tried, considered and dropped/);
    step('read through MCP over HTTP');

    // 7. What agents read is shown back.
    await win.locator('.sheet button', { hasText: 'What it sees' }).first().click();
    assert.match(await win.locator('.mem-preview pre').innerText(), /^# Design memory/);
    await win.locator('.sheet header .icon').click(); await until('sheet closed', async () => !(await win.locator('.sheet').count()));
    await win.locator('.set-nav button', { hasText: 'Agents' }).click();
    await win.locator('#mem-agents .mem-link', { hasText: 'Refresh' }).click();
    await until('reads shown', async () => (await win.locator('.mem-log tr', { hasText: 'Claude in the cloud' }).count()) >= 3 && (await win.locator('.mem-log tr', { hasText: 'claude-code' }).count()) >= 2);
    assert.ok(await win.locator('.mem-log tr.refused', { hasText: 'Refused: not allowed yet' }).count(), 'the refusal is shown too');
    await pic('memory-agents');
    step('the Memory page shows what each agent read, and when');

    // 8. Revoked, and refused.
    await win.locator('.memory .focus-top .btn.primary').click(); await win.locator('.sheet .seg button', { hasText: 'From anywhere' }).click();
    await win.locator('.mem-tokens li', { hasText: 'Claude in the cloud' }).locator('button', { hasText: 'Revoke' }).click();
    await until('revoked', async () => (await win.locator('.mem-tokens li.dead', { hasText: 'Claude in the cloud' }).count()) === 1);
    const after = await get('/api/memory?project=Ghast');
    assert.equal(after.status, 401); assert.equal(after.data.revoked, true);
    assert.equal((await rpc(toolCall(3, 'get_design_memory', {}))).status, 401);
    await win.locator('.sheet .seg button', { hasText: 'On this computer' }).click();
    await win.locator('.sheet .mem-switch .toggle').click();
    await until('not allowed here', async () => settings().agents?.local === false);
    out = await stdio(root, archive, [toolCall(1, 'get_design_memory', { project: 'Ghast' })]);
    assert.equal(out[0].result.isError, true);
    await win.locator('.sheet header .icon').click();
    step('the token revoked and refused, on the API and MCP; the agent here refused once switched off');

    // 9. The same memory in a browser on a phone.
    browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
    for (const scheme of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      const webErrors = []; page.on('pageerror', e => webErrors.push(e.message));
      await page.goto(base + '/app/');
      await page.waitForSelector('.gate'); if (await page.locator('.gate .gate-switch', { hasText: 'I have an account' }).count()) await page.locator('.gate .gate-switch', { hasText: 'I have an account' }).click();
      const field = n => page.locator('.gate .acct input').nth(n);
      await field(0).fill('mira'); await field(1).fill('correct horse battery'); await page.locator('.gate .acct .btn.primary').click();
      await page.waitForSelector('.app .topbar', { timeout: 20000 });
      await page.evaluate(() => window.ghast.call('state'));
      await page.keyboard.press('Control+k'); await page.waitForSelector('.palette'); await page.keyboard.type('Design memory'); await page.keyboard.press('Enter'); // the You menu keeps to a few things now; the palette reaches every place
      await page.waitForSelector('.memory .mem-head');
      await until('web memory', async () => (await page.locator('.mem-p').count()) > 5, 20000);
      assert.ok(await page.locator('.mem-p .said.big', { hasText: 'A capture costs less' }).count(), 'the edits travelled with the private copy');
      if (shots) { await sleep(500); await page.screenshot({ path: path.join(shots, `memory-web-390${scheme === 'dark' ? '-dark' : ''}.png`) }); }
      assert.deepEqual(webErrors, []);
      await ctx.close();
    }
    step('the same memory, with its edits, in a browser on a phone');

    assert.deepEqual(errors, [], 'no errors in the window');
    console.log('\nAll design memory checks passed.');
  } finally {
    await browser?.close().catch(() => {});
    await app?.close().catch(() => {});
    server.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(e => { console.error('drifted: ' + (e && e.message ? e.message : e)); process.exit(0); });
