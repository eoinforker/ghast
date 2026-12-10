import type { Bucket } from './app';

export interface KVStore {
  put(key: string, value: ArrayBuffer, opts?: { metadata?: unknown }): Promise<void>;
  getWithMetadata(key: string, type: 'arrayBuffer'): Promise<{ value: ArrayBuffer | null; metadata: { type?: string } | null }>;
  delete(key: string): Promise<void>;
}

export const fromKV = (kv: KVStore): Bucket => ({
  put: (key, body, opts) => kv.put(key, body, { metadata: { type: opts?.httpMetadata?.contentType } }),
  get: async key => {
    const r = await kv.getWithMetadata(key, 'arrayBuffer');
    return r.value ? { arrayBuffer: async () => r.value!, httpMetadata: { contentType: r.metadata?.type } } : null;
  },
  delete: key => kv.delete(key),
});

export const asBucket = (store: Bucket | KVStore): Bucket => ('getWithMetadata' in store ? fromKV(store as KVStore) : (store as Bucket));

/** Zero-downtime storage transition: writes go to primary (R2), reads check primary first and fall back to KV with lazy backfill. */
export const dualBucket = (primary: Bucket, fallback: Bucket, defer?: (work: Promise<unknown>) => void): Bucket => ({
  put: (key, body, opts) => primary.put(key, body, opts),
  get: async key => {
    const hit = await primary.get(key);
    if (hit) return hit;
    const old = await fallback.get(key);
    if (!old) return null;
    const bytes = await old.arrayBuffer();
    const type = old.httpMetadata?.contentType;
    const copy = primary.put(key, bytes.slice(0), type ? { httpMetadata: { contentType: type } } : undefined).catch(() => {});
    if (defer) defer(copy);
    else await copy;
    return { arrayBuffer: async () => bytes, httpMetadata: old.httpMetadata };
  },
  delete: async key => {
    await Promise.allSettled([primary.delete?.(key), fallback.delete?.(key)]);
  },
});
