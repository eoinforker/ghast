import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { edgesOf } from '../src/renderer/fingers';

// What GAPS-APP's first pass fixed, held here: a why in the web composer, a phone that answers a finger, and the
// phone's bar of four places with a floating add.

const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const app = read('src/renderer/app.tsx');
const css = ['styles.css', 'ghast.css', 'chrome.css', 'cover.css', 'occasion.css', 'surfaces.css'].map(f => read(`src/renderer/${f}`)).join('\n') + read('src/web/web.css');

describe('the web composer', () => {
  it('has a why under a link (a note is its own words), kept with it in the same call, into the project chosen, and starts empty each time', () => {
    expect(app).toMatch(/\{pop === 'link' && <label className="cp-why"><textarea[^>]*aria-label="Why this\?"/);
    expect(app).toMatch(/call(?:<[^>]+>)?\('addNote', into, \{ kind: 'note',[^\n]*body: text,?\s*\}\)/);
    expect(app).toMatch(/call(?:<[^>]+>)?\('addNote', into, \{ kind: 'link', link, label: [^}]*\.\.\.why \}\)/);
    expect(app).toMatch(/className="saved-chips cp-into" role="radiogroup" aria-label="Into project"/);
    expect(app).toMatch(/const compose = \(w: 'note' \| 'link'\) => \{ setDraft\(''\);[^\n]*setDraftWhy\(''\);[^\n]*setPop\(w\); \}/);
  });
});

