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
    expect(pages.map(f => path.relative(pub, f)).sort()).toEqual(['404.html', 'changelog/index.html', 'colophon/index.html', 'compare/are-na/index.html', 'compare/figma/index.html', 'compare/index.html', 'compare/sublime/index.html', 'download/index.html', 'index.html', 'manifesto/index.html', 'pricing/index.html', 'privacy/index.html', 'terms/index.html']);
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
    expect(home).toMatch(/not released yet/);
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
      // One shadow, --float, and only for the one thing that floats over the page: the island.
      if (/box-shadow:\s*(?!none)/.test(body)) { shadows++; expect(sel, 'a shadow on something that does not float').toBe('.isle'); expect(body).toMatch(/box-shadow:\s*var\(--float\)/); }
      // Green fills only the Get Ghast pill, the agents' band, a decision card, a selection and a typing caret.
      if (/background(-color)?:\s*(var\(--(go|go-hover|garden)\)|#3ddba4|#0c7a57)/.test(body)) expect(sel, 'filled with green').toMatch(/^(\.pill\.go(:hover)?|\.foot \.pill\.go|\.notice \.pill\.go|\.band|\.dec|::selection|\.motion \.field \[data-type\]::after|\.motion \.isle \.why\.typing::after)$/);
    }
    expect(shadows).toBe(1);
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
    expect(read(path.join(pub, 'index.html'))).toMatch(/<h1 id="hero-h">Keep why you designed it that way\.<span class="perch"><svg class="sketch"/);
    for (const f of pages) {
      const html = read(f), name = path.relative(pub, f);
      expect(html, name).not.toMatch(/<use |<symbol /);
      // The generated cadence.
      expect(html, name).not.toMatch(/ready when you are|\b\w+, kept\.|good morning\./i);
    }
    expect(fs.existsSync(path.join(site, 'src', 'sprite.svg'))).toBe(false);
  });

  it('draws its covers exactly as the app does: one flat colour from the example project’s own pictures, words in the ink cover.ts chose', async () => {
    const { coverOf, mergePalettes, THEMES } = await import('../src/core/cover');
    const made = JSON.parse(fs.readFileSync(path.join(site, 'src', 'covers.json'), 'utf8'));
    // A project's cover comes from its latest four pictures, as useCover reads them.
    const entries = JSON.parse(fs.readFileSync(path.join(site, '..', 'Resources', 'Demo', 'entries.json'), 'utf8'))
      .filter((e: { project: string; imageFile?: string }) => e.project === 'Umbrella' && (e.imageFile || '').startsWith('demo-'))
      .sort((a: { createdAt: string }, b: { createdAt: string }) => b.createdAt.localeCompare(a.createdAt));
    expect(made.latest).toEqual(entries.slice(0, 4).map((e: { imageFile: string }) => e.imageFile.slice(5, -4)));
    const colours = mergePalettes(made.latest.map((n: string) => made.pictures[n]));
    for (const key of ['umbrella', 'umbrella-band']) {
      const c = coverOf({ seed: 'Umbrella', colours });
      expect(made.covers[key].css, `${key} is one flat colour`).toMatch(/^#[0-9a-f]{6}$/);
      expect(c.from).toBe('pictures');
      expect(made.covers[key].css, key).toBe(c.css); expect(made.covers[key].ink, key).toBe(c.ink);
    }
    for (const t of THEMES) {
      expect(made.covers[t.id].css, t.id).toBe(coverOf({ seed: 'Ghast', theme: t.id }).css);
      expect(made.covers[t.id].ink, t.id).toBe(coverOf({ seed: 'Ghast', theme: t.id }).ink);
    }
    const home = read(path.join(pub, 'index.html'));
    // Umbrella's cover on the home page is the one the app draws, with its own pictures laid on it.
    const own = new RegExp(`<span class="cover" style="--cover: ${made.covers.umbrella.css}; --cover-ink: ${made.covers.umbrella.ink};">((?:<img [^>]+>){4})</span><span class="coll-name"><b>Umbrella</b>`);
    const m = home.match(own);
    expect(m, 'Umbrella’s cover').toBeTruthy();
    expect([...m![1].matchAll(/ex-([\w-]+)\.webp/g)].map(x => x[1])).toEqual(made.latest);
  });

  it('says both halves, and the four jobs in order: keep the why, and it builds your own standards; consistent, documented, published, read by agents', () => {
    const home = read(path.join(pub, 'index.html'));
    // The hero line stays, and the line under it carries the outcome.
    expect(home).toMatch(/<h1 id="hero-h">Keep why you designed it that way\.[\s\S]*?<\/h1>\s*<div class="object">[\s\S]*?<\/div>\s*<p class="two">Your reasons add up to your own standards\.<\/p>\s*<p class="lede">/);
    // The features are the four jobs, in this order.
    const at = (id: string) => home.indexOf(`id="${id}-h"`);
    const order = ['standards', 'capture', 'share', 'agents'].map(at);
    for (const i of order) expect(i).toBeGreaterThan(0);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // Every page's description says both halves.
    for (const f of ['index.html', 'manifesto/index.html']) {
      const d = read(path.join(pub, f)).match(/<meta name="description" content="([^"]+)">/)![1];
      expect(d, f).toMatch(/\bwhy\b/i); expect(d, f).toMatch(/standards/i);
    }
  });

  it('shows the example project’s standards exactly as the app works them out, each line citing where it came from', async () => {
    const { buildMemory } = await import('../src/core/memory');
    const made = JSON.parse(fs.readFileSync(path.join(site, 'src', 'standards.json'), 'utf8'));
    const { pictures } = JSON.parse(fs.readFileSync(path.join(site, 'src', 'covers.json'), 'utf8'));
    // As the app does: a picture's colours are kept on its block (here, the ones covers.cjs read the app's way).
    const entries = JSON.parse(fs.readFileSync(path.join(site, '..', 'Resources', 'Demo', 'entries.json'), 'utf8')).map((e: any) => {
      const n = (e.imageFile || '').replace(/^demo-/, '').replace(/\.jpg$/, '');
      return pictures[n] ? { ...e, colours: pictures[n] } : e;
    });
    const m = buildMemory({ entries, scope: 'Umbrella', audience: 'agent', now: Date.parse('2026-12-08T00:00:00Z') });
    expect(made.principles.map((p: any) => p.text)).toEqual(m.principles.map(p => p.text));
    expect(made.principles.map((p: any) => p.cites.map((c: any) => c.id))).toEqual(m.principles.map(p => p.cites.map(c => c.id)));
    expect(made.decisions.map((d: any) => [d.title, d.why])).toEqual(m.decisions.map(d => [d.title, d.why]));
    expect(made.rejected.map((r: any) => [r.what, r.why])).toEqual(m.rejected.map(r => [r.what, r.why]));
    expect(made.palette.map((s: any) => s.hex)).toEqual(m.palette.map(s => s.hex));
    expect(made.type.map((t: any) => t.name)).toEqual(m.type.map(t => t.name));
    // The example is rich enough to show what Ghast is for: principles, decisions, dead ends, a palette and type in use.
    expect([made.principles.length, made.decisions.length, made.rejected.length, made.palette.length, made.type.length]).toEqual([7, 5, 4, 6, 3]);
    for (const p of made.principles) expect(p.cites.length, p.text).toBeGreaterThanOrEqual(2);
    // On the page: every principle with the blocks it was said in, every decision and every dead end, every colour.
    const home = read(path.join(pub, 'index.html'));
    const std = home.match(/<figure class="std"[\s\S]*?<\/figure>/)![0];
    const unesc = (t: string) => t.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
    const said = [...std.matchAll(/<p class="std-say">([^<]+)<\/p><span class="cites">Said in (\d+) reasons: ([^<]+)<\/span>/g)];
    expect(said.map(x => unesc(x[1]))).toEqual(m.principles.map(p => p.text));
    said.forEach((x, i) => { expect(+x[2]).toBe(m.principles[i].cites.length); for (const c of m.principles[i].cites.slice(0, 2)) expect(unesc(x[3])).toContain(c.title); });
    for (const d of m.decisions) expect(unesc(std)).toContain(d.why);
    for (const r of m.rejected) expect(unesc(std)).toContain(r.why);
    expect([...std.matchAll(/style="--sw: (#[0-9a-f]{6});"/g)].map(x => x[1])).toEqual(m.palette.map(s => s.hex));
    expect([...std.matchAll(/<p class="std-t"><b>([^<]+)<\/b> <span class="cites">Specimen/g)].map(x => x[1])).toEqual(m.type.map(t => t.name));
    // The Standards page is built: the line under the example names it as the app's, with what it does, and promises nothing more.
    const end = home.match(/<section class="feat f-standards"[\s\S]*?<div class="feat-end">\s*<p>([^<]+)<\/p>/)![1];
    expect(end).toMatch(/^In the app this is the Standards page, for a project or all your work:/);
    expect(end).toMatch(/publish it as a room/); expect(end).toMatch(/Markdown/);
    expect(end).not.toMatch(/next thing|coming|soon|being built/i);
  });

  it('is social the communal way: what is built is shown as built, what is coming is marked coming, and nobody is counted', () => {
    const home = read(path.join(pub, 'index.html'));
    const sec = home.match(/<section class="feat f-together"[\s\S]*?<\/section>/)![0];
    const now = sec.match(/<div class="tg-col"[\s\S]*?<\/dl>/)![0], later = sec.match(/<div class="tg-col later"[\s\S]*?<\/dl>/)![0];
    expect(now).toMatch(/<h3 id="tg-now">Now<\/h3>/);
    expect([...now.matchAll(/<dt>([^<]+)<\/dt>/g)].map(x => x[1])).toEqual(['Teams', 'Rooms']);
    expect(later).toMatch(/<h3 id="tg-later">Coming, not built yet<\/h3>/);
    // Following and building on work are never shown as if they were there.
    expect(now).not.toMatch(/follow|credit|comment|critique|conversation/i);
    expect(later).toMatch(/Following/); expect(later).toMatch(/credit/);
    // No feed, no likes, no counts of people, anywhere on the site.
    for (const f of pages) expect(read(f), path.relative(pub, f)).not.toMatch(/\b\d[\d,]*\+?\s+(people|designers|followers|members|users|creators|teams)\b/i);
    expect(sec).toMatch(/no feed, no likes, no follower count and no score/);
  });

  it('speaks to designers, and says only once, near the end, that it works for anyone who makes things', () => {
    const home = read(path.join(pub, 'index.html')).replace(/<[^>]+>/g, ' ');
    expect(home.match(/illustrat/gi)).toHaveLength(1);
    const close = read(path.join(pub, 'index.html')).match(/<section class="close"[\s\S]*?<\/section>/)![0];
    expect(close).toMatch(/illustration, video, writing, study/);
  });

  it('shows the app itself: every picture of it is a capture that is there, in both themes, and the film has a still to stand in for it', () => {
    const home = read(path.join(pub, 'index.html'));
    const shots = [...home.matchAll(/"(\/shots\/[^"]+)"/g)].map(m => m[1]);
    expect(shots.length).toBeGreaterThan(15);
    for (const f of pages) for (const m of read(f).matchAll(/src="\/shots\/([\w-]+)-light\.webp"/g)) expect(read(f), m[1]).toContain(`srcset="/shots/${m[1]}-dark.webp"`);
    const films = [...home.matchAll(/<video[^>]*>/g)].map(m => m[0]);
    expect(films).toHaveLength(2);
    for (const v of films) {
      // Without the script it is a still with the browser's controls; it never starts by itself, so nothing moves for someone who asked for less.
      expect(v).toMatch(/poster="\/film\/capture-(light|dark)\.webp"/);
      expect(v).toMatch(/\bmuted\b/); expect(v).toMatch(/\bcontrols\b/); expect(v).toMatch(/preload="none"/); expect(v).toMatch(/aria-label="/);
      expect(v).not.toMatch(/autoplay/);
    }
    expect(read(path.join(pub, 'assets', 'site.js'))).toMatch(/want = !still/);
    for (const scheme of ['light', 'dark']) expect(fs.statSync(path.join(pub, 'film', `capture-${scheme}.mp4`)).size).toBeLessThan(1_200_000);
    // The photographs are credited, on the colophon and beside the files.
    const credits = read(path.join(pub, 'photos', 'CREDITS.md')), colophon = read(path.join(pub, 'colophon', 'index.html'));
    for (const f of pages) for (const m of read(f).matchAll(/src="\/photos\/([\w-]+\.\w+)"/g)) {
      expect(credits, m[1]).toContain('`' + m[1] + '`');
      expect(colophon, m[1]).toMatch(/metmuseum\.org/);
    }
  });

  it('prints no address that is somebody’s own, and takes the service’s from the build', () => {
    const mine = walk(site).filter(f => !f.includes('node_modules') && /\.(html|mjs|cjs|js|css|md|py|jsonc|txt)$/.test(f) && !/OFL\.txt$/.test(f));
    for (const f of mine) expect(read(f), path.relative(site, f)).not.toMatch(/workers\.dev|pages\.dev/);
    // As committed, no service is configured: a placeholder address in the demo, and no Explore link to nowhere.
    const home = read(path.join(pub, 'index.html'));
    expect(home).toContain('ghast.example/mira/brand-guidelines');
    expect(home).not.toMatch(/>Explore<\/a>/);
    // Built with a service and a release, both are used.
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-site-'));
    execFileSync(process.execPath, [path.join(site, 'build.mjs')], { env: { ...process.env, OUT: out, SERVICE_URL: 'https://rooms.example.org/', RELEASED: '1' }, stdio: 'ignore' });
    const built = read(path.join(out, 'index.html')), get = read(path.join(out, 'download', 'index.html'));
    expect(built).toContain('<a href="https://rooms.example.org/">Explore</a>');
    expect(built).toContain('rooms.example.org/mira/brand-guidelines');
    expect(built).not.toContain('ghast.example');
    expect(built).toMatch(/<html lang="en" data-released>/);
    expect(built).not.toMatch(/not released/);
    expect(get).toMatch(/data-unreleased hidden/);
    expect([...get.matchAll(/<a class="pill big" href="https:\/\/github\.com\/[^"]+\/releases" data-asset=/g)]).toHaveLength(5);
    // And building elsewhere left the deployed pages as they were.
    expect(read(path.join(pub, 'index.html'))).toBe(home);
  });

  it('sets what Ghast says in Bricolage Grotesque and what it argues in Instrument Serif, keeps that serif’s italic for a person’s own words, and ships both faces with their licences', () => {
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
    // Headlines are the headline face; statements are the serif, upright.
    expect(css).toMatch(/--say: "Bricolage Grotesque"/);
    expect(css).toMatch(/--argue: "Instrument Serif"/);
    expect(css).toMatch(/\.hero h1, \.page-hero h1[^{]*\{ font-family: var\(--say\)/);
    expect(css).toMatch(/\.mani \.say \{[^}]*var\(--argue\)/);
    // Each face is served from the site, with its licence beside it, and nothing is left from the faces before.
    const fonts = path.join(pub, 'fonts');
    for (const m of css.matchAll(/url\("\/fonts\/([\w-]+\.woff2)"\)/g)) expect(fs.existsSync(path.join(fonts, m[1])), m[1]).toBe(true);
    for (const face of ['bricolage-grotesque', 'instrument-serif', 'instrument-serif-italic']) expect(css).toContain(`/fonts/${face}.woff2`);
    for (const [file, name] of [['BricolageGrotesque-OFL.txt', 'Bricolage Grotesque'], ['InstrumentSerif-OFL.txt', 'Instrument Serif'], ['Geist-OFL.txt', 'Geist']]) {
      const ofl = read(path.join(fonts, file));
      expect(ofl, file).toContain('SIL Open Font License, Version 1.1');
      expect(ofl, file).toContain(name);
    }
    // Newsreader stays in public/fonts only because the service's public pages (ghast/service) bundle it from here; the site never asks for it.
    expect(css).not.toMatch(/newsreader/i);
    for (const f of pages) expect(read(f), path.relative(pub, f)).not.toMatch(/newsreader[\w-]*\.woff2/i);
    // The colophon and the footer say which faces and why.
    const colophon = read(path.join(pub, 'colophon', 'index.html'));
    expect(colophon).toMatch(/<h2 id="type">Type<\/h2>[\s\S]*Bricolage Grotesque[\s\S]*says things[\s\S]*Instrument Serif[\s\S]*argues/);
    for (const f of pages) expect(read(f), path.relative(pub, f)).toMatch(/<p class="foot-set">Set in Bricolage Grotesque, for what Ghast says, and Instrument Serif, for what it argues and for the words you write\. <a href="\/colophon\/#type">/);
  });

  it('draws the example project from the archive Ghast ships with, in the designer’s own words', () => {
    const home = read(path.join(pub, 'index.html'));
    const entries = JSON.parse(fs.readFileSync(path.join(site, '..', 'Resources', 'Demo', 'entries.json'), 'utf8')).filter((e: { project: string }) => e.project === 'Umbrella');
    const unesc = (t: string) => t.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
    const whys = [...home.matchAll(/<i class="why">([^<]*)<\/i>/g)].map(m => unesc(m[1]));
    expect(whys.length).toBeGreaterThan(6);
    // Every line in the italic is one a person wrote: a reason, or a decision's own words. Nothing is made up.
    const written = new Set(entries.flatMap((e: { kind: string; rationale: string; body: string }) => [e.rationale, e.kind === 'decision' ? e.body : '']).filter(Boolean));
    for (const w of whys) expect(written.has(w), w).toBe(true);
    // Each call shown on a block is the one the designer made.
    const VERDICT: Record<string, string> = { keep: 'Kept', notQuite: 'Not quite', deadEnd: 'Dead end' };
    for (const m of home.matchAll(/<figure class="blk"><img src="\/shots\/ex-([\w-]+)\.webp"[^>]*>(?:<span class="tag[^"]*">([^<]+)<\/span>)?/g)) {
      expect(fs.existsSync(path.join(pub, 'shots', `ex-${m[1]}.webp`)), m[1]).toBe(true);
      const e = entries.find((x: { imageFile?: string }) => x.imageFile === `demo-${m[1]}.jpg`);
      expect(e, m[1]).toBeTruthy();
      if (m[2]) expect(m[2]).toBe(VERDICT[e.verdict]);
    }
  });

  it('keeps every line still for people who ask for less, and the page reads without the script', () => {
    const css = read(path.join(pub, 'assets', 'site.css')).replace(/\/\*[\s\S]*?\*\//g, ''), js = read(path.join(pub, 'assets', 'site.js'));
    // The one fade is only switched on under html.motion, which the script sets only when motion is not reduced.
    expect(js).toMatch(/classList\.toggle\('motion', !still\)/);
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/opacity:\s*\.\d|transition:|animation:/.test(rule[2]) && !/prefers-reduced-motion|^\s*\*/.test(rule[1])) expect(rule[1].trim(), 'moves without .motion').toMatch(/^\.motion\b/);
    }
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important/);
    // What is tied to the scroll (the stone rising, the manifesto filling word by word) is CSS,
    // only where the browser can tie it, and only under html.motion.
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/animation-timeline|view-timeline/.test(rule[2])) expect(rule[1].trim()).toMatch(/^\.motion\b/);
    expect(css).toMatch(/@supports \(animation-timeline: view\(\)\)/);
    // Swapping a picture uses a view transition only when nobody asked for less.
    expect(js).toMatch(/startViewTransition && !still/);
    // Typing is skipped for people who ask for less: the words are simply there.
    expect(js).toMatch(/if \(still\) \{ el\.textContent = words;/);
    // Without the script, every moving part is readable content: the island's why and the search's
    // find are in the page, every part and step is written out, and the blank waits for the script.
    const home = read(path.join(pub, 'index.html'));
    expect(home).toMatch(/<figure class="isle"[^>]*>[\s\S]*?<i class="why" data-typed>This is the number that picked our audience\.<\/i>/);
    expect(home).toMatch(/<span data-type="([^"]+)">\1<\/span>/);
    expect(home).toMatch(/<div class="find-hit" data-hit>/);
    expect(home).toMatch(/<li class="blank" hidden data-blank>/);
    for (const m of home.matchAll(/<button type="button" (?:aria-expanded|aria-current|data-)[^>]*><b>[^<]+<\/b><span>([^<]*)<\/span><\/button>/g)) expect(m[1].length).toBeGreaterThan(20);
    expect([...home.matchAll(/data-shot="([\w-]+)"/g)].length).toBeGreaterThanOrEqual(4);
    for (const m of home.matchAll(/data-shot="([\w-]+)"/g)) for (const t of ['light', 'dark']) expect(fs.existsSync(path.join(pub, 'shots', `${m[1]}-${t}.webp`)), m[1]).toBe(true);
    // Rules that hide part of a feature until the script shows it only apply when the script is there.
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/display:\s*none/.test(rule[2]) && /\.acc-list|\.step-list|\.theme\b/.test(rule[1])) expect(rule[1].trim()).toMatch(/^\.(js|theme)\b/);
    // The theme: System, Light or Dark from the footer, remembered, and set before the page is drawn.
    for (const f of pages) expect(read(f), path.relative(pub, f)).toMatch(/<select data-theme-pick aria-label="Theme"><option value="system">System<\/option><option value="light">Light<\/option><option value="dark">Dark<\/option><\/select>/);
    expect(home).toMatch(/<script>\(function\(r\)\{r\.classList\.add\('js'\);try\{var t=localStorage\.getItem\('ghast-theme'\)/);
    expect(css).toMatch(/:root\[data-theme="dark"\] \{/);
    expect(css).toMatch(/@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\) \{/);
  });

  it('asks for the download three times on the home page, and once at the end of every other page: no pill after every section', () => {
    const home = read(path.join(pub, 'index.html'));
    // The bar's pill, the agents' band and the one big soft button at the end. Nothing between.
    const asks = [...home.matchAll(/<a class="(pill[^"]*|soft)" href="\/download\/"/g)].map(m => m[1]);
    expect(asks).toEqual(['pill go', 'pill', 'soft']);
    expect(home).toMatch(/<section class="f-agents"[\s\S]*<a class="pill" href="\/download\/">Get Ghast<\/a>[\s\S]*<\/section>/);
    for (const f of pages.filter(f => /compare|pricing/.test(f))) {
      const body = read(f).replace(/<header class="bar">[\s\S]*?<\/header>/, '');
      expect([...body.matchAll(/<a class="pill[^"]*" href="\/download\/"/g)], path.relative(pub, f)).toHaveLength(0);
      expect(body, path.relative(pub, f)).not.toMatch(/class="(tiles|plans|plan)"/);
    }
    // One headline in the hero; the outcome is the small line under the stone, not a second headline.
    expect(home).not.toMatch(/<h1[\s\S]*<h1/);
  });

  it('draws one footer with no panel, and one bar with plain words and one pill', () => {
    const css = read(path.join(pub, 'assets', 'site.css'));
    for (const f of pages) { const h = read(f); expect(h, path.relative(pub, f)).not.toMatch(/foot-panel|foot-giant/); expect([...(h.match(/<header class="bar">[\s\S]*?<\/header>/)?.[0] ?? '').matchAll(/class="pill/g)], path.relative(pub, f)).toHaveLength(1); }
    expect(css).not.toMatch(/\.foot-panel|\.foot-main[^{]*\{[^}]*background/);
  });

  // The same check as site/scripts/overflow.cjs, where a Chromium is to hand (it is skipped where none is).
  const { browser, check } = require(path.join(site, 'scripts', 'overflow.cjs'));
  // The home page says each idea once: three statements in the manifesto (the rest is on /manifesto/), one
  // headline, no pill after every section, then the four jobs, how people share, the film and one last call.
  // That is about 10,700px at 1440, down from 15,860 in December 2026. 11,000 is the ceiling: past it, cut, not pad.
  it.skipIf(!browser())('never scrolls sideways, at any width from 320 to 1440, and the home page stays under 11,000px at 1440', async () => {
    const { problems, heights } = await check({ schemes: ['light'] });
    expect(problems).toEqual([]);
    expect(heights[1440]).toBeLessThan(11000);
  }, 300_000);
});
