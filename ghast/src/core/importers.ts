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

/**
 * Meta's Instagram Data Download encodes UTF-8 bytes as Latin-1 escape sequences inside JSON strings
 * (e.g. `\u00e2\u0080\u0099` instead of `’`). Reverses that mojibake cleanly when present.
 */
export function fixInstagramText(raw: string): string {
  if (!raw || !/[\u00c0-\u00ff]/.test(raw)) return raw;
  try {
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      const code = raw.charCodeAt(i);
      if (code > 255) return raw;
      bytes[i] = code;
    }
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return decoded;
  } catch {
    return raw;
  }
}

const tsToISO = (v: unknown): string | undefined => {
  if (typeof v === 'number' && Number.isFinite(v) && v > 946_684_800) {
    const ms = v < 1e12 ? v * 1000 : v;
    return new Date(ms).toISOString();
  }
  if (typeof v === 'string' && v.trim()) {
    const ms = /^\d{10}$/.test(v.trim()) ? Number(v.trim()) * 1000 : Date.parse(v.trim());
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  return undefined;
};

/**
 * Parses Instagram Data Download JSON exports (`posts_1.json`, `saved_posts.json`,
 * `saved_collections.json`, or generic Instagram post arrays). Captions become Ghast whys,
 * timestamps are preserved, and saved collections become project folders.
 */
export function parseInstagramArchive(raw: string): ImportedItem[] {
  if (!raw || !raw.trim()) return [];
  let data: any;
  try { data = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch { return []; }
  const out: ImportedItem[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: ImportedItem) => {
    const key = `${item.url || ''}|${item.title}|${item.createdAt || ''}|${(item.why || '').slice(0, 60)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(item);
  };

  // 1. saved_collections.json (`saved_saved_collections`)
  const collections = Array.isArray(data?.saved_saved_collections) ? data.saved_saved_collections : [];
  let currentCollection: string | undefined;
  for (const row of collections) {
    const colTitle = fixInstagramText(String(row?.string_map_data?.Name?.value ?? row?.title ?? '')).trim();
    if (colTitle && !row?.string_map_data?.['Added Time'] && !row?.string_map_data?.['Saved on'] && !row?.string_map_data?.Name?.href) {
      currentCollection = cleanFolder(colTitle);
      continue;
    }
    const sm = row?.string_map_data ?? {};
    const entry = sm.Name ?? sm['Saved on'] ?? Object.values(sm)[0] as any;
    const url = cleanUrl(entry?.href);
    const title = fixInstagramText(String(entry?.value || row?.title || 'Instagram save')).trim().slice(0, 200);
    const rowFolder = typeof row?.title === 'string' && row.title.trim() && entry?.value && fixInstagramText(row.title).trim() !== fixInstagramText(String(entry.value)).trim()
      ? cleanFolder(fixInstagramText(row.title))
      : undefined;
    const createdAt = tsToISO(entry?.timestamp ?? sm['Added Time']?.timestamp);
    if (url || title) {
      pushUnique({ kind: url ? 'link' : 'note', title: title || 'Instagram save', ...(url ? { url } : { body: title }), folder: currentCollection || rowFolder || 'Instagram', createdAt });
    }
  }

  // 2. saved_posts.json (`saved_saved_media`)
  const saved = Array.isArray(data?.saved_saved_media) ? data.saved_saved_media : [];
  for (const row of saved) {
    const sm = row?.string_map_data ?? {};
    const savedOn = sm['Saved on'] ?? Object.values(sm)[0] as any;
    const url = cleanUrl(savedOn?.href);
    const author = fixInstagramText(String(row?.title ?? '')).trim();
    const createdAt = tsToISO(savedOn?.timestamp);
    const title = author ? `Saved from @${author.replace(/^@/, '')}` : 'Instagram saved post';
    if (url) pushUnique({ kind: 'link', title: title.slice(0, 200), url, folder: 'Instagram', createdAt });
  }

  // 3. posts_1.json (top-level array of posts with `media[]`, `title`, `creation_timestamp`)
  const posts = Array.isArray(data) ? data : Array.isArray(data?.posts) ? data.posts : Array.isArray(data?.media) ? data.media : [];
  for (const post of posts) {
    if (!post || typeof post !== 'object') continue;
    const mediaList = Array.isArray(post.media) ? post.media : [post];
    const first = mediaList[0] ?? post;
    const caption = fixInstagramText(String(post.title || post.caption || first.title || first.caption || '')).trim();
    const createdAt = tsToISO(post.creation_timestamp ?? first.creation_timestamp ?? post.timestamp ?? post.taken_at);
    const url = cleanUrl(post.permalink || post.url || first.permalink || first.url);
    const uri = typeof first.uri === 'string' ? first.uri : '';
    const framesNote = mediaList.length > 1 ? ` (${mediaList.length} frames)` : '';
    const heading = caption ? caption.split(/\r?\n/)[0].slice(0, 80) : (uri ? uri.split('/').pop()!.replace(/\.[^.]+$/, '') : 'Instagram post');
    if (url) {
      pushUnique({ kind: 'link', title: `${heading}${framesNote}`.slice(0, 200), url, why: caption.slice(0, 600) || undefined, folder: 'Instagram', createdAt });
    } else if (caption || uri) {
      pushUnique({
        kind: 'note',
        title: `${heading}${framesNote}`.slice(0, 200),
        body: [caption, uri ? `Archive file: ${uri}` : ''].filter(Boolean).join('\n\n').slice(0, 4000),
        why: caption.slice(0, 600) || undefined,
        folder: 'Instagram',
        createdAt,
      });
    }
  }

  return out;
}

/**
 * Parses Pinterest exports in JSON (official data export, pin/board arrays), CSV, or HTML bookmark format.
 * Board names become folders and pin descriptions/notes become Ghast whys.
 */
export function parsePinterestExport(raw: string): ImportedItem[] {
  const src = (raw ?? '').replace(/^\uFEFF/, '').trim();
  if (!src) return [];
  if (src.startsWith('<')) return parseBookmarksHTML(src);
  if (!src.startsWith('{') && !src.startsWith('[')) return parseBookmarksCSV(src);

  let data: any;
  try { data = JSON.parse(src); } catch { return parseBookmarksCSV(src); }
  const out: ImportedItem[] = [];
  const seen = new Set<string>();

  const addPin = (p: any, fallbackBoard?: string) => {
    if (!p || typeof p !== 'object') return;
    const url = cleanUrl(p.link || p.url || p.pin_url || p.source_url || p.image || p.image_url || p.media?.images?.originals?.url);
    const title = String(p.title || p.name || p.grid_title || '').trim().slice(0, 200);
    const why = String(p.note || p.description || p.alt_text || '').trim().slice(0, 600);
    const folder = cleanFolder(String(p.board_name || (typeof p.board === 'string' ? p.board : p.board?.name) || fallbackBoard || 'Pinterest'));
    const createdAt = tsToISO(p.created_at || p.created || p.date);
    if (!url && !title && !why) return;
    const key = `${url}|${title}|${why.slice(0, 60)}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (url) {
      out.push({ kind: 'link', title: title || new URL(url).hostname.replace(/^www\./, ''), url, why: why || undefined, folder, createdAt });
    } else {
      out.push({ kind: 'note', title: title || why.slice(0, 80), body: why || title, why: why || undefined, folder, createdAt });
    }
  };

  if (Array.isArray(data)) {
    for (const item of data) {
      if (Array.isArray(item?.pins)) {
        for (const p of item.pins) addPin(p, item.name || item.title);
      } else {
        addPin(item);
      }
    }
  } else if (data && typeof data === 'object') {
    if (Array.isArray(data.pins)) for (const p of data.pins) addPin(p);
    if (Array.isArray(data.boards)) {
      for (const b of data.boards) {
        if (Array.isArray(b?.pins)) for (const p of b.pins) addPin(p, b.name || b.title);
      }
    }
  }
  return out;
}

