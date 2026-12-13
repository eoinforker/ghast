import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Env, Options, createApp, pictureType, slugify } from '../service/src/app';
import { localEnv, readAssets, readMigrations, sqliteDB } from '../service/src/local';
import { Mail, Mailer, resend } from '../service/src/mail';
import { migrate, statements } from '../service/src/migrate';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const migrations = readMigrations(path.join(__dirname, '..', 'service', 'migrations'));
const START = Date.parse('2026-12-01T09:00:00Z'), HOUR = 3_600_000, DAYS = 24 * HOUR;
/** A service of its own, with a clock the test moves, the mail it would have sent, and its log lines. */
const make = (vars: Partial<Env> = {}, opts: Options = {}) => {
  const world = { t: START, mails: [] as Mail[], logs: [] as string[], mailFails: false };
  const mail: Mailer = { configured: true, name: 'test', send: async m => { if (world.mailFails) throw new Error('down'); world.mails.push(m); } };
  const env = { ...localEnv(schema), ...vars };
  // Each look at the clock moves it a millisecond, so nothing made in a test shares a timestamp.
  const app = createApp(env, { now: () => world.t++, log: l => world.logs.push(l), ...opts, mail: opts.mail ?? (vars.MAIL_FROM ? mail : undefined) });
  const call = async (method: string, url: string, body?: unknown, token?: string, type = 'application/json', headers: Record<string, string> = {}) => {
    const r = await app(new Request('https://ghast.test' + url, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': type } : {}), ...headers },
      body: body === undefined ? undefined : body instanceof Uint8Array || typeof body === 'string' ? (body as unknown as BodyInit) : JSON.stringify(body) }));
    const text = await r.text();
    let data: any = text; try { data = JSON.parse(text); } catch { /* a page */ }
    return { status: r.status, data, headers: r.headers };
  };
  const join = async (handle: string) => (await call('POST', '/api/signup', { handle, email: `${handle}@example.com`, password: 'correct horse' })).data.token as string;
  return { call, join, world, env };
};
const fresh = () => make().call;
const linkToken = (m: Mail) => /token=([\w-]+)/.exec(m.text)![1];
const png = (n: number) => { const bytes = Uint8Array.from([...PNG, n]); return { bytes, hash: createHash('sha256').update(bytes).digest('hex') }; };
// The smallest valid PNG: one transparent pixel.
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const hash = createHash('sha256').update(PNG).digest('hex');

