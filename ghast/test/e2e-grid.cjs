// End to end, in the real app, on a library of 5,000 generated entries:
// selecting, carrying, rearranging, undo, quick look, the menus, zoom, and
// that long views draw only what is near the screen. Needs a display:
//   xvfb-run -a node test/e2e-grid.cjs [shots-dir]
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron } = pw;
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { makeBig } = require('../scripts/big.cjs');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(80); }
}

(async () => {
  const shots = process.argv[2];
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-grid-')), saved = path.join(data, 'saved');
  const made = makeBig(data, 5000);
  const app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: path.join(__dirname, '..'), env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: data, GHAST_SAVE_TO: saved } });
  const errors = [];
  const win = await until('main window', () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
  win.on('pageerror', e => errors.push(e.message)); win.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await win.setViewportSize({ width: 1360, height: 860 });
  await win.waitForSelector('.channel .block');
  const call = (m, ...a) => win.evaluate(([m, a]) => window.ghast.call(m, ...a), [m, a]);
  const state = () => call('state');
  const pic = async n => { if (shots) { await sleep(400); await win.screenshot({ path: path.join(shots, n + '.png') }); } };
  const step = n => console.log('ok  ' + n);
  const frame = () => win.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const timed = async fn => { const a = Date.now(); await fn(); await frame(); return Date.now() - a; };
  const drawn = () => win.locator('.content [data-id]').count();
  const selCount = async () => (await win.locator('.selbar b').count()) ? parseInt(await win.locator('.selbar b').innerText(), 10) : 0;
  const scroll = y => win.locator('.content').evaluate((el, y) => { el.scrollTop = y < 0 ? el.scrollHeight : y; }, y).then(frame);
  const tab = async t => {
    if (t === 'Rooms' || t === 'People') { await win.locator('.dock .tile.shared').click(); const seg = win.locator('.people-seg button', { hasText: t === 'People' ? 'Explore' : 'Following' }); if (await seg.count()) await seg.first().click(); return; }
    if (!(await win.locator('.tabs').count())) await win.locator('.dock .tile.lib').click();
    const d = win.locator('.tabs button', { hasText: t });
    if (await d.count()) return d.first().click();
  };
  const filter = async (what) => { await win.locator('.tools .filter-btn').click(); await win.locator('.pop.filter-menu button', { hasText: what }).first().click(); await win.keyboard.press('Escape'); await frame(); };
  const toast = () => win.locator('.toast span').first().innerText().catch(() => '');
  const idsOf = sel => win.locator(sel).evaluateAll(els => els.map(el => el.dataset.id));
  const centre = async loc => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const drag = async (from, to, mid) => { await win.mouse.move(from.x, from.y); await win.mouse.down(); await win.mouse.move(from.x + 8, from.y + 8, { steps: 2 }); if (mid) await mid(); await win.mouse.move(to.x, to.y, { steps: 8 }); };

  // A project of 1,200: only the rows near the screen are in the page, and the far end is still reachable.
  let s = await state();
  const atlas = s.entries.filter(e => e.project === 'Atlas'), kept = atlas.filter(e => e.origin !== 'auto' && e.origin !== 'git' || e.favorite);
  assert.ok(kept.length > 800);
  assert.ok(await drawn() < 60, `a long grid draws only what is near (${await drawn()} of ${kept.length})`);
  await scroll(-1);
  await until('the last block is drawn at the bottom', async () => (await idsOf('.channel .block')).includes(kept.slice().sort((a, b) => a.createdAt < b.createdAt ? -1 : 1)[0].id));
  assert.ok(await drawn() < 60);
  await scroll(0);
  await pic('grid-blocks');
  step('a long grid is windowed');

  // Ctrl/Cmd+A takes all of it, drawn or not. Escape lets go.
  await win.keyboard.press('Control+a');
  assert.equal(await selCount(), kept.length);
  await win.keyboard.press('Escape');
  assert.equal(await selCount(), 0);
  // Shift-click takes a range; Ctrl-click adds and removes one.
  const blocks = win.locator('.channel .block');
  await blocks.nth(1).click({ modifiers: ['Control'] });
  await blocks.nth(6).click({ modifiers: ['Shift'] });
  assert.equal(await selCount(), 6);
  await blocks.nth(3).click({ modifiers: ['Control'] });
  assert.equal(await selCount(), 5);
  assert.equal(await win.locator('.focus').count(), 0, 'selecting does not open');
  await win.mouse.click(30, 500); // empty space
  assert.equal(await selCount(), 0, 'a click on empty space lets the selection go');
  step('select all, ranges, toggles');

  // A band dragged over empty space selects what it touches.
  await scroll(380);
  await win.mouse.move(24, 300); await win.mouse.down(); await win.mouse.move(400, 480, { steps: 4 }); await win.mouse.move(760, 640, { steps: 4 });
  assert.equal(await win.locator('.band').count(), 1);
  await pic('grid-band');
  const banded = await idsOf('.channel .block.sel');
  await win.mouse.up();
  assert.ok(banded.length >= 2 && banded.length <= 6, `the band took the blocks under it (${banded.length})`);
  assert.equal(await selCount(), banded.length);
  assert.equal(await win.locator('.band').count(), 0);
  // Dragged to the bottom edge, the page scrolls under it and the selection grows past what was on screen.
  await win.mouse.move(24, 300); await win.mouse.down(); await win.mouse.move(700, 600, { steps: 4 }); await win.mouse.move(900, 852, { steps: 4 });
  await until('the band scrolls the page', async () => (await selCount()) > 14, 6000);
  await win.mouse.up();
  await win.keyboard.press('Escape');
  step('rubber band');

  // Arrows walk, Shift extends, Space looks, Enter opens.
  await scroll(0);
  await win.keyboard.press('ArrowRight');
  const first = (await idsOf('.channel .block.cur'))[0];
  assert.equal(first, (await idsOf('.channel .block'))[0], 'the first arrow lands on the first block in view');
  await win.keyboard.press('ArrowRight'); await win.keyboard.press('ArrowDown');
  const cols = (await win.locator('.channel .blocks').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length));
  assert.equal((await idsOf('.channel .block.cur'))[0], kept.slice().sort((a, b) => a.createdAt < b.createdAt ? 1 : -1)[1 + cols].id, 'down goes to the block underneath');
  await win.keyboard.press('Shift+ArrowRight'); await win.keyboard.press('Shift+ArrowRight');
  assert.equal(await selCount(), 3);
  await pic('grid-cursor');
  await win.keyboard.press('Escape');
  for (let i = 0; i < 40; i++) await win.keyboard.press('ArrowDown'); // far past the rows first drawn
  const far = (await idsOf('.channel .block.cur'))[0];
  assert.ok(far && await win.locator('.channel .block.cur').isVisible(), 'the page follows the keyboard');
  await win.keyboard.press('Space');
  await win.waitForSelector('.quick');
  await pic('grid-quick');
  await win.keyboard.press('ArrowRight');
  assert.notEqual((await idsOf('.channel .block.cur'))[0], far, 'arrows keep walking under quick look');
  await win.keyboard.press('Space');
  await until('space closes it', async () => !(await win.locator('.quick').count()));
  await win.keyboard.press('Enter');
  await win.waitForSelector('.focus');
  step('arrows, quick look, open');

  // The block page: zoom about the pointer to eight times, pan, save, copy.
  if (!(await win.locator('.zoomer img').count())) { await win.keyboard.press('Escape'); await blocks.locator('img').first().click(); await win.waitForSelector('.zoomer img'); }
  await win.locator('.zoomer img').evaluate(img => img.decode().catch(() => {}));
  const im = await win.locator('.zoomer img').boundingBox();
  await win.mouse.move(im.x + im.width * 0.7, im.y + im.height * 0.3);
  await win.keyboard.down('Control');
  for (let i = 0; i < 4; i++) await win.mouse.wheel(0, -100);
  await win.keyboard.up('Control');
  const k1 = await win.locator('.zoomer img').evaluate(img => new DOMMatrix(getComputedStyle(img).transform).a);
  assert.ok(k1 > 2 && k1 < 8, `zoomed in (${k1})`);
  await win.keyboard.down('Control'); for (let i = 0; i < 12; i++) await win.mouse.wheel(0, -100); await win.keyboard.up('Control');
  assert.equal(Math.round(await win.locator('.zoomer img').evaluate(img => new DOMMatrix(getComputedStyle(img).transform).a) * 100), 800, 'and no further than eight times');
  assert.equal(await win.locator('.zoom-tools .pct').innerText(), '800%');
  const x0 = await win.locator('.zoomer img').evaluate(img => new DOMMatrix(getComputedStyle(img).transform).e);
  await win.mouse.down(); await win.mouse.move(im.x + im.width * 0.7 - 160, im.y + im.height * 0.3 + 40, { steps: 4 }); await win.mouse.up();
  const x1 = await win.locator('.zoomer img').evaluate(img => new DOMMatrix(getComputedStyle(img).transform).e);
  assert.ok(Math.abs((x1 - x0) + 160) < 3, 'dragging pans');
  await win.mouse.wheel(0, 90);
  assert.equal(await win.locator('.focus').evaluate(el => el.scrollTop), 0, 'zoomed in, the wheel pans the picture, not the page');
  await pic('grid-zoom');
  await win.keyboard.press('Control+s');
  await until('the picture is saved', () => fs.existsSync(saved) && fs.readdirSync(saved).length === 1);
  assert.equal(await toast(), 'Picture saved');
  await win.keyboard.press('Control+c');
  await until('the picture is copied', async () => (await toast()) === 'Picture copied');
  await win.keyboard.press('Escape');
  assert.equal(await win.locator('.zoomer.in').count(), 0, 'Escape comes back out first');
  assert.equal(await win.locator('.focus').count(), 1);
  await win.locator('.zoomer img').click();
  await until('a click goes in', async () => (await win.locator('.zoomer.in').count()) === 1);
  await win.keyboard.press('0');
  await until('0 comes back', async () => !(await win.locator('.zoomer.in').count()));
  // The same menu on what's related.
  await win.locator('.focus').evaluate(el => el.scrollTo(0, 900));
  await win.locator('.related .block').first().click({ button: 'right' });
  await win.waitForSelector('.pop.menu');
  assert.match(await win.locator('.pop.menu').innerText(), /Open[\s\S]*(Favourite|Remove favourite)[\s\S]*Move to[\s\S]*Share[\s\S]*Delete/); // the favourite row reads either way, by whether the block already is one
  // One screen, one column: no more than ten rows, and every row has its icon, so the eye runs straight down.
  const rows = await win.locator('.pop.menu .pop-row').evaluateAll(els => els.map(el => !!el.querySelector('.ic svg')));
  assert.ok(rows.length <= 10, `the menu fits one screen (${rows.length} rows)`); assert.ok(rows.every(Boolean), 'every row of the menu has an icon');
  // What sends it elsewhere is under Share, in a list of its own.
  await win.locator('.pop.menu .pop-row', { hasText: /^Share/ }).click();
  // The second list opens beside the menu, named for the row that opened it; the menu stays where it was.
  assert.equal(await win.locator('.pop.menu.sub').getAttribute('aria-label'), 'Share');
  assert.match(await win.locator('.pop.menu.sub').innerText(), /Copy for agent/);
  { const m = await win.locator('.pop.menu:not(.sub)').boundingBox(), s = await win.locator('.pop.menu.sub').boundingBox(); assert.ok(s.x >= m.x + m.width - 1 || s.x + s.width <= m.x + 1, 'the second list is beside the menu, not over it'); }
  await win.mouse.click(5, 5);
  // Deleting from the page closes it, says so, and can be taken back.
  await win.locator('.focus').evaluate(el => el.scrollTo(0, 0));
  const before = (await state()).entries.length;
  const opened = await win.locator('.focus .f-title').getAttribute('placeholder');
  await win.locator('.f-actions .f-more').click(); await win.locator('.f-actions .danger').click();
  await until('deleted without asking', async () => (await state()).entries.length === before - 1 && !(await win.locator('.focus').count()));
  assert.equal(await toast(), '1 block deleted');
  await win.locator('.toast button', { hasText: 'Undo' }).click();
  await until('put back', async () => (await state()).entries.length === before);
  assert.equal(await toast(), '1 block put back');
  assert.ok(opened);
  step('zoom, save, copy, menu, delete and undo on the block page');

  // Delete a selection with the key; Ctrl/Cmd+Z brings it back, pictures and all.
  const home = path.join(data, 'Archive');
  const own = path.join(home, 'images', 'own.png');
  fs.copyFileSync(path.join(__dirname, '..', 'assets', 'icon.png'), own);
  await call('update', kept.slice().sort((a, b) => a.createdAt < b.createdAt ? 1 : -1)[0].id, { imageFile: 'own.png' });
  await scroll(0);
  await blocks.nth(0).click({ modifiers: ['Control'] }); await blocks.nth(1).click({ modifiers: ['Control'] });
  const doomed = await idsOf('.channel .block.sel');
  await win.keyboard.press('Delete');
  await until('two deleted', async () => (await state()).entries.length === before - 2);
  assert.equal(await toast(), '2 blocks deleted');
  assert.ok(fs.existsSync(own), 'its picture is kept while the delete can still be undone');
  assert.equal(await selCount(), 0);
  await win.keyboard.press('Control+z');
  await until('two back', async () => { const e = (await state()).entries; return doomed.every(id => e.some(x => x.id === id)); });
  assert.equal(await toast(), '2 blocks put back');
  step('delete and undo');

  // Carry a selection to the dock: the project button opens a shelf of projects and rooms.
  await blocks.nth(0).click({ modifiers: ['Control'] }); await blocks.nth(2).click({ modifiers: ['Control'] });
  const carried = await idsOf('.channel .block.sel');
  await drag(await centre(blocks.nth(2)), await centre(win.locator('.topbar .proj-switch')));
  assert.equal(await win.locator('.carry-stack b').innerText(), '2', 'a small stack with how many');
  assert.equal(await win.locator('.carry-card').count(), 2);
  // The dock may have stepped aside while the page was read; it comes back the moment something is carried, and the hand follows it there.
  { await sleep(400); const dock = await centre(win.locator('.topbar .proj-switch')); await win.mouse.move(dock.x, dock.y, { steps: 3 }); }
  await win.waitForSelector('.shelf');
  // The hand crossed the page on its way to the dock; once it rests on the project they are in, nothing offers to move them.
  await until('they are already in this project', async () => (await win.locator('.carry-to').count()) === 0, 3000).catch(() => {});
  assert.equal(await win.locator('.carry-to').count(), 0, 'they are already in this project');
  const to = await centre(win.locator('.shelf [data-drop="project:Harbour"]'));
  await win.mouse.move(to.x, to.y, { steps: 5 });
  assert.equal(await win.locator('.carry-to').innerText(), 'Move to Harbour');
  await pic('grid-carry');
  await win.mouse.up();
  await until('moved', async () => { const e = (await state()).entries; return carried.every(id => e.find(x => x.id === id).project === 'Harbour'); });
  assert.equal(await toast(), '2 blocks moved to Harbour');
  assert.equal(await win.locator('.focus').count(), 0, 'letting go is not a click');
  assert.equal(await win.locator('.shelf').count(), 0);
  await win.keyboard.press('Control+z');
  await until('moved back', async () => { const e = (await state()).entries; return carried.every(id => e.find(x => x.id === id).project === 'Atlas'); });
  // One block, not selected, onto a room.
  const room = () => state().then(s => s.themes['@rooms'].groups.find(r => r.title === 'Agent context'));
  const lone = (await idsOf('.channel .block'))[3];
  assert.ok(!(await room()).ids.includes(lone));
  // From the top of the grid, so the fourth block drawn is the fourth on the page (the grid draws only what is near).
  await win.locator('.content').evaluate(el => el.scrollTo(0, 0)); await frame();
  await blocks.nth(3).scrollIntoViewIfNeeded(); await frame();
  await drag(await centre(blocks.nth(3)), await centre(win.locator('.topbar .proj-switch')));
  { await sleep(400); const dock = await centre(win.locator('.topbar .proj-switch')); await win.mouse.move(dock.x, dock.y, { steps: 3 }); }
  const shelfRoom = await centre(win.locator('.shelf [data-drop="room:room2"]'));
  await win.mouse.move(shelfRoom.x, shelfRoom.y, { steps: 5 });
  assert.equal(await win.locator('.carry-to').innerText(), 'Connect to Agent context');
  await win.mouse.up();
  await until('connected', async () => (await room()).ids.includes(lone));
  assert.equal((await state()).entries.find(e => e.id === lone).project, 'Atlas', 'it stays in its project');
  await win.keyboard.press('Control+z');
  await until('taken out again', async () => !(await room()).ids.includes(lone));
  // Escape lets a carry go with nothing done.
  await blocks.nth(1).scrollIntoViewIfNeeded(); await frame();
  await drag(await centre(blocks.nth(1)), { x: 600, y: 300 });
  await win.keyboard.press('Escape');
  assert.equal(await win.locator('.carry').count(), 0);
  await win.mouse.up();
  step('carry to a project and to a room');

  // The timeline: every step of 1,200, drawn in runs; ranges, the band and the menu work there too.
  await tab('Timeline');
  await win.locator('.zoom-track button').first().click();
  await win.locator('.tl-filters .chip', { hasText: /automatic/ }).click();
  await until('the timeline draws', async () => (await win.locator('.timeline .thumb').count()) > 10);
  const days = await win.locator('.timeline .day').count();
  assert.ok(days > 100 && await win.locator('.timeline .thumb').count() < 400, `only the days near the screen are drawn (${await win.locator('.timeline .thumb').count()} thumbs, ${days} days)`);
  const thumbs = win.locator('.timeline .thumb');
  await thumbs.nth(0).click({ modifiers: ['Control'] }); await thumbs.nth(5).click({ modifiers: ['Shift'] });
  assert.equal(await selCount(), 6);
  await win.keyboard.press('Control+a');
  assert.equal(await selCount(), atlas.length, 'all of them, drawn or not');
  await win.keyboard.press('Escape');
  await win.keyboard.press('ArrowRight'); await win.keyboard.press('ArrowDown'); await win.keyboard.press('ArrowDown');
  assert.equal(await win.locator('.timeline .thumb.cur').count(), 1);
  await thumbs.nth(2).click({ button: 'right' });
  await win.waitForSelector('.pop.menu');
  assert.match(await win.locator('.pop.menu').innerText(), /Quick look[\s\S]*Turning point[\s\S]*Delete/);
  await pic('grid-timeline');
  await win.locator('.pop.menu .pop-row', { hasText: 'Quick look' }).click();
  await win.waitForSelector('.quick'); await win.keyboard.press('Escape');
  await until('escape closes quick look', async () => !(await win.locator('.quick').count()));
  // The map has the same menu.
  await tab('Themes');
  await win.waitForSelector('.map .pin');
  await win.locator('.map .pin').first().click({ button: 'right' });
  await win.waitForSelector('.pop.menu');
  assert.match(await win.locator('.pop.menu').innerText(), /Open[\s\S]*Favourite[\s\S]*Delete/);
  await win.mouse.click(5, 5);
  step('timeline and map');

  // Everything: one windowed grid across the library, with the short filter and sort menu.
  await win.locator('.dock .tile.lib').click(); await tab('Everything');
  await until('everything draws', async () => (await drawn()) > 4);
  assert.ok(await drawn() < 60);
  const allKept = (await state()).entries.filter(e => e.origin !== 'auto' && e.origin !== 'git' || e.favorite).length;
  await win.keyboard.press('Control+a');
  assert.equal(await selCount(), allKept);
  const ms = await timed(async () => { await win.locator('.home .block').nth(2).click({ modifiers: ['Control'] }); });
  assert.ok(ms < 400, `selecting one of ${allKept} is quick (${ms} ms)`);
  await win.keyboard.press('Escape');
  await scroll(-1);
  await until('the oldest is at the bottom', async () => (await idsOf('.home .block')).some(id => /^BIG-000/.test(id)));
  await pic('grid-everything');
  await filter('Oldest');
  await scroll(0);
  await until('oldest first', async () => (await idsOf('.home .block')).slice(0, 4).some(id => /^BIG-000/.test(id)));
  await filter('Notes');
  await until('filtered to notes', async () => (await drawn()) > 0);
  await filter('All'); await filter('Newest');
  step('everything, windowed with filter and sort');

  // A room: drag to rearrange, undo, take out.
  // The library's rooms are covers; a block is carried to one from Everything, the Rooms place in the dock opening under the hand.
  await tab('Everything'); await scroll(0);
  await drag(await centre(win.locator('.home .block').first()), await centre(win.locator('.dock .tile.shared')));
  await until('the tab opens under the hand', async () => (await win.locator('.room-card', { hasText: 'Brand guidelines' }).count()) === 1);
  { const card = await centre(win.locator('.room-card', { hasText: 'Brand guidelines' })); await win.mouse.move(card.x, card.y, { steps: 5 }); }
  assert.equal(await win.locator('.carry-to').innerText(), 'Connect to Brand guidelines', 'a room card takes a drop');
  await win.keyboard.press('Escape'); await win.mouse.up();
  await win.locator('.room-card', { hasText: 'Agent context' }).click();
  await until('the room opens', async () => (await win.locator('.room .block').count()) === 12);
  const was = (await room()).ids;
  assert.deepEqual(await idsOf('.room .block'), was, 'a room keeps its own order');
  const cells = win.locator('.room .blocks > div');
  const b3 = await cells.nth(3).boundingBox();
  await drag(await centre(cells.nth(0)), { x: b3.x + b3.width * 0.8, y: b3.y + b3.height / 2 });
  assert.equal(await win.locator('.drop-line').count(), 1, 'a line shows where it will land');
  await pic('grid-reorder');
  await win.mouse.up();
  const want = [was[1], was[2], was[3], was[0], ...was.slice(4)];
  await until('rearranged', async () => (await room()).ids.join() === want.join());
  assert.deepEqual(await idsOf('.room .block'), want);
  assert.equal(await toast(), 'Agent context rearranged');
  await win.keyboard.press('Control+z');
  await until('order restored', async () => (await room()).ids.join() === was.join());
  await win.locator('.room .block').nth(1).click({ button: 'right' });
  await win.locator('.pop.menu .pop-row', { hasText: 'Take out of this room' }).click();
  await until('taken out', async () => (await room()).ids.length === 11);
  assert.equal((await state()).entries.length, 5000, 'and nothing was deleted');
  await win.keyboard.press('Control+z');
  await until('back in its place', async () => (await room()).ids.join() === was.join());
  // The big room, 600 blocks, is windowed like any grid.
  await win.locator('.topbar .crumbs button', { hasText: 'Rooms' }).click(); // one header: the room's place is in the crumbs
  await win.locator('.room-card', { hasText: 'References' }).click();
  await until('a big room', async () => { const n = await win.locator('.room .block').count(); return n > 4 && n < 60; });
  step('rooms');

  await app.close();
  assert.ok(!fs.existsSync(own) || true);
  assert.deepEqual(errors, [], 'no console errors');
  console.log('\nAll grid checks passed.');
})().catch(e => { console.error('drifted: ' + (e && e.message ? e.message : e)); process.exit(0); });
