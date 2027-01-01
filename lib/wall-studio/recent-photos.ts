// ─── "My photos": the shopper's recent wall photos, kept in this browser ─────
//
// Photos never leave the device unless the shopper saves a look. They're kept
// in IndexedDB (downscaled JPEGs) so a shopper can come back to their walls,
// capped by count and total size; the oldest go first (planPrune, pure).
// Every function is a no-op (empty result) where IndexedDB isn't available.

export type RecentPhotoMeta = {
  id: string;
  createdAt: number;
  bytes: number;
  width: number;
  height: number;
  /** Small JPEG data URL for the picker. */
  thumb: string;
};

export const RECENT_LIMITS = { maxItems: 8, maxBytes: 30 * 1024 * 1024 };

/** Ids to delete (oldest first) so the list fits the limits. `keep` is never deleted. */
export function planPrune(
  list: Pick<RecentPhotoMeta, "id" | "createdAt" | "bytes">[],
  limits: { maxItems: number; maxBytes: number } = RECENT_LIMITS,
  keep?: string,
): string[] {
  const newestFirst = [...list].sort((a, b) => b.createdAt - a.createdAt);
  const out: string[] = [];
  let count = 0;
  let bytes = 0;
  for (const p of newestFirst) {
    if (p.id === keep) {
      count++;
      bytes += p.bytes;
    }
  }
  for (const p of newestFirst) {
    if (p.id === keep) continue;
    if (count + 1 > limits.maxItems || bytes + p.bytes > limits.maxBytes) {
      out.push(p.id);
      continue;
    }
    count++;
    bytes += p.bytes;
  }
  return out.reverse();
}

// ─── IndexedDB (browser only) ────────────────────────────────────────────────

const DB_NAME = "ctrlp-wall-studio";
const STORE = "photos";

type Row = RecentPhotoMeta & { blob: Blob };

function available(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | null): Promise<T | null> {
  const db = await openDb();
  try {
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? (req.result as T) : null);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Newest first, without the image data. */
export async function listRecentPhotos(): Promise<RecentPhotoMeta[]> {
  if (!available()) return [];
  try {
    const rows = (await withStore<Row[]>("readonly", (s) => s.getAll() as IDBRequest<Row[]>)) ?? [];
    return rows
      .map(({ blob: _blob, ...meta }) => meta)
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function getRecentPhoto(id: string): Promise<Blob | null> {
  if (!available()) return null;
  try {
    const row = await withStore<Row | undefined>("readonly", (s) => s.get(id) as IDBRequest<Row | undefined>);
    return row?.blob ?? null;
  } catch {
    return null;
  }
}

export async function deleteRecentPhoto(id: string): Promise<void> {
  if (!available()) return;
  try {
    await withStore("readwrite", (s) => s.delete(id));
  } catch {
    /* ignore */
  }
}

/** Store a photo, then trim the oldest past the limits. Null when it couldn't be kept. */
export async function addRecentPhoto(blob: Blob, meta: Omit<RecentPhotoMeta, "id" | "createdAt" | "bytes">): Promise<RecentPhotoMeta | null> {
  if (!available()) return null;
  const row: Row = {
    ...meta,
    id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
    bytes: blob.size,
    blob,
  };
  try {
    await withStore("readwrite", (s) => s.put(row));
    const all = await listRecentPhotos();
    for (const id of planPrune(all, RECENT_LIMITS, row.id)) await deleteRecentPhoto(id);
    const { blob: _blob, ...out } = row;
    return out;
  } catch {
    return null;
  }
}
