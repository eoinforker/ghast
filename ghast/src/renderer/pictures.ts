// A picture while it loads (GAPS-APP gap 10, MOTION.md 3.12). Until its file arrives a picture is a grey mat at its
// own shape (the grid gives it the shape from the capture's width and height). A capture also carries a small soft
// version of its picture (`Entry.tiny`), and the mat shows that, so on a browser that is still fetching the work it is
// recognisable before it is sharp, as on Are.na.
// The small version is made here from the picture the first time it is drawn: 12 pixels across, drawn up to 48 (the
// drawing up is what softens it; there is no blur filter), a JPEG of about a kilobyte, kept on the capture like its
// colours, so it travels with it to every copy of the archive.

import { call, media } from './api';
import { Entry, validTiny } from '../core/types';

const SMALL = 12, SOFT = 48;

/** The soft version, from a picture already drawn or from its file. Null if it can't be read cleanly. */
async function tinyFrom(img: HTMLImageElement, file: string): Promise<string | null> {
  const draw = async (bmp: ImageBitmap) => {
    const h = Math.max(1, Math.round(SOFT * bmp.height / bmp.width));
    const c = new OffscreenCanvas(SOFT, h), ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, 0, 0, SOFT, h); bmp.close();
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.6 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
    const url = 'data:image/jpeg;base64,' + btoa(bin);
    return validTiny(url) ? url : null;
  };
  const small = (src: ImageBitmapSource) => createImageBitmap(src, { resizeWidth: SMALL, resizeHeight: Math.max(1, Math.round(SMALL * (img.naturalHeight || 1) / (img.naturalWidth || 1))), resizeQuality: 'high' });
  try { return await draw(await small(img)); } catch { /* a picture this page may not read back: from its file instead */ }
  try {
    const bytes = await call<Uint8Array | null>('readMedia', file);
    return bytes ? await draw(await small(new Blob([bytes as BlobPart]))) : null;
  } catch { return null; }
}

let queue: [string, string][] = [], soon = 0;
const asked = new Set<string>();
function remember(id: string, tiny: string) {
  queue.push([id, tiny]);
  clearTimeout(soon);
  soon = window.setTimeout(() => { const list = queue; queue = []; call('setTinies', list.map(([id, tiny]) => ({ id, tiny }))).catch(() => {}); }, 1200);
}

/** Every capture's soft picture by the address its picture is drawn from, so any picture of it anywhere (a cover, the
 *  timeline, the palette) can stand in softly, not only the grid's. */
let bySrc = new Map<string, string>(), seen: Entry[] | null = null;
export function knowTinies(entries: Entry[]) {
  if (entries === seen) return;
  seen = entries;
  const next = new Map<string, string>();
  for (const e of entries) if (e.imageFile && validTiny(e.tiny)) next.set(media(e.imageFile), e.tiny);
  bySrc = next;
}

function waiting(img: HTMLImageElement) {
  if (img.complete && img.naturalWidth) return;
  img.dataset.wait = '';
  const tiny = !('tiny' in img.dataset) && bySrc.get(img.getAttribute('src') ?? '');
  if (tiny) { img.style.setProperty('--tiny', `url("${tiny}")`); img.dataset.tiny = ''; }
}
const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
function arrived(img: HTMLImageElement) {
  // Every picture that had to wait arrives the same way: a quiet fade over its mat, which goes once it is done.
  if ('wait' in img.dataset && !calm() && typeof img.animate === 'function') {
    const fade = img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    fade.onfinish = fade.oncancel = () => { delete img.dataset.wait; };
  } else delete img.dataset.wait;
  const id = img.dataset.entry, file = img.dataset.file;
  if (!id || !file || 'tiny' in img.dataset || asked.has(id) || typeof OffscreenCanvas === 'undefined' || !document.querySelector('.app')) return;
  asked.add(id);
  tinyFrom(img, file).then(t => { if (t) remember(id, t); });
}

let installed = false;
export function installPictures() {
  if (installed || typeof document === 'undefined' || typeof MutationObserver !== 'function') return;
  installed = true;
  const look = (n: Node) => { if (n instanceof HTMLImageElement) waiting(n); else if (n instanceof Element) n.querySelectorAll('img').forEach(waiting); };
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'attributes' && m.target instanceof HTMLImageElement) waiting(m.target);
      else m.addedNodes.forEach(look);
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  document.addEventListener('load', e => { if (e.target instanceof HTMLImageElement) arrived(e.target); }, true);
  document.addEventListener('error', e => { if (e.target instanceof HTMLImageElement) delete e.target.dataset.wait; }, true);
  look(document.body);
}
