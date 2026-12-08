// Draws Ghast's icons from the ghost. Run: npm run icons (needs Playwright's Chromium, or Chrome)
// icon.png is the master: the Mac .icns is made from it when the app is packaged. icon.ico is for
// Windows, icons/ for Linux desktops, tray*.png for the menu bar and the notification area.
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const fs = require('node:fs');
const BODY = 'M24 62C24 32 40 14 60 14s36 18 36 48v38c0 6-6 7-10 2l-6-7c-2-2.5-6-2.5-8 0l-6 7c-3 3.5-9 3.5-12 0l-6-7c-2-2.5-6-2.5-8 0l-6 7c-4 5-10 4-10-2Z';
const EYES = 'M46 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20ZM74 44a8 10 0 1 0 0 20 8 10 0 1 0 0-20Z';
const mono = c => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 4 104 108"><path fill="${c}" fill-rule="evenodd" d="${BODY}${EYES}"/></svg>`;
// The mark in white on the near-black of the app's rail. One flat fill: BRAND.md allows no gradients and no glow.
const tile = (size, r, inner) => `<div style="width:${size}px;height:${size}px;border-radius:${r}px;background:#121317;display:grid;place-items:center"><div style="width:${inner}px;height:${inner}px">${mono('#fff')}</div></div>`;
// Windows wants one .ico holding every size it shows: 32-bit bitmaps below 256, a PNG at 256.
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4);
  let at = head.length;
  images.forEach(({ size, data }, i) => {
    const o = 6 + 16 * i;
    head[o] = size & 255; head[o + 1] = size & 255; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(data.length, o + 8); head.writeUInt32LE(at, o + 12);
    at += data.length;
  });
  return Buffer.concat([head, ...images.map(i => i.data)]);
}
function bitmap(size, rgba) {
  const mask = Math.ceil(size / 32) * 4, out = Buffer.alloc(40 + size * size * 4 + mask * size);
  out.writeUInt32LE(40, 0); out.writeInt32LE(size, 4); out.writeInt32LE(size * 2, 8); out.writeUInt16LE(1, 12); out.writeUInt16LE(32, 14); out.writeUInt32LE(size * size * 4 + mask * size, 20);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { // bottom row first, blue first
    const from = ((size - 1 - y) * size + x) * 4, to = 40 + (y * size + x) * 4;
    out[to] = rgba[from + 2]; out[to + 1] = rgba[from + 1]; out[to + 2] = rgba[from]; out[to + 3] = rgba[from + 3];
  }
  return out;
}
(async () => {
  // Playwright's own Chromium if it is installed, otherwise the Chrome on this machine.
  const b = await pw.chromium.launch().catch(() => pw.chromium.launch({ channel: 'chrome' }));
  async function shot(html, size, file, scale = 1) {
    const p = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: scale });
    await p.setContent(`<html><body style="margin:0;background:transparent">${html}</body></html>`);
    await p.screenshot({ path: file, omitBackground: true });
    await p.close();
  }
  // `node scripts/icons.cjs web` draws only the browser's icons and leaves the rest as they are.
  // For Ghast in a browser (the manifest and the home screen): the tile, and one that fills its square for systems that cut their own shape.
  const webIcons = async () => {
    const edge = n => tile(n, Math.round(n * .2266), Math.round(n * .61));
    fs.mkdirSync('assets/web', { recursive: true });
    for (const n of [180, 192, 512]) await shot(edge(n), n, `assets/web/icon-${n}.png`);
    await shot(tile(512, 0, 250), 512, 'assets/web/icon-maskable-512.png');
  };
  if (process.argv[2] === 'web') { await webIcons(); return void await b.close(); }
  await shot(`<div style="width:1024px;height:1024px;display:grid;place-items:center">${tile(824, 190, 500)}</div>`, 1024, 'assets/icon.png');
  await shot(tile(256, 58, 156), 256, 'assets/icon-256.png');
  await shot(tile(32, 8, 22), 32, 'assets/tray.png');
  await shot(`<div style="width:18px;height:18px">${mono('#000')}</div>`, 18, 'assets/trayTemplate.png');
  await shot(`<div style="width:18px;height:18px">${mono('#000')}</div>`, 18, 'assets/trayTemplate@2x.png', 2);
  // The same tile at every size Windows and Linux desktops ask for, each drawn at its own size rather than scaled.
  const edge = n => tile(n, Math.round(n * .2266), Math.round(n * .61));
  fs.mkdirSync('assets/icons', { recursive: true });
  for (const n of [16, 24, 32, 48, 64, 128, 256, 512]) await shot(edge(n), n, `assets/icons/${n}x${n}.png`);
  await webIcons();
  const reader = await b.newPage();
  const pixels = async file => Buffer.from(await reader.evaluate(async src => {
    const img = await createImageBitmap(await (await fetch(src)).blob());
    const c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    return Array.from(g.getImageData(0, 0, img.width, img.height).data);
  }, 'data:image/png;base64,' + fs.readFileSync(file).toString('base64')));
  const sizes = [];
  for (const n of [16, 24, 32, 48, 64, 128]) sizes.push({ size: n, data: bitmap(n, await pixels(`assets/icons/${n}x${n}.png`)) });
  sizes.push({ size: 256, data: fs.readFileSync('assets/icons/256x256.png') });
  fs.writeFileSync('assets/icon.ico', ico(sizes));
  await b.close();
})();
