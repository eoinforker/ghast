// Writes a large archive to try Ghast against: thousands of entries over a
// couple of years, in a few projects and rooms. The pictures are the
// shipped examples', so nothing is copied.
//   node scripts/big.cjs <data-dir> [count]      then: GHAST_HOME=<data-dir> npm start
const fs = require('node:fs'), path = require('node:path');

function makeBig(dataDir, count = 5000) {
  const root = path.join(dataDir, 'Archive');
  fs.mkdirSync(path.join(root, 'images'), { recursive: true });
  const pics = fs.readdirSync(path.join(__dirname, '..', '..', 'Resources', 'Demo', 'images')).filter(f => /\.(jpe?g|png)$/i.test(f));
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; // the same archive every time
  const pick = list => list[Math.floor(rnd() * list.length)];
  const projects = ['Atlas', 'Harbour', 'Lantern', 'Meridian'];
  const nouns = ['card', 'header', 'nav', 'pricing table', 'empty state', 'onboarding', 'sidebar', 'toast', 'modal', 'chart'];
  const moves = ['Tightened the', 'Tried a louder', 'Went back to the older', 'Split the', 'Dropped the', 'Reworked the'];
  const whys = ['Because it read at a glance.', 'The first version buried the point.', 'It was competing with the title.', 'Fewer things to compare.', ''];
  const tabs = ['Research', 'Explorations', 'Components', 'Final'];
  const entries = [], end = Date.UTC(2026, 10, 30), span = 700 * 86400e3;
  for (let i = 0; i < count; i++) {
    const r = rnd(), at = new Date(end - span + (i / count) * span + rnd() * 3600e3 * 5);
    const kind = r < 0.62 ? 'capture' : r < 0.74 ? 'note' : r < 0.8 ? 'decision' : r < 0.86 ? 'link' : r < 0.95 ? 'snapshot' : 'iteration';
    const auto = kind === 'snapshot' || kind === 'iteration', noun = pick(nouns);
    const e = { id: `BIG-${String(i).padStart(5, '0')}`, kind, project: projects[Math.floor((i / count) * 3.999 + rnd() * 0.6) % 4], createdAt: at.toISOString().replace(/\.\d{3}Z$/, 'Z'),
      title: auto ? '' : `${pick(moves)} ${noun} ${i}`, body: kind === 'note' || kind === 'decision' ? `${pick(moves)} ${noun}, and why it matters for the rest of the page.` : '', rationale: auto ? '' : pick(whys), alternatives: '', link: kind === 'link' ? `https://example.com/${noun.replace(/ /g, '-')}/${i}` : '', tags: [], tab: pick(tabs) };
    if (kind === 'capture' || kind === 'snapshot') { e.imageFile = 'demo-' + pick(pics); e.width = 1600; e.height = pick([900, 1000, 1200, 2000]); }
    if (kind === 'iteration') { e.prompt = `${pick(moves)} ${noun}`; e.diffStat = `${1 + Math.floor(rnd() * 9)} files`; }
    if (auto) e.origin = kind === 'snapshot' ? 'auto' : 'git';
    if (rnd() < 0.03) e.pivot = true; if (rnd() < 0.04) e.favorite = true;
    entries.push(e);
  }
  const kept = entries.filter(e => e.origin !== 'auto' && e.origin !== 'git');
  const rooms = [['References', 600], ['Brand guidelines', 40], ['Agent context', 12]].map(([title, n], i) => ({ id: 'room' + i, title, note: '', ids: kept.filter((_, k) => k % Math.floor(kept.length / n) === i).slice(0, n).map(e => e.id) }));
  const write = (name, value) => fs.writeFileSync(path.join(root, name), JSON.stringify(value));
  write('entries.json', entries);
  write('projects.json', projects.map(name => ({ name })));
  write('themes.json', { '@rooms': { groups: rooms, touched: true } });
  write('settings.json', { onboarded: true, examples: false, currentProject: 'Atlas', mode: 'off' });
  return { root, entries, rooms, projects };
}
module.exports = { makeBig };
if (require.main === module) {
  if (!process.argv[2]) { console.error('Usage: node scripts/big.cjs <data-dir> [count]'); process.exit(1); }
  const made = makeBig(process.argv[2], Number(process.argv[3]) || 5000);
  console.log(`${made.entries.length} entries in ${made.root}`);
}
