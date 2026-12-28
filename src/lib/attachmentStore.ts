import type { ProjectAttachment } from './fileReader';

const DB_NAME = 'mechanical_playground_files';
const DB_VERSION = 1;
const STORE_NAME = 'attachments';
const MAX_PERSIST_BYTES = 20 * 1024 * 1024; // 20 MB per file in browser IndexedDB

interface StoredAttachmentRecord {
  id: string;
  attachment: Omit<ProjectAttachment, 'objectUrl'>;
  rawBlob?: Blob;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadPersistedAttachments(): Promise<ProjectAttachment[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const records = (req.result ?? []) as StoredAttachmentRecord[];
        const restored: ProjectAttachment[] = records
          .sort((a, b) =>
            (b.attachment.uploadedAt || '').localeCompare(a.attachment.uploadedAt || '')
          )
          .map((rec) => ({
            ...rec.attachment,
            objectUrl: rec.rawBlob ? URL.createObjectURL(rec.rawBlob) : undefined,
          }));
        resolve(restored);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function savePersistedAttachment(
  attachment: ProjectAttachment,
  rawFile?: File
): Promise<void> {
  if (attachment.sizeBytes > MAX_PERSIST_BYTES) return;
  const db = await openDb();
  if (!db) return;

  const { objectUrl: _unused, ...serializable } = attachment;
  const record: StoredAttachmentRecord = {
    id: attachment.id,
    attachment: serializable,
    rawBlob:
      rawFile && (attachment.kind === 'image' || attachment.kind === 'pdf')
        ? rawFile
        : undefined,
  };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deletePersistedAttachment(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
