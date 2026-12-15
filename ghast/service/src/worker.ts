// Cloudflare Workers entry. DB is a D1 database. FILES holds the pictures:
// an R2 bucket where the account has R2, otherwise a Workers KV namespace
// (public pictures are capped at 10 MB, and the private archive's files are
// kept in 8 MB parts, both well inside KV's 25 MB a value). See wrangler.toml.
import { Asset, Bucket, Env, createApp } from './app';
import { Migration, migrate } from './migrate';
import m0001 from '../migrations/0001_init.sql';
import m0002 from '../migrations/0002_hardening.sql';
import m0003 from '../migrations/0003_gone.sql';
import m0004 from '../migrations/0004_sync.sql';
import m0005 from '../migrations/0005_profiles.sql';
import m0006 from '../migrations/0006_memory.sql';
import m0007 from '../migrations/0007_process.sql';
import m0008 from '../migrations/0008_teams.sql';
import m0009 from '../migrations/0009_standards.sql';
import m0010 from '../migrations/0010_board.sql';
import m0011 from '../migrations/0011_critique.sql';
// The website's own fonts, icon and preview card (site/public), bundled as bytes so the public pages can use them
// from this address: their Content-Security-Policy allows nothing from anywhere else.
import inter from '../../../site/public/fonts/inter-variable.woff2';
import allo from '../../../site/public/fonts/allo-variable.woff2';
import paperMono from '../../../site/public/fonts/paper-mono.woff2';
import newsreader from '../../../site/public/fonts/newsreader-variable.woff2';
import newsreaderItalic from '../../../site/public/fonts/newsreader-italic-variable.woff2';
import card from '../../../site/public/og.png';
import icon from '../../../site/public/favicon.svg';

// Every numbered file in ../migrations is listed here, so a deploy brings its own schema changes with it.
const MIGRATIONS: Migration[] = [{ id: '0001_init', sql: m0001 }, { id: '0002_hardening', sql: m0002 }, { id: '0003_gone', sql: m0003 }, { id: '0004_sync', sql: m0004 }, { id: '0005_profiles', sql: m0005 }, { id: '0006_memory', sql: m0006 }, { id: '0007_process', sql: m0007 }, { id: '0008_teams', sql: m0008 }, { id: '0009_standards', sql: m0009 }, { id: '0010_board', sql: m0010 }, { id: '0011_critique', sql: m0011 }];
const font = (body: ArrayBuffer): Asset => ({ body, type: 'font/woff2' });
const ASSETS: Record<string, Asset> = {
  '/fonts/inter-variable.woff2': font(inter), '/fonts/allo-variable.woff2': font(allo), '/fonts/paper-mono.woff2': font(paperMono), '/fonts/newsreader-variable.woff2': font(newsreader), '/fonts/newsreader-italic-variable.woff2': font(newsreaderItalic),
  '/og.png': { body: card, type: 'image/png' }, '/favicon.svg': { body: icon, type: 'image/svg+xml' },
};

import { KVStore, asBucket, dualBucket } from './storage';
export { dualBucket };

// Checked once each time a Worker starts (one small query when there is nothing to do), then remembered.
let ready: Promise<unknown> | undefined;

export default {
  async fetch(req: Request, env: Omit<Env, 'FILES'> & { FILES: Bucket | KVStore; FILES_R2?: Bucket; ASSETS?: { fetch(req: Request): Promise<Response> } }, ctx?: { waitUntil(work: Promise<unknown>): void }): Promise<Response> {
    try { await (ready ??= migrate(env.DB, MIGRATIONS)); }
    catch (e) {
      ready = undefined;
      console.error(JSON.stringify({ level: 'error', what: 'migrate', error: e instanceof Error ? e.message : String(e) }));
      return new Response(JSON.stringify({ error: 'The service is being updated. Try again in a moment.' }), { status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'retry-after': '10' } });
    }
    const defer = ctx ? (work: Promise<unknown>) => ctx.waitUntil(work) : undefined;
    const files = env.FILES_R2 ? dualBucket(env.FILES_R2, asBucket(env.FILES), defer) : asBucket(env.FILES);
    return createApp({ ...env, FILES: files }, { assets: ASSETS, defer,
      // Ghast for the browser: its built files (dist/web) are uploaded with the Worker as static assets. They are only ever read here, so every one leaves with the app's own headers.
      webApp: env.ASSETS ? async p => { const r = await env.ASSETS!.fetch(new Request(new URL(p, req.url).toString())); return r.status === 200 ? { body: await r.arrayBuffer(), type: r.headers.get('content-type') ?? '' } : null; } : undefined })(req);
  },
};
