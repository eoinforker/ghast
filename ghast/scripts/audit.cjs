// Walks the app's surfaces and reports what a person using a keyboard, a screen reader or tired eyes would trip on:
// controls with no name, things that can be clicked but not reached by Tab, and text below WCAG AA contrast.
// Run: xvfb-run -a -s "-screen 0 2000x1400x24" node scripts/audit.cjs [dark] [1024x700]      Exits 1 if anything is found.
// The browser build on a phone, with every kind of card, in each theme the system or the person can pick:
//   node scripts/audit.cjs web [390x844]        (light, dark, Dark picked on a light system, Light picked on a dark one)
let pw; try { pw = require('playwright-core'); } catch { pw = require('playwright'); }
const { _electron: electron } = pw;
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

// Runs in the page. Colours are read by painting them, so color-mix() and color(srgb …) need no parser.
function inspect() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = c => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (top, under) => { const a = top[3]; return [0, 1, 2].map(i => top[i] * a + under[i] * (1 - a)).concat(1); };
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const shown = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const say = el => { const c = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''; const p = el.parentElement, pc = p && typeof p.className === 'string' ? p.className.trim().split(/\s+/)[0] : ''; return `${pc ? '.' + pc + ' > ' : ''}${el.tagName.toLowerCase()}${c ? '.' + c : ''}`; };
  // What is behind a piece of text: every painted background from the page up to it, laid over one another.
  const behind = el => { const chain = []; for (let n = el; n; n = n.parentElement) chain.unshift(n); let bg = rgba(getComputedStyle(document.body).backgroundColor); if (bg[3] < 1) bg = over(bg, [255, 255, 255, 1]); let pic = false; for (const n of chain) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none' || n.tagName === 'IMG' || n.tagName === 'VIDEO' || n.tagName === 'CANVAS') pic = true; const c = rgba(s.backgroundColor); if (c[3] > 0) { bg = over(c, bg); if (c[3] === 1) pic = false; } } return { bg, pic }; };
  const out = { unnamed: [], unreachable: [], contrast: [] };
  const top = [...document.querySelectorAll('.settings, .scrim, .pal-scrim, .focus, .quick, .onboarding')].filter(shown).pop();
  const scope = top || document.body;
  for (const el of scope.querySelectorAll('button, [role=button], [role=switch], [role=radio], input, select, textarea, a[href]')) {
    if (!shown(el)) continue;
    const name = (el.getAttribute('aria-label') || '').trim() || (el.getAttribute('aria-labelledby') || '').split(' ').map(id => document.getElementById(id)?.textContent || '').join(' ').trim() || (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' ? (el.closest('label')?.textContent || el.getAttribute('placeholder') || el.getAttribute('title') || '').trim() : (el.textContent || el.getAttribute('title') || '').trim()) || (el.querySelector('img[alt]')?.getAttribute('alt') || '').trim();
    if (!name) out.unnamed.push(say(el));
  }
  // Being a block (data-id) is not being reachable: it has to take the keyboard too, as a capture on the map now does.
  const reach = 'button, a[href], input, select, textarea, [tabindex], label';
  for (const el of scope.querySelectorAll('*')) {
    if (!shown(el) || getComputedStyle(el).cursor !== 'pointer' || el.closest(reach)) continue;
    if (el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer') continue; // inherits it
    out.unreachable.push(say(el));
  }
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  const done = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement; if (!el || done.has(el) || !n.textContent.trim() || !shown(el)) continue; done.add(el);
    if (el.closest(':disabled, [aria-hidden=true], [aria-disabled=true], .island, .ghost')) continue;
    const s = getComputedStyle(el); let alpha = 1; for (let p = el; p; p = p.parentElement) alpha *= Number(getComputedStyle(p).opacity);
    if (alpha < .1) continue;
    const { bg, pic } = behind(el); if (pic) continue;
    const fg0 = rgba(s.color); const fg = over([fg0[0], fg0[1], fg0[2], fg0[3] * alpha], bg);
    const size = parseFloat(s.fontSize), big = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700), need = big ? 3 : 4.5, r = ratio(fg, bg);
    if (r < need - .01) out.contrast.push(`${r.toFixed(2)} ${say(el)} “${n.textContent.trim().slice(0, 28)}”`);
  }
  return out;
}

