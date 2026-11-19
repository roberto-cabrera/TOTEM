// Sonidos que importa el usuario (.mp4, .mp3, .m4a, .ogg, .wav). Se guardan en IndexedDB.
export interface CustomSound { id: string; name: string; blob: Blob }

const DB = 'totem-sounds';
const STORE = 'custom';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const r = fn(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export const listCustom = () => tx<CustomSound[]>('readonly', (s) => s.getAll() as IDBRequest<CustomSound[]>);
export const putCustom = (c: CustomSound) => tx('readwrite', (s) => s.put(c));
export const deleteCustom = (id: string) => tx('readwrite', (s) => s.delete(id));
export const getCustom = (id: string) => tx<CustomSound | undefined>('readonly', (s) => s.get(id) as IDBRequest<CustomSound | undefined>);