describe('a phone', () => {
  it('draws no ring after a tap, and shows a press under the finger at once', () => {
    expect(css).toMatch(/\.by-touch :focus-visible \{ outline: none; \}/);
    const touch = css.slice(css.indexOf('/* ——— Fingers'));
    expect(touch).toMatch(/@media \(hover: none\) \{[^}]*\.door:active[^}]*\{ background: var\(--press\); transition-duration: var\(--t-instant\); \}/);
    expect(read('src/renderer/chrome.css')).toMatch(/@media \(hover: none\) \{\s*\.block:active/);
  });

  it('fades a sideways row only at an edge with more beyond it', () => {
    expect(edgesOf(0, 300, 300)).toBe('');
    expect(edgesOf(0, 300, 600)).toBe('r');
    expect(edgesOf(150, 300, 600)).toBe('lr');
    expect(edgesOf(300, 300, 600)).toBe('l');
    expect(edgesOf(299.5, 300, 600)).toBe('l');
    for (const at of ['r', 'l', 'lr']) expect(css).toContain(`[data-more="${at}"] { mask-image: linear-gradient(`);
  });

  it('has one flat labelled bar of four places, with adding as its round button', () => {
    const bar = app.slice(app.indexOf('<nav className="dock bar"'), app.indexOf('</nav>', app.indexOf('<nav className="dock bar"')));
    expect([...bar.matchAll(/<span[^>]*>([A-Z][a-z]+)<\/span>/g)].map(m => m[1])).toEqual(['Library', 'Search', 'Shared', 'You']);
    expect(bar).toMatch(/className=\{`round add fab /);
    const look = read('src/renderer/look.css');
    expect(look).toMatch(/\.app\.web \.dock\.bar \{ left: 0; right: 0; bottom: 0; translate: none;/);
  });

  it('offers a 4-line Create sheet plus camera and photo library first in the Something sub-sheet', () => {
    const create = app.slice(app.indexOf('<Pop className="add add-sheet" label="Create"'), app.indexOf('</Pop>', app.indexOf('<Pop className="add add-sheet" label="Create"')));
    const createRows = [...create.matchAll(/<span>\{?([^<]+?)\}?<\/span><\/button>/g)].map(m => m[1]);
    expect(createRows).toEqual(['Collection', 'Something', 'Import', 'Extension']);
    const something = app.slice(app.indexOf('<Pop className="add add-sheet something-sheet"'), app.indexOf('</Pop>', app.indexOf('<Pop className="add add-sheet something-sheet"')));
    const rows = [...something.matchAll(/<span>\{?([^<]+?)\}?<\/span><\/button>/g)].map(m => m[1]);
    // The Android app and a phone's browser each offer Camera and Photos, in their own way.
    expect([...new Set(rows.filter(r => !/area/.test(r)))]).toEqual(['Camera', 'Photos', 'Files', 'Paste a link', 'Write a note', 'Voice note']);
    expect(read('src/web/backend.ts')).toMatch(/from === 'camera' \? choose\('image\/\*', false, true\)/);
  });
});

describe('waiting', () => {
  it('keeps a soft small picture on a capture only when it is a small JPEG data address', async () => {
    const { validTiny } = await import('../src/core/types');
    expect(validTiny('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBe(true);
    expect(validTiny('data:image/png;base64,iVBORw0KGgo=')).toBe(false);
    expect(validTiny('data:image/jpeg;base64,AAAA") ; background: url(https://x.example/')).toBe(false);
    expect(validTiny('data:image/jpeg;base64,' + 'A'.repeat(7000))).toBe(false);
    expect(validTiny(undefined)).toBe(false);
    // Both sides keep it only for a capture with a picture, and only a valid one.
    expect(read('src/main/main.ts')).toMatch(/setTinies: \(list: unknown\) => \{[^]*?archive\.get\(x\.id\)\?\.imageFile && validTiny\(x\.tiny\)/);
    expect(read('src/web/backend.ts')).toMatch(/setTinies: \(list: unknown\) => \{[^]*?e\?\.imageFile && validTiny\(x\.tiny\)/);
  });

  it('shows a picture that has not arrived as a mat of its shape, softly drawn when it can be, and skeletons only after a wait', () => {
    expect(css).toMatch(/img\[data-wait\] \{ background-color: var\(--fill\);/);
    expect(css).toMatch(/img\[data-wait\]\[data-tiny\] \{ background-image: var\(--tiny\); \}/);
    expect(css).toMatch(/\.skeleton, \.sk-app > \[aria-hidden\] \{ animation: fade-in var\(--t-gentle\) var\(--ease\) var\(--wait-skeleton\) both; \}/);
    expect(read('src/renderer/styles.css')).toMatch(/--wait-skeleton: 300ms;/);
    // No shimmer or pulse: the skeleton has no animation of its own beyond arriving.
    expect(css).not.toMatch(/@keyframes (shimmer|pulse)/);
    // The window before the archive is read, in a browser and on a computer, is the skeleton, not a blank page.
    expect(read('src/web/main.tsx')).toMatch(/if \(phase === 'boot'\) return <SkeletonApp \/>;/);
    expect(app).toMatch(/if \(!state\) return <SkeletonApp \/>;/);
    expect(read('src/renderer/parts.tsx')).toMatch(/<img src=\{(?:media|thumb)\(entry\.imageFile[^)]*\)\} loading="lazy" decoding="async" alt=\{title\} draggable=\{false\} \{\.\.\.shaped\(entry, small \? 1 : 4 \/ 3\)\} \/>/);
  });
});

describe('toasts', () => {
  it('clear when the screen changes, keep what the change itself said, and can be closed when they carry an action', () => {
    expect(app).toMatch(/useEffect\(\(\) => \{ toastIs\.clear\(\); \}, \[view, tab, lib, room, project, !!focus, settings, !!memory, teamOpen, where\]\);/);
    const parts = read('src/renderer/parts.tsx');
    expect(parts).toMatch(/const clear = \(now = false\) => \{ if \(!now && Date\.now\(\) - at\.current < TOAST_OWN_MS\) return;/);
    expect(app).toMatch(/\{toastAct && <button className="toast-x" onClick=\{\(\) => toastIs\.clear\(true\)\} aria-label="Close"/);
    expect(css).toMatch(/\.app \.toast \{ top: auto; bottom: 30px;/);
  });
});

describe('what was still open after the gaps passes', () => {
  const web = read('src/web/web.css');
  it('on a phone, the toast rises clear of the Getting started pill, and an open card steps aside for it', () => {
    expect(web).toMatch(/\.app\.web:has\(\.fab-wrap \.started-pill\) \.toast\.toast \{ bottom: calc\(var\(--bar\) \+ 66px\); \}/);
    expect(web).toMatch(/\.app\.web:has\(\.toast:not\(\.leaving\)\) \.fab-wrap \.started \{ opacity: 0; pointer-events: none;/);
  });
  it('a field being typed in on the sign-in page darkens its edge only slightly, never a heavy border', () => {
    const focus = [...web.matchAll(/\.gate \.acct input\.wide:focus[^{]*\{([^}]*)\}/g)].map(m => m[1]);
    expect(focus.length).toBeGreaterThan(0);
    for (const f of focus) {
      expect(f).not.toMatch(/var\(--ink\)\)?;|1\.5px|2px|outline: [^n]/);
      const mix = f.match(/color-mix\(in srgb, var\(--ink\) (\d+)%, transparent\)/);
      expect(mix && Number(mix[1])).toBeLessThanOrEqual(30);
    }
    expect(read('src/renderer/ghast.css')).not.toMatch(/\.acct input\.wide:focus \{ box-shadow: inset 0 0 0 1\.5px var\(--ink\)/);
  });
  it('signing out waits for the worker to let go and for its cache to be gone', () => {
    const backend = read('src/web/backend.ts'), sw = read('src/web/sw.js');
    expect(sw).toMatch(/if \(e\.data !== 'forget'\) return;/);
    expect(sw).toMatch(/await caches\.has\(SHELL\)/);
    expect(backend).toMatch(/if \(r\.active\) await told\(r\.active\);/);
    expect(backend).toMatch(/for \(let i = 0; i < 5; i\+\+\) \{ const keys = await caches\.keys\(\); if \(!keys\.length\) break;/);
  });
  it('the Standards page names its sections in words, with no 01, 02, 03 before them', () => {
    for (const f of ['src/core/standards.ts', 'src/renderer/views/standards.tsx']) expect(read(f), f).not.toMatch(/padStart\(2, '0'\)|std-num/);
  });
});
