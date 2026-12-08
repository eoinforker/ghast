// What this browser keeps of the archive, so Ghast opens at once and
// keeps working when the connection drops: one IndexedDB database with two
// drawers. `kv` holds the archive as the app last saw it, what sync last
// agreed with the account, and whose it is. `files` holds the pictures and
// recordings added in this browser, by name. Signing out empties both.

const NAME = 'ghast', KV = 'kv', FILES = 'files';
let opening: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  return opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => { for (const s of [KV, FILES]) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { opening = undefined; reject(r.error); };
    r.onblocked = () => { opening = undefined; reject(new Error('blocked')); };
  });
}
function run<T>(store: string, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return open().then(db => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = work(tx.objectStore(store));
    tx.oncomplete = () => resolve((req ? req.result : undefined) as T);
    tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
  }));
}

export const get = <T>(key: string) => run<T | undefined>(KV, 'readonly', s => s.get(key)).catch(() => undefined);
export const set = (key: string, value: unknown) => run(KV, 'readwrite', s => { s.put(value, key); }).catch(() => undefined);
export const putFile = (name: string, blob: Blob) => run(FILES, 'readwrite', s => { s.put(blob, name); });
export const dropFile = (name: string) => run(FILES, 'readwrite', s => { s.delete(name); }).catch(() => undefined);
/** Every file kept here, by name. A Blob read from IndexedDB stays on disk until it is looked at. */
export async function allFiles(): Promise<Map<string, Blob>> {
  const out = new Map<string, Blob>();
  try {
    const [keys, values] = await Promise.all([run<IDBValidKey[]>(FILES, 'readonly', s => s.getAllKeys()), run<Blob[]>(FILES, 'readonly', s => s.getAll())]);
    keys.forEach((k, i) => { if (typeof k === 'string' && values[i] instanceof Blob) out.set(k, values[i]); });
  } catch { /* a browser that keeps nothing still works, from the account */ }
  return out;
}
/** Everything this browser kept, gone: the archive, the memory of sync, the files. */
export async function wipe(): Promise<void> {
  try { const db = await open(); db.close(); } catch { /* never opened */ }
  opening = undefined;
  await new Promise<void>(resolve => { const r = indexedDB.deleteDatabase(NAME); r.onsuccess = r.onerror = r.onblocked = () => resolve(); });
}
