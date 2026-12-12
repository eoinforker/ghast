import { useMemo, useRef, useState } from 'react';
import { GranolaItem, parseGranola } from '../../core/granola';
import { ImportedItem, parseBookmarksCSV, parseBookmarksHTML, parseInstagramArchive, parseMarkdownNote, parsePinterestExport } from '../../core/importers';
import { call } from '../api';
import { Icon, I, Seg } from '../parts';
import { Sheet } from './sheets';

interface ParsedImportItem {
  kind: 'link' | 'note' | 'decision';
  title: string;
  url?: string;
  body?: string;
  why?: string;
  alternatives?: string;
  tags?: string[];
  folder?: string;
  createdAt?: string;
}

const fromGranola = (items: GranolaItem[]): ParsedImportItem[] => items.map(g => ({
  kind: g.kind,
  title: g.title,
  body: g.body,
  why: g.rationale || undefined,
  alternatives: g.alternatives,
  tags: g.tags,
  createdAt: g.createdAt,
}));

const fromImported = (items: ImportedItem[]): ParsedImportItem[] => items.map(i => ({
  kind: i.kind,
  title: i.title,
  url: i.url,
  body: i.body,
  why: i.why,
  folder: i.folder,
  createdAt: i.createdAt,
}));

const isInstagramJSON = (name: string, data: any): boolean => {
  if (Array.isArray(data?.saved_saved_collections) || Array.isArray(data?.saved_saved_media)) return true;
  if (/posts_\d+|saved_posts|saved_collections|instagram/i.test(name)) return true;
  const list = Array.isArray(data) ? data : Array.isArray(data?.posts) ? data.posts : Array.isArray(data?.media) ? data.media : [];
  return list.some((x: any) => x && typeof x === 'object' && ('string_map_data' in x || 'creation_timestamp' in x || 'taken_at' in x || (Array.isArray(x.media) && x.media.some((m: any) => typeof m?.uri === 'string'))));
};

const isGranolaJSON = (data: any): boolean => {
  if (data?.documents && typeof data.documents === 'object') return true;
  if (data?.state?.documents && typeof data.state.documents === 'object') return true;
  const list = Array.isArray(data) ? data : [data];
  return list.some((x: any) => x && typeof x === 'object' && (typeof x.notes_markdown === 'string' || typeof x.notes_plain === 'string' || typeof x.overview === 'string'));
};

function parseUploadedFile(name: string, text: string): { source: string; items: ParsedImportItem[] } {
  const ext = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return { source: '', items: [] };

  if (ext === 'html' || ext === 'htm' || trimmed.startsWith('<')) {
    return { source: 'Browser bookmarks', items: fromImported(parseBookmarksHTML(text)) };
  }
  if (ext === 'csv') {
    return { source: 'CSV export', items: fromImported(parseBookmarksCSV(text)) };
  }
  if (ext === 'json' || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const data = JSON.parse(trimmed);
      if (isInstagramJSON(name, data)) {
        const ig = fromImported(parseInstagramArchive(text));
        if (ig.length) return { source: 'Instagram archive', items: ig };
      }
      if (isGranolaJSON(data)) {
        const gr = fromGranola(parseGranola(text));
        if (gr.length) return { source: 'Granola notes', items: gr };
      }
      const pin = fromImported(parsePinterestExport(text));
      if (pin.length) return { source: 'Pinterest export', items: pin };
      const igFallback = fromImported(parseInstagramArchive(text));
      if (igFallback.length) return { source: 'Instagram archive', items: igFallback };
      return { source: 'JSON file', items: [] };
    } catch {
      if (ext === 'json') return { source: 'JSON file', items: [] };
    }
  }
  const md = parseMarkdownNote(name, text);
  return { source: 'Markdown & notes', items: md ? fromImported([md]) : [] };
}

/**
 * Single smart local-first importer sheet:
 * - Upload file: auto-detects Instagram JSON, Pinterest JSON/CSV/HTML, Raindrop/Readwise/Pocket CSV,
 *   Chrome/Safari/Arc/Firefox HTML bookmarks, Notion/Obsidian Markdown, and Granola JSON exports.
 * - Paste notes: turns Granola or Markdown meeting notes into notes and structured decisions.
 * Defaults to the currently open collection when opened inside a project.
 */
