/**
 * Lightweight zero-dependency IndexedDB storage for browser project auto-recovery drafts.
 */

const DB_NAME = 'clearform-local-db';
const STORE_NAME = 'drafts';
const DB_VERSION = 1;

export interface StoredDraftRecord {
  id: string;
  json: string;
  updatedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable in this environment'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function idbSaveDraft(id: string, json: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({ id, json, updatedAt: Date.now() } satisfies StoredDraftRecord);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save draft'));
  });
  db.close();
}

export async function idbLoadDraft(id: string): Promise<string | null> {
  const db = await openDb();
  const record = await new Promise<StoredDraftRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result as StoredDraftRecord | undefined);
    req.onerror = () => reject(req.error ?? new Error('Failed to load draft'));
  });
  db.close();
  return record?.json ?? null;
}

export async function idbDeleteDraft(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete draft'));
  });
  db.close();
}

export async function idbListDrafts(): Promise<Array<{ id: string; modifiedEpochMs: number; sizeBytes: number }>> {
  const db = await openDb();
  const records = await new Promise<StoredDraftRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as StoredDraftRecord[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('Failed to list drafts'));
  });
  db.close();
  return records
    .map((r) => ({ id: r.id, modifiedEpochMs: r.updatedAt, sizeBytes: r.json.length }))
    .sort((a, b) => b.modifiedEpochMs - a.modifiedEpochMs);
}
