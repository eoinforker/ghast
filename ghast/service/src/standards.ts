// A person's standards, published as a room page: the same document they read
// in Ghast (src/core/standards.ts, drawn in src/core/standardslook.ts's one
// sheet), read-only, in the public pages' frame. Plain HTML, no scripts. The
// document is kept as data the service cleaned (cleanStandards); its
// pictures are the room's own blocks, so a citation opens the block's page
// on a public room and the picture itself on a page shared by link.

import { STANDARDS_CSS } from '../../src/core/standardslook';
import { Standards, howMade, standardsBody, titleOf } from '../../src/core/standards';
import type { PublicRoom } from './app';
import { Site, blockPath, cut, esc, page, roomPath } from './pages';

/** The page's own few rules over the shared sheet: the standards sit in the public pages' frame, on its paper. */
const CSS = `${STANDARDS_CSS}
.std{padding-top:clamp(24px,4vw,56px)}
.std-link{max-width:1120px;margin:0 auto;padding:0 clamp(18px,4vw,48px);font:400 13.5px/1.5 var(--sans);color:var(--ink3)}
.std-link a{color:var(--ink2);text-decoration:underline;text-underline-offset:2px}`;

/** A published standards page. `link` is the address it was shared by, when it was shared by link rather than made public. */
export function standardsPage(s: Site, r: PublicRoom, doc: Standards, link?: string): string {
  const blocks = new Map((r.blocks ?? []).map(b => [b.id, b]));
  const by = `by ${r.name}`;
  const body = standardsBody(doc, {
    who: 'designer', client: true, by, at: r.updatedAt,
    pic: id => { const b = blocks.get(id); return b?.file ? { src: `/files/${b.file}`, w: b.w, h: b.h } : null; },
    // On a public room a citation opens its block's page; by link, the page stays the only address, and a picture opens only itself.
    href: id => { const b = blocks.get(id); return !b ? null : link ? (b.file ? `/files/${b.file}` : null) : blockPath(r, id); },
  });
  const cover = (r.blocks ?? []).find(b => b.file);
  const live = doc.principles.length;
  const desc = `${titleOf(doc)}: standards by ${r.name}. ${live ? `${live} principle${live === 1 ? '' : 's'}, ` : ''}the palette and type in use, decisions and dead ends, from their own captures and reasons. ${howMade(doc, 'designer')}`;
  return page(s, {
    title: `${titleOf(doc)}: standards · ${r.name} · Ghast`, desc: cut(desc, 200), type: 'article', css: CSS,
    ...(link ? { noindex: true } : { path: roomPath(r), feed: { base: `${roomPath(r)}/feed`, title: `${r.title} · ${r.name}` }, open: `room/${r.handle}/${r.slug}` }),
    image: cover ? { src: `/files/${cover.file}`, w: cover.w, h: cover.h, alt: cover.title || r.title } : undefined,
    foot: link ? `<li><a href="/report/s/${esc(encodeURIComponent(link))}" rel="nofollow">Report this page</a></li>` : `<li><a href="/report${roomPath(r)}" rel="nofollow">Report this page</a></li>`,
  }, `${link ? `<p class="std-link">Shared with you by ${esc(r.name)}, by a link. It is not public.</p>` : ''}
${body}`);
}