export function ImportSheet({ project, projects = [], onDone, onClose, toast }: {
  project: string; projects?: string[]; onDone: (project: string) => void; onClose: () => void; toast: (t: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const inSpecificCollection = !!project && project !== 'Inbox';
  const [mode, setMode] = useState<'file' | 'notes'>('file');
  const [items, setItems] = useState<ParsedImportItem[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [into, setInto] = useState(project || 'Inbox');
  const [byFolder, setByFolder] = useState(!inSpecificCollection);
  const [rawNotes, setRawNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fileLabel, setFileLabel] = useState('');
  const [dragging, setDragging] = useState(false);

  const pastedItems = useMemo(() => fromGranola(parseGranola(rawNotes)), [rawNotes]);
  const pastedDecisions = useMemo(() => pastedItems.filter(i => i.kind === 'decision').length, [pastedItems]);
  const chips = useMemo(() => [project, ...projects].filter((p, i, a) => p && a.indexOf(p) === i).slice(0, 6), [project, projects]);

  const readFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setError('');
    try {
      const parsed: ParsedImportItem[] = [];
      const foundSources = new Set<string>();
      for (const f of Array.from(files).slice(0, 200)) {
        const res = parseUploadedFile(f.name, await f.text());
        if (res.items.length) {
          parsed.push(...res.items);
          if (res.source) foundSources.add(res.source);
        }
      }
      setFileLabel(files.length === 1 ? files[0].name : `${files.length} files`);
      if (!parsed.length) {
        setItems([]);
        setSources([]);
        return setError('No bookmarks, posts, pins, or notes found in that file.');
      }
      const next = parsed.slice(0, 400);
      setItems(next);
      setSources([...foundSources]);
      setByFolder(!inSpecificCollection && next.some(i => !!i.folder));
    } catch {
      setError('Couldn’t read that file.');
    }
  };

  const folders = useMemo(() => [...new Set(items.map(i => i.folder).filter(Boolean) as string[])], [items]);

  const commit = async (list: ParsedImportItem[], splitByFolder: boolean, fromPaste: boolean) => {
    if (!list.length || busy) return;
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
      for (const item of list) {
        const target = splitByFolder && item.folder ? item.folder : fallback;
        if (added === 0) firstProject = target;
        await ensure(target);
        if (item.kind === 'link' && item.url) {
          await call('addNote', target, {
            kind: 'link',
            title: item.title,
            link: item.url,
            body: item.url,
            rationale: item.why ?? '',
            ...(item.createdAt ? { createdAt: item.createdAt } : {}),
          });
        } else {
          await call('addNote', target, {
            kind: item.kind,
            title: item.title,
            body: item.body || item.title,
            rationale: item.why ?? '',
            ...(item.alternatives ? { alternatives: item.alternatives } : {}),
            ...(item.tags?.length ? { tags: item.tags } : {}),
            ...(item.createdAt ? { createdAt: item.createdAt } : {}),
          });
        }
        added++;
      }
      const pCount = createdProjects.size;
      toast(fromPaste
        ? `${added} ${added === 1 ? 'note' : 'notes'} brought into ${firstProject}`
        : `Imported ${added} reference${added === 1 ? '' : 's'} into ${pCount === 1 ? firstProject : `${pCount} collections`}`);
      onDone(firstProject);
      onClose();
    } catch {
      setError('Import didn’t finish. Try a smaller file.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="Import" onClose={onClose} wide>
      <div className="imp-sheet">
        <Seg wide label="Import method" value={mode} options={[['file', 'Upload file'], ['notes', 'Paste notes']] as const} set={m => { setMode(m); setError(''); }} />

        {mode === 'file' ? (
          <>
            <p className="set-note">
              Cosmos, Pinterest, Instagram, Raindrop, Readwise, Pocket, Chrome/Safari/Arc/Firefox bookmarks, Notion &amp; Obsidian (<code>.json</code>, <code>.csv</code>, <code>.html</code>, <code>.md</code>, <code>.txt</code>). Format is detected automatically.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".json,.csv,.html,.htm,.md,.markdown,.txt,application/json,text/csv,text/html,text/markdown,text/plain"
              multiple
              hidden
              onChange={e => { readFiles(e.target.files); e.target.value = ''; }}
            />
            <button
              type="button"
              className={`imp-dropzone${dragging ? ' drag' : ''}${fileLabel ? ' has-file' : ''}`}
              onClick={() => fileRef.current?.click()}
              onDragOver={e => {
                e.preventDefault();
                e.stopPropagation();
                if (!dragging) setDragging(true);
              }}
              onDragLeave={e => {
                if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                setDragging(false);
              }}
              onDrop={e => {
                e.preventDefault();
                e.stopPropagation();
                setDragging(false);
                readFiles(e.dataTransfer.files);
              }}
            >
              <span className="imp-drop-ico" aria-hidden="true">
                <Icon d={I.folder} size={18} />
              </span>
              <span className="imp-drop-copy">
                <b>{dragging ? 'Drop files to import' : fileLabel ? `Replace (${fileLabel})` : 'Drop a file here, or click to choose'}</b>
                <span>JSON, CSV, HTML bookmarks, or Markdown files</span>
              </span>
            </button>
            {error && <p className="acct-error" role="alert">{error}</p>}
            {items.length > 0 && (
              <div className="imp-preview">
                <p className="imp-count">
                  <b>{items.length}</b> {items.length === 1 ? 'reference' : 'references'} ready
                  {sources.length > 0 ? ` (${sources.join(', ')})` : ''}
                  {folders.length > 0 && byFolder ? ` across ${folders.length} ${folders.length === 1 ? 'collection' : 'collections'}` : ` for ${into.trim() || 'Inbox'}`}
                </p>
                {folders.length > 0 && (
                  <label className="imp-opt">
                    <input type="checkbox" checked={byFolder} onChange={e => setByFolder(e.target.checked)} />
                    <span>Split into separate collections by folder ({folders.slice(0, 3).join(', ')}{folders.length > 3 ? ` +${folders.length - 3}` : ''})</span>
                  </label>
                )}
                {(!folders.length || !byFolder) && (
                  <>
                    {chips.length > 0 && (
                      <div className="saved-chips imp-chips" role="radiogroup" aria-label="Into collection">
                        {chips.map(p => (
                          <button key={p} type="button" role="radio" aria-checked={into === p} className={into === p ? 'on' : ''} onClick={() => setInto(p)}>{p}</button>
                        ))}
                      </div>
                    )}
                    <label className="imp-field">
                      <span>Into collection</span>
                      <input className="wide" value={into} onChange={e => setInto(e.target.value)} placeholder="Inbox" />
                    </label>
                  </>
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
                  <button type="button" className="btn primary" disabled={busy} onClick={() => commit(items, byFolder, false)}>
                    {busy ? 'Importing…' : `Import ${items.length} ${items.length === 1 ? 'item' : 'items'}`}
                  </button>
                  <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="set-note">
              Paste meeting notes from Granola or any Markdown notes. Decisions and reasons discussed in the meeting come in alongside the note.
            </p>
            <textarea
              className="cp-note imp-paste"
              rows={8}
              aria-label="Granola notes"
              placeholder={'# Design critique\n\n## Decisions\n- Decided: Keep the sidebar collapsed by default because the work needs the full width instead of nested menus.'}
              value={rawNotes}
              onChange={e => setRawNotes(e.target.value)}
            />
            {chips.length > 0 && (
              <div className="saved-chips imp-chips" role="radiogroup" aria-label="Into project">
                {chips.map(p => (
                  <button key={p} type="button" role="radio" aria-checked={into === p} className={into === p ? 'on' : ''} onClick={() => setInto(p)}>{p}</button>
                ))}
              </div>
            )}
            {pastedItems.length > 0 && (
              <p className="set-note" role="status">
                Ready to import {pastedItems.length} {pastedItems.length === 1 ? 'reference' : 'references'}{pastedDecisions ? ` (including ${pastedDecisions} ${pastedDecisions === 1 ? 'decision' : 'decisions'})` : ''} into <b>{into.trim() || 'Inbox'}</b>.
              </p>
            )}
            {error && <p className="acct-error" role="alert">{error}</p>}
            <div className="row">
              <button type="button" className="btn primary" disabled={!pastedItems.length || busy} onClick={() => commit(pastedItems, false, true)}>
                {busy ? 'Importing…' : 'Bring in'}
              </button>
              <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
