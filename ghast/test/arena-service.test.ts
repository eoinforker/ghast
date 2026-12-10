// The service's pass-through to Are.na (service/src/arena.ts), which the web app's import asks through because its
// page may ask nothing but its own address. Against a stand-in for Are.na that answers from the recorded fixtures, so
// nothing here touches the network: only GET, only a signed-in account, only Are.na's channel pages and its picture
// host, counted, and never a token in the log. Then the whole import (src/core/arena.ts) run through it, as the
// browser runs it, through the web session's cookie.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Env, Options, createApp } from '../service/src/app';
import { arenaTarget } from '../service/src/arena';
import { localEnv } from '../service/src/local';
import { ArenaIO, importChannel } from '../src/core/arena';
import { Entry } from '../src/core/types';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const FIX = path.join(__dirname, 'fixtures', 'arena');
const fixture = (name: string) => fs.readFileSync(path.join(FIX, name), 'utf8');
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));

/** Are.na, as far as the service can tell: the channel, its two pages, any picture, and a private channel that wants a token. */
function arena() {
  const asked: { url: string; auth: string; ua: string; redirect?: string }[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input), h = new Headers(init?.headers);
    asked.push({ url, auth: h.get('authorization') ?? '', ua: h.get('user-agent') ?? '', redirect: init?.redirect });
    const u = new URL(url);
    const rate = { 'x-ratelimit-remaining': '29', 'x-ratelimit-limit': '30', 'set-cookie': 'arena=1' };
    if (u.hostname === 'images.are.na') return new Response(PNG, { headers: { 'content-type': 'image/png' } });
    if (u.pathname === '/v3/channels/secret-channel' && h.get('authorization') !== 'Bearer good-token') return new Response(fixture('unauthorized.json'), { status: 401, headers: rate });
    if (u.pathname === '/v3/channels/arena-influences' || u.pathname === '/v3/channels/secret-channel') return new Response(fixture('channel.json'), { headers: rate });
    if (u.pathname === '/v3/channels/arena-influences/contents') return new Response(fixture(`contents-${u.searchParams.get('page')}.json`), { headers: { ...rate, 'content-type': 'application/json' } });
    return new Response(fixture('not-found.json'), { status: 404 });
  }) as typeof fetch;
  return { asked, fetcher };
}

const make = (opts: Options = {}, vars: Partial<Env> = {}) => {
  const a = arena(), logs: string[] = [];
  const app = createApp({ ...localEnv(schema), ...vars }, { log: l => logs.push(l), fetch: a.fetcher, ...opts });
  const call = (method: string, url: string, headers: Record<string, string> = {}, body?: unknown) =>
    app(new Request('https://ghast.test' + url, { method, headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }));
  const join = async (handle: string) => (await (await call('POST', '/api/signup', {}, { handle, email: `${handle}@example.com`, password: 'correct horse' })).json() as any).token as string;
  return { app, call, join, logs, ...a };
};

