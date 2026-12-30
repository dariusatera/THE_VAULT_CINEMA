import type { VaultMediaItem, VaultSettings } from '../types/vault';

const DB_NAME = 'VaultCinemaArchiveDB';
const DB_VERSION = 1;
const MEDIA_STORE = 'mediaItems';
const SETTINGS_STORE = 'settings';
const SETTINGS_KEY = 'vault_config';

export const DEFAULT_VAULT_SETTINGS: VaultSettings = {
  pin: '0000',
  slideshowIntervalSec: 8,
  bloomEnabled: true,
  graphicsPreset: 'auto',
  shadowsEnabled: false,
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openVaultDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MEDIA_STORE)) {
        const store = db.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(SETTINGS_STORE)) {
        db.createObjectStore(SETTINGS_STORE);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };
  });
  return dbPromise;
}

export async function loadAllMediaItems(): Promise<VaultMediaItem[]> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readonly');
    const store = tx.objectStore(MEDIA_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as VaultMediaItem[]) ?? [];
      items.sort((a, b) => a.createdAt - b.createdAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to read media items'));
  });
}

export async function saveMediaItems(items: VaultMediaItem[]): Promise<void> {
  if (items.length === 0) return;
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readwrite');
    const store = tx.objectStore(MEDIA_STORE);
    for (const item of items) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save media items'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export async function deleteMediaItemById(id: string): Promise<void> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readwrite');
    tx.objectStore(MEDIA_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete media item'));
  });
}

export async function clearAllMediaItems(): Promise<void> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readwrite');
    tx.objectStore(MEDIA_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to clear media archive'));
  });
}

export async function loadVaultSettings(): Promise<VaultSettings> {
  try {
    const db = await openVaultDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(SETTINGS_STORE, 'readonly');
      const req = tx.objectStore(SETTINGS_STORE).get(SETTINGS_KEY);
      req.onsuccess = () => {
        const stored = req.result as Partial<VaultSettings> | undefined;
        resolve({ ...DEFAULT_VAULT_SETTINGS, ...(stored ?? {}) });
      };
      req.onerror = () => resolve({ ...DEFAULT_VAULT_SETTINGS });
    });
  } catch {
    return { ...DEFAULT_VAULT_SETTINGS };
  }
}

export async function saveVaultSettings(settings: VaultSettings): Promise<void> {
  const db = await openVaultDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SETTINGS_STORE, 'readwrite');
    tx.objectStore(SETTINGS_STORE).put(settings, SETTINGS_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save vault settings'));
  });
}
