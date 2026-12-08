// A verified process record: what Ghast's service can honestly say about a
// block, and how anyone checks it without trusting Ghast's word for it.
//
// When a block reaches the service (synced to the private copy, or put on a
// shared page) the service writes one line in an append-only log for that
// account: the SHA-256 of the block's content (its id, the SHA-256 of its
// picture, and its why), the time the service first saw that exact content,
// and the hash of the line before. It signs the line with its Ed25519 key.
//
// What a line proves, and nothing more:
//
//   "This exact picture and this why were in this account on this service
//    by this time."
//
// It does not say who made the picture or wrote the why, that they are
// original, or that the time is when they were made (only that they existed
// by then). The log holds hashes and times, never a picture or a word.
//
// Everything here is pure WebCrypto: the same code runs in the service, the
// app, the tests and a browser. scripts/verify-ghast.mjs is the same
// algorithm written out again, alone, for anyone to read and run.

export const STATEMENT = 'ghast-attest/1';
export const CONTENT = 'ghast-content/1';
/** The `prev` of the first line in an account's log. */
export const ZERO = '0'.repeat(64);

const HEX64 = /^[a-f0-9]{64}$/;
const KEY_ID = /^[a-f0-9]{16}$/;
const ACCOUNT = /^[a-f0-9]{24}$/;
const HANDLE = /^[a-z0-9][a-z0-9-]{1,29}$/;
const SIG = /^[\w-]{86}$/;
/** A block id as a line may carry it: what sync accepts (no control characters), and no longer. */
const BLOCK = /^[^\x00-\x1f\x7f]{1,120}$/;
/** An ISO time with milliseconds in UTC, exactly as Date#toISOString writes it. */
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** What is hashed of a block: its id, its picture's SHA-256 ('' for none) and its why ('' for none). */
export interface Content { block: string; file: string; why: string }
/** One line of an account's log, before it is signed. */
export interface Statement {
  /** The service key that signs it: the first 16 hex of the SHA-256 of the public key. */
  key: string;
  /** The account, by its id on the service, and its handle (which never changes while the account exists). */
  account: string; handle: string;
  block: string;
  /** The SHA-256 of the block's content (contentText). */
  content: string;
  /** When the service first saw this content in this account. */
  at: string;
  /** The hash of the line before it in this account's log, or ZERO for the first. */
  prev: string;
}
/** A signed line: the statement, its hash (the next line's prev), and the signature, base64url. */
export interface Receipt extends Statement { hash: string; sig: string }

export const enc = new TextEncoder();
const subtle = () => (globalThis.crypto as Crypto).subtle;

export const hex = (b: ArrayBuffer | Uint8Array) => [...(b instanceof Uint8Array ? b : new Uint8Array(b))].map(x => x.toString(16).padStart(2, '0')).join('');
export const sha256 = async (s: string | Uint8Array) => hex(await subtle().digest('SHA-256', (typeof s === 'string' ? enc.encode(s) : s) as BufferSource));
export const b64url = (b: ArrayBuffer | Uint8Array) => { const u = b instanceof Uint8Array ? b : new Uint8Array(b); let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));

/** A why as it is hashed: line endings made \n, and the space around it taken off. Nothing else is changed. */
export const whyText = (v: unknown) => (typeof v === 'string' ? v : '').replace(/\r\n?/g, '\n').trim();

/** The text a block's content hash is taken of. The why is last, so it may run over several lines. */
export function contentText(c: Content): string {
  return `${CONTENT}\nblock ${c.block}\nfile ${c.file}\nwhy ${whyText(c.why)}`;
}
export const contentHash = (c: Content) => sha256(contentText(c));
/** The two things a block can be attested as: its picture and why together, and its picture alone. */
export async function contentHashes(c: Content): Promise<{ content: string; picture: string }> {
  const content = await contentHash(c);
  return { content, picture: c.file ? (whyText(c.why) ? await contentHash({ ...c, why: '' }) : content) : '' };
}

/** The text that is signed, one field a line, in this order, joined by \n with no newline at the end. */
export function statementText(s: Statement): string {
  return [STATEMENT, `key ${s.key}`, `account ${s.account}`, `handle ${s.handle}`, `block ${s.block}`, `content ${s.content}`, `at ${s.at}`, `prev ${s.prev}`].join('\n');
}

/** Whether every field is the shape it must be. A line that isn't can't be checked, and is not believed. */
export function wellFormed(s: Partial<Receipt>): s is Statement {
  return typeof s.key === 'string' && KEY_ID.test(s.key) && typeof s.account === 'string' && ACCOUNT.test(s.account) && typeof s.handle === 'string' && HANDLE.test(s.handle)
    && typeof s.block === 'string' && BLOCK.test(s.block) && typeof s.content === 'string' && HEX64.test(s.content) && typeof s.at === 'string' && TIME.test(s.at)
    && Number.isFinite(Date.parse(s.at)) && typeof s.prev === 'string' && HEX64.test(s.prev);
}

/** A key's id: the first 16 hex of the SHA-256 of its 32 raw public bytes. */
export const keyID = async (raw: Uint8Array) => (await sha256(raw)).slice(0, 16);

export interface Signer {
  id: string;
  /** The raw public key, base64url: what /.well-known/ghast-key publishes. */
  publicKey: string;
  sign(text: string): Promise<string>;
}