describe('which addresses on Are.na it stands for', () => {
  const at = (p: string) => { const u = new URL('https://ghast.test/api/arena/' + p); return arenaTarget(u.pathname.split('/').filter(Boolean).slice(2).map(decodeURIComponent), u); };
  it('a channel, a page of its blocks, and a picture on Are.na’s picture host', () => {
    expect(at('v3/channels/arena-influences')).toEqual({ kind: 'api', to: 'https://api.are.na/v3/channels/arena-influences' });
    expect(at('v3/channels/arena-influences/contents?per=100&page=2&x=1')).toEqual({ kind: 'api', to: 'https://api.are.na/v3/channels/arena-influences/contents?per=100&page=2' });
    expect(at('picture?u=' + encodeURIComponent('https://images.are.na/eyJidWNrZXQiOiJ4In0='))).toEqual({ kind: 'picture', to: 'https://images.are.na/eyJidWNrZXQiOiJ4In0=' });
    expect(at('picture?u=' + encodeURIComponent('https://d2w9rnfcy7mm78.cloudfront.net/39265293/original_01c0.gif'))).toEqual({ kind: 'picture', to: 'https://d2w9rnfcy7mm78.cloudfront.net/39265293/original_01c0.gif' });
  });
  it('nothing else', () => {
    for (const p of [
      'v3/me', 'v3/users/someone', 'v2/channels/arena-influences', 'v3/channels/../me', 'v3/channels/a%2F..%2Fme', 'v3/channels/arena-influences/followers',
      'v3/channels/arena-influences/contents?per=1000', 'v3/channels/arena-influences/contents?page=0', 'v3/channels/arena-influences/contents/x',
      'picture?u=' + encodeURIComponent('https://evil.example/x.png'), 'picture?u=' + encodeURIComponent('http://images.are.na/x'),
      'picture?u=' + encodeURIComponent('https://images.are.na.evil.example/x'), 'picture?u=' + encodeURIComponent('https://user:pw@images.are.na/x'),
      'picture?u=' + encodeURIComponent('https://images.are.na:8443/x'), 'picture?u=' + encodeURIComponent('https://api.are.na/v3/me'), 'picture',
    ]) expect(at(p), p).toBeNull();
  });
});

