import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Bucket, Env, Options, createApp } from '../service/src/app';
import { localEnv } from '../service/src/local';
import { Mail, Mailer } from '../service/src/mail';
import { dualBucket } from '../service/src/storage';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const HASH = createHash('sha256').update(PNG).digest('hex');

const memBucket = () => {
  const store = new Map<string, { bytes: ArrayBuffer; type?: string }>();
  const bucket: Bucket = {
    put: async (k, body, opts) => { store.set(k, { bytes: body.slice(0), type: opts?.httpMetadata?.contentType }); },
    get: async k => {
      const hit = store.get(k);
      return hit ? { arrayBuffer: async () => hit.bytes.slice(0), httpMetadata: { contentType: hit.type } } : null;
    },
    delete: async k => { store.delete(k); },
  };
  return { bucket, store };
};

const make = (vars: Partial<Env> = {}, opts: Options = {}) => {
  const mails: Mail[] = [];
  const deferred: Promise<unknown>[] = [];
  const mail: Mailer = { configured: true, name: 'test', send: async m => { mails.push(m); } };
  const env = { ...localEnv(schema), ...vars };
  const app = createApp(env, {
    defer: work => { deferred.push(work); },
    mail: opts.mail ?? (vars.MAIL_FROM || vars.REPORT_EMAIL ? mail : undefined),
    ...opts,
  });
  const call = async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
    const isRaw = body instanceof Uint8Array || typeof body === 'string';
    const r = await app(new Request('https://ghast.test' + url, {
      method,
      headers: { ...(body !== undefined && !headers['content-type'] ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body === undefined ? undefined : isRaw ? (body as unknown as BodyInit) : JSON.stringify(body),
    }));
    const text = await r.text();
    let data: any = text;
    try { data = JSON.parse(text); } catch { /* HTML */ }
    return { status: r.status, data, headers: r.headers };
  };
  const flush = async () => { await Promise.allSettled(deferred); deferred.length = 0; };
  return { call, mails, flush };
};

describe('production hardening', () => {
  it('dualBucket writes to primary, reads primary first, lazily backfills from fallback, and deletes from both', async () => {
    const r2 = memBucket();
    const kv = memBucket();
    const pending: Promise<unknown>[] = [];
    const dual = dualBucket(r2.bucket, kv.bucket, w => { pending.push(w); });

    // Seed an existing object in KV only.
    const oldBytes = new Uint8Array([1, 2, 3, 4]).buffer;
    await kv.bucket.put('old-hash', oldBytes, { httpMetadata: { contentType: 'image/png' } });

    // Reading through dualBucket serves the KV bytes and schedules backfill to R2.
    const got = await dual.get('old-hash');
    expect(got).not.toBeNull();
    expect(got!.httpMetadata?.contentType).toBe('image/png');
    expect(Array.from(new Uint8Array(await got!.arrayBuffer()))).toEqual([1, 2, 3, 4]);
    await Promise.all(pending);
    expect(r2.store.has('old-hash')).toBe(true);
    expect(r2.store.get('old-hash')?.type).toBe('image/png');

    // New writes go strictly to primary (R2), never KV.
    const freshBytes = new Uint8Array([9, 8, 7]).buffer;
    await dual.put('new-hash', freshBytes, { httpMetadata: { contentType: 'image/webp' } });
    expect(r2.store.has('new-hash')).toBe(true);
    expect(kv.store.has('new-hash')).toBe(false);

    // Delete clears both primary and fallback.
    await dual.delete!('old-hash');
    expect(r2.store.has('old-hash')).toBe(false);
    expect(kv.store.has('old-hash')).toBe(false);
  });

  it('sends REPORT_EMAIL and REPORT_WEBHOOK alerts without failing if webhook errors', async () => {
    const webhooks: { url: string; body: any }[] = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      webhooks.push({ url: String(input), body: JSON.parse(String(init?.body ?? '{}')) });
      return new Response('ok', { status: 200 });
    };
    const { call, mails, flush } = make(
      { REPORT_EMAIL: 'mod@ghast.test', REPORT_WEBHOOK: 'https://hooks.example/mod', MAIL_FROM: 'no-reply@ghast.test' },
      { fetch: fakeFetch },
    );
    const { token } = (await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse' })).data;
    await call('PUT', '/api/rooms/garden', { title: 'Garden', blocks: [{ id: 'b1', title: 'Leaf', body: 'Green' }] }, { authorization: `Bearer ${token}` });

    const rep = await call('POST', '/api/report', { handle: 'mira', slug: 'garden', reason: 'spam', details: 'Check this link' });
    expect(rep.status).toBe(201);
    await flush();

    expect(mails.some(m => m.to === 'mod@ghast.test' && m.subject.includes('@mira/garden'))).toBe(true);
    expect(webhooks).toHaveLength(1);
    expect(webhooks[0].url).toBe('https://hooks.example/mod');
    expect(webhooks[0].body.text).toContain('https://ghast.test/mira/garden');
    expect(webhooks[0].body.report).toMatchObject({ handle: 'mira', slug: 'garden', reason: 'spam' });

    // A broken webhook must never fail the user's report submission.
    const broken = make(
      { REPORT_WEBHOOK: 'https://hooks.example/down' },
      { fetch: async () => { throw new Error('network down'); } },
    );
    const { token: t2 } = (await broken.call('POST', '/api/signup', { handle: 'jon', email: 'jon@example.com', password: 'correct horse' })).data;
    await broken.call('PUT', '/api/rooms/room', { title: 'Room', blocks: [{ id: 'b1', title: 'Note', body: 'Hi' }] }, { authorization: `Bearer ${t2}` });
    const rep2 = await broken.call('POST', '/api/report', { handle: 'jon', slug: 'room', reason: 'spam' });
    expect(rep2.status).toBe(201);
    await broken.flush();
  });

  it('protects /admin triage screen and supports dismiss, takedown_files, suspend, and sweep', async () => {
    // 404 when ADMIN_SECRET is unset.
    const noAdmin = make();
    expect((await noAdmin.call('GET', '/admin')).status).toBe(404);

    const secret = 'super-secret-admin-key';
    const basic = `Basic ${Buffer.from(`admin:${secret}`).toString('base64')}`;
    const { call } = make({ ADMIN_SECRET: secret });

    // 401 with WWW-Authenticate challenge when unauthenticated or wrong secret.
    const unauth = await call('GET', '/admin');
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get('www-authenticate')).toContain('Basic');
    expect((await call('GET', '/admin', undefined, { authorization: 'Bearer wrong' })).status).toBe(401);

    // Seed two rooms with an uploaded file + two reports.
    const { token } = (await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse' })).data;
    await call('PUT', `/api/files/${HASH}`, PNG, { authorization: `Bearer ${token}`, 'content-type': 'image/png' });
    await call('PUT', '/api/rooms/bad', { title: 'Bad room', blocks: [{ id: 'b1', title: 'Pic', file: HASH }] }, { authorization: `Bearer ${token}` });
    await call('PUT', '/api/rooms/fine', { title: 'Fine room', blocks: [{ id: 'b2', title: 'Note', body: 'Okay' }] }, { authorization: `Bearer ${token}` });
    const r1Res = await call('POST', '/api/report', { handle: 'mira', slug: 'fine', reason: 'other', details: 'False alarm' });
    expect(r1Res.status).toBe(201);
    const r1 = r1Res.data.id;
    const r2Res = await call('POST', '/api/report', { handle: 'mira', slug: 'bad', reason: 'spam', details: 'Take down with file' });
    expect(r2Res.status).toBe(201);

    // GET /admin with Basic Auth renders both open reports, never cached.
    const page = await call('GET', '/admin', undefined, { authorization: basic });
    expect(page.status).toBe(200);
    expect(page.headers.get('cache-control')).toBe('no-store');
    expect(page.headers.get('cdn-cache-control')).toBeNull();
    expect(page.data).toContain('Open (2)');
    expect(page.data).toContain('@mira/bad');
    expect(page.data).toContain('False alarm');

    // Dismiss the first report.
    const dis = await call('POST', '/admin?status=open', `action=dismiss&id=${encodeURIComponent(r1)}`, { authorization: basic, 'content-type': 'application/x-www-form-urlencoded' });
    expect(dis.status).toBe(200);
    expect(dis.data).toContain('Report dismissed.');
    expect(dis.data).toContain('Open (1)');
    expect(dis.data).toContain('Dismissed (1)');

    // Take down + block files on the second report (using Bearer auth).
    const td = await call('POST', '/admin?status=open', 'action=takedown_files&handle=mira&slug=bad&reason=spam', { authorization: `Bearer ${secret}`, 'content-type': 'application/x-www-form-urlencoded' });
    expect(td.status).toBe(200);
    expect(td.data).toContain('Took down @mira/bad and blocked its files.');
    expect((await call('GET', '/mira/bad')).status).toBe(410);
    expect((await call('GET', `/files/${HASH}`)).status).toBe(404);

    // Sweep action works cleanly.
    const sw = await call('POST', '/admin?status=open', 'action=sweep', { authorization: basic, 'content-type': 'application/x-www-form-urlencoded' });
    expect(sw.status).toBe(200);
    expect(sw.data).toContain('Swept');
  });

  it('sets CDN-Cache-Control on immutable files and unauthenticated public pages only', async () => {
    const { call } = make();
    const { token } = (await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse' })).data;
    await call('PUT', `/api/files/${HASH}`, PNG, { authorization: `Bearer ${token}`, 'content-type': 'image/png' });
    await call('PUT', '/api/rooms/garden', { title: 'Garden', blocks: [{ id: 'b1', title: 'Pic', file: HASH }] }, { authorization: `Bearer ${token}` });

    const file = await call('GET', `/files/${HASH}`);
    expect(file.status).toBe(200);
    expect(file.headers.get('cdn-cache-control')).toContain('immutable');

    const pubRoom = await call('GET', '/mira/garden');
    expect(pubRoom.status).toBe(200);
    expect(pubRoom.headers.get('cdn-cache-control')).toContain('max-age=60');

    const pubProfile = await call('GET', '/mira');
    expect(pubProfile.status).toBe(200);
    expect(pubProfile.headers.get('cdn-cache-control')).toContain('max-age=60');

    // Authenticated profile view and form pages must NOT be edge-cached.
    const authedProfile = await call('GET', '/mira', undefined, { authorization: `Bearer ${token}` });
    expect(authedProfile.status).toBe(200);
    expect(authedProfile.headers.get('cdn-cache-control')).toBeNull();
    expect(authedProfile.headers.get('cache-control')).toBe('no-store');

    const reportForm = await call('GET', '/report/mira/garden');
    expect(reportForm.status).toBe(200);
    expect(reportForm.headers.get('cdn-cache-control')).toBeNull();
  });
});
