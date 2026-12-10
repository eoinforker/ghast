// A link kept on a computer becomes the thing itself (core/embed.ts): its oEmbed or its page's own tags are read, the
// title, author, source and date are kept on the block, and its thumbnail is kept beside the archive's other pictures,
// so the capture stands even if the original goes. Nothing is sent but the request for the link's own page. A failure
// leaves the link as it was kept.
import { nativeImage, net } from 'electron';
import * as fs from 'node:fs';
import type { Archive } from '../core/store';
import { EmbedFacts, entryFields, fetchable, fillGaps, fromHTML, fromOEmbed, mergeFacts, oembedURL } from '../core/embed';

const PICTURE_MAX = 8 * 1024 * 1024, PAGE_MAX = 1024 * 1024;
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };

async function get(url: string, ms = 8000): Promise<Response | null> {
  if (!fetchable(url)) return null;
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { return await net.fetch(url, { signal: c.signal, headers: { accept: 'application/json, text/html;q=0.9, */*;q=0.5' } } as any); } catch { return null; } finally { clearTimeout(t); }
}

/** The facts for a link: oEmbed where the provider has it, else (or to fill gaps) the page's own tags. */
export async function factsOf(link: string): Promise<EmbedFacts> {
  let facts: EmbedFacts = {};
  const o = oembedURL(link);
  if (o) { const r = await get(o); if (r?.ok) facts = fromOEmbed(await r.json().catch(() => null)); }
  if ((facts.title && facts.thumbnail) || facts.text) return facts;
  const r = await get(link);
  if (!r?.ok || !/text\/html|xhtml/i.test(r.headers.get('content-type') ?? '')) return fillGaps(link, facts);
  const html = (await r.text().catch(() => '')).slice(0, PAGE_MAX);
  return fillGaps(link, mergeFacts(facts, fromHTML(html, r.url || link)));
}

/** Reads a kept link and fills its block in. Returns the block as it now is, or null if nothing could be learned. */
export async function enrichLink(archive: Archive, id: string) {
  const e = archive.get(id);
  if (!e || !e.link || !fetchable(e.link)) return null;
  const f = await factsOf(e.link);
  if (!f.title && !f.thumbnail && !f.text) return null;
  const now = archive.get(id);
  if (!now) return null;
  const fields = entryFields(now.link, f), patch: Record<string, unknown> = { embed: fields.embed };
  // What the person gave stays theirs: a label they typed, a body they wrote.
  if (fields.title && !now.title) patch.title = fields.title;
  if (fields.sourceApp && !now.sourceApp) patch.sourceApp = fields.sourceApp;
  if (fields.body && !now.body) patch.body = fields.body;
  if (f.thumbnail && !now.imageFile) {
    const r = await get(f.thumbnail);
    const type = (r?.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), ext = EXT[type];
    if (r?.ok && ext && !(Number(r.headers.get('content-length')) > PICTURE_MAX)) {
      const bytes = Buffer.from(await r.arrayBuffer());
      if (bytes.length && bytes.length <= PICTURE_MAX) {
        const to = archive.newMediaPath(ext, new Date(now.createdAt));
        fs.writeFileSync(to, bytes);
        patch.imageFile = to.split(/[\\/]/).pop();
        try { const s = nativeImage.createFromBuffer(bytes).getSize(); if (s.width) { patch.width = s.width; patch.height = s.height; } } catch { /* unread */ }
      }
    }
  }
  return archive.update(id, patch);
}
