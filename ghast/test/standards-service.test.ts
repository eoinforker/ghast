// A person's standards published as a room page on the service: kept as data
// it cleaned, drawn as the same document the app shows (read-only, no
// scripts), its pictures the room's own blocks, public or by link, and a room
// published as standards by a service that can't read them is refused.
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from '../service/src/app';
import { localEnv, readMigrations, sqliteDB } from '../service/src/local';
import { migrate } from '../service/src/migrate';
import { buildStandards, citedBy } from '../src/core/standards';
import { Entry } from '../src/core/types';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const demo: Entry[] = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'Resources', 'Demo', 'entries.json'), 'utf8'));
const mine = demo.filter(e => e.project === 'Margin').map(e => { const x = { ...e }; delete x.example; return x; });
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const hash = createHash('sha256').update(PNG).digest('hex');

const make = () => {
  const app = createApp(localEnv(schema), { log: () => {} });
  const call = async (method: string, url: string, body?: unknown, token?: string, type = 'application/json') => {
    const r = await app(new Request('https://ghast.test' + url, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': type } : {}) },
      body: body === undefined ? undefined : body instanceof Uint8Array ? (body as unknown as BodyInit) : JSON.stringify(body) }));
    const text = await r.text();
    let data: any = text; try { data = JSON.parse(text); } catch { /* a page */ }
    return { status: r.status, data, text, headers: r.headers };
  };
  return { call };
};

describe('standards as a room page', () => {
  const doc = buildStandards({ entries: mine, scope: 'Margin', projects: [{ name: 'Margin', about: 'A Mac app that keeps a designer’s process.' }], audience: 'agent', now: Date.parse('2026-12-08T12:00:00Z') });
  const ids = citedBy(doc), by = new Map(mine.map(e => [e.id, e]));
  const first = doc.principles[0].cites[0].id;
  const blocks = ids.map(id => { const e = by.get(id)!; return { id, title: e.title, why: e.rationale, kind: 'capture', madeAt: e.createdAt, file: id === first ? hash : '' }; });

  it('keeps the document, draws it as the standards page, and links each citation to its block', async () => {
    const { call } = make();
    const { token } = (await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse', name: 'Example designer' })).data;
    expect((await call('PUT', `/api/files/${hash}`, PNG, token, 'image/png')).status).toBe(200);
    const put = await call('PUT', '/api/rooms/margin-standards', { title: 'Margin standards', note: 'The standards of Margin.', blocks, what: 'standards', standards: doc }, token);
    expect(put.status).toBe(200);
    expect(put.data).toMatchObject({ standards: true, path: '/mira/margin-standards', count: blocks.length });
    const page = await call('GET', '/mira/margin-standards');
    expect(page.status).toBe(200);
    expect(page.text).toContain('<article class="std">');
    expect(page.text).toContain('<h1>Margin</h1>');
    expect(page.text).toContain('<p class="std-by">Standards by Example designer</p>');
    expect(page.text).not.toContain('std-kicker'); // the name once, no label over it
    expect(page.text).toContain('<p class="std-lede said">A Mac app that keeps a designer’s process.</p>');
    expect(page.text).toContain(`<p class="std-pt">${doc.principles[0].text}</p>`);
    expect(page.text).toContain(`<a class="std-thumb" href="/mira/margin-standards/${encodeURIComponent(first)}"`);
    expect(page.text).toContain(`<img src="/files/${hash}"`);
    expect(page.text).toMatch(/From \d+ captures, \d+ with a why\. No model wrote it\./);
    expect(page.text).not.toMatch(/<script/i);
    expect(page.text).toContain('<link rel="canonical" href="https://ghast.test/mira/margin-standards">');
    // Its blocks are the room's: each has its page, and the room is listed on the person's page.
    expect((await call('GET', `/mira/margin-standards/${encodeURIComponent(first)}`)).status).toBe(200);
    expect((await call('GET', '/api/u/mira')).data.rooms[0]).toMatchObject({ slug: 'margin-standards', what: 'standards' });
  });

  it('by a link: the same page, no index, citations opening only the picture itself', async () => {
    const { call } = make();
    const { token } = (await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse', name: 'Mira' })).data;
    await call('PUT', `/api/files/${hash}`, PNG, token, 'image/png');
    const put = await call('PUT', '/api/rooms/margin-standards', { title: 'Margin standards', blocks, what: 'standards', standards: doc, visibility: 'link' }, token);
    expect(put.data.path).toMatch(/^\/s\/[\w-]+$/);
    const page = await call('GET', put.data.path);
    expect(page.text).toContain('<article class="std">');
    expect(page.text).toContain('Shared with you by Mira, by a link. It is not public.');
    expect(page.text).toContain('<meta name="robots" content="noindex">');
    expect(page.text).toContain(`<a class="std-thumb" href="/files/${hash}"`);
    expect(page.text).not.toContain('/mira/margin-standards/');
    expect((await call('GET', '/mira/margin-standards')).status).toBe(404);
  });

  it('keeps only what it cleaned: words are text, nothing struck, nothing unreadable', async () => {
    const { call } = make();
    const { token } = (await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse' })).data;
    expect((await call('PUT', '/api/rooms/x', { title: 'X', blocks: [], what: 'standards', standards: { v: 9 } }, token)).status).toBe(400);
    expect((await call('PUT', '/api/rooms/x', { title: 'X', blocks: [], what: 'standards' }, token)).status).toBe(400);
    const hostile = { ...doc, scope: '<img src=x onerror=alert(1)>', principles: [{ ...doc.principles[0], text: '</p><script>alert(1)</script>' }, { ...doc.principles[1], struck: true }], palette: [{ hex: 'red;background:url(//evil)', cites: [] }] };
    expect((await call('PUT', '/api/rooms/x', { title: 'X', blocks: [], what: 'standards', standards: hostile }, token)).status).toBe(200);
    const page = (await call('GET', '/mira/x')).text;
    expect(page).not.toMatch(/<script>alert|<img src=x/);
    expect(page).toContain('&lt;/p&gt;&lt;script&gt;');
    expect(page).not.toContain(doc.principles[1].text);
    expect(page).not.toContain('evil');
    // A plain room is still a plain room.
    await call('PUT', '/api/rooms/plain', { title: 'Plain', blocks: [{ id: 'b1', title: 'One', kind: 'capture' }] }, token);
    expect((await call('GET', '/mira/plain')).text).not.toContain('<article class="std">');
  });

  it('adds one column, by a numbered migration, to a database made before standards', async () => {
    const migrations = readMigrations(path.join(__dirname, '..', 'service', 'migrations'));
    const db = sqliteDB(':memory:', '');
    expect(await migrate(db, migrations.filter(m => m.id < '0009'))).toContain('0008_teams');
    expect(await migrate(db, migrations)).toEqual(['0009_standards']);
    const cols = (await db.prepare('PRAGMA table_info(rooms)').all<{ name: string }>()).results.map(c => c.name);
    expect(cols).toContain('standards');
  });
});