// The browser build: a phone, an account with one card of every kind in its Inbox, and each way a theme can come about.
// A note is a warm page in light and a dark one in dark; either way its words have to read on it.
async function webAudit() {
  let wpw; try { wpw = require('playwright'); } catch { wpw = pw; }
  const { spawn } = require('node:child_process');
  const size = process.argv.find(a => /^\d+x\d+$/.test(a)) || '390x844', [W, H] = size.split('x').map(Number);
  const found = {}; let total = 0;
  for (const [name, system, picked] of [['light', 'light', 'system'], ['dark', 'dark', 'system'], ['Dark picked, light system', 'light', 'dark'], ['Light picked, dark system', 'dark', 'light']]) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-audit-')), port = 8800 + Math.floor(Math.random() * 90), base = `http://localhost:${port}`;
    const server = spawn(process.execPath, ['--no-warnings', path.join(__dirname, '..', 'dist', 'service-dev.js'), String(port), tmp], { stdio: 'ignore' });
    for (let i = 0; i < 40; i++) { try { if ((await fetch(base + '/api/status')).ok) break; } catch { await new Promise(r => setTimeout(r, 150)); } }
    const browser = await wpw.chromium.launch();
    const page = await (await browser.newContext({ viewport: { width: W, height: H }, colorScheme: system, hasTouch: true, isMobile: true })).newPage();
    const call = (m, ...a) => page.evaluate(([m, a]) => window.ghast.call(m, ...a), [m, a]);
    await page.goto(base + '/app/'); await page.waitForSelector('.gate');
    await page.locator('.gate .seg button', { hasText: 'Create an account' }).click();
    for (const [i, v] of ['Audit', 'audit', 'audit@example.com', 'correct horse'].entries()) await page.locator('.gate .acct input').nth(i).fill(v);
    await page.locator('.gate .btn.primary').click(); await page.waitForSelector('.app.web');
    await call('saveSettings', { appearance: picked });
    const inbox = (await call('state')).settings.currentProject || 'Inbox';
    for (const kind of ['note', 'inspiration', 'decision', 'text', 'link', 'iteration']) await call('addNote', inbox, { kind, title: `A ${kind}`, body: 'Hey there', rationale: kind === 'note' ? 'Keep' : '', ...(kind === 'link' ? { link: 'https://www.are.na/', label: 'are.na' } : {}) });
    const at = async where => { await page.waitForTimeout(700); const r = await page.evaluate(inspect); const n = r.contrast.length; total += n; if (n) found[`${name}: ${where}`] = [...new Set(r.contrast)]; };
    await page.locator('.dock .round.inbox').tap(); await page.waitForSelector('.channel .block');
    for (let y = 0; y < 3; y++) { await at('inbox ' + y); await page.locator('.content').evaluate((el, y) => el.scrollTo(0, (y + 1) * innerHeight * .7), y); }
    if (await page.locator('.tabs .views-more').count()) { await page.locator('.tabs .views-more').tap(); await page.locator('.views-menu .pop-row', { hasText: 'Themes' }).tap(); }
    else await page.locator('.tabs button', { hasText: 'Themes' }).tap();
    await at('map');
    await page.locator('.dock .lib').tap(); await at('library');
    await browser.close(); server.kill();
  }
  console.log(JSON.stringify({ web: size, total, found }, null, 1));
  process.exit(total ? 1 : 0);
}

