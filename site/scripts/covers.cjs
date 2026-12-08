// Draws the website's covers with the app's own rules (ghast/src/core/cover.ts),
// from the example project's own pictures, read the way the app reads them:
// each drawn at 40 x 40 in Chromium and counted. Writes src/covers.json, which
// build.mjs reads, so building the site needs nothing but Node.
//
//   node scripts/covers.cjs          (from site/; needs Playwright's Chromium and ghast's esbuild)
//
// What it writes:
//   pictures   each example picture's colours, most telling first
//   covers     Umbrella's cover from its latest pictures, as the app draws it (one flat
//              colour, and the ink words are set in on it); the Brand guidelines room's;
//              and every theme ("<id>", and "<id>-band" for the same theme on Umbrella)
const fs = require('node:fs'), path = require('node:path');
const ghast = path.join(__dirname, '..', '..', 'ghast');
const need = n => require(require.resolve(n, { paths: [ghast, ...module.paths] }));
const { browser } = require('./overflow.cjs');

// cover.ts, as CommonJS, so this script uses exactly what the app uses.
const { code } = need('esbuild').transformSync(fs.readFileSync(path.join(ghast, 'src', 'core', 'cover.ts'), 'utf8'), { loader: 'ts', format: 'cjs' });
const mod = { exports: {} }; new Function('exports', 'module', code)(mod.exports, mod);
const { extractColours, mergePalettes, coverOf, THEMES } = mod.exports;

const demo = path.join(__dirname, '..', '..', 'Resources', 'Demo');
const entries = JSON.parse(fs.readFileSync(path.join(demo, 'entries.json'), 'utf8')).filter(e => e.project === 'Umbrella');
const name = e => e.imageFile.slice(5, -4);
const pictured = entries.filter(e => (e.imageFile || '').startsWith('demo-')).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

(async () => {
  const chromium = browser();
  if (!chromium) throw new Error('No Chromium for Playwright here');
  const b = await chromium.launch(), page = await b.newPage();
  const pictures = {};
  for (const e of pictured) {
    const n = name(e), bytes = fs.readFileSync(path.join(demo, 'images', n + '.jpg')).toString('base64');
    // The app: createImageBitmap at 40 x 40, low quality, drawn on a canvas, counted.
    const data = await page.evaluate(async (b64) => {
      const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bin], { type: 'image/jpeg' }), { resizeWidth: 40, resizeHeight: 40, resizeQuality: 'low' });
      const c = new OffscreenCanvas(40, 40), ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bmp, 0, 0);
      return Array.from(ctx.getImageData(0, 0, 40, 40).data);
    }, bytes);
    pictures[n] = extractColours(data);
  }
  await b.close();
  const keep = c => ({ css: c.css, ink: c.ink, from: c.from });
  const palette = files => mergePalettes(files.map(f => pictures[f]).filter(Boolean));
  // A project's cover is drawn from its latest four pictures, as useCover does.
  const latest = pictured.slice(0, 4).map(name);
  const room = ['brand-moodboard', 'brand-colour', 'type-newsreader', 'brand-mark', 'card-annotation', 'poster-ask'];
  const covers = {
    umbrella: keep(coverOf({ seed: 'Umbrella', colours: palette(latest) })),
    'umbrella-band': keep(coverOf({ seed: 'Umbrella', colours: palette(latest) })),
    'brand-guidelines': keep(coverOf({ seed: 'Brand guidelines', colours: palette(room) })),
  };
  for (const t of THEMES) {
    covers[t.id] = keep(coverOf({ seed: 'Ghast', theme: t.id }));
    covers[t.id + '-band'] = keep(coverOf({ seed: 'Umbrella', theme: t.id }));
  }
  const out = { note: 'Written by scripts/covers.cjs from cover.ts and the example project\'s pictures. Do not edit.', latest, themes: THEMES.map(t => ({ id: t.id, name: t.name, fill: t.fill })), pictures, covers };
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'covers.json'), JSON.stringify(out, null, 1) + '\n');
  console.log('latest', latest.join(', '), '\numbrella', covers.umbrella.from, covers.umbrella.css, covers.umbrella.ink);
})().catch(e => { console.error(e); process.exit(1); });
