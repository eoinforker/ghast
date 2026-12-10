import { useRef, useState } from 'react';
import { ImportedItem, parseBookmarksCSV, parseBookmarksHTML, parseInstagramArchive, parseMarkdownNote, parsePinterestExport } from '../../core/importers';
import { call } from '../api';
import { Icon, I } from '../parts';
import { Sheet } from './sheets';

export type ImportKind = 'bookmarks' | 'csv' | 'markdown' | 'instagram' | 'pinterest';

const META: Record<ImportKind, { title: string; accept: string; multiple: boolean; hint: string; button: string; tip: string }> = {
  instagram: {
    title: 'Import Instagram archive',
    accept: '.json,application/json',
    multiple: true,
    hint: 'Choose JSON files from your Instagram Data Download (posts_1.json, saved_posts.json, or saved_collections.json). Captions become your whys.',
    button: 'Choose Instagram .json',
    tip: 'Instagram → Accounts Center → Download your information → JSON format.',
  },
  pinterest: {
    title: 'Import Pinterest export',
    accept: '.json,.csv,.html,.htm,application/json,text/csv,text/html',
    multiple: false,
    hint: 'Import a Pinterest JSON, CSV, or bookmarks HTML export. Pin notes become your whys and boards can stay grouped.',
    button: 'Choose Pinterest file',
    tip: 'Supports Pinterest data export JSON, CSV exports, and bookmark HTML.',
  },
  bookmarks: {
    title: 'Import browser bookmarks',
    accept: '.html,.htm,text/html',
    multiple: false,
    hint: 'Export bookmarks as HTML from Chrome, Safari, Arc, or Firefox. Folders can become collections automatically.',
    button: 'Choose bookmarks.html',
    tip: 'In Chrome/Arc: Bookmark Manager → Export bookmarks.',
  },
  csv: {
    title: 'Import CSV bookmarks',
    accept: '.csv,text/csv',
    multiple: false,
    hint: 'Works with Raindrop, Readwise, Pocket, Cosmos, and Pinterest CSV exports. Notes and excerpts become your whys.',
    button: 'Choose CSV file',
    tip: 'Reads URL, title, note/excerpt, and folder/collection columns.',
  },
  markdown: {
    title: 'Import Markdown & notes',
    accept: '.md,.markdown,.txt,text/markdown,text/plain',
    multiple: true,
    hint: 'Pick one or more Markdown or plain-text files from Notion, Obsidian, or Apple Notes.',
    button: 'Choose .md or .txt files',
    tip: 'YAML frontmatter (title, url, why) and # headings are preserved.',
  },
};

/**
 * Universal local-first importer sheet for Instagram archives, Pinterest exports,
 * browser bookmarks (.html), CSV exports, and Markdown notes.
 * When opened inside a specific collection, imports straight into that collection by default.
 */
