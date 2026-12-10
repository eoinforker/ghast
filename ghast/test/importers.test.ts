import { describe, expect, it } from 'vitest';
import { parseBookmarksCSV, parseBookmarksHTML, parseMarkdownNote } from '../src/core/importers';
import { displayTitle, isRawFilename, newEntry } from '../src/core/types';

describe('universal importers & clean media titles', () => {
  it('cleans raw Android/iOS camera-roll filenames in displayTitle without touching human titles', () => {
    expect(isRawFilename('1796771601234')).toBe(true);
    expect(isRawFilename('IMG_4821.JPG')).toBe(true);
    expect(isRawFilename('PXL_20261210_094113')).toBe(true);
    expect(isRawFilename('Screenshot_2026-12-10-10-30-55')).toBe(true);
    expect(isRawFilename('Poster grid study')).toBe(false);

    const rawPhoto = Object.assign(newEntry('inspiration', 'Inbox'), { title: '1796771601234', imageFile: '1796771601234.jpg' });
    expect(displayTitle(rawPhoto)).toBe('Photo');

    const namedPhoto = Object.assign(newEntry('inspiration', 'Inbox'), { title: 'Swiss exhibition poster', imageFile: 'poster.jpg' });
    expect(displayTitle(namedPhoto)).toBe('Swiss exhibition poster');
  });

  it('parses Netscape browser bookmarks HTML with folders and descriptions', () => {
    const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
      <DL><p>
        <DT><H3>Bookmarks Bar</H3>
        <DL><p>
          <DT><H3>Typography</H3>
          <DL><p>
            <DT><A HREF="https://klim.co.nz" ADD_DATE="1700000000">Klim Type Foundry</A>
            <DD>Sharp grotesk spacing and calm specimen layouts.
            <DT><A HREF="https://fonts.google.com">Google Fonts</A>
          </DL><p>
        </DL><p>
      </DL><p>`;
    const items = parseBookmarksHTML(html);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ kind: 'link', title: 'Klim Type Foundry', url: 'https://klim.co.nz/', folder: 'Typography', why: 'Sharp grotesk spacing and calm specimen layouts.' });
    expect(items[1]).toMatchObject({ kind: 'link', title: 'Google Fonts', folder: 'Typography' });
  });

  it('parses Raindrop / Readwise / Pinterest CSV exports with quoted notes and collections', () => {
    const csv = `title,url,note,folder\n"Swiss Grid, 1961",https://example.com/grid,"Strong asymmetry, zero clutter",Posters\n"Quoted thought",,"Keep captions short and honest",Notes\n`;
    const items = parseBookmarksCSV(csv);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ kind: 'link', title: 'Swiss Grid, 1961', url: 'https://example.com/grid', why: 'Strong asymmetry, zero clutter', folder: 'Posters' });
    expect(items[1]).toMatchObject({ kind: 'note', title: 'Quoted thought', why: 'Keep captions short and honest', folder: 'Notes' });
  });

  it('parses Notion / Obsidian Markdown notes with frontmatter and # headings', () => {
    const md = `---\ntitle: Color restraint\nwhy: Keep one accent colour across the whole product\n---\n# Ignored duplicate heading\nUse pure gallery white paper and emerald only for actions.`;
    const item = parseMarkdownNote('color-restraint.md', md);
    expect(item).toMatchObject({
      kind: 'note',
      title: 'Color restraint',
      why: 'Keep one accent colour across the whole product',
      body: 'Use pure gallery white paper and emerald only for actions.',
    });
  });
});
