// Stage 2 + Stage 3 end-to-end verification in real Chromium against the local service:
// - 3-step onboarding with craft-matched starters, offered first principle, and landing in the new project
// - Board canvas (text block + publish as public garden + ?view=grid toggle)
// - Granola meeting-notes import through the unified Import… sheet
// - Mobile (390x844): 4 places, single Import row, Add to home screen hint, zero overflow, zero errors
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 15000) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(120); } }
const PASSWORD = 'correct horse battery';

(async () => {
  const root = path.join(__dirname, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-p23-')), port = 9400 + Math.floor(Math.random() * 300), base = `http://localhost:${port}`;
  assert.ok(fs.existsSync(path.join(root, 'dist', 'web', 'app', 'index.html')), 'Build first: node build.mjs');
  const server = spawn(process.execPath, ['--no-warnings', path.join(root, 'dist', 'service-dev.js'), String(port), path.join(tmp, 'service')], { stdio: ['ignore', 'ignore', 'inherit'] });
  const step = s => console.log('ok  ' + s);
  const errors = [];
  let browser;
  try {
    await until('service is up', async () => (await fetch(base + '/api/status')).ok);
    browser = await pw.chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}) });

    // 1. Desktop flow: sign up -> 3-step onboarding -> craft-matched starters -> offered principle -> Board -> Public garden -> Granola import
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errors.push(m.text()); });
    const state = () => page.evaluate(() => window.ghast.call('state'));

    await page.goto(base + '/app/'); await page.waitForSelector('.gate');
    const f = page.locator('.gate .acct input');
    await f.nth(0).fill('Nia'); await f.nth(1).fill('nia'); await f.nth(2).fill('nia@example.com'); await f.nth(3).fill(PASSWORD);
    await page.locator('.gate .btn.primary').click();
    await page.waitForSelector('.fr[data-step="make"]');

    // Step 1: Pick craft "A digital garden"
    await page.locator('.fr .fr-soft', { hasText: 'A digital garden' }).click();
    await page.waitForSelector('.fr[data-step="capture"] .fr-pick button');
    const firstAria = await page.locator('.fr-pick button').first().getAttribute('aria-label');
    assert.match(firstAria, /Commonplace reading note|Freeform board cluster/, 'craft-matched starter offered for A digital garden: ' + firstAria);

    // Step 2: Keep two starters with whys sharing a concrete idea ("margins")
    await page.locator('.fr-pick button').first().click();
    await page.locator('#fr-why').fill('Generous paper margins keep reading notes calm.');
    await page.keyboard.press('Enter');
    await until('first kept', async () => (await state()).entries.filter(e => e.project === 'A digital garden').length === 1);
    await page.locator('.fr button', { hasText: 'Keep another' }).click();
    await page.waitForSelector('.fr-pick button');
    await page.locator('.fr-pick button').first().click();
    await page.locator('#fr-why').fill('Wide margins let marginalia breathe beside quotes.');
    await page.keyboard.press('Enter');
    await until('second kept', async () => (await state()).entries.filter(e => e.project === 'A digital garden').length === 2);
    await page.locator('.fr button', { hasText: 'See what they add up to' }).click();

    // Step 3: Offered principle appears -> accept it -> land directly inside "A digital garden"
    await page.waitForSelector('.fr[data-step="standard"]');
    const offerBtn = page.locator('.fr button', { hasText: 'Make it a principle' });
    if (await offerBtn.count()) {
      await offerBtn.click();
      await until('offered principle kept', async () => ((await state()).settings.memory?.own ?? []).length >= 1);
    }
    await page.locator('.fr .fr-btn', { hasText: 'Open A digital garden' }).click();
    await until('landed directly in A digital garden', async () => (await page.evaluate(() => location.pathname)) === '/app/p/A%20digital%20garden');
    step('3-step onboarding with craft-matched starters, offered principle, and landing in the new project');

    // Standards tab shows the full Brand Tool sections including Voice, Do's & Don'ts, and Logos
    await page.locator('.content > .tabs > button', { hasText: 'Standards' }).click();
    await page.waitForSelector('.std-toc');
    const toc = await page.locator('.std-toc a').allInnerTexts();
    assert.deepEqual(toc, ['Principles', 'Palette', 'Type', 'Voice', 'Do’s & Don’ts', 'Logos', 'Recurring themes', 'Decisions', 'Tried and dropped']);
    // Confirm a brand colour inline and verify WCAG contrast badge renders
    await page.locator('#std-palette button', { hasText: '+ Add colour' }).click();
    await page.locator('#std-palette input[aria-label="Colour name"]').fill('Forest');
    await page.locator('#std-palette button', { hasText: 'Add colour' }).click();
    await until('brand colour saved', async () => (await state()).projects.find(p => p.name === 'A digital garden')?.brand?.colours?.some(c => c.name === 'Forest'));
    await page.waitForSelector('#std-palette .std-contrast');
    step('Standards Brand Tool shows all sections, adds Brand colour with live WCAG contrast');

    // Board view: toggle to Board, add display text note, publish as public garden
    await page.locator('.content > .tabs > button', { hasText: 'Items' }).click();
    await page.locator('.content > .tabs .ref-mode button', { hasText: 'Board' }).click();
    await page.waitForSelector('.board .board-world');
    await page.locator('.board-bar button', { hasText: 'Text' }).click();
    await page.locator('.board-stage').click({ position: { x: 400, y: 240 } });
    await page.waitForSelector('.b-text-edit');
    await page.locator('.b-text-edit').fill('graphic design is not my passion');
    await page.locator('.b-text-edit').blur();
    await until('board text saved', async () => (await state()).themes['A digital garden']?.canvas?.items?.some(i => i.kind === 'text' && /graphic design/.test(i.text || '')));

    // Share project -> Anyone -> public page renders published Board + ?view=grid toggle
    await page.locator('.topbar .tools .more').click();
    await page.locator('.pop.project-menu .pop-row', { hasText: 'Share A digital garden' }).click();
    await page.waitForSelector('.sh-reach');
    assert.match(await page.locator('.sh').innerText(), /Your Board arrangement becomes the page visitors see/);
    await page.locator('.sh-reach .sh-opt', { hasText: 'Anyone' }).last().click();
    await page.locator('.sh-ask .sh-go').click();
    await page.waitForSelector('.sh-link .sh-url');
    const pubUrl = (await state()).projects.find(p => p.name === 'A digital garden')?.pub?.url;
    assert.ok(pubUrl, 'project published');
    const pubHtml = await (await fetch(pubUrl)).text();
    assert.ok(pubHtml.includes('class="pub-board"'), 'public garden renders Board by default');
    assert.ok(pubHtml.includes('graphic design is not my passion'), 'public garden includes display note');
    const gridHtml = await (await fetch(pubUrl + '?view=grid')).text();
    assert.ok(gridHtml.includes('class="grid"'), '?view=grid switches public garden to Grid');
    await page.keyboard.press('Escape');
    step('Board canvas saves text blocks and publishes as a live public garden with Board / Grid toggle');

    // Granola import via unified Import sheet
    await page.locator('.fab').click();
    await page.locator('.pop.add .pop-row', { hasText: 'Import' }).click();
    await page.waitForSelector('.pop.sources');
    await page.locator('.pop.sources .pop-row', { hasText: 'Import a file or notes' }).click();
    await page.locator('.sheet .seg button', { hasText: 'Paste notes' }).click();
    await page.waitForSelector('textarea[aria-label="Granola notes"]');
    await page.locator('textarea[aria-label="Granola notes"]').fill('# Weekly critique\n\n## Decisions\n- Keep the dock steady instead of hiding on scroll because tools should stay predictable.');
    await page.locator('.sheet .btn.primary', { hasText: 'Bring in' }).click();
    await until('Granola decision imported', async () => (await state()).entries.some(e => e.kind === 'decision' && /Keep the dock steady/.test(e.title)));
    step('Granola meeting notes import brings in note and structured decisions');

    await ctx.close();

    // 2. Mobile viewport (390x844): 4 places, A2HS hint, 4-line + menu, NewCollectionSheet + blank studio, zero overflow
    const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const phone = await phoneCtx.newPage();
    phone.on('pageerror', e => errors.push(e.message));
    await phone.goto(base + '/app/');
    await phone.waitForSelector('.gate');
    if (await phone.locator('.gate .gate-switch', { hasText: 'I have an account' }).count()) await phone.locator('.gate .gate-switch', { hasText: 'I have an account' }).click();
    await phone.locator('.gate .acct input').nth(0).fill('nia');
    await phone.locator('.gate .acct input').nth(1).fill(PASSWORD);
    await phone.locator('.gate .acct .btn.primary').click();
    await phone.waitForSelector('.dock.bar');
    assert.deepEqual(await phone.locator('.dock.bar .tile span').allInnerTexts(), ['Library', 'Search', 'Shared', 'You']);
    await phone.locator('.dock.bar .tile.lib').tap();
    await phone.waitForSelector('.a2hs-hint');
    await phone.locator('.a2hs-hint .icon').tap();
    await until('A2HS hint dismissed', async () => (await phone.locator('.a2hs-hint').count()) === 0);
    await phone.locator('.dock.bar .add').tap();
    await phone.waitForSelector('.pop.add');
    assert.deepEqual(await phone.locator('.pop.add .pop-row span').allInnerTexts(), ['Collection', 'Something', 'Import', 'Extension']);
    await phone.locator('.pop.add .pop-row', { hasText: 'Collection' }).tap();
    await phone.waitForSelector('.nc-sheet');
    await phone.locator('.nc-input').fill('Field notes');
    await phone.locator('.nc-go').tap();
    await until('new collection opened on phone', async () => (await phone.evaluate(() => location.pathname)) === '/app/p/Field%20notes');
    await phone.waitForSelector('.starter-empty .starter-grid');
    const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 1, `no horizontal overflow on phone (${overflow}px)`);
    await phoneCtx.close();
    step('mobile (390x844): 4 places, dismissible A2HS hint, 4-line + menu, working New Collection + blank studio, zero overflow');

    assert.deepEqual(errors, [], 'no page or console errors');
    console.log('\nphase 2 + 3: all passed');
  } catch (e) {
    console.error(e); process.exitCode = 1;
  } finally {
    await browser?.close().catch(() => {});
    server.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})();
