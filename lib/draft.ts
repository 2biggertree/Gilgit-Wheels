"use client";

/**
 * The unfinished ad, kept on the phone (IndexedDB holds the photos too) so a dropped connection,
 * a reload or a closed browser loses nothing. Drafts older than 30 days are thrown away.
 * Every function is safe to call where storage is blocked: it just does nothing.
 */

const DB = "gw-drafts";
const STORE = "drafts";
const MAX_AGE = 30 * 24 * 60 * 60 * 1000;

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => resolve(undefined);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => { db.close(); resolve(req.result); };
        tx.onerror = tx.onabort = () => { db.close(); resolve(undefined); };
      };
    } catch {
      resolve(undefined);
    }
  });
}

export async function loadDraft<T>(key: string): Promise<T | undefined> {
  const row = (await run("readonly", (s) => s.get(key))) as { at: number; data: T } | undefined;
  if (!row) return undefined;
  if (Date.now() - row.at > MAX_AGE) {
    await clearDraft(key);
    return undefined;
  }
  return row.data;
}

export async function saveDraft<T>(key: string, data: T): Promise<void> {
  await run("readwrite", (s) => s.put({ at: Date.now(), data }, key));
}

export async function clearDraft(key: string): Promise<void> {
  await run("readwrite", (s) => s.delete(key));
}
