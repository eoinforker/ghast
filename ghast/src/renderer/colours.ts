import { useEffect, useRef } from 'react';
import { extractColours } from '../core/cover';
import { Entry, isImageFile } from '../core/types';
import { call } from './api';

/** Reads dominant colours of kept pictures that have none yet, a few at a time, and saves them on their blocks. */
export function useColours(entries: Entry[]) {
  const busy = useRef(false);
  useEffect(() => {
    if (busy.current || typeof OffscreenCanvas === 'undefined') return;
    const todo = entries.filter(e => isImageFile(e.imageFile) && !e.colours && !/\.(heic|avif|bmp)$/i.test(e.imageFile!)).slice(-24);
    if (!todo.length) return;
    busy.current = true;
    (async () => {
      const out: { id: string; colours: string[] }[] = [];
      for (const e of todo) {
        try {
          const bytes = await call<Uint8Array | null>('readMedia', e.imageFile);
          if (!bytes) { out.push({ id: e.id, colours: [] }); continue; }
          const bmp = await createImageBitmap(new Blob([bytes as BlobPart]), { resizeWidth: 40, resizeHeight: 40, resizeQuality: 'low' });
          const c = new OffscreenCanvas(40, 40), ctx = c.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(bmp, 0, 0); bmp.close();
          out.push({ id: e.id, colours: extractColours(ctx.getImageData(0, 0, 40, 40).data) });
        } catch { out.push({ id: e.id, colours: [] }); }
      }
      if (out.length) await call('setColours', out);
    })().finally(() => { busy.current = false; });
  }, [entries]);
}

export interface ImageQuery {
  hexes: string[];
  thumb: string;
  name: string;
}

/**
 * Extracts a lightweight client-side visual signature (top 3 dominant colours + 64×64 center-cropped JPEG thumbnail)
 * from any image File or Blob in <50ms without network round-trips.
 */
export async function extractImageSignature(file: File | Blob, name?: string): Promise<ImageQuery | null> {
  if (!file || typeof document === 'undefined') return null;
  let bmp: ImageBitmap | null = null;
  let objUrl: string | null = null;
  try {
    let source: CanvasImageSource | null = null;
    let sw = 0;
    let sh = 0;

    if (typeof createImageBitmap === 'function') {
      try {
        bmp = await createImageBitmap(file);
        source = bmp;
        sw = bmp.width;
        sh = bmp.height;
      } catch {
        bmp = null;
      }
    }

    if (!source) {
      if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
      objUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image load failed'));
        el.src = objUrl!;
      });
      source = img;
      sw = img.naturalWidth || img.width;
      sh = img.naturalHeight || img.height;
    }

    if (!sw || !sh) return null;

    const sample = document.createElement('canvas');
    sample.width = 48;
    sample.height = 48;
    const sCtx = sample.getContext('2d', { willReadFrequently: true });
    if (!sCtx) return null;
    sCtx.drawImage(source, 0, 0, 48, 48);
    const hexes = extractColours(sCtx.getImageData(0, 0, 48, 48).data).slice(0, 3);
    if (!hexes.length) return null;

    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = 64;
    thumbCanvas.height = 64;
    const tCtx = thumbCanvas.getContext('2d');
    if (!tCtx) return null;
    tCtx.fillStyle = '#f5f3ee';
    tCtx.fillRect(0, 0, 64, 64);
    const side = Math.min(sw, sh);
    const sx = (sw - side) / 2;
    const sy = (sh - side) / 2;
    tCtx.drawImage(source, sx, sy, side, side, 0, 0, 64, 64);
    const thumb = thumbCanvas.toDataURL('image/jpeg', 0.72);

    const resolvedName = name || (file instanceof File && file.name ? file.name : 'Image');
    return { hexes, thumb, name: resolvedName };
  } catch {
    return null;
  } finally {
    if (bmp) {
      try { bmp.close(); } catch { /* ignore */ }
    }
    if (objUrl) {
      try { URL.revokeObjectURL(objUrl); } catch { /* ignore */ }
    }
  }
}

