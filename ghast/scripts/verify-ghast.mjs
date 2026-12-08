#!/usr/bin/env node
// Checks a "verified by Ghast" mark yourself, without taking Ghast's word for it.
// Needs Node 20 or later and nothing else: no packages, no account.
//
//   node ghast-verify.mjs https://<service>/verify/<line hash>
//   node ghast-verify.mjs https://<service>/verify/<line hash> --key <public key, base64url>
//
// What it does, step by step (the same steps are in the service's README):
//  1. Fetches the line: /api/attest/<hash>. A line is a short statement the
//     service signed: which key, which account, which block, the SHA-256 of
//     the block's content, when the service first saw it, and the hash of the
//     line before it in that account's log.
//  2. Fetches the service's public key from /.well-known/ghast-key, unless you
//     pass the one you already trust with --key (better: pin it once).
//  3. Fetches the picture from the public page and hashes its bytes itself.
//  4. Rebuilds the content text from the block id, that hash and the why shown
//     on the page, and checks its SHA-256 is the content the line names.
//  5. Rebuilds the statement text, checks its SHA-256 is the line's hash, and
//     checks the Ed25519 signature over it with the public key.
//
// If every step passes, this is proven: this exact picture and why were in
// this account on that service by that time. It does not prove who made
// them, or that the time is when they were made: only that they existed by then.

const args = process.argv.slice(2);
const at = args.find(a => /^https?:\/\//.test(a));
const pinned = args.includes('--key') ? args[args.indexOf('--key') + 1] : '';
if (!at) { console.error('Give the address of a mark: https://<service>/verify/<line hash>'); process.exit(2); }

const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha256 = async bytes => hex(await crypto.subtle.digest('SHA-256', typeof bytes === 'string' ? enc.encode(bytes) : bytes));
const unb64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
const whyText = v => (typeof v === 'string' ? v : '').replace(/\r\n?/g, '\n').trim();

const url = new URL(at), hash = url.pathname.split('/').filter(Boolean).pop();
if (!/^[a-f0-9]{64}$/.test(hash)) { console.error('That address does not end in a line hash (64 hex characters).'); process.exit(2); }
const get = async (path, as = 'json') => { const r = await fetch(new URL(path, url.origin)); if (!r.ok) throw new Error(`${path} answered ${r.status}`); return as === 'json' ? r.json() : r.arrayBuffer(); };

let failed = 0;
const step = (ok, says) => { console.log(`${ok ? 'pass' : 'FAIL'}  ${says}`); if (!ok) failed++; };

const got = await get(`/api/attest/${hash}`);
const line = got.receipt, content = got.content;
console.log(`Line ${line.hash}\n  account @${line.handle}, block ${line.block}, seen by ${line.at}\n`);

const key = pinned || (await get('/.well-known/ghast-key')).key;
const raw = unb64url(key);
step(raw.length === 32 && (await sha256(raw)).slice(0, 16) === line.key, `the line names this key (${line.key})${pinned ? ', the one you pinned' : ', as the service publishes it'}`);

let file = '';
if (content.file) {
  file = await sha256(await get(`/files/${content.file}`, 'bytes'));
  step(file === content.file, 'the picture on the page hashes to the file the page names');
}
const contentText = `ghast-content/1\nblock ${content.block}\nfile ${file}\nwhy ${whyText(content.why)}`;
step(content.block === line.block, 'the block is the one the line names');
step((await sha256(contentText)) === line.content, `this picture${whyText(content.why) ? ' and why' : ''} hash to the content the line names`);

const statement = ['ghast-attest/1', `key ${line.key}`, `account ${line.account}`, `handle ${line.handle}`, `block ${line.block}`, `content ${line.content}`, `at ${line.at}`, `prev ${line.prev}`].join('\n');
step((await sha256(statement)) === line.hash, 'the line’s hash is the SHA-256 of its statement');
let signed = false;
try {
  const k = await crypto.subtle.importKey('raw', raw, { name: 'Ed25519' }, false, ['verify']);
  signed = await crypto.subtle.verify({ name: 'Ed25519' }, k, unb64url(line.sig), enc.encode(statement));
} catch { signed = false; }
step(signed, 'the Ed25519 signature over the statement is the key’s');

console.log(failed
  ? `\n${failed} step${failed === 1 ? '' : 's'} failed. Do not rely on this mark.`
  : `\nVerified: this exact ${content.file ? 'picture' : ''}${content.file && whyText(content.why) ? ' and ' : ''}${whyText(content.why) ? 'why' : ''} were in @${line.handle}’s account by ${line.at}. It does not say who made them.`);
process.exit(failed ? 1 : 0);
