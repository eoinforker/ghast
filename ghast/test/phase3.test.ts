// Stage 3: craft-matched starters, 3-step onboarding landing in the new project,
// offered first principle, mobile Add to home screen hint, Android media share target,
// live Monthly recap, Granola meeting-notes import, and the Figma plugin.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { firstStandard } from '../src/core/firstrun';
import { parseGranola, parseGranolaMarkdown } from '../src/core/granola';
import { currentMonthLetter } from '../src/core/rewards';
import { ALL_CRAFTS, startersFor } from '../src/core/starters';
import { newEntry } from '../src/core/types';

const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

describe('Craft-matched onboarding starters (core/starters.ts)', () => {
  it('provides six distinct, valid SVG starter works for every craft in MAKES', () => {
    expect(ALL_CRAFTS.sort()).toEqual(['art', 'brand', 'film', 'garden', 'interfaces', 'posters', 'spaces', 'type']);
    const ids = new Set<string>();
    for (const craft of ALL_CRAFTS) {
      const list = startersFor(craft);
      expect(list).toHaveLength(6);
      for (const s of list) {
        expect(s.craft).toBe(craft);
        expect(s.src).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
        expect(s.svg).toContain('<svg ');
        expect(s.w).toBeGreaterThan(400);
        expect(s.h).toBeGreaterThan(400);
        expect(s.title.length).toBeGreaterThan(4);
        ids.add(s.id);
      }
    }
    expect(ids.size).toBe(ALL_CRAFTS.length * 6);
    // Interfaces starters are distinct from Posters and Art starters.
    expect(startersFor('interfaces').map(s => s.id)).not.toEqual(startersFor('posters').map(s => s.id));
    expect(startersFor('interfaces').map(s => s.id)).not.toEqual(startersFor('art').map(s => s.id));
  });
});