export function UniversalImportSheet({ kind, project, onDone, onClose, toast }: {
  kind: ImportKind; project: string; onDone: (project: string) => void; onClose: () => void; toast: (t: string) => void;
}) {
  const m = META[kind];
  const fileRef = useRef<HTMLInputElement>(null);
  const inSpecificCollection = !!project && project !== 'Inbox';
  const [items, setItems] = useState<ImportedItem[]>([]);
  const [into, setInto] = useState(project || 'Inbox');
  const [byFolder, setByFolder] = useState(!inSpecificCollection && (kind === 'bookmarks' || kind === 'csv' || kind === 'pinterest'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fileLabel, setFileLabel] = useState('');

  const readFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setError('');
    try {
      const parsed: ImportedItem[] = [];
      if (kind === 'markdown') {
        for (const f of Array.from(files).slice(0, 200)) {
          const item = parseMarkdownNote(f.name, await f.text());
          if (item) parsed.push(item);
        }
        setFileLabel(files.length === 1 ? files[0].name : `${files.length} files`);
      } else if (kind === 'instagram') {
        for (const f of Array.from(files).slice(0, 20)) {
          parsed.push(...parseInstagramArchive(await f.text()));
        }
        setFileLabel(files.length === 1 ? files[0].name : `${files.length} files`);
      } else {
        const f = files[0];
        const text = await f.text();
        setFileLabel(f.name);
        if (kind === 'pinterest') parsed.push(...parsePinterestExport(text));
        else if (kind === 'bookmarks') parsed.push(...parseBookmarksHTML(text));
        else parsed.push(...parseBookmarksCSV(text));
      }
      if (!parsed.length) {
        setItems([]);
        return setError(kind === 'instagram' ? 'No posts or saved items found in that Instagram JSON.' : kind === 'pinterest' ? 'No pins found in that file.' : kind === 'bookmarks' ? 'No bookmarks found in that HTML file.' : kind === 'csv' ? 'No links or notes found in that CSV.' : 'Those files were empty.');
      }
      setItems(parsed.slice(0, 400));
    } catch {
      setError('Couldn’t read that file.');
    }
  };

  const folders = [...new Set(items.map(i => i.folder).filter(Boolean) as string[])];

  const run = async () => {
    if (!items.length || busy) return;
    setBusy(true);
    setError('');
    try {
      const fallback = into.trim() || project || 'Inbox';
      const createdProjects = new Set<string>();
      const ensure = async (name: string) => {
        if (createdProjects.has(name)) return;
        await call('createProject', name);
        createdProjects.add(name);
      };
      let added = 0;
      let firstProject = fallback;
      for (const item of items) {
        const target = byFolder && item.folder ? item.folder : fallback;
        if (added === 0) firstProject = target;
        await ensure(target);
        if (item.kind === 'link' && item.url) {
          await call('addNote', target, { kind: 'link', title: item.title, link: item.url, body: item.url, rationale: item.why ?? '', ...(item.createdAt ? { createdAt: item.createdAt } : {}) });
        } else {
          await call('addNote', target, { kind: 'note', title: item.title, body: item.body || item.title, rationale: item.why ?? '', ...(item.createdAt ? { createdAt: item.createdAt } : {}) });
        }
        added++;
      }
      const pCount = createdProjects.size;
      toast(`Imported ${added} reference${added === 1 ? '' : 's'} into ${pCount === 1 ? firstProject : `${pCount} collections`}`);
      onDone(firstProject);
      onClose();
    } catch {
      setError('Import didn’t finish. Try a smaller file.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title={m.title} onClose={onClose} wide>
      <div className="imp-sheet">
        <p className="set-note">{m.hint}</p>
        <input ref={fileRef} type="file" accept={m.accept} multiple={m.multiple} hidden onChange={e => { readFiles(e.target.files); e.target.value = ''; }} />
        <div className="row">
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
            <Icon d={I.folder} size={14} />{fileLabel ? `Replace (${fileLabel})` : m.button}
          </button>
        </div>
        {!items.length && !error && <p className="quiet small">{m.tip}</p>}
        {error && <p className="acct-error" role="alert">{error}</p>}
        {items.length > 0 && (
          <div className="imp-preview">
            <p className="imp-count">
              <b>{items.length}</b> {items.length === 1 ? 'reference' : 'references'} ready
              {folders.length > 0 && byFolder ? ` across ${folders.length} ${folders.length === 1 ? 'collection' : 'collections'}` : ` for ${into.trim() || 'Inbox'}`}
            </p>
            {folders.length > 0 && (
              <label className="imp-opt">
                <input type="checkbox" checked={byFolder} onChange={e => setByFolder(e.target.checked)} />
                <span>Split into separate collections by folder ({folders.slice(0, 3).join(', ')}{folders.length > 3 ? ` +${folders.length - 3}` : ''})</span>
              </label>
            )}
            {(!folders.length || !byFolder) && (
              <label className="imp-field">
                <span>Into collection</span>
                <input className="wide" value={into} onChange={e => setInto(e.target.value)} placeholder="Inbox" />
              </label>
            )}
            <ul className="imp-sample">
              {items.slice(0, 4).map((it, i) => (
                <li key={i}>
                  <b>{it.title}</b>
                  {it.why ? <em>{it.why}</em> : it.url ? <span>{it.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48)}</span> : null}
                </li>
              ))}
            </ul>
            <div className="row">
              <button type="button" className="btn primary" disabled={busy} onClick={run}>
                {busy ? 'Importing…' : `Import ${items.length} ${items.length === 1 ? 'item' : 'items'}`}
              </button>
              <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