describe('the pass-through', () => {
  it('passes a channel and its pages on for a signed-in account, with Are.na’s limits', async () => {
    const w = make(), token = await w.join('mira');
    const r = await w.call('GET', '/api/arena/v3/channels/arena-influences', { authorization: `Bearer ${token}` });
    expect(r.status).toBe(200);
    expect(((await r.json()) as any).title).toBe('Arena Influences');
    expect(r.headers.get('x-ratelimit-remaining')).toBe('29');
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('set-cookie')).toBeNull();
    const page = await w.call('GET', '/api/arena/v3/channels/arena-influences/contents?per=100&page=2', { authorization: `Bearer ${token}` });
    expect(((await page.json()) as any).data.map((b: any) => b.type)).toEqual(['Attachment', 'Embed', 'Channel']);
    expect(w.asked.map(a => a.url)).toEqual(['https://api.are.na/v3/channels/arena-influences', 'https://api.are.na/v3/channels/arena-influences/contents?per=100&page=2']);
    expect(w.asked.every(a => a.redirect === 'manual' && /^Ghast /.test(a.ua) && !a.auth)).toBe(true);
  });
  it('passes a picture on only from Are.na’s picture host, as a picture', async () => {
    const w = make(), token = await w.join('mira');
    const r = await w.call('GET', '/api/arena/picture?u=' + encodeURIComponent('https://images.are.na/abc'), { authorization: `Bearer ${token}` });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/png');
    expect(r.headers.get('content-security-policy')).toContain('sandbox');
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(PNG);
    const away = await w.call('GET', '/api/arena/picture?u=' + encodeURIComponent('https://evil.example/a.png'), { authorization: `Bearer ${token}` });
    expect(away.status).toBe(404);
    expect(w.asked.length).toBe(1);
  });
  it('turns away anyone not signed in, and anything but GET, before asking Are.na', async () => {
    const w = make(), token = await w.join('mira');
    expect((await w.call('GET', '/api/arena/v3/channels/arena-influences')).status).toBe(401);
    for (const m of ['POST', 'PUT', 'DELETE', 'PATCH']) expect((await w.call(m, '/api/arena/v3/channels/arena-influences', { authorization: `Bearer ${token}` })).status, m).toBe(405);
    expect((await w.call('GET', '/api/arena/v3/me', { authorization: `Bearer ${token}` })).status).toBe(404);
    expect(w.asked).toEqual([]);
  });
  it('carries a token for a private channel on to Are.na, and never into the log', async () => {
    const w = make(), token = await w.join('mira');
    const no = await w.call('GET', '/api/arena/v3/channels/secret-channel', { authorization: `Bearer ${token}` });
    expect(no.status).toBe(401);
    const yes = await w.call('GET', '/api/arena/v3/channels/secret-channel', { authorization: `Bearer ${token}`, 'x-arena-token': 'good-token' });
    expect(yes.status).toBe(200);
    expect(w.asked.map(a => a.auth)).toEqual(['', 'Bearer good-token']);
    expect(w.logs.join('\n')).not.toContain('good-token');
    expect(w.logs.some(l => l.includes('/api/arena/v3/channels/secret-channel'))).toBe(true);
    expect((await w.call('GET', '/api/arena/v3/channels/secret-channel', { authorization: `Bearer ${token}`, 'x-arena-token': 'bad token\n' })).status).toBe(400);
  });
  it('is counted, per account', async () => {
    const w = make({ rates: { arenaUser: [2, 3600] } }), token = await w.join('mira');
    const go = () => w.call('GET', '/api/arena/v3/channels/arena-influences', { authorization: `Bearer ${token}` });
    expect((await go()).status).toBe(200);
    expect((await go()).status).toBe(200);
    const third = await go();
    expect(third.status).toBe(429);
    expect(Number(third.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(w.asked.length).toBe(2);
  });
  it('says so when Are.na can’t be reached, or sends Ghast elsewhere', async () => {
    const down = make({ fetch: (async () => { throw new TypeError('fetch failed'); }) as typeof fetch }), t1 = await down.join('mira');
    expect((await down.call('GET', '/api/arena/v3/channels/arena-influences', { authorization: `Bearer ${t1}` })).status).toBe(502);
    const moved = make({ fetch: (async () => new Response(null, { status: 302, headers: { location: 'https://evil.example/' } })) as typeof fetch }), t2 = await moved.join('mira');
    expect((await moved.call('GET', '/api/arena/v3/channels/arena-influences', { authorization: `Bearer ${t2}` })).status).toBe(502);
    expect((await moved.call('GET', '/api/arena/picture?u=' + encodeURIComponent('https://images.are.na/x'), { authorization: `Bearer ${t2}` })).status).toBe(502);
  });
});

describe('the web app’s import, through the pass-through', () => {
  it('brings the channel in with the session’s cookie, as the browser does', async () => {
    const w = make();
    // A browser session: signed in through the web page, the session in a cookie the page can't read.
    await w.join('mira');
    const login = await w.call('POST', '/api/web/login', { origin: 'https://ghast.test', 'sec-fetch-site': 'same-origin' }, { id: 'mira', password: 'correct horse' });
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
    expect(cookie).toMatch(/=/);
    const entries: Entry[] = [], projects: string[] = [];
    const io: ArenaIO = {
      // What src/web/backend.ts sends: the page's own address, the cookie, and a token in its own header.
      get: async (url, headers) => {
        const { authorization, ...rest } = headers;
        const t = /^Bearer (.+)$/.exec(authorization ?? '')?.[1];
        return w.app(new Request(url, { headers: { ...rest, cookie, ...(t ? { 'x-arena-token': t } : {}) } }));
      },
      picture: async url => { const r = await w.app(new Request(`https://ghast.test/api/arena/picture?u=${encodeURIComponent(url)}`, { headers: { cookie } })); return r.ok ? { file: 'p.png' } : null; },
      have: () => new Map(entries.map(e => [e.arena!.id, e.project])),
      names: () => projects, project: n => { if (!projects.includes(n)) projects.push(n); }, add: l => { entries.push(...l); }, sleep: async () => {},
    };
    const s = await importChannel({ channel: 'arena-influences', base: 'https://ghast.test/api/arena' }, io);
    expect(s).toMatchObject({ project: 'Arena Influences', added: 5, channels: 1, failed: 0 });
    expect(entries.filter(e => e.imageFile).length).toBe(4);
    const again = await importChannel({ channel: 'arena-influences', base: 'https://ghast.test/api/arena', into: 'Arena Influences' }, io);
    expect(again).toMatchObject({ added: 0, already: 5 });
    const priv = await importChannel({ channel: 'secret-channel', base: 'https://ghast.test/api/arena' }, io);
    expect(priv).toEqual({ error: 'That channel is private. Add a token to bring it in.' });
  });
});
