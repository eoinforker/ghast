// The verified process record's rules (src/core/attest.ts): a signed line,
// a chained log, and what breaks them; and a project's trail
// (src/core/process.ts), from the first capture to what shipped.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Receipt, ZERO, attest, contentHash, contentHashes, contentText, newKey, signerFrom, statementText, verifyChain, verifyReceipt, whyText } from '../src/core/attest';
import { ProcessBlock, blockProcessOf, cleanBlockProcess, cleanProjectProcess, processEntries, shippedOf, trailOf } from '../src/core/process';
import { Entry } from '../src/core/types';

const KEY = newKey();
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');

// MARK: The rules

describe('attest: a signed line', () => {
  it('hashes a block’s content the same way every time, and only its picture, id and why', async () => {
    const c = { block: 'B-1', file: 'a'.repeat(64), why: '  Bigger type, fewer words.\r\nFor the phone.  ' };
    expect(contentText(c)).toBe(`ghast-content/1\nblock B-1\nfile ${'a'.repeat(64)}\nwhy Bigger type, fewer words.\nFor the phone.`);
    expect(await contentHash(c)).toBe(sha(contentText(c)));
    expect(await contentHash({ ...c, why: 'Bigger type, fewer words.\nFor the phone.' })).toBe(await contentHash(c));
    expect(await contentHash({ ...c, why: 'Bigger type.' })).not.toBe(await contentHash(c));
    expect(await contentHash({ ...c, block: 'B-2' })).not.toBe(await contentHash(c));
    const both = await contentHashes(c);
    expect(both.picture).toBe(await contentHash({ ...c, why: '' }));
    expect((await contentHashes({ ...c, why: '' })).picture).toBe((await contentHashes({ ...c, why: '' })).content);
    expect((await contentHashes({ ...c, file: '' })).picture).toBe('');
    expect(whyText(undefined)).toBe('');
  });

  it('signs a line that verifies with the public key and the content, and says each step', async () => {
    const s = await signerFrom(await KEY), content = { block: 'B-1', file: 'b'.repeat(64), why: 'Anchor on the middle plan.' };
    expect(s.id).toMatch(/^[a-f0-9]{16}$/);
    const r = await attest(s, { account: 'a'.repeat(24), handle: 'mira', block: 'B-1', content: await contentHash(content), at: '2026-12-01T09:00:00.000Z', prev: ZERO });
    expect(r.hash).toBe(sha(statementText(r)));
    const v = await verifyReceipt(r, s.publicKey, content);
    expect(v.ok).toBe(true);
    expect(v.checks.map(c => c.name)).toEqual(['shape', 'key', 'hash', 'signature', 'block', 'content']);
    // The key's id is the first 16 hex of the SHA-256 of its raw bytes, as the script works it out.
    expect(s.id).toBe(sha(Buffer.from(s.publicKey, 'base64url')).slice(0, 16));
  });
});

