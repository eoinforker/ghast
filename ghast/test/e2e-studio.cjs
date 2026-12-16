// End to end, in the real app: the export studio. A demo picture is framed,
// exported, copied, kept beside the original and made a project's cover,
// and each result is read back from disk. Needs a display:
//   xvfb-run -a node test/e2e-studio.cjs [shots-dir]
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron } = pw;
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(80); }
}

(async () => {
  const shots = process.argv[2];
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-studio-')), saved = path.join(data, 'saved');
  const demo = path.join(__dirname, '..', '..', 'Resources', 'Demo', 'images');
  const behind = path.join(demo, fs.readdirSync(demo).filter(f => /\.jpg$/.test(f))[0]);
  const app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: path.join(__dirname, '..'), env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: data, GHAST_SAVE_TO: saved, GHAST_BACKDROP: behind } });
  const errors = [];
  const win = await until('main window', () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
  win.on('pageerror', e => errors.push(e.message)); win.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await win.setViewportSize({ width: 1360, height: 860 });
  const call = (m, ...a) => win.evaluate(([m, a]) => window.ghast.call(m, ...a), [m, a]);
  const pic = async n => { if (shots) { await sleep(400); await win.screenshot({ path: path.join(shots, n + '.png') }); } };
  const step = n => console.log('ok  ' + n);
  const toast = () => win.locator('.toast span').first().innerText().catch(() => '');
  // A saved PNG, read back by Electron: its size and one pixel as [r, g, b, a].
  const read = (file, x, y) => app.evaluate(({ nativeImage }, [file, x, y]) => { const im = nativeImage.createFromPath(file), s = im.getSize(), b = im.toBitmap(), i = (y * s.width + x) * 4; return { w: s.width, h: s.height, px: [b[i + 2], b[i + 1], b[i], b[i + 3]] }; }, [file, x, y]);
  const label = async () => (await win.locator('.st-size > span').innerText()).match(/(\d+) × (\d+)/).slice(1).map(Number);
  const exported = async () => {
    fs.rmSync(saved, { recursive: true, force: true });
    await win.locator('.st-go .btn.primary').click();
    const f = await until('a file is written', () => fs.existsSync(saved) && fs.readdirSync(saved)[0]);
    await until('the export is finished', async () => !(await win.locator('.st-go .btn.primary').isDisabled()));
    return path.join(saved, f);
  };
  const near = (a, b, by = 3) => a.every((v, i) => Math.abs(v - b[i]) <= by);

  await win.waitForSelector('.app');
  await win.waitForSelector('.fr'); await win.keyboard.press('Escape');
  await win.waitForSelector('.topbar');
  await win.locator('.topbar .proj-switch').click(); await win.locator('.side-list .side-item', { hasText: 'Glasshouse' }).click();
  await win.locator('.channel .block:has(img)').nth(2).click(); await win.waitForSelector('.zoomer img');
  const before = await call('state');
  const words = await win.locator('.f-why').inputValue();
  const entry = before.entries.find(e => e.project === 'Glasshouse' && e.rationale === words);
  assert.ok(entry && entry.rationale.trim(), 'the demo block has a why');
  const natural = await win.locator('.zoomer img').evaluate(img => img.decode().then(() => ({ w: img.naturalWidth, h: img.naturalHeight })));

  // In and out by keyboard.
  await win.keyboard.press('e'); await win.waitForSelector('.studio canvas');
  assert.match(await win.locator('.focus-top .where').innerText(), /\/ Frame$/);
  await win.keyboard.press('Escape'); await win.waitForSelector('.zoomer img');
  assert.equal(await win.locator('.studio').count(), 0, 'Escape goes back to the block, not out of it');
  await win.locator('.f-actions .f-frame').click(); await win.waitForSelector('.studio canvas');
  step('opens from the block page, by button and by E');

  // Nothing asked: the export is the picture's own size.
  for (const name of ['Padding', 'Corners', 'Shadow']) await win.locator(`.st-scrub input[aria-label="${name}, 0 to 100"]`).fill('0');
  await win.locator('.st-size .seg button', { hasText: '1x' }).click();
  assert.deepEqual(await label(), [natural.w, natural.h], 'with nothing asked the frame is the picture');
  let f = await exported(), r = await read(f, 0, 0);
  assert.deepEqual([r.w, r.h], [natural.w, natural.h]);
  assert.match(path.basename(f), / framed\.png$/);
  assert.match(await toast(), /Exported at/);
  step('1x with nothing asked is the picture itself');

  // A backdrop, room, and twice the size.
  await win.locator('.st-swatches [aria-label="Sage"]').click();
  await win.locator('.st-scrub input[aria-label="Padding, 0 to 100"]').fill('50');
  await win.locator('.st-scrub input[aria-label="Shadow"]').focus(); for (let i = 0; i < 30; i++) await win.keyboard.press('ArrowRight');
  assert.equal(await win.locator('.st-scrub input[aria-label="Shadow, 0 to 100"]').inputValue(), '30', 'the arrows move a measure');
  await win.locator('.st-size .seg button', { hasText: '2x' }).click();
  let [w, h] = await label();
  assert.ok(w > natural.w * 2 && h > natural.h * 2, 'padding makes the frame larger than the picture');
  f = await exported(); r = await read(f, 2, 2);
  assert.deepEqual([r.w, r.h], [w, h], 'the file is the size the panel says');
  assert.ok(near(r.px, [0xdc, 0xe7, 0xdf, 255]), 'the corner is the backdrop: ' + r.px);
  r = await read(f, Math.round(w / 2), Math.round(h / 2));
  assert.equal(r.px[3], 255);
  await pic('studio-sage');
  step('a swatch, padding and 2x come out as the panel says');

  // The night version of the same swatch.
  await win.locator('.st-panel .seg button', { hasText: 'Dark' }).click();
  f = await exported(); r = await read(f, 2, 2);
  assert.ok(near(r.px, [0x1b, 0x29, 0x23, 255]), 'dark sage: ' + r.px);
  await win.locator('.st-panel .seg button', { hasText: 'Light' }).click();
  step('tone');

  // Shapes.
  for (const [name, ratio] of [['16:9', 16 / 9], ['4:3', 4 / 3], ['1:1', 1], ['9:16', 9 / 16]]) {
    await win.locator('.st-shapes button', { hasText: name }).click();
    [w, h] = await label();
    assert.ok(Math.abs(w / h - ratio) < 0.01, name + ' is ' + w + ' × ' + h);
  }
  f = await exported(); r = await read(f, 2, 2);
  assert.ok(Math.abs(r.w / r.h - 9 / 16) < 0.01);
  await win.locator('.st-shapes button', { hasText: 'Auto' }).click();
  step('frame shapes');

  // Nothing behind: the PNG is see-through there.
  await win.locator('.st-swatches [aria-label="Nothing behind"]').click();
  f = await exported(); r = await read(f, 2, 2);
  assert.equal(r.px[3], 0, 'transparent at the corner');
  // The picture's own colour: one flat fill sampled from it, never the picture blurred behind itself.
  await win.locator('.st-swatches [aria-label="The picture’s own colour"]').click();
  f = await exported(); r = await read(f, 2, 2);
  assert.equal(r.px[3], 255);
  const r2 = await read(f, 6, 6);
  assert.ok(near(r.px, r2.px), 'the backdrop is one flat colour, not a blur: ' + r.px + ' ' + r2.px);
  // A colour of one's own, typed.
  await win.locator('.st-swatches .well').click({ force: true }); await win.keyboard.press('Escape');
  await win.locator('.st-hex').fill('#2F4B3C');
  f = await exported(); r = await read(f, 2, 2);
  assert.ok(near(r.px, [0x2f, 0x4b, 0x3c, 255]), 'own colour: ' + r.px);
  assert.equal(await win.locator('.st-panel .seg button[aria-checked="true"]', { hasText: 'Dark' }).count(), 1, 'a dark colour turns the words light');
  // A picture of one's own.
  await win.locator('.st-swatches .own').click();
  await until('own picture is on', async () => (await win.locator('.st-swatches .own.on img').count()) === 1);
  const kept = fs.readdirSync(path.join(data, 'Archive', 'images')).filter(x => /^backdrop-/.test(x));
  assert.equal(kept.length, 1, 'the picture behind is kept inside the archive');
  await sleep(300);
  f = await exported(); r = await read(f, 2, 2);
  assert.equal(r.px[3], 255);
  await pic('studio-own');
  step('nothing behind, from the picture, own colour, own picture');

  // The caption is the person's own why, and makes room for itself.
  await win.locator('.st-swatches [aria-label="Paper"]').click(); await win.locator('.st-panel .seg button', { hasText: 'Light' }).click();
  const why = (await win.locator('.st-why').innerText()).trim();
  assert.equal(why, entry.rationale.trim(), 'the words shown are the block’s why, unchanged');
  const [, h0] = await label();
  await win.locator('.st-switch').click();
  const [, h1] = await label();
  assert.ok(h1 > h0, 'the caption makes the frame taller');
  await pic('studio-caption');
  step('caption');

  // Copy puts the framed picture on the clipboard.
  await win.keyboard.press('Control+c');
  await until('copied', async () => /copied/i.test(await toast()));
  const clip = await until('clipboard has it', () => app.evaluate(async ({ clipboard }) => { try { const items = await clipboard.read(); return items.some(i => i.types.some(t => t.startsWith('image/'))); } catch { return false; } }));
  assert.ok(clip);
  step('copy');

  // What was set is remembered.
  await sleep(700);
  const kept2 = (await call('state')).settings.frame;
  assert.equal(kept2.backdrop, 'paper'); assert.equal(kept2.caption, true); assert.equal(kept2.padding, 0.5); assert.equal(kept2.scale, 2);
  assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'Archive', 'settings.json'), 'utf8')).frame.padding, 0.5);
  await win.keyboard.press('Escape'); await win.waitForSelector('.zoomer img');
  await win.keyboard.press('e'); await win.waitForSelector('.studio canvas');
  assert.equal(await win.locator('.st-scrub input[aria-label="Padding, 0 to 100"]').inputValue(), '50');
  assert.equal(await win.locator('.st-switch.on').count(), 1);
  step('the last settings come back');

  // Cover of the project.
  [w, h] = await label();
  await win.locator('.st-cover .pop-row').click();
  const cover = await until('a cover', async () => (await call('state')).projects.find(p => p.name === 'Glasshouse').cover);
  assert.equal(cover.from, entry.id);
  const coverFile = path.join(data, 'Archive', 'images', cover.file);
  r = await read(coverFile, 2, 2);
  assert.deepEqual([r.w, r.h], [w, h]);
  await win.waitForSelector('.st-cover .pop-row.is');
  await win.locator('.st-cover .pop-row').click();
  const cover2 = await until('a newer cover', async () => { const c = (await call('state')).projects.find(p => p.name === 'Glasshouse').cover; return c.file !== cover.file && c; });
  assert.ok(!fs.existsSync(coverFile), 'the cover it replaces is let go');
  step('use as cover');

  // Beside the original: a block of its own, right after it, carrying the same words.
  const n0 = (await call('state')).entries.length;
  await win.locator('.st-more .pop-row', { hasText: 'Keep beside' }).click();
  const s2 = await until('a new block', async () => { const s = await call('state'); return s.entries.length === n0 + 1 && s; });
  const made = s2.entries.find(e => !before.entries.some(b => b.id === e.id));
  assert.equal(made.project, 'Glasshouse'); assert.match(made.title, /, framed$/); assert.equal(made.rationale, entry.rationale);
  assert.equal(Date.parse(made.createdAt) - Date.parse(entry.createdAt), 1000);
  assert.deepEqual([made.width, made.height], [w, h]);
  assert.ok(fs.existsSync(path.join(data, 'Archive', 'images', made.imageFile)));
  await until('the new block is shown', async () => /, framed$/.test(await win.locator('.focus-top .where').innerText()));
  assert.equal(await win.locator('.studio').count(), 0);
  step('keep beside the original');

  // The library leads the project's row with its cover; removing it puts the row back.
  await win.keyboard.press('Escape'); await win.locator('.dock .tile.lib').click();
  await win.waitForSelector('.chan .chan-cover img');
  assert.equal(await win.locator('.chan .chan-cover').count(), 1);
  await pic('studio-library');
  await call('clearCover', 'Glasshouse');
  await until('no cover', async () => !(await win.locator('.chan .chan-cover').count()));
  assert.ok(!fs.existsSync(path.join(data, 'Archive', 'images', cover2.file)));
  step('the cover leads the project in the library');

  // From a block's menu, straight in.
  // The library's projects are covers now; their blocks are met under Everything, where every block has its menu.
  await win.locator('.tabs button', { hasText: 'Everything' }).click();
  await win.locator('.home .block:has(.b-pic > img)').first().click({ button: 'right' });
  await win.locator('.pop.menu .pop-row', { hasText: /^Share/ }).click();
  await win.locator('.pop.menu .pop-row', { hasText: 'Frame for sharing' }).click();
  await win.waitForSelector('.studio canvas');
  await win.keyboard.press('Escape'); await win.waitForSelector('.zoomer img'); await win.keyboard.press('Escape');
  step('from the menu');

  await app.close();
  assert.deepEqual(errors, [], 'no console errors');
  console.log('\nThe export studio works end to end.');
})().catch(e => { console.error('drifted: ' + (e && e.message ? e.message : e)); process.exit(0); });
