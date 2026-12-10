import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from '../service/src/app';
import { localEnv } from '../service/src/local';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const HASH = createHash('sha256').update(PNG).digest('hex');

const makeService = () => {
  const app = createApp(localEnv(schema), { log: () => {} });
  const call = async (method: string, url: string, body?: unknown, token?: string, type = 'application/json') => {
    const r = await app(new Request('https://ghast.example' + url, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'content-type': type } : {}),
      },
      body: body === undefined ? undefined : body instanceof Uint8Array ? (body as unknown as BodyInit) : JSON.stringify(body),
    }));
    const text = await r.text();
    let data: any = text;
    try { data = JSON.parse(text); } catch { /* HTML page */ }
    return { status: r.status, text, data };
  };
  return { call };
};

describe('Wave 1: Profile link-in-bio shelves, mobile auto-Grid Board, and poem preservation', () => {
  it('persists up to 5 profile links and pinned shelves and renders Shelves first on /<handle>', async () => {
    const { call } = makeService();
    const signup = await call('POST', '/api/signup', { handle: 'wren', email: 'wren@example.com', password: 'correct horse battery', name: 'Wren' });
    expect(signup.status).toBe(201);
    const token = signup.data.token;

    await call('PUT', '/api/rooms/field-notes', { title: 'Field notes', note: 'Sketches & light', what: 'project', visibility: 'public', blocks: [{ id: 'a', title: 'Sunlit wall', why: 'Warm shadow', kind: 'note', body: 'Line one\nLine two' }] }, token);
    await call('PUT', '/api/rooms/archive-misc', { title: 'Archive misc', note: 'Odds and ends', what: 'project', visibility: 'public', blocks: [{ id: 'b', title: 'Scrap', why: 'Test', kind: 'note', body: 'Note' }] }, token);

    const patch = await call('PATCH', '/api/me', {
      name: 'Wren Studio',
      bio: 'Designing calm digital tools.',
      links: ['https://wren.design', 'https://are.na/wren', 'https://instagram.com/wren', 'https://github.com/wren', 'https://read.cv/wren', 'https://ignored-sixth.example'],
      pinned: ['field-notes'],
    }, token);
    expect(patch.status).toBe(200);

    const profJson = await call('GET', '/api/u/wren');
    expect(profJson.status).toBe(200);
    expect(profJson.data.links).toHaveLength(5);
    expect(profJson.data.pinned).toEqual(['field-notes']);

    const profHtml = await call('GET', '/wren');
    expect(profHtml.status).toBe(200);
    expect(profHtml.text).toContain('wren.design');
    expect(profHtml.text).toContain('are.na/wren');
    expect(profHtml.text).toContain('read.cv/wren');
    expect(profHtml.text).not.toContain('ignored-sixth.example');
    expect(profHtml.text).toContain('class="shelves-sec"');
    const shelfIdx = profHtml.text.indexOf('Field notes');
    const restIdx = profHtml.text.indexOf('Archive misc');
    expect(shelfIdx).toBeGreaterThan(-1);
    expect(restIdx).toBeGreaterThan(shelfIdx);
  });

  it('renders Board on desktop with mobile auto-Grid wrapper by default, ?view=board explicitly, and preserves poem line breaks', async () => {
    const { call } = makeService();
    const signup = await call('POST', '/api/signup', { handle: 'mira', email: 'mira@example.com', password: 'correct horse battery', name: 'Mira' });
    const token = signup.data.token;
    await call('PUT', `/api/files/${HASH}`, PNG, token, 'image/png');

    const board = {
      items: [
        { id: 'r1', kind: 'ref', ref: 'p1', x: 40, y: 40, w: 220, h: 200, z: 1 },
        { id: 't1', kind: 'text', text: 'First stanza\nSecond stanza', x: 300, y: 40, w: 240, h: 120, size: 'l', z: 2 },
      ],
    };
    const put = await call('PUT', '/api/rooms/poems', {
      title: 'Poems & Frames',
      what: 'project',
      visibility: 'public',
      board,
      blocks: [
        { id: 'p1', title: 'Morning', why: 'Soft grain', kind: 'note', body: 'Row one\nRow two\nRow three' },
      ],
    }, token);
    expect(put.status).toBe(200);

    // Default route includes auto-responsive desktop Board + mobile Grid fallback
    const autoPage = await call('GET', '/mira/poems');
    expect(autoPage.status).toBe(200);
    expect(autoPage.text).toContain('class="pub-board-auto"');
    expect(autoPage.text).toContain('class="pub-board-desktop"');
    expect(autoPage.text).toContain('class="pub-board-phone"');
    expect(autoPage.text).toContain('href="/mira/poems?view=board"');
    expect(autoPage.text).toContain('white-space:pre-wrap');

    // ?view=board renders Board unconditionally even on mobile
    const boardPage = await call('GET', '/mira/poems?view=board');
    expect(boardPage.status).toBe(200);
    expect(boardPage.text).toContain('class="pub-board"');
    expect(boardPage.text).not.toContain('class="pub-board-auto"');
  });
});
