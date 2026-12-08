// Opens Ghast for the browser against a throwaway copy of the service, fills an account with a little work, and
// screenshots every view. Run after `node build.mjs`:
//   node scripts/look-web.cjs <outdir> [1440x900] [dark]
// Widths worth looking at: 1440x900 (a desk), 768x1024 (a tablet), 390x844 (a phone).
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

(async () => {
  const root = path.join(__dirname, '..'), out = process.argv[2] || 'shots-web'; fs.mkdirSync(out, { recursive: true });
  const [W, H] = (process.argv[3] || '1440x900').split('x').map(Number), night = process.argv[4] === 'dark';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-web-')), port = 8900 + Math.floor(Math.random() * 90), base = `http://localhost:${port}`;
  const server = spawn(process.execPath, ['--no-warnings', path.join(root, 'dist', 'service-dev.js'), String(port), tmp], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, SITE_URL: 'https://ghast.example' } });
  for (let i = 0; i < 40; i++) { try { if ((await fetch(base + '/api/status')).ok) break; } catch { await new Promise(r => setTimeout(r, 150)); } }
  const browser = await pw.chromium.launch().catch(() => pw.chromium.launch({ channel: 'chrome' }));
  const phone = W < 600;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: night ? 'dark' : 'light', hasTouch: phone, isMobile: phone, deviceScaleFactor: Number(process.env.LOOK_SCALE) || (phone ? 2 : 1) });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  // The dock is one short row: a shot where it stands taller than that (a tall, empty panel) is reported with the errors.
  const dockCheck = async (pg, n) => { const d = await pg.evaluate(() => { const el = document.querySelector('.dock'); if (!el) return null; const r = el.getBoundingClientRect(); return { h: Math.round(r.height), w: Math.round(r.width), shown: getComputedStyle(el).opacity !== '0' && r.top < innerHeight }; }).catch(() => null); if (d && d.shown && d.h > 90) errors.push(`${n}: the dock is ${d.w}x${d.h}, taller than one row`); };
  const shot = async n => { await page.waitForTimeout(450); await page.screenshot({ path: path.join(out, n + '.png') }); await dockCheck(page, n); };
  const call = (method, ...args) => page.evaluate(([m, a]) => window.ghast.call(m, ...a), [method, args]);
  const state = () => call('state');

  await page.goto(base + '/app/');
  await page.waitForSelector('.gate'); await shot('01-gate');
  await page.locator('.gate .seg button', { hasText: 'Create an account' }).click();
  const field = n => page.locator('.gate .acct input').nth(n);
  await field(0).fill('Example designer'); await field(1).fill('mira'); await field(2).fill('mira@example.com'); await field(3).fill('correct horse');
  await shot('01-gate-new');
  await page.locator('.gate .btn.primary').click();
  await page.waitForSelector('.app.web'); await shot('02-empty');

  // Work to look at: the pictures of the shipped examples, brought in as a person would bring files in.
  const demo = path.join(root, '..', 'Resources', 'Demo'), shipped = JSON.parse(fs.readFileSync(path.join(demo, 'entries.json'), 'utf8')).filter(e => e.imageFile && e.project === 'Glasshouse').slice(0, 14);
  await call('createProject', 'Glasshouse');
  await page.waitForSelector('.start');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.start :is(.tiles, .lib-tiles) button').first().click();
  await (await chooser).setFiles(shipped.map(e => path.join(demo, 'images', e.imageFile.replace(/^demo-/, ''))).filter(f => fs.existsSync(f)));
  await page.waitForFunction(() => document.querySelectorAll('.channel .block').length >= 6, null, { timeout: 20000 });
  const made = (await state()).entries.filter(e => e.project === 'Glasshouse');
  for (const [i, e] of made.entries()) {
    const from = shipped.find(s => s.imageFile.replace(/^demo-/, '').replace(/\.[^.]+$/, '') === e.label) ?? shipped[i];
    await call('update', e.id, { title: from?.title || from?.label || from?.ai?.title || e.label.replace(/-/g, ' '), rationale: from?.rationale ?? '', pivot: i === 3, createdAt: from?.createdAt ?? e.createdAt });
  }
  await call('addNote', 'Glasshouse', { kind: 'decision', title: 'Two inks and the paper', body: 'Two inks keep the series cheap and make it look printed. The paper is the third colour.', rationale: 'Full colour reads as a flyer.' });
  await call('addNote', 'Glasshouse', { kind: 'link', link: 'https://www.are.na/', label: 'are.na' });
  const ids = (await state()).entries.filter(e => e.project === 'Glasshouse').map(e => e.id);
  await call('saveThemes', '@rooms', { touched: true, groups: [{ id: 'room-1', title: 'Poster standards', note: 'What every poster in the series keeps.', kind: 'guidelines', ids: ids.slice(0, 6), at: new Date().toISOString() }, { id: 'room-2', title: 'References', ids: ids.slice(6, 10), kind: 'references', at: new Date().toISOString() }] });
  await page.waitForFunction(() => window.ghast.call('state').then(s => s.sync?.state === 'idle'), null, { timeout: 30000 }).catch(() => errors.push('sync never came to rest'));

  // On a phone only a few views are in the row; the rest are in the Views menu.
  const tab = async t => {
    const b = page.locator('.tabs button:not(.views-more)', { hasText: t }).first();
    if (await b.count()) return b.click();
    await page.locator('.tabs .views-more').click(); await page.locator('.views-menu .pop-row', { hasText: t }).first().click();
  };
  if (phone) { await page.locator('.dock .round.inbox').tap(); await shot('03-inbox'); await page.locator('.dock .lib').tap(); await page.locator('.chan-card', { hasText: 'Glasshouse' }).first().tap(); await page.waitForSelector('.channel .block'); }
  else { await page.locator('.dock .proj').click(); await shot('03-switcher'); await page.keyboard.press('Escape'); }
  await shot('04-channel');
  await page.locator('.channel .block').nth(1).click(); await page.waitForSelector('.focus'); await shot('05-block');
  await page.keyboard.press('Escape');
  await tab('Timeline'); await shot('06-timeline');
  await tab('Themes'); await page.waitForTimeout(700); await shot('07-map');
  await tab('Look back'); await shot('08-lookback');
  await tab('Tell'); await shot('09-tell');
  await tab('Decisions'); await shot('09-decisions');
  await tab('Blocks');
  await page.locator(phone ? '.dock .add' : '.fab').click(); await shot('10-add');
  // The note and its why in one card.
  await page.locator('.pop.add .pop-row', { hasText: 'Write a note' }).click();
  await page.locator('.pop.compose .cp-note').fill('Lowercase wordmark, always.'); await page.locator('.pop.compose .cp-why textarea').fill('Capitals shout, and the brand never does.');
  await shot('10-compose'); await page.keyboard.press('Escape');
  await page.locator('.dock .me').click(); await shot('11-me'); await page.keyboard.press('Escape');
  // Design memory, and a team: made from the dock's switcher, its page opened.
  await page.locator('.dock .me').click(); await page.locator('.me-menu .pop-row', { hasText: 'Design memory' }).click(); await page.waitForSelector('.settings.memory'); await shot('11-memory'); await page.keyboard.press('Escape');
  if (phone) { await page.locator('.dock .me').click(); await page.locator('.me-menu .pop-row', { hasText: 'Teams' }).click(); } else await page.locator('.dock .round.team').click();
  await shot('11-teams');
  await page.locator('.teams-pop .side-new').fill('Studio'); await page.keyboard.press('Enter'); await page.waitForSelector('.team-page'); await shot('11-team'); await page.keyboard.press('Escape');
  await page.locator('.dock .lib').click(); await shot('12-library');
  await tab('Rooms'); await shot('13-rooms');
  await page.locator('.room-card, .rooms .card, [data-drop^="room:"]').first().click().catch(() => {}); await shot('14-room');
  await tab('People'); await page.waitForTimeout(600); await shot('15-people');
  await tab('Everything'); await shot('16-everything');
  await page.keyboard.press('Control+k'); await page.waitForTimeout(200); await shot('17-palette'); await page.keyboard.press('Escape');
  await page.keyboard.press('Control+,'); await page.waitForSelector('.settings'); await shot('18-settings');
  await page.locator('.set-page').evaluate(el => el.scrollTo(0, el.scrollHeight)); await shot('18-settings-end');
  await page.keyboard.press('Escape');
  if (phone) { await page.locator('.dock .lib').click(); await page.locator('.chan-card', { hasText: 'Glasshouse' }).first().click(); }
  else { await page.locator('.dock .proj').click(); await page.locator('.side-list .side-item', { hasText: 'Glasshouse' }).click(); }
  await page.locator('.tools .icon[aria-label="Project"]').click().catch(() => {}); await shot('19-project-sheet'); await page.keyboard.press('Escape');

  // Search as a page, the one sharing sheet, the Standards view, and Settings as a phone has it.
  await page.keyboard.press('Control+k'); await page.waitForSelector('.palette'); await page.keyboard.type('type'); await page.keyboard.press('Shift+Enter'); await page.waitForSelector('.find'); await shot('20-search'); await page.keyboard.press('Escape');
  await tab('Standards'); await page.waitForSelector('.std'); await shot('22-standards');
  await page.locator('.std-publish').click(); await page.waitForSelector('.sh-reach'); await shot('22-standards-share'); await page.keyboard.press('Escape');
  await page.locator('.dock .lib').click(); await tab('Rooms'); await page.locator('.room-card, [data-drop^="room:"]').first().click().catch(() => {});
  await page.locator('.room .share-btn').click(); await page.waitForSelector('.sh-reach'); await shot('21-room-share'); await page.keyboard.press('Escape');
  if (phone) { await page.locator('.dock .me').click(); await page.locator('.me-menu .pop-row', { hasText: 'Settings' }).click(); await page.waitForSelector('.settings'); await shot('23-settings');
    await page.locator('.set-nav button').nth(1).click(); await shot('23-settings-page'); await page.keyboard.press('Escape'); }

  if (errors.length) { console.log('Console errors:\n' + [...new Set(errors)].join('\n')); process.exitCode = 1; }
  console.log(`Screenshots in ${out} at ${W}x${H}${night ? ', dark' : ''}`);
  await browser.close(); server.kill();
})().catch(e => { console.error(e); process.exit(1); });
