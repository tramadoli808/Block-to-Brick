import type { RadioStationId } from './types';

export interface RadioTrackMeta {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  playlistName: string;
  coverDataUrl?: string;
  station: RadioStationId;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  sortOrder: number;
  createdAt: number;
}

export interface RadioTrackStored extends RadioTrackMeta {
  blob: Blob;
}

const DB_NAME = 'b2b_radio_db_v1';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

let memFallbackActive = false;
const memStore = new Map<string, RadioTrackStored>();

function stripBlob(rec: RadioTrackStored): RadioTrackMeta {
  const { blob: _b, ...meta } = rec;
  void _b;
  return meta;
}

function openRadioDb(): Promise<IDBDatabase | null> {
  if (memFallbackActive) return Promise.resolve(null);
  if (typeof indexedDB === 'undefined') {
    memFallbackActive = true;
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('station', 'station', { unique: false });
          store.createIndex('sortOrder', 'sortOrder', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        memFallbackActive = true;
        resolve(null);
      };
      req.onblocked = () => resolve(null);
    } catch {
      memFallbackActive = true;
      resolve(null);
    }
  });
}

export function isUsingMemoryFallback(): boolean {
  return memFallbackActive;
}

export async function listRadioTracks(): Promise<RadioTrackMeta[]> {
  const db = await openRadioDb();
  if (!db) {
    return Array.from(memStore.values())
      .map(stripBlob)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt);
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as RadioTrackStored[]) ?? [];
        resolve(
          rows
            .map(stripBlob)
            .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt)
        );
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function getRadioTrackBlob(id: string): Promise<Blob | null> {
  const ensureTyped = (rec?: RadioTrackStored): Blob | null => {
    if (!rec?.blob) return null;
    if (rec.blob.type && rec.blob.type.startsWith('audio/')) return rec.blob;
    if (rec.mimeType && rec.mimeType.startsWith('audio/')) {
      return new Blob([rec.blob], { type: rec.mimeType });
    }
    return rec.blob;
  };
  const db = await openRadioDb();
  if (!db) return ensureTyped(memStore.get(id));
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        const rec = req.result as RadioTrackStored | undefined;
        resolve(ensureTyped(rec));
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveRadioTrack(record: RadioTrackStored): Promise<{ ok: boolean; fallbackMemory: boolean; error?: string }> {
  const db = await openRadioDb();
  if (!db) {
    memStore.set(record.id, record);
    return { ok: true, fallbackMemory: true };
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve({ ok: true, fallbackMemory: false });
      tx.onerror = () => {
        memStore.set(record.id, record);
        memFallbackActive = true;
        resolve({
          ok: true,
          fallbackMemory: true,
          error: 'Browser storage full or restricted — kept track for this session only.',
        });
      };
    } catch {
      memStore.set(record.id, record);
      memFallbackActive = true;
      resolve({
        ok: true,
        fallbackMemory: true,
        error: 'Storage unavailable — kept track for this session only.',
      });
    }
  });
}

export async function updateRadioTrackMeta(
  id: string,
  patch: Partial<Omit<RadioTrackMeta, 'id' | 'sizeBytes' | 'mimeType' | 'createdAt'>>
): Promise<RadioTrackMeta | null> {
  const db = await openRadioDb();
  if (!db) {
    const existing = memStore.get(id);
    if (!existing) return null;
    const next = { ...existing, ...patch };
    memStore.set(id, next);
    return stripBlob(next);
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as RadioTrackStored | undefined;
        if (!existing) {
          resolve(null);
          return;
        }
        const next: RadioTrackStored = { ...existing, ...patch };
        store.put(next);
        tx.oncomplete = () => resolve(stripBlob(next));
      };
      getReq.onerror = () => resolve(null);
      tx.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteRadioTrack(id: string): Promise<void> {
  const db = await openRadioDb();
  if (!db) {
    memStore.delete(id);
    return;
  }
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

export async function clearAllRadioTracks(): Promise<void> {
  const db = await openRadioDb();
  memStore.clear();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function reorderRadioTracks(orderedIds: string[]): Promise<void> {
  const db = await openRadioDb();
  if (!db) {
    orderedIds.forEach((id, idx) => {
      const rec = memStore.get(id);
      if (rec) memStore.set(id, { ...rec, sortOrder: idx });
    });
    return;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      orderedIds.forEach((id, idx) => {
        const req = store.get(id);
        req.onsuccess = () => {
          const rec = req.result as RadioTrackStored | undefined;
          if (rec) {
            store.put({ ...rec, sortOrder: idx });
          }
        };
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function formatTrackDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '--:--';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
