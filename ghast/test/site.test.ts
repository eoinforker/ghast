// The website as it is deployed (site/public): every link between its pages
// leads somewhere, and the download buttons look for the files a release makes.
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

const site = path.join(__dirname, '..', '..', 'site');
const pub = path.join(site, 'public');
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const pages = walk(pub).filter(f => f.endsWith('.html'));
const read = (f: string) => fs.readFileSync(f, 'utf8');
/** The file a root-absolute address is served from, as Cloudflare's static assets resolve it. */
const fileFor = (p: string) => path.join(pub, p.endsWith('/') ? p + 'index.html' : p);

describe('website', () => {
  it('has its pages', () => {
    expect(pages.map(f => path.relative(pub, f).replace(/\\/g, '/')).sort()).toEqual(['404.html', 'brand/index.html', 'changelog/index.html', 'colophon/index.html', 'compare/are-na/index.html', 'compare/figma/index.html', 'compare/index.html', 'compare/sublime/index.html', 'download/index.html', 'index.html', 'manifesto/index.html', 'pricing/index.html', 'privacy/index.html', 'terms/index.html']);
  });

  it('links between pages, and to its own files, all lead somewhere', () => {
    const broken: string[] = [];
    for (const f of pages) {
      const html = read(f);
      for (const m of html.matchAll(/\b(?:href|src|srcset|poster)="(\/[^"]*)"/g)) {
        const [p, hash] = m[1].split('#');
        const target = fileFor(p);
        if (!fs.existsSync(target)) { broken.push(`${path.relative(pub, f)} -> ${m[1]}`); continue; }
        // A link to a part of a page needs that part to be there.
        if (hash && !new RegExp(`\\bid="${hash}"`).test(read(target))) broken.push(`${path.relative(pub, f)} -> ${m[1]} (no such id)`);
      }
      for (const m of html.matchAll(/href="#([^"]+)"/g)) if (!new RegExp(`\\bid="${m[1]}"`).test(html)) broken.push(`${path.relative(pub, f)} -> #${m[1]}`);
    }
    expect(broken).toEqual([]);
  });

  it('is built from its sources: nothing left unfilled, and the version is the app’s', () => {
    for (const f of pages) expect(read(f), path.relative(pub, f)).not.toMatch(/\{\{[\w:|-]+\}\}/);
    expect(read(path.join(pub, 'download', 'index.html'))).toContain(`v${pkg.version}`);
  });

  it('download buttons look for exactly the files a release carries', () => {
    const html = read(path.join(pub, 'download', 'index.html'));
    const v = pkg.version;
    // The names the release workflow insists on (ghast-release.yml, "Checksums and notes").
    const made = [`Ghast-${v}-mac-arm64.dmg`, `Ghast-${v}-mac-x64.dmg`, `Ghast-${v}-mac-arm64.zip`, `Ghast-${v}-mac-x64.zip`, `Ghast-${v}-win-x64.exe`, `Ghast-${v}-linux-x86_64.AppImage`, `Ghast-${v}-linux-amd64.deb`, `Ghast-${v}-win-x64.exe.blockmap`, 'latest.yml', 'SHA256SUMS.txt'];
    const workflow = read(path.join(__dirname, '..', '..', '.github', 'workflows', 'ghast-release.yml'));
    const patterns = [...html.matchAll(/data-asset="([^"]+)"/g)].map(m => m[1]);
    expect(patterns).toHaveLength(5);
    const hits = patterns.map(p => made.filter(n => new RegExp(p, 'i').test(n)));
    // Each button finds one file and no two find the same one.
    for (const h of hits) expect(h).toHaveLength(1);
    expect(new Set(hits.flat()).size).toBe(5);
    for (const [name] of hits) expect(workflow).toContain(name.replace(v, '$VERSION'));
  });

  it('never sends anyone to "latest", which answers 404 until something is released', () => {
    for (const f of pages) expect(read(f), path.relative(pub, f)).not.toContain('/releases/latest');
  });

  it('says nothing is released until something is: no page offers a download as it is written', () => {
    const download = read(path.join(pub, 'download', 'index.html')), home = read(path.join(pub, 'index.html'));
    // As built without RELEASED, the page says so in words that need no script, and the files are names, not links.
    expect(download).toMatch(/data-unreleased>[\s\S]*has not been released/);
    expect(download).not.toMatch(/data-unreleased hidden/);
    expect(download).not.toMatch(/<a [^>]*data-asset/);
    // The home page's call goes to the download page, which says it in words; the home page never says Download itself.
    expect(home).toMatch(/<a class="soft" href="\/download\/">[\s\S]*?<span>get ghast<\/span><\/a>/);
    for (const f of pages) expect(read(f), path.relative(pub, f)).not.toMatch(/>\s*Download( for| Ghast)?\b[^<]*<\/a>/);
    // Only the script says "Download", and only from inside what it does once a release is known.
    const js = read(path.join(pub, 'assets', 'site.js'));
    expect(js.match(/Download for/g)).toHaveLength(1);
    expect(js.indexOf('Download for')).toBeGreaterThan(js.indexOf('var released = function'));
    expect(js).toContain('[data-unreleased]');
  });

  it('keeps to Brand v6 and the site’s one system: flat colour, no gradient, glass, blur, tilt or eyebrow capitals, two radii, one shadow for what floats, and green only where it is the accent', () => {
    const css = read(path.join(pub, 'assets', 'site.css')).replace(/\/\*[\s\S]*?\*\//g, '');
    // No gradient of any kind, anywhere: a cover is the work itself on one flat colour.
    expect(css).not.toMatch(/gradient\(/);
    for (const f of pages) expect(read(f), path.relative(pub, f)).not.toMatch(/gradient\(/);
    // No glass, no blurred light behind things, no gradient text, no tilt, no rotation on hover.
    expect(css).not.toMatch(/backdrop-filter|filter:\s*blur|drop-shadow\(|mix-blend-mode|background-clip:\s*text|perspective|rotate[XY]\(|rotate:|text-transform:\s*uppercase/);
    // Nothing leans or spins when pointed at or as it moves: a lift is the most a thing does.
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/:hover|^\s*(from|to|\d+%)/.test(rule[1])) expect(rule[2], rule[1].trim()).not.toMatch(/rotate|skew/);
    expect(css).not.toMatch(/@keyframes\s+\w*(drift|shimmer|sheen|bob|fling|float|glow|confetti|wiggle|pulse)/i);
    // The page is Gesso by day: bright and near-neutral, not cream and not pure white.
    const bg = css.match(/:root \{[^}]*--bg: #([0-9a-f]{6});/)![1].match(/../g)!.map(h => parseInt(h, 16));
    expect(bg.join(), 'not pure white').not.toBe('255,255,255');
    expect(Math.min(...bg), 'bright').toBeGreaterThanOrEqual(245);
    expect(Math.max(...bg) - Math.min(...bg), 'near-neutral, not cream').toBeLessThanOrEqual(3);
    let shadows = 0;
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sel = rule[1].trim(), body = rule[2];
      // Two radii: --r (about 10px) for everything with a corner, and fully round for a pill or a circle.
      for (const m of body.matchAll(/border-radius:\s*([^;]+)/g)) {
        const v = m[1].trim();
        for (const part of v.split(/\s+/)) expect(part, `${sel}: ${v}`).toMatch(/^(var\(--r\)|999px|50%|0)$/);
      }
      // One shadow, --float, and only for the two things that float over the page: the island and the phone's menu sheet.
      if (/box-shadow:(?!\s*none)/.test(body)) { shadows++; expect(sel, 'a shadow on something that does not float').toMatch(/^(\.isle|\.menu-sheet)$/); expect(body).toMatch(/box-shadow:\s*var\(--float\)/); }
      // Green fills only the Get Ghast pill, the agents' band, a decision card, a selection, a typing caret, the dot by the page you are on in the menu, and the big Get Ghast button at rest.
      if (/background(-color)?:\s*(var\(--(go|go-hover|garden)\)|#3ddba4|#0c7a57)/.test(body)) expect(sel, 'filled with green').toMatch(/^(\.pill\.go(:hover)?|\.foot \.pill\.go|\.notice \.pill\.go|\.band|\.dec|::selection|\.motion \.field \[data-type\]::after|\.motion \.isle \.why\.typing::after|\.menu-list a\[aria-current\]::after|\.soft)$/);
    }
    expect(shadows).toBe(2);
    expect(css).toMatch(/--r: 10px;/);
    // Every cover on every page is one of the flat covers cover.ts drew, with the ink it chose.
    const made = JSON.parse(fs.readFileSync(path.join(site, 'src', 'covers.json'), 'utf8'));
    const known = new Map(Object.values(made.covers).map((c: any) => [c.css, c.ink]));
    for (const f of pages) for (const m of read(f).matchAll(/style="--cover: ([^;"]+); --cover-ink: ([^;"]+);"/g)) {
      expect(known.get(m[1]), `${path.relative(pub, f)}: ${m[1]}`).toBe(m[2]);
    }
    // The ghost: filled, only on the one empty page; drawn as a line, exactly once on the whole
    // site, perched at the end of the home page's first line and hidden from screen readers.
    for (const f of pages) if (!f.endsWith('404.html')) expect(read(f), path.relative(pub, f)).not.toMatch(/class="ghost /);
    const sketches = pages.flatMap(f => [...read(f).matchAll(/<svg class="sketch"[^>]*>/g)].map(m => [path.relative(pub, f), m[0]]));
    expect(sketches.map(([f]) => f)).toEqual(['index.html']);
    expect(sketches[0][1]).toMatch(/aria-hidden="true"/);
    expect(read(path.join(pub, 'index.html'))).toMatch(/<h1 id="hero-h">[\s\S]*?<\/h1>\s*<div class="s-obj">[\s\S]*?<span class="s-perch" aria-hidden="true"><svg class="sketch"/);
    for (const f of pages) {
      const html = read(f), name = path.relative(pub, f);
      expect(html, name).not.toMatch(/<use |<symbol /);
      // The generated cadence.
      expect(html, name).not.toMatch(/ready when you are|\b\w+, kept\.|good morning\./i);
    }
    expect(fs.existsSync(path.join(site, 'src', 'sprite.svg'))).toBe(false);
  });

  it('draws its covers exactly as the app does, and puts none drawn by code on the home page: the works and the real app stand there instead', async () => {
    const { coverOf, mergePalettes, THEMES } = await import('../src/core/cover');
    const made = JSON.parse(fs.readFileSync(path.join(site, 'src', 'covers.json'), 'utf8'));
    // A project's cover comes from its latest four pictures, as useCover reads them.
    const entries = JSON.parse(fs.readFileSync(path.join(site, '..', 'Resources', 'Demo', 'entries.json'), 'utf8'))
      .filter((e: { project: string; imageFile?: string }) => e.project === 'Glasshouse' && (e.imageFile || '').startsWith('demo-'))
      .sort((a: { createdAt: string }, b: { createdAt: string }) => b.createdAt.localeCompare(a.createdAt));
    expect(made.latest).toEqual(entries.slice(0, 4).map((e: { imageFile: string }) => e.imageFile.slice(5, -4)));
    const colours = mergePalettes(made.latest.map((n: string) => made.pictures[n]));
    for (const key of ['glasshouse', 'glasshouse-band']) {
      const c = coverOf({ seed: 'Glasshouse', colours });
      expect(made.covers[key].css, `${key} is one flat colour`).toMatch(/^#[0-9a-f]{6}$/);
      expect(c.from).toBe('pictures');
      expect(made.covers[key].css, key).toBe(c.css); expect(made.covers[key].ink, key).toBe(c.ink);
    }
    for (const t of THEMES) {
      expect(made.covers[t.id].css, t.id).toBe(coverOf({ seed: 'Ghast', theme: t.id }).css);
      expect(made.covers[t.id].ink, t.id).toBe(coverOf({ seed: 'Ghast', theme: t.id }).ink);
    }
    const home = read(path.join(pub, 'index.html'));
    expect(home).not.toMatch(/class="cover"|class="coll"|--cover:/);
  });

  it('says both halves, in lower case: keep why you designed it that way, and your reasons add up to your own standards; then the four jobs, each a tile with its sheet', () => {
    const home = read(path.join(pub, 'index.html'));
    const words = (h: string) => h.replace(/<br>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    // The hero is one lower-case line, and the line under the object carries the outcome.
    const h1 = home.match(/<h1 id="hero-h">([\s\S]*?)<\/h1>/)![1];
    expect(words(h1)).toBe('keep what you love, and why.');
    expect(words(home.match(/<p class="s-sub"[^>]*>([\s\S]*?)<\/p>/)![1])).toBe('your reasons add up to your own standards.');
    // What it does: four tiles, in this order, each a button that opens its own sheet, which is on the page without the script.
    const tiles = [...home.matchAll(/<button type="button" class="tile (t-[a-z]+)" data-sheet="(sh-[a-z]+)"><b>([^<]+)<\/b>[\s\S]*?<span>([^<]+)<\/span><\/button>/g)];
    expect(tiles.map(t => t[3])).toEqual(['keep the why', 'your standards', 'publish', 'your agents']);
    for (const [, kind, sheet, , line] of tiles) {
      expect(line.length, sheet).toBeGreaterThan(20);
      const dlg = home.match(new RegExp(`<dialog class="sheet ${kind}" id="${sheet}" aria-labelledby="${sheet}-h">[\\s\\S]*?<\\/dialog>`));
      expect(dlg, sheet).toBeTruthy();
      expect(dlg![0], sheet).toMatch(/<form method="dialog"><button class="round" aria-label="Close">/);
      expect(dlg![0], sheet).toMatch(/<figure>[\s\S]*?<img [^>]*alt="[^"]{20,}"/);
    }
    // Every page's description says both halves.
    for (const f of ['index.html', 'manifesto/index.html']) {
      const d = read(path.join(pub, f)).match(/<meta name="description" content="([^"]+)">/)![1];
      expect(d, f).toMatch(/\bwhy\b/i); expect(d, f).toMatch(/standards/i);
    }
  });

  it('works the example project’s standards out exactly as the app does, and says on the home page what the Standards page does without promising more', async () => {
    const { buildMemory } = await import('../src/core/memory');
    const made = JSON.parse(fs.readFileSync(path.join(site, 'src', 'standards.json'), 'utf8'));
    const { pictures } = JSON.parse(fs.readFileSync(path.join(site, 'src', 'covers.json'), 'utf8'));
    const entries = JSON.parse(fs.readFileSync(path.join(site, '..', 'Resources', 'Demo', 'entries.json'), 'utf8')).map((e: any) => {
      const n = (e.imageFile || '').replace(/^demo-/, '').replace(/\.jpg$/, '');
      return pictures[n] ? { ...e, colours: pictures[n] } : e;
    });
    const m = buildMemory({ entries, scope: 'Glasshouse', audience: 'agent', now: Date.parse('2026-12-08T00:00:00Z') });
    expect(made.principles.map((p: any) => p.text)).toEqual(m.principles.map(p => p.text));
    expect(made.principles.map((p: any) => p.cites.map((c: any) => c.id))).toEqual(m.principles.map(p => p.cites.map(c => c.id)));
    expect(made.decisions.map((d: any) => [d.title, d.why])).toEqual(m.decisions.map(d => [d.title, d.why]));
    expect(made.rejected.map((r: any) => [r.what, r.why])).toEqual(m.rejected.map(r => [r.what, r.why]));
    expect(made.palette.map((s: any) => s.hex)).toEqual(m.palette.map(s => s.hex));
    expect(made.type.map((t: any) => t.name)).toEqual(m.type.map(t => t.name));
    // The home page's standards sheet says what the built Standards page does, and nothing that is not built.
    const home = read(path.join(pub, 'index.html'));
    const sheet = home.match(/<dialog class="sheet t-std" id="sh-std"[\s\S]*?<\/dialog>/)![0];
    expect(sheet).toMatch(/correct a line, publish it as a room, or export it as markdown\./);
    expect(sheet).not.toMatch(/next thing|coming|soon|being built/i);
  });

  it('publishes the communal way: private until published, a room that looks like the work, and nobody counted', () => {
    const home = read(path.join(pub, 'index.html'));
    const sheet = home.match(/<dialog class="sheet t-pub" id="sh-pub"[\s\S]*?<\/dialog>/)![0];
    expect(sheet).toMatch(/a room is a page that looks like the work/);
    expect(sheet).toMatch(/everything is private until you publish it/);
    // Following, credit and comments are never shown as if they were there.
    expect(home.replace(/<a class="by"[^>]*>[^<]*<\/a>/g, '')).not.toMatch(/\bfollowers\b|\bfollowing\b|\bcomments\b|\blikes\b/i);
    // No feed, no likes, no counts of people, anywhere on the site.
    for (const f of pages) expect(read(f), path.relative(pub, f)).not.toMatch(/\b\d[\d,]*\+?\s+(people|designers|followers|members|users|creators|teams)\b/i);
  });

  it('speaks to designers and artists, and says only once, near the end, that it is open to anyone who collects, builds a brand or follows their own eye', () => {
    const home = read(path.join(pub, 'index.html'));
    const text = home.replace(/<br>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text.match(/open to anyone who collects/g)).toHaveLength(1);
    const verse = home.match(/<section class="s-stanza"[\s\S]*?<\/section>/)![0];
    expect(verse.replace(/<br>/g, ' ')).toMatch(/made for designers and artists\. open to anyone who collects, builds a brand of their own or follows their own eye\./);
    expect(home.indexOf('class="s-stanza"')).toBeGreaterThan(home.indexOf('class="s-does"'));
  });

  it('shows the app itself in the sheets, in both themes, and credits every photograph and every guest', () => {
    const home = read(path.join(pub, 'index.html'));
    for (const f of pages) for (const m of read(f).matchAll(/src="\/shots\/([\w-]+)-light\.webp"/g)) expect(read(f), m[1]).toContain(`srcset="/shots/${m[1]}-dark.webp"`);
    // Each sheet shows the real app, or what it hands an agent.
    for (const id of ['sh-keep', 'sh-std', 'sh-pub', 'sh-agt']) expect(home.match(new RegExp(`id="${id}"[\\s\\S]*?<\\/dialog>`))![0], id).toMatch(/src="\/shots\/(block|evolution|web-room|agent)(-light)?\.webp"/);
    // The photographs are credited, on the colophon and beside the files.
    const credits = read(path.join(pub, 'photos', 'CREDITS.md')), colophon = read(path.join(pub, 'colophon', 'index.html'));
    for (const f of pages) for (const m of read(f).matchAll(/src="\/photos\/([\w-]+\.\w+)"/g)) {
      expect(credits, m[1]).toContain('`' + m[1] + '`');
      expect(colophon, m[1]).toMatch(/metmuseum\.org/);
    }
    // Guests' work is theirs: every piece names its maker with a link out to them, and is listed in its own credits.
    const guests = read(path.join(pub, 'photos', 'guests', 'CREDITS.md'));
    const pieces = [...home.matchAll(/(?:src|poster)="\/photos\/guests\/([\w-]+)\.(?:webp|mp4)"/g)].map(m => m[1]);
    expect(pieces.length).toBeGreaterThan(5);
    for (const g of new Set(pieces)) expect(guests, g).toContain(g);
    for (const fig of home.matchAll(/<figure class="(?:cap|wk)"[^>]*>[\s\S]*?<\/figure>/g)) {
      if (!/\/photos\/guests\//.test(fig[0])) continue;
      expect(fig[0]).toMatch(/<a class="by" href="https:\/\/[\w.-]+[^"]*">(Carlos Bocai|Sofiia Matsiutsia)<\/a>/);
    }
  });

  it('prints no address that is somebody’s own, and takes the service’s from the build', () => {
    const mine = walk(site).filter(f => !f.includes('node_modules') && /\.(html|mjs|cjs|js|css|md|py|jsonc|txt)$/.test(f) && !/OFL\.txt$/.test(f));
    // The one address the built pages may carry is the browser app's, from APP_URL at build time: never one in the source.
    for (const f of mine) expect(read(f).replace(f.startsWith(pub) ? /(href|data-open)="https:\/\/[\w.-]+\/app\/(\?signup)?"/g : /^\b$/g, ''), path.relative(site, f)).not.toMatch(/workers\.dev|pages\.dev/);
    // As committed, the bar signs in to the browser app, and the download page leads with it, opening on sign-up.
    const signin = /<a class="bar-word bar-signin" href="(https:\/\/[\w.-]+\/app\/)">Sign in<\/a>/;
    expect(read(path.join(pub, 'index.html'))).toMatch(signin);
    expect(read(path.join(pub, 'download', 'index.html'))).toMatch(/Use it in your browser[\s\S]*<a class="pill go big" href="https:\/\/[\w.-]+\/app\/\?signup">Open Ghast in your browser<\/a>/);
    // As committed, no service is configured: a placeholder address in the demo, and no Explore link to nowhere.
    const home = read(path.join(pub, 'index.html'));
    // No made-up address on the home page: the room is shown as the real page, read in a browser.
    expect(home).not.toMatch(/ghast\.example|\/mira\//);
    expect(home).not.toMatch(/>Explore<\/a>/);
    // Built with a service and a release, both are used.
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-site-'));
    execFileSync(process.execPath, [path.join(site, 'build.mjs')], { env: { ...process.env, OUT: out, SERVICE_URL: 'https://rooms.example.org/', RELEASED: '1' }, stdio: 'ignore' });
    const built = read(path.join(out, 'index.html')), get = read(path.join(out, 'download', 'index.html'));
    expect(built).toContain('<a href="https://rooms.example.org/">Explore</a>');
    expect(built).toContain('<a class="bar-word bar-signin" href="https://rooms.example.org/app/">Sign in</a>');
    expect(built).toContain('<a class="pill menu-get menu-signin" href="https://rooms.example.org/app/">Sign in</a>');
    expect(built).not.toContain('ghast.example');
    expect(built).toMatch(/<html lang="en" data-released>/);
    expect(built).not.toMatch(/not released/);
    expect(get).toMatch(/data-unreleased hidden/);
    expect([...get.matchAll(/<a class="pill big" href="https:\/\/github\.com\/[^"]+\/releases" data-asset=/g)]).toHaveLength(5);
    // And building elsewhere left the deployed pages as they were.
    expect(read(path.join(pub, 'index.html'))).toBe(home);
  });

  it('sets what Ghast says in ABC Diatype, the interface in Allo, and what it argues in ABC Gramercy Fine, keeps that serif’s italic for a person’s own words, and ships every face with its notice', () => {
    const css = read(path.join(pub, 'assets', 'site.css')).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sel = rule[1].trim(), body = rule[2];
      if (/^\s*:root|^@font-face/.test(sel)) continue;
      // The italic: a block's why, a decision's words, the island's line. Nothing else.
      if (/font-style:\s*italic|\bitalic\b/.test(body)) expect(sel).toMatch(/^(\.why)$/);
      // The statement face is upright everywhere else, and the headline face is never italic.
      if (/var\(--(say|argue)\)/.test(body) && sel !== '.why') expect(body, sel).not.toMatch(/italic|oblique/);
    }
    for (const f of pages) expect(read(f), path.relative(pub, f)).not.toMatch(/<h[1-3][^>]*>[^<]*<(i|em)\b/);
    // Headlines are ABC Diatype; UI/body is Allo; statements are ABC Gramercy Fine, upright; metadata is Paper Mono.
    expect(css).toMatch(/--say: "ABC Diatype"/);
    expect(css).toMatch(/--sans: "Allo"/);
    expect(css).toMatch(/--argue: "ABC Gramercy Fine"/);
    expect(css).toMatch(/--mono: "Paper Mono"/);
    // The condensed display serif is gone, from the styles, the pages and the fonts served.
    for (const f of pages) expect(read(f), path.relative(pub, f)).not.toMatch(/Instrument Serif|instrument-serif/);
    expect(css).not.toMatch(/Instrument|instrument-serif/);
    expect(fs.readdirSync(path.join(pub, 'fonts')).filter(f => /instrument/i.test(f))).toEqual([]);
    expect(css).toMatch(/\.hero h1, \.page-hero h1[^{]*\{ font-family: var\(--say\)/);
    expect(css).toMatch(/\.mani \.say \{[^}]*var\(--argue\)/);
    // Each face is served from the site, with its licence/notice beside it.
    const fonts = path.join(pub, 'fonts');
    for (const m of css.matchAll(/url\("\/fonts\/([\w-]+\.woff2)"\)/g)) expect(fs.existsSync(path.join(fonts, m[1])), m[1]).toBe(true);
    for (const face of ['diatype-regular', 'diatype-medium', 'allo-variable', 'gramercy-fine', 'gramercy-fine-italic', 'paper-mono']) expect(css).toContain(`/fonts/${face}.woff2`);
    for (const [file, name] of [['Allo-OFL.txt', 'Josh Puckett'], ['PaperMono-OFL.txt', 'Paper-Mono']]) {
      const ofl = read(path.join(fonts, file));
      expect(ofl, file).toContain('SIL Open Font License, Version 1.1');
      expect(ofl, file).toContain(name);
    }
    expect(fs.existsSync(path.join(fonts, 'ABCDiatype-TRIAL-NOTE.txt'))).toBe(true);
    expect(fs.existsSync(path.join(fonts, 'ABCGramercy-TRIAL-NOTE.txt'))).toBe(true);
    // Newsreader stays in public/fonts only because the service's public pages (ghast/service) bundle it from here; the site never asks for it.
    expect(css).not.toMatch(/newsreader/i);
    for (const f of pages) expect(read(f), path.relative(pub, f)).not.toMatch(/newsreader[\w-]*\.woff2/i);
    // The colophon and the footer say which faces and why.
    const colophon = read(path.join(pub, 'colophon', 'index.html'));
    expect(colophon).toMatch(/<h2 id="type">Type<\/h2>[\s\S]*ABC Diatype[\s\S]*says things[\s\S]*Allo[\s\S]*ABC Gramercy Fine[\s\S]*argues/);
    for (const f of pages) expect(read(f), path.relative(pub, f)).toMatch(/<p class="foot-set">Set in ABC Diatype for what Ghast says, Allo for the interface, and ABC Gramercy Fine for what it argues and for the words you write\. <a href="\/colophon\/#type">/);
  });

  it('draws the example from the archive Ghast ships with: its whys are the designer’s own, a guest’s line is said to be ours, and every picture on the page is real', () => {
    const home = read(path.join(pub, 'index.html'));
    const entries = JSON.parse(fs.readFileSync(path.join(site, '..', 'Resources', 'Demo', 'entries.json'), 'utf8')).filter((e: { project: string }) => e.project === 'Glasshouse');
    const unesc = (t: string) => t.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&rsquo;/g, '’');
    const written = new Set(entries.flatMap((e: { kind: string; rationale: string; body: string }) => [e.rationale, e.kind === 'decision' ? e.body : '']).filter(Boolean));
    // Under a work the example keeps, the italic is the line a person wrote on it. Under a guest's work, the
    // section says plainly that the lines are ours.
    const works = [...home.matchAll(/<figure class="wk"[^>]*>([\s\S]*?)<\/figure>/g)].map(m => m[1]);
    expect(works.length).toBeGreaterThanOrEqual(8);
    let ours = 0;
    for (const w of works) {
      const why = unesc(w.match(/<i class="why">([^<]+)<\/i>/)![1]);
      // A guest's piece, one of the owner's photographs (photos/forker-*), or a modern work or a picture from orbit
      // (photos/, credited in works.json): the line under it is ours.
      if (/\/photos\//.test(w)) { ours++; continue; }
      expect(written.has(why), why).toBe(true);
    }
    if (ours) expect(home).toMatch(/the lines under their work are ours/);
    // The why typed in the captures row is a real human line kept with its photograph.
    const typed = home.match(/<i class="why" data-type-why>([^<]+)<\/i>/)![1];
    expect(unesc(typed).trim().length, typed).toBeGreaterThanOrEqual(20);
    // Every picture on the home page is real: a work the example keeps (shots/ex-), a credited photograph or guest's
    // piece (photos/), or the app as it is built (shots/).
    const credits = read(path.join(pub, 'photos', 'CREDITS.md'));
    const pics = [...home.matchAll(/<img[^>]*\bsrc="([^"]+)"|<source srcset="([^"]+)"|\bposter="([^"]+)"/g)].map(m => m[1] || m[2] || m[3]);
    for (const src of pics) {
      if (src.startsWith('/shots/ex-')) { expect(entries.some((e: any) => e.imageFile === `demo-${src.slice(10, -5)}.jpg`), src).toBe(true); continue; }
      if (src.startsWith('/photos/guests/')) continue;
      if (src.startsWith('/photos/')) { expect(credits, src).toContain('`' + src.slice(8) + '`'); continue; }
      expect(src, 'a picture of the app').toMatch(/^\/shots\/(blocks|evolution|block|themes|web-room|agent)(-light|-dark)?\.webp$/);
    }
    // No made-up screens and no generated tells: no numbered labels, no counts of reasons, no hex codes.
    const text = home.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ');
    expect(text).not.toMatch(/\b0[1-9]\b|Said in \d|Named in \d|lately on/);
    expect(text).not.toMatch(/#[0-9a-f]{6}\b/i);
    expect(home).not.toMatch(/Umbrella/);
  });

  it('keeps everything still for people who ask for less, gives the moving gallery a pause, and reads without the script', () => {
    const css = read(path.join(pub, 'assets', 'site.css')).replace(/\/\*[\s\S]*?\*\//g, ''), js = read(path.join(pub, 'assets', 'site.js'));
    const hcss = read(path.join(pub, 'assets', 'home.css')).replace(/\/\*[\s\S]*?\*\//g, ''), hjs = read(path.join(pub, 'assets', 'home.js'));
    // The site's fades are only switched on under html.motion, which the scripts set only when motion is not reduced.
    expect(js).toMatch(/classList\.toggle\('motion', !still\)/);
    expect(hjs).toMatch(/matchMedia\('\(prefers-reduced-motion: reduce\)'\);\s*if \(calm && calm\.matches\) return;\s*root\.classList\.add\('motion'\);/);
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/opacity:\s*\.\d|transition:|animation:/.test(rule[2]) && !/prefers-reduced-motion|^\s*\*/.test(rule[1])) expect(rule[1].trim(), 'moves without .motion').toMatch(/^\.motion\b/);
    }
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important/);
    expect(hcss).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    // The gallery moves on its own, so it has a pause: hidden without the script, shown and pressed by it.
    const home = read(path.join(pub, 'index.html'));
    expect(home).toMatch(/<button type="button" class="s-pause" data-pause hidden>pause motion<\/button>/);
    expect(hjs).toMatch(/pause\.hidden = false;/);
    expect(hjs).toMatch(/pause\.setAttribute\('aria-pressed', paused \? 'true' : 'false'\);/);
    expect(home).toMatch(/<div class="s-loop" data-loop tabindex="0" aria-label="[^"]+arrow keys[^"]*">/);
    // Films never start by themselves without the script, and are still under reduced motion: muted, with a poster.
    // (The pour inside the big button is decoration, hidden from screen readers; every other film is named.)
    for (const v of home.matchAll(/<video[^>]*>/g)) { expect(v[0]).not.toMatch(/autoplay/); expect(v[0]).toMatch(/\bmuted\b/); expect(v[0]).toMatch(/poster="/); expect(v[0]).toMatch(/aria-label="|aria-hidden="true"/); }
    // Without the script the words that are typed are in the page already: the why and the search.
    expect(home).toMatch(/<i class="why" data-type-why>[^<]{20,}<\/i>/);
    expect(home).toMatch(/<span data-q>[^<]{10,}<\/span>/);
    // The theme: System, Light or Dark from the footer, remembered, and set before the page is drawn.
    for (const f of pages) expect(read(f), path.relative(pub, f)).toMatch(/<select data-theme-pick aria-label="Theme"><option value="system">System<\/option><option value="light">Light<\/option><option value="dark">Dark<\/option><\/select>/);
    expect(home).toMatch(/<script>\(function\(r\)\{r\.classList\.add\('js'\);try\{var t=localStorage\.getItem\('ghast-theme'\)/);
    expect(css).toMatch(/:root\[data-theme="dark"\] \{/);
    expect(css).toMatch(/@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\) \{/);
  });

  it('asks for the download twice on the home page, and once at the end of every other page: no pill after every section', () => {
    const home = read(path.join(pub, 'index.html'));
    // The bar's pill and the one soft call at the end. Nothing between. (The phone's menu carries its own while it is open.)
    const asks = [...home.replace(/<details class="menu" data-menu>[\s\S]*?<\/details>/, '').matchAll(/<a class="(pill[^"]*|soft)" href="\/download\/"/g)].map(m => m[1]);
    expect(asks).toEqual(['pill go', 'soft']);
    for (const f of pages.filter(f => /compare|pricing/.test(f))) {
      const body = read(f).replace(/<header class="bar">[\s\S]*?<\/header>/, '');
      expect([...body.matchAll(/<a class="pill[^"]*" href="\/download\/"/g)], path.relative(pub, f)).toHaveLength(0);
      expect(body, path.relative(pub, f)).not.toMatch(/class="(tiles|plans|plan)"/);
    }
    // A way in for someone who already has an account, beside Get Ghast.
    expect(home).toMatch(/<a class="bar-word bar-signin" href="https:\/\/[\w.-]+\/app\/">Sign in<\/a>/);
    // One headline.
    expect(home).not.toMatch(/<h1[\s\S]*<h1/);
  });

  it('draws one footer with no panel, and one bar with plain words and one pill', () => {
    const css = read(path.join(pub, 'assets', 'site.css'));
    for (const f of pages) { const h = read(f); expect(h, path.relative(pub, f)).not.toMatch(/foot-panel|foot-giant/); expect([...(h.match(/<header class="bar">[\s\S]*?<\/header>/)?.[0] ?? '').replace(/<details class="menu" data-menu>[\s\S]*?<\/details>/, '').matchAll(/class="pill/g)], path.relative(pub, f)).toHaveLength(1); }
    expect(css).not.toMatch(/\.foot-panel|\.foot-main[^{]*\{[^}]*background/);
  });

  // ghast/docs/TASTE.md: "Separate with space and type, not lines" and "No underlined links".
  it('separates with space and type, not lines: no underlined link, no rule between rows, sections or footer columns, no box round a group', () => {
    const css = read(path.join(pub, 'assets', 'site.css')).replace(/\/\*[\s\S]*?\*\//g, '');
    // The only edges: the faintest one round a picture or a white page that would dissolve without it (darkening on
    // hover), a field's focus ring, and a struck-out dead end. Nothing else draws a line.
    const edged = /^(\.blk img|\.blk img\.photo|\.room-shot img|\.std|\.std-th|\.sw|\.std-face img|\.film-card img|\.app-shot img|\.acc-shot img|\.page-hero \.app-pic img, \.log-pic img|:focus-visible|\.acc-list button:focus-visible|\.others a:focus-visible)$/;
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sel = rule[1].trim(), body = rule[2];
      for (const m of body.matchAll(/(?:^|;)\s*(border(?:-top|-bottom|-left|-right)?|outline)\s*:\s*([^;]+)/g)) {
        if (/^(0|none)\b/.test(m[2].trim())) continue;
        expect(sel, `${m[1]}: ${m[2]}`).toMatch(edged);
        // An edge round a picture is a hairline, never a frame.
        if (m[1] === 'outline' && !/focus/.test(sel)) expect(m[2].trim(), sel).toMatch(/^1px solid (var\(--line\)|transparent)$/);
      }
      // No underline, at rest or pointed at; a dead end is struck through, which is the point of it.
      if (/text-decoration(-line)?:\s*[^;]*underline/.test(body)) throw new Error(`${sel} underlines`);
    }
    expect(css).toMatch(/(^|\n)a \{ color: inherit; text-decoration: none; \}/);
    for (const f of pages) expect(read(f), path.relative(pub, f)).not.toMatch(/<hr\b/);
  });

  // ghast/docs/TASTE.md, the picks: motion is quiet. One vocabulary for every control.
  it('answers every control in one quiet way: hover a colour or fill in 150ms, a press one step darker at once, edges that darken, a big button that fills with a print', () => {
    const css = read(path.join(pub, 'assets', 'site.css')).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/--t-hover: 150ms; --ease-hover: cubic-bezier\(\.2, 0, 0, 1\); --t-swap: 180ms;/);
    // Controls change colour, fill or an edge, in --t-hover, and a press lands in the first frame.
    expect(css).toMatch(/\.motion a, \.motion button, \.motion summary, \.motion \.pill, \.motion select \{ transition: color var\(--t-hover\) var\(--ease-hover\), background-color var\(--t-hover\) var\(--ease-hover\), outline-color var\(--t-hover\) var\(--ease-hover\); \}/);
    expect(css).toMatch(/\.motion a:active, \.motion button:active, \.motion summary:active, \.motion \.pill:active \{ transition-duration: var\(--t-instant\); \}/);
    // Every kind of control answers a press, one step darker.
    const active = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(r => /:active/.test(r[1])).map(r => r[1].trim());
    for (const sel of ['.pill:active', '.pill.go:active', '.bar-word:active', '.acc-list button:active', '.soft:active', 'a:not([class]):active', '.film-card:active', '.foot-cols a:active', '.others a:active', '.define li button:active', '.log-more summary:active', '.menu-list a:active', '.menu-small > a:active'])
      expect(active, sel).toContain(sel);
    // A capture's or a cover's edge darkens when pointed at; accordion items answer the pointer.
    expect(css).toMatch(/\.blk:hover img \{ outline-color: var\(--ink-3\); \}/);
    expect(css).toMatch(/\.acc-list button\[aria-expanded="false"\]:hover \{ background: var\(--fill\);/);
    // The big Get Ghast button rests in solid malachite; pointed at or pressed, Carlos Bocai's pour fills it with its veil over
    // --t-fill (360ms), in and out alike, and its word changes colour with it. A press lands at once.
    expect(css).toMatch(/--t-fill: 360ms;/);
    expect(css).toMatch(/\.soft \{[^}]*background: var\(--go\); color: var\(--go-ink\);/);
    expect(css).toMatch(/\.motion \.soft::after \{ transition: opacity var\(--t-fill\) var\(--ease\); \}/);
    expect(css).toMatch(/\.motion \.soft-ph \{ transition: opacity var\(--t-fill\) var\(--ease\);/);
    expect(css).toMatch(/\.motion \.soft span \{ transition: color var\(--t-fill\) var\(--ease\)/);
    expect(css).toMatch(/\.soft:hover \{ --soft-word: var\(--soft-lit\);/);
    expect(css).toMatch(/\.motion \.soft:active \.soft-ph, \.motion \.soft:active::after, \.motion \.soft:active span \{ transition-duration: var\(--t-instant\); \}/);
    expect(css).not.toMatch(/brightness\(|clip-path/);
    // Nothing that is not a control has a hover of its own beyond an edge or a fill: no transform anywhere outside a keyframe.
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (!/^\s*(from|to|\d+%)/.test(rule[1]) && /:hover|:active/.test(rule[1])) expect(rule[2], rule[1]).not.toMatch(/transform|translate|scale/);
  });

  it('lets nothing drop, spring or leave a hole: new things fade in place, lines wait at a readable grey, and pages crossfade', () => {
    const css = read(path.join(pub, 'assets', 'site.css')).replace(/\/\*[\s\S]*?\*\//g, ''), js = read(path.join(pub, 'assets', 'site.js'));
    const home = read(path.join(pub, 'index.html'));
    expect(home + css + js).not.toMatch(/landing|landed/);
    // The site's keyframes: fades, the ghost drawing and blinking, the stone tied to the scroll and the words filling. Nothing drifts inside the big button: its pour is a film.
    expect([...css.matchAll(/@keyframes ([\w-]+)/g)].map(m => m[1]).sort()).toEqual(['blink', 'draw', 'fade-in', 'fade-out', 'fill', 'rise']);
    // The home page's own: a caret, a sheet fading in, a line settling into ink. Nothing that drops or springs.
    expect([...read(path.join(pub, 'assets', 'home.css')).matchAll(/@keyframes ([\w-]+)\s*\{([^}]*\}?)/g)].map(m => m[1]).sort()).toEqual(['caret', 'settle-in', 'sheet-in']);
    expect(read(path.join(pub, 'assets', 'home.css'))).not.toMatch(/cubic-bezier\([^)]*,\s*-|cubic-bezier\([^)]*,\s*1\.[1-9]|spring|bounce/);
    // A line waiting to be read sits at 35 to 40% and comes up in a short fade.
    const dim = +css.match(/--dim: (\.\d+);/)![1];
    expect(dim).toBeGreaterThanOrEqual(.35); expect(dim).toBeLessThanOrEqual(.4);
    expect(css).toMatch(/\.motion \[data-fade\] \{ opacity: var\(--dim\);/);
    expect(css).toMatch(/\.motion \.mani \[data-words\] span \{ opacity: var\(--dim\);/);
    expect(css).toMatch(/--t-reveal: 300ms;/);
    // A page, and the theme, change by a crossfade in place; choosing a part crossfades only its picture.
    expect(css).toMatch(/@view-transition \{ navigation: auto; \}/);
    expect(js).toMatch(/if \(doc\.startViewTransition && !still\) doc\.startViewTransition\(swap\); else swap\(\);/);
    expect(css).toMatch(/\.motion\.swapping::view-transition-old\(root\), \.motion\.swapping::view-transition-new\(root\) \{ animation: none; \}/);
    // The wall of references: every work with its line of why.
    const wall = home.match(/<section class="s-gal"[\s\S]*?<\/section>/)![0];
    expect([...wall.matchAll(/<figure class="wk"[^>]*>[\s\S]*?<i class="why">[^<]+<\/i>[\s\S]*?<\/figure>/g)].length).toBeGreaterThanOrEqual(8);
  });

  it('opens on the hero, then what it does (a glimpse of the app behind each tile), the one line, then the captures row: references kept with a line of why, labelled in brackets', () => {
    const home = read(path.join(pub, 'index.html'));
    const sections = [...home.matchAll(/<section class="([\w -]+)"/g)].map(m => m[1]);
    expect(sections.slice(0, 4)).toEqual(['s-hero', 's-does', 's-say', 's-row']);
    const row = home.match(/<section class="s-row"[\s\S]*?<\/section>/)![0];
    const labels = [...row.matchAll(/<figcaption>\(([a-z ]+)\)(?: <a class="by"[^>]*>[^<]+<\/a>)?<\/figcaption>/g)].map(m => m[1]);
    expect(labels.length).toBeGreaterThanOrEqual(8);
    // Brackets name what a thing is, in a word or two, never a count or a code.
    for (const l of labels) expect(l.split(' ').length, l).toBeLessThanOrEqual(2);
    expect(row).toMatch(/role="list" aria-label="References, kept with a line of why"/);
  });

  it('keeps every page in reach on a phone, and the bar calm on a computer', () => {
    for (const f of pages) {
      const bar = read(f).match(/<header class="bar">[\s\S]*?<\/header>/)![0];
      const menu = bar.match(/<details class="menu" data-menu>\s*<summary class="bar-word">Menu<\/summary>[\s\S]*?<\/details>/)![0];
      for (const h of ['/manifesto/', '/pricing/', '/compare/', '/brand/', '/changelog/', '/colophon/', '/download/']) expect(menu, `${path.relative(pub, f)} ${h}`).toContain(`href="${h}"`);
      expect(bar).toMatch(/<a class="bar-word" href="\/pricing\/"( aria-current="page")?>Pricing<\/a>/);
    }
    const css = read(path.join(pub, 'assets', 'site.css'));
    expect(css).toMatch(/@media \(max-width: 700px\) \{[^@]*\.bar-pills > \.bar-word \{ display: none; \}\s*\.menu \{ display: block; \}/);
  });

  // The owner, on a phone: "Interactions and colour coding could be better on this menu."
  it('opens a calm menu on a phone: the page’s own colour, pages at a reading size, the current one marked, one green button at the foot', () => {
    for (const [f, here] of [['pricing/index.html', '/pricing/'], ['compare/sublime/index.html', '/compare/'], ['brand/index.html', '/brand/'], ['index.html', '']]) {
      const menu = read(path.join(pub, f)).match(/<details class="menu" data-menu>[\s\S]*?<\/details>/)![0];
      const list = menu.match(/<ul class="menu-list">[\s\S]*?<\/ul>/)![0];
      // The pages, and only the pages: Get Ghast is the one green button under them, then Source and the theme, small.
      expect([...list.matchAll(/href="([^"]+)"/g)].map(m => m[1])).toEqual(['/manifesto/', '/pricing/', '/compare/', '/brand/', '/changelog/', '/colophon/']);
      expect(menu).toMatch(/<\/ul>\s*<a class="pill go menu-get" href="\/download\/" data-get( data-open="https:\/\/[\w.-]+\/app\/\?signup")?>Get Ghast<\/a>(<p class="a2hs" data-a2hs hidden><\/p>)?\s*(<a class="pill menu-get menu-signin" href="https:\/\/[\w.-]+\/app\/">Sign in<\/a>\s*)?<p class="menu-small"><a href="https:\/\/github\.com\/[^"]+">Source<\/a><label class="theme">Theme <select data-theme-pick/);
      expect((menu.match(/class="pill go/g) || []).length).toBe(1);
      // The page you are on is marked, for the eye and for a screen reader; a page inside a section marks the section.
      const marked = [...list.matchAll(/href="([^"]+)" aria-current="(page|true)"/g)].map(m => m[1]);
      expect(marked, f).toEqual(here ? [here] : []);
    }
    const css = read(path.join(pub, 'assets', 'site.css')).replace(/\/\*[\s\S]*?\*\//g, '');
    // The page's own background, never a neon green takeover; the pages at a reading size, not display type.
    expect(css).toMatch(/\.menu-sheet \{[^}]*background: var\(--bg\);/);
    expect(css).not.toMatch(/\.menu-sheet \{[^}]*background: var\(--go\)/);
    expect(css).not.toMatch(/\.bar:has\(\.menu\[open\]\) \{[^}]*background: var\(--go\)/);
    const size = +css.match(/\.menu-list a \{[^}]*font: 500 (\d+)px/)![1];
    expect(size).toBeGreaterThanOrEqual(18); expect(size).toBeLessThanOrEqual(26);
    // Rest in the second ink, the current page in the first with a small green dot; a hover fills, a press one step darker.
    expect(css).toMatch(/\.menu-list a \{[^}]*color: var\(--ink-2\);/);
    expect(css).toMatch(/\.menu-list a\[aria-current\]::after \{[^}]*background: var\(--go\);/);
    expect(css).toMatch(/\.menu-list a:hover \{ background: var\(--fill\);/);
    expect(css).toMatch(/\.menu-list a:active \{ background: var\(--fill-2\);/);
    // The bar's green button steps aside while the sheet's is showing so Menu sits flush-right, and the page under it holds still.
    expect(css).toMatch(/\.bar-pills:has\(\.menu\[open\]\) > \.pill\.go \{ display: none; \}/);
    expect(css).toMatch(/html:has\(\.menu\[open\]\) \{ overflow: hidden; \}/);
    // It fades in and fades out, quietly, and only with motion on.
    expect(css).toMatch(/\.motion \.menu\[open\] \.menu-sheet, \.motion \.menu\[open\] \.menu-veil \{ animation: fade-in /);
    expect(css).toMatch(/\.motion \.menu\.closing \.menu-sheet, \.motion \.menu\.closing \.menu-veil \{ animation: fade-out /);
    // It closes on Escape (focus back on Menu), a tap outside and a link; Tab stays inside while it is open.
    const js = read(path.join(pub, 'assets', 'site.js'));
    expect(js).toMatch(/e\.key === 'Escape'\) \{ e\.preventDefault\(\); close\(true\);/);
    expect(js).toMatch(/if \(!sheet\.contains\(e\.target\) && !summary\.contains\(e\.target\)\) close\(\);/);
    expect(js).toMatch(/each\('a', function \(a\) \{ a\.addEventListener\('click', function \(\) \{ close\(\); \}\); \}, sheet\);/);
    expect(js).toMatch(/var stops = \[summary\]\.concat\(\$\$\('a\[href\], select', sheet\)\);/);
  });

  it('names its maker, on every page and on the colophon', () => {
    for (const f of pages) expect(read(f), path.relative(pub, f)).toMatch(/<p class="foot-note">Made by Eoin Forker, /);
    expect(read(path.join(pub, 'colophon', 'index.html'))).toMatch(/Ghast is made by Eoin Forker/);
  });

  it('gives every inner page its own object and a headline smaller than the home page’s', () => {
    for (const [f, pic] of [['pricing/index.html', '/photos/forker-cafe-window.webp'], ['compare/index.html', '/photos/forker-ferry.webp'], ['download/index.html', '/shots/room-light.webp'], ['compare/are-na/index.html', '/photos/forker-bookshop-door.webp'], ['compare/sublime/index.html', '/photos/forker-bookshop-window.webp'], ['compare/figma/index.html', '/photos/forker-pond.webp'], ['manifesto/index.html', '/photos/forker-lake.webp'], ['changelog/index.html', '/shots/blocks-light.webp']])
      expect(read(path.join(pub, f)).match(/<section class="page-hero">[\s\S]*?<\/section>|<article>[\s\S]*?<\/article>/g)!.join(''), f).toContain(pic);
    const css = read(path.join(pub, 'assets', 'site.css'));
    expect(css).toMatch(/\.page-hero h1 \{ font-size: clamp\(40px, 5\.4vw, 76px\);/);
    // Each release leads with a picture and three lines; the rest is behind a disclosure.
    for (const a of read(path.join(pub, 'changelog', 'index.html')).match(/<article>[\s\S]*?<\/article>/g)!) {
      expect(a).toMatch(/<figure class="log-pic"><picture>/);
      expect(a).toMatch(/<details class="log-more">/);
    }
  });

  // The owner: "no repetition of photos." A picture is shown at most once on a page: every <img>, video poster and CSS
  // background, with ?v=, the light and dark stills and the example's own copy (shots/ex-x) counted as the one picture.
  // The colophon's register of every work, folded behind a disclosure, is a list of credits, so it is left out.
  it('shows each picture at most once on a page', () => {
    const norm = (u: string) => u.split(/[?#]/)[0].replace(/-(light|dark)(\.\w+)$/, '$2').replace(/\.(jpe?g|png|mp4)$/, '.webp').replace(/^.*?\/(photos|shots)\//, '/$1/').replace(/^\/shots\/ex-/, '/photos/');
    for (const f of pages) {
      const rel = path.relative(pub, f);
      const html = read(f).replace(/<header class="bar">[\s\S]*?<\/header>/, '').replace(/<ul class="works">[\s\S]*?<\/ul>/, '');
      const urls = [...html.matchAll(/<img\b[^>]*?\ssrc="([^"]+)"/g), ...html.matchAll(/<video\b[^>]*?\sposter="([^"]+)"/g), ...html.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)].map(m => norm(m[1]));
      const twice = [...new Set(urls.filter((u, i) => urls.indexOf(u) !== i))];
      expect(twice, rel).toEqual([]);
    }
  });

  // And no work or photograph is shown on two pages either. Left out: the bar and footer (the logo and the ghost), the
  // pictures of the app itself (shots/ but not shots/ex-), which illustrate what it does wherever that is said, the
  // print that fills every big Get Ghast button (part of the button, not a work on the page), and the colophon's register.
  it('shows each work or photograph on one page only', () => {
    const norm = (u: string) => u.split(/[?#]/)[0].replace(/-(light|dark)(\.\w+)$/, '$2').replace(/\.(jpe?g|png|mp4)$/, '.webp').replace(/^.*?\/(photos|shots)\//, '/$1/').replace(/^\/shots\/ex-/, '/photos/');
    const where = new Map<string, string[]>();
    for (const f of pages.filter(f => !f.endsWith('404.html'))) {
      const rel = path.relative(pub, f);
      const html = read(f).replace(/<header class="bar">[\s\S]*?<\/header>/, '').replace(/<footer[\s\S]*?<\/footer>/g, '').replace(/<ul class="works">[\s\S]*?<\/ul>/, '').replace(/<video class="soft-ph"[\s\S]*?<\/video>/g, '');
      const urls = new Set([...html.matchAll(/<img\b[^>]*?\ssrc="([^"]+)"/g), ...html.matchAll(/<video\b[^>]*?\sposter="([^"]+)"/g), ...html.matchAll(/<source\b[^>]*?\ssrcset="([^"]+)"/g), ...html.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)].map(m => norm(m[1])).filter(u => u.startsWith('/photos/')));
      for (const u of urls) where.set(u, [...(where.get(u) || []), rel]);
    }
    expect([...where].filter(([, ps]) => ps.length > 1).map(([u, ps]) => `${u}: ${ps.join(', ')}`)).toEqual([]);
  });

  // The same check as site/scripts/overflow.cjs, where a Chromium is to hand (it is skipped where none is).
  const { browser, check } = require(path.join(site, 'scripts', 'overflow.cjs'));
  // The home page says each idea once: one statement from the manifesto (the rest is on /manifesto/), the app shown
  // large, the four jobs with together folded into publishing, the film behind a small card, one last call. That is
  // about 8,860px at 1440, down from 12,853 when the site was measured against its references (docs/GAPS-SITE.md) and
  // 10,934 before this cut. 9,000 is the ceiling: past it, cut, not pad.
  it.skipIf(!browser())('never scrolls sideways, at any width from 320 to 1440, and the home page stays under 9,000px at 1440', async () => {
    const { problems, heights } = await check({ schemes: ['light'] });
    expect(problems).toEqual([]);
    expect(heights[1440]).toBeLessThan(9000);
  }, 300_000);
});
