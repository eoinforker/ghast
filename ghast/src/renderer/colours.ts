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
