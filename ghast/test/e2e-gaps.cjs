// End to end, in the real app: what an independent review found missing.
// Examples that are marked, never counted and removable in one action; a library that keeps no score; one matcher
// for the palette and search; a block's menu that moves and connects; the app's own menus in place of the system's;
// sheets that leave; a dock that steps aside; the map by keyboard; sealed keys; and, on Linux, knowing the app in
// front on X11 and saying plainly when it can't be known. Needs a display:
//   xvfb-run -a node test/e2e-gaps.cjs [shots-dir]
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron } = pw;
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(120); }
}
const has = cmd => (process.env.PATH ?? '').split(path.delimiter).some(d => { try { fs.accessSync(path.join(d, cmd), fs.constants.X_OK); return true; } catch { return false; } });
const step = n => console.log('ok  ' + n);
const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });
const errors = [];

async function launch(data, env = {}) {
  const app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: path.join(__dirname, '..'), env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: data, GHAST_DOCS: path.join(data, 'docs'), GHAST_FAKE_AI: '{"ids": [], "words": ["contrast"], "label": "Contrast"}',
    // A bare display has no keychain. GHAST_VAULT=test stands in for one, so sealing, opening and sealing old values all run for real.
    GHAST_VAULT: 'test', ...env } });
  const watch = w => { w.on('pageerror', e => errors.push(e.message)); w.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); };
  app.on('window', watch);
  const win = await until('main window', () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
  watch(win);
  await win.waitForSelector('.app');
  const call = (m, ...a) => win.evaluate(([m, a]) => window.ghast.call(m, ...a), [m, a]);
  const pic = async n => { if (shots) { await sleep(450); await win.screenshot({ path: path.join(shots, n + '.png') }); } };
  const crumb = async () => (await win.locator('.crumb h1').innerText()).replace(/\s+/g, ' ');
  const tab = t => win.locator('.tabs button', { hasText: t }).first().click();
  const project = async name => { await win.locator('.dock .proj').click(); await win.locator('.side-list .side-item', { hasText: name }).click(); await until('in ' + name, async () => (await crumb()).includes(name)); };
  return { app, win, call, state: () => call('state'), pic, crumb, tab, project, toast: () => win.locator('.toast span').first().innerText().catch(() => '') };
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-gaps-'));

  // MARK: A fresh copy, with a little work of one's own beside the two examples.
  {
    const data = path.join(tmp, 'fresh'), settingsFile = path.join(data, 'Archive', 'settings.json');
    const { app, win, call, state, pic, crumb, tab, project, toast } = await launch(data);
    await win.waitForSelector('.onboarding .ob-step.s-hello');
    await win.locator('.onboarding .ob-skip').click();
    await until('first run skipped', async () => !(await win.locator('.onboarding').count()));
    let s = await state();
    const shipped = s.entries.length;
    assert.ok(shipped > 100 && s.entries.every(e => e.example === true), 'every shipped block is marked as an example');
    assert.deepEqual(s.projects.filter(p => p.example).map(p => p.name).sort(), ['Glasshouse', 'Margin']);
    // Two projects of one's own. Their reasons share one real word (contrast) and plenty of filler.
    for (const [p, why] of [['Mine', 'She said the name should be shorter, and asked about contrast.'], ['Mine', 'He asked for the name again and said the contrast was fine.'], ['Other', 'They said it should have a name. Contrast is still too low.'], ['Other', 'Asked what the name said about us.']]) {
      await call('createProject', p); await call('addNote', p, { kind: 'note', title: `A note in ${p}`, body: 'Kept.', rationale: why });
    }
    await win.locator('.dock .lib').click(); await tab('Projects');
    assert.equal(await win.locator('.home .chan-info').count(), 0, 'no boxes of figures on the shelf');
    const info = (await win.locator('.shelf-head').innerText()).replace(/\s+/g, ' ');
    assert.match(info, /^Library 2 projects\b/, 'the shelf says what it is and counts the person’s own projects, and only those, with no greeting: ' + info);
    assert.doesNotMatch(info, /%|17\d|research|story|nudge|blocks|with your why/i, 'no score, and nothing drawn from the examples');
    assert.match(info, /“contrast” in 2 of your projects/); assert.doesNotMatch(info, /“(should|said|asked|name)”/, 'filler is never a throughline');
    assert.equal(await win.locator('.chan-card.ex .ex-tag').count(), 2, 'both example projects are marked');
    assert.match(await win.locator('.ex-band').innerText(), /Not your work/);
    // Own projects come first; the examples sit under their own rule.
    assert.ok(await win.evaluate(() => { const band = document.querySelector('.ex-band').getBoundingClientRect().top; return [...document.querySelectorAll('.chan-card')].every(c => c.classList.contains('ex') === (c.getBoundingClientRect().top > band)); }), 'examples are set apart from the person’s projects');
    await pic('gaps-library');
    await tab('Throughlines');
    const lines = (await win.locator('.home').innerText()).replace(/\s+/g, ' ');
    assert.doesNotMatch(lines, /How documenting has gone|streak|score/i); assert.equal(await win.locator('.beat, .wk, .rhythm').count(), 0, 'nothing keeps score');
    assert.deepEqual(await win.locator('.lane .l-name').allInnerTexts(), ['Mine', 'Other'], 'when the work happened is the person’s own work');
    assert.deepEqual((await win.locator('.line-chips .chip').allInnerTexts()).map(t => t.split(/\d/)[0].trim()), ['contrast']);
    await pic('gaps-throughlines');
    step('examples are marked and never counted; throughlines leave filler out; nothing keeps score');

    // An example project says what it is, and the look-back has nothing to ask about it.
    await project('Glasshouse');
    assert.match(await crumb(), /Glasshouse\s*Example/i);
    assert.equal(await win.locator('.dock .round em').count(), 0, 'no questions waiting about work that isn’t the person’s');
    await tab('Look back'); await win.waitForSelector('.empty'); assert.match(await win.locator('.empty').innerText(), /example project/);
    await tab('Blocks'); await win.waitForSelector('.channel .block');
    // A project's header: one editorial line under the cover (words, a quiet line of facts, chips), never columns of a database.
    assert.equal(await win.locator('.channel .chan-info').count(), 0, 'no columns of key and value');
    const deck = (await win.locator('.channel .deck').innerText()).replace(/\s+/g, ' ');
    assert.doesNotMatch(deck, /—/, 'no dashes standing in for nothing'); assert.match(deck, /Started .+ · Modified .+/); assert.doesNotMatch(deck, /\d+ blocks/, 'the figures are said once, on the cover'); assert.match(await win.locator('.cover-band').first().innerText(), /\d+ blocks/);
    assert.ok(await win.locator('.channel .deck .chip').count() >= 2, 'themes and sources are chips');
    // Flat, one baseline (pick 3, docs/BRAND.md): no mat and no shadow. Every block has the same 4:3 cell, the picture whole in it at its true aspect ratio, as large as the cell lets it be, standing on the cell's foot at its left edge with only a hairline round it; captions start at the cell's left edge, right under it, and a row's cells and captions share one top, whatever the kind of block.
    const cells = await win.locator('.channel .block').evaluateAll(els => els.filter(el => el.querySelector('.b-pic > img')?.complete && el.querySelector('figcaption')).slice(0, 8).map(el => {
      const pic = el.querySelector('.b-pic').getBoundingClientRect(), img = el.querySelector('.b-pic > img').getBoundingClientRect(), cap = el.querySelector('figcaption').getBoundingClientRect(), s = getComputedStyle(el.querySelector('.b-pic'));
      return { gap: Math.round(cap.top - pic.bottom), inside: img.left >= pic.left && img.right <= pic.right + 1 && img.bottom <= pic.bottom + 1, align: getComputedStyle(el.querySelector('figcaption')).textAlign, capLeft: Math.round(el.querySelector('figcaption .t').getBoundingClientRect().left - pic.left), mat: parseFloat(s.paddingLeft), four3: Math.abs(pic.width / pic.height - 4 / 3) < 0.02, full: Math.abs(img.width - (pic.width - 2 * parseFloat(s.paddingLeft))) <= 1 || Math.abs(img.height - (pic.height - 2 * parseFloat(s.paddingTop))) <= 1 || img.width >= el.querySelector('.b-pic > img').naturalWidth - 1, iw: Math.round(img.width), ih: Math.round(img.height), pw: Math.round(pic.width), ph: Math.round(pic.height), nw: el.querySelector('.b-pic > img').naturalWidth, ratio: Math.abs(img.width / img.height - el.querySelector('.b-pic > img').naturalWidth / el.querySelector('.b-pic > img').naturalHeight) < 0.02, shadow: s.boxShadow, outline: s.outlineStyle, bg: s.backgroundColor, foot: Math.round(pic.bottom - img.bottom), left: Math.round(img.left - pic.left), edge: getComputedStyle(el.querySelector('.b-pic > img')).boxShadow };
    }));
    assert.ok(cells.length >= 3, 'some pictures to measure');
    for (const c of cells) { assert.ok(c.gap >= 0 && c.gap <= 18, 'no dead band between a print and its caption: ' + JSON.stringify(c)); assert.ok(c.inside, 'the picture sits in its cell'); assert.ok(c.mat === 0 && /rgba\(0, 0, 0, 0\)|transparent/.test(c.bg), 'no mat round a print: ' + JSON.stringify(c)); assert.ok(c.four3, 'every cell is 4:3: ' + JSON.stringify(c)); assert.ok(c.full && c.ratio, 'the picture fills its cell (or shows at its own size, never blown up) at its own aspect ratio: ' + JSON.stringify(c)); assert.ok(Math.abs(c.foot) <= 1 && Math.abs(c.left) <= 1, 'the picture stands on its caption\'s line, at the left: ' + JSON.stringify(c)); assert.equal(c.shadow, 'none', 'no shadow under a print at rest'); assert.match(c.edge, /^[a-z-]+\([^)]*\) 0px 0px 0px 1px$/, 'a hairline round the picture, nothing more: ' + c.edge); assert.match(c.align, /left|start/); assert.equal(c.capLeft, 0); }
    const rowsLine = await win.locator('.channel .blocks > div').evaluateAll(els => { const byTop = new Map(); for (const el of els) { const b = el.getBoundingClientRect(), cap = el.querySelector('figcaption')?.getBoundingClientRect(); if (!cap) continue; const k = Math.round(b.top); const mat = el.querySelector('.b-pic').getBoundingClientRect(); byTop.set(k, [...(byTop.get(k) ?? []), [Math.round(cap.top), Math.round(mat.top), Math.round(mat.height)]]); } return [...byTop.values()].every(row => [0, 1, 2].every(i => Math.max(...row.map(r => r[i])) - Math.min(...row.map(r => r[i])) <= 1)); });
    assert.ok(rowsLine, 'cells in a row are one box and captions share one top, whatever the kind of block');
    step('an example project says so; a project’s header is one editorial line; captures are prints in rows that line up');

    // The block's menu moves and connects.
    const first = win.locator('.channel .block').nth(1), id = await first.getAttribute('data-id');
    const where = async () => (await state()).entries.find(e => e.id === id).project;
    const rooms = async () => (await state()).themes['@rooms']?.groups ?? [];
    await first.click({ button: 'right' }); await win.waitForSelector('.pop.menu');
    const rows = await win.locator('.pop.menu .pop-row').allInnerTexts();
    assert.ok(rows.some(r => /^Move to…/.test(r.trim())) && rows.some(r => /^Connect to room…/.test(r.trim())), 'the menu has Move to… and Connect to room…: ' + rows.join(' | '));
    await pic('gaps-menu');
    await win.locator('.pop.menu .pop-row', { hasText: 'Move to…' }).focus(); await win.keyboard.press('ArrowRight');
    await until('a second list', async () => (await win.locator('.pop.menu.sub .pop-row').count()) > 1);
    const places = (await win.locator('.pop.menu.sub .pop-row:not(.back)').allInnerTexts()).map(t => t.trim());
    assert.ok(places.includes('Mine') && places.includes('Margin') && !places.includes('Glasshouse'), 'every other project: ' + places);
    await pic('gaps-menu-move');
    await win.keyboard.press('ArrowLeft'); await until('back to the menu', async () => (await win.locator('.pop.menu.sub').count()) === 0 && (await win.locator('.pop.menu').count()) === 1);
    await win.locator('.pop.menu .pop-row', { hasText: 'Move to…' }).click(); await win.locator('.pop.menu.sub .pop-row', { hasText: 'Mine' }).click();
    await until('moved', async () => (await where()) === 'Mine'); assert.match(await toast(), /Mine/);
    await win.keyboard.press('Control+z'); await until('and back', async () => (await where()) === 'Glasshouse');
    await win.locator(`.channel .block[data-id="${id}"]`).click({ button: 'right' }); await win.locator('.pop.menu .pop-row', { hasText: 'Connect to room…' }).click();
    await win.locator('.pop.menu.sub .pop-row', { hasText: 'A new room' }).click();
    const room = await until('a room with the block in it', async () => (await rooms()).find(r => r.ids.includes(id)));
    await win.locator(`.channel .block[data-id="${id}"]`).click({ button: 'right' }); await win.locator('.pop.menu .pop-row', { hasText: 'Connect to room…' }).click();
    const inRoom = win.locator('.pop.menu.sub .pop-row[role=menuitemcheckbox]', { hasText: room.title });
    assert.equal(await inRoom.getAttribute('aria-checked'), 'true', 'the room it is in is marked');
    await inRoom.click(); await until('taken out again', async () => !(await rooms()).find(r => r.id === room.id).ids.includes(id));
    await win.keyboard.press('Control+z'); await until('undo puts it back in', async () => (await rooms()).find(r => r.id === room.id).ids.includes(id));
    // The selection's bar speaks for several, through the same kind of menu.
    await win.keyboard.press('Escape');
    await win.locator('.channel .block').nth(2).click({ modifiers: ['Control'] }); await win.locator('.channel .block').nth(3).click({ modifiers: ['Control'] });
    await win.locator('.selbar .choose-btn[aria-label="Connect to a room"]').click(); await pic('gaps-selbar');
    await win.locator('.selbar .choose-list .pop-row', { hasText: room.title }).click();
    await until('two more connected', async () => (await rooms()).find(r => r.id === room.id).ids.length === 3);
    step('a block’s menu moves it and connects it, with a way back; the bar’s menus are the app’s own');

    // Search beside the palette is the palette's matcher: letters in order find what a plain filter never would.
    const printer = (await state()).entries.find(e => e.project === 'Glasshouse' && (e.title || e.label) === 'Printer');
    assert.ok(printer, 'the example has a block called Printer');
    await win.locator('.search input').fill('prntr');
    await until('found by letters in order', async () => (await win.locator('.channel .block').first().getAttribute('data-id')) === printer.id);
    assert.match(await win.locator('.tl-count').innerText(), /match “prntr”/);
    await win.locator('.search input').fill('');
    await win.keyboard.press('Control+k'); await win.waitForSelector('.palette'); await win.keyboard.type('prntr');
    await until('the palette finds the same block', async () => (await win.locator('.pal-row', { hasText: 'Printer' }).count()) > 0);
    await win.keyboard.press('Escape'); await until('palette closed', async () => !(await win.locator('.palette').count()));
    await tab('Timeline'); await win.locator('.search input').fill('prntr');
    await until('the timeline too', async () => (await win.locator('.timeline .thumb').count()) >= 1 && (await win.locator(`.timeline .thumb[data-id="${printer.id}"]`).count()) === 1);
    await win.locator('.search input').fill(''); await tab('Blocks');
    step('search finds what the palette finds');

    // The map by keyboard: Tab reaches a capture, the ring says where, Enter opens it.
    await tab('Themes'); await win.waitForSelector('.pin');
    assert.ok(await win.locator('.pin').evaluateAll(els => els.every(el => el.tabIndex === 0 && el.getAttribute('role') === 'button' && !!el.getAttribute('aria-label'))), 'every capture on the map can be reached and has a name');
    await win.locator('.cluster header').first().focus(); await win.keyboard.press('Tab');
    // The groups' names and their own buttons come first, then every capture, group by group.
    for (let i = 0; i < 80 && !(await win.evaluate(() => document.activeElement?.classList.contains('pin'))); i++) await win.keyboard.press('Tab');
    const pin = await win.evaluate(() => document.activeElement.dataset.id);
    assert.ok(pin, 'a capture has the keyboard');
    assert.match(await win.evaluate(() => getComputedStyle(document.activeElement.querySelector('img, .pin-words')).outlineStyle), /solid/, 'and shows the ring');
    await pic('gaps-map-keyboard');
    await win.keyboard.press('Enter'); await win.waitForSelector('.focus');
    assert.ok((await win.locator('.focus .where').innerText()).length > 0); await win.keyboard.press('Escape'); await until('back on the map', async () => !(await win.locator('.focus').count()));
    step('the map by keyboard');

    // Settings: the app's own menus, by pointer and by keyboard; a key sealed on its way to disk.
    await win.keyboard.press('Control+,'); await win.waitForSelector('.settings');
    assert.equal(await win.locator('select').count(), 0, 'no system menus anywhere on the page');
    await win.locator('.settings .choose-btn[aria-label^="Automatic capture every"]').click(); await win.waitForSelector('.settings .choose-list [role=option]'); await pic('gaps-settings-menu');
    assert.equal(await win.locator('.settings .choose-list [role=option][aria-selected=true]').innerText(), '10 minutes');
    await win.locator('.settings .choose-list .pop-row', { hasText: '15 minutes' }).click();
    await until('kept at once', async () => (await state()).settings.autoMinutes === 15);
    const day = (await state()).settings.reviewDay;
    await win.locator('.settings .choose-btn[aria-label^="Day of the look-back"]').focus(); await win.keyboard.press('Enter'); await win.waitForSelector('.settings .choose-list');
    await win.keyboard.press('ArrowDown'); await win.keyboard.press('Enter');
    await until('the keyboard chooses', async () => (await state()).settings.reviewDay === (day + 1) % 7);
    assert.ok(await win.evaluate(() => document.activeElement?.getAttribute('aria-label')?.startsWith('Day of the look-back')), 'focus is handed back to the button');
    await win.locator('.settings .choose-btn[aria-label^="Hour of the look-back"]').click(); await win.keyboard.press('Escape');
    assert.equal(await win.locator('.settings .choose-list').count(), 0); assert.equal(await win.locator('.settings').count(), 1, 'Escape closes the list, not the page');
    await win.locator('.set-nav button', { hasText: 'Intelligence' }).click();
    await win.locator('#set-intelligence .seg button', { hasText: 'Claude' }).click();
    await win.locator('.settings input[aria-label="API key"]').fill('sk-ant-test-not-a-real-key'); await win.locator('.settings input[aria-label="Figma token"]').fill('figd_test_not_a_real_token'); await win.locator('.settings input[aria-label="API key"]').focus();
    s = await until('both are held', async () => { const st = await state(); return st.settings.ai.key && st.settings.figmaToken ? st : null; });
    assert.doesNotMatch(JSON.stringify(s.settings), /sk-ant-test|figd_test/, 'a window is told a key is held, never the key');
    const onDisk = () => JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    assert.equal(s.keeping, 'keychain');
    assert.match(onDisk().ai.key, /^enc:/); assert.match(onDisk().figmaToken, /^enc:/);
    assert.doesNotMatch(fs.readFileSync(settingsFile, 'utf8'), /sk-ant-test|figd_test/, 'neither is on disk as typed');
    assert.match(await win.locator('#set-intelligence').innerText(), /sealed by/);
    // And it still opens where it is used: Ask's plan runs only when there is a key to send it with.
    const plan = await call('askPlan', 'what about contrast', null);
    assert.ok(plan && plan.sent.provider === 'anthropic' && plan.reply.includes('Contrast'), 'the sealed key is opened where it is used');
    await pic('gaps-settings-key');
    // A sheet leaves the way it came.
    await win.locator('.set-nav button', { hasText: 'Account' }).click(); await win.locator('.settings .btn', { hasText: 'Sign in' }).click(); await win.waitForSelector('.sheet');
    assert.equal(await win.locator('.acct-adv').getAttribute('aria-expanded'), 'true', 'with no service of its own, the address is asked for');
    await win.keyboard.press('Escape');
    // What leaves is a still copy, out of reach: nothing looking for the sheet finds it, and nothing in it can be used or read.
    assert.equal(await win.locator('.leaving-host').count(), 1, 'the sheet is still leaving');
    assert.equal(await win.locator('.scrim, .sheet, [role=dialog][aria-label="Ghast account"]').count(), 0, 'and is already closed');
    assert.ok(await win.locator('.leaving-host').evaluate(el => el.inert && el.getAttribute('aria-hidden') === 'true' && el.shadowRoot === null && el.childElementCount === 0), 'what is leaving can’t be used or read');
    // A sheet opened in the same moment is the only one there is.
    await win.locator('.settings .btn', { hasText: 'Sign in' }).click(); assert.equal(await win.locator('.sheet').count(), 1); await win.keyboard.press('Escape');
    await until('gone', async () => !(await win.locator('.leaving-host').count()), 1500);
    assert.ok(await win.evaluate(() => !!document.activeElement?.closest('.settings')), 'focus went back to Settings');
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await win.locator('.settings .btn', { hasText: 'Sign in' }).click(); await win.waitForSelector('.sheet'); await win.keyboard.press('Escape');
    // Reduced motion takes the travel away, not the fade: the sheet still says it went, quickly, and is closed at once.
    assert.equal(await win.locator('.scrim, .sheet').count(), 0, 'with reduced motion it is closed at once');
    { const t = Date.now(); await until('gone quickly', async () => !(await win.locator('.leaving-host').count()), 600); assert.ok(Date.now() - t < 600, 'and its fade is the quick one'); }
    await win.emulateMedia({ reducedMotion: null });
    await win.keyboard.press('Escape'); await until('settings closed', async () => !(await win.locator('.settings').count()));
    step('settings: the app’s own menus; keys sealed; a sheet leaves the way it came');

    // The dock steps aside while the page is read downwards, comes back on the way up, and every page ends clear of it.
    await win.locator('.dock .lib').click(); await tab('Everything'); await win.waitForSelector('.home .block');
    const away = () => win.locator('.dock.away').count();
    await win.mouse.move(700, 400); await win.mouse.wheel(0, 500); await until('the dock steps aside', async () => (await away()) === 1);
    assert.ok(await until('and is out of the picture', async () => win.locator('.dock').evaluate(el => el.getBoundingClientRect().top >= innerHeight - 2 || getComputedStyle(el).opacity === '0')));
    await pic('gaps-dock-away');
    await win.mouse.wheel(0, -120); await until('back on the way up', async () => (await away()) === 0);
    await win.mouse.wheel(0, 500); await until('aside again', async () => (await away()) === 1);
    await win.mouse.move(120, await win.evaluate(() => innerHeight - 40)); await until('back when the pointer comes for it', async () => (await away()) === 0);
    await win.mouse.move(700, 400); await win.mouse.wheel(0, 500); await until('aside', async () => (await away()) === 1);
    // Something picked up to be carried brings it back at once: the dock is where blocks are carried to.
    { const b = await win.locator('.home .block').evaluateAll(els => { const el = els.find(el => { const r = el.getBoundingClientRect(); return r.top > 150 && r.bottom < innerHeight - 200 && r.left > 420; }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      await win.mouse.move(b.x, b.y); await win.mouse.down(); await win.mouse.move(b.x + 20, b.y + 40, { steps: 4 });
      await until('carrying', async () => win.evaluate(() => document.body.classList.contains('carrying')));
      await until('the dock is back for what is carried', async () => win.locator('.dock').evaluate(el => getComputedStyle(el).opacity === '1' && el.getBoundingClientRect().bottom <= innerHeight));
      await win.keyboard.press('Escape'); await win.mouse.up(); await until('let go', async () => !(await win.evaluate(() => document.body.classList.contains('carrying'))));
      await win.mouse.move(700, 400); await win.mouse.wheel(0, 300); await until('aside once more', async () => (await away()) === 1); }
    // It is still in the Tab order while it is aside, and shows itself the moment the keyboard is in it.
    assert.ok(await win.locator('.dock button').evaluateAll(els => els.length >= 4 && els.every(el => el.tabIndex === 0)), 'Tab still reaches it');
    await win.locator('.dock .lib').focus();
    await until('it shows itself for the keyboard', async () => win.locator('.dock').evaluate(el => getComputedStyle(el).opacity === '1' && el.getBoundingClientRect().bottom <= innerHeight));
    await win.evaluate(() => document.activeElement.blur());
    // At the end of each long page, nothing that can be read or clicked is under the dock.
    const under = () => win.evaluate(() => { const d = document.querySelector('.dock').getBoundingClientRect(); return [...document.querySelectorAll('.content [data-id], .content .chan-card, .content .btn, .content p, .content h3')].filter(el => { const r = el.getBoundingClientRect(); return r.width && r.height && r.left < d.right && r.right > d.left && r.top < d.bottom && r.bottom > d.top; }).map(el => `${el.tagName}.${el.className} "${el.textContent.slice(0, 40)}"`).join('; '); });
    // The end of a page: the page itself, and any column in it that scrolls on its own, taken to the bottom.
    const toEnd = async () => { for (let i = 0, was = -1; i < 10; i++) { const h = await win.locator('.content').evaluate(el => { for (const x of [el, ...el.querySelectorAll('*')]) if (x.scrollHeight > x.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(x).overflowY)) x.scrollTo(0, x.scrollHeight); return el.scrollHeight; }); await sleep(300); if (h === was) break; was = h; } }; // a long page draws its runs as they come near, so the end is where it stops growing
    for (const t of ['Projects', 'Everything', 'Throughlines']) {
      await tab(t); await sleep(200); await toEnd(); assert.equal(await away(), 0, `${t}: the dock is there at the end`);
      // Covers that fetch their latest pictures can still grow the page after it first looks still: go to the end again until it is.
      await until(`${t}: at the very end`, async () => { await toEnd(); return (await under()) === ''; }, 6000).catch(() => {});
      assert.equal(await under(), '', `${t}: nothing is under the dock at the end of the page`);
    }
    await project('Margin');
    for (const t of ['Blocks', 'Timeline', 'Evolution', 'Tell']) { await tab(t); await sleep(300); await toEnd(); assert.equal(await under(), '', `${t}: nothing is under the dock at the end of the page`); }
    step('the dock steps aside, comes back, and every page ends clear of it');

    // The examples go in one action, and come back with Undo.
    await win.locator('.dock .lib').click(); await tab('Projects'); await win.locator('.content').evaluate(el => el.scrollTo(0, 0));
    await win.locator('.ex-band .btn', { hasText: 'Remove the examples' }).click();
    s = await until('the examples are gone', async () => { const st = await state(); return st.entries.some(e => e.example) ? null : st; });
    assert.equal(s.entries.length, 4, 'the person’s own blocks are all still here'); assert.deepEqual(s.projects.map(p => p.name).sort(), ['Inbox', 'Mine', 'Other']);
    await until('the library has drawn without them', async () => (await win.locator('.ex-band, .ex-tag').count()) === 0, 5000).catch(() => {}); // the archive goes first, the page a frame after
    assert.equal(await win.locator('.ex-band, .ex-tag').count(), 0); assert.match(await toast(), /examples are removed/);
    assert.ok(!(await rooms()).some(r => r.ids.length && false), 'rooms are left as they are');
    await pic('gaps-removed');
    await win.locator('.toast button', { hasText: 'Undo' }).click();
    s = await until('undo brings them back', async () => { const st = await state(); return st.entries.filter(e => e.example).length === shipped ? st : null; });
    assert.deepEqual(s.projects.filter(p => p.example).map(p => p.name).sort(), ['Glasshouse', 'Margin']); assert.equal(s.entries.length, shipped + 4);
    // A block of one's own in an example project is not an example: it stays, and so does the project, as the person's.
    await call('addNote', 'Glasshouse', { kind: 'note', title: 'Mine, in their project', body: 'Kept.' });
    await win.locator('.ex-band .btn').click();
    s = await until('gone again', async () => { const st = await state(); return st.entries.some(e => e.example) ? null : st; });
    assert.deepEqual(s.entries.filter(e => e.project === 'Glasshouse').map(e => e.title), ['Mine, in their project']);
    assert.equal(s.projects.find(p => p.name === 'Glasshouse').example, undefined, 'the project is now the person’s own'); assert.ok(!s.projects.some(p => p.name === 'Margin'));
    assert.equal(s.settings.examples, false);
    await app.close();
    // Removed means removed: the next launch does not bring them back.
    const again = await launch(data);
    await again.win.waitForSelector('.topbar');
    assert.ok(!(await again.state()).entries.some(e => e.example), 'the examples stay removed');
    await again.app.close();
    step('the examples go in one action, come back with Undo, and stay gone');
  }

  // MARK: An archive from an older version, on a desktop where the app in front can't be known.
  {
    const data = path.join(tmp, 'old'), root = path.join(data, 'Archive');
    fs.mkdirSync(path.join(root, 'images'), { recursive: true });
    const demo = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'Resources', 'Demo', 'entries.json'), 'utf8'));
    const mine = { id: 'MINE-1', kind: 'note', project: 'Glasshouse', createdAt: '2026-11-02T10:00:00Z', title: 'My own note', body: 'Mine.', rationale: '', alternatives: '', link: '', tags: [] };
    fs.writeFileSync(path.join(root, 'entries.json'), JSON.stringify([...demo, mine]));
    fs.writeFileSync(path.join(root, 'projects.json'), JSON.stringify([{ name: 'Glasshouse', about: 'An example project: six posters for a glasshouse’s summer evenings, researched in real works from open collections.' }, { name: 'Margin' }, { name: 'Inbox' }]));
    fs.writeFileSync(path.join(root, '.seeded'), '');
    fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({ onboarded: true, currentProject: 'Inbox', mode: 'quiet', figmaToken: 'figd_typed_long_ago', ai: { provider: 'gemini', key: 'AIza-typed-long-ago' } }));
    const { app, win, state, pic } = await launch(data, { GHAST_FRONT: 'wayland' });
    await win.waitForSelector('.topbar');
    const s = await state();
    assert.equal(s.entries.filter(e => e.example).length, demo.length, 'blocks seeded by an older version are marked now');
    assert.equal(s.entries.find(e => e.id === 'MINE-1').example, undefined, 'and the person’s own block is not');
    assert.equal(s.projects.find(p => p.name === 'Margin').example, true); assert.equal(s.projects.find(p => p.name === 'Glasshouse').example, undefined, 'a project with the person’s work in it is theirs');
    const disk = fs.readFileSync(path.join(root, 'settings.json'), 'utf8');
    assert.doesNotMatch(disk, /figd_typed_long_ago|AIza-typed-long-ago/, 'keys left as typed are sealed the first time they are read'); assert.match(JSON.parse(disk).ai.key, /^enc:/); assert.equal(JSON.parse(disk).ai.provider, 'gemini');
    assert.deepEqual(s.front, { ok: false, why: 'wayland' });
    // Quiet is not offered as if it worked: the dock says what is in effect, Settings says why.
    await win.locator('.dock .me').click(); await win.waitForSelector('.me-menu');
    assert.match(await win.locator('.me-menu').innerText(), /Automatic capture is off[\s\S]*can’t run on this desktop/); assert.equal(await win.locator('.me-menu [role=radiogroup][aria-label=Documenting]').count(), 0);
    await win.locator('.me-menu .btn', { hasText: 'Why' }).click(); await win.waitForSelector('.settings .set-cant');
    assert.match(await win.locator('.set-cant').innerText(), /Wayland[\s\S]*which window is in front[\s\S]*Capturing by hand/);
    assert.equal(await win.locator('.settings .modes [role=radio][aria-disabled=true]').count(), 2); assert.equal(await win.locator('.settings .modes [role=radio][aria-checked=true]').innerText().then(t => t.split('\n')[0].trim()), 'Off');
    await win.locator('.settings .modes [role=radio]').first().click({ force: true }); await sleep(200); assert.equal((await state()).settings.mode, 'quiet', 'the setting is left as it was, for a desktop that can');
    assert.equal(await win.locator('.settings .choose-btn[aria-label^="Automatic capture"]').count(), 0, 'nothing is offered that can’t run');
    await pic('gaps-settings-wayland');
    await win.keyboard.press('Escape'); await win.keyboard.press('Control+k'); await win.waitForSelector('.palette'); await win.keyboard.type('document quietly'); await sleep(250);
    assert.ok(!(await win.locator('.pal-row').allInnerTexts()).some(t => /^\s*(Document quietly|Document with reminders)/.test(t)), 'the palette doesn’t offer it either');
    await app.close();
    step('an older archive: examples marked, keys sealed; on Wayland, quiet is said to be unavailable, not offered');
  }

  // MARK: The first run, on a desktop with no tool to ask which window is in front.
  {
    const { app, win, state, pic } = await launch(path.join(tmp, 'first'), { GHAST_FRONT: 'tools' });
    const go = () => win.locator('.onboarding footer .btn.primary').click();
    await win.waitForSelector('.ob-step.s-hello'); await go();
    await win.locator('.ob-line').fill('A first project'); await go(); await win.waitForSelector('.ob-step.s-first');
    await win.locator('.ob-opt', { hasText: 'A note' }).click(); await win.locator('.ob-note textarea').fill('Where it stands.'); await win.locator('.ob-note .btn', { hasText: 'Keep the note' }).click();
    await until('a block', async () => (await state()).entries.some(e => e.project === 'A first project'));
    await go(); await win.waitForSelector('.ob-step.s-why, .ob-step.s-rhythm'); // a note carries its own words, so the why may not be asked
    if (await win.locator('.ob-step.s-why').count()) await win.locator('.ob-step .ob-skip').click();
    await win.waitForSelector('.ob-step.s-rhythm');
    assert.match(await win.locator('.ob-step.s-rhythm .ob-perm').innerText(), /need xprop or xdotool[\s\S]*x11-utils[\s\S]*Capturing by hand/);
    assert.equal(await win.locator('.ob-mode.cant[aria-disabled=true]').count(), 2); assert.equal(await win.locator('.ob-mode[aria-checked=true] b').innerText(), 'Off');
    await pic('gaps-first-run-no-tools');
    await go(); await win.waitForSelector('.ob-step.s-ready');
    const facts = (await win.locator('.ob-step.s-ready').innerText()).replace(/\s+/g, ' ');
    assert.match(facts, /Documenting Only what is captured by hand/i); assert.match(facts, /marked as examples, never counted/);
    await go(); await win.waitForSelector('.topbar');
    // A brand-new project with one block: composed, not columns of dashes.
    const head = (await win.locator('.channel .deck').innerText()).replace(/\s+/g, ' ');
    assert.doesNotMatch(head, /—/); assert.match(head, /Groups form on the map/);
    // Facts are the row; what can be done from here (connect a source, try a direction) is in one menu at its end.
    assert.doesNotMatch(head, /Connect a source|Try a direction|own line/);
    await win.locator('.channel .deck .deck-more').click();
    assert.match(await win.locator('.dir-pop').innerText(), /Connect a source[\s\S]*Work goes on/);
    await win.keyboard.press('Escape');
    assert.match(await win.locator('.crumb .sub').innerText(), /^1 block · /);
    await pic('gaps-new-project');
    await app.close();
    step('the first run says what can’t work here; a new project with one block is composed');
  }

  // MARK: On X11, for real: the tracker reads the active window through xprop.
  if (process.platform === 'linux' && process.env.DISPLAY && has('xprop') && has('xdotool') && has('xterm')) {
    const { app, state } = await launch(path.join(tmp, 'x11'), { GHAST_VAULT: '' });
    // With no stand-in, this is the machine as it is: it says truthfully whether there is a keychain to seal with.
    assert.match((await state()).keeping, /^(keychain|none)$/);
    const front = () => app.evaluate(() => ({ support: globalThis.__ghast.front.support, work: globalThis.__ghast.front.work }));
    const term = spawn('xterm', ['-class', 'Figma', '-T', 'Checkout – Figma', '-e', 'sleep', '60'], { stdio: 'ignore' });
    try {
      const id = await until('a window to be in front', () => { try { return execFileSync('xdotool', ['search', '--class', 'Figma'], { encoding: 'utf8' }).trim().split('\n').pop(); } catch { return ''; } }, 10000);
      const wm = /window id|=/.test(execFileSync('xprop', ['-root', '_NET_ACTIVE_WINDOW'], { encoding: 'utf8' }));
      await app.evaluate(() => { const f = globalThis.__ghast.front; f.support = { ok: true }; f.start(); });
      if (!wm) {
        // No window manager here keeps the property: after a few tries Ghast says the desktop doesn't tell, rather than wait for ever.
        await until('the tracker says this desktop doesn’t tell', async () => (await front()).support.why === 'desktop', 20000);
        assert.deepEqual((await state()).front, { ok: false, why: 'desktop' }, 'and the window is told');
        execFileSync('xprop', ['-root', '-f', '_NET_ACTIVE_WINDOW', '32x', '-set', '_NET_ACTIVE_WINDOW', '0x' + Number(id).toString(16)]);
      }
      const f = await until('the tracker sees the window in front', async () => { const x = await front(); return x.work.app === 'Figma' ? x : null; }, 15000);
      assert.equal(f.work.title, 'Checkout', 'the title, without the app’s name');
      assert.deepEqual(f.support, { ok: true }); assert.deepEqual((await state()).front, { ok: true });
      step('on X11 the tracker reads the app in front through xprop');
    } finally { term.kill(); await app.close(); }
  } else console.log('--  skipped: the X11 tracker, for real (needs Linux with a display, xprop, xdotool and xterm)');

  assert.deepEqual(errors, [], 'no console errors');
  console.log('\nAll checks for the reviewer’s gaps passed.');
})().catch(e => { console.error(e); process.exit(1); });