(async () => {
  if (process.argv.includes('web')) return webAudit();
  const night = process.argv.includes('dark'), size = process.argv.find(a => /^\d+x\d+$/.test(a)) || '1360x860', [W, H] = size.split('x').map(Number);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-'));
  const app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], cwd: path.join(__dirname, '..'), env: { ...process.env, GHAST_TEST: '1', GHAST_HOME: home } });
  let win; for (let i = 0; i < 40 && !win; i++) { win = app.windows().find(w => !/#(island|overlay)/.test(w.url())); if (!win) await new Promise(r => setTimeout(r, 250)); }
  // The real window is resized, not the page inside it, so the bar keeps clear of the caption buttons as it would on a desk.
  await app.evaluate(({ BrowserWindow }, [w, h]) => { const m = BrowserWindow.getAllWindows().find(x => !/#(island|overlay)/.test(x.webContents.getURL())); m.setContentSize(w, h); }, [W, H]); await win.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [W, H], { timeout: 5000 }).catch(() => { throw new Error(`The window would not go to ${W}x${H}. Under xvfb, give it a screen that size: xvfb-run -a -s "-screen 0 1920x1200x24" node …`); });
  if (night) await win.emulateMedia({ colorScheme: 'dark' });
  await win.waitForSelector('.app');
  const found = {}; let total = 0;
  const at = async name => { await win.waitForTimeout(900); const r = await win.evaluate(inspect); const n = r.unnamed.length + r.unreachable.length + r.contrast.length; total += n; if (n) found[name] = Object.fromEntries(Object.entries(r).filter(([, v]) => v.length).map(([k, v]) => [k, [...new Set(v)].slice(0, 12)])); };
  const tab = t => win.locator('.tabs button', { hasText: t }).first().click();
  const esc = () => win.keyboard.press('Escape');
  await win.waitForSelector('.ob-step.s-hello'); await win.waitForTimeout(1500); await at('first run');
  await win.locator('.onboarding footer .btn.primary').click(); await at('first run: name');
  await win.locator('.ob-line').fill('Checkout redesign'); await win.locator('.onboarding footer .btn.primary').click(); await win.waitForSelector('.ob-step.s-first'); await at('first run: something in it');
  await win.locator('.ob-skip').click(); await win.waitForSelector('.topbar');
  await win.locator('.dock .lib').click();
  for (const t of ['Projects', 'Rooms', 'People', 'Everything', 'Throughlines', 'Standards']) { await tab(t); await at('library: ' + t); }
  await win.locator('.dock .proj').click(); await at('switcher'); await win.locator('.side-list .side-item', { hasText: 'Glasshouse' }).click();
  for (const t of ['Blocks', 'Timeline', 'Evolution', 'Decisions', 'Standards', 'Themes', 'Look back', 'Tell']) { await tab(t); await at('project: ' + t); }
  await tab('Standards'); await win.locator('.std-publish').click(); await at('standards: publish'); await esc();
  await tab('Timeline'); for (const i of [0, 2, 3]) { await win.locator('.zoom-track button').nth(i).click(); await at('timeline at zoom ' + i); }
  await tab('Evolution'); for (const m of ['Side by side', 'Follow a detail']) { const b = win.locator('.evo-stage .seg button', { hasText: m }); if (!(await b.count())) continue; await b.click(); await at('evolution: ' + m); } // an example with no chain of versions shows its directions instead
  await tab('Themes'); await win.locator('.map-tools button', { hasText: 'Groups' }).click(); await at('map: groups'); await esc(); await win.locator('.th-bar .seg button', { hasText: 'Board' }).click(); await at('themes: board'); await win.locator('.th-bar .seg button', { hasText: 'Map' }).click();
  await tab('Tell'); for (const l of ['Stakeholder', 'Launch film']) { await win.locator('.lenses button', { hasText: l }).click(); await at('tell: ' + l); }
  await tab('Blocks');
  await win.locator('.tools .icon[aria-label="View options"]').click(); await at('view menu'); await esc();
  await win.locator('.dock .me').click(); await at('ghast menu'); await esc();
  // The design memory and connecting an agent need no account; the teams switcher says a team does.
  await win.locator('.dock .me').click(); await win.locator('.pop-row', { hasText: 'Design memory' }).click(); await win.waitForSelector('.settings.memory'); await at('memory');
  await win.locator('.settings.memory .btn.primary', { hasText: 'Connect an agent' }).click(); await win.waitForSelector('.sheet'); await at('memory: connect an agent'); await esc(); await esc();
  await win.locator('.dock .round.team').click(); await at('teams, with no account'); await esc();
  await win.locator('.fab').click(); await at('add menu'); await esc();
  await win.locator('.channel .block').nth(1).click({ button: 'right' }); await at('block menu');
  await win.locator('.pop.menu .pop-row', { hasText: 'Move to…' }).click(); await at('block menu: move to'); await esc(); await esc();
  await win.locator('.channel .block').nth(0).click({ modifiers: ['Control'] }); await win.locator('.channel .block').nth(1).click({ modifiers: ['Control'] }); await at('selection');
  await win.locator('.selbar .choose-btn').first().click(); await at('selection: move to'); await esc(); await esc();
  await win.keyboard.press('ArrowRight'); await win.keyboard.press('Space'); await win.waitForSelector('.quick'); await at('quick look'); await win.keyboard.press('Space'); await esc();
  await win.locator('.channel .block').nth(2).click(); await win.waitForSelector('.focus'); await at('block page');
  await win.locator('.f-connect .btn').first().click(); await at('block page: connect'); await esc();
  if (await win.locator('.f-actions .f-frame').count()) { await win.keyboard.press('e'); await win.waitForSelector('.studio canvas'); await at('studio'); await esc(); }
  await win.locator('.focus').evaluate(el => el.scrollTo(0, 700)); await at('block page: related'); await esc();
  await win.keyboard.press('Control+k'); await win.waitForSelector('.palette'); await at('palette'); await win.keyboard.type('how do the popups get louder?'); await win.keyboard.press('Enter'); await win.waitForSelector('.content > .ask'); await at('ask'); await esc();
  await win.keyboard.press('Control+,'); await win.waitForSelector('.settings'); await at('settings');
  await win.locator('.settings .choose-btn').first().click(); await at('settings: a menu'); await esc();
  await win.locator('.set-page').evaluate(el => el.scrollTo(0, el.scrollHeight)); await at('settings: end'); await esc();
  await win.locator('.tools .icon[aria-label="Project"]').click(); await win.waitForSelector('.sheet'); await at('project sheet'); await esc();
  await win.locator('.dock .me').click(); await win.locator('.me-menu .pop-row', { hasText: 'Sign in' }).click(); await win.waitForSelector('.sheet'); await at('account sheet'); await esc();
  await win.locator('.dock .proj').click(); await win.locator('.side-new').fill('Fresh'); await win.keyboard.press('Enter'); await at('empty project');
  for (const t of ['Timeline', 'Evolution', 'Decisions', 'Standards', 'Themes', 'Look back', 'Tell']) { await tab(t); await at('empty project: ' + t); }
  await win.locator('.dock .lib').click(); await tab('Rooms'); await at('no rooms'); await win.locator('.start .tiles button', { hasText: 'Brand guidelines' }).click(); await at('an empty room');
  { const st = await win.evaluate(() => window.ghast.call('state')), ids = st.entries.filter(e => e.project === 'Glasshouse' && e.rationale.trim()).slice(0, 5).map(e => e.id);
    await win.evaluate(ids => window.ghast.call('state').then(s => window.ghast.call('saveThemes', '@rooms', { groups: s.themes['@rooms'].groups.map(r => ({ ...r, ids })), touched: true })), ids);
    await win.waitForSelector('.room .block'); await at('a room'); await win.locator('.room .share-btn').click(); await at('sharing a room'); await win.locator('.sh-agents .btn', { hasText: 'See what’s sent' }).click(); await win.waitForSelector('.ctx .n'); await at('what an agent receives'); await esc(); }
  await tab('People'); await at('people, with no service'); await tab('Everything'); await win.locator('.search input').fill('zzqxv'); await at('nothing matches');
  console.log(JSON.stringify({ scheme: night ? 'dark' : 'light', size, total, found }, null, 1));
  await app.close();
  process.exit(total ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