describe('3-step onboarding and offered first principle', () => {
  it('uses three focused steps after sign-up and lands directly inside the user’s new project', () => {
    const fr = read('src/renderer/views/firstrun.tsx');
    const app = read('src/renderer/app.tsx');
    expect(fr).toMatch(/welcome \? \['welcome', 'make', 'capture', 'standard'\] : \['make', 'capture', 'standard'\]/);
    expect(fr).toMatch(/Open \$\{project\}/);
    expect(app).toMatch(/if \(project\) \{\s*open\(project\);/);
  });

  it('surfaces a principle from two matching whys even outside the built-in concepts list', () => {
    const res = firstStandard('Posters and print', [
      'Generous paper margins keep the headline calm.',
      'Wide margins around the frame let the type breathe.',
    ]);
    expect(res).not.toBeNull();
    expect(res!.from).toBe(2);
    expect(res!.text).toMatch(/margin/i);
  });
});

describe('Android share target (images & links) and mobile home screen hint', () => {
  it('configures manifest.webmanifest and sw.js to accept shared images and videos via POST /app/share', () => {
    const manifest = JSON.parse(read('src/web/manifest.webmanifest'));
    expect(manifest.share_target.action).toBe('/app/share');
    expect(manifest.share_target.method).toBe('POST');
    expect(manifest.share_target.enctype).toBe('multipart/form-data');
    expect(manifest.share_target.params.files[0]).toMatchObject({ name: 'media', accept: ['image/*', 'video/*'] });

    const sw = read('src/web/sw.js');
    expect(sw).toContain("e.request.method === 'POST' && url.pathname === '/app/share'");
    expect(sw).toContain('ghast-share-v1');
    expect(sw).toContain('Response.redirect(target.toString(), 303)');

    const app = read('src/renderer/app.tsx');
    expect(app).toContain("caches.open('ghast-share-v1')");
    expect(app).toContain("call<Entry | null>('keepPicture'");
  });

  it('shows a quiet dismissible Add to home screen hint on mobile web', () => {
    const home = read('src/renderer/views/home.tsx');
    expect(home).toContain('<HomeScreenHint />');
    expect(home).toContain('beforeinstallprompt');
    expect(home).toContain('display-mode: standalone');
  });
});

describe('Monthly recap live preview (core/rewards.ts)', () => {
  it('builds a live recap for the month still running when references have whys or pictures', () => {
    const now = Date.parse('2026-12-10T12:00:00Z');
    const a = Object.assign(newEntry('capture', 'Interfaces', new Date('2026-12-03T10:00:00Z')), {
      title: 'Command bar', rationale: 'Keep chrome quiet around the search field.', imageFile: 'a.png', origin: 'manual',
    });
    const b = Object.assign(newEntry('capture', 'Interfaces', new Date('2026-12-08T10:00:00Z')), {
      title: 'Empty state', rationale: 'Offer three real actions instead of an empty box.', imageFile: 'b.png', origin: 'manual',
    });
    const letter = currentMonthLetter([a, b], now);
    expect(letter).not.toBeNull();
    expect(letter!.season.title).toBe('December 2026');
    expect(letter!.figures.kept).toBe(2);
    expect(letter!.figures.whys).toBe(2);
    expect(letter!.opening).toContain('2 references kept so far');
  });
});

describe('Granola meeting notes import (core/granola.ts)', () => {
  it('parses Markdown meeting notes into a note plus structured decisions and dropped directions', () => {
    const md = [
      '# Checkout critique',
      'Date: 2026-12-08',
      '',
      '## Decisions',
      '- Keep the summary rail fixed instead of a collapsible drawer because buyers check totals before paying.',
      '',
      '## Dropped',
      '- Multi-step wizard because it hid shipping costs until step 3.',
      '',
      '## Notes',
      '- Decided: Use tabular figures for all prices so columns align cleanly.',
    ].join('\n');

    const items = parseGranolaMarkdown(md);
    expect(items[0]).toMatchObject({ kind: 'note', title: 'Checkout critique', tags: ['granola'] });
    const decisions = items.filter(i => i.kind === 'decision');
    expect(decisions).toHaveLength(2);
    expect(decisions[0].rationale).toContain('buyers check totals');
    expect(decisions[0].alternatives).toContain('a collapsible drawer');
    expect(decisions[1].title).toContain('Use tabular figures');
    const dropped = items.find(i => i.tags.includes('dropped'));
    expect(dropped).toBeDefined();
    expect(dropped!.rationale).toContain('hid shipping costs');
  });

  it('parses Granola JSON exports with multiple documents', () => {
    const json = JSON.stringify({
      documents: {
        d1: {
          title: 'Brand review',
          created_at: '2026-12-05T15:00:00Z',
          notes_markdown: '## Decisions\n- Keep warm off-white paper because pure white feels sterile.',
        },
      },
    });
    const items = parseGranola(json);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ kind: 'note', title: 'Brand review', createdAt: '2026-12-05T15:00:00.000Z' });
    expect(items[1]).toMatchObject({ kind: 'decision', rationale: 'pure white feels sterile.' });
  });
});

describe('Figma plugin (figma-plugin/)', () => {
  it('ships a valid manifest, selection exporter, and sync-backed UI', () => {
    const pluginDir = path.join(__dirname, '..', '..', 'figma-plugin');
    const manifest = JSON.parse(fs.readFileSync(path.join(pluginDir, 'manifest.json'), 'utf8'));
    expect(manifest.main).toBe('code.js');
    expect(manifest.ui).toBe('ui.html');
    expect(manifest.networkAccess.allowedDomains).toContain('https://ghast.eoinfr7.workers.dev');
    const code = fs.readFileSync(path.join(pluginDir, 'code.js'), 'utf8');
    expect(code).toContain("exportAsync({ format: 'PNG'");
    const ui = fs.readFileSync(path.join(pluginDir, 'ui.html'), 'utf8');
    expect(ui).toContain('/api/sync/blobs/');
    expect(ui).toContain('/api/sync/push');
  });
});
