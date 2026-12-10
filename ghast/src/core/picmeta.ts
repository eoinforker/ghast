// Pure, zero-dependency picture metadata reader & writer (PNG tEXt/iTXt, JPEG COM/EXIF/XMP).
// Lets notes embedded in images (EXIF ImageDescription, JPEG comment, XMP dc:description, PNG Description/ghast:why)
// come into Ghast automatically as searchable whys, and writes your why back into exported pictures.

const te = new TextEncoder();
const td = new TextDecoder('utf-8', { fatal: false });
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const isPNGBytes = (b: Uint8Array) => b.length >= 24 && PNG_SIG.every((v, i) => b[i] === v);
const isJPEGBytes = (b: Uint8Array) => b.length >= 4 && b[0] === 0xff && b[1] === 0xd8;

const u32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32le = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

// Standard IEEE 802.3 CRC-32 table for valid PNG chunk checksums.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(type: Uint8Array, data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < type.length; i++) c = CRC_TABLE[(c ^ type[i]) & 0xff] ^ (c >>> 8);
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const cleanNote = (s: string) => s
  .replace(/\0+/g, '')
  .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
  .trim()
  .slice(0, 1200);

const NOTE_KEYS = new Set(['ghast:why', 'description', 'comment', 'caption', 'notes', 'note', 'xpcomment']);
const PRIORITY = ['ghast:why', 'description', 'comment', 'caption', 'notes', 'note'];

function readPNGNote(b: Uint8Array): string {
  const found = new Map<string, string>();
  let off = 8;
  while (off + 12 <= b.length) {
    const len = u32(b, off);
    const type = String.fromCharCode(b[off + 4], b[off + 5], b[off + 6], b[off + 7]);
    const start = off + 8;
    const end = start + len;
    if (end + 4 > b.length) break;
    if (type === 'tEXt' && len > 2) {
      const nul = b.indexOf(0, start);
      if (nul > start && nul < end) {
        const key = td.decode(b.subarray(start, nul)).trim().toLowerCase();
        if (NOTE_KEYS.has(key)) {
          const val = cleanNote(td.decode(b.subarray(nul + 1, end)));
          if (val && !found.has(key)) found.set(key, val);
        }
      }
    } else if (type === 'iTXt' && len > 6) {
      const nul1 = b.indexOf(0, start);
      if (nul1 > start && nul1 + 3 < end) {
        const key = td.decode(b.subarray(start, nul1)).trim().toLowerCase();
        const compFlag = b[nul1 + 1];
        if (NOTE_KEYS.has(key) && compFlag === 0) {
          // Skip compression method (1 byte), language tag (\0), translated keyword (\0)
          const nul2 = b.indexOf(0, nul1 + 3);
          const nul3 = nul2 >= 0 ? b.indexOf(0, nul2 + 1) : -1;
          if (nul3 >= 0 && nul3 < end) {
            const val = cleanNote(td.decode(b.subarray(nul3 + 1, end)));
            if (val && !found.has(key)) found.set(key, val);
          }
        }
      }
    } else if (type === 'IEND') {
      break;
    }
    off = end + 4;
  }
  for (const k of PRIORITY) if (found.has(k)) return found.get(k)!;
  return '';
}

function parseXMP(xml: string): string {
  // Prefer ghast:why, then dc:description / xmp:Description / photoshop:Headline
  const patterns = [
    /<ghast:why[^>]*>([\s\S]*?)<\/ghast:why>/i,
    /<dc:description[\s\S]*?<rdf:li[^>]*>([\s\S]*?)<\/rdf:li>/i,
    /<xmp:Description[^>]*>([\s\S]*?)<\/xmp:Description>/i,
    /\bdc:description="([^"]+)"/i,
    /\bghast:why="([^"]+)"/i,
  ];
  for (const re of patterns) {
    const m = re.exec(xml);
    if (m?.[1]) {
      const text = cleanNote(m[1]
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'"));
      if (text) return text;
    }
  }
  return '';
}

function parseExif(seg: Uint8Array): string {
  // Expect "Exif\0\0" followed by TIFF header ("II" or "MM")
  if (seg.length < 16) return '';
  if (seg[0] !== 0x45 || seg[1] !== 0x78 || seg[2] !== 0x69 || seg[3] !== 0x66) return '';
  const tiff = 6;
  const le = seg[tiff] === 0x49 && seg[tiff + 1] === 0x49;
  const be = seg[tiff] === 0x4d && seg[tiff + 1] === 0x4d;
  if (!le && !be) return '';
  const r16 = (i: number) => le ? u16le(seg, i) : u16be(seg, i);
  const r32 = (i: number) => le ? u32le(seg, i) : u32(seg, i);
  const ifdOff = r32(tiff + 4);
  const readIFD = (relOff: number): { desc: string; exifPtr: number } => {
    const pos = tiff + relOff;
    if (pos + 2 > seg.length) return { desc: '', exifPtr: 0 };
    const count = r16(pos);
    let desc = '', exifPtr = 0;
    for (let i = 0; i < count; i++) {
      const e = pos + 2 + i * 12;
      if (e + 12 > seg.length) break;
      const tag = r16(e);
      const countVal = r32(e + 4);
      const valOff = e + 8;
      if (tag === 0x8769) {
        exifPtr = r32(valOff);
      } else if ((tag === 0x010e || tag === 0x9286) && countVal > 0 && countVal < 8192) {
        const dataPos = countVal <= 4 ? valOff : tiff + r32(valOff);
        if (dataPos >= tiff && dataPos + countVal <= seg.length) {
          let slice = seg.subarray(dataPos, dataPos + countVal);
          if (tag === 0x9286 && slice.length > 8) {
            // Strip EXIF UserComment 8-byte charset prefix ("ASCII\0\0\0" or "UNICODE\0")
            const prefix = td.decode(slice.subarray(0, 8));
            if (/^(ASCII|UNICODE|JIS|\0)/i.test(prefix)) slice = slice.subarray(8);
          }
          const s = cleanNote(td.decode(slice));
          if (s && !desc) desc = s;
        }
      }
    }
    return { desc, exifPtr };
  };
  const ifd0 = readIFD(ifdOff);
  if (ifd0.desc) return ifd0.desc;
  if (ifd0.exifPtr) return readIFD(ifd0.exifPtr).desc;
  return '';
}

