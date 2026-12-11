import { build } from 'esbuild';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { forcedThemes } from './scripts/themed-css.mjs';

const out = 'dist';
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });

const common = { bundle: true, sourcemap: true, logLevel: 'info', minify: process.argv.includes('--minify') };
await Promise.all([
  build({ ...common, entryPoints: ['src/main/main.ts'], outfile: `${out}/main.js`, platform: 'node', target: 'node22', format: 'cjs', external: ['electron', 'uiohook-napi'] }),
  build({ ...common, entryPoints: ['src/preload/preload.ts'], outfile: `${out}/preload.js`, platform: 'node', target: 'node22', format: 'cjs', external: ['electron'] }),
  build({ ...common, entryPoints: ['service/src/dev.ts'], outfile: `${out}/service-dev.js`, platform: 'node', target: 'node22', format: 'cjs', external: ['node:sqlite'] }),
  build({ ...common, entryPoints: ['src/mcp/server.ts'], outfile: `${out}/mcp.js`, platform: 'node', target: 'node20', format: 'cjs' }),
  build({ ...common, entryPoints: ['src/renderer/main.tsx'], outfile: `${out}/renderer.js`, platform: 'browser', target: 'chrome130', format: 'iife', loader: { '.css': 'css' }, external: ['fonts/*'], define: { 'process.env.NODE_ENV': '"production"' } }),
]);

fs.copyFileSync('src/renderer/index.html', `${out}/index.html`);

// Ghast for the browser: the same windows with src/web behind them, in dist/web/app, which the service serves at /app.
// The script and the styles are named for their contents, so a browser may keep them for good; the page names them.
// node:crypto is only reached through the rules of sync, which need two hashes worked out at once: src/web/hash.ts does that.
const web = `${out}/web/app`;
const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
fs.rmSync(web, { recursive: true, force: true }); // names change with every build, so old ones would pile up and be deployed
const built = await build({ ...common, entryPoints: { app: 'src/web/main.tsx' }, outdir: web, entryNames: '[name]-[hash]', platform: 'browser', sourcemap: false, target: ['chrome120', 'firefox121', 'safari17'], format: 'iife',
  loader: { '.css': 'css' }, external: ['fonts/*'], alias: { 'node:crypto': './src/web/hash.ts' }, metafile: true, minify: true,
  // A theme picked in the browser holds over the system's, in every rule written for a dark system (scripts/themed-css.mjs).
  plugins: [{ name: 'themes', setup: b => b.onLoad({ filter: /\.css$/ }, a => ({ contents: forcedThemes(fs.readFileSync(a.path, 'utf8')), loader: 'css' })) }],
  define: { 'process.env.NODE_ENV': '"production"', __GHAST_VERSION__: JSON.stringify(version) } });
