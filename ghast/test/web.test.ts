// The service's side of Ghast in a browser: the cookie session and what guards it, the app's files at /app, the two
// forms a public page carries for someone signed in, and a private file as a browser asks for it.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Asset, Options, createApp } from '../service/src/app';
import { localEnv } from '../service/src/local';
import { mediaType } from '../service/src/sync';
import { APP_POLICY, COOKIE, cookieOf, csrfOf } from '../service/src/web';
import { PLAYER_HOSTS } from '../src/core/embed';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const HASH = createHash('sha256').update(PNG).digest('hex');
const text = (s: string): Asset => ({ body: new TextEncoder().encode(s), type: '' });
const FILES: Record<string, Asset> = { '/app/index.html': text('<!doctype html><title>Ghast</title>'), '/app/app-ABCD1234.js': text('1'), '/app/app-ABCD1234.css': text('a{}'), '/app/sw.js': text('2'), '/app/manifest.webmanifest': text('{}'), '/app/fonts/sans-400.woff2': text('f') };

/** One service, and a browser to talk to it: it keeps the cookie it is given and sends it back, as a browser would. */
function make(opts: Options = { webApp: p => FILES[p] ?? null }) {
  const app = createApp({ ...localEnv(schema), SITE_URL: 'https://ghast.example' }, { log: () => {}, ...opts });
  const send = async (method: string, url: string, o: { body?: unknown; headers?: Record<string, string>; form?: Record<string, string> } = {}) => {
    const headers: Record<string, string> = { ...(o.headers ?? {}) };
    let body: BodyInit | undefined;
    if (o.form) { body = new URLSearchParams(o.form).toString(); headers['content-type'] = 'application/x-www-form-urlencoded'; }
    else if (o.body instanceof Uint8Array) { body = o.body as unknown as BodyInit; headers['content-type'] ??= 'application/octet-stream'; }
    else if (o.body !== undefined) { body = JSON.stringify(o.body); headers['content-type'] = 'application/json'; }
    const r = await app(new Request('https://ghast.test' + url, { method, headers, body }));
    const raw = new Uint8Array(await r.arrayBuffer()), said = new TextDecoder().decode(raw);
    let data: any = said; try { data = JSON.parse(said); } catch { /* a page, or bytes */ }
    return { status: r.status, data, raw, headers: r.headers };
  };
  const browser = () => {
    let jar = '', csrf = '';
    const b = {
      get cookie() { return jar; }, get csrf() { return csrf; },
      async call(method: string, url: string, o: { body?: unknown; headers?: Record<string, string>; form?: Record<string, string>; bare?: boolean } = {}) {
        const safe = method === 'GET' || method === 'HEAD';
        const r = await send(method, url, { ...o, headers: { ...(jar ? { cookie: jar } : {}), ...(!safe && csrf && !o.bare && !o.form ? { 'x-ghast-csrf': csrf } : {}), ...(o.headers ?? {}) } });
        const set = r.headers.get('set-cookie');
        if (set) { const [pair] = set.split(';'); jar = /Max-Age=0/.test(set) ? '' : pair; }
        if (r.data && typeof r.data.csrf === 'string') csrf = r.data.csrf;
        return r;
      },
      join: (handle: string) => b.call('POST', '/api/web/signup', { body: { handle, email: `${handle}@example.com`, password: 'correct horse' } }),
    };
    return b;
  };
  return { send, browser };
}
const room = (blocks: unknown[]) => ({ title: 'Brand', note: '', blocks });

