// Universal local-first importers for Ghast:
// - Browser bookmarks (.html from Chrome, Safari, Arc, Firefox, Brave)
// - CSV exports (.csv from Raindrop.io, Readwise, Pocket, Cosmos, Pinterest)
// - Markdown / plain text notes (.md, .txt from Notion, Obsidian, Apple Notes)
//
// Pure functions with zero runtime dependencies so they work identically on web, mobile, and desktop.

export interface ImportedItem {
  kind: 'link' | 'note';
  title: string;
  url?: string;
  body?: string;
  why?: string;
  /** Suggested project/folder name when present in the source file. */
  folder?: string;
  /** Optional ISO timestamp preserved from the source when valid. */
  createdAt?: string;
}

const cleanUrl = (raw?: string): string => {
  const s = (raw ?? '').trim();
  if (!s) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return /^https?:$/.test(u.protocol) ? u.href : '';
  } catch { return ''; }
};

const unescHtml = (s: string) => s
  .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
  .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/\s+/g, ' ').trim();

const cleanFolder = (s?: string): string | undefined => {
  const v = (s ?? '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!v) return undefined;
  if (/^(bookmarks?\s*bar|bookmarks?\s*menu|other\s*bookmarks?|favourites?|favorites?|reading\s*list|mobile\s*bookmarks?|unsorted)$/i.test(v)) return undefined;
  return v;
};

/** Parses Netscape Bookmark HTML exported by Chrome, Safari, Arc, Firefox, or Brave. */
export function parseBookmarksHTML(html: string): ImportedItem[] {
  if (!html || !html.trim()) return [];
  const items: ImportedItem[] = [];
  const seen = new Set<string>();
  const folders: string[] = [];
  let pendingFolder: string | null = null;
  let last: ImportedItem | null = null;

  // Walk tags in order so nested <H3> folders and <DL> scopes stay accurate.
  const token = /<(?:(\/?)dl\b[^>]*|h3\b[^>]*>([\s\S]*?)<\/h3|a\b([^>]*)>([\s\S]*?)<\/a|dd\b[^>]*>([^<]*))/gi;
  let m: RegExpExecArray | null;
  while ((m = token.exec(html))) {
    const full = m[0];
    if (/^<dl\b/i.test(full)) {
      folders.push(pendingFolder ?? '');
      pendingFolder = null;
      last = null;
    } else if (/^<\/dl\b/i.test(full)) {
      folders.pop();
      pendingFolder = null;
      last = null;
    } else if (/^<h3\b/i.test(full)) {
      pendingFolder = cleanFolder(unescHtml(m[2] ?? '')) ?? '';
      last = null;
    } else if (/^<a\b/i.test(full)) {
      const attrs = m[3] ?? '';
      const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
      const url = cleanUrl(unescHtml(href?.[1] ?? href?.[2] ?? href?.[3] ?? ''));
      if (!url || seen.has(url)) { last = null; continue; }
      seen.add(url);
      const addDate = /\badd_date\s*=\s*"?(\d{9,13})"?/i.exec(attrs)?.[1];
      let createdAt: string | undefined;
      if (addDate) {
        const ms = addDate.length <= 10 ? Number(addDate) * 1000 : Number(addDate);
        const d = new Date(ms);
        if (!isNaN(d.getTime()) && d.getFullYear() >= 2000 && d.getFullYear() <= 2100) createdAt = d.toISOString();
      }
      const title = unescHtml(m[4] ?? '').slice(0, 200) || new URL(url).hostname.replace(/^www\./, '');
      const folder = [...folders].reverse().find(Boolean) || undefined;
      const item: ImportedItem = { kind: 'link', title, url, folder, createdAt };
      items.push(item);
      last = item;
    } else if (/^<dd\b/i.test(full) && last) {
      const note = unescHtml(m[5] ?? '').slice(0, 600);
      if (note) last.why = note;
      last = null;
    }
  }
  return items;
}

/** RFC-4180 compliant CSV row splitter (supports quoted fields, commas, and embedded newlines). */
export function splitCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', inQuotes = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i], next = src[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell); cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell); rows.push(row); row = []; cell = ''; i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell); rows.push(row); row = []; cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim().length > 0));
}

