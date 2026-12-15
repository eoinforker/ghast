// Stage 2: the Board canvas, published Board as a public garden, offered principles,
// Recurring themes in Standards, and the four-place routes.
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from '../service/src/app';
import { localEnv, readMigrations, sqliteDB } from '../service/src/local';
import { migrate } from '../service/src/migrate';
import {
  addFrame, addText, cleanCanvas, firstCanvas, inFrame, moveItems, placeRef, reconcileCanvas, removeItems, resizeItem, shareableCanvas,
} from '../src/core/board';
import { pathOf, routeOf } from '../src/core/routes';
import { buildStandards, offerPrinciples } from '../src/core/standards';
import { Entry, newEntry } from '../src/core/types';

const schema = fs.readFileSync(path.join(__dirname, '..', 'service', 'schema.sql'), 'utf8');
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const hash = createHash('sha256').update(PNG).digest('hex');

let seq = 0;
const entry = (fields: Partial<Entry> = {}, project = 'Garden'): Entry =>
  Object.assign(newEntry(fields.kind ?? 'capture', project, new Date(Date.parse('2026-11-01T10:00:00Z') + (seq++) * 86_400_000)), fields);

const makeService = () => {
  const app = createApp(localEnv(schema), { log: () => {} });
  const call = async (method: string, url: string, body?: unknown, token?: string, type = 'application/json') => {
    const r = await app(new Request('https://ghast.test' + url, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': type } : {}) },
      body: body === undefined ? undefined : body instanceof Uint8Array ? (body as unknown as BodyInit) : JSON.stringify(body),
    }));
    const text = await r.text();
    let data: any = text; try { data = JSON.parse(text); } catch { /* HTML page */ }
    return { status: r.status, data, text, headers: r.headers };
  };
  return { call };
};

describe('Board canvas model (core/board.ts)', () => {
  it('places entries neatly, moves frames with their contents, resizes, removes and restores references', () => {
    const a = entry({ title: 'Poster A', imageFile: 'a.png', width: 800, height: 1000 });
    const b = entry({ title: 'Poster B', imageFile: 'b.png', width: 1200, height: 800 });
    const c = entry({ title: 'Note C', kind: 'note', body: 'graphic design is not my passion' });

    let canvas = firstCanvas(undefined, [a, b]);
    expect(canvas.items).toHaveLength(2);

    // Add a frame around item a and verify inFrame picks it up.
    const itemA = canvas.items.find(i => i.ref === a.id)!;
    const framed = addFrame(canvas, itemA.x - 20, itemA.y - 20, itemA.w + 40, itemA.h + 40, 'Posters');
    canvas = framed.canvas;
    expect(inFrame(canvas, framed.id)).toContain(itemA.id);

    // Add a huge display text block and move it.
    const t = addText(canvas, 50, 50, 'xl', 'graphic design is not my passion');
    canvas = moveItems(t.canvas, [t.id], 30, 40);
    const movedText = canvas.items.find(i => i.id === t.id)!;
    expect({ x: movedText.x, y: movedText.y }).toEqual({ x: 80, y: 90 });

    // Resize keeps ratio for pictures and allows free sizing for text.
    const resized = resizeItem(canvas, itemA.id, 480, 100, true);
    const ra = resized.items.find(i => i.id === itemA.id)!;
    expect(ra.w).toBe(480);
    expect(ra.h).toBe(Math.round(480 * itemA.h / itemA.w));

    // Remove a reference from the board: remembered in hidden, does not auto-reappear on reconcile.
    const removed = removeItems(resized, [itemA.id]);
    expect(removed.hidden).toContain(a.id);
    const reconciled = reconcileCanvas(removed, [a, b, c]);
    expect(reconciled.items.some(i => i.ref === a.id)).toBe(false);
    expect(reconciled.items.some(i => i.ref === c.id)).toBe(true);

    // Restore a reference back onto the board.
    const restored = placeRef(reconciled, a, 120, 140);
    expect(restored.hidden).not.toContain(a.id);
    expect(restored.items.find(i => i.ref === a.id)).toMatchObject({ x: 120, y: 140 });
  });

  it('strips disallowed references and hidden ids when preparing a canvas for publishing', () => {
    const a = entry({ title: 'Public', imageFile: 'a.png' });
    const secret = entry({ title: 'Private', imageFile: 'b.png', neverShare: true });
    let canvas = firstCanvas(undefined, [a, secret]);
    canvas = addText(canvas, 10, 10, 'l', 'A public garden').canvas;
    canvas = { ...canvas, hidden: ['gone-id'] };

    const safe = shareableCanvas(canvas, new Set([a.id]))!;
    expect(safe.hidden).toBeUndefined();
    expect(safe.items.some(i => i.ref === secret.id)).toBe(false);
    expect(safe.items.some(i => i.ref === a.id)).toBe(true);
    expect(safe.items.some(i => i.kind === 'text')).toBe(true);

    // cleanCanvas drops hostile shapes and keeps valid items.
    expect(cleanCanvas(null)).toBeUndefined();
    const cleaned = cleanCanvas({ items: [{ id: 'bad', kind: 'nope', x: 0, y: 0, w: 10, h: 10, z: 0 }, { id: 'ok', kind: 'text', x: 10, y: 20, w: 200, h: 60, z: 1, text: 'Hi', size: 'xl' }] })!;
    expect(cleaned.items).toHaveLength(1);
    expect(cleaned.items[0]).toMatchObject({ id: 'ok', kind: 'text', size: 'xl' });
  });
});

