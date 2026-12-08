// Makes the Ed25519 key the service signs the process record with, and prints it once, for:
//   node scripts/attest-key.mjs | (cd service && npx wrangler secret put ATTEST_KEY)
// It is PKCS#8, base64. Keep no other copy: the public half is read from it and published at /.well-known/ghast-key.
const k = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
process.stdout.write(Buffer.from(await crypto.subtle.exportKey('pkcs8', k.privateKey)).toString('base64') + '\n');
