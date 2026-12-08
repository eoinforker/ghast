// Launches Ghast with a throwaway archive and screenshots every view.
// Run: xvfb-run -a -s "-screen 0 2000x1400x24" node scripts/look.cjs <outdir> [1024x700] [dark]
// LOOK_SCALE=2 draws at twice the pixels, for pictures to hand on (give xvfb a screen twice the size).
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron } = pw;
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
(async () => {
  const out = process.argv[2] || 'shots'; fs.mkdirSync(out, { recursive: true });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-'));
  const app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox', ...(process.env.LOOK_SCALE ? ['--force-device-scale-factor=' + process.env.LOOK_SCALE] : [])], cwd: path.join(__dirname, '..'), env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: home } });
  const errors = [];
  app.on('console', m => { if (m.type() === 'error') errors.push('main: ' + m.text()); });
  let win;
  for (let i = 0; i < 40 && !win; i++) { win = app.windows().find(w => !/#(island|overlay)/.test(w.url())); if (!win) await new Promise(r => setTimeout(r, 250)); }
  win.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  win.on('pageerror', e => errors.push('pageerror: ' + e.message));
  const [W, H] = (process.argv[3] || '1360x860').split('x').map(Number), night = process.argv[4] === 'dark';
  // The real window is resized, not the page inside it, so the bar keeps clear of the caption buttons as it would on a desk.
  await app.evaluate(({ BrowserWindow }, [w, h]) => { const m = BrowserWindow.getAllWindows().find(x => !/#(island|overlay)/.test(x.webContents.getURL())); m.setContentSize(w, h); }, [W, H]); await win.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [W, H], { timeout: 5000 }).catch(() => { throw new Error(`The window would not go to ${W}x${H}. Under xvfb, give it a screen that size: xvfb-run -a -s "-screen 0 1920x1200x24" node …`); });
  if (night) await win.emulateMedia({ colorScheme: 'dark' });
  // The dock is one short row: a shot where it stands taller than that (a tall, empty panel) is reported with the errors.
  const dockCheck = async (pg, n) => { const d = await pg.evaluate(() => { const el = document.querySelector('.dock'); if (!el) return null; const r = el.getBoundingClientRect(); return { h: Math.round(r.height), w: Math.round(r.width), shown: getComputedStyle(el).opacity !== '0' && r.top < innerHeight }; }).catch(() => null); if (d && d.shown && d.h > 90) errors.push(`${n}: the dock is ${d.w}x${d.h}, taller than one row`); };
  const shot = async n => { await win.waitForTimeout(500); await win.screenshot({ path: path.join(out, n + '.png') }); await dockCheck(win, n); };
  const look = async name => { await shot(name); await win.emulateMedia({ colorScheme: night ? 'light' : 'dark' }); await shot(name + (night ? '-light' : '-dark')); await win.emulateMedia({ colorScheme: night ? 'dark' : null }); };
  await win.waitForSelector('.app');
  // The first run, done for real: a name, a capture with the double tap, a why, a mode.
  const go = () => win.locator('.onboarding footer .btn.primary').click();
  await win.waitForSelector('.ob-step.s-hello'); await win.waitForTimeout(1600); await shot('01-onboarding');
  await go(); await win.locator('.ob-line').fill('Checkout redesign'); await shot('02-onboarding-name');
  await go(); await win.waitForSelector('.ob-step.s-first'); await win.waitForTimeout(900); await shot('02-onboarding-first');
  await win.keyboard.press('Control'); await win.keyboard.press('Control');
  let ov; for (let i = 0; i < 40 && !ov; i++) { ov = app.windows().find(w => /#overlay/.test(w.url())); if (!ov) await new Promise(r => setTimeout(r, 250)); }
  await ov.waitForSelector('.ov-bar'); await ov.mouse.move(240, 160); await ov.mouse.down(); await ov.mouse.move(760, 520, { steps: 5 }); await ov.mouse.up().catch(e => { if (!/closed/i.test(e.message)) throw e; });
  await win.waitForSelector('.ob-grid .block'); await win.waitForTimeout(900); await shot('02-onboarding-block');
  await go(); await win.locator('.ob-step.s-why textarea').fill('Because the middle plan is the one that should be chosen.'); await shot('02-onboarding-why');
  await go(); await win.waitForSelector('.ob-solo.landed'); await shot('02-onboarding-landed');
  await go(); await win.waitForSelector('.ob-step.s-rhythm'); await win.waitForTimeout(700); await shot('02-onboarding-rhythm');
  await go(); await win.waitForSelector('.ob-step.s-ready'); await win.waitForTimeout(700); await shot('02-onboarding-ready');
  await go(); await win.waitForSelector('.topbar');
  await shot('03-first');
  const tab = async t => { await win.locator('.tabs button', { hasText: t }).first().click(); };
  await win.locator('.dock .lib').click(); await shot('04-library');
  await tab('Everything'); await shot('04-everything');
  await tab('Throughlines'); await shot('04-throughlines');
  await win.locator('.dock .proj').click(); await shot('05-switcher');
  await win.locator('.side-list .side-item', { hasText: 'Glasshouse' }).click(); await shot('05-channel');
  await win.locator('.tools .icon[title="View"]').click(); await shot('05-viewmenu');
  await win.locator('.pop .seg button', { hasText: 'Moodboard' }).click(); await win.keyboard.press('Escape'); await shot('05-moodboard');
  await win.locator('.tools .icon[title="View"]').click(); await win.locator('.pop .seg button', { hasText: 'List' }).click(); await win.keyboard.press('Escape'); await shot('05-list');
  await win.locator('.tools .icon[title="View"]').click(); await win.locator('.pop .seg button', { hasText: 'Grid' }).click(); await win.keyboard.press('Escape');
  await win.locator('.channel .block').nth(1).click({ button: 'right' }); await shot('05-contextmenu'); await win.keyboard.press('Escape'); await win.mouse.click(W / 2, 96);
  // The grid under the hand: a range, a band, the keyboard, quick look, a carried stack, undo.
  const cellAt = async n => { const b = await win.locator('.channel .block').nth(n).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  await win.locator('.content').evaluate(el => el.scrollTo(0, 330)); await win.waitForTimeout(200);
  await win.locator('.channel .block').nth(0).click({ modifiers: ['Control'] }); await win.locator('.channel .block').nth(2).click({ modifiers: ['Shift'] }); await win.keyboard.press('ArrowRight'); await look('10-selection');
  await win.keyboard.press('Escape');
  await win.mouse.move(30, 260); await win.mouse.down(); await win.mouse.move(420, 420, { steps: 4 }); await win.mouse.move(700, 560, { steps: 4 }); await look('10-band'); await win.mouse.up();
  { const seen = await win.locator('.channel .block').evaluateAll((els, H) => els.findIndex(el => { const r = el.getBoundingClientRect(), y = r.top + r.height / 2; return y > 190 && y < H - 190 && r.left > 300; }), H);
    const from = await cellAt(Math.max(seen, 1));
    await win.mouse.move(from.x, from.y); await win.mouse.down(); await win.mouse.move(from.x + 30, from.y + 60, { steps: 3 });
    // The dock may have stepped aside while the page was scrolled; it is back the moment something is carried.
    await win.waitForTimeout(400); const dock = await win.locator('.dock .proj').boundingBox(); await win.mouse.move(dock.x + 30, dock.y + 20, { steps: 6 });
    const row = await win.locator('.shelf [data-drop^="project:"]').nth(1).boundingBox(); await win.mouse.move(row.x + 150, row.y + 14, { steps: 4 }); await look('10-carry');
    await win.mouse.up(); await look('10-undo'); await win.keyboard.press('Control+z'); await win.waitForTimeout(300); }
  await win.keyboard.press('Escape'); await win.keyboard.press('ArrowRight'); await win.keyboard.press('ArrowRight'); await win.keyboard.press('Space'); await win.waitForSelector('.quick'); await look('10-quicklook'); await win.keyboard.press('Space');
  await win.keyboard.press('Enter'); await win.waitForSelector('.zoomer img'); await win.locator('.zoomer img').click({ position: { x: 200, y: 120 } }); await win.waitForTimeout(400); await look('10-zoom'); await win.keyboard.press('Escape'); await win.keyboard.press('Escape');
  await win.keyboard.press('Escape'); await win.locator('.content').evaluate(el => el.scrollTo(0, 0));
  await win.locator('.fab').click(); await shot('05-add'); await win.keyboard.press('Escape');
  await win.locator('.dock .me').click(); await shot('05-me'); await win.keyboard.press('Escape');
  // Design memory, and what connecting an agent gives; the teams switcher, which says a team needs an account.
  await win.locator('.dock .me').click(); await win.locator('.pop-row', { hasText: 'Design memory' }).click(); await win.waitForSelector('.settings.memory'); await look('17-memory');
  await win.locator('.settings.memory .btn.primary', { hasText: 'Connect an agent' }).click(); await win.waitForSelector('.sheet'); await look('17-memory-connect'); await win.keyboard.press('Escape'); await win.keyboard.press('Escape');
  await win.locator('.dock .round.team').click(); await shot('17-teams'); await win.keyboard.press('Escape');
  // Settings: a page of ruled rows, with a sheet (signing in) able to open over it.
  await win.keyboard.press('Control+,'); await win.waitForSelector('.settings'); await look('16-settings');
  await win.locator('.set-nav button', { hasText: 'Intelligence' }).click(); await win.waitForTimeout(500); await look('16-settings-end');
  await win.locator('.settings .btn', { hasText: 'Sign in' }).click(); await win.waitForSelector('.sheet'); await look('16-account'); await win.keyboard.press('Escape'); await win.keyboard.press('Escape');
  await win.locator('.tools .icon[aria-label="Project"]').click(); await win.waitForSelector('.sheet'); await look('16-project'); await win.keyboard.press('Escape');
  // The palette and Ask, by keyboard alone.
  await win.keyboard.press('Control+k'); await win.waitForSelector('.palette'); await shot('09-palette');
  await win.keyboard.type('pop'); await shot('09-palette-typed'); await win.keyboard.press('Shift+Enter'); await win.waitForSelector('.find'); await look('09-search'); await win.keyboard.press('Escape');
  await win.keyboard.press('Control+k'); await win.keyboard.type('zzqx'); await shot('09-palette-none'); await win.keyboard.press('Escape');
  await win.keyboard.press('Control+k'); await win.keyboard.type('how do the popups get louder?'); await shot('09-palette-ask'); await win.keyboard.press('Enter');
  await win.waitForSelector('.ask'); await win.waitForTimeout(900); await shot('09-ask');
  await win.keyboard.press('Control+k'); await win.keyboard.type('? zeppelins'); await win.keyboard.press('Enter'); await shot('09-ask-nothing'); await win.keyboard.press('Escape');
  await win.locator('.channel .block:has(img)').nth(2).click(); await shot('07-block');
  // The export studio: the picture framed for sharing, with the person's why under it.
  if (await win.locator('.f-actions .f-frame').count()) { await win.keyboard.press('e'); await win.waitForSelector('.studio canvas'); await look('12-studio');
    await win.locator('.st-swatches [aria-label="Sage"]').click(); await win.locator('.st-shapes button', { hasText: '4:3' }).click(); if (await win.locator('.st-switch:not(.on)').count()) await win.locator('.st-switch').click(); await look('12-studio-caption');
    await win.locator('.st-panel header .st-link').click(); await win.keyboard.press('Escape'); await win.waitForSelector('.zoomer img'); }
  await win.locator('.f-connect .btn').first().click(); await shot('07-connect'); await win.keyboard.press('Escape');
  await win.locator('.focus').evaluate(el => el.scrollTo(0, 700)); await shot('07-related'); await win.keyboard.press('Escape');
  await tab('Timeline'); await shot('06-timeline');
  await win.locator('.zoom-track button').nth(2).click(); await shot('06-chapters');
  for (const t of ['Evolution', 'Decisions', 'Standards', 'Themes', 'Look back', 'Tell']) { await tab(t); await shot('08-' + t.toLowerCase().replace(' ', '')); }
  // The themes map: what a group offers, a box drawn round captures, a note written on the map, every group by name.
  await tab('Themes'); await win.locator('.pin').nth(1).hover(); await win.waitForTimeout(500); await shot('11-map-hover'); await win.mouse.move(700, 130);
  await win.locator('.c-offer-line').first().hover(); await win.waitForSelector('.c-offer-look'); await look('11-map-offer'); await win.mouse.move(700, 130);
  { const head = win.locator('.cluster header').nth(1); await head.hover(); await head.locator('.c-add').click(); await win.keyboard.type('Not mine, but they set the tone: loud type, soft grain.'); await win.keyboard.press('Enter'); await win.waitForTimeout(300);
    const pins = await win.locator('.pin').evaluateAll(els => els.slice(0, 2).map(el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right }; }));
    await win.keyboard.press('v'); await win.mouse.move(pins[0].x - 10, pins[0].y - 10); await win.mouse.down(); await win.mouse.move(pins[1].r - 30, pins[0].y + 40, { steps: 4 }); await shot('11-map-box'); await win.mouse.up();
    await win.locator('.map-tools button', { hasText: 'Groups' }).click(); await look('11-map-select'); await win.keyboard.press('Escape'); await win.keyboard.press('Escape'); await win.keyboard.press('h'); }
  // A room: what it is for, and what an agent is handed.
  { const st = await win.evaluate(() => window.ghast.call('state')), ids = st.entries.filter(e => e.project === 'Glasshouse' && e.rationale.trim()).slice(0, 5).map(e => e.id);
    await win.locator('.dock .lib').click(); await tab('Rooms'); await win.locator('.start .tiles button', { hasText: 'Brand guidelines' }).click();
    await win.evaluate(ids => window.ghast.call('state').then(s => window.ghast.call('saveThemes', '@rooms', { groups: s.themes['@rooms'].groups.map(r => ({ ...r, ids })), touched: true })), ids);
    await win.waitForSelector('.room .block'); await look('12-room');
    await win.locator('.room .share-btn').click(); await look('12-room-share'); await win.locator('.sh-agents .btn', { hasText: 'See what’s sent' }).click(); await win.waitForSelector('.ctx .n'); await look('12-room-context'); await win.keyboard.press('Escape');
    await win.locator('.room .room-trail .link', { hasText: 'Rooms' }).click(); await shot('12-rooms');
    await win.locator('.dock .proj').click(); await win.locator('.side-list .side-item', { hasText: 'Glasshouse' }).click(); }
  // The look-back asks only about work that is the person's own. For the picture of being caught up, the example project is taken as theirs.
  await app.evaluate(() => { const a = globalThis.__ghast.archive; for (const e of a.entries) delete e.example; for (const p of a.projects) delete p.example; a.flush(); a.saveProjects(); a.emit('change'); }); await tab('Look back'); await win.waitForSelector('.q-ask textarea');
  for (let i = 0; i < 60 && await win.locator('.q-ask textarea').count(); i++) { await tab('Look back'); await win.locator('.q-ask textarea').fill('Because the first version buried the point.'); await win.locator('.q-ask .btn.primary').click(); await win.waitForTimeout(300); }
  await win.waitForTimeout(250); await win.screenshot({ path: path.join(out, '13-caughtup.png') });
  await win.locator('.dock .proj').click(); await win.locator('.side-new').fill('Fresh'); await win.keyboard.press('Enter'); await shot('14-start');
  await win.locator('.dock .proj').click(); await win.locator('.side-list .side-item', { hasText: 'Glasshouse' }).click();
  await win.emulateMedia({ colorScheme: 'dark' }); await shot('15-dark'); await win.locator('.channel .block:has(img)').nth(2).click(); await shot('15-dark-block');
  await win.keyboard.press('Escape'); await win.keyboard.press('Control+k'); await win.keyboard.type('type'); await shot('15-dark-palette');
  await win.keyboard.press('Escape'); await win.keyboard.press('Control+k'); await win.keyboard.type('? decisions'); await win.keyboard.press('Enter'); await win.waitForSelector('.ask'); await shot('15-dark-ask');
  console.log(JSON.stringify({ errors, windows: app.windows().map(w => w.url()) }, null, 1));
  await app.close();
})().catch(e => { console.error(e); process.exit(1); });