function readJPEGNote(b: Uint8Array): string {
  let off = 2;
  let com = '', xmp = '', exif = '';
  while (off + 4 <= b.length) {
    if (b[off] !== 0xff) break;
    while (off < b.length && b[off] === 0xff) off++;
    if (off >= b.length) break;
    const marker = b[off++];
    if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS (image stream)
    if (marker >= 0xd0 && marker <= 0xd8) continue;
    if (off + 2 > b.length) break;
    const len = u16be(b, off);
    if (len < 2 || off + len > b.length) break;
    const seg = b.subarray(off + 2, off + len);
    if (marker === 0xfe && !com) {
      com = cleanNote(td.decode(seg));
    } else if (marker === 0xe1) {
      const head = td.decode(seg.subarray(0, Math.min(32, seg.length)));
      if (head.startsWith('http://ns.adobe.com/xap/1.0/') && !xmp) {
        xmp = parseXMP(td.decode(seg.subarray(29)));
      } else if (head.startsWith('Exif') && !exif) {
        exif = parseExif(seg);
      }
    }
    off += len;
  }
  return xmp || com || exif || '';
}

/** Reads an embedded description/why note from PNG (tEXt/iTXt) or JPEG (XMP/COM/EXIF). */
export function readPictureNote(bytes: Uint8Array): string {
  if (!bytes || bytes.length < 12) return '';
  if (isPNGBytes(bytes)) return readPNGNote(bytes);
  if (isJPEGBytes(bytes)) return readJPEGNote(bytes);
  return '';
}

function makePNGChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length, false);
  const tb = te.encode(type);
  out.set(tb, 4);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(tb, data), false);
  return out;
}

function writePNGNote(b: Uint8Array, note: string): Uint8Array {
  // Build an uncompressed UTF-8 iTXt chunk for `Description` and `ghast:why`
  const makeITXt = (key: string, val: string) => {
    const kb = te.encode(key), vb = te.encode(val);
    const data = new Uint8Array(kb.length + 5 + vb.length);
    data.set(kb, 0);
    // \0 (sep), 0 (uncompressed), 0 (method), \0 (empty lang), \0 (empty translated)
    data.set(vb, kb.length + 5);
    return makePNGChunk('iTXt', data);
  };
  const chunks: Uint8Array[] = [b.subarray(0, 8)];
  let off = 8;
  let inserted = false;
  while (off + 12 <= b.length) {
    const len = u32(b, off);
    const type = String.fromCharCode(b[off + 4], b[off + 5], b[off + 6], b[off + 7]);
    const next = off + 12 + len;
    if (next > b.length) return b;
    // Strip prior ghast:why chunk to avoid duplicates on re-export
    if ((type === 'tEXt' || type === 'iTXt') && len > 10) {
      const nul = b.indexOf(0, off + 8);
      if (nul > off + 8 && nul < off + 8 + len) {
        const key = td.decode(b.subarray(off + 8, nul)).trim().toLowerCase();
        if (key === 'ghast:why') { off = next; continue; }
      }
    }
    if (type === 'IEND' && !inserted) {
      chunks.push(makeITXt('ghast:why', note));
      chunks.push(makeITXt('Description', note));
      inserted = true;
    }
    chunks.push(b.subarray(off, next));
    off = next;
    if (type === 'IEND') break;
  }
  if (!inserted) return b;
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return out;
}

function writeJPEGNote(b: Uint8Array, note: string): Uint8Array {
  const payload = te.encode(note);
  if (payload.length > 65000) return b;
  const com = new Uint8Array(4 + payload.length);
  com[0] = 0xff; com[1] = 0xfe;
  const segLen = payload.length + 2;
  com[2] = (segLen >> 8) & 0xff; com[3] = segLen & 0xff;
  com.set(payload, 4);

  // Strip any existing COM segment right after SOI and insert our UTF-8 COM segment cleanly
  const parts: Uint8Array[] = [b.subarray(0, 2), com];
  let off = 2;
  while (off + 4 <= b.length && b[off] === 0xff) {
    const marker = b[off + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const len = u16be(b, off + 2);
    if (len < 2 || off + 2 + len > b.length) break;
    if (marker === 0xfe) {
      off += 2 + len;
      continue;
    }
    parts.push(b.subarray(off, off + 2 + len));
    off += 2 + len;
  }
  parts.push(b.subarray(off));
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out;
}

/** Writes a Ghast why/note into PNG (iTXt Description + ghast:why) or JPEG (COM) metadata without re-encoding pixels. */
export function writePictureNote(bytes: Uint8Array, note: string): Uint8Array {
  const clean = cleanNote(note);
  if (!clean || !bytes || bytes.length < 12) return bytes;
  if (isPNGBytes(bytes)) return writePNGNote(bytes, clean);
  if (isJPEGBytes(bytes)) return writeJPEGNote(bytes, clean);
  return bytes;
}