describe('the web session', () => {
  it('is a cookie no script can read, sent only over HTTPS and never from another site, and the page is never handed the token', async () => {
    const { browser } = make(), b = browser();
    const made = await b.join('mira');
    expect(made.status).toBe(201);
    const set = made.headers.get('set-cookie')!;
    expect(set).toMatch(new RegExp(`^${COOKIE}=[\\w-]{20,}; Path=/; Max-Age=7776000; HttpOnly; Secure; SameSite=Strict$`));
    expect(made.data.token).toBeUndefined();
    expect(JSON.stringify(made.data)).not.toContain(set.split(';')[0].split('=')[1]);
    expect(made.data).toMatchObject({ handle: 'mira', mail: 'off' });
    const here = await b.call('GET', '/api/web/session');
    expect(here.data).toMatchObject({ signedIn: true, handle: 'mira', site: 'https://ghast.example', app: true });
    expect(here.data.csrf).toMatch(/^[a-f0-9]{40}$/);
    expect(here.headers.get('cache-control')).toBe('no-store');
    // The ordinary API answers the cookie as it answers a token.
    expect((await b.call('GET', '/api/me')).data.handle).toBe('mira');
    expect((await b.call('GET', '/api/sync')).status).toBe(200);
  });

  it('signs in with the cookie, and says so plainly when the password is wrong', async () => {
    const { browser } = make(), a = browser(), b = browser();
    await a.join('mira');
    const wrong = await b.call('POST', '/api/web/login', { body: { id: 'mira', password: 'not this one' } });
    expect(wrong.status).toBe(401); expect(wrong.headers.get('set-cookie')).toBeNull(); expect(b.cookie).toBe('');
    const ok = await b.call('POST', '/api/web/login', { body: { id: 'mira@example.com', password: 'correct horse' } });
    expect(ok.status).toBe(200); expect(ok.data.token).toBeUndefined();
    expect((await b.call('GET', '/api/web/session')).data.handle).toBe('mira');
    expect((await browser().call('GET', '/api/web/session')).data).toMatchObject({ signedIn: false });
  });

  it('changes nothing for a request that does not carry the second value, or that another site started', async () => {
    const { browser, send } = make(), b = browser();
    await b.join('mira');
    // The cookie alone, as a form on another site would send it if it could.
    const bare = await b.call('PATCH', '/api/me', { body: { name: 'Changed' }, bare: true });
    expect(bare.status).toBe(403); expect(bare.data.csrf).toBe(true);
    expect((await b.call('PATCH', '/api/me', { body: { name: 'Changed' }, headers: { 'x-ghast-csrf': 'a'.repeat(40) } })).status).toBe(403);
    expect((await b.call('POST', '/api/sync/push', { body: { records: [] }, bare: true })).status).toBe(403);
    expect((await b.call('DELETE', '/api/me', { bare: true })).status).toBe(403);
    expect((await b.call('GET', '/api/me')).data.name).toBe('mira');
    // With the right value but from somewhere else: no.
    expect((await b.call('PATCH', '/api/me', { body: { name: 'Changed' }, headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await b.call('PATCH', '/api/me', { body: { name: 'Changed' }, headers: { 'sec-fetch-site': 'cross-site' } })).status).toBe(403);
    expect((await b.call('POST', '/api/web/login', { body: { id: 'mira', password: 'correct horse' }, headers: { origin: 'https://evil.example' } })).status).toBe(403);
    // From its own page: yes.
    expect((await b.call('PATCH', '/api/me', { body: { name: 'Mira O' }, headers: { origin: 'https://ghast.test', host: 'ghast.test', 'sec-fetch-site': 'same-origin' } })).status).toBe(200);
    expect((await b.call('GET', '/api/me')).data.name).toBe('Mira O');
    // The value belongs to the session: another session's does not open this one.
    const other = browser(); await other.join('noor');
    expect((await send('PATCH', '/api/me', { body: { name: 'x' }, headers: { cookie: b.cookie, 'x-ghast-csrf': other.csrf } })).status).toBe(403);
    expect(await csrfOf(b.cookie.split('=')[1])).toBe(b.csrf);
  });

  it('leaves the desktop app as it was: a bearer token, no cookie, no second value asked for', async () => {
    const { send } = make();
    const made = await send('POST', '/api/signup', { body: { handle: 'mira', email: 'mira@example.com', password: 'correct horse' } });
    expect(made.data.token).toMatch(/^[\w-]{20,}$/); expect(made.headers.get('set-cookie')).toBeNull();
    const auth = { authorization: `Bearer ${made.data.token}` };
    expect((await send('PATCH', '/api/me', { body: { name: 'Mira' }, headers: auth })).status).toBe(200);
    // A token in the header wins, and a cookie beside it is ignored: one or the other, never a mix.
    expect((await send('GET', '/api/me', { headers: { authorization: 'Bearer nonsense', cookie: `${COOKIE}=${made.data.token}` } })).status).toBe(401);
    // A cookie under any other name, or holding nonsense, is nobody.
    expect((await send('GET', '/api/me', { headers: { cookie: `ghast=${made.data.token}` } })).status).toBe(401);
    expect(cookieOf(new Request('https://x.test/', { headers: { cookie: `a=1; ${COOKIE}=${'x'.repeat(43)}; b=2` } }))).toBe('x'.repeat(43));
    expect(cookieOf(new Request('https://x.test/', { headers: { cookie: `${COOKIE}=<script>` } }))).toBeNull();
  });

  it('signs out by ending the session, dropping the cookie, and telling the browser to let go of what it kept', async () => {
    const { browser, send } = make(), b = browser();
    await b.join('mira');
    const was = b.cookie;
    const out = await b.call('POST', '/api/web/logout', { body: {} });
    expect(out.headers.get('set-cookie')).toMatch(/Max-Age=0/);
    expect(out.headers.get('clear-site-data')).toBe('"cache", "storage"');
    expect(b.cookie).toBe('');
    expect((await send('GET', '/api/me', { headers: { cookie: was } })).status).toBe(401);
    expect((await send('GET', '/api/web/session', { headers: { cookie: was } })).data).toMatchObject({ signedIn: false, ended: true });
  });

  it('keeps a changed password’s new session in the cookie, and ends the cookie with the account', async () => {
    const { browser } = make(), b = browser();
    await b.join('mira');
    const was = b.cookie;
    const r = await b.call('POST', '/api/me/password', { body: { current: 'correct horse', password: 'another horse' } });
    expect(r.status).toBe(200); expect(r.data.token).toBeUndefined(); expect(b.cookie).not.toBe(was);
    expect((await b.call('GET', '/api/me')).status).toBe(200);
    const gone = await b.call('DELETE', '/api/me');
    expect(gone.status).toBe(200); expect(gone.headers.get('clear-site-data')).toContain('storage'); expect(b.cookie).toBe('');
  });
});

describe('the app at /app', () => {
  it('is served with a policy that lets nothing in from anywhere else, and is asked for again each time', async () => {
    const { send } = make();
    expect((await send('GET', '/app')).headers.get('location')).toBe('/app/');
    const page = await send('GET', '/app/');
    expect(page.status).toBe(200);
    expect(page.headers.get('content-type')).toBe('text/html; charset=utf-8');
    const csp = page.headers.get('content-security-policy')!;
    expect(csp).toBe(APP_POLICY);
    for (const part of ["default-src 'none'", "script-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'"]) expect(csp).toContain(part);
    const nonFrame = csp.split(';').map(s => s.trim()).filter(s => !s.startsWith('frame-src ')).join('; ');
    expect(nonFrame).not.toMatch(/script-src[^;]*unsafe|https?:|\*/);
    expect(csp).toContain(`frame-src ${PLAYER_HOSTS.join(' ')}`);
    expect(page.headers.get('cache-control')).toBe('no-cache');
    expect(page.headers.get('x-frame-options')).toBe('DENY');
    expect(page.headers.get('strict-transport-security') ?? '').toBe('');
    expect((await send('GET', '/app/', { headers: { 'if-none-match': page.headers.get('etag')! } })).status).toBe(304);
  });

  it('keeps a file named for its contents for good, the worker and the manifest for no time at all', async () => {
    const { send } = make();
    const js = await send('GET', '/app/app-ABCD1234.js');
    expect(js.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(js.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(js.headers.get('x-content-type-options')).toBe('nosniff');
    expect((await send('GET', '/app/fonts/sans-400.woff2')).headers.get('cache-control')).toContain('immutable');
    expect((await send('GET', '/app/sw.js')).headers.get('cache-control')).toBe('no-cache');
    expect((await send('GET', '/app/manifest.webmanifest')).headers.get('content-type')).toContain('application/manifest+json');
  });

  it('answers a place in the app (a project, a view, an item, a room) with the app\'s page, so a deep link and a reload open it', async () => {
    const { send } = make();
    for (const p of ['/app/library', '/app/library/everything', '/app/p/Posters%20and%20print', '/app/p/Posters/timeline', '/app/p/Posters/board', '/app/i/abc123', '/app/rooms/r1', '/app/settings', '/app/share']) {
      const r = await send('GET', p);
      expect(r.status, p).toBe(200); expect(r.headers.get('content-type'), p).toBe('text/html; charset=utf-8'); expect(r.headers.get('content-security-policy'), p).toBe(APP_POLICY);
    }
    for (const p of ['/app/p/x/../../schema.sql', '/app/p/%2e%2e/x', '/app/i/a%2fb', '/app/somewhere', '/app/p//x']) expect((await send('GET', p)).status, p).toBe(404);
  });

  it('has nothing at any other path, and takes nothing but a read', async () => {
    const { send } = make();
    for (const p of ['/app/nope.js', '/app/../schema.sql', '/app/%2e%2e/x', '/app/index.html/x', '/app//etc/passwd']) expect((await send('GET', p)).status, p).toBe(404);
    expect((await send('POST', '/app/')).status).toBe(405);
    // Nobody can be called "app" or "web": those addresses are the app's.
    expect((await send('POST', '/api/signup', { body: { handle: 'app', email: 'a@b.co', password: 'long enough' } })).status).toBe(400);
    expect((await send('POST', '/api/signup', { body: { handle: 'web', email: 'a@b.co', password: 'long enough' } })).status).toBe(400);
  });

  it('is simply absent from a service that was not given it', async () => {
    const { send } = make({});
    expect((await send('GET', '/app/')).status).toBe(404);
    expect((await send('GET', '/api/web/session')).data.app).toBe(false);
    expect((await send('GET', '/')).data).not.toContain('Open in Ghast');
  });
});

describe('a public page, read by someone signed in on the web', () => {
  const world = async () => {
    const w = make(), mira = w.browser(), noor = w.browser();
    await mira.join('mira'); await noor.join('noor');
    await mira.call('PUT', `/api/files/${HASH}`, { body: PNG, headers: { 'content-type': 'image/png' } });
    const put = await mira.call('PUT', '/api/rooms/brand', { body: room([{ id: 'b1', title: 'Wordmark', why: 'Lowercase, always.', kind: 'capture', file: HASH, madeAt: '2026-03-01T10:00:00Z', w: 1, h: 1 }, { id: 'b2', title: 'Rule', kind: 'decision', body: 'Four sizes are enough.' }]) });
    expect(put.status).toBe(200);
    return { ...w, mira, noor };
  };

  it('links into the app, and stays without a single script', async () => {
    const { send, noor } = await world();
    for (const [p, to] of [['/', '/app/'], ['/mira', '/app/#person/mira'], ['/mira/brand', '/app/#room/mira/brand'], ['/mira/brand/b1', '/app/#room/mira/brand']]) {
      const page = await send('GET', p);
      expect(page.data, p).toContain(`<a class="pill ink" href="${to}">Open in Ghast</a>`);
      expect(page.data, p).not.toMatch(/<script|javascript:|\son\w+=/i);
      expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
      expect(page.headers.get('vary')).toBe('Cookie');
      expect(page.data).not.toContain('name="csrf"');
    }
    const mine = await noor.call('GET', '/mira/brand/b1');
    expect(mine.data).not.toMatch(/<script/i);
    expect(mine.headers.get('content-security-policy')).toMatch(/default-src 'none'.*form-action 'self'/);
  });

  it('follows from the page: one form, for the one reading, never kept by a cache', async () => {
    const { send, noor, mira } = await world();
    expect((await send('GET', '/mira')).headers.get('cache-control')).toMatch(/^public/);
    const page = await noor.call('GET', '/mira');
    expect(page.headers.get('cache-control')).toBe('no-store');
    expect(page.data).toContain('action="/web/follow"');
    expect(page.data).toContain(`name="csrf" value="${noor.csrf}"`);
    expect(page.data).toMatch(/<button class="pill ink">Follow<\/button>/);
    // Nobody follows themselves.
    expect((await mira.call('GET', '/mira')).data).not.toContain('/web/follow');
    const form = { csrf: noor.csrf, handle: 'mira', on: '1', back: '/mira' };
    const done = await noor.call('POST', '/web/follow', { form });
    expect(done.status).toBe(303); expect(done.headers.get('location')).toBe('/mira');
    expect((await noor.call('GET', '/api/following')).data.people.map((p: any) => p.handle)).toEqual(['mira']);
    expect((await noor.call('GET', '/mira')).data).toMatch(/name="on" value="0".*>Following<\/button>/);
    await noor.call('POST', '/web/follow', { form: { ...form, on: '0' } });
    expect((await noor.call('GET', '/api/following')).data.people).toEqual([]);
  });

  it('refuses the form from anyone but the page it was written into', async () => {
    const { send, noor, mira } = await world();
    const form = { csrf: noor.csrf, handle: 'mira', on: '1', back: '/mira' };
    expect((await noor.call('POST', '/web/follow', { form: { ...form, csrf: mira.csrf } })).status).toBe(403);
    expect((await noor.call('POST', '/web/follow', { form: { ...form, csrf: '' } })).status).toBe(403);
    expect((await noor.call('POST', '/web/follow', { form, headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await noor.call('POST', '/web/follow', { form, headers: { origin: 'https://ghast.test', host: 'ghast.test', 'sec-fetch-site': 'cross-site' } })).status).toBe(403);
    // An Origin of "null" with nothing else said is nobody's page.
    expect((await noor.call('POST', '/web/follow', { form, headers: { origin: 'null' } })).status).toBe(403);
    expect((await noor.call('GET', '/api/following')).data.people).toEqual([]);
    // What a browser really sends from a page that gives no referrer: an Origin of "null", and that it came from this site.
    expect((await noor.call('POST', '/web/follow', { form, headers: { origin: 'null', 'sec-fetch-site': 'same-origin' } })).status).toBe(303);
    expect((await noor.call('GET', '/api/following')).data.people.map((p: any) => p.handle)).toEqual(['mira']);
    await noor.call('POST', '/web/follow', { form: { ...form, on: '0' } });
    // Not signed in: to the app to sign in, and back to the same page afterwards. Never to another site.
    const out = await send('POST', '/web/follow', { form: { ...form, back: '//evil.example/x' } });
    expect(out.status).toBe(303); expect(out.headers.get('location')).toBe('/app/?then=%2F');
    expect((await send('POST', '/web/follow', { form })).headers.get('location')).toBe('/app/?then=%2Fmira');
  });

  it('keeps a block from the page: into the reader’s own private archive, with its picture, marked with where it came from', async () => {
    const { send, noor, mira } = await world();
    const page = await noor.call('GET', '/mira/brand/b1');
    expect(page.data).toContain('action="/web/keep"');
    expect(page.data).toMatch(/<button class="pill keep">Keep<\/button>/);
    expect((await mira.call('GET', '/mira/brand/b1')).data).not.toContain('/web/keep');
    expect((await send('GET', '/mira/brand/b1')).data).not.toContain('/web/keep');
    const form = { csrf: noor.csrf, handle: 'mira', slug: 'brand', block: 'b1', back: '/mira/brand/b1' };
    expect((await noor.call('POST', '/web/keep', { form: { ...form, csrf: 'no' } })).status).toBe(403);
    const done = await noor.call('POST', '/web/keep', { form });
    expect(done.status).toBe(303); expect(done.headers.get('location')).toBe('/mira/brand/b1?kept=1');
    expect((await noor.call('GET', '/mira/brand/b1?kept=1')).data).toContain('Kept in your Inbox.');
    expect((await send('GET', '/mira/brand/b1?kept=1')).data).not.toContain('Kept in your Inbox.');
    const pulled = (await noor.call('GET', '/api/sync/pull?since=0')).data.records;
    expect(pulled).toHaveLength(1);
    const e = pulled[0];
    expect(e).toMatchObject({ kind: 'entry', project: 'Inbox' });
    expect(e.id).toMatch(/^[0-9A-F-]{36}$/);
    expect(e.fields).toMatchObject({ kind: 'capture', project: 'Inbox', title: 'Wordmark', rationale: '', origin: 'import', sourceApp: '@mira', label: 'Brand · @mira', via: { handle: 'mira', slug: 'brand', id: 'b1' }, body: '@mira: “Lowercase, always.”', width: 1, height: 1 });
    expect(e.fields.imageFile).toMatch(/^\d{8}-\d{6}-\w{5}\.png$/);
    expect(e.fields._files).toEqual({ [e.fields.imageFile]: { hash: HASH, size: PNG.length } });
    for (const k of Object.keys(e.fields)) expect(e.stamps[k], k).toMatch(/^\d{13}-webpage0$/);
    // The picture is now among the reader's own private files, and nobody else's.
    const mineNow = await noor.call('GET', `/api/sync/file/${HASH}`);
    expect(mineNow.status).toBe(200); expect([...mineNow.raw]).toEqual([...PNG]);
    expect((await mira.call('GET', `/api/sync/file/${HASH}`)).status).toBe(404);
    // Words alone are kept as words; a block that isn't there is not.
    await noor.call('POST', '/web/keep', { form: { ...form, block: 'b2', back: '/mira/brand/b2' } });
    const all = (await noor.call('GET', '/api/sync/pull?since=0')).data.records;
    expect(all.find((r: any) => r.fields.title === 'Rule').fields).toMatchObject({ kind: 'note', body: 'Four sizes are enough.' });
    expect((await noor.call('POST', '/web/keep', { form: { ...form, block: 'nope' } })).status).toBe(404);
    expect((await noor.call('POST', '/web/keep', { form: { ...form, slug: '../x' } })).status).toBe(400);
  });
});

describe('a private file, as a browser asks for it', () => {
  it('comes whole, as what its bytes show, to its own account only, and can run nothing', async () => {
    const { send, browser } = make(), mira = browser(), noor = browser();
    await mira.join('mira'); await noor.join('noor');
    expect((await mira.call('PUT', `/api/sync/blobs/${HASH}/0?size=${PNG.length}`, { body: PNG, headers: { 'content-type': 'text/html' } })).data.done).toBe(true);
    const r = await mira.call('GET', `/api/sync/file/${HASH}`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/png');
    expect(r.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
    expect(r.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect([...r.raw]).toEqual([...PNG]);
    expect((await mira.call('GET', `/api/sync/file/${HASH}`, { headers: { 'if-none-match': `"${HASH}"` } })).status).toBe(304);
    expect((await noor.call('GET', `/api/sync/file/${HASH}`)).status).toBe(404);
    expect((await send('GET', `/api/sync/file/${HASH}`)).status).toBe(401);
    // Something that is no picture or film is only ever bytes, whatever it was sent as.
    const page = new TextEncoder().encode('<script>alert(1)</script>'), h = createHash('sha256').update(page).digest('hex');
    await mira.call('PUT', `/api/sync/blobs/${h}/0?size=${page.length}`, { body: page, headers: { 'content-type': 'text/html' } });
    expect((await mira.call('GET', `/api/sync/file/${h}`)).headers.get('content-type')).toBe('application/octet-stream');
  });

  it('knows the pictures and films Ghast keeps by their first bytes', () => {
    const b = (...v: number[]) => Uint8Array.from([...v, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(mediaType(PNG)).toBe('image/png');
    expect(mediaType(b(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(mediaType(b(0x1a, 0x45, 0xdf, 0xa3))).toBe('video/webm');
    expect(mediaType(Uint8Array.from([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]))).toBe('video/mp4');
    expect(mediaType(new TextEncoder().encode('<html>'))).toBe('application/octet-stream');
  });
});

describe('the sign-in page', () => {
  it('shows one real block from the example project, its why word for word, and no placeholder slots', () => {
    const gate = fs.readFileSync(path.join(__dirname, '..', 'src', 'web', 'gate.tsx'), 'utf8');
    const why = gate.match(/EXAMPLE_WHY = '([^']+)'/)?.[1];
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'Resources', 'Demo', 'entries.json'), 'utf8'));
    const entries: { imageFile?: string; rationale?: string }[] = Array.isArray(raw) ? raw : raw.entries;
    expect(entries.find(e => e.imageFile === 'demo-mondrian-lozenge.jpg')?.rationale).toBe(why);
    expect(fs.readFileSync(path.join(__dirname, '..', 'build.mjs'), 'utf8')).toMatch(/Resources\/Demo\/images\/mondrian-lozenge\.jpg', `\$\{web\}\/example\.jpg`/);
    expect(gate).not.toMatch(/'A screen', 'A file', 'A note'/);
  });

  it('slims signup with silent handle derivation, Edit handle reveal, ethical value line, and ?keep= preview strip', () => {
    const gate = fs.readFileSync(path.join(__dirname, '..', 'src', 'web', 'gate.tsx'), 'utf8');
    const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'app.tsx'), 'utf8');
    expect(gate).toContain("PENDING_KEEP_KEY = 'ghast.pendingKeep'");
    expect(gate).toContain('Free forever · 10 GB synced · zero ads · never trained on');
    expect(gate).toContain('Edit handle');
    expect(gate).toContain('gate-keep-strip');
    expect(gate).toContain('in your Ghast');
    expect(app).toContain("PENDING_KEEP_KEY = 'ghast.pendingKeep'");
    expect(app).toContain("toast('Kept in your Inbox')");
  });

  it('promotes Explore in the dock, unblocks mobile Explore, adds Load more pagination, optimistic + Keep, FirstRun escapes, and GettingStarted extension step', () => {
    const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'app.tsx'), 'utf8');
    const home = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'views', 'home.tsx'), 'utf8');
    const fr = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'views', 'firstrun.tsx'), 'utf8');
    const startWeb = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'views', 'start-web.tsx'), 'utf8');

    // Bottom dock uses Explore label and defaults straight to { at: 'explore' }.
    expect(app).toMatch(/className=\{`tile shared \$\{here === 'shared' \? 'on' : ''\}`\}[\s\S]*?<span>Explore<\/span>/);
    expect(app).toMatch(/const toShared = \(\) => \{[^}]*setWhere\(\{ at: 'explore' \}\)/);
    expect(app).toContain('topbar-loupe-btn');

    // ExploreView is no longer gated by phoneNewcomer, supports offset pagination, and gives instant optimistic ✓ Kept feedback.
    expect(home).not.toMatch(/<ExploreView[^>]*phoneNewcomer/);
    expect(home).toContain("params.set('offset', String(offset))");
    expect(home).toContain('Load more');
    expect(home).toContain("isSaved ? '✓ Kept' : '+ Keep'");
    expect(home).toContain("isSaved ? '✓ Kept' : '+ Keep in Ghast'");

    // FirstRun offers prominent 1-click escape to Explore and Are.na/Pinterest import shortcut.
    expect(fr).toContain('Skip straight to Explore');
    expect(fr).toContain('Import from Are.na or Pinterest');

    // GettingStarted includes the browser extension step opening ExtensionSheet.
    expect(startWeb).toContain('Save from anywhere (browser extension)');
    expect(startWeb).toContain('<ExtensionSheet');
  });
});

