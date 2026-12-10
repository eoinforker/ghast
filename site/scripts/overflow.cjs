// Does any page scroll sideways, or put anything past the edge of the screen?
// Serves public/ on a free port, opens every page at each width in Chromium,
// scrolls it top to bottom (so the scenes that move with the scroll have
// moved), and reports, per page and width: the document's scrollWidth against
// its clientWidth, and every element whose box crosses the edge without an
// ancestor that clips it or scrolls it. Light and dark, motion and still.
//
//   node scripts/overflow.cjs              (from site/; exits 1 if anything overflows)
//
// ghast/test/site.test.ts runs the same check when a Chromium is available.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');

const WIDTHS = [1440, 1280, 1024, 768, 430, 390, 360, 320];
const PAGES = ['/', '/brand/', '/download/', '/pricing/', '/manifesto/', '/colophon/', '/compare/', '/compare/are-na/', '/compare/sublime/', '/compare/figma/', '/changelog/', '/privacy/', '/terms/', '/404.html'];
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4' };

/** A Chromium Playwright can drive, or null: the full package first, then the core one Ghast's tests use. */
function browser() {
  for (const name of ['playwright', 'playwright-core']) {
    try {
      const pw = require(require.resolve(name, { paths: [path.join(__dirname, '..', '..', 'ghast'), ...module.paths] }));
      if (fs.existsSync(pw.chromium.executablePath())) return pw.chromium;
    } catch {}
  }
  return null;
}

function serve(root) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(root, path.normalize(p));
    if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

// Runs in the page.
function measure() {
  const se = document.scrollingElement, vw = se.clientWidth, over = [];
  const clipped = (el) => {
    for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      if (/(hidden|clip|auto|scroll)/.test(getComputedStyle(a).overflowX)) { const r = a.getBoundingClientRect(); if (r.left >= -0.5 && r.right <= vw + 0.5) return true; }
    }
    return false;
  };
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if ((r.left < -0.5 || r.right > vw + 0.5) && !clipped(el)) over.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''} ${Math.round(r.left)}..${Math.round(r.right)}`);
  }
  return { scrollWidth: se.scrollWidth, clientWidth: vw, height: se.scrollHeight, over };
}

/** Every page at every width; resolves to a list of findings (empty when nothing overflows) and the home page's heights. */
async function check({ root = path.join(__dirname, '..', 'public'), widths = WIDTHS, pages = PAGES, schemes = ['light', 'dark'], motions = ['no-preference', 'reduce'] } = {}) {
  const chromium = browser();
  if (!chromium) throw new Error('No Chromium for Playwright here');
  const server = await serve(root), base = `http://127.0.0.1:${server.address().port}`;
  const b = await chromium.launch();
  const problems = [], heights = {};
  try {
    for (const scheme of schemes) for (const reducedMotion of motions) for (const width of widths) {
      const ctx = await b.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, colorScheme: scheme, reducedMotion, hasTouch: width < 600, isMobile: width < 600 });
      const page = await ctx.newPage();
      for (const p of pages) {
        await page.goto(base + p, { waitUntil: 'load' });
        const H = await page.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0; y < H; y += 700) await page.evaluate((y) => window.scrollTo(0, y), y);
        await page.waitForTimeout(250);
        const m = await page.evaluate(measure);
        if (p === '/' && scheme === 'light' && reducedMotion === 'no-preference') heights[width] = m.height;
        const where = `${p} at ${width} (${scheme}${reducedMotion === 'reduce' ? ', still' : ''})`;
        if (m.scrollWidth > m.clientWidth) problems.push(`${where}: scrolls sideways, ${m.scrollWidth} > ${m.clientWidth}`);
        for (const o of m.over.slice(0, 5)) problems.push(`${where}: ${o}`);
      }
      await ctx.close();
    }
  } finally { await b.close(); server.close(); }
  return { problems, heights };
}

module.exports = { check, browser, WIDTHS };

if (require.main === module) {
  check().then(({ problems, heights }) => {
    console.log('Home page height by width:', JSON.stringify(heights));
    if (problems.length) { console.log(problems.join('\n')); process.exit(1); }
    console.log(`Nothing overflows: ${PAGES.length} pages at ${WIDTHS.join(', ')}, light and dark, moving and still.`);
  }).catch((e) => { console.error(e.message); process.exit(2); });
}
