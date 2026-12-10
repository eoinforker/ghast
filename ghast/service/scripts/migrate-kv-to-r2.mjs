#!/usr/bin/env node
// Copies every picture and sync blob from Ghast's Workers KV namespace into an R2 bucket.
// Safe to re-run (skips keys already present in R2 unless --force is passed).
//
// Usage:
//   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node scripts/migrate-kv-to-r2.mjs [bucket-name]
//
// Reads the KV namespace id from ../wrangler.toml unless KV_NAMESPACE_ID is set.
import fs from 'node:fs';
import path from 'node:path';

const token = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const bucket = process.argv[2] || process.env.R2_BUCKET || 'ghast-files';
const force = process.argv.includes('--force');
const here = path.dirname(new URL(import.meta.url).pathname);
const toml = fs.readFileSync(path.join(here, '../wrangler.toml'), 'utf8');
const kvId = process.env.KV_NAMESPACE_ID || /binding\s*=\s*"FILES"[\s\S]*?id\s*=\s*"([0-9a-f]+)"/.exec(toml)?.[1];

if (!token || !account || !kvId) {
  console.error('Need CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, and KV namespace id (from wrangler.toml or KV_NAMESPACE_ID).');
  process.exit(1);
}

const api = `https://api.cloudflare.com/client/v4/accounts/${account}`;
const auth = { authorization: `Bearer ${token}` };

async function listKeys() {
  const keys = [];
  let cursor = '';
  for (;;) {
    const q = cursor ? `?limit=1000&cursor=${encodeURIComponent(cursor)}` : '?limit=1000';
    const r = await fetch(`${api}/storage/kv/namespaces/${kvId}/keys${q}`, { headers: auth });
    if (!r.ok) throw new Error(`KV list failed: HTTP ${r.status}`);
    const data = await r.json();
    for (const k of data.result ?? []) keys.push(k);
    cursor = data.result_info?.cursor || '';
    if (!cursor) break;
  }
  return keys;
}

const keys = await listKeys();
console.log(`Found ${keys.length} KV keys to check against R2 bucket "${bucket}".`);
let copied = 0, skipped = 0, failed = 0;

for (const k of keys) {
  const enc = encodeURIComponent(k.name);
  try {
    if (!force) {
      const head = await fetch(`${api}/r2/buckets/${bucket}/objects/${enc}`, { method: 'HEAD', headers: auth });
      if (head.ok) { skipped++; continue; }
    }
    const val = await fetch(`${api}/storage/kv/namespaces/${kvId}/values/${enc}`, { headers: auth });
    if (!val.ok) { failed++; console.error(`  skip ${k.name}: KV read ${val.status}`); continue; }
    const bytes = await val.arrayBuffer();
    const type = k.metadata?.type || val.headers.get('content-type') || 'application/octet-stream';
    const put = await fetch(`${api}/r2/buckets/${bucket}/objects/${enc}`, {
      method: 'PUT',
      headers: { ...auth, 'content-type': type },
      body: bytes,
    });
    if (!put.ok) { failed++; console.error(`  fail ${k.name}: R2 put ${put.status}`); continue; }
    copied++;
    if (copied % 25 === 0) console.log(`  copied ${copied}/${keys.length}...`);
  } catch (e) {
    failed++;
    console.error(`  error ${k.name}: ${e.message}`);
  }
}

console.log(`Done: ${copied} copied, ${skipped} already in R2, ${failed} failed.`);
if (failed) process.exit(1);
