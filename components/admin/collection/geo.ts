// Pure helpers behind CollectionView's map view and /api/admin/geocode.
// No React, no DOM, no Leaflet: shared by the browser and the server route and
// covered by geo.test.ts.

export type GeoPoint = { lat: number; lng: number };

/** What a page says about where a row is (CollectionMap.getLocation). */
export type CollectionLocation = {
  /** Numbers, or numeric strings (Postgres numeric columns arrive as strings). */
  lat?: number | string | null;
  lng?: number | string | null;
  /** Used (geocoded) only when lat / lng are missing. */
  address?: string | null;
  /** Shown on the marker's tooltip instead of the row title. */
  label?: string;
};

/** Turns on CollectionView's map view. */
export type CollectionMap<T> = {
  /** Where a row is: lat/lng if known, else an address to geocode; null = not on the map. */
  getLocation: (row: T) => CollectionLocation | null | undefined;
  /** Pin colour (any CSS colour) per row; default the theme's primary. */
  color?: (row: T) => string | null | undefined;
  /** Look up rows that only have an address (default true). */
  geocode?: boolean;
  /** Map height (CSS); default "min(70vh, 40rem)". */
  height?: string;
  /** Where the map opens when nothing is located yet; default Chandler, AZ. */
  center?: [number, number];
  zoom?: number;
};

/** The most addresses one /api/admin/geocode request may carry. */
export const GEOCODE_MAX_PER_REQUEST = 25;
/** Longest address the geocoder accepts (longer ones are cut). */
export const GEOCODE_MAX_ADDRESS_LENGTH = 300;

/** True for a real-world coordinate (not NaN, in range, and not the 0,0 "null island" placeholder). */
export function isValidPoint(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  return !(lat === 0 && lng === 0);
}

/**
 * The cache key for an address: case, accents, punctuation and spacing don't
 * matter ("123 Main St., Phoenix" and "123 main st phoenix" are one key).
 * Returns "" for an address with nothing to look up.
 */
export function normalizeAddressKey(address: string | null | undefined): string {
  if (!address) return "";
  return address
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, GEOCODE_MAX_ADDRESS_LENGTH);
}

/** Tidies an address for display and for the geocoder (single spaces, no stray commas). */
export function cleanAddress(address: string): string {
  return address
    .replace(/\s+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/(,\s*)+/g, ", ")
    .replace(/^[,\s]+|[,\s]+$/g, "")
    .slice(0, GEOCODE_MAX_ADDRESS_LENGTH);
}

/** Joins address parts, skipping blanks: joinAddress(line1, city, state, zip). */
export function joinAddress(...parts: (string | null | undefined)[]): string {
  return cleanAddress(parts.filter((p) => typeof p === "string" && p.trim()).join(", "));
}

export type ResolvedLocation =
  | { kind: "point"; lat: number; lng: number; label?: string }
  | { kind: "address"; address: string; key: string; label?: string }
  | null;

/** A row's location as the map needs it: a point, an address to look up, or nothing. */
export function resolveLocation(location: CollectionLocation | null | undefined): ResolvedLocation {
  if (!location) return null;
  const toNum = (v: number | string | null | undefined) => (typeof v === "string" ? (v.trim() ? Number(v) : null) : v);
  const lat = toNum(location.lat);
  const lng = toNum(location.lng);
  if (isValidPoint(lat, lng)) return { kind: "point", lat: lat as number, lng: lng as number, label: location.label };
  const address = location.address ? cleanAddress(location.address) : "";
  const key = normalizeAddressKey(address);
  return key ? { kind: "address", address, key, label: location.label } : null;
}

/** Splits a list into runs of at most `size`. */
export function chunk<T>(items: T[], size: number): T[][] {
  const n = Math.max(1, Math.floor(size));
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += n) out.push(items.slice(i, i + n));
  return out;
}

/** Distinct addresses (first spelling wins), keyed by normalizeAddressKey; blanks dropped. */
export function uniqueAddresses(addresses: (string | null | undefined)[]): { key: string; address: string }[] {
  const seen = new Map<string, string>();
  for (const raw of addresses) {
    if (!raw) continue;
    const address = cleanAddress(raw);
    const key = normalizeAddressKey(address);
    if (key && !seen.has(key)) seen.set(key, address);
  }
  return [...seen].map(([key, address]) => ({ key, address }));
}

// ─── Browser cache (localStorage) ────────────────────────────────────────────

/** [lat, lng, savedAt] for a found address, [null, null, savedAt] for one the geocoder couldn't find. */
export type CachedGeo = [number | null, number | null, number];