/** Parses bookmark / highlight CSV exports from Raindrop.io, Readwise, Pocket, Cosmos, Pinterest, or spreadsheets. */
export function parseBookmarksCSV(text: string): ImportedItem[] {
  const rows = splitCSV(text);
  if (rows.length < 2) return [];
  const header = rows[0].map(h => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  const col = (...names: string[]) => {
    for (const n of names) {
      const exact = header.indexOf(n);
      if (exact >= 0) return exact;
    }
    for (const n of names) {
      const loose = header.findIndex(h => h.includes(n));
      if (loose >= 0) return loose;
    }
    return -1;
  };
  const iUrl = col('url', 'link', 'href', 'website', 'source_url', 'pin_url', 'address');
  const iTitle = col('title', 'name', 'document_title', 'page_title');
  const iWhy = col('why', 'note', 'notes', 'excerpt', 'comment', 'reason', 'description', 'annotation');
  const iHighlight = col('highlight', 'text', 'quote', 'body', 'content');
  const iFolder = col('folder', 'collection', 'board', 'project', 'category', 'tags', 'tag');
  const iDate = col('created', 'created_at', 'date', 'saved_at', 'timestamp', 'time_added');

  const items: ImportedItem[] = [];
  const seen = new Set<string>();
  for (let r = 1; r < rows.length; r++) {
    const line = rows[r];
    const get = (idx: number) => idx >= 0 ? (line[idx] ?? '').trim() : '';
    const rawUrl = get(iUrl);
    const url = cleanUrl(rawUrl);
    const title = get(iTitle).slice(0, 200);
    const why = get(iWhy).slice(0, 600);
    const body = get(iHighlight).slice(0, 4000);
    const rawFolder = get(iFolder).split(/[,;/|]/)[0];
    const folder = cleanFolder(rawFolder);
    const rawDate = get(iDate);
    let createdAt: string | undefined;
    if (rawDate) {
      const ms = /^\d{10}$/.test(rawDate) ? Number(rawDate) * 1000 : Date.parse(rawDate);
      if (Number.isFinite(ms)) createdAt = new Date(ms).toISOString();
    }
    if (url) {
      const dedupeKey = `${url}|${body.slice(0, 80)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const fallbackTitle = title || new URL(url).hostname.replace(/^www\./, '');
      const reason = [why, body && body !== why ? body : ''].filter(Boolean).join(' — ').slice(0, 600);
      items.push({ kind: 'link', title: fallbackTitle, url, why: reason || undefined, folder, createdAt });
    } else if (body || title) {
      items.push({ kind: 'note', title: title || body.split('\n')[0].slice(0, 80), body: body || title, why: why || undefined, folder, createdAt });
    }
  }
  return items;
}

/** Parses a Markdown or plain text file (Notion, Obsidian, Apple Notes) into a Ghast note or link. */
export function parseMarkdownNote(filename: string, raw: string): ImportedItem | null {
  const src = raw.replace(/^\uFEFF/, '').trim();
  if (!src) return null;
  let body = src;
  let title = '';
  let why = '';
  let url = '';
  let folder: string | undefined;

  // Optional YAML frontmatter
  const fm = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(src);
  if (fm) {
    for (const line of fm[1].split(/\r?\n/)) {
      const kv = /^([a-z_-]+)\s*:\s*(.+)$/i.exec(line.trim());
      if (!kv) continue;
      const k = kv[1].toLowerCase(), v = kv[2].trim().replace(/^["']|["']$/g, '');
      if (k === 'title' && v) title = v;
      else if ((k === 'why' || k === 'reason' || k === 'description') && v) why = v;
      else if ((k === 'url' || k === 'source' || k === 'link') && v) url = cleanUrl(v);
      else if ((k === 'project' || k === 'folder' || k === 'collection') && v) folder = cleanFolder(v);
    }
    body = fm[2].trim();
  }

  // First # heading becomes title if not in frontmatter
  const h1 = /^#\s+(.+?)\r?\n([\s\S]*)$/.exec(body);
  if (h1) {
    if (!title) title = h1[1].trim();
    body = h1[2].trim();
  }

  if (!title) {
    const stem = filename.replace(/^.*[\\/]/, '').replace(/\.(md|markdown|txt)$/i, '').replace(/[_-]+/g, ' ').trim();
    title = stem || body.split(/\r?\n/)[0].slice(0, 80) || 'Note';
  }
  if (!body && !url) body = title;

  if (url && (!body || body.length < 280)) {
    return { kind: 'link', title: title.slice(0, 200), url, why: (why || body).slice(0, 600) || undefined, folder };
  }
  return { kind: 'note', title: title.slice(0, 200), body: body.slice(0, 4000), why: why.slice(0, 600) || undefined, folder };
}