describe('Published Board as a public garden', () => {
  it('stores a project board, renders the arrangement by default with a Board / Grid toggle, and escapes text safely', async () => {
    const { call } = makeService();
    const { token } = (await call('POST', '/api/signup', { handle: 'nia', email: 'nia@example.com', password: 'correct horse', name: 'Nia' })).data;
    await call('PUT', `/api/files/${hash}`, PNG, token, 'image/png');

    const board = {
      items: [
        { id: 'f1', kind: 'frame', title: 'Posters <script>alert(1)</script>', x: 0, y: 0, w: 620, h: 420, z: 1 },
        { id: 'r1', kind: 'ref', ref: 'ref-1', x: 40, y: 60, w: 240, h: 240, z: 2 },
        { id: 'r-secret', kind: 'ref', ref: 'never-sent', x: 300, y: 60, w: 240, h: 240, z: 3 },
        { id: 't1', kind: 'text', text: 'graphic design is not my passion', size: 'xl', x: 320, y: 120, w: 400, h: 120, z: 4 },
      ],
    };
    const put = await call('PUT', '/api/rooms/garden', {
      title: 'Digital Garden',
      note: 'Arranged like my desk.',
      what: 'project',
      board,
      blocks: [{ id: 'ref-1', title: 'Swiss poster', why: 'Bold grid', kind: 'capture', file: hash }],
    }, token);
    expect(put.status).toBe(200);

    // Public page renders the Board by default, strips unshared refs, escapes HTML, zero scripts.
    const page = await call('GET', '/nia/garden');
    expect(page.status).toBe(200);
    expect(page.text).toContain('class="pub-board"');
    expect(page.text).toContain('graphic design is not my passion');
    expect(page.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(page.text).not.toContain('<script>');
    expect(page.text).not.toContain('never-sent');
    expect(page.text).toContain('href="/nia/garden?view=grid"');

    // ?view=grid switches to the grid layout with a link back to the Board.
    const gridPage = await call('GET', '/nia/garden?view=grid');
    expect(gridPage.status).toBe(200);
    expect(gridPage.text).not.toContain('class="pub-board"');
    expect(gridPage.text).toContain('class="grid"');
    expect(gridPage.text).toContain('href="/nia/garden"');

    // By-link pages also render the published Board and support ?view=grid.
    const linkPut = await call('PUT', '/api/rooms/garden-link', {
      title: 'Private Garden',
      what: 'project',
      visibility: 'link',
      board,
      blocks: [{ id: 'ref-1', title: 'Swiss poster', why: 'Bold grid', kind: 'capture', file: hash }],
    }, token);
    expect(linkPut.status).toBe(200);
    const linkPage = await call('GET', linkPut.data.path);
    expect(linkPage.status).toBe(200);
    expect(linkPage.text).toContain('class="pub-board"');
    expect(linkPage.text).toContain(`href="${linkPut.data.path}?view=grid"`);
  });

  it('adds the board column cleanly through migration 0010_board', async () => {
    const migrations = readMigrations(path.join(__dirname, '..', 'service', 'migrations'));
    const db = sqliteDB(':memory:', '');
    expect(await migrate(db, migrations.filter(m => m.id < '0010'))).toContain('0009_standards');
    expect(await migrate(db, migrations)).toEqual(['0010_board', '0011_critique']);
    const cols = (await db.prepare('PRAGMA table_info(rooms)').all<{ name: string }>()).results.map(c => c.name);
    expect(cols).toContain('board');
  });
});

describe('Offered principles (core/standards.ts)', () => {
  it('offers a principle when two whys repeat an idea outside built-in concepts, and respects dismissals and existing principles', () => {
    const e1 = entry({ title: 'Book cover', rationale: 'Generous paper margins let the headline breathe.' });
    const e2 = entry({ title: 'Poster', rationale: 'Wide margins around the poster frame keep it calm.' });
    const doc = buildStandards({ entries: [e1, e2], scope: 'Garden', audience: 'self' });

    const offers = offerPrinciples([e1, e2], doc.principles);
    expect(offers.length).toBeGreaterThan(0);
    expect(offers[0].word).toMatch(/^margin/);
    expect(offers[0].cites).toHaveLength(2);

    // Dismissing hides that offer.
    expect(offerPrinciples([e1, e2], doc.principles, new Set([offers[0].key]))).toHaveLength(0);

    // Once accepted as a principle containing that concept, it is no longer offered.
    const withPrinciple = [...doc.principles, { key: 'own:1', text: 'Keep generous margins.', said: true, from: 'yours' as const, basis: 'Written by you', cites: [] }];
    expect(offerPrinciples([e1, e2], withPrinciple)).toHaveLength(0);
  });
});

describe('Phase 2 routes (core/routes.ts)', () => {
  it('maps the four places, search ?color= params, and project views to clean /app/ addresses and back', () => {
    expect(pathOf({ at: 'shared' })).toBe('/app/shared');
    expect(routeOf('/app/shared')).toEqual({ at: 'shared' });
    expect(routeOf('/app/library/rooms')).toEqual({ at: 'shared' });
    expect(pathOf({ at: 'search' })).toBe('/app/search');
    expect(routeOf('/app/search')).toEqual({ at: 'search' });
    expect(pathOf({ at: 'search', color: '#C45335' })).toBe('/app/search?color=%23c45335');
    expect(routeOf('/app/search?color=%23c45335')).toEqual({ at: 'search', color: '#c45335' });
    expect(routeOf('/app/search', '?q=poster&color=1d6f52')).toEqual({ at: 'search', q: 'poster', color: '#1d6f52' });
    for (const view of ['board', 'timeline']) {
      const p = pathOf({ at: 'project', project: 'My Garden', view });
      expect(p).toBe(`/app/p/My%20Garden/${view}`);
      expect(routeOf(p)).toEqual({ at: 'project', project: 'My Garden', view });
    }
    for (const dead of ['/app/p/My%20Garden/standards', '/app/p/My%20Garden/dropped', '/app/p/My%20Garden/deadends', '/app/p/My%20Garden/export', '/app/p/My%20Garden/tell', '/app/p/My%20Garden/review', '/app/library/throughlines']) {
      expect(routeOf(dead), dead).toEqual({ at: 'none' });
    }
  });
});
