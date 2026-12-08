// What machines read: a JSON feed and an RSS feed for a room or a person,
// the sitemap, and robots.txt. Addresses in them are absolute.

import type { FeedItem } from './app';
import { blockPath, esc, roomPath } from './pages';

export interface Feed {
  /** The page this is a feed of, and the feed's own address without its extension. */
  title: string; desc: string; path: string; base: string;
  author: { name: string; handle: string };
  items: FeedItem[];
}

// XML can't carry most control characters at all, escaped or not.
const x = (s: string) => esc(String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, ''));
const when = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? undefined : d; };
const outside = (link: string) => /^https?:\/\//i.test(link);

/** A block as a reader shows it: the picture, the owner's why in italics, any words, where it came from. */
function content(origin: string, i: FeedItem): string {
  const why = i.why.trim(), text = i.body.trim();
  return [
    i.file ? `<p><img src="${esc(origin)}/files/${esc(i.file)}" alt="${esc(i.title)}"${i.w && i.h ? ` width="${i.w}" height="${i.h}"` : ''}></p>` : '',
    why ? `<p><em>${esc(why)}</em></p>` : '',
    text ? `<p>${esc(text).replace(/\n/g, '<br>')}</p>` : '',
    outside(i.link) ? `<p><a href="${esc(i.link)}">${esc(i.link)}</a></p>` : '',
  ].join('');
}
const name = (i: FeedItem) => i.title || i.why.trim().slice(0, 80) || 'Untitled';
const link = (origin: string, f: Feed, i: FeedItem) => origin + blockPath({ handle: f.author.handle, slug: i.slug }, i.id);

/** JSON Feed 1.1 (jsonfeed.org). */
export function jsonFeed(origin: string, f: Feed): string {
  const author = { name: f.author.name, url: `${origin}/${encodeURIComponent(f.author.handle)}` };
  return JSON.stringify({
    version: 'https://jsonfeed.org/version/1.1', title: f.title, description: f.desc, home_page_url: origin + f.path, feed_url: `${origin}${f.base}.json`, language: 'en', authors: [author],
    items: f.items.map(i => {
      const url = link(origin, f, i), d = when(i.madeAt);
      return {
        id: url, url, title: name(i), content_html: content(origin, i) || `<p>${esc(name(i))}</p>`, ...(i.why.trim() ? { summary: i.why.trim() } : {}),
        ...(i.file ? { image: `${origin}/files/${i.file}` } : {}), ...(outside(i.link) ? { external_url: i.link } : {}), ...(d ? { date_published: d.toISOString() } : {}),
        tags: [i.room], authors: [author],
      };
    }),
  });
}

/** RSS 2.0, with the Atom self link readers ask for. */
export function rssFeed(origin: string, f: Feed): string {
  const newest = f.items.map(i => when(i.madeAt)).filter((d): d is Date => !!d).sort((a, b) => +b - +a)[0];
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${x(f.title)}</title>
<link>${x(origin + f.path)}</link>
<description>${x(f.desc)}</description>
<language>en</language>
<generator>Ghast</generator>
<atom:link href="${x(`${origin}${f.base}.xml`)}" rel="self" type="application/rss+xml"/>
${newest ? `<lastBuildDate>${newest.toUTCString()}</lastBuildDate>\n` : ''}${f.items.map(i => {
    const url = link(origin, f, i), d = when(i.madeAt);
    return `<item>
<title>${x(name(i))}</title>
<link>${x(url)}</link>
<guid isPermaLink="true">${x(url)}</guid>
${d ? `<pubDate>${d.toUTCString()}</pubDate>\n` : ''}<category>${x(i.room)}</category>
<description>${x(content(origin, i) || `<p>${esc(name(i))}</p>`)}</description>
${i.file && i.type && i.size ? `<enclosure url="${x(`${origin}/files/${i.file}`)}" type="${x(i.type)}" length="${i.size}"/>\n` : ''}</item>`;
  }).join('\n')}
</channel>
</rss>
`;
}

/** Every public room and the people who made them. Blocks are reached from their rooms. */
export function sitemap(origin: string, rooms: { handle: string; slug: string; updatedAt: string }[]): string {
  const people = new Map<string, string>();
  for (const r of rooms) if ((people.get(r.handle) ?? '') < r.updatedAt) people.set(r.handle, r.updatedAt);
  const url = (path: string, at?: string) => `<url><loc>${x(origin + path)}</loc>${at && when(at) ? `<lastmod>${x(when(at)!.toISOString())}</lastmod>` : ''}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[url('/'), ...[...people].map(([h, at]) => url(`/${encodeURIComponent(h)}`, at)), ...rooms.map(r => url(roomPath(r), r.updatedAt))].join('\n')}
</urlset>
`;
}

/** The pages are for everyone; the API, the forms and one-time links are not for crawlers. */
export const robots = (origin: string) => `User-agent: *
Allow: /
Disallow: /api/
Disallow: /report/
Disallow: /reset
Disallow: /verify

Sitemap: ${origin}/sitemap.xml
`;