describe('attest: hostile', () => {
  const setup = async () => {
    const s = await signerFrom(await KEY), content = { block: 'B-1', file: 'c'.repeat(64), why: 'The one we shipped.' };
    const r = await attest(s, { account: 'a'.repeat(24), handle: 'mira', block: 'B-1', content: await contentHash(content), at: '2026-12-01T09:00:00.000Z', prev: ZERO });
    return { s, content, r };
  };
  it('a changed picture or why does not verify against the line', async () => {
    const { s, content, r } = await setup();
    expect((await verifyReceipt(r, s.publicKey, { ...content, why: 'The one we shipped!' })).ok).toBe(false);
    expect((await verifyReceipt(r, s.publicKey, { ...content, file: 'd'.repeat(64) })).ok).toBe(false);
    expect((await verifyReceipt(r, s.publicKey, { ...content, block: 'B-2' })).checks.find(c => c.name === 'block')!.ok).toBe(false);
  });
  it('a tampered hash, time or content in the line itself does not verify', async () => {
    const { s, r } = await setup();
    const bad = async (x: Partial<Receipt>) => (await verifyReceipt({ ...r, ...x }, s.publicKey)).ok;
    expect(await bad({ hash: 'e'.repeat(64) })).toBe(false);
    expect(await bad({ at: '2025-01-01T09:00:00.000Z' })).toBe(false); // backdated: the hash and the signature both fail
    expect(await bad({ content: 'f'.repeat(64) })).toBe(false);
    expect(await bad({ handle: 'someone' })).toBe(false);
    expect(await bad({ at: 'yesterday' })).toBe(false);
    expect(await bad({ block: 'a\nkey 0000000000000000' })).toBe(false); // a field can't smuggle in another line
  });
  it('a forged signature, or another key’s, does not verify', async () => {
    const { s, r } = await setup();
    const other = await signerFrom(await newKey());
    const forged = await attest(other, { account: r.account, handle: r.handle, block: r.block, content: r.content, at: r.at, prev: r.prev });
    // Signed by another key but claiming this one's id: the signature is not this key's.
    expect((await verifyReceipt({ ...forged, key: s.id, hash: sha(statementText({ ...forged, key: s.id })) }, s.publicKey)).checks.find(c => c.name === 'signature')!.ok).toBe(false);
    // Checked against the other key: it names a key that isn't the one checking.
    expect((await verifyReceipt(r, other.publicKey)).checks.find(c => c.name === 'key')!.ok).toBe(false);
    const flipped = r.sig.slice(0, 10) + (r.sig[10] === 'A' ? 'B' : 'A') + r.sig.slice(11);
    expect((await verifyReceipt({ ...r, sig: flipped }, s.publicKey)).ok).toBe(false);
    expect((await verifyReceipt({ ...r, sig: 'x' }, s.publicKey)).ok).toBe(false);
    expect((await verifyReceipt(r, 'not a key')).ok).toBe(false);
  });
  it('a log reordered, cut, or of two accounts does not verify as a chain', async () => {
    const s = await signerFrom(await KEY), lines: Receipt[] = [];
    let prev = ZERO;
    for (let i = 0; i < 4; i++) { const r = await attest(s, { account: 'a'.repeat(24), handle: 'mira', block: `B-${i}`, content: sha(`c${i}`), at: `2026-12-0${i + 1}T09:00:00.000Z`, prev }); lines.push(r); prev = r.hash; }
    expect(await verifyChain(lines, s.publicKey)).toEqual({ ok: true });
    expect((await verifyChain([lines[0], lines[2], lines[1], lines[3]], s.publicKey)).at).toBe(1);
    expect((await verifyChain([lines[0], lines[1], lines[3]], s.publicKey)).ok).toBe(false);
    expect((await verifyChain(lines.slice(1), s.publicKey)).ok).toBe(false); // the first line must start from nothing
    expect((await verifyChain(lines.slice(1), s.publicKey, lines[0].hash)).ok).toBe(true); // or from a head already held
    const stranger = await attest(s, { account: 'b'.repeat(24), handle: 'other', block: 'X', content: sha('x'), at: '2026-12-09T09:00:00.000Z', prev: lines[3].hash });
    expect((await verifyChain([...lines, stranger], s.publicKey)).why).toMatch(/another account/);
    const early = await attest(s, { account: 'a'.repeat(24), handle: 'mira', block: 'Y', content: sha('y'), at: '2026-11-01T09:00:00.000Z', prev: lines[3].hash });
    expect((await verifyChain([...lines, early], s.publicKey)).why).toMatch(/dated before/);
  });
});