/** Not-found answers are retried after this long (addresses get fixed). */
export const GEOCODE_MISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const GEOCODE_CACHE_MAX_ENTRIES = 4000;

/**
 * Drops malformed entries and expired misses, then keeps the newest
 * `maxEntries`. Pure: returns a new object.
 */
export function pruneGeoCache(
  entries: Record<string, unknown>,
  now: number,
  maxEntries = GEOCODE_CACHE_MAX_ENTRIES,
  missTtl = GEOCODE_MISS_TTL_MS,
): Record<string, CachedGeo> {
  const kept: [string, CachedGeo][] = [];
  for (const [key, value] of Object.entries(entries)) {
    if (!Array.isArray(value) || value.length !== 3) continue;
    const [lat, lng, at] = value as unknown[];
    if (typeof at !== "number" || !Number.isFinite(at)) continue;
    if (lat === null && lng === null) {
      if (now - at < missTtl) kept.push([key, [null, null, at]]);
    } else if (isValidPoint(lat, lng)) {
      kept.push([key, [lat as number, lng as number, at]]);
    }
  }
  kept.sort((a, b) => b[1][2] - a[1][2]);
  return Object.fromEntries(kept.slice(0, Math.max(0, maxEntries)));
}

// ─── Server-side pacing ──────────────────────────────────────────────────────

/**
 * Serialises calls so consecutive ones start at least `intervalMs` apart
 * (Nominatim allows one request a second). Clock and sleep are injectable for
 * tests.
 */
export function createRateLimiter(
  intervalMs: number,
  clock: () => number = () => Date.now(),
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
) {
  let last = -Infinity;
  let queue: Promise<unknown> = Promise.resolve();
  return function schedule<R>(task: () => Promise<R>): Promise<R> {
    const run = async () => {
      const wait = last + intervalMs - clock();
      if (wait > 0) await sleep(wait);
      last = clock();
      return task();
    };
    const result = queue.then(run, run);
    queue = result.catch(() => undefined);
    return result;
  };
}

/** Reads Nominatim's /search?format=json answer: the first hit's point, or null. */
export function parseNominatim(body: unknown): GeoPoint | null {
  if (!Array.isArray(body) || !body.length) return null;
  const hit = body[0] as { lat?: unknown; lon?: unknown };
  const lat = Number(hit?.lat);
  const lng = Number(hit?.lon);
  return isValidPoint(lat, lng) ? { lat, lng } : null;
}

// ─── Clustering ──────────────────────────────────────────────────────────────

/** Web-Mercator world pixel position at a zoom level (Leaflet's 256px tiles). */
export function projectPoint(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = 256 * 2 ** zoom;
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const rad = (clamped * Math.PI) / 180;
  return {
    x: ((lng + 180) / 360) * scale,
    y: ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * scale,
  };
}

export type ClusterInput<K> = { id: K; lat: number; lng: number };
export type Cluster<K> = { key: string; lat: number; lng: number; ids: K[]; bounds: [[number, number], [number, number]] };

/**
 * Groups points that would sit within `radiusPx` of each other on screen at
 * this zoom (a simple grid clusterer; plenty for a few thousand rows). Each
 * cluster sits at the mean of its points. Output order is stable.
 */
export function clusterPoints<K>(points: ClusterInput<K>[], zoom: number, radiusPx = 44): Cluster<K>[] {
  const cells = new Map<string, ClusterInput<K>[]>();
  const size = Math.max(1, radiusPx);
  for (const point of points) {
    const { x, y } = projectPoint(point.lat, point.lng, zoom);
    const key = `${Math.floor(x / size)}:${Math.floor(y / size)}`;
    const cell = cells.get(key);
    if (cell) cell.push(point);
    else cells.set(key, [point]);
  }
  return [...cells].map(([key, members]) => {
    let lat = 0;
    let lng = 0;
    let south = Infinity;
    let west = Infinity;
    let north = -Infinity;
    let east = -Infinity;
    for (const m of members) {
      lat += m.lat;
      lng += m.lng;
      south = Math.min(south, m.lat);
      north = Math.max(north, m.lat);
      west = Math.min(west, m.lng);
      east = Math.max(east, m.lng);
    }
    return {
      key,
      lat: lat / members.length,
      lng: lng / members.length,
      ids: members.map((m) => m.id),
      bounds: [
        [south, west],
        [north, east],
      ],
    };
  });
}

/** True when every point in the bounds is (nearly) the same spot, so zooming in won't split them. */
export function isSameSpot(bounds: [[number, number], [number, number]], epsilon = 1e-5): boolean {
  return Math.abs(bounds[1][0] - bounds[0][0]) < epsilon && Math.abs(bounds[1][1] - bounds[0][1]) < epsilon;
}
