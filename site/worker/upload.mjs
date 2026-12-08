// Writes every file in site/public to the site's KV namespace, keyed by its path, for the Worker in src/index.js.
//   node site/worker/upload.mjs   (needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID)
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const here = path.dirname(new URL(import.meta.url).pathname), root = path.join(here, '../public');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const items = walk(root).map(f => ({ key: '/' + path.relative(root, f).split(path.sep).join('/'), value: fs.readFileSync(f).toString('base64'), base64: true }));
const tmp = path.join(here, '.bulk.json'); fs.writeFileSync(tmp, JSON.stringify(items));
const id = /id = "([0-9a-f]+)"/.exec(fs.readFileSync(path.join(here, 'wrangler.toml'), 'utf8'))[1];
execFileSync('npx', ['--yes', 'wrangler@4', 'kv', 'bulk', 'put', tmp, '--namespace-id', id, '--remote'], { stdio: 'inherit', cwd: here });
fs.unlinkSync(tmp); console.log(`${items.length} files written`);