describe('process: the trail', () => {
  const at = (h: number) => new Date(Date.parse('2026-11-20T10:00:00Z') + h * 3_600_000).toISOString();
  const b = (id: string, h: number, p: any, more: Partial<ProcessBlock> = {}): ProcessBlock => ({ id, title: id, why: '', madeAt: at(h), file: sha(id), p: { kind: 'capture', ...p }, ...more });
  const meta = cleanProjectProcess({ directions: [
    { id: 'dtiers01', name: 'three tiers', at: at(1), state: 'abandoned', closedAt: at(5), by: 'DEAD' },
    { id: 'dslide01', name: 'usage slider', at: at(2), state: 'merged', closedAt: at(6), by: 'CHOSE' },
  ] });
  const blocks = [
    b('FIRST', 0, {}, { why: 'Where it starts.' }),
    b('T-1', 3, { direction: 'dtiers01' }, { why: 'Anchor on the middle plan.' }),
    b('S-1', 4, { direction: 'dslide01' }),
    b('DEAD', 5, { kind: 'decision', direction: 'dtiers01', closes: { direction: 'dtiers01', how: 'abandoned' }, evidence: ['T-1'] }, { why: 'Three columns read as a spreadsheet.', file: '' }),
    b('CHOSE', 6, { kind: 'decision', direction: 'dslide01', closes: { direction: 'dslide01', how: 'merged' }, evidence: ['S-1'] }, { why: 'People pay for what they use.', file: '' }),
    b('LATER', 7, {}),
  ];
  it('runs from the first capture to what shipped, with the directions opened where they were', () => {
    const t = trailOf(blocks, meta);
    expect(t.steps.map(s => `${s.kind}:${s.block ?? s.direction?.name}`)).toEqual(['why:FIRST', 'opened:three tiers', 'opened:usage slider', 'why:T-1', 'capture:S-1', 'abandoned:DEAD', 'merged:CHOSE', 'capture:LATER']);
    expect(t.steps.find(s => s.first)!.block).toBe('FIRST');
    // What shipped: the picture the chosen direction stands on, not the latest picture.
    expect(t.shipped!.id).toBe('S-1');
    expect(t.directions.map(d => [d.name, d.state, d.reason, d.blocks])).toEqual([['three tiers', 'abandoned', 'Three columns read as a spreadsheet.', 1], ['usage slider', 'merged', 'People pay for what they use.', 1]]);
    expect(t.counts).toEqual({ blocks: 6, whys: 4, decisions: 0, directions: 2, chosen: 1, abandoned: 1 });
  });
  it('takes the shipped block the person named, else the latest picture on the project’s own line', () => {
    expect(shippedOf(blocks, { ...meta, shipped: 'LATER' })!.id).toBe('LATER');
    expect(shippedOf(blocks.filter(x => !x.p.closes), { directions: [] })!.id).toBe('LATER');
    expect(shippedOf([], { directions: [] })).toBeNull();
  });
  it('keeps only ids, dates and words from what arrives, whatever arrives', () => {
    expect(cleanBlockProcess({ kind: 'decision', direction: 'dtiers01', closes: { direction: 'dtiers01', how: 'abandoned', evil: 1 }, evidence: ['a', 7, 'x'.repeat(81)], keptAt: 'soon', pivot: 'yes', commit: 'c1abc', extra: '<script>' }))
      .toEqual({ kind: 'decision', direction: 'dtiers01', closes: { direction: 'dtiers01', how: 'abandoned' }, evidence: ['a'], commit: 'c1abc' });
    expect(cleanBlockProcess({ kind: 'nope' })).toBeNull();
    expect(cleanBlockProcess('x')).toBeNull();
    expect(cleanProjectProcess({ directions: [{ id: 'x', name: 'bad id', at: at(0) }, { id: 'dgood01', name: 'ok', at: at(0), state: 'open' }], shipped: 5 })).toEqual({ directions: [{ id: 'dgood01', name: 'ok', at: at(0), state: 'open' }] });
    expect(cleanProjectProcess(null)).toEqual({ directions: [] });
  });
  it('sends the person’s own blocks only: never an example, never one marked never share', () => {
    const e = (id: string, more: Partial<Entry>): Entry => ({ id, kind: 'capture', project: 'P', createdAt: at(0), title: id, body: '', rationale: '', alternatives: '', link: '', tags: [], ...more });
    expect(processEntries([e('A', {}), e('B', { neverShare: true }), e('C', { example: true }), e('D', { project: 'Q' })], 'P').map(x => x.id)).toEqual(['A']);
    expect(blockProcessOf(e('A', { direction: 'dtiers01', keptAt: at(1) }))).toEqual({ kind: 'capture', direction: 'dtiers01', keptAt: at(1) });
  });
});

