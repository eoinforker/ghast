// The Android app (android/ at the top of the repository) opens this same page from the service and puts one door to
// the phone beside it: window.Capacitor.Plugins.Ghast (android/.../GhastPlugin.java). In a browser it is absent and
// everything here answers "no". Nothing of the archive goes through it: the page keeps and sends as it always does.

export interface Waiting {
  id: string;
  kind: 'image' | 'text';
  /** share: from another app; camera or photos: from the add button. */
  source: 'share' | 'camera' | 'photos';
  name?: string; mime?: string; size?: number;
  text?: string; subject?: string;
  at: number;
}
interface Door {
  pending(): Promise<{ items: Waiting[] }>;
  read(o: { id: string; from: number }): Promise<{ data: string; total: number }>;
  done(o: { ids: string[] }): Promise<void>;
  photos(o: { camera: boolean }): Promise<{ count: number }>;
  tick(): Promise<void>;
  ready(): Promise<void>;
  chrome(o: { dark: boolean; color?: string }): Promise<void>;
  leave(): Promise<void>;
  addListener(event: 'shared' | 'back', fn: (data: any) => void): { remove(): Promise<void> } | Promise<{ remove(): Promise<void> }>;
}

const door: Door | undefined = (window as any).Capacitor?.Plugins?.Ghast;
/** True inside the Android app. */
export const onPhone = !!door;

const quiet = <T>(p: Promise<T> | undefined, fallback: T) => (p ?? Promise.resolve(fallback)).catch(() => fallback);

export const shell = {
  pending: () => quiet(door?.pending().then(r => Array.isArray(r?.items) ? r.items : []), [] as Waiting[]),
  done: (ids: string[]) => quiet(door?.done({ ids }), undefined),
  photos: (camera: boolean) => quiet(door?.photos({ camera }).then(r => r.count), 0),
  tick: () => quiet(door?.tick(), undefined),
  ready: () => quiet(door?.ready(), undefined),
  chrome: (dark: boolean, color?: string) => quiet(door?.chrome({ dark, color }), undefined),
  leave: () => quiet(door?.leave(), undefined),
  on(event: 'shared' | 'back', fn: (data: any) => void): () => void {
    if (!door) return () => {};
    const h = Promise.resolve(door.addListener(event, fn));
    return () => { h.then(x => x.remove()).catch(() => {}); };
  },
  /** A waiting picture as a File, read in parts so a large photo never crosses as one string. */
  async file(w: Waiting): Promise<File | null> {
    if (!door || w.kind !== 'image') return null;
    try {
      const parts: Uint8Array[] = [];
      let from = 0, total = Infinity;
      while (from < total) {
        const r = await door.read({ id: w.id, from });
        const bin = atob(r.data), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        total = r.total;
        if (!bytes.length) break;
        parts.push(bytes); from += bytes.length;
      }
      const ext = (w.mime ?? '').split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
      return new File(parts as BlobPart[], w.name || `Shared.${ext}`, { type: w.mime || 'image/jpeg', lastModified: w.at });
    } catch { return null; }
  },
};
