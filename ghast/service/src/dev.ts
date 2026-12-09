// Runs the service on this computer: node dist/service-dev.js [port] [data folder]
// Settings come from the environment, as on Workers: ADMIN_SECRET, PUBLIC_URL,
// SITE_URL, RESEND_API_KEY and MAIL_FROM, REQUIRE_VERIFIED_EMAIL, MAX_* (MAX_ARCHIVE_BYTES is the private archive's). See the README.
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';
import { createApp } from './app';
import { localEnv, readAssets, readMigrations, readWebApp } from './local';
import { migrate } from './migrate';
import { newKey } from '../../src/core/attest';

const port = Number(process.argv[2] || process.env.PORT || 8787);
const data = path.resolve(process.argv[3] || process.env.GHAST_SERVICE_DATA || '.ghast-service');
fs.mkdirSync(data, { recursive: true });
// The data folder may hold a database from an earlier version, so it is migrated rather than made from schema.sql.
const migrations = readMigrations(process.env.GHAST_MIGRATIONS || path.join(__dirname, '..', 'service', 'migrations'));
const e = process.env;
const env = { ...localEnv('', data), ATTEST_KEY: e.ATTEST_KEY, ADMIN_SECRET: e.ADMIN_SECRET, PUBLIC_URL: e.PUBLIC_URL, SITE_URL: e.SITE_URL, RESEND_API_KEY: e.RESEND_API_KEY, MAIL_FROM: e.MAIL_FROM,
  REQUIRE_VERIFIED_EMAIL: e.REQUIRE_VERIFIED_EMAIL, MAX_ACCOUNT_BYTES: e.MAX_ACCOUNT_BYTES, MAX_ROOM_BYTES: e.MAX_ROOM_BYTES, MAX_ROOMS: e.MAX_ROOMS, MAX_ARCHIVE_BYTES: e.MAX_ARCHIVE_BYTES };

migrate(env.DB, migrations).then(async applied => {
  if (applied.length) console.log(`Applied ${applied.join(', ')}`);
  // The website's fonts and icon, when this runs from the repository (or GHAST_SITE says where site/public is).
  // Ghast for the browser, at /app, when it has been built beside this file (dist/web).
  // The process record needs a key. Without ATTEST_KEY this server makes a development key once and keeps it in the
  // data folder, so its marks stay checkable from one run to the next; its key's document says it is one.
  const keyFile = path.join(data, 'attest-key.txt');
  const devKey = e.ATTEST_KEY ? undefined : fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8').trim() : await newKey().then(k => { fs.writeFileSync(keyFile, k + '\n', { mode: 0o600 }); return k; });
  // Under test, Are.na can be a local stand-in (test/e2e-arena.cjs): GHAST_ARENA_API is its address, and the
  // pass-through's requests to Are.na's API and picture host go there instead. Nothing else is changed.
  const stand = e.GHAST_ARENA_API?.replace(/\/+$/, '');
  const viaStandIn: typeof fetch | undefined = stand ? (input, init) => fetch(String(input instanceof Request ? input.url : input).replace(/^https:\/\/api\.are\.na\//, `${stand}/`).replace(/^https:\/\/images\.are\.na\//, `${stand}/img/`), init) : undefined;
  const app = createApp(env, { devKey, fetch: viaStandIn, assets: readAssets(process.env.GHAST_SITE || path.join(__dirname, '..', '..', 'site', 'public')), webApp: readWebApp(process.env.GHAST_WEB || path.join(__dirname, 'web')) });
  http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const r = await app(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers as any, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(port, () => console.log(`Ghast service on http://localhost:${port} (data in ${data})`));
}).catch(err => { console.error(err); process.exit(1); });