const made = Object.keys(built.metafile.outputs).map(f => path.basename(f));
const js = made.find(f => /^app-.+\.js$/.test(f)), css = made.find(f => /^app-.+\.css$/.test(f));
fs.writeFileSync(`${web}/index.html`, fs.readFileSync('src/web/index.html', 'utf8').replace('__JS__', js).replace('__CSS__', css));
for (const f of ['manifest.webmanifest', 'sw.js']) fs.copyFileSync(`src/web/${f}`, `${web}/${f}`);
for (const f of fs.readdirSync('assets/web')) fs.copyFileSync(`assets/web/${f}`, `${web}/${f}`);
// The sign-in page shows one real block from the example project: its picture, and its why (src/web/gate.tsx).
fs.copyFileSync('../Resources/Demo/images/mondrian-lozenge.jpg', `${web}/example.jpg`);
// Glasshouse, the example a new person can open in the browser: its blocks, and small copies of its pictures
// (Resources/Demo/web, 560 pixels on the long side), which the page asks for from /app/example/.
fs.mkdirSync(`${web}/example`, { recursive: true });
const small = new Set(fs.readdirSync('../Resources/Demo/web'));
for (const f of small) fs.copyFileSync(`../Resources/Demo/web/${f}`, `${web}/example/${f}`);
// Contemporary motion, photography, and modernist prints served same-origin at /app/example/
// for the Welcome Gate (src/web/gate.tsx) and Curated Staff Gardens (service/src/discover.ts).
for (const f of [
  'aubin-bastard.webp', 'behrens-chair.webp', 'bodoni-manuale.webp', 'byrne-euclid.webp', 'caslon-specimen.webp',
  'dow-lily.webp', 'dow-sky-1.webp',
  'dresser-bottle.webp', 'dresser-horn-jug.webp', 'dresser-jug.webp', 'dresser-panel.webp', 'dresser-pitcher.webp', 'dresser-toast-rack.webp',
  'forker-blossom.webp', 'forker-bookshop-door.webp', 'forker-bookshop-window.webp',
  'forker-cafe-window.webp', 'forker-calligraphy.webp', 'forker-coffee.webp',
  'forker-courtyard.webp', 'forker-crescent.webp',
  'forker-daisies.mp4', 'forker-daisies.webp',
  'forker-dawn.mp4', 'forker-dawn.webp',
  'forker-fisher.webp', 'forker-flock.webp', 'forker-fog-lamps.webp', 'forker-fog-walker.webp',
  'forker-grass.mp4', 'forker-grass.webp',
  'forker-gulls.mp4', 'forker-gulls.webp',
  'forker-leaves.webp', 'forker-pond.webp', 'forker-puddle.webp', 'forker-rain-crowd.webp',
  'forker-skyline.webp', 'forker-summit.webp',
  'forker-sunset.mp4', 'forker-sunset.webp',
  'hiroshige-mist.webp', 'hiroshige-snow.webp', 'hokusai-cranes.webp',
  'kilian-alphabet.webp', 'lissitzky-wedge.webp', 'mackintosh-armchair.webp',
  'malevich-suprematism.webp', 'mondrian-gray-red.webp', 'ohr-vase.webp', 'taihu.webp', 'ww-swatches.webp',
]) {
  fs.copyFileSync(`../site/public/photos/${f}`, `${web}/example/${f}`);
}
const glasshouse = JSON.parse(fs.readFileSync('../Resources/Demo/entries.json', 'utf8')).filter(e => e.project === 'Glasshouse')
  .filter(e => !e.imageFile || small.has(e.imageFile.replace(/^demo-/, '').replace(/\.\w+$/, '.webp'))).map(({ mediaFile, ...e }) => e);
fs.writeFileSync(`${web}/example/glasshouse.json`, JSON.stringify(glasshouse));
fs.mkdirSync(`${web}/fonts`, { recursive: true });
// Type: Geist and Geist Mono for the interface and machine data (from npm), Bricolage Grotesque for what Ghast says
// large, Source Serif 4 for statements and, in italic, a person's own words (kept in assets/fonts with their licences).
// All SIL OFL; each licence travels beside its fonts.
const fonts = {
  'sans-400.woff2': '@fontsource/geist-sans/files/geist-sans-latin-400-normal.woff2',
  'sans-500.woff2': '@fontsource/geist-sans/files/geist-sans-latin-500-normal.woff2',
  'sans-600.woff2': '@fontsource/geist-sans/files/geist-sans-latin-600-normal.woff2',
  'mono-400.woff2': '@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2',
  'mono-500.woff2': '@fontsource/geist-mono/files/geist-mono-latin-500-normal.woff2',
  'Geist-OFL.txt': '@fontsource/geist-sans/LICENSE',
};
for (const f of fs.readdirSync('assets/fonts')) for (const dir of [out, web]) fs.copyFileSync(path.join('assets/fonts', f), path.join(dir, 'fonts', f));
for (const [to, from] of Object.entries(fonts)) for (const dir of [out, web]) fs.copyFileSync(path.join('node_modules', from), path.join(dir, 'fonts', to));
