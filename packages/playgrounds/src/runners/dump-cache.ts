/**
 * The seeded sample database, cached in IndexedDB so it is built once per
 * seed (about 15 s), not on every visit. Without IndexedDB (tests, private
 * windows) it is simply built again.
 */
const DB_NAME = 'offerpath-playgrounds';
const STORE = 'seeds';

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function readDump(key: string): Promise<ArrayBuffer | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result instanceof ArrayBuffer ? req.result : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeDump(key: string, dump: ArrayBuffer): Promise<void> {
  const db = await open();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      // One seed per plugin: drop older ones.
      const prefix = key.split('@')[0] + '@';
      const all = store.getAllKeys();
      all.onsuccess = () => {
        for (const k of all.result) if (String(k).startsWith(prefix) && k !== key) store.delete(k);
        store.put(dump, key);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