/** A new Ed25519 key, as PKCS#8 base64: what ATTEST_KEY holds. */
export async function newKey(): Promise<string> {
  const k = await subtle().generateKey({ name: 'Ed25519' } as any, true, ['sign', 'verify']) as CryptoKeyPair;
  const u = new Uint8Array(await subtle().exportKey('pkcs8', k.privateKey));
  let s = ''; for (const x of u) s += String.fromCharCode(x);
  return btoa(s);
}

/** The service's signer, from a PKCS#8 Ed25519 private key in base64 (or base64url). Its public half is read from the key itself. */
export async function signerFrom(pkcs8: string): Promise<Signer> {
  const bytes = unb64url(pkcs8.trim().replace(/\s+/g, '').replace(/=+$/, ''));
  const key = await subtle().importKey('pkcs8', bytes as BufferSource, { name: 'Ed25519' } as any, true, ['sign']);
  const jwk = await subtle().exportKey('jwk', key);
  if (!jwk.x) throw new Error('That key has no public half.');
  const raw = unb64url(jwk.x);
  return { id: await keyID(raw), publicKey: jwk.x, sign: async text => b64url(await subtle().sign({ name: 'Ed25519' } as any, key, enc.encode(text))) };
}

/** Makes and signs the next line of a log. */
export async function attest(signer: Signer, s: Omit<Statement, 'key'>): Promise<Receipt> {
  const st: Statement = { key: signer.id, ...s }, text = statementText(st);
  return { ...st, hash: await sha256(text), sig: await signer.sign(text) };
}

async function verifySig(publicKey: string, sig: string, text: string): Promise<boolean> {
  try {
    const key = await subtle().importKey('raw', unb64url(publicKey) as BufferSource, { name: 'Ed25519' } as any, false, ['verify']);
    return await subtle().verify({ name: 'Ed25519' } as any, key, unb64url(sig) as BufferSource, enc.encode(text));
  } catch { return false; }
}

export interface Check { name: string; ok: boolean; says: string }
/**
 * Checks one signed line against the service's public key, and, when the content is given, that the content is the
 * one the line names. Each step is said in words, passed or not. `ok` only when every step passed.
 */
export async function verifyReceipt(r: Partial<Receipt>, publicKey: string, content?: Content): Promise<{ ok: boolean; checks: Check[] }> {
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, says: string) => { checks.push({ name, ok, says }); return ok; };
  if (!add('shape', wellFormed(r) && typeof (r as Receipt).hash === 'string' && HEX64.test((r as Receipt).hash) && typeof (r as Receipt).sig === 'string' && SIG.test((r as Receipt).sig), 'Every field is the shape the statement format says.')) return { ok: false, checks };
  const s = r as Receipt, text = statementText(s);
  let raw: Uint8Array | null = null;
  try { raw = unb64url(publicKey); } catch { /* below */ }
  add('key', !!raw && raw.length === 32 && (await keyID(raw)) === s.key, 'The line names the key that is checking it.');
  add('hash', (await sha256(text)) === s.hash, 'The line’s hash is the SHA-256 of its statement.');
  add('signature', await verifySig(publicKey, s.sig, text), 'The Ed25519 signature over the statement is the service key’s.');
  if (content) {
    add('block', content.block === s.block, 'The block is the one the line names.');
    const h = await contentHash(content);
    add('content', h === s.content, 'The SHA-256 of this picture and why is the content the line names.');
  }
  return { ok: checks.every(c => c.ok), checks };
}

/**
 * Checks a whole log, oldest first: every line verifies, each names the one before by its hash, the first starts
 * from ZERO, every line is of the same account, and time never goes backwards. A line taken out, put back in a
 * different place, or changed, breaks it at that line.
 */
export async function verifyChain(list: Partial<Receipt>[], publicKey: string, from: string = ZERO): Promise<{ ok: boolean; at?: number; why?: string }> {
  let prev = from, last = '', account = '';
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    const one = await verifyReceipt(r, publicKey);
    if (!one.ok) return { ok: false, at: i, why: `line ${i + 1} does not verify: ${one.checks.find(c => !c.ok)?.name}` };
    const s = r as Receipt;
    if (account && s.account !== account) return { ok: false, at: i, why: `line ${i + 1} is of another account` };
    account = s.account;
    if (s.prev !== prev) return { ok: false, at: i, why: `line ${i + 1} does not follow the line before it` };
    if (last && s.at < last) return { ok: false, at: i, why: `line ${i + 1} is dated before the line before it` };
    prev = s.hash; last = s.at;
  }
  return { ok: true };
}

/** The receipt as it is published: the statement's fields, its hash and its signature, and the statement written out. */
export const receiptOut = (r: Receipt) => ({ statement: statementText(r), key: r.key, account: r.account, handle: r.handle, block: r.block, content: r.content, at: r.at, prev: r.prev, hash: r.hash, sig: r.sig });

/** What a verified mark says, in plain words. It never says more than the line proves. */
export function attestedLine(handle: string, at: string, what: { file: boolean; why: boolean }): string {
  return `Ghast saw this exact ${whatWord(what)} in @${handle}’s account by ${utc(at)}. It does not say who made it.`;
}
export const whatWord = (w: { file: boolean; why: boolean }) => w.file && w.why ? 'picture and why' : w.file ? 'picture' : 'why';
/** A time as the marks say it: day, month, year and the minute, in UTC, so it reads the same everywhere. */
export function utc(at: string): string {
  const d = new Date(at);
  return isNaN(d.getTime()) ? at : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', hour12: false }) + ' UTC';
}
