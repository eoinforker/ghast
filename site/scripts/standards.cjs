// Works out the example project's standards with the app's own rules (ghast/src/core/memory.ts),
// from its blocks and the colours scripts/covers.cjs read from its pictures (the app keeps a
// picture's colours on its block, read by the window the same way). Writes src/standards.json,
// which build.mjs reads for the home page's standards, so building the site needs nothing but Node.
// The site's test works the memory out again and fails if this file is not what the app gives.
//
//   node scripts/standards.cjs          (from site/, after scripts/covers.cjs; needs ghast's esbuild)
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ghast = path.join(__dirname, '..', '..', 'ghast');
const esbuild = require(require.resolve('esbuild', { paths: [ghast, ...module.paths] }));

// memory.ts and what it imports, bundled as CommonJS, so this script uses exactly what the app uses.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghast-standards-'));
const entry = path.join(tmp, 'entry.ts'), out = path.join(tmp, 'memory.cjs');
fs.writeFileSync(entry, `export { buildMemory } from ${JSON.stringify(path.join(ghast, 'src', 'core', 'memory'))};\nexport { displayTitle } from ${JSON.stringify(path.join(ghast, 'src', 'core', 'types'))};\n`);
esbuild.buildSync({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'warning' });
const { standardsOf } = module.exports = { standardsOf: makeStandards(require(out)) };
fs.rmSync(tmp, { recursive: true, force: true });

/** The example project's standards, as the app works them out for an agent (what is shared), with each block's title. */
function makeStandards({ buildMemory, displayTitle }) {
  return (entries, pictures) => {
    const coloured = entries.map(e => {
      const n = (e.imageFile || '').replace(/^demo-/, '').replace(/\.jpg$/, '');
      return pictures[n] ? { ...e, colours: pictures[n] } : e;
    });
    const m = buildMemory({ entries: coloured, scope: 'Glasshouse', audience: 'agent', now: Date.parse('2026-12-08T00:00:00Z') });
    const cite = c => ({ id: c.id, at: c.at, title: c.title, words: c.words });
    return {
      blocks: m.blocks, worded: m.worded,
      principles: m.principles.map(p => ({ text: p.text, basis: p.basis, about: p.about || '', cites: p.cites.map(cite) })),
      decisions: m.decisions.map(d => ({ title: d.title, why: d.why, cite: cite(d.cite) })),
      rejected: m.rejected.map(r => ({ what: r.what, why: r.why, how: r.how, cite: cite(r.cite) })),
      palette: m.palette.map(s => ({ hex: s.hex, cites: s.cites.map(cite) })),
      type: m.type.map(t => ({ name: t.name, liked: t.liked, cites: t.cites.map(cite) })),
      titles: Object.fromEntries(coloured.filter(e => e.project === 'Glasshouse' && e.imageFile).map(e => [e.imageFile.replace(/^demo-/, '').replace(/\.jpg$/, ''), displayTitle(e)])),
    };
  };
}

if (require.main === module) {
  const site = path.join(__dirname, '..');
  const entries = JSON.parse(fs.readFileSync(path.join(site, '..', 'Resources', 'Demo', 'entries.json'), 'utf8'));
  const { pictures } = JSON.parse(fs.readFileSync(path.join(site, 'src', 'covers.json'), 'utf8'));
  const s = standardsOf(entries, pictures);
  const note = 'Written by scripts/standards.cjs from memory.ts, the example project and src/covers.json. Do not edit.';
  fs.writeFileSync(path.join(site, 'src', 'standards.json'), JSON.stringify({ note, ...s }, null, 1) + '\n');
  console.log(`${s.principles.length} principles, ${s.decisions.length} decisions, ${s.rejected.length} dropped, ${s.palette.length} colours, ${s.type.length} faces named`);
}