describe('service', () => {
  it('signs up, signs in, and refuses bad handles, short passwords and duplicates', async () => {
    const call = fresh();
    expect((await call('POST', '/api/signup', { handle: 'api', email: 'a@b.co', password: 'long enough' })).status).toBe(400);
    expect((await call('POST', '/api/signup', { handle: 'mira', email: 'a@b.co', password: 'short' })).status).toBe(400);
    const made = await call('POST', '/api/signup', { handle: 'Mira', email: 'mira@example.com', password: 'correct horse', name: 'Example designer' });
    expect(made.status).toBe(201);
    expect(made.data).toMatchObject({ handle: 'mira', name: 'Example designer' });
    expect((await call('POST', '/api/signup', { handle: 'MIRA', email: 'other@example.com', password: 'correct horse' })).status).toBe(409);
    expect((await call('POST', '/api/login', { id: 'mira', password: 'wrong horse' })).status).toBe(401);
    const back = await call('POST', '/api/login', { id: 'mira@example.com', password: 'correct horse' });
    expect(back.status).toBe(200);
    expect((await call('GET', '/api/me', undefined, back.data.token)).data.handle).toBe('mira');
    expect((await call('GET', '/api/me')).status).toBe(401);
    await call('POST', '/api/logout', {}, back.data.token);
    expect((await call('GET', '/api/me', undefined, back.data.token)).status).toBe(401);
  });

  it('publishes a room with its pictures, serves it, and takes it down', async () => {
    const call = fresh();
    const { token } = (await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse' })).data;
    const blocks = [{ id: 'b1', title: 'Wordmark', why: 'Lowercase, <always>.', kind: 'capture', file: hash, madeAt: '2026-03-01T10:00:00Z' }, { id: 'b2', title: 'Rule', kind: 'decision', body: 'Four sizes are enough.', link: 'javascript:alert(1)' }];
    // A room can't point at a picture that was never uploaded.
    expect((await call('PUT', '/api/rooms/brand', { title: 'Brand guidelines', blocks }, token)).status).toBe(400);
    expect((await call('POST', '/api/files/missing', { hashes: [hash] }, token)).data.missing).toEqual([hash]);
    expect((await call('PUT', `/api/files/${hash}`, PNG, undefined, 'image/png')).status).toBe(401);
    expect((await call('PUT', `/api/files/${'0'.repeat(64)}`, PNG, token, 'image/png')).status).toBe(400);
    expect((await call('PUT', `/api/files/${hash}`, PNG, token, 'image/svg+xml')).status).toBe(415);
    expect((await call('PUT', `/api/files/${hash}`, PNG, token, 'image/png')).status).toBe(200);
    expect((await call('POST', '/api/files/missing', { hashes: [hash] }, token)).data.missing).toEqual([]);

    const put = await call('PUT', '/api/rooms/brand', { title: 'Brand guidelines', note: 'The rules as they stand.', blocks }, token);
    expect(put.data).toMatchObject({ path: '/mira/brand', count: 2 });
    const room = (await call('GET', '/api/u/mira/brand')).data;
    expect(room).toMatchObject({ title: 'Brand guidelines', count: 2, covers: [hash] });
    expect(room.blocks[1].link).toBe('');
    const file = await call('GET', `/files/${hash}`);
    expect(file.headers.get('content-type')).toBe('image/png');
    const page = await call('GET', '/mira/brand');
    expect(page.data).toContain('Lowercase, &lt;always&gt;.');
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect((await call('GET', '/api/explore')).data.rooms).toHaveLength(1);

    // Publishing again replaces the room rather than adding to it.
    await call('PUT', '/api/rooms/brand', { title: 'Brand', blocks: [blocks[0]] }, token);
    expect((await call('GET', '/api/u/mira/brand')).data).toMatchObject({ title: 'Brand', count: 1 });
    // Only its owner can take it down.
    const other = (await call('POST', '/api/signup', { handle: 'jon', email: 'jon@example.com', password: 'correct horse' })).data.token;
    await call('DELETE', '/api/rooms/brand', undefined, other);
    expect((await call('GET', '/api/u/mira/brand')).status).toBe(200);
    await call('DELETE', '/api/rooms/brand', undefined, token);
    expect((await call('GET', '/api/u/mira/brand')).status).toBe(404);
    expect((await call('GET', '/mira/brand')).status).toBe(410);
  });

  it('follows people and counts blocks connected from someone else’s room', async () => {
    const call = fresh();
    const mira = (await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse' })).data.token;
    const jon = (await call('POST', '/api/signup', { handle: 'jon', email: 'jon@example.com', password: 'correct horse' })).data.token;
    await call('PUT', '/api/rooms/type', { title: 'Type', blocks: [{ id: 'b1', title: 'Scale', body: 'Four sizes.' }] }, mira);
    expect((await call('PUT', '/api/follow/mira', {}, mira)).status).toBe(400);
    await call('PUT', '/api/follow/mira', {}, jon);
    const feed = (await call('GET', '/api/following', undefined, jon)).data;
    expect(feed.people.map((p: any) => p.handle)).toEqual(['mira']);
    expect(feed.rooms[0]).toMatchObject({ handle: 'mira', slug: 'type' });
    expect((await call('GET', '/api/u/mira', undefined, jon)).data).toMatchObject({ followed: true });
    // How many follow, and how many are followed, is told to the page's owner alone.
    for (const t of [undefined, jon]) expect(Object.keys((await call('GET', '/api/u/mira', undefined, t)).data)).not.toEqual(expect.arrayContaining(['followers']));
    expect((await call('GET', '/api/me', undefined, mira)).data).toMatchObject({ followers: 1, following: 0 });
    await call('PUT', '/api/rooms/refs', { title: 'References', blocks: [{ id: 'x9', title: 'Scale', body: 'Four sizes.', via: { handle: 'mira', slug: 'type', id: 'b1' } }] }, jon);
    expect((await call('GET', '/api/u/mira/type')).data.blocks[0].connections).toBe(1);
    expect((await call('GET', '/jon/refs')).data).toContain('via <a href="/mira/type/b1">@mira</a>');
    // Who follows you is told to you alone, newest first, with whether you follow them back.
    expect((await call('GET', '/api/followers')).status).toBe(401);
    expect((await call('GET', '/api/followers', undefined, jon)).data.people).toEqual([]);
    const fans = (await call('GET', '/api/followers', undefined, mira)).data.people;
    expect(fans).toMatchObject([{ handle: 'jon', name: 'jon', followed: false }]);
    expect(Object.keys(fans[0]).sort()).toEqual(['followed', 'handle', 'name', 'since']);
    await call('PUT', '/api/follow/jon', {}, mira);
    expect((await call('GET', '/api/followers', undefined, mira)).data.people[0].followed).toBe(true);
    // One block, as the app's block page reads it: the block, where it sits, and the public rooms it was connected to.
    const view = (await call('GET', '/api/u/mira/type/b1')).data;
    expect(view).toMatchObject({ block: { id: 'b1', title: 'Scale', body: 'Four sizes.', connections: 1 }, room: { handle: 'mira', slug: 'type', title: 'Type' }, index: 1, total: 1 });
    expect(view.rooms).toMatchObject([{ handle: 'jon', slug: 'refs', title: 'References', id: 'x9' }]);
    expect((await call('GET', '/api/u/jon/refs/x9')).data.block.via).toEqual({ handle: 'mira', slug: 'type', id: 'b1' });
    expect((await call('GET', '/api/u/mira/type/nope')).status).toBe(404);
    expect((await call('GET', '/api/u/mira/type/b1/more')).status).toBe(404);
    // A name and a few words about yourself can be changed; the answer is the profile as it now stands.
    expect((await call('PATCH', '/api/me', { name: 'Example designer', bio: 'Type, mostly.' }, mira)).data).toMatchObject({ handle: 'mira', name: 'Example designer', bio: 'Type, mostly.' });
    expect((await call('GET', '/api/u/mira')).data).toMatchObject({ name: 'Example designer', bio: 'Type, mostly.' });
    await call('DELETE', '/api/follow/mira', undefined, jon);
    expect((await call('GET', '/api/me', undefined, mira)).data.followers).toBe(0);
    // Deleting an account takes its rooms with it.
    await call('DELETE', '/api/me', undefined, mira);
    expect((await call('GET', '/api/u/mira')).status).toBe(404);
    expect((await call('GET', '/api/explore')).data.rooms.map((r: any) => r.handle)).toEqual(['jon']);
  });

  it('makes room addresses from names', () => {
    expect(slugify('Brand guidelines')).toBe('brand-guidelines');
    expect(slugify('Things I’d do again!')).toBe('things-i-d-do-again');
    expect(slugify('✨')).toBe('room');
  });
});

describe('service: rate limits', () => {
  it('limits sign-ups per address, and starts again when the hour is over', async () => {
    const { call, world } = make({}, { rates: { signupIP: [2, 3600] } });
    const from = (ip: string, handle: string) => call('POST', '/api/signup', { handle, email: `${handle}@example.com`, password: 'correct horse' }, undefined, 'application/json', { 'cf-connecting-ip': ip });
    expect((await from('203.0.113.7', 'one')).status).toBe(201);
    expect((await from('203.0.113.7', 'two')).status).toBe(201);
    const third = await from('203.0.113.7', 'three');
    expect(third.status).toBe(429);
    expect(Number(third.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(third.data.retryAfter).toBeLessThanOrEqual(3600);
    // Someone else is not held up, and a refused try made nothing.
    expect((await from('203.0.113.8', 'four')).status).toBe(201);
    expect((await call('GET', '/api/u/three')).status).toBe(404);
    // CF-Connecting-IP is the one that counts; a forged X-Forwarded-For beside it changes nothing.
    expect((await call('POST', '/api/signup', { handle: 'five', email: 'five@example.com', password: 'correct horse' }, undefined, 'application/json', { 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1' })).status).toBe(429);
    world.t += HOUR;
    expect((await from('203.0.113.7', 'three')).status).toBe(201);
  });

  it('limits sign-in tries per account and per address', async () => {
    const { call, join, world } = make({}, { rates: { loginID: [3, 900], loginIP: [8, 900] } });
    await join('mira'); await join('jon');
    const tryIn = (id: string, password: string, ip = '203.0.113.7') => call('POST', '/api/login', { id, password }, undefined, 'application/json', { 'cf-connecting-ip': ip });
    for (let i = 0; i < 3; i++) expect((await tryIn('mira', 'wrong horse')).status).toBe(401);
    // The account is closed to guesses from anywhere, even the right one, until the window ends.
    expect((await tryIn('mira', 'correct horse', '203.0.113.99')).status).toBe(429);
    expect((await tryIn('jon', 'correct horse')).status).toBe(200);
    world.t += 15 * 60_000;
    expect((await tryIn('mira', 'correct horse')).status).toBe(200);
    // Getting in clears the count, so a few slips before don't add up with a few after.
    for (let i = 0; i < 2; i++) expect((await tryIn('mira', 'wrong horse')).status).toBe(401);
    expect((await tryIn('mira', 'correct horse')).status).toBe(200);
    for (let i = 0; i < 2; i++) expect((await tryIn('mira', 'wrong horse')).status).toBe(401);
    expect((await tryIn('mira', 'correct horse')).status).toBe(200);
    // One address trying many accounts runs out too.
    world.t += 15 * 60_000;
    for (let i = 0; i < 8; i++) await tryIn(`nobody${i}`, 'wrong horse', '203.0.113.50');
    expect((await tryIn('jon', 'correct horse', '203.0.113.50')).status).toBe(429);
  });

  it('limits uploads per account', async () => {
    const { call, join, world } = make({}, { rates: { uploadUser: [2, 3600] } });
    const mira = await join('mira'), jon = await join('jon');
    const up = (n: number, token: string) => { const p = png(n); return call('PUT', `/api/files/${p.hash}`, p.bytes, token, 'image/png'); };
    expect((await up(1, mira)).status).toBe(200);
    expect((await up(2, mira)).status).toBe(200);
    expect((await up(3, mira)).status).toBe(429);
    expect((await up(3, jon)).status).toBe(200);
    world.t += HOUR;
    expect((await up(4, mira)).status).toBe(200);
  });
});

describe('service: sessions', () => {
  it('ends a session ninety days after it was last used', async () => {
    const { call, join, world } = make();
    const token = await join('mira');
    world.t += 60 * DAYS;
    expect((await call('GET', '/api/me', undefined, token)).status).toBe(200);
    // Using it moved the date: sixty more days is still inside ninety from then.
    world.t += 60 * DAYS;
    expect((await call('GET', '/api/me', undefined, token)).status).toBe(200);
    world.t += 91 * DAYS;
    expect((await call('GET', '/api/me', undefined, token)).status).toBe(401);
    // And it stays ended: turning the clock back doesn't bring it back.
    world.t -= 91 * DAYS;
    expect((await call('GET', '/api/me', undefined, token)).status).toBe(401);
  });

  it('signs out everywhere, and a changed password ends every other session', async () => {
    const { call, join } = make();
    const first = await join('mira');
    const second = (await call('POST', '/api/login', { id: 'mira', password: 'correct horse' })).data.token;
    const jon = await join('jon');
    expect((await call('POST', '/api/logout/all')).status).toBe(401);
    expect((await call('POST', '/api/logout/all', {}, first)).data).toEqual({ ok: true, signedOut: 2 });
    expect((await call('GET', '/api/me', undefined, first)).status).toBe(401);
    expect((await call('GET', '/api/me', undefined, second)).status).toBe(401);
    expect((await call('GET', '/api/me', undefined, jon)).status).toBe(200);

    const a = (await call('POST', '/api/login', { id: 'mira', password: 'correct horse' })).data.token;
    const b = (await call('POST', '/api/login', { id: 'mira', password: 'correct horse' })).data.token;
    expect((await call('POST', '/api/me/password', { current: 'wrong horse', password: 'battery staple' }, a)).status).toBe(403);
    expect((await call('POST', '/api/me/password', { current: 'correct horse', password: 'short' }, a)).status).toBe(400);
    const changed = await call('POST', '/api/me/password', { current: 'correct horse', password: 'battery staple' }, a);
    expect(changed.status).toBe(200);
    expect((await call('GET', '/api/me', undefined, a)).status).toBe(401);
    expect((await call('GET', '/api/me', undefined, b)).status).toBe(401);
    expect((await call('GET', '/api/me', undefined, changed.data.token)).data.handle).toBe('mira');
    expect((await call('POST', '/api/login', { id: 'mira', password: 'correct horse' })).status).toBe(401);
    expect((await call('POST', '/api/login', { id: 'mira', password: 'battery staple' })).status).toBe(200);
  });
});

describe('service: email', () => {
  it('runs without a sender and says so', async () => {
    const { call, join, world } = make();
    expect((await call('GET', '/api/status')).data).toMatchObject({ ok: true, email: false, requireVerifiedEmail: false });
    const made = await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse' });
    expect(made.data).toMatchObject({ mail: 'off', emailVerified: false });
    expect((await call('GET', '/api/me', undefined, made.data.token)).data).toMatchObject({ email: 'mira@example.com', emailVerified: false });
    const forgot = await call('POST', '/api/password/forgot', { email: 'mira@example.com' });
    expect(forgot.status).toBe(501);
    expect(forgot.data.mail).toBe('off');
    expect((await call('POST', '/api/verify/send', {}, made.data.token)).status).toBe(501);
    // Asking for verified addresses means nothing when none can be verified: publishing still works.
    const strict = make({ REQUIRE_VERIFIED_EMAIL: '1' });
    expect((await strict.call('PUT', '/api/rooms/a', { title: 'A', blocks: [] }, await strict.join('jon'))).status).toBe(200);
    expect(world.mails).toHaveLength(0);
    // Nobody else is shown the address.
    expect((await call('GET', '/api/u/mira', undefined, await join('jon'))).data.email).toBeUndefined();
  });

  it('confirms an address from the link in the email', async () => {
    const { call, world } = make({ MAIL_FROM: 'Ghast <hello@ghast.test>', PUBLIC_URL: 'https://ghast.example/', REQUIRE_VERIFIED_EMAIL: '1' });
    expect((await call('GET', '/api/status')).data).toMatchObject({ email: true, requireVerifiedEmail: true });
    const made = await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse', name: 'Mira' });
    expect(made.data.mail).toBe('sent');
    expect(world.mails).toHaveLength(1);
    expect(world.mails[0].to).toBe('mira@example.com');
    expect(world.mails[0].text).toContain('https://ghast.example/verify?token=');
    const token = made.data.token;
    // Until then, nothing can be published.
    const early = await call('PUT', '/api/rooms/a', { title: 'A', blocks: [] }, token);
    expect(early.status).toBe(403);
    expect(early.data.needsVerification).toBe(true);
    expect((await call('PUT', `/api/files/${hash}`, PNG, token, 'image/png')).status).toBe(403);
    // Asking again sends a new link and the old one stops working.
    expect((await call('POST', '/api/verify/send', {}, token)).data).toMatchObject({ mail: 'sent' });
    expect((await call('POST', '/api/verify', { token: linkToken(world.mails[0]) })).status).toBe(400);
    expect((await call('GET', '/verify?token=nonsense')).status).toBe(400);
    const page = await call('GET', `/verify?token=${linkToken(world.mails[1])}`);
    expect(page.status).toBe(200);
    expect(page.data).toContain('Email confirmed');
    expect(page.headers.get('cache-control')).toBe('no-store');
    expect((await call('GET', '/api/me', undefined, token)).data.emailVerified).toBe(true);
    expect((await call('PUT', '/api/rooms/a', { title: 'A', blocks: [] }, token)).status).toBe(200);
    // A link works once.
    expect((await call('GET', `/verify?token=${linkToken(world.mails[1])}`)).status).toBe(400);
    expect((await call('POST', '/api/login', { id: 'mira', password: 'correct horse' })).data.emailVerified).toBe(true);
  });

  it('a confirmation link stops working after two days, and a failed send is reported as failed', async () => {
    const { call, world } = make({ MAIL_FROM: 'hello@ghast.test' });
    await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse' });
    world.t += 49 * HOUR;
    expect((await call('POST', '/api/verify', { token: linkToken(world.mails[0]) })).status).toBe(400);
    world.mailFails = true;
    const made = await call('POST', '/api/signup', { handle: 'jon', email: 'jon@example.com', password: 'correct horse' });
    expect(made.status).toBe(201);
    expect(made.data.mail).toBe('failed');
    expect((await call('POST', '/api/verify/send', {}, made.data.token)).status).toBe(502);
  });

  it('resets a password from an emailed link, once, and signs every device out', async () => {
    const { call, join, world } = make({ MAIL_FROM: 'hello@ghast.test' });
    const old = await join('mira');
    world.mails.length = 0;
    // The answer is the same for an address nobody has, and nothing is sent to it.
    const nobody = await call('POST', '/api/password/forgot', { email: 'nobody@example.com' });
    const asked = await call('POST', '/api/password/forgot', { email: 'MIRA@example.com' });
    expect(nobody.status).toBe(200);
    expect(nobody.data).toEqual(asked.data);
    expect(world.mails.map(m => m.to)).toEqual(['mira@example.com']);
    const token = linkToken(world.mails[0]);
    expect(world.mails[0].text).toContain('https://ghast.test/reset?token=');
    expect((await call('POST', '/api/password/reset', { token, password: 'short' })).status).toBe(400);
    expect((await call('POST', '/api/password/reset', { token: 'nonsense', password: 'battery staple' })).status).toBe(400);
    expect((await call('POST', '/api/password/reset', { token, password: 'battery staple' })).status).toBe(200);
    expect((await call('GET', '/api/me', undefined, old)).status).toBe(401);
    expect((await call('POST', '/api/login', { id: 'mira', password: 'correct horse' })).status).toBe(401);
    const back = await call('POST', '/api/login', { id: 'mira', password: 'battery staple' });
    // Opening a link sent to the address proves it is theirs.
    expect(back.data.emailVerified).toBe(true);
    expect((await call('POST', '/api/password/reset', { token, password: 'another one' })).status).toBe(400);
    // A link is good for an hour.
    await call('POST', '/api/password/forgot', { email: 'mira@example.com' });
    world.t += 61 * 60_000;
    expect((await call('POST', '/api/password/reset', { token: linkToken(world.mails[1]), password: 'another one' })).status).toBe(400);
  });

  it('the link opens a page with a form that changes the password', async () => {
    const { call, join, world } = make({ MAIL_FROM: 'hello@ghast.test' });
    await join('mira');
    await call('POST', '/api/password/forgot', { email: 'mira@example.com' });
    const token = linkToken(world.mails[1]);
    const page = await call('GET', `/reset?token=${token}`);
    expect(page.data).toContain(`name="token" value="${token}"`);
    expect(page.headers.get('content-security-policy')).toContain("form-action 'self'");
    expect(page.headers.get('referrer-policy')).toBe('no-referrer');
    expect(page.headers.get('cache-control')).toBe('no-store');
    const form = 'application/x-www-form-urlencoded';
    const short = await call('POST', '/reset', `token=${token}&password=short`, undefined, form);
    expect(short.status).toBe(400);
    expect(short.data).toContain('at least 8 characters');
    const done = await call('POST', '/reset', `token=${token}&password=${encodeURIComponent('battery staple & more')}`, undefined, form);
    expect(done.status).toBe(200);
    expect(done.data).toContain('Password changed');
    expect((await call('POST', '/api/login', { id: 'mira', password: 'battery staple & more' })).status).toBe(200);
    // Other pages still can't post anywhere.
    expect((await call('GET', '/')).headers.get('content-security-policy')).toContain("form-action 'none'");
  });

  it('limits how often a reset can be asked for', async () => {
    const { call, join, world } = make({ MAIL_FROM: 'hello@ghast.test' }, { rates: { forgotEmail: [2, 3600] } });
    await join('mira');
    world.mails.length = 0;
    for (let i = 0; i < 2; i++) expect((await call('POST', '/api/password/forgot', { email: 'mira@example.com' })).status).toBe(200);
    expect((await call('POST', '/api/password/forgot', { email: 'mira@example.com' })).status).toBe(429);
    expect(world.mails).toHaveLength(2);
  });

  it('sends through Resend over HTTPS when it has a key and a from address', async () => {
    const sent: { url: string; init: RequestInit }[] = [];
    let status = 200;
    const fetcher = (async (url: any, init: any) => { sent.push({ url: String(url), init }); return new Response('{}', { status }); }) as typeof fetch;
    const logs: string[] = [];
    const app = createApp({ ...localEnv(schema), RESEND_API_KEY: 're_secret_key', MAIL_FROM: 'Ghast <hello@ghast.test>' }, { fetch: fetcher, log: l => logs.push(l) });
    const signup = (handle: string) => app(new Request('https://ghast.test/api/signup', { method: 'POST', body: JSON.stringify({ handle, email: `${handle}@example.com`, password: 'correct horse' }) })).then(r => r.json() as any);
    expect((await signup('mira')).mail).toBe('sent');
    expect(sent[0].url).toBe('https://api.resend.com/emails');
    expect((sent[0].init.headers as any).authorization).toBe('Bearer re_secret_key');
    expect(JSON.parse(sent[0].init.body as string)).toMatchObject({ from: 'Ghast <hello@ghast.test>', to: ['mira@example.com'], subject: 'Confirm your email for Ghast' });
    status = 422;
    expect((await signup('jon')).mail).toBe('failed');
    expect(logs.join('\n')).toContain('Resend answered 422');
    expect(logs.join('\n')).not.toContain('re_secret_key');
    // Half a configuration is no configuration.
    expect(resend('k', 'f').configured).toBe(true);
    const half = createApp({ ...localEnv(schema), RESEND_API_KEY: 're_secret_key' }, { fetch: fetcher, log: () => {} });
    expect(await half(new Request('https://ghast.test/api/status')).then(r => r.json())).toMatchObject({ email: false });
  });
});

describe('service: reports, takedowns and limits', () => {
  const published = async (vars: Partial<Env> = {}) => {
    const s = make({ ADMIN_SECRET: 'the admin secret', ...vars });
    const mira = await s.join('mira');
    await s.call('PUT', `/api/files/${hash}`, PNG, mira, 'image/png');
    await s.call('PUT', '/api/rooms/brand', { title: 'Brand', blocks: [{ id: 'b1', title: 'Wordmark', file: hash }] }, mira);
    await s.call('PUT', '/api/rooms/type', { title: 'Type', blocks: [{ id: 't1', title: 'Scale', body: 'Four sizes.' }] }, mira);
    const admin = (method: string, url: string, body?: unknown) => s.call(method, url, body, 'the admin secret');
    return { ...s, mira, admin };
  };

  it('takes a report of a public room, from anyone', async () => {
    const { call, join, admin } = await published();
    expect((await call('POST', '/api/report', { handle: 'mira', slug: 'nothing', reason: 'spam' })).status).toBe(404);
    expect((await call('POST', '/api/report', { handle: 'mira', slug: 'brand', reason: 'because' })).status).toBe(400);
    const anon = await call('POST', '/api/report', { handle: 'mira', slug: 'brand', reason: 'copyright', details: 'That wordmark is mine.', block: 'b1' });
    expect(anon.status).toBe(201);
    await call('POST', '/api/report', { handle: 'Mira', slug: 'brand', reason: 'spam' }, await join('jon'));
    const list = (await admin('GET', '/api/admin/reports')).data.reports;
    expect(list.map((r: any) => [r.reason, r.reporter, r.path, r.block])).toEqual([['spam', 'jon', '/mira/brand', ''], ['copyright', '', '/mira/brand', 'b1']]);
    // The page has a form for people who aren't in the app.
    expect((await call('GET', '/mira/brand')).data).toContain('href="/report/mira/brand"');
    const form = await call('GET', '/report/mira/brand');
    expect(form.data).toContain('<option value="copyright">');
    expect((await call('POST', '/report/mira/brand', 'reason=', undefined, 'application/x-www-form-urlencoded')).status).toBe(400);
    expect((await call('POST', '/report/mira/brand', 'reason=other&details=See+the+second+block', undefined, 'application/x-www-form-urlencoded')).data).toContain('Report sent');
    expect((await call('GET', '/report/mira/nothing')).status).toBe(404);
    const all = (await admin('GET', '/api/admin/reports?limit=2')).data;
    expect(all.reports).toHaveLength(2);
    expect((await admin('GET', `/api/admin/reports?limit=2&cursor=${all.next}`)).data.reports.map((r: any) => r.reason)).toEqual(['copyright']);
    // Dismissing one takes it off the open list.
    expect((await admin('POST', `/api/admin/reports/${anon.data.id}`, { status: 'dismissed' })).status).toBe(200);
    expect((await admin('GET', '/api/admin/reports')).data.reports).toHaveLength(2);
    expect((await admin('GET', '/api/admin/reports?status=dismissed')).data.reports).toHaveLength(1);
  });

  it('limits reports per address', async () => {
    const { call } = await published();
    const s = make({}, { rates: { reportIP: [1, 3600] } });
    await s.call('PUT', '/api/rooms/a', { title: 'A', blocks: [{ id: 'x', body: 'x' }] }, await s.join('mira'));
    expect((await s.call('POST', '/api/report', { handle: 'mira', slug: 'a', reason: 'spam' })).status).toBe(201);
    expect((await s.call('POST', '/api/report', { handle: 'mira', slug: 'a', reason: 'spam' })).status).toBe(429);
    expect((await call('GET', '/api/explore')).status).toBe(200);
  });

  it('keeps the admin addresses shut without the secret', async () => {
    const open = make();
    expect((await open.call('GET', '/api/admin/reports', undefined, 'anything')).status).toBe(404);
    const { call, mira, admin } = await published();
    expect((await call('GET', '/api/admin/reports')).status).toBe(401);
    expect((await call('GET', '/api/admin/reports', undefined, mira)).status).toBe(401);
    expect((await call('POST', '/api/admin/takedown', { handle: 'mira', slug: 'brand' }, 'the admin secre')).status).toBe(401);
    expect((await call('GET', '/api/u/mira/brand')).status).toBe(200);
    expect((await admin('GET', '/api/admin/reports')).status).toBe(200);
    expect((await admin('POST', '/api/admin/takedown', { handle: 'mira', slug: 'nothing' })).status).toBe(404);
    // Guessing is counted.
    const s = make({ ADMIN_SECRET: 'the admin secret' }, { rates: { adminIP: [2, 900] } });
    for (let i = 0; i < 2; i++) expect((await s.call('GET', '/api/admin/reports', undefined, 'guess')).status).toBe(401);
    expect((await s.call('GET', '/api/admin/reports', undefined, 'guess')).status).toBe(429);
  });

  it('takes a room down everywhere, tells only its owner, and can put it back', async () => {
    const { call, mira, admin } = await published();
    await call('POST', '/api/report', { handle: 'mira', slug: 'brand', reason: 'copyright' });
    const down = await admin('POST', '/api/admin/takedown', { handle: 'mira', slug: 'brand', reason: 'Copyright complaint' });
    expect(down.data).toMatchObject({ ok: true, path: '/mira/brand', takenDown: true, filesBlocked: 0 });
    expect((await call('GET', '/api/u/mira/brand')).status).toBe(404);
    expect((await call('GET', '/mira/brand')).status).toBe(410);
    expect((await call('GET', '/api/explore')).data.rooms.map((r: any) => r.slug)).toEqual(['type']);
    const pub = (await call('GET', '/api/u/mira')).data;
    expect(pub.rooms.map((r: any) => r.slug)).toEqual(['type']);
    expect(pub.roomCount).toBe(1);
    expect((await call('GET', '/mira')).data).not.toContain('/mira/brand');
    expect((await call('POST', '/api/report', { handle: 'mira', slug: 'brand', reason: 'spam' })).status).toBe(404);
    expect((await admin('GET', '/api/admin/reports')).data.reports).toHaveLength(0);
    expect((await admin('GET', '/api/admin/reports?status=actioned')).data.reports).toHaveLength(1);
    // The owner is told, and can't publish over it; taking it down themselves still works.
    const me = (await call('GET', '/api/me', undefined, mira)).data;
    expect(me.rooms.find((r: any) => r.slug === 'brand').takenDown.reason).toBe('Copyright complaint');
    const again = await call('PUT', '/api/rooms/brand', { title: 'Brand', blocks: [] }, mira);
    expect(again.status).toBe(403);
    expect(again.data).toMatchObject({ takenDown: true, error: 'This room was taken down: Copyright complaint' });
    // The picture itself is still served: only the room went.
    expect((await call('GET', `/files/${hash}`)).status).toBe(200);
    expect((await admin('POST', '/api/admin/restore', { handle: 'mira', slug: 'brand' })).data.takenDown).toBe(false);
    expect((await call('GET', '/api/u/mira/brand')).status).toBe(200);
  });

  it('can take a room’s pictures with it, for good', async () => {
    const { call, join, mira, admin } = await published();
    const down = await admin('POST', '/api/admin/takedown', { handle: 'mira', slug: 'brand', files: true });
    expect(down.data).toMatchObject({ filesBlocked: 1, filesDeleted: 1 });
    expect((await call('GET', `/files/${hash}`)).status).toBe(404);
    // Nobody can put it back, and no room can use it.
    const jon = await join('jon');
    expect((await call('PUT', `/api/files/${hash}`, PNG, jon, 'image/png')).status).toBe(403);
    expect((await call('POST', '/api/files/missing', { hashes: [hash] }, jon)).data.missing).toEqual([]);
    expect((await call('PUT', '/api/rooms/copy', { title: 'Copy', blocks: [{ id: 'c', file: hash }] }, jon)).status).toBe(403);
    expect((await call('GET', '/api/me', undefined, mira)).data.usage.bytes).toBe(0);
  });

  it('suspends an account: signed out, hidden, and unable to sign in', async () => {
    const { call, join, mira, admin } = await published();
    const jon = await join('jon');
    await call('PUT', '/api/follow/mira', {}, jon);
    expect((await admin('POST', '/api/admin/suspend', { handle: 'mira', reason: 'Spam' })).data).toMatchObject({ handle: 'mira', suspended: true });
    expect((await call('GET', '/api/me', undefined, mira)).status).toBe(401);
    const login = await call('POST', '/api/login', { id: 'mira', password: 'correct horse' });
    expect(login.status).toBe(403);
    expect(login.data.error).toBe('This account is suspended: Spam');
    // A wrong password learns nothing about the suspension.
    expect((await call('POST', '/api/login', { id: 'mira', password: 'wrong horse' })).status).toBe(401);
    expect((await call('GET', '/api/u/mira')).status).toBe(404);
    expect((await call('GET', '/api/u/mira/type')).status).toBe(404);
    expect((await call('GET', '/mira')).status).toBe(410);
    expect((await call('GET', '/api/explore')).data.rooms).toHaveLength(0);
    expect((await call('GET', '/api/following', undefined, jon)).data).toMatchObject({ people: [], rooms: [] });
    await admin('POST', '/api/admin/unsuspend', { handle: 'mira' });
    expect((await call('POST', '/api/login', { id: 'mira', password: 'correct horse' })).status).toBe(200);
    expect((await call('GET', '/api/explore')).data.rooms).toHaveLength(2);
  });

  it('holds an account and a room to their sizes', async () => {
    const one = png(1), two = png(2), three = png(3), four = png(4);
    const { call, join, world } = make({ MAX_ACCOUNT_BYTES: String(one.bytes.length * 2), MAX_ROOM_BYTES: String(one.bytes.length), MAX_ROOMS: '2' });
    const mira = await join('mira');
    const up = (p: { bytes: Uint8Array; hash: string }, token = mira) => call('PUT', `/api/files/${p.hash}`, p.bytes, token, 'image/png');
    expect((await up(one)).status).toBe(200);
    expect((await up(two)).status).toBe(200);
    const full = await up(three);
    expect(full.status).toBe(413);
    expect(full.data.error).toContain('is full');
    // Sending a picture again costs nothing, and someone else's space is their own.
    expect((await up(one)).status).toBe(200);
    expect((await up(three, await join('jon'))).status).toBe(200);
    expect((await call('GET', '/api/me', undefined, mira)).data).toMatchObject({ usage: { bytes: one.bytes.length * 2, rooms: 0 }, limits: { rooms: 2 } });
    // A room over its size is refused whole.
    const big = await call('PUT', '/api/rooms/a', { title: 'A', blocks: [{ id: '1', file: one.hash }, { id: '2', file: two.hash }] }, mira);
    expect(big.status).toBe(413);
    expect((await call('GET', '/api/u/mira/a')).status).toBe(404);
    expect((await call('PUT', '/api/rooms/a', { title: 'A', blocks: [{ id: '1', file: one.hash }] }, mira)).status).toBe(200);
    expect((await call('PUT', '/api/rooms/b', { title: 'B', blocks: [{ id: '2', file: two.hash }] }, mira)).status).toBe(200);
    // Two rooms is the most here; changing one of them is still fine.
    expect((await call('PUT', '/api/rooms/c', { title: 'C', blocks: [] }, mira)).status).toBe(403);
    expect((await call('PUT', '/api/rooms/b', { title: 'B again', blocks: [{ id: '2', file: two.hash }] }, mira)).status).toBe(200);
    // Taking a room down frees its pictures once they are an hour old, and then there is space again.
    await call('DELETE', '/api/rooms/b', undefined, mira);
    expect((await up(four)).status).toBe(413);
    world.t += 2 * HOUR;
    expect((await up(four)).status).toBe(200);
    expect((await call('GET', `/files/${two.hash}`)).status).toBe(404);
    expect((await call('GET', `/files/${one.hash}`)).status).toBe(200);
  });

  it('says how many blocks were left out of a room that is too long', async () => {
    const { call, join } = make();
    const mira = await join('mira');
    const blocks = Array.from({ length: 503 }, (_, i) => ({ id: `b${i}`, body: `Block ${i}` }));
    expect((await call('PUT', '/api/rooms/long', { title: 'Long', blocks }, mira)).data).toMatchObject({ count: 500, dropped: 3 });
    expect((await call('PUT', '/api/rooms/short', { title: 'Short', blocks: blocks.slice(0, 2) }, mira)).data.dropped).toBeUndefined();
  });

  it('deletes an account’s pictures with it, except the ones someone else’s room uses', async () => {
    const one = png(1), two = png(2);
    const { call, join } = make();
    const mira = await join('mira'), jon = await join('jon');
    for (const p of [one, two]) await call('PUT', `/api/files/${p.hash}`, p.bytes, mira, 'image/png');
    await call('PUT', '/api/rooms/a', { title: 'A', blocks: [{ id: '1', file: one.hash }, { id: '2', file: two.hash }] }, mira);
    await call('PUT', '/api/rooms/kept', { title: 'Kept', blocks: [{ id: 'k', file: one.hash, via: { handle: 'mira', slug: 'a', id: '1' } }] }, jon);
    await call('DELETE', '/api/me', undefined, mira);
    expect((await call('GET', `/files/${two.hash}`)).status).toBe(404);
    expect((await call('GET', `/files/${one.hash}`)).status).toBe(200);
    expect((await call('GET', '/api/u/jon/kept')).data.covers).toEqual([one.hash]);
  });
});

describe('service: pages of results', () => {
  const five = async () => {
    const s = make();
    const mira = await s.join('mira');
    for (const n of [1, 2, 3, 4, 5]) await s.call('PUT', `/api/rooms/room-${n}`, { title: `Room ${n}`, blocks: [{ id: 'a', body: 'x' }] }, mira);
    return { ...s, mira };
  };
  const walk = async (call: any, url: string, pick: (d: any) => any[], token?: string) => {
    const got: string[] = [];
    let cursor = '', pages = 0;
    do {
      const { data } = await call('GET', `${url}${url.includes('?') ? '&' : '?'}limit=2${cursor ? `&cursor=${cursor}` : ''}`, undefined, token);
      expect(pick(data).length).toBeLessThanOrEqual(2);
      got.push(...pick(data).map((r: any) => r.slug ?? r.id));
      cursor = data.next ?? ''; pages++;
    } while (cursor && pages < 10);
    return { got, pages };
  };

  it('explore, a profile and the following feed come a page at a time, newest first, with nothing twice', async () => {
    const { call, join } = await five();
    const order = ['room-5', 'room-4', 'room-3', 'room-2', 'room-1'];
    expect(await walk(call, '/api/explore', d => d.rooms)).toEqual({ got: order, pages: 3 });
    expect(await walk(call, '/api/u/mira', d => d.rooms)).toEqual({ got: order, pages: 3 });
    const jon = await join('jon');
    await call('PUT', '/api/follow/mira', {}, jon);
    expect(await walk(call, '/api/following', d => d.rooms, jon)).toEqual({ got: order, pages: 3 });
    // Without a limit the answer is what it always was: everything up to the default, and no marker.
    const all = (await call('GET', '/api/explore')).data;
    expect(all.rooms).toHaveLength(5);
    expect(all.next).toBeUndefined();
    const profile = (await call('GET', '/api/u/mira?limit=2')).data;
    expect(profile).toMatchObject({ roomCount: 5 });
    expect(profile.rooms).toHaveLength(2);
    for (const bad of ['limit=0', 'limit=two', 'limit=1.5', 'cursor=%25%25']) expect((await call('GET', `/api/explore?${bad}`)).status).toBe(400);
    expect((await call('GET', '/api/explore?limit=100000')).data.rooms).toHaveLength(5);
  });

  it('a room changed between pages is not shown twice or lost', async () => {
    const { call, mira } = await five();
    const first = (await call('GET', '/api/explore?limit=2')).data;
    await call('PUT', '/api/rooms/room-1', { title: 'Room 1, changed', blocks: [{ id: 'a', body: 'x' }] }, mira);
    const second = (await call('GET', `/api/explore?limit=10&cursor=${first.next}`)).data;
    expect(second.rooms.map((r: any) => r.slug)).toEqual(['room-3', 'room-2']);
  });

  it('a room’s blocks come all at once unless a page is asked for', async () => {
    const { call, join } = make();
    const mira = await join('mira');
    await call('PUT', '/api/rooms/long', { title: 'Long', blocks: Array.from({ length: 5 }, (_, i) => ({ id: `b${i}`, body: `Block ${i}` })) }, mira);
    const all = (await call('GET', '/api/u/mira/long')).data;
    expect(all.blocks).toHaveLength(5);
    expect(all.next).toBeUndefined();
    expect(await walk(call, '/api/u/mira/long', d => d.blocks)).toEqual({ got: ['b0', 'b1', 'b2', 'b3', 'b4'], pages: 3 });
    const page = (await call('GET', '/api/u/mira/long?limit=2')).data;
    expect(page).toMatchObject({ count: 5, next: '1' });
    expect((await call('GET', '/api/u/mira/long?cursor=x')).status).toBe(400);
  });

  it('the plain pages link to older rooms', async () => {
    const { call } = await five();
    const first = await call('GET', '/?limit=2');
    const next = /href="\?cursor=([^"]+)">Older rooms/.exec(first.data)![1];
    expect(first.data).toContain('/mira/room-5');
    expect(first.data).not.toContain('/mira/room-3');
    expect((await call('GET', `/?limit=2&cursor=${next}`)).data).toContain('/mira/room-3');
    expect((await call('GET', '/')).data).not.toContain('Older rooms');
    expect((await call('GET', '/mira?limit=2')).data).toContain('Older rooms');
  });

  it('lists many rooms with their first pictures in few queries', async () => {
    const env = localEnv(schema);
    let queries = 0;
    // Counts calls to the database as D1 would: each first, all or run, and a batch as one.
    const count = (st: any): any => ({ bind: (...v: unknown[]) => count(st.bind(...v)), first: () => { queries++; return st.first(); }, all: () => { queries++; return st.all(); }, run: () => { queries++; return st.run(); }, exec: () => st.exec() });
    const db = env.DB, counted = { prepare: (sql: string) => count(db.prepare(sql)), batch: (s: any) => { queries++; return db.batch(s); } };
    const app = createApp({ ...env, DB: counted }, { log: () => {} });
    const send = (method: string, url: string, body?: any, token?: string, type = 'application/json') => app(new Request('https://ghast.test' + url, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': type }, body: body instanceof Uint8Array ? body as any : body && JSON.stringify(body) }));
    const { token } = await (await send('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse' })).json() as any;
    await send('PUT', `/api/files/${hash}`, PNG, token, 'image/png');
    for (let n = 0; n < 30; n++) await send('PUT', `/api/rooms/r${n}`, { title: `R${n}`, blocks: Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, file: hash })) }, token);
    queries = 0;
    const { rooms } = await (await send('GET', '/api/explore')).json() as any;
    expect(rooms).toHaveLength(30);
    expect(rooms[0].covers).toHaveLength(6);
    // Workers on the free plan may make fifty calls per request; this used to take one per room.
    expect(queries).toBeLessThanOrEqual(3);
    queries = 0;
    await send('PUT', '/api/rooms/big', { title: 'Big', blocks: Array.from({ length: 200 }, (_, i) => ({ id: `b${i}`, file: hash })) }, token);
    expect(queries).toBeLessThanOrEqual(8);
  });
});

describe('service: migrations', () => {
  const shape = async (db: ReturnType<typeof sqliteDB>) => {
    const all = async (sql: string) => (await db.prepare(sql).all<any>()).results;
    const out: Record<string, unknown> = {};
    for (const { name, type } of await all("SELECT name, type FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name")) {
      out[name] = type === 'table' ? (await all(`PRAGMA table_info(${name})`)).map(c => `${c.name} ${c.type} ${c.notnull} ${c.dflt_value} ${c.pk}`).sort()
        : (await all(`PRAGMA index_info(${name})`)).map(c => c.name);
    }
    return out;
  };

  it('splits a file into statements, leaving comments out', () => {
    expect(statements('-- why\nCREATE TABLE a (x TEXT);\n  -- more\nCREATE INDEX i\n  ON a (x);\n\n')).toEqual(['CREATE TABLE a (x TEXT)', 'CREATE INDEX i\n  ON a (x)']);
  });

  it('the numbered files build the same database as schema.sql, which marks them all as applied', async () => {
    expect(migrations.map(m => m.id)).toEqual([...migrations.map(m => m.id)].sort());
    expect(migrations.length).toBeGreaterThanOrEqual(2);
    const stepped = sqliteDB(':memory:', ''), whole = sqliteDB(':memory:', schema);
    expect(await migrate(stepped, migrations)).toEqual(migrations.map(m => m.id));
    expect(await shape(stepped)).toEqual(await shape(whole));
    expect(await migrate(whole, migrations)).toEqual([]);
    expect(await migrate(stepped, migrations)).toEqual([]);
  });

  it('brings a database from before migrations up to date without losing what is in it', async () => {
    // The first deployed service: the tables of 0001, no record of any migration, people already signed in.
    const db = sqliteDB(':memory:', migrations[0].sql);
    await db.prepare("INSERT INTO users (id, handle, email, pass, created_at) VALUES ('u1', 'mira', 'mira@example.com', 'x', '2026-11-01T00:00:00.000Z')").run();
    await db.prepare("INSERT INTO sessions (token_hash, user_id, created_at) VALUES ('h1', 'u1', '2026-11-01T00:00:00.000Z')").run();
    expect(await migrate(db, migrations)).toEqual(migrations.map(m => m.id));
    expect(await db.prepare('SELECT expires_at FROM sessions').first()).toEqual({ expires_at: '2027-01-30T00:00:00.000Z' });
    expect(await db.prepare('SELECT handle, email_verified_at, suspended_at FROM users').first()).toEqual({ handle: 'mira', email_verified_at: null, suspended_at: null });
    // And the service runs on it.
    const app = createApp({ DB: db, FILES: localEnv(schema).FILES }, { log: () => {} });
    expect((await app(new Request('https://ghast.test/api/u/mira'))).status).toBe(200);
  });

  it('a migration that fails changes nothing and is tried again next time', async () => {
    const db = sqliteDB(':memory:', '');
    const bad = [{ id: '0001_a', sql: 'CREATE TABLE a (x TEXT);' }, { id: '0002_b', sql: 'CREATE TABLE b (x TEXT); INSERT INTO nowhere VALUES (1);' }, { id: '0003_c', sql: 'CREATE TABLE c (x TEXT);' }];
    await expect(migrate(db, bad)).rejects.toThrow('Migration 0002_b failed');
    const tables = async () => (await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all<any>()).results.map(r => r.name);
    expect(await tables()).toEqual(['_migrations', 'a']);
    bad[1].sql = 'CREATE TABLE b (x TEXT);';
    expect(await migrate(db, bad)).toEqual(['0002_b', '0003_c']);
    expect(await tables()).toEqual(['_migrations', 'a', 'b', 'c']);
  });
});

describe('service: the log', () => {
  it('writes one line per request with no passwords, tokens, addresses or email addresses in it', async () => {
    const { call, world } = make({ MAIL_FROM: 'hello@ghast.test', ADMIN_SECRET: 'the admin secret' });
    const ip = { 'cf-connecting-ip': '203.0.113.7' };
    const made = await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse' }, undefined, 'application/json', ip);
    await call('POST', '/api/login', { id: 'mira@example.com', password: 'wrong horse' }, undefined, 'application/json', ip);
    await call('GET', '/api/me', undefined, made.data.token, 'application/json', ip);
    await call('POST', '/api/password/forgot', { email: 'mira@example.com' }, undefined, 'application/json', ip);
    const verify = linkToken(world.mails[0]), reset = linkToken(world.mails[1]);
    await call('GET', `/verify?token=${verify}`, undefined, undefined, 'application/json', ip);
    await call('POST', '/reset', `token=${reset}&password=battery+staple`, undefined, 'application/x-www-form-urlencoded', ip);
    await call('GET', '/api/admin/reports', undefined, 'the admin secret', 'application/json', ip);
    await call('GET', '/api/nothing', undefined, undefined, 'application/json', ip);
    const lines = world.logs.map(l => JSON.parse(l));
    expect(lines.map(l => `${l.method} ${l.path} ${l.status}`)).toEqual(['POST /api/signup 201', 'POST /api/login 401', 'GET /api/me 200', 'POST /api/password/forgot 200', 'GET /verify 200', 'POST /reset 200', 'GET /api/admin/reports 200', 'GET /api/nothing 404']);
    expect(lines[2].user).toBe('mira');
    expect(lines[6].user).toBe('admin');
    expect(lines[0].user).toBeUndefined();
    expect(lines.every(l => /^[a-f0-9]{12}$/.test(l.ip) && typeof l.ms === 'number' && !isNaN(Date.parse(l.t)))).toBe(true);
    const everything = world.logs.join('\n');
    for (const secret of ['correct horse', 'wrong horse', 'battery', made.data.token, verify, reset, 'the admin secret', 'mira@example.com', '203.0.113.7']) expect(everything).not.toContain(secret);
  });

  it('an unexpected failure is logged by its message and answered without detail', async () => {
    const env = localEnv(schema), logs: string[] = [];
    const app = createApp({ ...env, DB: { ...env.DB, prepare: () => { throw new Error('the database fell over'); } } }, { log: l => logs.push(l) });
    const r = await app(new Request('https://ghast.test/api/explore'));
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ error: 'Something went wrong on our side.' });
    expect(logs.map(l => JSON.parse(l))).toMatchObject([{ level: 'error', path: '/api/explore', error: 'the database fell over' }, { path: '/api/explore', status: 500 }]);
    expect((await app(new Request('https://ghast.test/%E0%A4%A'))).status).toBe(400);
  });
});

describe('service: the public pages', () => {
  /** mira with a room of three blocks (a picture, a decision in words, a picture with a link), and jon, who connected the first. */
  const town = async (vars: Partial<Env> = {}, opts: Options = {}) => {
    const s = make(vars, opts), mira = await s.join('mira'), jon = await s.join('jon');
    await s.call('PATCH', '/api/me', { name: 'Example designer', bio: 'Brand & type.' }, mira);
    const two = png(2);
    for (const f of [{ bytes: PNG, hash }, two]) await s.call('PUT', `/api/files/${f.hash}`, f.bytes, mira, 'image/png');
    await s.call('PUT', '/api/rooms/brand', { title: 'Brand <guidelines>', note: 'The rules as they stand.', blocks: [
      { id: 'b1', title: 'Wordmark', why: 'Lowercase, "always".', kind: 'capture', file: hash, w: 1200, h: 700, madeAt: '2026-03-01T10:00:00Z', project: 'Halden' },
      { id: 'b2', title: 'No centred text', kind: 'decision', body: 'Set it left.\u0007', why: 'It read like an invitation.', madeAt: '2026-03-03T10:00:00Z' },
      { id: 'b 3', title: 'Scale', kind: 'capture', file: two.hash, link: 'https://example.com/scale?a=1&b=2', madeAt: '2026-03-02T10:00:00Z' },
    ] }, mira);
    await s.call('PUT', '/api/rooms/notes', { title: 'Notes', blocks: [{ id: 'n1', title: 'Voice', body: 'Say what it does.', madeAt: '2026-03-04T10:00:00Z' }] }, mira);
    await s.call('PUT', '/api/rooms/kept', { title: 'Kept', blocks: [{ id: 'k1', title: 'Wordmark', file: hash, via: { handle: 'mira', slug: 'brand', id: 'b1' }, madeAt: '2026-03-05T10:00:00Z' }] }, jon);
    return { ...s, mira, jon, two };
  };
  const meta = (page: string, name: string) => new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`).exec(page)?.[1];

  it('a block has a page of its own: the picture, the why, where it sits in the room, and who connected it', async () => {
    const { call } = await town();
    const page = await call('GET', '/mira/brand/b1');
    expect(page.status).toBe(200);
    expect(page.data).toContain(`<img src="/files/${hash}" alt="Wordmark" width="1200" height="700">`);
    expect(page.data).toContain('<p class="why">Lowercase, &quot;always&quot;.</p>');
    expect(page.data).toContain('1 of 3');
    // No way back from the first block; the way on is to the second.
    expect(page.data).not.toContain('rel="prev"');
    expect(page.data).toContain('href="/mira/brand/b2" rel="next"');
    // Jon connected it to a room of his own, and his copy says where it came from.
    expect(page.data).toContain('<a href="/jon/kept/k1"><span>Kept</span>');
    expect((await call('GET', '/jon/kept/k1')).data).toContain('First kept by</dt><dd><a href="/mira/brand/b1">@mira</a>');
    // An id with a space in it still has an address, and the room links to every block's page.
    const last = await call('GET', '/mira/brand/b%203');
    expect(last.data).toContain('3 of 3');
    expect(last.data).toContain('href="/mira/brand/b2" rel="prev"');
    expect(last.data).toContain('href="https://example.com/scale?a=1&amp;b=2" rel="nofollow noopener"');
    const room = (await call('GET', '/mira/brand')).data;
    for (const to of ['/mira/brand/b1', '/mira/brand/b2', '/mira/brand/b%203']) expect(room).toContain(`href="${to}"`);
    // A block of words shows the words.
    expect((await call('GET', '/mira/brand/b2')).data).toContain('Set it left.');
    expect((await call('GET', '/mira/brand/nothing')).status).toBe(404);
    expect((await call('GET', '/mira/brand/b1/more')).status).toBe(404);
  });

  it('a connection from a room that was taken down is not shown', async () => {
    const { call } = await town({ ADMIN_SECRET: 'the-secret' });
    await call('POST', '/api/admin/takedown', { handle: 'jon', slug: 'kept' }, 'the-secret');
    const page = (await call('GET', '/mira/brand/b1')).data;
    expect(page).not.toContain('/jon/kept');
    expect(page).toContain('Nobody else has connected this');
  });

  it('rooms, profiles and blocks describe themselves to link previews, with a real picture and absolute addresses', async () => {
    const { call, two } = await town({ PUBLIC_URL: 'https://rooms.example/' });
    const block = (await call('GET', '/mira/brand/b1')).data;
    expect(meta(block, 'og:title')).toBe('Wordmark · Brand &lt;guidelines&gt; · Example designer');
    expect(meta(block, 'og:description')).toBe('Lowercase, &quot;always&quot;.');
    expect(meta(block, 'og:type')).toBe('article');
    expect(meta(block, 'og:url')).toBe('https://rooms.example/mira/brand/b1');
    expect(meta(block, 'og:image')).toBe(`https://rooms.example/files/${hash}`);
    expect(meta(block, 'og:image:width')).toBe('1200');
    expect(meta(block, 'twitter:card')).toBe('summary_large_image');
    expect(meta(block, 'twitter:image')).toBe(`https://rooms.example/files/${hash}`);
    expect(block).toContain('<link rel="canonical" href="https://rooms.example/mira/brand/b1">');
    const room = (await call('GET', '/mira/brand')).data;
    expect(meta(room, 'og:image')).toBe(`https://rooms.example/files/${hash}`);
    expect(meta(room, 'og:description')).toBe('The rules as they stand.');
    expect(room).toContain('<link rel="alternate" type="application/rss+xml" title="Brand &lt;guidelines&gt; · Example designer" href="https://rooms.example/mira/brand/feed.xml">');
    expect(room).toContain('type="application/feed+json"');
    const profile = (await call('GET', '/mira')).data;
    expect(meta(profile, 'og:type')).toBe('profile');
    expect(meta(profile, 'og:description')).toBe('Brand &amp; type.');
    // The newest room has no picture, so the preview is the first picture of the next one that has.
    expect(meta(profile, 'og:image')).toBe(`https://rooms.example/files/${hash}`);
    expect(profile).toContain('href="https://rooms.example/mira/feed.xml"');
    // Words only, and no card to fall back on: a small preview, and no picture claimed.
    const words = (await call('GET', '/mira/notes/n1')).data;
    expect(meta(words, 'og:image')).toBeUndefined();
    expect(meta(words, 'twitter:card')).toBe('summary');
    expect(meta(words, 'og:description')).toBe('Say what it does.');
    expect(two.hash).not.toBe(hash);
  });

  it('with the website’s files it serves its fonts, icon and preview card, and falls back to the card', async () => {
    const assets = { '/fonts/allo-variable.woff2': { body: new Uint8Array([1, 2, 3]), type: 'font/woff2' }, '/og.png': { body: PNG, type: 'image/png' }, '/favicon.svg': { body: new TextEncoder().encode('<svg/>'), type: 'image/svg+xml' } };
    const { call } = await town({}, { assets });
    const font = await call('GET', '/fonts/allo-variable.woff2');
    expect(font.headers.get('content-type')).toBe('font/woff2');
    expect(font.headers.get('cache-control')).toContain('immutable');
    expect((await call('GET', '/og.png')).headers.get('content-type')).toBe('image/png');
    const words = (await call('GET', '/mira/notes/n1')).data;
    expect(words).toContain('@font-face');
    expect(words).toContain('<link rel="icon" href="/favicon.svg"');
    expect(meta(words, 'og:image')).toBe('https://ghast.test/og.png');
    expect(meta(words, 'twitter:card')).toBe('summary_large_image');
    // Without them a page asks for none of it.
    const bare = (await (await town()).call('GET', '/mira/notes/n1')).data;
    expect(bare).not.toContain('@font-face');
    expect(bare).not.toContain('favicon');
    expect((await (await town()).call('GET', '/fonts/allo-variable.woff2')).status).toBe(404);
  });

  it('the files the Worker bundles are where it looks for them', () => {
    const found = readAssets(path.join(__dirname, '..', '..', 'site', 'public'));
    expect(Object.keys(found).sort()).toEqual(['/favicon.svg', '/fonts/allo-variable.woff2', '/fonts/inter-variable.woff2', '/fonts/newsreader-italic-variable.woff2', '/fonts/newsreader-variable.woff2', '/fonts/paper-mono.woff2', '/og.png']);
    const worker = fs.readFileSync(path.join(__dirname, '..', 'service', 'src', 'worker.ts'), 'utf8');
    for (const p of Object.keys(found)) { expect(worker).toContain(`site/public${p}'`); expect(worker).toContain(`'${p}':`); }
    for (const m of migrations) expect(worker).toContain(`migrations/${m.id}.sql`);
  });

  it('links to the website only when it knows where the website is', async () => {
    const alone = (await (await town()).call('GET', '/mira/brand')).data;
    expect(alone).not.toContain('Download');
    expect(alone).toContain('<a class="brand" href="/"');
    const withSite = (await (await town({ SITE_URL: 'https://ghast.example/' })).call('GET', '/mira/brand')).data;
    for (const to of ['https://ghast.example/download/', 'https://ghast.example/manifesto/', 'https://ghast.example/privacy/', 'https://ghast.example/terms/']) expect(withSite).toContain(`href="${to}"`);
    // Only a web address counts.
    expect((await (await town({ SITE_URL: 'javascript:alert(1)' })).call('GET', '/mira/brand')).data).not.toContain('javascript:');
  });

  it('every page keeps the strict policy: no scripts, nothing from elsewhere', async () => {
    const { call } = await town();
    for (const to of ['/', '/mira', '/mira/brand', '/mira/brand/b1', '/nobody', '/report/mira/brand']) {
      const page = await call('GET', to);
      expect(page.headers.get('content-security-policy')).toBe(`default-src 'none'; img-src 'self'; media-src 'self'; font-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action ${to.startsWith('/report') ? "'self'" : "'none'"}; frame-ancestors 'none'`);
      expect(page.data).not.toMatch(/<script|<link rel="stylesheet"|\son[a-z]+=|url\(["']?https?:/i);
      expect(page.data).not.toMatch(/<img[^>]+src="(?!\/files\/)/);
    }
  });

  it('a room has a JSON feed and an RSS feed, newest first', async () => {
    const { call, two } = await town({ PUBLIC_URL: 'https://rooms.example' });
    const res = await call('GET', '/mira/brand/feed.json');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/feed+json; charset=utf-8');
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    const feed = res.data;
    expect(feed).toMatchObject({ version: 'https://jsonfeed.org/version/1.1', title: 'Brand <guidelines> · Example designer', description: 'The rules as they stand.', home_page_url: 'https://rooms.example/mira/brand', feed_url: 'https://rooms.example/mira/brand/feed.json', authors: [{ name: 'Example designer', url: 'https://rooms.example/mira' }] });
    expect(feed.items.map((i: any) => i.title)).toEqual(['No centred text', 'Scale', 'Wordmark']);
    expect(feed.items[2]).toMatchObject({ id: 'https://rooms.example/mira/brand/b1', url: 'https://rooms.example/mira/brand/b1', image: `https://rooms.example/files/${hash}`, summary: 'Lowercase, "always".', date_published: '2026-03-01T10:00:00.000Z', tags: ['Brand <guidelines>'] });
    expect(feed.items[2].content_html).toBe(`<p><img src="https://rooms.example/files/${hash}" alt="Wordmark" width="1200" height="700"></p><p><em>Lowercase, &quot;always&quot;.</em></p>`);
    expect(feed.items[1]).toMatchObject({ url: 'https://rooms.example/mira/brand/b%203', external_url: 'https://example.com/scale?a=1&b=2' });

    const rss = await call('GET', '/mira/brand/feed.xml');
    expect(rss.headers.get('content-type')).toBe('application/rss+xml; charset=utf-8');
    expect(rss.data.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"')).toBe(true);
    expect(rss.data).toContain('<title>Brand &lt;guidelines&gt; · Example designer</title>');
    expect(rss.data).toContain('<atom:link href="https://rooms.example/mira/brand/feed.xml" rel="self" type="application/rss+xml"/>');
    expect(rss.data).toContain('<guid isPermaLink="true">https://rooms.example/mira/brand/b1</guid>');
    expect(rss.data).toContain('<pubDate>Sun, 01 Mar 2026 10:00:00 GMT</pubDate>');
    expect(rss.data).toContain(`<enclosure url="https://rooms.example/files/${two.hash}" type="image/png" length="${PNG.length + 1}"/>`);
    // What a reader shows is HTML, escaped once more to sit inside XML; a control character XML can't hold is dropped.
    expect(rss.data).toContain('&lt;p&gt;&lt;em&gt;It read like an invitation.&lt;/em&gt;&lt;/p&gt;&lt;p&gt;Set it left.&lt;/p&gt;');
    expect(rss.data).not.toMatch(/[\u0000-\u0008]/);
    expect((rss.data.match(/<item>/g) ?? []).length).toBe(3);
    expect((rss.data.match(/<\/item>/g) ?? []).length).toBe(3);
  });

  it('a person has feeds of everything they have made public, and a feed stops with its room', async () => {
    const { call, mira } = await town({ ADMIN_SECRET: 'the-secret' });
    const feed = (await call('GET', '/mira/feed.json')).data;
    expect(feed).toMatchObject({ title: 'Example designer on Ghast', description: 'Brand & type.', home_page_url: 'https://ghast.test/mira', feed_url: 'https://ghast.test/mira/feed.json' });
    expect(feed.items.map((i: any) => i.url)).toEqual(['https://ghast.test/mira/notes/n1', 'https://ghast.test/mira/brand/b2', 'https://ghast.test/mira/brand/b%203', 'https://ghast.test/mira/brand/b1']);
    expect((await call('GET', '/mira/feed.xml')).data).toContain('<link>https://ghast.test/mira/notes/n1</link>');
    expect((await call('GET', '/nobody/feed.json')).status).toBe(404);
    expect((await call('GET', '/mira/nothing/feed.xml')).status).toBe(404);
    // A room taken down leaves the person's feed, and its own feed is gone.
    await call('POST', '/api/admin/takedown', { handle: 'mira', slug: 'brand' }, 'the-secret');
    expect((await call('GET', '/mira/feed.json')).data.items.map((i: any) => i.title)).toEqual(['Voice']);
    expect((await call('GET', '/mira/brand/feed.json')).status).toBe(410);
    await call('DELETE', '/api/rooms/notes', undefined, mira);
    expect((await call('GET', '/mira/notes/feed.xml')).status).toBe(410);
    expect((await call('GET', '/mira/feed.json')).data.items).toEqual([]);
  });

  it('a feed holds the sixty newest blocks', async () => {
    const { call, join } = make(), mira = await join('mira');
    const blocks = Array.from({ length: 70 }, (_, i) => ({ id: `b${i}`, title: `Block ${i}`, body: 'x', madeAt: new Date(START + i * HOUR).toISOString() }));
    await call('PUT', '/api/rooms/long', { title: 'Long', blocks }, mira);
    const items = (await call('GET', '/mira/long/feed.json')).data.items;
    expect(items).toHaveLength(60);
    expect(items[0].title).toBe('Block 69');
  });

  it('lists every public room and its owner in sitemap.xml, and says in robots.txt where that is', async () => {
    const { call, jon } = await town({ PUBLIC_URL: 'https://rooms.example', ADMIN_SECRET: 'the-secret' });
    await call('PUT', '/api/rooms/empty', { title: 'Empty', blocks: [] }, jon);
    const map = await call('GET', '/sitemap.xml');
    expect(map.headers.get('content-type')).toBe('application/xml; charset=utf-8');
    const locs = [...map.data.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m: RegExpMatchArray) => m[1]);
    expect(locs.sort()).toEqual(['https://rooms.example/', 'https://rooms.example/jon', 'https://rooms.example/jon/kept', 'https://rooms.example/mira', 'https://rooms.example/mira/brand', 'https://rooms.example/mira/notes']);
    expect(map.data).toMatch(/<loc>https:\/\/rooms\.example\/mira\/brand<\/loc><lastmod>2026-12-01T09:00:0\d\.\d+Z<\/lastmod>/);
    await call('POST', '/api/admin/suspend', { handle: 'jon' }, 'the-secret');
    expect((await call('GET', '/sitemap.xml')).data).not.toContain('/jon');
    const robots = await call('GET', '/robots.txt');
    expect(robots.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(robots.data).toContain('Sitemap: https://rooms.example/sitemap.xml');
    expect(robots.data).toContain('Disallow: /api/');
    expect(robots.data).toContain('Disallow: /reset');
  });

  it('answers 404 where nothing was ever public and 410 where something was, with a page for each', async () => {
    const { call, mira, jon } = await town({ ADMIN_SECRET: 'the-secret' });
    const never = await call('GET', '/mira/never');
    expect(never.status).toBe(404);
    expect(never.data).toContain('Nothing kept here.');
    expect(never.data).toContain('<meta name="robots" content="noindex">');
    expect(never.headers.get('x-robots-tag')).toBe('noindex');
    expect(never.headers.get('cache-control')).toBe('no-cache');
    expect((await call('GET', '/nobody')).status).toBe(404);
    expect((await call('GET', '/a/b/c/d')).status).toBe(404);

    // Unpublished by its owner: the room, its blocks and its report form are gone. Publishing again brings it back.
    await call('DELETE', '/api/rooms/notes', undefined, mira);
    const gone = await call('GET', '/mira/notes');
    expect(gone.status).toBe(410);
    expect(gone.data).toContain('It isn’t now.');
    expect(gone.headers.get('cache-control')).toBe('no-cache');
    expect((await call('GET', '/mira/notes/n1')).status).toBe(410);
    expect((await call('GET', '/report/mira/notes')).status).toBe(410);
    // The API keeps answering 404, as the app expects.
    expect((await call('GET', '/api/u/mira/notes')).status).toBe(404);
    await call('PUT', '/api/rooms/notes', { title: 'Notes', blocks: [{ id: 'n1', title: 'Voice' }] }, mira);
    expect((await call('GET', '/mira/notes')).status).toBe(200);

    // Taken down by Ghast reads the same as unpublished: the page doesn't say which.
    await call('POST', '/api/admin/takedown', { handle: 'mira', slug: 'brand', reason: 'copyright' }, 'the-secret');
    const down = await call('GET', '/mira/brand/b1');
    expect(down.status).toBe(410);
    expect(down.data).not.toContain('copyright');
    expect(down.data).toBe(gone.data);

    // A suspended account is gone with all its addresses; a deleted one leaves nothing behind, not even that.
    await call('DELETE', '/api/rooms/kept', undefined, jon);
    await call('POST', '/api/admin/suspend', { handle: 'jon' }, 'the-secret');
    expect((await call('GET', '/jon')).status).toBe(410);
    expect((await call('GET', '/jon/anything')).status).toBe(410);
    await call('DELETE', '/api/rooms/notes', undefined, mira);
    await call('DELETE', '/api/me', undefined, mira);
    expect((await call('GET', '/mira/notes')).status).toBe(404);
    expect((await call('GET', '/mira')).status).toBe(404);
  });

  it('caches pages briefly, feeds a little longer and pictures for good, and answers 304 when nothing changed', async () => {
    const { call, mira } = await town();
    const page = await call('GET', '/mira/brand');
    expect(page.headers.get('cache-control')).toBe('public, max-age=60, stale-while-revalidate=300');
    const etag = page.headers.get('etag')!;
    expect(etag).toMatch(/^"[a-f0-9]{20}"$/);
    const again = await call('GET', '/mira/brand', undefined, undefined, undefined, { 'if-none-match': `W/${etag}` });
    expect(again.status).toBe(304);
    expect(again.data).toBe('');
    expect(again.headers.get('etag')).toBe(etag);
    // Once the room changes, so does its tag.
    await call('PUT', '/api/rooms/brand', { title: 'Brand', blocks: [{ id: 'b1', title: 'Wordmark', file: hash }] }, mira);
    const changed = await call('GET', '/mira/brand', undefined, undefined, undefined, { 'if-none-match': etag });
    expect(changed.status).toBe(200);
    expect(changed.headers.get('etag')).not.toBe(etag);

    expect((await call('GET', '/mira/brand/b1')).headers.get('cache-control')).toBe('public, max-age=60, stale-while-revalidate=300');
    const feed = await call('GET', '/mira/feed.xml');
    expect(feed.headers.get('cache-control')).toBe('public, max-age=300, stale-while-revalidate=3600');
    expect((await call('GET', '/mira/feed.xml', undefined, undefined, undefined, { 'if-none-match': feed.headers.get('etag')! })).status).toBe(304);
    expect((await call('GET', '/sitemap.xml')).headers.get('cache-control')).toBe('public, max-age=3600');
    expect((await call('GET', '/robots.txt')).headers.get('etag')).toBeTruthy();

    const file = await call('GET', `/files/${hash}`);
    expect(file.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(file.headers.get('etag')).toBe(`"${hash}"`);
    expect((await call('GET', `/files/${hash}`, undefined, undefined, undefined, { 'if-none-match': `"${hash}"` })).status).toBe(304);

    // Forms, and anything from the API, are never kept; a page of older rooms isn't for search engines.
    expect((await call('GET', '/report/mira/brand')).headers.get('cache-control')).toBe('no-store');
    expect((await call('GET', '/reset?token=x')).headers.get('etag')).toBeNull();
    expect((await call('GET', '/api/explore')).headers.get('etag')).toBeNull();
    const first = (await call('GET', '/?limit=1')).data;
    expect(first).toContain('<link rel="canonical" href="https://ghast.test/">');
    const older = (await call('GET', `/?limit=1&cursor=${/\?cursor=([^"]+)"/.exec(first)![1]}`)).data;
    expect(older).toContain('<meta name="robots" content="noindex">');
    expect(older).not.toContain('rel="canonical"');
  });

  it('a picture that was blocked is not answered from a browser’s copy', async () => {
    const { call } = await town({ ADMIN_SECRET: 'the-secret' });
    await call('POST', '/api/admin/takedown', { handle: 'mira', slug: 'brand', files: true }, 'the-secret');
    expect((await call('GET', `/files/${hash}`, undefined, undefined, undefined, { 'if-none-match': `"${hash}"` })).status).toBe(404);
  });

  it('new handles cannot shadow the addresses the pages use', async () => {
    const call = fresh();
    for (const handle of ['fonts', 'feed', 'download']) expect((await call('POST', '/api/signup', { handle, email: `${handle}@example.com`, password: 'correct horse' })).status).toBe(400);
  });
});

describe('service: as an attacker', () => {
  it('stops admin guesses once the limit is reached, a right guess included', async () => {
    const s = make({ ADMIN_SECRET: 'the admin secret' }, { rates: { adminIP: [2, 900] } });
    for (let i = 0; i < 2; i++) expect((await s.call('GET', '/api/admin/reports', undefined, `guess ${i}`)).status).toBe(401);
    // Before this, the limit only changed what a wrong guess was told: the right one still got in.
    expect((await s.call('GET', '/api/admin/reports', undefined, 'the admin secret')).status).toBe(429);
    // Another address is not locked out by it, and the window ends.
    expect((await s.call('GET', '/api/admin/reports', undefined, 'the admin secret', 'application/json', { 'cf-connecting-ip': '203.0.113.9' })).status).toBe(200);
    s.world.t += 901_000;
    expect((await s.call('GET', '/api/admin/reports', undefined, 'the admin secret')).status).toBe(200);
  });

  it('stores a picture as what its bytes are, and refuses what is not a picture', async () => {
    const { call, join } = make();
    const token = await join('mira');
    const put = (bytes: Uint8Array, type: string) => call('PUT', `/api/files/${createHash('sha256').update(bytes).digest('hex')}`, bytes, token, type);
    const page = new TextEncoder().encode('<!doctype html><script>alert(1)</script>');
    const refused = await put(page, 'image/png');
    expect(refused.status).toBe(415);
    expect(refused.data.notAPicture).toBe(true);
    expect((await call('GET', `/files/${createHash('sha256').update(page).digest('hex')}`)).status).toBe(404);
    // A PNG sent as a JPEG is kept, and served as the PNG it is.
    expect((await put(PNG, 'image/jpeg')).status).toBe(200);
    const got = await call('GET', `/files/${hash}`);
    expect(got.headers.get('content-type')).toBe('image/png');
    expect(got.headers.get('x-content-type-options')).toBe('nosniff');
    expect(got.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
    for (const [bytes, type] of [[[0xff, 0xd8, 0xff, 0xe0, 1], 'image/jpeg'], [[...Buffer.from('GIF89a'), 1], 'image/gif'], [[...Buffer.from('RIFF\0\0\0\0WEBPVP8 '), 1], 'image/webp']] as [number[], string][]) {
      const b = Uint8Array.from(bytes);
      expect((await put(b, 'image/png')).status).toBe(200);
      expect((await call('GET', `/files/${createHash('sha256').update(b).digest('hex')}`)).headers.get('content-type')).toBe(type);
    }
    expect(pictureType(new TextEncoder().encode('RIFF....WAVE'))).toBeNull();
    expect(pictureType(new Uint8Array(0))).toBeNull();
  });

  it('stops reading a body that is too big, whatever its Content-Length says', async () => {
    const { env } = make();
    const app = createApp(env, { log: () => {} });
    const token = (await (await app(new Request('https://ghast.test/api/signup', { method: 'POST', body: JSON.stringify({ handle: 'mira', email: 'mira@example.com', password: 'correct horse' }) }))).json() as any).token;
    // A stream with no end and no length: the service must give up by itself.
    let sent = 0, cancelled = false;
    const endless = () => new ReadableStream<Uint8Array>({ pull(c) { sent += 1 << 20; c.enqueue(new Uint8Array(1 << 20)); }, cancel() { cancelled = true; } });
    const big = await app(new Request(`https://ghast.test/api/files/${hash}`, { method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': 'image/png' }, body: endless(), duplex: 'half' } as RequestInit));
    expect(big.status).toBe(413);
    expect(cancelled).toBe(true);
    expect(sent).toBeLessThan(14 << 20);
    sent = 0; cancelled = false;
    const words = await app(new Request('https://ghast.test/api/login', { method: 'POST', body: endless(), duplex: 'half' } as RequestInit));
    expect(words.status).toBe(413);
    expect(sent).toBeLessThan(7 << 20);
  });

  it('never puts what the account’s maker typed into an email', async () => {
    const { call, world } = make({ MAIL_FROM: 'Ghast <hello@ghast.test>' });
    // An account made with someone else's address, named to look like a message from Ghast.
    const lure = 'Your account is locked. Go to https://evil.example/unlock';
    await call('POST', '/api/signup', { handle: 'mira', email: 'victim@example.com', password: 'correct horse', name: lure });
    await call('POST', '/api/password/forgot', { email: 'victim@example.com' });
    expect(world.mails).toHaveLength(2);
    for (const m of world.mails) {
      expect(m.to).toBe('victim@example.com');
      expect(m.text).not.toContain('evil.example');
      expect(m.text).toContain('@mira');
      expect(m.text.match(/https?:\/\/\S+/g)).toEqual([expect.stringMatching(/^https:\/\/ghast\.test\/(verify|reset)\?token=[\w-]+$/)]);
    }
  });

  it('answers a forgotten password before it looks the address up, where the host can finish work afterwards', async () => {
    const later: Promise<unknown>[] = [];
    // A sender that takes as long as the test says: the answer must not wait for it.
    let open = () => {}, slow = false;
    const gate = new Promise<void>(r => { open = r; }), sent: Mail[] = [];
    const mail: Mailer = { configured: true, name: 'slow', send: async m => { if (slow) await gate; sent.push(m); } };
    const { call, world } = make({ MAIL_FROM: 'Ghast <hello@ghast.test>' }, { mail, defer: w => { later.push(w); } });
    world.mails = sent;
    await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse' });
    sent.length = 0; slow = true;
    const known = await call('POST', '/api/password/forgot', { email: 'mira@example.com' });
    // The answer is back while the email is still going out: its timing can't tell an account from none.
    expect(known.status).toBe(200);
    expect(sent).toHaveLength(0);
    const unknown = await call('POST', '/api/password/forgot', { email: 'nobody@example.com' });
    expect(known.data).toEqual(unknown.data);
    expect(later).toHaveLength(2);
    open();
    await Promise.all(later);
    expect(world.mails.map(m => m.to)).toEqual(['mira@example.com']);
    // The link that arrives afterwards works.
    expect((await call('POST', '/api/password/reset', { token: linkToken(world.mails[0]), password: 'a new password' })).status).toBe(200);
  });

  it('sends its answers with headers that keep browsers from guessing', async () => {
    const { call, join } = make();
    await join('mira');
    const api = await call('GET', '/api/status');
    expect(api.headers.get('x-content-type-options')).toBe('nosniff');
    expect(api.headers.get('strict-transport-security')).toBe('max-age=31536000');
    const page = await call('GET', '/mira');
    expect(page.headers.get('strict-transport-security')).toBe('max-age=31536000');
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });

  it('escapes what people type everywhere a page or a feed shows it', async () => {
    const { call, join } = make();
    const token = await join('mira');
    const bad = '"><script>alert(1)</script><img src=x onerror=alert(1)>';
    await call('PATCH', '/api/me', { name: bad, bio: bad }, token);
    await call('PUT', `/api/files/${hash}`, PNG, token, 'image/png');
    const blocks = [
      { id: bad, title: bad, why: bad, kind: bad, body: bad, project: bad, link: 'javascript:alert(1)', file: hash, w: '"><script>', h: 1, via: { handle: bad, slug: bad, id: bad } },
      { id: 'two', title: bad, kind: 'note', body: bad, link: 'https://example.com/"><script>alert(1)</script>' },
    ];
    expect((await call('PUT', '/api/rooms/brand', { title: bad, note: bad, blocks }, token)).status).toBe(200);
    const pages = ['/', '/mira', '/mira/brand', `/mira/brand/${encodeURIComponent(bad)}`, '/mira/brand/two', '/report/mira/brand', '/mira/feed.xml', '/mira/brand/feed.xml', '/sitemap.xml'];
    for (const p of pages) {
      const r = await call('GET', p);
      expect(r.status, p).toBe(200);
      expect(r.data, p).not.toMatch(/<script|<img src=x|javascript:/i);
    }
    // The JSON feed carries HTML as a string; inside it the same text is escaped.
    const feed = (await call('GET', '/mira/brand/feed.json')).data;
    for (const i of feed.items) { expect(i.content_html).not.toMatch(/<script|<img src=x|javascript:/i); expect(i.external_url ?? '').not.toMatch(/^javascript:/i); }
    // Addresses with tricks in them find nothing rather than something else.
    for (const p of ['/files/..%2f..%2fetc%2fpasswd', '/files/' + 'g'.repeat(64), '/fonts/..%2f..%2fwrangler.toml', '/%2e%2e/%2e%2e/etc/passwd', '/mira/brand/%00'])
      expect((await call('GET', p)).status, p).toBe(404);
    expect((await call('GET', '/%E0%A4%A')).status).toBe(400);
  });
});
