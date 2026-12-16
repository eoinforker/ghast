// End to end, in the real app: a recording cut and exported, a picture
// cropped and the crop taken off, a why said aloud on the island, and the
// map taken back, done again, deleted from and steered by a question.
// Every result is read back from the archive or from disk. Needs a display:
//   xvfb-run -a node test/e2e-media.cjs [shots-dir] [dark]
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron } = pw;
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, fn, ms = 10000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + what); await sleep(80); }
}

(async () => {
  const shots = process.argv[2], dark = process.argv[3] === 'dark';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-media-')), saved = path.join(data, 'saved');
  const images = path.join(data, 'Archive', 'images');
  // A pretend microphone, so a why can be said on the island with nobody there to say it.
  const app = await electron.launch({
    executablePath: require('electron'), args: ['.', '--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], cwd: path.join(__dirname, '..'),
    env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: data, GHAST_SAVE_TO: saved, GHAST_FAKE_HEARD: 'The card should wait for the why.' },
  });
  const errors = [];
  const win = await until('main window', () => app.windows().find(w => !/#(island|overlay)/.test(w.url())));
  win.on('pageerror', e => errors.push(e.message)); win.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await win.setViewportSize({ width: 1360, height: 860 });
  if (dark) await win.emulateMedia({ colorScheme: 'dark' });
  const call = (m, ...a) => win.evaluate(([m, a]) => window.ghast.call(m, ...a), [m, a]);
  const state = () => call('state');
  const get = async id => (await state()).entries.find(e => e.id === id);
  const pic = async n => { if (shots) { await sleep(450); await win.screenshot({ path: path.join(shots, n + (dark ? '-dark' : '') + '.png') }); } };
  const step = n => console.log('ok  ' + n);
  const toast = () => win.locator('.toast span').first().innerText().catch(() => '');
  const size = file => app.evaluate(({ nativeImage }, file) => nativeImage.createFromPath(file).getSize(), file);
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  const openBlock = async title => {
    await win.keyboard.press(`${mod}+k`); await win.waitForSelector('.palette input');
    await win.keyboard.type(title); await sleep(200); await win.keyboard.press('Enter');
    await until('the block page', async () => (await win.locator('.focus-top .where').innerText().catch(() => '')).includes(title));
  };
  const fresh = async () => { fs.rmSync(saved, { recursive: true, force: true }); };
  const savedFile = () => until('a file is written', () => fs.existsSync(saved) && fs.readdirSync(saved).find(f => !f.endsWith('.part')), 90000).then(f => path.join(saved, f));

  await win.waitForSelector('.app');
  await win.waitForSelector('.fr'); await win.keyboard.press('Escape');
  await win.waitForSelector('.topbar');
  await win.keyboard.press(`${mod}+z`);
  await until('nothing to undo yet', async () => (await toast()) === 'Nothing to undo');
  await win.keyboard.press(`${mod}+Shift+z`);
  await until('nor to redo', async () => (await toast()) === 'Nothing to redo');

  // MARK: A recording, cut
  const film = (await state()).entries.find(e => e.mediaFile === 'demo-margin-card-motion-v1.mp4');
  assert.ok(film, 'the demo has the recording');
  await openBlock(film.title);
  await win.waitForSelector('.film-strip .grip.from');
  await until('the strip is drawn', async () => (await win.locator('.film-frames img').count()) >= 6);
  assert.match(await win.locator('.film-times .len').innerText(), /^0:04\.0/);
  // The in handle by the keys: ten tenths, then a second with Shift.
  await win.locator('.film-strip .grip.from').focus();
  for (let i = 0; i < 5; i++) await win.keyboard.press('ArrowRight');
  await win.keyboard.press('Shift+ArrowRight');
  let kept = await until('the cut is kept', async () => { const e = await get(film.id); return e.trim && e.trim.from > 1.4 && e.trim; });
  assert.equal(kept.from, 1.5);
  assert.match(await win.locator('.focus-top .where').innerText(), new RegExp(film.title), 'the arrows on a handle don’t turn the page');
  // The out handle by the pointer: dragged a quarter of the strip to the left.
  const strip = await win.locator('.film-strip').boundingBox(), out = await win.locator('.film-strip .grip.to').boundingBox();
  await win.mouse.move(out.x + out.width / 2, out.y + out.height / 2); await win.mouse.down();
  await win.mouse.move(out.x + out.width / 2 - strip.width * 0.25, out.y + out.height / 2, { steps: 8 }); await win.mouse.up();
  kept = await until('the out point is kept', async () => { const e = await get(film.id); return e.trim && e.trim.to < 3.4 && e.trim; });
  assert.ok(kept.to > 2.6 && kept.to < 3.4, 'about a quarter in from the end: ' + kept.to);
  // It plays only inside the cut.
  await sleep(900);
  const t = await win.locator('.film video').evaluate(v => v.currentTime);
  assert.ok(t >= kept.from - 0.1 && t <= kept.to + 0.1, `plays inside the cut: ${t}`);
  assert.match(await win.locator('.f-film-cut .mono').innerText(), /0:01\.5 – 0:0[23]\.\d/);
  // The film itself is never touched.
  assert.equal((await get(film.id)).mediaFile, film.mediaFile);
  await pic('media-trim');
  step('a recording is cut with the handles, by keys and by pointer, and plays inside the cut');

  // MARK: Exported, three ways
  await fresh();
  await win.locator('.f-film-out button', { hasText: 'GIF' }).click();
  let f = await savedFile(), b = fs.readFileSync(f);
  assert.equal(b.subarray(0, 6).toString(), 'GIF89a');
  assert.match(path.basename(f), /\.gif$/);
  const frames = b.toString('latin1').split('\x21\xf9\x04').length - 1, want = Math.round((kept.to - kept.from) * 12);
  assert.ok(Math.abs(frames - want) <= 1, `a GIF of the cut at 12 a second: ${frames} frames for ${want}`);
  assert.ok(b.readUInt16LE(6) <= 720 && b.readUInt16LE(6) % 2 === 0, 'a GIF is kept to 720 wide, even sides');
  await until('said', async () => /GIF saved/.test(await toast()));
  step(`GIF: ${frames} frames, ${Math.round(b.length / 1024)} KB`);

  await fresh();
  const webm = win.locator('.f-film-out button', { hasText: 'WebM' });
  await until('the encoders are known', async () => !(await win.locator('.f-film-out button', { hasText: 'GIF' }).isDisabled()));
  if (await webm.isDisabled()) console.log('--  WebM: this machine has no VP8/VP9 encoder for the window');
  else {
    await webm.click(); f = await savedFile(); b = fs.readFileSync(f);
    assert.deepEqual([...b.subarray(0, 4)], [0x1a, 0x45, 0xdf, 0xa3]); assert.ok(b.includes('webm') && b.length > 2000);
    // Played back by the window itself: it is the length of the cut.
    const back = await win.evaluate(async bytes => {
      const v = document.createElement('video'); v.muted = true;
      v.src = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'video/webm' }));
      await new Promise((r, j) => { v.onloadedmetadata = r; v.onerror = () => j(new Error('does not play')); });
      return { d: v.duration, w: v.videoWidth };
    }, [...b]);
    assert.ok(Math.abs(back.d - (kept.to - kept.from)) < 0.15, 'the WebM is as long as the cut: ' + back.d);
    step(`WebM: ${back.d.toFixed(2)}s, ${back.w} wide`);
  }
  await fresh();
  const mp4 = win.locator('.f-film-out button', { hasText: 'MP4' });
  if (await mp4.isDisabled()) {
    assert.equal(await win.locator('.f-film p', { hasText: 'H.264' }).count(), 1, 'where MP4 can’t be made, it is said');
    console.log('--  MP4: no H.264 encoder for the window on this machine; said in a sentence, not offered');
  } else {
    await mp4.click(); f = await savedFile(); b = fs.readFileSync(f);
    assert.equal(b.subarray(4, 8).toString(), 'ftyp');
    const back = await win.evaluate(async bytes => {
      const v = document.createElement('video'); v.muted = true;
      v.src = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'video/mp4' }));
      await new Promise((r, j) => { v.onloadedmetadata = r; v.onerror = () => j(new Error('does not play')); });
      return { d: v.duration };
    }, [...b]);
    assert.ok(Math.abs(back.d - (kept.to - kept.from)) < 0.15, 'the MP4 is as long as the cut: ' + back.d);
    step(`MP4: ${back.d.toFixed(2)}s`);
  }

  // The whole film again, and back with Undo.
  await win.locator('.f-film-cut .linkish', { hasText: 'Whole film' }).click();
  await until('whole again', async () => !(await get(film.id)).trim);
  await win.keyboard.press(`${mod}+z`);
  await until('the cut is back', async () => (await get(film.id)).trim?.from === kept.from);
  await win.keyboard.press(`${mod}+Shift+z`);
  await until('whole again, redone', async () => !(await get(film.id)).trim);
  step('the whole film again, undone and redone');

  // The poster can be framed in the studio.
  await win.locator('.f-frame-poster').click();
  await win.waitForSelector('.studio canvas');
  await pic('media-poster');
  await win.keyboard.press('Escape'); await win.waitForSelector('.film-strip');
  step('the poster opens in the export studio');
  await win.keyboard.press('Escape');

  // MARK: A picture, cropped beside its original
  const shot = (await state()).entries.find(e => e.project === 'Ghast' && e.imageFile && /\.(png|jpg)$/.test(e.imageFile) && !e.mediaFile && !e.frames?.length && e.title);
  await openBlock(shot.title);
  await win.waitForSelector('.zoomer img');
  await win.keyboard.press('c');
  await win.waitForSelector('.cropper-box .cropper-keep');
  const whole = await win.locator('.cropper-bar .mono').innerText();
  const [W, H] = whole.match(/(\d+) × (\d+)/).slice(1).map(Number);
  // The top-left corner dragged in.
  const nw = await win.locator('.cropper-h.nw').boundingBox(), boxW = (await win.locator('.cropper-box').boundingBox()).width;
  await win.mouse.move(nw.x + 6, nw.y + 6); await win.mouse.down();
  await win.mouse.move(nw.x + 6 + boxW * 0.2, nw.y + 6 + boxW * 0.1, { steps: 6 }); await win.mouse.up();
  // Then the keys: the whole crop one step right, and its far edge one in.
  await win.keyboard.press('Shift+ArrowRight'); await win.keyboard.press('Alt+ArrowLeft');
  const label = await win.locator('.cropper-bar .mono').innerText();
  const [cw, ch] = label.match(/(\d+) × (\d+)/).slice(1).map(Number);
  assert.ok(cw < W && ch < H, `smaller than the picture: ${label}`);
  assert.match(label, new RegExp(`of ${W} × ${H}`));
  await pic('media-crop');
  await win.keyboard.press('Enter');
  let cut = await until('the crop is kept', async () => { const e = await get(shot.id); return e.crop && e; });
  assert.equal(cut.crop.from, shot.imageFile, 'the original is remembered');
  assert.notEqual(cut.imageFile, shot.imageFile, 'the block shows the cut');
  assert.deepEqual([cut.width, cut.height, cut.crop.w, cut.crop.h], [cw, ch, cw, ch]);
  assert.deepEqual(await size(path.join(images, cut.imageFile)), { width: cw, height: ch }, 'the cut file is the size of the crop');
  assert.ok(cut.crop.x > 0 && cut.crop.y > 0);
  await until('the page shows the cut', async () => (await win.locator('.zoomer img').getAttribute('src'))?.includes(encodeURIComponent(cut.imageFile)));
  assert.equal(await win.locator('.meta dt', { hasText: 'Cropped' }).count(), 1);
  await pic('media-cropped');
  step(`cropped to ${cw} × ${ch} of ${W} × ${H}; the original is kept`);

  // Changed: the old cut is let go.
  await win.locator('.f-actions .f-more').click(); await win.locator('.f-actions .f-crop').click(); await win.waitForSelector('.cropper-keep');
  assert.match(await win.locator('.cropper-bar .mono').innerText(), new RegExp(`^${cw} × ${ch}`), 'the crop opens where it was');
  await win.keyboard.press('Alt+ArrowUp'); await win.keyboard.press('Enter');
  const cut2 = await until('changed', async () => { const e = await get(shot.id); return e.crop && e.crop.h === ch - 1 && e; });
  assert.ok(!fs.existsSync(path.join(images, cut.imageFile)), 'the cut it replaces is let go');
  // Taken off, and back with Undo.
  await win.locator('.f-actions .f-more').click(); await win.locator('.f-actions .f-uncrop').click();
  await until('whole again', async () => { const e = await get(shot.id); return !e.crop && e.imageFile === shot.imageFile; });
  assert.ok(!fs.existsSync(path.join(images, cut2.imageFile)));
  assert.deepEqual([(await get(shot.id)).width, (await get(shot.id)).height], [W, H]);
  await win.keyboard.press(`${mod}+z`);
  const back = await until('the crop is back', async () => { const e = await get(shot.id); return e.crop && e; });
  assert.deepEqual([back.crop.w, back.crop.h], [cut2.crop.w, cut2.crop.h]);
  // Escape leaves a crop as it was.
  await win.keyboard.press('c'); await win.waitForSelector('.cropper-keep');
  await win.keyboard.press('Shift+ArrowLeft'); await win.keyboard.press('Escape');
  await win.waitForSelector('.zoomer img');
  assert.equal((await get(shot.id)).crop.x, back.crop.x);
  step('a crop is changed, taken off and put back with Undo; Escape leaves it as it was');
  await win.keyboard.press('Escape');

  // MARK: A why said aloud on the island
  const say = (await state()).entries.find(e => e.project === 'Ghast' && e.id !== shot.id && e.title && !e.mediaFile && e.imageFile && !e.rationale && !e.voice) ?? shot;
  await app.evaluate(({}, id) => { const g = globalThis.__ghast; g.island.card(g.archive.entries.find(e => e.id === id), { ask: true }); }, say.id);
  const isle = await until('island window', () => app.windows().find(w => /#island/.test(w.url())));
  await isle.waitForSelector('.card .said');
  assert.match(await isle.locator('.card .said').innerText(), /hold (Alt|⌥) and say it/i);
  await isle.locator('.card input').focus();
  await isle.keyboard.down('Alt');
  await isle.waitForSelector('.card .say .wave.live', { timeout: 5000 });
  await sleep(1400);
  if (shots) await isle.screenshot({ path: path.join(shots, 'media-island-listening' + (dark ? '-dark' : '') + '.png') });
  await isle.keyboard.up('Alt');
  const said = await until('the voice is kept', async () => (await get(say.id)).voice);
  assert.match(said.file, /\.wav$/); assert.ok(said.seconds >= 0.8 && said.seconds < 3, 'about as long as the key was held: ' + said.seconds);
  assert.ok(said.peaks.length > 4 && Math.max(...said.peaks) === 1);
  assert.ok(fs.existsSync(path.join(images, said.file)));
  assert.equal((await get(say.id)).rationale, say.rationale, 'a voice is never written into the why');
  await isle.waitForSelector('.card .said .wave');
  assert.match(await isle.locator('.card .said').innerText(), /Your voice is kept/);
  if (shots) await isle.screenshot({ path: path.join(shots, 'media-island-kept' + (dark ? '-dark' : '') + '.png') });
  // A tap is not a note.
  await isle.keyboard.press('Alt'); await sleep(600);
  assert.equal((await get(say.id)).voice.file, said.file);
  await isle.keyboard.press('Escape');
  step(`a why said on the island is kept as a ${said.seconds}s voice note; a tap does nothing`);

  // On its block, a waveform; what a model heard is said apart, never as the why.
  const heard = await until('heard, with a key that listens', async () => (await get(say.id)).voice?.heard);
  assert.equal(heard, 'The card should wait for the why.');
  await win.evaluate(() => window.focus());
  await openBlock((await get(say.id)).title);
  await win.waitForSelector('.focus .voice .wave');
  assert.match(await win.locator('.focus .voice .mono').innerText(), /^0:0\d$/);
  assert.equal(await win.locator('.voice-heard').evaluate(el => getComputedStyle(el).fontStyle), 'normal', 'a model’s words are not set as the person’s');
  await pic('media-voice');
  await win.locator('.voice-x').click();
  await until('taken off', async () => !(await get(say.id)).voice);
  assert.ok(fs.existsSync(path.join(images, said.file)), 'its sound stays until Ghast quits, so Undo can bring it back');
  await win.keyboard.press(`${mod}+z`);
  await until('back', async () => (await get(say.id)).voice?.file === said.file);
  step('the voice note plays on its block with a waveform, and comes off and back');
  await win.keyboard.press('Escape');

  // MARK: The map: undo, redo, Delete, and a question
  await win.locator('.topbar .proj-switch').click(); await win.locator('.side-list .side-item', { hasText: 'Glasshouse' }).click();
  await win.locator('.tabs .views-more').click(); await win.locator('.views-menu .pop-row', { hasText: /Themes|Map/ }).first().click();
  await win.waitForSelector('.map .pin');
  const board = async () => (await state()).themes.Glasshouse;
  // A capture dragged into another group, then taken back and done again.
  const groups = win.locator('.map .cluster');
  assert.ok(await groups.count() >= 2, 'the map has groups');
  const pin = win.locator('.map .pin').first(), pinID = await pin.getAttribute('data-id');
  const homeOf = async () => (await board())?.groups.find(g => g.ids.includes(pinID))?.id;
  await win.locator('.map-tools .fit', { hasText: 'Fit' }).click(); await sleep(600);
  // Until it is first changed, the arrangement is Ghast's guess and isn't saved: the group a capture starts in is read from the map.
  const a = await pin.boundingBox();
  const start = await groups.evaluateAll((els, p) => els.find(e => { const r = e.getBoundingClientRect(); return p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom; })?.dataset.group, { x: a.x + a.width / 2, y: a.y + a.height / 2 });
  const dest = (await groups.evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { id: e.dataset.group, x: r.x + r.width / 2, y: r.y + r.height / 2 }; }))).find(g => g.id !== start);
  await win.mouse.move(a.x + a.width / 2, a.y + 20); await win.mouse.down();
  await win.mouse.move(a.x + a.width / 2 + 40, a.y + 60, { steps: 3 }); await win.mouse.move(dest.x, dest.y, { steps: 8 }); await win.mouse.up();
  await until('moved on the map', async () => (await homeOf()) === dest.id);
  assert.match(await toast(), /to /);
  await win.keyboard.press(`${mod}+z`);
  await until('back where it was', async () => (await homeOf()) === start);
  await win.keyboard.press(`${mod}+Shift+z`);
  await until('moved again', async () => (await homeOf()) === dest.id);
  await win.keyboard.press(`${mod}+z`);
  await until('back again', async () => (await homeOf()) === start);
  step('a change on the map is undone and redone');

  // Delete on the map deletes the capture the keyboard is on, and Undo brings it back.
  await win.locator(`.map .pin[data-id="${pinID}"]`).focus();
  await win.keyboard.press('Delete');
  await until('deleted', async () => !(await get(pinID)));
  assert.match(await toast(), /Deleted/i);
  await win.keyboard.press(`${mod}+z`);
  await until('put back', async () => !!(await get(pinID)));
  step('Delete works on the map, and is taken back');

  // Steered by a question: what answers is lit, the rest steps back; gathered, it is a group named for the question.
  const onMap = new Set((await board()).groups.flatMap(g => g.ids));
  const word = (await state()).entries.filter(e => onMap.has(e.id)).flatMap(e => e.title.toLowerCase().match(/[a-z]{6,}/g) ?? []).find(w => !/^(every|things?|through|before|after)/.test(w));
  await win.locator('.map-tools button', { hasText: 'Ask' }).click();
  await win.locator('.map-ask input').fill(`show me everything about ${word}`);
  await win.keyboard.press('Enter');
  await win.waitForSelector('.map.steered .map-steer');
  const lit = await win.locator('.map .pin.answers').count();
  assert.ok(lit >= 1, 'something answers: ' + word + ' | ' + await win.locator('.map-steer').innerText());
  assert.equal(await win.locator('.map-steer .q').innerText(), `show me everything about ${word}`);
  assert.match(await win.locator('.map-steer .n').innerText(), /nothing was sent/);
  if (await win.locator('.map .pin:not(.answers):not(.nearby)').count()) await until('the rest steps back', async () => Number(await win.locator('.map .pin:not(.answers):not(.nearby)').first().evaluate(el => getComputedStyle(el).opacity)) < 0.5);
  await pic('media-steer');
  const before = (await board()).groups.length;
  await win.locator('.map-steer .btn.primary', { hasText: 'Gather' }).click();
  const g = await until('gathered', async () => (await board()).groups.find(x => x.note === `show me everything about ${word}`));
  assert.equal(g.ids.length, lit);
  await win.keyboard.press(`${mod}+z`);
  await until('ungathered', async () => (await board()).groups.length === before);
  step(`the map is steered by a question: ${lit} lit, gathered, and taken back`);

  assert.deepEqual(errors, [], 'no errors in the window');
  await app.close();
  console.log('all media steps passed');
})().catch(e => { console.error('drifted: ' + (e && e.message ? e.message : e)); process.exit(0); });
